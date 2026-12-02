import { merchants } from "../demo/data";
import type { SessionResult } from "../demo/session";
import { allocate, breakEven, FEE, pot } from "../demo/compensation";
import { money, percent, signedMoney } from "./ui";

/** Average refund paid out on an abusive claim, used to turn catch rates into dollars. */
export const AVERAGE_REFUND = 12000;

export function Results({ result }: { result: SessionResult }) {
  const shared = result.shared!.catchRate ?? 0;
  const solo = result.individual.map((score) => score.catchRate ?? 0);
  const best = Math.max(...solo);
  const worst = Math.min(...solo);
  const saved = (rate: number) => Math.round(rate * 100) * AVERAGE_REFUND;
  return <div className="results">
    <div className="stat-row">
      <div className="stat stat-main">
        <small>Shared model</small>
        <strong>{percent(shared)}</strong>
        <span>of abusive claims caught</span>
      </div>
      <div className="stat">
        <small>Any store alone</small>
        <strong>{percent(worst)}–{percent(best)}</strong>
        <span>of abusive claims caught</span>
      </div>
      <div className="stat">
        <small>Improvement</small>
        <strong>{best ? (shared / best).toFixed(1) + "×" : "—"}</strong>
        <span>more than the best store alone</span>
      </div>
    </div>
    <p className="fine">All models are tested on the same 1,200 claims none of them trained on. In every case, only 1 in 100 genuine customers is asked for proof.</p>

    <div className="compare" role="table" aria-label="Abusive claims caught, alone and in the network">
      <div className="compare-head" role="row"><span role="columnheader">Store</span><span role="columnheader">Caught alone vs. with the network</span><span role="columnheader">Refunds stopped per 100 abusive claims</span></div>
      {result.seats.map((seat, i) => <div className="compare-row" role="row" key={seat.id}>
        <span role="cell" className="compare-name">{merchants[seat.id].name}</span>
        <span role="cell" className="bars">
          <span className="bar"><i style={{ width: percent(solo[i], 1) }}/><b>{percent(solo[i])}</b><em>alone</em></span>
          <span className="bar bar-network"><i style={{ width: percent(shared, 1) }}/><b>{percent(shared)}</b><em>network</em></span>
        </span>
        <span role="cell" className="compare-gain"><strong>{signedMoney(saved(shared) - saved(solo[i]))}</strong><small>{money(saved(solo[i]))} → {money(saved(shared))}</small></span>
      </div>)}
    </div>
    <p className="fine">Dollar figures assume an average refund of {money(AVERAGE_REFUND)}.</p>

    <details className="more">
      <summary>Full test metrics</summary>
      <div className="table-scroll" tabIndex={0} role="region" aria-label="Test metrics"><table>
        <thead><tr><th>Model</th><th>Caught at 1% false alarms</th><th>Ranking quality (PR-AUC)</th><th>Precision at 30%</th><th>Recall at 30%</th></tr></thead>
        <tbody>
          {result.seats.map((seat, i) => { const s = result.individual[i]; return <tr key={seat.id}><th scope="row">{merchants[seat.id].name} alone</th><td>{percent(s.catchRate, 1)}</td><td>{percent(s.prAuc, 1)}</td><td>{percent(s.precision, 1)}</td><td>{percent(s.recall, 1)}</td></tr>; })}
          <tr className="highlight"><th scope="row">Shared model</th><td>{percent(result.shared!.catchRate, 1)}</td><td>{percent(result.shared!.prAuc, 1)}</td><td>{percent(result.shared!.precision, 1)}</td><td>{percent(result.shared!.recall, 1)}</td></tr>
        </tbody>
      </table></div>
    </details>
  </div>;
}

export function Payouts({ result, previous }: { result: SessionResult; previous?: SessionResult }) {
  const stores = result.seats.length;
  const { gross, kept, pool } = pot(stores);
  const line = breakEven(stores);
  const payout = allocate(result.contribution!);
  const before = previous?.contribution && previous.seats.length === stores ? allocate(previous.contribution) : undefined;
  const honest = result.seats.flatMap((seat, i) => seat.quality === "clean" ? [FEE - payout.cents[i]] : []);
  const winners = result.seats.filter((_, i) => payout.cents[i] >= FEE).length;
  const lift = (result.shared!.catchRate ?? 0) / Math.max(1e-9, ...result.individual.map((score) => score.catchRate ?? 0));
  const better = `a model that catches ${lift.toFixed(1)}× as much abuse as the best store alone`;
  return <div className="payouts">
    <div className="pot" aria-label="How the pot is split">
      <div><small>{stores} stores × {money(FEE)}</small><strong>{money(gross)}</strong><span>paid in</span></div>
      <div><small>Tessera keeps 30%</small><strong>{money(kept)}</strong><span>to run the network</span></div>
      <div className="pot-main"><small>Paid back by contribution</small><strong>{money(pool)}</strong><span>break even at {percent(line, 1)}</span></div>
    </div>

    <div className="payout-list" role="table" aria-label="Payout per store">
      <div className="payout-head" role="row"><span role="columnheader">Store</span><span role="columnheader">Share of the payout pool</span><span role="columnheader">Gets back</span><span role="columnheader">Net</span></div>
      {result.seats.map((seat, i) => {
        const cents = payout.cents[i];
        const net = cents - FEE;
        const was = before && previous!.seats[i]?.id === seat.id && before.cents[i] !== cents ? before.cents[i] : undefined;
        return <div role="row" key={seat.id} className={"payout-row" + (seat.quality !== "clean" ? " cheater" : "") + (net >= 0 ? " winner" : "")}>
          <span role="cell" className="payout-name">{merchants[seat.id].name}{seat.quality !== "clean" && <em className="badge warn">cheated</em>}{net >= 0 && <em className="badge good">made money</em>}</span>
          <span role="cell" className="share">
            <span className="share-track"><i style={{ width: percent(Math.min(1, payout.shares[i] / 0.4), 1) }}/><b style={{ left: percent(line / 0.4, 1) }} title="Break-even"/></span>
            <small>{percent(payout.shares[i], 1)}</small>
          </span>
          <span role="cell" className="payout-back"><strong>{money(cents, true)}</strong>{was !== undefined && <small>was {money(was, true)}</small>}</span>
          <span role="cell" className={net >= 0 ? "net up" : "net down"}>{signedMoney(net)}</span>
        </div>;
      })}
      <div className="payout-legend"><span><b/> Break-even ({percent(line, 1)} of the pool gets a store its {money(FEE)} back)</span></div>
    </div>
    <p className="summary">{winners
      ? `${winners} ${winners > 1 ? "stores" : "store"} made money, and every honest store got ${better} for at most ${money(Math.max(...honest))} net.`
      : `Every store got ${better}, for a net cost of ${money(Math.max(0, Math.min(...honest)))} to ${money(Math.max(...honest))} instead of the full ${money(FEE)}.`}</p>
  </div>;
}

export function HowValued({ result }: { result: SessionResult }) {
  const values = result.coalitionValue;
  const names = (mask: number) => result.seats.filter((_, i) => mask & (1 << i)).map((seat) => merchants[seat.id].short).join(" + ") || "No stores (untrained model)";
  const rows = values.map((value, mask) => ({ mask, value })).sort((a, b) => b.value - a.value);
  return <details className="more">
    <summary>How contribution is measured</summary>
    <p>Tessera trains a model for every combination of stores ({values.length} in all) and scores each one on held-out claims. A store’s <strong>Shapley value</strong> is the average improvement it adds when it joins, taken over every order the stores could have joined in. The payout pool is split in proportion to positive Shapley values, and a store that made the model worse gets nothing. Nobody has to look at anyone’s claims to work this out.</p>
    <div className="table-scroll" tabIndex={0} role="region" aria-label="Every combination of stores"><table>
      <thead><tr><th>Stores in the model</th><th>Ranking quality on held-out claims</th></tr></thead>
      <tbody>{rows.map(({ mask, value }) => <tr key={mask}><th scope="row">{names(mask)}</th><td>{percent(value, 1)}</td></tr>)}</tbody>
    </table></div>
  </details>;
}
