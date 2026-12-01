import { useState } from "react";
import { merchants, qualities } from "../demo/data";
import { THRESHOLD, type Scores, type Seat } from "../demo/session";
import { allocate, FEE, GROSS, POOL } from "../demo/compensation";

export const percent = (value: number | null | undefined) => value === null || value === undefined ? "—" : (100 * value).toFixed(1) + "%";
export const money = (cents: number) => {
  const digits = cents % 100 ? 2 : 0;
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: digits, maximumFractionDigits: digits }).format(cents / 100);
};
const signed = (value: number) => (value >= 0 ? "+" : "") + value.toFixed(4);
const qualityLabel = (seat: Seat) => seat.quality === "clean" ? "" : ` (${qualities.find((q) => q.value === seat.quality)!.label.toLowerCase()})`;
export const seatName = (seat: Seat) => merchants[seat.id].name + qualityLabel(seat);

interface Entry { name: string; score: Scores; shared?: boolean }
function entriesFor(seats: Seat[], models: Scores[], shared?: Scores): Entry[] {
  const entries: Entry[] = models.map((score, i) => ({ name: seatName(seats[i]), score }));
  if (shared) entries.push({ name: "Shared network model", score: shared, shared: true });
  return entries;
}

export function Performance({ seats, models, shared }: { seats: Seat[]; models: Scores[]; shared?: Scores }) {
  const [selection, setSelection] = useState("shared");
  const entries = entriesFor(seats, models, shared);
  const current = (selection === "shared" && shared ? entries.at(-1) : entries[Number(selection)]) ?? entries[0];
  const best = Math.max(0, ...models.map((score) => score.catchRate ?? 0));
  return <section className="panel" id="performance">
    <h2>Model performance</h2>
    <p>Every model is scored on the same 1,200 held-out test orders that no merchant trained on. The headline is the <strong>catch rate</strong>: the share of fraudulent orders flagged while only 1% of legitimate customers get a false alarm.</p>
    {entries.length ? <>
      {shared && best > 0 && <div className="headline">
        <strong>{((shared.catchRate ?? 0) / best).toFixed(1)}×</strong>
        <span>the shared model catches {percent(shared.catchRate)} of fraud. The best store on its own catches {percent(best)}.</span>
      </div>}
      <div className="comparison" aria-label="Catch rate comparison">{entries.map(({ name, score, shared: isShared }) => <div key={name} className={isShared ? "shared-row" : ""}>
        <span>{name}</span><meter value={score.catchRate ?? 0} max={1} aria-label={name + " catch rate"}/><strong>{percent(score.catchRate)}</strong>
      </div>)}</div>
      <div className="table-scroll" tabIndex={0} role="region" aria-label="Test metrics"><table><thead><tr><th>Model</th><th>Catch rate</th><th>PR-AUC</th><th>Precision</th><th>Recall</th><th>False positive rate</th></tr></thead>
      <tbody>{entries.map(({ name, score }) => <tr key={name}><th scope="row">{name}</th>{[score.catchRate, score.prAuc, score.precision, score.recall, score.fpr].map((value, i) => <td key={i}>{percent(value)}</td>)}</tr>)}</tbody></table></div>
      <p className="note">Precision, recall and false positive rate use a fixed {percent(THRESHOLD)} alert threshold. PR-AUC averages precision across all thresholds.</p>
      <div className="matrix-head"><h3>Confusion matrix</h3><label>Model <select value={selection === "shared" && !shared ? "0" : selection} onChange={(event) => setSelection(event.target.value)}>
        {models.map((_, i) => <option value={i} key={i}>{entries[i].name}</option>)}{shared && <option value="shared">Shared network model</option>}
      </select></label></div>
      <table className="matrix"><thead><tr><th>Actual outcome</th><th>Flagged</th><th>Cleared</th></tr></thead>
      <tbody><tr><th scope="row">Fraud</th><td>{current.score.tp} true positives</td><td>{current.score.fn} false negatives</td></tr>
      <tr><th scope="row">Legitimate</th><td>{current.score.fp} false positives</td><td>{current.score.tn} true negatives</td></tr></tbody></table>
    </> : <div className="empty">Train individual models or run the federation to calculate test metrics.</div>}
  </section>;
}

export function Impact({ seats, models, shared }: { seats: Seat[]; models: Scores[]; shared?: Scores }) {
  const [loss, setLoss] = useState(200);
  if (!shared) return null;
  const prevented = (score: Scores) => Math.round((score.catchRate ?? 0) * 100 * loss) * 100;
  const max = prevented(shared);
  return <section className="panel" id="impact">
    <div className="panel-heading"><h2>What it’s worth</h2><label className="inline-input">Average loss per fraudulent order <span>$<input type="number" min={1} max={100000} value={loss} onChange={(event) => setLoss(Math.max(1, Math.min(100000, Number(event.target.value) || 1)))}/></span></label></div>
    <p>Losses prevented for every 100 fraudulent orders a store receives, at the same 1% false-alarm rate. A loss covers the goods shipped plus the chargeback fee.</p>
    <div className="impact-grid">{models.map((score, i) => {
      const gain = max - prevented(score);
      return <div key={i}>
        <small>{seatName(seats[i])}</small>
        <span>Alone: <strong>{money(prevented(score))}</strong></span>
        <span>In the network: <strong>{money(max)}</strong></span>
        <em className={gain > 0 ? "gain" : ""}>{gain >= 0 ? "+" : "−"}{money(Math.abs(gain))} per 100 fraud attempts</em>
      </div>;
    })}</div>
  </section>;
}

export function Valuation({ seats, contribution, losses, visible, previous }: {
  seats: Seat[]; contribution?: number[]; losses: number[];
  visible: "both" | "contributions" | "earnings" | "neither"; previous?: { seats: Seat[]; contribution: number[] };
}) {
  const payout = contribution && allocate(contribution);
  const before = previous && allocate(previous.contribution);
  const full = losses.length - 1;
  return <>
    <section className="panel" id="contributions" hidden={visible !== "both" && visible !== "contributions"}><h2>Contribution analytics</h2>
      <p>Exact Shapley values average each merchant’s marginal improvement in validation log loss over every order in which merchants could have joined. Positive values mean that merchant’s data made the shared model better. The empty coalition uses the initial checkpoint.</p>
      {contribution && payout ? <><div className="table-scroll" tabIndex={0} role="region" aria-label="Contribution breakdown">
        <table><thead><tr><th>Merchant</th><th>Shapley value</th><th>Loss change if removed</th><th>Allocation share</th></tr></thead>
        <tbody>{seats.map((seat, i) => <tr key={i} className={contribution[i] <= 0 ? "negative" : ""}><th scope="row">{seatName(seat)}</th><td>{signed(contribution[i])}</td><td>{signed(losses[full ^ (1 << i)] - losses[full])}</td><td>{percent(payout.shares[i])}</td></tr>)}</tbody></table>
      </div><details><summary>Inspect all {losses.length} coalition scores</summary><div className="table-scroll"><table><thead><tr><th>Coalition</th><th>Validation log loss</th><th>Gain over initial model</th></tr></thead>
        <tbody>{losses.map((loss, mask) => <tr key={mask}><th scope="row">{seats.filter((_, i) => mask & (1 << i)).map((seat) => merchants[seat.id].name).join(" + ") || "Empty"}</th><td>{loss.toFixed(4)}</td><td>{signed(losses[0] - loss)}</td></tr>)}</tbody></table></div></details></> : <div className="empty">Complete a federated session to value every coalition.</div>}
    </section>
    <section className="panel" id="earnings" hidden={visible !== "both" && visible !== "earnings"}><div className="panel-heading"><h2>Earnings and compensation</h2><span className="tag">SIMULATED PAYMENTS</span></div>
      <div className="summary"><div><small>Model revenue</small><strong>{money(GROSS)}</strong></div><div><small>Platform fee · 15%</small><strong>{money(FEE)}</strong></div><div><small>Paid to merchants</small><strong>{money(POOL)}</strong></div></div>
      <p>Positive Shapley values determine the allocation. Merchants whose data made the model worse earn $0. Stripe Connect is planned for verified business accounts and payouts.</p>
      {payout ? <>
        <div className="payout-bars">{seats.map((seat, i) => <div key={i} className={payout.cents[i] ? "" : "zero"}>
          <span>{seatName(seat)}</span><meter value={payout.cents[i]} max={POOL} aria-label={seatName(seat) + " payout"}/><strong>{money(payout.cents[i])}</strong>
          {before && previous!.seats[i]?.id === seat.id && before.cents[i] !== payout.cents[i] && <small>was {money(before.cents[i])}</small>}
        </div>)}</div>
        <details><summary>Simulated transaction history</summary><div className="table-scroll" tabIndex={0} role="region" aria-label="Simulated transaction history"><table><thead><tr><th>Event</th><th>Account</th><th>Amount</th><th>Status</th></tr></thead>
        <tbody><tr><th scope="row">Model revenue</th><td>Fraud network</td><td>{money(GROSS)}</td><td>Simulated receipt</td></tr><tr><th scope="row">Platform fee</th><td>Tessera</td><td>{money(FEE)}</td><td>Simulated retention</td></tr>
        {seats.map((seat, i) => <tr key={i}><th scope="row">Merchant allocation</th><td>{seatName(seat)}</td><td>{money(payout.cents[i])}</td><td>{payout.cents[i] > 0 ? "Simulated · pending" : "No allocation"}</td></tr>)}
        </tbody></table></div></details>{payout.unallocated > 0 && <p>Unallocated balance {money(payout.unallocated)}</p>}</> : <div className="empty">A completed federation unlocks the simulated payout breakdown.</div>}
    </section>
  </>;
}
