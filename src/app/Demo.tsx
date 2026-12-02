import { useEffect, useMemo, useRef, useState } from "react";
import { decode, merchantData, merchants, signals, type Quality } from "../demo/data";
import { browserSession, type Progress, type Seat, type SessionResult } from "../demo/session";
import { allocate, breakEven, FEE, pot } from "../demo/compensation";
import { ROUNDS } from "../engine/federation";
import { ClaimCheck } from "./ClaimCheck";
import { money, Network, percent } from "./ui";
import { HowValued, Payouts, Results } from "./Views";

const CHEATER = 4;
const steps = [
  { label: "The stores", title: "Five stores, five blind spots", text: "Each store has seen a different kind of refund abuse. None of them can share customer data with the others." },
  { label: "Train", title: "Train one model without sharing claims", text: "Each store trains on its own claims and sends only model updates. Tessera averages the updates into one shared model." },
  { label: "Results", title: "The network catches what no store can alone", text: "Every store gets the shared model, so every store catches the abuse its peers have seen." },
  { label: "Payouts", title: "Stores are paid for what their data taught", text: "Everyone paid the same fee. What each store gets back depends on how much its data improved the model." },
  { label: "Check a claim", title: "Use it on a new refund claim", text: "Score an incoming claim, see what each store would have said alone, and get a plain-English explanation." },
];

function Stores() {
  const [peek, setPeek] = useState(0);
  const data = useMemo(() => merchants.map((_, id) => merchantData(id)), []);
  const rows = data[peek];
  const { gross, kept, pool } = pot(merchants.length);
  return <>
    <div className="store-grid">{merchants.map((store, id) => {
      const abuse = data[id].labels.reduce((sum, label) => sum + label, 0);
      return <article key={store.name} className="store">
        <small>{store.category}</small>
        <h3>{store.name}</h3>
        <p>{data[id].labels.length.toLocaleString("en-US")} claims · {abuse} confirmed abuse</p>
        <p className="sees"><span>Mostly sees</span>{store.sees}</p>
      </article>;
    })}</div>

    <div className="deal">
      <h3>The deal</h3>
      <ol>
        <li><strong>{money(FEE)}</strong><span>each store pays to join</span></li>
        <li><strong>{money(gross)}</strong><span>in the pot</span></li>
        <li><strong>{money(kept)}</strong><span>Tessera keeps (30%)</span></li>
        <li><strong>{money(pool)}</strong><span>paid back by contribution</span></li>
      </ol>
      <p>Every store gets the shared model. A store that earns more than {percent(breakEven(merchants.length), 1)} of the payout pool gets its whole fee back or more.</p>
    </div>

    <details className="more">
      <summary>Peek at a store’s private claims</summary>
      <div className="tabs" role="group" aria-label="Choose a store">{merchants.map((store, id) => <button key={store.name} className={peek === id ? "tab active" : "tab"} aria-pressed={peek === id} onClick={() => setPeek(id)}>{store.short}</button>)}</div>
      <div className="table-scroll" tabIndex={0} role="region" aria-label={`${merchants[peek].name} claims`}><table>
        <thead><tr><th>Claim</th>{signals.map((signal) => <th key={signal.name}>{signal.name}</th>)}<th>Outcome</th></tr></thead>
        <tbody>{rows.fp.slice(0, 6).map((row, r) => <tr key={r}>
          <th scope="row">#{1001 + r}</th>
          {decode(row).map((level, i) => <td key={i}>{signals[i].levels[level]}</td>)}
          <td>{rows.labels[r] ? <span className="badge warn">Abuse</span> : "Genuine"}</td>
        </tr>)}</tbody>
      </table></div>
      <p className="fine">In production these rows never leave the store. Here they’re simulated so you can see what the model learns from.</p>
    </details>
  </>;
}

export default function Demo() {
  const [step, setStep] = useState(0);
  const [cheating, setCheating] = useState(false);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<Progress>();
  const [result, setResult] = useState<SessionResult>();
  const [previous, setPrevious] = useState<SessionResult>();
  const [error, setError] = useState("");
  const heading = useRef<HTMLHeadingElement>(null);
  const moved = useRef(false);

  useEffect(() => {
    if (moved.current) heading.current?.focus({ preventScroll: true });
    moved.current = false;
  }, [step]);

  function go(next: number) {
    moved.current = true;
    setStep(next);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function train(cheat = cheating) {
    const seats: Seat[] = merchants.map((_, id) => ({ id, quality: (cheat && id === CHEATER ? "poisoned" : "clean") as Quality }));
    setBusy(true);
    setError("");
    setProgress(undefined);
    try {
      const output = await browserSession("federated", seats, async (next) => {
        setProgress(next);
        // Hold each real phase briefly so people can follow the rounds.
        if (next.stage !== "valuation") await new Promise((resolve) => setTimeout(resolve, 140));
      });
      setPrevious(result);
      setResult(output);
      if (step === 1) go(2);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Training failed.");
    } finally {
      setBusy(false);
    }
  }

  function cheat(on: boolean) {
    setCheating(on);
    void train(on);
  }

  const phase = busy ? progress?.stage ?? "local" : undefined;
  const nodes = merchants.map((store, id) => ({
    name: store.short,
    note: cheating && id === CHEATER ? "Cheating" : `${store.size} claims stay here`,
    warn: cheating && id === CHEATER,
  }));
  const payout = result?.contribution && allocate(result.contribution);
  const cheaterName = merchants[CHEATER].name;
  const winners = result && payout ? result.seats.filter((_, i) => payout.cents[i] >= FEE).map((seat) => merchants[seat.id].name) : [];
  const status = busy
    ? progress?.stage === "valuation" ? "Measuring what each store contributed…"
      : `Round ${progress?.round ?? 1} of ${ROUNDS} · ${progress?.stage === "aggregate" ? "averaging updates into the shared model" : "each store trains on its own claims"}`
    : result ? `Trained ${ROUNDS} rounds across ${merchants.length} stores.` : "";

  return <main className="demo wrap">
    <header className="demo-head">
      <p className="kicker">Interactive demo</p>
      <h1>Catch refund abuse together, without sharing customer data</h1>
    </header>

    <nav className="stepper" aria-label="Demo steps"><ol>{steps.map(({ label }, i) => {
      const locked = i >= 2 && !result;
      return <li key={label}><button aria-label={`Step ${i + 1}: ${label}`} aria-current={i === step ? "step" : undefined} className={i < step ? "done" : ""} disabled={busy || locked} onClick={() => go(i)}>
        <span className="num" aria-hidden="true">{i + 1}</span><span className="lbl">{label}</span>
      </button></li>;
    })}</ol></nav>

    <section className="card step" aria-labelledby="step-title">
      <div className="step-intro">
        <p className="kicker">Step {step + 1} of {steps.length}</p>
        <h2 id="step-title" ref={heading} tabIndex={-1}>{steps[step].title}</h2>
        <p>{steps[step].text}</p>
      </div>

      {step === 0 && <Stores/>}

      {step === 1 && <div className="train">
        <Network nodes={nodes} phase={phase}/>
        <div className="train-controls">
          <button className="button primary big" disabled={busy} onClick={() => void train()}>{busy ? "Training…" : result ? "Train again" : "Train the shared model"}</button>
          <div className="train-status" role="status">
            {busy && <progress value={(progress?.round ?? 1) - (progress?.stage === "local" ? 1 : 0)} max={ROUNDS} aria-label="Training rounds completed"/>}
            <span>{status}</span>
          </div>
          {error && <p className="error" role="alert">{error} Try again.</p>}
        </div>
        <p className="fine">This runs for real in your browser. Each store is its own Web Worker holding its own claims. Workers only send model updates, and every combination of stores is trained too so contributions can be measured exactly.</p>
      </div>}

      {step === 2 && result && <Results result={result}/>}

      {step === 3 && result && <>
        <Payouts result={result} previous={previous}/>
        <div className={cheating ? "callout warn" : "callout"}>
          {!cheating ? <>
            <div><h3>What if a store cheats?</h3>
              <p>Say {cheaterName} relabels its abusive claims as genuine and blames honest customers instead, hoping to collect a payout without teaching the model anything real.</p></div>
            <button className="button" disabled={busy} onClick={() => cheat(true)}>{busy ? "Retraining…" : `Make ${merchants[CHEATER].short} cheat and retrain`}</button>
          </> : <>
            <div><h3>{payout && payout.cents[CHEATER] === 0 ? `${cheaterName} gets $0.` : "The network priced the damage."}</h3>
              <p>Its data made the model worse, so it earns nothing. Its share goes to the honest stores{winners.length ? `, and now ${winners.join(" and ")} ${winners.length > 1 ? "come out ahead" : "comes out ahead"}` : ""}. Nobody had to look at its claims to find out.</p></div>
            <button className="button" disabled={busy} onClick={() => cheat(false)}>{busy ? "Retraining…" : "Make it honest again"}</button>
          </>}
        </div>
        <HowValued result={result}/>
      </>}

      {step === 4 && result && <ClaimCheck result={result}/>}

      <div className="step-nav">
        {step > 0 ? <button className="button" disabled={busy} onClick={() => go(step - 1)}>Back</button> : <span/>}
        {step === 0 && <button className="button primary" onClick={() => go(1)}>Next: train the model</button>}
        {step === 1 && result && <button className="button primary" disabled={busy} onClick={() => go(2)}>Next: see the results</button>}
        {step === 2 && <button className="button primary" onClick={() => go(3)}>Next: see the payouts</button>}
        {step === 3 && <button className="button primary" disabled={busy} onClick={() => go(4)}>Next: check a claim</button>}
        {step === 4 && <a className="button primary" href="/live">Try it with real phones</a>}
      </div>
    </section>
  </main>;
}
