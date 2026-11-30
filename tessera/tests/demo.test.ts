import { expect, test } from "vitest";
import { allocate, POOL } from "../src/demo/compensation";
import { benchmark, merchantData } from "../src/demo/data";
import { runSession } from "../src/demo/session";
import { fraudMetrics } from "../src/engine/metrics";
import { localUpdate, ROUNDS } from "../src/engine/federation";
import type { Request } from "../src/demo/merchant.worker";

test("classification metrics and tied average precision match hand calculations", () => {
  const scores = fraudMetrics(Float64Array.from([0.9, 0.8, 0.8, 0.1, 0.05]),
    Int8Array.from([1, 0, 1, 0, 1]), 0.8);
  expect(scores).toMatchObject({ tp: 2, fp: 1, tn: 1, fn: 1, precision: 2/3, recall: 2/3, f1: 2/3, fpr: 1/2 });
  expect(scores.prAuc).toBeCloseTo((1 + 2/3 + 3/5) / 3, 12);
});

test("non-positive pools remain unallocated and ties settle deterministically", () => {
  expect(allocate([-1, 0, -2])).toEqual({ cents: [0, 0, 0], shares: [0, 0, 0], unallocated: POOL });
  expect(allocate([1, 1, -2], 3).cents).toEqual([2, 1, 0]);
});

test("the demo calculates repeatable baselines, eight coalition scores, and consistent payouts", async () => {
  const data = [0, 1, 2].map(merchantData);
  const calls: Request[] = [];
  const update = async (request: Request) => {
    calls.push(request);
    return localUpdate(data[request.id], request.id, request.round, request.model);
  };
  const phases: string[] = [];
  const full = await runSession("federated", update, async (step) => { phases.push(step.stage); });
  expect(calls).toHaveLength(12 * ROUNDS);
  expect(phases).toEqual([...Array.from({ length: ROUNDS }, () => ["local", "aggregate"]).flat(), "valuation"]);
  expect(full.coalitionLoss).toHaveLength(8);
  expect(full.history).toHaveLength(ROUNDS);
  expect(full.contribution?.reduce((a, b) => a + b, 0)).toBeCloseTo(full.coalitionLoss[0] - full.coalitionLoss[7], 12);
  const individual = await runSession("individual", update);
  expect(full.individual).toEqual(individual.individual);
  expect(full).toEqual(await runSession("federated", update));
  const count = benchmark("test").labels.length;
  for (const score of [...full.individual, full.shared!]) expect(score.tp + score.fp + score.tn + score.fn).toBe(count);
  expect(full.shared!.prAuc).toBeGreaterThan(Math.max(...full.individual.map((score) => score.prAuc ?? 0)));
});
