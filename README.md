# Stripe + MongoDB payment workflows (educational demo)

Let deterministic checks decide whether a payment matches; let AI explain exceptions. This independent tutorial uses synthetic data and a read-only reconciliation model. No production payments, refunds, or AI API calls are made.

## Run locally
Node.js 20+, npm. Run `npm install`, `npm test`, and `npm run reconcile`. Expected rows: o1 MATCHED 0, o2 REVIEW 50 (stale order price), o3 MATCHED 0, o4 HOLD null, o5 HOLD null (currency mismatch). The separate synthetic refund test yields 7500 gross, 2500 refunded, 5000 net before fees in USD cents. Pending refunds are excluded and duplicate IDs counted once.

## MongoDB Atlas
Use a dedicated test deployment and set MONGODB_URI as an environment variable. Run `npm run atlas`; it seeds example records in stripe_mongo_tutorial_demo and uses the aggregation pipeline to join orders with normalized PaymentIntent snapshots. These fixtures are not live Stripe records. For live reconciliation retrieve current Stripe state before upserting snapshots, scope all records and joins to authenticated accounts, and reconcile fees, refunds and payouts separately.

For the optional Vector Search demo create a vector search index named notes_vector on the notes collection using the vectorIndex definition in atlas-pipeline.mjs. Once the index is ready, set RUN_VECTOR=1 and rerun npm run atlas. The examples use hand-written 3-dimensional vectors only to illustrate filtering. Use model-generated embeddings for real semantic retrieval. The account filter must come from server-side authorization; it does not replace access control. Expect demo-a notes only, never demo-b.

## Webhook sandbox
Sign into Stripe CLI in sandbox mode. Run `stripe listen --forward-to localhost:4242/webhook`. Set STRIPE_WEBHOOK_SECRET to its printed signing secret and STRIPE_SECRET_KEY to a test secret. Set MONGODB_URI. Run `npm run webhook` and from another terminal run `stripe trigger payment_intent.succeeded`. The handler verifies signatures and stores each event ID once. It does not automatically populate current snapshots or execute money movement. Do not commit credentials.

## Verification
The local suite checks reconciliation, refunds, aggregation semantics using Mingo and vector-query construction. Live Atlas/Stripe integration is not tested here; use the sandbox steps above. This is an independent educational example, not Stripe or MongoDB endorsed, production-ready, or financial, legal or tax advice.

Docs: https://docs.stripe.com/webhooks · https://docs.stripe.com/payments/stablecoin-payments · https://www.mongodb.com/docs/manual/reference/operator/aggregation/lookup/ · https://www.mongodb.com/docs/vector-search/query/aggregation-stages/vector-search-stage/
