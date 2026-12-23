import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => {
  const schema = {
    account: {
      id: { col: 'account.id' },
      userId: { col: 'account.userId' },
      providerId: { col: 'account.providerId' },
      accountId: { col: 'account.accountId' },
      createdAt: { col: 'account.createdAt' },
    },
    oauthConsent: {
      id: { col: 'oauthConsent.id' },
      userId: { col: 'oauthConsent.userId' },
      clientId: { col: 'oauthConsent.clientId' },
      createdAt: { col: 'oauthConsent.createdAt' },
    },
    oauthClient: {
      clientId: { col: 'oauthClient.clientId' },
      name: { col: 'oauthClient.name' },
      uri: { col: 'oauthClient.uri' },
      icon: { col: 'oauthClient.icon' },
    },
    oauthAccessToken: {
      userId: { col: 'oauthAccessToken.userId' },
      clientId: { col: 'oauthAccessToken.clientId' },
    },
    oauthRefreshToken: {
      userId: { col: 'oauthRefreshToken.userId' },
      clientId: { col: 'oauthRefreshToken.clientId' },
    },
  }
  return {
    schema,
    getSession: vi.fn(),
    getRequestHeaders: vi.fn(() => ({ cookie: 'session=abc' })),
    syncUserImageForUser: vi.fn(),
    listFirstPartyClientsForUser: vi.fn(),
    eq: vi.fn((left: unknown, right: unknown) => ({ op: 'eq', left, right })),
    and: vi.fn((...conditions: unknown[]) => ({ op: 'and', conditions })),
    inArray: vi.fn((left: unknown, values: unknown[]) => ({ op: 'inArray', left, values })),
    selectQueue: [] as unknown[],
    select: vi.fn(),
    delete: vi.fn(),
    deleteCalls: [] as Array<{ table: unknown; condition: unknown }>,
    update: vi.fn(),
    updateCalls: [] as Array<{
      table: unknown
      values: Record<string, unknown>
      condition: unknown
    }>,
  }
})

vi.mock('@tanstack/react-start', () => ({
  createServerFn: () => {
    let validate: (input: unknown) => unknown = (input) => input
    const builder = {
      validator: (fn: (input: unknown) => unknown) => {
        validate = fn
        return builder
      },
      handler: (handler: (context: { data: unknown }) => unknown) => {
        return (options?: { data?: unknown }) =>
          handler({ data: validate(options && 'data' in options ? options.data : options) })
      },
    }
    return builder
  },
}))
vi.mock('@tanstack/react-start/server', () => ({
  getRequestHeaders: mocks.getRequestHeaders,
}))
vi.mock('drizzle-orm', () => ({
  and: mocks.and,
  eq: mocks.eq,
  inArray: mocks.inArray,
}))
vi.mock('./auth', () => ({
  auth: { api: { getSession: mocks.getSession } },
}))
vi.mock('./avatars', () => ({
  syncUserImageForUser: mocks.syncUserImageForUser,
}))
vi.mock('./db/client', () => ({
  db: {
    select: mocks.select,
    delete: mocks.delete,
    update: mocks.update,
  },
  schema: mocks.schema,
}))
vi.mock('./pats', () => ({
  listFirstPartyClientsForUser: mocks.listFirstPartyClientsForUser,
}))

import {
  listFirstPartyClients,
  listIdentities,
  revokeAllAuthorizedApps,
  revokeAuthorizedApp,
  unlinkIdentity,
} from './identities'

const call = (fn: unknown, input?: unknown) =>
  Promise.resolve().then(() =>
    input === undefined
      ? (fn as () => unknown)()
      : (fn as (options: { data: unknown }) => unknown)({ data: input }),
  )

const selectChain = (rows: unknown[]) => {
  const promise = Promise.resolve(rows)
  const chain = {
    from: vi.fn(() => chain),
    innerJoin: vi.fn(() => chain),
    where: vi.fn(() => chain),
    limit: vi.fn(async () => rows),
    then: promise.then.bind(promise),
  }
  return chain
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.selectQueue = []
  mocks.deleteCalls = []
  mocks.updateCalls = []
  mocks.getSession.mockResolvedValue({ user: { id: 'user-1' } })
  mocks.syncUserImageForUser.mockResolvedValue(undefined)
  mocks.listFirstPartyClientsForUser.mockResolvedValue([])
  mocks.select.mockImplementation(() => {
    const next = mocks.selectQueue.shift() ?? []
    if (next instanceof Error) throw next
    const chain = selectChain(next as unknown[])
    return { from: chain.from }
  })
  mocks.delete.mockImplementation((table: unknown) => ({
    where: vi.fn(async (condition: unknown) => {
      mocks.deleteCalls.push({ table, condition })
    }),
  }))
  mocks.update.mockImplementation((table: unknown) => ({
    set: vi.fn((values: Record<string, unknown>) => ({
      where: vi.fn(async (condition: unknown) => {
        mocks.updateCalls.push({ table, values, condition })
      }),
    })),
  }))
  vi.spyOn(console, 'error').mockImplementation(() => undefined)
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('listIdentities', () => {
  it('returns empty lists without a session', async () => {
    mocks.getSession.mockResolvedValue(null)
    await expect(call(listIdentities)).resolves.toEqual({ identities: [], apps: [] })
    expect(mocks.select).not.toHaveBeenCalled()
  })

  it('maps linked accounts and filters first-party apps', async () => {
    const timestamp = 1770000000000
    mocks.selectQueue = [
      [
        {
          id: 'a1',
          providerId: 'GitHub',
          accountId: 'gh-1',
          createdAt: new Date('2026-01-02T03:04:05.000Z'),
        },
        { id: 'a2', providerId: null, accountId: 'x', createdAt: null },
        { id: 'a3', providerId: 'appwrite', accountId: 'x', createdAt: undefined },
        {
          id: 'a4',
          providerId: 'google',
          accountId: 'g-1',
          createdAt: '2026-02-03T00:00:00.000Z',
        },
        {
          id: 'a5',
          providerId: 'discord',
          accountId: 'd-1',
          createdAt: 'not-a-date',
        },
        {
          id: 'a6',
          providerId: 'steam',
          accountId: 's-1',
          createdAt: timestamp,
        },
      ],
      [
        {
          consentId: 'c1',
          clientId: 'discord_account',
          name: 'Discord',
          uri: null,
          icon: null,
          createdAt: null,
        },
        {
          consentId: 'c2',
          clientId: 'telegram_account',
          name: 'Telegram',
          uri: null,
          icon: null,
          createdAt: null,
        },
        {
          consentId: 'c3',
          clientId: 'third-party',
          name: 'My App',
          uri: 'https://app.example',
          icon: 'https://app.example/icon.png',
          createdAt: '2026-03-01T00:00:00.000Z',
        },
        {
          consentId: 'c4',
          clientId: 'other-app',
          name: '',
          uri: null,
          icon: null,
          createdAt: null,
        },
      ],
    ]

    await expect(call(listIdentities)).resolves.toEqual({
      identities: [
        {
          id: 'a1',
          provider: 'github',
          accountId: 'gh-1',
          connected: true,
          createdAt: '2026-01-02T03:04:05.000Z',
        },
        {
          id: 'a4',
          provider: 'google',
          accountId: 'g-1',
          connected: true,
          createdAt: '2026-02-03T00:00:00.000Z',
        },
        {
          id: 'a5',
          provider: 'discord',
          accountId: 'd-1',
          connected: true,
          createdAt: null,
        },
        {
          id: 'a6',
          provider: 'steam',
          accountId: 's-1',
          connected: true,
          createdAt: new Date(timestamp).toISOString(),
        },
      ],
      apps: [
        {
          consentId: 'c3',
          clientId: 'third-party',
          name: 'My App',
          uri: 'https://app.example',
          icon: 'https://app.example/icon.png',
          createdAt: '2026-03-01T00:00:00.000Z',
        },
        {
          consentId: 'c4',
          clientId: 'other-app',
          name: null,
          uri: null,
          icon: null,
          createdAt: null,
        },
      ],
    })
    expect(mocks.getSession).toHaveBeenCalledWith({
      headers: { cookie: 'session=abc' },
    })
  })

  it('returns empty lists when either query fails', async () => {
    mocks.selectQueue = [new Error('identity failure'), []]
    await expect(call(listIdentities)).resolves.toEqual({ identities: [], apps: [] })
    expect(console.error).toHaveBeenCalledWith(
      '[identities] Failed to load linked accounts',
      expect.any(Error),
    )

    mocks.selectQueue = [[], new Error('apps failure')]
    await expect(call(listIdentities)).resolves.toEqual({ identities: [], apps: [] })
    expect(console.error).toHaveBeenCalledWith(
      '[identities] Failed to load authorized apps',
      expect.any(Error),
    )
  })
})

describe('listFirstPartyClients', () => {
  it('returns empty without a session', async () => {
    mocks.getSession.mockResolvedValue(null)
    await expect(call(listFirstPartyClients)).resolves.toEqual([])
    expect(mocks.listFirstPartyClientsForUser).not.toHaveBeenCalled()
  })

  it('returns first-party sessions and tolerates failures', async () => {
    const sessions = [{ id: 'cli-1', clientId: 'cli' }]
    mocks.listFirstPartyClientsForUser.mockResolvedValueOnce(sessions)
    await expect(call(listFirstPartyClients)).resolves.toEqual(sessions)
    expect(mocks.listFirstPartyClientsForUser).toHaveBeenCalledWith('user-1')

    mocks.listFirstPartyClientsForUser.mockRejectedValueOnce(new Error('boom'))
    await expect(call(listFirstPartyClients)).resolves.toEqual([])
    expect(console.error).toHaveBeenCalledWith(
      '[identities] Failed to load first-party CLI sessions',
      expect.any(Error),
    )
  })
})

describe('unlinkIdentity', () => {
  it('validates session, account id, and ownership', async () => {
    mocks.getSession.mockResolvedValueOnce(null)
    await expect(call(unlinkIdentity, { id: 'acc-1' })).rejects.toThrow(
      'Sign in to manage connected accounts',
    )

    await expect(call(unlinkIdentity, { id: '' })).rejects.toThrow(
      'Connected account is missing',
    )

    mocks.selectQueue = [[]]
    await expect(call(unlinkIdentity, { id: 42 })).rejects.toThrow(
      'That connected account no longer exists',
    )
    expect(mocks.eq).toHaveBeenCalledWith(mocks.schema.account.id, '42')
  })

  it('deletes the account and consent and refreshes the avatar', async () => {
    mocks.selectQueue = [[{ id: 'acc-1' }]]
    await expect(call(unlinkIdentity, { id: 'acc-1' })).resolves.toEqual({ ok: true })
    expect(mocks.deleteCalls).toHaveLength(2)
    expect(mocks.deleteCalls.map((entry) => entry.table)).toEqual([
      mocks.schema.account,
      mocks.schema.oauthConsent,
    ])
    expect(mocks.syncUserImageForUser).toHaveBeenCalledWith('user-1')
  })
})

describe('revokeAuthorizedApp', () => {
  it('validates session, consent id, existence, and first-party clients', async () => {
    mocks.getSession.mockResolvedValueOnce(null)
    await expect(call(revokeAuthorizedApp, { consentId: 'c1' })).rejects.toThrow(
      'Sign in to manage connected apps',
    )

    await expect(call(revokeAuthorizedApp, { consentId: '' })).rejects.toThrow(
      'Authorized app is missing',
    )

    mocks.selectQueue = [[]]
    await expect(call(revokeAuthorizedApp, { consentId: 123 })).rejects.toThrow(
      'That authorized app no longer exists',
    )
    expect(mocks.eq).toHaveBeenCalledWith(mocks.schema.oauthConsent.id, '123')

    mocks.selectQueue = [[{ clientId: 'discord_account' }]]
    await expect(call(revokeAuthorizedApp, { consentId: 'c1' })).rejects.toThrow(
      'First-party connections are managed from their own client card',
    )
  })

  it('revokes consent and both token types', async () => {
    mocks.selectQueue = [[{ clientId: 'third-party' }]]
    await expect(call(revokeAuthorizedApp, { consentId: 'c1' })).resolves.toEqual({
      ok: true,
    })
    expect(mocks.deleteCalls).toHaveLength(1)
    expect(mocks.deleteCalls[0]?.table).toBe(mocks.schema.oauthConsent)
    expect(mocks.updateCalls).toHaveLength(2)
    expect(mocks.updateCalls.map((entry) => entry.table)).toEqual([
      mocks.schema.oauthAccessToken,
      mocks.schema.oauthRefreshToken,
    ])
    for (const update of mocks.updateCalls) {
      expect(update.values.revoked).toBeInstanceOf(Date)
      expect(update.condition).toMatchObject({ op: 'and' })
    }
  })
})

describe('revokeAllAuthorizedApps', () => {
  it('requires a session', async () => {
    mocks.getSession.mockResolvedValue(null)
    await expect(call(revokeAllAuthorizedApps)).rejects.toThrow(
      'Sign in to manage connected apps',
    )
  })

  it('returns zero when only first-party apps are authorized', async () => {
    mocks.selectQueue = [[{ id: 'c1', clientId: 'discord_account' }]]
    await expect(call(revokeAllAuthorizedApps)).resolves.toEqual({ ok: true, revoked: 0 })
    expect(mocks.delete).not.toHaveBeenCalled()
    expect(mocks.update).not.toHaveBeenCalled()
  })

  it('revokes third-party consents and deduplicates client ids', async () => {
    mocks.selectQueue = [
      [
        { id: 'c1', clientId: 'discord_account' },
        { id: 'c2', clientId: 'third-party' },
        { id: 'c3', clientId: 'third-party' },
        { id: 'c4', clientId: 'other-app' },
      ],
    ]
    await expect(call(revokeAllAuthorizedApps)).resolves.toEqual({
      ok: true,
      revoked: 3,
    })
    expect(mocks.deleteCalls).toHaveLength(1)
    expect(mocks.deleteCalls[0]?.table).toBe(mocks.schema.oauthConsent)
    expect(mocks.inArray).toHaveBeenCalledWith(mocks.schema.oauthConsent.id, [
      'c2',
      'c3',
      'c4',
    ])
    expect(mocks.inArray).toHaveBeenCalledWith(mocks.schema.oauthAccessToken.clientId, [
      'third-party',
      'other-app',
    ])
    expect(mocks.inArray).toHaveBeenCalledWith(
      mocks.schema.oauthRefreshToken.clientId,
      ['third-party', 'other-app'],
    )
    expect(mocks.updateCalls).toHaveLength(2)
    for (const update of mocks.updateCalls) {
      expect(update.values.revoked).toBeInstanceOf(Date)
    }
  })
})
