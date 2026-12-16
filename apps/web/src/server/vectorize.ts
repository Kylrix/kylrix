const CLOUDFLARE_ACCOUNT_ID =
  process.env.CLOUDFLARE_ACCOUNT_ID ?? '59242241c3c3cb486f3d201d0d89fe6f'
const CLOUDFLARE_VECTORIZE_INDEX = process.env.CLOUDFLARE_VECTORIZE_INDEX ?? 'kylrix-vectorize'
const EMBEDDING_MODEL = '@cf/baai/bge-small-en-v1.5'

export type VectorMatch = {
  id: string
  score: number
  metadata?: Record<string, unknown>
}

function apiToken(): string {
  const token = process.env.CLOUDFLARE_API_TOKEN || process.env.CLOUDFLARE_API
  if (!token) throw new Error('CLOUDFLARE_API_TOKEN is not configured')
  return token
}

export async function generateEmbedding(text: string): Promise<number[]> {
  const url = `https://api.cloudflare.com/client/v4/accounts/${CLOUDFLARE_ACCOUNT_ID}/ai/run/${EMBEDDING_MODEL}`
  const response = await fetch(url, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${apiToken()}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify({ text: [text] }),
  })
  if (!response.ok) {
    throw new Error(`Workers AI embedding failed (${response.status}): ${await response.text()}`)
  }
  const payload = (await response.json()) as { result?: { data?: unknown } }
  const vector = payload.result?.data
  if (!Array.isArray(vector) || !Array.isArray(vector[0])) {
    throw new Error('Invalid embedding vector returned from Workers AI')
  }
  return vector[0] as number[]
}

export async function upsertVectors(
  vectors: Array<{ id: string; values: number[]; metadata?: Record<string, unknown> }>,
): Promise<{ count: number }> {
  const url = `https://api.cloudflare.com/client/v4/accounts/${CLOUDFLARE_ACCOUNT_ID}/vectorize/v2/indexes/${CLOUDFLARE_VECTORIZE_INDEX}/insert`
  const ndjson = vectors.map((vector) => JSON.stringify(vector)).join('\n')
  const response = await fetch(url, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${apiToken()}`,
      'content-type': 'application/x-ndjson',
    },
    body: ndjson,
  })
  if (!response.ok) {
    throw new Error(`Vectorize insert failed (${response.status}): ${await response.text()}`)
  }
  const payload = (await response.json()) as { result?: { count?: number } }
  return { count: payload.result?.count ?? vectors.length }
}

export async function queryVectorize(
  vector: number[],
  topK = 5,
  metadataFilter?: Record<string, unknown>,
): Promise<VectorMatch[]> {
  const url = `https://api.cloudflare.com/client/v4/accounts/${CLOUDFLARE_ACCOUNT_ID}/vectorize/v2/indexes/${CLOUDFLARE_VECTORIZE_INDEX}/query`
  const response = await fetch(url, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${apiToken()}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      vector,
      topK,
      returnValues: false,
      returnMetadata: 'all',
      ...(metadataFilter ? { filter: metadataFilter } : {}),
    }),
  })
  if (!response.ok) {
    throw new Error(`Vectorize query failed (${response.status}): ${await response.text()}`)
  }
  const payload = (await response.json()) as {
    result?: { matches?: Array<{ id?: string; score?: number; metadata?: Record<string, unknown> }> }
  }
  return (payload.result?.matches ?? []).map((match) => ({
    id: match.id ?? '',
    score: match.score ?? 0,
    metadata: match.metadata,
  }))
}

export async function searchSemantic(
  queryText: string,
  topK = 5,
  metadataFilter?: Record<string, unknown>,
): Promise<VectorMatch[]> {
  const vector = await generateEmbedding(queryText)
  return queryVectorize(vector, topK, metadataFilter)
}
