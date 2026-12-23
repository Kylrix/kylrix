import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  getRequestHeaders: vi.fn(() => ({ cookie: 'session=abc' })),
  select: vi.fn(),
  delete: vi.fn(),
  unlinkDiscordUserAccount: vi.fn(),
  discordRows: [] as Promise<unknown[]> | unknown[],
  legacyRows: [] as Promise<unknown[]> | unknown[],
}))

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
  and: vi.fn((...parts: unknown[]) => ({ op: 'and', parts })),
  eq: vi.fn((left: unknown, right: unknown) => ({ op: 'eq', left, right })),
}))
vi.mock('./auth', () => ({
  auth: { api: { getSession: mocks.getSession } },
}))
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
    createdAt: 'oauthConsent.createdAt',
  },
}))
vi.mock('./db/schema', () => schema)
vi.mock('./db/client', () => ({
  db: { select: mocks.select, delete: mocks.delete },
  schema,
}))
vi.mock('./discord', () => ({
  unlinkDiscordUserAccount: mocks.unlinkDiscordUserAccount,
}))

import { disconnectDiscordConnection, getDiscordStatus } from './discord-status'

const savedEnv = {
  DISCORD_APPLICATION_ID: process.env.DISCORD_APPLICATION_ID,
  NEXT_PUBLIC_DISCORD_APPLICATION_ID: process.env.NEXT_PUBLIC_DISCORD_APPLICATION_ID,
}

describe('discord status', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    delete process.env.DISCORD_APPLICATION_ID
    delete process.env.NEXT_PUBLIC_DISCORD_APPLICATION_ID
    mocks.getSession.mockResolvedValue(null)
    mocks.discordRows = []
    mocks.legacyRows = []
    mocks.unlinkDiscordUserAccount.mockResolvedValue(undefined)
    mocks.select.mockImplementation(() => ({
      from: (table: unknown) => ({
        where: vi.fn(() => ({
          limit: vi.fn(async () => {
            const rows = table === schema.discordConnections ? mocks.discordRows : mocks.legacyRows
            return await rows
          }),
        })),
      }),
    }))
    const deleteWhere = vi.fn(() => Promise.resolve(undefined))
    mocks.delete.mockReturnValue({ where: deleteWhere })
  })

  afterEach(() => {
    for (const [key, value] of Object.entries(savedEnv)) {
      if (value === undefined) delete process.env[key]
      else process.env[key] = value
    }
  })

  const call = (fn: unknown, input?: unknown) =>
    input === undefined
      ? (fn as () => Promise<unknown>)()
      : (fn as (options: { data: unknown }) => Promise<unknown>)({ data: input })

  it('reports unconfigured and signed-out status', async () => {
    await expect(call(getDiscordStatus)).resolves.toEqual({
      signedIn: false,
      configured: false,
      applicationId: null,
      connected: false,
      discordName: null,
      activeWorkspaceName: null,
      connectedAt: null,
      connectionCount: 0,
      connections: [],
    })

    process.env.NEXT_PUBLIC_DISCORD_APPLICATION_ID = '  legacy-app  '
    await expect(call(getDiscordStatus)).resolves.toMatchObject({
      configured: true,
      applicationId: 'legacy-app',
    })

    process.env.DISCORD_APPLICATION_ID = '  primary-app  '
    await expect(call(getDiscordStatus)).resolves.toMatchObject({
      applicationId: 'primary-app',
    })
  })

  it('combines discord and legacy connections with dedupe and sorting', async () => {
    process.env.DISCORD_APPLICATION_ID = 'app'
    mocks.getSession.mockResolvedValue({ user: { id: 'user-1' } })
    mocks.discordRows = [
      {
        id: 'd1',
        discordName: 'Alice',
        activeWorkspaceId: 'ws-1',
        activeWorkspaceName: 'Work',
        createdAt: new Date('2026-01-01T00:00:00.000Z'),
        updatedAt: 1772323200000,
      },
      {
        id: 'd2',
        discordName: null,
        activeWorkspaceId: null,
        activeWorkspaceName: null,
        createdAt: 'not-a-date',
        updatedAt: new Date('invalid'),
      },
    ]
    mocks.legacyRows = [
      { id: 'consent-1', referenceId: ' d1 ', createdAt: '2026-02-01T00:00:00.000Z' },
      { id: 'consent-2', referenceId: 'legacy-ref', createdAt: 1772323200000 },
      { id: 'consent-3', referenceId: null, createdAt: '2026-01-15T00:00:00.000Z' },
    ]
    const result = await call(getDiscordStatus)
    expect(result).toEqual({
      signedIn: true,
      configured: true,
      applicationId: 'app',
      connected: true,
      discordName: 'Alice',
      activeWorkspaceName: 'Work',
      connectedAt: '2026-01-01T00:00:00.000Z',
      connectionCount: 4,
      connections: [
        {
          id: 'd1',
          discordName: 'Alice',
          activeWorkspaceId: 'ws-1',
          activeWorkspaceName: 'Work',
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-03-01T00:00:00.000Z',
          source: 'discord',
        },
        {
          id: 'legacy-ref',
          discordName: null,
          activeWorkspaceId: null,
          activeWorkspaceName: null,
          createdAt: '2026-03-01T00:00:00.000Z',
          updatedAt: '2026-03-01T00:00:00.000Z',
          source: 'legacy',
        },
        {
          id: 'consent:consent-3',
          discordName: null,
          activeWorkspaceId: null,
          activeWorkspaceName: null,
          createdAt: '2026-01-15T00:00:00.000Z',
          updatedAt: '2026-01-15T00:00:00.000Z',
          source: 'legacy',
        },
        {
          id: 'd2',
          discordName: null,
          activeWorkspaceId: null,
          activeWorkspaceName: null,
          createdAt: 'not-a-date',
          updatedAt: null,
          source: 'discord',
        },
      ],
    })
  })

  it('normalizes null, missing, and invalid numeric timestamps', async () => {
    mocks.getSession.mockResolvedValue({ user: { id: 'user-1' } })
    mocks.discordRows = [
      {
        id: 'null-times',
        discordName: null,
        activeWorkspaceId: null,
        activeWorkspaceName: null,
        createdAt: null,
        updatedAt: undefined,
      },
      {
        id: 'bad-number',
        discordName: null,
        activeWorkspaceId: null,
        activeWorkspaceName: null,
        createdAt: new Date('2026-01-01T00:00:00.000Z'),
        updatedAt: Number.NaN,
      },
    ]
    const result = await call(getDiscordStatus)
    expect(result).toEqual({
      signedIn: true,
      configured: false,
      applicationId: null,
      connected: true,
      discordName: null,
      activeWorkspaceName: null,
      connectedAt: '2026-01-01T00:00:00.000Z',
      connectionCount: 2,
      connections: [
        {
          id: 'bad-number',
          discordName: null,
          activeWorkspaceId: null,
          activeWorkspaceName: null,
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: null,
          source: 'discord',
        },
        {
          id: 'null-times',
          discordName: null,
          activeWorkspaceId: null,
          activeWorkspaceName: null,
          createdAt: null,
          updatedAt: null,
          source: 'discord',
        },
      ],
    })
  })

  it('tolerates query failures when loading connections', async () => {
    mocks.getSession.mockResolvedValue({ user: { id: 'user-1' } })
    mocks.discordRows = Promise.reject(new Error('discord down'))
    mocks.legacyRows = Promise.reject(new Error('legacy down'))
    await expect(call(getDiscordStatus)).resolves.toMatchObject({
      signedIn: true,
      connected: false,
      connectionCount: 0,
      connections: [],
    })
  })
})

describe('disconnectDiscordConnection', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.getSession.mockResolvedValue({ user: { id: 'user-1' } })
    mocks.discordRows = []
    mocks.legacyRows = []
    mocks.unlinkDiscordUserAccount.mockResolvedValue(undefined)
    mocks.select.mockImplementation(() => ({
      from: (table: unknown) => ({
        where: vi.fn(() => ({
          limit: vi.fn(async () => {
            const rows = table === schema.discordConnections ? mocks.discordRows : mocks.legacyRows
            return await rows
          }),
        })),
      }),
    }))
  })

  const call = (input?: unknown) =>
    (disconnectDiscordConnection as unknown as (options?: { data?: unknown }) => Promise<unknown>)({
      data: input,
    })

  it('validates session and connection id', async () => {
    mocks.getSession.mockResolvedValue(null)
    await expect(call({ id: 'd1' })).resolves.toEqual({ ok: false, error: 'Sign in first.' })

    mocks.getSession.mockResolvedValue({ user: { id: 'user-1' } })
    await expect(call({ id: '   ' })).resolves.toEqual({
      ok: false,
      error: 'Missing Discord connection.',
    })
    await expect(call(null)).resolves.toEqual({
      ok: false,
      error: 'Missing Discord connection.',
    })
    await expect(call({ id: null })).resolves.toEqual({
      ok: false,
      error: 'Missing Discord connection.',
    })
  })

  it('returns not found when neither table nor legacy rows match', async () => {
    await expect(call({ id: 'missing' })).resolves.toEqual({
      ok: false,
      error: 'Discord connection not found.',
    })
  })

  it('unlinks a table connection without deleting legacy rows', async () => {
    mocks.discordRows = [{ id: 'd1' }]
    const deleteWhere = vi.fn(() => Promise.resolve(undefined))
    mocks.delete.mockReturnValue({ where: deleteWhere })
    await expect(call({ id: 'd1' })).resolves.toEqual({ ok: true })
    expect(mocks.unlinkDiscordUserAccount).toHaveBeenCalledWith('d1')
    expect(mocks.delete).not.toHaveBeenCalled()
  })

  it('deletes matched legacy consents and unlinks their discord reference', async () => {
    for (const [inputId, referenceId, expectedDiscordId] of [
      ['consent-1', 'discord-1', 'discord-1'],
      ['discord-2', 'discord-2', 'discord-2'],
      ['consent:consent-3', null, null],
    ] as const) {
      mocks.discordRows = []
      mocks.legacyRows = [{ id: inputId.replace(/^consent:/, ''), referenceId }]
      const deleteWhere = vi.fn(() => Promise.resolve(undefined))
      mocks.delete.mockReturnValue({ where: deleteWhere })
      await expect(call({ id: inputId })).resolves.toEqual({ ok: true })
      expect(deleteWhere).toHaveBeenCalledWith(expect.objectContaining({ op: 'and' }))
      if (expectedDiscordId) {
        expect(mocks.unlinkDiscordUserAccount).toHaveBeenCalledWith(expectedDiscordId)
      } else {
        expect(mocks.unlinkDiscordUserAccount).not.toHaveBeenCalled()
      }
      mocks.unlinkDiscordUserAccount.mockClear()
    }
  })

  it('unlinks table ids, deletes matching legacy rows, and tolerates delete failures', async () => {
    mocks.discordRows = [{ id: 'd1' }]
    mocks.legacyRows = [{ id: 'consent-1', referenceId: 'd1' }]
    const deleteWhere = vi.fn(() => Promise.reject(new Error('delete failed')))
    mocks.delete.mockReturnValue({ where: deleteWhere })
    await expect(call({ id: 'd1' })).resolves.toEqual({ ok: true })
    expect(mocks.unlinkDiscordUserAccount).toHaveBeenCalledWith('d1')
    expect(deleteWhere).toHaveBeenCalled()

    mocks.discordRows = Promise.reject(new Error('discord failed'))
    mocks.legacyRows = Promise.reject(new Error('legacy failed'))
    await expect(call({ id: 'd1' })).resolves.toEqual({
      ok: false,
      error: 'Discord connection not found.',
    })
  })
})
