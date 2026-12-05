// Single-account sandbox only. Refresh on every delivery, including retries.
export async function recordSandboxPayment(event, stripe, snapshots, events) {
  if (event.livemode || event.type !== 'payment_intent.succeeded') return false;
  const p = await stripe.paymentIntents.retrieve(event.data.object.id);
  if (p.livemode || p.id !== event.data.object.id) throw new Error('Unexpected PaymentIntent');
  const snapshot = {id:p.id, amount:p.amount_received, currency:p.currency, status:p.status};
  await snapshots.updateOne({id:p.id}, {$set:snapshot}, {upsert:true});
  await events.updateOne({_id:event.id}, {$setOnInsert:{paymentId:p.id,receivedAt:new Date()}}, {upsert:true});
  return true;
}
