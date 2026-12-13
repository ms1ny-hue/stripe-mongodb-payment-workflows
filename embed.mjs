// Embeddings for Atlas Vector Search.
// With VOYAGE_API_KEY set, calls the MongoDB Atlas Embedding API (Voyage AI models).
// Without a key, falls back to a local keyword-hash vector so the demo runs offline.
// The fallback matches shared words only; it is not semantic.
export const DIMENSIONS = 256;
export const EMBEDDING_URL = 'https://ai.mongodb.com/v1/embeddings';
const STOP = new Set(['a','an','the','and','or','of','to','for','in','on','is','was','so','this','that','with','by','after','from','than']);
export function localEmbedding(text, dims = DIMENSIONS) {
  const v = new Array(dims).fill(0);
  for (const word of text.toLowerCase().match(/[a-z0-9]+/g) ?? []) {
    if (STOP.has(word)) continue;
    let h = 2166136261; // FNV-1a hash
    for (const ch of word) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
    v[h % dims] += 1;
  }
  const norm = Math.hypot(...v) || 1;
  return v.map(x => x / norm);
}
export function cosine(a, b) {
  let dot = 0, na = 0, nb = 0;
  for (let i = 0; i < a.length; i++) { dot += a[i] * b[i]; na += a[i] * a[i]; nb += b[i] * b[i]; }
  return na && nb ? dot / Math.sqrt(na * nb) : 0;
}
export async function embed(texts, {inputType = 'document', key = process.env.VOYAGE_API_KEY, model = process.env.EMBEDDING_MODEL || 'voyage-4-lite', url = process.env.EMBEDDING_URL || EMBEDDING_URL, fetcher = fetch} = {}) {
  if (!key) return {vectors: texts.map(t => localEmbedding(t)), source: 'local keyword hash (not semantic)'};
  const response = await fetcher(url, {
    method: 'POST',
    headers: {Authorization: 'Bearer ' + key, 'Content-Type': 'application/json'},
    body: JSON.stringify({input: texts, model, input_type: inputType, output_dimension: DIMENSIONS}),
    signal: AbortSignal.timeout(30000)
  });
  if (!response.ok) throw new Error('Embedding request failed: HTTP ' + response.status);
  const data = (await response.json()).data;
  if (!Array.isArray(data) || data.length !== texts.length) throw new Error('Unexpected embedding response');
  const vectors = [...data].sort((a, b) => (a.index ?? 0) - (b.index ?? 0)).map(d => d.embedding);
  if (vectors.some(v => !Array.isArray(v) || v.length !== DIMENSIONS)) throw new Error('Embedding has wrong dimensions');
  return {vectors, source: model};
}
