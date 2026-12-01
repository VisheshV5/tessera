import { expect, test } from "vitest";
import { allocate, POOL } from "../src/demo/compensation";
import { benchmark, merchantData, merchants, type Quality } from "../src/demo/data";
import { runSession, type Request, type Seat } from "../src/demo/session";
import { trainRequest } from "../src/demo/train";
import { fraudMetrics } from "../src/engine/metrics";
import { ROUNDS } from "../src/engine/federation";

const seatsWith = (fourth: Quality): Seat[] => merchants.map((_, id) => ({ id, quality: id === 3 ? fourth : "clean" }));
const update = async (request: Request) => trainRequest(request, merchantData(request.id, request.quality));

test("classification metrics and tied average precision match hand calculations", () => {
  const scores = fraudMetrics(Float64Array.from([0.9, 0.8, 0.8, 0.1, 0.05]),
    Int8Array.from([1, 0, 1, 0, 1]), 0.8);
  expect(scores).toMatchObject({ tp: 2, fp: 1, tn: 1, fn: 1, precision: 2/3, recall: 2/3, f1: 2/3, fpr: 1/2 });
  expect(scores.prAuc).toBeCloseTo((1 + 2/3 + 3/5) / 3, 12);
  // With two legitimate orders, a 1% budget allows no false alarms: only scores above 0.8 count.
  expect(scores.catchRate).toBeCloseTo(1/3, 12);
});

test("non-positive pools remain unallocated and ties settle deterministically", () => {
  expect(allocate([-1, 0, -2])).toEqual({ cents: [0, 0, 0], shares: [0, 0, 0], unallocated: POOL });
  expect(allocate([1, 1, -2], 3).cents).toEqual([2, 1, 0]);
});

test("noisy and poisoned labels change only the affected merchant's labels", () => {
  const clean = merchantData(3);
  const poisoned = merchantData(3, "poisoned");
  expect(poisoned.fp).toEqual(clean.fp);
  const fraud = (labels: Int8Array) => labels.reduce((a, b) => a + b, 0);
  expect(fraud(poisoned.labels)).toBe(fraud(clean.labels));
  expect(poisoned.labels.every((label, i) => !(label && clean.labels[i]))).toBe(true);
  expect(merchantData(3, "noisy").labels).not.toEqual(clean.labels);
});

test("the federation values every coalition, beats every store alone and is repeatable", async () => {
  const seats = seatsWith("clean");
  const calls: Request[] = [];
  const phases: string[] = [];
  const full = await runSession("federated", seats, async (request) => { calls.push(request); return update(request); },
    async (step) => { phases.push(step.stage); });
  expect(calls).toHaveLength(seats.length * ROUNDS);
  // Each merchant trains the 8 coalitions it belongs to in every round.
  expect(calls.every((call) => call.models.length === 8)).toBe(true);
  expect(phases).toEqual([...Array.from({ length: ROUNDS }, () => ["local", "aggregate"]).flat(), "valuation"]);
  expect(full.coalitionLoss).toHaveLength(16);
  expect(full.history).toHaveLength(ROUNDS);
  expect(full.contribution!.reduce((a, b) => a + b, 0)).toBeCloseTo(full.coalitionLoss[0] - full.coalitionLoss[15], 12);
  expect(full.contribution!.every((value) => value > 0)).toBe(true);
  const individual = await runSession("individual", seats, update);
  expect(full.individual).toEqual(individual.individual);
  expect(full).toEqual(await runSession("federated", seats, update));
  const count = benchmark("test").labels.length;
  for (const score of [...full.individual, full.shared!]) expect(score.tp + score.fp + score.tn + score.fn).toBe(count);
  const bestSolo = Math.max(...full.individual.map((score) => score.catchRate ?? 0));
  expect(full.shared!.catchRate!).toBeGreaterThan(1.4 * bestSolo);
  expect(full.shared!.prAuc!).toBeGreaterThan(Math.max(...full.individual.map((score) => score.prAuc ?? 0)));
}, 60000);

test("a merchant that poisons its labels gets a negative value and no payout", async () => {
  const result = await runSession("federated", seatsWith("poisoned"), update);
  expect(result.contribution![3]).toBeLessThan(0);
  const { cents } = allocate(result.contribution!);
  expect(cents[3]).toBe(0);
  expect(cents.reduce((a, b) => a + b, 0)).toBe(POOL);
}, 60000);
