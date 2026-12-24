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

import {
  DISCORD_SLASH_COMMANDS,
  computeFuzzyMatchScore,
  constantTimeEqual,
  createIdeaForDiscord,
  extractTitleSnippet,
  getDiscordActiveWorkspace,
  handleDiscordGet,
  handleDiscordPost,
  isValidDiscordWebhookUrl,
  linkDiscordUserAccount,
  listGoalsForDiscord,
  listIdeasForDiscord,
  registerDiscordCommands,
  resolveActorForDiscordUser,
  resolveMessageForSave,
  searchAndRankWorkspaceItems,
  setDiscordActiveWorkspace,
  unlinkDiscordUserAccount,
  verifyDiscordSignature,
} from './discord'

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

describe('discord helpers', () => {
  it('validates signatures, constant-time equality, and webhook urls', async () => {
    expect(
      await verifyDiscordSignature({ rawBody: 'x', signature: '', timestamp: '1', clientPublicKey: 'a' }),
    ).toBe(false)
    expect(
      await verifyDiscordSignature({
        rawBody: 'x',
        signature: 'a'.repeat(128),
        timestamp: '1',
        clientPublicKey: 'short',
      }),
    ).toBe(false)
    expect(
      await verifyDiscordSignature({
        rawBody: 'x',
        signature: 'short',
        timestamp: '1',
        clientPublicKey: 'a'.repeat(64),
      }),
    ).toBe(false)

    const importSpy = vi.spyOn(crypto.subtle, 'importKey').mockRejectedValueOnce(new Error('bad key'))
    expect(
      await verifyDiscordSignature({
        rawBody: 'x',
        signature: 'a'.repeat(128),
        timestamp: '1',
        clientPublicKey: 'a'.repeat(64),
      }),
    ).toBe(false)
    importSpy.mockRestore()

    const keyPair = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify'])
    const publicRaw = new Uint8Array(await crypto.subtle.exportKey('raw', keyPair.publicKey))
    const publicHex = Array.from(publicRaw)
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('')
    const sig = new Uint8Array(
      await crypto.subtle.sign({ name: 'Ed25519' }, keyPair.privateKey, new TextEncoder().encode('123body')),
    )
    const sigHex = Array.from(sig)
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('')
    expect(
      await verifyDiscordSignature({
        rawBody: 'body',
        signature: sigHex,
        timestamp: '123',
        clientPublicKey: publicHex,
      }),
    ).toBe(true)
    expect(
      await verifyDiscordSignature({
        rawBody: 'tampered',
        signature: sigHex,
        timestamp: '123',
        clientPublicKey: publicHex,
      }),
    ).toBe(false)

    expect(constantTimeEqual('abc', 'abc')).toBe(true)
    expect(constantTimeEqual('abc', 'abd')).toBe(false)
    expect(constantTimeEqual('abc', 'ab')).toBe(false)

    expect(isValidDiscordWebhookUrl(null)).toBe(false)
    expect(isValidDiscordWebhookUrl(undefined)).toBe(false)
    expect(isValidDiscordWebhookUrl('not a url')).toBe(false)
    expect(isValidDiscordWebhookUrl('http://discord.com/api/webhooks/123456789012345/' + 'a'.repeat(25))).toBe(false)
    expect(isValidDiscordWebhookUrl('https://user:pass@discord.com/api/webhooks/123456789012345/' + 'a'.repeat(25))).toBe(false)
    expect(isValidDiscordWebhookUrl('https://discord.com:8443/api/webhooks/123456789012345/' + 'a'.repeat(25))).toBe(false)
    expect(isValidDiscordWebhookUrl('https://example.com/api/webhooks/123456789012345/' + 'a'.repeat(25))).toBe(false)
    expect(isValidDiscordWebhookUrl('https://discord.com/api/webhooks/123/' + 'a'.repeat(25))).toBe(false)
    expect(isValidDiscordWebhookUrl('https://discord.com/api/webhooks/123456789012345/' + 'a'.repeat(25))).toBe(true)
    expect(isValidDiscordWebhookUrl('https://discordapp.com/api/webhooks/123456789012345/' + 'a'.repeat(25) + '/')).toBe(true)
    expect(isValidDiscordWebhookUrl('https://ptb.discord.com/api/webhooks/123456789012345/' + 'a'.repeat(25))).toBe(true)
    expect(isValidDiscordWebhookUrl('https://discord.com./api/webhooks/123456789012345/' + 'a'.repeat(25))).toBe(true)
  })

  it('registers commands and handles environment defaults', async () => {
    expect(await registerDiscordCommands()).toEqual({
      ok: false,
      error: 'Missing DISCORD_BOT_TOKEN or DISCORD_APPLICATION_ID',
    })

    fetchMock.mockRejectedValueOnce(new Error('network down'))
    expect(await registerDiscordCommands({ botToken: 't', applicationId: 'a' })).toEqual({
      ok: false,
      error: 'network down',
    })

    fetchMock.mockRejectedValueOnce('raw failure')
    expect(await registerDiscordCommands({ botToken: 't', applicationId: 'a' })).toEqual({
      ok: false,
      error: 'Network error registering commands',
    })

    fetchMock.mockResolvedValueOnce(new Response('bad request', { status: 400 }))
    expect(await registerDiscordCommands({ botToken: 't', applicationId: 'a' })).toEqual({
      ok: false,
      error: 'Discord registration failed: 400 bad request',
    })

    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify([{ id: '1' }, { id: '2' }]), { status: 200 }))
    expect(await registerDiscordCommands({ botToken: 't', applicationId: 'a' })).toEqual({
      ok: true,
      count: 2,
    })

    process.env.DISCORD_BOT_TOKEN = 'env-token'
    process.env.DISCORD_APPLICATION_ID = 'env-app'
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ ok: true }), { status: 200 }))
    expect(await registerDiscordCommands()).toEqual({
      ok: true,
      count: DISCORD_SLASH_COMMANDS.length,
    })

    fetchMock.mockResolvedValueOnce(new Response('not-json', { status: 200 }))
    expect(await registerDiscordCommands()).toEqual({ ok: true, count: 0 })
  })

  it('handles title extraction and fuzzy matching', () => {
    expect(extractTitleSnippet('')).toBe('Quick Idea')
    expect(extractTitleSnippet('   ')).toBe('Quick Idea')
    expect(extractTitleSnippet('\n\nHello world\nSecond')).toBe('Hello world')
    expect(extractTitleSnippet('```ts **Bold** title')).toBe('Bold title')
    expect(extractTitleSnippet('###')).toBe('Quick Idea')
    expect(extractTitleSnippet('A'.repeat(80), 10)).toBe('AAAAAAAAAA...')
    expect(extractTitleSnippet('short', 60)).toBe('short')

    expect(computeFuzzyMatchScore('Title', 'Content', '   ', 'id')).toBe(0)
    expect(computeFuzzyMatchScore('Title', 'Content', 'ID', 'id')).toBe(1000)
    expect(computeFuzzyMatchScore('Title', 'Content', 'idd', 'id')).toBe(0)
    expect(computeFuzzyMatchScore('Title', 'Content', 'iddd', 'id')).toBe(0)
    expect(computeFuzzyMatchScore('Alpha Beta', 'content', 'alph', 'x1')).toBe(400)
    expect(computeFuzzyMatchScore('Alpha Beta', 'content', 'lpha', 'x1')).toBe(300)
    expect(computeFuzzyMatchScore('Title', 'Content', 'title', 'x1')).toBe(600)
    expect(computeFuzzyMatchScore('Alpha Beta', 'Gamma Delta', 'alpha gamma', 'x1')).toBe(65)
    expect(computeFuzzyMatchScore('Alpha x Beta', 'Gamma Delta', 'alpha beta', 'x1')).toBe(200)
    expect(computeFuzzyMatchScore('Title', 'Content', '___', 'x1')).toBe(0)
    expect(computeFuzzyMatchScore('Title', 'Content', 'zzz', 'x1')).toBe(0)
    expect(computeFuzzyMatchScore('', '', 'abc', '')).toBe(0)
    expect(computeFuzzyMatchScore('hello world', '', 'hello_', 'x1')).toBe(50)
  })
})

describe('discord linking and listing', () => {
  it('manages cached links and handles schema failures', async () => {
    mocks.db.run.mockRejectedValueOnce(new Error('schema failure'))
    await unlinkDiscordUserAccount('schema-fail-caller')
    expect(mocks.db.run).toHaveBeenCalled()

    expect(getDiscordActiveWorkspace('missing')).toBeNull()
    await setDiscordActiveWorkspace('missing', { id: 'ws', name: 'WS' })
    expect(getDiscordActiveWorkspace('missing')).toBeNull()

    await linkDiscordUserAccount('c1', 'u1', 'Alice')
    expect(inserted.at(-1)).toMatchObject({ id: 'c1', userId: 'u1', discordName: 'Alice' })
    expect(getDiscordActiveWorkspace('c1')).toBeNull()

    await setDiscordActiveWorkspace('c1', { id: 'ws1', name: 'Workspace One' })
    expect(getDiscordActiveWorkspace('c1')).toEqual({ id: 'ws1', name: 'Workspace One' })
    expect(updated.at(-1)).toMatchObject({ activeWorkspaceId: 'ws1', activeWorkspaceName: 'Workspace One' })

    await setDiscordActiveWorkspace('c1', { id: 'ws2', name: null as unknown as string })
    expect(getDiscordActiveWorkspace('c1')).toEqual({ id: 'ws2', name: 'ws2' })

    await setDiscordActiveWorkspace('c1', null)
    expect(getDiscordActiveWorkspace('c1')).toBeNull()

    updateError = new Error('update failed')
    await setDiscordActiveWorkspace('c1', { id: 'ws3', name: 'WS3' })
    expect(getDiscordActiveWorkspace('c1')).toEqual({ id: 'ws3', name: 'WS3' })
    updateError = null

    await linkDiscordUserAccount('c1', 'u2')
    expect(inserted.at(-1)).toMatchObject({ id: 'c1', userId: 'u2', discordName: null })

    insertError = new Error('insert failed')
    await linkDiscordUserAccount('c-err', 'u3')
    insertError = null

    deleteError = new Error('delete failed')
    await unlinkDiscordUserAccount('c1')
    deleteError = null
    expect(mocks.db.delete).toHaveBeenCalled()
  })

  it('resolves actors from cache, connection rows, legacy consent, and guest fallback', async () => {
    await linkDiscordUserAccount('cached-user', 'u-cached', 'Cached')
    expect(await resolveActorForDiscordUser('cached-user')).toEqual({
      actor: { userId: 'u-cached' },
      isLinked: true,
    })

    selectDiscordRows = () => [
      {
        userId: 'u-row',
        discordName: 'Row Name',
        activeWorkspaceId: 'ws-row',
        activeWorkspaceName: 'Row WS',
      },
    ]
    expect(await resolveActorForDiscordUser('row-user', 'Fallback')).toEqual({
      actor: { userId: 'u-row' },
      isLinked: true,
    })
    expect(getDiscordActiveWorkspace('row-user')).toEqual({ id: 'ws-row', name: 'Row WS' })

    selectDiscordRows = () => [
      { userId: 'u-row2', discordName: null, activeWorkspaceId: null, activeWorkspaceName: null },
    ]
    expect(await resolveActorForDiscordUser('row-user2', 'Fallback')).toEqual({
      actor: { userId: 'u-row2' },
      isLinked: true,
    })

    selectDiscordRows = () => Promise.reject(new Error('db fail'))
    selectLegacyRows = () => [{ userId: 'u-legacy' }]
    expect(await resolveActorForDiscordUser('legacy-user', 'Legacy Name')).toEqual({
      actor: { userId: 'u-legacy' },
      isLinked: true,
    })

    selectDiscordRows = () => []
    selectLegacyRows = () => Promise.reject(new Error('legacy fail'))
    expect(await resolveActorForDiscordUser('guest-user', 'Guest Name')).toEqual({
      actor: { userId: 'guest-user' },
      isLinked: false,
    })

    selectDiscordRows = () => [{ userId: null }]
    selectLegacyRows = () => [{ userId: 'u-legacy2' }]
    expect(await resolveActorForDiscordUser('legacy-user2')).toEqual({
      actor: { userId: 'u-legacy2' },
      isLinked: true,
    })
  })

  it('lists and creates ideas/goals with active and personal workspaces', async () => {
    await linkDiscordUserAccount('list-caller', 'u-list', 'Lister')
    const actor = { userId: 'u-list' }

    await listIdeasForDiscord('list-caller', actor, 5)
    expect(mocks.apiListIdeas).toHaveBeenLastCalledWith('u-list', { limit: 5 })
    await listGoalsForDiscord('list-caller', actor, 5)
    expect(mocks.apiListGoals).toHaveBeenLastCalledWith('u-list', { limit: 5 })
    await createIdeaForDiscord('list-caller', actor, { title: 'T', content: 'C' })
    expect(mocks.apiCreateIdea).toHaveBeenLastCalledWith('u-list', { title: 'T', content: 'C' })

    await setDiscordActiveWorkspace('list-caller', { id: 'ws-list', name: 'List WS' })
    await listIdeasForDiscord('list-caller', actor, 5)
    expect(mocks.apiListIdeas).toHaveBeenLastCalledWith('u-list', { workspaceId: 'ws-list', limit: 5 })
    await listGoalsForDiscord('list-caller', actor, 5)
    expect(mocks.apiListGoals).toHaveBeenLastCalledWith('u-list', { workspaceId: 'ws-list', limit: 5 })
    await createIdeaForDiscord('list-caller', actor, { title: 'T', content: 'C' })
    expect(mocks.apiCreateIdea).toHaveBeenLastCalledWith('u-list', {
      title: 'T',
      content: 'C',
      workspaceId: 'ws-list',
    })
  })
})

describe('discord search and ranking', () => {
  const actor = { userId: 'u-search' }

  it('finds exact ideas, goals, vault items, and handles lookup errors', async () => {
    expect(await searchAndRankWorkspaceItems('c', actor, '   ')).toEqual({ topMatches: [] })

    process.env.NEXT_PUBLIC_APP_URL = 'https://app.example'
    mocks.apiGetIdea.mockResolvedValueOnce({ id: 'idea1', title: '', content: 'Preview content here' })
    const ideaExact = await searchAndRankWorkspaceItems('c', actor, 'idea1')
    expect(ideaExact.exact).toMatchObject({
      id: 'idea1',
      title: 'Untitled Idea',
      kind: 'idea',
      preview: 'Preview content here',
      shareUrl: 'https://app.example/idea/idea1',
    })

    mocks.apiGetIdea.mockResolvedValueOnce({ id: 'idea2', title: 'Titled', content: '' })
    const ideaNoContent = await searchAndRankWorkspaceItems('c', actor, 'idea2', 'note')
    expect(ideaNoContent.exact).toMatchObject({ title: 'Titled', preview: undefined })

    mocks.apiGetIdea.mockRejectedValueOnce(new Error('no idea'))
    mocks.apiGetGoal.mockResolvedValueOnce({ id: 'goal1', title: '', description: 'Goal details' })
    const goalExact = await searchAndRankWorkspaceItems('c', actor, 'goal1')
    expect(goalExact.exact).toMatchObject({
      id: 'goal1',
      title: 'Goal',
      kind: 'goal',
      preview: 'Goal details',
      shareUrl: 'https://app.example/goal/goal1',
    })

    mocks.apiGetIdea.mockRejectedValueOnce(new Error('no'))
    mocks.apiGetGoal.mockResolvedValueOnce({ id: 'goal2', title: 'G2', description: '' })
    const goalNoDesc = await searchAndRankWorkspaceItems('c', actor, 'goal2')
    expect(goalNoDesc.exact).toMatchObject({ title: 'G2', preview: undefined })

    mocks.apiGetIdea.mockRejectedValueOnce(new Error('no'))
    mocks.apiGetGoal.mockRejectedValueOnce(new Error('no'))
    const vault = await searchAndRankWorkspaceItems('c', actor, 'secret-id', 'vault')
    expect(vault.exact).toMatchObject({ id: 'secret-id', kind: 'vault', shareUrl: '' })
    const secret = await searchAndRankWorkspaceItems('c', actor, 'secret-2', 'secret')
    expect(secret.exact?.kind).toBe('vault')

    mocks.apiGetIdea.mockRejectedValueOnce(new Error('no'))
    mocks.apiGetGoal.mockRejectedValueOnce(new Error('no'))
    const v = await searchAndRankWorkspaceItems('c', actor, 'secret-3', 'SECRET')
    expect(v).toEqual({ topMatches: [] })
  })

  it('fuzzy-ranks ideas, goals, workspaces and returns early exact matches', async () => {
    process.env.APP_URL = 'https://fallback.example'
    await linkDiscordUserAccount('search-caller', 'u-search', 'Searcher')

    mocks.apiListIdeas.mockResolvedValue([
      { id: 'i1', title: 'Alpha idea', content: 'Contains beta' },
      { id: 'i2', title: '', content: '' },
      { id: 'i3', title: 'Unrelated', content: '' },
    ])
    mocks.apiListGoals.mockResolvedValue([
      { id: 'g1', title: 'Alpha goal', description: 'desc', status: 'done' },
      { id: 'g2', title: '', description: '', status: 'todo' },
    ])
    const result = await searchAndRankWorkspaceItems('search-caller', actor, 'alpha')
    expect(result.topMatches.length).toBeGreaterThan(0)
    expect(result.exact).toBeUndefined()
    expect(result.topMatches[0].title).toBe('Alpha idea')

    const beta = await searchAndRankWorkspaceItems('search-caller', actor, 'beta')
    expect(beta.exact?.score).toBe(15)
    expect(beta.topMatches[0].preview).toBe('Contains beta')

    mocks.apiListIdeas.mockResolvedValueOnce([
      { id: 'solo', title: 'Solo idea', content: '' },
    ])
    mocks.apiListGoals.mockResolvedValueOnce([])
    const solo = await searchAndRankWorkspaceItems('search-caller', actor, 'solo')
    expect(solo.exact?.id).toBe('solo')
    expect(solo.topMatches).toHaveLength(1)

    mocks.apiListIdeas.mockResolvedValueOnce([
      { id: 'exact', title: 'exact', content: '' },
      { id: 'other', title: 'exact but longer', content: '' },
    ])
    mocks.apiListGoals.mockResolvedValueOnce([])
    const exactTitle = await searchAndRankWorkspaceItems('search-caller', actor, 'exact')
    expect(exactTitle.exact?.id).toBe('exact')

    mocks.apiListIdeas.mockResolvedValueOnce([
      { id: 'a', title: 'workspace target', content: '' },
      { id: 'b', title: 'workspace target extra', content: '' },
      { id: 'c', title: 'workspace target third', content: '' },
      { id: 'd', title: 'workspace target fourth', content: '' },
    ])
    mocks.apiListGoals.mockResolvedValueOnce([])
    const many = await searchAndRankWorkspaceItems('search-caller', actor, 'workspace target')
    expect(many.topMatches).toHaveLength(3)

    mocks.apiListWorkspaces.mockResolvedValueOnce([
      { id: 'w1', name: '' },
      { id: 'w2', name: 'Workspace Alpha' },
    ])
    const ws = await searchAndRankWorkspaceItems('search-caller', actor, 'w1', 'workspace')
    expect(ws.exact).toMatchObject({ id: 'w1', title: 'Workspace' })

    mocks.apiListWorkspaces.mockImplementationOnce(() => Promise.reject(new Error('list fail')))
    mocks.apiListIdeas.mockImplementationOnce(() => Promise.reject(new Error('ideas fail')))
    mocks.apiListGoals.mockImplementationOnce(() => Promise.reject(new Error('goals fail')))
    const empty = await searchAndRankWorkspaceItems('search-caller', actor, 'nothing')
    expect(empty).toEqual({ topMatches: [] })
  })
})

describe('resolveMessageForSave', () => {
  beforeEach(() => {
    process.env.DISCORD_BOT_TOKEN = 'bot-token'
  })

  it('fetches linked and snowflake messages with all fallback paths', async () => {
    const link = 'https://discord.com/channels/111/222/333'
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ content: 'linked text', author: { username: 'alice' } }), { status: 200 }),
    )
    expect(await resolveMessageForSave({ channel_id: 'ch1', data: {} }, link)).toEqual({
      content: 'linked text',
      authorName: 'alice',
      sourceDesc: 'Linked message (<#222>)',
    })

    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ content: 'anon', author: {} }), { status: 200 }),
    )
    expect(await resolveMessageForSave({ data: {} }, link)).toEqual({
      content: 'anon',
      authorName: 'user',
      sourceDesc: 'Linked message (<#222>)',
    })

    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ content: '' }), { status: 200 }))
    expect(await resolveMessageForSave({ data: {} }, link)).toEqual({
      content: link,
      sourceDesc: 'Direct text input',
    })

    fetchMock.mockResolvedValueOnce(new Response('no', { status: 404 }))
    expect(await resolveMessageForSave({ data: {} }, link)).toEqual({
      content: link,
      sourceDesc: 'Direct text input',
    })

    fetchMock.mockRejectedValueOnce(new Error('network'))
    expect(await resolveMessageForSave({ data: {} }, link)).toEqual({
      content: link,
      sourceDesc: 'Direct text input',
    })

    delete process.env.DISCORD_BOT_TOKEN
    expect(await resolveMessageForSave({ data: {} }, link)).toEqual({
      content: link,
      sourceDesc: 'Direct text input',
    })
    process.env.DISCORD_BOT_TOKEN = 'bot-token'

    const snowflake = '12345678901234567'
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ content: 'snow text', author: { username: 'bob' } }), { status: 200 }),
    )
    expect(await resolveMessageForSave({ channel_id: 'ch2', data: {} }, snowflake)).toEqual({
      content: 'snow text',
      authorName: 'bob',
      sourceDesc: 'Message by @bob',
    })

    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ content: '', author: {} }), { status: 200 }))
    expect(await resolveMessageForSave({ channel_id: 'ch2', data: {} }, snowflake)).toEqual({
      content: snowflake,
      sourceDesc: 'Direct text input',
    })

    fetchMock.mockResolvedValueOnce(new Response('no', { status: 500 }))
    expect(await resolveMessageForSave({ channel_id: 'ch2', data: {} }, snowflake)).toEqual({
      content: snowflake,
      sourceDesc: 'Direct text input',
    })

    fetchMock.mockRejectedValueOnce(new Error('down'))
    expect(await resolveMessageForSave({ channel_id: 'ch2', data: {} }, snowflake)).toEqual({
      content: snowflake,
      sourceDesc: 'Direct text input',
    })

    expect(await resolveMessageForSave({ data: {} }, snowflake)).toEqual({
      content: snowflake,
      sourceDesc: 'Direct text input',
    })
  })

  it('resolves resolved, referenced, and channel history messages', async () => {
    const payloadResolved = {
      data: {
        target_id: 'm1',
        resolved: {
          messages: {
            m1: { content: 'target', author: { username: 't' } },
            m2: { content: 'other' },
          },
        },
      },
    }
    expect(await resolveMessageForSave(payloadResolved)).toEqual({
      content: 'target',
      authorName: 't',
      sourceDesc: 'Target message by @t',
    })

    const payloadTargetEmpty = {
      data: {
        target_id: 'm1',
        resolved: { messages: { m2: { content: 'fallback' }, m1: { content: '', attachments: [] } } },
      },
    }
    expect(await resolveMessageForSave(payloadTargetEmpty)).toEqual({
      content: 'fallback',
      authorName: 'user',
      sourceDesc: 'Referenced message by @user',
    })

    const payloadFirstAttachment = {
      data: {
        resolved: { messages: { m1: { attachments: [{ url: 'https://cdn.example/file' }] } } },
      },
    }
    expect(await resolveMessageForSave(payloadFirstAttachment)).toEqual({
      content: 'https://cdn.example/file',
      authorName: 'user',
      sourceDesc: 'Referenced message by @user',
    })

    const payloadResolvedEmpty = {
      data: { resolved: { messages: { m1: { content: '' } } } },
    }
    fetchMock.mockResolvedValueOnce(new Response('[]', { status: 200 }))
    expect(await resolveMessageForSave({ ...payloadResolvedEmpty, channel_id: 'ch', data: {} })).toBeNull()

    const payloadReferenced = {
      message: { referenced_message: { content: 'replied', author: { username: 'r' } } },
    }
    expect(await resolveMessageForSave(payloadReferenced)).toEqual({
      content: 'replied',
      authorName: 'r',
      sourceDesc: 'Replied message by @r',
    })

    expect(
      await resolveMessageForSave({
        message: { referenced_message: { content: '' } },
        channel_id: 'ch-none',
        data: {},
      }),
    ).toBeNull()
  })

  it('uses channel history for previous messages with bot filtering', async () => {
    process.env.DISCORD_APPLICATION_ID = 'app-id'

    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify([
          { content: 'bot message', author: { id: 'app-id' } },
          { content: 'human message', author: { id: 'u1', username: 'human' } },
        ]),
        { status: 200 },
      ),
    )
    expect(await resolveMessageForSave({ channel_id: 'hist', data: {} })).toEqual({
      content: 'human message',
      authorName: 'human',
      sourceDesc: 'Previous message by @human',
    })

    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify([
          { content: 'human message', author: { id: 'u1', username: 'human' } },
        ]),
        { status: 200 },
      ),
    )
    expect(await resolveMessageForSave({ channel_id: 'hist', data: {} })).toEqual({
      content: 'human message',
      authorName: 'human',
      sourceDesc: 'Previous message by @human',
    })

    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify([
          { content: 'bot only', author: { id: 'app-id' } },
        ]),
        { status: 200 },
      ),
    )
    expect(await resolveMessageForSave({ channel_id: 'hist', data: {} })).toBeNull()

    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify([
          {
            content: 'human',
            author: { id: 'u1' },
            referenced_message: { content: 'quoted', author: { username: 'q' } },
          },
        ]),
        { status: 200 },
      ),
    )
    expect(await resolveMessageForSave({ channel_id: 'hist', data: {} })).toEqual({
      content: 'quoted',
      authorName: 'q',
      sourceDesc: 'Replied message by @q',
    })

    delete process.env.DISCORD_APPLICATION_ID
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify([
          { content: '', author: { id: 'u1' }, attachments: [{ url: 'https://cdn.example/a' }] },
        ]),
        { status: 200 },
      ),
    )
    expect(await resolveMessageForSave({ channel_id: 'hist', data: {} })).toEqual({
      content: 'https://cdn.example/a',
      authorName: 'user',
      sourceDesc: 'Previous message by @user',
    })

    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify([
          { content: 'flagged', author: { id: 'u1', bot: true, username: 'flagged' } },
          { content: '', author: { id: 'u2' } },
        ]),
        { status: 200 },
      ),
    )
    process.env.DISCORD_APPLICATION_ID = 'app-id'
    expect(await resolveMessageForSave({ channel_id: 'hist', data: {} })).toEqual({
      content: 'flagged',
      authorName: 'flagged',
      sourceDesc: 'Previous message by @flagged',
    })

    fetchMock.mockResolvedValueOnce(new Response('', { status: 500 }))
    expect(await resolveMessageForSave({ channel_id: 'hist', data: {} })).toBeNull()

    fetchMock.mockRejectedValueOnce(new Error('network'))
    expect(await resolveMessageForSave({ channel_id: 'hist', data: {} })).toBeNull()

    expect(await resolveMessageForSave({ channel_id: 'hist', data: {} })).toBeNull()
  })
})

describe('discord component interactions', () => {
  async function link(callerId: string, userId = 'u1', name = 'Tester', extra?: Record<string, unknown>) {
    await linkDiscordUserAccount(callerId, userId, name)
    if (extra?.workspace) {
      await setDiscordActiveWorkspace(callerId, extra.workspace as { id: string; name: string })
    }
  }

  async function component(
    data: Record<string, unknown>,
    options: { callerId?: string; name?: string; messageFlags?: number; interactionAuthorId?: string } = {},
  ) {
    const callerId = options.callerId ?? 'comp-caller'
    const body = {
      type: 3,
      user: { id: callerId, username: options.name ?? 'Tester' },
      data,
      message: {
        flags: options.messageFlags ?? 0,
        interaction_metadata: options.interactionAuthorId
          ? { user: { id: options.interactionAuthorId } }
          : undefined,
      },
    }
    return postJson(body)
  }

  it('renders dashboard, modal, ephemeral, and cross-user guards', async () => {
    const main = await component({ custom_id: 'btn_main' })
    expect(main.body.type).toBe(4)
    expect(main.body.data.flags).toBe(64)
    expect(main.body.data.embeds[0].title).toContain('Workspace Dashboard')
    expect(main.body.data.embeds[0].description).toContain('Type `/pair`')

    await link('comp-linked')
    const linkedMain = await component(
      { values: ['val_main'] },
      { callerId: 'comp-linked', name: 'Linked', messageFlags: 64 },
    )
    expect(linkedMain.body.type).toBe(7)
    expect(linkedMain.body.data.flags).toBe(64)
    expect(linkedMain.body.data.embeds[0].description).toContain('Account Connected')
    expect(linkedMain.body.data.components[1].components[4].url).toBe('https://kylrix.tech/app')

    const existingEphemeral = await component(
      { custom_id: 'btn_main' },
      { callerId: 'comp-linked', messageFlags: 64 },
    )
    expect(existingEphemeral.body.type).toBe(7)

    const crossUser = await component(
      { custom_id: 'btn_main' },
      { callerId: 'comp-linked', interactionAuthorId: 'someone-else' },
    )
    expect(crossUser.body.data.content).toContain("another user's")

    const sameUser = await component(
      { custom_id: 'btn_main' },
      { callerId: 'comp-linked', interactionAuthorId: 'comp-linked' },
    )
    expect(sameUser.body.data.embeds).toHaveLength(1)

    const fallbackAuthor = await component(
      { custom_id: 'btn_main' },
      { callerId: 'comp-linked' },
    )
    expect(fallbackAuthor.body.type).toBe(4)
  })

  it('handles ideas and goals component views for linked and guest users', async () => {
    const guestIdeas = await component({ custom_id: 'btn_ideas' }, { callerId: 'guest-comp' })
    expect(guestIdeas.body.data.content).toContain('not connected')

    const guestGoals = await component({ values: ['val_goals'] }, { callerId: 'guest-comp' })
    expect(guestGoals.body.data.content).toContain('not connected')

    await link('ideas-comp')
    mocks.apiListIdeas.mockResolvedValueOnce([
      { id: 'i1', title: '', content: 'line1\nline2' },
      { id: 'i2', title: 'Second', content: '' },
    ])
    const ideas = await component(
      { custom_id: 'btn_notes' },
      { callerId: 'ideas-comp', name: 'Lister' },
    )
    expect(ideas.body.data.embeds[0].fields[0].name).toBe('1. Untitled')
    expect(ideas.body.data.embeds[0].fields[0].value).toContain('line1 line2')
    expect(ideas.body.data.embeds[0].fields[1].value).toContain('No content')

    mocks.apiListIdeas.mockResolvedValueOnce([])
    const emptyIdeas = await component(
      { values: ['val_notes'] },
      { callerId: 'ideas-comp' },
    )
    expect(emptyIdeas.body.data.embeds[0].fields[0].name).toBe('No Ideas Found')

    mocks.apiListIdeas.mockImplementationOnce(() => Promise.reject(new Error('fail')))
    const failedIdeas = await component(
      { values: ['val_ideas'] },
      { callerId: 'ideas-comp' },
    )
    expect(failedIdeas.body.data.embeds[0].fields[0].name).toBe('No Ideas Found')

    mocks.apiListGoals.mockResolvedValueOnce([
      { id: 'g1', title: 'Done goal', description: '', status: 'done' },
      { id: 'g2', title: '', description: '', status: 'todo' },
      { id: 'g3', title: 'Extra', description: '', status: 'todo' },
    ])
    const goals = await component(
      { custom_id: 'btn_goals' },
      { callerId: 'ideas-comp' },
    )
    expect(goals.body.data.embeds[0].fields[0].name).toContain('✅')
    expect(goals.body.data.embeds[0].fields[1].name).toContain('⏳')
    expect(goals.body.data.embeds[0].fields[1].name).toContain('Goal')
    expect(goals.body.data.components).toHaveLength(3)

    mocks.apiListGoals.mockResolvedValueOnce([])
    const emptyGoals = await component(
      { values: ['val_goals'] },
      { callerId: 'ideas-comp' },
    )
    expect(emptyGoals.body.data.embeds[0].fields[0].name).toBe('No Goals Found')

    mocks.apiListGoals.mockImplementationOnce(() => Promise.reject(new Error('fail')))
    const failedGoals = await component(
      { custom_id: 'btn_goals' },
      { callerId: 'ideas-comp' },
    )
    expect(failedGoals.body.data.embeds[0].fields[0].name).toBe('No Goals Found')
  })

  it('switches and lists workspaces from component interactions', async () => {
    await link('ws-comp', 'u-ws', 'WS User')
    mocks.apiListWorkspaces.mockResolvedValue([
      { id: 'ws1', name: 'Alpha Workspace' },
      { id: 'ws2', name: '' },
      { id: 'ws3', name: 'Gamma' },
    ])

    const list = await component(
      { custom_id: 'btn_workspaces' },
      { callerId: 'ws-comp' },
    )
    expect(list.body.data.embeds[0].description).toContain('Personal Workspace')

    const switchByValue = await component(
      { values: ['ws_switch:ws1'] },
      { callerId: 'ws-comp' },
    )
    expect(switchByValue.body.data.embeds[0].description).toContain('Alpha Workspace')
    expect(getDiscordActiveWorkspace('ws-comp')).toEqual({ id: 'ws1', name: 'Alpha Workspace' })

    const switchByName = await component(
      { custom_id: 'select_switch_workspace', values: ['ws_switch:alpha workspace'] },
      { callerId: 'ws-comp' },
    )
    expect(switchByName.body.data.embeds[0].fields[0].name).toContain('[ACTIVE]')

    const switchById = await component(
      { custom_id: 'ws_switch:ws3' },
      { callerId: 'ws-comp' },
    )
    expect(getDiscordActiveWorkspace('ws-comp')).toEqual({ id: 'ws3', name: 'Gamma' })

    const switchNoMatch = await component(
      { values: ['ws_switch:missing'] },
      { callerId: 'ws-comp' },
    )
    expect(getDiscordActiveWorkspace('ws-comp')).toEqual({ id: 'ws3', name: 'Gamma' })
    expect(switchNoMatch.body.data.embeds[0].description).toContain('Gamma')

    const personal = await component(
      { values: ['ws_switch:personal'] },
      { callerId: 'ws-comp' },
    )
    expect(personal.body.data.embeds[0].description).toContain('Personal Workspace')
    expect(getDiscordActiveWorkspace('ws-comp')).toBeNull()

    const defaultWs = await component(
      { custom_id: 'ws_switch:default' },
      { callerId: 'ws-comp' },
    )
    expect(defaultWs.body.data.embeds[0].description).toContain('Personal Workspace')

    // Active workspace not present in fetched list falls back to its id.
    await setDiscordActiveWorkspace('ws-comp', { id: 'ghost', name: 'Ghost' })
    mocks.apiListWorkspaces.mockResolvedValueOnce([])
    const ghost = await component(
      { values: ['ws_switch:'] },
      { callerId: 'ws-comp' },
    )
    expect(ghost.body.data.embeds[0].description).toContain('ghost')

    mocks.apiListWorkspaces.mockImplementationOnce(() => Promise.reject(new Error('fail')))
    const failedList = await component(
      { custom_id: 'btn_workspaces' },
      { callerId: 'ws-comp' },
    )
    expect(failedList.body.data.embeds[0].fields[0].name).toBe('Personal Workspace')
  })

  it('renders settings, pairing, disconnect, and item actions', async () => {
    await link('act-comp', 'u-act', 'Actor')

    mocks.apiProfile.mockResolvedValueOnce(null)
    mocks.apiBillingStatus.mockRejectedValueOnce(new Error('fail'))
    const guestSettings = await component(
      { custom_id: 'btn_settings' },
      { callerId: 'act-comp' },
    )
    expect(guestSettings.body.data.embeds[0].fields[0].value).toBe('FREE')
    expect(guestSettings.body.data.embeds[0].fields[1].value).toContain('Connected')

    mocks.apiProfile.mockResolvedValueOnce({ tier: 'PRO' })
    mocks.apiBillingStatus.mockResolvedValueOnce(null)
    const proSettings = await component(
      { values: ['val_settings'] },
      { callerId: 'act-comp' },
    )
    expect(proSettings.body.data.embeds[0].fields[0].value).toBe('PRO')

    mocks.requestPairing.mockResolvedValueOnce({
      userCode: 'CODE-2',
      deviceCode: 'DEV-2',
      verificationUriComplete: 'https://pair.example',
    })
    const pair = await component(
      { custom_id: 'btn_pair' },
      { callerId: 'act-comp' },
    )
    expect(pair.body.data.embeds[0].fields[0].value).toContain('CODE-2')

    mocks.requestPairing.mockRejectedValueOnce(new Error('pair down'))
    const pairFail = await component(
      { values: ['val_pair'] },
      { callerId: 'act-comp' },
    )
    expect(pairFail.body.data.content).toContain('pair down')

    mocks.requestPairing.mockRejectedValueOnce('not-error')
    const pairFailFallback = await component(
      { custom_id: 'btn_pair' },
      { callerId: 'act-comp' },
    )
    expect(pairFailFallback.body.data.content).toContain('Error')

    mocks.apiGetIdea.mockResolvedValueOnce({ id: 'idea-a', title: '', content: '' })
    const readIdea = await component(
      { custom_id: 'read_idea:idea-a' },
      { callerId: 'act-comp' },
    )
    expect(readIdea.body.data.embeds[0].title).toContain('Untitled Idea')
    expect(readIdea.body.data.embeds[0].description).toBe('*(No content)*')

    mocks.apiGetIdea.mockResolvedValueOnce({ id: 'idea-b', title: 'B', content: 'Body' })
    const readNote = await component(
      { custom_id: 'read_note:idea-b' },
      { callerId: 'act-comp' },
    )
    expect(readNote.body.data.embeds[0].description).toBe('Body')

    mocks.apiGetIdea.mockRejectedValueOnce(new Error('gone'))
    const readFail = await component(
      { custom_id: 'read_idea:missing' },
      { callerId: 'act-comp' },
    )
    expect(readFail.body.data.content).toContain('gone')

    const deleteIdea = await component(
      { custom_id: 'del_idea:idea-a' },
      { callerId: 'act-comp' },
    )
    expect(deleteIdea.body.data.embeds[0].title).toContain('Idea Deleted')
    expect(mocks.apiDeleteIdea).toHaveBeenCalledWith('u-act', 'idea-a')

    const deleteNote = await component(
      { custom_id: 'del_note:idea-b' },
      { callerId: 'act-comp' },
    )
    expect(deleteNote.body.data.embeds[0].title).toContain('Idea Deleted')

    mocks.apiDeleteIdea.mockRejectedValueOnce(new Error('del fail'))
    const deleteFail = await component(
      { custom_id: 'del_idea:bad' },
      { callerId: 'act-comp' },
    )
    expect(deleteFail.body.data.content).toContain('del fail')

    mocks.apiUpdateGoal.mockResolvedValueOnce({ id: 'g1', title: '' })
    const doneGoal = await component(
      { custom_id: 'done_goal:g1' },
      { callerId: 'act-comp' },
    )
    expect(doneGoal.body.data.embeds[0].description).toContain('Goal')

    mocks.apiUpdateGoal.mockRejectedValueOnce(new Error('upd fail'))
    const doneGoalFail = await component(
      { custom_id: 'done_goal:g2' },
      { callerId: 'act-comp' },
    )
    expect(doneGoalFail.body.data.content).toContain('upd fail')

    const delGoal = await component(
      { custom_id: 'del_goal:g1' },
      { callerId: 'act-comp' },
    )
    expect(delGoal.body.data.embeds[0].title).toContain('Goal Deleted')

    mocks.apiDeleteGoal.mockRejectedValueOnce(new Error('goal del fail'))
    const delGoalFail = await component(
      { custom_id: 'del_goal:g2' },
      { callerId: 'act-comp' },
    )
    expect(delGoalFail.body.data.content).toContain('goal del fail')

    const unlink = await component(
      { custom_id: 'btn_unlink' },
      { callerId: 'act-comp' },
    )
    expect(unlink.body.data.embeds[0].description).toContain('Type `/pair`')
    expect(getDiscordActiveWorkspace('act-comp')).toBeNull()
  })

  it('handles search selects, pairing checks, share picks, and fallbacks', async () => {
    await link('search-comp', 'u-sc', 'Search User')

    mocks.apiGetIdea.mockResolvedValueOnce({ id: 'idea-s', title: 'S', content: 'C' })
    const pickIdea = await component(
      { custom_id: 'kylrix_search_select', values: ['search_pick_idea:idea-s'] },
      { callerId: 'search-comp' },
    )
    expect(pickIdea.body.data.embeds[0].title).toContain('S')

    mocks.apiGetIdea.mockResolvedValueOnce({ id: 'idea-n', title: '', content: '' })
    const pickNote = await component(
      { values: ['search_pick_note:idea-n'] },
      { callerId: 'search-comp' },
    )
    expect(pickNote.body.data.embeds[0].title).toContain('Untitled Idea')
    expect(pickNote.body.data.embeds[0].description).toBe('*(No content)*')

    mocks.apiGetIdea.mockRejectedValueOnce(new Error('nope'))
    const pickIdeaFail = await component(
      { values: ['search_pick_idea:bad'] },
      { callerId: 'search-comp' },
    )
    expect(pickIdeaFail.body.data.content).toContain('nope')

    mocks.apiGetGoal.mockResolvedValueOnce({ id: 'goal-d', title: '', description: '', status: 'done' })
    const pickGoalDone = await component(
      { values: ['search_pick_goal:goal-d'] },
      { callerId: 'search-comp' },
    )
    expect(pickGoalDone.body.data.embeds[0].title).toContain('✅')
    expect(pickGoalDone.body.data.embeds[0].description).toBe('*(No description)*')

    mocks.apiGetGoal.mockResolvedValueOnce({ id: 'goal-t', title: 'Todo', description: 'D', status: 'todo' })
    const pickGoalTodo = await component(
      { values: ['search_pick_goal:goal-t'] },
      { callerId: 'search-comp' },
    )
    expect(pickGoalTodo.body.data.embeds[0].title).toContain('🎯')

    mocks.apiGetGoal.mockRejectedValueOnce(new Error('goal gone'))
    const pickGoalFail = await component(
      { values: ['search_pick_goal:bad'] },
      { callerId: 'search-comp' },
    )
    expect(pickGoalFail.body.data.content).toContain('goal gone')

    const searchUnknown = await component(
      { custom_id: 'kylrix_search_select', values: ['other:value'] },
      { callerId: 'search-comp' },
    )
    expect(searchUnknown.body.data.embeds[0].title).toContain('Workspace Dashboard')

    mocks.peekPairingStatus.mockResolvedValueOnce({ status: 'approved', userId: 'u-paired' })
    const approved = await component(
      { custom_id: 'check_pair:device-1' },
      { callerId: 'pair-check' },
    )
    expect(approved.body.data.embeds[0].title).toContain('Paired')
    expect(getDiscordActiveWorkspace('pair-check')).toBeNull()

    mocks.peekPairingStatus.mockResolvedValueOnce({ status: 'approved' })
    const approvedNoUser = await component(
      { custom_id: 'check_pair:device-2' },
      { callerId: 'pair-check' },
    )
    expect(approvedNoUser.body.data.embeds[0].title).toContain('Expired')

    mocks.peekPairingStatus.mockResolvedValueOnce({ status: 'pending' })
    const pending = await component(
      { custom_id: 'check_pair:device-3' },
      { callerId: 'pair-check' },
    )
    expect(pending.body.data.embeds[0].title).toContain('Waiting')

    mocks.peekPairingStatus.mockResolvedValueOnce({ status: 'expired' })
    const expired = await component(
      { custom_id: 'check_pair:device-4' },
      { callerId: 'pair-check' },
    )
    expect(expired.body.data.embeds[0].title).toContain('Expired')

    mocks.peekPairingStatus.mockRejectedValueOnce(new Error('peek fail'))
    const checkFail = await component(
      { custom_id: 'check_pair:device-5' },
      { callerId: 'pair-check' },
    )
    expect(checkFail.body.data.content).toContain('peek fail')

    const shareVault = await component(
      { custom_id: 'share_pick:vault:v1' },
      { callerId: 'search-comp' },
    )
    expect(shareVault.body.data.content).toContain('Vault links')

    const shareIdea = await component(
      { custom_id: 'share_pick:' },
      { callerId: 'search-comp' },
    )
    expect(shareIdea.body.data.embeds[0].title).toContain('Idea')

    const shareGoal = await component(
      { custom_id: 'share_pick:goal:g1' },
      { callerId: 'search-comp' },
    )
    expect(shareGoal.body.data.embeds[0].title).toContain('Goal')

    const shareWorkspace = await component(
      { custom_id: 'share_pick:workspace:w1' },
      { callerId: 'search-comp' },
    )
    expect(shareWorkspace.body.data.embeds[0].title).toContain('Workspace')

    const unknown = await component(
      { custom_id: 'unknown_action' },
      { callerId: 'search-comp' },
    )
    expect(unknown.body.data.embeds[0].title).toContain('Workspace Dashboard')
  })
})

describe('discord command interactions', () => {
  async function command(
    name: string,
    options: Array<{ name: string; value: unknown }> = [],
    extra: Record<string, unknown> = {},
    opts: { callerId?: string; name?: string; data?: Record<string, unknown> } = {},
  ) {
    const callerId = opts.callerId ?? 'cmd-caller'
    const { data: extraData, ...restExtra } = extra as { data?: Record<string, unknown> }
    return postJson({
      type: 2,
      user: { id: callerId, username: opts.name ?? 'Commander' },
      data: { name, options, ...(opts.data ?? {}), ...(extraData ?? {}) },
      ...restExtra,
    })
  }

  it('handles context-menu save commands and save/share command errors', async () => {
    await linkDiscordUserAccount('cmd-save', 'u-save', 'Saver')

    const noTarget = await command('Save as Idea', [], { data: { type: 3, target_id: 'missing' } })
    expect(noTarget.body.data.content).toContain('no text')

    const emptyTarget = await command(
      'save_as_idea',
      [],
      { data: { type: 3, target_id: 'm1', resolved: { messages: { m1: { content: '', attachments: [] } } } } },
    )
    expect(emptyTarget.body.data.content).toContain('no text')

    const normal = await command(
      'Save as Idea',
      [],
      { data: { type: 3, target_id: 'm1', resolved: { messages: { m1: { content: 'Short saved content' } } } } },
      { callerId: 'cmd-save' },
    )
    expect(normal.body.data.embeds[0].title).toContain('Idea Saved from Message')
    expect(normal.body.data.embeds[0].description).toContain('> Short saved content')

    const shareLong = await command(
      'Save & Share',
      [],
      {
        data: {
          type: 3,
          target_id: 'm1',
          resolved: { messages: { m1: { content: 'X'.repeat(260) } } },
        },
      },
      { callerId: 'cmd-save' },
    )
    expect(shareLong.body.data.embeds[0].title).toContain('Saved & Shared')
    expect(shareLong.body.data.embeds[0].description).toContain('...')

    const saveLong = await command(
      'save_and_share',
      [],
      {
        data: {
          type: 3,
          target_id: 'm1',
          resolved: { messages: { m1: { content: 'Y'.repeat(400) } } },
        },
      },
      { callerId: 'cmd-save' },
    )
    expect(saveLong.body.data.embeds[0].description).toContain('...')

    mocks.apiCreateIdea.mockRejectedValueOnce(new Error('save fail'))
    const fail = await command(
      'Save as Idea',
      [],
      {
        data: {
          type: 3,
          target_id: 'm1',
          resolved: { messages: { m1: { content: 'content', attachments: [{ url: 'https://cdn.example/x' }] } } },
        },
      },
      { callerId: 'cmd-save' },
    )
    expect(fail.body.data.content).toContain('save fail')

    mocks.apiCreateIdea.mockRejectedValueOnce('non-error')
    const failFallback = await command(
      'Save as Idea',
      [],
      { data: { type: 3, target_id: 'm1', resolved: { messages: { m1: { content: 'content' } } } } },
      { callerId: 'cmd-save' },
    )
    expect(failFallback.body.data.content).toContain('Error')

    const attachmentOnly = await command(
      'Save as Idea',
      [],
      { data: { type: 3, target_id: 'm1', resolved: { messages: { m1: { attachments: [{ url: 'https://cdn.example/a' }] } } } } },
      { callerId: 'cmd-save' },
    )
    expect(attachmentOnly.body.data.embeds[0].description).toContain('https://cdn.example/a')

    const menu = await command('menu', [], {}, { callerId: 'cmd-save' })
    expect(menu.body.data.embeds[0].title).toContain('Workspace Dashboard')

    const help = await command('help', [], {}, { callerId: 'cmd-save' })
    expect(help.body.data.embeds[0].title).toContain('Workspace Dashboard')

    const unknownCommand = await command('unknown', [], {}, { callerId: 'cmd-save' })
    expect(unknownCommand.body.data.embeds[0].title).toContain('Workspace Dashboard')
  })

  it('handles ideas list and create commands', async () => {
    const guestIdeas = await command('ideas', [], {}, { callerId: 'cmd-guest-ideas' })
    expect(guestIdeas.body.data.content).toContain('not connected')

    const guestNoteCreate = await command('idea', [{ name: 'title', value: 'T' }], {}, { callerId: 'cmd-guest-ideas' })
    expect(guestNoteCreate.body.data.content).toContain('not connected')

    await linkDiscordUserAccount('cmd-ideas', 'u-ideas', 'Ideas User')
    mocks.apiListIdeas.mockResolvedValueOnce([
      { id: 'i1', title: 'One', content: 'Body' },
    ])
    const list = await command('ideas', [], {}, { callerId: 'cmd-ideas' })
    expect(list.body.data.embeds[0].fields[0].name).toContain('One')

    mocks.apiListIdeas.mockImplementationOnce(() => Promise.reject(new Error('fail')))
    const listFail = await command('notes', [], {}, { callerId: 'cmd-ideas' })
    expect(listFail.body.data.embeds[0].fields[0].name).toBe('No Ideas Found')

    const created = await command(
      'idea',
      [
        { name: 'title', value: 'My Idea' },
        { name: 'content', value: 'Some content' },
      ],
      {},
      { callerId: 'cmd-ideas' },
    )
    expect(mocks.apiCreateIdea).toHaveBeenLastCalledWith('u-ideas', {
      title: 'My Idea',
      content: 'Some content',
    })
    expect(created.body.data.embeds[0].description).toContain('Some content')

    const createdDefaults = await command('note', [], {}, { callerId: 'cmd-ideas' })
    expect(createdDefaults.body.data.embeds[0].description).toBe('*(No content)*')

    mocks.apiCreateIdea.mockRejectedValueOnce(new Error('create fail'))
    const createFail = await command('idea', [{ name: 'title', value: 'X' }], {}, { callerId: 'cmd-ideas' })
    expect(createFail.body.data.content).toContain('create fail')
  })

  it('handles the save command across inputs and failures', async () => {
    await linkDiscordUserAccount('cmd-save-cmd', 'u-save-cmd', 'Saver')

    const none = await command('save', [], {}, { callerId: 'cmd-save-cmd' })
    expect(none.body.data.content).toContain('Could not find a message')

    const direct = await command(
      'save',
      [
        { name: 'message', value: 'Direct text' },
        { name: 'title', value: 'Custom Title' },
      ],
      {},
      { callerId: 'cmd-save-cmd' },
    )
    expect(mocks.apiCreateIdea).toHaveBeenLastCalledWith('u-save-cmd', {
      title: 'Custom Title',
      content: 'Direct text',
    })
    expect(direct.body.data.embeds[0].fields[0].value).toBe('Commander')

    const contentOption = await command(
      'save',
      [{ name: 'content', value: 'Content option' }],
      {},
      { callerId: 'cmd-save-cmd' },
    )
    expect(contentOption.body.data.embeds[0].description).toContain('Content option')

    const textOption = await command(
      'save',
      [{ name: 'text', value: 'Text option' }],
      {},
      { callerId: 'cmd-save-cmd' },
    )
    expect(textOption.body.data.embeds[0].description).toContain('Text option')

    const long = await command(
      'save',
      [{ name: 'message', value: 'Z'.repeat(300) }],
      { data: { resolved: { messages: { m1: { content: 'ignored' } } } } },
      { callerId: 'cmd-save-cmd' },
    )
    expect(long.body.data.embeds[0].description).toContain('...')

    mocks.apiCreateIdea.mockRejectedValueOnce(new Error('save failure'))
    const fail = await command(
      'save',
      [{ name: 'message', value: 'Hello' }],
      {},
      { callerId: 'cmd-save-cmd' },
    )
    expect(fail.body.data.content).toContain('save failure')

    const resolvedAuthor = await command(
      'save',
      [{ name: 'message', value: 'https://discord.com/channels/1/2/3' }],
      {},
      { callerId: 'cmd-save-cmd' },
    )
    // No DISCORD_BOT_TOKEN set in env; direct text fallback.
    expect(resolvedAuthor.body.data.embeds[0].fields[1].value).toBe('Direct text input')
  })

  it('handles idea read and delete commands with matches and failures', async () => {
    await linkDiscordUserAccount('cmd-read', 'u-read', 'Reader')
    mocks.apiListIdeas.mockResolvedValue([])

    const missingRead = await command('idea_read', [], {}, { callerId: 'cmd-read' })
    expect(missingRead.body.data.content).toContain('required')

    mocks.apiGetIdea
      .mockResolvedValueOnce({ id: 'idea-exact', title: '', content: 'Body' })
      .mockResolvedValueOnce({ id: 'idea-exact', title: '', content: 'Body' })
    const exactRead = await command('idea_read', [{ name: 'id', value: 'idea-exact' }], {}, { callerId: 'cmd-read' })
    expect(exactRead.body.data.embeds[0].title).toContain('Untitled Idea')

    mocks.apiGetIdea
      .mockResolvedValueOnce({ id: 'idea-empty', title: 'Named', content: '' })
      .mockResolvedValueOnce({ id: 'idea-empty', title: 'Named', content: '' })
    const exactNoteRead = await command('note_read', [{ name: 'id', value: 'idea-empty' }], {}, { callerId: 'cmd-read' })
    expect(exactNoteRead.body.data.embeds[0].description).toBe('*(No content)*')

    mocks.apiGetIdea.mockRejectedValue(new Error('not found'))
    mocks.apiGetGoal.mockRejectedValue(new Error('not found'))
    mocks.apiListIdeas.mockResolvedValueOnce([
      { id: 'i-match', title: 'A very long idea title for truncation', content: 'preview content' },
      { id: 'i-match-2', title: 'another idea', content: '' },
    ])
    const matchesRead = await command('idea_read', [{ name: 'id', value: 'idea' }], {}, { callerId: 'cmd-read' })
    expect(matchesRead.body.data.embeds[0].title).toContain('Close Matches')
    expect(matchesRead.body.data.components[0].components[0].label).toContain('...')

    mocks.apiListIdeas.mockResolvedValueOnce([{ id: 'x', title: 'Other', content: '' }])
    const noMatches = await command('idea_read', [{ name: 'id', value: 'zzz' }], {}, { callerId: 'cmd-read' })
    expect(noMatches.body.data.content).toContain('No ideas found')

    // Error path: row accessor throws inside search/filter.
    mocks.apiListIdeas.mockResolvedValueOnce([
      Object.defineProperty({ id: 'boom' }, 'title', {
        get() {
          throw new Error('read boom')
        },
      }),
    ])
    const readCatch = await command('idea_read', [{ name: 'id', value: 'boom' }], {}, { callerId: 'cmd-read' })
    expect(readCatch.body.data.content).toContain('read boom')

    const missingDelete = await command('idea_delete', [], {}, { callerId: 'cmd-read' })
    expect(missingDelete.body.data.content).toContain('required')

    mocks.apiListIdeas.mockResolvedValueOnce([{ id: 'del1', title: 'Delete Me', content: '' }])
    const exactDelete = await command('idea_delete', [{ name: 'id', value: 'del1' }], {}, { callerId: 'cmd-read' })
    expect(exactDelete.body.data.embeds[0].description).toContain('Delete Me')

    mocks.apiListIdeas.mockResolvedValueOnce([
      { id: 'd2', title: 'A very long title for delete truncation', content: 'preview' },
      { id: 'd3', title: 'delete this other one', content: '' },
    ])
    const matchDelete = await command('note_delete', [{ name: 'id', value: 'delete' }], {}, { callerId: 'cmd-read' })
    expect(matchDelete.body.data.embeds[0].title).toContain('Close Matches to Delete')
    expect(matchDelete.body.data.components[0].components.some((c: any) => c.label.includes('...'))).toBe(true)

    mocks.apiListIdeas.mockResolvedValueOnce([{ id: 'x', title: 'Nothing', content: '' }])
    const noMatchDelete = await command('idea_delete', [{ name: 'id', value: 'nomatch' }], {}, { callerId: 'cmd-read' })
    expect(noMatchDelete.body.data.content).toContain('No ideas found')

    mocks.apiDeleteIdea.mockRejectedValueOnce(new Error('delete boom'))
    mocks.apiListIdeas.mockResolvedValueOnce([{ id: 'del2', title: 'Delete Two', content: '' }])
    const deleteCatch = await command('idea_delete', [{ name: 'id', value: 'del2' }], {}, { callerId: 'cmd-read' })
    expect(deleteCatch.body.data.content).toContain('delete boom')
  })

  it('handles goals list, create, complete, and delete commands', async () => {
    const guestList = await command('goals', [], {}, { callerId: 'cmd-goals-guest' })
    expect(guestList.body.data.content).toContain('not connected')
    const guestCreate = await command('goal', [], {}, { callerId: 'cmd-goals-guest' })
    expect(guestCreate.body.data.content).toContain('not connected')

    await linkDiscordUserAccount('cmd-goals', 'u-goals', 'Goals User')
    mocks.apiListGoals.mockResolvedValueOnce([
      { id: 'g1', title: 'Done', description: '', status: 'done' },
      { id: 'g2', title: 'Open', description: '', status: 'todo' },
    ])
    const goals = await command('goals', [], {}, { callerId: 'cmd-goals' })
    expect(goals.body.data.embeds[0].fields[0].name).toContain('✅')

    mocks.apiListGoals.mockImplementationOnce(() => Promise.reject(new Error('fail')))
    const goalsFail = await command('goals', [], {}, { callerId: 'cmd-goals' })
    expect(goalsFail.body.data.embeds[0].fields[0].name).toBe('No Goals Found')

    const created = await command('goal', [{ name: 'title', value: 'Ship It' }], {}, { callerId: 'cmd-goals' })
    expect(created.body.data.embeds[0].description).toBe('Goal added to your list.')

    await setDiscordActiveWorkspace('cmd-goals', { id: 'ws-goals', name: 'Goals WS' })
    const createdWs = await command('goal', [], {}, { callerId: 'cmd-goals' })
    expect(createdWs.body.data.embeds[0].description).toContain('Goals WS')

    mocks.apiCreateGoal.mockRejectedValueOnce(new Error('goal create fail'))
    const createFail = await command('goal', [{ name: 'title', value: 'X' }], {}, { callerId: 'cmd-goals' })
    expect(createFail.body.data.content).toContain('goal create fail')

    const missingDone = await command('goal_done', [], {}, { callerId: 'cmd-goals' })
    expect(missingDone.body.data.content).toContain('required')

    mocks.apiListGoals.mockReset()
    mocks.apiGetGoal.mockRejectedValue(new Error('nope'))
    mocks.apiListIdeas.mockResolvedValue([])
    mocks.apiListGoals.mockResolvedValue([{ id: 'g-done', title: 'Finish', description: '', status: 'todo' }])
    mocks.apiUpdateGoal.mockResolvedValueOnce({ id: 'g-done', title: '' })
    const doneExact = await command('goal_done', [{ name: 'id', value: 'g-done' }], {}, { callerId: 'cmd-goals' })
    expect(doneExact.body.data.embeds[0].description).toContain('Goal')

    mocks.apiListGoals.mockResolvedValueOnce([
      { id: 'g-long', title: 'A very long goal title for truncation', description: 'details', status: 'todo' },
      { id: 'g-short', title: 'another goal short', description: '', status: 'todo' },
    ])
    const doneMatches = await command('goal_done', [{ name: 'id', value: 'goal' }], {}, { callerId: 'cmd-goals' })
    expect(doneMatches.body.data.embeds[0].title).toContain('Close Matches')

    mocks.apiListGoals.mockResolvedValueOnce([{ id: 'g-none', title: 'Other', description: '', status: 'todo' }])
    const doneNone = await command('goal_done', [{ name: 'id', value: 'zzz' }], {}, { callerId: 'cmd-goals' })
    expect(doneNone.body.data.content).toContain('No goals found')

    mocks.apiUpdateGoal.mockRejectedValueOnce(new Error('update boom'))
    mocks.apiListGoals.mockResolvedValueOnce([{ id: 'g-err', title: 'Err', description: '', status: 'todo' }])
    const doneCatch = await command('goal_done', [{ name: 'id', value: 'g-err' }], {}, { callerId: 'cmd-goals' })
    expect(doneCatch.body.data.content).toContain('update boom')

    const missingDelete = await command('goal_delete', [], {}, { callerId: 'cmd-goals' })
    expect(missingDelete.body.data.content).toContain('required')

    mocks.apiListGoals.mockResolvedValueOnce([{ id: 'g-del', title: 'Delete Goal', description: '', status: 'todo' }])
    const exactDelete = await command('goal_delete', [{ name: 'id', value: 'g-del' }], {}, { callerId: 'cmd-goals' })
    expect(exactDelete.body.data.embeds[0].description).toContain('Delete Goal')

    mocks.apiListGoals.mockResolvedValueOnce([
      { id: 'g-del2', title: 'A very long goal title for delete truncation', description: '', status: 'todo' },
      { id: 'g-del3', title: 'delete another goal', description: '', status: 'todo' },
    ])
    const matchesDelete = await command('goal_delete', [{ name: 'id', value: 'delete' }], {}, { callerId: 'cmd-goals' })
    expect(matchesDelete.body.data.embeds[0].title).toContain('Close Matches to Delete')

    mocks.apiListGoals.mockResolvedValueOnce([{ id: 'g-x', title: 'Nothing', description: '', status: 'todo' }])
    const noneDelete = await command('goal_delete', [{ name: 'id', value: 'zzz' }], {}, { callerId: 'cmd-goals' })
    expect(noneDelete.body.data.content).toContain('No goals found')

    mocks.apiDeleteGoal.mockRejectedValueOnce(new Error('delete boom'))
    mocks.apiListGoals.mockResolvedValueOnce([{ id: 'g-d', title: 'Delete', description: '', status: 'todo' }])
    const deleteCatch = await command('goal_delete', [{ name: 'id', value: 'g-d' }], {}, { callerId: 'cmd-goals' })
    expect(deleteCatch.body.data.content).toContain('delete boom')
  })
})

describe('discord workspace, account, agent, and search commands', () => {
  async function command(
    name: string,
    options: Array<{ name: string; value: unknown }> = [],
    extra: Record<string, unknown> = {},
    opts: { callerId?: string; name?: string; data?: Record<string, unknown> } = {},
  ) {
    const callerId = opts.callerId ?? 'cmd-caller'
    const { data: extraData, ...restExtra } = extra as { data?: Record<string, unknown> }
    return postJson({
      type: 2,
      user: { id: callerId, username: opts.name ?? 'Commander' },
      data: { name, options, ...(opts.data ?? {}), ...(extraData ?? {}) },
      ...restExtra,
    })
  }

  it('handles workspace create, switch, delete, and list actions', async () => {
    const guest = await command('workspaces', [], {}, { callerId: 'ws-guest' })
    expect(guest.body.data.content).toContain('not connected')

    await linkDiscordUserAccount('ws-cmd', 'u-wscmd', 'WS Cmd')
    mocks.apiListWorkspaces.mockResolvedValue([
      { id: 'ws1', name: 'Alpha Workspace' },
      { id: 'ws2', name: 'Beta' },
      { id: 'ws3', name: '' },
    ])

    const listed = await command('workspaces', [], {}, { callerId: 'ws-cmd' })
    expect(listed.body.data.embeds[0].description).toContain('Personal Workspace')

    mocks.apiCreateWorkspace.mockResolvedValueOnce({ id: 'new-ws', name: '' })
    const created = await command(
      'workspaces',
      [
        { name: 'action', value: 'CREATE' },
        { name: 'name', value: 'New Workspace' },
      ],
      {},
      { callerId: 'ws-cmd' },
    )
    expect(created.body.data.embeds[0].description).toContain('New Workspace')
    expect(getDiscordActiveWorkspace('ws-cmd')).toEqual({ id: 'new-ws', name: 'New Workspace' })

    const createdWithoutName = await command(
      'workspace',
      [{ name: 'action', value: 'create' }],
      {},
      { callerId: 'ws-cmd' },
    )
    expect(createdWithoutName.body.data.embeds[0].title).toContain('Workspaces Manager')

    mocks.apiCreateWorkspace.mockRejectedValueOnce(new Error('ws create fail'))
    const createFail = await command(
      'workspaces',
      [
        { name: 'action', value: 'create' },
        { name: 'name', value: 'Broken' },
      ],
      {},
      { callerId: 'ws-cmd' },
    )
    expect(createFail.body.data.content).toContain('ws create fail')

    const personal = await command(
      'workspaces',
      [
        { name: 'action', value: 'switch' },
        { name: 'name', value: 'Personal' },
      ],
      {},
      { callerId: 'ws-cmd' },
    )
    expect(personal.body.data.embeds[0].title).toContain('Personal Workspace')
    expect(getDiscordActiveWorkspace('ws-cmd')).toBeNull()

    const defaultSwitch = await command(
      'workspaces',
      [
        { name: 'action', value: 'switch' },
        { name: 'name', value: 'default' },
      ],
      {},
      { callerId: 'ws-cmd' },
    )
    expect(defaultSwitch.body.data.embeds[0].title).toContain('Personal Workspace')

    const matchId = await command(
      'workspaces',
      [
        { name: 'action', value: 'switch' },
        { name: 'name', value: 'ws3' },
      ],
      {},
      { callerId: 'ws-cmd' },
    )
    expect(matchId.body.data.embeds[0].description).toContain('ws3')
    expect(getDiscordActiveWorkspace('ws-cmd')).toEqual({ id: 'ws3', name: 'ws3' })

    const matchInclude = await command(
      'workspaces',
      [
        { name: 'action', value: 'switch' },
        { name: 'name', value: 'alpha' },
      ],
      {},
      { callerId: 'ws-cmd' },
    )
    expect(matchInclude.body.data.embeds[0].description).toContain('Alpha Workspace')

    const switchMissing = await command(
      'workspaces',
      [
        { name: 'action', value: 'switch' },
        { name: 'name', value: 'nope' },
      ],
      {},
      { callerId: 'ws-cmd' },
    )
    expect(switchMissing.body.data.content).toContain('not found')

    const deleteMissing = await command(
      'workspaces',
      [
        { name: 'action', value: 'delete' },
        { name: 'name', value: 'nope' },
      ],
      {},
      { callerId: 'ws-cmd' },
    )
    expect(deleteMissing.body.data.content).toContain('not found')

    const deleteActive = await command(
      'workspaces',
      [
        { name: 'action', value: 'delete' },
        { name: 'name', value: 'alpha workspace' },
      ],
      {},
      { callerId: 'ws-cmd' },
    )
    expect(deleteActive.body.data.embeds[0].description).toContain('Alpha Workspace')
    expect(getDiscordActiveWorkspace('ws-cmd')).toBeNull()

    await setDiscordActiveWorkspace('ws-cmd', { id: 'ws2', name: 'Beta' })
    mocks.apiDeleteWorkspace.mockRejectedValueOnce(new Error('ws del fail'))
    const deleteFail = await command(
      'workspaces',
      [
        { name: 'action', value: 'delete' },
        { name: 'name', value: 'ws2' },
      ],
      {},
      { callerId: 'ws-cmd' },
    )
    expect(deleteFail.body.data.content).toContain('ws del fail')

    const deleteNonActive = await command(
      'workspaces',
      [
        { name: 'action', value: 'delete' },
        { name: 'name', value: 'ws1' },
      ],
      {},
      { callerId: 'ws-cmd' },
    )
    expect(deleteNonActive.body.data.embeds[0].title).toContain('Workspace Deleted')
    expect(getDiscordActiveWorkspace('ws-cmd')).toEqual({ id: 'ws2', name: 'Beta' })

    mocks.apiListWorkspaces.mockImplementationOnce(() => Promise.reject(new Error('list fail')))
    const listFail = await command(
      'workspaces',
      [{ name: 'action', value: 'list' }],
      {},
      { callerId: 'ws-cmd' },
    )
    expect(listFail.body.data.embeds[0].description).toContain('ws2')
  })

  it('handles pairing, linking, unlinking, whoami, and settings commands', async () => {
    await linkDiscordUserAccount('acct-cmd', 'u-acct', 'Acct')

    const pair = await command('pair', [], {}, { callerId: 'acct-cmd' })
    expect(pair.body.data.embeds[0].fields[0].value).toContain('CODE-1')

    mocks.requestPairing.mockRejectedValueOnce(new Error('pair down'))
    const pairFail = await command('pair', [], {}, { callerId: 'acct-cmd' })
    expect(pairFail.body.data.content).toContain('pair down')

    mocks.requestPairing.mockRejectedValueOnce('bad')
    const pairNonError = await command('pair', [], {}, { callerId: 'acct-cmd' })
    expect(pairNonError.body.data.content).toContain('Error')

    const missingToken = await command('link', [], {}, { callerId: 'acct-cmd' })
    expect(missingToken.body.data.content).toContain('Missing token')

    mocks.isBoundCollaboratorToken.mockReturnValueOnce(true)
    const scoped = await command('link', [{ name: 'token', value: 'tok' }], {}, { callerId: 'acct-cmd' })
    expect(scoped.body.data.content).toContain('Scoped keys')

    mocks.verifyBearer.mockResolvedValueOnce(null)
    const invalidToken = await command('link', [{ name: 'token', value: 'tok' }], {}, { callerId: 'acct-cmd' })
    expect(invalidToken.body.data.content).toContain('Invalid or expired token')

    mocks.verifyBearer.mockResolvedValueOnce({ userId: 'u-locked' })
    mocks.isUserLocked.mockResolvedValueOnce(true)
    const locked = await command('link', [{ name: 'token', value: 'tok' }], {}, { callerId: 'acct-cmd' })
    expect(locked.body.data.content).toContain('locked')

    mocks.verifyBearer.mockResolvedValueOnce({ userId: 'u-new' })
    const linked = await command('link', [{ name: 'token', value: 'tok' }], {}, { callerId: 'link-caller' })
    expect(linked.body.data.embeds[0].description).toContain('u-new')

    mocks.verifyBearer.mockRejectedValueOnce(new mocks.TokenRateLimitError('limit', 30))
    const rateLimit = await command('link', [{ name: 'token', value: 'tok' }], {}, { callerId: 'acct-cmd' })
    expect(rateLimit.body.data.content).toContain('in 30s')

    mocks.verifyBearer.mockRejectedValueOnce(new mocks.TokenRateLimitError('limit'))
    const rateLimitNoDelay = await command('link', [{ name: 'token', value: 'tok' }], {}, { callerId: 'acct-cmd' })
    expect(rateLimitNoDelay.body.data.content).toContain('shortly')

    mocks.verifyBearer.mockRejectedValueOnce(new Error('verify boom'))
    const verifyError = await command('link', [{ name: 'token', value: 'tok' }], {}, { callerId: 'acct-cmd' })
    expect(verifyError.body.data.content).toContain('verify boom')

    mocks.verifyBearer.mockRejectedValueOnce('raw')
    const verifyRaw = await command('link', [{ name: 'token', value: 'tok' }], {}, { callerId: 'acct-cmd' })
    expect(verifyRaw.body.data.content).toContain('Error')

    const unlinked = await command('unlink', [], {}, { callerId: 'acct-cmd' })
    expect(unlinked.body.data.embeds[0].title).toContain('Disconnected')

    mocks.apiProfile.mockResolvedValueOnce(null)
    mocks.apiBillingStatus.mockResolvedValueOnce(null)
    const guestWho = await command('whoami', [], {}, { callerId: 'acct-cmd' })
    expect(guestWho.body.data.embeds[0].fields[0].value).toContain('Not linked')
    expect(guestWho.body.data.embeds[0].fields[1].value).toContain('FREE')

    mocks.apiProfile.mockResolvedValueOnce(null)
    mocks.apiBillingStatus.mockResolvedValueOnce({ tier: 'TEAMS' })
    const linkedWho = await command('whoami', [], {}, { callerId: 'link-caller' })
    expect(linkedWho.body.data.embeds[0].fields[1].value).toContain('TEAMS')

    mocks.apiProfile.mockResolvedValueOnce({ tier: 'PRO' })
    mocks.apiBillingStatus.mockRejectedValueOnce(new Error('fail'))
    const profileWho = await command('whoami', [], {}, { callerId: 'link-caller' })
    expect(profileWho.body.data.embeds[0].fields[1].value).toContain('PRO')

    mocks.apiProfile.mockResolvedValueOnce(null)
    mocks.apiBillingStatus.mockRejectedValueOnce(new Error('fail'))
    const fallbackWho = await command('whoami', [], {}, { callerId: 'link-caller' })
    expect(fallbackWho.body.data.embeds[0].fields[1].value).toContain('FREE')

    mocks.apiProfile.mockResolvedValueOnce(null)
    mocks.apiBillingStatus.mockResolvedValueOnce(null)
    const settings = await command('settings', [], {}, { callerId: 'link-caller' })
    expect(settings.body.data.embeds[0].title).toContain('Account Settings')
  })

  it('handles agent command success and failure flows', async () => {
    await linkDiscordUserAccount('agent-cmd', 'u-agent', 'Agent User')
    await setDiscordActiveWorkspace('agent-cmd', { id: 'ws-agent', name: 'Agent WS' })

    const missing = await command('agent', [], {}, { callerId: 'agent-cmd' })
    expect(missing.body.data.content).toContain('provide a prompt')

    const guest = await command('agent', [{ name: 'prompt', value: 'Do it' }], {}, { callerId: 'agent-guest' })
    expect(guest.body.data.content).toContain('not connected')

    mocks.runAgentTask.mockResolvedValueOnce({
      success: true,
      output: 'Result output',
      provider: 'workers-ai',
      createdItems: { ideaId: 'saved-idea' },
    })
    const success = await command('agent', [{ name: 'prompt', value: 'Write things' }], {}, { callerId: 'agent-cmd' })
    expect(success.body.data.embeds[0].title).toContain('Agent WS')
    expect(success.body.data.embeds[0].description).toContain('saved-idea')
    expect(success.body.data.embeds[0].description).toContain('Workers AI')
    expect(success.body.data.components[0].components[2].url).toContain('/idea/saved-idea')

    mocks.runAgentTask.mockResolvedValueOnce({
      success: true,
      output: 'Other output',
      provider: 'openai',
    })
    const noIdea = await command('agent', [{ name: 'prompt', value: 'X'.repeat(120) }], {}, { callerId: 'agent-cmd' })
    expect(noIdea.body.data.embeds[0].description).toContain('openai')
    expect(noIdea.body.data.components[0].components[2].url).toContain('/app')

    await setDiscordActiveWorkspace('agent-cmd', null)
    mocks.runAgentTask.mockResolvedValueOnce({ success: true, output: 'Plain', provider: 'openai' })
    const plain = await command('agent', [{ name: 'prompt', value: 'Plain' }], {}, { callerId: 'agent-cmd' })
    expect(plain.body.data.embeds[0].title).toBe('🤖 Autonomous Agent Run')

    mocks.runAgentTask.mockResolvedValueOnce({ success: false, error: 'agent failed' })
    const failed = await command('agent', [{ name: 'prompt', value: 'Fail' }], {}, { callerId: 'agent-cmd' })
    expect(failed.body.data.content).toContain('agent failed')

    mocks.runAgentTask.mockResolvedValueOnce({ success: false })
    const failedDefault = await command('agent', [{ name: 'prompt', value: 'Fail' }], {}, { callerId: 'agent-cmd' })
    expect(failedDefault.body.data.content).toContain('Agent task failed.')

    mocks.runAgentTask.mockRejectedValueOnce(new Error('throw boom'))
    const thrown = await command('agent', [{ name: 'prompt', value: 'Throw' }], {}, { callerId: 'agent-cmd' })
    expect(thrown.body.data.embeds[0].description).toContain('throw boom')

    mocks.runAgentTask.mockRejectedValueOnce('raw')
    const thrownRaw = await command('agent', [{ name: 'prompt', value: 'Throw' }], {}, { callerId: 'agent-cmd' })
    expect(thrownRaw.body.data.embeds[0].description).toContain('Execution error')
  })

  it('handles search command results, empty, and failure states', async () => {
    await linkDiscordUserAccount('search-cmd', 'u-searchcmd', 'Search Cmd')
    const missing = await command('search', [], {}, { callerId: 'search-cmd' })
    expect(missing.body.data.content).toContain('required')

    const guest = await command('search', [{ name: 'query', value: 'a' }], {}, { callerId: 'search-guest' })
    expect(guest.body.data.content).toContain('not connected')

    mocks.apiListIdeas.mockResolvedValueOnce([])
    mocks.apiListGoals.mockResolvedValueOnce([])
    const none = await command('search', [{ name: 'query', value: 'zzz' }], {}, { callerId: 'search-cmd' })
    expect(none.body.data.embeds[0].title).toContain('No Results')

    mocks.apiListIdeas.mockResolvedValueOnce([
      { id: 'i1', title: 'Alpha idea', content: 'Needle content' },
      { id: 'i2', title: '', content: 'Needle hidden' },
      { id: 'i3', title: '', content: 'Needle third' },
      { id: 'i4', title: '', content: 'Needle fourth' },
      { id: 'i5', title: '', content: 'Needle fifth' },
      { id: 'i6', title: 'Needle title', content: '' },
    ])
    mocks.apiListGoals.mockResolvedValueOnce([
      { id: 'g1', title: 'Done needle', description: '', status: 'done' },
      { id: 'g2', title: '', description: 'needle goal', status: 'todo' },
    ])
    const found = await command('search', [{ name: 'query', value: 'needle' }], {}, { callerId: 'search-cmd' })
    expect(found.body.data.embeds[0].description).toContain('8')
    expect(found.body.data.embeds[0].fields[0].value).toContain('Untitled')
    expect(found.body.data.components[0].components[0].options[0].label).toContain('Idea:')
    expect(found.body.data.components[0].components[0].options.some((o: any) => o.label === 'Goal: Untitled Goal')).toBe(true)
    expect(found.body.data.components[0].components[0].options.some((o: any) => o.description === 'View idea')).toBe(true)

    mocks.apiListIdeas.mockResolvedValueOnce([])
    mocks.apiListGoals.mockResolvedValueOnce([
      { id: 'g3', title: 'Only goal', description: 'needle', status: 'todo' },
    ])
    mocks.apiListGoals.mockResolvedValueOnce([])
    const onlyGoals = await command('search', [{ name: 'query', value: 'needle' }], {}, { callerId: 'search-cmd' })
    expect(onlyGoals.body.data.embeds[0].fields[0].name).toContain('Goals')

    mocks.apiListIdeas.mockResolvedValueOnce([
      Object.defineProperty({ id: 'x' }, 'title', {
        get() {
          throw new Error('search boom')
        },
      }),
    ])
    mocks.apiListGoals.mockResolvedValueOnce([])
    const searchError = await command('search', [{ name: 'query', value: 'needle' }], {}, { callerId: 'search-cmd' })
    expect(searchError.body.data.content).toContain('search boom')

    mocks.apiListIdeas.mockResolvedValueOnce([])
    mocks.apiListGoals.mockResolvedValueOnce([])
    const searchGeneric = await command('search', [{ name: 'query', value: 'needle' }], {}, { callerId: 'search-cmd' })
    expect(searchGeneric.body.data.embeds[0].title).toContain('No Results')
  })

  it('handles share command message resolution and lookup outcomes', async () => {
    await linkDiscordUserAccount('share-cmd', 'u-sharecmd', 'Share Cmd')

    const usage = await command('share', [], {}, { callerId: 'share-cmd' })
    expect(usage.body.data.content).toContain('Could not find a message')

    const sharedMessage = await command(
      'share',
      [],
      { message: { referenced_message: { content: 'Referenced body', author: { username: 'ref' } } } },
      { callerId: 'share-cmd' },
    )
    expect(sharedMessage.body.data.embeds[0].title).toContain('Saved & Shared')
    expect(sharedMessage.body.data.embeds[0].description).toContain('Referenced body')

    const sharedLong = await command(
      'share',
      [],
      { message: { referenced_message: { content: 'Q'.repeat(250) } } },
      { callerId: 'share-cmd' },
    )
    expect(sharedLong.body.data.embeds[0].description).toContain('...')

    mocks.apiCreateIdea.mockRejectedValueOnce(new Error('share create fail'))
    const shareFail = await command(
      'share',
      [],
      { message: { referenced_message: { content: 'body' } } },
      { callerId: 'share-cmd' },
    )
    expect(shareFail.body.data.content).toContain('share create fail')

    mocks.apiCreateIdea.mockRejectedValueOnce('bad')
    const shareFailRaw = await command(
      'share',
      [],
      { message: { referenced_message: { content: 'body' } } },
      { callerId: 'share-cmd' },
    )
    expect(shareFailRaw.body.data.content).toContain('Error')

    const vaultShare = await command(
      'share',
      [
        { name: 'item', value: 'secret' },
        { name: 'kind', value: 'vault' },
      ],
      {},
      { callerId: 'share-cmd' },
    )
    expect(vaultShare.body.data.content).toContain('Vault links')

    mocks.apiGetIdea.mockResolvedValueOnce({ id: 'shared-idea', title: 'Shared Idea', content: '' })
    const exactIdea = await command(
      'share',
      [
        { name: 'id', value: 'shared-idea' },
        { name: 'kind', value: 'idea' },
      ],
      {},
      { callerId: 'share-cmd' },
    )
    expect(exactIdea.body.data.embeds[0].title).toContain('Shared Idea')

    mocks.apiGetIdea.mockRejectedValue(new Error('no exact'))
    mocks.apiListIdeas.mockResolvedValueOnce([
      { id: 's1', title: 'A very long shared idea title for truncation', content: 'preview text' },
      { id: 's2', title: 'another shared idea', content: '' },
    ])
    const matches = await command(
      'share',
      [{ name: 'query', value: 'shared' }],
      {},
      { callerId: 'share-cmd' },
    )
    expect(matches.body.data.embeds[0].title).toContain('Close Matches')
    expect(matches.body.data.embeds[0].fields[0].value).toContain('Type: **Idea**')
    expect(matches.body.data.components[0].components.some((c: any) => c.label.includes('...'))).toBe(true)

    mocks.apiListIdeas.mockResolvedValueOnce([{ id: 'zz', title: 'Nothing', content: '' }])
    const noMatches = await command(
      'share',
      [{ name: 'item', value: 'zzz' }],
      {},
      { callerId: 'share-cmd' },
    )
    expect(noMatches.body.data.embeds[0].title).toContain('No Matches')

    mocks.apiGetIdea.mockRejectedValue(new Error('no exact'))
    mocks.apiListIdeas.mockResolvedValueOnce([
      Object.defineProperty({ id: 'boom' }, 'title', {
        get() {
          throw new Error('share boom')
        },
      }),
    ])
    const catchShare = await command(
      'share',
      [{ name: 'item', value: 'boom' }],
      {},
      { callerId: 'share-cmd' },
    )
    expect(catchShare.body.data.content).toContain('share boom')

    mocks.apiGetIdea.mockRejectedValue(new Error('no exact'))
    mocks.apiListIdeas.mockResolvedValueOnce([])
    const shareNonError = await command(
      'share',
      [{ name: 'item', value: 'missing' }],
      {},
      { callerId: 'share-cmd' },
    )
    expect(shareNonError.body.data.embeds[0].title).toContain('No Matches')
  })
})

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
