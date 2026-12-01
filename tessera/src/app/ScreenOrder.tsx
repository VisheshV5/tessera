import { useMemo, useState } from "react";
import { bands, benchmark, encode, features, merchants } from "../demo/data";
import { THRESHOLD, type SessionResult } from "../demo/session";
import { SHAPE } from "../engine/federation";
import { predictBits } from "../engine/model";
import { percent, seatName } from "./Results";

const risk = (model: Float64Array, order: number[]) => predictBits(model, SHAPE, encode(order))[0];

/** Score a single order with the shared model and every solo model, then ask Claude why. */
export function ScreenOrder({ result }: { result?: SessionResult }) {
  const test = useMemo(() => benchmark("test"), []);
  const [order, setOrder] = useState([0, 2, 0, 3, 1, 0]);
  const [cursor, setCursor] = useState(0);
  const [explanation, setExplanation] = useState<{ text?: string; error?: string; loading?: boolean }>({});

  if (!result?.sharedModel) return <section className="panel" id="screen"><h2>Screen an order</h2><div className="empty">Run federated training to screen orders with the shared model.</div></section>;
  const shared = risk(result.sharedModel, order);
  const solo = result.solo.map((model) => risk(model, order));
  const drivers = features.map((_, i) => shared - risk(result.sharedModel!, order.map((band, j) => j === i ? 0 : band)));
  const top = drivers.map((impact, i) => ({ impact, i })).filter(({ impact }) => impact > 0.02).sort((a, b) => b.impact - a.impact);

  function load(fraud: boolean) {
    let i = cursor;
    do i = (i + 37) % test.labels.length; while (test.labels[i] !== Number(fraud));
    setCursor(i);
    setOrder(Array.from(test.fp[i], (bit) => bit % bands.length));
    setExplanation({});
  }

  async function explain() {
    setExplanation({ loading: true });
    try {
      const soloById = merchants.map((_, id) => solo[result!.seats.findIndex((seat) => seat.id === id)] ?? 0);
      const response = await fetch("/api/explain", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ order, shared, solo: soloById, drivers }),
      });
      const body = await response.json().catch(() => ({})) as { text?: string; error?: string };
      setExplanation(response.ok && body.text ? { text: body.text } : { error: body.error ?? "The explanation service is unavailable." });
    } catch {
      setExplanation({ error: "The explanation service is unavailable." });
    }
  }

  const flagged = shared >= THRESHOLD;
  return <section className="panel" id="screen">
    <div className="panel-heading"><h2>Screen an order</h2><span className="tag"><span className="dot"/> AI EXPLANATIONS</span></div>
    <p>Set an order’s risk signals or load one from the test set. The shared model scores it next to every store’s solo model, and Claude explains the decision in plain English.</p>
    <div className="actions"><button className="button small" onClick={() => load(true)}>Load a fraudulent test order</button><button className="button small" onClick={() => load(false)}>Load a legitimate test order</button></div>
    <div className="order-grid">{features.map((feature, i) => <label key={feature}>{feature}
      <select value={order[i]} onChange={(event) => { setOrder(order.map((band, j) => j === i ? Number(event.target.value) : band)); setExplanation({}); }}>
        {bands.map((band, b) => <option key={band} value={b}>{band}</option>)}
      </select></label>)}</div>
    <div className={flagged ? "verdict flagged" : "verdict"} role="status">
      <strong>{percent(shared)}</strong>
      <span>{flagged ? "Hold for review: the shared model flags this order." : "Clear to ship: below the 30% alert threshold."}</span>
    </div>
    <div className="comparison" aria-label="Fraud probability by model">
      {result.seats.map((seat, i) => <div key={i}><span>{seatName(seat)} alone</span><meter value={solo[i]} max={1} aria-label={`${seatName(seat)} fraud probability`}/><strong>{percent(solo[i])}</strong></div>)}
      <div className="shared-row"><span>Shared network model</span><meter value={shared} max={1} aria-label="Shared model fraud probability"/><strong>{percent(shared)}</strong></div>
    </div>
    <p className="note">{top.length ? "Biggest drivers: " + top.map(({ i, impact }) => `${features[i]} ${bands[order[i]].toLowerCase()} (+${Math.round(impact * 100)} pts)`).join(", ") + "." : "No single signal raises this score by more than 2 points."}</p>
    <div className="explain">
      <button className="button primary" disabled={explanation.loading} onClick={() => void explain()}>{explanation.loading ? "Asking Claude…" : "Explain with Claude"}</button>
      {explanation.text && <blockquote aria-live="polite">{explanation.text}</blockquote>}
      {explanation.error && <p role="alert">{explanation.error}</p>}
      <small>Only the six binned signals and the model scores are sent. No customer data leaves the browser.</small>
    </div>
  </section>;
}
