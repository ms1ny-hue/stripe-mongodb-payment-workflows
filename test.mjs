import 'mingo/init/system';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Aggregator} from 'mingo';
import {reconcile, netPayment} from './rules.mjs';
import {pipeline, vectorQuery, vectorIndex} from './atlas-pipeline.mjs';
import {embed, localEmbedding, cosine, DIMENSIONS} from './embed.mjs';
const f = JSON.parse(readFileSync(new URL('./fixture.json', import.meta.url)));
const expected = [
  {id: 'o1', status: 'MATCHED', difference: 0, refunded: 0},
  {id: 'o2', status: 'REVIEW', difference: 50, refunded: 0},
  {id: 'o3', status: 'PARTIALLY_REFUNDED', difference: 0, refunded: 2500},
  {id: 'o4', status: 'HOLD', difference: null, refunded: null},
  {id: 'o5', status: 'HOLD', difference: null, refunded: null}
];
test('rules: refunds change the status, missing payment and currency mismatch hold', () => {
  assert.deepEqual(reconcile(f.orders, f.payments, f.refunds), expected);
});
test('rules: a fully refunded payment is REFUNDED, not MATCHED', () => {
  const refunds = [{id: 'rx', paymentId: 'p1', amount: 10000, currency: 'usd', status: 'succeeded'}];
  assert.equal(reconcile([f.orders[0]], f.payments, refunds)[0].status, 'REFUNDED');
});
test('refunds: duplicates counted once, pending excluded', () => {
  assert.deepEqual(netPayment(f.payments[2], f.refunds), {gross: 7500, refunded: 2500, netBeforeFees: 5000});
});
test('aggregation pipeline returns the same rows as the JS rules (Mingo)', () => {
  const data = {payment_snapshots: f.payments, refunds: f.refunds};
  const rows = new Aggregator(pipeline, {collectionResolver: name => data[name] ?? []}).run(f.orders);
  assert.deepEqual(rows, expected);
});
test('rules: a bad refund holds that order only, never the whole batch', () => {
  const over = [{id: 'rx', paymentId: 'p1', amount: 999999, currency: 'usd', status: 'succeeded'}];
  const fx = [{id: 'rx', paymentId: 'p1', amount: 100, currency: 'eur', status: 'succeeded'}];
  for (const refunds of [over, fx]) {
    const rows = reconcile(f.orders, f.payments, refunds);
    assert.deepEqual(rows[0], {id: 'o1', status: 'HOLD', difference: 0, refunded: null});
    assert.equal(rows[1].status, 'REVIEW');
  }
  assert.equal(reconcile(f.orders, f.payments, null)[0].status, 'MATCHED');
});
test('refunds: a failed retry of a succeeded refund still counts it once', () => {
  const ok = {id: 'rx', paymentId: 'p1', amount: 100, currency: 'usd', status: 'succeeded'};
  assert.equal(reconcile([f.orders[0]], f.payments, [ok, {...ok, status: 'failed'}, ok])[0].refunded, 100);
});
test('aggregation pipeline matches the JS rules on refund edge cases (Mingo)', () => {
  const r = (amount, currency = 'usd') => ({id: 'rx', paymentId: 'p1', amount, currency, status: 'succeeded'});
  for (const refunds of [[], [r(100)], [r(10000)], [r(999999)], [r(100, 'eur')]]) {
    const data = {payment_snapshots: f.payments, refunds};
    const rows = new Aggregator(pipeline, {collectionResolver: name => data[name] ?? []}).run(f.orders);
    assert.deepEqual(rows, reconcile(f.orders, f.payments, refunds));
  }
});
test('embeddings: local fallback is normalized, right size, and offline', async () => {
  const v = localEmbedding('old cart price');
  assert.equal(v.length, DIMENSIONS);
  assert.ok(Math.abs(Math.hypot(...v) - 1) < 1e-9);
  const r = await embed(['a note'], {key: '', fetcher: () => { throw Error('must not call network'); }});
  assert.match(r.source, /local/);
});
test('embeddings: calls the MongoDB Atlas Embedding API with the index dimensions', async () => {
  let sent;
  const fetcher = async (url, opts) => {
    sent = {url, body: JSON.parse(opts.body), auth: opts.headers.Authorization};
    return {ok: true, json: async () => ({data: sent.body.input.map((_, index) => ({index, embedding: new Array(DIMENSIONS).fill(0.1)}))})};
  };
  const r = await embed(['n1', 'n2'], {key: 'mock', inputType: 'document', fetcher});
  assert.equal(sent.url, 'https://ai.mongodb.com/v1/embeddings');
  assert.equal(sent.auth, 'Bearer mock');
  assert.deepEqual([sent.body.model, sent.body.input_type, sent.body.output_dimension], ['voyage-4-lite', 'document', DIMENSIONS]);
  assert.equal(r.vectors.length, 2);
  assert.equal(vectorIndex.fields[0].numDimensions, DIMENSIONS);
  const bad = async () => ({ok: true, json: async () => ({data: [{index: 0, embedding: [1, 2, 3]}]})});
  await assert.rejects(embed(['x'], {key: 'mock', fetcher: bad}), /wrong dimensions/);
});
test('vector query: account filter applied, embedding not returned, vector size enforced', () => {
  const q = vectorQuery('demo-a', localEmbedding('price'));
  assert.equal(q[0].$vectorSearch.filter.accountId, 'demo-a');
  assert.equal(q[1].$project.embedding, undefined);
  assert.throws(() => vectorQuery('demo-a', [1, 0, 0]), /dimensions/);
});
test('retrieval: the price exception finds the price note and never another account', async () => {
  const {cases, exceptionText} = await import('./explain.mjs');
  const o2 = cases().find(c => c.row.id === 'o2');
  assert.equal(exceptionText(o2), 'Payment is 50 cents less than the order price.');
  assert.deepEqual(o2.notes.map(n => n.id), ['n1']);
  const other = f.notes.find(n => n.accountId === 'demo-b');
  assert.ok(cosine(localEmbedding(exceptionText(o2)), localEmbedding(other.note)) > 0); // similar text exists elsewhere
  assert.ok(cases().every(c => c.notes.every(n => n.id !== other.id))); // but the account filter keeps it out
});
test('sandbox payment event refreshes snapshot and reconciles; repeat delivery is idempotent', async () => {
  const {recordSandboxPayment} = await import('./snapshot.mjs');
  const event = {id: 'evt_demo', livemode: false, type: 'payment_intent.succeeded', data: {object: {id: 'pi_demo', amount_received: 1}}};
  const saved = new Map(), logged = new Map();
  const snapshots = {updateOne: async (q, u) => saved.set(q.id, u.$set)};
  const events = {updateOne: async (q, u) => { if (!logged.has(q._id)) logged.set(q._id, u.$setOnInsert); }};
  let reads = 0;
  const stripe = {paymentIntents: {retrieve: async id => { reads++; return {id, livemode: false, amount_received: 10000, currency: 'usd', status: 'succeeded'}; }}};
  await recordSandboxPayment(event, stripe, snapshots, events);
  await recordSandboxPayment(event, stripe, snapshots, events);
  assert.equal(reads, 2); assert.equal(saved.size, 1); assert.equal(logged.size, 1);
  assert.deepEqual(reconcile([{id: 'sandbox-order', paymentId: 'pi_demo', amount: 10000, currency: 'usd'}], [...saved.values()]), [{id: 'sandbox-order', status: 'MATCHED', difference: 0, refunded: 0}]);
  assert.equal(await recordSandboxPayment({...event, livemode: true}, stripe, snapshots, events), false);
  assert.equal(reads, 2);
});
test('sandbox refund event is stored once and turns MATCHED into PARTIALLY_REFUNDED', async () => {
  const {recordSandboxRefund} = await import('./snapshot.mjs');
  const refunds = new Map(), logged = new Map();
  const store = {updateOne: async (q, u) => refunds.set(q.id, u.$set)};
  const events = {updateOne: async (q, u) => { if (!logged.has(q._id)) logged.set(q._id, u.$setOnInsert); }};
  const stripe = {refunds: {retrieve: async id => ({id, payment_intent: 'pi_demo', amount: 2500, currency: 'usd', status: 'succeeded'})}};
  const event = {id: 'evt_ref', livemode: false, type: 'refund.created', data: {object: {id: 're_demo'}}};
  await recordSandboxRefund(event, stripe, store, events);
  await recordSandboxRefund(event, stripe, store, events);
  assert.equal(refunds.size, 1); assert.equal(logged.size, 1);
  const payment = {id: 'pi_demo', amount: 10000, currency: 'usd', status: 'succeeded'};
  assert.equal(reconcile([{id: 'o', paymentId: 'pi_demo', amount: 10000, currency: 'usd'}], [payment], [...refunds.values()])[0].status, 'PARTIALLY_REFUNDED');
  assert.equal(await recordSandboxRefund({...event, type: 'charge.succeeded'}, stripe, store, events), false);
});
test('offline explanations keep deterministic status and cite retrieved evidence', async () => {
  const {cases, explain} = await import('./explain.mjs');
  const cs = cases(); assert.deepEqual(cs.map(c => c.row.id), ['o2', 'o4', 'o5']);
  const result = await explain(cs[0], {fetcher: () => { throw Error('must not call network'); }});
  assert.equal(result.status, 'REVIEW'); assert.equal(result.difference, 50); assert.deepEqual(result.noteIds, ['n1']);
});
test('OpenRouter path sends synthetic data only, rejects invented evidence, ignores model status', async () => {
  const {cases, explain} = await import('./explain.mjs'); const c = cases()[0];
  const response = payload => ({ok: true, json: async () => ({choices: [{message: {content: JSON.stringify(payload)}}]})});
  const valid = {likelyCause: 'Possible stale cart', nextStep: 'Review order', noteIds: ['n1'], status: 'MATCHED'};
  const result = await explain(c, {key: 'mock', fetcher: async (url, opts) => {
    assert.equal(url, 'https://openrouter.ai/api/v1/chat/completions');
    const body = JSON.parse(opts.body); assert.match(body.messages[1].content, /o2/); assert.doesNotMatch(body.messages[1].content, /demo-b|another account/);
    return response(valid);
  }});
  assert.equal(result.status, 'REVIEW'); assert.equal(result.difference, 50);
  await assert.rejects(explain(c, {key: 'mock', fetcher: async () => response({...valid, noteIds: ['n3']})}), /Invalid explanation/);
});

test('model reply wrapped in a code fence still parses', async () => {
  const {parseModelJson} = await import('./explain.mjs');
  assert.deepEqual(parseModelJson('```json\n{"a":1}\n```'), {a: 1});
  assert.deepEqual(parseModelJson('{"a":1}'), {a: 1});
  assert.throws(() => parseModelJson('not json'), /not JSON/);
});
