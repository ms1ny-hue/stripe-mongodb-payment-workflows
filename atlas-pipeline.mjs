// Assumes a single-account sandbox and normalized current PaymentIntent snapshots.
// A live integration retrieves current Stripe status before updating snapshots.
export const pipeline = [
  {$lookup:{from:'payment_snapshots',localField:'paymentId',foreignField:'id',as:'payment'}},
  {$set:{payment:{$arrayElemAt:['$payment',0]}}},
  {$set:{sameCurrency:{$and:[{$ne:[{$ifNull:['$payment.id',null]},null]},{$eq:['$currency','$payment.currency']}]}}},
  {$project:{_id:0,id:1,
    status:{$switch:{branches:[
      {case:{$not:['$sameCurrency']},then:'HOLD'},
      {case:{$and:[{$eq:['$payment.status','succeeded']},{$eq:['$amount','$payment.amount']}]},then:'MATCHED'}
    ],default:'REVIEW'}},
    difference:{$cond:['$sameCurrency',{$subtract:['$amount','$payment.amount']},null]}}},
  {$sort:{id:1}}
];
export const vectorIndex={fields:[{type:'vector',path:'embedding',numDimensions:3,similarity:'cosine'},{type:'filter',path:'accountId'}]};
export const notes=[
  {id:'n1',accountId:'demo-a',note:'Stale cart price',embedding:[1,0,0]},
  {id:'n2',accountId:'demo-a',note:'Missing receipt',embedding:[0,1,0]},
  {id:'n3',accountId:'demo-b',note:'Other account example',embedding:[1,0,0]}
];
// Synthetic vectors only, not semantic embeddings. In production use your embedding model.
export const vectorQuery=accountId=>[
  {$vectorSearch:{index:'notes_vector',path:'embedding',queryVector:[1,0,0],numCandidates:30,limit:3,filter:{accountId}}},
  {$project:{_id:0,id:1,accountId:1,note:1,score:{$meta:'vectorSearchScore'}}}
];
