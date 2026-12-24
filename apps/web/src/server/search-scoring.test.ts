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

import { searchAll as searchAllRaw  } from './search'
import type {SearchResponse} from './search';

const searchAll = (input?: any): Promise<SearchResponse> => (searchAllRaw as any)(input)

function queue(tableName: string, ...batches: unknown[][]) {
  const existing = mocks.state.tables[tableName] ?? []
  existing.push(...batches)
  mocks.state.tables[tableName] = existing
}

function finder(response: SearchResponse, kind: string, id: string) {
  return response.hits.find((entry) => entry.kind === kind && entry.id === id)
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

describe('searchAll scoring and edge paths', () => {
  it('scores exact, prefix, and username matches and covers snippet scanning', async () => {
    mocks.queryUserDirectory.mockResolvedValue([
      {
        id: 'u-exact-title',
        name: 'alpha',
        username: null,
        image: null,
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
      {
        id: 'u-includes-title',
        name: 'beta alpha',
        username: null,
        image: null,
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
      {
        id: 'u-username-prefix',
        name: 'Other',
        username: 'alphabet',
        image: null,
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
      {
        id: 'u-username-includes',
        name: 'Other2',
        username: 'xalpha',
        image: null,
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
    ])

    const response = await searchAll({ query: 'alpha', limit: 50 })
    expect(finder(response, 'user', 'u-exact-title')?.score).toBe(132)
    expect(finder(response, 'user', 'u-includes-title')?.score).toBe(52)
    expect(finder(response, 'user', 'u-username-prefix')?.score).toBe(92)
    expect(finder(response, 'user', 'u-username-includes')?.score).toBe(52)

    mocks.state.tables = {}
    mocks.queryUserDirectory.mockResolvedValue([])
    queue('ideas', [
      {
        id: 'idea-snippet-earlier',
        title: 'Beta alpha earlier',
        content: `alpha ${'x'.repeat(50)} beta`,
        summary: null,
        tags: null,
        category: null,
        format: null,
        userId: 'user-1',
        isEncrypted: false,
        updatedAt: '2026-02-01T00:00:00.000Z',
        workspaceId: null,
      },
      {
        id: 'idea-snippet-missing-first',
        title: 'Beta alpha missing',
        content: 'beta only',
        summary: null,
        tags: null,
        category: null,
        format: null,
        userId: 'user-1',
        isEncrypted: false,
        updatedAt: '2026-02-01T00:00:00.000Z',
        workspaceId: null,
      },
    ])

    const snippetResponse = await searchAll({ query: 'beta alpha', limit: 50 })
    expect(finder(snippetResponse, 'idea', 'idea-snippet-earlier')?.snippet).toMatch(
      /^alpha /,
    )
    expect(finder(snippetResponse, 'idea', 'idea-snippet-missing-first')?.snippet).toBe(
      'beta only',
    )
  })

  it('handles empty personal totp candidate sets and linked candidates', async () => {
    mocks.getWorkspaceCapabilities.mockResolvedValue({
      readIds: [],
      keychainIds: [],
    })
    mocks.getPersonalWorkspaceGrants.mockResolvedValue({
      readOwnerIds: [],
      keychainOwnerIds: ['owner-k'],
    })
    queue('totpSecrets', [], [])
    expect(await searchAll({ query: 'alpha' })).toEqual({ hits: [], hasMore: false })

    mocks.state.tables = {}
    queue('workspaceObjects', [], [
      { entityId: 'cand-linked', workspaceId: 'ws-x' },
    ])
    queue('totpSecrets', [{ id: 'cand-linked' }], [])
    expect(await searchAll({ query: 'alpha' })).toEqual({ hits: [], hasMore: false })
  })
})
