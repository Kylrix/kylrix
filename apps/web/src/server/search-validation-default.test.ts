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

describe('searchAll validation and guards', () => {
  it('normalizes validator inputs and returns empty results for short queries', async () => {
    expect(await searchAll({ query: '' })).toEqual({ hits: [], hasMore: false })
    expect(await searchAll({ query: 'a' })).toEqual({ hits: [], hasMore: false })
    expect(await searchAll({})).toEqual({ hits: [], hasMore: false })
    expect(
      await searchAll({
        query: 'a',
        workspaceId: '  ws-1  ',
        offset: 999,
        limit: 0,
      }),
    ).toEqual({ hits: [], hasMore: false })
    expect(
      await searchAll({
        query: 'a',
        workspaceId: 42 as unknown as string,
        offset: 'abc' as unknown as number,
        limit: 999,
      }),
    ).toEqual({ hits: [], hasMore: false })
    expect(
      await searchAll({
        query: 'a',
        offset: -5,
        limit: 1.9,
      }),
    ).toEqual({ hits: [], hasMore: false })
    expect(
      await searchAll({
        query: 'a',
        offset: '3.7' as unknown as number,
        limit: 'bad' as unknown as number,
      }),
    ).toEqual({ hits: [], hasMore: false })
    expect(
      await searchAll({
        query: `  ${'x'.repeat(120)}  `,
      }),
    ).toEqual({ hits: [], hasMore: false })
  })

  it('returns empty for signed-out users and unreadable requested workspaces', async () => {
    mocks.getSession.mockResolvedValueOnce(null)
    expect(await searchAll({ query: 'alpha' })).toEqual({ hits: [], hasMore: false })
    expect(mocks.ensureGoalEncryptionSchema).not.toHaveBeenCalled()

    mocks.getWorkspaceCapabilities.mockResolvedValue({
      readIds: ['ws-1'],
      keychainIds: [],
    })
    mocks.getPersonalWorkspaceGrants.mockResolvedValue({
      readOwnerIds: ['owner-1'],
      keychainOwnerIds: [],
    })
    expect(
      await searchAll({ query: 'alpha', workspaceId: 'ws-hidden' }),
    ).toEqual({ hits: [], hasMore: false })
    expect(mocks.ensureGoalEncryptionSchema).toHaveBeenCalledTimes(1)
  })
})

describe('searchAll default scope', () => {
  it('returns merged hits across all kinds with access filtering and scoring', async () => {
    mocks.getWorkspaceCapabilities.mockResolvedValue({
      readIds: ['ws-1', 'ws-k'],
      keychainIds: ['ws-k', 'owner-1'],
    })
    mocks.getPersonalWorkspaceGrants.mockResolvedValue({
      readOwnerIds: ['owner-1', 'owner-2', 'user-1'],
      keychainOwnerIds: ['owner-k', 'owner-1', 'user-1'],
    })

    queue('ideas', [
      {
        id: 'idea-ws-plain',
        title: 'Alpha project',
        content: 'search term alpha',
        summary: null,
        tags: null,
        category: null,
        format: null,
        userId: 'user-1',
        isEncrypted: false,
        updatedAt: '2026-02-01T00:00:00.000Z',
        workspaceId: 'ws-1',
      },
      {
        id: 'idea-ws-encrypted',
        title: 'Alpha secret',
        content: 'hidden',
        summary: null,
        tags: null,
        category: null,
        format: null,
        userId: 'user-1',
        isEncrypted: true,
        updatedAt: '2026-02-02T00:00:00.000Z',
        workspaceId: 'ws-k',
      },
      {
        id: 'idea-ws-locked',
        title: 'Alpha locked',
        content: 'hidden',
        summary: null,
        tags: null,
        category: null,
        format: null,
        userId: 'user-1',
        isEncrypted: true,
        updatedAt: '2026-02-02T00:00:00.000Z',
        workspaceId: 'ws-1',
      },
      {
        id: 'idea-ws-unreadable',
        title: 'Alpha other',
        content: 'x',
        summary: null,
        tags: null,
        category: null,
        format: null,
        userId: 'user-1',
        isEncrypted: false,
        updatedAt: '2026-02-02T00:00:00.000Z',
        workspaceId: 'ws-foreign',
      },
      {
        id: 'idea-personal',
        title: '',
        content: 'alpha body',
        summary: null,
        tags: null,
        category: null,
        format: null,
        userId: 'owner-1',
        isEncrypted: false,
        updatedAt: '2026-01-20T00:00:00.000Z',
        workspaceId: null,
      },
      {
        id: 'idea-personal-encrypted',
        title: 'Alpha personal secret',
        content: null,
        summary: null,
        tags: null,
        category: null,
        format: null,
        userId: 'owner-1',
        isEncrypted: true,
        updatedAt: '2026-01-21T00:00:00.000Z',
        workspaceId: null,
      },
      {
        id: 'idea-personal-locked',
        title: 'Alpha personal locked',
        content: null,
        summary: null,
        tags: null,
        category: null,
        format: null,
        userId: 'owner-2',
        isEncrypted: true,
        updatedAt: '2026-01-21T00:00:00.000Z',
        workspaceId: null,
      },
      {
        id: 'idea-personal-stranger',
        title: 'Alpha stranger',
        content: null,
        summary: null,
        tags: null,
        category: null,
        format: null,
        userId: 'stranger',
        isEncrypted: false,
        updatedAt: '2026-01-21T00:00:00.000Z',
        workspaceId: null,
      },
      {
        id: 'idea-own-blank',
        title: 'Alpha blank',
        content: '   ',
        summary: null,
        tags: null,
        category: null,
        format: null,
        userId: 'user-1',
        isEncrypted: false,
        updatedAt: '2026-01-10T00:00:00.000Z',
        workspaceId: null,
      },
      {
        id: 'idea-own-zero-index',
        title: 'Alpha starts',
        content: null,
        summary: 'alpha starts here',
        tags: null,
        category: null,
        format: null,
        userId: 'user-1',
        isEncrypted: false,
        updatedAt: '2026-01-10T00:00:00.000Z',
        workspaceId: null,
      },
      {
        id: 'idea-own-encrypted',
        title: 'Alpha own secret',
        content: null,
        summary: null,
        tags: null,
        category: null,
        format: null,
        userId: 'user-1',
        isEncrypted: true,
        updatedAt: '2026-01-10T00:00:00.000Z',
        workspaceId: null,
      },
      {
        id: 'idea-filtered-out',
        title: 'Nothing matches',
        content: null,
        summary: null,
        tags: null,
        category: null,
        format: null,
        userId: 'user-1',
        isEncrypted: false,
        updatedAt: '2026-01-10T00:00:00.000Z',
        workspaceId: null,
      },
    ])

    queue('goals', [
      {
        id: 'goal-ws',
        title: 'Alpha goal',
        description: 'alpha details',
        tags: null,
        status: 'in_progress',
        priority: 'high',
        userId: 'user-1',
        isEncrypted: false,
        updatedAt: '2026-02-03T00:00:00.000Z',
        workspaceId: 'ws-1',
      },
      {
        id: 'goal-encrypted',
        title: 'Alpha encrypted goal',
        description: null,
        tags: null,
        status: 'todo',
        priority: null,
        userId: 'user-1',
        isEncrypted: true,
        updatedAt: '2026-02-03T00:00:00.000Z',
        workspaceId: 'ws-k',
      },
      {
        id: 'goal-locked',
        title: 'Alpha locked goal',
        description: null,
        tags: null,
        status: 'todo',
        priority: null,
        userId: 'user-1',
        isEncrypted: true,
        updatedAt: '2026-02-03T00:00:00.000Z',
        workspaceId: 'ws-1',
      },
      {
        id: 'goal-unreadable',
        title: 'Alpha hidden goal',
        description: null,
        tags: null,
        status: 'todo',
        priority: null,
        userId: 'user-1',
        isEncrypted: false,
        updatedAt: '2026-02-03T00:00:00.000Z',
        workspaceId: 'ws-foreign',
      },
      {
        id: 'goal-personal-status',
        title: '',
        description: '',
        tags: 'alpha',
        status: 'in_progress',
        priority: null,
        userId: 'owner-1',
        isEncrypted: false,
        updatedAt: '2026-01-15T00:00:00.000Z',
        workspaceId: null,
      },
      {
        id: 'goal-personal-empty',
        title: 'Alpha personal empty',
        description: '',
        tags: null,
        status: '',
        priority: null,
        userId: 'owner-1',
        isEncrypted: false,
        updatedAt: '2026-01-15T00:00:00.000Z',
        workspaceId: null,
      },
      {
        id: 'goal-personal-encrypted',
        title: 'Alpha personal goal secret',
        description: null,
        tags: null,
        status: 'todo',
        priority: null,
        userId: 'owner-1',
        isEncrypted: true,
        updatedAt: '2026-01-15T00:00:00.000Z',
        workspaceId: null,
      },
      {
        id: 'goal-personal-locked',
        title: 'Alpha personal goal locked',
        description: null,
        tags: null,
        status: 'todo',
        priority: null,
        userId: 'owner-2',
        isEncrypted: true,
        updatedAt: '2026-01-15T00:00:00.000Z',
        workspaceId: null,
      },
      {
        id: 'goal-personal-stranger',
        title: 'Alpha stranger goal',
        description: null,
        tags: null,
        status: 'todo',
        priority: null,
        userId: 'stranger',
        isEncrypted: false,
        updatedAt: '2026-01-15T00:00:00.000Z',
        workspaceId: null,
      },
      {
        id: 'goal-own-personal',
        title: 'Alpha own goal',
        description: null,
        tags: null,
        status: 'todo',
        priority: null,
        userId: 'user-1',
        isEncrypted: false,
        updatedAt: '2026-01-15T00:00:00.000Z',
        workspaceId: null,
      },
    ])

    queue('events', [
      {
        id: 'event-ws',
        creatorId: 'user-1',
        title: 'Alpha event',
        description: 'alpha agenda',
        location: 'Room 1',
        meetingUrl: null,
        status: 'scheduled',
        startTime: '2026-03-01T10:00:00.000Z',
        updatedAt: '2026-02-04T00:00:00.000Z',
        workspaceId: 'ws-1',
      },
      {
        id: 'event-unreadable',
        creatorId: 'user-1',
        title: 'Alpha hidden event',
        description: null,
        location: null,
        meetingUrl: null,
        status: null,
        startTime: '2026-03-01T10:00:00.000Z',
        updatedAt: '2026-02-04T00:00:00.000Z',
        workspaceId: 'ws-foreign',
      },
      {
        id: 'event-location',
        creatorId: 'user-1',
        title: '',
        description: null,
        location: 'Alpha Hall',
        meetingUrl: null,
        status: null,
        startTime: '2026-03-01T10:00:00.000Z',
        updatedAt: '2026-02-04T00:00:00.000Z',
        workspaceId: null,
      },
      {
        id: 'event-starts',
        creatorId: 'user-1',
        title: 'Alpha start time',
        description: '   ',
        location: null,
        meetingUrl: null,
        status: null,
        startTime: '2026-03-01T10:00:00.000Z',
        updatedAt: '2026-02-04T00:00:00.000Z',
        workspaceId: null,
      },
      {
        id: 'event-personal',
        creatorId: 'owner-1',
        title: 'Alpha personal event',
        description: null,
        location: null,
        meetingUrl: null,
        status: null,
        startTime: '2026-03-01T10:00:00.000Z',
        updatedAt: '2026-02-04T00:00:00.000Z',
        workspaceId: null,
      },
      {
        id: 'event-stranger',
        creatorId: 'stranger',
        title: 'Alpha stranger event',
        description: null,
        location: null,
        meetingUrl: null,
        status: null,
        startTime: '2026-03-01T10:00:00.000Z',
        updatedAt: '2026-02-04T00:00:00.000Z',
        workspaceId: null,
      },
    ])

    queue('forms', [
      {
        id: 'form-ws',
        userId: 'user-1',
        title: 'Alpha form',
        description: 'alpha form description',
        fields: null,
        schemaJson: null,
        updatedAt: '2026-02-05T00:00:00.000Z',
        workspaceId: 'ws-1',
      },
      {
        id: 'form-unreadable',
        userId: 'user-1',
        title: 'Alpha hidden form',
        description: null,
        fields: null,
        schemaJson: null,
        updatedAt: '2026-02-05T00:00:00.000Z',
        workspaceId: 'ws-foreign',
      },
      {
        id: 'form-personal',
        userId: 'owner-1',
        title: '',
        description: null,
        fields: 'alpha field',
        schemaJson: null,
        updatedAt: '2026-02-05T00:00:00.000Z',
        workspaceId: null,
      },
      {
        id: 'form-stranger',
        userId: 'stranger',
        title: 'Alpha stranger form',
        description: null,
        fields: null,
        schemaJson: null,
        updatedAt: '2026-02-05T00:00:00.000Z',
        workspaceId: null,
      },
    ])

    queue('workflows', [
      {
        id: 'flow-meta-readable',
        ownerId: 'user-1',
        name: '',
        description: 'alpha flow description',
        niche: null,
        flowKind: 'automation',
        steps: null,
        triggers: null,
        reviewStatus: null,
        metadata: JSON.stringify({ workspaceId: 'ws-1' }),
        updatedAt: '2026-02-06T00:00:00.000Z',
        createdAt: '2026-01-01T00:00:00.000Z',
      },
      {
        id: 'flow-meta-unreadable',
        ownerId: 'user-1',
        name: 'Alpha hidden flow',
        description: null,
        niche: null,
        flowKind: null,
        steps: null,
        triggers: null,
        reviewStatus: null,
        metadata: JSON.stringify({ workspaceId: 'ws-foreign' }),
        updatedAt: '2026-02-06T00:00:00.000Z',
        createdAt: '2026-01-01T00:00:00.000Z',
      },
      {
        id: 'flow-kind',
        ownerId: 'user-1',
        name: 'Alpha kind flow',
        description: '',
        niche: null,
        flowKind: 'alpha-kind',
        steps: null,
        triggers: null,
        reviewStatus: null,
        metadata: null,
        updatedAt: null,
        createdAt: '2026-01-05T00:00:00.000Z',
      },
      {
        id: 'flow-project-meta',
        ownerId: 'user-1',
        name: 'Alpha project flow',
        description: '',
        niche: null,
        flowKind: '',
        steps: null,
        triggers: null,
        reviewStatus: null,
        metadata: JSON.stringify({ projectId: 'owner-1' }),
        updatedAt: null,
        createdAt: null,
      },
      {
        id: 'flow-bad-meta',
        ownerId: 'user-1',
        name: 'Alpha bad meta flow',
        description: null,
        niche: null,
        flowKind: null,
        steps: null,
        triggers: null,
        reviewStatus: null,
        metadata: 'not-json',
        updatedAt: '2026-02-06T00:00:00.000Z',
        createdAt: null,
      },
      {
        id: 'flow-array-meta',
        ownerId: 'user-1',
        name: 'Alpha array meta flow',
        description: null,
        niche: null,
        flowKind: null,
        steps: null,
        triggers: null,
        reviewStatus: null,
        metadata: '[1,2]',
        updatedAt: '2026-02-06T00:00:00.000Z',
        createdAt: null,
      },
      {
        id: 'flow-nonstring-meta',
        ownerId: 'user-1',
        name: 'Alpha numeric meta flow',
        description: null,
        niche: null,
        flowKind: null,
        steps: null,
        triggers: null,
        reviewStatus: null,
        metadata: JSON.stringify({ workspaceId: 42 }),
        updatedAt: '2026-02-06T00:00:00.000Z',
        createdAt: null,
      },
      {
        id: 'flow-filtered',
        ownerId: 'user-1',
        name: 'No match',
        description: null,
        niche: null,
        flowKind: null,
        steps: null,
        triggers: null,
        reviewStatus: null,
        metadata: null,
        updatedAt: null,
        createdAt: null,
      },
    ])

    queue('agenticSessions', [
      {
        id: 'session-ws',
        userId: 'user-1',
        title: '',
        harness: null,
        status: 'in_progress',
        targetType: null,
        targetId: 'alpha-target',
        updatedAt: null,
        workspaceId: 'ws-1',
      },
      {
        id: 'session-unreadable',
        userId: 'user-1',
        title: 'Alpha hidden session',
        harness: null,
        status: null,
        targetType: null,
        targetId: null,
        updatedAt: '2026-02-07T00:00:00.000Z',
        workspaceId: 'ws-foreign',
      },
      {
        id: 'session-harness',
        userId: 'user-1',
        title: 'Alpha session',
        harness: 'claude',
        status: null,
        targetType: null,
        targetId: null,
        updatedAt: '2026-02-07T00:00:00.000Z',
        workspaceId: null,
      },
      {
        id: 'session-other-user',
        userId: 'other-user',
        title: 'Alpha other session',
        harness: null,
        status: null,
        targetType: null,
        targetId: null,
        updatedAt: '2026-02-07T00:00:00.000Z',
        workspaceId: null,
      },
      {
        id: 'session-empty',
        userId: 'user-1',
        title: 'Alpha empty session',
        harness: null,
        status: '',
        targetType: null,
        targetId: null,
        updatedAt: null,
        workspaceId: null,
      },
      {
        id: 'session-filtered',
        userId: 'user-1',
        title: 'No match',
        harness: null,
        status: null,
        targetType: null,
        targetId: null,
        updatedAt: '2026-02-07T00:00:00.000Z',
        workspaceId: null,
      },
    ])

    // Workspace join selects in call order:
    // 1. vault join map, 2. totp join map, 3. candidate totp links, 4. totp row links
    queue(
      'workspaceObjects',
      [
        { entityId: 'vault-join', workspaceId: 'ws-k' },
        { entityId: 'vault-join', workspaceId: 'ws-k' },
        { entityId: 'vault-locked-join', workspaceId: 'bad-ws' },
      ],
      [
        { entityId: 'totp-shared', workspaceId: 'ws-k' },
        { entityId: 'totp-bad-link', workspaceId: 'bad-ws' },
      ],
      [{ entityId: 'totp-linked-personal', workspaceId: 'owner-1' }],
      [
        { entityId: 'totp-shared', workspaceId: 'ws-k' },
        { entityId: 'totp-shared', workspaceId: 'ws-k' },
        { entityId: 'totp-bad-link', workspaceId: 'bad-ws' },
      ],
    )

    queue('vaultItems', [
      {
        id: 'vault-ws',
        userId: 'user-1',
        title: '',
        username: 'bob',
        url: 'https://example.test',
        updatedAt: '2026-02-08T00:00:00.000Z',
        workspaceId: 'ws-k',
      },
      {
        id: 'vault-ws-locked',
        userId: 'user-1',
        title: 'Alpha locked vault',
        username: null,
        url: null,
        updatedAt: '2026-02-08T00:00:00.000Z',
        workspaceId: 'ws-other',
      },
      {
        id: 'vault-join',
        userId: 'user-1',
        title: 'Alpha joined vault',
        username: 'alice',
        url: null,
        updatedAt: '2026-02-08T00:00:00.000Z',
        workspaceId: null,
      },
      {
        id: 'vault-locked-join',
        userId: 'user-1',
        title: 'Alpha locked join vault',
        username: null,
        url: null,
        updatedAt: '2026-02-08T00:00:00.000Z',
        workspaceId: null,
      },
      {
        id: 'vault-own',
        userId: 'user-1',
        title: 'Alpha own vault',
        username: null,
        url: null,
        updatedAt: '2026-02-08T00:00:00.000Z',
        workspaceId: null,
      },
      {
        id: 'vault-personal',
        userId: 'owner-k',
        title: 'Alpha personal vault',
        username: null,
        url: 'https://owner.test',
        updatedAt: '2026-02-08T00:00:00.000Z',
        workspaceId: null,
      },
    ])

    // candidates select first, then totp rows select
    queue(
      'totpSecrets',
      [
        { id: 'totp-inherited' },
        { id: 'totp-linked-personal' },
        { id: 'totp-empty-links' },
      ],
      [
        {
          id: 'totp-shared',
          userId: 'user-1',
          account: 'acct-shared',
          metadata: JSON.stringify({
            issuer: 'IssuerA',
            accountName: 'AcctNameA',
            updatedAt: '2026-01-01T00:00:00.000Z',
          }),
          createdAt: '2025-01-01T00:00:00.000Z',
        },
        {
          id: 'totp-inherited',
          userId: 'owner-k',
          account: '',
          metadata: 'malformed',
          createdAt: '2025-02-01T00:00:00.000Z',
        },
        {
          id: 'totp-empty-links',
          userId: 'user-1',
          account: '',
          metadata: JSON.stringify({ issuer: '', accountName: '', workspaceId: '' }),
          createdAt: '2025-03-01T00:00:00.000Z',
        },
        {
          id: 'totp-own-attached',
          userId: 'user-1',
          account: 'acct-attached',
          metadata: JSON.stringify({
            issuer: 'IssuerB',
            accountName: '',
            workspaceId: 'ws-k',
          }),
          createdAt: '2025-04-01T00:00:00.000Z',
        },
        {
          id: 'totp-own-attached-locked',
          userId: 'user-1',
          account: 'acct-attached-locked',
          metadata: JSON.stringify({ workspaceId: 'bad-ws' }),
          createdAt: '2025-05-01T00:00:00.000Z',
        },
        {
          id: 'totp-bad-link',
          userId: 'user-1',
          account: 'acct-bad-link',
          metadata: null,
          createdAt: '2025-06-01T00:00:00.000Z',
        },
      ],
    )

    // loadSearchUsers: workspace rows, member rows, self row
    queue('workspaces', [{ id: 'ws-1', name: 'Alpha Workspace' }])
    queue('workspaceMembers', [
      {
        userId: 'm-1',
        workspaceId: 'ws-1',
        name: 'Member One',
        username: 'member1',
        image: null,
        updatedAt: '2026-01-02T00:00:00.000Z',
      },
      {
        userId: 'm-1',
        workspaceId: 'ws-1',
        name: 'Member One',
        username: 'member1',
        image: null,
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
      {
        userId: 'm-2',
        workspaceId: 'ws-1',
        name: '',
        username: undefined,
        image: null,
        updatedAt: '2026-01-03T00:00:00.000Z',
      },
    ])
    queue('user', [
      {
        id: 'user-1',
        name: 'Alpha Me',
        username: 'alpha',
        image: null,
        updatedAt: '2026-01-04T00:00:00.000Z',
      },
    ])
    mocks.queryUserDirectory.mockResolvedValue([
      {
        id: 'dir-1',
        name: 'Alpha Directory',
        username: 'alice',
        displayUsername: 'alice',
        image: 'img-dir-1',
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
      {
        id: 'dir-2',
        name: '',
        username: null,
        profileUsername: 'prof2',
        displayUsername: 'display2',
        image: null,
        profileAvatar: 'profile-avatar',
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
      {
        id: 'dir-3',
        name: '',
        username: null,
        profileUsername: null,
        displayUsername: 'display3',
        image: null,
        profileAvatar: null,
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
      {
        id: 'dir-4',
        name: '',
        username: null,
        displayUsername: null,
        image: null,
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
    ])
    mocks.resolveUserAvatars.mockResolvedValue(
      new Map([
        ['m-1', 'member-avatar'],
        ['dir-1', 'avatar-dir-1'],
      ]),
    )

    const response = await searchAll({ query: 'alpha', limit: 50 })

    // Ideas
    expect(finder(response, 'idea', 'idea-ws-plain')).toMatchObject({
      title: 'Alpha project',
      snippet: expect.stringContaining('alpha'),
      workspaceId: 'ws-1',
      ownerId: 'user-1',
    })
    expect(finder(response, 'idea', 'idea-ws-encrypted')).toMatchObject({
      title: 'Encrypted idea',
      snippet: 'Unlock in a Kylrix app to read this idea.',
    })
    expect(finder(response, 'idea', 'idea-ws-locked')).toBeUndefined()
    expect(finder(response, 'idea', 'idea-ws-unreadable')).toBeUndefined()
    expect(finder(response, 'idea', 'idea-personal')).toMatchObject({
      title: 'Untitled idea',
      snippet: expect.stringContaining('alpha'),
    })
    expect(finder(response, 'idea', 'idea-personal-encrypted')).toMatchObject({
      title: 'Encrypted idea',
    })
    expect(finder(response, 'idea', 'idea-personal-locked')).toBeUndefined()
    expect(finder(response, 'idea', 'idea-personal-stranger')).toBeUndefined()
    expect(finder(response, 'idea', 'idea-own-blank')).toMatchObject({ snippet: '' })
    expect(finder(response, 'idea', 'idea-own-zero-index')).toMatchObject({
      snippet: 'alpha starts here',
    })
    expect(finder(response, 'idea', 'idea-own-encrypted')).toMatchObject({
      title: 'Encrypted idea',
    })
    expect(finder(response, 'idea', 'idea-filtered-out')).toBeUndefined()

    // Goals
    expect(finder(response, 'goal', 'goal-ws')).toMatchObject({
      title: 'Alpha goal',
      snippet: expect.stringContaining('alpha'),
    })
    expect(finder(response, 'goal', 'goal-encrypted')).toMatchObject({
      title: 'Encrypted goal',
      snippet: 'Unlock in a Kylrix app to read this goal.',
    })
    expect(finder(response, 'goal', 'goal-locked')).toBeUndefined()
    expect(finder(response, 'goal', 'goal-unreadable')).toBeUndefined()
    expect(finder(response, 'goal', 'goal-personal-status')).toMatchObject({
      title: 'Untitled goal',
      snippet: 'Status: in progress',
    })
    expect(finder(response, 'goal', 'goal-personal-empty')).toMatchObject({
      snippet: '',
    })
    expect(finder(response, 'goal', 'goal-personal-encrypted')).toMatchObject({
      title: 'Encrypted goal',
    })
    expect(finder(response, 'goal', 'goal-personal-locked')).toBeUndefined()
    expect(finder(response, 'goal', 'goal-personal-stranger')).toBeUndefined()
    expect(finder(response, 'goal', 'goal-own-personal')).toMatchObject({
      title: 'Alpha own goal',
    })

    // Events
    expect(finder(response, 'event', 'event-ws')).toMatchObject({
      title: 'Alpha event',
      snippet: expect.stringContaining('alpha'),
    })
    expect(finder(response, 'event', 'event-unreadable')).toBeUndefined()
    expect(finder(response, 'event', 'event-location')).toMatchObject({
      title: 'Untitled event',
      snippet: 'Alpha Hall',
    })
    expect(finder(response, 'event', 'event-starts')).toMatchObject({
      snippet: 'Starts 2026-03-01T10:00:00.000Z',
    })
    expect(finder(response, 'event', 'event-personal')).toMatchObject({
      title: 'Alpha personal event',
    })
    expect(finder(response, 'event', 'event-stranger')).toBeUndefined()

    // Forms
    expect(finder(response, 'form', 'form-ws')).toMatchObject({
      title: 'Alpha form',
      snippet: expect.stringContaining('alpha'),
    })
    expect(finder(response, 'form', 'form-unreadable')).toBeUndefined()
    expect(finder(response, 'form', 'form-personal')).toMatchObject({
      title: 'Untitled form',
      snippet: '',
    })
    expect(finder(response, 'form', 'form-stranger')).toBeUndefined()

    // Flows
    expect(finder(response, 'flow', 'flow-meta-readable')).toMatchObject({
      title: 'Untitled flow',
      snippet: 'alpha flow description',
      workspaceId: 'ws-1',
    })
    expect(finder(response, 'flow', 'flow-meta-unreadable')).toBeUndefined()
    expect(finder(response, 'flow', 'flow-kind')).toMatchObject({
      snippet: 'alpha-kind',
      updatedAt: '2026-01-05T00:00:00.000Z',
      workspaceId: null,
    })
    expect(finder(response, 'flow', 'flow-project-meta')).toMatchObject({
      snippet: '',
      updatedAt: '',
      workspaceId: 'owner-1',
    })
    expect(finder(response, 'flow', 'flow-bad-meta')).toMatchObject({
      snippet: '',
      workspaceId: null,
    })
    expect(finder(response, 'flow', 'flow-array-meta')).toBeDefined()
    expect(finder(response, 'flow', 'flow-nonstring-meta')).toBeDefined()
    expect(finder(response, 'flow', 'flow-filtered')).toBeUndefined()

    // Agent sessions
    expect(finder(response, 'agent_session', 'session-ws')).toMatchObject({
      title: 'Untitled session',
      snippet: 'Status: in_progress',
      updatedAt: '',
    })
    expect(finder(response, 'agent_session', 'session-unreadable')).toBeUndefined()
    expect(finder(response, 'agent_session', 'session-harness')).toMatchObject({
      snippet: 'claude',
    })
    expect(finder(response, 'agent_session', 'session-other-user')).toBeUndefined()
    expect(finder(response, 'agent_session', 'session-empty')).toMatchObject({
      snippet: '',
    })
    expect(finder(response, 'agent_session', 'session-filtered')).toBeUndefined()

    // Vault
    expect(finder(response, 'vault', 'vault-ws')).toMatchObject({
      title: 'Untitled vault item',
      snippet: 'bob · https://example.test',
      workspaceId: 'ws-k',
      workspaceIds: ['ws-k'],
    })
    expect(finder(response, 'vault', 'vault-ws-locked')).toBeUndefined()
    expect(finder(response, 'vault', 'vault-join')).toMatchObject({
      workspaceId: 'ws-k',
      workspaceIds: ['ws-k'],
      snippet: 'alice',
    })
    expect(finder(response, 'vault', 'vault-locked-join')).toBeUndefined()
    expect(finder(response, 'vault', 'vault-own')).toMatchObject({
      title: 'Alpha own vault',
      snippet: 'Vault item',
      workspaceId: null,
    })
    expect(finder(response, 'vault', 'vault-own')?.workspaceIds).toBeUndefined()
    expect(finder(response, 'vault', 'vault-personal')).toMatchObject({
      snippet: 'https://owner.test',
    })

    // Totp
    expect(finder(response, 'totp', 'totp-shared')).toMatchObject({
      title: 'IssuerA',
      snippet: 'AcctNameA · acct-shared',
      updatedAt: '2026-01-01T00:00:00.000Z',
      workspaceId: 'ws-k',
      workspaceIds: ['ws-k'],
    })
    expect(finder(response, 'totp', 'totp-inherited')).toMatchObject({
      title: 'Authenticator',
      snippet: 'Authenticator',
      updatedAt: '2025-02-01T00:00:00.000Z',
      workspaceId: 'owner-k',
      workspaceIds: ['owner-k'],
    })
    expect(finder(response, 'totp', 'totp-empty-links')).toMatchObject({
      title: 'Authenticator',
      workspaceId: null,
    })
    expect(finder(response, 'totp', 'totp-empty-links')?.workspaceIds).toBeUndefined()
    expect(finder(response, 'totp', 'totp-own-attached')).toMatchObject({
      title: 'IssuerB',
      updatedAt: '2025-04-01T00:00:00.000Z',
    })
    expect(finder(response, 'totp', 'totp-own-attached-locked')).toBeUndefined()
    expect(finder(response, 'totp', 'totp-bad-link')).toBeUndefined()

    // Users
    expect(finder(response, 'user', 'dir-1')).toMatchObject({
      title: 'Alpha Directory',
      username: 'alice',
      image: 'avatar-dir-1',
      isSelf: false,
    })
    expect(finder(response, 'user', 'dir-2')).toMatchObject({
      title: 'prof2',
      username: 'prof2',
      image: 'profile-avatar',
    })
    expect(finder(response, 'user', 'dir-3')).toMatchObject({
      title: 'display3',
      username: 'display3',
      image: null,
    })
    expect(finder(response, 'user', 'dir-4')).toMatchObject({
      title: 'Kylrix user',
      username: null,
      snippet: 'Kylrix user',
    })
    expect(finder(response, 'user', 'm-1')).toMatchObject({
      title: 'Member One',
      image: 'member-avatar',
      workspaceIds: ['ws-1'],
    })
    expect(finder(response, 'user', 'm-2')).toMatchObject({
      title: 'Kylrix user',
    })
    expect(finder(response, 'user', 'user-1')).toMatchObject({
      title: 'Alpha Me',
      isSelf: true,
      snippet: '@alpha · You · Alpha Workspace',
    })

    // Ordering and scoring
    expect(response.hits[0].score).toBeGreaterThanOrEqual(response.hits.at(-1)!.score!)
    expect(mocks.ensureGoalEncryptionSchema).toHaveBeenCalledTimes(1)
  })
})
