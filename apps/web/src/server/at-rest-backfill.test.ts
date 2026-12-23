import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  execute: vi.fn(),
  ensureAtRestKeyReady: vi.fn(async () => undefined),
  decryptAtRestValue: vi.fn((value: string) => `dec(${value})`),
  encryptAtRestValue: vi.fn((value: string) => `enc(${value})`),
  isCurrentAtRestEncrypted: vi.fn(
    (value: unknown) => typeof value === 'string' && value.startsWith('kenc2:'),
  ),
  isLegacyAtRestEncrypted: vi.fn(
    (value: unknown) => typeof value === 'string' && value.startsWith('kenc1:'),
  ),
}))

vi.mock('./db/client', () => ({
  db: { $client: { execute: mocks.execute } },
}))
vi.mock('./at-rest', () => ({
  decryptAtRestValue: mocks.decryptAtRestValue,
  encryptAtRestValue: mocks.encryptAtRestValue,
  isCurrentAtRestEncrypted: mocks.isCurrentAtRestEncrypted,
  isLegacyAtRestEncrypted: mocks.isLegacyAtRestEncrypted,
}))
vi.mock('./at-rest-init', () => ({
  ensureAtRestKeyReady: mocks.ensureAtRestKeyReady,
}))

const NOW = new Date('2026-03-01T12:00:00.000Z')

type Exec = { sql: string; args?: unknown[] }

const state = {
  createError: null as Error | null,
  stateRows: [] as Array<Record<string, unknown>>,
  stateError: null as Error | null,
  tableRows: {} as Record<string, Array<Record<string, unknown>>>,
  tableErrors: {} as Record<string, Error>,
  updateCalls: [] as Exec[],
  insertCalls: [] as Exec[],
  selectCalls: [] as Exec[],
  onExecute: null as ((call: Exec) => void) | null,
  rowsAffected: null as ((call: Exec) => number) | null,
}

let mod: typeof import('./at-rest-backfill')

function normalize(query: unknown): Exec {
  if (typeof query === 'string') return { sql: query, args: [] }
  const record = query as { sql: string; args?: unknown[] }
  return { sql: record.sql, args: record.args ?? [] }
}

function resetState() {
  state.createError = null
  state.stateRows = []
  state.stateError = null
  state.tableRows = {}
  state.tableErrors = {}
  state.updateCalls = []
  state.insertCalls = []
  state.selectCalls = []
  state.onExecute = null
  state.rowsAffected = null
}

beforeEach(async () => {
  vi.clearAllMocks()
  vi.useFakeTimers()
  vi.setSystemTime(NOW)
  resetState()
  mocks.ensureAtRestKeyReady.mockResolvedValue(undefined)
  mocks.execute.mockImplementation(async (query: unknown) => {
    const call = normalize(query)
    if (call.sql.startsWith('SELECT "')) state.selectCalls.push(call)
    if (call.sql.startsWith('UPDATE "')) state.updateCalls.push(call)
    if (call.sql.startsWith('INSERT INTO at_rest_backfill_state')) state.insertCalls.push(call)
    state.onExecute?.(call)

    if (call.sql.includes('CREATE TABLE IF NOT EXISTS at_rest_backfill_state')) {
      if (state.createError) throw state.createError
      return { rows: [], rowsAffected: 0 }
    }
    if (call.sql.includes('SELECT id, completed_at, updated_at FROM at_rest_backfill_state')) {
      if (state.stateError) throw state.stateError
      return { rows: state.stateRows }
    }
    if (call.sql.startsWith('SELECT "') && call.sql.includes('FROM "')) {
      const match = /FROM "([^"]+)"/.exec(call.sql)
      const table = match?.[1] ?? ''
      const error = state.tableErrors[table]
      if (error) throw error
      return { rows: state.tableRows[table] ?? [], rowsAffected: 0 }
    }
    if (call.sql.startsWith('UPDATE "')) {
      return {
        rows: [],
        rowsAffected: state.rowsAffected ? state.rowsAffected(call) : 1,
      }
    }
    if (call.sql.startsWith('INSERT INTO at_rest_backfill_state')) {
      return { rows: [], rowsAffected: 1 }
    }
    throw new Error(`Unexpected SQL: ${call.sql}`)
  })
  vi.resetModules()
  mod = await import('./at-rest-backfill')
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('backfillEncryptedAtRestValues', () => {
  it('returns immediately when the state row is completed', async () => {
    state.stateRows = [{ id: 'columns_v2', completed_at: '2026-02-01T00:00:00.000Z' }]
    await expect(
      mod.backfillEncryptedAtRestValues({ budgetMs: 1000, batchLimit: 50 }),
    ).resolves.toEqual({ completed: true, scanned: 0, updated: 0, skipped: 0 })
    expect(mocks.ensureAtRestKeyReady).toHaveBeenCalledTimes(1)
    expect(state.selectCalls).toHaveLength(0)
    expect(state.insertCalls).toHaveLength(0)
  })

  it('encrypts plaintext and legacy values while skipping current, empty, and non-string values', async () => {
    state.tableRows.ideas = [
      {
        id: 'idea-1',
        title: '',
        content: null,
        summary: 'plain',
        category: 'kenc2:already',
        tags: 'kenc1:old',
        format: 42,
        metadata: 'meta',
      },
    ]
    state.rowsAffected = (call) => (call.sql.includes('SET "metadata"') ? 0 : 1)

    await expect(mod.backfillEncryptedAtRestValues()).resolves.toEqual({
      completed: true,
      scanned: 1,
      updated: 2,
      skipped: 1,
    })
    expect(mocks.decryptAtRestValue).toHaveBeenCalledWith('kenc1:old')
    expect(mocks.encryptAtRestValue).toHaveBeenCalledWith('plain')
    expect(mocks.encryptAtRestValue).toHaveBeenCalledWith('dec(kenc1:old)')
    expect(mocks.encryptAtRestValue).toHaveBeenCalledWith('meta')
    const updates = state.updateCalls.map((call) => ({
      sql: call.sql,
      args: call.args,
    }))
    expect(updates).toEqual([
      {
        sql: 'UPDATE "ideas" SET "summary" = ? WHERE "id" = ? AND "summary" = ?',
        args: ['enc(plain)', 'idea-1', 'plain'],
      },
      {
        sql: 'UPDATE "ideas" SET "tags" = ? WHERE "id" = ? AND "tags" = ?',
        args: ['enc(dec(kenc1:old))', 'idea-1', 'kenc1:old'],
      },
      {
        sql: 'UPDATE "ideas" SET "metadata" = ? WHERE "id" = ? AND "metadata" = ?',
        args: ['enc(meta)', 'idea-1', 'meta'],
      },
    ])
    const ideasSelect = state.selectCalls.find((call) => call.sql.includes('FROM "ideas"'))
    expect(ideasSelect?.sql).toContain('NOT LIKE \'kenc2:%\'')
    expect(ideasSelect?.args).toEqual([100])
    expect(state.insertCalls).toHaveLength(1)
    expect(state.insertCalls[0].sql).toContain('completed_at')
    expect(state.insertCalls[0].args).toEqual([
      'columns_v2',
      NOW.toISOString(),
      NOW.toISOString(),
    ])
  })

  it('skips tables and state rows with missing schema and handles empty tables', async () => {
    state.stateError = new Error('NO SUCH COLUMN: completed_at')
    state.tableErrors.ideas = new Error('no such table: ideas')
    state.tableErrors.goals = new Error('no such column: title')

    await expect(mod.backfillEncryptedAtRestValues()).resolves.toEqual({
      completed: true,
      scanned: 0,
      updated: 0,
      skipped: 0,
    })
    expect(state.insertCalls).toHaveLength(1)
    expect(state.insertCalls[0].args?.[1]).toBe(NOW.toISOString())
  })

  it('treats non-Error missing schema failures as missing schema', async () => {
    state.stateError = 'no such table: at_rest_backfill_state' as unknown as Error
    await expect(mod.backfillEncryptedAtRestValues()).resolves.toEqual({
      completed: true,
      scanned: 0,
      updated: 0,
      skipped: 0,
    })
  })

  it('propagates non-schema state and table errors', async () => {
    state.stateError = new Error('database is locked')
    await expect(mod.backfillEncryptedAtRestValues()).rejects.toThrow('database is locked')

    state.stateError = null
    state.tableErrors.ideas = new Error('disk I/O error')
    await expect(mod.backfillEncryptedAtRestValues()).rejects.toThrow('disk I/O error')
  })

  it('retries state table creation after a failure', async () => {
    state.createError = new Error('create failed')
    await expect(mod.backfillEncryptedAtRestValues()).rejects.toThrow('create failed')
    state.createError = null
    state.stateRows = [{ id: 'columns_v2', completed_at: '2026-02-01T00:00:00.000Z' }]
    await expect(mod.backfillEncryptedAtRestValues()).resolves.toMatchObject({ completed: true })
    expect(
      mocks.execute.mock.calls.filter(([query]) =>
        normalize(query).sql.includes('CREATE TABLE IF NOT EXISTS at_rest_backfill_state'),
      ),
    ).toHaveLength(2)
  })

  it('stops between tables when the time budget is exhausted', async () => {
    state.onExecute = (call) => {
      if (call.sql.includes('FROM "ideas"')) vi.advanceTimersByTime(600)
    }
    const result = await mod.backfillEncryptedAtRestValues({ budgetMs: 500 })
    expect(result).toEqual({ completed: false, scanned: 0, updated: 0, skipped: 0 })
    expect(
      state.selectCalls.filter((call) => call.sql.includes('FROM "ideas"')),
    ).toHaveLength(1)
    expect(state.selectCalls.some((call) => call.sql.includes('FROM "goals"'))).toBe(false)
    expect(state.insertCalls[0].args).toEqual([
      'columns_v2',
      new Date(NOW.getTime() + 600).toISOString(),
    ])
  })

  it('stops before processing rows when the time budget expires mid-table', async () => {
    state.tableRows.ideas = [{ id: 'idea-1', title: 'pending' }]
    state.onExecute = (call) => {
      if (call.sql.includes('FROM "ideas"')) vi.advanceTimersByTime(500)
    }
    const result = await mod.backfillEncryptedAtRestValues({ budgetMs: 1 })
    expect(result).toEqual({ completed: false, scanned: 0, updated: 0, skipped: 0 })
    expect(state.updateCalls).toHaveLength(0)
    expect(state.insertCalls[0].args).toEqual([
      'columns_v2',
      new Date(NOW.getTime() + 500).toISOString(),
    ])
  })

  it('marks work incomplete when a batch reaches the batch limit and clamps options', async () => {
    const clampedMax = await mod.backfillEncryptedAtRestValues({
      batchLimit: 9999,
      budgetMs: 30_000,
    })
    expect(clampedMax).toEqual({ completed: true, scanned: 0, updated: 0, skipped: 0 })
    const maxSelect = state.selectCalls.find((call) => call.sql.includes('FROM "ideas"'))!
    expect(maxSelect.args).toEqual([500])

    resetState()
    state.tableRows.ideas = [{ id: 'idea-1', title: 'pending' }]
    const result = await mod.backfillEncryptedAtRestValues({ batchLimit: 1 })
    expect(result).toMatchObject({ completed: false, scanned: 1, updated: 1 })
    const ideasSelect = state.selectCalls.find((call) => call.sql.includes('FROM "ideas"'))!
    expect(ideasSelect.args).toEqual([1])
    expect(state.insertCalls[0].sql).toContain('ON CONFLICT(id) DO UPDATE SET updated_at')

    resetState()
    const small = await mod.backfillEncryptedAtRestValues({ batchLimit: -3 })
    expect(small).toEqual({ completed: true, scanned: 0, updated: 0, skipped: 0 })
    const smallSelect = state.selectCalls.find((call) => call.sql.includes('FROM "ideas"'))!
    expect(smallSelect.args).toEqual([1])
  })
})
