import type { Dataset } from "../engine/data";
import { Rng, seedFrom } from "../engine/rng";

export type Quality = "clean" | "noisy" | "poisoned";

/** Five simulated online stores. Each row is one refund or return claim with its confirmed outcome. */
export const merchants = [
  { name: "Northline Apparel", short: "Northline", category: "Fashion", size: 768, sees: "Serial refunders on fresh accounts" },
  { name: "Ember & Oak", short: "Ember & Oak", category: "Home goods", size: 512, sees: "“Never arrived” claims on unproven deliveries" },
  { name: "Halden Audio", short: "Halden", category: "Electronics", size: 640, sees: "Refund rings sharing devices on big orders" },
  { name: "Juniper Beauty", short: "Juniper", category: "Beauty", size: 256, sees: "Serial refunders, like Northline" },
  { name: "Trailhead Supply", short: "Trailhead", category: "Outdoor", size: 224, sees: "“Never arrived” claims, like Ember & Oak" },
];

/** Each signal has four levels, from least to most suspicious. */
export const signals = [
  { name: "Past refund claims", levels: ["None", "1", "2–3", "4 or more"] },
  { name: "Account age", levels: ["Over 2 years", "6–24 months", "1–6 months", "Under 30 days"] },
  { name: "Order value", levels: ["Under $50", "$50–150", "$150–400", "Over $400"] },
  { name: "Delivery proof", levels: ["Photo and GPS", "GPS only", "Carrier scan", "None"] },
  { name: "Time to claim", levels: ["Over 3 days", "1–3 days", "Same day", "Within 1 hour"] },
  { name: "Accounts on device", levels: ["Just this one", "2", "3–5", "6 or more"] },
];
export const LEVELS = 4;

export const qualities: { value: Quality; label: string; text: string }[] = [
  { value: "clean", label: "Honest", text: "Outcomes recorded accurately" },
  { value: "noisy", label: "Sloppy", text: "A third of outcomes are wrong" },
  { value: "poisoned", label: "Cheating", text: "Abuse relabeled as genuine" },
];

/** Each abuse pattern raises two signals together. Most stores mostly see one pattern. */
export const patterns = [
  [0, 1], // serial refunders on fresh accounts
  [3, 4], // "never arrived" claims filed fast on unproven deliveries
  [2, 5], // refund rings: many accounts on one device, high-value orders
];
const storePattern = [0, 1, 2, 0, 1];
const LEVEL_ODDS = [0.62, 0.33, 0.04, 0.01];
const ABUSE_RATE = 0.1;

function level(rng: Rng) {
  let u = rng.next();
  for (let i = 0; i < LEVEL_ODDS.length - 1; i++) if ((u -= LEVEL_ODDS[i]) < 0) return i;
  return LEVEL_ODDS.length - 1;
}

function generate(seed: number, size: number, store?: number): Dataset {
  const rng = new Rng(seed);
  const labels = new Int8Array(size);
  const fp = Array.from({ length: size }, (_, row) => {
    const abuse = rng.next() < ABUSE_RATE;
    labels[row] = Number(abuse);
    const levels = signals.map(() => level(rng));
    if (abuse) {
      const own = store !== undefined ? storePattern[store] : -1;
      const pattern = patterns[own >= 0 && rng.next() < 0.98 ? own : rng.int(patterns.length)];
      for (const signal of pattern) if (rng.next() < 0.96) levels[signal] = 2 + rng.int(2);
    }
    return encode(levels);
  });
  return { tasks: ["abuse"], nBits: signals.length * LEVELS, fp, labels };
}

/** Claims a store keeps on its own systems, with optional damage to its recorded outcomes. */
export function merchantData(id: number, quality: Quality = "clean") {
  const data = generate(seedFrom(73, 0, id), merchants[id].size, id);
  if (quality === "clean") return data;
  const rng = new Rng(seedFrom(73, 9, id));
  const labels = Int8Array.from(data.labels);
  if (quality === "noisy") {
    labels.forEach((label, i) => { if (rng.next() < 0.33) labels[i] = 1 - label; });
  } else {
    // Hide real abuse as genuine and blame the same number of genuine customers.
    let blamed = 0;
    labels.forEach((label, i) => { if (label) { labels[i] = 0; blamed++; } });
    for (const i of rng.shuffle(Array.from(labels.keys()))) {
      if (!blamed) break;
      if (!data.labels[i]) { labels[i] = 1; blamed--; }
    }
  }
  return { ...data, labels };
}

/** Held-out claims from across the network, used to score and value every model. */
export function benchmark(split: "validation" | "test") {
  return generate(seedFrom(73, split === "validation" ? 1 : 2), 1200);
}

/** One claim's signal levels in the encoding the model trains on. */
export function encode(levels: number[]) {
  return Uint16Array.from(levels, (value, signal) => signal * LEVELS + value);
}
export const decode = (row: Uint16Array) => Array.from(row, (bit) => bit % LEVELS);
