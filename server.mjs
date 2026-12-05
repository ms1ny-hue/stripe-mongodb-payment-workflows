import express from 'express';
import Stripe from 'stripe';
import {MongoClient} from 'mongodb';
const key=process.env.STRIPE_SECRET_KEY;
if(!key?.startsWith('sk_test_')) throw new Error('Use a Stripe sandbox secret key');
const secret=process.env.STRIPE_WEBHOOK_SECRET;
if(!secret?.startsWith('whsec_')) throw new Error('Set webhook signing secret');
const stripe=new Stripe(key);
const mongo=await MongoClient.connect(process.env.MONGODB_URI);
const events=mongo.db('stripe_mongo_tutorial_demo').collection('events');
const app=express();
app.post('/webhook',express.raw({type:'application/json'}),async(req,res)=>{
 let event;
 try {event=stripe.webhooks.constructEvent(req.body,req.headers['stripe-signature'],secret)}
 catch{return res.sendStatus(400)}
 if(event.livemode||event.type!=='payment_intent.succeeded') return res.sendStatus(200);
 const p=event.data.object;
 try{
   await events.updateOne({_id:event.id},{$setOnInsert:{paymentId:p.id,amount:p.amount_received,currency:p.currency,status:p.status,receivedAt:new Date()}},{upsert:true});
   return res.sendStatus(200);
 }catch(e){if(e.code===11000)return res.sendStatus(200);return res.sendStatus(503)}
});
app.listen(4242,'127.0.0.1');
