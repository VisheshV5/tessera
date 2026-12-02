# Tessera

**Catch the refund abusers your store can't see alone.**

Serial refund abusers hit many online stores, and each store only sees a claim or two. Tessera lets stores train one shared model to spot refund and return abuse without sharing customer data, then pays each store back according to how much its data improved the model.

- **Train together, privately.** Each store trains on its own claims. Only model updates leave the store.
- **Everyone gets the model.** In the demo, the shared model catches 73% of abusive claims, against 24–37% for any store alone.
- **Paid by contribution.** Each store pays a $100 fee. Tessera keeps 30%, and the other $350 is split by Shapley value. A store whose data makes the model worse gets $0.

The demo runs entirely in the browser on simulated stores. Open `/demo` for the five-step walkthrough and `/live` to run the network across phones.

## Run locally

Requires Node.js 22 and npm.

```sh
npm ci
npm run dev        # http://localhost:5173
```

| Command | What it does |
| --- | --- |
| `npm run lint` | ESLint over `src`, `tests`, `server` and `api` |
| `npm run test` | Unit tests (Vitest) |
| `npm run build` | Type-check and build to `dist/` |
| `npm run preview` | Serve the production build |

For the browser smoke test, build first, run `npx playwright install chromium`, then `node tests/browser.mjs`. Set `TESSERA_CHROME` to use an existing Chrome executable instead.

## Configuration

The demo needs no credentials. Two optional features use environment variables, set in `.env` locally or in the Vercel project settings:

| Variable | Enables |
| --- | --- |
| `ANTHROPIC_API_KEY` | "Explain this with Claude" on the Check a claim step (`/api/explain`, Claude Opus 5.5). Without it the panel says explanations are not configured. |
| `KV_REST_API_URL`, `KV_REST_API_TOKEN` (or `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`) | Live rooms on Vercel (`/api/room`). Connect Upstash Redis from the Vercel Marketplace. `npm run dev` uses an in-memory store instead. |

## Project layout

| Path | Contents |
| --- | --- |
| `src/app/` | React pages: landing, the five-step demo, live rooms |
| `src/demo/` | Simulated stores and claims, the training session, payouts |
| `src/engine/` | The model, federated averaging, metrics and exact Shapley values |
| `server/` | Claude explanations and live-room logic, shared by `api/` and the dev server |
| `api/` | Vercel Functions |
| `tests/` | Unit tests and the Playwright smoke test |

## Deploy on Vercel

Import the repository with the default root directory. `vercel.json` selects the Vite framework, installs with `npm ci`, builds with `npm run build` and serves `dist`. Functions in `api/` deploy as Vercel Functions. The demo and live paths are rewritten to the app entry point so refreshing either URL works, and the old `/marketplace` path redirects to `/demo`. Node.js 22 is selected through `package.json`.

## Architecture and evaluation

- Five seeded stores each hold refund and return claims with a confirmed outcome (abuse or genuine). Each claim has six signals at four levels: past refund claims, account age, order value, delivery proof, time to claim, and accounts on the device. Abuse comes in three patterns, each raising two signals together: serial refunders on fresh accounts, "never arrived" claims on unproven deliveries, and refund rings on shared devices. Each store almost only sees one pattern; Halden Audio is the only store that sees refund rings. Any store's labels can be switched to sloppy (a third flipped) or cheating (abuse relabeled genuine, the same number of genuine customers blamed).
- The coordinator uses the repository’s neural classifier and sample-weighted FedAvg. All models start from a common seeded checkpoint and run eight rounds of two local epochs. Every nonempty subset of stores (31 coalitions) trains in parallel inside the same rounds: each store receives one checkpoint per coalition it belongs to and returns one delta per checkpoint. Singleton coalitions are the solo baselines.
- The 1,200-claim validation and test benchmarks come from separate random streams and mix all three patterns. Training workers receive neither. The headline metric is catch rate: the share of abusive test claims flagged while at most 1% of genuine claims are flagged. With honest data the shared model catches 73% vs 24–37% for each store alone. The dollar column assumes a $120 average refund.
- Exact Shapley values use utility = validation average precision (ranking quality) gained over the untrained model, so they sum to the full coalition’s gain. Ranking is used instead of log loss because a specialist store's overconfident solo model would otherwise look harmful in small coalitions. When Trailhead Supply cheats, its value turns negative, it earns $0, and every honest store's payout rises (covered by `tests/demo.test.ts`).
- Pricing: each store pays a $100 fee, Tessera keeps 30%, and the remaining $350 is split by positive Shapley value, so a store breaks even at 28.57% of the pool. Largest-remainder rounding conserves whole cents. With everyone honest the value is spread evenly and each store's net cost is $5–$62; when one store cheats, Ember & Oak makes money.
- Check a claim ranks a claim against each model's held-out genuine claims. Above the 99th percentile it is held for review, above the 95th the store asks for proof, otherwise it is approved. "Explain this with Claude" sends only the six signal levels and those rankings to `/api/explain`.
- Live rooms (`/live`) run the same protocol over HTTP: a host browser coordinates, up to five phones claim store seats and train on their own generated claims, and unclaimed seats are simulated in the host browser. Phones only send deltas through `/api/room`.

## Product status

| Status | Scope |
| --- | --- |
| Operational | Browser training, worker-based parameter exchange, multi-device live rooms, held-out evaluation, exact coalition valuation, fee-and-payout pricing, cheater detection, claim checking with Claude explanations |
| Simulated | Stores, refund claims, fees and payouts. Sessions last for the current page visit. |
| Planned | Shopify and returns-platform connectors, onboarding, authenticated remote training, shared checkpoint distribution, financial settlement, and privacy safeguards |

The synthetic benchmark demonstrates the mechanics and cannot establish real-world abuse-detection performance. Browser workers simulate participant boundaries on a single device. In production each store would run training on its own systems. Updates can leak information, so a production design needs safeguards such as secure aggregation and differential privacy. Exact Shapley retraining grows exponentially with the number of participants and poses additional privacy and coordination trade-offs. A representative and lawfully sourced validation dataset is needed for production valuation.

The planned Stripe Connect integration would verify businesses through connected-account onboarding. A server-side settlement service would persist an auditable allocation, handle webhooks and idempotent transfers, and reconcile payout states. The prototype runs no payment API and sends no funds.

## Repository changes

The prior prototype coupled training to a large static dataset, legacy payment contracts and a GitHub Pages base path. The overhaul retains the MLP, deterministic random number generation, weighted model aggregation, log loss, and exact Shapley calculation. The browser worker protocol and experiment now focus on refund and return abuse and require no static transaction downloads or backend services.
