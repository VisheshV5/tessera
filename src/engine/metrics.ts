import type { Dataset } from "./data";
import { detLog } from "./detmath";

/** Mean binary cross-entropy over labeled entries. Deterministic (detLog), used for contribution scoring. */
export function logLoss(probs: Float64Array, ds: Dataset, idx: readonly number[]): number {
  const T = ds.tasks.length;
  let sum = 0;
  let count = 0;
  idx.forEach((m, r) => {
    for (let t = 0; t < T; t++) {
      const y = ds.labels[m * T + t];
      if (y < 0) continue;
      const p = Math.min(1 - 1e-7, Math.max(1e-7, probs[r * T + t]));
      sum -= y === 1 ? detLog(p) : detLog(1 - p);
      count++;
    }
  });
  return count ? sum / count : 0;
}

/** Share of fraud flagged when at most `alarmRate` of legitimate orders are flagged. */
export function catchRate(scores: Float64Array, labels: Int8Array, alarmRate = 0.01) {
  const legit = Array.from(labels.keys()).filter((i) => !labels[i]).map((i) => scores[i]).sort((a, b) => b - a);
  const fraud = Array.from(labels.keys()).filter((i) => labels[i]).map((i) => scores[i]);
  if (!fraud.length) return null;
  // Only alert strictly above the score of the first legitimate order past the budget.
  const cutoff = legit[Math.floor(alarmRate * legit.length)] ?? -Infinity;
  return fraud.filter((score) => score > cutoff).length / fraud.length;
}

/** Stepwise area under the precision–recall curve (average precision), grouping ties. */
export function fraudMetrics(scores: Float64Array, labels: Int8Array, threshold: number) {
  let tp = 0, fp = 0, tn = 0, fn = 0;
  labels.forEach((label, i) => {
    const flagged = scores[i] >= threshold;
    if (label === 1 && flagged) tp++;
    if (label === 0 && flagged) fp++;
    if (label === 0 && !flagged) tn++;
    if (label === 1 && !flagged) fn++;
  });
  const precision = tp / (tp + fp || 1);
  const recall = tp / (tp + fn || 1);
  const order = Array.from(labels.keys()).sort((a, b) => scores[b] - scores[a]);
  let hits = 0, prAuc = 0;
  for (let start = 0; start < order.length;) {
    let end = start;
    let newHits = 0;
    do {
      newHits += labels[order[end++]];
    } while (end < order.length && scores[order[end]] === scores[order[start]]);
    hits += newHits;
    prAuc += newHits * hits / end;
    start = end;
  }
  return { precision, recall, f1: 2 * tp / (2 * tp + fp + fn || 1), prAuc: tp + fn ? prAuc / (tp + fn) : null,
    fpr: fp / (fp + tn || 1), tp, fp, tn, fn, catchRate: catchRate(scores, labels) };
}
