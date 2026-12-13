import {MongoClient} from 'mongodb';
import {readFileSync} from 'node:fs';
import {pipeline, vectorQuery} from './atlas-pipeline.mjs';
import {embed} from './embed.mjs';
import {exceptionText, cases} from './explain.mjs';
const uri = process.env.MONGODB_URI;
if (!uri) throw new Error('Set MONGODB_URI to a dedicated test cluster');
const f = JSON.parse(readFileSync(new URL('./fixture.json', import.meta.url)));
const {vectors, source} = await embed(f.notes.map(n => n.note), {inputType: 'document'});
const notes = f.notes.map((n, i) => ({...n, embedding: vectors[i]}));
console.log('Note embeddings:', source);
const mongo = await MongoClient.connect(uri);
try {
  const db = mongo.db('stripe_mongo_tutorial_demo');
  for (const [name, docs] of [['orders', f.orders], ['payment_snapshots', f.payments], ['refunds', f.refunds], ['notes', notes]]) {
    const c = db.collection(name);
    await c.createIndex({id: 1}, {unique: true});
    for (const d of docs) await c.updateOne({id: d.id}, {$set: d}, {upsert: true}); // upsert by ID dedupes repeated refunds
  }
  console.log(await db.collection('orders').aggregate(pipeline).toArray());
  if (process.env.RUN_VECTOR === '1') {
    const query = exceptionText(cases().find(c => c.row.id === 'o2'));
    const {vectors: [q]} = await embed([query], {inputType: 'query'});
    console.log('Query:', query);
    console.log(await db.collection('notes').aggregate(vectorQuery('demo-a', q)).toArray());
  }
} finally { await mongo.close(); }
