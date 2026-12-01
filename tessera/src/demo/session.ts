import { combine, initialModel, ROUNDS, SHAPE } from "../engine/federation";
import { fraudMetrics, logLoss } from "../engine/metrics";
import { predict } from "../engine/model";
import { shapley } from "../engine/shapley";
import { benchmark, type Quality } from "./data";

export type Scores = ReturnType<typeof fraudMetrics>;
export type Mode = "individual" | "federated";
export type Progress = { stage: "local" | "aggregate" | "valuation"; round: number; history: number[] };
export interface Seat { id: number; quality: Quality }
/** One merchant's work for a round: a model checkpoint for every coalition it belongs to. */
export interface Request { id: number; round: number; quality: Quality; models: { mask: number; model: number[] }[] }
export type Reply = { mask: number; n: number; delta: number[] }[];
export const THRESHOLD = 0.3;

export async function runSession(
  mode: Mode,
  seats: Seat[],
  update: (request: Request) => Promise<Reply>,
  progress: (step: Progress) => Promise<void> = async () => {},
) {
  const validation = benchmark("validation");
  const test = benchmark("test");
  const valRows = Array.from(validation.labels.keys());
  const testRows = Array.from(test.labels.keys());
  const loss = (model: Float64Array) => logLoss(predict(model, SHAPE, validation, valRows), validation, valRows);
  const score = (model: Float64Array) => fraudMetrics(predict(model, SHAPE, test, testRows), test.labels, THRESHOLD);
  const full = (1 << seats.length) - 1;
  const masks = mode === "federated"
    ? Array.from({ length: full }, (_, i) => i + 1)
    : seats.map((_, i) => 1 << i);
  const models = new Map(masks.map((mask) => [mask, initialModel()]));
  const history: number[] = [];

  for (let round = 0; round < ROUNDS; round++) {
    await progress({ stage: "local", round: round + 1, history: history.slice() });
    const replies = await Promise.all(seats.map((seat, i) => update({
      id: seat.id, round, quality: seat.quality,
      models: masks.filter((mask) => mask & (1 << i)).map((mask) => ({ mask, model: Array.from(models.get(mask)!) })),
    })));
    await progress({ stage: "aggregate", round: round + 1, history: history.slice() });
    for (const mask of masks) {
      const members = seats.flatMap((_, i) => mask & (1 << i) ? [i] : []);
      const updates = members.map((i) => {
        const reply = replies[i].find((entry) => entry.mask === mask)!;
        return { n: reply.n, delta: Float64Array.from(reply.delta) };
      });
      models.set(mask, combine(models.get(mask)!, updates));
    }
    if (mode === "federated") history.push(loss(models.get(full)!));
  }

  const initialLoss = loss(initialModel());
  const coalitionLoss = Array.from({ length: full + 1 }, (_, mask) => models.has(mask) ? loss(models.get(mask)!) : initialLoss);
  const solo = seats.map((_, i) => models.get(1 << i)!);
  const individual = solo.map(score);
  if (mode === "individual") return { seats, individual, coalitionLoss, history, solo };
  await progress({ stage: "valuation", round: ROUNDS, history: history.slice() });
  const contribution = shapley(seats.length, (mask) => coalitionLoss[0] - coalitionLoss[mask]);
  const shared = models.get(full)!;
  return { seats, individual, shared: score(shared), sharedModel: shared, coalitionLoss, history, contribution, solo };
}

export type SessionResult = Awaited<ReturnType<typeof runSession>>;

/** Runs every merchant in its own Web Worker, so rows never leave that worker. */
export function workerPool() {
  const workers = new Map<number, Worker>();
  const queue = new Map<number, Promise<unknown>>();
  const get = (id: number) => {
    if (!workers.has(id)) workers.set(id, new Worker(new URL("./merchant.worker.ts", import.meta.url), { type: "module" }));
    return workers.get(id)!;
  };
  const update = (request: Request) => {
    const run = (queue.get(request.id) ?? Promise.resolve()).then(() => new Promise<Reply>((resolve, reject) => {
      const worker = get(request.id);
      const timeout = setTimeout(() => reject(new Error("Merchant worker timed out.")), 20000);
      worker.onmessage = ({ data }: MessageEvent<Reply>) => { clearTimeout(timeout); resolve(data); };
      worker.onerror = () => { clearTimeout(timeout); reject(new Error("Merchant worker could not train.")); };
      worker.postMessage(request);
    }));
    queue.set(request.id, run.catch(() => undefined));
    return run;
  };
  return { update, close: () => workers.forEach((worker) => worker.terminate()) };
}

export async function browserSession(mode: Mode, seats: Seat[], progress: (step: Progress) => Promise<void>) {
  const pool = workerPool();
  try {
    return await runSession(mode, seats, pool.update, progress);
  } finally {
    pool.close();
  }
}
