// Deterministic rules own every status and amount. AI only explains exceptions.
export function refundedAmount(payment, refunds = []) {
  // Succeeded refunds only (pending and failed do not count); a webhook retry can deliver the same refund twice.
  const byId = new Map((refunds ?? []).filter(r => r.paymentId === payment.id && r.status === 'succeeded').map(r => [r.id, r]));
  let refunded = 0;
  for (const r of byId.values()) {
    if (r.currency !== payment.currency) throw new Error('Refund currency mismatch');
    refunded += r.amount;
  }
  if (refunded > payment.amount) throw new Error('Refund total exceeds gross');
  return refunded;
}
export function reconcile(orders, payments, refunds = []) {
  const byId = new Map(payments.map(p => [p.id, p]));
  return orders.map(o => {
    const p = byId.get(o.paymentId);
    if (!p || p.currency !== o.currency) return {id: o.id, status: 'HOLD', difference: null, refunded: null};
    let refunded;
    try { refunded = refundedAmount(p, refunds); }
    catch { return {id: o.id, status: 'HOLD', difference: o.amount - p.amount, refunded: null}; } // refund in another currency or above the gross
    let status = 'REVIEW';
    if (p.status === 'succeeded' && p.amount === o.amount) {
      status = refunded === 0 ? 'MATCHED' : refunded === p.amount ? 'REFUNDED' : 'PARTIALLY_REFUNDED';
    }
    return {id: o.id, status, difference: o.amount - p.amount, refunded};
  });
}
export function netPayment(payment, refunds) {
  const refunded = refundedAmount(payment, refunds);
  return {gross: payment.amount, refunded, netBeforeFees: payment.amount - refunded};
}
