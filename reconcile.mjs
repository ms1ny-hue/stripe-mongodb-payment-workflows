import {readFileSync} from 'node:fs';
import {reconcile, netPayment} from './rules.mjs';
const f = JSON.parse(readFileSync(new URL('./fixture.json', import.meta.url)));
console.table(reconcile(f.orders, f.payments, f.refunds));
console.log('Stablecoin payment p3 after refunds:', netPayment(f.payments.find(p => p.id === 'p3'), f.refunds));
