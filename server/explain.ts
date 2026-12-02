import Anthropic from "@anthropic-ai/sdk";
import { LEVELS, merchants, signals } from "../src/demo/data";

/**
 * Explains a refund-abuse score in plain English with Claude. The request carries only the
 * claim's signal levels and model scores, never customer data.
 */
const SYSTEM = `You explain refund-abuse scores from Tessera, a network where independent online stores train one shared model to spot refund and return abuse, without sharing their customer data.

You receive one refund claim's signals (each at one of four levels, from least to most suspicious) and, for the shared model and each store's own solo model, how the claim ranks against that model's genuine claims (for example "riskier than 99% of genuine claims"). You also get how much each signal moved the shared model's ranking.

Network context: ${merchants.map((m) => `${m.name} (${m.category}) mostly sees: ${m.sees}.`).join(" ")}

Write for a store's support lead, in at most three short sentences of plain prose (no markdown, no lists):
1. The verdict and the main reason, naming the signals that drove it.
2. Which kind of store taught the shared model this pattern, if one clearly fits, and how a store's solo model compares.
3. A practical next step: approve the refund, ask for proof (a photo or a return), or hold for review.
Use only the facts given. Do not invent customer details.`;

const percent = (value: number) => `${Math.round(value * 100)}%`;
const isProbability = (value: unknown): value is number => typeof value === "number" && value >= 0 && value <= 1;

export async function handleExplain(request: Request): Promise<Response> {
  if (request.method !== "POST") return Response.json({ error: "Use POST." }, { status: 405 });
  let body: { claim?: unknown; shared?: unknown; solo?: unknown; drivers?: unknown };
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON." }, { status: 400 });
  }
  const { claim, shared, solo, drivers } = body;
  const valid = Array.isArray(claim) && claim.length === signals.length && claim.every((b) => Number.isInteger(b) && b >= 0 && b < LEVELS)
    && isProbability(shared)
    && Array.isArray(solo) && solo.length === merchants.length && solo.every(isProbability)
    && Array.isArray(drivers) && drivers.length === signals.length && drivers.every((d) => typeof d === "number" && Math.abs(d) <= 1);
  if (!valid) return Response.json({ error: "Invalid claim." }, { status: 400 });

  const facts = [
    "Refund claim signals:",
    ...signals.map((signal, i) => `- ${signal.name}: ${signal.levels[claim[i] as number]} (level ${(claim[i] as number) + 1} of ${LEVELS}; moves the shared ranking by ${(drivers as number[])[i] >= 0 ? "+" : ""}${Math.round((drivers as number[])[i] * 100)} points)`),
    `Shared network model: riskier than ${percent(shared)} of genuine claims. Tessera holds a claim for review above 99%, asks for proof above 95%, and otherwise approves the refund.`,
    "Solo models, each trained on one store's claims only (same scale):",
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
      return Response.json({ error: "Claude declined to explain this claim." }, { status: 422 });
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
