import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  execute: vi.fn(),
}))

vi.mock('./client', () => ({
  db: { $client: { execute: mocks.execute } },
}))

const globals = globalThis as unknown as {
  window?: unknown
  __kylrixWorkspaceInviteSchemaReadyV3?: Promise<void>
  __kylrixGoalEncryptionSchemaReady?: Promise<void>
}

const columnRows = (names: Array<string | null | undefined>) =>
  names.map((name) => (name === undefined ? {} : { name }))

beforeEach(() => {
  vi.clearAllMocks()
  vi.resetModules()
  delete globals.window
  delete globals.__kylrixWorkspaceInviteSchemaReadyV3
  delete globals.__kylrixGoalEncryptionSchemaReady
})

afterEach(() => {
  delete globals.window
  delete globals.__kylrixWorkspaceInviteSchemaReadyV3
  delete globals.__kylrixGoalEncryptionSchemaReady
})

describe('ensureWorkspaceInviteSchema', () => {
  it('is a no-op in the browser', async () => {
    globals.window = {}
    const { ensureWorkspaceInviteSchema } = await import('./migrate-workspaces')
    await expect(ensureWorkspaceInviteSchema()).resolves.toBeUndefined()
    expect(mocks.execute).not.toHaveBeenCalled()
  })

  it('creates tables, adds missing columns, skips existing ones, and tolerates concurrent alters', async () => {
    const existing: Record<string, string[]> = {
      workspace_members: ['id', 'workspace_id'],
      workspaces: [
        'id',
        'invite_access_scope',
        'invite_expires_at',
        'key_scheme',
      ],
      workspace_scoped_invites: ['id', 'expires_at'],
    }
    let failedAlter = false
    mocks.execute.mockImplementation(async (statement: string) => {
      if (statement.startsWith('PRAGMA table_info(')) {
        const table = statement.slice('PRAGMA table_info('.length, -1)
        const names = existing[table] ?? []
        if (table === 'workspace_members' && names.length === 2) {
          return { rows: [...columnRows(names), {}, { name: null }] }
        }
        return { rows: columnRows(names) }
      }
      if (statement.startsWith('ALTER TABLE workspace_members ADD COLUMN access_scope')) {
        existing.workspace_members.push('access_scope')
      }
      if (statement.startsWith('ALTER TABLE workspaces ADD COLUMN invite_keychain_scope')) {
        if (!failedAlter) {
          failedAlter = true
          throw new Error('duplicate column')
        }
      }
      return { rows: [] }
    })

    const { ensureWorkspaceInviteSchema } = await import('./migrate-workspaces')
    const first = ensureWorkspaceInviteSchema()
    const second = ensureWorkspaceInviteSchema()
    expect(second).toBe(first)
    await expect(first).resolves.toBeUndefined()

    const statements = mocks.execute.mock.calls.map(([statement]) => statement as string)
    expect(
      statements.some((statement) =>
        statement.includes('CREATE TABLE IF NOT EXISTS workspace_members'),
      ),
    ).toBe(true)
    expect(statements).toContain(
      'ALTER TABLE workspace_members ADD COLUMN keychain_scope INTEGER NOT NULL DEFAULT 0',
    )
    expect(statements).toContain(
      "ALTER TABLE workspaces ADD COLUMN invite_keychain_scope INTEGER NOT NULL DEFAULT 0",
    )
    expect(statements).toContain(
      'CREATE UNIQUE INDEX IF NOT EXISTS idx_workspace_scoped_invites_code ON workspace_scoped_invites(code)',
    )
    expect(
      statements.some((statement) =>
        statement.includes('CREATE TABLE IF NOT EXISTS workspace_key_envelopes'),
      ),
    ).toBe(true)
    expect(statements.some((statement) => statement.includes('workspace_key_envelopes_workspace_user_idx'))).toBe(true)

    await ensureWorkspaceInviteSchema()
    expect(mocks.execute).toHaveBeenCalledTimes(statements.length)
  })

  it('adds every column when the tables are incomplete and retries after failure', async () => {
    const fail = true
    const added = new Set<string>()
    mocks.execute.mockImplementation(async (statement: string) => {
      if (statement.startsWith('PRAGMA table_info(')) {
        const table = statement.slice('PRAGMA table_info('.length, -1)
        return {
          rows: columnRows(
            [...added].filter((key) => key.startsWith(`${table}.`)).map((key) => key.split('.')[1]),
          ),
        }
      }
      if (statement.startsWith('ALTER TABLE ')) {
        const match = statement.match(/ALTER TABLE (\S+) ADD COLUMN (\S+)/)!
        if (fail && match[1] === 'workspace_members' && match[2] === 'keychain_scope') {
          throw new Error('locked')
        }
        added.add(`${match[1]}.${match[2]}`)
      }
      return { rows: [] }
    })

    const { ensureWorkspaceInviteSchema } = await import('./migrate-workspaces')
    await expect(ensureWorkspaceInviteSchema()).resolves.toBeUndefined()
    expect(added.has('workspace_members.access_scope')).toBe(true)
    expect([...added].some((key) => key.startsWith('workspaces.'))).toBe(true)
    expect(added.has('workspace_scoped_invites.expires_at')).toBe(true)

    mocks.execute.mockRejectedValueOnce(new Error('db down'))
    delete globals.__kylrixWorkspaceInviteSchemaReadyV3
    await expect(ensureWorkspaceInviteSchema()).rejects.toThrow('db down')
    expect(globals.__kylrixWorkspaceInviteSchemaReadyV3).toBeUndefined()
  })
})

describe('ensureGoalEncryptionSchema', () => {
  it('is a no-op in the browser', async () => {
    globals.window = {}
    const { ensureGoalEncryptionSchema } = await import('./migrate-workspaces')
    await expect(ensureGoalEncryptionSchema()).resolves.toBeUndefined()
    expect(mocks.execute).not.toHaveBeenCalled()
  })

  it('adds the column when missing and skips it when present', async () => {
    let columns = ['id']
    mocks.execute.mockImplementation(async (statement: string) => {
      if (statement.startsWith('PRAGMA table_info(goals)')) {
        return { rows: columnRows(columns) }
      }
      if (statement.startsWith('ALTER TABLE goals ADD COLUMN is_encrypted')) {
        columns = [...columns, 'is_encrypted']
      }
      return { rows: [] }
    })
    const { ensureGoalEncryptionSchema } = await import('./migrate-workspaces')
    await expect(ensureGoalEncryptionSchema()).resolves.toBeUndefined()
    expect(mocks.execute).toHaveBeenCalledWith(
      'ALTER TABLE goals ADD COLUMN is_encrypted INTEGER DEFAULT 0',
    )
    await ensureGoalEncryptionSchema()
    expect(mocks.execute).toHaveBeenCalledTimes(2)
    delete globals.__kylrixGoalEncryptionSchemaReady
    await ensureGoalEncryptionSchema()
    expect(mocks.execute).toHaveBeenCalledTimes(3)
    expect(
      mocks.execute.mock.calls.filter(([statement]) =>
        String(statement).startsWith('ALTER TABLE goals'),
      ),
    ).toHaveLength(1)
  })

  it('tolerates concurrent goal alter failures and resets cached promise on error', async () => {
    let calls = 0
    mocks.execute.mockImplementation(async (statement: string) => {
      if (statement.startsWith('PRAGMA table_info(goals)')) return { rows: [] }
      calls += 1
      if (calls === 1) throw new Error('duplicate column')
      throw new Error('fatal')
    })
    const { ensureGoalEncryptionSchema } = await import('./migrate-workspaces')
    await expect(ensureGoalEncryptionSchema()).resolves.toBeUndefined()
    expect(globals.__kylrixGoalEncryptionSchemaReady).toBeDefined()

    delete globals.__kylrixGoalEncryptionSchemaReady
    mocks.execute.mockRejectedValueOnce(new Error('fatal'))
    await expect(ensureGoalEncryptionSchema()).rejects.toThrow('fatal')
    expect(globals.__kylrixGoalEncryptionSchemaReady).toBeUndefined()
  })
})
