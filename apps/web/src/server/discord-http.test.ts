import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => {
  class TokenRateLimitError extends Error {
    retryAfter?: number
    constructor(message = 'rate limit', retryAfter?: number) {
      super(message)
      this.name = 'TokenRateLimitError'
      this.retryAfter = retryAfter
    }
  }
  return {
    TokenRateLimitError,
    apiBillingStatus: vi.fn(),
    apiCreateGoal: vi.fn(),
    apiCreateIdea: vi.fn(),
    apiCreateWorkspace: vi.fn(),
    apiDeleteGoal: vi.fn(),
    apiDeleteIdea: vi.fn(),
    apiDeleteWorkspace: vi.fn(),
    apiGetGoal: vi.fn(),
    apiGetIdea: vi.fn(),
    apiListGoals: vi.fn(),
    apiListIdeas: vi.fn(),
    apiListWorkspaces: vi.fn(),
    apiProfile: vi.fn(),
    apiUpdateGoal: vi.fn(),
    runAgentTask: vi.fn(),
    peekPairingStatus: vi.fn(),
    requestPairing: vi.fn(),
    isBoundCollaboratorToken: vi.fn(),
    verifyBearer: vi.fn(),
    isUserLocked: vi.fn(),
    db: {
      run: vi.fn(),
      select: vi.fn(),
      insert: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
    },
  }
})

const schema = vi.hoisted(() => ({
  discordConnections: {
    id: 'discordConnections.id',
    userId: 'discordConnections.userId',
    discordName: 'discordConnections.discordName',
    activeWorkspaceId: 'discordConnections.activeWorkspaceId',
    activeWorkspaceName: 'discordConnections.activeWorkspaceName',
    createdAt: 'discordConnections.createdAt',
    updatedAt: 'discordConnections.updatedAt',
  },
  oauthConsent: {
    id: 'oauthConsent.id',
    clientId: 'oauthConsent.clientId',
    userId: 'oauthConsent.userId',
    referenceId: 'oauthConsent.referenceId',
  },
}))

vi.mock('drizzle-orm', () => ({
  and: vi.fn((...parts: unknown[]) => ({ op: 'and', parts })),
  eq: vi.fn((left: unknown, right: unknown) => ({ op: 'eq', left, right })),
  sql: vi.fn((strings: unknown, ...values: unknown[]) => ({ op: 'sql', strings, values })),
}))
vi.mock('./api-v1', () => ({
  apiBillingStatus: mocks.apiBillingStatus,
  apiCreateGoal: mocks.apiCreateGoal,
  apiCreateIdea: mocks.apiCreateIdea,
  apiCreateWorkspace: mocks.apiCreateWorkspace,
  apiDeleteGoal: mocks.apiDeleteGoal,
  apiDeleteIdea: mocks.apiDeleteIdea,
  apiDeleteWorkspace: mocks.apiDeleteWorkspace,
  apiGetGoal: mocks.apiGetGoal,
  apiGetIdea: mocks.apiGetIdea,
  apiListGoals: mocks.apiListGoals,
  apiListIdeas: mocks.apiListIdeas,
  apiListWorkspaces: mocks.apiListWorkspaces,
  apiProfile: mocks.apiProfile,
  apiUpdateGoal: mocks.apiUpdateGoal,
}))
vi.mock('./db/client', () => ({ db: mocks.db }))
vi.mock('./db/schema', () => schema)
vi.mock('./agent-runner', () => ({ runAgentTask: mocks.runAgentTask }))
vi.mock('./pairing', () => ({
  peekPairingStatus: mocks.peekPairingStatus,
  requestPairing: mocks.requestPairing,
}))
vi.mock('./access', () => ({ isBoundCollaboratorToken: mocks.isBoundCollaboratorToken }))
vi.mock('./pats', () => ({
  TokenRateLimitError: mocks.TokenRateLimitError,
  verifyBearer: mocks.verifyBearer,
}))
vi.mock('./account-lock-store', () => ({ isUserLocked: mocks.isUserLocked }))

import { DISCORD_SLASH_COMMANDS, computeFuzzyMatchScore, getDiscordActiveWorkspace, handleDiscordGet, handleDiscordPost, linkDiscordUserAccount, resolveMessageForSave, searchAndRankWorkspaceItems, unlinkDiscordUserAccount } from './discord'

const envKeys = [
  'DISCORD_BOT_TOKEN',
  'DISCORD_APPLICATION_ID',
  'DISCORD_PUBLIC_KEY',
  'DISCORD_DEFAULT_WEBHOOK_URL',
  'NEXT_PUBLIC_APP_URL',
  'APP_URL',
  'NEXT_PUBLIC_DISCORD_APPLICATION_ID',
  'NODE_ENV',
] as const
const savedEnv: Record<string, string | undefined> = {}
for (const key of envKeys) savedEnv[key] = process.env[key]

let selectDiscordRows: () => unknown
let selectLegacyRows: () => unknown
let insertError: Error | null
let updateError: Error | null
let deleteError: Error | null
const inserted: unknown[] = []
const updated: unknown[] = []
const deleted: unknown[] = []
const fetchMock = vi.fn()

beforeEach(() => {
  vi.resetAllMocks()
  for (const key of envKeys) delete process.env[key]
  selectDiscordRows = () => []
  selectLegacyRows = () => []
  insertError = null
  updateError = null
  deleteError = null
  inserted.length = 0
  updated.length = 0
  deleted.length = 0

  mocks.db.run.mockResolvedValue(undefined)
  mocks.db.select.mockImplementation(() => ({
    from: (table: unknown) => ({
      where: () => ({
        limit: async () => {
          const rows = table === schema.discordConnections ? selectDiscordRows() : selectLegacyRows()
          return await rows
        },
      }),
    }),
  }))
  mocks.db.insert.mockImplementation(() => ({
    values: (value: unknown) => {
      inserted.push(value)
      return {
        onConflictDoUpdate: () => (insertError ? Promise.reject(insertError) : Promise.resolve()),
      }
    },
  }))
  mocks.db.update.mockImplementation(() => ({
    set: (value: unknown) => {
      updated.push(value)
      return {
        where: () => (updateError ? Promise.reject(updateError) : Promise.resolve()),
      }
    },
  }))
  mocks.db.delete.mockImplementation(() => ({
    where: () => {
      deleted.push(true)
      return deleteError ? Promise.reject(deleteError) : Promise.resolve()
    },
  }))

  mocks.apiListIdeas.mockResolvedValue([])
  mocks.apiListGoals.mockResolvedValue([])
  mocks.apiListWorkspaces.mockResolvedValue([])
  mocks.apiGetIdea.mockRejectedValue(new Error('not found'))
  mocks.apiGetGoal.mockRejectedValue(new Error('not found'))
  mocks.apiCreateIdea.mockResolvedValue({ id: 'new-idea', title: 'New Idea', content: '' })
  mocks.apiCreateGoal.mockResolvedValue({ id: 'new-goal', title: 'New Goal' })
  mocks.apiUpdateGoal.mockResolvedValue({ id: 'g1', title: 'Goal' })
  mocks.apiDeleteGoal.mockResolvedValue(undefined)
  mocks.apiDeleteIdea.mockResolvedValue(undefined)
  mocks.apiCreateWorkspace.mockResolvedValue({ id: 'ws1', name: 'Workspace' })
  mocks.apiDeleteWorkspace.mockResolvedValue(undefined)
  mocks.apiProfile.mockResolvedValue({ tier: 'PRO' })
  mocks.apiBillingStatus.mockResolvedValue({ tier: 'PRO' })
  mocks.runAgentTask.mockResolvedValue({ success: true, output: 'done', provider: 'workers-ai' })
  mocks.peekPairingStatus.mockResolvedValue({ status: 'pending' })
  mocks.requestPairing.mockResolvedValue({
    userCode: 'CODE-1',
    deviceCode: 'DEV-1',
    verificationUriComplete: 'https://kylrix.tech/pair?code=CODE-1',
  })
  mocks.isBoundCollaboratorToken.mockReturnValue(false)
  mocks.verifyBearer.mockResolvedValue({ userId: 'u1' })
  mocks.isUserLocked.mockResolvedValue(false)

  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => {
  vi.unstubAllGlobals()
  for (const key of envKeys) {
    if (savedEnv[key] === undefined) delete process.env[key]
    else process.env[key] = savedEnv[key]
  }
})

async function post(
  body: unknown,
  options: { raw?: string; headers?: Record<string, string> } = {},
): Promise<Response> {
  return handleDiscordPost(
    new Request('https://kylrix.test/api/discord', {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(options.headers ?? {}) },
      body: options.raw ?? JSON.stringify(body),
    }),
  )
}

async function postJson(body: unknown, options?: { raw?: string; headers?: Record<string, string> }) {
  const response = await post(body, options)
  return { status: response.status, body: await response.json() }
}

async function getJson(url: string, headers?: Record<string, string>) {
  const response = await handleDiscordGet(new Request(url, { headers }))
  return { status: response.status, body: await response.json() }
}

describe('discord HTTP entry points', () => {
  it('handles malformed JSON, pings, member users, and unknown payload types', async () => {
    const malformed = await postJson({}, { raw: '{invalid' })
    expect(malformed.status).toBe(200)
    expect(malformed.body).toMatchObject({ ok: true, status: 'ready' })

    const ping = await postJson({ type: 1 })
    expect(ping).toEqual({ status: 200, body: { type: 1 } })

    const member = await postJson({
      type: 2,
      member: { user: { id: 'member-user', global_name: 'Member Name' } },
      data: { name: 'menu' },
    })
    expect(member.body.data.embeds[0].description).toContain('Member Name')

    const fallbackUser = await postJson({
      type: 2,
      data: { name: 'menu' },
    })
    expect(fallbackUser.body.data.embeds[0].description).toContain('User')

    const unknownType = await postJson({ type: 99 })
    expect(unknownType.body).toMatchObject({ ok: true, status: 'ready' })

    const mismatchLegacy = await postJson({
      type: 3,
      user: { id: 'caller-a' },
      message: { interaction: { user: { id: 'other' } } },
      data: { custom_id: 'btn_main' },
    })
    expect(mismatchLegacy.body.data.content).toContain("another user's")

    const usernameFallback = await postJson({
      type: 2,
      user: { id: 'username-only', username: 'Username User' },
      data: { name: 'menu' },
    })
    expect(usernameFallback.body.data.embeds[0].description).toContain('Username User')
  })

  it('enforces production signature and bot bearer checks and verifies signed payloads', async () => {
    process.env.NODE_ENV = 'production'
    const unconfigured = await postJson({ type: 1 })
    expect(unconfigured.status).toBe(503)
    expect(unconfigured.body.error).toContain('not configured')

    const keyPair = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify'])
    const publicRaw = new Uint8Array(await crypto.subtle.exportKey('raw', keyPair.publicKey))
    const publicHex = Array.from(publicRaw)
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('')
    process.env.DISCORD_PUBLIC_KEY = publicHex

    const unsigned = await post({ type: 1 })
    expect(unsigned.status).toBe(401)
    expect(await unsigned.text()).toBe('Invalid request signature')

    const raw = JSON.stringify({ type: 1 })
    const timestamp = '1700000000'
    const signature = new Uint8Array(
      await crypto.subtle.sign(
        { name: 'Ed25519' },
        keyPair.privateKey,
        new TextEncoder().encode(timestamp + raw),
      ),
    )
    const signatureHex = Array.from(signature)
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('')
    const signed = await postJson(
      {},
      {
        raw,
        headers: { 'x-signature-ed25519': signatureHex, 'x-signature-timestamp': timestamp },
      },
    )
    expect(signed).toEqual({ status: 200, body: { type: 1 } })

    const badSignature = await post(
      {},
      {
        raw,
        headers: { 'x-signature-ed25519': 'a'.repeat(128), 'x-signature-timestamp': timestamp },
      },
    )
    expect(badSignature.status).toBe(401)

    delete process.env.DISCORD_PUBLIC_KEY
    process.env.DISCORD_BOT_TOKEN = 'bot-secret'
    const bearer = await postJson(
      { type: 1 },
      { headers: { authorization: 'Bearer bot-secret' } },
    )
    expect(bearer).toEqual({ status: 200, body: { type: 1 } })

    process.env.DISCORD_PUBLIC_KEY = 'a'.repeat(64)
    const wrongBearer = await post(
      { type: 1 },
      { headers: { authorization: 'Bearer wrong' } },
    )
    expect(wrongBearer.status).toBe(401)

    const basicAuth = await post(
      { type: 1 },
      { headers: { authorization: 'Basic abc' } },
    )
    expect(basicAuth.status).toBe(401)

    const noAuthorization = await post({ type: 1 })
    expect(noAuthorization.status).toBe(401)

    delete process.env.DISCORD_BOT_TOKEN
  })

  it('dispatches command registration, webhook notify, and agent broadcasts', async () => {
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify([{ id: '1' }]), { status: 200 }))
    const registered = await postJson({
      action: 'register_commands',
      botToken: 't',
      applicationId: 'a',
    })
    expect(registered.body).toEqual({ ok: true, count: 1 })

    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify([]), { status: 200 }))
    const synced = await postJson({
      action: 'sync_commands',
      botToken: 't',
      applicationId: 'a',
    })
    expect(synced.body).toEqual({ ok: true, count: 0 })

    const missingWebhook = await postJson({ action: 'notify', content: 'hi' })
    expect(missingWebhook.status).toBe(400)
    expect(missingWebhook.body.error).toBe('Missing webhookUrl')

    const invalidWebhook = await postJson({
      action: 'notify',
      webhookUrl: 'https://example.com/hook',
      content: 'hi',
    })
    expect(invalidWebhook.status).toBe(400)
    expect(invalidWebhook.body.error).toContain('disallowed')

    const validUrl = 'https://discord.com/api/webhooks/123456789012345/' + 'a'.repeat(25)
    fetchMock.mockResolvedValueOnce(new Response('ok', { status: 200 }))
    const notified = await postJson({
      action: 'notify',
      webhookUrl: validUrl,
      content: 'hello',
      embeds: [{ title: 'T' }],
    })
    expect(notified.body).toEqual({ ok: true, dispatched: true })
    const notifyCall = fetchMock.mock.calls.at(-1) as [string, RequestInit]
    expect(JSON.parse(String(notifyCall[1].body))).toMatchObject({
      content: 'hello',
      embeds: [{ title: 'T' }],
    })

    process.env.DISCORD_DEFAULT_WEBHOOK_URL = validUrl
    fetchMock.mockResolvedValueOnce(new Response('ok', { status: 200 }))
    const embedFallback = await postJson({ action: 'notify', embed: { title: 'Single' } })
    expect(embedFallback.body).toEqual({ ok: true, dispatched: true })
    const embedCall = fetchMock.mock.calls.at(-1) as [string, RequestInit]
    expect(JSON.parse(String(embedCall[1].body)).embeds).toEqual([{ title: 'Single' }])

    fetchMock.mockResolvedValueOnce(new Response('ok', { status: 200 }))
    const directWebhook = await postJson({ webhookUrl: validUrl, content: 'direct' })
    expect(directWebhook.body).toEqual({ ok: true, dispatched: true })

    fetchMock.mockResolvedValueOnce(new Response('down', { status: 502 }))
    const failedDispatch = await postJson({ action: 'notify', webhookUrl: validUrl })
    expect(failedDispatch.status).toBe(502)
    expect(failedDispatch.body).toEqual({ ok: false, status: 502, error: 'down' })

    fetchMock.mockResolvedValueOnce({
      ok: false,
      status: 503,
      text: () => Promise.reject(new Error('cannot read')),
    } as unknown as Response)
    const failedDispatchNoText = await postJson({ action: 'notify', webhookUrl: validUrl })
    expect(failedDispatchNoText.status).toBe(502)
    expect(failedDispatchNoText.body).toEqual({ ok: false, status: 503, error: '' })

    fetchMock.mockRejectedValueOnce(new Error('dispatch exploded'))
    const thrownDispatch = await postJson({ action: 'notify', webhookUrl: validUrl })
    expect(thrownDispatch.status).toBe(500)
    expect(thrownDispatch.body.error).toBe('dispatch exploded')

    fetchMock.mockRejectedValueOnce('raw dispatch failure')
    const rawDispatch = await postJson({ action: 'notify', webhookUrl: validUrl })
    expect(rawDispatch.status).toBe(500)
    expect(rawDispatch.body.error).toBe('Dispatch error')

    fetchMock.mockResolvedValueOnce(new Response('ok', { status: 200 }))
    const broadcastString = await postJson({
      action: 'broadcast_agent_update',
      webhookUrl: validUrl,
      message: 'String update',
      agentName: 'Named Agent',
      workspaceTitle: 'Named WS',
    })
    expect(broadcastString.body).toEqual({ ok: true, dispatched: true })
    const stringCall = fetchMock.mock.calls.at(-1) as [string, RequestInit]
    const stringBody = JSON.parse(String(stringCall[1].body))
    expect(stringBody.embeds[0]).toMatchObject({
      title: '🤖 Agent Named Agent Update',
      description: 'String update',
    })
    expect(stringBody.embeds[0].fields[0].value).toBe('Named WS')

    fetchMock.mockResolvedValueOnce(new Response('ok', { status: 200 }))
    await postJson({
      action: 'broadcast_agent_update',
      webhookUrl: validUrl,
      message: { content: 'Content update' },
    })
    const contentCall = fetchMock.mock.calls.at(-1) as [string, RequestInit]
    const contentBody = JSON.parse(String(contentCall[1].body))
    expect(contentBody.embeds[0].description).toBe('Content update')
    expect(contentBody.embeds[0].title).toContain('Autonomous Agent')

    fetchMock.mockResolvedValueOnce(new Response('ok', { status: 200 }))
    await postJson({ action: 'broadcast_agent_update', webhookUrl: validUrl })
    const defaultCall = fetchMock.mock.calls.at(-1) as [string, RequestInit]
    const defaultBody = JSON.parse(String(defaultCall[1].body))
    expect(defaultBody.embeds[0].description).toContain('New agentic action')
    expect(defaultBody.embeds[0].fields[0].value).toBe('Default Workspace')

    delete process.env.DISCORD_DEFAULT_WEBHOOK_URL
  })

  it('handles GET status, install URL fallbacks, and command sync auth', async () => {
    process.env.DISCORD_APPLICATION_ID = 'app-123'
    const withApp = await getJson('https://kylrix.test/api/discord')
    expect(withApp.body.applicationId).toBe('app-123')
    expect(withApp.body.installUrl).toContain('client_id=app-123')
    expect(withApp.body.commands[0]).toBe(`/${DISCORD_SLASH_COMMANDS[0].name}`)

    delete process.env.DISCORD_APPLICATION_ID
    process.env.NEXT_PUBLIC_DISCORD_APPLICATION_ID = 'public-app'
    const withPublic = await getJson('https://kylrix.test/api/discord')
    expect(withPublic.body.applicationId).toBe('public-app')
    expect(withPublic.body.installUrl).toContain('client_id=public-app')

    delete process.env.NEXT_PUBLIC_DISCORD_APPLICATION_ID
    const withoutApp = await getJson('https://kylrix.test/api/discord')
    expect(withoutApp.body.applicationId).toBeUndefined()
    expect(withoutApp.body.installUrl).toBeUndefined()

    process.env.DISCORD_BOT_TOKEN = 'env-bot'
    process.env.DISCORD_APPLICATION_ID = 'env-app'
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify([{ id: 'c1' }]), { status: 200 }))
    const syncTrue = await getJson('https://kylrix.test/api/discord?sync=true')
    expect(syncTrue.body.ok).toBe(true)
    expect(syncTrue.body.syncResult).toEqual({ ok: true, count: 1 })
    expect(syncTrue.body.commandCount).toBe(DISCORD_SLASH_COMMANDS.length)

    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify([]), { status: 200 }))
    const syncCommands = await getJson('https://kylrix.test/api/discord?sync=commands')
    expect(syncCommands.body.ok).toBe(true)

    process.env.NODE_ENV = 'production'
    const unauthorized = await getJson('https://kylrix.test/api/discord?sync=true')
    expect(unauthorized.status).toBe(401)
    expect(unauthorized.body.error).toBe('Unauthorized')

    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify([]), { status: 200 }))
    const authorized = await getJson('https://kylrix.test/api/discord?sync=true', {
      authorization: 'Bearer env-bot',
    })
    expect(authorized.status).toBe(200)
    expect(authorized.body.ok).toBe(true)

    const otherSync = await getJson('https://kylrix.test/api/discord?sync=other')
    expect(otherSync.body.status).toBe('online')

    delete process.env.DISCORD_BOT_TOKEN
    delete process.env.DISCORD_APPLICATION_ID
  })
})

describe('discord remaining branch coverage', () => {
  const user = (id: string, username = 'Edge User') => ({ id, username })

  it('covers fuzzy id inclusion and short queries', () => {
    expect(computeFuzzyMatchScore('Title', 'Content', 'abcd', 'abcdef')).toBe(800)
    expect(computeFuzzyMatchScore('Title', 'Content', 'ab', 'abc')).toBe(0)
  })

  it('handles empty lookup results and workspace list failures in search', async () => {
    const actor = { userId: 'u-edge-search' }

    mocks.apiGetIdea.mockResolvedValueOnce({})
    mocks.apiGetGoal.mockRejectedValueOnce(new Error('none'))
    mocks.apiListIdeas.mockResolvedValueOnce([])
    mocks.apiListGoals.mockResolvedValueOnce([])
    expect(await searchAndRankWorkspaceItems('c', actor, 'missing')).toEqual({ topMatches: [] })

    mocks.apiGetIdea.mockRejectedValueOnce(new Error('none'))
    mocks.apiGetGoal.mockResolvedValueOnce({})
    mocks.apiListIdeas.mockResolvedValueOnce([])
    mocks.apiListGoals.mockResolvedValueOnce([])
    expect(await searchAndRankWorkspaceItems('c', actor, 'missing2')).toEqual({ topMatches: [] })

    mocks.apiListWorkspaces.mockImplementationOnce(() => Promise.reject(new Error('ws fail')))
    expect(await searchAndRankWorkspaceItems('c', actor, 'missing3', 'workspace')).toEqual({ topMatches: [] })
  })

  it('uses fallback titles for matching items without titles', async () => {
    const actor = { userId: 'u-edge-titles' }
    mocks.apiListIdeas.mockResolvedValueOnce([
      { id: 'idea-empty-title', title: '', content: 'needle content' },
    ])
    mocks.apiListGoals.mockResolvedValueOnce([
      { id: 'goal-empty-title', title: '', description: 'needle description', status: 'todo' },
    ])
    const result = await searchAndRankWorkspaceItems('c', actor, 'needle')
    expect(result.topMatches.map((match) => match.title).sort()).toEqual(['Goal', 'Untitled Idea'])
  })

  it('covers message author fallbacks and channel history edge cases', async () => {
    process.env.DISCORD_BOT_TOKEN = 'bot-token'

    const snowflake = '12345678901234567'
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ content: 'snow', author: {} }), { status: 200 }),
    )
    expect(await resolveMessageForSave({ channel_id: 'ch', data: {} }, snowflake)).toEqual({
      content: 'snow',
      authorName: 'user',
      sourceDesc: 'Message by @user',
    })

    const targetNoAuthor = {
      data: { target_id: 'm1', resolved: { messages: { m1: { content: 'target', author: {} } } } },
    }
    expect(await resolveMessageForSave(targetNoAuthor)).toEqual({
      content: 'target',
      authorName: 'user',
      sourceDesc: 'Target message by @user',
    })

    expect(
      await resolveMessageForSave({ data: { resolved: { messages: { m1: { content: '' } } } } }),
    ).toBeNull()

    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify([{ content: 'human', author: { id: 'u1' }, referenced_message: { content: 'quoted' } }]),
        { status: 200 },
      ),
    )
    expect(await resolveMessageForSave({ channel_id: 'hist', data: {} })).toEqual({
      content: 'quoted',
      authorName: 'user',
      sourceDesc: 'Replied message by @user',
    })

    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify([
          { content: '', author: { id: 'u0' } },
          { content: 'prev', author: { id: 'u1' } },
        ]),
        { status: 200 },
      ),
    )
    expect(await resolveMessageForSave({ channel_id: 'hist', data: {} })).toEqual({
      content: 'prev',
      authorName: 'user',
      sourceDesc: 'Previous message by @user',
    })

    process.env.DISCORD_APPLICATION_ID = 'app-id'
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify([
          { content: '' },
          { content: 'noauthor' },
        ]),
        { status: 200 },
      ),
    )
    expect(await resolveMessageForSave({ channel_id: 'hist', data: {} })).toEqual({
      content: 'noauthor',
      authorName: 'user',
      sourceDesc: 'Previous message by @user',
    })

    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify([
          { content: '', author: { id: 'u0' } },
          { content: '', author: { id: 'u1', username: 'attach' }, attachments: [{ url: 'https://cdn.example/p' }] },
        ]),
        { status: 200 },
      ),
    )
    expect(await resolveMessageForSave({ channel_id: 'hist', data: {} })).toEqual({
      content: 'https://cdn.example/p',
      authorName: 'attach',
      sourceDesc: 'Previous message by @attach',
    })

    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify([
          { content: 'human', author: { id: 'u1' }, referenced_message: { content: '' } },
        ]),
        { status: 200 },
      ),
    )
    expect(await resolveMessageForSave({ channel_id: 'hist', data: {} })).toBeNull()
  })

  it('covers component settings profile rejection, workspace name fallback, and settings guest state', async () => {
    await linkDiscordUserAccount('edge-comp', 'u-edge-comp', 'Edge')
    mocks.apiProfile.mockImplementationOnce(() => Promise.reject(new Error('profile fail')))
    mocks.apiBillingStatus.mockResolvedValueOnce({ tier: 'TEAMS' })
    const settings = await postJson({
      type: 3,
      user: user('edge-comp', 'Edge'),
      data: { custom_id: 'btn_settings' },
      message: { flags: 0 },
    })
    expect(settings.body.data.embeds[0].fields[0].value).toBe('TEAMS')
    expect(settings.body.data.embeds[0].fields[1].value).toContain('Connected')

    await linkDiscordUserAccount('edge-ws-comp', 'u-edge-wsc', 'WS Edge')
    mocks.apiListWorkspaces.mockResolvedValueOnce([{ id: 'ws-empty', name: '' }])
    const ws = await postJson({
      type: 3,
      user: user('edge-ws-comp', 'WS Edge'),
      data: { values: ['ws_switch:ws-empty'] },
      message: { flags: 0 },
    })
    expect(ws.body.data.embeds[0].fields[0].name).toContain('[ACTIVE]')
    expect(getDiscordActiveWorkspace('edge-ws-comp')).toEqual({ id: 'ws-empty', name: 'ws-empty' })

    mocks.apiProfile.mockImplementationOnce(() => Promise.reject(new Error('profile fail')))
    mocks.apiBillingStatus.mockImplementationOnce(() => Promise.reject(new Error('billing fail')))
    const guestSettings = await postJson({
      type: 2,
      user: user('edge-guest-settings', 'Guest'),
      data: { name: 'settings', options: [] },
    })
    expect(guestSettings.body.data.embeds[0].fields[0].value).toBe('FREE')
    expect(guestSettings.body.data.embeds[0].fields[1].value).toBe('Not linked (use `/pair`)')
    expect(guestSettings.body.data.components[1].components[0].label).toBe('Connect')
  })

  it('covers whoami profile rejection, command payload defaults, and context menu edge cases', async () => {
    mocks.apiProfile.mockImplementationOnce(() => Promise.reject(new Error('whoami profile fail')))
    mocks.apiBillingStatus.mockResolvedValueOnce({ tier: 'PRO' })
    const who = await postJson({
      type: 2,
      user: user('edge-who'),
      data: { name: 'whoami', options: [] },
    })
    expect(who.body.data.embeds[0].fields[1].value).toContain('PRO')

    const noData = await postJson({ type: 2, user: user('edge-nodata', 'NoData') })
    expect(noData.body.data.embeds[0].title).toContain('Workspace Dashboard')

    await linkDiscordUserAccount('edge-save', 'u-edge-save', 'Save Edge')
    const noTarget = await postJson({
      type: 2,
      user: user('edge-save', 'Save Edge'),
      data: { type: 3, resolved: { messages: {} } },
    })
    expect(noTarget.body.data.content).toContain('no text')

    const shareShort = await postJson({
      type: 2,
      user: user('edge-save', 'Save Edge'),
      data: {
        name: 'Save & Share',
        type: 3,
        target_id: 'm1',
        resolved: { messages: { m1: { content: 'Short share' } } },
      },
    })
    expect(shareShort.body.data.embeds[0].description).toContain('> Short share')

    const saveLong = await postJson({
      type: 2,
      user: user('edge-save', 'Save Edge'),
      data: {
        name: 'Save as Idea',
        type: 3,
        target_id: 'm1',
        resolved: { messages: { m1: { content: 'L'.repeat(350) } } },
      },
    })
    expect(saveLong.body.data.embeds[0].description).toContain('...')

    process.env.DISCORD_BOT_TOKEN = 'bot-token'
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ content: 'Linked text', author: { username: 'author1' } }), { status: 200 }),
    )
    const linkedAuthor = await postJson({
      type: 2,
      user: user('edge-save', 'Save Edge'),
      data: {
        name: 'save',
        options: [{ name: 'message', value: 'https://discord.com/channels/1/2/3' }],
      },
    })
    expect(linkedAuthor.body.data.embeds[0].fields[0].value).toBe('@author1')
  })

  it('covers goal delete previews, workspace delete name fallback, and search failures', async () => {
    await linkDiscordUserAccount('edge-goal', 'u-edge-goal', 'Goal Edge')
    mocks.apiGetGoal.mockRejectedValue(new Error('none'))
    mocks.apiListIdeas.mockResolvedValue([])
    mocks.apiListGoals.mockResolvedValueOnce([
      { id: 'g1', title: 'Delete goal one', description: 'Goal details preview', status: 'todo' },
      { id: 'g2', title: 'Delete goal two', description: '', status: 'todo' },
    ])
    const goalDelete = await postJson({
      type: 2,
      user: user('edge-goal', 'Goal Edge'),
      data: { name: 'goal_delete', options: [{ name: 'id', value: 'delete' }] },
    })
    expect(goalDelete.body.data.embeds[0].fields[0].value).toContain('Goal details preview')
    expect(goalDelete.body.data.embeds[0].fields[1].value).toBe('*(No description)*')

    await linkDiscordUserAccount('edge-wsdel', 'u-edge-wsdel', 'WS Del')
    mocks.apiListWorkspaces.mockResolvedValueOnce([{ id: 'ws-empty-del', name: '' }])
    const wsDelete = await postJson({
      type: 2,
      user: user('edge-wsdel', 'WS Del'),
      data: {
        name: 'workspaces',
        options: [
          { name: 'action', value: 'delete' },
          { name: 'name', value: 'ws-empty-del' },
        ],
      },
    })
    expect(wsDelete.body.data.embeds[0].description).toContain('ws-empty-del')

    await linkDiscordUserAccount('edge-search', 'u-edge-search-cmd', 'Search Edge')
    mocks.apiGetGoal.mockRejectedValue(new Error('none'))
    mocks.apiListIdeas.mockImplementationOnce(() => Promise.reject(new Error('idea list fail')))
    mocks.apiListGoals.mockImplementationOnce(() => Promise.reject(new Error('goal list fail')))
    const failedLists = await postJson({
      type: 2,
      user: user('edge-search', 'Search Edge'),
      data: { name: 'search', options: [{ name: 'query', value: 'needle' }] },
    })
    expect(failedLists.body.data.embeds[0].title).toContain('No Results')

    mocks.apiListIdeas.mockResolvedValueOnce([{ id: 'i1', title: 'Needle idea', content: '' }])
    mocks.apiListGoals.mockResolvedValueOnce([])
    const ideasOnly = await postJson({
      type: 2,
      user: user('edge-search', 'Search Edge'),
      data: { name: 'search', options: [{ name: 'query', value: 'needle' }] },
    })
    expect(ideasOnly.body.data.embeds[0].fields).toHaveLength(1)
    expect(ideasOnly.body.data.embeds[0].fields[0].name).toContain('Ideas')
  })

  it('handles empty raw request bodies', async () => {
    const empty = await postJson({}, { raw: '' })
    expect(empty.body).toMatchObject({ ok: true, status: 'ready' })
  })

  it('runs the schema promise resolution callback in a fresh module instance', async () => {
    vi.resetModules()
    const fresh = await import('./discord')
    await fresh.unlinkDiscordUserAccount('fresh-schema-caller')
    expect(mocks.db.run).toHaveBeenCalled()
  })
})
