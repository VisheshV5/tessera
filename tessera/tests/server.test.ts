import { expect, test } from "vitest";
import { handleRoom } from "../server/rooms";
import { handleExplain } from "../server/explain";

const post = (handler: (request: Request) => Promise<Response>, body: unknown) =>
  handler(new Request("http://localhost/api", { method: "POST", body: JSON.stringify(body) }));
const room = async (body: unknown) => {
  const response = await post(handleRoom, body);
  return { status: response.status, body: await response.json() };
};

test("rooms hand out one seat per store, relay work between host and phone, and reject strangers", async () => {
  const { body: created } = await room({ action: "create" });
  const code = created.code;
  const seats = [];
  for (let i = 0; i < 5; i++) seats.push((await room({ action: "join", code })).body);
  expect(seats.map((seat) => seat.seat)).toEqual([0, 1, 2, 3, 4]);
  expect((await room({ action: "join", code })).status).toBe(409);

  const phone = seats[1];
  expect((await room({ action: "quality", code, seat: 1, token: phone.token, quality: "poisoned" })).status).toBe(200);
  expect((await room({ action: "quality", code, seat: 1, token: "wrong", quality: "clean" })).status).toBe(403);
  const work = { id: 1, round: 0, quality: "poisoned", models: [] };
  expect((await room({ action: "request", code, host: "wrong", seat: 1, round: 0, request: work })).status).toBe(403);
  await room({ action: "request", code, host: created.host, seat: 1, round: 0, request: work });
  const polled = await room({ action: "poll", code, seat: 1, token: phone.token, round: 0 });
  expect(polled.body.request).toEqual(work);
  expect(polled.body.seats.find((seat: { seat: number }) => seat.seat === 1).quality).toBe("poisoned");
  expect((await room({ action: "poll", code, seat: 1, token: "wrong", round: 0 })).body.request).toBeUndefined();
  await room({ action: "submit", code, seat: 1, token: phone.token, round: 0, reply: [{ mask: 2, n: 1, delta: [0] }] });
  expect((await room({ action: "collect", code, host: created.host, seat: 1, round: 0 })).body.reply).toEqual([{ mask: 2, n: 1, delta: [0] }]);
  expect((await room({ action: "poll", code: "ZZZZZ" })).status).toBe(404);
});

test("explanations validate their input before any model call", async () => {
  expect((await post(handleExplain, { claim: [9, 0, 0, 0, 0, 0], shared: 0.5, solo: [0, 0, 0, 0, 0], drivers: [0, 0, 0, 0, 0, 0] })).status).toBe(400);
  expect((await post(handleExplain, { claim: [0, 0, 0, 0, 0, 0], shared: 2, solo: [0, 0, 0, 0, 0], drivers: [0, 0, 0, 0, 0, 0] })).status).toBe(400);
  expect((await post(handleExplain, { claim: [0, 0, 0, 0, 0, 0], shared: 0.5, solo: [0, 0, 0, 0], drivers: [0, 0, 0, 0, 0, 0] })).status).toBe(400);
});
