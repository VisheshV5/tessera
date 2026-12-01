import type { Dataset } from "../engine/data";
import { Rng, seedFrom } from "../engine/rng";

export type Quality = "clean" | "noisy" | "poisoned";

export const merchants = [
  { name: "Fieldwork", category: "Outdoor goods", size: 768, signal: "Rapid repeat orders from new accounts" },
  { name: "Parcel Studio", category: "Home & design", size: 640, signal: "Address mismatch on large baskets" },
  { name: "Common Thread", category: "Apparel", size: 512, signal: "Unfamiliar devices with checkout retries" },
  { name: "Quickship Outlet", category: "Electronics", size: 288, signal: "A little of every pattern" },
];
export const features = ["Order velocity", "Address risk", "Device risk", "Basket value", "Account recency", "Checkout risk"];
export const bands = ["Low", "Moderate", "Elevated", "High"];
export const qualities: { value: Quality; label: string; text: string }[] = [
  { value: "clean", label: "Clean", text: "Accurate fraud labels" },
  { value: "noisy", label: "Noisy", text: "A third of labels are wrong" },
  { value: "poisoned", label: "Poisoned", text: "Fraud deliberately labeled legitimate" },
];

/** Each fraud pattern raises two signals together. A merchant mostly sees one pattern. */
export const patterns = [[0, 4], [1, 3], [2, 5]];
const GENERALIST = 3;
const BAND_ODDS = [0.6, 0.32, 0.06, 0.02];

function band(rng: Rng) {
  let u = rng.next();
  for (let i = 0; i < BAND_ODDS.length - 1; i++) if ((u -= BAND_ODDS[i]) < 0) return i;
  return BAND_ODDS.length - 1;
}

function generate(seed: number, size: number, store?: number): Dataset {
  const rng = new Rng(seed);
  const labels = new Int8Array(size);
  const fp = Array.from({ length: size }, (_, row) => {
    const fraud = rng.next() < 0.1;
    labels[row] = Number(fraud);
    const bins = Array.from(features, () => band(rng));
    if (fraud) {
      const own = store !== undefined && store !== GENERALIST && rng.next() < 0.92;
      const pattern = patterns[own ? store : rng.int(patterns.length)];
      for (const feature of pattern) if (rng.next() < 0.93) bins[feature] = 2 + rng.int(2);
    }
    return Uint16Array.from(bins, (value, feature) => feature * bands.length + value);
  });
  return { tasks: ["fraud"], nBits: features.length * bands.length, fp, labels };
}

/** Training rows a merchant keeps on its own systems, with optional label damage. */
export function merchantData(id: number, quality: Quality = "clean") {
  const data = generate(seedFrom(73, 0, id), merchants[id].size, id);
  if (quality === "clean") return data;
  const rng = new Rng(seedFrom(73, 9, id));
  const labels = Int8Array.from(data.labels);
  if (quality === "noisy") {
    labels.forEach((label, i) => { if (rng.next() < 0.33) labels[i] = 1 - label; });
  } else {
    // Hide real fraud as legitimate and blame the same number of honest orders.
    let blamed = 0;
    labels.forEach((label, i) => { if (label) { labels[i] = 0; blamed++; } });
    for (const i of rng.shuffle(Array.from(labels.keys()))) {
      if (!blamed) break;
      if (!data.labels[i]) { labels[i] = 1; blamed--; }
    }
  }
  return { ...data, labels };
}

export function benchmark(split: "validation" | "test") {
  return generate(seedFrom(73, split === "validation" ? 1 : 2), 1200);
}

/** A single order in the same binned encoding the model trains on. */
export function encode(order: number[]) {
  return Uint16Array.from(order, (value, feature) => feature * bands.length + value);
}
