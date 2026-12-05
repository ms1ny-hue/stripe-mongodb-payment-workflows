# Stripe + MongoDB payment workflows (educational demo)

Let deterministic checks decide whether a payment matches; let AI explain exceptions. This independent tutorial uses synthetic data and a read-only reconciliation model. No production payments or refunds are made. The optional explanation step calls OpenRouter using synthetic fixtures only.

Project website: https://agenticfinancehq.com. Illustrated case study: https://agenticfinancehq.com/work/payment-reconciliation. Build write-up: https://www.stripecommunity.com/public/clubs/stablecoins/forum/boards/stablecoins-jzt/posts/how-to-build-ai-powered-payment-workflows-with-stripe-and-mongodb-0bro3r6s89.

## Run locally
Node.js 20+, npm. Run `npm install`, `npm test`, and `npm run reconcile`. Expected rows: o1 MATCHED 0, o2 REVIEW 50 (stale order price), o3 MATCHED 0, o4 HOLD null, o5 HOLD null (currency mismatch). The separate synthetic refund test yields 7500 gross, 2500 refunded, 5000 net before fees in USD cents. Pending refunds are excluded and duplicate IDs counted once. MATCHED refers to the original payment, not the post-refund net balance.

## Explain exceptions in plain English
Run `npm run explain` with no API key for a deterministic offline template. For o2, it returns REVIEW, difference 50 cents, possible stale cart price (synthetic note n1), and a suggestion to verify the original cart and order records. HOLD cases identify missing payment or currency mismatch. The rules own status and amounts.

To enable a real model, export OPENROUTER_API_KEY and optionally OPENROUTER_MODEL (default: openrouter/free). Run `npm run explain`. It sends only the built-in synthetic fixture and known synthetic notes; never customer records. Model availability and pricing depend on your chosen model, so check your OpenRouter account first. If the call fails or cites an unknown note ID, the script prints the offline template and exits nonzero. No credentials are committed. See https://openrouter.ai/docs/api/api-reference/chat/send-chat-completion-request.

For optional Atlas Vector Search, seed the notes and create the index as described below, then run RUN_VECTOR=1 npm run explain. The demo accepts only known synthetic note IDs from the account-filtered result, not database text. Without Atlas it uses the local synthetic notes. The live model and Atlas integrations require your credentials; tests mock the model call.

## MongoDB Atlas
Use a dedicated test deployment and set MONGODB_URI as an environment variable. Run `npm run atlas`; it seeds example records in stripe_mongo_tutorial_demo and uses the aggregation pipeline to join orders with normalized PaymentIntent snapshots. These fixtures are not live Stripe records. The webhook example refreshes current sandbox PaymentIntent state before upserting snapshots. A production system needs authenticated account scoping, concurrency handling, and separate fee, refund and payout reconciliation.

For the optional Vector Search demo create a vector search index named notes_vector on the notes collection using the vectorIndex definition in atlas-pipeline.mjs. Once the index is ready, set RUN_VECTOR=1 and rerun npm run atlas. The examples use hand-written 3-dimensional vectors only to illustrate filtering. Use model-generated embeddings for real semantic retrieval. The account filter must come from server-side authorization; it does not replace access control. Expect demo-a notes only, never demo-b.

## Webhook sandbox
Sign into Stripe CLI in sandbox mode. Run `stripe listen --forward-to localhost:4242/webhook`. Set STRIPE_WEBHOOK_SECRET to its printed signing secret and STRIPE_SECRET_KEY to a test secret. Set MONGODB_URI. Run `npm run webhook` and from another terminal run `stripe trigger payment_intent.succeeded`. The handler verifies signatures, retrieves current sandbox PaymentIntent state, upserts its normalized snapshot, and stores the event ID once. It never executes money movement. In Atlas Data Explorer, inspect the new payment_snapshots record (id starts pi_). In the orders collection, insert a document with a unique id such as sandbox-order, paymentId equal to that exact pi_ ID, and amount and currency equal to the expected test order. Run npm run atlas; expect MATCHED and difference 0 when the payment succeeded and the amounts match. This is a manual sandbox verification, not a claimed live test. The fixture method stablecoin is a human-readable label, not a Stripe API value (crypto). Do not commit credentials.

## Verification
The local suite checks reconciliation, refunds, aggregation semantics using Mingo, vector-query construction, a mocked sandbox-event-to-snapshot flow, offline explanation and mocked OpenRouter responses. Live Atlas/Stripe integration is not tested here; use the sandbox steps above. This is an independent educational example, not Stripe or MongoDB endorsed, production-ready, or financial, legal or tax advice.

Docs: https://docs.stripe.com/webhooks · https://docs.stripe.com/payments/stablecoin-payments · https://www.mongodb.com/docs/manual/reference/operator/aggregation/lookup/ · https://www.mongodb.com/docs/vector-search/query/aggregation-stages/vector-search-stage/
