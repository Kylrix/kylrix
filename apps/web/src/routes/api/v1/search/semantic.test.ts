import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => {
  class TokenRateLimitError extends Error {
    status: number
    code: string
    retryAfter: number | null
    constructor(message: string, status: number, code: string, retryAfter: number | null) {
      super(message)
      this.status = status
      this.code = code
      this.retryAfter = retryAfter
    }
  }
  return {
    TokenRateLimitError,
    scopeOk: vi.fn(),
    authenticateBearerRequest: vi.fn(),
    isBoundCollaboratorToken: vi.fn(),
    searchSemantic: vi.fn(),
    upsertVectors: vi.fn(),
    generateEmbedding: vi.fn(),
  }
})

vi.mock('@tanstack/react-router', () => ({
  createFileRoute: (path: string) => (config: Record<string, unknown>) => ({ path, ...config }),
}))

vi.mock('../../../../server/api-v1', () => ({ scopeOk: mocks.scopeOk }))
vi.mock('../../../../server/bearer-auth', () => ({
  authenticateBearerRequest: mocks.authenticateBearerRequest,
}))
vi.mock('../../../../server/access', () => ({
  isBoundCollaboratorToken: mocks.isBoundCollaboratorToken,
}))
vi.mock('../../../../server/pats', () => ({
  TokenRateLimitError: mocks.TokenRateLimitError,
}))
vi.mock('../../../../server/vectorize', () => ({
  searchSemantic: mocks.searchSemantic,
  upsertVectors: mocks.upsertVectors,
  generateEmbedding: mocks.generateEmbedding,
}))

import { Route } from './semantic'

const handlers = (Route as any).server.handlers
const auth = { userId: 'u1', scopes: ['notes:read'] }

const get = (url = 'https://kylrix.tech/api/v1/search/semantic?q=hello') =>
  handlers.GET({ request: new Request(url) })
const post = (body: unknown) =>
  handlers.POST({
    request: new Request('https://kylrix.tech/api/v1/search/semantic', {
      method: 'POST',
      body: typeof body === 'string' ? body : JSON.stringify(body),
    }),
  })

beforeEach(() => {
  vi.clearAllMocks()
  mocks.authenticateBearerRequest.mockResolvedValue(auth)
  mocks.isBoundCollaboratorToken.mockReturnValue(false)
  mocks.scopeOk.mockReturnValue(true)
  mocks.searchSemantic.mockResolvedValue([
    { id: 'u1:idea:1' },
    { id: 'u2:idea:2' },
  ])
  mocks.generateEmbedding.mockResolvedValue([0.1, 0.2])
  mocks.upsertVectors.mockResolvedValue({ count: 1 })
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('semantic search API route', () => {
  it('exposes CORS preflight', () => {
    const response = handlers.OPTIONS()
    expect(response.status).toBe(204)
    expect(response.headers.get('access-control-allow-origin')).toBe('*')
    expect(response.headers.get('access-control-allow-methods')).toBe('GET, POST, OPTIONS')
  })

  it('enforces bearer authentication and scopes on GET', async () => {
    mocks.authenticateBearerRequest.mockResolvedValueOnce(null)
    let response = await get()
    expect(response.status).toBe(401)
    expect(await response.json()).toEqual({ ok: false, error: 'Missing or invalid token' })

    mocks.isBoundCollaboratorToken.mockReturnValueOnce(true)
    response = await get()
    expect(response.status).toBe(403)
    expect(await response.json()).toEqual({
      ok: false,
      error: 'Scoped keys cannot use semantic search',
    })

    mocks.scopeOk.mockReturnValueOnce(false)
    response = await get()
    expect(response.status).toBe(403)
    expect(await response.json()).toEqual({
      ok: false,
      error: 'This token lacks the notes:read permission',
    })
    expect(mocks.scopeOk).toHaveBeenCalledWith(['notes:read'], 'notes', 'read')
  })

  it('requires a query, clamps topK, and filters matches to the user', async () => {
    let response = await get('https://kylrix.tech/api/v1/search/semantic')
    expect(response.status).toBe(400)
    expect(await response.json()).toEqual({
      ok: false,
      error: 'Query parameter "q" is required',
    })

    response = await get('https://kylrix.tech/api/v1/search/semantic?q=%20%20')
    expect(response.status).toBe(400)

    response = await get(
      'https://kylrix.tech/api/v1/search/semantic?q=hello&topK=999',
    )
    expect(response.status).toBe(200)
    expect(mocks.searchSemantic).toHaveBeenLastCalledWith('hello', 50, {
      userId: { $eq: 'u1' },
    })
    expect(await response.json()).toEqual({
      ok: true,
      query: 'hello',
      matches: [{ id: 'u1:idea:1' }],
    })

    await get('https://kylrix.tech/api/v1/search/semantic?q=hello&topK=bad')
    expect(mocks.searchSemantic).toHaveBeenLastCalledWith('hello', 5, {
      userId: { $eq: 'u1' },
    })

    await get('https://kylrix.tech/api/v1/search/semantic?q=hello&topK=0')
    expect(mocks.searchSemantic).toHaveBeenLastCalledWith('hello', 5, {
      userId: { $eq: 'u1' },
    })
  })

  it('maps rate-limit, client, and server errors', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined)

    mocks.searchSemantic.mockRejectedValueOnce(
      new mocks.TokenRateLimitError('Too many', 429, 'rate_limited', 30),
    )
    let response = await get()
    expect(response.status).toBe(429)
    expect(response.headers.get('retry-after')).toBe('30')
    expect(await response.json()).toEqual({
      ok: false,
      error: 'Too many',
      code: 'rate_limited',
    })

    mocks.searchSemantic.mockRejectedValueOnce(
      new mocks.TokenRateLimitError('Slow down', 429, 'rate_limited', null),
    )
    response = await get()
    expect(response.headers.get('retry-after')).toBeNull()
    expect(response.status).toBe(429)

    mocks.searchSemantic.mockRejectedValueOnce({ status: 404 })
    response = await get()
    expect(response.status).toBe(404)
    expect(await response.json()).toEqual({ ok: false, error: 'Request failed' })

    mocks.searchSemantic.mockRejectedValueOnce(new Error('search exploded'))
    response = await get()
    expect(response.status).toBe(500)
    expect(await response.json()).toEqual({ ok: false, error: 'Semantic search failed' })
    expect(log).toHaveBeenCalledWith('[semantic-search] request failed', expect.any(Error))

    mocks.searchSemantic.mockRejectedValueOnce({ status: 502 })
    response = await get()
    expect(response.status).toBe(502)
    expect(await response.json()).toEqual({ ok: false, error: 'Semantic search failed' })
  })

  it('enforces authentication and scopes on POST', async () => {
    mocks.authenticateBearerRequest.mockResolvedValueOnce(null)
    let response = await post({ id: 'i1', text: 'hello' })
    expect(response.status).toBe(401)

    mocks.isBoundCollaboratorToken.mockReturnValueOnce(true)
    response = await post({ id: 'i1', text: 'hello' })
    expect(response.status).toBe(403)
    expect(await response.json()).toEqual({
      ok: false,
      error: 'Scoped keys cannot use semantic search',
    })

    mocks.scopeOk.mockReturnValueOnce(false)
    response = await post({ id: 'i1', text: 'hello' })
    expect(response.status).toBe(403)
    expect(await response.json()).toEqual({
      ok: false,
      error: 'This token lacks the notes:write permission',
    })
    expect(mocks.scopeOk).toHaveBeenCalledWith(auth.scopes, 'notes', 'write')
  })

  it('validates POST payloads and indexes embeddings with metadata', async () => {
    let response = await post('not-json')
    expect(response.status).toBe(400)
    expect(await response.json()).toEqual({
      ok: false,
      error: 'Both "id" and "text" are required',
    })

    response = await post({ id: '   ', text: 'hello' })
    expect(response.status).toBe(400)
    response = await post({ id: 123, text: 'hello' })
    expect(response.status).toBe(400)
    response = await post({ id: 'i1' })
    expect(response.status).toBe(400)
    response = await post({ id: 'i1', text: 42 })
    expect(response.status).toBe(400)

    response = await post({ id: '  i1  ', text: 'hello', metadata: { tag: 'x' } })
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ ok: true, indexed: 1, id: 'i1' })
    expect(mocks.generateEmbedding).toHaveBeenCalledWith('hello')
    expect(mocks.upsertVectors).toHaveBeenCalledWith([
      {
        id: 'u1:i1',
        values: [0.1, 0.2],
        metadata: { tag: 'x', userId: 'u1' },
      },
    ])

    response = await post({ id: 'i2', text: 'hello', metadata: 'ignored' })
    expect(response.status).toBe(200)
    expect(mocks.upsertVectors).toHaveBeenLastCalledWith([
      { id: 'u1:i2', values: [0.1, 0.2], metadata: { userId: 'u1' } },
    ])
  })

  it('returns mapped errors when POST processing fails', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    mocks.generateEmbedding.mockRejectedValueOnce(new Error('embedding failed'))
    const response = await post({ id: 'i1', text: 'hello' })
    expect(response.status).toBe(500)
    expect(await response.json()).toEqual({ ok: false, error: 'Semantic search failed' })
    expect(log).toHaveBeenCalledWith('[semantic-search] request failed', expect.any(Error))
  })
})
