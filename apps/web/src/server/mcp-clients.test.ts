import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => {
  const col = (name: string) => ({ col: name })
  const schema = {
    oauthAccessToken: {
      id: col('oauthAccessToken.id'),
      clientId: col('oauthAccessToken.clientId'),
      scopes: col('oauthAccessToken.scopes'),
      resources: col('oauthAccessToken.resources'),
      createdAt: col('oauthAccessToken.createdAt'),
      expiresAt: col('oauthAccessToken.expiresAt'),
      revoked: col('oauthAccessToken.revoked'),
      userId: col('oauthAccessToken.userId'),
    },
    oauthRefreshToken: {
      id: col('oauthRefreshToken.id'),
      clientId: col('oauthRefreshToken.clientId'),
      scopes: col('oauthRefreshToken.scopes'),
      resources: col('oauthRefreshToken.resources'),
      createdAt: col('oauthRefreshToken.createdAt'),
      expiresAt: col('oauthRefreshToken.expiresAt'),
      revoked: col('oauthRefreshToken.revoked'),
      userId: col('oauthRefreshToken.userId'),
    },
    oauthConsent: {
      id: col('oauthConsent.id'),
      clientId: col('oauthConsent.clientId'),
      scopes: col('oauthConsent.scopes'),
      resources: col('oauthConsent.resources'),
      createdAt: col('oauthConsent.createdAt'),
      userId: col('oauthConsent.userId'),
    },
    oauthClientResource: {
      clientId: col('oauthClientResource.clientId'),
      resourceId: col('oauthClientResource.resourceId'),
    },
    oauthClient: {
      clientId: col('oauthClient.clientId'),
      name: col('oauthClient.name'),
      uri: col('oauthClient.uri'),
    },
  }

  type QueueEntry = unknown

  const state = {
    selectQueue: [] as QueueEntry[],
    selectCalls: [] as unknown[],
    deleteCalls: [] as unknown[],
    updateCalls: [] as unknown[],
    failDelete: false,
    failUpdate: false,
  }

  const buildSelectQuery = (next: QueueEntry) => {
    const query = {
      from: () => query,
      where: () => query,
      limit: () => query,
      catch: (onRejected: (error: unknown) => unknown) => {
        if (next && typeof next === 'object' && '__reject' in next) {
          return Promise.reject((next as { __reject: unknown }).__reject).catch(onRejected)
        }
        return Promise.resolve(next ?? [])
      },
    }
    return query
  }

  const select = vi.fn((fields: unknown) => {
    state.selectCalls.push(fields)
    const next = state.selectQueue.shift()
    if (next && typeof next === 'object' && '__throw' in next) {
      throw (next as { __throw: unknown }).__throw
    }
    return buildSelectQuery(next)
  })

  const deleteFn = vi.fn((table: unknown) => ({
    where: (condition: unknown) => {
      state.deleteCalls.push({ table, condition })
      return {
        catch: (onRejected: (error: unknown) => unknown) => {
          if (state.failDelete) {
            return Promise.reject(new Error('delete failed')).catch(onRejected)
          }
          return Promise.resolve()
        },
      }
    },
  }))

  const updateFn = vi.fn((table: unknown) => ({
    set: (values: unknown) => {
      state.updateCalls.push({ table, values })
      return {
        where: (condition: unknown) => ({
          catch: (onRejected: (error: unknown) => unknown) => {
            if (state.failUpdate) {
              return Promise.reject(new Error('update failed')).catch(onRejected)
            }
            return Promise.resolve()
          },
        }),
      }
    },
  }))

  return {
    schema,
    state,
    select,
    deleteFn,
    updateFn,
    getSession: vi.fn(),
    getRequestHeaders: vi.fn(() => ({ cookie: 'session=abc' })),
    queryAuditLogs: vi.fn(),
    listTokensForUser: vi.fn(),
    revokeTokenForUser: vi.fn(),
    eq: vi.fn((left: unknown, right: unknown) => ({ op: 'eq', left, right })),
    and: vi.fn((...items: unknown[]) => ({ op: 'and', items })),
    inArray: vi.fn((column: unknown, values: unknown[]) => ({ op: 'inArray', column, values })),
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
vi.mock('./db/client', () => ({
  db: {
    select: mocks.select,
    delete: mocks.deleteFn,
    update: mocks.updateFn,
  },
  schema: mocks.schema,
}))
vi.mock('./audit', () => ({
  queryAuditLogs: mocks.queryAuditLogs,
}))
vi.mock('./pats', () => ({
  listTokensForUser: mocks.listTokensForUser,
  revokeTokenForUser: mocks.revokeTokenForUser,
}))

import {
  listMcpClients,
  listMcpClientsForUser,
  revokeMcpClient,
} from './mcp-clients'

const NOW = Date.parse('2026-06-01T00:00:00.000Z')
const reject = (error: unknown) => ({ __reject: error })
const throwSelect = (error: unknown) => ({ __throw: error })

const session = (userId: string | null = 'u1') => ({
  user: { id: userId },
})

const token = (overrides: Record<string, unknown> = {}) => ({
  id: 't1',
  name: 'Agent Key',
  prefix: 'kx_',
  category: 'pat',
  scopes: ['read'],
  createdAt: '2026-01-01T00:00:00.000Z',
  lastUsedAt: null,
  status: 'active',
  expiresAt: null,
  agentId: null,
  ...overrides,
})

const auditEntry = (overrides: Record<string, unknown> = {}) => ({
  actorId: 'u1',
  metadata: null,
  userAgent: null,
  createdAt: '2026-05-01T00:00:00.000Z',
  ...overrides,
})

beforeEach(() => {
  vi.clearAllMocks()
  vi.spyOn(Date, 'now').mockReturnValue(NOW)
  mocks.state.selectQueue.length = 0
  mocks.state.selectCalls.length = 0
  mocks.state.deleteCalls.length = 0
  mocks.state.updateCalls.length = 0
  mocks.state.failDelete = false
  mocks.state.failUpdate = false
  mocks.getSession.mockResolvedValue(session())
  mocks.getRequestHeaders.mockReturnValue({ cookie: 'session=abc' })
  mocks.queryAuditLogs.mockResolvedValue({
    entries: [],
    nextCursor: null,
    nextCursorId: null,
    hasMore: false,
  })
  mocks.listTokensForUser.mockResolvedValue([])
  mocks.revokeTokenForUser.mockResolvedValue(undefined)
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('listMcpClientsForUser', () => {
  it('returns empty results for missing users and swallows query failures', async () => {
    expect(await listMcpClientsForUser('')).toEqual([])
    expect(mocks.select).not.toHaveBeenCalled()

    mocks.queryAuditLogs.mockRejectedValue(new Error('audit down'))
    mocks.listTokensForUser.mockRejectedValue(new Error('tokens down'))
    mocks.state.selectQueue = [
      reject(new Error('access down')),
      reject(new Error('refresh down')),
      reject(new Error('consent down')),
      reject(new Error('resource down')),
    ]
    expect(await listMcpClientsForUser('u1')).toEqual([])

    mocks.state.selectQueue = [throwSelect(new Error('select exploded'))]
    expect(await listMcpClientsForUser('u1')).toEqual([])
  })

  it('aggregates active OAuth MCP clients, merges consent rows, and falls back client metadata', async () => {
    const accessRows = [
      {
        clientId: '',
        scopes: ['empty'],
        resources: [],
        createdAt: '2026-01-01T00:00:00.000Z',
        expiresAt: null,
        revoked: null,
      },
      {
        clientId: 'c-revoked',
        scopes: [],
        resources: [],
        createdAt: '2026-01-01T00:00:00.000Z',
        expiresAt: null,
        revoked: new Date('2026-01-02T00:00:00.000Z'),
      },
      {
        clientId: 'c-expired',
        scopes: [],
        resources: [],
        createdAt: '2026-01-01T00:00:00.000Z',
        expiresAt: new Date(NOW),
        revoked: null,
      },
      {
        clientId: 'c1',
        scopes: 'scope.read, scope.write, ',
        resources: ['https://a.example/mcp'],
        createdAt: new Date('2026-01-02T00:00:00.000Z'),
        expiresAt: new Date('2027-01-01T00:00:00.000Z'),
        revoked: null,
      },
      {
        clientId: 'c4',
        scopes: JSON.stringify(['arrayScope', 5]),
        resources: 'not-json-resource',
        createdAt: Date.parse('2026-01-04T00:00:00.000Z'),
        expiresAt: null,
        revoked: null,
      },
      {
        clientId: 'c6',
        scopes: [],
        resources: [],
        createdAt: '2026-01-01T00:00:00.000Z',
        expiresAt: null,
        revoked: null,
      },
      {
        clientId: 'c7',
        scopes: [],
        resources: [],
        createdAt: '2026-01-01T00:00:00.000Z',
        expiresAt: null,
        revoked: null,
      },
      {
        clientId: 'c-dates',
        scopes: null,
        resources: ['https://dates.example/mcp'],
        createdAt: new Date('invalid'),
        expiresAt: null,
        revoked: null,
      },
      {
        clientId: 'c-raw-date',
        scopes: 42,
        resources: ['https://raw.example/mcp'],
        createdAt: 'not-a-real-date',
        expiresAt: null,
        revoked: null,
      },
      {
        clientId: 'c-nan-date',
        scopes: [5, 'rawArrayScope'],
        resources: [7, 'https://array.example/mcp'],
        createdAt: Number.NaN,
        expiresAt: null,
        revoked: null,
      },
      {
        clientId: 'c-no-consent',
        scopes: ['only.scope'],
        resources: ['https://no-consent.example/mcp'],
        createdAt: '2026-01-07T00:00:00.000Z',
        expiresAt: null,
        revoked: null,
      },
      {
        clientId: 'c-json-string',
        scopes: '"quoted"',
        resources: ['https://quoted.example/mcp'],
        createdAt: '2026-01-06T00:00:00.000Z',
        expiresAt: null,
        revoked: null,
      },
    ]
    const refreshRows = [
      {
        clientId: 'c8',
        scopes: 'refresh.scope',
        resources: JSON.stringify(['https://refresh.example/mcp/', 5]),
        createdAt: 1770000000000,
        expiresAt: null,
        revoked: null,
      },
      {
        clientId: 'c-refresh-expired',
        scopes: [],
        resources: [],
        createdAt: '2026-01-01T00:00:00.000Z',
        expiresAt: new Date(NOW - 1),
        revoked: null,
      },
    ]
    const consentRows = [
      {
        clientId: 'c1',
        resources: JSON.stringify(['https://consent-a.example/other']),
        scopes: 'consent.scope',
        createdAt: '2026-01-10T00:00:00.000Z',
      },
      {
        clientId: 'c1',
        resources: ['https://consent-b.example/mcp'],
        scopes: 'ignored.scope',
        createdAt: '2026-01-05T00:00:00.000Z',
      },
      {
        clientId: 'c4',
        resources: 'https://consent-c.example/mcp/',
        scopes: undefined,
        createdAt: '2026-02-01T00:00:00.000Z',
      },
      {
        clientId: 'c4',
        resources: [5, 'not-mcp'],
        scopes: 'second.scope',
        createdAt: '2026-01-01T00:00:00.000Z',
      },
      {
        clientId: 'c-other',
        resources: 'https://other.example/not-mcp',
        scopes: 'other.scope',
        createdAt: null,
      },
    ]
    const clientResourceRows = [
      { clientId: 'c5', resourceId: 'https://registered.example/mcp///' },
      { clientId: 'c6', resourceId: 'https://registered.example/other' },
      { clientId: 'c-empty-resource', resourceId: '   ' },
    ]
    const clientRows = [
      { clientId: 'c1', name: 'Client One', uri: 'https://c1.example' },
      { clientId: 'c8', name: '   ', uri: null },
      { clientId: 'c-raw-date', name: null, uri: null },
    ]
    mocks.state.selectQueue = [
      accessRows,
      refreshRows,
      consentRows,
      clientResourceRows,
      reject(new Error('client query failed')),
    ]
    mocks.queryAuditLogs.mockResolvedValue({
      entries: [
        auditEntry({
          metadata: JSON.stringify({ credentialId: 'oauth:c7', clientName: '  Named Client  ' }),
          createdAt: '2026-05-20T00:00:00.000Z',
        }),
        auditEntry({
          metadata: { credentialId: 'oauth:c4' },
          userAgent: 'Agent/1.0 extra',
          createdAt: '2026-05-19T00:00:00.000Z',
        }),
      ],
      nextCursor: null,
      nextCursorId: null,
      hasMore: false,
    })

    const clients = await listMcpClientsForUser('u1')
    const byId = new Map(clients.map((client) => [client.id, client]))

    expect(byId.get('c-revoked')).toBeUndefined()
    expect(byId.get('c-expired')).toBeUndefined()
    expect(byId.get('c-refresh-expired')).toBeUndefined()
    expect(byId.get('c6')).toBeUndefined()

    expect(byId.get('c1')).toEqual({
      id: 'c1',
      kind: 'oauth',
      name: 'MCP client',
      detail: 'c1',
      category: null,
      lastClient: null,
      scopes: ['scope.read', 'scope.write', 'consent.scope'],
      connectedAt: '2026-01-02T00:00:00.000Z',
      lastActiveAt: null,
    })
    expect(byId.get('c4')).toMatchObject({
      name: 'Agent',
      lastClient: 'Agent',
      scopes: ['arrayScope', 'second.scope'],
      connectedAt: '2026-01-01T00:00:00.000Z',
      lastActiveAt: '2026-05-19T00:00:00.000Z',
    })
    expect(byId.get('c7')).toMatchObject({
      name: 'Named Client',
      lastClient: 'Named Client',
      connectedAt: '2026-01-01T00:00:00.000Z',
      lastActiveAt: '2026-05-20T00:00:00.000Z',
    })
    expect(byId.get('c8')).toMatchObject({
      name: 'MCP client',
      scopes: ['refresh.scope'],
      connectedAt: new Date(1770000000000).toISOString(),
    })
    expect(byId.get('c-dates')).toMatchObject({ connectedAt: null })
    expect(byId.get('c-raw-date')).toMatchObject({
      connectedAt: 'not-a-real-date',
      scopes: [],
    })
    expect(byId.get('c-nan-date')).toMatchObject({
      connectedAt: null,
      scopes: ['rawArrayScope'],
    })
    expect(byId.get('c-json-string')).toMatchObject({
      connectedAt: '2026-01-06T00:00:00.000Z',
      scopes: ['"quoted"'],
    })
    expect(byId.get('c5')).toBeUndefined()
  })

  it('uses registered MCP resources, invalid/non-array resource data, and client names from rows', async () => {
    mocks.state.selectQueue = [
      [
        {
          clientId: 'registered',
          scopes: ['registered.scope'],
          resources: [],
          createdAt: new Date('2026-01-03T00:00:00.000Z'),
          expiresAt: null,
          revoked: null,
        },
        {
          clientId: 'odd-resources',
          scopes: ['odd.scope'],
          resources: null,
          createdAt: new Date('2026-01-04T00:00:00.000Z'),
          expiresAt: null,
          revoked: null,
        },
      ],
      [],
      [],
      [
        { clientId: 'registered', resourceId: 'https://r.example/mcp' },
        { clientId: 'odd-resources', resourceId: 'https://r.example/not' },
      ],
      [{ clientId: 'registered', name: '  Row Name  ', uri: 'https://row.example' }],
    ]
    mocks.queryAuditLogs.mockResolvedValue({
      entries: [
        auditEntry({
          metadata: 'not-json',
          userAgent: 'Row/1',
          createdAt: '2026-05-02T00:00:00.000Z',
        }),
      ],
      nextCursor: null,
      nextCursorId: null,
      hasMore: false,
    })
    const clients = await listMcpClientsForUser('u1')
    expect(clients.map((client) => client.id)).toEqual(['registered'])
    expect(clients[0]).toMatchObject({
      name: 'Row Name',
      scopes: ['registered.scope'],
      lastClient: null,
    })
  })

  it('handles client rows query failures and empty OAuth credentials', async () => {
    mocks.state.selectQueue = [
      [
        {
          clientId: 'c1',
          scopes: [],
          resources: ['https://mcp.example/mcp'],
          createdAt: '2026-01-01T00:00:00.000Z',
          expiresAt: null,
          revoked: null,
        },
      ],
      [],
      [],
      [],
      reject(new Error('clients down')),
    ]
    const clients = await listMcpClientsForUser('u1')
    expect(clients).toHaveLength(1)
    expect(clients[0]).toMatchObject({ id: 'c1', name: 'MCP client' })
  })
})

describe('token MCP clients', () => {
  it('builds token clients for active agent-like tokens and activity-matched tokens', async () => {
    mocks.state.selectQueue = [[], [], [], []]
    mocks.listTokensForUser.mockResolvedValue([
      token({ id: 'active-agent', agentId: 'agent-1', category: 'pat', name: '  My Agent  ', prefix: '' }),
      token({ id: 'expired-token', expiresAt: new Date(NOW).toISOString() }),
      token({ id: 'inactive', status: 'revoked' }),
      token({ id: 'category-agent', category: 'workspace_pat', name: '   ', prefix: null }),
      token({
        id: 'activity-token',
        category: 'pat',
        agentId: null,
        name: 'Activity Token',
        lastUsedAt: '2026-04-01T00:00:00.000Z',
      }),
      token({
        id: 'both-activity',
        category: 'pat',
        agentId: 'agent-2',
        name: 'Both Activity',
      }),
      token({
        id: 'no-activity',
        category: 'pat',
        agentId: null,
        name: 'Ordinary Token',
      }),
    ])
    mocks.queryAuditLogs.mockResolvedValue({
      entries: [
        auditEntry({
          actorId: 'u1',
          metadata: JSON.stringify({ credentialId: 'activity-token' }),
          userAgent: 'ActivityUA/2',
          createdAt: '2026-05-10T00:00:00.000Z',
        }),
        auditEntry({
          actorId: 'u1',
          metadata: JSON.stringify({ credentialId: 'agent-1' }),
          userAgent: 'AgentUA/1',
          createdAt: '2026-05-12T00:00:00.000Z',
        }),
        auditEntry({
          actorId: 'u1',
          metadata: JSON.stringify({ credentialId: 'agent-2' }),
          userAgent: 'Agent2UA/1',
          createdAt: '2026-05-11T00:00:00.000Z',
        }),
        auditEntry({
          actorId: 'u1',
          metadata: JSON.stringify({ credentialId: 'activity-token' }),
          userAgent: 'OlderUA/1',
          createdAt: '2026-05-09T00:00:00.000Z',
        }),
        auditEntry({
          actorId: 'u1',
          metadata: JSON.stringify({ credentialId: 'activity-token' }),
          userAgent: 'OldestUA/1',
          createdAt: '2026-05-08T00:00:00.000Z',
        }),
      ],
      nextCursor: null,
      nextCursorId: null,
      hasMore: false,
    })

    const clients = await listMcpClientsForUser('u1')
    const byId = new Map(clients.map((client) => [client.id, client]))
    expect(byId.get('active-agent')).toMatchObject({
      kind: 'token',
      name: 'My Agent',
      detail: null,
      lastClient: 'AgentUA',
      lastActiveAt: '2026-05-12T00:00:00.000Z',
    })
    expect(byId.get('category-agent')).toMatchObject({
      name: 'Agent key',
      detail: null,
      lastClient: null,
    })
    expect(byId.get('activity-token')).toMatchObject({
      lastClient: 'ActivityUA',
      lastActiveAt: '2026-05-10T00:00:00.000Z',
    })
    expect(byId.get('both-activity')).toMatchObject({
      lastClient: 'Agent2UA',
      lastActiveAt: '2026-05-11T00:00:00.000Z',
    })
    expect(byId.get('no-activity')).toBeUndefined()
    expect(byId.get('expired-token')).toBeUndefined()
    expect(byId.get('inactive')).toBeUndefined()
  })

  it('normalizes activity entries and skips entries without identifiers', async () => {
    mocks.state.selectQueue = [[], [], [], []]
    mocks.listTokensForUser.mockResolvedValue([
      token({ id: 't-null-dates', category: 'pat', agentId: null, lastUsedAt: null }),
    ])
    mocks.queryAuditLogs.mockResolvedValue({
      entries: [
        auditEntry({
          actorId: null,
          metadata: { credentialId: '  ' },
          userAgent: null,
          createdAt: null,
        }),
        auditEntry({
          actorId: null,
          metadata: JSON.stringify({ credentialId: '   ' }),
          userAgent: '   ',
          createdAt: '2026-05-01T00:00:00.000Z',
        }),
        auditEntry({
          actorId: null,
          metadata: { credentialId: 't-null-dates' },
          userAgent: '/leading-slashes   long-product-name-that-exceeds-the-limit-xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx',
          createdAt: 'not-a-date',
        }),
        auditEntry({
          actorId: 'unused-array',
          metadata: [],
          userAgent: 'Array/1',
          createdAt: '2026-05-01T00:00:00.000Z',
        }),
        auditEntry({
          actorId: 'unused-number',
          metadata: 123,
          userAgent: 'Number/1',
          createdAt: '2026-05-01T00:00:00.000Z',
        }),
        auditEntry({
          actorId: 'unused-string-array',
          metadata: '[]',
          userAgent: 'StringArray/1',
          createdAt: '2026-05-01T00:00:00.000Z',
        }),
        auditEntry({
          actorId: 'unused-falsy-metadata',
          metadata: null,
          userAgent: 'NullMeta/1',
          createdAt: '2026-05-01T00:00:00.000Z',
        }),
        auditEntry({
          actorId: 'unused-null-parsed',
          metadata: 'null',
          userAgent: 'NullParsed/1',
          createdAt: '2026-05-01T00:00:00.000Z',
        }),
        auditEntry({
          actorId: 'unused-string-primitive',
          metadata: '123',
          userAgent: 'StringPrimitive/1',
          createdAt: '2026-05-01T00:00:00.000Z',
        }),
        auditEntry({
          actorId: null,
          metadata: { credentialId: 't-null-dates' },
          userAgent: 'Later/1',
          createdAt: '2026-05-02T00:00:00.000Z',
        }),
        auditEntry({
          actorId: null,
          metadata: { credentialId: 't-null-dates' },
          userAgent: null,
          createdAt: null,
        }),
      ],
      nextCursor: null,
      nextCursorId: null,
      hasMore: false,
    })
    const clients = await listMcpClientsForUser('u1')
    const client = clients.find((entry) => entry.id === 't-null-dates')
    expect(client).toMatchObject({
      lastClient: 'Later',
      lastActiveAt: '2026-05-02T00:00:00.000Z',
    })

    mocks.queryAuditLogs.mockResolvedValue({
      entries: [
        auditEntry({
          actorId: null,
          metadata: { credentialId: 't-null-dates' },
          userAgent: 'Long/1',
          createdAt: null,
        }),
      ],
      nextCursor: null,
      nextCursorId: null,
      hasMore: false,
    })
    const nullDateClients = await listMcpClientsForUser('u1')
    expect(nullDateClients.find((entry) => entry.id === 't-null-dates')).toMatchObject({
      lastActiveAt: null,
      lastClient: 'Long',
    })
  })

  it('uses fallback client names for malformed user agents', async () => {
    mocks.state.selectQueue = [[], [], [], []]
    mocks.listTokensForUser.mockResolvedValue([
      token({ id: 't-fallback', category: 'pat', agentId: null }),
    ])
    mocks.queryAuditLogs.mockResolvedValue({
      entries: [
        auditEntry({
          actorId: null,
          metadata: JSON.stringify({ credentialId: 't-fallback' }),
          userAgent: ' /very long fallback user agent value / still with spaces ',
          createdAt: '2026-05-01T00:00:00.000Z',
        }),
      ],
      nextCursor: null,
      nextCursorId: null,
      hasMore: false,
    })
    const clients = await listMcpClientsForUser('u1')
    expect(clients[0]?.lastClient).toBe('/very long fallback user agent value / still with spaces')
  })

  it('preserves newer activity while filling missing client names from older entries', async () => {
    mocks.state.selectQueue = [[], [], [], []]
    mocks.listTokensForUser.mockResolvedValue([
      token({ id: 'late-client', category: 'pat', agentId: null, lastUsedAt: null }),
      token({ id: 'null-active', category: 'pat', agentId: null, lastUsedAt: null }),
      token({ id: 'no-client', category: 'pat', agentId: null, lastUsedAt: null }),
      token({ id: 'keep-client', category: 'pat', agentId: null, lastUsedAt: null }),
    ])
    mocks.queryAuditLogs.mockResolvedValue({
      entries: [
        auditEntry({
          actorId: null,
          metadata: JSON.stringify({ credentialId: 'late-client' }),
          userAgent: null,
          createdAt: '2026-05-10T00:00:00.000Z',
        }),
        auditEntry({
          actorId: null,
          metadata: JSON.stringify({ credentialId: 'late-client' }),
          userAgent: 'Older/1',
          createdAt: '2026-05-01T00:00:00.000Z',
        }),
        auditEntry({
          actorId: null,
          metadata: JSON.stringify({ credentialId: 'null-active' }),
          userAgent: null,
          createdAt: null,
        }),
        auditEntry({
          actorId: null,
          metadata: JSON.stringify({ credentialId: 'null-active' }),
          userAgent: null,
          createdAt: null,
        }),
        auditEntry({
          actorId: null,
          metadata: JSON.stringify({ credentialId: 'no-client' }),
          userAgent: null,
          createdAt: '2026-05-10T00:00:00.000Z',
        }),
        auditEntry({
          actorId: null,
          metadata: JSON.stringify({ credentialId: 'no-client' }),
          userAgent: null,
          createdAt: null,
        }),
        auditEntry({
          actorId: null,
          metadata: JSON.stringify({ credentialId: 'keep-client' }),
          userAgent: 'Keep/1',
          createdAt: null,
        }),
        auditEntry({
          actorId: null,
          metadata: JSON.stringify({ credentialId: 'keep-client' }),
          userAgent: null,
          createdAt: null,
        }),
      ],
      nextCursor: null,
      nextCursorId: null,
      hasMore: false,
    })
    const clients = await listMcpClientsForUser('u1')
    const byId = new Map(clients.map((client) => [client.id, client]))
    expect(byId.get('late-client')).toMatchObject({
      lastActiveAt: '2026-05-10T00:00:00.000Z',
      lastClient: 'Older',
    })
    expect(byId.get('null-active')).toMatchObject({
      lastActiveAt: null,
      lastClient: null,
    })
    expect(byId.get('no-client')).toMatchObject({
      lastActiveAt: '2026-05-10T00:00:00.000Z',
      lastClient: null,
    })
    expect(byId.get('keep-client')).toMatchObject({
      lastActiveAt: null,
      lastClient: 'Keep',
    })
  })
})

describe('listMcpClients server function', () => {
  it('returns empty without a session and returns clients with a session', async () => {
    mocks.getSession.mockResolvedValue(null)
    expect(await listMcpClients()).toEqual([])

    mocks.getSession.mockResolvedValue(session())
    mocks.state.selectQueue = [[], [], [], []]
    mocks.listTokensForUser.mockResolvedValue([token({ category: 'agentic_pat' })])
    const clients = await listMcpClients()
    expect(clients.map((client) => client.id)).toEqual(['t1'])
  })

  it('logs and returns an empty list when loading clients throws', async () => {
    mocks.getSession.mockResolvedValue(session())
    mocks.queryAuditLogs.mockResolvedValue({
      entries: null,
      nextCursor: null,
      nextCursorId: null,
      hasMore: false,
    })
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    expect(await listMcpClients()).toEqual([])
    expect(errorSpy).toHaveBeenCalled()
  })
})

describe('revokeMcpClient', () => {
  it('validates input and requires a signed-in user', async () => {
    mocks.getSession.mockResolvedValue(null)
    expect(await revokeMcpClient({ data: null })).toEqual({
      ok: false,
      error: 'Sign in first.',
    })
    expect(await revokeMcpClient({ data: 'text' })).toEqual({
      ok: false,
      error: 'Sign in first.',
    })

    mocks.getSession.mockResolvedValue(session())
    expect(await revokeMcpClient({ data: { kind: 'token', id: '   ' } })).toEqual({
      ok: false,
      error: 'Missing MCP client.',
    })
  })

  it('revokes token clients', async () => {
    mocks.getSession.mockResolvedValue(session())
    expect(await revokeMcpClient({ data: { kind: 'token', id: ' tok1 ' } })).toEqual({
      ok: true,
    })
    expect(mocks.revokeTokenForUser).toHaveBeenCalledWith('u1', 'tok1')
  })

  it('returns not found when an OAuth client has no records and handles query errors', async () => {
    mocks.getSession.mockResolvedValue(session())
    mocks.state.selectQueue = [
      reject(new Error('consent')),
      reject(new Error('access')),
      reject(new Error('refresh')),
    ]
    expect(await revokeMcpClient({ data: { id: 'missing' } })).toEqual({
      ok: false,
      error: 'MCP client not found.',
    })

    mocks.state.selectQueue = [[], [{ id: 'a1' }], []]
    mocks.state.failDelete = true
    mocks.state.failUpdate = true
    expect(await revokeMcpClient({ data: { kind: 'oauth', id: 'c1' } })).toEqual({
      ok: true,
    })
    expect(mocks.state.deleteCalls).toHaveLength(1)
    expect(mocks.state.updateCalls).toHaveLength(2)
  })
})
