import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  all: vi.fn(),
  run: vi.fn(),
  raw: vi.fn((statement: string) => ({ raw: statement })),
}))

vi.mock('drizzle-orm', () => {
  const sqlFn = vi.fn((strings: TemplateStringsArray, ...values: unknown[]) => ({
    query: strings.join('?'),
    values,
  })) as unknown as Record<string | symbol, unknown> & ((...args: unknown[]) => unknown)
  sqlFn.raw = mocks.raw
  return { sql: sqlFn }
})
vi.mock('./client', () => ({
  db: { all: mocks.all, run: mocks.run },
}))

const globals = globalThis as unknown as {
  window?: unknown
  __kylrixTrashSchemaReady?: Promise<void>
}

const tables: Record<string, string[]> = {
  ideas: ['deleted_at'],
  goals: ['deleted_at'],
  events: ['deleted_at'],
  forms: ['deleted_at'],
  vault_items: ['deleted_at'],
  totp_secrets: ['is_trashed', 'deleted_at'],
  workflows: ['is_trash', 'deleted_at'],
  agentic_sessions: ['is_trash', 'deleted_at'],
}

function appliedRows() {
  const rows: Array<{ name: string; sql: string | null }> = Object.entries(tables).map(
    ([name, columns]) => ({
      name,
      sql: `CREATE TABLE ${name} (${columns.join(', ')})`,
    }),
  )
  for (const index of [
    'idx_ideas_deleted_at',
    'idx_goals_deleted_at',
    'idx_events_deleted_at',
    'idx_forms_deleted_at',
    'idx_vault_items_deleted_at',
    'idx_totp_secrets_deleted_at',
    'idx_workflows_deleted_at',
    'idx_agentic_sessions_deleted_at',
  ]) {
    rows.push({ name: index, sql: null })
  }
  return rows
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.resetModules()
  delete globals.window
  delete globals.__kylrixTrashSchemaReady
  mocks.all.mockReset()
  mocks.run.mockReset()
  mocks.all.mockResolvedValue([])
  mocks.run.mockResolvedValue(undefined)
  vi.spyOn(console, 'warn').mockImplementation(() => undefined)
})

afterEach(() => {
  vi.restoreAllMocks()
  delete globals.window
  delete globals.__kylrixTrashSchemaReady
})

async function load() {
  return import('./migrate-trash')
}

describe('ensureTrashSchema', () => {
  it('is a no-op in the browser', async () => {
    globals.window = {}
    const { ensureTrashSchema } = await load()
    await expect(ensureTrashSchema()).resolves.toBeUndefined()
    expect(mocks.all).not.toHaveBeenCalled()
    expect(mocks.run).not.toHaveBeenCalled()
  })

  it('skips all DDL when every trash column and index already exists', async () => {
    mocks.all.mockResolvedValue(appliedRows())
    const { ensureTrashSchema } = await load()
    await expect(ensureTrashSchema()).resolves.toBeUndefined()
    expect(mocks.all).toHaveBeenCalledTimes(1)
    expect(mocks.run).not.toHaveBeenCalled()
  })

  it('applies columns, indexes, and backfills when schema is incomplete', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const { ensureTrashSchema } = await load()
    await ensureTrashSchema()

    expect(mocks.run).toHaveBeenCalledTimes(11 + 8 + 8)
    const executed = mocks.run.mock.calls.map(([statement]) => (statement as { raw: string }).raw)
    expect(executed[0]).toBe('ALTER TABLE ideas ADD COLUMN deleted_at TEXT')
    expect(executed).toContain(
      'CREATE INDEX IF NOT EXISTS idx_agentic_sessions_deleted_at ON agentic_sessions (deleted_at)',
    )
    expect(executed).toContain(
      'UPDATE goals SET deleted_at = updated_at WHERE is_trashed = 1 AND deleted_at IS NULL',
    )
  })

  it('treats sqlite_master failures as incomplete and tolerates duplicate columns', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    mocks.all.mockRejectedValue(new Error('sqlite_master unavailable'))
    let calls = 0
    mocks.run.mockImplementation(async (statement: { raw: string }) => {
      if (!statement.raw.startsWith('ALTER')) return
      calls += 1
      if (calls === 1) throw new Error('duplicate column name: deleted_at')
      if (calls === 2) throw new Error('column already exists')
      if (calls === 3) throw new Error('locked')
      if (calls === 4) throw 'plain failure'
    })
    const { ensureTrashSchema } = await load()
    await ensureTrashSchema()
    expect(mocks.run).toHaveBeenCalledTimes(27)
    const warn = console.warn as unknown as ReturnType<typeof vi.fn>
    expect(warn).toHaveBeenCalledTimes(2)
    expect(warn).toHaveBeenCalledWith('trash_schema.column_failed', {
      statement: 'ALTER TABLE events ADD COLUMN deleted_at TEXT',
      message: 'locked',
    })
    expect(warn).toHaveBeenCalledWith('trash_schema.column_failed', {
      statement: 'ALTER TABLE forms ADD COLUMN deleted_at TEXT',
      message: '',
    })
  })

  it('warns on failed index and backfill statements', async () => {
    mocks.run.mockImplementation(async (statement: { raw: string }) => {
      if (statement.raw.startsWith('CREATE INDEX') && statement.raw.includes('idx_ideas')) {
        throw new Error('index failed')
      }
      if (statement.raw.startsWith('UPDATE ideas')) throw 'backfill string'
    })
    const { ensureTrashSchema } = await load()
    await ensureTrashSchema()
    const warn = console.warn as unknown as ReturnType<typeof vi.fn>
    expect(warn).toHaveBeenCalledWith('trash_schema.statement_failed', {
      statement: 'CREATE INDEX IF NOT EXISTS idx_ideas_deleted_at ON ideas (deleted_at)',
      message: 'index failed',
    })
    expect(warn).toHaveBeenCalledWith('trash_schema.statement_failed', {
      statement: 'UPDATE ideas SET deleted_at = updated_at WHERE is_trashed = 1 AND deleted_at IS NULL',
      message: 'backfill string',
    })
  })

  it('shares an in-flight promise and retries after unexpected failures', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    warn.mockImplementationOnce(() => {
      throw new Error('warn exploded')
    })
    mocks.run.mockImplementation(async (statement: { raw: string }) => {
      if (statement.raw.startsWith('UPDATE ideas')) throw new Error('backfill failed')
    })
    const { ensureTrashSchema } = await load()
    const first = ensureTrashSchema()
    const second = ensureTrashSchema()
    expect(second).toBe(first)
    await expect(first).rejects.toThrow('warn exploded')
    expect(globals.__kylrixTrashSchemaReady).toBeUndefined()

    await expect(ensureTrashSchema()).resolves.toBeUndefined()
    expect(mocks.run).toHaveBeenCalledTimes(47)
    await ensureTrashSchema()
    expect(mocks.run).toHaveBeenCalledTimes(47)
  })
})
