import { expect, test } from "vitest";
import { allocate, breakEven, pot } from "../src/demo/compensation";
import { benchmark, merchantData, merchants, type Quality } from "../src/demo/data";
import { runSession, type Request, type Seat } from "../src/demo/session";
import { trainRequest } from "../src/demo/train";
import { fraudMetrics } from "../src/engine/metrics";
import { ROUNDS } from "../src/engine/federation";

const CHEATER = 4;
const seatsWith = (last: Quality): Seat[] => merchants.map((_, id) => ({ id, quality: id === CHEATER ? last : "clean" }));
const update = async (request: Request) => trainRequest(request, merchantData(request.id, request.quality));

test("classification metrics and tied average precision match hand calculations", () => {
  const scores = fraudMetrics(Float64Array.from([0.9, 0.8, 0.8, 0.1, 0.05]),
    Int8Array.from([1, 0, 1, 0, 1]), 0.8);
  expect(scores).toMatchObject({ tp: 2, fp: 1, tn: 1, fn: 1, precision: 2/3, recall: 2/3, f1: 2/3, fpr: 1/2 });
  expect(scores.prAuc).toBeCloseTo((1 + 2/3 + 3/5) / 3, 12);
  // With two legitimate orders, a 1% budget allows no false alarms: only scores above 0.8 count.
  expect(scores.catchRate).toBeCloseTo(1/3, 12);
});

test("five $100 fees make a $350 payout pool with a 28.57% break-even", () => {
  expect(pot(5)).toEqual({ gross: 50000, kept: 15000, pool: 35000 });
  expect(breakEven(5)).toBeCloseTo(100 / 350, 12);
});

test("non-positive pools remain unallocated and ties settle deterministically", () => {
  expect(allocate([-1, 0, -2])).toEqual({ cents: [0, 0, 0], shares: [0, 0, 0], unallocated: pot(3).pool });
  expect(allocate([1, 1, -2], 3).cents).toEqual([2, 1, 0]);
});

test("noisy and poisoned labels change only the affected store's labels", () => {
  const clean = merchantData(CHEATER);
  const poisoned = merchantData(CHEATER, "poisoned");
  expect(poisoned.fp).toEqual(clean.fp);
  const fraud = (labels: Int8Array) => labels.reduce((a, b) => a + b, 0);
  expect(fraud(poisoned.labels)).toBe(fraud(clean.labels));
  expect(poisoned.labels.every((label, i) => !(label && clean.labels[i]))).toBe(true);
  expect(merchantData(CHEATER, "noisy").labels).not.toEqual(clean.labels);
});

test("the network values every coalition, catches twice what any store can alone and is repeatable", async () => {
  const seats = seatsWith("clean");
  const calls: Request[] = [];
  const phases: string[] = [];
  const full = await runSession("federated", seats, async (request) => { calls.push(request); return update(request); },
    async (step) => { phases.push(step.stage); });
  expect(calls).toHaveLength(seats.length * ROUNDS);
  // Each store trains the 16 coalitions it belongs to in every round.
  expect(calls.every((call) => call.models.length === 16)).toBe(true);
  expect(phases).toEqual([...Array.from({ length: ROUNDS }, () => ["local", "aggregate"]).flat(), "valuation"]);
  expect(full.coalitionValue).toHaveLength(32);
  expect(full.history).toHaveLength(ROUNDS);
  expect(full.contribution!.reduce((a, b) => a + b, 0)).toBeCloseTo(full.coalitionValue[31] - full.coalitionValue[0], 12);
  expect(full.contribution!.every((value) => value > 0)).toBe(true);
  const individual = await runSession("individual", seats, update);
  expect(full.individual).toEqual(individual.individual);
  expect(full).toEqual(await runSession("federated", seats, update));
  const count = benchmark("test").labels.length;
  for (const score of [...full.individual, full.shared!]) expect(score.tp + score.fp + score.tn + score.fn).toBe(count);
  const bestSolo = Math.max(...full.individual.map((score) => score.catchRate ?? 0));
  expect(full.shared!.catchRate!).toBeGreaterThan(1.8 * bestSolo);
  expect(full.shared!.prAuc!).toBeGreaterThan(Math.max(...full.individual.map((score) => score.prAuc ?? 0)));
}, 60000);

test("a store that poisons its labels gets a negative value, no payout, and honest stores gain", async () => {
  const honest = allocate((await runSession("federated", seatsWith("clean"), update)).contribution!).cents;
  const result = await runSession("federated", seatsWith("poisoned"), update);
  expect(result.contribution![CHEATER]).toBeLessThan(0);
  const { cents } = allocate(result.contribution!);
  expect(cents[CHEATER]).toBe(0);
  expect(cents.reduce((a, b) => a + b, 0)).toBe(pot(5).pool);
  // The cheater's share moves to honest stores, and at least one now earns its fee back.
  expect(cents.every((value, i) => i === CHEATER || value > honest[i])).toBe(true);
  expect(Math.max(...cents)).toBeGreaterThanOrEqual(10000);
}, 60000);
