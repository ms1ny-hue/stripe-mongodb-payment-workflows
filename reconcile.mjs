import {readFileSync} from 'node:fs';
import {reconcile,netPayment} from './rules.mjs';
const f=JSON.parse(readFileSync(new URL('./fixture.json',import.meta.url)));
for(const row of reconcile(f.orders,f.payments)) console.log(row.id,row.status,row.difference);
console.log('Stablecoin synthetic example',netPayment(f.payments.find(p=>p.id==='p3'),f.refunds));
