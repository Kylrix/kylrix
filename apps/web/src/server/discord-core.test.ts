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

import { DISCORD_SLASH_COMMANDS, computeFuzzyMatchScore, constantTimeEqual, createIdeaForDiscord, extractTitleSnippet, getDiscordActiveWorkspace, handleDiscordGet, handleDiscordPost, isValidDiscordWebhookUrl, linkDiscordUserAccount, listGoalsForDiscord, listIdeasForDiscord, registerDiscordCommands, resolveActorForDiscordUser, searchAndRankWorkspaceItems, setDiscordActiveWorkspace, unlinkDiscordUserAccount, verifyDiscordSignature } from './discord'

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
