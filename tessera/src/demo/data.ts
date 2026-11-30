import type { Dataset } from "../engine/data";
import { Rng, seedFrom } from "../engine/rng";

export const merchants = [
  { name: "Fieldwork", category: "Outdoor goods", size: 768, signal: "Rapid repeat orders" },
  { name: "Parcel Studio", category: "Home & design", size: 640, signal: "Address mismatch" },
  { name: "Common Thread", category: "Apparel", size: 512, signal: "Unfamiliar devices" },
];
export const features = ["Order velocity", "Address risk", "Device risk", "Basket value", "Account recency", "Checkout risk"];
export const bands = ["Low", "Moderate", "Elevated", "High"];

function generate(seed: number, size: number, market?: number): Dataset {
  const rng = new Rng(seed);
  const labels = new Int8Array(size);
  const fp = Array.from({ length: size }, (_, row) => {
    const store = market ?? rng.int(3);
    const fraud = rng.next() < [0.08, 0.10, 0.12][store];
    labels[row] = Number(fraud);
    // Each store sees a different mixture of three fraud patterns.
    const mode = rng.next() < (market === undefined ? 0 : 0.95) ? store : rng.int(3);
    return Uint16Array.from(features, (_, feature) => {
      const signal = feature === mode ? 0.82 : feature === mode + 3 ? 0.60 : 0;
      const risk = fraud && rng.next() < signal ? 2 + rng.int(2) : rng.int(4);
      return feature * 4 + risk;
    });
  });
  return { tasks: ["fraud"], nBits: features.length * bands.length, fp, labels };
}

export function merchantData(id: number) {
  return generate(seedFrom(73, 0, id), merchants[id].size, id);
}

export function benchmark(split: "validation" | "test") {
  return generate(seedFrom(73, split === "validation" ? 1 : 2), 1200);
}
