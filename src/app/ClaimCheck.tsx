import { useMemo, useState } from "react";
import { benchmark, decode, encode, merchants, signals } from "../demo/data";
import type { SessionResult } from "../demo/session";
import { SHAPE } from "../engine/federation";
import { predict, predictBits } from "../engine/model";
import { percent } from "./ui";

/** Hold the riskiest 1% of genuine-looking claims; ask for proof on the next 4%. */
const HOLD = 0.99;
const PROOF = 0.95;

/**
 * Turns a model into "riskier than this share of genuine claims", measured on held-out
 * genuine claims. Ranking is what the models are good at, so verdicts use it, not raw odds.
 */
function ranker(model: Float64Array, validation: ReturnType<typeof benchmark>) {
  const genuine = Array.from(validation.labels.keys()).filter((i) => !validation.labels[i]);
  const scores = Array.from(predict(model, SHAPE, validation, genuine)).sort((a, b) => a - b);
  return (levels: number[]) => {
    const score = predictBits(model, SHAPE, encode(levels))[0];
    let below = 0;
    while (below < scores.length && scores[below] < score) below++;
    return below / scores.length;
  };
}

export function verdict(rank: number) {
  if (rank >= HOLD) return { tone: "bad", action: "Hold for review", short: "Hold" };
  if (rank >= PROOF) return { tone: "mid", action: "Ask for proof", short: "Ask for proof" };
  return { tone: "good", action: "Approve the refund", short: "Approve" };
}
const detail = { bad: "Riskier than 99% of genuine claims. Don’t refund automatically.", mid: "Unusual. Ask for a photo or a return before refunding.", good: "Looks like a genuine claim. Refund it right away." };
const rankText = (rank: number) => rank >= 0.995 ? "99%+" : rank < 0.005 ? "<1%" : percent(rank);

/** Score one refund claim with the shared model and every store's solo model, then ask Claude why. */
export function ClaimCheck({ result }: { result: SessionResult }) {
  const test = useMemo(() => benchmark("test"), []);
  const rankers = useMemo(() => {
    const validation = benchmark("validation");
    return { shared: ranker(result.sharedModel!, validation), solo: result.solo.map((model) => ranker(model, validation)) };
  }, [result]);
  const [levels, setLevels] = useState([0, 1, 3, 1, 1, 3]);
  const [cursor, setCursor] = useState(0);
  const [explanation, setExplanation] = useState<{ text?: string; error?: string; loading?: boolean }>({});

  const shared = rankers.shared(levels);
  const solo = rankers.solo.map((rank) => rank(levels));
  const drivers = signals.map((_, i) => shared - rankers.shared(levels.map((level, j) => j === i ? 0 : level)));
  const top = drivers.map((impact, i) => ({ impact, i })).filter(({ impact }) => impact > 0.01).sort((a, b) => b.impact - a.impact).slice(0, 3);
  const call = verdict(shared);
  const caught = solo.filter((rank) => rank >= PROOF).length;

  function load(abusive: boolean) {
    let i = cursor;
    do i = (i + 37) % test.labels.length; while (test.labels[i] !== Number(abusive));
    setCursor(i);
    setLevels(decode(test.fp[i]));
    setExplanation({});
  }

  async function explain() {
    setExplanation({ loading: true });
    try {
      const soloById = merchants.map((_, id) => solo[result.seats.findIndex((seat) => seat.id === id)] ?? 0);
      const response = await fetch("/api/explain", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ claim: levels, shared, solo: soloById, drivers }),
      });
      const body = await response.json().catch(() => ({})) as { text?: string; error?: string };
      setExplanation(response.ok && body.text ? { text: body.text } : { error: body.error ?? "The explanation service is unavailable." });
    } catch {
      setExplanation({ error: "The explanation service is unavailable." });
    }
  }

  return <div className="claim">
    <div className="claim-form">
      <div className="claim-load">
        <button className="button small" onClick={() => load(true)}>Load a suspicious claim</button>
        <button className="button small" onClick={() => load(false)}>Load a genuine claim</button>
      </div>
      {signals.map((signal, i) => <label key={signal.name}>
        <span>{signal.name}</span>
        <select value={levels[i]} onChange={(event) => { setLevels(levels.map((level, j) => j === i ? Number(event.target.value) : level)); setExplanation({}); }}>
          {signal.levels.map((text, value) => <option key={text} value={value}>{text}</option>)}
        </select>
      </label>)}
    </div>

    <div className="claim-result">
      <div className={"verdict " + call.tone} role="status">
        <small>Shared model says</small>
        <strong>{call.action}</strong>
        <span>{detail[call.tone as keyof typeof detail]}</span>
      </div>
      {top.length > 0 && <p className="drivers"><span>Why:</span> {top.map(({ i }) => `${signals[i].name.toLowerCase()}: ${signals[i].levels[levels[i]]}`).join(" · ")}</p>}
      <div className="solo-list" aria-label="What each store's own model would say">
        <small>What each store would do alone{call.tone !== "good" ? ` · ${caught === 0 ? "none of them" : caught === 1 ? "only 1" : caught} would catch it` : ""}</small>
        {result.seats.map((seat, i) => { const own = verdict(solo[i]); return <div key={seat.id}>
          <span>{merchants[seat.id].short}</span>
          <span className={"pill " + own.tone}>{own.short}</span>
          <b title="Riskier than this share of genuine claims">{rankText(solo[i])}</b>
        </div>; })}
        <p className="fine">The percentage is the share of that model’s genuine claims this one looks riskier than.</p>
      </div>
      <div className="explain">
        <button className="button primary" disabled={explanation.loading} onClick={() => void explain()}>{explanation.loading ? "Asking Claude…" : "Explain this with Claude"}</button>
        {explanation.text && <blockquote aria-live="polite">{explanation.text}</blockquote>}
        {explanation.error && <p className="error" role="alert">{explanation.error}</p>}
        <small>Only the six signal levels and model scores are sent. No customer data.</small>
      </div>
    </div>
  </div>;
}
