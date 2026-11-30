export const GROSS = 120000;
export const FEE = 18000;
export const POOL = GROSS - FEE;

export function allocate(contributions: number[], pool = POOL) {
  const positive = contributions.map((value) => Math.max(0, value));
  const total = positive.reduce((sum, value) => sum + value, 0);
  if (total === 0) return { cents: contributions.map(() => 0), shares: contributions.map(() => 0), unallocated: pool };
  const shares = positive.map((value) => value / total);
  const exact = shares.map((share) => share * pool);
  const cents = exact.map(Math.floor);
  const remaining = pool - cents.reduce((sum, value) => sum + value, 0);
  const order = exact.map((value, i) => ({ i, fraction: value - cents[i] }))
    .sort((a, b) => b.fraction - a.fraction || a.i - b.i);
  order.slice(0, remaining).forEach(({ i }) => cents[i]++);
  return { cents, shares, unallocated: 0 };
}
