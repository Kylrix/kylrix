import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as nodeCrypto from 'node:crypto'

const mocks = vi.hoisted(() => ({
  ulid: vi.fn(() => 'ulid-1'),
  schema: {
    publicVaultReports: { id: { col: 'id' }, itemId: { col: 'itemId' } },
    vaultItems: {
      id: { col: 'id' },
      userId: { col: 'userId' },
      metadata: { col: 'metadata' },
      workspaceId: { col: 'workspaceId' },
      isTrashed: { col: 'isTrashed' },
    },
  },
  selectQueue: [] as unknown[][],
  select: vi.fn(),
  insert: vi.fn(),
  delete: vi.fn(),
  insertValues: [] as Array<Record<string, unknown>>,
  insertReturning: [] as Array<{ id: string }>,
  deleteCalls: [] as Array<{ where: unknown }>,
  deleteError: null as Error | null,
  execute: vi.fn(),
  executeCalls: [] as unknown[],
  pragmaColumns: ['id', 'public_suspended'],
  pragmaRows: null as Array<Record<string, unknown>> | null,
  stateRows: [] as Array<Record<string, unknown>>,
  updateFailure: false,
  alterFailure: null as string | null,
  createFailure: false,
  ensureSchemaCalls: 0,
  recordAuditEvent: vi.fn(),
  broadcastRealtimeEvent: vi.fn(),
  trustedClientIp: vi.fn(() => '203.0.113.5'),
}))

vi.mock('@kylrix/protocol', () => ({ ulid: mocks.ulid }))
vi.mock('drizzle-orm', () => ({
  and: vi.fn((...parts: unknown[]) => ({ op: 'and', parts })),
  count: vi.fn(() => ({ op: 'count' })),
  eq: vi.fn((left: unknown, right: unknown) => ({ op: 'eq', left, right })),
}))
vi.mock('./db/schema', () => mocks.schema)
vi.mock('./db/client', () => ({
  db: {
    $client: { execute: mocks.execute },
    select: mocks.select,
    insert: mocks.insert,
    delete: mocks.delete,
  },
}))
vi.mock('./audit', () => ({
  recordAuditEvent: mocks.recordAuditEvent,
}))
vi.mock('./realtime', () => ({
  broadcastRealtimeEvent: mocks.broadcastRealtimeEvent,
}))
vi.mock('./client-ip', () => ({
  trustedClientIp: mocks.trustedClientIp,
}))

const NOW = new Date('2026-03-01T12:00:00.000Z')

let mod: typeof import('./public-vault-safety')

function selectChain(rows: unknown[]) {
  const thenable = {
    limit: vi.fn(async () => rows),
    then: (resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) =>
      Promise.resolve(rows).then(resolve, reject),
  }
  return {
    from: vi.fn(() => ({
      where: vi.fn(() => thenable),
    })),
  }
}

function executeSql(call: unknown): string {
  const query = call as string | { sql: string }
  return typeof query === 'string' ? query : query.sql
}

function callsMatching(fragment: string) {
  return mocks.executeCalls.filter((call) => executeSql(call).includes(fragment))
}

beforeEach(async () => {
  vi.clearAllMocks()
  vi.useFakeTimers()
  vi.setSystemTime(NOW)
  mocks.selectQueue = []
  mocks.insertValues = []
  mocks.insertReturning = [{ id: 'report-1' }]
  mocks.deleteCalls = []
  mocks.deleteError = null
  mocks.executeCalls = []
  mocks.pragmaColumns = ['id', 'public_suspended']
  mocks.pragmaRows = null
  mocks.stateRows = []
  mocks.updateFailure = false
  mocks.alterFailure = null
  mocks.createFailure = false
  mocks.ensureSchemaCalls = 0
  mocks.recordAuditEvent.mockResolvedValue(undefined)
  mocks.broadcastRealtimeEvent.mockResolvedValue(undefined)
  mocks.trustedClientIp.mockReturnValue('203.0.113.5')
  mocks.execute.mockImplementation(async (query: unknown) => {
    mocks.executeCalls.push(query)
    const sql = executeSql(query)
    if (mocks.createFailure && sql.includes('CREATE TABLE IF NOT EXISTS')) {
      throw new Error('migration failed')
    }
    if (sql.includes('PRAGMA table_info')) {
      return {
        rows: mocks.pragmaRows ?? mocks.pragmaColumns.map((name) => ({ name })),
      }
    }
    if (sql.includes('UPDATE vault_items') && mocks.updateFailure) {
      throw new Error('update failed')
    }
    if (sql.includes('ALTER TABLE vault_items')) {
      if (mocks.alterFailure && sql.includes(mocks.alterFailure)) {
        throw new Error('duplicate column')
      }
      return undefined
    }
    if (sql.includes('SELECT public_suspended')) {
      return { rows: mocks.stateRows }
    }
    return { rows: [] }
  })
  mocks.select.mockImplementation(() => selectChain(mocks.selectQueue.shift() ?? []))
  mocks.insert.mockImplementation((table: unknown) => ({
    values: vi.fn((values: Record<string, unknown>) => {
      mocks.insertValues.push({ ...values, __table: table })
      return {
        onConflictDoNothing: vi.fn(() => ({
          returning: vi.fn(async () => mocks.insertReturning),
        })),
      }
    }),
  }))
  mocks.delete.mockImplementation(() => ({
    where: vi.fn(async (where: unknown) => {
      mocks.deleteCalls.push({ where })
      if (mocks.deleteError) throw mocks.deleteError
    }),
  }))
  vi.resetModules()
  mod = await import('./public-vault-safety')
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('ensurePublicVaultSchema', () => {
  it('creates tables and missing columns once', async () => {
    await mod.ensurePublicVaultSchema()
    await mod.ensurePublicVaultSchema()
    expect(callsMatching('CREATE TABLE IF NOT EXISTS public_vault_reports')).toHaveLength(1)
    expect(callsMatching('CREATE UNIQUE INDEX IF NOT EXISTS')).toHaveLength(1)
    expect(callsMatching('CREATE INDEX IF NOT EXISTS')).toHaveLength(1)
    const alters = callsMatching('ALTER TABLE vault_items')
    expect(alters.map(executeSql)).toEqual([
      'ALTER TABLE vault_items ADD COLUMN public_suspended_at TEXT',
      'ALTER TABLE vault_items ADD COLUMN public_suspension_report_count INTEGER NOT NULL DEFAULT 0',
      'ALTER TABLE vault_items ADD COLUMN public_suspension_reason TEXT',
    ])
  })

  it('skips existing columns and tolerates concurrent alter errors', async () => {
    mocks.pragmaColumns = [
      'id',
      'public_suspended',
      'public_suspended_at',
      'public_suspension_report_count',
      'public_suspension_reason',
    ]
    await mod.ensurePublicVaultSchema()
    expect(callsMatching('ALTER TABLE vault_items')).toHaveLength(0)

    vi.resetModules()
    const fresh = await import('./public-vault-safety')
    mocks.executeCalls = []
    mocks.pragmaColumns = ['id']
    mocks.alterFailure = 'public_suspended_at'
    await fresh.ensurePublicVaultSchema()
    expect(callsMatching('ALTER TABLE vault_items')).toHaveLength(4)
  })

  it('handles PRAGMA rows without column names', async () => {
    mocks.pragmaRows = [{ name: null }, { name: undefined }, { name: 'id' }]
    await mod.ensurePublicVaultSchema()
    expect(callsMatching('ALTER TABLE vault_items')).toHaveLength(4)
  })

  it('retries schema migration after an initial failure', async () => {
    mocks.createFailure = true
    await expect(mod.ensurePublicVaultSchema()).resolves.toBeUndefined()
    expect(callsMatching('CREATE TABLE IF NOT EXISTS public_vault_reports')).toHaveLength(1)
    mocks.createFailure = false
    await expect(mod.ensurePublicVaultSchema()).resolves.toBeUndefined()
    expect(callsMatching('CREATE TABLE IF NOT EXISTS public_vault_reports')).toHaveLength(2)
  })

  it('is a no-op in the browser', async () => {
    vi.stubGlobal('window', {})
    await expect(mod.ensurePublicVaultSchema()).resolves.toBeUndefined()
    expect(mocks.execute).not.toHaveBeenCalled()
  })
})

describe('getPublicVaultSuspensionState', () => {
  it('maps rows, booleans, and defaults safely', async () => {
    mocks.stateRows = [
      {
        public_suspended: 1,
        public_suspended_at: '2026-02-01T00:00:00.000Z',
        public_suspension_report_count: 3,
      },
    ]
    await expect(mod.getPublicVaultSuspensionState('item-1')).resolves.toEqual({
      suspended: true,
      suspendedAt: '2026-02-01T00:00:00.000Z',
      reportCount: 3,
    })

    mocks.stateRows = [
      {
        public_suspended: true,
        public_suspended_at: '',
        public_suspension_report_count: 'invalid',
      },
    ]
    await expect(mod.getPublicVaultSuspensionState('item-1')).resolves.toEqual({
      suspended: true,
      suspendedAt: null,
      reportCount: 0,
    })

    mocks.stateRows = []
    await expect(mod.getPublicVaultSuspensionState('item-1')).resolves.toEqual({
      suspended: false,
      suspendedAt: null,
      reportCount: 0,
    })

    mocks.stateRows = [{ public_suspended: 0, public_suspended_at: 123, public_suspension_report_count: 1 }]
    mocks.execute.mockRejectedValueOnce(new Error('db down'))
    await expect(mod.getPublicVaultSuspensionState('item-1')).resolves.toEqual({
      suspended: false,
      suspendedAt: null,
      reportCount: 0,
    })
  })
})

describe('publicVaultReporterKeyFromRequest', () => {
  it('hashes account ids for users and proxy-verified IPs for anonymous reporters', () => {
    const request = new Request('https://kylrix.example/public/item')
    const userKey = mod.publicVaultReporterKeyFromRequest(request, 'user-1')
    expect(userKey).toBe(
      nodeCrypto.createHash('sha256').update('user:user-1').digest('hex'),
    )
    const ipKey = mod.publicVaultReporterKeyFromRequest(request)
    expect(ipKey).toBe(nodeCrypto.createHash('sha256').update('ip:203.0.113.5').digest('hex'))
    expect(mod.publicVaultReporterKeyFromRequest(request, null)).toBe(ipKey)
    expect(mocks.trustedClientIp).toHaveBeenCalledWith(request)
    expect(userKey).not.toBe(ipKey)
  })
})

describe('reportPublicVaultItem', () => {
  const sharedRow = {
    id: 'item-1',
    userId: 'owner-1',
    metadata: JSON.stringify({ isPublic: true }),
    workspaceId: 'ws-1',
  }

  it('rejects invalid input, missing rows, and non-shared items', async () => {
    await expect(
      mod.reportPublicVaultItem({ itemId: '  ', reporterKey: 'key' }),
    ).resolves.toMatchObject({ status: 'not_found' })
    await expect(
      mod.reportPublicVaultItem({ itemId: '', reporterKey: 'key' }),
    ).resolves.toMatchObject({ status: 'not_found' })
    await expect(
      mod.reportPublicVaultItem({ itemId: 'item-1', reporterKey: '' }),
    ).resolves.toMatchObject({ status: 'not_found' })
    expect(mocks.select).not.toHaveBeenCalled()

    for (const metadata of [
      null,
      'not-json',
      '[]',
      JSON.stringify({ isPublic: false }),
    ]) {
      mocks.selectQueue.push([{ ...sharedRow, metadata }])
      await expect(
        mod.reportPublicVaultItem({ itemId: 'item-1', reporterKey: 'key' }),
      ).resolves.toMatchObject({ status: 'not_found' })
    }

    for (const metadata of [
      JSON.stringify({ isGuest: true }),
      JSON.stringify({ isShared: true }),
      JSON.stringify({ isPublic: true }),
    ]) {
      vi.resetModules()
      const fresh = await import('./public-vault-safety')
      mocks.selectQueue.push([{ ...sharedRow, metadata }])
      mocks.insertReturning = [{ id: 'report-1' }]
      mocks.selectQueue.push([{ value: 1 }])
      await expect(
        fresh.reportPublicVaultItem({ itemId: 'item-1', reporterKey: 'key' }),
      ).resolves.toMatchObject({ status: 'recorded' })
    }
  })

  it('does not let owners report their own shared item', async () => {
    mocks.selectQueue.push([sharedRow])
    mocks.stateRows = [
      {
        public_suspended: 0,
        public_suspended_at: null,
        public_suspension_report_count: 2,
      },
    ]
    await expect(
      mod.reportPublicVaultItem({
        itemId: ' item-1 ',
        reporterKey: 'key',
        reporterUserId: 'owner-1',
      }),
    ).resolves.toEqual({
      status: 'owner',
      reportCount: 2,
      threshold: 3,
      suspended: false,
      suspendedAt: null,
    })
    expect(mocks.insert).not.toHaveBeenCalled()
  })

  it('returns already_suspended for suspended items', async () => {
    mocks.selectQueue.push([sharedRow])
    mocks.stateRows = [
      {
        public_suspended: 1,
        public_suspended_at: '2026-02-01T00:00:00.000Z',
        public_suspension_report_count: 3,
      },
    ]
    await expect(
      mod.reportPublicVaultItem({ itemId: 'item-1', reporterKey: 'key' }),
    ).resolves.toEqual({
      status: 'already_suspended',
      reportCount: 3,
      threshold: 3,
      suspended: true,
      suspendedAt: '2026-02-01T00:00:00.000Z',
    })
  })

  it('records reports below threshold with sanitized reasons and audits', async () => {
    mocks.selectQueue.push([sharedRow])
    mocks.selectQueue.push([{ value: 2 }])
    await expect(
      mod.reportPublicVaultItem({
        itemId: 'item-1',
        reporterKey: 'key',
        reason: `  spam   ${'x'.repeat(600)}  `,
      }),
    ).resolves.toEqual({
      status: 'recorded',
      reportCount: 2,
      threshold: 3,
      suspended: false,
      suspendedAt: null,
    })
    expect(mocks.insertValues[0]).toMatchObject({
      id: 'ulid-1',
      itemId: 'item-1',
      reporterKey: 'key',
      createdAt: NOW.toISOString(),
    })
    expect(String(mocks.insertValues[0].reason)).toHaveLength(500)
    expect(String(mocks.insertValues[0].reason).startsWith('spam x')).toBe(true)
    expect(mocks.recordAuditEvent).toHaveBeenCalledWith({
      accountUserId: 'owner-1',
      actorUserId: null,
      actorEmail: null,
      actorType: 'public',
      actorId: null,
      onBehalfOfUserId: null,
      workspaceId: 'ws-1',
      action: 'vault.public.report',
      resourceType: 'vault_item',
      resourceId: 'item-1',
      status: 'success',
      source: 'public',
      metadata: {
        reason: String(mocks.insertValues[0].reason),
        reportCount: 2,
        alreadyReported: false,
      },
    })
    expect(callsMatching('UPDATE vault_items SET public_suspension_report_count')).toHaveLength(1)
    expect(mocks.broadcastRealtimeEvent).not.toHaveBeenCalled()
  })

  it('handles duplicate reports without incrementing suspension', async () => {
    mocks.selectQueue.push([{ ...sharedRow, workspaceId: null }])
    mocks.selectQueue.push([{ value: 1 }])
    mocks.insertReturning = []
    await expect(
      mod.reportPublicVaultItem({
        itemId: 'item-1',
        reporterKey: 'key',
        reason: 42,
      }),
    ).resolves.toEqual({
      status: 'already_reported',
      reportCount: 1,
      threshold: 3,
      suspended: false,
      suspendedAt: null,
    })
    expect(mocks.insertValues[0]).toMatchObject({ reason: null })
    expect(mocks.recordAuditEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        workspaceId: null,
        metadata: { reason: null, reportCount: 1, alreadyReported: true },
      }),
    )
    expect(callsMatching('UPDATE vault_items')).toHaveLength(0)
  })

  it('suspends items at the threshold and tolerates audit/broadcast failures', async () => {
    mocks.selectQueue.push([sharedRow])
    mocks.selectQueue.push([{ value: 3 }])
    mocks.recordAuditEvent.mockRejectedValue(new Error('audit down'))
    mocks.broadcastRealtimeEvent.mockRejectedValue(new Error('realtime down'))
    const result = await mod.reportPublicVaultItem({
      itemId: 'item-1',
      reporterKey: 'key',
      reason: 'abuse',
    })
    const suspendedAt = NOW.toISOString()
    expect(result).toEqual({
      status: 'suspended',
      reportCount: 3,
      threshold: 3,
      suspended: true,
      suspendedAt,
    })
    const updates = callsMatching('SET public_suspended = 1')
    expect(updates).toHaveLength(1)
    expect(updates[0]).toMatchObject({
      args: [suspendedAt, 3, 'abuse', 'item-1'],
    })
    expect(mocks.recordAuditEvent).toHaveBeenLastCalledWith(
      expect.objectContaining({
        action: 'vault.public.suspend',
        metadata: { reportCount: 3, threshold: 3, reason: 'abuse' },
      }),
    )
    expect(mocks.broadcastRealtimeEvent).toHaveBeenCalledWith({
      userId: 'owner-1',
      kind: 'vault',
      rowId: 'item-1',
      action: 'update',
      workspaceId: 'ws-1',
      tableId: 'vault_items',
      payload: {
        id: 'item-1',
        publicSuspended: true,
        publicSuspendedAt: suspendedAt,
        publicSuspensionReportCount: 3,
      },
    })
  })

  it('treats missing count rows as zero reports', async () => {
    mocks.selectQueue.push([sharedRow])
    mocks.selectQueue.push([])
    await expect(
      mod.reportPublicVaultItem({ itemId: 'item-1', reporterKey: 'key' }),
    ).resolves.toMatchObject({ status: 'recorded', reportCount: 0 })
  })

  it('sanitizes blank reasons and tolerates counter update failures', async () => {
    mocks.updateFailure = true
    mocks.selectQueue.push([sharedRow])
    mocks.selectQueue.push([{ value: 2 }])
    await expect(
      mod.reportPublicVaultItem({ itemId: 'item-1', reporterKey: 'key', reason: '   ' }),
    ).resolves.toMatchObject({ status: 'recorded', reportCount: 2 })
    expect(mocks.recordAuditEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        metadata: { reason: null, reportCount: 2, alreadyReported: false },
      }),
    )
  })

  it('suspends with null workspace and blank reason fallbacks', async () => {
    mocks.selectQueue.push([{ ...sharedRow, workspaceId: null }])
    mocks.selectQueue.push([{ value: 3 }])
    const suspendedAt = NOW.toISOString()
    await expect(
      mod.reportPublicVaultItem({ itemId: 'item-1', reporterKey: 'key', reason: '   ' }),
    ).resolves.toEqual({
      status: 'suspended',
      reportCount: 3,
      threshold: 3,
      suspended: true,
      suspendedAt,
    })
    expect(mocks.recordAuditEvent).toHaveBeenLastCalledWith(
      expect.objectContaining({
        workspaceId: null,
        action: 'vault.public.suspend',
        metadata: { reportCount: 3, threshold: 3, reason: null },
      }),
    )
    expect(mocks.broadcastRealtimeEvent).toHaveBeenCalledWith(
      expect.objectContaining({ workspaceId: null }),
    )
  })
})

describe('clearPublicVaultSuspension', () => {
  it('ignores empty ids and clears rows defensively', async () => {
    await expect(mod.clearPublicVaultSuspension('')).resolves.toBeUndefined()
    expect(mocks.execute).not.toHaveBeenCalled()
    expect(mocks.delete).not.toHaveBeenCalled()

    mocks.execute.mockRejectedValueOnce(new Error('execute failed'))
    mocks.deleteError = new Error('delete failed')
    await expect(mod.clearPublicVaultSuspension('item-1')).resolves.toBeUndefined()
    expect(mocks.deleteCalls).toHaveLength(1)
  })

  it('tolerates suspension update failures', async () => {
    mocks.updateFailure = true
    mocks.deleteError = new Error('delete failed')
    await expect(mod.clearPublicVaultSuspension('item-1')).resolves.toBeUndefined()
    expect(mocks.deleteCalls).toHaveLength(1)
  })
})
