import { db } from './client'

const globalForWorkspaceSchema = globalThis as unknown as {
  __kylrixWorkspaceInviteSchemaReadyV3?: Promise<void>
}

const MEMBER_COLUMN_MIGRATIONS: Record<string, string> = {
  access_scope: "TEXT NOT NULL DEFAULT 'write'",
  keychain_scope: 'INTEGER NOT NULL DEFAULT 1',
}

async function columnNames(table: string): Promise<Set<string>> {
  const info = await db.$client.execute(`PRAGMA table_info(${table})`)
  return new Set(
    (info.rows as unknown as Array<Record<string, unknown>>).map((row) => String(row.name ?? '')),
  )
}

async function ensureColumn(table: string, column: string, definition: string): Promise<void> {
  const existing = await columnNames(table)
  if (existing.has(column)) return
  try {
    await db.$client.execute(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`)
  } catch {
    /* column may have been added concurrently */
  }
}

async function migrateWorkspaceSchema(): Promise<void> {
  if (typeof window !== 'undefined') return
  await db.$client.execute(`CREATE TABLE IF NOT EXISTS workspace_members (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
    role TEXT NOT NULL DEFAULT 'member',
    access_scope TEXT NOT NULL DEFAULT 'write',
    keychain_scope INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL
  )`)
  for (const [column, definition] of Object.entries(MEMBER_COLUMN_MIGRATIONS)) {
    await ensureColumn('workspace_members', column, definition)
  }
  await ensureColumn('workspaces', 'invite_access_scope', "TEXT NOT NULL DEFAULT 'read'")
  await ensureColumn('workspaces', 'invite_keychain_scope', 'INTEGER NOT NULL DEFAULT 0')
  await ensureColumn('workspaces', 'invite_expires_at', 'TEXT')
  await db.$client.execute(`CREATE TABLE IF NOT EXISTS workspace_scoped_invites (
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
  await ensureColumn('workspace_scoped_invites', 'expires_at', 'TEXT')
  await db.$client.execute(
    'CREATE UNIQUE INDEX IF NOT EXISTS idx_workspace_scoped_invites_code ON workspace_scoped_invites(code)',
  )
  await db.$client.execute(
    'CREATE INDEX IF NOT EXISTS idx_workspace_scoped_invites_workspace ON workspace_scoped_invites(workspace_id)',
  )
  await db.$client.execute(`CREATE TABLE IF NOT EXISTS workspace_invite_uses (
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
  )`)
  await db.$client.execute(
    'CREATE UNIQUE INDEX IF NOT EXISTS idx_workspace_invite_uses_identity ON workspace_invite_uses(invite_code, visitor_key)',
  )
  await db.$client.execute(
    'CREATE INDEX IF NOT EXISTS idx_workspace_invite_uses_workspace ON workspace_invite_uses(workspace_id)',
  )
  await db.$client.execute(
    'CREATE INDEX IF NOT EXISTS idx_workspace_invite_uses_code ON workspace_invite_uses(invite_code)',
  )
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

async function migrateGoalSchema(): Promise<void> {
  if (typeof window !== 'undefined') return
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
