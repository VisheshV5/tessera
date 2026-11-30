import { combine, initialModel, ROUNDS, SHAPE, type localUpdate } from "../engine/federation";
import { fraudMetrics, logLoss } from "../engine/metrics";
import { predict } from "../engine/model";
import { shapley } from "../engine/shapley";
import { benchmark, merchants } from "./data";
import type { Request } from "./merchant.worker";

type Update = ReturnType<typeof localUpdate>;
export type Scores = ReturnType<typeof fraudMetrics>;
export type Mode = "individual" | "federated";
export type Progress = { stage: "local" | "aggregate" | "valuation"; round: number; history: number[] };
export const THRESHOLD = 0.15;
const FULL = (1 << merchants.length) - 1;

export async function runSession(
  mode: Mode,
  update: (request: Request) => Promise<Update>,
  progress: (step: Progress) => Promise<void> = async () => {},
) {
  const validation = benchmark("validation");
  const test = benchmark("test");
  const valRows = Array.from(validation.labels.keys());
  const testRows = Array.from(test.labels.keys());
  const loss = (model: Float64Array) => logLoss(predict(model, SHAPE, validation, valRows), validation, valRows);
  const score = (model: Float64Array) => fraudMetrics(predict(model, SHAPE, test, testRows), test.labels, THRESHOLD);
  const initial = initialModel();
  const coalitionLoss = Array<number>(FULL + 1).fill(loss(initial));
  const history: number[] = [];

  async function fit(mask: number, visible: boolean) {
    let model = initial;
    for (let round = 0; round < ROUNDS; round++) {
      if (visible) await progress({ stage: "local", round: round + 1, history: history.slice() });
      const updates = await Promise.all(merchants.flatMap((_, id) => mask & (1 << id) ? [update({ id, round, model })] : []));
      if (visible) await progress({ stage: "aggregate", round: round + 1, history: history.slice() });
      model = combine(model, updates);
      if (visible) history.push(loss(model));
    }
    coalitionLoss[mask] = loss(model);
    return model;
  }

  if (mode === "individual") {
    const individual: Scores[] = [];
    for (let id = 0; id < merchants.length; id++) individual.push(score(await fit(1 << id, false)));
    return { individual, coalitionLoss, history };
  }
  const shared = await fit(FULL, true);
  await progress({ stage: "valuation", round: ROUNDS, history: history.slice() });
  const individual: Scores[] = [];
  for (let mask = 1; mask < FULL; mask++) {
    const model = await fit(mask, false);
    if ((mask & (mask - 1)) === 0) individual.push(score(model));
  }
  const contribution = shapley(merchants.length, (mask) => coalitionLoss[0] - coalitionLoss[mask]);
  return { individual, shared: score(shared), coalitionLoss, history, contribution };
}

export async function browserSession(mode: Mode, progress: (step: Progress) => Promise<void>) {
  const workers: Worker[] = [];
  try {
    merchants.forEach(() => workers.push(new Worker(new URL("./merchant.worker.ts", import.meta.url), { type: "module" })));
    return await runSession(mode, (request) => new Promise((resolve, reject) => {
      const worker = workers[request.id];
      const timeout = setTimeout(() => reject(new Error("Merchant worker timed out.")), 12000);
      worker.onmessage = ({ data }: MessageEvent<Update>) => { clearTimeout(timeout); resolve(data); };
      worker.onerror = () => { clearTimeout(timeout); reject(new Error("Merchant worker could not train.")); };
      worker.postMessage(request);
    }), progress);
  } finally {
    workers.forEach((worker) => worker.terminate());
  }
}
