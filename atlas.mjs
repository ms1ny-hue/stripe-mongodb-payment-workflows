import {MongoClient} from 'mongodb';
import {readFileSync} from 'node:fs';
import {pipeline,notes,vectorQuery} from './atlas-pipeline.mjs';
const uri=process.env.MONGODB_URI;
if(!uri) throw new Error('Set MONGODB_URI to a dedicated test cluster');
const f=JSON.parse(readFileSync(new URL('./fixture.json',import.meta.url)));
const mongo=await MongoClient.connect(uri);
try {
  const db=mongo.db('stripe_mongo_tutorial_demo');
  for(const [name,docs] of [['orders',f.orders],['payment_snapshots',f.payments],['notes',notes]]) {
    const c=db.collection(name);
    await c.createIndex({id:1},{unique:true});
    for(const d of docs) await c.updateOne({id:d.id},{$set:d},{upsert:true});
  }
  console.log(await db.collection('orders').aggregate(pipeline).toArray());
  if(process.env.RUN_VECTOR==='1') console.log(await db.collection('notes').aggregate(vectorQuery('demo-a')).toArray());
} finally {await mongo.close()}
