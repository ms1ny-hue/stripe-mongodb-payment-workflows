import 'mingo/init/system';

import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Aggregator} from 'mingo';
import {reconcile,netPayment} from './rules.mjs';
import {pipeline,vectorQuery} from './atlas-pipeline.mjs';
const f=JSON.parse(readFileSync(new URL('./fixture.json',import.meta.url)));
test('local rules including missing payment and currency mismatch',()=>{
 assert.deepEqual(reconcile(f.orders,f.payments).map(x=>[x.status,x.difference]),[['MATCHED',0],['REVIEW',50],['MATCHED',0],['HOLD',null],['HOLD',null]]);
});
test('synthetic refund deduplicates and excludes pending',()=>assert.deepEqual(netPayment(f.payments[2],f.refunds),{gross:7500,refunded:2500,netBeforeFees:5000}));
test('aggregation equivalent in local Mingo evaluator',()=>{
 const rows=new Aggregator(pipeline,{collectionResolver:name=>name==='payment_snapshots'?f.payments:[]}).run(f.orders);
 assert.deepEqual(rows,reconcile(f.orders,f.payments));
});
test('vector query scoped by account, excludes embedding from projection',()=>{
 const q=vectorQuery('demo-a');assert.equal(q[0].$vectorSearch.filter.accountId,'demo-a');assert.equal(q[1].$project.embedding,undefined);
});
