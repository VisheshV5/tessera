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

No environment variables or API credentials are required. Open `/demo` to inspect local rows, train individual models, launch a federated run, and inspect results and simulated earnings. The marketplace is at `/marketplace`.

## Deploy on Vercel

Import the repository with **Root Directory** set to `tessera`. The checked-in Vercel configuration uses the Vite framework, installs with `npm ci`, builds with `npm run build`, and serves `dist`. It rewrites the demo and marketplace paths to the application entry point so opening or refreshing either URL works. Assets use root-relative URLs. Node.js 22 is selected through `package.json`.

## Architecture and evaluation

- Three seeded datasets represent different concentrations of fraud patterns. The UI regenerates a copy to let reviewers inspect the synthetic rows. Each merchant worker independently generates its training set, receives a checkpoint, and returns a parameter delta and sample count.
- The coordinator uses the repository’s neural classifier and sample-weighted FedAvg. All models use a common seeded initial checkpoint and eight rounds of two local epochs. A singleton federation is an independently trained baseline under the same schedule.
- The 1,200-row validation benchmark and 1,200-row test benchmark come from separate random streams. Training workers receive neither. Validation loss is used for contribution valuation and round diagnostics. Test metrics use an ex ante 0.15 alert threshold for precision, recall, F1, confusion matrix, and false positive rate. PR-AUC is stepwise average precision, with tied scores grouped.
- Exact Shapley values reuse the repository’s coalition formula. The demo trains every nonempty merchant subset independently. The empty coalition is the initial model. Utility is the decrease in validation log loss from that initial model. The sum of Shapley values equals the full coalition’s utility. The removal column shows how much validation loss rises or falls when leaving one merchant out.
- The simulated $1,200 revenue pool pays a 15% platform fee. Positive Shapley values divide the $1,020 remainder proportionally. Negative values remain visible and earn $0. If every value is non-positive, the pool stays unallocated. Largest-remainder rounding conserves whole cents.

## Product status

| Status | Scope |
| --- | --- |
| Operational | Browser training, worker-based parameter exchange, held-out evaluation, exact coalition valuation, dashboard and marketplace listing |
| Simulated | Merchants, transaction data, marketplace revenue and payout history. Sessions last for the current page visit. |
| Planned | Merchant connectors and onboarding, authenticated remote training, shared checkpoint distribution, financial settlement, and privacy safeguards |

The synthetic benchmark demonstrates the mechanics and cannot establish real-world fraud performance. Browser workers simulate participant boundaries on a single device. In production each merchant would run training on its own systems. Updates can leak information, so a production design needs safeguards such as secure aggregation and differential privacy. Exact Shapley retraining grows exponentially with the number of participants and poses additional privacy and coordination trade-offs. A representative and lawfully sourced validation dataset is needed for production valuation.

The planned Stripe Connect integration would verify businesses through connected-account onboarding. A server-side settlement service would persist an auditable allocation, handle webhooks and idempotent transfers, and reconcile payout states. The prototype runs no payment API and sends no funds.

## Repository changes

The prior prototype coupled training to a large static dataset, legacy payment contracts and a GitHub Pages base path. The overhaul retains the MLP, deterministic random number generation, weighted model aggregation, log loss, and exact Shapley calculation. The browser worker protocol and experiment now focus on e-commerce fraud and require no static transaction downloads or backend services.
