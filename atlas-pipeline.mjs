import {DIMENSIONS} from './embed.mjs';
// Assumes a single-account sandbox and normalized current PaymentIntent and Refund snapshots.
// Mirrors rules.mjs: same statuses, same amounts.
export const pipeline = [
  {$lookup: {from: 'payment_snapshots', localField: 'paymentId', foreignField: 'id', as: 'payment'}},
  {$set: {payment: {$arrayElemAt: ['$payment', 0]}}},
  {$lookup: {from: 'refunds', localField: 'paymentId', foreignField: 'paymentId', as: 'refunds'}},
  // Succeeded refunds only, each refund ID counted once (Atlas also upserts refunds by unique ID).
  {$set: {refunds: {$setUnion: [{$map: {input: {$filter: {input: '$refunds', as: 'r', cond: {$eq: ['$$r.status', 'succeeded']}}}, as: 'r', in: {id: '$$r.id', amount: '$$r.amount', currency: '$$r.currency'}}}]}}},
  {$set: {
    refunded: {$sum: '$refunds.amount'},
    refundsCurrencyOk: {$allElementsTrue: [{$map: {input: '$refunds', as: 'r', in: {$eq: ['$$r.currency', '$payment.currency']}}}]},
    sameCurrency: {$and: [{$ne: [{$ifNull: ['$payment.id', null]}, null]}, {$eq: ['$currency', '$payment.currency']}]}
  }},
  {$set: {refundOk: {$and: ['$refundsCurrencyOk', {$lte: ['$refunded', '$payment.amount']}]}}},
  {$project: {_id: 0, id: 1,
    status: {$switch: {branches: [
      {case: {$not: ['$sameCurrency']}, then: 'HOLD'},
      {case: {$not: ['$refundOk']}, then: 'HOLD'},
      {case: {$and: [{$eq: ['$payment.status', 'succeeded']}, {$eq: ['$amount', '$payment.amount']}, {$eq: ['$refunded', 0]}]}, then: 'MATCHED'},
      {case: {$and: [{$eq: ['$payment.status', 'succeeded']}, {$eq: ['$amount', '$payment.amount']}, {$eq: ['$refunded', '$payment.amount']}]}, then: 'REFUNDED'},
      {case: {$and: [{$eq: ['$payment.status', 'succeeded']}, {$eq: ['$amount', '$payment.amount']}]}, then: 'PARTIALLY_REFUNDED'}
    ], default: 'REVIEW'}},
    difference: {$cond: ['$sameCurrency', {$subtract: ['$amount', '$payment.amount']}, null]},
    refunded: {$cond: [{$and: ['$sameCurrency', '$refundOk']}, '$refunded', null]}}},
  {$sort: {id: 1}}
];
// Atlas Vector Search index on the notes collection. Name it notes_vector.
export const vectorIndex = {fields: [{type: 'vector', path: 'embedding', numDimensions: DIMENSIONS, similarity: 'cosine'}, {type: 'filter', path: 'accountId'}]};
// accountId must come from server-side authorization, never from user input.
export function vectorQuery(accountId, queryVector, limit = 2) {
  if (!Array.isArray(queryVector) || queryVector.length !== DIMENSIONS) throw new Error('queryVector must have ' + DIMENSIONS + ' dimensions');
  return [
    {$vectorSearch: {index: 'notes_vector', path: 'embedding', queryVector, numCandidates: 50, limit, filter: {accountId}}},
    {$project: {_id: 0, id: 1, accountId: 1, note: 1, score: {$meta: 'vectorSearchScore'}}}
  ];
}
