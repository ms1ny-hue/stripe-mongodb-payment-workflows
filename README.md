# Stripe + MongoDB payment reconciliation with AI explanations

[![test](https://github.com/ms1ny-hue/stripe-mongodb-payment-workflows/actions/workflows/test.yml/badge.svg)](https://github.com/ms1ny-hue/stripe-mongodb-payment-workflows/actions/workflows/test.yml)

Rules decide whether a payment matches its order. AI only explains the exceptions, using notes found with MongoDB Atlas Vector Search.

Built by [Agentic Finance HQ](https://agenticfinancehq.com). Illustrated case study: https://agenticfinancehq.com/work/payment-reconciliation

[Original Stripe Stablecoins Community walkthrough](https://www.stripecommunity.com/public/clubs/stablecoins/forum/boards/stablecoins-jzt/posts/how-to-build-ai-powered-payment-workflows-with-stripe-and-mongodb-0bro3r6s89)

## What it does
- **Reconciles** orders against Stripe PaymentIntents and Refunds: `MATCHED`, `PARTIALLY_REFUNDED`, `REFUNDED`, `REVIEW` or `HOLD`.
- **Counts refunds correctly:** a refund webhook retry is counted once, and pending or failed refunds never reduce the net.
- **Finds evidence** with Atlas Vector Search, using real embeddings from the MongoDB Atlas Embedding API (Voyage AI), filtered to one account.
- **Explains** each exception in plain English with an LLM, which can cite only notes it was given and can never change a status or amount.
- **Runs in Atlas** with one aggregation pipeline that returns exactly the same rows as the JavaScript rules (tested).

## Quickstart (no accounts needed)
Node.js 22.9+.
```bash
npm install
npm test
npm run reconcile
npm run explain
```
Expected reconciliation:

| Order | Status | Why |
|---|---|---|
| o1 | MATCHED | Paid in full |
| o2 | REVIEW | Payment is 50 cents short (old cart price) |
| o3 | PARTIALLY_REFUNDED | Stablecoin payment of $75, $25 refunded |
| o4 | HOLD | No payment found |
| o5 | HOLD | Paid in EUR, ordered in USD |

Without API keys, embeddings fall back to a local keyword hash and explanations use an offline template, so everything runs offline.

## Add the real services
Copy `.env.example` to `.env` and fill in what you need; `npm run atlas`, `webhook` and `explain` load it.

| Step | Set | Run |
|---|---|---|
| Embeddings | `VOYAGE_API_KEY` (MongoDB Atlas model API key) | used by `npm run atlas` and `RUN_VECTOR=1 npm run explain` |
| Atlas | `MONGODB_URI` for a test cluster | `npm run atlas` seeds data and runs the pipeline |
| Vector Search | Create index `notes_vector` on `notes` from `vectorIndex` in `atlas-pipeline.mjs` | `RUN_VECTOR=1 npm run atlas` |
| AI explanations | `OPENROUTER_API_KEY`, optional `OPENROUTER_MODEL` | `npm run explain` |
| Stripe webhooks | `STRIPE_SECRET_KEY` (sandbox), `STRIPE_WEBHOOK_SECRET`, `MONGODB_URI` | `npm run webhook` |

Webhook test with the Stripe CLI in sandbox mode:
```bash
stripe listen --latest --forward-to localhost:4242/webhook   # prints a whsec_ signing secret
export STRIPE_WEBHOOK_SECRET=whsec_...   # in a second terminal, with STRIPE_SECRET_KEY and MONGODB_URI
npm run webhook
stripe trigger payment_intent.succeeded
stripe trigger charge.refunded
```
`--latest` matters: Stripe sends `refund.*` events for card refunds only on API version 2024-10-28 or later.
The handler verifies the signature, re-reads the PaymentIntent or Refund from Stripe on every delivery, and upserts it by ID. It handles `payment_intent.succeeded`, `refund.created`, `refund.updated` and `refund.failed`. It never moves money.

## Stablecoin note
Stripe stablecoin payments support full and partial refunds, and the refund goes back as stablecoins to the customer's original wallet ([Stripe docs](https://docs.stripe.com/payments/stablecoin-payments#refunds)). In this repo, `method: "stablecoin"` in `fixture.json` is a readable label; the Stripe payment method type is `crypto`.

## Files
| File | Purpose |
|---|---|
| `rules.mjs` | Reconciliation and refund rules |
| `atlas-pipeline.mjs` | Aggregation pipeline, vector index and `$vectorSearch` query |
| `embed.mjs` | MongoDB Atlas Embedding API client with offline fallback |
| `explain.mjs` | Retrieval plus LLM explanation with evidence checks |
| `snapshot.mjs`, `server.mjs` | Stripe webhook handling |
| `test.mjs` | 16 tests; CI runs them on Node 22 and 24 |

## Scope
Synthetic data only. Fees, payouts and multi-account authorization are out of scope. Independent educational example, not endorsed by Stripe or MongoDB, not production-ready, and not financial, legal or tax advice.

Docs: [Stripe webhooks](https://docs.stripe.com/webhooks) · [Stripe refund events](https://docs.stripe.com/changelog/acacia/2024-10-28/refund-webhook-update) · [MongoDB $vectorSearch](https://www.mongodb.com/docs/vector-search/query/aggregation-stages/vector-search-stage/) · [Atlas Embedding API](https://www.mongodb.com/docs/api/doc/atlas-embedding-and-reranking-api/operation/operation-createembedding)

MIT License.
