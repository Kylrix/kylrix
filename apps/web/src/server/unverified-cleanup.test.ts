import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  execute: vi.fn(),
}))

vi.mock('./db/client', () => ({
  db: { $client: { execute: mocks.execute } },
}))

import {
  UNVERIFIED_RETENTION_DAYS,
  purgeAccountById,
  purgeInactiveUnverifiedAccounts,
} from './unverified-cleanup'

const NOW = Date.parse('2026-06-01T00:00:00.000Z')
const stale = '2020-01-01T00:00:00.000Z'

type ExecuteRequest = { sql: string; args?: unknown[] }

type DbOptions = {
  candidates?: Record<string, unknown>[]
  ownedWorkspaces?: Record<string, unknown>[]
  personalWorkspaces?: Record<string, unknown>[]
  timestampRows?: Record<string, unknown[]>
  deleteError?: (sql: string, args: unknown[]) => unknown
  queryError?: (sql: string, args: unknown[]) => unknown
  rowsAffected?: number
}

const installDb = (options: DbOptions = {}) => {
  const deleteCalls: Array<{ sql: string; args: unknown[] }> = []
  const selectCalls: Array<{ sql: string; args: unknown[] }> = []
  const { candidates = [], ownedWorkspaces = [], personalWorkspaces = [], timestampRows = {} } = options
  mocks.execute.mockImplementation(async (request: ExecuteRequest) => {
    const sql = request.sql
    const args = request.args ?? []
    if (sql.startsWith('DELETE')) {
      const failure = options.deleteError?.(sql, args)
      if (failure) throw failure
      deleteCalls.push({ sql, args })
      return { rows: [], rowsAffected: options.rowsAffected ?? 1 }
    }
    selectCalls.push({ sql, args })
    const queryFailure = options.queryError?.(sql, args)
    if (queryFailure) throw queryFailure
    if (sql.includes('FROM "user" WHERE COALESCE')) return { rows: candidates, rowsAffected: 0 }
    if (sql.includes('SELECT id FROM "workspaces" WHERE "creator_id" = ? OR "owner_id" = ?')) {
      return { rows: ownedWorkspaces, rowsAffected: 0 }
    }
    if (sql.includes('SELECT id FROM "workspaces" WHERE "id" = ?')) {
      return { rows: personalWorkspaces, rowsAffected: 0 }
    }
    const match = sql.match(/SELECT "([^"]+)" AS ts FROM "([^"]+)"/)
    if (match) {
      const key = `${match[2]}.${match[1]}`
      return { rows: timestampRows[key] ?? [], rowsAffected: 0 }
    }
    return { rows: [], rowsAffected: 0 }
  })
  return { deleteCalls, selectCalls }
}

beforeEach(() => {
  vi.clearAllMocks()
  installDb()
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
})

describe('purgeAccountById', () => {
  it('deletes owned workspace rows, user-owned rows, and optional email verification rows', async () => {
    const { deleteCalls } = installDb({
      ownedWorkspaces: [
        { id: 'ws1' },
        { id: '' },
        { id: 5 },
        { id: 'ws1' },
      ],
      personalWorkspaces: [{ id: 'ws1' }, { id: 'ws2' }, { id: null }],
      rowsAffected: 2,
    })

    const deleted = await purgeAccountById('u1')
    expect(deleted).toBe(deleteCalls.length * 2)
    expect(deleteCalls.some((call) => call.args.includes('ws1'))).toBe(true)
    expect(deleteCalls.some((call) => call.args.includes('ws2'))).toBe(true)
    expect(deleteCalls.filter((call) => call.sql.startsWith('DELETE FROM "workspaces" WHERE "id"'))).toHaveLength(2)
    expect(deleteCalls.some((call) => call.sql.includes('"verification"') && call.args.includes('u@example.com'))).toBe(false)

    deleteCalls.length = 0
    const withEmail = await purgeAccountById('u2', 'u@example.com')
    expect(withEmail).toBe(deleteCalls.length * 2)
    expect(
      deleteCalls.some(
        (call) =>
          call.sql.startsWith('DELETE FROM "verification"') &&
          call.args.includes('u@example.com'),
      ),
    ).toBe(true)
  })

  it('ignores missing schema errors and propagates unexpected delete errors', async () => {
    let missing = 0
    const { deleteCalls } = installDb({
      ownedWorkspaces: [{ id: 'ws1' }],
      deleteError: (sql) => {
        if (
          missing === 0 &&
          sql.includes('DELETE FROM "form_responses" WHERE "form_id" IN (SELECT "id" FROM "forms" WHERE "workspace_id"')
        ) {
          missing += 1
          return 'no such column: form_responses.form_id'
        }
        if (missing === 1 && sql.startsWith('DELETE FROM "workspace_keys"')) {
          missing += 1
          return new Error('no such table: workspace_keys')
        }
        return null
      },
    })
    const deleted = await purgeAccountById('u1')
    expect(deleted).toBe(deleteCalls.length)

    installDb({
      deleteError: (sql) => {
        if (sql.includes('DELETE FROM "form_responses"')) return new Error('boom')
        return null
      },
    })
    await expect(purgeAccountById('u1')).rejects.toThrow('boom')

    installDb({
      ownedWorkspaces: [{ id: 'ws1' }],
      deleteError: (sql) => {
        if (sql.startsWith('DELETE FROM "workspace_keys"')) return new Error('boom')
        return null
      },
    })
    await expect(purgeAccountById('u1')).rejects.toThrow('boom')
  })

  it('handles missing schema and unexpected errors on workspace lookups', async () => {
    installDb({
      queryError: (sql) => {
        if (sql.includes('FROM "workspaces"')) return new Error('no such table: workspaces')
        return null
      },
    })
    await expect(purgeAccountById('u1')).resolves.toBeGreaterThan(0)

    installDb({
      queryError: (sql) => {
        if (sql.includes('FROM "workspaces"')) return new Error('lookup failed')
        return null
      },
    })
    await expect(purgeAccountById('u1')).rejects.toThrow('lookup failed')
  })
})

describe('purgeInactiveUnverifiedAccounts', () => {
  it('scans candidates, parses varied timestamps, purges stale accounts, and skips fresh ones', async () => {
    const { deleteCalls, selectCalls } = installDb({
      candidates: [
        {
          id: 'u-date',
          email: 'old@example.com',
          created_at: new Date('2020-01-01T00:00:00Z'),
          updated_at: new Date('invalid'),
          last_login_at: true,
        },
        {
          id: 'u-num',
          email: 'num@example.com',
          created_at: Number.NaN,
          updated_at: -5,
          last_login_at: 1577836800,
        },
        {
          id: 'u-ms',
          email: 'ms@example.com',
          created_at: 1577836800000,
          updated_at: null,
          last_login_at: undefined,
        },
        {
          id: 'u-str-empty',
          email: 'empty@example.com',
          created_at: '   ',
          updated_at: '1577836800',
          last_login_at: 'not-a-date',
        },
        {
          id: 'u-str-date',
          email: 'date@example.com',
          created_at: '2020-01-01T00:00:00Z',
          updated_at: 0,
          last_login_at: 0,
        },
        {
          id: 'u-str-dec',
          email: 'dec@example.com',
          created_at: '1577836800.5',
        },
        {
          id: 'u-fresh',
          email: 'fresh@example.com',
          created_at: '2026-05-01T00:00:00Z',
        },
        { id: 123, email: 'bad@example.com', created_at: stale },
        {
          id: 'u-noemail',
          email: 5,
          created_at: '2020-02-01T00:00:00Z',
        },
      ],
    })

    const result = await purgeInactiveUnverifiedAccounts({ now: NOW })
    expect(UNVERIFIED_RETENTION_DAYS).toBe(183)
    expect(result).toEqual({
      cutoff: new Date(NOW - 183 * 24 * 60 * 60 * 1000).toISOString(),
      scanned: 8,
      purged: 7,
      skipped: 1,
      failed: 0,
      done: true,
    })
    expect(deleteCalls.some((call) => call.args.includes('old@example.com'))).toBe(true)
    expect(deleteCalls.some((call) => call.args.includes('bad@example.com'))).toBe(false)
    const userSelect = selectCalls.find((call) => call.sql.includes('FROM "user" WHERE COALESCE'))
    expect(userSelect?.args).toEqual([25])
  })

  it('considers source-table timestamps and honors recent activity', async () => {
    installDb({
      candidates: [{ id: 'u-src', email: 'src@example.com', created_at: stale }],
      timestampRows: {
        'session.updated_at': [{ ts: '' }, { ts: '2020-01-01T00:00:00Z' }],
        'account.updated_at': [{ ts: '' }],
        'account.created_at': [{ ts: '2020-02-01T00:00:00Z' }],
        'api_keys.updated_at': [{ ts: '2020-03-01T00:00:00Z' }],
        'user_seal_keys.updated_at': [{ ts: '2026-05-01T00:00:00Z' }],
      },
    })
    const result = await purgeInactiveUnverifiedAccounts({ now: NOW })
    expect(result.skipped).toBe(1)
    expect(result.purged).toBe(0)
    expect(result.done).toBe(true)
  })

  it('handles all-null timestamp columns and stale source activity', async () => {
    installDb({
      candidates: [{ id: 'u-null', created_at: stale }],
      timestampRows: {
        'session.updated_at': [{ ts: null }, { ts: undefined }],
        'session.last_active_at': [{ ts: '' }],
        'session.created_at': [],
        'account.updated_at': [{ ts: 'not-a-date' }],
        'account.created_at': [{ ts: 0 }],
      },
    })
    const result = await purgeInactiveUnverifiedAccounts({ now: NOW })
    expect(result.purged).toBe(1)
  })

  it('stops scanning when the time budget is exhausted', async () => {
    installDb({
      candidates: [
        { id: 'u1', created_at: stale },
        { id: 'u2', created_at: stale },
      ],
    })
    const nowSpy = vi
      .spyOn(Date, 'now')
      .mockReturnValueOnce(0)
      .mockReturnValueOnce(1)
      .mockReturnValueOnce(1000)
    const result = await purgeInactiveUnverifiedAccounts({ now: NOW, budgetMs: 1000 })
    expect(result.scanned).toBe(1)
    expect(result.purged).toBe(1)
    expect(result.done).toBe(false)
    expect(nowSpy).toHaveBeenCalled()
  })

  it('marks not-done when a full candidate page was processed', async () => {
    installDb({ candidates: [{ id: 'u1', created_at: stale }] })
    const result = await purgeInactiveUnverifiedAccounts({ now: NOW, limit: 1 })
    expect(result.purged).toBe(1)
    expect(result.done).toBe(false)
  })

  it('clamps limit and budget options', async () => {
    const low = installDb({ candidates: [] })
    await purgeInactiveUnverifiedAccounts({ limit: 0, budgetMs: 0 })
    expect(low.selectCalls.at(-1)?.args).toEqual([1])

    const high = installDb({ candidates: [] })
    await purgeInactiveUnverifiedAccounts({ limit: 999, budgetMs: 999999 })
    expect(high.selectCalls.at(-1)?.args).toEqual([200])
  })

  it('records failures when purge throws and keeps processing candidates', async () => {
    let failedOnce = false
    installDb({
      candidates: [
        { id: 'u1', created_at: stale },
        { id: 'u2', created_at: stale },
      ],
      ownedWorkspaces: [{ id: 'ws1' }],
      deleteError: (sql) => {
        if (!failedOnce && sql.startsWith('DELETE FROM "workspace_keys"')) {
          failedOnce = true
          return new Error('delete failed')
        }
        return null
      },
    })
    const result = await purgeInactiveUnverifiedAccounts({ now: NOW })
    expect(result.failed).toBe(1)
    expect(result.purged).toBe(1)
    expect(result.done).toBe(false)
  })

  it('ignores missing schema errors on candidate and activity queries', async () => {
    installDb({
      queryError: (sql) => {
        if (sql.includes('FROM "user" WHERE COALESCE')) {
          return new Error('no such table: user')
        }
        return null
      },
    })
    const missingTable = await purgeInactiveUnverifiedAccounts({ now: NOW })
    expect(missingTable.scanned).toBe(0)
    expect(missingTable.done).toBe(true)

    installDb({
      queryError: (sql) => {
        if (sql.includes('FROM "user" WHERE COALESCE')) {
          return 'no such column: user.email_verified'
        }
        return null
      },
    })
    const missingColumn = await purgeInactiveUnverifiedAccounts({ now: NOW })
    expect(missingColumn.scanned).toBe(0)

    installDb({
      candidates: [{ id: 'u1', created_at: stale }],
      queryError: (sql) => {
        if (sql.includes('FROM "session"')) return new Error('no such table: session')
        return null
      },
    })
    const missingActivityTable = await purgeInactiveUnverifiedAccounts({ now: NOW })
    expect(missingActivityTable.purged).toBe(1)

    installDb({
      candidates: [{ id: 'u1', created_at: stale }],
      queryError: (sql) => {
        if (sql.includes('FROM "session"')) return new Error('activity failed')
        return null
      },
    })
    const failedActivity = await purgeInactiveUnverifiedAccounts({ now: NOW })
    expect(failedActivity.failed).toBe(1)
    expect(failedActivity.done).toBe(false)

    installDb({
      queryError: (sql) => {
        if (sql.includes('FROM "user" WHERE COALESCE')) return new Error('boom')
        return null
      },
    })
    await expect(purgeInactiveUnverifiedAccounts({ now: NOW })).rejects.toThrow('boom')
  })
})
