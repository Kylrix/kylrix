import { db } from './client'

const globalForWorkspaceSchema = globalThis as unknown as {
  __kylrixWorkspaceInviteSchemaReadyV3?: Promise<void>
}

const MEMBER_COLUMN_MIGRATIONS: Record<string, string> = {
  access_scope: "TEXT NOT NULL DEFAULT 'write'",
  keychain_scope: 'INTEGER NOT NULL DEFAULT 0',
}

const WORKSPACE_COLUMN_MIGRATIONS: Record<string, string> = {
  invite_access_scope: "TEXT NOT NULL DEFAULT 'read'",
  invite_keychain_scope: 'INTEGER NOT NULL DEFAULT 0',
  invite_expires_at: 'TEXT',
  key_scheme: "TEXT NOT NULL DEFAULT 'pending'",
}

const INVITE_COLUMN_MIGRATIONS: Record<string, string> = {
  expires_at: 'TEXT',
}

async function existingColumns(): Promise<Map<string, Set<string>>> {
  const info = await db.$client.execute(
    `SELECT m.name AS table_name, p.name AS column_name
     FROM sqlite_master AS m
     JOIN pragma_table_info(m.name) AS p
     WHERE m.type = 'table'`,
  )
  const rows = info.rows as unknown as Array<Record<string, unknown>>
  const columns = new Map<string, Set<string>>()
  if (rows.length === 0) {
    const tables = ['workspace_members', 'workspaces', 'workspace_scoped_invites'] as const
    const entries = await Promise.all(
      tables.map(async (table) => [table, await columnNames(table)] as const),
    )
    return new Map(entries)
  }
  for (const row of rows) {
    const table = String(row.table_name ?? '')
    const column = String(row.column_name ?? '')
    if (!table || !column) continue
    let set = columns.get(table)
    if (!set) {
      set = new Set()
      columns.set(table, set)
    }
    set.add(column)
  }
  return columns
}

async function applyStatements(statements: string[]): Promise<void> {
  if (statements.length === 0) return
  const client = db.$client as unknown as {
    batch?: (statements: string[], mode?: 'write' | 'read') => Promise<unknown>
  }
  if (typeof client.batch === 'function') {
    try {
      await client.batch(statements, 'write')
      return
    } catch {
      /* fall back to statement-by-statement to tolerate concurrent alters */
    }
  }
  for (const statement of statements) {
    try {
      await db.$client.execute(statement)
    } catch (error) {
      // Concurrent workers may add the same column between introspection and DDL.
      if (statement.startsWith('ALTER TABLE ')) continue
      throw error
    }
  }
}

async function migrateWorkspaceSchema(): Promise<void> {
  const columns = await existingColumns()
  const statements: string[] = [
    `CREATE TABLE IF NOT EXISTS workspace_members (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
    role TEXT NOT NULL DEFAULT 'member',
    access_scope TEXT NOT NULL DEFAULT 'write',
    keychain_scope INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  )`,
  ]
  const memberColumns = columns.get('workspace_members')
  if (memberColumns) {
    for (const [column, definition] of Object.entries(MEMBER_COLUMN_MIGRATIONS)) {
      if (!memberColumns.has(column)) {
        statements.push(`ALTER TABLE workspace_members ADD COLUMN ${column} ${definition}`)
      }
    }
  }
  const workspaceColumns = columns.get('workspaces')
  if (workspaceColumns) {
    for (const [column, definition] of Object.entries(WORKSPACE_COLUMN_MIGRATIONS)) {
      if (!workspaceColumns.has(column)) {
        statements.push(`ALTER TABLE workspaces ADD COLUMN ${column} ${definition}`)
      }
    }
  }
  statements.push(`CREATE TABLE IF NOT EXISTS workspace_scoped_invites (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    code TEXT NOT NULL,
    label TEXT,
    access_scope TEXT NOT NULL DEFAULT 'read',
    keychain_scope INTEGER NOT NULL DEFAULT 0,
    created_by TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
    revoked_at TEXT,
    expires_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`)
  const inviteColumns = columns.get('workspace_scoped_invites')
  if (inviteColumns) {
    for (const [column, definition] of Object.entries(INVITE_COLUMN_MIGRATIONS)) {
      if (!inviteColumns.has(column)) {
        statements.push(
          `ALTER TABLE workspace_scoped_invites ADD COLUMN ${column} ${definition}`,
        )
      }
    }
  }
  statements.push(
    'CREATE UNIQUE INDEX IF NOT EXISTS idx_workspace_scoped_invites_code ON workspace_scoped_invites(code)',
    'CREATE INDEX IF NOT EXISTS idx_workspace_scoped_invites_workspace ON workspace_scoped_invites(workspace_id)',
    `CREATE TABLE IF NOT EXISTS workspace_invite_uses (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    invite_id TEXT,
    invite_code TEXT NOT NULL,
    user_id TEXT REFERENCES user(id) ON DELETE SET NULL,
    visitor_key TEXT NOT NULL,
    first_viewed_at TEXT NOT NULL,
    last_viewed_at TEXT NOT NULL,
    joined_at TEXT,
    view_count INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
    'CREATE UNIQUE INDEX IF NOT EXISTS idx_workspace_invite_uses_identity ON workspace_invite_uses(invite_code, visitor_key)',
    'CREATE INDEX IF NOT EXISTS idx_workspace_invite_uses_workspace ON workspace_invite_uses(workspace_id)',
    'CREATE INDEX IF NOT EXISTS idx_workspace_invite_uses_code ON workspace_invite_uses(invite_code)',
    `CREATE TABLE IF NOT EXISTS user_identity_keys (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
    key_id TEXT NOT NULL,
    public_key TEXT NOT NULL,
    algorithm TEXT NOT NULL DEFAULT 'X25519',
    status TEXT NOT NULL DEFAULT 'active',
    created_at TEXT NOT NULL,
    revoked_at TEXT
  )`,
    'CREATE UNIQUE INDEX IF NOT EXISTS user_identity_keys_user_key_idx ON user_identity_keys(user_id, key_id)',
    'CREATE INDEX IF NOT EXISTS user_identity_keys_user_status_idx ON user_identity_keys(user_id, status)',
    `CREATE TABLE IF NOT EXISTS workspace_keys (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    epoch INTEGER NOT NULL,
    status TEXT NOT NULL DEFAULT 'active',
    created_at TEXT NOT NULL,
    rotated_at TEXT
  )`,
    'CREATE UNIQUE INDEX IF NOT EXISTS workspace_keys_workspace_epoch_idx ON workspace_keys(workspace_id, epoch)',
    'CREATE INDEX IF NOT EXISTS workspace_keys_workspace_status_idx ON workspace_keys(workspace_id, status)',
    `CREATE TABLE IF NOT EXISTS workspace_key_envelopes (
    id TEXT PRIMARY KEY,
    workspace_key_id TEXT NOT NULL REFERENCES workspace_keys(id) ON DELETE CASCADE,
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    recipient_user_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
    recipient_key_id TEXT NOT NULL,
    wrapped_wdek TEXT NOT NULL,
    created_at TEXT NOT NULL,
    revoked_at TEXT
  )`,
    'CREATE UNIQUE INDEX IF NOT EXISTS workspace_key_envelopes_recipient_idx ON workspace_key_envelopes(workspace_key_id, recipient_user_id, recipient_key_id)',
    'CREATE INDEX IF NOT EXISTS workspace_key_envelopes_workspace_user_idx ON workspace_key_envelopes(workspace_id, recipient_user_id)',
  )
  await applyStatements(statements)
}

export function ensureWorkspaceInviteSchema(): Promise<void> {
  if (typeof window !== 'undefined') return Promise.resolve()
  if (!globalForWorkspaceSchema.__kylrixWorkspaceInviteSchemaReadyV3) {
    globalForWorkspaceSchema.__kylrixWorkspaceInviteSchemaReadyV3 = migrateWorkspaceSchema().catch(
      (error) => {
        globalForWorkspaceSchema.__kylrixWorkspaceInviteSchemaReadyV3 = undefined
        throw error
      },
    )
  }
  return globalForWorkspaceSchema.__kylrixWorkspaceInviteSchemaReadyV3
}

const globalForGoalSchema = globalThis as unknown as {
  __kylrixGoalEncryptionSchemaReady?: Promise<void>
}

async function columnNames(table: string): Promise<Set<string>> {
  const info = await db.$client.execute(`PRAGMA table_info(${table})`)
  return new Set(
    (info.rows as unknown as Array<Record<string, unknown>>).map((row) => String(row.name ?? '')),
  )
}

async function migrateGoalSchema(): Promise<void> {
  const existing = await columnNames('goals')
  if (!existing.has('is_encrypted')) {
    try {
      await db.$client.execute('ALTER TABLE goals ADD COLUMN is_encrypted INTEGER DEFAULT 0')
    } catch {
      /* column may have been added concurrently */
    }
  }
}

export function ensureGoalEncryptionSchema(): Promise<void> {
  if (typeof window !== 'undefined') return Promise.resolve()
  if (!globalForGoalSchema.__kylrixGoalEncryptionSchemaReady) {
    globalForGoalSchema.__kylrixGoalEncryptionSchemaReady = migrateGoalSchema().catch((error) => {
      globalForGoalSchema.__kylrixGoalEncryptionSchemaReady = undefined
      throw error
    })
  }
  return globalForGoalSchema.__kylrixGoalEncryptionSchemaReady
}
