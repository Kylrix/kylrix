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

describe('searchAll requested workspace scope', () => {
  it('searches a real workspace across flows, sessions, vault, totp, and users', async () => {
    mocks.getWorkspaceCapabilities.mockResolvedValue({
      readIds: ['ws-1'],
      keychainIds: ['ws-1'],
    })
    mocks.getPersonalWorkspaceGrants.mockResolvedValue({
      readOwnerIds: [],
      keychainOwnerIds: [],
    })

    queue('ideas', [
      {
        id: 'idea-real',
        title: 'Alpha real idea',
        content: 'alpha body',
        summary: null,
        tags: null,
        category: null,
        format: null,
        userId: 'user-1',
        isEncrypted: false,
        updatedAt: '2026-02-01T00:00:00.000Z',
        workspaceId: 'ws-1',
      },
    ])
    queue('goals', [
      {
        id: 'goal-real',
        title: 'Alpha real goal',
        description: 'alpha goal',
        tags: null,
        status: 'todo',
        priority: null,
        userId: 'user-1',
        isEncrypted: false,
        updatedAt: '2026-02-01T00:00:00.000Z',
        workspaceId: 'ws-1',
      },
    ])
    queue('events', [
      {
        id: 'event-real',
        creatorId: 'user-1',
        title: 'Alpha real event',
        description: null,
        location: null,
        meetingUrl: null,
        status: null,
        startTime: '2026-03-01T10:00:00.000Z',
        updatedAt: '2026-02-01T00:00:00.000Z',
        workspaceId: 'ws-1',
      },
    ])
    queue('forms', [
      {
        id: 'form-real',
        userId: 'user-1',
        title: 'Alpha real form',
        description: null,
        fields: null,
        schemaJson: null,
        updatedAt: '2026-02-01T00:00:00.000Z',
        workspaceId: 'ws-1',
      },
    ])

    // Workspace join selects: flow links, vault links, totp links, totp row links.
    queue(
      'workspaceObjects',
      [
        { entityId: 'flow-real-join', workspaceId: 'ws-1' },
        { entityId: 'flow-real-meta-joined', workspaceId: 'ws-1' },
      ],
      [{ entityId: 'vault-real-join', workspaceId: 'ws-1' }],
      [{ entityId: 'totp-real-join', workspaceId: 'ws-1' }],
      [
        { entityId: 'totp-real-join', workspaceId: 'ws-1' },
        { entityId: 'totp-real-join', workspaceId: 'ws-1' },
      ],
    )

    queue('workflows', [
      {
        id: 'flow-real-meta',
        ownerId: 'user-1',
        name: 'Alpha meta flow',
        description: null,
        niche: null,
        flowKind: null,
        steps: null,
        triggers: null,
        reviewStatus: null,
        metadata: JSON.stringify({ workspaceId: 'ws-1' }),
        updatedAt: '2026-02-02T00:00:00.000Z',
        createdAt: null,
      },
      {
        id: 'flow-real-join',
        ownerId: 'user-1',
        name: 'Alpha joined flow',
        description: null,
        niche: null,
        flowKind: null,
        steps: null,
        triggers: null,
        reviewStatus: null,
        metadata: null,
        updatedAt: null,
        createdAt: '2026-01-02T00:00:00.000Z',
      },
      {
        id: 'flow-real-skip',
        ownerId: 'user-1',
        name: 'Alpha unlinked flow',
        description: null,
        niche: null,
        flowKind: null,
        steps: null,
        triggers: null,
        reviewStatus: null,
        metadata: null,
        updatedAt: '2026-02-02T00:00:00.000Z',
        createdAt: null,
      },
      {
        id: 'flow-real-meta-joined',
        ownerId: 'user-1',
        name: 'Alpha other meta flow',
        description: null,
        niche: null,
        flowKind: null,
        steps: null,
        triggers: null,
        reviewStatus: null,
        metadata: JSON.stringify({ workspaceId: 'ws-other' }),
        updatedAt: '2026-02-02T00:00:00.000Z',
        createdAt: null,
      },
    ])

    queue('agenticSessions', [
      {
        id: 'session-real',
        userId: 'user-1',
        title: 'Alpha real session',
        harness: null,
        status: 'done',
        targetType: null,
        targetId: null,
        updatedAt: '2026-02-03T00:00:00.000Z',
        workspaceId: 'ws-1',
      },
    ])

    queue('vaultItems', [
      {
        id: 'vault-real-ws',
        userId: 'user-1',
        title: 'Alpha real vault',
        username: null,
        url: null,
        updatedAt: '2026-02-04T00:00:00.000Z',
        workspaceId: 'ws-1',
      },
      {
        id: 'vault-real-join',
        userId: 'user-1',
        title: 'Alpha joined vault',
        username: 'user',
        url: 'https://join.test',
        updatedAt: '2026-02-04T00:00:00.000Z',
        workspaceId: null,
      },
      {
        id: 'vault-real-own',
        userId: 'user-1',
        title: 'Alpha own vault',
        username: null,
        url: null,
        updatedAt: '2026-02-04T00:00:00.000Z',
        workspaceId: null,
      },
    ])

    queue('totpSecrets', [
      {
        id: 'totp-real-join',
        userId: 'user-1',
        account: 'alpha-totp',
        metadata: JSON.stringify({
          issuer: 'Issuer Real',
          accountName: 'Acct Real',
          updatedAt: '2026-02-05T00:00:00.000Z',
        }),
        createdAt: '2026-01-05T00:00:00.000Z',
      },
    ])

    queue('workspaces', [{ id: 'ws-1', name: 'Real Space' }])
    queue('workspaceMembers', [
      {
        userId: 'member-real',
        workspaceId: 'ws-1',
        name: 'Alpha Member',
        username: 'alphamember',
        image: null,
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
    ])
    queue('user', [
      {
        id: 'user-1',
        name: 'Alpha Me',
        username: 'alphame',
        image: null,
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
    ])

    const response = await searchAll({ query: 'alpha', workspaceId: 'ws-1', limit: 50 })
    expect(finder(response, 'idea', 'idea-real')).toBeDefined()
    expect(finder(response, 'goal', 'goal-real')).toBeDefined()
    expect(finder(response, 'event', 'event-real')).toBeDefined()
    expect(finder(response, 'form', 'form-real')).toBeDefined()
    expect(finder(response, 'flow', 'flow-real-meta')).toMatchObject({
      workspaceId: 'ws-1',
    })
    expect(finder(response, 'flow', 'flow-real-join')).toMatchObject({
      workspaceId: 'ws-1',
      updatedAt: '2026-01-02T00:00:00.000Z',
    })
    expect(finder(response, 'flow', 'flow-real-skip')).toBeUndefined()
    expect(finder(response, 'flow', 'flow-real-meta-joined')).toMatchObject({
      workspaceId: 'ws-other',
    })
    expect(finder(response, 'agent_session', 'session-real')).toBeDefined()
    expect(finder(response, 'vault', 'vault-real-ws')).toMatchObject({
      workspaceId: 'ws-1',
      workspaceIds: ['ws-1'],
    })
    expect(finder(response, 'vault', 'vault-real-join')).toMatchObject({
      workspaceId: 'ws-1',
      workspaceIds: ['ws-1'],
      snippet: 'user · https://join.test',
    })
    expect(finder(response, 'vault', 'vault-real-own')).toMatchObject({
      workspaceId: null,
    })
    expect(finder(response, 'totp', 'totp-real-join')).toMatchObject({
      title: 'Issuer Real',
      snippet: 'Acct Real · alpha-totp',
      workspaceId: 'ws-1',
      workspaceIds: ['ws-1'],
    })
    expect(finder(response, 'user', 'user-1')).toMatchObject({
      workspaceId: 'ws-1',
      isSelf: true,
    })
    expect(finder(response, 'user', 'member-real')).toMatchObject({
      workspaceId: 'ws-1',
    })
    expect(mocks.queryUserDirectory).not.toHaveBeenCalled()
  })

  it('handles real workspace requests with empty joins or missing keychain access', async () => {
    mocks.getWorkspaceCapabilities.mockResolvedValue({
      readIds: ['ws-plain', 'ws-readonly'],
      keychainIds: ['ws-plain'],
    })
    mocks.getPersonalWorkspaceGrants.mockResolvedValue({
      readOwnerIds: [],
      keychainOwnerIds: [],
    })

    expect(
      await searchAll({ query: 'alpha', workspaceId: 'ws-plain' }),
    ).toEqual({ hits: [], hasMore: false })
    expect(
      await searchAll({ query: 'alpha', workspaceId: 'ws-readonly' }),
    ).toEqual({ hits: [], hasMore: false })
  })

  it('searches personal owner scopes across all kinds', async () => {
    mocks.getWorkspaceCapabilities.mockResolvedValue({
      readIds: ['ws-k'],
      keychainIds: ['owner-1', 'ws-k'],
    })
    mocks.getPersonalWorkspaceGrants.mockResolvedValue({
      readOwnerIds: ['owner-1'],
      keychainOwnerIds: ['owner-1'],
    })

    queue('ideas', [
      {
        id: 'idea-scoped',
        title: 'Alpha scoped idea',
        content: 'alpha',
        summary: null,
        tags: null,
        category: null,
        format: null,
        userId: 'owner-1',
        isEncrypted: false,
        updatedAt: '2026-02-01T00:00:00.000Z',
        workspaceId: null,
      },
    ])
    queue('goals', [
      {
        id: 'goal-scoped',
        title: 'Alpha scoped goal',
        description: 'alpha',
        tags: null,
        status: 'todo',
        priority: null,
        userId: 'owner-1',
        isEncrypted: false,
        updatedAt: '2026-02-01T00:00:00.000Z',
        workspaceId: 'owner-1',
      },
    ])
    queue('events', [
      {
        id: 'event-scoped',
        creatorId: 'owner-1',
        title: 'Alpha scoped event',
        description: null,
        location: null,
        meetingUrl: null,
        status: null,
        startTime: '2026-03-01T10:00:00.000Z',
        updatedAt: '2026-02-01T00:00:00.000Z',
        workspaceId: null,
      },
    ])
    queue('forms', [
      {
        id: 'form-scoped',
        userId: 'owner-1',
        title: 'Alpha scoped form',
        description: null,
        fields: null,
        schemaJson: null,
        updatedAt: '2026-02-01T00:00:00.000Z',
        workspaceId: null,
      },
    ])

    // Workspace join selects: flow links, vault links, totp links, totp row links.
    queue(
      'workspaceObjects',
      [
        { entityId: 'flow-scoped-meta-joined', workspaceId: 'owner-1' },
        { entityId: 'flow-scoped-meta-joined', workspaceId: 'owner-1' },
        { entityId: 'flow-scoped-owner-joined', workspaceId: 'owner-1' },
      ],
      [{ entityId: 'vault-scoped-join', workspaceId: 'owner-1' }],
      [{ entityId: 'totp-scoped-owner-link', workspaceId: 'owner-1' }],
      [
        { entityId: 'totp-scoped-owner-link', workspaceId: 'owner-1' },
        { entityId: 'totp-scoped-weird', workspaceId: 'ws-k' },
      ],
    )

    queue('workflows', [
      {
        id: 'flow-scoped-meta-match',
        ownerId: 'user-1',
        name: 'Alpha meta match flow',
        description: null,
        niche: null,
        flowKind: null,
        steps: null,
        triggers: null,
        reviewStatus: null,
        metadata: JSON.stringify({ workspaceId: 'owner-1' }),
        updatedAt: '2026-02-02T00:00:00.000Z',
        createdAt: null,
      },
      {
        id: 'flow-scoped-meta-joined',
        ownerId: 'user-1',
        name: 'Alpha meta joined flow',
        description: null,
        niche: null,
        flowKind: null,
        steps: null,
        triggers: null,
        reviewStatus: null,
        metadata: JSON.stringify({ workspaceId: 'ws-other' }),
        updatedAt: '2026-02-02T00:00:00.000Z',
        createdAt: null,
      },
      {
        id: 'flow-scoped-meta-skip',
        ownerId: 'user-1',
        name: 'Alpha meta skip flow',
        description: null,
        niche: null,
        flowKind: null,
        steps: null,
        triggers: null,
        reviewStatus: null,
        metadata: JSON.stringify({ workspaceId: 'ws-other' }),
        updatedAt: '2026-02-02T00:00:00.000Z',
        createdAt: null,
      },
      {
        id: 'flow-scoped-owner-match',
        ownerId: 'owner-1',
        name: 'Alpha owner match flow',
        description: null,
        niche: null,
        flowKind: null,
        steps: null,
        triggers: null,
        reviewStatus: null,
        metadata: null,
        updatedAt: '2026-02-02T00:00:00.000Z',
        createdAt: null,
      },
      {
        id: 'flow-scoped-owner-skip',
        ownerId: 'user-1',
        name: 'Alpha owner skip flow',
        description: null,
        niche: null,
        flowKind: null,
        steps: null,
        triggers: null,
        reviewStatus: null,
        metadata: null,
        updatedAt: '2026-02-02T00:00:00.000Z',
        createdAt: null,
      },
      {
        id: 'flow-scoped-owner-joined',
        ownerId: 'user-1',
        name: 'Alpha owner joined flow',
        description: null,
        niche: null,
        flowKind: null,
        steps: null,
        triggers: null,
        reviewStatus: null,
        metadata: null,
        updatedAt: '2026-02-02T00:00:00.000Z',
        createdAt: null,
      },
    ])

    queue('agenticSessions', [
      {
        id: 'session-scoped-ws',
        userId: 'user-1',
        title: 'Alpha scoped session',
        harness: null,
        status: 'done',
        targetType: null,
        targetId: null,
        updatedAt: '2026-02-03T00:00:00.000Z',
        workspaceId: 'owner-1',
      },
      {
        id: 'session-scoped-null',
        userId: 'user-1',
        title: 'Alpha personal session',
        harness: null,
        status: null,
        targetType: null,
        targetId: null,
        updatedAt: '2026-02-03T00:00:00.000Z',
        workspaceId: null,
      },
      {
        id: 'session-scoped-other',
        userId: 'owner-1',
        title: 'Alpha other session',
        harness: null,
        status: null,
        targetType: null,
        targetId: null,
        updatedAt: '2026-02-03T00:00:00.000Z',
        workspaceId: null,
      },
    ])

    queue('vaultItems', [
      {
        id: 'vault-scoped-legacy',
        userId: 'owner-1',
        title: 'Alpha legacy vault',
        username: null,
        url: null,
        updatedAt: '2026-02-04T00:00:00.000Z',
        workspaceId: null,
      },
      {
        id: 'vault-scoped-join',
        userId: 'owner-1',
        title: 'Alpha joined scoped vault',
        username: 'owner',
        url: null,
        updatedAt: '2026-02-04T00:00:00.000Z',
        workspaceId: null,
      },
    ])

    queue('totpSecrets', [
      {
        id: 'totp-scoped-owner-link',
        userId: 'other-user',
        account: 'acct-link',
        metadata: null,
        createdAt: '2026-01-05T00:00:00.000Z',
      },
      {
        id: 'totp-scoped-unlinked-owner',
        userId: 'owner-1',
        account: 'acct-owner',
        metadata: null,
        createdAt: '2026-01-06T00:00:00.000Z',
      },
      {
        id: 'totp-scoped-unlinked-other',
        userId: 'user-1',
        account: 'acct-other',
        metadata: null,
        createdAt: '2026-01-07T00:00:00.000Z',
      },
      {
        id: 'totp-scoped-weird',
        userId: 'owner-1',
        account: 'acct-weird',
        metadata: null,
        createdAt: '2026-01-08T00:00:00.000Z',
      },
    ])

    queue('workspaces', [{ id: 'owner-1', name: 'Personal Space' }])
    queue('workspaceMembers', [
      {
        userId: 'member-scoped',
        workspaceId: 'owner-1',
        name: 'Alpha Scoped Member',
        username: 'alphascoped',
        image: null,
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
    ])
    queue('user', [
      {
        id: 'user-1',
        name: 'Alpha Self',
        username: 'selfalpha',
        image: null,
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
    ])

    const response = await searchAll({ query: 'alpha', workspaceId: 'owner-1', limit: 50 })
    expect(finder(response, 'idea', 'idea-scoped')).toBeDefined()
    expect(finder(response, 'goal', 'goal-scoped')).toBeDefined()
    expect(finder(response, 'event', 'event-scoped')).toBeDefined()
    expect(finder(response, 'form', 'form-scoped')).toBeDefined()
    expect(finder(response, 'flow', 'flow-scoped-meta-match')).toMatchObject({
      workspaceId: 'owner-1',
    })
    expect(finder(response, 'flow', 'flow-scoped-meta-joined')).toMatchObject({
      workspaceId: 'ws-other',
    })
    expect(finder(response, 'flow', 'flow-scoped-meta-skip')).toBeUndefined()
    expect(finder(response, 'flow', 'flow-scoped-owner-match')).toMatchObject({
      workspaceId: null,
    })
    expect(finder(response, 'flow', 'flow-scoped-owner-skip')).toBeUndefined()
    expect(finder(response, 'flow', 'flow-scoped-owner-joined')).toMatchObject({
      workspaceId: null,
    })
    expect(finder(response, 'agent_session', 'session-scoped-ws')).toBeDefined()
    expect(finder(response, 'agent_session', 'session-scoped-null')).toBeDefined()
    expect(finder(response, 'agent_session', 'session-scoped-other')).toBeUndefined()
    expect(finder(response, 'vault', 'vault-scoped-legacy')).toMatchObject({
      workspaceId: null,
    })
    expect(finder(response, 'vault', 'vault-scoped-legacy')?.workspaceIds).toBeUndefined()
    expect(finder(response, 'vault', 'vault-scoped-join')).toMatchObject({
      workspaceId: 'owner-1',
      workspaceIds: ['owner-1'],
    })
    expect(finder(response, 'totp', 'totp-scoped-owner-link')).toMatchObject({
      workspaceId: 'owner-1',
      workspaceIds: ['owner-1'],
      title: 'acct-link',
    })
    expect(finder(response, 'totp', 'totp-scoped-unlinked-owner')).toMatchObject({
      workspaceId: 'owner-1',
      title: 'acct-owner',
    })
    expect(finder(response, 'totp', 'totp-scoped-unlinked-other')).toBeUndefined()
    expect(finder(response, 'totp', 'totp-scoped-weird')).toBeUndefined()
    expect(finder(response, 'user', 'member-scoped')).toBeDefined()
    expect(finder(response, 'user', 'user-1')).toMatchObject({ isSelf: true })
  })

  it('blocks personal scopes without keychain access and allows the signed-in user scope', async () => {
    mocks.getWorkspaceCapabilities.mockResolvedValue({
      readIds: [],
      keychainIds: [],
    })
    mocks.getPersonalWorkspaceGrants.mockResolvedValue({
      readOwnerIds: ['owner-denied'],
      keychainOwnerIds: [],
    })
    expect(
      await searchAll({ query: 'alpha', workspaceId: 'owner-denied' }),
    ).toEqual({ hits: [], hasMore: false })

    mocks.getPersonalWorkspaceGrants.mockResolvedValue({
      readOwnerIds: [],
      keychainOwnerIds: [],
    })
    queue('vaultItems', [
      {
        id: 'vault-self',
        userId: 'user-1',
        title: 'Alpha self vault',
        username: null,
        url: null,
        updatedAt: '2026-02-04T00:00:00.000Z',
        workspaceId: null,
      },
    ])
    queue('totpSecrets', [
      {
        id: 'totp-self',
        userId: 'user-1',
        account: 'self-totp',
        metadata: null,
        createdAt: '2026-01-05T00:00:00.000Z',
      },
    ])

    const response = await searchAll({
      query: 'alpha',
      workspaceId: 'user-1',
      limit: 50,
    })
    expect(finder(response, 'vault', 'vault-self')).toMatchObject({
      workspaceId: null,
    })
    expect(finder(response, 'totp', 'totp-self')).toMatchObject({
      workspaceId: 'user-1',
    })
  })

  it('returns no user hits when normalized search tokens are empty', async () => {
    const response = await searchAll({ query: '@@@' })
    expect(response).toEqual({ hits: [], hasMore: false })
  })
})
