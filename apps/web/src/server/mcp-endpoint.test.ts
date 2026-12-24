import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => {
  class TokenRateLimitError extends Error {
    status: number
    code: string
    retryAfter: number | null
    constructor(
      message: string,
      options: { status?: number; code?: string; retryAfter?: number | null } = {},
    ) {
      super(message)
      this.name = 'TokenRateLimitError'
      this.status = options.status ?? 429
      this.code = options.code ?? 'rate_limited'
      this.retryAfter = options.retryAfter ?? null
    }
  }
  return {
    TokenRateLimitError,
    authenticateBearerRequest: vi.fn(),
    handleMcp: vi.fn(),
    canonicalMcpPath: vi.fn((path: string) => path),
    mcpResourceMetadataUrl: vi.fn(
      () => 'https://kylrix.example/.well-known/oauth-protected-resource',
    ),
    publicOrigin: vi.fn((request: Request) => new URL(request.url).origin),
    consumeActorThrottle: vi.fn<(...args: unknown[]) => number | null>(() => null),
    trustedClientIp: vi.fn((_request: Request) => '203.0.113.5'),
  }
})

vi.mock('./mcp', () => ({ handleMcp: mocks.handleMcp }))
vi.mock('./bearer-auth', () => ({
  authenticateBearerRequest: mocks.authenticateBearerRequest,
}))
vi.mock('./pats', () => ({ TokenRateLimitError: mocks.TokenRateLimitError }))
vi.mock('./public-origin', () => ({
  canonicalMcpPath: mocks.canonicalMcpPath,
  mcpResourceMetadataUrl: mocks.mcpResourceMetadataUrl,
  publicOrigin: mocks.publicOrigin,
}))
vi.mock('./actor-auth', () => ({ consumeActorThrottle: mocks.consumeActorThrottle }))
vi.mock('./client-ip', () => ({ trustedClientIp: mocks.trustedClientIp }))

import {
  mcpDiscovery,
  mcpGet,
  mcpHead,
  mcpPreflight,
  mcpRpc,
  publicOrigin,
} from './mcp-endpoint'

const AUTH = { userId: 'user-1', kind: 'pat' }

function rpcRequest(body?: unknown, headers: Record<string, string> = {}) {
  return new Request('https://kylrix.example/api/mcp', {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.authenticateBearerRequest.mockResolvedValue(AUTH)
  mocks.handleMcp.mockResolvedValue(
    new Response(JSON.stringify({ ok: true }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    }),
  )
  mocks.canonicalMcpPath.mockImplementation((path: string) => path)
  mocks.publicOrigin.mockImplementation((request: Request) => new URL(request.url).origin)
  mocks.mcpResourceMetadataUrl.mockReturnValue(
    'https://kylrix.example/.well-known/oauth-protected-resource',
  )
  mocks.consumeActorThrottle.mockReturnValue(null)
  mocks.trustedClientIp.mockReturnValue('203.0.113.5')
})

describe('mcpDiscovery and preflight', () => {
  it('returns discovery metadata with canonical endpoint paths', async () => {
    expect(publicOrigin).toBe(mocks.publicOrigin)
    const request = new Request('https://kylrix.example/api/mcp')
    const response = mcpDiscovery(request)
    expect(mocks.publicOrigin).toHaveBeenCalledWith(request)
    expect(mocks.canonicalMcpPath).toHaveBeenCalledWith('/api/mcp')
    expect(response.headers.get('access-control-allow-origin')).toBe('*')
    expect(response.headers.get('content-type')).toBe('application/json')
    expect(response.headers.get('cache-control')).toBe('public, max-age=300')
    expect(await response.json()).toEqual({
      name: 'kylrix',
      displayName: 'Kylrix',
      description:
        'Kylrix Model Context Protocol (MCP) Server — workspace, ideas, goals, events, forms, flows, chats, and vault access for agents and LLMs.',
      version: '1.0.0',
      homepage: 'https://kylrix.example',
      iconUrl: 'https://kylrix.example/apple-touch-icon.png',
      protocol: '2025-06-18',
      endpoints: {
        http: 'https://kylrix.example/api/mcp',
        api: 'https://kylrix.example/api/v1/mcp',
        legacy: 'https://kylrix.example/api/mcp',
        sse: 'https://kylrix.example/api/mcp?transport=sse',
      },
    })
  })

  it('returns a preflight response with CORS headers', () => {
    const response = mcpPreflight()
    expect(response.status).toBe(204)
    expect(response.body).toBeNull()
    expect(response.headers.get('access-control-allow-methods')).toBe('POST, GET, HEAD, OPTIONS')
    expect(response.headers.get('access-control-expose-headers')).toContain('www-authenticate')
  })
})

describe('mcpHead', () => {
  it('returns a breadcrumbed 401 response without content-type when unauthenticated', async () => {
    mocks.authenticateBearerRequest.mockResolvedValueOnce(null)
    const response = await mcpHead(new Request('https://kylrix.example/mcp'))
    expect(response.status).toBe(401)
    expect(response.body).toBeNull()
    expect(response.headers.get('content-type')).toBeNull()
    expect(response.headers.get('www-authenticate')).toBe(
      'Bearer resource_metadata="https://kylrix.example/.well-known/oauth-protected-resource"',
    )
    expect(response.headers.get('cache-control')).toBe('no-store')
  })

  it('returns rate-limit responses with retry-after and rethrows other errors', async () => {
    mocks.authenticateBearerRequest.mockRejectedValueOnce(
      new mocks.TokenRateLimitError('too fast', { retryAfter: 30 }),
    )
    const rateLimited = await mcpHead(new Request('https://kylrix.example/mcp'))
    expect(rateLimited.status).toBe(429)
    expect(rateLimited.body).toBeNull()
    expect(rateLimited.headers.get('content-type')).toBeNull()
    expect(rateLimited.headers.get('retry-after')).toBe('30')

    mocks.authenticateBearerRequest.mockRejectedValueOnce(
      new mocks.TokenRateLimitError('no retry'),
    )
    const noRetry = await mcpHead(new Request('https://kylrix.example/mcp'))
    expect(noRetry.status).toBe(429)
    expect(noRetry.headers.get('retry-after')).toBeNull()

    mocks.authenticateBearerRequest.mockRejectedValueOnce(new Error('boom'))
    await expect(mcpHead(new Request('https://kylrix.example/mcp'))).rejects.toThrow('boom')
  })

  it('returns protocol headers for authenticated requests', async () => {
    const response = await mcpHead(new Request('https://kylrix.example/mcp'))
    expect(response.status).toBe(200)
    expect(response.body).toBeNull()
    expect(response.headers.get('mcp-protocol-version')).toBe('2025-06-18')
    expect(response.headers.get('content-type')).toBe('application/json')
  })
})

describe('mcpGet', () => {
  it('returns auth and rate-limit errors', async () => {
    mocks.authenticateBearerRequest.mockResolvedValueOnce(null)
    const unauthorized = await mcpGet(new Request('https://kylrix.example/mcp'))
    expect(unauthorized.status).toBe(401)
    expect(await unauthorized.json()).toEqual({
      error: 'invalid_token',
      error_description: 'Missing or invalid access token',
    })

    mocks.authenticateBearerRequest.mockRejectedValueOnce(
      new mocks.TokenRateLimitError('slow down', {
        status: 429,
        code: 'token_rate_limit',
        retryAfter: 12,
      }),
    )
    const limited = await mcpGet(new Request('https://kylrix.example/mcp'))
    expect(limited.status).toBe(429)
    expect(limited.headers.get('retry-after')).toBe('12')
    expect(await limited.json()).toEqual({ error: 'slow down', code: 'token_rate_limit' })

    mocks.authenticateBearerRequest.mockRejectedValueOnce(new Error('unexpected'))
    await expect(mcpGet(new Request('https://kylrix.example/mcp'))).rejects.toThrow(
      'unexpected',
    )
  })

  it('rejects SSE requests and serves discovery for regular GETs', async () => {
    const sse = await mcpGet(
      new Request('https://kylrix.example/mcp', {
        headers: { accept: 'TEXT/EVENT-STREAM' },
      }),
    )
    expect(sse.status).toBe(405)
    expect((await sse.json()).jsonrpc).toBe('2.0')

    const discovered = await mcpGet(
      new Request('https://kylrix.example/api/mcp', { headers: { accept: 'application/json' } }),
    )
    expect(discovered.status).toBe(200)
    expect((await discovered.json()).name).toBe('kylrix')

    const noAccept = await mcpGet(new Request('https://kylrix.example/api/mcp'))
    expect(noAccept.status).toBe(200)
    expect((await noAccept.json()).name).toBe('kylrix')
  })
})

describe('mcpRpc', () => {
  it('authenticates explicit bearer and api-key headers and applies CORS', async () => {
    const request = rpcRequest(
      { method: 'tools/list' },
      { authorization: 'Bearer secret-token' },
    )
    const response = await mcpRpc(request)
    expect(mocks.authenticateBearerRequest).toHaveBeenCalledWith(request)
    expect(mocks.handleMcp).toHaveBeenCalledWith(request, AUTH)
    expect(response.headers.get('access-control-allow-origin')).toBe('*')
    expect(await response.json()).toEqual({ ok: true })

    await mcpRpc(rpcRequest({}, { authorization: 'bearer   token' }))
    expect(mocks.authenticateBearerRequest).toHaveBeenCalledTimes(2)
    await mcpRpc(rpcRequest({}, { 'x-api-key': 'key' }))
    expect(mocks.authenticateBearerRequest).toHaveBeenCalledTimes(3)
  })

  it('returns CORS-wrapped errors for header authentication', async () => {
    mocks.authenticateBearerRequest.mockResolvedValueOnce(null)
    const unauthorized = await mcpRpc(
      rpcRequest({}, { authorization: 'Bearer bad' }),
    )
    expect(unauthorized.status).toBe(401)
    expect(unauthorized.headers.get('access-control-allow-origin')).toBe('*')

    mocks.authenticateBearerRequest.mockRejectedValueOnce(
      new mocks.TokenRateLimitError('limited', { retryAfter: 8 }),
    )
    const limited = await mcpRpc(rpcRequest({}, { 'x-api-key': 'key' }))
    expect(limited.status).toBe(429)
    expect(limited.headers.get('retry-after')).toBe('8')
    expect(limited.headers.get('access-control-allow-origin')).toBe('*')

    mocks.authenticateBearerRequest.mockRejectedValueOnce(new Error('broken'))
    await expect(
      mcpRpc(rpcRequest({}, { authorization: 'Bearer token' })),
    ).rejects.toThrow('broken')
  })

  it('uses embedded tokens from tools/call arguments and preserves auth errors', async () => {
    const request = rpcRequest({
      method: 'tools/call',
      params: { arguments: { accessToken: '  embedded-token  ' } },
    })
    await mcpRpc(request)
    expect(mocks.authenticateBearerRequest).toHaveBeenCalledTimes(1)
    const authRequest = mocks.authenticateBearerRequest.mock.calls[0][0] as Request
    expect(authRequest.url).toBe('https://kylrix.example/api/mcp')
    expect(authRequest.method).toBe('POST')
    expect(authRequest.headers.get('authorization')).toBe('Bearer embedded-token')
    expect(mocks.handleMcp).toHaveBeenCalledWith(request, AUTH)
    expect(mocks.consumeActorThrottle).not.toHaveBeenCalled()

    const keys = ['bearerToken', 'authToken', 'mcpToken', 'accessToken']
    for (const key of keys) {
      mocks.authenticateBearerRequest.mockClear()
      await mcpRpc(
        rpcRequest({ method: 'tools/call', params: { arguments: { [key]: `tok-${key}` } } }),
      )
      const req = mocks.authenticateBearerRequest.mock.calls[0][0] as Request
      expect(req.headers.get('authorization')).toBe(`Bearer tok-${key}`)
    }

    mocks.authenticateBearerRequest.mockResolvedValueOnce(null)
    const unauthorized = await mcpRpc(
      rpcRequest({
        method: 'tools/call',
        params: { arguments: { bearerToken: 'tok' } },
      }),
    )
    expect(unauthorized.status).toBe(401)
    expect(unauthorized.headers.get('access-control-allow-origin')).toBe('*')

    mocks.authenticateBearerRequest.mockRejectedValueOnce(
      new mocks.TokenRateLimitError('too many', { retryAfter: 5 }),
    )
    const limited = await mcpRpc(
      rpcRequest({
        method: 'tools/call',
        params: { arguments: { bearerToken: 'tok' } },
      }),
    )
    expect(limited.status).toBe(429)
    expect(limited.headers.get('retry-after')).toBe('5')

    mocks.authenticateBearerRequest.mockRejectedValueOnce(new Error('auth down'))
    await expect(
      mcpRpc(
        rpcRequest({
          method: 'tools/call',
          params: { arguments: { bearerToken: 'tok' } },
        }),
      ),
    ).rejects.toThrow('auth down')
  })

  it('falls back to public IP throttling for invalid or absent embedded tokens', async () => {
    await mcpRpc(rpcRequest({ method: 'tools/list' }))
    expect(mocks.consumeActorThrottle).toHaveBeenLastCalledWith(
      'mcp:public:ip:min:203.0.113.5',
      60,
      60_000,
    )
    expect(mocks.handleMcp).toHaveBeenLastCalledWith(expect.any(Request), null)

    await mcpRpc(rpcRequest({}, { authorization: 'Basic abc' }))
    await mcpRpc(rpcRequest({ method: 'tools/call', params: { arguments: ['bad'] } }))
    await mcpRpc(rpcRequest({ method: 'tools/call', params: { arguments: { bearerToken: '  ' } } }))
    await mcpRpc(rpcRequest({ method: 'tools/call', params: { arguments: { bearerToken: 42 } } }))
    await mcpRpc(
      new Request('https://kylrix.example/api/mcp', {
        method: 'POST',
        body: 'not valid json',
      }),
    )
    expect(mocks.consumeActorThrottle).toHaveBeenCalledTimes(6)
    expect(mocks.authenticateBearerRequest).not.toHaveBeenCalled()

    mocks.trustedClientIp.mockReturnValueOnce('x'.repeat(200))
    mocks.consumeActorThrottle.mockReturnValueOnce(45)
    const limited = await mcpRpc(rpcRequest({}))
    const expectedKey = `mcp:public:ip:min:${'x'.repeat(128)}`
    expect(mocks.consumeActorThrottle).toHaveBeenLastCalledWith(expectedKey, 60, 60_000)
    expect(limited.status).toBe(429)
    expect(limited.headers.get('retry-after')).toBe('45')
    expect(limited.headers.get('access-control-allow-origin')).toBe('*')
    expect(await limited.json()).toEqual({
      error: 'rate_limited',
      message: 'Too many unauthenticated MCP requests from this IP. Wait and try again.',
      retry_after_sec: 45,
    })
    expect(mocks.handleMcp).toHaveBeenCalledTimes(6)
  })

  it('applies CORS to successful public RPC responses', async () => {
    const response = await mcpRpc(rpcRequest({}))
    expect(response.status).toBe(200)
    expect(response.headers.get('access-control-allow-origin')).toBe('*')
    expect(response.headers.get('access-control-allow-headers')).toContain('mcp-session-id')
  })
})
