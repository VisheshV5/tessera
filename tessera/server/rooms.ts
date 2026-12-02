import { getStore } from "./store";
import { merchants } from "../src/demo/data";

/** Live training rooms: a host browser coordinates, phones train as merchants. */
const TTL = 3 * 60 * 60;
const SEATS = merchants.length;
const QUALITIES = ["clean", "noisy", "poisoned"];
const MAX_PAYLOAD = 400_000;

type Body = Record<string, unknown>;
const json = (data: unknown, status = 200) => Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
const fail = (message: string, status = 400) => json({ error: message }, status);
const token = () => crypto.randomUUID().replace(/-/g, "");
const key = (code: string, ...parts: (string | number)[]) => ["room", code, ...parts].join(":");

function newCode() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = crypto.getRandomValues(new Uint8Array(5));
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join("");
}

const isCode = (value: unknown): value is string => typeof value === "string" && /^[A-Z2-9]{5}$/.test(value);
const isSeat = (value: unknown): value is number => Number.isInteger(value) && (value as number) >= 0 && (value as number) < SEATS;
const isRound = (value: unknown): value is number => Number.isInteger(value) && (value as number) >= 0 && (value as number) < 64;
const small = (value: unknown) => JSON.stringify(value ?? null).length <= MAX_PAYLOAD;

export async function handleRoom(request: Request): Promise<Response> {
  if (request.method !== "POST") return fail("Use POST.", 405);
  let body: Body;
  try {
    body = await request.json() as Body;
  } catch {
    return fail("Invalid JSON.");
  }
  let store;
  try {
    store = getStore();
  } catch (error) {
    return fail((error as Error).message, 503);
  }
  const { action, code } = body;
  if (action === "create") {
    const room = newCode();
    const host = token();
    await store.set(key(room, "host"), host, TTL);
    await store.set(key(room, "state"), JSON.stringify({ status: "lobby", round: -1 }), TTL);
    return json({ code: room, host });
  }
  if (!isCode(code)) return fail("Unknown room code.");
  const state = await store.get(key(code, "state"));
  if (!state) return fail("This room has expired or does not exist.", 404);
  const isHost = async () => typeof body.host === "string" && body.host === await store.get(key(code, "host"));
  const seats = async () => Object.fromEntries(Object.entries(await store.hgetall(key(code, "seats")))
    .map(([seat, value]) => [seat, JSON.parse(value) as { token: string; quality: string }]));
  const isSeatOwner = async () => isSeat(body.seat) && typeof body.token === "string"
    && (await seats())[body.seat]?.token === body.token;

  switch (action) {
    case "join": {
      if (JSON.parse(state).status !== "lobby") return fail("Training has already started in this room.", 409);
      const seatToken = token();
      for (let seat = 0; seat < SEATS; seat++) {
        if (await store.hsetnx(key(code, "seats"), String(seat), JSON.stringify({ token: seatToken, quality: "clean" }), TTL)) {
          return json({ seat, token: seatToken });
        }
      }
      return fail("Every store seat is taken.", 409);
    }
    case "quality": {
      if (!await isSeatOwner() || !QUALITIES.includes(body.quality as string)) return fail("Not allowed.", 403);
      if (JSON.parse(state).status !== "lobby") return fail("Training has already started.", 409);
      await store.hset(key(code, "seats"), String(body.seat), JSON.stringify({ token: body.token, quality: body.quality }));
      return json({ ok: true });
    }
    case "poll": {
      const taken = await seats();
      const response: Record<string, unknown> = {
        state: JSON.parse(state),
        seats: Object.entries(taken).map(([seat, value]) => ({ seat: Number(seat), quality: value.quality })),
      };
      if (await isSeatOwner() && isRound(body.round)) {
        const work = await store.get(key(code, "request", body.seat as number, body.round));
        response.request = work ? JSON.parse(work) : null;
      }
      return json(response);
    }
    case "publish": {
      if (!await isHost() || !small(body.state)) return fail("Not allowed.", 403);
      await store.set(key(code, "state"), JSON.stringify(body.state), TTL);
      return json({ ok: true });
    }
    case "request": {
      if (!await isHost() || !isSeat(body.seat) || !isRound(body.round) || !small(body.request)) return fail("Not allowed.", 403);
      await store.set(key(code, "request", body.seat, body.round), JSON.stringify(body.request), TTL);
      return json({ ok: true });
    }
    case "submit": {
      if (!await isSeatOwner() || !isRound(body.round) || !small(body.reply)) return fail("Not allowed.", 403);
      await store.set(key(code, "reply", body.seat as number, body.round), JSON.stringify(body.reply), TTL);
      return json({ ok: true });
    }
    case "collect": {
      if (!await isHost() || !isSeat(body.seat) || !isRound(body.round)) return fail("Not allowed.", 403);
      const reply = await store.get(key(code, "reply", body.seat, body.round));
      return json({ reply: reply ? JSON.parse(reply) : null });
    }
    default:
      return fail("Unknown action.");
  }
}
