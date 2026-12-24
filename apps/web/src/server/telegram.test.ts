import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => {
  const state = {
    selectQueue: [] as unknown[],
    updates: [] as any[],
    inserts: [] as any[],
    deletes: [] as any[],
    updateError: null as unknown,
    insertError: null as unknown,
    deleteError: null as unknown,
  }
  const isReject = (value: unknown): value is { __reject: unknown } =>
    Boolean(value && typeof value === 'object' && '__reject' in value)

  const nextSelect = () => {
    const value = state.selectQueue.shift() ?? []
    if (isReject(value)) return Promise.reject(value.__reject)
    return Promise.resolve(value)
  }

  const chainSelect = () => {
    const chain: any = {
      from: () => chain,
      leftJoin: () => chain,
      innerJoin: () => chain,
      where: () => chain,
      orderBy: () => chain,
      limit: () => chain,
      then: (resolve: any, reject: any) => nextSelect().then(resolve, reject),
      catch: (reject: any) => nextSelect().catch(reject),
      finally: (fn: any) => nextSelect().finally(fn),
    }
    return chain
  }

  const db = {
    select: vi.fn(() => chainSelect()),
    update: vi.fn((table: unknown) => {
      const entry: any = { table }
      const chain: any = {
        set: (values: unknown) => {
          entry.set = values
          return chain
        },
        where: (cond: unknown) => {
          entry.where = cond
          state.updates.push(entry)
          if (state.updateError) return Promise.reject(state.updateError)
          return Promise.resolve(entry)
        },
      }
      return chain
    }),
    insert: vi.fn((table: unknown) => {
      const entry: any = { table }
      let recorded = false
      const record = () => {
        if (!recorded) {
          recorded = true
          state.inserts.push(entry)
        }
      }
      const chain: any = {
        values: (values: unknown) => {
          entry.values = values
          record()
          return chain
        },
        onConflictDoUpdate: (conflict: unknown) => {
          entry.conflict = conflict
          record()
          if (state.insertError) return Promise.reject(state.insertError)
          return Promise.resolve(entry)
        },
        then: (resolve: any, reject: any) =>
          (state.insertError ? Promise.reject(state.insertError) : Promise.resolve(entry)).then(
            resolve,
            reject,
          ),
        catch: (reject: any) =>
          (state.insertError ? Promise.reject(state.insertError) : Promise.resolve(entry)).catch(
            reject,
          ),
        finally: (fn: any) =>
          (state.insertError ? Promise.reject(state.insertError) : Promise.resolve(entry)).finally(
            fn,
          ),
      }
      return chain
    }),
    delete: vi.fn((table: unknown) => {
      const entry: any = { table }
      const chain: any = {
        where: (cond: unknown) => {
          entry.where = cond
          state.deletes.push(entry)
          if (state.deleteError) return Promise.reject(state.deleteError)
          return Promise.resolve(entry)
        },
      }
      return chain
    }),
  }

  return {
    state,
    db,
    authGetSession: vi.fn(),
    getRequestHeaders: vi.fn(() => ({ header: 'value' })),
    appUrl: vi.fn((path: string) => `https://kylrix.test${path}`),
    runAgentTask: vi.fn(),
    apiBillingStatus: vi.fn(),
    apiCreateGoal: vi.fn(),
    apiCreateIdea: vi.fn(),
    apiDeleteGoal: vi.fn(),
    apiDeleteIdea: vi.fn(),
    apiGetIdea: vi.fn(),
    apiListGoals: vi.fn(),
    apiListIdeas: vi.fn(),
    apiListWorkspaces: vi.fn(),
    apiUpdateGoal: vi.fn(),
    parsePrefs: vi.fn((raw: unknown) => ({ parsed: raw })),
    resolveAction: vi.fn(() => 'general'),
    shouldDeliver: vi.fn(() => true),
  }
})

vi.mock('@tanstack/react-start', () => ({
  createServerFn: () => {
    let validate = (input: unknown) => input
    const base = {
      validator: (fn: (input: unknown) => unknown) => {
        validate = fn
        return base
      },
      handler:
        (handler: (context: { data: any }) => unknown) =>
        (options?: unknown) =>
          handler({
            data: validate(
              options && typeof options === 'object' && 'data' in options
                ? (options as any).data
                : options,
            ),
          }),
    }
    return base
  },
}))

vi.mock('@tanstack/react-start/server', () => ({
  getRequestHeaders: mocks.getRequestHeaders,
}))

vi.mock('./email', () => ({ appUrl: mocks.appUrl }))

vi.mock('./auth', () => ({
  auth: { api: { getSession: mocks.authGetSession } },
}))

vi.mock('./agent-runner', () => ({ runAgentTask: mocks.runAgentTask }))

vi.mock('./db/client', () => ({
  db: mocks.db,
  schema: {
    userSettings: { userId: 'userSettings.userId', preferences: 'userSettings.preferences' },
    telegramConnections: {
      id: 'telegramConnections.id',
      tgChatId: 'telegramConnections.tgChatId',
      isVerified: 'telegramConnections.isVerified',
    },
  },
}))

vi.mock('./api-v1', () => ({
  apiBillingStatus: mocks.apiBillingStatus,
  apiCreateGoal: mocks.apiCreateGoal,
  apiCreateIdea: mocks.apiCreateIdea,
  apiDeleteGoal: mocks.apiDeleteGoal,
  apiDeleteIdea: mocks.apiDeleteIdea,
  apiGetIdea: mocks.apiGetIdea,
  apiListGoals: mocks.apiListGoals,
  apiListIdeas: mocks.apiListIdeas,
  apiListWorkspaces: mocks.apiListWorkspaces,
  apiUpdateGoal: mocks.apiUpdateGoal,
}))

vi.mock('../lib/telegram-preferences', () => ({
  TELEGRAM_PREFS_KEY: 'telegram_notification_prefs',
  parseTelegramNotificationPreferences: mocks.parsePrefs,
  resolveTelegramAction: mocks.resolveAction,
  shouldDeliverTelegramNotification: mocks.shouldDeliver,
}))

import * as tg from './telegram'

const okResponse = (opts: { ok?: boolean; json?: any; jsonError?: boolean; text?: string; textError?: boolean } = {}) => ({
  ok: opts.ok ?? true,
  json: vi.fn(async () => {
    if (opts.jsonError) throw new Error('json failed')
    return opts.json ?? { ok: true }
  }),
  text: vi.fn(async () => {
    if (opts.textError) throw new Error('text failed')
    return opts.text ?? ''
  }),
})

const fetchMock = vi.fn()

const clearEnv = () => {
  delete process.env.TELEGRAM_BOT_TOKEN
  delete process.env.TELEGRAM_BOT_API
  delete process.env.TELEGRAM_BOT_USERNAME
  delete process.env.TELEGRAM_WEBHOOK_SECRET
  delete process.env.NEXT_PUBLIC_APP_URL
  delete process.env.APP_URL
  delete process.env.NODE_ENV
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.state.selectQueue = []
  mocks.state.updates = []
  mocks.state.inserts = []
  mocks.state.deletes = []
  mocks.state.updateError = null
  mocks.state.insertError = null
  mocks.state.deleteError = null
  clearEnv()
  process.env.NODE_ENV = 'test'
  mocks.authGetSession.mockResolvedValue({ user: { id: 'user-1' } })
  mocks.parsePrefs.mockImplementation((raw: unknown) => ({ parsed: raw }))
  mocks.resolveAction.mockReturnValue('general')
  mocks.shouldDeliver.mockReturnValue(true)
  mocks.appUrl.mockImplementation((path: string) => `https://kylrix.test${path}`)
  mocks.runAgentTask.mockResolvedValue({ output: 'done', provider: 'workers-ai' })
  mocks.apiBillingStatus.mockResolvedValue({ tier: 'PRO' })
  mocks.apiCreateGoal.mockResolvedValue({ id: 'goal-new' })
  mocks.apiCreateIdea.mockResolvedValue({ id: 'idea-new' })
  mocks.apiDeleteGoal.mockResolvedValue(undefined)
  mocks.apiDeleteIdea.mockResolvedValue(undefined)
  mocks.apiGetIdea.mockResolvedValue({ id: 'idea-1', title: 'Title', content: 'Body' })
  mocks.apiListGoals.mockResolvedValue([])
  mocks.apiListIdeas.mockResolvedValue([])
  mocks.apiListWorkspaces.mockResolvedValue([])
  mocks.apiUpdateGoal.mockResolvedValue(undefined)
  fetchMock.mockReset()
  fetchMock.mockImplementation(async () => okResponse())
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  clearEnv()
})

describe('telegram webhook URL validation', () => {
  it('rejects non-string, empty, malformed, and insecure URLs', () => {
    expect(tg.isValidTelegramWebhookUrl(null)).toBe(false)
    expect(tg.isValidTelegramWebhookUrl(undefined)).toBe(false)
    expect(tg.isValidTelegramWebhookUrl('')).toBe(false)
    expect(tg.isValidTelegramWebhookUrl(123 as any)).toBe(false)
    expect(tg.isValidTelegramWebhookUrl('not a url')).toBe(false)
    expect(tg.isValidTelegramWebhookUrl('http://kylrix.tech/api/telegram/webhook')).toBe(false)
    expect(tg.isValidTelegramWebhookUrl('https://user:pw@kylrix.tech/api/telegram/webhook')).toBe(false)
    expect(tg.isValidTelegramWebhookUrl('https://kylrix.tech:8443/api/telegram/webhook')).toBe(false)
    expect(tg.isValidTelegramWebhookUrl('https://kylrix.tech:443/api/telegram/webhook')).toBe(true)
    expect(tg.isValidTelegramWebhookUrl('https://kylrix.tech/api/telegram/webhook/')).toBe(true)
    expect(tg.isValidTelegramWebhookUrl('https://kylrix.tech/other')).toBe(false)
  })

  it('rejects local and private network hosts', () => {
    const blocked = [
      'https://localhost/api/telegram/webhook',
      'https://app.localhost/api/telegram/webhook',
      'https://bot.local/api/telegram/webhook',
      'https://bot.internal/api/telegram/webhook',
      'https://127.0.0.1/api/telegram/webhook',
      'https://10.1.2.3/api/telegram/webhook',
      'https://0.0.0.0/api/telegram/webhook',
      'https://172.16.1.1/api/telegram/webhook',
      'https://172.31.9.9/api/telegram/webhook',
      'https://192.168.1.4/api/telegram/webhook',
      'https://169.254.1.4/api/telegram/webhook',
      'https://[::1]/api/telegram/webhook',
      'https://[fe80::1]/api/telegram/webhook',
      'https://[fc00::1]/api/telegram/webhook',
      'https://[fd00::1]/api/telegram/webhook',
      'https://[::ffff:10.0.0.1]/api/telegram/webhook',
    ]
    for (const url of blocked) expect(tg.isValidTelegramWebhookUrl(url)).toBe(false)
    expect(tg.isValidTelegramWebhookUrl('https://172.32.1.1/api/telegram/webhook')).toBe(true)
    expect(tg.isValidTelegramWebhookUrl('https://8.8.8.8/api/telegram/webhook')).toBe(true)
    expect(tg.isValidTelegramWebhookUrl('https://[2001:db8::1]/api/telegram/webhook')).toBe(true)
  })
})

describe('telegram secret verification', () => {
  it('requires both tokens and compares digests in constant time', async () => {
    await expect(tg.verifyTelegramSecretToken(null, 'secret')).resolves.toBe(false)
    await expect(tg.verifyTelegramSecretToken('token', '')).resolves.toBe(false)
    await expect(tg.verifyTelegramSecretToken('same-token', 'same-token')).resolves.toBe(true)
    await expect(tg.verifyTelegramSecretToken('token-a', 'token-b')).resolves.toBe(false)
  })
})

describe('syncTelegramBot', () => {
  it('reports missing token', async () => {
    await expect(tg.syncTelegramBot()).resolves.toEqual({
      success: false,
      error: 'Telegram bot token is not configured',
    })
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('syncs commands and webhook with secret and env app url', async () => {
    process.env.TELEGRAM_BOT_TOKEN = 'token-1'
    process.env.TELEGRAM_BOT_USERNAME = 'CustomBot'
    process.env.NEXT_PUBLIC_APP_URL = 'https://app.kylrix.tech/'
    process.env.TELEGRAM_WEBHOOK_SECRET = 'hook-secret'
    fetchMock
      .mockResolvedValueOnce(okResponse({ ok: true, json: { ok: true } }))
      .mockResolvedValueOnce(okResponse({ ok: true, json: { ok: true } }))

    const result = await tg.syncTelegramBot('https://fallback.test')
    expect(result).toEqual({
      success: true,
      commandsSynced: true,
      webhook: { configured: true, url: 'https://app.kylrix.tech/api/telegram/webhook' },
    })
    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      'https://api.telegram.org/bottoken-1/setMyCommands',
      expect.objectContaining({ method: 'POST' }),
    )
    const webhookBody = JSON.parse(fetchMock.mock.calls[1][1].body)
    expect(webhookBody).toEqual({
      url: 'https://app.kylrix.tech/api/telegram/webhook',
      allowed_updates: ['message', 'callback_query'],
      drop_pending_updates: false,
      secret_token: 'hook-secret',
    })
  })

  it('uses APP_URL, non-production fallback, and no secret', async () => {
    process.env.TELEGRAM_BOT_TOKEN = 'token-2'
    process.env.APP_URL = 'https://db.kylrix.tech'
    fetchMock
      .mockResolvedValueOnce(okResponse({ json: { ok: true } }))
      .mockResolvedValueOnce(okResponse({ json: { ok: true } }))
    await tg.syncTelegramBot('https://ignored.test')
    expect(JSON.parse(fetchMock.mock.calls[1][1].body).url).toBe(
      'https://db.kylrix.tech/api/telegram/webhook',
    )

    fetchMock.mockClear()
    delete process.env.APP_URL
    fetchMock
      .mockResolvedValueOnce(okResponse({ json: { ok: true } }))
      .mockResolvedValueOnce(okResponse({ json: { ok: true } }))
    await tg.syncTelegramBot('https://fallback.test/')
    const noSecretBody = JSON.parse(fetchMock.mock.calls[1][1].body)
    expect(noSecretBody.url).toBe('https://fallback.test/api/telegram/webhook')
    expect('secret_token' in noSecretBody).toBe(false)
  })

  it('ignores fallback in production and leaves webhook unconfigured without url', async () => {
    process.env.TELEGRAM_BOT_TOKEN = 'token-3'
    process.env.NODE_ENV = 'production'
    fetchMock.mockResolvedValueOnce(okResponse({ json: { ok: true } }))
    const result = await tg.syncTelegramBot('https://fallback.test')
    expect(result.webhook).toEqual({ configured: false })
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('reports disallowed webhook urls', async () => {
    process.env.TELEGRAM_BOT_TOKEN = 'token-4'
    process.env.APP_URL = 'http://insecure.test'
    fetchMock.mockResolvedValueOnce(okResponse({ json: { ok: true } }))
    const result = await tg.syncTelegramBot()
    expect(result.webhook).toEqual({
      configured: false,
      error: 'Disallowed or insecure webhook URL',
    })
  })

  it('handles command sync failures and webhook response failures', async () => {
    const errorLog = vi.spyOn(console, 'error').mockImplementation(() => {})
    process.env.TELEGRAM_BOT_TOKEN = 'token-5'
    process.env.APP_URL = 'https://app.kylrix.tech'
    fetchMock
      .mockResolvedValueOnce(okResponse({ ok: true, jsonError: true }))
      .mockResolvedValueOnce(okResponse({ ok: true, json: { ok: false, description: 'bad url' } }))
    let result = await tg.syncTelegramBot()
    expect(result.commandsSynced).toBe(false)
    expect(result.webhook).toEqual({ configured: false, error: 'bad url' })

    fetchMock
      .mockResolvedValueOnce(okResponse({ json: { ok: false } }))
      .mockResolvedValueOnce(okResponse({ jsonError: true }))
    result = await tg.syncTelegramBot()
    expect(result.webhook).toEqual({ configured: false, error: 'Failed to set webhook' })

    fetchMock
      .mockRejectedValueOnce(new Error('commands down'))
      .mockRejectedValueOnce(new Error('webhook down'))
    result = await tg.syncTelegramBot()
    expect(result.success).toBe(false)
    expect(result.webhook).toEqual({ configured: false, error: 'webhook down' })

    fetchMock
      .mockRejectedValueOnce(new Error('commands down'))
      .mockRejectedValueOnce('not an error')
    result = await tg.syncTelegramBot()
    expect(result.webhook).toEqual({ configured: false, error: 'Failed' })
    expect(errorLog).toHaveBeenCalled()
    errorLog.mockRestore()
  })
})

describe('dispatchTelegramNotification', () => {
  it('returns false when token is missing or delivery is disabled', async () => {
    await expect(tg.dispatchTelegramNotification('user-1', 'hello')).resolves.toBe(false)

    process.env.TELEGRAM_BOT_API = 'bot-api-token'
    mocks.state.selectQueue.push([{ preferences: '{"telegram_notification_prefs":{"enabled":false}}' }])
    mocks.shouldDeliver.mockReturnValueOnce(false)
    await expect(
      tg.dispatchTelegramNotification('user-1', 'hello', {
        notificationType: 'invite',
        resourceType: null,
        resourceId: null,
      }),
    ).resolves.toBe(false)
    expect(mocks.resolveAction).toHaveBeenCalledWith({
      type: 'invite',
      title: undefined,
      resourceType: undefined,
    })
  })

  it('requires a verified connection with a chat id', async () => {
    process.env.TELEGRAM_BOT_TOKEN = 'token'
    mocks.state.selectQueue.push([], [])
    await expect(tg.dispatchTelegramNotification('user-1', 'hello')).resolves.toBe(false)

    mocks.state.selectQueue.push([], [{ isVerified: false, tgChatId: '123' }])
    await expect(tg.dispatchTelegramNotification('user-1', 'hello')).resolves.toBe(false)

    mocks.state.selectQueue.push([], [{ isVerified: true, tgChatId: null }])
    await expect(tg.dispatchTelegramNotification('user-1', 'hello')).resolves.toBe(false)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('sends notifications with relative, absolute, and no cta buttons', async () => {
    process.env.TELEGRAM_BOT_TOKEN = 'token'
    mocks.state.selectQueue.push(
      [{ preferences: '{"telegram_notification_prefs":{}}' }],
      [{ isVerified: true, tgChatId: 'chat-1' }],
    )
    await expect(
      tg.dispatchTelegramNotification('user-1', 'Body', {
        title: 'Title',
        ctaUrl: ' /idea/1 ',
        notificationType: 'standard',
        resourceType: 'idea',
        resourceId: 'idea-1',
      }),
    ).resolves.toBe(true)
    expect(mocks.appUrl).toHaveBeenCalledWith('/idea/1')
    let payload = JSON.parse(fetchMock.mock.calls[0][1].body)
    expect(payload.reply_markup.inline_keyboard[0][0]).toEqual({
      text: 'Open Kylrix',
      url: 'https://kylrix.test/idea/1',
    })

    fetchMock.mockClear()
    mocks.state.selectQueue.push(
      [{ preferences: null }],
      [{ isVerified: true, tgChatId: 'chat-1' }],
    )
    await tg.dispatchTelegramNotification('user-1', 'Body', {
      ctaUrl: 'https://example.test/x',
      ctaText: 'Open item',
    })
    payload = JSON.parse(fetchMock.mock.calls[0][1].body)
    expect(payload.reply_markup.inline_keyboard[0][0]).toEqual({
      text: 'Open item',
      url: 'https://example.test/x',
    })

    fetchMock.mockClear()
    mocks.state.selectQueue.push(
      [{ preferences: 'not json' }],
      [{ isVerified: true, tgChatId: 'chat-1' }],
    )
    await tg.dispatchTelegramNotification('user-1', 'Plain')
    payload = JSON.parse(fetchMock.mock.calls[0][1].body)
    expect(payload.reply_markup).toBeUndefined()
  })

  it('retries a failed send once and logs final failures', async () => {
    vi.useFakeTimers()
    process.env.TELEGRAM_BOT_TOKEN = 'token'
    mocks.state.selectQueue.push([], [{ isVerified: true, tgChatId: 'chat-1' }])
    fetchMock.mockRejectedValueOnce(new Error('network')).mockResolvedValueOnce(okResponse({ ok: true }))
    const pending = tg.dispatchTelegramNotification('user-1', 'Retry')
    await vi.advanceTimersByTimeAsync(1000)
    await expect(pending).resolves.toBe(true)
    expect(fetchMock).toHaveBeenCalledTimes(2)

    fetchMock.mockRejectedValueOnce(new Error('network')).mockRejectedValueOnce(new Error('still down'))
    const errorLog = vi.spyOn(console, 'error').mockImplementation(() => {})
    mocks.state.selectQueue.push([], [{ isVerified: true, tgChatId: 'chat-1' }])
    const failing = tg.dispatchTelegramNotification('user-1', 'Fail')
    await vi.advanceTimersByTimeAsync(1000)
    await expect(failing).resolves.toBe(false)
    expect(errorLog).toHaveBeenCalled()
    errorLog.mockRestore()
    vi.useRealTimers()
  })

  it('returns false when preference lookup throws', async () => {
    process.env.TELEGRAM_BOT_TOKEN = 'token'
    const errorLog = vi.spyOn(console, 'error').mockImplementation(() => {})
    mocks.state.selectQueue.push({ __reject: new Error('db down') })
    await expect(tg.dispatchTelegramNotification('user-1', 'Body')).resolves.toBe(false)
    expect(errorLog).toHaveBeenCalled()
    errorLog.mockRestore()
  })

  it('parses outer preference shapes defensively', async () => {
    process.env.TELEGRAM_BOT_TOKEN = 'token'
    mocks.state.selectQueue.push(
      [{ preferences: '"string"' }],
      [{ preferences: '[]' }],
      [{ preferences: '{"telegram_notification_prefs":{"custom":1}}' }],
    )
    await tg.dispatchTelegramNotification('user-1', 'One')
    await tg.dispatchTelegramNotification('user-1', 'Two')
    await tg.dispatchTelegramNotification('user-1', 'Three')
    expect(mocks.parsePrefs).toHaveBeenCalledWith(undefined)
    expect(mocks.parsePrefs).toHaveBeenCalledWith({ custom: 1 })
  })
})

describe('resolveTelegramUser', () => {
  it('resolves connected users and handles empty or failed lookups', async () => {
    mocks.state.selectQueue.push([{ id: 'user-1' }])
    await expect(tg.resolveTelegramUser('123')).resolves.toBe('user-1')

    mocks.state.selectQueue.push([])
    await expect(tg.resolveTelegramUser('123')).resolves.toBeNull()

    const errorLog = vi.spyOn(console, 'error').mockImplementation(() => {})
    mocks.state.selectQueue.push({ __reject: new Error('db down') })
    await expect(tg.resolveTelegramUser('123')).resolves.toBeNull()
    expect(errorLog).toHaveBeenCalled()
    errorLog.mockRestore()
  })
})

describe('telegram pairing', () => {
  it('rejects payloads without message or callback', async () => {
    await expect(tg.handleTelegramUpdate(null)).resolves.toMatchObject({ status: 400 })
    await expect(tg.handleTelegramUpdate({})).resolves.toMatchObject({ status: 400 })
    await expect(tg.handleTelegramUpdate({ message: {} })).resolves.toMatchObject({
      status: 400,
      error: 'Chat ID missing',
    })
  })

  it('reports missing connection, already verified, expired, mismatch, and valid pairing', async () => {
    fetchMock.mockResolvedValue(okResponse({ ok: true }))
    const chat = { id: 1001 }
    mocks.state.selectQueue.push([])
    await expect(
      tg.handleTelegramUpdate({
        message: { chat, text: '/start user-missing_123456' },
      }),
    ).resolves.toMatchObject({ status: 404 })

    mocks.state.selectQueue.push([{ id: 'u1', isVerified: true }])
    await expect(
      tg.handleTelegramUpdate({
        message: { chat, text: '/start user-ok_123456' },
      }),
    ).resolves.toMatchObject({ message: 'Already verified' })

    mocks.state.selectQueue.push([
      { id: 'u2', isVerified: false, pairCode: '111111', createdAt: new Date().toISOString() },
    ])
    await expect(
      tg.handleTelegramUpdate({
        message: { chat, text: '/start user-mismatch_222222', from: { username: 'neo' } },
      }),
    ).resolves.toMatchObject({ status: 400, error: 'Invalid pairing code' })

    mocks.state.selectQueue.push([
      {
        id: 'u3',
        isVerified: false,
        pairCode: '333333',
        createdAt: new Date(Date.now() - 10 * 60 * 1000).toISOString(),
      },
    ])
    await expect(
      tg.handleTelegramUpdate({
        message: { chat, text: '/start user-expired_333333' },
      }),
    ).resolves.toMatchObject({ status: 400, error: 'Invalid pairing code' })

    mocks.state.selectQueue.push([
      { id: 'u-null', isVerified: false, pairCode: null, createdAt: new Date().toISOString() },
    ])
    await expect(
      tg.handleTelegramUpdate({
        message: { chat, text: '/start u-null_123456' },
      }),
    ).resolves.toMatchObject({ status: 400, error: 'Invalid pairing code' })

    mocks.state.selectQueue.push([
      { id: 'u4', isVerified: false, pairCode: '444444', createdAt: undefined },
    ])
    await expect(
      tg.handleTelegramUpdate({
        message: { chat, text: '/start user-valid_444444', from: { username: 'trinity' } },
      }),
    ).resolves.toEqual({ success: true, message: 'Verification successful' })
    expect(mocks.state.updates.at(-1)?.set).toMatchObject({
      pairCode: null,
      tgChatId: String(chat.id),
      tgUsername: 'trinity',
      isVerified: true,
    })

    mocks.state.selectQueue.push([
      { id: 'u5', isVerified: false, pairCode: '555555', createdAt: null },
    ])
    await expect(
      tg.handleTelegramUpdate({
        message: { chat, text: '/start user-nouser_555555' },
      }),
    ).resolves.toEqual({ success: true, message: 'Verification successful' })
    expect(mocks.state.updates.at(-1)?.set.tgUsername).toBeNull()
  })

  it('throttles repeated pair attempts and resets after the window', async () => {
    let now = new Date('2026-01-01T00:00:00Z').getTime()
    const nowSpy = vi.spyOn(Date, 'now').mockImplementation(() => now)
    fetchMock.mockResolvedValue(okResponse({ ok: true }))
    const chat = { id: 2002 }
    for (let i = 0; i < 8; i += 1) {
      mocks.state.selectQueue.push([
        { id: 'u-throttle', isVerified: false, pairCode: '000000', createdAt: new Date(now).toISOString() },
      ])
      const result = await tg.handleTelegramUpdate({
        message: { chat, text: '/start u-throttle_111111' },
      })
      expect(result).toMatchObject({ status: 400 })
    }
    mocks.state.selectQueue.push([
      { id: 'u-throttle', isVerified: false, pairCode: '000000', createdAt: new Date(now).toISOString() },
    ])
    await expect(
      tg.handleTelegramUpdate({
        message: { chat, text: '/start u-throttle_111111' },
      }),
    ).resolves.toEqual({ success: true, message: 'Pairing throttled' })

    now += 11 * 60 * 1000
    mocks.state.selectQueue.push([
      { id: 'u-throttle', isVerified: false, pairCode: '000000', createdAt: new Date(now).toISOString() },
    ])
    await expect(
      tg.handleTelegramUpdate({
        message: { chat, text: '/start u-throttle_111111' },
      }),
    ).resolves.toMatchObject({ status: 400 })
    nowSpy.mockRestore()
  })

  it('sends pairing failure messages including response text failures', async () => {
    process.env.TELEGRAM_BOT_TOKEN = 'token'
    const errorLog = vi.spyOn(console, 'error').mockImplementation(() => {})
    fetchMock.mockResolvedValue(okResponse({ ok: false, text: 'bad' }))
    mocks.state.selectQueue.push([])
    await tg.handleTelegramUpdate({ message: { chat: { id: 3003 }, text: '/start u_123456' } })
    expect(errorLog).toHaveBeenCalled()

    fetchMock.mockResolvedValue(okResponse({ ok: false, textError: true }))
    mocks.state.selectQueue.push([])
    await tg.handleTelegramUpdate({ message: { chat: { id: 3004 }, text: '/start u_123456' } })
    expect(fetchMock).toHaveBeenCalled()
    errorLog.mockRestore()
  })

  it('welcomes unconnected users and handles unknown commands', async () => {
    mocks.state.selectQueue.push([])
    const res = await tg.handleTelegramUpdate({
      message: { chat: { id: 4004 }, text: 'hello' },
    })
    expect(res).toEqual({ success: true, message: 'User not connected' })

    mocks.state.selectQueue.push([{ id: 'u-welcome' }])
    await expect(
      tg.handleTelegramUpdate({ message: { chat: { id: 4005 }, text: '/unknown' } }),
    ).resolves.toEqual({ success: true })
  })

  it('handles call output failures and update-level exceptions', async () => {
    process.env.TELEGRAM_BOT_TOKEN = 'token'
    const errorLog = vi.spyOn(console, 'error').mockImplementation(() => {})
    mocks.state.selectQueue.push([{ id: 'u-err' }])
    fetchMock.mockRejectedValueOnce(new Error('fetch failed'))
    await expect(
      tg.handleTelegramUpdate({ message: { chat: { id: 5005 }, text: '/help' } }),
    ).resolves.toEqual({ success: true })
    expect(errorLog).toHaveBeenCalled()

    const throwingBody = {
      get message(): any {
        throw new Error('bad body')
      },
    }
    await expect(tg.handleTelegramUpdate(throwingBody as any)).resolves.toEqual({
      success: false,
      status: 500,
      error: 'bad body',
    })

    const nonErrorBody = {
      get message(): any {
        throw 'boom'
      },
    }
    await expect(tg.handleTelegramUpdate(nonErrorBody as any)).resolves.toEqual({
      success: false,
      status: 500,
      error: 'Server error',
    })
    errorLog.mockRestore()
  })
})

const userRow = (id = 'u-menu') => [{ id }]

const lastFetchPayload = () => JSON.parse(fetchMock.mock.calls.at(-1)![1].body as string)

const callbackUpdate = (data: any, chatId: any = 9001, messageId: any = 10) =>
  tg.handleTelegramUpdate({
    callback_query: {
      id: 'cb-1',
      data,
      message: { chat: { id: chatId }, message_id: messageId },
    },
  })

const setActive = async (chatId: number, id: string, name: string) => {
  mocks.state.selectQueue.push(userRow())
  mocks.apiListWorkspaces.mockResolvedValueOnce([{ id, name }])
  await tg.handleTelegramUpdate({ message: { chat: { id: chatId }, text: `/switch ${id}` } })
  expect(tg.getTelegramActiveWorkspace(chatId)).toEqual({ id, name })
}

describe('telegram menus', () => {
  it('tracks active workspace state and clears for personal or default targets', async () => {
    expect(tg.getTelegramActiveWorkspace(9901)).toBeNull()
    await setActive(9901, 'ws-1', 'Alpha')
    expect(tg.getTelegramActiveWorkspace(9901)).toEqual({ id: 'ws-1', name: 'Alpha' })

    mocks.state.selectQueue.push(userRow())
    await tg.handleTelegramUpdate({ message: { chat: { id: 9901 }, text: '/switch personal' } })
    expect(tg.getTelegramActiveWorkspace(9901)).toBeNull()

    await setActive(9902, 'ws-2', 'Beta')
    mocks.state.selectQueue.push(userRow())
    await callbackUpdate('switch_ws:personal', 9902)
    expect(tg.getTelegramActiveWorkspace(9902)).toBeNull()
  })

  it('renders ideas menus with empty, populated, active, fallback, and error branches', async () => {
    process.env.TELEGRAM_BOT_TOKEN = 'token'

    mocks.state.selectQueue.push(userRow())
    mocks.apiListIdeas.mockResolvedValueOnce([])
    await callbackUpdate('menu_notes', 7101)
    expect(lastFetchPayload().text).toContain('No ideas found')

    await setActive(7102, 'ws-1', 'Alpha <&>')
    mocks.state.selectQueue.push(userRow())
    mocks.apiListIdeas.mockResolvedValueOnce([
      { id: 'i1', title: '', content: '' },
      { id: 'i2', title: 'Second <idea>', content: 'line one\nline two' },
      { id: 'i3', title: 'Third', content: 'body' },
      { id: 'i4', title: 'Fourth', content: 'body' },
    ])
    await callbackUpdate('menu_notes', 7102)
    let payload = lastFetchPayload()
    expect(payload.text).toContain('Alpha &lt;&amp;&gt;')
    expect(payload.text).toContain('Untitled Idea')
    expect(payload.text).toContain('Empty body')
    expect(payload.text).toContain('line one line two')
    expect(JSON.stringify(payload.reply_markup)).toContain('read_note:i1')

    mocks.state.selectQueue.push(userRow())
    mocks.apiListIdeas.mockRejectedValueOnce(new Error('list down'))
    await callbackUpdate('menu_notes', 7103)
    expect(lastFetchPayload().text).toContain('No ideas found')

    mocks.state.selectQueue.push(userRow())
    mocks.apiListIdeas.mockImplementationOnce(() => {
      throw new Error('sync failure <x>')
    })
    await callbackUpdate('menu_notes', 7104)
    expect(lastFetchPayload().text).toContain('sync failure &lt;x&gt;')

    mocks.state.selectQueue.push(userRow())
    mocks.apiListIdeas.mockImplementationOnce(() => {
      throw 'not-error'
    })
    await callbackUpdate('menu_notes', 7105)
    expect(lastFetchPayload().text).toContain('Error loading ideas: ')
  })

  it('renders goal menus with statuses, active label, fallbacks, and errors', async () => {
    process.env.TELEGRAM_BOT_TOKEN = 'token'

    mocks.state.selectQueue.push(userRow())
    mocks.apiListGoals.mockResolvedValueOnce([])
    await callbackUpdate('menu_goals', 7201)
    expect(lastFetchPayload().text).toContain('No goals found')

    await setActive(7202, 'ws-2', 'Work & Play')
    mocks.state.selectQueue.push(userRow())
    mocks.apiListGoals.mockResolvedValueOnce([
      { id: 'g1', title: 'Done goal', status: 'done' },
      { id: 'g2', title: 'Open goal', status: 'todo' },
    ])
    await callbackUpdate('menu_goals', 7202)
    let payload = lastFetchPayload()
    expect(payload.text).toContain('Work &amp; Play')
    expect(payload.text).toContain('✅')
    expect(payload.text).toContain('⏳')
    expect(JSON.stringify(payload.reply_markup)).toContain('Complete #2')
    expect(JSON.stringify(payload.reply_markup)).toContain('menu_goals')

    mocks.state.selectQueue.push(userRow())
    mocks.apiListGoals.mockRejectedValueOnce(new Error('goals down'))
    await callbackUpdate('menu_goals', 7203)
    expect(lastFetchPayload().text).toContain('No goals found')

    mocks.state.selectQueue.push(userRow())
    mocks.apiListGoals.mockImplementationOnce(() => {
      throw new Error('goal sync')
    })
    await callbackUpdate('menu_goals', 7204)
    expect(lastFetchPayload().text).toContain('goal sync')

    mocks.state.selectQueue.push(userRow())
    mocks.apiListGoals.mockImplementationOnce(() => {
      throw 42
    })
    await callbackUpdate('menu_goals', 7205)
    expect(lastFetchPayload().text).toContain('Error loading goals: ')
  })

  it('renders workspace menus with empty, active current, and failure states', async () => {
    process.env.TELEGRAM_BOT_TOKEN = 'token'

    mocks.state.selectQueue.push(userRow())
    mocks.apiListWorkspaces.mockResolvedValueOnce([])
    await callbackUpdate('menu_workspaces', 7301)
    expect(lastFetchPayload().text).toContain('Personal Workspace')

    await setActive(7302, 'ws-1', 'Alpha')
    mocks.state.selectQueue.push(userRow())
    mocks.apiListWorkspaces.mockResolvedValueOnce([
      { id: 'ws-1', name: 'Alpha' },
      { id: 'ws-2', name: 'Beta' },
    ])
    await callbackUpdate('menu_workspaces', 7302)
    let payload = lastFetchPayload()
    expect(payload.text).toContain('Active target: 🟢 <b>Alpha</b>')
    expect(payload.text).toContain('1. 🟢 <b>Alpha</b>')
    expect(payload.text).toContain('2. 📁 <b>Beta</b>')
    expect(JSON.stringify(payload.reply_markup)).toContain('switch_ws:ws-2')
    expect(JSON.stringify(payload.reply_markup)).toContain('👤 Personal Workspace')

    mocks.state.selectQueue.push(userRow())
    mocks.apiListWorkspaces.mockRejectedValueOnce(new Error('workspaces down'))
    await callbackUpdate('menu_workspaces', 7303)
    expect(lastFetchPayload().text).toContain('No shared workspaces yet')

    mocks.state.selectQueue.push(userRow())
    mocks.apiListWorkspaces.mockImplementationOnce(() => {
      throw new Error('ws sync')
    })
    await callbackUpdate('menu_workspaces', 7304)
    expect(lastFetchPayload().text).toContain('ws sync')

    mocks.state.selectQueue.push(userRow())
    mocks.apiListWorkspaces.mockImplementationOnce(() => {
      throw null
    })
    await callbackUpdate('menu_workspaces', 7305)
    expect(lastFetchPayload().text).toContain('Error loading workspaces: ')
  })

  it('renders settings menus for billing tiers, active workspace, and errors', async () => {
    process.env.TELEGRAM_BOT_TOKEN = 'token'

    await setActive(7401, 'ws-1', 'Alpha')
    mocks.state.selectQueue.push(userRow())
    mocks.apiBillingStatus.mockResolvedValueOnce({ tier: 'TEAMS' })
    await callbackUpdate('menu_settings', 7401)
    let payload = lastFetchPayload()
    expect(payload.text).toContain('TEAMS')
    expect(payload.text).toContain('Active Workspace:</b> Alpha')

    mocks.state.selectQueue.push(userRow())
    mocks.apiBillingStatus.mockRejectedValueOnce(new Error('billing down'))
    await callbackUpdate('menu_settings', 7402)
    payload = lastFetchPayload()
    expect(payload.text).toContain('FREE')
    expect(payload.text).toContain('Active Workspace:</b> Personal')

    mocks.state.selectQueue.push(userRow())
    mocks.apiBillingStatus.mockImplementationOnce(() => {
      throw new Error('billing sync')
    })
    await callbackUpdate('menu_settings', 7403)
    expect(lastFetchPayload().text).toContain('billing sync')

    mocks.state.selectQueue.push(userRow())
    mocks.apiBillingStatus.mockImplementationOnce(() => {
      throw 'billing string'
    })
    await callbackUpdate('menu_settings', 7404)
    expect(lastFetchPayload().text).toContain('Error loading settings: ')
  })
})

describe('telegram callback queries', () => {
  it('answers callbacks without chat ids and handles missing data', async () => {
    process.env.TELEGRAM_BOT_TOKEN = 'token'
    await tg.handleTelegramUpdate({
      callback_query: { id: 'cb-nochat' },
    })
    await expect(tg.handleTelegramUpdate({
      callback_query: { id: 'cb-nochat-2', data: '   ', message: { chat: {} } },
    })).resolves.toEqual({ success: true })
    const first = JSON.parse(fetchMock.mock.calls[0][1].body)
    expect(first).toEqual({ callback_query_id: 'cb-nochat' })
  })

  it('informs unconnected users on callbacks', async () => {
    process.env.TELEGRAM_BOT_TOKEN = 'token'
    mocks.state.selectQueue.push([])
    await callbackUpdate('menu_main', 7501)
    const payload = lastFetchPayload()
    expect(payload.text).toContain('Account Not Connected')
  })

  it('handles main menu with edit fallback and refresh', async () => {
    process.env.TELEGRAM_BOT_TOKEN = 'token'
    mocks.state.selectQueue.push(userRow())
    fetchMock.mockResolvedValue(okResponse({ ok: true }))
    await callbackUpdate('menu_main', 7502, 99)
    expect(fetchMock.mock.calls.at(-1)![0]).toContain('/editMessageText')

    mocks.state.selectQueue.push(userRow())
    await callbackUpdate('menu_main', 7503, null)
    expect(fetchMock.mock.calls.at(-1)![0]).toContain('/sendMessage')

    mocks.state.selectQueue.push(userRow())
    fetchMock.mockResolvedValue(okResponse({ ok: false }))
    const errorLog = vi.spyOn(console, 'error').mockImplementation(() => {})
    await callbackUpdate('menu_main', 7504, 12)
    expect(fetchMock.mock.calls.at(-1)![0]).toContain('/sendMessage')
    errorLog.mockRestore()
  })

  it('switches workspaces via callback and reports success or failure', async () => {
    process.env.TELEGRAM_BOT_TOKEN = 'token'
    mocks.state.selectQueue.push(userRow())
    mocks.apiListWorkspaces.mockResolvedValue([{ id: 'ws-9', name: 'Gamma' }])
    await callbackUpdate('switch_ws:ws-9', 7601)
    expect(tg.getTelegramActiveWorkspace(7601)).toEqual({ id: 'ws-9', name: 'Gamma' })
    expect(lastFetchPayload().text).toContain('Gamma')

    mocks.state.selectQueue.push(userRow())
    await callbackUpdate('switch_ws:missing', 7602)
    const payloads = fetchMock.mock.calls.map((call) => JSON.parse(call[1].body))
    expect(payloads.some((p) => p.text === 'Switch failed: Workspace not found')).toBe(true)

    mocks.state.selectQueue.push(userRow())
    mocks.apiListWorkspaces.mockRejectedValueOnce('not error')
    await callbackUpdate('switch_ws:ws-9', 7603)
    const again = fetchMock.mock.calls.map((call) => JSON.parse(call[1].body))
    expect(again.some((p) => p.text === 'Switch failed: Workspace not found')).toBe(true)
  })

  it('sends hint messages for search and create callbacks', async () => {
    process.env.TELEGRAM_BOT_TOKEN = 'token'
    for (const data of ['search_hint', 'notes_new_hint', 'goals_new_hint']) {
      mocks.state.selectQueue.push(userRow())
      await callbackUpdate(data, 7701)
    }
    const texts = fetchMock.mock.calls.map((call) => JSON.parse(call[1].body).text)
    expect(texts.some((t) => t?.includes('Search'))).toBe(true)
    expect(texts.some((t) => t?.includes('Create Idea'))).toBe(true)
    expect(texts.some((t) => t?.includes('Create Goal'))).toBe(true)
  })

  it('reads and deletes ideas from callbacks with success and error branches', async () => {
    process.env.TELEGRAM_BOT_TOKEN = 'token'
    mocks.state.selectQueue.push(userRow())
    mocks.apiGetIdea.mockResolvedValueOnce({ id: 'idea-1', title: 'Read <me>', content: 'Body' })
    await callbackUpdate('read_note:idea-1', 7801, 11)
    expect(lastFetchPayload().text).toContain('Read &lt;me&gt;')

    mocks.state.selectQueue.push(userRow())
    mocks.apiGetIdea.mockResolvedValueOnce({ id: 'idea-2', title: 'Empty', content: '' })
    await callbackUpdate('read_note:idea-2', 7802, 11)
    expect(lastFetchPayload().text).toContain('(Empty content)')

    for (const failure of [new Error('read failed'), 'read string']) {
      mocks.state.selectQueue.push(userRow())
      mocks.apiGetIdea.mockRejectedValueOnce(failure)
      await callbackUpdate('read_note:idea-3', 7803)
    }
    let payloads = fetchMock.mock.calls.map((call) => JSON.parse(call[1].body))
    expect(payloads.some((p) => p.text?.includes('read failed'))).toBe(true)
    expect(payloads.some((p) => p.text?.includes('Could not read idea: '))).toBe(true)

    mocks.state.selectQueue.push(userRow())
    await callbackUpdate('del_note:idea-1', 7804)
    expect(mocks.apiDeleteIdea).toHaveBeenCalledWith('u-menu', 'idea-1')

    for (const failure of [new Error('delete failed'), 'delete string']) {
      mocks.state.selectQueue.push(userRow())
      mocks.apiDeleteIdea.mockRejectedValueOnce(failure)
      await callbackUpdate('del_note:idea-2', 7805)
    }
    payloads = fetchMock.mock.calls.map((call) => JSON.parse(call[1].body))
    expect(payloads.some((p) => p.text?.includes('delete failed'))).toBe(true)
    expect(payloads.some((p) => p.text?.includes('Delete failed: '))).toBe(true)
  })

  it('completes and deletes goals from callbacks with error branches', async () => {
    process.env.TELEGRAM_BOT_TOKEN = 'token'
    mocks.state.selectQueue.push(userRow())
    await callbackUpdate('done_goal:goal-1', 7901)
    expect(mocks.apiUpdateGoal).toHaveBeenCalledWith('u-menu', 'goal-1', { status: 'done' })

    for (const failure of [new Error('update failed'), 'update string']) {
      mocks.state.selectQueue.push(userRow())
      mocks.apiUpdateGoal.mockRejectedValueOnce(failure)
      await callbackUpdate('done_goal:goal-2', 7902)
    }
    let payloads = fetchMock.mock.calls.map((call) => JSON.parse(call[1].body))
    expect(payloads.some((p) => p.text?.includes('update failed'))).toBe(true)
    expect(payloads.some((p) => p.text?.includes('Update failed: '))).toBe(true)

    mocks.state.selectQueue.push(userRow())
    await callbackUpdate('del_goal:goal-1', 7903)
    expect(mocks.apiDeleteGoal).toHaveBeenCalledWith('u-menu', 'goal-1')

    for (const failure of [new Error('goal delete failed'), null]) {
      mocks.state.selectQueue.push(userRow())
      mocks.apiDeleteGoal.mockRejectedValueOnce(failure)
      await callbackUpdate('del_goal:goal-2', 7904)
    }
    payloads = fetchMock.mock.calls.map((call) => JSON.parse(call[1].body))
    expect(payloads.some((p) => p.text?.includes('goal delete failed'))).toBe(true)
    expect(payloads.some((p) => p.text?.includes('Delete failed: '))).toBe(true)
  })

  it('ignores unknown callback data', async () => {
    process.env.TELEGRAM_BOT_TOKEN = 'token'
    mocks.state.selectQueue.push(userRow())
    await expect(callbackUpdate('something_else', 7999)).resolves.toEqual({ success: true })
  })
})

const messageUpdate = (text: string | undefined, chatId: number, extra: Record<string, unknown> = {}) =>
  tg.handleTelegramUpdate({ message: { chat: { id: chatId }, text, ...extra } })

describe('telegram message commands', () => {
  it('opens menus from text commands', async () => {
    process.env.TELEGRAM_BOT_TOKEN = 'token'
    for (const text of ['💡 ideas', '🎯 goals', '📂 workspaces', '⚙️ settings']) {
      mocks.state.selectQueue.push(userRow())
      await messageUpdate(text, 8101 + ['💡 ideas', '🎯 goals', '📂 workspaces', '⚙️ settings'].indexOf(text))
    }
    const texts = fetchMock.mock.calls.map((call) => JSON.parse(call[1].body).text)
    expect(texts.some((t) => t?.includes('Ideas'))).toBe(true)
    expect(texts.some((t) => t?.includes('Goals'))).toBe(true)
    expect(texts.some((t) => t?.includes('Workspaces'))).toBe(true)
    expect(texts.some((t) => t?.includes('Account Settings'))).toBe(true)
  })

  it('switches workspaces by command variants and query matching', async () => {
    process.env.TELEGRAM_BOT_TOKEN = 'token'
    const workspaces = [
      { id: 'ws-a', name: 'Alpha Team' },
      { id: 'ws-b', name: 'Beta' },
    ]
    const switchWith = async (chatId: number, text: string) => {
      mocks.state.selectQueue.push(userRow())
      mocks.apiListWorkspaces.mockResolvedValue(workspaces)
      await messageUpdate(text, chatId)
    }
    await switchWith(8201, '/switch ws-a')
    expect(tg.getTelegramActiveWorkspace(8201)).toEqual(workspaces[0])
    await switchWith(8202, '/workspace switch Alpha Team')
    expect(tg.getTelegramActiveWorkspace(8202)).toEqual(workspaces[0])
    await switchWith(8203, '/ws switch team')
    expect(tg.getTelegramActiveWorkspace(8203)).toEqual(workspaces[0])
    await switchWith(8204, '/ws Beta')
    expect(tg.getTelegramActiveWorkspace(8204)).toEqual(workspaces[1])

    await switchWith(8205, '/switch default')
    expect(tg.getTelegramActiveWorkspace(8205)).toBeNull()
    await switchWith(8206, '/switch personal')
    expect(tg.getTelegramActiveWorkspace(8206)).toBeNull()

    mocks.state.selectQueue.push(userRow())
    mocks.apiListWorkspaces.mockResolvedValueOnce(workspaces)
    await messageUpdate('/switch missing', 8207)
    expect(lastFetchPayload().text).toContain('not found')

    for (const failure of [new Error('switch boom'), 'switch string']) {
      mocks.state.selectQueue.push(userRow())
      mocks.apiListWorkspaces.mockRejectedValueOnce(failure)
      await messageUpdate('/switch Beta', 8208)
    }
    const texts = fetchMock.mock.calls.map((call) => JSON.parse(call[1].body).text)
    expect(texts.some((t) => t?.includes('Switch failed: switch boom'))).toBe(true)
    expect(texts.some((t) => t?.includes('Switch failed: '))).toBe(true)
  })

  it('handles quick capture hints, help menu, and search hint commands', async () => {
    process.env.TELEGRAM_BOT_TOKEN = 'token'
    await setActive(8301, 'ws-1', 'Alpha')

    mocks.state.selectQueue.push(userRow())
    await messageUpdate('⚡ quick capture', 8301)
    expect(lastFetchPayload().text).toContain('Alpha')

    mocks.state.selectQueue.push(userRow())
    await messageUpdate('⚡ quick capture', 8302)
    expect(lastFetchPayload().text).not.toContain('(📁')

    for (const command of ['❓ help', '🔍 search', '/search']) {
      mocks.state.selectQueue.push(userRow())
      await messageUpdate(command, 8303)
    }
    const texts = fetchMock.mock.calls.map((call) => JSON.parse(call[1].body).text)
    expect(texts.some((t) => t?.includes('Dashboard'))).toBe(true)
    expect(texts.some((t) => t?.includes('Search'))).toBe(true)
  })

  it('searches ideas and goals with matches, misses, empty results, and failures', async () => {
    process.env.TELEGRAM_BOT_TOKEN = 'token'

    mocks.state.selectQueue.push(userRow())
    mocks.apiListIdeas.mockResolvedValueOnce([])
    mocks.apiListGoals.mockResolvedValueOnce([])
    await messageUpdate('/search needle', 8401)
    expect(lastFetchPayload().text).toContain('No items matching')

    mocks.state.selectQueue.push(userRow())
    mocks.apiListIdeas.mockResolvedValueOnce([
      { id: 'i1', title: '', content: 'Needle in body' },
      { id: 'i2', title: 'Needle title', content: 'none' },
    ])
    mocks.apiListGoals.mockResolvedValueOnce([
      { id: 'g1', title: 'Needle done', description: 'd', status: 'done' },
      { id: 'g2', title: 'Other', description: 'needle desc', status: 'todo' },
    ])
    await messageUpdate('/search needle', 8402)
    let payload = lastFetchPayload()
    expect(payload.text).toContain('Untitled')
    expect(payload.text).toContain('Needle done')
    expect(payload.text).toContain('✅')
    expect(payload.text).toContain('⏳')
    expect(JSON.stringify(payload.reply_markup)).toContain('read_note:i1')
    expect(JSON.stringify(payload.reply_markup)).toContain('done_goal:g2')

    mocks.state.selectQueue.push(userRow())
    mocks.apiListIdeas.mockResolvedValueOnce([
      { id: 'i1', title: 'Needle', content: 'x' },
      { id: 'i2', title: '', content: 'needle' },
      { id: 'i3', title: 'Needle 3', content: 'x' },
    ])
    mocks.apiListGoals.mockResolvedValueOnce([{ id: 'g1', title: 'None', description: 'x', status: 'todo' }])
    await messageUpdate('/search needle', 8403)
    payload = lastFetchPayload()
    expect(JSON.stringify(payload.reply_markup)).toContain('read_note:i2')
    expect(JSON.stringify(payload.reply_markup)).toContain('Idea')

    mocks.state.selectQueue.push(userRow())
    mocks.apiListIdeas.mockResolvedValueOnce([])
    mocks.apiListGoals.mockResolvedValueOnce([
      { id: 'g1', title: 'Needle goal', description: 'x', status: 'todo' },
    ])
    await messageUpdate('/search needle', 8406)
    payload = lastFetchPayload()
    expect(payload.text).toContain('Goals:')
    expect(payload.text).not.toContain('Ideas:')

    mocks.state.selectQueue.push(userRow())
    mocks.apiListIdeas.mockRejectedValueOnce(new Error('ideas search down'))
    mocks.apiListGoals.mockRejectedValueOnce(new Error('goals search down'))
    await messageUpdate('/search needle', 8404)
    expect(lastFetchPayload().text).toContain('No items matching')

    for (const failure of [new Error('search sync'), 'search string']) {
      mocks.state.selectQueue.push(userRow())
      mocks.apiListIdeas.mockImplementationOnce(() => {
        throw failure
      })
      await messageUpdate('/search needle', 8405)
    }
    const texts = fetchMock.mock.calls.map((call) => JSON.parse(call[1].body).text)
    expect(texts.some((t) => t?.includes('Search error: search sync'))).toBe(true)
    expect(texts.some((t) => t?.includes('Search error: '))).toBe(true)
  })

  it('creates ideas from slash commands with title/content separation and failures', async () => {
    process.env.TELEGRAM_BOT_TOKEN = 'token'
    await setActive(8501, 'ws-1', 'Alpha')

    mocks.state.selectQueue.push(userRow())
    mocks.apiCreateIdea.mockResolvedValueOnce({ id: 'idea-1' })
    await messageUpdate('/idea Title | Body | More', 8501)
    expect(mocks.apiCreateIdea).toHaveBeenCalledWith('u-menu', {
      title: 'Title',
      content: 'Body | More',
      workspaceId: 'ws-1',
    })
    let payload = lastFetchPayload()
    expect(payload.text).toContain('Alpha')
    expect(payload.text).toContain('Body | More')

    mocks.state.selectQueue.push(userRow())
    mocks.apiCreateIdea.mockResolvedValueOnce({ id: 'idea-2' })
    await messageUpdate('/note | Only body', 8502)
    expect(mocks.apiCreateIdea).toHaveBeenLastCalledWith('u-menu', {
      title: 'Quick Idea',
      content: 'Only body',
    })

    mocks.state.selectQueue.push(userRow())
    mocks.apiCreateIdea.mockResolvedValueOnce({ id: 'idea-3' })
    await messageUpdate('/idea Just title', 8503)
    expect(mocks.apiCreateIdea).toHaveBeenLastCalledWith('u-menu', {
      title: 'Just title',
      content: '',
    })
    payload = lastFetchPayload()
    expect(payload.text).not.toContain('<b>Body:</b>')

    for (const failure of [new Error('idea failed'), 'idea string']) {
      mocks.state.selectQueue.push(userRow())
      mocks.apiCreateIdea.mockRejectedValueOnce(failure)
      await messageUpdate('/idea Fail', 8504)
    }
    const texts = fetchMock.mock.calls.map((call) => JSON.parse(call[1].body).text)
    expect(texts.some((t) => t?.includes('Failed to create idea: idea failed'))).toBe(true)
    expect(texts.some((t) => t?.includes('Failed to create idea: '))).toBe(true)
  })

  it('creates goals from slash commands with active workspace and failures', async () => {
    process.env.TELEGRAM_BOT_TOKEN = 'token'
    await setActive(8601, 'ws-1', 'Alpha')

    mocks.state.selectQueue.push(userRow())
    mocks.apiCreateGoal.mockResolvedValueOnce({ id: 'goal-1' })
    await messageUpdate('/goal Launch it', 8601)
    expect(mocks.apiCreateGoal).toHaveBeenCalledWith('u-menu', {
      title: 'Launch it',
      workspaceId: 'ws-1',
    })
    expect(lastFetchPayload().text).toContain('Alpha')

    mocks.state.selectQueue.push(userRow())
    mocks.apiCreateGoal.mockResolvedValueOnce({ id: 'goal-2' })
    await messageUpdate('/task Finish it', 8602)
    expect(mocks.apiCreateGoal).toHaveBeenLastCalledWith('u-menu', { title: 'Finish it' })

    for (const failure of [new Error('goal failed'), 'goal string']) {
      mocks.state.selectQueue.push(userRow())
      mocks.apiCreateGoal.mockRejectedValueOnce(failure)
      await messageUpdate('/goal Fail', 8603)
    }
    const texts = fetchMock.mock.calls.map((call) => JSON.parse(call[1].body).text)
    expect(texts.some((t) => t?.includes('Failed to create goal: goal failed'))).toBe(true)
    expect(texts.some((t) => t?.includes('Failed to create goal: '))).toBe(true)
  })

  it('runs agent commands with providers, created items, usage, and failures', async () => {
    process.env.TELEGRAM_BOT_TOKEN = 'token'

    mocks.state.selectQueue.push(userRow())
    await messageUpdate('/agent', 8701)
    expect(lastFetchPayload().text).toContain('Usage:')

    await setActive(8702, 'ws-1', 'Alpha')
    mocks.state.selectQueue.push(userRow())
    mocks.runAgentTask.mockResolvedValueOnce({
      output: 'Result output',
      provider: 'workers-ai',
      createdItems: { ideaId: 'idea-9' },
    })
    await messageUpdate('/agent Build something', 8702)
    let payload = lastFetchPayload()
    expect(payload.text).toContain('Cloudflare Workers AI')
    expect(payload.text).toContain('idea-9')
    expect(payload.text).toContain('Alpha')

    mocks.state.selectQueue.push(userRow())
    mocks.runAgentTask.mockResolvedValueOnce({ output: 'Other output', provider: 'openai' })
    await messageUpdate('/run Other thing', 8703)
    payload = lastFetchPayload()
    expect(payload.text).toContain('openai')
    expect(payload.text).not.toContain('idea: ')
    expect(mocks.runAgentTask).toHaveBeenLastCalledWith({
      userId: 'u-menu',
      prompt: 'Other thing',
      workspaceId: undefined,
      workspaceName: undefined,
    })

    for (const failure of [new Error('agent failed'), 'agent string']) {
      mocks.state.selectQueue.push(userRow())
      mocks.runAgentTask.mockRejectedValueOnce(failure)
      await messageUpdate('/ask Fail', 8704)
    }
    const texts = fetchMock.mock.calls.map((call) => JSON.parse(call[1].body).text)
    expect(texts.some((t) => t?.includes('Agent run failed: agent failed'))).toBe(true)
    expect(texts.some((t) => t?.includes('Agent run failed: '))).toBe(true)
  })

  it('quick-captures free text with active workspace, truncation, empty title fallback, and failures', async () => {
    process.env.TELEGRAM_BOT_TOKEN = 'token'
    await setActive(8801, 'ws-1', 'Alpha')

    const longText = `First line\n${'x'.repeat(120)}`
    mocks.state.selectQueue.push(userRow())
    mocks.apiCreateIdea.mockResolvedValueOnce({ id: 'idea-long' })
    await messageUpdate(longText, 8801)
    expect(mocks.apiCreateIdea).toHaveBeenLastCalledWith('u-menu', {
      title: 'First line',
      content: longText,
      workspaceId: 'ws-1',
    })
    let payload = lastFetchPayload()
    expect(payload.text).toContain('...')
    expect(payload.text).toContain('Alpha')

    mocks.state.selectQueue.push(userRow())
    mocks.apiCreateIdea.mockResolvedValueOnce({ id: 'idea-empty' })
    await messageUpdate(undefined, 8802)
    expect(mocks.apiCreateIdea).toHaveBeenLastCalledWith('u-menu', {
      title: 'Quick Thought',
      content: '',
    })
    payload = lastFetchPayload()
    expect(payload.text).not.toContain('...')

    for (const failure of [new Error('capture failed'), 'capture string']) {
      mocks.state.selectQueue.push(userRow())
      mocks.apiCreateIdea.mockRejectedValueOnce(failure)
      await messageUpdate('Hello', 8803)
    }
    const texts = fetchMock.mock.calls.map((call) => JSON.parse(call[1].body).text)
    expect(texts.some((t) => t?.includes('Quick capture failed: capture failed'))).toBe(true)
    expect(texts.some((t) => t?.includes('Quick capture failed: '))).toBe(true)
  })
})

describe('telegram server functions', () => {
  it('returns status for signed-out and signed-in users with and without connection rows', async () => {
    mocks.authGetSession.mockResolvedValue(null)
    await expect(tg.getTelegramStatus()).resolves.toEqual({
      signedIn: false,
      configured: false,
      isVerified: false,
      tgUsername: null,
      pairCode: null,
      deepLink: null,
      createdAt: null,
    })
    expect(mocks.getRequestHeaders).toHaveBeenCalled()

    process.env.TELEGRAM_BOT_TOKEN = 'token'
    await expect(tg.getTelegramStatus()).resolves.toMatchObject({ configured: true })

    mocks.authGetSession.mockResolvedValue({ user: { id: 'user-1' } })
    mocks.state.selectQueue.push([])
    await expect(tg.getTelegramStatus()).resolves.toEqual({
      signedIn: true,
      configured: true,
      isVerified: false,
      tgUsername: null,
      pairCode: null,
      deepLink: null,
      createdAt: null,
    })

    process.env.TELEGRAM_BOT_USERNAME = 'MyBot'
    mocks.state.selectQueue.push([
      {
        isVerified: true,
        tgUsername: 'neo',
        pairCode: '123456',
        createdAt: '2026-01-01T00:00:00.000Z',
      },
    ])
    await expect(tg.getTelegramStatus()).resolves.toEqual({
      signedIn: true,
      configured: true,
      isVerified: true,
      tgUsername: 'neo',
      pairCode: '123456',
      deepLink: 'https://t.me/MyBot?start=user-1_123456',
      createdAt: '2026-01-01T00:00:00.000Z',
    })
  })

  it('validates initialize input and rejects signed-out requests', async () => {
    mocks.authGetSession.mockResolvedValue(null)
    const inputs: any[] = [undefined, ['x'], 'string', { force: true }, {}]
    for (const input of inputs) {
      await expect((tg.initializeTelegramConnection as any)({ data: input })).resolves.toEqual({
        ok: false,
        error: 'Sign in first.',
      })
    }
    expect(mocks.state.inserts).toHaveLength(0)
  })

  it('returns existing verified connections and reuses fresh pair codes', async () => {
    process.env.TELEGRAM_BOT_USERNAME = 'CustomBot'
    mocks.authGetSession.mockResolvedValue({ user: { id: 'user-1' } })

    mocks.state.selectQueue.push([
      { isVerified: true, tgUsername: 'neo', createdAt: '2026-01-01T00:00:00.000Z' },
    ])
    await expect((tg.initializeTelegramConnection as any)({ data: {} })).resolves.toEqual({
      ok: true,
      pairCode: '',
      deepLink: 'https://t.me/CustomBot',
      isVerified: true,
      tgUsername: 'neo',
      createdAt: '2026-01-01T00:00:00.000Z',
    })

    const createdAt = new Date().toISOString()
    mocks.state.selectQueue.push([{ isVerified: false, pairCode: '654321', createdAt }])
    await expect((tg.initializeTelegramConnection as any)({ data: {} })).resolves.toEqual({
      ok: true,
      pairCode: '654321',
      deepLink: 'https://t.me/CustomBot?start=user-1_654321',
      isVerified: false,
      tgUsername: null,
      createdAt,
    })
    expect(mocks.state.inserts).toHaveLength(0)
  })

  it('generates fresh pair codes for missing, stale, forced, or malformed records', async () => {
    mocks.authGetSession.mockResolvedValue({ user: { id: 'user-1' } })
    const cases: any[] = [
      [],
      [{ isVerified: false, pairCode: null, createdAt: new Date().toISOString() }],
      [{ isVerified: false, pairCode: '123456', createdAt: null }],
      [{ isVerified: false, pairCode: '123456', createdAt: 'invalid-date' }],
      [{ isVerified: false, pairCode: '123456', createdAt: new Date(Date.now() - 10 * 60 * 1000).toISOString() }],
    ]
    for (const rows of cases) {
      process.env.TELEGRAM_BOT_USERNAME = undefined as any
      delete process.env.TELEGRAM_BOT_USERNAME
      mocks.state.selectQueue.push(rows)
      const result = (await (tg.initializeTelegramConnection as any)({ data: {} })) as any
      expect(result.ok).toBe(true)
      expect(result.pairCode).toMatch(/^\d{6}$/)
      expect(result.isVerified).toBe(false)
      expect(result.deepLink).toBe(`https://t.me/KylrixBot?start=user-1_${result.pairCode}`)
      expect(mocks.state.inserts.at(-1)?.conflict.set.pairCode).toBe(result.pairCode)
    }

    process.env.TELEGRAM_BOT_TOKEN = 'token'
    fetchMock.mockResolvedValue(okResponse({ json: { ok: true } }))
    mocks.state.selectQueue.push([
      { isVerified: false, pairCode: '999999', createdAt: new Date().toISOString() },
    ])
    const forced = (await (tg.initializeTelegramConnection as any)({
      data: { force: true },
    })) as any
    expect(forced.ok).toBe(true)
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(fetchMock).toHaveBeenCalledWith(
      'https://api.telegram.org/bottoken/setMyCommands',
      expect.objectContaining({ method: 'POST' }),
    )
  })

  it('disconnects telegram connections for signed-in users', async () => {
    mocks.authGetSession.mockResolvedValue(null)
    await expect(tg.disconnectTelegram()).resolves.toEqual({ ok: false, error: 'Sign in first.' })

    mocks.authGetSession.mockResolvedValue({ user: { id: 'user-1' } })
    await expect(tg.disconnectTelegram()).resolves.toEqual({ ok: true })
    expect(mocks.state.deletes).toHaveLength(1)
    expect(mocks.state.deletes[0].table).toMatchObject({ id: 'telegramConnections.id' })
  })

  it('syncs bot commands through the server function', async () => {
    mocks.authGetSession.mockResolvedValue(null)
    await expect(tg.syncTelegramBotCommands()).resolves.toEqual({
      ok: false,
      error: 'Sign in first.',
    })

    mocks.authGetSession.mockResolvedValue({ user: { id: 'user-1' } })
    await expect(tg.syncTelegramBotCommands()).resolves.toEqual({
      ok: false,
      success: false,
      error: 'Telegram bot token is not configured',
    })

    process.env.TELEGRAM_BOT_TOKEN = 'token'
    fetchMock.mockResolvedValueOnce(okResponse({ json: { ok: true } }))
    await expect(tg.syncTelegramBotCommands()).resolves.toEqual({
      ok: true,
      success: true,
      commandsSynced: true,
      webhook: { configured: false },
    })
  })

  it('loads notification preferences or returns an error', async () => {
    mocks.authGetSession.mockResolvedValue(null)
    await expect(tg.getTelegramNotificationPreferences()).resolves.toEqual({
      ok: false,
      error: 'Sign in first.',
    })

    mocks.authGetSession.mockResolvedValue({ user: { id: 'user-1' } })
    mocks.state.selectQueue.push([
      { preferences: '{"telegram_notification_prefs":{"custom":1},"other":true}' },
    ])
    await expect(tg.getTelegramNotificationPreferences()).resolves.toEqual({
      ok: true,
      preferences: { parsed: { custom: 1 } },
    })

    const errorLog = vi.spyOn(console, 'error').mockImplementation(() => {})
    mocks.state.selectQueue.push({ __reject: new Error('db down') })
    await expect(tg.getTelegramNotificationPreferences()).resolves.toEqual({
      ok: false,
      error: 'Could not load notification rules.',
    })
    expect(errorLog).toHaveBeenCalled()
    errorLog.mockRestore()
  })

  it('validates and saves notification preferences with update and insert paths', async () => {
    mocks.authGetSession.mockResolvedValue(null)
    const inputs: any[] = [undefined, ['x'], 'string', { preferences: { enabled: false } }, { enabled: true }]
    for (const input of inputs) {
      await expect(
        (tg.updateTelegramNotificationPreferences as any)({ data: input }),
      ).resolves.toEqual({ ok: false, error: 'Sign in first.' })
    }
    expect(mocks.parsePrefs).toHaveBeenCalledWith({ enabled: false })
    expect(mocks.parsePrefs).toHaveBeenCalledWith({ enabled: true })

    mocks.authGetSession.mockResolvedValue({ user: { id: 'user-1' } })
    mocks.state.selectQueue.push([{ preferences: JSON.stringify({ other: true }) }])
    mocks.parsePrefs.mockReturnValueOnce({ parsedUpdate: true } as any)
    await expect(
      (tg.updateTelegramNotificationPreferences as any)({
        data: { preferences: { enabled: false } },
      }),
    ).resolves.toEqual({ ok: true, preferences: { parsedUpdate: true } })
    expect(mocks.state.updates).toHaveLength(1)
    expect(JSON.parse(mocks.state.updates[0].set.preferences)).toEqual({
      other: true,
      telegram_notification_prefs: { parsedUpdate: true },
    })

    mocks.state.selectQueue.push([])
    mocks.parsePrefs.mockReturnValueOnce({ parsedInsert: true } as any)
    await expect(
      (tg.updateTelegramNotificationPreferences as any)({
        data: { enabled: true },
      }),
    ).resolves.toEqual({ ok: true, preferences: { parsedInsert: true } })
    expect(mocks.state.inserts.at(-1)?.values).toMatchObject({
      id: 'settings-user-1',
      userId: 'user-1',
    })
    expect(JSON.parse(mocks.state.inserts.at(-1)?.values.preferences)).toEqual({
      telegram_notification_prefs: { parsedInsert: true },
    })

    const errorLog = vi.spyOn(console, 'error').mockImplementation(() => {})
    mocks.state.selectQueue.push({ __reject: new Error('write failed') })
    await expect(
      (tg.updateTelegramNotificationPreferences as any)({ data: {} }),
    ).resolves.toEqual({ ok: false, error: 'Could not save notification rules.' })
    expect(errorLog).toHaveBeenCalled()
    errorLog.mockRestore()
  })
})
