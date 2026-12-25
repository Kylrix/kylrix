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
    updates: [] as Array<{ table: string; values: Record<string, unknown> }>,
    rejectInsertTables: new Set<string>(),
    failInsertOnceTables: new Set<string>(),
    rejectUpdateTables: new Set<string>(),
  }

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
        return Promise.resolve(entry).then(resolve, reject)
      },
      catch(onRejected: (reason: unknown) => unknown) {
        const queue = state.tables[tableName.value]
        const entry = queue && queue.length > 0 ? queue.shift() : []
        return Promise.resolve(entry).catch(onRejected)
      },
    }
    return chain
  }

  const createInsert = (tableRef: any) => {
    const tableName = tableRef?.__table ?? 'unknown'
    return {
      values(values: Record<string, unknown>) {
        state.inserts.push({ table: tableName, values })
        const shouldReject =
          state.rejectInsertTables.has(tableName) || state.failInsertOnceTables.has(tableName)
        if (state.failInsertOnceTables.has(tableName)) state.failInsertOnceTables.delete(tableName)
        const promise = shouldReject
          ? Promise.reject(new Error(`insert failed: ${tableName}`))
          : Promise.resolve(undefined)
        return {
          then(resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) {
            return promise.then(resolve, reject)
          },
          catch(onRejected: (reason: unknown) => unknown) {
            return promise.catch(onRejected)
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
    dbAll: vi.fn(),
    dbRun: vi.fn(),
    getRequestHeaders: vi.fn(() => new Headers()),
    ulid: vi.fn(() => `ulid-${++ulidCounter}`),
    and: vi.fn((...items: unknown[]) => ({ op: 'and', items })),
    desc: vi.fn((left: unknown) => ({ op: 'desc', left })),
    eq: vi.fn((left: unknown, right: unknown) => ({ op: 'eq', left, right })),
    inArray: vi.fn((left: unknown, right: unknown) => ({ op: 'inArray', left, right })),
    isNull: vi.fn((left: unknown) => ({ op: 'isNull', left })),
    or: vi.fn((...items: unknown[]) => ({ op: 'or', items })),
    sql: vi.fn((strings: TemplateStringsArray, ...values: unknown[]) => ({
      op: 'sql',
      text: strings.join('?'),
      values,
    })),
    schema: {
      apiKeys: table('apiKeys'),
      tokenGrants: table('tokenGrants'),
      workspaceMembers: table('workspaceMembers'),
      workspaceObjects: table('workspaceObjects'),
      workspaces: table('workspaces'),
    },
    authApi: {
      getSession: vi.fn(),
      updateApiKey: vi.fn(),
      createApiKey: vi.fn(),
      verifyApiKey: vi.fn(),
    },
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
    const base = {
      validator: builder.validator,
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
    return {
      ...base,
      validator: (fn: (input: unknown) => unknown) => {
        validate = fn
        return base
      },
    }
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
  or: mocks.or,
  sql: mocks.sql,
}))
vi.mock('./auth', () => ({
  auth: {
    api: {
      getSession: mocks.authApi.getSession,
      updateApiKey: mocks.authApi.updateApiKey,
      createApiKey: mocks.authApi.createApiKey,
      verifyApiKey: mocks.authApi.verifyApiKey,
    },
  },
}))
vi.mock('./db/client', () => ({
  db: {
    select: vi.fn(() => mocks.createSelect()),
    insert: vi.fn((tableRef: unknown) => mocks.createInsert(tableRef)),
    update: vi.fn((tableRef: unknown) => mocks.createUpdate(tableRef)),
    all: mocks.dbAll,
    run: mocks.dbRun,
  },
}))
vi.mock('./db/schema', () => mocks.schema)

import {
  createToken,
  listTokens,
  revokeToken,
} from './pats'
import {
  PAT_SCOPES,
  TokenRateLimitError,
  createTokenForUser,
  getEnclaveEnvelopeForPat,
  getOwnedToken,
  getTokenGrantByTokenId,
  getTokenViewById,
  isGrantActive,
  isPatCategory,
  listFirstPartyClientsForUser,
  listTokensForUser,
  mintScopedTokenForUser,
  normalizeScopes,
  revokeTokenForUser,
  revokeWorkspaceAccessTokensForUser,
  scopeCatalog,
  scopesToPermissions,
  updateCollaboratorGrantForUser,
  updateTokenScopesForUser,
  verifyBearer,
} from './pats.server'

const SCHEMA_NAMES = [
  'api_keys',
  'token_grants',
  'api_keys_reference_idx',
  'api_keys_key_idx',
  'api_keys_config_idx',
  'token_grants_owner_idx',
  'token_grants_resource_idx',
]

const VALID_AET = {
  v: 1,
  alg: 'AES-256-GCM',
  kdf: 'HKDF-SHA256',
  salt: 'AAAAAAAAAAAAAAAAAAAAAA==',
  resources: { credential: true, totp: false, note: false },
  createdAt: '2026-01-01T00:00:00.000Z',
  deks: {},
}

function queue(tableName: string, ...batches: unknown[][]) {
  const existing = mocks.state.tables[tableName] ?? []
  existing.push(...batches)
  mocks.state.tables[tableName] = existing
}

function row(overrides: Record<string, unknown> = {}) {
  return {
    id: 'tok-1',
    referenceId: 'user-1',
    name: 'Token',
    prefix: 'kyl_pat_abcd_',
    start: null,
    key: 'hashed',
    enabled: true,
    permissions: JSON.stringify({ notes: ['read'] }),
    metadata: JSON.stringify({ category: 'user_pat' }),
    expiresAt: null,
    lastRequest: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  }
}

function grantRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'grant-1',
    tokenId: 'tok-1',
    ownerId: 'user-1',
    resourceType: 'notes',
    resourceId: 'note-1',
    resources: null,
    permission: 'viewer',
    createdBy: 'user-1',
    createdAt: '2026-01-01T00:00:00.000Z',
    expiresAt: null,
    revokedAt: null,
    ...overrides,
  }
}

async function signInAs(userId = 'user-1') {
  mocks.authApi.getSession.mockResolvedValue({ user: { id: userId } })
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.state.tables = {}
  mocks.state.inserts = []
  mocks.state.updates = []
  mocks.state.rejectInsertTables = new Set()
  mocks.state.failInsertOnceTables = new Set()
  mocks.state.rejectUpdateTables = new Set()
  mocks.dbAll.mockReset()
  mocks.dbRun.mockReset()
  mocks.dbAll.mockResolvedValue(SCHEMA_NAMES.map((name) => ({ name })))
  mocks.dbRun.mockResolvedValue(undefined)
  mocks.getRequestHeaders.mockReturnValue(new Headers())
  mocks.authApi.getSession.mockReset()
  mocks.authApi.updateApiKey.mockReset().mockResolvedValue(undefined)
  mocks.authApi.createApiKey.mockReset()
  mocks.authApi.verifyApiKey.mockReset()
  mocks.ulid.mockReset()
  let counter = 0
  mocks.ulid.mockImplementation(() => `ulid-${++counter}`)
})

describe('ensureTokenSchema', () => {
  it('skips create DDL when schema is present, runs cleanup, and tolerates cleanup failure', async () => {
    vi.resetModules()
    mocks.dbAll
      .mockResolvedValueOnce(SCHEMA_NAMES.map((name) => ({ name })))
      .mockResolvedValueOnce([{ name: 'resources' }])
    mocks.dbRun.mockRejectedValueOnce(new Error('cleanup failed'))
    const fresh = await import('./pats.server')
    await expect(fresh.ensureTokenSchema()).resolves.toBeUndefined()
    expect(mocks.dbRun).toHaveBeenCalledTimes(1)
    expect(mocks.dbRun.mock.calls[0][0].text).toContain('UPDATE api_keys SET rate_limit_enabled = 0')
  })

  it('creates tables, indexes, and adds the resources column when missing', async () => {
    vi.resetModules()
    mocks.dbAll.mockResolvedValueOnce([]).mockResolvedValueOnce([])
    mocks.dbRun.mockResolvedValue(undefined)
    const fresh = await import('./pats.server')
    await expect(fresh.ensureTokenSchema()).resolves.toBeUndefined()
    const statements = mocks.dbRun.mock.calls.map((call) => (call[0] as { text: string }).text)
    expect(statements.some((sql) => sql.includes('CREATE TABLE IF NOT EXISTS api_keys'))).toBe(true)
    expect(statements.some((sql) => sql.includes('CREATE TABLE IF NOT EXISTS token_grants'))).toBe(true)
    expect(statements.some((sql) => sql.includes('ALTER TABLE token_grants ADD COLUMN resources'))).toBe(true)
  })

  it('resets cached promises after a schema failure and succeeds on retry', async () => {
    vi.resetModules()
    mocks.dbAll
      .mockRejectedValueOnce(new Error('no db'))
      .mockResolvedValueOnce(SCHEMA_NAMES.map((name) => ({ name })))
      .mockResolvedValueOnce([{ name: 'resources' }])
    const fresh = await import('./pats.server')
    await expect(fresh.ensureTokenSchema()).rejects.toThrow('no db')
    await expect(fresh.ensureTokenSchema()).resolves.toBeUndefined()
  })
})

describe('scope helpers and metadata', () => {
  it('validates categories and normalizes scope inputs', () => {
    expect(isPatCategory('user_pat')).toBe(true)
    expect(isPatCategory('nope')).toBe(false)
    expect(isPatCategory(null)).toBe(false)

    expect(normalizeScopes(['notes:read', 'notes:read', 'goals:write'])).toEqual([
      'notes:read',
      'goals:write',
    ])
    expect(normalizeScopes('notes:read,goals:write')).toEqual(['notes:read', 'goals:write'])
    expect(normalizeScopes('["notes:read","notes:write"]')).toEqual(['notes:read', 'notes:write'])
    expect(normalizeScopes('"notes:read"')).toEqual(['notes:read'])
    expect(normalizeScopes(['*'])).toEqual([...PAT_SCOPES])
    expect(normalizeScopes('ALL')).toEqual([...PAT_SCOPES])
    expect(normalizeScopes('full')).toEqual([...PAT_SCOPES])
    expect(normalizeScopes('not-json')).toEqual([])
    expect(normalizeScopes(42)).toEqual([])
    expect(normalizeScopes([1, 'notes:read'])).toEqual(['notes:read'])
  })

  it('converts scopes to permissions and skips malformed entries', () => {
    expect(scopesToPermissions(['notes:read', 'notes:read', 'notes:write', 'goals:read'])).toEqual({
      notes: ['read', 'write'],
      goals: ['read'],
    })
    expect(scopesToPermissions([':read', 'notes:'] as any)).toEqual({})
  })

  it('builds the scope catalog with danger flags', () => {
    const catalog = scopeCatalog()
    expect(catalog).toHaveLength(PAT_SCOPES.length)
    expect(catalog.find((item) => item.id === 'notes:read')).toEqual({
      id: 'notes:read',
      label: 'Read ideas',
      danger: false,
    })
    expect(catalog.find((item) => item.id === 'vault:read')?.danger).toBe(true)
  })

  it('checks grant activity against revocation and expiry', () => {
    expect(isGrantActive(null)).toBe(false)
    expect(isGrantActive(undefined)).toBe(false)
    expect(
      isGrantActive({
        id: 'g',
        tokenId: 't',
        resourceType: 'notes',
        resourceId: 'n',
        resources: [],
        permission: 'viewer',
        createdAt: '2026-01-01T00:00:00.000Z',
        expiresAt: null,
        revokedAt: '2026-01-02T00:00:00.000Z',
      }),
    ).toBe(false)
    expect(
      isGrantActive({
        id: 'g',
        tokenId: 't',
        resourceType: 'notes',
        resourceId: 'n',
        resources: [],
        permission: 'viewer',
        createdAt: '2026-01-01T00:00:00.000Z',
        expiresAt: '2000-01-01T00:00:00.000Z',
        revokedAt: null,
      }),
    ).toBe(false)
    expect(
      isGrantActive({
        id: 'g',
        tokenId: 't',
        resourceType: 'notes',
        resourceId: 'n',
        resources: [],
        permission: 'viewer',
        createdAt: '2026-01-01T00:00:00.000Z',
        expiresAt: '2999-01-01T00:00:00.000Z',
        revokedAt: null,
      }),
    ).toBe(true)
    expect(
      isGrantActive({
        id: 'g',
        tokenId: 't',
        resourceType: 'notes',
        resourceId: 'n',
        resources: [],
        permission: 'viewer',
        createdAt: '2026-01-01T00:00:00.000Z',
        expiresAt: null,
        revokedAt: null,
      }),
    ).toBe(true)
  })

  it('maps token rows with varied metadata and timestamp formats', async () => {
    queue('apiKeys', [
      row({
        id: 'tok-a',
        name: undefined,
        prefix: undefined,
        start: 'kyl_pat_start_',
        metadata: JSON.stringify({ category: 'user_pat' }),
        agentId: null,
        expiresAt: new Date('2027-01-01T00:00:00.000Z'),
        lastRequest: new Date('not-a-date'),
        createdAt: 1700000000,
        enabled: false,
      }),
      row({
        id: 'tok-b',
        metadata: JSON.stringify({ category: 'not-real', agentId: '', workspaceId: 42 }),
        expiresAt: 1700000000000,
        lastRequest: '1700000000.5',
        createdAt: 1e20,
        permissions: null,
      }),
      row({
        id: 'tok-c',
        metadata: '{bad json',
        expiresAt: 'not-a-date',
        lastRequest: '   ',
        createdAt: null,
      }),
      row({
        id: 'tok-d',
        metadata: '[]',
        expiresAt: true,
        lastRequest: -1,
        createdAt: '2026-02-03T04:05:06.000Z',
      }),
      row({
        id: 'tok-e',
        metadata: { category: 'agentic_pat', agentId: 'agent-1', workspaceId: 'ws-1' },
        expiresAt: null,
        lastRequest: null,
        createdAt: 1e20,
        name: 'Named',
      }),
      row({
        id: 'tok-f',
        metadata: 42,
        expiresAt: undefined,
        lastRequest: undefined,
        createdAt: undefined,
      }),
      row({
        id: 'tok-g',
        metadata: JSON.stringify({ category: 'workspace_pat' }),
        permissions: { notes: ['read', 5], goals: 'bad' },
      }),
      row({
        id: 'tok-h',
        metadata: JSON.stringify({ category: 'punch_token' }),
        permissions: '"notes:read"',
      }),
      row({
        id: 'tok-i',
        metadata: JSON.stringify({ category: 'agent_provisioning_key' }),
        permissions: '["notes:read"]',
      }),
    ])
    queue('tokenGrants', [
      null,
      grantRow({ id: 'gr-admin', tokenId: 'tok-a', permission: 'admin' }),
      grantRow({ id: 'gr-editor', tokenId: 'tok-b', permission: 'editor' }),
      grantRow({ id: 'gr-viewer', tokenId: 'tok-c', permission: 'weird' }),
    ])
    const tokens = await listTokensForUser('user-1')
    expect(tokens).toHaveLength(9)
    expect(tokens[0]).toMatchObject({
      name: '',
      prefix: 'kyl_pat_start_',
      category: 'user_pat',
      agentId: null,
      workspaceId: null,
      status: 'revoked',
      expiresAt: '2027-01-01T00:00:00.000Z',
      lastUsedAt: null,
      createdAt: '2023-11-14T22:13:20.000Z',
      grant: { permission: 'admin' },
    })
    expect(tokens[1]).toMatchObject({
      category: 'user_pat',
      agentId: null,
      workspaceId: null,
      scopes: [],
      expiresAt: '2023-11-14T22:13:20.000Z',
      lastUsedAt: '2023-11-14T22:13:20.500Z',
      createdAt: null,
      grant: { permission: 'editor' },
    })
    expect(tokens[2]).toMatchObject({
      expiresAt: null,
      lastUsedAt: null,
      createdAt: null,
      grant: { permission: 'viewer' },
    })
    expect(tokens[3]).toMatchObject({
      expiresAt: null,
      lastUsedAt: '1969-12-31T23:59:59.000Z',
      createdAt: '2026-02-03T04:05:06.000Z',
    })
    expect(tokens[4]).toMatchObject({
      category: 'agentic_pat',
      agentId: 'agent-1',
      workspaceId: 'ws-1',
      name: 'Named',
    })
    expect(tokens[5]).toMatchObject({ category: 'user_pat', expiresAt: null })
    expect(tokens[6].scopes).toEqual(['notes:read'])
    expect(tokens[7].scopes).toEqual([])
    expect(tokens[8].scopes).toEqual(['notes:read'])
  })

  it('returns empty lists for users without tokens and skips empty grant lookups', async () => {
    queue('apiKeys', [])
    expect(await listTokensForUser('user-1')).toEqual([])
  })
})

describe('token lookup helpers', () => {
  it('reads grants with resource parsing and permission fallbacks', async () => {
    queue(
      'tokenGrants',
      [grantRow({ resources: JSON.stringify([
        null,
        3,
        { resourceType: 'notes' },
        { resourceId: 'n1' },
        { resourceType: 'notes', resourceId: 'n1' },
        { resourceType: 'notes', resourceId: 'n1' },
        { resourceType: 'goals', resourceId: 'g1' },
      ]) })],
      [grantRow({ resources: JSON.stringify([{ bad: true }]) })],
      [grantRow({ resources: 'not json' })],
      [grantRow({ resources: 42 })],
      [grantRow({ resources: '   ' })],
      [],
    )
    const parsed = await getTokenGrantByTokenId('tok-1')
    expect(parsed?.resources).toEqual([
      { resourceType: 'notes', resourceId: 'n1' },
      { resourceType: 'goals', resourceId: 'g1' },
    ])
    const emptyArray = await getTokenGrantByTokenId('tok-1')
    expect(emptyArray?.resources).toEqual([{ resourceType: 'notes', resourceId: 'note-1' }])
    const badJson = await getTokenGrantByTokenId('tok-1')
    expect(badJson?.resources).toEqual([{ resourceType: 'notes', resourceId: 'note-1' }])
    const numeric = await getTokenGrantByTokenId('tok-1')
    expect(numeric?.resources).toEqual([{ resourceType: 'notes', resourceId: 'note-1' }])
    const blank = await getTokenGrantByTokenId('tok-1')
    expect(blank?.resources).toEqual([{ resourceType: 'notes', resourceId: 'note-1' }])
    expect(await getTokenGrantByTokenId('missing')).toBeNull()
  })

  it('gets owned tokens and token views by id', async () => {
    queue('apiKeys', [row()], [])
    queue('tokenGrants', [grantRow({ permission: 'editor' })])
    const owned = await getOwnedToken('user-1', 'tok-1')
    expect(owned?.grant?.permission).toBe('editor')
    expect(await getOwnedToken('user-1', 'missing')).toBeNull()

    queue('apiKeys', [row({ id: 'tok-2' })], [])
    queue('tokenGrants', [])
    const view = await getTokenViewById('tok-2')
    expect(view?.id).toBe('tok-2')
    expect(await getTokenViewById('missing')).toBeNull()
  })

  it('lists first-party CLI sessions with legacy names and filters inactive rows', async () => {
    queue('apiKeys', [
      row({ id: 'disabled', enabled: false }),
      row({ id: 'expired', expiresAt: new Date('2000-01-01T00:00:00.000Z').toISOString() }),
      row({ id: 'plain', name: 'Plain Token', metadata: JSON.stringify({}) }),
      row({
        id: 'stamped',
        name: null,
        metadata: JSON.stringify({
          firstPartyClient: {
            kind: 'cli',
            clientType: ' CLI ',
            clientName: '  ',
            pairingId: ' pair-1 ',
          },
        }),
        expiresAt: null,
        lastRequest: 1700000000,
        createdAt: '2026-01-01T00:00:00.000Z',
      }),
      row({
        id: 'legacy',
        name: 'Old CLI (Punch Grant)',
        metadata: JSON.stringify({}),
      }),
      row({
        id: 'bad-kind',
        name: 'Bad',
        metadata: JSON.stringify({ firstPartyClient: { kind: 'web' } }),
      }),
      row({
        id: 'array-stamp',
        name: 'Bad',
        metadata: JSON.stringify({ firstPartyClient: [] }),
      }),
      row({
        id: 'missing-type',
        name: 'Bad',
        metadata: JSON.stringify({ firstPartyClient: { kind: 'cli', pairingId: 'p' } }),
      }),
      row({
        id: 'missing-pair',
        name: 'Bad',
        metadata: JSON.stringify({ firstPartyClient: { kind: 'cli', clientType: 'cli' } }),
      }),
      row({
        id: 'custom-stamp',
        name: 'Ignored',
        metadata: JSON.stringify({
          firstPartyClient: {
            kind: 'cli',
            clientType: 'desktop',
            clientName: 'Desktop App',
            pairingId: 'pair-2',
          },
        }),
        expiresAt: new Date('2999-01-01T00:00:00.000Z'),
      }),
    ])
    const sessions = await listFirstPartyClientsForUser('user-1')
    expect(sessions).toHaveLength(3)
    expect(sessions[0]).toEqual({
      id: 'stamped',
      name: 'Kylrix CLI',
      clientType: 'cli',
      pairingId: 'pair-1',
      createdAt: '2026-01-01T00:00:00.000Z',
      lastUsedAt: '2023-11-14T22:13:20.000Z',
      expiresAt: null,
    })
    expect(sessions[1]).toMatchObject({
      id: 'legacy',
      name: 'Old CLI',
      clientType: 'cli',
      pairingId: null,
    })
    expect(sessions[2]).toMatchObject({
      id: 'custom-stamp',
      name: 'Desktop App',
      clientType: 'desktop',
      pairingId: 'pair-2',
      expiresAt: '2999-01-01T00:00:00.000Z',
    })
  })
})

describe('updateTokenScopesForUser', () => {
  it('validates ownership, revocation, scoped grants, and scope transitions', async () => {
    queue('apiKeys', [])
    await expect(updateTokenScopesForUser('user-1', 'missing', ['notes:read'])).rejects.toMatchObject({
      message: 'Token not found',
      status: 404,
    })

    queue('apiKeys', [row({ referenceId: 'other' })])
    await expect(updateTokenScopesForUser('user-1', 'tok-1', ['notes:read'])).rejects.toMatchObject({
      status: 403,
    })

    queue('apiKeys', [row({ enabled: false })])
    await expect(updateTokenScopesForUser('user-1', 'tok-1', ['notes:read'])).rejects.toMatchObject({
      message: 'Token is revoked',
      status: 400,
    })

    queue('apiKeys', [row({ metadata: JSON.stringify({ category: 'collaborator_token' }) })])
    await expect(updateTokenScopesForUser('user-1', 'tok-1', ['notes:read'])).rejects.toMatchObject({
      status: 403,
    })

    queue('apiKeys', [row()])
    queue('tokenGrants', [grantRow()])
    await expect(updateTokenScopesForUser('user-1', 'tok-1', ['notes:read'])).rejects.toMatchObject({
      status: 403,
    })

    queue('apiKeys', [row()])
    queue('tokenGrants', [])
    await expect(updateTokenScopesForUser('user-1', 'tok-1', [])).rejects.toMatchObject({
      message: 'Select at least one permission',
      status: 400,
    })

    queue('apiKeys', [row({ permissions: JSON.stringify({ notes: ['read'] }) })])
    queue('tokenGrants', [])
    await expect(
      updateTokenScopesForUser('user-1', 'tok-1', ['notes:write']),
    ).rejects.toMatchObject({ status: 403 })

    queue('apiKeys', [row()])
    queue('tokenGrants', [])
    mocks.authApi.updateApiKey.mockResolvedValueOnce(undefined)
    queue('apiKeys', [row()])
    queue('tokenGrants', [])
    const result = await updateTokenScopesForUser('user-1', 'tok-1', ['notes:read'], 'grant')
    expect(result.scopes).toEqual(['notes:read'])
    expect(result.hint).toContain('same token')
    expect(mocks.authApi.updateApiKey).toHaveBeenCalledWith({
      body: {
        keyId: 'tok-1',
        userId: 'user-1',
        permissions: { notes: ['read'] },
      },
    })
  })

  it('surfaces plugin error variants and missing refreshed tokens', async () => {
    queue('apiKeys', [row()])
    queue('tokenGrants', [])
    mocks.authApi.updateApiKey.mockRejectedValueOnce({
      body: { message: 'Body message' },
      statusCode: 409,
    })
    await expect(updateTokenScopesForUser('user-1', 'tok-1', ['notes:read'])).rejects.toMatchObject({
      message: 'Body message',
      status: 409,
    })

    queue('apiKeys', [row()])
    queue('tokenGrants', [])
    mocks.authApi.updateApiKey.mockRejectedValueOnce({ message: 'Plain message', status: 422 })
    await expect(updateTokenScopesForUser('user-1', 'tok-1', ['notes:read'])).rejects.toMatchObject({
      message: 'Plain message',
      status: 422,
    })

    queue('apiKeys', [row()])
    queue('tokenGrants', [])
    mocks.authApi.updateApiKey.mockRejectedValueOnce({ body: { message: 7 }, message: '' })
    await expect(updateTokenScopesForUser('user-1', 'tok-1', ['notes:read'])).rejects.toMatchObject({
      message: 'Could not update token permissions',
      status: 400,
    })

    queue('apiKeys', [row()], [])
    queue('tokenGrants', [])
    mocks.authApi.updateApiKey.mockResolvedValueOnce(undefined)
    await expect(updateTokenScopesForUser('user-1', 'tok-1', ['notes:read'])).rejects.toMatchObject({
      message: 'Token not found',
      status: 404,
    })
  })
})

describe('updateCollaboratorGrantForUser', () => {
  it('validates ownership, active scoped grants, and permissions', async () => {
    queue('apiKeys', [])
    await expect(
      updateCollaboratorGrantForUser('user-1', 'missing', 'editor', ['notes:read']),
    ).rejects.toMatchObject({ status: 404 })

    queue('apiKeys', [row({ referenceId: 'other' })])
    await expect(
      updateCollaboratorGrantForUser('user-1', 'tok-1', 'editor', ['notes:read']),
    ).rejects.toMatchObject({ status: 403 })

    queue('apiKeys', [row({ enabled: false })])
    await expect(
      updateCollaboratorGrantForUser('user-1', 'tok-1', 'editor', ['notes:read']),
    ).rejects.toMatchObject({ status: 400 })

    queue('apiKeys', [row({ metadata: JSON.stringify({ category: 'user_pat' }) })])
    queue('tokenGrants', [grantRow()])
    await expect(
      updateCollaboratorGrantForUser('user-1', 'tok-1', 'editor', ['notes:read']),
    ).rejects.toMatchObject({ message: 'Scoped key not found', status: 404 })

    queue('apiKeys', [row({ metadata: JSON.stringify({ category: 'collaborator_token' }) })])
    queue('tokenGrants', [])
    await expect(
      updateCollaboratorGrantForUser('user-1', 'tok-1', 'editor', ['notes:read']),
    ).rejects.toMatchObject({ status: 404 })

    queue('apiKeys', [row({ metadata: JSON.stringify({ category: 'collaborator_token' }) })])
    queue('tokenGrants', [grantRow({ revokedAt: '2026-01-01T00:00:00.000Z' })])
    await expect(
      updateCollaboratorGrantForUser('user-1', 'tok-1', 'editor', ['notes:read']),
    ).rejects.toMatchObject({ message: 'This scoped key is no longer active', status: 400 })

    queue('apiKeys', [row({ metadata: JSON.stringify({ category: 'collaborator_token' }) })])
    queue('tokenGrants', [grantRow()])
    await expect(
      updateCollaboratorGrantForUser('user-1', 'tok-1', 'editor', []),
    ).rejects.toMatchObject({ message: 'Access must be read, write, or admin', status: 400 })
  })

  it('updates access and handles plugin and refresh errors', async () => {
    queue('apiKeys', [row({ metadata: JSON.stringify({ category: 'collaborator_token' }) })])
    queue('tokenGrants', [grantRow()])
    mocks.authApi.updateApiKey.mockRejectedValueOnce({ message: 'Nope', status: 400 })
    await expect(
      updateCollaboratorGrantForUser('user-1', 'tok-1', 'editor', ['notes:read']),
    ).rejects.toMatchObject({ message: 'Nope', status: 400 })

    queue('apiKeys', [row({ metadata: JSON.stringify({ category: 'collaborator_token' }) })])
    queue('tokenGrants', [grantRow()])
    mocks.authApi.updateApiKey.mockResolvedValueOnce(undefined)
    queue('apiKeys', [])
    await expect(
      updateCollaboratorGrantForUser('user-1', 'tok-1', 'editor', ['notes:read']),
    ).rejects.toMatchObject({ message: 'Token not found', status: 404 })

    queue('apiKeys', [row({ metadata: JSON.stringify({ category: 'collaborator_token' }) })])
    queue('tokenGrants', [grantRow()])
    mocks.authApi.updateApiKey.mockResolvedValueOnce(undefined)
    queue('apiKeys', [row({ metadata: JSON.stringify({ category: 'collaborator_token' }) })])
    queue('tokenGrants', [grantRow({ permission: 'editor' })])
    const updated = await updateCollaboratorGrantForUser('user-1', 'tok-1', 'editor', [
      'notes:read',
      'notes:write',
    ])
    expect(updated.grant?.permission).toBe('editor')
    expect(mocks.state.updates.at(-1)).toEqual({
      table: 'tokenGrants',
      values: { permission: 'editor' },
    })
  })
})

describe('mintScopedTokenForUser and createTokenForUser', () => {
  it('validates names, categories, scoped binding, and scopes', async () => {
    await expect(mintScopedTokenForUser('user-1', { name: '   ' })).rejects.toMatchObject({
      message: 'Give the token a name',
      status: 400,
    })
    await expect(mintScopedTokenForUser('user-1', {})).rejects.toMatchObject({
      message: 'Give the token a name',
      status: 400,
    })
    await expect(
      mintScopedTokenForUser('user-1', { name: 'Scoped', keyCategory: 'collaborator_token' }),
    ).rejects.toMatchObject({ message: 'A scoped key needs at least one object', status: 400 })
    await expect(
      mintScopedTokenForUser(
        'user-1',
        { name: 'Plain' },
        { resourceType: 'notes', resourceId: 'n1', permission: 'viewer' },
      ),
    ).rejects.toMatchObject({ message: 'Only scoped keys can carry object scopes', status: 400 })
    await expect(
      mintScopedTokenForUser(
        'user-1',
        { name: 'Scoped', keyCategory: 'collaborator_token' },
        {
          resourceType: 'notes',
          resourceId: 'n1',
          permission: 'viewer',
          resources: [
            { resourceType: ' ', resourceId: 'n1' },
            { resourceType: 'notes', resourceId: 'n1' },
            { resourceType: 'notes', resourceId: 'n1' },
            { resourceType: 'goals', resourceId: 'g1' },
          ],
        },
      ),
    ).rejects.toMatchObject({ message: 'Select at least one permission', status: 400 })
    await expect(
      mintScopedTokenForUser('user-1', { name: 'Scoped', keyCategory: 'collaborator_token' }, {
        resourceType: '',
        resourceId: 'x',
        permission: 'viewer',
      }),
    ).rejects.toMatchObject({ message: 'A scoped key needs at least one object', status: 400 })
    await expect(mintScopedTokenForUser('user-1', { name: 'Token' })).rejects.toMatchObject({
      message: 'Select at least one permission',
      status: 400,
    })
    await expect(
      createTokenForUser('user-1', { name: 'Scoped', keyCategory: 'collaborator_token' }),
    ).rejects.toMatchObject({ message: 'Scoped keys are created for specific objects', status: 400 })
  })

  it('validates agent envelopes', async () => {
    await expect(
      mintScopedTokenForUser('user-1', {
        name: 'Agent',
        keyCategory: 'agent_enclave_token',
        scopes: ['tools:execute'],
      }),
    ).rejects.toMatchObject({ message: 'An agent key needs its unlock envelope', status: 400 })

    await expect(
      mintScopedTokenForUser('user-1', {
        name: 'Agent',
        keyCategory: 'agent_enclave_token',
        scopes: ['tools:execute'],
        aetEnvelope: { ...VALID_AET, huge: 'x'.repeat(200_000) },
      }),
    ).rejects.toMatchObject({ message: 'Agent key envelope is too large', status: 400 })

    await expect(
      mintScopedTokenForUser('user-1', {
        name: 'Agent',
        keyCategory: 'agent_enclave_token',
        scopes: ['tools:execute'],
        aetEnvelope: { v: 2 },
      }),
    ).rejects.toThrow('Invalid agent key envelope')

    await expect(
      mintScopedTokenForUser('user-1', {
        name: 'Plain',
        scopes: ['notes:read'],
        aetEnvelope: null,
      }),
    ).rejects.toMatchObject({ message: 'An unlock envelope is only valid for agent keys', status: 400 })
  })

  it('validates expiry inputs', async () => {
    await expect(
      mintScopedTokenForUser('user-1', { name: 'Token', scopes: ['notes:read'], expiresAt: 'nope' }),
    ).rejects.toMatchObject({ message: 'Expiry date is invalid', status: 400 })

    await expect(
      mintScopedTokenForUser('user-1', {
        name: 'Token',
        scopes: ['notes:read'],
        expiresAt: '2000-01-01T00:00:00.000Z',
      }),
    ).rejects.toMatchObject({ message: 'Expiry must be in the future', status: 400 })

    await expect(
      mintScopedTokenForUser('user-1', {
        name: 'Token',
        scopes: ['notes:read'],
        expiresAt: '4000-01-01T00:00:00.000Z',
      }),
    ).rejects.toMatchObject({ message: 'Expiry is too far in the future', status: 400 })
  })

  it('enforces workspace ownership or membership', async () => {
    queue('workspaces', [])
    queue('workspaceMembers', [])
    await expect(
      mintScopedTokenForUser('user-1', {
        name: 'Workspace token',
        scopes: ['workspaces:read'],
        workspaceId: 'ws-1',
      }),
    ).rejects.toMatchObject({ message: 'You do not have access to this workspace', status: 403 })

    queue('workspaces', [])
    queue('workspaceMembers', [{ id: 'member-1' }])
    mocks.authApi.createApiKey.mockResolvedValueOnce({
      id: 'created-member',
      key: 'kyl_pat_member',
      name: 'Workspace token',
      metadata: JSON.stringify({ category: 'user_pat', workspaceId: 'ws-1' }),
      permissions: JSON.stringify({ workspaces: ['read'] }),
    })
    const memberResult = await mintScopedTokenForUser('user-1', {
      name: 'Workspace token',
      scopes: ['workspaces:read'],
      workspaceId: ' ws-1 ',
    })
    expect(memberResult.view.workspaceId).toBe('ws-1')
    expect(mocks.state.inserts.some((entry) => entry.table === 'workspaceObjects')).toBe(true)
  })

  it('mints user, workspace, scoped, and agent tokens', async () => {
    mocks.authApi.createApiKey.mockRejectedValueOnce({ body: { message: 'bad key' }, statusCode: 418 })
    await expect(
      mintScopedTokenForUser('user-1', { name: 'Token', scopes: ['notes:read'] }),
    ).rejects.toMatchObject({ message: 'bad key', status: 418 })

    mocks.authApi.createApiKey.mockResolvedValueOnce({ id: 1, key: 'x' })
    await expect(
      mintScopedTokenForUser('user-1', { name: 'Token', scopes: ['notes:read'] }),
    ).rejects.toMatchObject({ message: 'Could not create token', status: 500 })

    mocks.authApi.createApiKey.mockResolvedValueOnce({ id: 'created-no-key', key: 5 })
    await expect(
      mintScopedTokenForUser('user-1', { name: 'Token', scopes: ['notes:read'] }),
    ).rejects.toMatchObject({ message: 'Could not create token', status: 500 })

    queue('workspaces', [{ id: 'ws-1' }])
    mocks.authApi.createApiKey.mockResolvedValueOnce({
      id: 'created-owned',
      key: 'kyl_pat_owned',
      name: 'Owned',
      permissions: { notes: ['read'] },
      metadata: {
        category: 'user_pat',
        workspaceId: 'ws-1',
        agentId: 'agent-1',
        firstPartyClient: {
          kind: 'cli',
          clientType: 'cli',
          clientName: 'CLI',
          pairingId: 'pair-1',
        },
      },
      enabled: true,
      createdAt: new Date(),
    })
    const owned = await mintScopedTokenForUser('user-1', {
      name: ' Owned ',
      scopes: ['notes:read'],
      keyCategory: 'not-real',
      workspaceId: 'ws-1',
      agentId: ' agent-1 ',
      expiresInDays: 10,
      firstPartyClient: {
        kind: 'cli',
        clientType: 'CLI',
        clientName: 'CLI',
        pairingId: 'pair-1',
      },
    })
    expect(owned.token).toBe('kyl_pat_owned')
    expect(owned.view).toMatchObject({
      id: 'created-owned',
      name: 'Owned',
      agentId: 'agent-1',
      workspaceId: 'ws-1',
      category: 'user_pat',
    })
    expect(owned.view.firstPartyClient).toEqual({
      kind: 'cli',
      clientType: 'cli',
      clientName: 'CLI',
      pairingId: 'pair-1',
    })
    expect(mocks.authApi.createApiKey.mock.calls.at(-1)?.[0].body.expiresIn).toBeGreaterThan(0)
    expect(mocks.state.inserts.at(-1)?.table).toBe('workspaceObjects')

    mocks.authApi.createApiKey.mockResolvedValueOnce({
      id: 'created-ignored',
      key: 'kyl_pat_ignored',
      name: 'Ignored',
      metadata: JSON.stringify({
        category: 'user_pat',
        firstPartyClient: { kind: 'nope' },
      }),
      permissions: JSON.stringify({ notes: ['read'] }),
    })
    const ignored = await mintScopedTokenForUser('user-1', {
      name: 'Ignored',
      scopes: ['notes:read'],
      agentId: 5,
      workspaceId: '   ',
      firstPartyClient: { kind: 'nope' },
    })
    expect(ignored.view.agentId).toBeNull()
    expect(ignored.view.workspaceId).toBeNull()

    queue('tokenGrants', [])
    mocks.authApi.createApiKey.mockResolvedValueOnce({
      id: 'created-scoped',
      key: 'kyl_ct_scoped',
      name: 'Scoped',
      metadata: JSON.stringify({ category: 'collaborator_token' }),
      permissions: JSON.stringify({ notes: ['read'] }),
    })
    const scoped = await mintScopedTokenForUser(
      'user-1',
      {
        name: 'Scoped',
        keyCategory: 'collaborator_token',
        scopes: ['notes:read'],
        expiresAt: '2030-01-01T00:00:00.000Z',
      },
      {
        resourceType: 'notes',
        resourceId: 'note-1',
        permission: 'editor',
        resources: [
          { resourceType: 'notes', resourceId: 'note-1' },
          { resourceType: 'goals', resourceId: 'goal-1' },
          { resourceType: 'notes', resourceId: 'note-1' },
        ],
      },
    )
    expect(scoped.view.category).toBe('collaborator_token')
    expect(scoped.view.grant).toMatchObject({
      permission: 'editor',
      resources: [
        { resourceType: 'notes', resourceId: 'note-1' },
        { resourceType: 'goals', resourceId: 'goal-1' },
      ],
    })
    expect(mocks.state.inserts.at(-1)).toMatchObject({
      table: 'tokenGrants',
      values: {
        resourceType: 'notes',
        resourceId: 'note-1',
        permission: 'editor',
        expiresAt: '2030-01-01T00:00:00.000Z',
      },
    })

    mocks.authApi.createApiKey.mockResolvedValueOnce({
      id: 'created-agent',
      key: 'kyl_aet_agent',
      name: 'Agent',
      metadata: JSON.stringify({ category: 'agent_enclave_token' }),
      permissions: JSON.stringify({ tools: ['execute'] }),
    })
    const agent = await mintScopedTokenForUser('user-1', {
      name: 'Agent',
      keyCategory: 'agent_enclave_token',
      scopes: ['tools:execute'],
      aetEnvelope: VALID_AET,
    })
    expect(agent.view.category).toBe('agent_enclave_token')
    expect(mocks.authApi.createApiKey.mock.calls.at(-1)?.[0].body.prefix).toMatch(
      /^kyl_aet_[0-9a-f]{8}_$/,
    )
  })

  it('rolls back created tokens when grant insert fails', async () => {
    mocks.authApi.createApiKey.mockResolvedValueOnce({ id: 'created-fail', key: 'kyl_ct_fail' })
    mocks.state.rejectInsertTables.add('tokenGrants')
    await expect(
      mintScopedTokenForUser(
        'user-1',
        { name: 'Scoped', keyCategory: 'collaborator_token', scopes: ['notes:read'] },
        { resourceType: 'notes', resourceId: 'n1', permission: 'viewer', resources: [] },
      ),
    ).rejects.toThrow('insert failed: tokenGrants')
    expect(mocks.authApi.updateApiKey).toHaveBeenCalledWith({
      body: { keyId: 'created-fail', userId: 'user-1', enabled: false },
    })

    mocks.authApi.createApiKey.mockResolvedValueOnce({ id: 'created-fail-2', key: 'kyl_ct_fail2' })
    mocks.authApi.updateApiKey.mockRejectedValueOnce(new Error('rollback failed'))
    await expect(
      mintScopedTokenForUser(
        'user-1',
        { name: 'Scoped', keyCategory: 'collaborator_token', scopes: ['notes:read'] },
        { resourceType: 'notes', resourceId: 'n1', permission: 'viewer' },
      ),
    ).rejects.toThrow('insert failed: tokenGrants')
  })

  it('creates plain user tokens via createTokenForUser', async () => {
    mocks.authApi.createApiKey.mockResolvedValueOnce({
      id: 'created-user',
      key: 'kyl_pat_user',
    })
    const created = await createTokenForUser('user-1', {
      name: 'User token',
      scopes: ['notes:read'],
    })
    expect(created.token).toBe('kyl_pat_user')
  })
})

describe('revokeTokenForUser and revokeWorkspaceAccessTokensForUser', () => {
  it('revokes owned tokens and treats missing tokens as already revoked', async () => {
    queue('apiKeys', [])
    expect(await revokeTokenForUser('user-1', 'missing')).toEqual({ ok: true })
    expect(mocks.authApi.updateApiKey).not.toHaveBeenCalled()

    queue('apiKeys', [{ id: 'tok-1' }])
    expect(await revokeTokenForUser('user-1', 'tok-1')).toEqual({ ok: true })
    expect(mocks.authApi.updateApiKey).toHaveBeenCalledWith({
      body: { keyId: 'tok-1', userId: 'user-1', enabled: false },
    })
    expect(mocks.state.updates.at(-1)).toMatchObject({
      table: 'tokenGrants',
      values: { revokedAt: expect.any(String) },
    })

    queue('apiKeys', [{ id: 'tok-2' }])
    mocks.authApi.updateApiKey.mockRejectedValueOnce({ body: { message: 'Nope' }, statusCode: 400 })
    await expect(revokeTokenForUser('user-1', 'tok-2')).rejects.toMatchObject({
      message: 'Nope',
      status: 400,
    })
  })

  it('skips workspace revocation for missing inputs and tolerates schema failures', async () => {
    await revokeWorkspaceAccessTokensForUser('', 'ws-1')
    await revokeWorkspaceAccessTokensForUser('user-1', '')

    vi.resetModules()
    mocks.dbAll.mockRejectedValueOnce(new Error('schema down'))
    const fresh = await import('./pats.server')
    await expect(
      fresh.revokeWorkspaceAccessTokensForUser('user-1', 'ws-1'),
    ).resolves.toBeUndefined()
  })

  it('revokes workspace tokens by metadata and grant resources', async () => {
    queue('apiKeys', [
      row({ id: 'meta-tok', metadata: JSON.stringify({ workspaceId: 'ws-1' }) }),
      row({ id: 'grant-primary', metadata: JSON.stringify({}) }),
      row({ id: 'grant-resource', metadata: JSON.stringify({}) }),
      row({ id: 'other-tok', metadata: JSON.stringify({}) }),
    ])
    queue('tokenGrants', [
      grantRow({ tokenId: 'grant-primary', resourceId: 'ws-1', resources: null }),
      grantRow({
        tokenId: 'grant-resource',
        resourceId: 'other',
        resources: JSON.stringify([null, { resourceId: 5 }, { resourceId: 'note-2' }]),
      }),
      grantRow({
        tokenId: 'other-tok',
        resourceId: 'other',
        resources: JSON.stringify([{ resourceId: 'unrelated' }]),
      }),
      grantRow({ tokenId: 'stale-token', resourceId: 'ws-1' }),
      grantRow({ tokenId: 'other-tok', resourceId: 'other', resources: null }),
    ])
    await revokeWorkspaceAccessTokensForUser('user-1', 'ws-1', ['note-2'])
    expect(mocks.authApi.updateApiKey).toHaveBeenCalledTimes(3)
    const revoked = mocks.authApi.updateApiKey.mock.calls.map((call) => call[0].body.keyId)
    expect(revoked).toEqual(['meta-tok', 'grant-primary', 'grant-resource'])
    expect(mocks.state.updates.at(-1)?.table).toBe('tokenGrants')
  })

  it('handles malformed grant resources and ignores auth/update failures', async () => {
    queue('apiKeys', [row({ id: 'meta-tok', metadata: JSON.stringify({ workspaceId: 'ws-1' }) })])
    queue('tokenGrants', [
      grantRow({ tokenId: 'bad-json', resourceId: 'other', resources: '{oops' }),
      grantRow({ tokenId: 'primitive-json', resourceId: 'other', resources: '5' }),
    ])
    mocks.authApi.updateApiKey.mockRejectedValueOnce(new Error('auth down'))
    mocks.state.rejectUpdateTables.add('tokenGrants')
    await expect(
      revokeWorkspaceAccessTokensForUser('user-1', 'ws-1'),
    ).resolves.toBeUndefined()

    queue('apiKeys', [])
    await expect(
      revokeWorkspaceAccessTokensForUser('user-1', 'ws-1'),
    ).resolves.toBeUndefined()
  })
})

describe('verifyBearer', () => {
  it('returns null for blank tokens and invalid verification results', async () => {
    expect(await verifyBearer('   ')).toBeNull()

    mocks.authApi.verifyApiKey.mockResolvedValueOnce({ valid: false, error: { code: 'INVALID' } })
    expect(await verifyBearer('kyl_pat_x')).toBeNull()

    mocks.authApi.verifyApiKey.mockResolvedValueOnce({ valid: true, key: null })
    expect(await verifyBearer('kyl_pat_x')).toBeNull()
  })

  it('maps plugin verification failures to null or rate-limit errors', async () => {
    mocks.authApi.verifyApiKey.mockRejectedValueOnce({
      body: { code: 'RATE_LIMITED', message: 'Slow down', tryAgainIn: 2500 },
    })
    await expect(verifyBearer('kyl_pat_x')).rejects.toMatchObject({
      status: 429,
      code: 'RATE_LIMITED',
      retryAfter: 3,
      message: 'Slow down',
    })

    mocks.authApi.verifyApiKey.mockRejectedValueOnce({
      code: 'USAGE_EXCEEDED',
      body: { details: { tryAgainIn: 500 } },
    })
    await expect(verifyBearer('kyl_pat_x')).rejects.toMatchObject({
      code: 'USAGE_EXCEEDED',
      retryAfter: 1,
      message: 'Too many requests. Try again shortly.',
    })

    mocks.authApi.verifyApiKey.mockRejectedValueOnce({
      body: { code: 'USAGE_EXCEEDED', details: { tryAgainIn: 'bad' } },
    })
    await expect(verifyBearer('kyl_pat_x')).rejects.toMatchObject({ retryAfter: null })

    mocks.authApi.verifyApiKey.mockRejectedValueOnce({ code: 'OTHER', message: 'boom' })
    expect(await verifyBearer('kyl_pat_x')).toBeNull()

    mocks.authApi.verifyApiKey.mockRejectedValueOnce(null)
    expect(await verifyBearer('kyl_pat_x')).toBeNull()
  })

  it('maps verification result rate-limit errors', async () => {
    mocks.authApi.verifyApiKey.mockResolvedValueOnce({
      valid: false,
      error: { code: 'RATE_LIMITED', message: 'Try later', details: { tryAgainIn: 1200 } },
    })
    await expect(verifyBearer('kyl_pat_x')).rejects.toMatchObject({
      code: 'RATE_LIMITED',
      message: 'Try later',
      retryAfter: 2,
    })

    mocks.authApi.verifyApiKey.mockResolvedValueOnce({
      valid: false,
      error: { code: 'USAGE_EXCEEDED' },
    })
    await expect(verifyBearer('kyl_pat_x')).rejects.toMatchObject({
      code: 'USAGE_EXCEEDED',
      message: 'Too many requests. Try again shortly.',
      retryAfter: null,
    })

    mocks.authApi.verifyApiKey.mockResolvedValueOnce({
      valid: false,
      error: null,
    })
    expect(await verifyBearer('kyl_pat_x')).toBeNull()
  })

  it('rejects inactive, expired, and inactive grant tokens', async () => {
    mocks.authApi.verifyApiKey.mockResolvedValueOnce({ valid: true, key: row({ referenceId: '' }) })
    expect(await verifyBearer('kyl_pat_x')).toBeNull()

    mocks.authApi.verifyApiKey.mockResolvedValueOnce({ valid: true, key: row({ enabled: false }) })
    expect(await verifyBearer('kyl_pat_x')).toBeNull()

    mocks.authApi.verifyApiKey.mockResolvedValueOnce({
      valid: true,
      key: row({ expiresAt: '2000-01-01T00:00:00.000Z' }),
    })
    expect(await verifyBearer('kyl_pat_x')).toBeNull()

    mocks.authApi.verifyApiKey.mockResolvedValueOnce({
      valid: true,
      key: row({ metadata: JSON.stringify({ category: 'collaborator_token' }) }),
    })
    queue('tokenGrants', [])
    expect(await verifyBearer('kyl_pat_x')).toBeNull()

    mocks.authApi.verifyApiKey.mockResolvedValueOnce({
      valid: true,
      key: row({ metadata: JSON.stringify({ category: 'collaborator_token' }) }),
    })
    queue('tokenGrants', [grantRow({ revokedAt: '2026-01-01T00:00:00.000Z' })])
    expect(await verifyBearer('kyl_pat_x')).toBeNull()
  })

  it('returns verified PAT identities and strips AET envelopes', async () => {
    mocks.authApi.verifyApiKey.mockResolvedValueOnce({
      valid: true,
      key: row({
        metadata: JSON.stringify({
          category: 'agent_enclave_token',
          agentId: 'agent-1',
          workspaceId: 'ws-1',
        }),
        permissions: JSON.stringify({ notes: ['read', 'write'] }),
        expiresAt: '2999-01-01T00:00:00.000Z',
      }),
    })
    const auth = await verifyBearer('  kyl_aet_abcdef12_token.envelope  ')
    expect(mocks.authApi.verifyApiKey).toHaveBeenCalledWith({
      body: { key: 'kyl_aet_abcdef12_token' },
    })
    expect(auth).toEqual({
      userId: 'user-1',
      scopes: ['notes:read', 'notes:write'],
      tokenId: 'tok-1',
      category: 'agent_enclave_token',
      agentId: 'agent-1',
      workspaceId: 'ws-1',
      kind: 'pat',
      grant: null,
    })

    mocks.authApi.verifyApiKey.mockResolvedValueOnce({
      valid: true,
      key: row({
        metadata: JSON.stringify({ category: 'collaborator_token', agentId: '', workspaceId: 5 }),
      }),
    })
    queue('tokenGrants', [grantRow({ permission: 'editor' })])
    const scoped = await verifyBearer('kyl_ct_x')
    expect(scoped).toMatchObject({
      category: 'collaborator_token',
      agentId: null,
      workspaceId: null,
      grant: { permission: 'editor' },
    })
  })
})

describe('getEnclaveEnvelopeForPat and error model', () => {
  it('returns envelopes for matching agent keys only', async () => {
    queue('apiKeys', [])
    await expect(getEnclaveEnvelopeForPat('user-1', 'missing')).rejects.toMatchObject({
      message: 'Token not found',
      status: 404,
    })

    queue('apiKeys', [row({ metadata: JSON.stringify({ category: 'user_pat' }) })])
    await expect(getEnclaveEnvelopeForPat('user-1', 'tok-1')).rejects.toMatchObject({
      message: 'This endpoint requires an agent key',
      status: 403,
    })

    queue('apiKeys', [row({ metadata: JSON.stringify({ category: 'agent_enclave_token' }) })])
    await expect(getEnclaveEnvelopeForPat('user-1', 'tok-1')).rejects.toMatchObject({
      message: 'Agent key envelope is missing',
      status: 404,
    })

    queue('apiKeys', [
      row({
        metadata: JSON.stringify({ category: 'agent_enclave_token', aet: 'not-object' }),
      }),
    ])
    await expect(getEnclaveEnvelopeForPat('user-1', 'tok-1')).rejects.toMatchObject({ status: 404 })

    queue('apiKeys', [
      row({
        metadata: JSON.stringify({ category: 'agent_enclave_token', aet: VALID_AET }),
        permissions: JSON.stringify({ tools: ['execute'] }),
        expiresAt: 1700000000,
      }),
    ])
    expect(await getEnclaveEnvelopeForPat('user-1', 'tok-1')).toEqual({
      envelope: VALID_AET,
      scopes: ['tools:execute'],
      expiresAt: '2023-11-14T22:13:20.000Z',
    })
  })

  it('exposes rate-limit defaults', () => {
    const defaults = new TokenRateLimitError('slow')
    expect(defaults).toMatchObject({
      name: 'Error',
      message: 'slow',
      status: 429,
      code: 'RATE_LIMITED',
      retryAfter: null,
    })
    const custom = new TokenRateLimitError('quota', 'USAGE_EXCEEDED', 12)
    expect(custom).toMatchObject({ status: 429, code: 'USAGE_EXCEEDED', retryAfter: 12 })
  })
})

describe('server functions', () => {
  it('lists tokens only for signed-in users', async () => {
    mocks.authApi.getSession.mockResolvedValueOnce(null)
    expect(await (listTokens as any)()).toEqual([])

    await signInAs()
    queue('apiKeys', [row()])
    queue('tokenGrants', [])
    const tokens = await (listTokens as any)()
    expect(tokens).toHaveLength(1)
    expect(mocks.getRequestHeaders).toHaveBeenCalled()
  })

  it('creates tokens with normalized validator input and requires auth', async () => {
    mocks.authApi.getSession.mockResolvedValueOnce(null)
    await expect(
      (createToken as any)({
        data: { name: '  My Token  ', scopes: 'notes:read,goals:write', expiresInDays: '2' },
      }),
    ).rejects.toThrow('Sign in to create a token')
    mocks.authApi.getSession.mockResolvedValueOnce(null)
    await expect((createToken as any)({ data: { name: 'x', scopes: 'notes:read' } })).rejects.toThrow(
      'Sign in to create a token',
    )
    mocks.authApi.getSession.mockResolvedValueOnce(null)
    await expect((createToken as any)({ data: {} })).rejects.toThrow('Sign in to create a token')

    await signInAs()
    mocks.authApi.createApiKey.mockResolvedValueOnce({
      id: 'created-via-fn',
      key: 'kyl_pat_fn',
    })
    const created = await (createToken as any)({
      data: { name: '  My Token  ', scopes: 'notes:read,goals:write', expiresInDays: '2' },
    })
    expect(created.token).toBe('kyl_pat_fn')
    expect(mocks.authApi.createApiKey.mock.calls.at(-1)?.[0].body).toMatchObject({
      name: 'My Token',
      permissions: { notes: ['read'], goals: ['write'] },
    })
    expect(mocks.authApi.createApiKey.mock.calls.at(-1)?.[0].body.expiresIn).toBeGreaterThan(0)
  })

  it('revokes tokens through the server function with default input coercion', async () => {
    mocks.authApi.getSession.mockResolvedValueOnce(null)
    await expect((revokeToken as any)({ id: 'tok-1' })).rejects.toThrow('Sign in to revoke tokens')

    await signInAs()
    queue('apiKeys', [])
    expect(await (revokeToken as any)({ id: 123 })).toEqual({ ok: true })
  })
})
