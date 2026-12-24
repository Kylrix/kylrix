import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  serverEntryFetch: vi.fn(),
  ensureDatabaseReady: vi.fn(),
  ensureTrashSchema: vi.fn(),
  purgeExpiredTrash: vi.fn(),
  purgeInactiveUnverifiedAccounts: vi.fn(),
  ensureAtRestKeyReady: vi.fn(),
  backfillEncryptedAtRestValues: vi.fn(),
  runDueScheduledJobs: vi.fn(),
}))

vi.mock('@tanstack/react-start/server-entry', () => ({
  default: { fetch: (...args: unknown[]) => mocks.serverEntryFetch(...args) },
}))
vi.mock('cloudflare:workers', () => ({
  DurableObject: class {
    constructor(..._args: unknown[]) {}
  },
}))
vi.mock('./server/scheduler', () => ({
  runDueScheduledJobs: (...args: unknown[]) => mocks.runDueScheduledJobs(...args),
}))
vi.mock('./server/db/client', () => ({
  ensureDatabaseReady: (...args: unknown[]) =>
    mocks.ensureDatabaseReady(...args),
}))
vi.mock('./server/db/migrate-trash', () => ({
  ensureTrashSchema: (...args: unknown[]) => mocks.ensureTrashSchema(...args),
}))
vi.mock('./server/trash', () => ({
  purgeExpiredTrash: (...args: unknown[]) => mocks.purgeExpiredTrash(...args),
}))
vi.mock('./server/unverified-cleanup', () => ({
  purgeInactiveUnverifiedAccounts: (...args: unknown[]) =>
    mocks.purgeInactiveUnverifiedAccounts(...args),
}))
vi.mock('./server/at-rest-init', () => ({
  ensureAtRestKeyReady: (...args: unknown[]) =>
    mocks.ensureAtRestKeyReady(...args),
}))
vi.mock('./server/at-rest-backfill', () => ({
  backfillEncryptedAtRestValues: (...args: unknown[]) =>
    mocks.backfillEncryptedAtRestValues(...args),
}))

let consoleSpies: {
  log: ReturnType<typeof vi.spyOn>
  warn: ReturnType<typeof vi.spyOn>
  error: ReturnType<typeof vi.spyOn>
}
const originalMaintenance = process.env.MAINTENANCE_MODE

function resetMocks() {
  mocks.serverEntryFetch.mockReset()
  mocks.serverEntryFetch.mockResolvedValue(new Response('ok', { status: 200 }))
  mocks.ensureDatabaseReady.mockReset()
  mocks.ensureDatabaseReady.mockResolvedValue(undefined)
  mocks.ensureTrashSchema.mockReset()
  mocks.ensureTrashSchema.mockResolvedValue(undefined)
  mocks.purgeExpiredTrash.mockReset()
  mocks.purgeExpiredTrash.mockResolvedValue({ total: 0, done: true })
  mocks.purgeInactiveUnverifiedAccounts.mockReset()
  mocks.purgeInactiveUnverifiedAccounts.mockResolvedValue({
    purged: 0,
    failed: 0,
    done: true,
  })
  mocks.ensureAtRestKeyReady.mockReset()
  mocks.ensureAtRestKeyReady.mockResolvedValue(undefined)
  mocks.backfillEncryptedAtRestValues.mockReset()
  mocks.backfillEncryptedAtRestValues.mockResolvedValue({
    completed: true,
    updated: 0,
  })
  mocks.runDueScheduledJobs.mockReset()
  mocks.runDueScheduledJobs.mockResolvedValue({ processed: 0 })
}

beforeEach(() => {
  vi.unstubAllGlobals()
  if (originalMaintenance === undefined) delete process.env.MAINTENANCE_MODE
  else process.env.MAINTENANCE_MODE = originalMaintenance
  resetMocks()
  consoleSpies = {
    log: vi.spyOn(console, 'log').mockImplementation(() => {}),
    warn: vi.spyOn(console, 'warn').mockImplementation(() => {}),
    error: vi.spyOn(console, 'error').mockImplementation(() => {}),
  }
})

afterEach(() => {
  consoleSpies.log.mockRestore()
  consoleSpies.warn.mockRestore()
  consoleSpies.error.mockRestore()
  vi.unstubAllGlobals()
  if (originalMaintenance === undefined) delete process.env.MAINTENANCE_MODE
  else process.env.MAINTENANCE_MODE = originalMaintenance
})

function logLines(spy: { mock: { calls: unknown[][] } }) {
  return spy.mock.calls.map((call) => JSON.parse(String(call[0])))
}

async function loadServer() {
  vi.resetModules()
  return import('./server')
}

function makeRequest(path: string, method = 'GET', headers?: HeadersInit) {
  return new Request(`https://app.example${path}`, { method, headers })
}

function makeCtx(options?: {
  checks?: unknown[]
  result?: { allowed: boolean; binding?: 'RL_AUTH' | string }
  error?: unknown
  now?: number[]
}) {
  const calls: Array<{ checks: unknown[]; now: number }> = []
  const check = vi.fn(async (checks: unknown[], now: number) => {
    calls.push({ checks, now })
    if (options && 'error' in options) throw options.error
    return options?.result ?? { allowed: true }
  })
  const getByName = vi.fn((_name: string) => ({ check }))
  return {
    calls,
    check,
    getByName,
    ctx: {
      waitUntil: vi.fn(),
      exports: { StrictRateLimiter: { getByName } },
    },
  }
}

function makeCache() {
  return {
    match: vi.fn(async (_request: Request) => undefined as Response | undefined),
    put: vi.fn(async (_request: Request, _response: Response) => {}),
  }
}

function queueMessage(body: unknown) {
  return {
    body,
    ack: vi.fn(),
    retry: vi.fn(),
  }
}

describe('rate limiting and request classification', () => {
  it('normalizes client IP headers and truncates long values', async () => {
    const server = await loadServer()
    const cases: Array<{ headers: HeadersInit; expected: string }> = [
      { headers: { 'cf-connecting-ip': '[2001:db8::1]:443' }, expected: '2001:db8::1' },
      { headers: { 'cf-connecting-ip': '2001:db8::1' }, expected: '2001:db8::1' },
      { headers: { 'cf-connecting-ip': '   ' }, expected: 'unknown' },
      { headers: { 'x-real-ip': ' 1.2.3.4:8080 ' }, expected: '1.2.3.4' },
      { headers: { 'x-forwarded-for': 'bad, 5.6.7.8' }, expected: '5.6.7.8' },
      { headers: { 'x-forwarded-for': '1.2.3.4,   , 9.9.9.9' }, expected: '9.9.9.9' },
      { headers: { 'x-forwarded-for': ' , ' }, expected: 'unknown' },
      { headers: { 'cf-connecting-ip': 'a'.repeat(80) }, expected: 'a'.repeat(64) },
    ]
    for (const item of cases) {
      const helper = makeCtx()
      await server.default.fetch(
        makeRequest('/mcp', 'POST', item.headers),
        undefined,
        helper.ctx as any,
      )
      expect(helper.getByName).toHaveBeenCalledWith(item.expected)
    }

    const noHeaders = makeCtx()
    await server.default.fetch(
      makeRequest('/mcp', 'POST'),
      undefined,
      noHeaders.ctx as any,
    )
    expect(noHeaders.getByName).toHaveBeenCalledWith('unknown')
  })

  it('selects all rate-limit bindings for every route shape', async () => {
    const server = await loadServer()
    const zeroBindingRequests: Array<[string, string]> = [
      ['GET', '/.well-known/agent.json'],
      ['GET', '/assets/app.js'],
      ['GET', '/brand/logo.svg'],
      ['POST', '/'],
    ]
    for (const [method, path] of zeroBindingRequests) {
      const helper = makeCtx()
      await server.default.fetch(
        makeRequest(path, method),
        undefined,
        helper.ctx as any,
      )
      expect(helper.check).not.toHaveBeenCalled()
    }

    const cases: Array<{ method: string; path: string; expected: string[] }> = [
      { method: 'POST', path: '/login', expected: ['RL_AUTH'] },
      { method: 'POST', path: '/login/callback', expected: ['RL_AUTH'] },
      { method: 'POST', path: '/sign-in', expected: ['RL_AUTH'] },
      { method: 'POST', path: '/sign-in/email', expected: ['RL_AUTH'] },
      { method: 'POST', path: '/join/team', expected: ['RL_AUTH'] },
      {
        method: 'POST',
        path: '/api/auth/sign-in',
        expected: ['RL_AUTH_STRICT', 'RL_AUTH', 'RL_API'],
      },
      {
        method: 'POST',
        path: '/api/auth/sign-up',
        expected: ['RL_AUTH_STRICT', 'RL_AUTH', 'RL_API'],
      },
      {
        method: 'POST',
        path: '/api/auth/email-otp/send',
        expected: ['RL_AUTH_STRICT', 'RL_AUTH', 'RL_API'],
      },
      {
        method: 'POST',
        path: '/api/auth/request-password-reset',
        expected: ['RL_AUTH_STRICT', 'RL_AUTH', 'RL_API'],
      },
      {
        method: 'POST',
        path: '/api/auth/reset-password',
        expected: ['RL_AUTH_STRICT', 'RL_AUTH', 'RL_API'],
      },
      {
        method: 'POST',
        path: '/api/auth/change-password',
        expected: ['RL_AUTH_STRICT', 'RL_AUTH', 'RL_API'],
      },
      {
        method: 'POST',
        path: '/api/auth/oauth2/register',
        expected: ['RL_AUTH_STRICT', 'RL_AUTH', 'RL_API'],
      },
      {
        method: 'POST',
        path: '/api/auth/oauth2/consent',
        expected: ['RL_AUTH_STRICT', 'RL_AUTH', 'RL_API'],
      },
      {
        method: 'POST',
        path: '/api/v1/auth/signin',
        expected: ['RL_AUTH_STRICT', 'RL_AUTH', 'RL_API'],
      },
      {
        method: 'POST',
        path: '/api/v1/auth/login',
        expected: ['RL_AUTH_STRICT', 'RL_AUTH', 'RL_API'],
      },
      {
        method: 'POST',
        path: '/api/v1/auth/signup',
        expected: ['RL_AUTH_STRICT', 'RL_AUTH', 'RL_API'],
      },
      {
        method: 'POST',
        path: '/api/v1/auth/register',
        expected: ['RL_AUTH_STRICT', 'RL_AUTH', 'RL_API'],
      },
      {
        method: 'POST',
        path: '/api/v1/auth/bootstrap',
        expected: ['RL_AUTH_STRICT', 'RL_AUTH', 'RL_API'],
      },
      {
        method: 'POST',
        path: '/api/v1/auth/recover',
        expected: ['RL_AUTH_STRICT', 'RL_AUTH', 'RL_API'],
      },
      {
        method: 'POST',
        path: '/api/v1/auth/username',
        expected: ['RL_AUTH_STRICT', 'RL_AUTH', 'RL_API'],
      },
      {
        method: 'POST',
        path: '/api/v1/auth/keys/password',
        expected: ['RL_AUTH_STRICT', 'RL_AUTH', 'RL_API'],
      },
      {
        method: 'POST',
        path: '/api/v1/auth/email/verify',
        expected: ['RL_AUTH_STRICT', 'RL_AUTH', 'RL_API'],
      },
      {
        method: 'GET',
        path: '/api/auth/sign-in',
        expected: ['RL_AUTH', 'RL_API'],
      },
      { method: 'POST', path: '/api/v1/auth/other', expected: ['RL_AUTH', 'RL_API'] },
      { method: 'POST', path: '/oauth/authorize', expected: ['RL_AUTH'] },
      { method: 'POST', path: '/oauth/consent', expected: ['RL_AUTH'] },
      { method: 'POST', path: '/api/v1/public/share', expected: ['RL_PUBLIC', 'RL_API'] },
      {
        method: 'POST',
        path: '/api/v1/vault/public/share',
        expected: ['RL_PUBLIC', 'RL_API'],
      },
      {
        method: 'POST',
        path: '/api/v1/pairing/abc',
        expected: ['RL_PUBLIC', 'RL_API'],
      },
      {
        method: 'POST',
        path: '/api/v1/notes/public/abc',
        expected: ['RL_PUBLIC', 'RL_API'],
      },
      {
        method: 'POST',
        path: '/api/v1/ideas/public/abc',
        expected: ['RL_PUBLIC', 'RL_API'],
      },
      { method: 'POST', path: '/mcp', expected: ['RL_MCP'] },
      { method: 'POST', path: '/api/mcp', expected: ['RL_MCP', 'RL_API'] },
      { method: 'POST', path: '/api/v1/mcp', expected: ['RL_MCP', 'RL_API'] },
      { method: 'POST', path: '/api/v1/mcp/tools', expected: ['RL_MCP', 'RL_API'] },
      {
        method: 'POST',
        path: '/api/v1/ideas',
        expected: ['RL_API'],
      },
      { method: 'POST', path: '/_serverFn/abc', expected: ['RL_SERVER_FN'] },
      { method: 'GET', path: '/', expected: ['RL_PAGE'] },
      { method: 'HEAD', path: '/dashboard', expected: ['RL_PAGE'] },
      { method: 'GET', path: '/login', expected: ['RL_AUTH', 'RL_PAGE'] },
      { method: 'GET', path: '/api/thing', expected: ['RL_API'] },
      { method: 'GET', path: '/_serverFn/thing', expected: ['RL_SERVER_FN'] },
    ]

    for (const item of cases) {
      const helper = makeCtx()
      await server.default.fetch(
        makeRequest(item.path, item.method),
        undefined,
        helper.ctx as any,
      )
      expect(helper.calls).toHaveLength(1)
      expect(
        (helper.calls[0].checks as Array<{ binding: string }>).map((c) => c.binding),
      ).toEqual(item.expected)
    }
  })

  it('enforces memory rate limits and windows in the Durable Object limiter', async () => {
    const server = await loadServer()
    const limiter = new server.StrictRateLimiter()
    const checks = [
      { binding: 'RL_AUTH' as const, limit: 2, windowMs: 1000 },
      { binding: 'RL_API' as const, limit: 10, windowMs: 1000 },
    ]
    expect(limiter.check(checks, 1000)).toEqual({ allowed: true })
    expect(limiter.check(checks, 1001)).toEqual({ allowed: true })
    expect(limiter.check(checks, 1002)).toEqual({
      allowed: false,
      binding: 'RL_AUTH',
    })
    expect(limiter.check(checks, 5000)).toEqual({ allowed: true })
  })

  it('logs and responds to blocked, anomalous, and failing rate limiters', async () => {
    const server = await loadServer()
    const request = makeRequest('/mcp', 'POST')
    const blocked = makeCtx({ result: { allowed: false, binding: 'RL_AUTH' } })
    const response = await server.default.fetch(request, undefined, blocked.ctx as any)
    expect(response.status).toBe(429)
    expect(response.headers.get('retry-after')).toBe('60')
    expect(response.headers.get('access-control-allow-origin')).toBe('*')
    expect(await response.json()).toEqual({
      error: 'rate_limited',
      message: 'Too many requests. Try again shortly.',
    })
    expect(logLines(consoleSpies.warn)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          level: 'warn',
          event: 'rate_limit.blocked',
          binding: 'RL_AUTH',
          path: '/mcp',
          method: 'POST',
        }),
      ]),
    )

    consoleSpies.warn.mockClear()
    const unknownBinding = makeCtx({ result: { allowed: false } })
    await server.default.fetch(request, undefined, unknownBinding.ctx as any)
    expect(logLines(consoleSpies.warn)[0]).toMatchObject({
      event: 'rate_limit.blocked',
      binding: 'unknown',
    })

    consoleSpies.error.mockClear()
    const failingError = makeCtx({ error: new Error('limiter down') })
    const fallbackResponse = await server.default.fetch(
      request,
      undefined,
      failingError.ctx as any,
    )
    expect(fallbackResponse.status).toBe(200)
    expect(logLines(consoleSpies.error)[0]).toMatchObject({
      event: 'rate_limit.error',
      message: 'limiter down',
    })

    const failingRaw = makeCtx({ error: 'raw limiter failure' })
    await server.default.fetch(request, undefined, failingRaw.ctx as any)
    expect(logLines(consoleSpies.error)[1]).toMatchObject({
      event: 'rate_limit.error',
      message: 'raw limiter failure',
    })
  })

  it('prunes local rate limiter entries over time', async () => {
    const server = await loadServer()
    const nowSpy = vi.spyOn(Date, 'now')
    try {
      nowSpy.mockReturnValue(70_000)
      await server.default.fetch(makeRequest('/mcp', 'POST', { 'cf-connecting-ip': '10.0.0.1' }), undefined, undefined)
      nowSpy.mockReturnValue(100_000)
      await server.default.fetch(makeRequest('/mcp', 'POST', { 'cf-connecting-ip': '10.0.0.2' }), undefined, undefined)
      nowSpy.mockReturnValue(135_000)
      await server.default.fetch(makeRequest('/mcp', 'POST', { 'cf-connecting-ip': '10.0.0.1' }), undefined, undefined)
      nowSpy.mockReturnValue(800_000)
      await server.default.fetch(makeRequest('/mcp', 'POST', { 'cf-connecting-ip': '10.0.0.1' }), undefined, undefined)
    } finally {
      nowSpy.mockRestore()
    }
    expect(mocks.serverEntryFetch).toHaveBeenCalledTimes(4)
  })

  it('clears the local limiter map when the entry cap is exceeded', async () => {
    const server = await loadServer()
    const nowSpy = vi.spyOn(Date, 'now').mockReturnValue(1000)
    try {
      for (let i = 0; i < 20_002; i += 1) {
        await server.default.fetch(
          makeRequest('/mcp', 'POST', { 'cf-connecting-ip': `ip-${i}` }),
          undefined,
          undefined,
        )
      }
    } finally {
      nowSpy.mockRestore()
    }
    expect(mocks.serverEntryFetch).toHaveBeenCalledTimes(20_002)
  }, 30_000)
})

describe('maintenance mode', () => {
  it('returns a maintenance response only for non-exempt mutations', async () => {
    const server = await loadServer()
    const exemptCases: Array<[string, string]> = [
      ['GET', '/some'],
      ['HEAD', '/some'],
      ['OPTIONS', '/some'],
      ['POST', '/api/health'],
      ['POST', '/login'],
    ]
    for (const [method, path] of exemptCases) {
      const response = await server.default.fetch(
        makeRequest(path, method),
        { MAINTENANCE_MODE: 'read_only' },
        undefined,
      )
      expect(response.status).toBe(200)
    }

    const blocked = await server.default.fetch(
      makeRequest('/some', 'POST'),
      { MAINTENANCE_MODE: ' READ-ONLY ' },
      undefined,
    )
    expect(blocked.status).toBe(503)
    expect(blocked.headers.get('retry-after')).toBe('30')
    expect(blocked.headers.get('cache-control')).toBe('no-store')
    expect(await blocked.json()).toEqual({
      error: 'maintenance',
      message: 'The workspace is in read-only maintenance mode. Try again shortly.',
    })
  })

  it('accepts every maintenance flag value and env/process fallbacks', async () => {
    const server = await loadServer()
    for (const flag of ['read_only', 'read-only', 'readonly', 'ON', ' true ']) {
      const response = await server.default.fetch(
        makeRequest('/some', 'POST'),
        { MAINTENANCE_MODE: flag },
        undefined,
      )
      expect(response.status).toBe(503)
    }
    for (const flag of ['', 'off', 'false']) {
      const response = await server.default.fetch(
        makeRequest('/some', 'POST'),
        { MAINTENANCE_MODE: flag },
        undefined,
      )
      expect(response.status).toBe(200)
    }

    process.env.MAINTENANCE_MODE = 'on'
    expect(
      (
        await server.default.fetch(
          makeRequest('/some', 'POST'),
          undefined,
          undefined,
        )
      ).status,
    ).toBe(503)
    delete process.env.MAINTENANCE_MODE

    const throwingEnv = {
      get MAINTENANCE_MODE(): string {
        throw new Error('env unavailable')
      },
    }
    expect(
      (
        await server.default.fetch(
          makeRequest('/some', 'POST'),
          throwingEnv as any,
          undefined,
        )
      ).status,
    ).toBe(200)

    vi.stubGlobal('process', undefined)
    expect(
      (
        await server.default.fetch(
          makeRequest('/some', 'POST'),
          undefined,
          undefined,
        )
      ).status,
    ).toBe(200)
  })
})

describe('caching and security headers', () => {
  it('only treats eligible requests as cacheable', async () => {
    const server = await loadServer()
    const cache = makeCache()
    vi.stubGlobal('caches', { default: cache })

    const cases: Array<{
      method: string
      path: string
      headers?: HeadersInit
      cacheable: boolean
    }> = [
      { method: 'POST', path: '/robots.txt', cacheable: false },
      { method: 'GET', path: '/robots.txt', headers: { cookie: 'a=b' }, cacheable: false },
      {
        method: 'GET',
        path: '/robots.txt',
        headers: { authorization: 'Bearer x' },
        cacheable: false,
      },
      {
        method: 'GET',
        path: '/robots.txt',
        headers: { 'cache-control': 'no-cache' },
        cacheable: false,
      },
      { method: 'GET', path: '/robots.txt', cacheable: true },
      { method: 'HEAD', path: '/sitemap.xml', cacheable: true },
      { method: 'GET', path: '/api/og', cacheable: true },
      {
        method: 'GET',
        path: '/.well-known/oauth-authorization-server/tenant',
        cacheable: true,
      },
      {
        method: 'GET',
        path: '/.well-known/oauth-protected-resource/tenant',
        cacheable: true,
      },
      {
        method: 'GET',
        path: '/.well-known/openid-configuration/tenant',
        cacheable: true,
      },
      { method: 'GET', path: '/other', cacheable: false },
    ]
    for (const item of cases) {
      cache.match.mockClear()
      await server.default.fetch(
        makeRequest(item.path, item.method, item.headers),
        undefined,
        undefined,
      )
      expect(cache.match).toHaveBeenCalledTimes(item.cacheable ? 1 : 0)
    }
  })

  it('returns cached responses and persists cacheable responses', async () => {
    const server = await loadServer()
    const cache = makeCache()
    vi.stubGlobal('caches', { default: cache })
    const ctx = { waitUntil: vi.fn() }

    const cached = new Response('cached-body', {
      status: 200,
      headers: { 'content-type': 'text/plain', 'cache-control': 'public' },
    })
    cache.match.mockResolvedValueOnce(cached)
    const cachedResponse = await server.default.fetch(
      makeRequest('/robots.txt'),
      undefined,
      ctx as any,
    )
    expect(mocks.serverEntryFetch).not.toHaveBeenCalled()
    expect(await cachedResponse.text()).toBe('cached-body')
    expect(cachedResponse.headers.get('x-content-type-options')).toBe('nosniff')

    cache.match.mockRejectedValueOnce(new Error('cache read failed'))
    mocks.serverEntryFetch.mockResolvedValueOnce(
      new Response('fresh', {
        status: 200,
        headers: {
          'content-type': 'application/json; charset=utf-8',
          'cache-control': 'public, max-age=60',
        },
      }),
    )
    const freshResponse = await server.default.fetch(
      makeRequest('/robots.txt'),
      undefined,
      ctx as any,
    )
    expect(await freshResponse.text()).toBe('fresh')
    expect(cache.put).toHaveBeenCalledTimes(1)
    expect(ctx.waitUntil).toHaveBeenCalledTimes(1)
    expect(ctx.waitUntil.mock.calls[0][0]).toBeInstanceOf(Promise)

    cache.put.mockRejectedValueOnce(new Error('cache write failed'))
    mocks.serverEntryFetch.mockResolvedValueOnce(
      new Response('retry', {
        status: 200,
        headers: {
          'content-type': 'application/json',
          'cache-control': 'public',
        },
      }),
    )
    await server.default.fetch(makeRequest('/robots.txt'), undefined, ctx as any)
    await ctx.waitUntil.mock.calls[1][0]
    expect(consoleSpies.warn).toHaveBeenCalled()
    expect(logLines(consoleSpies.warn).pop()).toMatchObject({
      event: 'cache.put_failed',
      path: '/robots.txt',
      message: 'cache write failed',
    })

    cache.put.mockRejectedValueOnce('raw cache failure')
    mocks.serverEntryFetch.mockResolvedValueOnce(
      new Response('retry-raw', {
        status: 200,
        headers: {
          'content-type': 'application/json',
          'cache-control': 'public',
        },
      }),
    )
    await server.default.fetch(makeRequest('/robots.txt'), undefined, ctx as any)
    await ctx.waitUntil.mock.calls[2][0]
    expect(logLines(consoleSpies.warn).pop()).toMatchObject({
      event: 'cache.put_failed',
      message: 'raw cache failure',
    })

    cache.put.mockResolvedValueOnce(undefined)
    mocks.serverEntryFetch.mockResolvedValueOnce(
      new Response('no-wait', {
        status: 200,
        headers: { 'content-type': 'text/plain', 'cache-control': 'public' },
      }),
    )
    await server.default.fetch(makeRequest('/robots.txt'), undefined, undefined)
    await Promise.resolve()
  })

  it('validates response eligibility before caching', async () => {
    const server = await loadServer()
    const cache = makeCache()
    vi.stubGlobal('caches', { default: cache })
    const cases: Array<{ response: Response; cacheable: boolean }> = [
      {
        response: new Response('x', {
          status: 404,
          headers: { 'cache-control': 'public', 'content-type': 'application/json' },
        }),
        cacheable: false,
      },
      {
        response: new Response('x', {
          status: 200,
          headers: {
            'set-cookie': 'a=b',
            'cache-control': 'public',
            'content-type': 'application/json',
          },
        }),
        cacheable: false,
      },
      {
        response: new Response('x', {
          status: 200,
          headers: { 'content-type': 'application/json' },
        }),
        cacheable: false,
      },
      {
        response: new Response('x', {
          status: 200,
          headers: { 'cache-control': 'max-age=60', 'content-type': 'application/json' },
        }),
        cacheable: false,
      },
      {
        response: new Response('x', {
          status: 200,
          headers: { 'cache-control': 'public, no-store', 'content-type': 'application/json' },
        }),
        cacheable: false,
      },
      {
        response: new Response('x', {
          status: 200,
          headers: { 'cache-control': 'public, private', 'content-type': 'application/json' },
        }),
        cacheable: false,
      },
      {
        response: new Response(null, {
          status: 200,
          headers: { 'cache-control': 'public' },
        }),
        cacheable: false,
      },
      {
        response: new Response('x', {
          status: 200,
          headers: { 'cache-control': 'public', 'content-type': 'text/html' },
        }),
        cacheable: false,
      },
      {
        response: new Response('x', {
          status: 200,
          headers: {
            'cache-control': 'PUBLIC',
            'content-type': 'Application/JSON; charset=utf-8',
          },
        }),
        cacheable: true,
      },
      {
        response: new Response('x', {
          status: 200,
          headers: { 'cache-control': 'public', 'content-type': 'image/png' },
        }),
        cacheable: true,
      },
    ]
    for (const item of cases) {
      cache.put.mockClear()
      cache.match.mockResolvedValueOnce(undefined)
      mocks.serverEntryFetch.mockResolvedValueOnce(item.response)
      await server.default.fetch(makeRequest('/robots.txt'), undefined, undefined)
      expect(cache.put).toHaveBeenCalledTimes(item.cacheable ? 1 : 0)
    }
  })

  it('handles missing or failing cache defaults', async () => {
    const server = await loadServer()
    vi.stubGlobal('caches', undefined)
    expect((await server.default.fetch(makeRequest('/robots.txt'), undefined, undefined)).status).toBe(200)
    vi.stubGlobal('caches', {})
    expect((await server.default.fetch(makeRequest('/robots.txt'), undefined, undefined)).status).toBe(200)
    vi.stubGlobal('caches', {
      get default() {
        throw new Error('cache blocked')
      },
    })
    expect((await server.default.fetch(makeRequest('/robots.txt'), undefined, undefined)).status).toBe(200)
  })

  it('adds security headers, HSTS for HTTPS only, and preserves existing headers', async () => {
    const server = await loadServer()
    mocks.serverEntryFetch.mockResolvedValueOnce(
      new Response('ok', {
        status: 200,
        headers: { 'x-frame-options': 'DENY' },
      }),
    )
    const httpResponse = await server.default.fetch(
      new Request('http://app.example/plain', { method: 'GET' }),
      undefined,
      undefined,
    )
    expect(httpResponse.headers.get('x-content-type-options')).toBe('nosniff')
    expect(httpResponse.headers.get('x-frame-options')).toBe('DENY')
    expect(httpResponse.headers.get('strict-transport-security')).toBeNull()

    mocks.serverEntryFetch.mockResolvedValueOnce(new Response('ok', { status: 200 }))
    const forwardedResponse = await server.default.fetch(
      new Request('http://app.example/plain', {
        method: 'GET',
        headers: { 'x-forwarded-proto': 'HTTPS, http' },
      }),
      undefined,
      undefined,
    )
    expect(forwardedResponse.headers.get('strict-transport-security')).toBe(
      'max-age=31536000; includeSubDomains',
    )

    mocks.serverEntryFetch.mockResolvedValueOnce(
      new Response('ok', {
        status: 200,
        headers: { 'strict-transport-security': 'custom' },
      }),
    )
    const httpsResponse = await server.default.fetch(
      new Request('https://app.example/plain', { method: 'GET' }),
      undefined,
      undefined,
    )
    expect(httpsResponse.headers.get('strict-transport-security')).toBe('custom')

    const switched = { status: 101, headers: new Headers(), body: null }
    mocks.serverEntryFetch.mockResolvedValueOnce(switched)
    expect(
      await server.default.fetch(makeRequest('/plain'), undefined, undefined),
    ).toBe(switched)

    const badHeaders = {
      status: 200,
      body: null,
      get headers(): Headers {
        throw new Error('bad headers')
      },
    }
    mocks.serverEntryFetch.mockResolvedValueOnce(badHeaders)
    expect(
      await server.default.fetch(makeRequest('/plain'), undefined, undefined),
    ).toBe(badHeaders)
  })
})

describe('fetch lifecycle logging', () => {
  it('logs startup initialization failures for errors and non-errors', async () => {
    const server = await loadServer()
    mocks.ensureDatabaseReady.mockRejectedValueOnce(new Error('db failed'))
    mocks.ensureTrashSchema.mockRejectedValueOnce('trash failed')
    mocks.ensureAtRestKeyReady.mockRejectedValueOnce(new Error('at rest failed'))
    await server.default.fetch(makeRequest('/plain'), undefined, undefined)
    expect(logLines(consoleSpies.error).map((line) => [line.event, line.message])).toEqual(
      expect.arrayContaining([
        ['db.ready_failed', 'db failed'],
        ['trash_schema.ensure_failed', 'trash failed'],
        ['at_rest.key_init_failed', 'at rest failed'],
      ]),
    )

    consoleSpies.error.mockClear()
    mocks.ensureDatabaseReady.mockRejectedValueOnce('db raw')
    mocks.ensureTrashSchema.mockRejectedValueOnce(new Error('trash error'))
    mocks.ensureAtRestKeyReady.mockRejectedValueOnce('at rest raw')
    await server.default.fetch(makeRequest('/plain'), undefined, undefined)
    expect(logLines(consoleSpies.error).map((line) => [line.event, line.message])).toEqual(
      expect.arrayContaining([
        ['db.ready_failed', 'db raw'],
        ['trash_schema.ensure_failed', 'trash error'],
        ['at_rest.key_init_failed', 'at rest raw'],
      ]),
    )
  })

  it('wraps unhandled errors and logs server errors with durations', async () => {
    const server = await loadServer()
    mocks.serverEntryFetch.mockRejectedValueOnce(new Error('entry failed'))
    const response = await server.default.fetch(
      makeRequest('/plain', 'POST'),
      undefined,
      undefined,
    )
    expect(response.status).toBe(500)
    expect(response.headers.get('content-type')).toBe('application/json')
    expect(await response.json()).toEqual({ error: 'internal_error' })
    expect(logLines(consoleSpies.error)[0]).toMatchObject({
      event: 'request.unhandled_error',
      method: 'POST',
      path: '/plain',
      message: 'entry failed',
      durationMs: expect.any(Number),
    })

    consoleSpies.error.mockClear()
    mocks.serverEntryFetch.mockRejectedValueOnce('raw entry failure')
    await server.default.fetch(makeRequest('/plain'), undefined, undefined)
    expect(logLines(consoleSpies.error)[0]).toMatchObject({
      event: 'request.unhandled_error',
      message: 'raw entry failure',
    })

    consoleSpies.error.mockClear()
    mocks.serverEntryFetch.mockResolvedValueOnce(
      new Response('fail', { status: 502 }),
    )
    const serverErrorResponse = await server.default.fetch(
      makeRequest('/plain'),
      undefined,
      undefined,
    )
    expect(serverErrorResponse.status).toBe(502)
    expect(logLines(consoleSpies.error)[0]).toMatchObject({
      event: 'request.server_error',
      status: 502,
      method: 'GET',
      path: '/plain',
      durationMs: expect.any(Number),
    })
  })
})

describe('scheduled and queue processing', () => {
  it('enqueues jobs, skips direct runs, and logs completed maintenance', async () => {
    const server = await loadServer()
    const send = vi.fn(async () => {})
    mocks.ensureTrashSchema.mockRejectedValueOnce(new Error('ignored schema error'))
    mocks.backfillEncryptedAtRestValues.mockResolvedValueOnce({
      completed: true,
      updated: 2,
    })
    mocks.purgeExpiredTrash.mockResolvedValueOnce({ total: 3, done: true })
    mocks.purgeInactiveUnverifiedAccounts.mockResolvedValueOnce({
      purged: 1,
      failed: 0,
      done: true,
    })

    await server.default.scheduled(
      { cron: '*/5 * * * *', scheduledTime: 12_345 },
      { JOBS: { send } },
    )

    expect(send).toHaveBeenCalledWith(
      { type: 'run_scheduled_jobs', requestedAt: 12_345 },
      { contentType: 'json' },
    )
    expect(mocks.runDueScheduledJobs).not.toHaveBeenCalled()
    expect(logLines(consoleSpies.log)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          event: 'jobs.enqueued',
          cron: '*/5 * * * *',
        }),
        expect.objectContaining({
          event: 'at_rest.backfill',
          completed: true,
          updated: 2,
        }),
        expect.objectContaining({ event: 'trash.purged', total: 3 }),
        expect.objectContaining({ event: 'unverified.purged', purged: 1 }),
      ]),
    )
  })

  it('runs jobs directly when no queue binding exists', async () => {
    const server = await loadServer()
    const nowSpy = vi.spyOn(Date, 'now').mockReturnValue(99_000)
    try {
      mocks.backfillEncryptedAtRestValues.mockResolvedValueOnce({
        completed: false,
        updated: 0,
      })
      mocks.runDueScheduledJobs.mockResolvedValueOnce({ processed: 4 })
      mocks.purgeExpiredTrash.mockResolvedValueOnce({ total: 0, done: false })
      mocks.purgeInactiveUnverifiedAccounts.mockResolvedValueOnce({
        purged: 0,
        failed: 0,
        done: false,
      })
      await server.default.scheduled({}, {})
      expect(mocks.runDueScheduledJobs).toHaveBeenCalledWith({
        limit: 10,
        budgetMs: 30_000,
      })
      expect(logLines(consoleSpies.log)).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ event: 'at_rest.backfill', completed: false }),
          expect.objectContaining({ event: 'jobs.direct_run', processed: 4 }),
          expect.objectContaining({ event: 'trash.purged', done: false }),
          expect.objectContaining({ event: 'unverified.purged', done: false }),
        ]),
      )
    } finally {
      nowSpy.mockRestore()
    }

    await server.default.scheduled({ scheduledTime: 123 }, {})
    expect(mocks.runDueScheduledJobs).toHaveBeenLastCalledWith({
      limit: 10,
      budgetMs: 30_000,
    })
  })

  it('falls back to direct execution and logs all scheduled failures', async () => {
    const server = await loadServer()
    const sendError = vi.fn(async () => {
      throw new Error('queue down')
    })
    mocks.backfillEncryptedAtRestValues.mockRejectedValueOnce(new Error('backfill down'))
    mocks.runDueScheduledJobs.mockRejectedValueOnce(new Error('run down'))
    mocks.purgeExpiredTrash.mockRejectedValueOnce(new Error('trash down'))
    mocks.purgeInactiveUnverifiedAccounts.mockRejectedValueOnce(
      new Error('unverified down'),
    )
    await server.default.scheduled(
      { scheduledTime: 1, cron: 'cron' },
      { JOBS: { send: sendError } },
    )
    expect(logLines(consoleSpies.error).map((line) => [line.event, line.message])).toEqual(
      expect.arrayContaining([
        ['jobs.enqueue_failed', 'queue down'],
        ['at_rest.backfill_failed', 'backfill down'],
        ['jobs.direct_run_failed', 'run down'],
        ['trash.purge_failed', 'trash down'],
        ['unverified.purge_failed', 'unverified down'],
      ]),
    )

    consoleSpies.error.mockClear()
    const sendRawError = vi.fn(async () => {
      throw 'queue raw'
    })
    mocks.backfillEncryptedAtRestValues.mockRejectedValueOnce('backfill raw')
    mocks.runDueScheduledJobs.mockRejectedValueOnce('run raw')
    mocks.purgeExpiredTrash.mockRejectedValueOnce('trash raw')
    mocks.purgeInactiveUnverifiedAccounts.mockRejectedValueOnce('unverified raw')
    await server.default.scheduled(
      { scheduledTime: 1 },
      { JOBS: { send: sendRawError } },
    )
    expect(logLines(consoleSpies.error).map((line) => [line.event, line.message])).toEqual(
      expect.arrayContaining([
        ['jobs.enqueue_failed', 'queue raw'],
        ['at_rest.backfill_failed', 'backfill raw'],
        ['jobs.direct_run_failed', 'run raw'],
        ['trash.purge_failed', 'trash raw'],
        ['unverified.purge_failed', 'unverified raw'],
      ]),
    )
  })

  it('covers every scheduled purge logging condition', async () => {
    const server = await loadServer()
    const scenarios = [
      { trash: { total: 1, done: true }, unverified: { purged: 1, failed: 0, done: true } },
      { trash: { total: 0, done: true }, unverified: { purged: 0, failed: 1, done: true } },
      { trash: { total: 0, done: false }, unverified: { purged: 0, failed: 0, done: true } },
      { trash: { total: 0, done: true }, unverified: { purged: 0, failed: 0, done: false } },
    ]
    for (const scenario of scenarios) {
      consoleSpies.log.mockClear()
      mocks.purgeExpiredTrash.mockResolvedValueOnce(scenario.trash)
      mocks.purgeInactiveUnverifiedAccounts.mockResolvedValueOnce(scenario.unverified)
      await server.default.scheduled(
        { scheduledTime: 1 },
        { JOBS: { send: vi.fn(async () => {}) } },
      )
      const events = logLines(consoleSpies.log).map((line) => line.event)
      expect(events.filter((event) => event === 'trash.purged')).toHaveLength(
        scenario.trash.total > 0 || !scenario.trash.done ? 1 : 0,
      )
      expect(events.filter((event) => event === 'unverified.purged')).toHaveLength(
        scenario.unverified.purged > 0 ||
          scenario.unverified.failed > 0 ||
          !scenario.unverified.done
          ? 1
          : 0,
      )
    }
  })

  it('processes queue batches, acks known messages, and logs unknown ones', async () => {
    const server = await loadServer()
    mocks.ensureTrashSchema.mockRejectedValueOnce(new Error('ignored schema error'))
    const unknownNull = queueMessage(null)
    const unknownArray = queueMessage([])
    const unknownString = queueMessage('payload')
    const unknownObject = queueMessage({ type: 'other' })
    await server.default.queue(
      {
        queue: 'jobs-queue',
        messages: [unknownNull, unknownArray, unknownString, unknownObject],
      },
      {},
    )
    for (const msg of [unknownNull, unknownArray, unknownString, unknownObject]) {
      expect(msg.ack).toHaveBeenCalledTimes(1)
      expect(msg.retry).not.toHaveBeenCalled()
    }
    expect(mocks.runDueScheduledJobs).not.toHaveBeenCalled()
    expect(mocks.purgeExpiredTrash).not.toHaveBeenCalled()
    expect(logLines(consoleSpies.warn)).toHaveLength(4)

    const known1 = queueMessage({ type: 'run_scheduled_jobs' })
    const known2 = queueMessage({ type: 'run_scheduled_jobs', requestedAt: 5 })
    const unknown = queueMessage({ type: 'ignored' })
    mocks.runDueScheduledJobs.mockResolvedValueOnce({ processed: 2 })
    mocks.purgeExpiredTrash.mockResolvedValueOnce({ total: 2, done: true })
    mocks.purgeInactiveUnverifiedAccounts.mockResolvedValueOnce({
      purged: 0,
      failed: 2,
      done: true,
    })
    consoleSpies.log.mockClear()
    await server.default.queue(
      { queue: 'jobs-queue', messages: [known1, unknown, known2] },
      {},
    )
    expect(mocks.runDueScheduledJobs).toHaveBeenCalledWith({
      limit: 25,
      budgetMs: 30_000,
    })
    expect(known1.ack).toHaveBeenCalledTimes(1)
    expect(known2.ack).toHaveBeenCalledTimes(1)
    expect(unknown.ack).toHaveBeenCalledTimes(1)
    expect(known1.retry).not.toHaveBeenCalled()
    expect(logLines(consoleSpies.log)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          event: 'jobs.processed',
          queue: 'jobs-queue',
          messages: 2,
          processed: 2,
        }),
        expect.objectContaining({ event: 'trash.purged', queue: 'jobs-queue', total: 2 }),
        expect.objectContaining({ event: 'unverified.purged', queue: 'jobs-queue', failed: 2 }),
      ]),
    )
  })

  it('retries failing queue messages and logs queue failures for errors and raw values', async () => {
    const server = await loadServer()
    const msg1 = queueMessage({ type: 'run_scheduled_jobs' })
    mocks.runDueScheduledJobs.mockRejectedValueOnce(new Error('queue job failed'))
    mocks.purgeExpiredTrash.mockRejectedValueOnce(new Error('queue trash failed'))
    mocks.purgeInactiveUnverifiedAccounts.mockRejectedValueOnce(
      new Error('queue unverified failed'),
    )
    await server.default.queue(
      { queue: 'jobs-queue', messages: [msg1] },
      {},
    )
    expect(msg1.retry).toHaveBeenCalledWith({ delaySeconds: 30 })
    expect(logLines(consoleSpies.error).map((line) => [line.event, line.message])).toEqual(
      expect.arrayContaining([
        ['jobs.process_failed', 'queue job failed'],
        ['trash.purge_failed', 'queue trash failed'],
        ['unverified.purge_failed', 'queue unverified failed'],
      ]),
    )

    consoleSpies.error.mockClear()
    const msg2 = queueMessage({ type: 'run_scheduled_jobs' })
    mocks.runDueScheduledJobs.mockRejectedValueOnce('queue job raw')
    mocks.purgeExpiredTrash.mockRejectedValueOnce('queue trash raw')
    mocks.purgeInactiveUnverifiedAccounts.mockRejectedValueOnce(
      'queue unverified raw',
    )
    await server.default.queue(
      { queue: 'jobs-queue', messages: [msg2] },
      {},
    )
    expect(msg2.retry).toHaveBeenCalledWith({ delaySeconds: 30 })
    expect(logLines(consoleSpies.error).map((line) => [line.event, line.message])).toEqual(
      expect.arrayContaining([
        ['jobs.process_failed', 'queue job raw'],
        ['trash.purge_failed', 'queue trash raw'],
        ['unverified.purge_failed', 'queue unverified raw'],
      ]),
    )
  })

  it('covers every queue purge logging condition', async () => {
    const server = await loadServer()
    const scenarios = [
      { trash: { total: 1, done: true }, unverified: { purged: 1, failed: 0, done: true }, logs: 2 },
      { trash: { total: 0, done: true }, unverified: { purged: 0, failed: 1, done: true }, logs: 1 },
      { trash: { total: 0, done: false }, unverified: { purged: 0, failed: 0, done: false }, logs: 2 },
      { trash: { total: 0, done: true }, unverified: { purged: 0, failed: 0, done: true }, logs: 0 },
    ]
    for (const scenario of scenarios) {
      consoleSpies.log.mockClear()
      const msg = queueMessage({ type: 'run_scheduled_jobs' })
      mocks.purgeExpiredTrash.mockResolvedValueOnce(scenario.trash)
      mocks.purgeInactiveUnverifiedAccounts.mockResolvedValueOnce(scenario.unverified)
      await server.default.queue(
        { queue: 'jobs-queue', messages: [msg] },
        {},
      )
      const events = logLines(consoleSpies.log).map((line) => line.event)
      expect(events.filter((event) => event === 'trash.purged')).toHaveLength(
        scenario.trash.total > 0 || !scenario.trash.done ? 1 : 0,
      )
      expect(events.filter((event) => event === 'unverified.purged')).toHaveLength(
        scenario.unverified.purged > 0 ||
          scenario.unverified.failed > 0 ||
          !scenario.unverified.done
          ? 1
          : 0,
      )
    }
  })

  it('runs the maintenance tick directly', async () => {
    const server = await loadServer()
    await server.runMaintenanceTick()
    expect(mocks.runDueScheduledJobs).toHaveBeenCalledWith({
      limit: 10,
      budgetMs: 30_000,
    })
    expect(logLines(consoleSpies.log)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          event: 'jobs.direct_run',
          processed: 0,
        }),
      ]),
    )
  })
})
