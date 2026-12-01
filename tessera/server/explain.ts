import Anthropic from "@anthropic-ai/sdk";
import { bands, features, merchants } from "../src/demo/data";

/**
 * Explains a fraud score in plain English with Claude. The request carries only the
 * binned order signals and model scores, never raw customer data.
 */
const SYSTEM = `You explain fraud scores from Tessera, a network where independent online stores train one shared fraud model without sharing their order data.

You receive one order's risk signals (each binned Low / Moderate / Elevated / High), the shared model's fraud probability, each store's solo model probability, and which signals moved the shared score most.

Network context: Fieldwork mostly sees rapid repeat orders from brand-new accounts (order velocity + account recency). Parcel Studio mostly sees address mismatches on large baskets (address risk + basket value). Common Thread mostly sees unfamiliar devices with checkout retries (device risk + checkout risk). Quickship Outlet sees a little of every pattern.

Write for a store owner, in at most three short sentences of plain prose (no markdown, no lists):
1. The verdict and the main reason, naming the signals that drove it.
2. Which store's experience taught the shared model this pattern, if one clearly fits, and how a store's solo model compares.
3. A practical next step (for example hold for manual review, request verification, or ship).
Use only the facts given. Do not invent customer details.`;

const percent = (value: number) => `${Math.round(value * 100)}%`;
const isProbability = (value: unknown): value is number => typeof value === "number" && value >= 0 && value <= 1;

export async function handleExplain(request: Request): Promise<Response> {
  if (request.method !== "POST") return Response.json({ error: "Use POST." }, { status: 405 });
  let body: { order?: unknown; shared?: unknown; solo?: unknown; drivers?: unknown };
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON." }, { status: 400 });
  }
  const { order, shared, solo, drivers } = body;
  const valid = Array.isArray(order) && order.length === features.length && order.every((b) => Number.isInteger(b) && b >= 0 && b < bands.length)
    && isProbability(shared)
    && Array.isArray(solo) && solo.length === merchants.length && solo.every(isProbability)
    && Array.isArray(drivers) && drivers.length === features.length && drivers.every((d) => typeof d === "number" && Math.abs(d) <= 1);
  if (!valid) return Response.json({ error: "Invalid order." }, { status: 400 });

  const facts = [
    "Order signals:",
    ...features.map((name, i) => `- ${name}: ${bands[order[i] as number]} (moves shared score by ${(drivers as number[])[i] >= 0 ? "+" : ""}${Math.round((drivers as number[])[i] * 100)} points)`),
    `Shared network model: ${percent(shared)} fraud probability (alert threshold 30%).`,
    "Solo models, each trained on one store's data only:",
    ...merchants.map(({ name }, i) => `- ${name}: ${percent((solo as number[])[i])}`),
  ].join("\n");

  try {
    const client = new Anthropic();
    const response = await client.beta.messages.create({
      model: "claude-opus-5-5",
      max_tokens: 2000,
      // Short, latency-sensitive explanation: keep thinking light.
      output_config: { effort: "low" },
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      system: SYSTEM,
      messages: [{ role: "user", content: facts }],
    });
    if (response.stop_reason === "refusal") {
      return Response.json({ error: "Claude declined to explain this order." }, { status: 422 });
    }
    const text = response.content.flatMap((block) => block.type === "text" ? [block.text] : []).join("").trim();
    return Response.json({ text, model: response.model });
  } catch (error) {
    if (error instanceof Anthropic.AuthenticationError) {
      return Response.json({ error: "AI explanations are not configured on this deployment." }, { status: 503 });
    }
    if (error instanceof Anthropic.RateLimitError) {
      return Response.json({ error: "Too many explanation requests. Try again shortly." }, { status: 429 });
    }
    if (error instanceof Anthropic.APIError) {
      return Response.json({ error: "Claude could not answer right now." }, { status: 502 });
    }
    // The client throws before any request when no credentials are configured.
    return Response.json({ error: "AI explanations are not configured on this deployment." }, { status: 503 });
  }
}
