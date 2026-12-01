import { useEffect, useMemo, useRef, useState } from "react";
import { bands, features, merchantData, merchants, qualities, type Quality } from "../demo/data";
import { browserSession, type Mode, type Progress, type Scores, type Seat, type SessionResult } from "../demo/session";
import { allocate } from "../demo/compensation";
import { ROUNDS } from "../engine/federation";
import { Architecture, Flow } from "./Architecture";
import { Impact, money, Performance, Valuation } from "./Results";
import { ScreenOrder } from "./ScreenOrder";

function Datasets({ quality, setQuality, disabled }: { quality: Quality[]; setQuality: (id: number, value: Quality) => void; disabled: boolean }) {
  const [active, setActive] = useState(0);
  const [offset, setOffset] = useState(0);
  const key = quality.join();
  const all = useMemo(() => merchants.map((_, i) => merchantData(i, quality[i])), [key]);
  const data = all[active];
  return <section className="panel" id="datasets">
    <h2>Merchant datasets</h2><p>Four simulated stores each keep their own labeled orders. Each one mostly sees a different kind of fraud. Choose a store to inspect its rows, or change the quality of its labels to see how the network prices bad data.</p>
    <div className="merchant-grid">{merchants.map((merchant, i) => {
      const rows = all[i].labels;
      const fraud = rows.reduce((sum, value) => sum + value, 0);
      return <div key={merchant.name} className={(active === i ? "merchant selected" : "merchant") + (quality[i] !== "clean" ? " warn" : "")}>
        <button aria-pressed={active === i} onClick={() => { setActive(i); setOffset(0); }}>
          <span>{merchant.category}</span><strong>{merchant.name}</strong><span>{rows.length - fraud} legitimate · {fraud} fraud</span><small>Common signal: {merchant.signal}</small>
        </button>
        <label>Data quality <select value={quality[i]} disabled={disabled} onChange={(event) => setQuality(i, event.target.value as Quality)}>
          {qualities.map((q) => <option key={q.value} value={q.value}>{q.label} · {q.text}</option>)}
        </select></label>
      </div>;
    })}</div>
    <div className="table-scroll" tabIndex={0} role="region" aria-label="Synthetic training rows"><table>
      <thead><tr><th>Order</th>{features.map((feature) => <th key={feature}>{feature}</th>)}<th>Label</th></tr></thead>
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
    <div className="connect-preview">
      <div><span className="tag">PLANNED</span><h3>Bring your own store</h3><p>Merchants will connect a store with read-only access to orders and chargeback outcomes. Training runs where the data lives, and only model updates reach the network.</p></div>
      <ol><li>Connect your store with read-only order access</li><li>Tessera maps orders and chargebacks to the network’s signals</li><li>Your store trains locally and starts earning from its contribution</li></ol>
    </div>
  </section>;
}

function TrainingFlow({ seats, progress, busy }: { seats: Seat[]; progress?: Progress; busy?: Mode }) {
  const stage = !busy ? -1 : progress?.stage === "local" ? 0 : progress?.stage === "aggregate" ? 1 : progress?.stage === "valuation" ? 2 : -1;
  return <div className="diagram live-flow"><Flow live stage={stage} nodes={seats.map((seat) => ({
    name: merchants[seat.id].name, warn: seat.quality !== "clean",
    note: seat.quality === "clean" ? `${merchants[seat.id].size} private orders` : qualities.find((q) => q.value === seat.quality)!.label + " labels",
  }))}/></div>;
}

const steps = [
  { label: "Inspect data", title: "Meet the merchants", instruction: "Four stores each see a different slice of fraud. Look at a store’s orders, then continue to training. Every store starts with clean labels." },
  { label: "Train", title: "Train a shared fraud model", instruction: "Run federated training. Each store trains in its own worker for eight rounds and only sends model updates. Every subset of stores is trained too, so contributions can be priced exactly." },
  { label: "Compare", title: "Compare the shared model", instruction: "The shared model catches far more fraud than any store alone, at the same false-alarm rate. Below that is what the difference is worth in dollars." },
  { label: "Value", title: "See who improved the model", instruction: "Shapley values show how much each store’s data improved the model. Check the removal column to see how validation loss changes when that store leaves." },
  { label: "Payouts", title: "Follow the payout, then cheat", instruction: "Each store’s payout follows its contribution. Now try poisoning Quickship Outlet’s data and retrain to see what happens to its payout." },
  { label: "Screen", title: "Use the model on a new order", instruction: "Members use the shared model on their own orders. Load a suspicious order and ask Claude to explain the decision." },
];

const CLEAN: Quality[] = merchants.map(() => "clean");

export default function Dashboard() {
  const [step, setStep] = useState(0);
  const [guided, setGuided] = useState(!window.location.hash);
  const stepHeading = useRef<HTMLHeadingElement>(null);
  const focusStep = useRef(false);
  const [quality, setQualityList] = useState<Quality[]>(CLEAN);
  const [busy, setBusy] = useState<Mode>();
  const [progress, setProgress] = useState<Progress>();
  const [baseline, setBaseline] = useState<{ seats: Seat[]; scores: Scores[] }>();
  const [result, setResult] = useState<SessionResult>();
  const [previous, setPrevious] = useState<SessionResult>();
  const [error, setError] = useState("");
  const [sessions, setSessions] = useState<Mode[]>([]);
  const seats: Seat[] = merchants.map((_, id) => ({ id, quality: quality[id] }));

  function goToStep(next: number) {
    focusStep.current = true;
    setStep(next);
  }

  useEffect(() => {
    if (guided && focusStep.current) {
      stepHeading.current?.focus();
      focusStep.current = false;
    }
  }, [guided, step]);

  async function run(mode: Mode, chosen = seats) {
    setBusy(mode);
    setError("");
    setProgress(undefined);
    try {
      const output = await browserSession(mode, chosen, async (next) => {
        setProgress(next);
        // Briefly expose real phase transitions so viewers can follow each round.
        if (next.stage !== "valuation") await new Promise((resolve) => setTimeout(resolve, 160));
      });
      setSessions((list) => [...list, mode]);
      if (mode === "federated") {
        setPrevious(result);
        setResult(output);
        setBaseline(undefined);
        if (guided && step < 2) goToStep(2);
      } else {
        setBaseline({ seats: chosen, scores: output.individual });
      }
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "The training session failed.");
    } finally {
      setBusy(undefined);
    }
  }

  function setQuality(id: number, value: Quality) {
    setQualityList((list) => list.map((q, i) => i === id ? value : q));
  }

  function poison(on: boolean) {
    const next = merchants.map((_, id) => id === 3 && on ? "poisoned" as Quality : "clean" as Quality);
    setQualityList(next);
    void run("federated", next.map((q, id) => ({ id, quality: q })));
  }

  const status = busy === "individual" ? "Training each merchant’s independent model…" : busy === "federated"
    ? progress?.stage === "valuation" ? "Pricing every merchant’s contribution…"
      : progress ? `Round ${progress.round} of ${ROUNDS} · ${progress.stage === "local" ? `Merchants training ${2 ** seats.length - 1} coalition models locally` : "Coordinator averaging model updates"}` : "Starting merchant workers…"
    : sessions.length ? sessions.at(-1) === "federated" ? "Federated session complete" : "Individual models ready" : "Ready to train";
  const history = busy === "federated" ? progress?.history ?? [] : result?.history ?? [];
  const shown = baseline ?? (result && { seats: result.seats, scores: result.individual });
  const quickship = result?.seats.find((seat) => seat.id === 3);
  const payout = result?.contribution && allocate(result.contribution);
  const stale = result && result.seats.some((seat, i) => seat.quality !== quality[i]);

  return <main className="wrap dashboard">
    <div className="dash-title"><div className="eyebrow">TRAINING NETWORK</div><h1>E-commerce fraud detection</h1><p>Four stores train one fraud model without sharing a single order, then get paid for what their data was worth.</p></div>
    {guided ? <section className="panel walkthrough" aria-labelledby="walkthrough-title">
      <div className="panel-heading">
        <h2 id="walkthrough-title">Guided demo</h2>
        <button className="button small" disabled={!!busy} onClick={() => setGuided(false)}>Open full dashboard</button>
      </div>
      <ol aria-label="Demo steps">{steps.map(({ label }, i) => <li key={label}>
        <button aria-current={i === step ? "step" : undefined} disabled={!!busy || i === step || (i > 1 && !result?.shared)} onClick={() => goToStep(i)}>
          <span aria-hidden="true">{i + 1}</span>{label}
        </button>
      </li>)}</ol>
      <h3 ref={stepHeading} tabIndex={-1}>{steps[step].title}</h3>
      <p>{steps[step].instruction}</p>
    </section> : <div className="dashboard-guide-toggle"><button className="button" disabled={!!busy} onClick={() => { focusStep.current = true; setGuided(true); }}>Open guided demo</button></div>}
    <div className={guided ? "guided-layout" : "dash-grid"}>
      {!guided && <aside aria-label="Dashboard sections"><nav><a href="#training">Training sessions</a><a href="#datasets">Merchant datasets</a><a href="#performance">Model performance</a><a href="#impact">Value in dollars</a><a href="#contributions">Contribution analytics</a><a href="#earnings">Earnings</a><a href="#screen">Screen an order</a><a href="#privacy">Privacy and security</a></nav></aside>}
      <div className="dash-content">
        <div hidden={guided && step !== 0}><Datasets quality={quality} setQuality={setQuality} disabled={!!busy}/></div>
        <section className="panel" id="training" hidden={guided && step !== 1} tabIndex={-1}>
          <div className="panel-heading"><h2>Training sessions</h2><span className="tag"><span className="dot"/> RUNS IN YOUR BROWSER</span></div>
          <div className="summary"><div><small>Merchants</small><strong>{merchants.length}</strong></div><div><small>Private training orders</small><strong>{merchants.reduce((sum, merchant) => sum + merchant.size, 0).toLocaleString("en-US")}</strong></div><div><small>Federated rounds</small><strong>{ROUNDS}</strong></div></div>
          <TrainingFlow seats={busy || !result ? seats : result.seats} progress={progress} busy={busy}/>
          <div className="actions">{!guided && <button className="button" disabled={!!busy} onClick={() => void run("individual")}>Train individual models</button>}<button className="button primary" disabled={!!busy} onClick={() => void run("federated")}>{result ? "Run federated training again" : "Run federated training"}</button></div>
          <div className="training-status" role="status"><span className={busy ? "dot pulse" : "dot"}/>{status}</div>
          {error && <p role="alert">{error} Try starting the session again.</p>}
          {(busy === "federated" || result) && <progress aria-label="Completed federated rounds" value={history.length} max={ROUNDS}/>}
          {history.length > 0 && <details open><summary>Validation loss by round</summary><div className="comparison">{history.map((loss, i) => <div key={i}><span>Round {i + 1}</span><meter aria-label={`Round ${i + 1} validation log loss`} value={loss} max={Math.max(...history) * 1.1}/><strong>{loss.toFixed(4)}</strong></div>)}</div></details>}
          {sessions.length > 0 && <details><summary>Session history · {sessions.length} complete</summary><ol>{sessions.map((mode, i) => <li key={i}>{mode === "federated" ? "Federated training and coalition valuation" : "Individual baseline training"}</li>)}</ol></details>}
          <p className="note">Want to run this across real devices? <a href="/live">Start a live session</a> where phones join as merchants.</p>
        </section>
        {stale && !busy && <div className="panel stale" role="status">Data quality changed since the last run. <button className="button small" onClick={() => void run("federated")}>Retrain with current data</button></div>}
        <div hidden={guided && step !== 2}>
          <Performance seats={shown?.seats ?? seats} models={shown?.scores ?? []} shared={baseline ? undefined : result?.shared}/>
          {!baseline && result && <Impact seats={result.seats} models={result.individual} shared={result.shared}/>}
        </div>
        {guided && step === 4 && payout && quickship && <section className="panel bad-actor">
          {quickship.quality === "clean" ? <>
            <h2>What if a store cheats?</h2>
            <p>Quickship Outlet earned {money(payout.cents[3])}. Suppose it relabels its real fraud as legitimate and blames honest customers instead, hoping to collect without contributing anything real.</p>
            <button className="button primary" disabled={!!busy} onClick={() => poison(true)}>{busy ? "Retraining…" : "Poison Quickship’s data and retrain"}</button>
          </> : <>
            <h2>{payout.cents[3] === 0 ? "The cheater earns nothing." : "The network priced the damage."}</h2>
            <p>With {quickship.quality} data, Quickship’s Shapley value is {result!.contribution![3] <= 0 ? "negative: the model is better without it" : "much lower"}, so its payout {payout.cents[3] === 0 ? "drops to $0" : `falls to ${money(payout.cents[3])}`} and the honest stores split the pool. Nobody had to look at its data to find out.</p>
            <button className="button" disabled={!!busy} onClick={() => poison(false)}>Restore clean data and retrain</button>
          </>}
        </section>}
        <Valuation seats={result?.seats ?? seats} contribution={result?.contribution} losses={result?.coalitionLoss ?? []}
          previous={previous?.contribution ? { seats: previous.seats, contribution: previous.contribution } : undefined}
          visible={!guided ? "both" : step === 3 ? "contributions" : step === 4 ? "earnings" : "neither"}/>
        <div hidden={guided && step !== 5}><ScreenOrder result={result}/></div>
        <section className="panel" id="privacy" hidden={guided}><h2>Privacy and security</h2>
          <p>In this demo, merchant workers and the coordinator run in one browser using synthetic data. Workers exchange model parameters, updates and sample counts. In production, merchants would train on genuinely independent systems and keep their raw data there.</p>
          <p>Model updates can leak information. Secure aggregation can hide individual updates from the coordinator, and differential privacy can limit leakage with a measured privacy budget. Both are planned safeguards. Exact coalition retraining would require its own access and privacy design.</p>
          <Architecture/>
        </section>
        {guided && <div className="step-actions">
          {step > 0 && <button className="button" disabled={!!busy} onClick={() => goToStep(step - 1)}>Back</button>}
          {step === 0 && <button className="button primary" onClick={() => goToStep(1)}>Continue to training</button>}
          {step === 1 && result?.shared && !busy && <button className="button primary" onClick={() => goToStep(2)}>Compare trained models</button>}
          {step === 2 && <button className="button primary" onClick={() => goToStep(3)}>See contributions</button>}
          {step === 3 && <button className="button primary" onClick={() => goToStep(4)}>See payouts</button>}
          {step === 4 && <button className="button primary" disabled={!!busy} onClick={() => goToStep(5)}>Screen an order</button>}
          {step === 5 && <button className="button primary" onClick={() => setGuided(false)}>Finish and open dashboard</button>}
        </div>}
      </div>
    </div>
  </main>;
}
