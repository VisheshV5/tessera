import { aggregate } from "./aggregate";
import { initParams, train, type Shape } from "./model";
import type { Dataset } from "./data";
import { Rng, seedFrom } from "./rng";

export const ROUNDS = 8;
export const SEED = 73;
/** Local training schedule each merchant runs per round. */
export const TRAIN = { epochs: 2, lr: 0.03, batchSize: 32 };
export const SHAPE: Shape = { nBits: 24, hidden: 12, tasks: 1 };

export function initialModel() {
  return initParams(SHAPE, new Rng(seedFrom(SEED, 0xbeef)));
}

export function localUpdate(data: Dataset, merchant: number, round: number, global: Float64Array) {
  const local = train(global, SHAPE, data, Array.from(data.labels.keys()),
    TRAIN, new Rng(seedFrom(SEED, 1, merchant, round)));
  return { n: data.labels.length, delta: local.map((value, i) => value - global[i]) };
}

/** Sample-weighted FedAvg over deltas from a common starting checkpoint. */
export function combine(global: Float64Array, updates: ReturnType<typeof localUpdate>[]) {
  if (updates.length === 0) return global;
  const delta = aggregate(updates, "fedavg", 0);
  return global.map((value, i) => value + delta[i]);
}
