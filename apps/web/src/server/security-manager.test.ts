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
    inserts: [] as Array<{ table: string; values: Record<string, unknown> }>,
    upserts: [] as Array<{ table: string; values: Record<string, unknown>; arg: unknown }>,
    updates: [] as Array<{ table: string; values: Record<string, unknown> }>,
    rejectUpdateTables: new Set<string>(),
  }

  const resolveEntry = (entry: unknown) =>
    entry && typeof entry === 'object' && '__reject' in entry
      ? Promise.reject((entry as { __reject: unknown }).__reject)
      : Promise.resolve(entry)

  const createSelect = () => {
    const tableName = { value: 'unknown' }
    const chain: Record<string, any> = {
      from(tableRef: any) {
        tableName.value = tableRef?.__table ?? 'unknown'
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
        const queue = state.tables[tableName.value]
        const entry = queue && queue.length > 0 ? queue.shift() : []
        return resolveEntry(entry).then(resolve, reject)
      },
      catch(onRejected: (reason: unknown) => unknown) {
        const queue = state.tables[tableName.value]
        const entry = queue && queue.length > 0 ? queue.shift() : []
        return resolveEntry(entry).catch(onRejected)
      },
    }
    return chain
  }

  const createInsert = (tableRef: any) => {
    const tableName = tableRef?.__table ?? 'unknown'
    return {
      values(values: Record<string, unknown>) {
        state.inserts.push({ table: tableName, values })
        return {
          onConflictDoUpdate(arg: unknown) {
            state.upserts.push({ table: tableName, values, arg })
            return Promise.resolve()
          },
          then(resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) {
            return Promise.resolve(undefined).then(resolve, reject)
          },
          catch(onRejected: (reason: unknown) => unknown) {
            return Promise.resolve(undefined).catch(onRejected)
          },
        }
      },
    }
  }

  const createUpdate = (tableRef: any) => {
    const tableName = tableRef?.__table ?? 'unknown'
    const chain: Record<string, any> = {
      set(values: Record<string, unknown>) {
        state.updates.push({ table: tableName, values })
        return chain
      },
      where() {
        return chain
      },
      then(resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) {
        const promise = state.rejectUpdateTables.has(tableName)
          ? Promise.reject(new Error(`update failed: ${tableName}`))
          : Promise.resolve(undefined)
        return promise.then(resolve, reject)
      },
      catch(onRejected: (reason: unknown) => unknown) {
        const promise = state.rejectUpdateTables.has(tableName)
          ? Promise.reject(new Error(`update failed: ${tableName}`))
          : Promise.resolve(undefined)
        return promise.catch(onRejected)
      },
    }
    return chain
  }

  let ulidCounter = 0

  return {
    state,
    createSelect,
    createInsert,
    createUpdate,
    dbRun: vi.fn(),
    getRequestHeaders: vi.fn(),
    and: vi.fn((...items: unknown[]) => ({ op: 'and', items })),
    desc: vi.fn((left: unknown) => ({ op: 'desc', left })),
    eq: vi.fn((left: unknown, right: unknown) => ({ op: 'eq', left, right })),
    inArray: vi.fn((left: unknown, right: unknown) => ({ op: 'inArray', left, right })),
    or: vi.fn((...items: unknown[]) => ({ op: 'or', items })),
    sql: vi.fn((strings: TemplateStringsArray, ...values: unknown[]) => ({
      op: 'sql',
      strings,
      values,
    })),
    ulid: vi.fn(() => `event-${++ulidCounter}`),
    schema: {
      apiKeys: table('apiKeys'),
      tokenGrants: table('tokenGrants'),
      tokenSecurityEvents: table('tokenSecurityEvents'),
      tokenSecurityStates: table('tokenSecurityStates'),
      workspaceMembers: table('workspaceMembers'),
      workspaces: table('workspaces'),
    },
    getSession: vi.fn(),
    updateApiKey: vi.fn(),
    userHasTeamsAccess: vi.fn(),
    ensureTokenSchema: vi.fn(),
    getTokenGrantByTokenId: vi.fn(),
    getTokenViewById: vi.fn(),
    listTokensForUser: vi.fn(),
    revokeTokenForUser: vi.fn(),
    scopesToPermissions: vi.fn(),
  }
})

vi.mock('@kylrix/protocol', () => ({ ulid: mocks.ulid }))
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
  or: mocks.or,
  sql: mocks.sql,
}))
vi.mock('./auth', () => ({
  auth: {
    api: {
      getSession: mocks.getSession,
      updateApiKey: mocks.updateApiKey,
    },
  },
}))
vi.mock('./access', () => ({
  AccessError: class AccessError extends Error {
    status: number
    code?: string
    constructor(status: number, message: string, code?: string) {
      super(message)
      this.status = status
      this.code = code
    }
  },
}))
vi.mock('./db/client', () => ({
  db: {
    select: vi.fn(() => mocks.createSelect()),
    insert: vi.fn((tableRef: unknown) => mocks.createInsert(tableRef)),
    update: vi.fn((tableRef: unknown) => mocks.createUpdate(tableRef)),
    run: mocks.dbRun,
  },
}))
vi.mock('./db/schema', () => mocks.schema)
vi.mock('./pats', () => ({
  ensureTokenSchema: mocks.ensureTokenSchema,
  getTokenGrantByTokenId: mocks.getTokenGrantByTokenId,
  getTokenViewById: mocks.getTokenViewById,
  listTokensForUser: mocks.listTokensForUser,
  revokeTokenForUser: mocks.revokeTokenForUser,
  scopesToPermissions: mocks.scopesToPermissions,
}))
vi.mock('./billing/entitlements', () => ({
  userHasTeamsAccess: mocks.userHasTeamsAccess,
}))

import {
  apiGetSecurityManager,
  apiReportTokenLeak,
  apiRestrictTokenScopes,
  apiRevokeTokenRemote,
  apiScanTokenActivity,
  getSecurityManager,
  recordTokenRequestSignal,
  reportTokenLeak,
  restrictTokenScopes,
  revokeTokenRemotely,
  scanTokenActivity,
} from './security-manager'

function queue(tableName: string, ...batches: unknown[][]) {
  const existing = mocks.state.tables[tableName] ?? []
  existing.push(...batches)
  mocks.state.tables[tableName] = existing
}

function tokenView(overrides: Record<string, unknown> = {}) {
  return {
    id: 'tok-1',
    name: 'Token One',
    prefix: 'kx_',
    category: 'pat',
    agentId: null,
    workspaceId: null,
    scopes: ['notes:read', 'goals:write'],
    status: 'active',
    expiresAt: null,
    lastUsedAt: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    grant: null,
    firstPartyClient: null,
    ...overrides,
  } as any
}

function stateRow(overrides: Record<string, unknown> = {}) {
  return {
    tokenId: 'tok-1',
    ownerId: 'user-1',
    status: 'healthy',
    riskScore: 0,
    riskLevel: 'low',
    reason: null,
    firstSeenAt: null,
    lastSeenAt: null,
    lastIp: null,
    lastUserAgent: null,
    lastPath: null,
    requestCount: 0,
    windowStartedAt: null,
    windowCount: 0,
    recentIps: null,
    indicators: '[]',
    leakDetectedAt: null,
    restrictedAt: null,
    revokedAt: null,
    scopesBeforeRestriction: '[]',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.useRealTimers()
  mocks.state.tables = {}
  mocks.state.inserts = []
  mocks.state.upserts = []
  mocks.state.updates = []
  mocks.state.rejectUpdateTables = new Set()
  mocks.dbRun.mockReset()
  mocks.dbRun.mockResolvedValue(undefined)
  mocks.getRequestHeaders.mockReset()
  mocks.getRequestHeaders.mockReturnValue(new Headers())
  mocks.getSession.mockReset()
  mocks.getSession.mockResolvedValue({ user: { id: 'user-1' } })
  mocks.updateApiKey.mockReset()
  mocks.updateApiKey.mockResolvedValue(undefined)
  mocks.userHasTeamsAccess.mockReset()
  mocks.userHasTeamsAccess.mockResolvedValue(true)
  mocks.ensureTokenSchema.mockReset()
  mocks.ensureTokenSchema.mockResolvedValue(undefined)
  mocks.getTokenGrantByTokenId.mockReset()
  mocks.getTokenGrantByTokenId.mockResolvedValue(null)
  mocks.getTokenViewById.mockReset()
  mocks.getTokenViewById.mockResolvedValue(tokenView())
  mocks.listTokensForUser.mockReset()
  mocks.listTokensForUser.mockResolvedValue([])
  mocks.revokeTokenForUser.mockReset()
  mocks.revokeTokenForUser.mockResolvedValue(undefined)
  mocks.scopesToPermissions.mockReset()
  mocks.scopesToPermissions.mockImplementation((scopes: string[]) =>
    Object.fromEntries(scopes.map((scope) => [scope.split(':')[0], [scope.split(':')[1]]])),
  )
  mocks.ulid.mockClear()
})

describe('security schema initialization', () => {
  it('retries schema setup after a database failure', async () => {
    const request = new Request('https://example.test/api/v1/secret')
    mocks.dbRun.mockRejectedValueOnce(new Error('schema down'))
    await expect(
      recordTokenRequestSignal(
        { kind: 'pat', tokenId: 'tok-1', userId: 'user-1', scopes: [] } as any,
        request,
      ),
    ).rejects.toThrow('schema down')

    await recordTokenRequestSignal(
      { kind: 'pat', tokenId: 'tok-1', userId: 'user-1', scopes: [] } as any,
      request,
    )
    expect(mocks.dbRun).toHaveBeenCalledTimes(7)
  })
})

describe('apiGetSecurityManager', () => {
  it('requires teams access', async () => {
    mocks.userHasTeamsAccess.mockResolvedValue(false)
    await expect(apiGetSecurityManager('user-1')).rejects.toMatchObject({
      status: 402,
      code: 'teams_plan_required',
    })
  })

  it('builds an overview with managed tokens, events, and summary counts', async () => {
    mocks.listTokensForUser.mockResolvedValue([
      tokenView({ id: 'own-healthy', createdAt: '2026-01-01T00:00:00.000Z' }),
      tokenView({ id: 'own-watch', createdAt: null }),
    ])

    // managedWorkspaceIds: owned workspaces and member workspaces.
    queue('workspaces', [{ id: 'ws-1' }])
    queue('workspaceMembers', [{ workspaceId: 'ws-2' }])
    // token grants for managed workspaces.
    queue('tokenGrants', [
      { tokenId: 'managed-resources' },
      { tokenId: 'managed-grant' },
      { tokenId: 'managed-other' },
      { tokenId: 'managed-null' },
    ])
    // apiKeys rows for managed token discovery.
    queue('apiKeys', [
      { id: 'own-healthy', referenceId: 'user-1', metadata: null },
      { id: 'own-watch', referenceId: 'user-1', metadata: null },
      { id: 'managed-meta', referenceId: 'owner-2', metadata: JSON.stringify({ workspaceId: 'ws-1' }) },
      { id: 'managed-resources', referenceId: 'owner-3', metadata: null },
      { id: 'managed-grant', referenceId: 'owner-3', metadata: null },
      { id: 'managed-missing-view', referenceId: 'owner-4', metadata: JSON.stringify({ workspaceId: 'ws-2' }) },
      { id: 'managed-skip', referenceId: 'owner-5', metadata: JSON.stringify({ workspaceId: 'ws-other' }) },
    ])
    mocks.getTokenViewById.mockImplementation(async (id: string) => {
      if (id === 'managed-missing-view') return null
      if (id === 'managed-meta') return tokenView({ id: 'managed-meta', name: 'Managed Meta' })
      if (id === 'managed-resources') return tokenView({ id: 'managed-resources', name: 'Managed Resources' })
      if (id === 'managed-grant') return tokenView({ id: 'managed-grant', name: 'Managed Grant' })
      return tokenView({ id })
    })
    mocks.getTokenGrantByTokenId.mockImplementation(async (id: string) => {
      if (id === 'managed-resources') {
        return {
          id: 'g1',
          tokenId: 'managed-resources',
          resourceType: 'workspace',
          resourceId: 'ws-1',
          resources: [{ resourceType: 'project', resourceId: 'ws-2' }],
          permission: 'editor',
          createdAt: '',
          expiresAt: null,
          revokedAt: null,
        }
      }
      if (id === 'managed-grant') {
        return {
          id: 'g2',
          tokenId: 'managed-grant',
          resourceType: 'workspace',
          resourceId: 'ws-1',
          resources: [],
          permission: 'editor',
          createdAt: '',
          expiresAt: null,
          revokedAt: null,
        }
      }
      if (id === 'managed-other') {
        return {
          id: 'g3',
          tokenId: 'managed-other',
          resourceType: 'note',
          resourceId: 'idea-1',
          resources: [{ resourceType: 'note', resourceId: 'idea-1' }],
          permission: 'viewer',
          createdAt: '',
          expiresAt: null,
          revokedAt: null,
        }
      }
      if (id === 'managed-null') return null
      return null
    })

    // State rows for tokens (unknown statuses/risk levels fall back to defaults).
    queue('tokenSecurityStates', [
      stateRow({
        tokenId: 'own-healthy',
        status: 'watch',
        riskScore: 55,
        riskLevel: 'medium',
        indicators: JSON.stringify(['leak_reported']),
        scopesBeforeRestriction: JSON.stringify(['notes:read']),
      }),
      stateRow({
        tokenId: 'own-watch',
        status: 'revoked',
        riskScore: 0,
        riskLevel: 'critical',
        leakDetectedAt: '2026-01-02T00:00:00.000Z',
        indicators: JSON.stringify(['leak_suspected']),
      }),
      stateRow({
        tokenId: 'managed-meta',
        status: 'weird',
        riskScore: 'not-a-number',
        riskLevel: 'other',
        indicators: ['leak_reported', 42],
        scopesBeforeRestriction: ['notes:read', 7],
      }),
    ])
    // Event rows for overview.
    queue('tokenSecurityEvents', [
      {
        id: 'evt-1',
        ownerId: 'user-1',
        tokenId: null,
        tokenName: null,
        tokenPrefix: null,
        type: 'scan_completed',
        severity: 'info',
        message: 'done',
        path: null,
        ip: null,
        userAgent: null,
        metadata: JSON.stringify({ scanned: 1 }),
        createdAt: '2026-02-01T00:00:00.000Z',
      },
      {
        id: 'evt-2',
        ownerId: 'owner-2',
        tokenId: 'tok-1',
        tokenName: 'Token',
        tokenPrefix: 'kx_',
        type: 'leak_detected',
        severity: 'critical',
        message: 'leak',
        path: '/api/v1/x',
        ip: '1.2.3.4',
        userAgent: 'ua',
        metadata: null,
        createdAt: '2026-02-01T00:00:00.000Z',
      },
    ])

    const overview = await apiGetSecurityManager('user-1')
    expect(overview.enabled).toBe(true)
    expect(overview.tokens.map((item) => item.token.id)).toEqual([
      'own-healthy',
      'own-watch',
      'managed-meta',
      'managed-resources',
      'managed-grant',
    ])
    expect(overview.summary).toMatchObject({
      tokens: 5,
      healthy: 3,
      watch: 1,
      restricted: 0,
      revoked: 1,
      leaks: 3,
      openIncidents: 1,
    })
    expect(overview.events[0].metadata).toEqual({ scanned: 1 })
    expect(overview.events[1].metadata).toBeNull()
    const managedMeta = overview.tokens.find((item) => item.token.id === 'managed-meta')
    expect(managedMeta?.state).toMatchObject({
      status: 'healthy',
      riskScore: 0,
      riskLevel: 'low',
      indicators: ['leak_reported'],
      scopesBeforeRestriction: ['notes:read'],
    })
    const watch = overview.tokens.find((item) => item.token.id === 'own-healthy')
    expect(watch?.state).toMatchObject({
      status: 'watch',
      riskScore: 55,
      riskLevel: 'medium',
    })
  })

  it('handles empty managed tokens, absent grant tables, and workspace lookup failures', async () => {
    mocks.listTokensForUser.mockResolvedValue([])
    mocks.userHasTeamsAccess.mockResolvedValue(true)
    queue('workspaces', [{ __reject: new Error('missing workspace table') }])
    queue('tokenSecurityEvents', [])

    const overview = await apiGetSecurityManager('user-1')
    expect(overview.tokens).toEqual([])
    expect(overview.summary.tokens).toBe(0)

    // Managed workspaces with grants table failure.
    mocks.listTokensForUser.mockResolvedValue([tokenView({ id: 'own-only' })])
    queue('workspaces', [{ id: 'ws-1' }])
    queue('workspaceMembers', [{ workspaceId: 'ws-2' }])
    queue('tokenGrants', [{ __reject: new Error('missing grants table') }])
    queue('apiKeys', [])
    queue('tokenSecurityStates', [])
    queue('tokenSecurityEvents', [])
    const second = await apiGetSecurityManager('user-1')
    expect(second.tokens.map((item) => item.token.id)).toEqual(['own-only'])
    expect(second.tokens[0].state.status).toBe('healthy')
  })
})

async function runSignal(
  headers: Record<string, string>,
  options: {
    url?: string
    state?: unknown[]
    recent?: unknown[]
  } = {},
) {
  queue('tokenSecurityStates', options.state ?? [], options.recent ?? [])
  mocks.state.inserts = []
  const request = {
    url: options.url ?? 'https://example.test/api/v1/items',
    headers: new Headers(headers),
  } as Request
  await recordTokenRequestSignal(
    { kind: 'pat', tokenId: 'tok-1', userId: 'user-1', scopes: [] } as any,
    request,
  )
  return mocks.state.inserts.filter((entry) => entry.table === 'tokenSecurityStates').at(-1)
    ?.values as Record<string, unknown> | undefined
}

describe('recordTokenRequestSignal', () => {
  it('ignores non-PAT and incomplete bearer auth', async () => {
    const request = new Request('https://example.test/api/v1/items')
    mocks.state.inserts = []
    await recordTokenRequestSignal({ kind: 'oauth', tokenId: 'tok-1', userId: 'user-1' } as any, request)
    await recordTokenRequestSignal({ kind: 'pat', tokenId: '', userId: 'user-1' } as any, request)
    await recordTokenRequestSignal({ kind: 'pat', tokenId: 'tok-1', userId: '' } as any, request)
    expect(mocks.state.inserts).toEqual([])
  })

  it('records request metadata, extracts ips, and handles invalid urls', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-03-01T00:00:00.000Z'))

    const saved = await runSignal(
      {
        'cf-connecting-ip': ' 1.2.3.4 ',
        'user-agent': 'TestAgent/1.0',
      },
      { url: 'https://example.test/api/v1/notes?x=1' },
    )
    expect(saved).toMatchObject({
      firstSeenAt: '2026-03-01T00:00:00.000Z',
      lastSeenAt: '2026-03-01T00:00:00.000Z',
      lastIp: '1.2.3.4',
      lastUserAgent: 'TestAgent/1.0',
      lastPath: '/api/v1/notes',
      requestCount: 1,
      windowStartedAt: '2026-03-01T00:00:00.000Z',
      windowCount: 1,
      status: 'healthy',
      riskScore: 0,
      riskLevel: 'low',
      leakDetectedAt: null,
      restrictedAt: null,
      revokedAt: null,
      indicators: '[]',
      scopesBeforeRestriction: '[]',
    })
    expect(mocks.state.upserts.at(-1)?.values.recentIps).toBeNull()
    const recentUpdate = mocks.state.updates.filter((entry) => entry.table === 'tokenSecurityStates').at(-1)
    expect(JSON.parse(String(recentUpdate?.values.recentIps))).toEqual([
      { ip: '1.2.3.4', at: '2026-03-01T00:00:00.000Z' },
    ])

    const forwarded = await runSignal({
      'x-forwarded-for': '1.1.1.1, , 2.2.2.2 ',
    })
    expect(forwarded?.lastIp).toBe('2.2.2.2')

    const realIp = await runSignal({
      'x-real-ip': '   ',
      'x-forwarded-for': '3.3.3.3',
    })
    expect(realIp?.lastIp).toBe('3.3.3.3')

    const trueClient = await runSignal({
      'x-real-ip': '4.4.4.4',
      'true-client-ip': '5.5.5.5',
    })
    expect(trueClient?.lastIp).toBe('4.4.4.4')

    const noIp = await runSignal({
      'x-forwarded-for': ' , ',
      'user-agent': 'NoIp/1',
    }, { url: 'not a url' })
    expect(noIp?.lastIp).toBeNull()
    expect(noIp?.lastPath).toBe('/')

    const preserved = await runSignal(
      {},
      {
        state: [
          stateRow({
            firstSeenAt: '2026-02-01T00:00:00.000Z',
            lastIp: '9.9.9.9',
            lastUserAgent: 'OldAgent',
            windowStartedAt: '2020-01-01T00:00:00.000Z',
            windowCount: 500,
          }),
        ],
        recent: [],
      },
    )
    expect(preserved).toMatchObject({
      firstSeenAt: '2026-02-01T00:00:00.000Z',
      lastIp: '9.9.9.9',
      lastUserAgent: 'OldAgent',
      windowCount: 1,
    })
  })

  it('handles burst indicators, watch transitions, and remote restriction paths', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-03-01T00:00:00.000Z'))

    const watch = await runSignal(
      { 'cf-connecting-ip': '1.1.1.1' },
      {
        state: [
          stateRow({
            windowStartedAt: '2026-02-28T23:59:30.000Z',
            windowCount: 239,
          }),
        ],
        recent: [],
      },
    )
    expect(watch).toMatchObject({
      status: 'watch',
      windowCount: 240,
      riskScore: 45,
      riskLevel: 'medium',
    })
    expect(JSON.parse(String(watch?.indicators))).toEqual(['burst_requests'])

    mocks.getTokenViewById.mockResolvedValueOnce(null)
    const abuseNoToken = await runSignal(
      { 'cf-connecting-ip': '1.1.1.1' },
      {
        state: [
          stateRow({
            windowStartedAt: '2026-02-28T23:59:30.000Z',
            windowCount: 599,
          }),
        ],
        recent: [],
      },
    )
    expect(abuseNoToken).toMatchObject({
      status: 'watch',
      windowCount: 600,
      riskScore: 100,
      riskLevel: 'critical',
    })

    // revoked and restricted states skip restriction.
    mocks.getTokenViewById.mockClear()
    const revoked = await runSignal(
      { 'cf-connecting-ip': '1.1.1.1' },
      {
        state: [
          stateRow({
            status: 'revoked',
            riskScore: 100,
            indicators: JSON.stringify(['leak_reported']),
          }),
        ],
        recent: [],
      },
    )
    expect(revoked?.status).toBe('revoked')
    expect(mocks.getTokenViewById).not.toHaveBeenCalled()

    const restricted = await runSignal(
      { 'cf-connecting-ip': '1.1.1.1' },
      {
        state: [
          stateRow({
            status: 'restricted',
            riskScore: 100,
            indicators: JSON.stringify(['leak_reported']),
          }),
        ],
        recent: [],
      },
    )
    expect(restricted?.status).toBe('restricted')
    expect(mocks.getTokenViewById).not.toHaveBeenCalled()
  })

  it('detects ip spread, sensitive probes, and applies automatic leak restrictions', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-03-01T00:00:00.000Z'))

    const oldTimestamp = '2026-02-01T00:00:00.000Z'
    const recentIps = JSON.stringify([
      { ip: '1.1.1.1', at: '2026-03-01T00:00:00.000Z' },
      { ip: '2.2.2.2', at: '2026-03-01T00:00:00.000Z' },
      { ip: '3.3.3.3', at: '2026-03-01T00:00:00.000Z' },
      { ig: 'bad', at: '2026-03-01T00:00:00.000Z' },
      { ip: '4.4.4.4', at: oldTimestamp },
      '5.5.5.5',
      42,
      null,
    ])
    mocks.state.updates = []
    const restricted = await runSignal(
      { 'cf-connecting-ip': '6.6.6.6' },
      {
        url: 'https://example.test/api/v1/tokens/tok-1',
        state: [stateRow({ recentIps })],
        recent: [{ recentIps }],
      },
    )
    expect(restricted).toMatchObject({
      status: 'restricted',
      riskScore: 100,
      riskLevel: 'critical',
      leakDetectedAt: '2026-03-01T00:00:00.000Z',
      restrictedAt: '2026-03-01T00:00:00.000Z',
    })
    expect(JSON.parse(String(restricted?.indicators))).toEqual(
      expect.arrayContaining(['ip_spread', 'leak_suspected', 'sensitive_probe', 'leak_reported']),
    )
    expect(mocks.updateApiKey).toHaveBeenCalledWith({
      body: {
        keyId: 'tok-1',
        userId: 'user-1',
        permissions: { notes: ['read'] },
      },
    })
    const eventTypes = mocks.state.inserts
      .filter((entry) => entry.table === 'tokenSecurityEvents')
      .map((entry) => entry.values.type)
    expect(eventTypes).toEqual(['leak_detected', 'scope_restricted'])

    const probeByWindow = await runSignal(
      { 'cf-connecting-ip': '1.1.1.1' },
      {
        url: 'https://example.test/api/v1/security/scan',
        state: [
          stateRow({
            windowStartedAt: '2026-02-28T23:59:30.000Z',
            windowCount: 119,
          }),
        ],
        recent: [],
      },
    )
    expect(JSON.parse(String(probeByWindow?.indicators))).toEqual(['sensitive_probe'])
    expect(probeByWindow?.riskScore).toBe(30)
    expect(probeByWindow?.status).toBe('watch')

    const passwordPath = await runSignal(
      { 'cf-connecting-ip': '1.1.1.1' },
      {
        url: 'https://example.test/api/v1/security',
        state: [],
        recent: [],
      },
    )
    expect(JSON.parse(String(passwordPath?.indicators))).toEqual([])
  })

  it('handles failed updates and abuse restrictions without leaks', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-03-01T00:00:00.000Z'))
    mocks.state.rejectUpdateTables.add('apiKeys')
    mocks.getTokenViewById.mockResolvedValue(
      tokenView({ scopes: ['goals:read', 'notes:write'], category: 'pat' }),
    )

    const saved = await runSignal(
      { 'cf-connecting-ip': '1.1.1.1' },
      {
        state: [
          stateRow({
            windowStartedAt: '2026-02-28T23:59:30.000Z',
            windowCount: 599,
            riskScore: 50,
            scopesBeforeRestriction: JSON.stringify(['notes:read']),
            indicators: JSON.stringify(['burst_requests']),
          }),
        ],
        recent: [],
      },
    )
    expect(saved).toMatchObject({
      status: 'restricted',
      riskScore: 100,
      riskLevel: 'critical',
    })
    expect(mocks.updateApiKey).toHaveBeenCalled()
    expect(saved?.reason).toContain('abuse_burst')
    const events = mocks.state.inserts
      .filter((entry) => entry.table === 'tokenSecurityEvents')
      .map((entry) => entry.values)
    expect(events.map((event) => event.type)).toEqual(['abuse_detected', 'scope_restricted'])
    expect(events[1].message).toContain('goals:read')
  })
})

describe('apiReportTokenLeak and apiRestrictTokenScopes', () => {
  it('reports a leak on an owned token and preserves existing restriction metadata', async () => {
    mocks.getTokenViewById.mockResolvedValue(
      tokenView({ scopes: ['notes:read', 'goals:write'] }),
    )
    queue('apiKeys', [{ id: 'tok-1', referenceId: 'user-1', metadata: null }])
    queue('tokenSecurityStates', [
      stateRow({
        indicators: JSON.stringify(['burst_requests']),
        leakDetectedAt: '2026-01-01T00:00:00.000Z',
        scopesBeforeRestriction: JSON.stringify(['profile:read']),
      }),
    ])
    mocks.state.rejectUpdateTables.add('apiKeys')

    const result = await apiReportTokenLeak('user-1', 'tok-1')
    expect(result.ok).toBe(true)
    expect(result.tokenId).toBe('tok-1')
    expect(result.state).toMatchObject({
      status: 'restricted',
      reason: 'Key reported as leaked',
      leakDetectedAt: '2026-01-01T00:00:00.000Z',
      scopesBeforeRestriction: ['profile:read'],
      riskScore: 100,
      riskLevel: 'critical',
    })
    expect(result.state.indicators).toEqual(
      expect.arrayContaining(['burst_requests', 'leak_reported']),
    )
    expect(mocks.updateApiKey).toHaveBeenCalledWith({
      body: {
        keyId: 'tok-1',
        userId: 'user-1',
        permissions: { notes: ['read'] },
      },
    })
    const events = mocks.state.inserts
      .filter((entry) => entry.table === 'tokenSecurityEvents')
      .map((entry) => entry.values)
    expect(events.map((event) => event.type)).toEqual([
      'leak_reported',
      'leak_detected',
      'scope_restricted',
    ])
    expect(JSON.parse(String(events[0].metadata))).toEqual({ source: 'manual' })
    expect(events[0].message).toBe('Key reported as leaked')
    expect(events[1].metadata).toContain('"reason":"Key reported as leaked"')
  })

  it('restricts collaborator tokens, handles plugin failures, and trims custom input', async () => {
    mocks.updateApiKey.mockRejectedValueOnce(new Error('plugin rejects no-op'))
    mocks.state.rejectUpdateTables.add('tokenGrants')
    const collaborator = tokenView({
      id: 'tok-2',
      category: 'collaborator_token',
      grant: {
        id: 'grant-view',
        tokenId: 'tok-2',
        resourceType: 'workspace',
        resourceId: 'ws-1',
        resources: [
          { resourceType: 'idea', resourceId: 'idea-1' },
          { resourceType: 'project', resourceId: 'proj-1' },
          { resourceType: 'event', resourceId: 'event-1' },
          { resourceType: 'idea', resourceId: 'idea-1' },
          { resourceType: 'mystery', resourceId: 'm-1' },
        ],
        permission: 'editor',
        createdAt: '',
        expiresAt: null,
        revokedAt: null,
      },
    })
    mocks.getTokenViewById.mockResolvedValue(collaborator)
    mocks.getTokenGrantByTokenId.mockResolvedValue(collaborator.grant)
    queue('apiKeys', [
      { id: 'tok-2', referenceId: 'owner-1', metadata: JSON.stringify({ workspaceId: 'ws-1' }) },
    ])
    queue('workspaces', [{ id: 'ws-1' }])
    queue('workspaceMembers', [])
    queue('tokenSecurityStates', [])

    const result = await apiReportTokenLeak('user-1', 'tok-2', {
      reason: '  custom reason  ',
      source: '  scanner  ',
    })
    expect(result.state).toMatchObject({
      status: 'restricted',
      reason: 'custom reason',
      leakDetectedAt: expect.any(String),
    })
    expect(result.state.scopesBeforeRestriction).toEqual(['notes:read', 'goals:write'])
    expect(mocks.updateApiKey).toHaveBeenCalledWith({
      body: {
        keyId: 'tok-2',
        userId: 'owner-1',
        permissions: { notes: ['read'], workspaces: ['read'], events: ['read'] },
      },
    })
    expect(
      mocks.state.updates.some(
        (entry) =>
          entry.table === 'tokenGrants' && entry.values.permission === 'viewer',
      ),
    ).toBe(true)
    const events = mocks.state.inserts
      .filter((entry) => entry.table === 'tokenSecurityEvents')
      .map((entry) => entry.values)
    expect(JSON.parse(String(events[0].metadata))).toEqual({ source: 'scanner' })
    expect(events[1].metadata).toContain('"reason":"custom reason"')
  })

  it('validates scopes and falls back to safe scopes or no access', async () => {
    mocks.getTokenViewById.mockResolvedValue(
      tokenView({ scopes: ['notes:read', 'goals:write'] }),
    )
    queue('apiKeys', [{ id: 'tok-1', referenceId: 'user-1', metadata: null }])
    queue('tokenSecurityStates', [])

    const custom = await apiRestrictTokenScopes('user-1', 'tok-1', {
      scopes: ['notes:read', 'bad:scope', 42],
      reason: '  narrow it  ',
    })
    expect(custom.previousScopes).toEqual(['notes:read', 'goals:write'])
    expect(custom.state).toMatchObject({
      reason: 'narrow it',
      status: 'restricted',
      indicators: expect.arrayContaining(['manager_restricted']),
    })
    expect(mocks.updateApiKey).toHaveBeenCalledWith({
      body: {
        keyId: 'tok-1',
        userId: 'user-1',
        permissions: { notes: ['read'] },
      },
    })

    queue('apiKeys', [{ id: 'tok-1', referenceId: 'user-1', metadata: null }])
    queue('tokenSecurityStates', [])
    const noneAllowed = await apiRestrictTokenScopes('user-1', 'tok-1', {
      scopes: ['bad:scope'],
    })
    expect(noneAllowed.previousScopes).toEqual(['notes:read', 'goals:write'])
    const noneEvents = mocks.state.inserts
      .filter((entry) => entry.table === 'tokenSecurityEvents')
      .slice(-2)
      .map((entry) => entry.values)
    expect(noneEvents[1].message).toBe('Scopes reduced to no access')
    expect(noneAllowed.state.reason).toBe('Restricted by team manager')

    // Non-array scopes with only unsafe scopes produces no safe fallback scopes.
    mocks.getTokenViewById.mockResolvedValue(tokenView({ scopes: ['goals:write'] }))
    queue('apiKeys', [{ id: 'tok-1', referenceId: 'user-1', metadata: null }])
    queue('tokenSecurityStates', [])
    const unsafeOnly = await apiRestrictTokenScopes('user-1', 'tok-1', { scopes: 'bad' })
    expect(unsafeOnly.state.scopesBeforeRestriction).toEqual(['goals:write'])
    const lastEvents = mocks.state.inserts
      .filter((entry) => entry.table === 'tokenSecurityEvents')
      .slice(-2)
      .map((entry) => entry.values)
    expect(lastEvents[1].message).toBe('Scopes reduced to no access')
  })

  it('authorizes managed owners through metadata, fallback grants, and resource targets', async () => {
    const managedToken = tokenView({
      scopes: ['notes:read'],
      grant: {
        id: 'g',
        tokenId: 'managed',
        resourceType: 'project',
        resourceId: 'ws-2',
        resources: [],
        permission: 'editor',
        createdAt: '',
        expiresAt: null,
        revokedAt: null,
      },
    })
    mocks.getTokenViewById.mockResolvedValue(managedToken)
    mocks.getTokenGrantByTokenId.mockResolvedValue(managedToken.grant)

    // Managed via metadata workspace id; metadata is a non-object primitive.
    queue('apiKeys', [{ id: 'managed', referenceId: 'owner-1', metadata: 42 }])
    queue('workspaces', [{ id: 'ws-2' }])
    queue('workspaceMembers', [])
    queue('tokenSecurityStates', [])
    const fallbackGrant = await apiRestrictTokenScopes('user-1', 'managed')
    expect(fallbackGrant.ok).toBe(true)

    // Managed through a project grant resource; metadata is an array string.
    mocks.getTokenViewById.mockResolvedValue(
      tokenView({
        scopes: ['notes:read'],
        grant: {
          id: 'g2',
          tokenId: 'managed',
          resourceType: 'note',
          resourceId: 'n-1',
          resources: [{ resourceType: 'project', resourceId: 'ws-3' }],
          permission: 'editor',
          createdAt: '',
          expiresAt: null,
          revokedAt: null,
        },
      }),
    )
    mocks.getTokenGrantByTokenId.mockResolvedValue({
      id: 'g2',
      tokenId: 'managed',
      resourceType: 'note',
      resourceId: 'n-1',
      resources: [{ resourceType: 'project', resourceId: 'ws-3' }],
      permission: 'editor',
      createdAt: '',
      expiresAt: null,
      revokedAt: null,
    })
    queue('apiKeys', [{ id: 'managed', referenceId: 'owner-1', metadata: '[]' }])
    queue('workspaces', [])
    queue('workspaceMembers', [{ workspaceId: 'ws-3' }])
    queue('tokenSecurityStates', [])
    const resourcesGrant = await apiRestrictTokenScopes('user-1', 'managed')
    expect(resourcesGrant.ok).toBe(true)

    // Not managed: metadata is not valid JSON and grant targets another type.
    mocks.getTokenGrantByTokenId.mockResolvedValue({
      id: 'g3',
      tokenId: 'outside',
      resourceType: 'note',
      resourceId: 'n-2',
      resources: [{ resourceType: 'note', resourceId: 'n-2' }],
      permission: 'editor',
      createdAt: '',
      expiresAt: null,
      revokedAt: null,
    })
    queue('apiKeys', [{ id: 'outside', referenceId: 'owner-1', metadata: '{bad' }])
    queue('workspaces', [])
    queue('workspaceMembers', [])
    await expect(apiRestrictTokenScopes('user-1', 'outside')).rejects.toMatchObject({
      status: 404,
    })
  })

  it('throws 404 for missing api keys and missing token views', async () => {
    queue('apiKeys', [])
    await expect(apiReportTokenLeak('user-1', 'missing')).rejects.toMatchObject({
      status: 404,
      message: 'Token not found',
    })

    queue('apiKeys', [{ id: 'tok-1', referenceId: 'user-1', metadata: null }])
    mocks.getTokenViewById.mockResolvedValue(null)
    await expect(apiRestrictTokenScopes('user-1', 'tok-1')).rejects.toMatchObject({
      status: 404,
    })
  })
})

describe('apiRevokeTokenRemote', () => {
  it('revokes tokens and writes a remote revocation event', async () => {
    mocks.getTokenViewById.mockResolvedValue(tokenView({ id: 'tok-1' }))
    queue('apiKeys', [{ id: 'tok-1', referenceId: 'user-1', metadata: null }])
    queue('tokenSecurityStates', [])

    const result = await apiRevokeTokenRemote('user-1', 'tok-1')
    expect(result).toMatchObject({
      ok: true,
      tokenId: 'tok-1',
      revokedAt: expect.any(String),
    })
    expect(mocks.revokeTokenForUser).toHaveBeenCalledWith('user-1', 'tok-1')
    const upsert = mocks.state.upserts.at(-1)?.values
    expect(upsert).toMatchObject({
      status: 'revoked',
      riskScore: 100,
      riskLevel: 'critical',
      reason: 'Revoked remotely by team manager',
    })
    const event = mocks.state.inserts
      .filter((entry) => entry.table === 'tokenSecurityEvents')
      .at(-1)?.values
    expect(event).toMatchObject({
      type: 'remote_revoked',
      severity: 'critical',
      message: 'Revoked remotely by team manager',
    })
  })

  it('uses existing state and custom reasons', async () => {
    queue('apiKeys', [{ id: 'tok-1', referenceId: 'user-1', metadata: null }])
    queue('tokenSecurityStates', [stateRow({ riskScore: 20, riskLevel: 'low' })])
    const result = await apiRevokeTokenRemote('user-1', 'tok-1', {
      reason: '  suspicious  ',
    })
    expect(result.revokedAt).toEqual(expect.any(String))
    expect(mocks.state.upserts.at(-1)?.values.reason).toBe('suspicious')
  })
})

describe('apiScanTokenActivity', () => {
  it('restricts eligible tokens and reports scan summary', async () => {
    mocks.listTokensForUser.mockResolvedValue([
      tokenView({ id: 'revoked-token', status: 'revoked' }),
      tokenView({ id: 'revoked-state' }),
      tokenView({ id: 'restricted-state' }),
      tokenView({ id: 'low-risk' }),
      tokenView({ id: 'leak-token' }),
      tokenView({ id: 'empty-indicators' }),
      tokenView({ id: 'abuse-token' }),
      tokenView({ id: 'missing-view' }),
    ])
    queue('workspaces', [], [])
    queue('workspaceMembers', [], [])
    queue('tokenSecurityStates', [
      stateRow({ tokenId: 'revoked-token' }),
      stateRow({ tokenId: 'revoked-state', status: 'revoked' }),
      stateRow({ tokenId: 'restricted-state', status: 'restricted' }),
      stateRow({ tokenId: 'low-risk', riskScore: 20 }),
      stateRow({
        tokenId: 'leak-token',
        riskScore: 80,
        indicators: JSON.stringify(['leak_reported']),
      }),
      stateRow({ tokenId: 'empty-indicators', riskScore: 70, indicators: '[]' }),
      stateRow({
        tokenId: 'abuse-token',
        riskScore: 90,
        indicators: JSON.stringify(['abuse_burst']),
      }),
      stateRow({
        tokenId: 'missing-view',
        riskScore: 75,
        indicators: JSON.stringify(['leak_suspected']),
      }),
    ])
    mocks.getTokenViewById.mockImplementation(async (id: string) => {
      if (id === 'missing-view') return null
      if (id === 'leak-token') return tokenView({ id, scopes: ['notes:read'] })
      if (id === 'empty-indicators') return tokenView({ id, scopes: ['notes:read'] })
      return tokenView({ id, scopes: ['notes:read'] })
    })

    const overview = await apiScanTokenActivity('user-1')
    expect(overview.enabled).toBe(true)
    expect(mocks.getTokenViewById).toHaveBeenCalled()
    expect(mocks.updateApiKey).toHaveBeenCalledTimes(3)
    const scanEvent = mocks.state.inserts
      .filter((entry) => entry.table === 'tokenSecurityEvents')
      .find((entry) => entry.values.type === 'scan_completed')
    expect(scanEvent?.values).toMatchObject({
      ownerId: 'user-1',
      message: 'Scan completed. 8 keys reviewed, 3 restricted.',
    })
    expect(JSON.parse(String(scanEvent?.values.metadata))).toEqual({
      scanned: 8,
      restricted: 3,
    })
  })
})

describe('parser and fallback branches', () => {
  it('parses malformed ip arrays, comma lists, and blank indicators', async () => {
    const request = new Request('https://example.test/api/v1/items')
    queue(
      'tokenSecurityStates',
      [
        stateRow({
          indicators: 'first, second, ',
          scopesBeforeRestriction: '   ',
        }),
      ],
      [{ recentIps: '{"ip":1}' }],
    )
    await recordTokenRequestSignal(
      { kind: 'pat', tokenId: 'tok-1', userId: 'user-1', scopes: [] } as any,
      request,
    )

    queue(
      'tokenSecurityStates',
      [stateRow({ indicators: null, scopesBeforeRestriction: null })],
      [{ recentIps: '{bad' }],
    )
    await recordTokenRequestSignal(
      { kind: 'pat', tokenId: 'tok-1', userId: 'user-1', scopes: [] } as any,
      request,
    )
    expect(mocks.state.upserts.length).toBeGreaterThan(0)
  })

  it('handles collaborator grants with empty resources and no grant', async () => {
    mocks.getTokenViewById.mockResolvedValue(
      tokenView({
        scopes: ['goals:write'],
        category: 'collaborator_token',
        grant: {
          id: 'g',
          tokenId: 'tok-1',
          resourceType: 'workspace',
          resourceId: 'ws-9',
          resources: [],
          permission: 'editor',
          createdAt: '',
          expiresAt: null,
          revokedAt: null,
        },
      }),
    )
    queue('apiKeys', [{ id: 'tok-1', referenceId: 'user-1', metadata: null }])
    queue('tokenSecurityStates', [])
    const result = await apiRestrictTokenScopes('user-1', 'tok-1')
    expect(result.state.scopesBeforeRestriction).toEqual(['goals:write'])
    expect(mocks.updateApiKey).toHaveBeenCalledWith({
      body: {
        keyId: 'tok-1',
        userId: 'user-1',
        permissions: { workspaces: ['read'] },
      },
    })
  })

  it('authorizes managed owners with object metadata and no grant', async () => {
    mocks.getTokenViewById.mockResolvedValue(
      tokenView({
        category: 'collaborator_token',
        grant: {
          id: 'g',
          tokenId: 'tok-1',
          resourceType: 'workspace',
          resourceId: 'ws-9',
          resources: [{ resourceType: 'workspace', resourceId: 'ws-9' }],
          permission: 'editor',
          createdAt: '',
          expiresAt: null,
          revokedAt: null,
        },
      }),
    )
    mocks.getTokenGrantByTokenId.mockResolvedValue(null)
    queue('apiKeys', [{ id: 'tok-1', referenceId: 'owner-1', metadata: { workspaceId: 'ws-9' } }])
    queue('workspaces', [{ id: 'ws-9' }])
    queue('workspaceMembers', [])
    queue('tokenSecurityStates', [])
    const result = await apiRestrictTokenScopes('user-1', 'tok-1')
    expect(result.ok).toBe(true)
  })

  it('defaults missing state timestamps and skips own tokens in managed discovery', async () => {
    mocks.listTokensForUser.mockResolvedValue([
      tokenView({ id: 'no-state', createdAt: null }),
    ])
    queue('workspaces', [{ id: 'ws-1' }])
    queue('workspaceMembers', [])
    queue('tokenGrants', [])
    queue('apiKeys', [{ id: 'old-own', referenceId: 'user-1', metadata: JSON.stringify({ workspaceId: 'ws-1' }) }])
    queue('tokenSecurityStates', [])
    queue('tokenSecurityEvents', [])

    const overview = await apiGetSecurityManager('user-1')
    expect(overview.tokens).toHaveLength(1)
    expect(overview.tokens[0].state.createdAt).toEqual(expect.any(String))
  })
})

describe('security manager server functions', () => {
  it('requires a session for all endpoints', async () => {
    mocks.getSession.mockResolvedValue(null)
    await expect(getSecurityManager()).rejects.toMatchObject({
      status: 401,
      message: 'Sign in to open Security Manager',
    })
    await expect(scanTokenActivity()).rejects.toMatchObject({
      status: 401,
      message: 'Sign in to scan keys',
    })
    await expect(reportTokenLeak({ data: {} })).rejects.toMatchObject({
      status: 401,
      message: 'Sign in to report leaked keys',
    })
    await expect(restrictTokenScopes({ data: {} })).rejects.toMatchObject({
      status: 401,
      message: 'Sign in to restrict keys',
    })
    await expect(revokeTokenRemotely({ data: {} })).rejects.toMatchObject({
      status: 401,
      message: 'Sign in to revoke keys',
    })
  })

  it('handles success and default validator inputs', async () => {
    queue('workspaces', [], [])
    queue('workspaceMembers', [], [])
    queue('tokenSecurityEvents', [], [])
    const overview = await getSecurityManager()
    expect(overview.enabled).toBe(true)

    const scanned = await scanTokenActivity()
    expect(scanned.enabled).toBe(true)

    queue('apiKeys', [])
    await expect(reportTokenLeak({ data: {} })).rejects.toMatchObject({ status: 404 })

    mocks.getTokenViewById.mockResolvedValue(tokenView())
    queue('apiKeys', [{ id: 'tok-1', referenceId: 'user-1', metadata: null }])
    queue('tokenSecurityStates', [])
    const reported = await reportTokenLeak({
      data: { id: ' tok-1 ', reason: '  leaked  ', source: ' cli ' },
    })
    expect(reported.state.reason).toBe('leaked')
    const leakEvent = mocks.state.inserts
      .filter((entry) => entry.table === 'tokenSecurityEvents')
      .find((entry) => entry.values.type === 'leak_reported')
    expect(JSON.parse(String(leakEvent?.values.metadata))).toEqual({ source: 'cli' })

    queue('apiKeys', [])
    await expect(restrictTokenScopes({ data: {} })).rejects.toMatchObject({ status: 404 })
    queue('apiKeys', [{ id: 'tok-1', referenceId: 'user-1', metadata: null }])
    queue('tokenSecurityStates', [])
    const restricted = await restrictTokenScopes({
      data: { id: ' tok-1 ', reason: '  narrow  ', scopes: ['notes:read', '42'] },
    })
    expect(restricted.state.reason).toBe('narrow')

    queue('apiKeys', [])
    await expect(revokeTokenRemotely({ data: {} })).rejects.toMatchObject({ status: 404 })
    queue('apiKeys', [{ id: 'tok-1', referenceId: 'user-1', metadata: null }])
    queue('tokenSecurityStates', [])
    const revoked = await revokeTokenRemotely({
      data: { id: ' tok-1 ', reason: '  gone  ' },
    })
    expect(mocks.state.upserts.at(-1)?.values.reason).toBe('gone')
  })
})
