// Single-account sandbox only. Refresh from Stripe on every delivery, including retries,
// so the stored snapshot always reflects current state, not the event payload.
export async function recordSandboxPayment(event, stripe, snapshots, events) {
  if (event.livemode || event.type !== 'payment_intent.succeeded') return false;
  const p = await stripe.paymentIntents.retrieve(event.data.object.id);
  if (p.livemode || p.id !== event.data.object.id) throw new Error('Unexpected PaymentIntent');
  const snapshot = {id: p.id, amount: p.amount_received, currency: p.currency, status: p.status};
  await snapshots.updateOne({id: p.id}, {$set: snapshot}, {upsert: true});
  await events.updateOne({_id: event.id}, {$setOnInsert: {paymentId: p.id, receivedAt: new Date()}}, {upsert: true});
  return true;
}
export const REFUND_EVENTS = new Set(['refund.created', 'refund.updated', 'refund.failed']);
// Stores the current refund state. Pending and failed refunds are stored but never reduce the net.
export async function recordSandboxRefund(event, stripe, refunds, events) {
  if (event.livemode || !REFUND_EVENTS.has(event.type)) return false;
  const r = await stripe.refunds.retrieve(event.data.object.id);
  if (r.id !== event.data.object.id || !r.payment_intent) throw new Error('Unexpected Refund');
  const paymentId = typeof r.payment_intent === 'string' ? r.payment_intent : r.payment_intent.id;
  const snapshot = {id: r.id, paymentId, amount: r.amount, currency: r.currency, status: r.status};
  await refunds.updateOne({id: r.id}, {$set: snapshot}, {upsert: true});
  await events.updateOne({_id: event.id}, {$setOnInsert: {refundId: r.id, receivedAt: new Date()}}, {upsert: true});
  return true;
}
