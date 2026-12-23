import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  verifyTelegramSecretToken: vi.fn(),
  handleTelegramUpdate: vi.fn(),
  syncTelegramBot: vi.fn(),
}))

vi.mock('@tanstack/react-router', () => ({
  createFileRoute: (path: string) => (config: Record<string, unknown>) => ({
    path,
    ...config,
  }),
}))
vi.mock('../server/telegram', () => ({
  TELEGRAM_BOT_COMMANDS: [{ command: 'start' }],
  handleTelegramUpdate: mocks.handleTelegramUpdate,
  syncTelegramBot: mocks.syncTelegramBot,
  verifyTelegramSecretToken: mocks.verifyTelegramSecretToken,
}))

import { Route } from './api/telegram/webhook'

type Handler = (ctx: { request: Request }) => Promise<Response>
const handlers = (Route as unknown as { server: { handlers: Record<string, Handler> } }).server
  .handlers

const postRequest = (body: string, secret?: string) =>
  new Request('https://kylrix.tech/api/telegram/webhook', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...(secret ? { 'x-telegram-bot-api-secret-token': secret } : {}),
    },
    body,
  })

const getRequest = (url = 'https://kylrix.tech/api/telegram/webhook', headers?: HeadersInit) =>
  new Request(url, { headers })

const env = {
  TELEGRAM_BOT_TOKEN: process.env.TELEGRAM_BOT_TOKEN,
  TELEGRAM_BOT_API: process.env.TELEGRAM_BOT_API,
  TELEGRAM_WEBHOOK_SECRET: process.env.TELEGRAM_WEBHOOK_SECRET,
  NODE_ENV: process.env.NODE_ENV,
}

const restoreEnv = () => {
  for (const key of Object.keys(env) as Array<keyof typeof env>) {
    if (env[key] === undefined) delete process.env[key]
    else process.env[key] = env[key]
  }
}

const fetchResponse = (json: unknown) =>
  Promise.resolve({ json: async () => json } as Response)

beforeEach(() => {
  vi.clearAllMocks()
  vi.stubGlobal('fetch', vi.fn())
  delete process.env.TELEGRAM_BOT_TOKEN
  delete process.env.TELEGRAM_BOT_API
  delete process.env.TELEGRAM_WEBHOOK_SECRET
  process.env.NODE_ENV = 'test'
  mocks.verifyTelegramSecretToken.mockResolvedValue(true)
  mocks.handleTelegramUpdate.mockResolvedValue({ success: true, message: 'processed' })
  mocks.syncTelegramBot.mockResolvedValue({ commands: 1 })
})

afterEach(() => {
  restoreEnv()
  vi.unstubAllGlobals()
})

describe('Telegram webhook POST', () => {
  it('rejects production requests when webhook secret is missing', async () => {
    process.env.NODE_ENV = 'production'
    const response = await handlers.POST({ request: postRequest('{}') })
    expect(response.status).toBe(503)
    await expect(response.json()).resolves.toEqual({
      error: 'Telegram webhook is not configured',
    })
  })

  it('allows unconfigured webhook in non-production and validates payload', async () => {
    const response = await handlers.POST({ request: postRequest('not-json') })
    expect(response.status).toBe(400)
    await expect(response.json()).resolves.toEqual({ error: 'Invalid payload' })
    expect(mocks.handleTelegramUpdate).not.toHaveBeenCalled()
  })

  it('rejects invalid secret tokens', async () => {
    process.env.TELEGRAM_WEBHOOK_SECRET = 'secret'
    mocks.verifyTelegramSecretToken.mockResolvedValueOnce(false)
    const response = await handlers.POST({ request: postRequest('{}', 'bad-secret') })
    expect(response.status).toBe(401)
    await expect(response.json()).resolves.toEqual({ error: 'Unauthorized webhook request' })
    expect(mocks.verifyTelegramSecretToken).toHaveBeenCalledWith('bad-secret', 'secret')
  })

  it('validates shared secrets and processes successful updates', async () => {
    process.env.TELEGRAM_WEBHOOK_SECRET = 'secret'
    const response = await handlers.POST({ request: postRequest('{"update_id":1}', 'ok') })
    expect(response.status).toBe(200)
    await expect(response.json()).resolves.toEqual({ success: true, message: 'processed' })
    expect(mocks.verifyTelegramSecretToken).toHaveBeenCalledWith('ok', 'secret')
    expect(mocks.handleTelegramUpdate).toHaveBeenCalledWith({ update_id: 1 })
  })

  it('returns update errors with explicit or fallback status and messages', async () => {
    mocks.handleTelegramUpdate.mockResolvedValueOnce({
      success: false,
      error: 'Teapot',
      status: 418,
    })
    const explicit = await handlers.POST({ request: postRequest('{}') })
    expect(explicit.status).toBe(418)
    await expect(explicit.json()).resolves.toEqual({ error: 'Teapot' })

    mocks.handleTelegramUpdate.mockResolvedValueOnce({ success: false })
    const fallback = await handlers.POST({ request: postRequest('{}') })
    expect(fallback.status).toBe(400)
    await expect(fallback.json()).resolves.toEqual({ error: 'Failed to process update' })
  })
})

describe('Telegram webhook GET', () => {
  it('reports missing bot token', async () => {
    const response = await handlers.GET({ request: getRequest() })
    expect(response.status).toBe(503)
    await expect(response.json()).resolves.toEqual({
      ok: false,
      error: 'Telegram bot token is not configured',
    })
  })

  it('requires a webhook secret in production', async () => {
    process.env.NODE_ENV = 'production'
    process.env.TELEGRAM_BOT_API = 'fallback-token'
    const response = await handlers.GET({ request: getRequest() })
    expect(response.status).toBe(503)
    await expect(response.json()).resolves.toEqual({
      ok: false,
      error: 'Telegram webhook secret is not configured',
    })
  })

  it('rejects missing or non-bearer production credentials', async () => {
    process.env.NODE_ENV = 'production'
    process.env.TELEGRAM_BOT_TOKEN = 'token'
    process.env.TELEGRAM_WEBHOOK_SECRET = 'secret'

    const missing = await handlers.GET({ request: getRequest() })
    expect(missing.status).toBe(401)
    await expect(missing.json()).resolves.toEqual({ ok: false, error: 'Unauthorized' })

    const basic = await handlers.GET({
      request: getRequest('https://kylrix.tech/api/telegram/webhook', {
        authorization: 'Basic abc',
      }),
    })
    expect(basic.status).toBe(401)

    mocks.verifyTelegramSecretToken.mockResolvedValueOnce(false)
    const invalid = await handlers.GET({
      request: getRequest('https://kylrix.tech/api/telegram/webhook', {
        authorization: 'Bearer wrong',
      }),
    })
    expect(invalid.status).toBe(401)
    expect(mocks.verifyTelegramSecretToken).toHaveBeenCalledWith('wrong', 'secret')
  })

  it('returns bot, webhook, commands, and sync data for authorized production requests', async () => {
    process.env.NODE_ENV = 'production'
    process.env.TELEGRAM_BOT_TOKEN = 'token'
    process.env.TELEGRAM_WEBHOOK_SECRET = '  secret  '
    const fetchMock = vi.fn((url: string) =>
      url.endsWith('/getMe')
        ? fetchResponse({ result: { username: 'bot' } })
        : fetchResponse({ result: { url: 'https://hook' } }),
    )
    vi.stubGlobal('fetch', fetchMock)

    const response = await handlers.GET({
      request: getRequest('https://kylrix.tech/api/telegram/webhook?sync=true', {
        authorization: 'Bearer  good  ',
      }),
    })
    expect(response.status).toBe(200)
    await expect(response.json()).resolves.toEqual({
      ok: true,
      bot: { username: 'bot' },
      webhook: { url: 'https://hook' },
      commands: [{ command: 'start' }],
      synced: { commands: 1 },
    })
    expect(mocks.verifyTelegramSecretToken).toHaveBeenCalledWith('good', 'secret')
    expect(mocks.syncTelegramBot).toHaveBeenCalledWith('https://kylrix.tech')
    expect(fetchMock).toHaveBeenCalledWith('https://api.telegram.org/bottoken/getMe')
    expect(fetchMock).toHaveBeenCalledWith('https://api.telegram.org/bottoken/getWebhookInfo')
  })

  it('handles fetch failures and missing result fields in non-production', async () => {
    process.env.TELEGRAM_BOT_TOKEN = 'token'
    const fetchMock = vi.fn()
      .mockRejectedValueOnce(new Error('network'))
      .mockResolvedValueOnce({ json: async () => ({ ok: true }) })
    vi.stubGlobal('fetch', fetchMock)

    const response = await handlers.GET({ request: getRequest() })
    expect(response.status).toBe(200)
    await expect(response.json()).resolves.toEqual({
      ok: true,
      bot: null,
      webhook: null,
      commands: [{ command: 'start' }],
      synced: null,
    })
    expect(mocks.syncTelegramBot).not.toHaveBeenCalled()

    const bothFail = vi.fn().mockRejectedValue(new Error('network'))
    vi.stubGlobal('fetch', bothFail)
    const failed = await handlers.GET({ request: getRequest() })
    await expect(failed.json()).resolves.toMatchObject({ bot: null, webhook: null })
  })
})
