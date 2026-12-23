import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  ulid: vi.fn(() => 'audit-id'),
  execute: vi.fn(),
  encryptAtRestValue: vi.fn((value: string) => `enc:${value}`),
  decryptAtRestValue: vi.fn((value: string) =>
    value.startsWith('enc:') ? value.slice(4) : value,
  ),
}))

vi.mock('@kylrix/protocol', () => ({ ulid: mocks.ulid }))
vi.mock('./db/client', () => ({
  db: { $client: { execute: mocks.execute } },
}))
vi.mock('./at-rest', () => ({
  encryptAtRestValue: mocks.encryptAtRestValue,
  decryptAtRestValue: mocks.decryptAtRestValue,
}))

const NOW = new Date('2026-03-01T12:00:00.000Z')

const FULL_COLUMNS = [
  'id',
  'workspace_id',
  'user_id',
  'actor_email',
  'actor_user_id',
  'actor_type',
  'actor_id',
  'on_behalf_of_user_id',
  'action',
  'resource_type',
  'resource_id',
  'status',
  'source',
  'method',
  'path',
  'ip',
  'user_agent',
  'metadata',
  'created_at',
]

type Exec = { sql: string; args?: unknown[] }

const state = {
  calls: [] as Exec[],
  createError: null as unknown,
  pragmaError: null as unknown,
  pragmaColumns: FULL_COLUMNS,
  pragmaRows: null as Array<Record<string, unknown>> | null,
  insertFailures: 0,
  insertError: null as unknown,
  insertCalls: [] as Exec[],
  workspaceRows: [] as Array<Record<string, unknown>>,
  workspaceError: null as unknown,
  queryRows: [] as Array<Record<string, unknown>>,
  queryError: null as unknown,
}

let mod: typeof import('./audit')

function normalize(query: unknown): Exec {
  if (typeof query === 'string') return { sql: query, args: [] }
  const record = query as { sql: string; args?: unknown[] }
  return { sql: record.sql, args: record.args ?? [] }
}

function resetState() {
  state.calls = []
  state.createError = null
  state.pragmaError = null
  state.pragmaColumns = FULL_COLUMNS
  state.pragmaRows = null
  state.insertFailures = 0
  state.insertError = null
  state.insertCalls = []
  state.workspaceRows = []
  state.workspaceError = null
  state.queryRows = []
  state.queryError = null
}

beforeEach(async () => {
  vi.clearAllMocks()
  vi.useFakeTimers()
  vi.setSystemTime(NOW)
  resetState()
  mocks.ulid.mockReturnValue('audit-id')
  mocks.execute.mockImplementation(async (query: unknown) => {
    const call = normalize(query)
    state.calls.push(call)
    if (call.sql.includes('CREATE TABLE IF NOT EXISTS team_audit_logs')) {
      if (state.createError !== null) throw state.createError
      return { rows: [], rowsAffected: 0 }
    }
    if (call.sql.startsWith('PRAGMA table_info(team_audit_logs)')) {
      if (state.pragmaError !== null) throw state.pragmaError
      return {
        rows: state.pragmaRows ?? state.pragmaColumns.map((name) => ({ name })),
        rowsAffected: 0,
      }
    }
    if (call.sql.startsWith('ALTER TABLE team_audit_logs')) {
      return { rows: [], rowsAffected: 0 }
    }
    if (call.sql.startsWith('CREATE INDEX IF NOT EXISTS')) {
      return { rows: [], rowsAffected: 0 }
    }
    if (call.sql.startsWith('INSERT INTO team_audit_logs')) {
      state.insertCalls.push(call)
      if (state.insertFailures > 0) {
        state.insertFailures -= 1
        throw state.insertError ?? new Error('insert failed')
      }
      return { rows: [], rowsAffected: 1 }
    }
    if (call.sql.includes('FROM workspace_members')) {
      if (state.workspaceError !== null) throw state.workspaceError
      return { rows: state.workspaceRows, rowsAffected: 0 }
    }
    if (call.sql.includes('FROM team_audit_logs')) {
      if (state.queryError !== null) throw state.queryError
      return { rows: state.queryRows, rowsAffected: 0 }
    }
    throw new Error(`Unexpected SQL: ${call.sql}`)
  })
  vi.spyOn(console, 'error').mockImplementation(() => undefined)
  vi.resetModules()
  mod = await import('./audit')
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('ensureAuditSchema', () => {
  it('is a browser no-op', async () => {
    vi.stubGlobal('window', {})
    await expect(mod.ensureAuditSchema()).resolves.toBeUndefined()
    expect(mocks.execute).not.toHaveBeenCalled()
  })

  it('creates missing columns and indexes once', async () => {
    state.pragmaColumns = ['id', 'workspace_id']
    await mod.ensureAuditSchema()
    await mod.ensureAuditSchema()
    const sqls = state.calls.map((call) => call.sql)
    expect(sqls.filter((sql) => sql.startsWith('CREATE TABLE'))).toHaveLength(1)
    expect(sqls.filter((sql) => sql.startsWith('PRAGMA'))).toHaveLength(1)
    expect(sqls.filter((sql) => sql.startsWith('ALTER TABLE'))).toEqual([
      'ALTER TABLE team_audit_logs ADD COLUMN actor_user_id TEXT',
      'ALTER TABLE team_audit_logs ADD COLUMN actor_type TEXT',
      'ALTER TABLE team_audit_logs ADD COLUMN actor_id TEXT',
      'ALTER TABLE team_audit_logs ADD COLUMN on_behalf_of_user_id TEXT',
      'ALTER TABLE team_audit_logs ADD COLUMN source TEXT',
      'ALTER TABLE team_audit_logs ADD COLUMN method TEXT',
      'ALTER TABLE team_audit_logs ADD COLUMN path TEXT',
    ])
    expect(sqls.filter((sql) => sql.startsWith('CREATE INDEX'))).toHaveLength(12)
  })

  it('tolerates pragma rows without column names', async () => {
    state.pragmaRows = [{ name: null }, { name: 'id' }]
    await mod.ensureAuditSchema()
    expect(state.calls.some((call) => call.sql.startsWith('ALTER TABLE'))).toBe(true)
  })

  it('retries migration after a failure', async () => {
    state.pragmaError = new Error('pragma failed')
    await expect(mod.ensureAuditSchema()).resolves.toBeUndefined()
    state.pragmaError = null
    await mod.ensureAuditSchema()
    expect(
      state.calls.filter((call) => call.sql.startsWith('PRAGMA')),
    ).toHaveLength(2)
    expect(state.calls.filter((call) => call.sql.startsWith('CREATE INDEX'))).toHaveLength(12)
  })
})

describe('recordAuditEvent', () => {
  it('is a browser no-op', async () => {
    vi.stubGlobal('window', {})
    await mod.recordAuditEvent({
      accountUserId: 'acct',
      actorUserId: null,
      actorEmail: null,
      actorType: 'user',
      actorId: null,
      onBehalfOfUserId: null,
      action: 'test.action',
    })
    expect(mocks.execute).not.toHaveBeenCalled()
  })

  it('writes encrypted audit rows and keeps the warm path off migrations', async () => {
    await mod.recordAuditEvent({
      accountUserId: ' acct ',
      actorUserId: ' actor ',
      actorEmail: 'user@example.com',
      actorType: 'user',
      actorId: 'actor-1',
      onBehalfOfUserId: 'owner-1',
      workspaceId: ' workspace-1 ',
      action: 'ideas.create',
      resourceType: 'idea',
      resourceId: 'idea-1',
      status: 'success',
      source: 'api',
      method: 'POST',
      path: '/api/v1/ideas',
      ip: '203.0.113.9',
      userAgent: 'test-agent',
      metadata: { key: 'value' },
    })
    expect(state.insertCalls).toHaveLength(1)
    expect(state.insertCalls[0].args).toEqual([
      'audit-id',
      ' workspace-1 ',
      'acct',
      'enc:user@example.com',
      ' actor ',
      'user',
      'actor-1',
      'owner-1',
      'ideas.create',
      'idea',
      'idea-1',
      'success',
      'api',
      'POST',
      'enc:/api/v1/ideas',
      'enc:203.0.113.9',
      'enc:test-agent',
      'enc:{"key":"value"}',
      NOW.toISOString(),
    ])
    expect(state.calls.some((call) => call.sql.startsWith('CREATE TABLE'))).toBe(false)

    await mod.recordAuditEvent({
      accountUserId: '',
      actorUserId: null,
      actorEmail: null,
      actorType: '',
      actorId: null,
      onBehalfOfUserId: null,
      action: '',
    })
    expect(state.insertCalls).toHaveLength(2)
    expect(state.insertCalls[1].args?.slice(0, 14)).toEqual([
      'audit-id',
      null,
      'anonymous',
      null,
      null,
      'unknown',
      null,
      null,
      'unknown',
      null,
      null,
      'success',
      null,
      null,
    ])
    expect(state.calls.some((call) => call.sql.startsWith('CREATE TABLE'))).toBe(false)
  })

  it('truncates long fields and metadata and drops unserializable metadata', async () => {
    const longMetadata = { text: 'x'.repeat(5000) }
    await mod.recordAuditEvent({
      accountUserId: 'u'.repeat(200),
      actorUserId: null,
      actorEmail: 'e'.repeat(400),
      actorType: 't'.repeat(100),
      actorId: 'a'.repeat(200),
      onBehalfOfUserId: 'o'.repeat(200),
      workspaceId: 'w'.repeat(150),
      action: 'a'.repeat(200),
      resourceType: 'r'.repeat(100),
      resourceId: 'i'.repeat(300),
      status: 's'.repeat(100),
      source: 'src'.repeat(20),
      method: 'm'.repeat(40),
      path: '/'.repeat(600),
      ip: '1'.repeat(100),
      userAgent: 'u'.repeat(600),
      metadata: longMetadata,
    })
    const args = state.insertCalls[0].args as unknown[]
    expect(args[1]).toHaveLength(100)
    expect(args[2]).toHaveLength(128)
    expect(args[3]).toBe(`enc:${'e'.repeat(320)}`)
    expect(args[5]).toHaveLength(32)
    expect(args[6]).toHaveLength(128)
    expect(args[7]).toHaveLength(128)
    expect(args[8]).toHaveLength(160)
    expect(args[9]).toHaveLength(80)
    expect(args[10]).toHaveLength(256)
    expect(args[11]).toHaveLength(32)
    expect(args[12]).toHaveLength(32)
    expect(args[13]).toHaveLength(16)
    expect(args[14]).toBe(`enc:${'/'.repeat(512)}`)
    expect(args[15]).toBe(`enc:${'1'.repeat(64)}`)
    expect(args[16]).toBe(`enc:${'u'.repeat(512)}`)
    expect(args[17]).toHaveLength('enc:'.length + 4096)

    const circular: Record<string, unknown> = {}
    circular.self = circular
    await mod.recordAuditEvent({
      accountUserId: 'acct',
      actorUserId: null,
      actorEmail: null,
      actorType: 'user',
      actorId: null,
      onBehalfOfUserId: null,
      action: 'circular',
      metadata: circular,
    })
    expect(state.insertCalls[1].args?.[17]).toBeNull()
  })

  it('migrates and retries once when the initial insert fails', async () => {
    state.insertFailures = 1
    await mod.recordAuditEvent({
      accountUserId: 'acct',
      actorUserId: null,
      actorEmail: null,
      actorType: 'user',
      actorId: null,
      onBehalfOfUserId: null,
      action: 'ideas.create',
    })
    expect(state.insertCalls).toHaveLength(2)
    expect(state.calls.some((call) => call.sql.startsWith('CREATE TABLE'))).toBe(true)
    expect(state.calls.some((call) => call.sql.startsWith('PRAGMA'))).toBe(true)

    await mod.recordAuditEvent({
      accountUserId: 'acct',
      actorUserId: null,
      actorEmail: null,
      actorType: 'user',
      actorId: null,
      onBehalfOfUserId: null,
      action: 'ideas.update',
    })
    expect(state.insertCalls).toHaveLength(3)
    expect(state.calls.filter((call) => call.sql.startsWith('CREATE TABLE'))).toHaveLength(1)
  })

  it('swallows write failures and logs them', async () => {
    state.insertFailures = 10
    state.insertError = new Error('db unavailable')
    await expect(
      mod.recordAuditEvent({
        accountUserId: 'acct',
        actorUserId: null,
        actorEmail: null,
        actorType: 'user',
        actorId: null,
        onBehalfOfUserId: null,
        action: 'broken.action',
      }),
    ).resolves.toBeUndefined()
    expect(console.error).toHaveBeenCalledWith('[audit] failed to record event', {
      action: 'broken.action',
      message: 'db unavailable',
    })

    state.insertError = 'string failure'
    await mod.recordAuditEvent({
      accountUserId: 'acct',
      actorUserId: null,
      actorEmail: null,
      actorType: 'user',
      actorId: null,
      onBehalfOfUserId: null,
      action: '',
    })
    expect(console.error).toHaveBeenLastCalledWith('[audit] failed to record event', {
      action: 'unknown',
      message: 'string failure',
    })
  })
})

describe('auditActorFromBearer', () => {
  it('maps empty and bearer category shapes', () => {
    expect(mod.auditActorFromBearer(null)).toEqual({
      accountUserId: null,
      actorUserId: null,
      actorEmail: null,
      actorType: 'public',
      actorId: null,
      onBehalfOfUserId: null,
    })
    expect(
      mod.auditActorFromBearer({
        kind: 'oauth',
        userId: 'u1',
        tokenId: 't1',
        category: null,
        workspaceId: 'w1',
      } as never),
    ).toEqual({
      accountUserId: 'u1',
      actorUserId: 'u1',
      actorEmail: null,
      actorType: 'oauth',
      actorId: 't1',
      onBehalfOfUserId: 'u1',
      workspaceId: 'w1',
    })

    const cases: Array<[string | undefined, string]> = [
      ['agent_provisioning_key', 'agent'],
      ['agentic_pat', 'agent'],
      ['agent_enclave_token', 'agent'],
      ['collaborator_token', 'collaborator'],
      ['punch_token', 'punch'],
      ['workspace_pat', 'workspace_key'],
      ['other', 'pat'],
      [undefined, 'pat'],
    ]
    for (const [category, actorType] of cases) {
      expect(
        mod.auditActorFromBearer({
          kind: 'pat',
          userId: 'u2',
          agentId: 'agent-1',
          tokenId: 'token-1',
          category,
        } as never),
      ).toMatchObject({
        actorType,
        actorId: 'agent-1',
        accountUserId: 'u2',
        onBehalfOfUserId: 'u2',
        workspaceId: null,
      })
    }
    expect(
      mod.auditActorFromBearer({
        kind: 'pat',
        userId: 'u3',
        agentId: null,
        tokenId: 'token-2',
      } as never),
    ).toMatchObject({ actorType: 'pat', actorId: 'token-2' })
    expect(
      mod.auditActorFromBearer({
        kind: 'pat',
        userId: 'u4',
        agentId: null,
        tokenId: null,
      } as never),
    ).toMatchObject({ actorType: 'pat', actorId: null })
  })
})

describe('audit request metadata helpers', () => {
  it('extracts IP, user agent, method, and path from headers', () => {
    expect(mod.auditRequestMetaFromHeaders(null, 'GET', '/path')).toEqual({
      ip: null,
      userAgent: null,
      method: 'GET',
      path: '/path',
    })
    expect(mod.auditRequestMetaFromHeaders(undefined)).toEqual({
      ip: null,
      userAgent: null,
      method: null,
      path: null,
    })

    const headers = new Headers({
      'cf-connecting-ip': '1'.repeat(80),
      'x-real-ip': '2.2.2.2',
      'x-forwarded-for': '9.9.9.9, 8.8.8.8',
      'user-agent': 'u'.repeat(600),
    })
    const meta = mod.auditRequestMetaFromHeaders(headers, 'POST', '/x')
    expect(meta.ip).toHaveLength(64)
    expect(meta.userAgent).toHaveLength(512)
    expect(meta).toMatchObject({ method: 'POST', path: '/x' })

    expect(
      mod.auditRequestMetaFromHeaders(
        new Headers({ 'x-real-ip': ' 2.2.2.2 ', 'x-forwarded-for': '1.1.1.1' }),
      ),
    ).toMatchObject({ ip: '2.2.2.2' })
    expect(
      mod.auditRequestMetaFromHeaders(
        new Headers({ 'true-client-ip': '3.3.3.3' }),
      ),
    ).toMatchObject({ ip: '3.3.3.3' })
    expect(
      mod.auditRequestMetaFromHeaders(
        new Headers({ 'x-forwarded-for': '1.1.1.1, , 4.4.4.4, ' }),
      ),
    ).toMatchObject({ ip: '4.4.4.4' })
    expect(
      mod.auditRequestMetaFromHeaders(new Headers({ 'x-forwarded-for': '  ' })),
    ).toMatchObject({ ip: null, userAgent: null })
  })

  it('extracts metadata from Request objects defensively', () => {
    expect(mod.auditRequestMetaFromRequest(null)).toEqual({
      ip: null,
      userAgent: null,
      method: null,
      path: null,
    })
    const request = new Request('https://kylrix.example/api/v1/ideas?x=1', {
      method: 'PATCH',
      headers: { 'x-forwarded-for': '5.5.5.5' },
    })
    expect(mod.auditRequestMetaFromRequest(request)).toEqual({
      ip: '5.5.5.5',
      userAgent: null,
      method: 'PATCH',
      path: '/api/v1/ideas',
    })
    expect(
      mod.auditRequestMetaFromRequest({
        url: 'not a valid url',
        method: 'DELETE',
        headers: new Headers({ 'user-agent': 'agent' }),
      } as never),
    ).toEqual({
      ip: null,
      userAgent: 'agent',
      method: 'DELETE',
      path: null,
    })
  })
})

describe('extractWorkspaceId and extractResourceId', () => {
  it('extracts normalized workspace ids', () => {
    expect(mod.extractWorkspaceId(null)).toBeNull()
    expect(mod.extractWorkspaceId('string')).toBeNull()
    expect(mod.extractWorkspaceId([])).toBeNull()
    expect(mod.extractWorkspaceId({ workspaceId: '  ws-1  ' })).toBe('ws-1')
    expect(mod.extractWorkspaceId({ workspaceId: '', projectId: 'p-1' })).toBe('p-1')
    expect(mod.extractWorkspaceId({ project_id: 42 })).toBeNull()
    expect(mod.extractWorkspaceId({ workspace_id: 'w'.repeat(150) })).toHaveLength(100)
  })

  it('extracts normalized resource ids', () => {
    expect(mod.extractResourceId(null)).toBeNull()
    expect(mod.extractResourceId('string')).toBeNull()
    expect(mod.extractResourceId({ id: 123 })).toBe('123')
    expect(mod.extractResourceId({ id: Number.NaN, resourceId: ' r-1 ' })).toBe('r-1')
    expect(mod.extractResourceId({ id: '   ', goalId: 'g'.repeat(250) })).toHaveLength(200)
    expect(mod.extractResourceId({ targetId: 't-1', workspaceId: 'w-1' })).toBe('w-1')
    expect(mod.extractResourceId({ id: '  ', resourceId: '' })).toBeNull()
  })
})

describe('auditWorkspaceIdsForUser', () => {
  it('returns empty ids for blank users and queries workspace memberships', async () => {
    await expect(mod.auditWorkspaceIdsForUser('')).resolves.toEqual([])
    expect(mocks.execute).not.toHaveBeenCalled()

    state.workspaceRows = [
      { id: 'w1' },
      { workspace_id: 'w2' },
      { id: null },
      { id: 'w3' },
    ]
    await expect(mod.auditWorkspaceIdsForUser('user-1')).resolves.toEqual(['w1', 'w2', 'w3'])
    const query = state.calls.find((call) => call.sql.includes('FROM workspace_members'))!
    expect(query.args).toEqual(['user-1', 'user-1', 'user-1'])
    expect(state.calls.some((call) => call.sql.startsWith('CREATE TABLE'))).toBe(true)
  })

  it('returns empty ids when the query fails', async () => {
    state.workspaceError = new Error('failed')
    await expect(mod.auditWorkspaceIdsForUser('user-1')).resolves.toEqual([])
  })
})

describe('queryAuditLogs', () => {
  function auditRow(overrides: Record<string, unknown> = {}) {
    return {
      id: 'audit-1',
      workspace_id: 'ws-1',
      user_id: 'user-1',
      actor_email: 'enc:user@example.com',
      actor_user_id: 'actor-1',
      actor_type: 'user',
      actor_id: 'actor-row',
      on_behalf_of_user_id: 'owner-1',
      action: 'ideas.create',
      resource_type: 'idea',
      resource_id: 'idea-1',
      status: 'success',
      source: 'api',
      method: 'POST',
      path: 'enc:/api/v1/ideas',
      ip: 'enc:203.0.113.1',
      user_agent: 'enc:agent',
      metadata: 'enc:{"k":"v"}',
      created_at: '2026-03-01T00:00:00.000Z',
      ...overrides,
    }
  }

  it('maps admin rows with decrypted fields and defaults', async () => {
    state.queryRows = [
      auditRow(),
      {
        id: null,
        workspace_id: null,
        user_id: null,
        actor_email: null,
        actor_user_id: null,
        actor_type: null,
        actor_id: null,
        on_behalf_of_user_id: null,
        action: null,
        resource_type: null,
        resource_id: null,
        status: null,
        source: null,
        method: null,
        path: '',
        ip: null,
        user_agent: 0,
        metadata: null,
        created_at: null,
      },
    ]
    const result = await mod.queryAuditLogs({ visibility: { admin: true } })
    expect(result.hasMore).toBe(false)
    expect(result.nextCursor).toBeNull()
    expect(result.entries).toHaveLength(2)
    expect(result.entries[0]).toEqual({
      id: 'audit-1',
      workspaceId: 'ws-1',
      userId: 'user-1',
      actorEmail: 'user@example.com',
      actorUserId: 'actor-1',
      actorType: 'user',
      actorId: 'actor-row',
      onBehalfOfUserId: 'owner-1',
      action: 'ideas.create',
      resourceType: 'idea',
      resourceId: 'idea-1',
      status: 'success',
      source: 'api',
      method: 'POST',
      path: '/api/v1/ideas',
      ip: '203.0.113.1',
      userAgent: 'agent',
      metadata: '{"k":"v"}',
      createdAt: '2026-03-01T00:00:00.000Z',
    })
    expect(result.entries[1]).toEqual({
      id: '',
      workspaceId: null,
      userId: '',
      actorEmail: null,
      actorUserId: null,
      actorType: null,
      actorId: null,
      onBehalfOfUserId: null,
      action: '',
      resourceType: null,
      resourceId: null,
      status: 'success',
      source: null,
      method: null,
      path: null,
      ip: null,
      userAgent: '0',
      metadata: null,
      createdAt: '',
    })
    const query = state.calls.find((call) => call.sql.includes('FROM team_audit_logs'))!
    expect(query.sql).not.toContain('WHERE')
    expect(query.args).toEqual([51])
  })

  it('builds every filter and cursor condition', async () => {
    state.queryRows = [auditRow({ id: 'a1', created_at: '2026-02-01T00:00:00.000Z' })]
    const result = await mod.queryAuditLogs({
      visibility: { accountUserId: 'acct', workspaceIds: ['w1', 'w2'] },
      action: 'ideas.create',
      actionPrefix: 'ideas%_',
      workspaceId: 'w1',
      actorUserId: 'actor-1',
      onBehalfOfUserId: 'owner-1',
      resourceType: 'idea',
      resourceId: 'idea-1',
      status: 'success',
      source: 'api',
      before: '2026-03-01T00:00:00.000Z',
      beforeId: 'audit-9',
      limit: 999,
    })
    expect(result.hasMore).toBe(false)
    const query = state.calls.find((call) => call.sql.includes('FROM team_audit_logs'))!
    expect(query.sql).toContain(
      '(user_id = ? OR on_behalf_of_user_id = ? OR actor_user_id = ? OR workspace_id IN (?, ?))',
    )
    expect(query.sql).toContain('action = ?')
    expect(query.sql).toContain('action LIKE ?')
    expect(query.sql).toContain('workspace_id = ?')
    expect(query.sql).toContain('actor_user_id = ?')
    expect(query.sql).toContain('on_behalf_of_user_id = ?')
    expect(query.sql).toContain('resource_type = ?')
    expect(query.sql).toContain('resource_id = ?')
    expect(query.sql).toContain('status = ?')
    expect(query.sql).toContain('source = ?')
    expect(query.sql).toContain('(created_at < ? OR (created_at = ? AND id < ?))')
    expect(query.args).toEqual([
      'acct',
      'acct',
      'acct',
      'w1',
      'w2',
      'ideas.create',
      'ideas%',
      'w1',
      'actor-1',
      'owner-1',
      'idea',
      'idea-1',
      'success',
      'api',
      '2026-03-01T00:00:00.000Z',
      '2026-03-01T00:00:00.000Z',
      'audit-9',
      201,
    ])
  })

  it('supports account visibility without workspaces and before-only cursors', async () => {
    state.queryRows = []
    await mod.queryAuditLogs({
      visibility: { accountUserId: 'acct', workspaceIds: [] },
      before: '2026-02-01T00:00:00.000Z',
      limit: -5,
    })
    const query = state.calls.find((call) => call.sql.includes('FROM team_audit_logs'))!
    expect(query.sql).toContain('(user_id = ? OR on_behalf_of_user_id = ? OR actor_user_id = ?)')
    expect(query.sql).not.toContain('workspace_id IN')
    expect(query.sql).toContain('created_at < ?')
    expect(query.sql).not.toContain('(created_at = ?')
    expect(query.sql).not.toContain('id < ?')
    expect(query.args).toEqual(['acct', 'acct', 'acct', '2026-02-01T00:00:00.000Z', 2])

    state.calls = []
    await mod.queryAuditLogs({
      visibility: { accountUserId: 'acct', workspaceIds: [] },
      beforeId: 'only-without-before',
    })
    const beforeIdOnly = state.calls.find((call) =>
      call.sql.includes('FROM team_audit_logs'),
    )!
    expect(beforeIdOnly.sql).not.toContain('created_at < ?')
    expect(beforeIdOnly.sql).not.toContain('(created_at = ?')
    expect(beforeIdOnly.args).toEqual(['acct', 'acct', 'acct', 51])
  })

  it('paginates with hasMore and cursor fields', async () => {
    state.queryRows = [
      auditRow({ id: 'a1', created_at: '2026-03-01T00:00:00.000Z' }),
      auditRow({ id: 'a2', created_at: '2026-02-01T00:00:00.000Z' }),
    ]
    const result = await mod.queryAuditLogs({ visibility: { admin: true }, limit: 1 })
    expect(result.hasMore).toBe(true)
    expect(result.entries).toHaveLength(1)
    expect(result.nextCursor).toBe('2026-03-01T00:00:00.000Z')
    expect(result.nextCursorId).toBe('a1')
    const query = state.calls.find((call) => call.sql.includes('FROM team_audit_logs'))!
    expect(query.args).toEqual([2])
  })

  it('propagates query failures', async () => {
    state.queryError = new Error('query failed')
    await expect(mod.queryAuditLogs({ visibility: { admin: true } })).rejects.toThrow(
      'query failed',
    )
  })
})

describe('serverFnActionAndResource', () => {
  it('derives actions and resource types from server function metadata', () => {
    expect(mod.serverFnActionAndResource(null)).toEqual({
      action: 'server.action',
      resourceType: 'server',
    })
    expect(
      mod.serverFnActionAndResource({
        filename: 'C:\\repo\\src\\domain\\my-service.server.ts',
        name: 'listIdeas',
      }),
    ).toEqual({
      action: 'my-service.server.listIdeas',
      resourceType: 'my-service.server',
    })
    expect(
      mod.serverFnActionAndResource({
        filename: '/repo/src/module.tsx',
        id: 'getById',
      }),
    ).toEqual({
      action: 'module.getById',
      resourceType: 'module',
    })
    expect(
      mod.serverFnActionAndResource({
        filename: '/repo/src/module.mjs',
        name: '',
        id: null,
      }),
    ).toEqual({
      action: 'module.action',
      resourceType: 'module',
    })
  })
})
