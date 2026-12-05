export function reconcile(orders, payments) {
  const byId = new Map(payments.map(p => [p.id,p]));
  return orders.map(o => {
    const p = byId.get(o.paymentId);
    const sameCurrency = p && p.currency === o.currency;
    return {id:o.id,status:!sameCurrency?'HOLD':p.status==='succeeded'&&p.amount===o.amount?'MATCHED':'REVIEW',difference:sameCurrency?o.amount-p.amount:null};
  });
}
export function netPayment(payment, refunds) {
  const byId = new Map(refunds.map(r=>[r.id,r]));
  let refunded = 0;
  for (const r of byId.values()) {
    if (r.paymentId!==payment.id || r.status!=='succeeded') continue;
    if(r.currency!==payment.currency) throw new Error('Refund currency mismatch');
    refunded += r.amount;
  }
  if(refunded>payment.amount) throw new Error('Refund total exceeds gross');
  return {gross:payment.amount,refunded,netBeforeFees:payment.amount-refunded};
}
