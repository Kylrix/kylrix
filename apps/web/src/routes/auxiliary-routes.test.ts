import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => {
  class TokenRateLimitError extends Error {
    status: number
    code: string
    retryAfter: number | null
    constructor(message: string, options?: { status?: number; code?: string; retryAfter?: number | null }) {
      super(message)
      this.status = options?.status ?? 429
      this.code = options?.code ?? 'rate_limited'
      this.retryAfter = options?.retryAfter ?? null
    }
  }
  return {
    TokenRateLimitError,
    runDueScheduledJobs: vi.fn(),
    purgeExpiredTrash: vi.fn(),
    purgeInactiveUnverifiedAccounts: vi.fn(),
    getRecentLogs: vi.fn(),
    subscribe: vi.fn(),
    addEntry: vi.fn(),
    clear: vi.fn(),
    ulid: vi.fn(() => 'ULID-1'),
    TELEGRAM_BOT_COMMANDS: [{ command: 'start' }],
    handleTelegramUpdate: vi.fn(),
    syncTelegramBot: vi.fn(),
    verifyTelegramSecretToken: vi.fn(),
    scopeOk: vi.fn(),
    authenticateBearerRequest: vi.fn(),
    isBoundCollaboratorToken: vi.fn(),
    searchSemantic: vi.fn(),
    upsertVectors: vi.fn(),
    generateEmbedding: vi.fn(),
  }
})

vi.mock('@tanstack/react-router', () => ({
  createFileRoute: (path: string) => (options: Record<string, unknown>) => ({
    path,
    ...options,
  }),
}))

vi.mock('@kylrix/protocol', () => ({
  ulid: mocks.ulid,
}))

vi.mock('../server/scheduler', () => ({
  runDueScheduledJobs: mocks.runDueScheduledJobs,
}))

vi.mock('../server/trash', () => ({
  purgeExpiredTrash: mocks.purgeExpiredTrash,
}))

vi.mock('../server/unverified-cleanup', () => ({
  purgeInactiveUnverifiedAccounts: mocks.purgeInactiveUnverifiedAccounts,
}))

vi.mock('../server/dev-logs', () => ({
  devLogStreamer: {
    getRecentLogs: mocks.getRecentLogs,
    subscribe: mocks.subscribe,
    addEntry: mocks.addEntry,
    clear: mocks.clear,
  },
}))

vi.mock('../server/telegram', () => ({
  TELEGRAM_BOT_COMMANDS: mocks.TELEGRAM_BOT_COMMANDS,
  handleTelegramUpdate: mocks.handleTelegramUpdate,
  syncTelegramBot: mocks.syncTelegramBot,
  verifyTelegramSecretToken: mocks.verifyTelegramSecretToken,
}))

vi.mock('../server/api-v1', () => ({
  scopeOk: mocks.scopeOk,
}))

vi.mock('../server/bearer-auth', () => ({
  authenticateBearerRequest: mocks.authenticateBearerRequest,
}))

vi.mock('../server/access', () => ({
  isBoundCollaboratorToken: mocks.isBoundCollaboratorToken,
}))

vi.mock('../server/pats', () => ({
  TokenRateLimitError: mocks.TokenRateLimitError,
}))

vi.mock('../server/vectorize', () => ({
  searchSemantic: mocks.searchSemantic,
  upsertVectors: mocks.upsertVectors,
  generateEmbedding: mocks.generateEmbedding,
}))

import { Route as RuntimeRoute } from './api/internal/runtime-functions'
import { Route as DevLogsRoute } from './api/dev/logs'
import { Route as GithubRoute } from './api/github/webhook'
import { Route as TelegramRoute } from './api/telegram/webhook'
import { Route as SemanticRoute } from './api/v1/search/semantic'

const originalEnv = { ...process.env }

afterEach(() => {
  process.env = { ...originalEnv }
  vi.unstubAllGlobals()
})

beforeEach(() => {
  vi.clearAllMocks()
  mocks.ulid.mockReturnValue('ULID-1')
  mocks.getRecentLogs.mockReturnValue([])
  mocks.subscribe.mockReturnValue(() => undefined)
  mocks.verifyTelegramSecretToken.mockResolvedValue(true)
  mocks.handleTelegramUpdate.mockResolvedValue({ success: true, message: 'ok' })
  mocks.syncTelegramBot.mockResolvedValue({ synced: true })
  mocks.scopeOk.mockReturnValue(true)
  mocks.isBoundCollaboratorToken.mockReturnValue(false)
  mocks.authenticateBearerRequest.mockResolvedValue({
    userId: 'user-1',
    scopes: ['notes:read', 'notes:write'],
  })
  mocks.searchSemantic.mockResolvedValue([])
  mocks.generateEmbedding.mockResolvedValue([0.1, 0.2])
  mocks.upsertVectors.mockResolvedValue({ count: 1 })
})

function handlers(route: { server?: { handlers?: Record<string, Function> } }) {
  return route.server?.handlers ?? {}
}

function post(path: string, body: unknown, headers: Record<string, string> = {}) {
  return new Request(`https://kylrix.tech${path}`, {
    method: 'POST',
    headers,
    body: typeof body === 'string' ? body : JSON.stringify(body),
  })
}

const SECRET = 'a'.repeat(32)

describe('runtime functions route', () => {
  it('validates configuration, secret, and payloads', async () => {
    const handler = handlers(RuntimeRoute).POST
    delete process.env.KYLRIX_INTERNAL_JOBS_SECRET
    let res = await handler({ request: post('/api/internal/runtime-functions', {}) })
    expect(res.status).toBe(503)
    expect(await res.json()).toEqual({ error: 'Scheduler secret is not configured' })

    process.env.KYLRIX_INTERNAL_JOBS_SECRET = 'short'
    res = await handler({ request: post('/api/internal/runtime-functions', {}) })
    expect(res.status).toBe(503)

    process.env.KYLRIX_INTERNAL_JOBS_SECRET = `  ${SECRET}  `
    res = await handler({ request: post('/api/internal/runtime-functions', {}) })
    expect(res.status).toBe(401)

    res = await handler({
      request: post('/api/internal/runtime-functions', {}, { 'x-kylrix-jobs-secret': 'b'.repeat(32) }),
    })
    expect(res.status).toBe(401)

    res = await handler({
      request: post('/api/internal/runtime-functions', {}, { 'x-kylrix-jobs-secret': 'short' }),
    })
    expect(res.status).toBe(401)

    res = await handler({
      request: post('/api/internal/runtime-functions', '{', { 'x-kylrix-jobs-secret': SECRET }),
    })
    expect(res.status).toBe(400)
    expect(await res.json()).toEqual({ error: 'Invalid JSON body' })

    res = await handler({
      request: post(
        '/api/internal/runtime-functions',
        { job: 'unknown' },
        { 'x-kylrix-jobs-secret': SECRET },
      ),
    })
    expect(res.status).toBe(400)
    expect(await res.json()).toEqual({ error: 'Unsupported system job' })
  })

  it('runs supported system jobs with optional numeric payloads', async () => {
    process.env.KYLRIX_INTERNAL_JOBS_SECRET = SECRET
    const handler = handlers(RuntimeRoute).POST
    mocks.purgeExpiredTrash.mockResolvedValue({ purged: 2 })
    mocks.purgeInactiveUnverifiedAccounts.mockResolvedValue({ removed: 3 })
    mocks.runDueScheduledJobs.mockResolvedValue({ ran: 4 })

    let res = await handler({
      request: post(
        '/api/internal/runtime-functions',
        { job: 'purge_trash', payload: { batchSize: 15, budgetMs: 250 } },
        { 'x-kylrix-jobs-secret': SECRET },
      ),
    })
    expect(await res.json()).toEqual({ purged: 2 })
    expect(mocks.purgeExpiredTrash).toHaveBeenCalledWith({ limit: 15, budgetMs: 250 })

    res = await handler({
      request: post(
        '/api/internal/runtime-functions',
        { job: 'purge_unverified', payload: { batchSize: 'bad', budgetMs: null } },
        { 'x-kylrix-jobs-secret': SECRET },
      ),
    })
    expect(await res.json()).toEqual({ removed: 3 })
    expect(mocks.purgeInactiveUnverifiedAccounts).toHaveBeenCalledWith({
      limit: undefined,
      budgetMs: undefined,
    })

    res = await handler({
      request: post(
        '/api/internal/runtime-functions',
        { job: 'run_scheduled_jobs', payload: { batchSize: 5, budgetMs: 100 } },
        { 'x-kylrix-jobs-secret': SECRET },
      ),
    })
    expect(await res.json()).toEqual({ ran: 4 })
    expect(mocks.runDueScheduledJobs).toHaveBeenCalledWith({ limit: 5, budgetMs: 100 })

    res = await handler({
      request: post(
        '/api/internal/runtime-functions',
        { job: 'run_scheduled_jobs' },
        { 'x-kylrix-jobs-secret': SECRET },
      ),
    })
    expect(mocks.runDueScheduledJobs).toHaveBeenLastCalledWith({
      limit: undefined,
      budgetMs: undefined,
    })
  })
})

describe('dev logs route', () => {
  const logger = { level: 'error', message: 'client error' }

  it('returns 403 outside development for all methods', async () => {
    process.env.NODE_ENV = 'test'
    const route = handlers(DevLogsRoute)
    for (const method of ['GET', 'POST', 'DELETE'] as const) {
      const res =
        method === 'GET'
          ? await route[method]({ request: new Request('https://kylrix.tech/api/dev/logs') })
          : method === 'POST'
            ? await route[method]({ request: post('/api/dev/logs', {}) })
            : await route[method]()
      expect(res.status).toBe(403)
      expect(await res.json()).toEqual({ error: 'Forbidden' })
    }
  })

  it('treats missing process globals as non-development', async () => {
    const req = new Request('https://kylrix.tech/api/dev/logs')
    vi.stubGlobal('process', undefined)
    try {
      const res = await handlers(DevLogsRoute).GET({ request: req })
      expect(res.status).toBe(403)
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('serves recent logs and level filters in development', async () => {
    process.env.NODE_ENV = 'development'
    mocks.getRecentLogs.mockReturnValueOnce([logger])
    const res = await handlers(DevLogsRoute).GET({
      request: new Request('https://kylrix.tech/api/dev/logs?limit=1000&level=warn'),
    })
    expect(mocks.getRecentLogs).toHaveBeenCalledWith(500, 'warn')
    expect(await res.json()).toEqual({ ok: true, count: 1, logs: [logger] })

    mocks.getRecentLogs.mockReturnValueOnce([])
    await handlers(DevLogsRoute).GET({
      request: new Request('https://kylrix.tech/api/dev/logs?limit=0'),
    })
    expect(mocks.getRecentLogs).toHaveBeenLastCalledWith(1, undefined)

    mocks.getRecentLogs.mockReturnValueOnce([])
    await handlers(DevLogsRoute).GET({
      request: new Request('https://kylrix.tech/api/dev/logs'),
    })
    expect(mocks.getRecentLogs).toHaveBeenLastCalledWith(100, undefined)
  })

  it('streams logs over SSE and cleans up subscriptions', async () => {
    process.env.NODE_ENV = 'development'
    const existing = { ...logger, message: 'existing' }
    const liveMatch = { ...logger, level: 'warn', message: 'live-match' }
    const liveOther = { ...logger, level: 'info', message: 'live-other' }
    mocks.getRecentLogs.mockReturnValueOnce([existing])
    let listener: ((entry: { level: string }) => void) | undefined
    const unsubscribe = vi.fn()
    mocks.subscribe.mockImplementationOnce((cb: (entry: { level: string }) => void) => {
      listener = cb
      return unsubscribe
    })

    const res = await handlers(DevLogsRoute).GET({
      request: new Request('https://kylrix.tech/api/dev/logs?stream=true&level=warn'),
    })
    expect(res.headers.get('content-type')).toBe('text/event-stream')
    expect(res.headers.get('cache-control')).toBe('no-cache, no-transform')
    expect(res.headers.get('connection')).toBe('keep-alive')
    const reader = res.body!.getReader()
    const decoder = new TextDecoder()
    const first = await reader.read()
    expect(decoder.decode(first.value)).toBe(`data: ${JSON.stringify(existing)}\n\n`)

    listener?.(liveOther)
    listener?.(liveMatch)
    const second = await reader.read()
    expect(decoder.decode(second.value)).toBe(`data: ${JSON.stringify(liveMatch)}\n\n`)

    await reader.cancel()
    expect(unsubscribe).toHaveBeenCalledTimes(1)
    listener?.(liveMatch)
    expect(unsubscribe).toHaveBeenCalledTimes(2)

    mocks.getRecentLogs.mockReturnValueOnce([])
    const acceptRes = await handlers(DevLogsRoute).GET({
      request: new Request('https://kylrix.tech/api/dev/logs', {
        headers: { accept: 'text/event-stream' },
      }),
    })
    expect(acceptRes.headers.get('content-type')).toBe('text/event-stream')
    await acceptRes.body?.cancel()
  })

  it('accepts client log posts with level and stack normalization', async () => {
    process.env.NODE_ENV = 'development'
    const route = handlers(DevLogsRoute)

    let res = await route.POST({ request: post('/api/dev/logs', '{') })
    expect(res.status).toBe(400)
    expect(await res.json()).toEqual({ error: 'Message is required' })

    res = await route.POST({ request: post('/api/dev/logs', { message: '   ' }) })
    expect(res.status).toBe(400)

    res = await route.POST({
      request: post('/api/dev/logs', { message: '  boom  ', level: 'warn', stack: 123 }),
    })
    expect(await res.json()).toEqual({
      ok: true,
      entry: {
        id: 'ULID-1',
        timestamp: expect.any(String),
        level: 'warn',
        message: 'boom',
        stack: '123',
        source: 'client',
      },
    })

    await route.POST({ request: post('/api/dev/logs', { message: 'info', level: 'info' }) })
    await route.POST({ request: post('/api/dev/logs', { message: 'default', level: 'other' }) })
    expect(mocks.addEntry).toHaveBeenCalledWith(
      expect.objectContaining({ level: 'info', stack: undefined }),
    )
    expect(mocks.addEntry).toHaveBeenLastCalledWith(
      expect.objectContaining({ level: 'error', stack: undefined }),
    )
  })

  it('clears logs in development', async () => {
    process.env.NODE_ENV = 'development'
    const res = await handlers(DevLogsRoute).DELETE()
    expect(mocks.clear).toHaveBeenCalledTimes(1)
    expect(await res.json()).toEqual({ ok: true, cleared: true })
  })
})

describe('github webhook route', () => {
  async function signature(secret: string, body: string) {
    const key = await crypto.subtle.importKey(
      'raw',
      new TextEncoder().encode(secret),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['sign'],
    )
    const digest = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(body))
    return `sha256=${Array.from(new Uint8Array(digest))
      .map((byte) => byte.toString(16).padStart(2, '0'))
      .join('')}`
  }

  it('describes the endpoint on GET', async () => {
    const res = handlers(GithubRoute).GET()
    expect(await res.json()).toEqual({
      status: 'active',
      endpoint: '/api/github/webhook',
      message: 'Kylrix GitHub webhook ingestion endpoint',
    })
  })

  it('validates secrets, signatures, and payloads', async () => {
    const handler = handlers(GithubRoute).POST
    const body = JSON.stringify({ action: 'opened' })
    delete process.env.GITHUB_WEBHOOK_SECRET
    let res = await handler({
      request: post('/api/github/webhook', body, { 'x-hub-signature-256': 'sha256=abc' }),
    })
    expect(res.status).toBe(500)

    process.env.GITHUB_WEBHOOK_SECRET = 'secret'
    res = await handler({ request: post('/api/github/webhook', body) })
    expect(res.status).toBe(401)

    res = await handler({
      request: post('/api/github/webhook', body, { 'x-hub-signature-256': 'sha256=wrong' }),
    })
    expect(res.status).toBe(403)

    res = await handler({
      request: post('/api/github/webhook', body, {
        'x-hub-signature-256': `sha256=${'0'.repeat(64)}`,
      }),
    })
    expect(res.status).toBe(403)

    const validSig = await signature('secret', '{bad')
    res = await handler({
      request: post('/api/github/webhook', '{bad', { 'x-hub-signature-256': validSig }),
    })
    expect(res.status).toBe(400)

    for (const invalid of ['null', '"text"']) {
      const sig = await signature('secret', invalid)
      res = await handler({
        request: post('/api/github/webhook', invalid, { 'x-hub-signature-256': sig }),
      })
      expect(res.status).toBe(400)
    }
  })

  it('responds to pings and accepts signed event payloads', async () => {
    process.env.GITHUB_WEBHOOK_SECRET = 'secret'
    const handler = handlers(GithubRoute).POST

    const pingBody = JSON.stringify({ zen: 'Keep it simple', hook_id: 42 })
    let res = await handler({
      request: post('/api/github/webhook', pingBody, {
        'x-github-event': 'ping',
        'x-github-delivery': 'delivery-1',
        'x-hub-signature-256': await signature('secret', pingBody),
      }),
    })
    expect(await res.json()).toEqual({
      ok: true,
      message: 'Pong! Kylrix GitHub webhook receiver active.',
      zen: 'Keep it simple',
      hookId: 42,
      delivery: 'delivery-1',
    })

    const emptyPing = JSON.stringify({})
    res = await handler({
      request: post('/api/github/webhook', emptyPing, {
        'x-github-event': 'ping',
        'x-hub-signature-256': await signature('secret', emptyPing),
      }),
    })
    expect(await res.json()).toEqual({
      ok: true,
      message: 'Pong! Kylrix GitHub webhook receiver active.',
      zen: null,
      hookId: null,
      delivery: '',
    })

    const eventBody = JSON.stringify({
      action: 'opened',
      repository: { full_name: 'Kylrix/kylrix' },
      sender: { login: 'octocat' },
    })
    res = await handler({
      request: post('/api/github/webhook', eventBody, {
        'x-github-event': 'issues',
        'x-github-delivery': 'delivery-2',
        'x-hub-signature-256': await signature('secret', eventBody),
      }),
    })
    expect(await res.json()).toEqual({
      received: true,
      event: 'issues',
      action: 'opened',
      repo: 'Kylrix/kylrix',
      sender: 'octocat',
      delivery: 'delivery-2',
      timestamp: expect.any(String),
    })

    const sparseBody = JSON.stringify({ action: 7 })
    res = await handler({
      request: post('/api/github/webhook', sparseBody, {
        'x-hub-signature-256': await signature('secret', sparseBody),
      }),
    })
    expect(await res.json()).toEqual({
      received: true,
      event: 'unknown',
      action: null,
      repo: 'unknown',
      sender: 'unknown',
      delivery: '',
      timestamp: expect.any(String),
    })
  })
})

describe('telegram webhook route', () => {
  it('handles POST secret checks, payloads, and update results', async () => {
    const handler = handlers(TelegramRoute).POST
    delete process.env.TELEGRAM_WEBHOOK_SECRET
    process.env.NODE_ENV = 'production'
    let res = await handler({ request: post('/api/telegram/webhook', {}) })
    expect(res.status).toBe(503)

    process.env.NODE_ENV = 'test'
    mocks.verifyTelegramSecretToken.mockResolvedValueOnce(false)
    process.env.TELEGRAM_WEBHOOK_SECRET = 'telegram-secret'
    res = await handler({
      request: post('/api/telegram/webhook', {}, { 'x-telegram-bot-api-secret-token': 'bad' }),
    })
    expect(res.status).toBe(401)
    expect(mocks.verifyTelegramSecretToken).toHaveBeenCalledWith('bad', 'telegram-secret')

    mocks.verifyTelegramSecretToken.mockResolvedValueOnce(true)
    res = await handler({
      request: post('/api/telegram/webhook', '{', { 'x-telegram-bot-api-secret-token': 'good' }),
    })
    expect(res.status).toBe(400)
    expect(await res.json()).toEqual({ error: 'Invalid payload' })

    mocks.verifyTelegramSecretToken.mockResolvedValueOnce(true)
    mocks.handleTelegramUpdate.mockResolvedValueOnce({
      success: false,
      error: 'Nope',
      status: 418,
    })
    res = await handler({
      request: post('/api/telegram/webhook', { update_id: 1 }),
    })
    expect(res.status).toBe(418)
    expect(await res.json()).toEqual({ error: 'Nope' })

    mocks.verifyTelegramSecretToken.mockResolvedValueOnce(true)
    mocks.handleTelegramUpdate.mockResolvedValueOnce({ success: false })
    res = await handler({
      request: post('/api/telegram/webhook', { update_id: 2 }),
    })
    expect(res.status).toBe(400)
    expect(await res.json()).toEqual({ error: 'Failed to process update' })

    mocks.verifyTelegramSecretToken.mockResolvedValueOnce(true)
    mocks.handleTelegramUpdate.mockResolvedValueOnce({ success: true, message: 'done' })
    res = await handler({
      request: post('/api/telegram/webhook', { update_id: 3 }),
    })
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ success: true, message: 'done' })

    // Without a configured secret in non-production, verification is skipped.
    delete process.env.TELEGRAM_WEBHOOK_SECRET
    mocks.handleTelegramUpdate.mockResolvedValueOnce({ success: true, message: 'dev' })
    res = await handler({ request: post('/api/telegram/webhook', { update_id: 4 }) })
    expect(res.status).toBe(200)
  })

  it('handles GET configuration, production auth, sync, and bot info fallbacks', async () => {
    const handler = handlers(TelegramRoute).GET
    delete process.env.TELEGRAM_BOT_TOKEN
    delete process.env.TELEGRAM_BOT_API
    delete process.env.TELEGRAM_WEBHOOK_SECRET
    let res = await handler({ request: new Request('https://kylrix.tech/api/telegram/webhook') })
    expect(res.status).toBe(503)

    process.env.TELEGRAM_BOT_API = 'fallback-token'
    process.env.NODE_ENV = 'production'
    res = await handler({ request: new Request('https://kylrix.tech/api/telegram/webhook') })
    expect(res.status).toBe(503)
    expect(await res.json()).toEqual({
      ok: false,
      error: 'Telegram webhook secret is not configured',
    })

    process.env.TELEGRAM_WEBHOOK_SECRET = 'secret'
    mocks.verifyTelegramSecretToken.mockReset()
    mocks.verifyTelegramSecretToken.mockResolvedValue(false)
    res = await handler({ request: new Request('https://kylrix.tech/api/telegram/webhook') })
    expect(res.status).toBe(401)

    res = await handler({
      request: new Request('https://kylrix.tech/api/telegram/webhook', {
        headers: { authorization: 'Basic abc' },
      }),
    })
    expect(res.status).toBe(401)

    res = await handler({
      request: new Request('https://kylrix.tech/api/telegram/webhook', {
        headers: { authorization: 'Bearer candidate' },
      }),
    })
    expect(res.status).toBe(401)
    expect(mocks.verifyTelegramSecretToken).toHaveBeenCalledWith('candidate', 'secret')

    mocks.verifyTelegramSecretToken.mockResolvedValueOnce(true)
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({ json: async () => ({ result: { username: 'bot' } }) })
      .mockResolvedValueOnce({ json: async () => ({ result: { url: 'https://hook' } }) })
    vi.stubGlobal('fetch', fetchMock)
    process.env.TELEGRAM_BOT_TOKEN = 'primary-token'
    res = await handler({
      request: new Request('https://kylrix.tech/api/telegram/webhook?sync=true', {
        headers: { authorization: 'Bearer good' },
      }),
    })
    expect(await res.json()).toEqual({
      ok: true,
      bot: { username: 'bot' },
      webhook: { url: 'https://hook' },
      commands: [{ command: 'start' }],
      synced: { synced: true },
    })
    expect(fetchMock).toHaveBeenCalledWith('https://api.telegram.org/botprimary-token/getMe')
    expect(fetchMock).toHaveBeenCalledWith(
      'https://api.telegram.org/botprimary-token/getWebhookInfo',
    )
    expect(mocks.syncTelegramBot).toHaveBeenCalledWith('https://kylrix.tech')

    process.env.NODE_ENV = 'test'
    mocks.verifyTelegramSecretToken.mockResolvedValue(true)
    const failingFetch = vi.fn().mockRejectedValue(new Error('offline'))
    vi.stubGlobal('fetch', failingFetch)
    res = await handler({ request: new Request('https://kylrix.tech/api/telegram/webhook') })
    expect(await res.json()).toEqual({
      ok: true,
      bot: null,
      webhook: null,
      commands: [{ command: 'start' }],
      synced: null,
    })

    const emptyResultFetch = vi
      .fn()
      .mockResolvedValueOnce({ json: async () => ({}) })
      .mockResolvedValueOnce({ json: async () => ({}) })
    vi.stubGlobal('fetch', emptyResultFetch)
    res = await handler({ request: new Request('https://kylrix.tech/api/telegram/webhook') })
    expect(await res.json()).toEqual({
      ok: true,
      bot: null,
      webhook: null,
      commands: [{ command: 'start' }],
      synced: null,
    })
  })
})

describe('semantic search route', () => {
  it('handles preflight and read requests', async () => {
    const route = handlers(SemanticRoute)
    const options = route.OPTIONS()
    expect(options.status).toBe(204)
    expect(options.headers.get('access-control-allow-origin')).toBe('*')

    let res = await route.GET({ request: new Request('https://kylrix.tech/api/v1/search/semantic?q=x') })
    expect(res.status).toBe(200)
    expect(mocks.searchSemantic).toHaveBeenCalledWith('x', 5, { userId: { $eq: 'user-1' } })

    mocks.authenticateBearerRequest.mockResolvedValueOnce(null)
    res = await route.GET({ request: new Request('https://kylrix.tech/api/v1/search/semantic?q=x') })
    expect(res.status).toBe(401)

    mocks.isBoundCollaboratorToken.mockReturnValueOnce(true)
    res = await route.GET({ request: new Request('https://kylrix.tech/api/v1/search/semantic?q=x') })
    expect(res.status).toBe(403)

    mocks.scopeOk.mockReturnValueOnce(false)
    res = await route.GET({ request: new Request('https://kylrix.tech/api/v1/search/semantic?q=x') })
    expect(res.status).toBe(403)
    expect(await res.json()).toEqual({
      ok: false,
      error: 'This token lacks the notes:read permission',
    })

    res = await route.GET({ request: new Request('https://kylrix.tech/api/v1/search/semantic') })
    expect(res.status).toBe(400)

    mocks.searchSemantic.mockResolvedValueOnce([
      { id: 'user-1:idea-1' },
      { id: 'other-user:idea-2' },
    ])
    res = await route.GET({
      request: new Request('https://kylrix.tech/api/v1/search/semantic?q=%20hello%20&topK=999'),
    })
    expect(mocks.searchSemantic).toHaveBeenLastCalledWith('hello', 50, { userId: { $eq: 'user-1' } })
    expect(await res.json()).toEqual({
      ok: true,
      query: 'hello',
      matches: [{ id: 'user-1:idea-1' }],
    })

    res = await route.GET({
      request: new Request('https://kylrix.tech/api/v1/search/semantic?q=x&topK=-3'),
    })
    expect(mocks.searchSemantic).toHaveBeenLastCalledWith('x', 1, { userId: { $eq: 'user-1' } })

    res = await route.GET({
      request: new Request('https://kylrix.tech/api/v1/search/semantic?q=x&topK=bad'),
    })
    expect(mocks.searchSemantic).toHaveBeenLastCalledWith('x', 5, { userId: { $eq: 'user-1' } })
    expect(await res.json()).toEqual({ ok: true, query: 'x', matches: [] })
  })

  it('maps errors to auth, rate-limit, and server responses', async () => {
    const route = handlers(SemanticRoute)
    const get = () =>
      route.GET({ request: new Request('https://kylrix.tech/api/v1/search/semantic?q=x') })
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    try {
      mocks.authenticateBearerRequest.mockRejectedValueOnce(
        new mocks.TokenRateLimitError('Slow down', { retryAfter: 12 }),
      )
      let res = await get()
      expect(res.status).toBe(429)
      expect(res.headers.get('retry-after')).toBe('12')
      expect(await res.json()).toEqual({ ok: false, error: 'Slow down', code: 'rate_limited' })

      mocks.authenticateBearerRequest.mockRejectedValueOnce(
        new mocks.TokenRateLimitError('Slow down', { retryAfter: null }),
      )
      res = await get()
      expect(res.status).toBe(429)
      expect(res.headers.get('retry-after')).toBeNull()

      mocks.authenticateBearerRequest.mockRejectedValueOnce(
        Object.assign(new Error('Forbidden'), { status: 403 }),
      )
      res = await get()
      expect(res.status).toBe(403)
      expect(await res.json()).toEqual({ ok: false, error: 'Forbidden' })

      mocks.authenticateBearerRequest.mockRejectedValueOnce({ status: 502 })
      res = await get()
      expect(res.status).toBe(502)
      expect(await res.json()).toEqual({ ok: false, error: 'Semantic search failed' })

      mocks.authenticateBearerRequest.mockRejectedValueOnce(new Error('Unexpected'))
      res = await get()
      expect(res.status).toBe(500)

      mocks.authenticateBearerRequest.mockRejectedValueOnce(null)
      res = await get()
      expect(res.status).toBe(500)
      expect(await res.json()).toEqual({ ok: false, error: 'Semantic search failed' })

      mocks.authenticateBearerRequest.mockRejectedValueOnce({ status: 409 })
      res = await get()
      expect(res.status).toBe(409)
      expect(await res.json()).toEqual({ ok: false, error: 'Request failed' })
      expect(errorSpy).toHaveBeenCalled()
    } finally {
      errorSpy.mockRestore()
    }
  })

  it('handles indexing requests and validation', async () => {
    const route = handlers(SemanticRoute).POST
    const req = (body?: unknown) =>
      body === undefined
        ? new Request('https://kylrix.tech/api/v1/search/semantic', { method: 'POST' })
        : post('/api/v1/search/semantic', body)

    let res = await route({ request: req({ id: 'idea-1', text: 'hello' }) })
    expect(mocks.generateEmbedding).toHaveBeenCalledWith('hello')
    expect(mocks.upsertVectors).toHaveBeenLastCalledWith([
      {
        id: 'user-1:idea-1',
        values: [0.1, 0.2],
        metadata: { userId: 'user-1' },
      },
    ])
    expect(await res.json()).toEqual({ ok: true, indexed: 1, id: 'idea-1' })

    res = await route({
      request: req({
        id: 'idea-2',
        text: 'text',
        metadata: { source: 'test', userId: 'spoofed' },
      }),
    })
    expect(mocks.upsertVectors).toHaveBeenLastCalledWith([
      {
        id: 'user-1:idea-2',
        values: [0.1, 0.2],
        metadata: { source: 'test', userId: 'user-1' },
      },
    ])

    mocks.authenticateBearerRequest.mockResolvedValueOnce(null)
    res = await route({ request: req({ id: 'x', text: 'y' }) })
    expect(res.status).toBe(401)

    mocks.isBoundCollaboratorToken.mockReturnValueOnce(true)
    res = await route({ request: req({ id: 'x', text: 'y' }) })
    expect(res.status).toBe(403)

    mocks.scopeOk.mockReturnValueOnce(false)
    res = await route({ request: req({ id: 'x', text: 'y' }) })
    expect(res.status).toBe(403)

    res = await route({ request: req('{') })
    expect(res.status).toBe(400)

    res = await route({ request: req({ id: '   ', text: 'y' }) })
    expect(res.status).toBe(400)

    res = await route({ request: req({ id: 'x', text: 123 }) })
    expect(res.status).toBe(400)

    res = await route({ request: req({ id: 'x', text: 'y', metadata: 'bad' }) })
    expect(res.status).toBe(200)
    expect(mocks.upsertVectors).toHaveBeenLastCalledWith([
      expect.objectContaining({ metadata: { userId: 'user-1' } }),
    ])

    mocks.generateEmbedding.mockRejectedValueOnce(
      new mocks.TokenRateLimitError('Index slow', { retryAfter: 3 }),
    )
    res = await route({ request: req({ id: 'x', text: 'y' }) })
    expect(res.status).toBe(429)
    expect(res.headers.get('retry-after')).toBe('3')
  })
})
