import { useState } from "react";
import { bands, features, merchantData, merchants } from "../demo/data";
import { browserSession, THRESHOLD, type Mode, type Progress, type Scores } from "../demo/session";
import { allocate, FEE, GROSS, POOL } from "../demo/compensation";
import { ROUNDS } from "../engine/federation";
import { Architecture } from "./Architecture";

const percent = (value: number | null) => value === null ? "—" : (100 * value).toFixed(1) + "%";
const money = (cents: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(cents / 100);
const signed = (value: number) => (value >= 0 ? "+" : "") + value.toFixed(4);

function Datasets() {
  const [displayData] = useState(() => merchants.map((_, id) => merchantData(id)));
  const [active, setActive] = useState(0);
  const [offset, setOffset] = useState(0);
  const data = displayData[active];
  return <section className="panel" id="datasets">
    <h2>Merchant datasets</h2><p>Select a simulated merchant to inspect its synthetic training rows.</p>
    <div className="merchant-grid">{merchants.map((merchant, i) => {
      const rows = displayData[i].labels;
      const fraud = rows.reduce((sum, value) => sum + value, 0);
      return <button key={merchant.name} className={active === i ? "merchant selected" : "merchant"} aria-pressed={active === i} onClick={() => { setActive(i); setOffset(0); }}>
        <span>{merchant.category}</span><strong>{merchant.name}</strong><span>{rows.length - fraud} legitimate · {fraud} fraud</span><small>Common signal: {merchant.signal}</small>
      </button>;
    })}</div>
    <div className="table-scroll" tabIndex={0} role="region" aria-label="Synthetic training rows"><table>
      <thead><tr><th>Order</th>{features.map((feature) => <th key={feature}>{feature}</th>)}<th>Outcome</th></tr></thead>
      <tbody>{data.fp.slice(offset, offset + 5).map((row, index) => <tr key={offset + index}>
        <th scope="row">{active + 1}-{String(offset + index + 1).padStart(4, "0")}</th>
        {Array.from(row, (band, i) => <td key={i}>{bands[band % bands.length]}</td>)}
        <td>{data.labels[offset + index] ? <strong className="fraud">Fraud</strong> : "Legitimate"}</td>
      </tr>)}</tbody>
    </table></div>
    <div className="pager"><span>Rows {offset + 1}–{Math.min(offset + 5, data.labels.length)} of {data.labels.length}</span>
      <button className="button small" disabled={!offset} onClick={() => setOffset(offset - 5)}>Previous</button>
      <button className="button small" disabled={offset + 5 >= data.labels.length} onClick={() => setOffset(offset + 5)}>Next</button>
    </div>
    <div className="walkthrough-next"><a className="button primary" href="#training">Continue to training</a></div>
  </section>;
}

function Performance({ models, shared }: { models: Scores[]; shared?: Scores }) {
  const [selection, setSelection] = useState("shared");
  const entries = models.map((score, i) => ({ name: merchants[i].name, score }));
  if (shared) entries.push({ name: "Collaborative model", score: shared });
  const current = (selection === "shared" && shared ? entries.at(-1) : entries[Number(selection)]) ?? entries[0];
  return <section className="panel" id="performance">
    <h2>Model performance</h2><p>All models use the same 1,200 held-out test transactions. Classification metrics use a fixed {percent(THRESHOLD)} alert threshold. PR-AUC uses average precision across all thresholds.</p>
    {entries.length ? <>
      <div className="comparison" aria-label="PR-AUC comparison">{entries.map(({ name, score }) => <div key={name}><span>{name}</span><meter value={score.prAuc ?? 0} max={1} aria-label={name + " PR-AUC"}/><strong>{percent(score.prAuc)}</strong></div>)}</div>
      <div className="table-scroll" tabIndex={0} role="region" aria-label="Test metrics"><table><thead><tr><th>Model</th><th>Precision</th><th>Recall</th><th>F1</th><th>PR-AUC</th><th>False positive rate</th></tr></thead>
      <tbody>{entries.map(({ name, score }) => <tr key={name}><th scope="row">{name}</th>{[score.precision, score.recall, score.f1, score.prAuc, score.fpr].map((value, i) => <td key={i}>{percent(value)}</td>)}</tr>)}</tbody></table></div>
      <div className="matrix-head"><h3>Confusion matrix</h3><label>Model <select value={selection === "shared" && !shared ? "0" : selection} onChange={(event) => setSelection(event.target.value)}>
        {models.map((_, i) => <option value={i} key={merchants[i].name}>{merchants[i].name}</option>)}{shared && <option value="shared">Collaborative model</option>}
      </select></label></div>
      <table className="matrix"><thead><tr><th>Actual outcome</th><th>Flagged</th><th>Cleared</th></tr></thead>
      <tbody><tr><th scope="row">Fraud</th><td>{current.score.tp} true positives</td><td>{current.score.fn} false negatives</td></tr>
      <tr><th scope="row">Legitimate</th><td>{current.score.fp} false positives</td><td>{current.score.tn} true negatives</td></tr></tbody></table>
      <div className="walkthrough-next">{shared
        ? <a className="button" href="#contributions">See what each merchant contributed</a>
        : <a className="button primary" href="#training">Continue to federated training</a>}</div>
    </> : <div className="empty">Train individual models or run the federation to calculate test metrics.</div>}
  </section>;
}

function Valuation({ contribution, losses }: { contribution?: number[]; losses: number[] }) {
  const payout = contribution && allocate(contribution);
  const full = losses.length - 1;
  return <>
    <section className="panel" id="contributions"><h2>Contribution analytics</h2>
      <p>Exact Shapley values average each merchant’s marginal improvement in validation log loss over every joining order. Positive values mean lower loss. The empty coalition uses the initial checkpoint.</p>
      {contribution && payout ? <><div className="table-scroll" tabIndex={0} role="region" aria-label="Contribution breakdown">
        <table><thead><tr><th>Merchant</th><th>Shapley value</th><th>Loss change if removed</th><th>Allocation share</th></tr></thead>
        <tbody>{merchants.map(({ name }, i) => <tr key={name}><th scope="row">{name}</th><td>{signed(contribution[i])}</td><td>{signed(losses[full ^ (1 << i)] - losses[full])}</td><td>{percent(payout.shares[i])}</td></tr>)}</tbody></table>
      </div><details><summary>Inspect all eight coalition scores</summary><table><thead><tr><th>Coalition</th><th>Validation log loss</th><th>Gain over initial model</th></tr></thead>
        <tbody>{losses.map((loss, mask) => <tr key={mask}><th scope="row">{merchants.filter((_, i) => mask & (1 << i)).map(({ name }) => name).join(" + ") || "Empty"}</th><td>{loss.toFixed(4)}</td><td>{signed(losses[0] - loss)}</td></tr>)}</tbody></table></details>
        <div className="walkthrough-next"><a className="button" href="#earnings">See simulated payouts</a></div></> : <div className="empty">Complete a federated session to value all eight coalitions.</div>}
    </section>
    <section className="panel" id="earnings"><div className="panel-heading"><h2>Earnings and compensation</h2><span className="tag">SIMULATED PAYMENTS</span></div>
      <div className="summary"><div><small>Hypothetical revenue</small><strong>{money(GROSS)}</strong></div><div><small>Platform fee · 15%</small><strong>{money(FEE)}</strong></div><div><small>Distributable revenue</small><strong>{money(POOL)}</strong></div></div>
      <p>Positive Shapley values determine the allocation. Zero and negative values earn $0. If all values are non-positive, the pool stays unallocated. Stripe Connect is planned for verified business accounts and payouts.</p>
      {payout ? <><h3>Simulated transaction history</h3><div className="table-scroll" tabIndex={0} role="region" aria-label="Simulated transaction history"><table><thead><tr><th>Event</th><th>Account</th><th>Amount</th><th>Status</th></tr></thead>
      <tbody><tr><th scope="row">Model revenue</th><td>Fraud network</td><td>{money(GROSS)}</td><td>Simulated receipt</td></tr><tr><th scope="row">Platform fee</th><td>Tessera</td><td>{money(FEE)}</td><td>Simulated retention</td></tr>
      {merchants.map(({ name }, i) => <tr key={name}><th scope="row">Merchant allocation</th><td>{name}</td><td>{money(payout.cents[i])}</td><td>{payout.cents[i] > 0 ? "Simulated · pending" : "No allocation"}</td></tr>)}
      </tbody></table></div>{payout.unallocated > 0 && <p>Unallocated balance {money(payout.unallocated)}</p>}</> : <div className="empty">A completed federation unlocks the simulated payout breakdown.</div>}
    </section>
  </>;
}

export default function Dashboard() {
  const [busy, setBusy] = useState<Mode>();
  const [progress, setProgress] = useState<Progress>();
  const [models, setModels] = useState<Scores[]>([]);
  const [result, setResult] = useState<Awaited<ReturnType<typeof browserSession>>>();
  const [error, setError] = useState("");
  const [sessions, setSessions] = useState<Mode[]>([]);

  async function run(mode: Mode) {
    setBusy(mode);
    setError("");
    setProgress(undefined);
    try {
      const output = await browserSession(mode, async (step) => {
        setProgress(step);
        // Briefly expose real phase transitions so reviewers can follow each round.
        if (step.stage !== "valuation") await new Promise((resolve) => setTimeout(resolve, 140));
      });
      setModels(output.individual);
      setSessions((previous) => [...previous, mode]);
      if (mode === "federated") setResult(output);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "The training session failed.");
    } finally {
      setBusy(undefined);
    }
  }

  const status = busy === "individual" ? "Training each merchant’s independent model…" : busy === "federated"
    ? progress?.stage === "valuation" ? "Training remaining coalitions for exact Shapley valuation…"
      : progress ? `Round ${progress.round} of ${ROUNDS} · ${progress.stage === "local" ? "Training in merchant workers" : "Aggregating model updates"}` : "Starting merchant workers…"
    : sessions.length ? sessions.at(-1) === "federated" ? "Federated session complete" : "Individual models ready" : "Ready to train";
  const history = busy === "federated" ? progress?.history ?? [] : result?.history ?? [];
  return <main className="wrap dashboard">
    <div className="dash-title"><div className="eyebrow">TRAINING NETWORK</div><h1>E-commerce fraud detection</h1><p>Explore three synthetic datasets, train fraud models, and see what each merchant contributes to the shared model.</p></div>
    <nav className="panel walkthrough" aria-labelledby="walkthrough-title">
      <h2 id="walkthrough-title">Demo walkthrough</h2>
      <ol>
        <li><a href="#datasets">Inspect merchant data</a><p>Select a merchant to see what its model learns from.</p></li>
        <li><a href="#training">Train the models</a><p>Run federated training to calculate both the individual baselines and the shared model.</p></li>
        <li><a href="#performance">Review the outcome</a><p>Compare model performance, then follow each contribution to its simulated payout.</p></li>
      </ol>
    </nav>
    <div className="dash-grid">
      <aside aria-label="Dashboard sections"><nav><a href="#training">Training sessions</a><a href="#datasets">Merchant datasets</a><a href="#performance">Model performance</a><a href="#contributions">Contribution analytics</a><a href="#earnings">Earnings</a><a href="#privacy">Privacy and security</a></nav></aside>
      <div className="dash-content">
        <Datasets/>
        <section className="panel" id="training" tabIndex={-1}>
          <div className="panel-heading"><h2>Training sessions</h2><span className="tag"><span className="dot"/> BROWSER DEMO</span></div>
          <div className="summary"><div><small>Simulated merchants</small><strong>{merchants.length}</strong></div><div><small>Local training rows</small><strong>{merchants.reduce((sum, merchant) => sum + merchant.size, 0).toLocaleString("en-US")}</strong></div><div><small>Federated rounds</small><strong>{ROUNDS}</strong></div></div>
          <div className="actions"><button className="button" disabled={!!busy} onClick={() => void run("individual")}>Train individual models</button><button className="button primary" disabled={!!busy} onClick={() => void run("federated")}>Run federated training</button></div>
          <div className="training-status" role="status"><span className={busy ? "dot pulse" : "dot"}/>{status}</div>
          {!busy && (result?.shared
            ? <a className="button primary" href="#performance">Compare trained models</a>
            : models.length > 0
              ? <a className="button" href="#performance">Review individual results</a>
              : <p>Start with individual models to see the baselines first, or run the federation to train and compare all models in one go.</p>)}
          {error && <p role="alert">{error} Try starting the session again.</p>}
          {(busy === "federated" || result) && <progress aria-label="Completed federated rounds" value={history.length} max={ROUNDS}/>}
          {history.length > 0 && <details open><summary>Validation loss by round</summary><div className="comparison">{history.map((loss, i) => <div key={i}><span>Round {i + 1}</span><meter aria-label={`Round ${i + 1} validation log loss`} value={loss} max={Math.max(...history) * 1.1}/><strong>{loss.toFixed(4)}</strong></div>)}</div></details>}
          {sessions.length > 0 && <details><summary>Session history · {sessions.length} complete</summary><ol>{sessions.map((mode, i) => <li key={i}>{mode === "federated" ? "Federated training and coalition valuation" : "Individual baseline training"}</li>)}</ol></details>}
        </section>
        <Performance models={models} shared={result?.shared}/>
        <Valuation contribution={result?.contribution} losses={result?.coalitionLoss ?? []}/>
        <section className="panel" id="privacy"><h2>Privacy and security</h2>
          <p>In this demo, merchant workers and the coordinator run in one browser using synthetic data. Workers exchange model parameters, updates and sample counts. In production, merchants would train on genuinely independent systems and keep their raw data there.</p>
          <p>Model updates can leak information. Secure aggregation can hide individual updates from the coordinator, and differential privacy can limit leakage with a measured privacy budget. Both are planned safeguards. Exact coalition retraining would require its own access and privacy design.</p>
          <Architecture/>
        </section>
      </div>
    </div>
  </main>;
}
