import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  getRequestHeaders: vi.fn(() => ({ cookie: 'session=abc' })),
  select: vi.fn(),
  update: vi.fn(),
  insert: vi.fn(),
  broadcastRealtimeEvent: vi.fn(),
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
  eq: vi.fn((left: unknown, right: unknown) => ({ op: 'eq', left, right })),
}))
vi.mock('./auth', () => ({
  auth: { api: { getSession: mocks.getSession } },
}))
const schema = vi.hoisted(() => ({
  userSettings: {
    userId: 'userSettings.userId',
    preferences: 'userSettings.preferences',
    theme: 'userSettings.theme',
    updatedAt: 'userSettings.updatedAt',
    id: 'userSettings.id',
    securityFlags: 'userSettings.securityFlags',
    createdAt: 'userSettings.createdAt',
  },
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
  db: { select: mocks.select, update: mocks.update, insert: mocks.insert },
  schema,
}))
vi.mock('./realtime', () => ({
  broadcastRealtimeEvent: mocks.broadcastRealtimeEvent,
}))

import {
  getMyPreferences,
  getPreferencesForUser,
  updateMyPreferences,
  updatePreferencesForUser,
} from './preferences'

function mockSelectRows(rows: unknown[]) {
  mocks.select.mockReturnValue({
    from: vi.fn(() => ({
      where: vi.fn(() => ({
        limit: vi.fn(async () => rows),
      })),
    })),
  })
}

function mockUpdate() {
  const where = vi.fn(async () => undefined)
  const set = vi.fn(() => ({ where }))
  mocks.update.mockReturnValue({ set })
  return { set, where }
}

function mockInsert() {
  const values = vi.fn(async () => undefined)
  mocks.insert.mockReturnValue({ values })
  return values
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-03-01T00:00:00.000Z'))
  mocks.getSession.mockResolvedValue({ user: { id: 'user-1' } })
  mocks.select.mockReset()
  mocks.update.mockReset()
  mocks.insert.mockReset()
  mocks.broadcastRealtimeEvent.mockResolvedValue(undefined)
})

afterEach(() => {
  vi.useRealTimers()
})

describe('preferences reads', () => {
  it('returns defaults when no settings row exists', async () => {
    mockSelectRows([])
    await expect(getPreferencesForUser('user-1')).resolves.toEqual({
      preferences: {},
      updatedAt: null,
      revision: null,
    })
  })

  it('reads synced preferences, fallback theme, and revision', async () => {
    mockSelectRows([
      {
        preferences: JSON.stringify({
          userPrefs: { theme: 'dark', sidebar: 'rail', nested: { a: 1 } },
          _userPrefsRevision: 5,
          preserved: 'yes',
        }),
        theme: 'light',
        updatedAt: '2026-02-01T00:00:00.000Z',
      },
    ])
    await expect(getPreferencesForUser('user-1')).resolves.toEqual({
      preferences: { theme: 'dark', sidebar: 'rail', nested: { a: 1 } },
      updatedAt: '2026-02-01T00:00:00.000Z',
      revision: 5,
    })
  })

  it('falls back to legacy theme and tolerates malformed preference JSON', async () => {
    for (const preferences of [null, 'not json', '[1,2]', JSON.stringify({ _userPrefsRevision: '5' })]) {
      mockSelectRows([
        {
          preferences,
          theme: 'light',
          updatedAt: '2026-02-01T00:00:00.000Z',
        },
      ])
      await expect(getPreferencesForUser('user-1')).resolves.toEqual({
        preferences: { theme: 'light' },
        updatedAt: '2026-02-01T00:00:00.000Z',
        revision: null,
      })
    }
    mockSelectRows([{ preferences: null, theme: 'invalid', updatedAt: null }])
    await expect(getPreferencesForUser('user-1')).resolves.toEqual({
      preferences: {},
      updatedAt: null,
      revision: null,
    })
  })
})

describe('preferences writes', () => {
  it('returns current preferences when patch has no valid keys', async () => {
    mockSelectRows([{ preferences: null, theme: null, updatedAt: null }])
    await expect(updatePreferencesForUser('user-1', null)).resolves.toEqual({
      preferences: {},
      updatedAt: null,
      revision: null,
    })
    expect(mocks.update).not.toHaveBeenCalled()
    expect(mocks.insert).not.toHaveBeenCalled()
    expect(mocks.broadcastRealtimeEvent).not.toHaveBeenCalled()
  })

  it('merges into an existing row, bumps revision, and broadcasts', async () => {
    const { set } = mockUpdate()
    mockSelectRows([
      {
        preferences: JSON.stringify({
          userPrefs: { theme: 'dark', nested: { a: 1, b: 2 } },
          _userPrefsRevision: 4,
          untouched: true,
        }),
        theme: 'light',
      },
    ])
    await expect(
      updatePreferencesForUser('user-1', {
        nested: { b: 3, c: 4 },
        activeWorkspaceId: '  ws-1  ',
        ignored: () => undefined,
      }),
    ).resolves.toEqual({
      preferences: {
        theme: 'dark',
        nested: { a: 1, b: 3, c: 4 },
        activeWorkspaceId: 'ws-1',
      },
      updatedAt: '2026-03-01T00:00:00.000Z',
      revision: Date.parse('2026-03-01T00:00:00.000Z'),
    })
    expect(set).toHaveBeenCalledWith({
      preferences: JSON.stringify({
        userPrefs: {
          theme: 'dark',
          nested: { a: 1, b: 3, c: 4 },
          activeWorkspaceId: 'ws-1',
        },
        _userPrefsRevision: Date.parse('2026-03-01T00:00:00.000Z'),
        untouched: true,
      }),
      theme: 'dark',
      updatedAt: '2026-03-01T00:00:00.000Z',
    })
    expect(mocks.broadcastRealtimeEvent).toHaveBeenCalledWith({
      userId: 'user-1',
      kind: 'preferences',
      rowId: 'user-1',
      action: 'update',
      payload: {
        preferences: {
          theme: 'dark',
          nested: { a: 1, b: 3, c: 4 },
          activeWorkspaceId: 'ws-1',
        },
        updatedAt: '2026-03-01T00:00:00.000Z',
        revision: Date.parse('2026-03-01T00:00:00.000Z'),
      },
    })
  })

  it('inserts a new row and uses legacy theme fallback', async () => {
    const values = mockInsert()
    mockSelectRows([])
    await expect(updatePreferencesForUser('user-2', { theme: 'system', x: 1 })).resolves.toEqual({
      preferences: { theme: 'system', x: 1 },
      updatedAt: '2026-03-01T00:00:00.000Z',
      revision: Date.parse('2026-03-01T00:00:00.000Z'),
    })
    expect(values).toHaveBeenCalledWith({
      id: 'settings-user-2',
      userId: 'user-2',
      preferences: JSON.stringify({
        userPrefs: { theme: 'system', x: 1 },
        _userPrefsRevision: Date.parse('2026-03-01T00:00:00.000Z'),
      }),
      securityFlags: '{}',
      theme: 'system',
      createdAt: '2026-03-01T00:00:00.000Z',
      updatedAt: '2026-03-01T00:00:00.000Z',
    })

    mockSelectRows([{ preferences: null, theme: 'light' }])
    const { set } = mockUpdate()
    await updatePreferencesForUser('user-2', { x: 2 })
    expect(set).toHaveBeenCalledWith(
      expect.objectContaining({
        theme: 'light',
        preferences: JSON.stringify({
          userPrefs: { theme: 'light', x: 2 },
          _userPrefsRevision: Date.parse('2026-03-01T00:00:00.000Z'),
        }),
      }),
    )
  })

  it('keeps revision above the previous value when clocks are behind', async () => {
    mockUpdate()
    mockSelectRows([
      {
        preferences: JSON.stringify({
          userPrefs: {},
          _userPrefsRevision: Date.parse('2026-03-01T00:00:00.000Z') + 10,
        }),
        theme: null,
      },
    ])
    const result = await updatePreferencesForUser('user-1', { a: 1 })
    expect(result.revision).toBe(Date.parse('2026-03-01T00:00:00.000Z') + 11)
  })

  it('clears theme when the merged theme is not valid', async () => {
    const { set } = mockUpdate()
    mockSelectRows([
      {
        preferences: JSON.stringify({ userPrefs: {} }),
        theme: 'invalid',
      },
    ])
    await updatePreferencesForUser('user-1', { a: 1 })
    expect(set).toHaveBeenCalledWith(expect.objectContaining({ theme: null }))
  })
})

describe('preference server functions', () => {
  const call = (fn: unknown, input?: unknown) =>
    input === undefined
      ? (fn as () => Promise<unknown>)()
      : (fn as (options: { data: unknown }) => Promise<unknown>)({ data: input })

  it('requires a session', async () => {
    mocks.getSession.mockResolvedValue(null)
    await expect(call(getMyPreferences)).resolves.toBeNull()
    await expect(call(updateMyPreferences, { preferences: { x: 1 } })).resolves.toBeNull()
  })

  it('delegates authenticated reads and updates with validator normalization', async () => {
    mockSelectRows([
      {
        preferences: JSON.stringify({ userPrefs: { theme: 'dark' } }),
        theme: null,
        updatedAt: '2026-02-01T00:00:00.000Z',
      },
    ])
    await expect(call(getMyPreferences)).resolves.toEqual({
      preferences: { theme: 'dark' },
      updatedAt: '2026-02-01T00:00:00.000Z',
      revision: null,
    })

    mockUpdate()
    mockSelectRows([{ preferences: null, theme: null }])
    await expect(call(updateMyPreferences, { preferences: { x: 1 } })).resolves.toMatchObject({
      preferences: { x: 1 },
      revision: Date.parse('2026-03-01T00:00:00.000Z'),
    })

    await expect(call(updateMyPreferences, { x: 2 })).resolves.toMatchObject({
      preferences: { x: 2 },
    })
    mockSelectRows([])
    await expect(call(updateMyPreferences, 'not-an-object')).resolves.toMatchObject({
      preferences: {},
    })
  })
})
