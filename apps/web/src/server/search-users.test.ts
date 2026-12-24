import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => {
  const table = (name: string) =>
    new Proxy({ __table: name } as Record<string, unknown>, {
      get(target, column) {
        if (column === '__table') return name
        if (typeof column === 'symbol') return undefined
        const key = String(column)
        if (!(key in target)) target[key] = { table: name, column: key }
        return target[key]
      },
    })

  const state = {
    tables: {} as Record<string, unknown[]>,
  }
  const resolveEntry = (entry: unknown) =>
    entry && typeof entry === 'object' && '__reject' in entry
      ? Promise.reject((entry as { __reject: unknown }).__reject)
      : Promise.resolve(entry)

  function makeChain(tableName: { value: string }, getEntry: () => unknown) {
    const chain: Record<string, any> = {
      from(tableRef: any) {
        tableName.value = tableRef?.__table ?? 'unknown'
        return chain
      },
      innerJoin() {
        return chain
      },
      leftJoin() {
        return chain
      },
      where() {
        return chain
      },
      orderBy() {
        return chain
      },
      limit() {
        return chain
      },
      then(resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) {
        return resolveEntry(getEntry()).then(resolve, reject)
      },
      catch(onRejected: (reason: unknown) => unknown) {
        return resolveEntry(getEntry()).catch(onRejected)
      },
    }
    return chain
  }

  return {
    state,
    createSelect: () => {
      const tableName = { value: 'unknown' }
      return makeChain(tableName, () => {
        const queue = state.tables[tableName.value]
        return queue && queue.length > 0 ? queue.shift() : []
      })
    },
    getRequestHeaders: vi.fn(),
    and: vi.fn((...items: unknown[]) => ({ op: 'and', items })),
    desc: vi.fn((left: unknown) => ({ op: 'desc', left })),
    eq: vi.fn((left: unknown, right: unknown) => ({ op: 'eq', left, right })),
    inArray: vi.fn((left: unknown, right: unknown) => ({ op: 'inArray', left, right })),
    isNull: vi.fn((left: unknown) => ({ op: 'isNull', left })),
    like: vi.fn((left: unknown, right: unknown) => ({ op: 'like', left, right })),
    or: vi.fn((...items: unknown[]) => ({ op: 'or', items })),
    sql: vi.fn((strings: TemplateStringsArray, ...values: unknown[]) => ({
      op: 'sql',
      strings,
      values,
    })),
    schema: {
      agenticSessions: table('agenticSessions'),
      events: table('events'),
      forms: table('forms'),
      goals: table('goals'),
      ideas: table('ideas'),
      totpSecrets: table('totpSecrets'),
      user: table('user'),
      vaultItems: table('vaultItems'),
      workflows: table('workflows'),
      workspaceMembers: table('workspaceMembers'),
      workspaceObjects: table('workspaceObjects'),
      workspaces: table('workspaces'),
    },
    getSession: vi.fn(),
    resolveUserAvatars: vi.fn(),
    getPersonalWorkspaceGrants: vi.fn(),
    getWorkspaceCapabilities: vi.fn(),
    ensureGoalEncryptionSchema: vi.fn(),
    normalizeUserQueryTokens: vi.fn((raw: string) =>
      raw
        .trim()
        .split(/\s+/)
        .map((token) => token.replace(/^@+/, '').trim().toLowerCase())
        .filter(Boolean)
        .slice(0, 6),
    ),
    queryUserDirectory: vi.fn(),
    toIsoTimestamp: vi.fn((value: unknown) => {
      if (value instanceof Date) return value.toISOString()
      if (typeof value === 'string') return value.trim()
      if (typeof value === 'number') return String(value)
      return ''
    }),
  }
})

vi.mock('@tanstack/react-start', () => ({
  createServerFn: () => {
    let validate = (input: unknown) => input
    const builder: Record<string, any> = {
      validator: (fn: (input: unknown) => unknown) => {
        validate = fn
        return builder
      },
      handler: (handler: (context: { data: any }) => unknown) => {
        return (options?: unknown) =>
          handler({
            data: validate(
              options && typeof options === 'object' && 'data' in options
                ? (options as { data: unknown }).data
                : options,
            ),
          })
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
  desc: mocks.desc,
  eq: mocks.eq,
  inArray: mocks.inArray,
  isNull: mocks.isNull,
  like: mocks.like,
  or: mocks.or,
  sql: mocks.sql,
}))
vi.mock('./auth', () => ({
  auth: { api: { getSession: mocks.getSession } },
}))
vi.mock('./avatars', () => ({ resolveUserAvatars: mocks.resolveUserAvatars }))
vi.mock('./db/client', () => ({
  db: { select: vi.fn(() => mocks.createSelect()) },
}))
vi.mock('./db/schema', () => mocks.schema)
vi.mock('./workspaces', () => ({
  getPersonalWorkspaceGrants: mocks.getPersonalWorkspaceGrants,
  getWorkspaceCapabilities: mocks.getWorkspaceCapabilities,
}))
vi.mock('./db/migrate-workspaces', () => ({
  ensureGoalEncryptionSchema: mocks.ensureGoalEncryptionSchema,
}))
vi.mock('./user-search', () => ({
  normalizeUserQueryTokens: mocks.normalizeUserQueryTokens,
  queryUserDirectory: mocks.queryUserDirectory,
  toIsoTimestamp: mocks.toIsoTimestamp,
}))

import { listSearchUsers, type SearchResponse } from './search'

function queue(tableName: string, ...batches: unknown[][]) {
  const existing = mocks.state.tables[tableName] ?? []
  existing.push(...batches)
  mocks.state.tables[tableName] = existing
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.state.tables = {}
  mocks.getRequestHeaders.mockReturnValue(new Headers())
  mocks.getSession.mockReset()
  mocks.getSession.mockResolvedValue({ user: { id: 'user-1' } })
  mocks.resolveUserAvatars.mockReset()
  mocks.resolveUserAvatars.mockResolvedValue(new Map())
  mocks.getWorkspaceCapabilities.mockReset()
  mocks.getWorkspaceCapabilities.mockResolvedValue({
    readIds: [],
    keychainIds: [],
  })
  mocks.getPersonalWorkspaceGrants.mockReset()
  mocks.getPersonalWorkspaceGrants.mockResolvedValue({
    readOwnerIds: [],
    keychainOwnerIds: [],
  })
  mocks.ensureGoalEncryptionSchema.mockReset()
  mocks.ensureGoalEncryptionSchema.mockResolvedValue(undefined)
  mocks.normalizeUserQueryTokens.mockReset()
  mocks.normalizeUserQueryTokens.mockImplementation((raw: string) =>
    raw
      .trim()
      .split(/\s+/)
      .map((token) => token.replace(/^@+/, '').trim().toLowerCase())
      .filter(Boolean)
      .slice(0, 6),
  )
  mocks.queryUserDirectory.mockReset()
  mocks.queryUserDirectory.mockResolvedValue([])
  mocks.toIsoTimestamp.mockReset()
  mocks.toIsoTimestamp.mockImplementation((value: unknown) => {
    if (value instanceof Date) return value.toISOString()
    if (typeof value === 'string') return value.trim()
    if (typeof value === 'number') return String(value)
    return ''
  })
})

describe('listSearchUsers', () => {
  it('returns an empty list when signed out', async () => {
    mocks.getSession.mockResolvedValueOnce(null)
    expect(await listSearchUsers()).toEqual([])
  })

  it('aggregates member and self users with workspace names, avatars, and sorting', async () => {
    mocks.getWorkspaceCapabilities.mockResolvedValue({
      readIds: ['ws-1', 'ws-2'],
      keychainIds: [],
    })
    mocks.getPersonalWorkspaceGrants.mockResolvedValue({
      readOwnerIds: ['owner-1', 'user-1'],
      keychainOwnerIds: [],
    })

    queue('workspaces', [
      { id: 'ws-1', name: 'Alpha' },
      { id: 'ws-2', name: 'Alpha' },
    ])
    queue('workspaceMembers', [
      {
        userId: 'u-a',
        workspaceId: 'ws-1',
        name: 'Alice',
        username: 'alice',
        image: 'img-a',
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
      {
        userId: 'u-a',
        workspaceId: 'ws-1',
        name: 'Alice',
        username: 'alice',
        image: 'img-a',
        updatedAt: '2026-01-02T00:00:00.000Z',
      },
      {
        userId: 'u-a',
        workspaceId: 'ws-2',
        name: 'Alice',
        username: 'alice',
        image: 'img-a',
        updatedAt: '2025-12-31T00:00:00.000Z',
      },
      {
        userId: 'u-b',
        workspaceId: 'ws-3',
        name: '',
        username: 'bob',
        image: null,
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
      {
        userId: 'u-c',
        workspaceId: 'ws-2',
        name: 'Cara',
        username: undefined,
        image: 'img-c',
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
      {
        userId: 'u-d',
        workspaceId: 'ws-1',
        name: '',
        username: undefined,
        image: null,
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
    ])
    queue('user', [
      {
        id: 'user-1',
        name: 'Me User',
        username: 'me',
        image: null,
        updatedAt: '2026-01-03T00:00:00.000Z',
      },
    ])
    mocks.resolveUserAvatars.mockResolvedValue(new Map([['u-a', 'avatar-a']]))

    const result = await listSearchUsers()
    expect(result.map((row) => row.id)[0]).toBe('user-1')
    expect(result.map((row) => row.id)).toEqual([
      'user-1',
      'u-a',
      'u-b',
      'u-c',
      'u-d',
    ])
    expect(result.find((row) => row.id === 'user-1')).toMatchObject({
      name: 'Me User',
      isSelf: true,
      workspaceIds: ['ws-1', 'ws-2', 'owner-1', 'user-1'],
      workspaceNames: ['Alpha'],
    })
    expect(result.find((row) => row.id === 'u-a')).toMatchObject({
      name: 'Alice',
      image: 'avatar-a',
      workspaceIds: ['ws-1', 'ws-2'],
      workspaceNames: ['Alpha'],
      updatedAt: '2026-01-02T00:00:00.000Z',
    })
    expect(result.find((row) => row.id === 'u-b')).toMatchObject({
      name: 'bob',
      username: 'bob',
      image: null,
      workspaceIds: ['ws-3'],
      workspaceNames: [],
    })
    expect(result.find((row) => row.id === 'u-c')).toMatchObject({
      name: 'Cara',
      username: null,
      image: 'img-c',
    })
    expect(result.find((row) => row.id === 'u-d')).toMatchObject({
      name: 'Kylrix user',
      username: null,
      image: null,
    })
    expect(mocks.queryUserDirectory).not.toHaveBeenCalled()
  })
})

describe('listSearchUsers edge cases', () => {
  it('handles self users without usernames', async () => {
    mocks.getWorkspaceCapabilities.mockResolvedValue({ readIds: [], keychainIds: [] })
    mocks.getPersonalWorkspaceGrants.mockResolvedValue({
      readOwnerIds: ['user-1'],
      keychainOwnerIds: [],
    })
    queue('workspaces', [])
    queue('workspaceMembers', [])
    queue('user', [
      {
        id: 'user-1',
        name: 'Me',
        username: undefined,
        image: null,
        updatedAt: undefined,
      },
    ])

    const result = await listSearchUsers()
    expect(result).toEqual([
      {
        kind: 'user',
        id: 'user-1',
        name: 'Me',
        username: null,
        image: null,
        workspaceIds: ['user-1'],
        workspaceNames: [],
        updatedAt: '',
        isSelf: true,
      },
    ])
  })

  it('sorts other users after the signed-in user', async () => {
    mocks.getWorkspaceCapabilities.mockResolvedValue({
      readIds: ['ws-1'],
      keychainIds: [],
    })
    mocks.getPersonalWorkspaceGrants.mockResolvedValue({
      readOwnerIds: [],
      keychainOwnerIds: [],
    })
    queue('workspaces', [{ id: 'ws-1', name: 'Alpha' }])
    queue('workspaceMembers', [
      {
        userId: 'user-1',
        workspaceId: 'ws-1',
        name: 'Me',
        username: 'me',
        image: null,
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
      {
        userId: 'u-2',
        workspaceId: 'ws-1',
        name: 'Zed',
        username: 'zed',
        image: null,
        updatedAt: '2026-01-02T00:00:00.000Z',
      },
    ])
    queue('user', [])

    const result = await listSearchUsers()
    expect(result.map((row) => row.id)).toEqual(['user-1', 'u-2'])
  })
})
