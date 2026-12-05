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

test('sandbox event refreshes current snapshot and reconciles; repeat delivery stays idempotent',async()=>{
 const {recordSandboxPayment}=await import('./snapshot.mjs');
 const event={id:'evt_demo',livemode:false,type:'payment_intent.succeeded',data:{object:{id:'pi_demo',amount_received:1}}};
 const saved=new Map(), logged=new Map();
 const snapshots={updateOne:async(q,u)=>saved.set(q.id,u.$set)};
 const events={updateOne:async(q,u)=>{if(!logged.has(q._id))logged.set(q._id,u.$setOnInsert)}};
 let reads=0;
 const stripe={paymentIntents:{retrieve:async id=>{reads++;return {id,livemode:false,amount_received:10000,currency:'usd',status:'succeeded'}}}};
 await recordSandboxPayment(event,stripe,snapshots,events);
 await recordSandboxPayment(event,stripe,snapshots,events);
 assert.equal(reads,2); assert.equal(saved.size,1); assert.equal(logged.size,1);
 assert.deepEqual(reconcile([{id:'sandbox-order',paymentId:'pi_demo',amount:10000,currency:'usd'}],[...saved.values()]),[{id:'sandbox-order',status:'MATCHED',difference:0}]);
 assert.equal(await recordSandboxPayment({...event,livemode:true},stripe,snapshots,events),false);
 assert.equal(reads,2);
});
test('offline explanations preserve deterministic status and cite fixture evidence',async()=>{
 const {cases,explain}=await import('./explain.mjs');
 const cs=cases();assert.deepEqual(cs.map(c=>c.row.id),['o2','o4','o5']);
 const result=await explain(cs[0],{fetcher:()=>{throw Error('must not call network')}});
 assert.equal(result.status,'REVIEW');assert.equal(result.difference,50);assert.deepEqual(result.noteIds,['n1']);
});
test('OpenRouter path sends synthetic data, rejects invented evidence and ignores model status',async()=>{
 const {cases,explain}=await import('./explain.mjs');const c=cases()[0];
 const response=payload=>({ok:true,json:async()=>({choices:[{message:{content:JSON.stringify(payload)}}]})});
 const valid={likelyCause:'Possible stale cart',nextStep:'Review order',noteIds:['n1'],status:'MATCHED'};
 const result=await explain(c,{key:'mock',fetcher:async(url,opts)=>{
  assert.equal(url,'https://openrouter.ai/api/v1/chat/completions');
  const body=JSON.parse(opts.body);assert.match(body.messages[1].content,/o2/);assert.doesNotMatch(body.messages[1].content,/demo-b/);
  return response(valid);
 }});
 assert.equal(result.status,'REVIEW');assert.equal(result.difference,50);
 await assert.rejects(explain(c,{key:'mock',fetcher:async()=>response({...valid,noteIds:['n3']})}),/Invalid explanation/);
});
