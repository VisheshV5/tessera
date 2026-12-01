# Tessera

Tessera is a prototype marketplace for collaborative AI training on private business data. The first network is e-commerce fraud detection for independent merchants, including Shopify merchants.

## Run locally

Use Node.js 22 and npm from the `tessera/` application directory.

```sh
npm ci
npm run dev
npm run lint
npm run test
npm run build
npm run preview
```

For the production browser smoke test, build first and run `npx playwright install chromium` followed by `node tests/browser.mjs`. Set `TESSERA_CHROME` to use an existing Chrome executable.

The demo runs without credentials. Open `/demo` for the guided walkthrough, `/live` to run the network across phones, and `/marketplace` for the listing.

Optional environment variables (in `.env` locally or in Vercel project settings):

| Variable | Enables |
| --- | --- |
| `ANTHROPIC_API_KEY` | "Explain with Claude" on the Screen step (`/api/explain`, Claude Opus 5.5). Without it the panel says explanations are not configured. |
| `KV_REST_API_URL`, `KV_REST_API_TOKEN` (or `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`) | Live rooms on Vercel (`/api/room`). Connect Upstash Redis from the Vercel Marketplace. `npm run dev` uses an in-memory store instead. |

## Deploy on Vercel

Import the repository with **Root Directory** set to `tessera`. The checked-in Vercel configuration uses the Vite framework, installs with `npm ci`, builds with `npm run build`, and serves `dist`. Functions in `api/` (shared code in `server/`) deploy as Vercel Functions. It rewrites the demo, live and marketplace paths to the application entry point so opening or refreshing either URL works. Assets use root-relative URLs. Node.js 22 is selected through `package.json`.

## Architecture and evaluation

- Four seeded stores each mostly see one of three fraud patterns (two risk signals rising together); Quickship Outlet sees a little of each. Any store's labels can be switched to Noisy (a third flipped) or Poisoned (real fraud relabeled legitimate, the same number of honest orders blamed). Each merchant worker generates its own rows, receives checkpoints, and returns parameter deltas and a sample count.
- The coordinator uses the repository’s neural classifier and sample-weighted FedAvg. All models start from a common seeded checkpoint and run eight rounds of two local epochs. Every nonempty subset of merchants (15 coalitions) trains in parallel inside the same rounds: each merchant receives one checkpoint per coalition it belongs to and returns one delta per checkpoint. Singleton coalitions are the solo baselines.
- The 1,200-row validation benchmark and 1,200-row test benchmark come from separate random streams and mix all three patterns. Training workers receive neither. The headline metric is catch rate: the share of test fraud flagged while at most 1% of legitimate test orders are flagged. Precision, recall, F1, confusion matrix and false positive rate use a fixed 0.3 alert threshold. PR-AUC is stepwise average precision, with tied scores grouped. With clean data the shared model catches 50% of test fraud vs 19–31% for each store alone; the dollar panel converts that into losses prevented per 100 fraud attempts at a user-set loss per order.
- Exact Shapley values use utility = decrease in validation log loss from the initial model, so they sum to the full coalition’s utility. With Quickship’s labels poisoned, its value turns negative and it earns $0 (covered by `tests/demo.test.ts`).
- Screen an order scores one binned order with the shared model and every solo model and lists the signals that moved the score. "Explain with Claude" sends only those six bins and the scores to `/api/explain`.
- Live rooms (`/live`) run the same protocol over HTTP: a host browser coordinates, up to four phones claim merchant seats and train on their own generated rows, and unclaimed seats are simulated in the host browser. Phones only send deltas through `/api/room`.
- The simulated $1,200 revenue pool pays a 15% platform fee. Positive Shapley values divide the $1,020 remainder proportionally. Negative values remain visible and earn $0. If every value is non-positive, the pool stays unallocated. Largest-remainder rounding conserves whole cents.

## Product status

| Status | Scope |
| --- | --- |
| Operational | Browser training, worker-based parameter exchange, multi-device live rooms, held-out evaluation, exact coalition valuation, data-quality pricing, order screening with Claude explanations, dashboard and marketplace listing |
| Simulated | Merchants, transaction data, marketplace revenue and payout history. Sessions last for the current page visit. |
| Planned | Merchant connectors and onboarding, authenticated remote training, shared checkpoint distribution, financial settlement, and privacy safeguards |

The synthetic benchmark demonstrates the mechanics and cannot establish real-world fraud performance. Browser workers simulate participant boundaries on a single device. In production each merchant would run training on its own systems. Updates can leak information, so a production design needs safeguards such as secure aggregation and differential privacy. Exact Shapley retraining grows exponentially with the number of participants and poses additional privacy and coordination trade-offs. A representative and lawfully sourced validation dataset is needed for production valuation.

The planned Stripe Connect integration would verify businesses through connected-account onboarding. A server-side settlement service would persist an auditable allocation, handle webhooks and idempotent transfers, and reconcile payout states. The prototype runs no payment API and sends no funds.

## Repository changes

The prior prototype coupled training to a large static dataset, legacy payment contracts and a GitHub Pages base path. The overhaul retains the MLP, deterministic random number generation, weighted model aggregation, log loss, and exact Shapley calculation. The browser worker protocol and experiment now focus on e-commerce fraud and require no static transaction downloads or backend services.
