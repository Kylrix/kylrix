import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  generateEmbedding,
  queryVectorize,
  searchSemantic,
  upsertVectors,
} from './vectorize'

const originalToken = process.env.CLOUDFLARE_API_TOKEN
const originalApi = process.env.CLOUDFLARE_API

function response(options: { ok?: boolean; status?: number; json?: unknown; text?: string } = {}) {
  return {
    ok: options.ok ?? true,
    status: options.status ?? 200,
    json: vi.fn(async () => options.json ?? {}),
    text: vi.fn(async () => options.text ?? ''),
  } as unknown as Response
}

let fetchMock: ReturnType<typeof vi.fn>

beforeEach(() => {
  fetchMock = vi.fn()
  vi.stubGlobal('fetch', fetchMock)
  process.env.CLOUDFLARE_API_TOKEN = 'test-token'
  delete process.env.CLOUDFLARE_API
})

afterEach(() => {
  vi.unstubAllGlobals()
  if (originalToken === undefined) delete process.env.CLOUDFLARE_API_TOKEN
  else process.env.CLOUDFLARE_API_TOKEN = originalToken
  if (originalApi === undefined) delete process.env.CLOUDFLARE_API
  else process.env.CLOUDFLARE_API = originalApi
})

describe('generateEmbedding', () => {
  it('requires an API token', async () => {
    delete process.env.CLOUDFLARE_API_TOKEN
    delete process.env.CLOUDFLARE_API
    await expect(generateEmbedding('hello')).rejects.toThrow('CLOUDFLARE_API_TOKEN is not configured')
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('calls Workers AI and returns the first vector', async () => {
    fetchMock.mockResolvedValue(response({ json: { result: { data: [[0.1, 0.2]] } } }))
    await expect(generateEmbedding('hello')).resolves.toEqual([0.1, 0.2])
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit]
    expect(url).toContain('/accounts/')
    expect(url).toContain('/ai/run/@cf/baai/bge-small-en-v1.5')
    expect(init.method).toBe('POST')
    expect((init.headers as Record<string, string>).authorization).toBe('Bearer test-token')
    expect(init.body).toBe(JSON.stringify({ text: ['hello'] }))
  })

  it('surfaces HTTP and malformed payload errors', async () => {
    fetchMock.mockResolvedValueOnce(response({ ok: false, status: 503, text: 'unavailable' }))
    await expect(generateEmbedding('x')).rejects.toThrow('Workers AI embedding failed (503): unavailable')

    fetchMock.mockResolvedValueOnce(response({ json: { result: { data: [] } } }))
    await expect(generateEmbedding('x')).rejects.toThrow(
      'Invalid embedding vector returned from Workers AI',
    )

    fetchMock.mockResolvedValueOnce(response({ json: { result: { data: [1, 2] } } }))
    await expect(generateEmbedding('x')).rejects.toThrow(
      'Invalid embedding vector returned from Workers AI',
    )
  })
})

describe('upsertVectors', () => {
  it('sends NDJSON and returns the server count or local fallback', async () => {
    const vectors = [
      { id: 'a', values: [1, 2], metadata: { type: 'idea' } },
      { id: 'b', values: [3, 4] },
    ]
    fetchMock.mockResolvedValueOnce(response({ json: { result: { count: 7 } } }))
    await expect(upsertVectors(vectors)).resolves.toEqual({ count: 7 })
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit]
    expect(url).toContain('/vectorize/v2/indexes/')
    expect(url).toMatch(/\/insert$/)
    expect((init.headers as Record<string, string>)['content-type']).toBe('application/x-ndjson')
    expect(init.body).toBe(vectors.map((vector) => JSON.stringify(vector)).join('\n'))

    fetchMock.mockResolvedValueOnce(response({ json: {} }))
    await expect(upsertVectors(vectors)).resolves.toEqual({ count: 2 })
  })

  it('throws when insert fails', async () => {
    fetchMock.mockResolvedValueOnce(response({ ok: false, status: 400, text: 'bad input' }))
    await expect(upsertVectors([])).rejects.toThrow('Vectorize insert failed (400): bad input')
  })
})

describe('queryVectorize', () => {
  it('queries with defaults and normalizes matches', async () => {
    fetchMock.mockResolvedValueOnce(
      response({
        json: {
          result: {
            matches: [
              { id: 'a', score: 0.9, metadata: { kind: 'idea' } },
              { id: 'b', score: 0.5 },
              {},
            ],
          },
        },
      }),
    )
    const matches = await queryVectorize([0.1, 0.2])
    expect(matches).toEqual([
      { id: 'a', score: 0.9, metadata: { kind: 'idea' } },
      { id: 'b', score: 0.5, metadata: undefined },
      { id: '', score: 0, metadata: undefined },
    ])
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit]
    expect(url).toMatch(/\/query$/)
    expect(JSON.parse(String(init.body))).toEqual({
      vector: [0.1, 0.2],
      topK: 5,
      returnValues: false,
      returnMetadata: 'all',
    })
  })

  it('supports topK, metadata filters, empty results, and errors', async () => {
    fetchMock.mockResolvedValueOnce(response({ json: { result: {} } }))
    await expect(queryVectorize([1], 3, { workspaceId: 'ws-1' })).resolves.toEqual([])
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit]
    expect(JSON.parse(String(init.body))).toMatchObject({
      topK: 3,
      filter: { workspaceId: 'ws-1' },
    })

    fetchMock.mockResolvedValueOnce(response({ ok: false, status: 500, text: 'boom' }))
    await expect(queryVectorize([1])).rejects.toThrow('Vectorize query failed (500): boom')
  })
})

describe('searchSemantic', () => {
  it('embeds the query then searches with the vector', async () => {
    fetchMock
      .mockResolvedValueOnce(response({ json: { result: { data: [[0.5, 0.6]] } } }))
      .mockResolvedValueOnce(
        response({ json: { result: { matches: [{ id: 'match', score: 0.8 }] } } }),
      )
    const results = await searchSemantic('find me', 2, { kind: 'goal' })
    expect(results).toEqual([{ id: 'match', score: 0.8, metadata: undefined }])
    expect(fetchMock).toHaveBeenCalledTimes(2)
    const queryBody = JSON.parse(
      String((fetchMock.mock.calls[1] as [string, RequestInit])[1].body),
    )
    expect(queryBody).toMatchObject({ vector: [0.5, 0.6], topK: 2, filter: { kind: 'goal' } })
  })
})
