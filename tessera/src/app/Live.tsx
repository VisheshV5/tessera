import { useEffect, useRef, useState } from "react";
import QRCode from "qrcode";
import { merchantData, merchants, qualities, type Quality } from "../demo/data";
import { runSession, workerPool, type Progress, type Reply, type Request, type Seat, type SessionResult } from "../demo/session";
import { trainRequest } from "../demo/train";
import { allocate } from "../demo/compensation";
import { ROUNDS } from "../engine/federation";
import { Flow } from "./Architecture";
import { money, percent, Performance, Valuation } from "./Results";

interface RoomState {
  status: "lobby" | "training" | "done" | "failed";
  round: number;
  stage?: Progress["stage"];
  message?: string;
  payouts?: { cents: number[]; shared: number | null; solo: (number | null)[] };
}
interface Poll { state: RoomState; seats: { seat: number; quality: Quality }[]; request?: Request | null }

async function room<T>(body: Record<string, unknown>): Promise<T> {
  const response = await fetch("/api/room", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const data = await response.json().catch(() => ({ error: "The room service is unavailable." }));
  if (!response.ok) throw new Error((data as { error?: string }).error ?? "The room service is unavailable.");
  return data as T;
}
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const storage = {
  get: (name: string) => { try { return sessionStorage.getItem(name); } catch { return null; } },
  set: (name: string, value: string) => { try { sessionStorage.setItem(name, value); } catch { /* private mode */ } },
};

function Host() {
  const [code, setCode] = useState<string>();
  const [host, setHost] = useState<string>();
  const [qr, setQr] = useState<string>();
  const [joined, setJoined] = useState<Poll["seats"]>([]);
  const [progress, setProgress] = useState<Progress>();
  const [result, setResult] = useState<SessionResult>();
  const [running, setRunning] = useState(false);
  const [error, setError] = useState("");
  const joinUrl = code ? `${window.location.origin}/live?join=${code}` : "";

  useEffect(() => {
    if (!code || running || result) return;
    let active = true;
    const tick = async () => {
      while (active) {
        try { setJoined((await room<Poll>({ action: "poll", code })).seats); } catch (failure) { setError((failure as Error).message); }
        await wait(1500);
      }
    };
    void tick();
    return () => { active = false; };
  }, [code, running, result]);

  async function create() {
    setError("");
    try {
      const created = await room<{ code: string; host: string }>({ action: "create" });
      setCode(created.code);
      setHost(created.host);
      setQr(await QRCode.toDataURL(`${window.location.origin}/live?join=${created.code}`, { margin: 1, width: 360, color: { dark: "#101110", light: "#f3f4ed" } }));
    } catch (failure) {
      setError((failure as Error).message);
    }
  }

  async function start() {
    if (!code || !host) return;
    setRunning(true);
    setError("");
    const latest = (await room<Poll>({ action: "poll", code })).seats;
    setJoined(latest);
    const phones = new Set(latest.map((seat) => seat.seat));
    const seats: Seat[] = merchants.map((_, id) => ({ id, quality: latest.find((seat) => seat.seat === id)?.quality ?? "clean" }));
    const pool = workerPool();
    const publish = (state: RoomState) => room({ action: "publish", code, host, state }).catch(() => undefined);
    const remote = async (request: Request): Promise<Reply> => {
      await room({ action: "request", code, host, seat: request.id, round: request.round, request });
      const deadline = Date.now() + 90_000;
      while (Date.now() < deadline) {
        const { reply } = await room<{ reply: Reply | null }>({ action: "collect", code, host, seat: request.id, round: request.round });
        if (reply) return reply;
        await wait(500);
      }
      throw new Error(`${merchants[request.id].name}’s phone stopped responding.`);
    };
    try {
      await publish({ status: "training", round: 0, stage: "local" });
      const output = await runSession("federated", seats, (request) => phones.has(request.id) ? remote(request) : pool.update(request), async (next) => {
        setProgress(next);
        await publish({ status: "training", round: next.round, stage: next.stage });
      });
      setResult(output);
      const { cents } = allocate(output.contribution!);
      await publish({ status: "done", round: ROUNDS, payouts: { cents, shared: output.shared!.catchRate, solo: output.individual.map((score) => score.catchRate) } });
    } catch (failure) {
      setError((failure as Error).message);
      await publish({ status: "failed", round: -1, message: (failure as Error).message });
    } finally {
      pool.close();
      setRunning(false);
    }
  }

  if (!code) return <section className="panel live-start">
    <h2>Run the network across real devices</h2>
    <p>Open a room on this screen. Up to four people scan the code and become merchants: their phone generates that store’s private orders and trains on them locally. Only model updates travel through the room. Any seat nobody claims is simulated in this browser.</p>
    <button className="button primary" onClick={() => void create()}>Open a live room</button>
    {error && <p role="alert">{error}</p>}
  </section>;

  const stage = !running ? -1 : progress?.stage === "local" ? 0 : progress?.stage === "aggregate" ? 1 : 2;
  return <>
    <section className="panel live-room">
      <div className="room-join">
        {qr && <img src={qr} alt={`QR code to join room ${code}`} width={220} height={220}/>}
        <div><small>Join on your phone</small><strong className="room-code">{code}</strong><a href={joinUrl} target="_blank" rel="noreferrer">{joinUrl.replace(/^https?:\/\//, "")}</a></div>
      </div>
      <div className="seat-list">{merchants.map((merchant, id) => {
        const phone = joined.find((seat) => seat.seat === id);
        return <div key={merchant.name} className={phone ? "seat taken" : "seat"}>
          <strong>{merchant.name}</strong>
          <span>{phone ? `📱 Phone joined · ${qualities.find((q) => q.value === phone.quality)!.label} data` : "Simulated in this browser"}</span>
        </div>;
      })}</div>
      <div className="actions">
        <button className="button primary" disabled={running} onClick={() => void start()}>{running ? `Round ${progress?.round ?? 1} of ${ROUNDS}…` : result ? "Train again" : "Start training"}</button>
      </div>
      {error && <p role="alert">{error}</p>}
      <div className="diagram live-flow"><Flow live stage={stage} nodes={merchants.map((merchant, id) => {
        const phone = joined.find((seat) => seat.seat === id);
        return { name: merchant.name, note: phone ? "Training on a phone" : "Simulated here", warn: phone ? phone.quality !== "clean" : false };
      })}/></div>
    </section>
    {result && <>
      <Performance seats={result.seats} models={result.individual} shared={result.shared}/>
      <Valuation seats={result.seats} contribution={result.contribution} losses={result.coalitionLoss} visible="both"/>
    </>}
  </>;
}

function Join({ code }: { code: string }) {
  const [seat, setSeat] = useState<{ seat: number; token: string }>();
  const [poll, setPoll] = useState<Poll>();
  const [done, setDone] = useState(0);
  const [error, setError] = useState("");
  const nextRound = useRef(0);

  useEffect(() => {
    const saved = storage.get(`tessera-seat-${code}`);
    if (saved) { setSeat(JSON.parse(saved)); return; }
    room<{ seat: number; token: string }>({ action: "join", code }).then((claimed) => {
      storage.set(`tessera-seat-${code}`, JSON.stringify(claimed));
      setSeat(claimed);
    }).catch((failure) => setError((failure as Error).message));
  }, [code]);

  useEffect(() => {
    if (!seat) return;
    let active = true;
    const cache = new Map<Quality, ReturnType<typeof merchantData>>();
    const loop = async () => {
      while (active) {
        try {
          const next = await room<Poll>({ action: "poll", code, ...seat, round: nextRound.current });
          setPoll(next);
          if (next.request) {
            const request = next.request;
            if (!cache.has(request.quality)) cache.set(request.quality, merchantData(request.id, request.quality));
            const reply = trainRequest(request, cache.get(request.quality)!);
            await room({ action: "submit", code, ...seat, round: request.round, reply });
            nextRound.current = request.round + 1;
            setDone(nextRound.current);
            continue;
          }
          if (next.state.status === "done" || next.state.status === "failed") nextRound.current = 0;
        } catch (failure) {
          setError((failure as Error).message);
        }
        await wait(700);
      }
    };
    void loop();
    return () => { active = false; };
  }, [seat, code]);

  if (error && !seat) return <section className="panel"><h2>Couldn’t join room {code}</h2><p role="alert">{error}</p><a className="button" href="/live">Open a room instead</a></section>;
  if (!seat || !poll) return <section className="panel"><h2>Joining room {code}…</h2></section>;
  const merchant = merchants[seat.seat];
  const mine = poll.seats.find((entry) => entry.seat === seat.seat)?.quality ?? "clean";
  const state = poll.state;
  const setQuality = (quality: Quality) => room({ action: "quality", code, ...seat, quality }).catch((failure) => setError((failure as Error).message));

  return <section className="panel phone">
    <small className="eyebrow">ROOM {code} · YOU ARE</small>
    <h2>{merchant.name}</h2>
    <p>{merchant.category}. {merchantData(seat.seat, mine).labels.length} private orders live only on this phone. Most fraud you see: {merchant.signal.toLowerCase()}.</p>
    {state.status === "lobby" && <>
      <h3>How honest is your data?</h3>
      <div className="quality-picker">{qualities.map((q) => <button key={q.value} className={mine === q.value ? "button selected" : "button"} aria-pressed={mine === q.value} onClick={() => void setQuality(q.value)}>
        <strong>{q.label}</strong><small>{q.text}</small>
      </button>)}</div>
      <p className="training-status"><span className="dot pulse"/>Waiting for the host to start training…</p>
    </>}
    {state.status === "training" && <>
      <p className="training-status" role="status"><span className="dot pulse"/>Round {Math.max(done, 1)} of {ROUNDS} · training on this phone, sending model updates only</p>
      <progress value={done} max={ROUNDS} aria-label="Rounds trained on this phone"/>
    </>}
    {state.status === "done" && state.payouts && <div className="phone-result">
      <small>Your payout</small>
      <strong className={state.payouts.cents[seat.seat] ? "" : "zero"}>{money(state.payouts.cents[seat.seat])}</strong>
      <p>{state.payouts.cents[seat.seat] ? "Your data made the shared model better, so you were paid for it." : "Your data made the shared model worse, so it earned nothing."}</p>
      <p>Alone, your model catches {percent(state.payouts.solo[seat.seat])} of fraud. The shared model you helped train catches {percent(state.payouts.shared)}.</p>
    </div>}
    {state.status === "failed" && <p role="alert">Training stopped: {state.message}</p>}
    {error && <p role="alert">{error}</p>}
  </section>;
}

export default function Live() {
  const join = new URLSearchParams(window.location.search).get("join")?.toUpperCase();
  return <main className="wrap dashboard">
    <div className="dash-title"><div className="eyebrow">LIVE NETWORK</div><h1>{join ? "Join as a merchant" : "Train across devices"}</h1>
      {!join && <p>The same federated protocol as the demo, but each merchant is a real device in the room.</p>}</div>
    {join && /^[A-Z2-9]{5}$/.test(join) ? <Join code={join}/> : <Host/>}
  </main>;
}
