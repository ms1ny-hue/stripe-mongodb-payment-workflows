import express from 'express';
import Stripe from 'stripe';
import {MongoClient} from 'mongodb';
import {recordSandboxPayment, recordSandboxRefund, REFUND_EVENTS} from './snapshot.mjs';
const key = process.env.STRIPE_SECRET_KEY;
if (!key?.startsWith('sk_test_')) throw new Error('Use a Stripe sandbox secret key');
const secret = process.env.STRIPE_WEBHOOK_SECRET;
if (!secret?.startsWith('whsec_')) throw new Error('Set webhook signing secret');
const stripe = new Stripe(key);
const mongo = await MongoClient.connect(process.env.MONGODB_URI);
const db = mongo.db('stripe_mongo_tutorial_demo');
const events = db.collection('events');
const snapshots = db.collection('payment_snapshots');
const refunds = db.collection('refunds');
await snapshots.createIndex({id: 1}, {unique: true});
await refunds.createIndex({id: 1}, {unique: true});
const app = express();
app.post('/webhook', express.raw({type: 'application/json'}), async (req, res) => {
  let event;
  try { event = stripe.webhooks.constructEvent(req.body, req.headers['stripe-signature'], secret); }
  catch { return res.sendStatus(400); }
  if (event.livemode) return res.sendStatus(200);
  try {
    if (event.type === 'payment_intent.succeeded') await recordSandboxPayment(event, stripe, snapshots, events);
    else if (REFUND_EVENTS.has(event.type)) await recordSandboxRefund(event, stripe, refunds, events);
    return res.sendStatus(200);
  } catch { return res.sendStatus(503); } // Stripe retries on non-2xx
});
app.listen(4242, '127.0.0.1');
