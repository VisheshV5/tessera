/** Every store pays the same fee to join. Tessera keeps a share; the rest is paid back by contribution. */
export const FEE = 10000; // $100 per store, in cents
export const TAKE = 0.3;

export function pot(stores: number) {
  const gross = FEE * stores;
  const kept = Math.round(gross * TAKE);
  return { gross, kept, pool: gross - kept };
}

/** Share of the payout pool a store needs to get its fee back. */
export const breakEven = (stores: number) => FEE / pot(stores).pool;

export function allocate(contributions: number[], pool = pot(contributions.length).pool) {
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
