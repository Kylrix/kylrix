import { db } from './client'

const globalForWorkspaceSchema = globalThis as unknown as {
  __kylrixWorkspaceInviteSchemaReadyV2?: Promise<void>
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
  await db.$client.execute(`CREATE TABLE IF NOT EXISTS workspace_scoped_invites (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    code TEXT NOT NULL,
    label TEXT,
    access_scope TEXT NOT NULL DEFAULT 'read',
    keychain_scope INTEGER NOT NULL DEFAULT 0,
    created_by TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
    revoked_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`)
  await db.$client.execute(
    'CREATE UNIQUE INDEX IF NOT EXISTS idx_workspace_scoped_invites_code ON workspace_scoped_invites(code)',
  )
  await db.$client.execute(
    'CREATE INDEX IF NOT EXISTS idx_workspace_scoped_invites_workspace ON workspace_scoped_invites(workspace_id)',
  )
}

export function ensureWorkspaceInviteSchema(): Promise<void> {
  if (typeof window !== 'undefined') return Promise.resolve()
  if (!globalForWorkspaceSchema.__kylrixWorkspaceInviteSchemaReadyV2) {
    globalForWorkspaceSchema.__kylrixWorkspaceInviteSchemaReadyV2 = migrateWorkspaceSchema().catch(
      (error) => {
        globalForWorkspaceSchema.__kylrixWorkspaceInviteSchemaReadyV2 = undefined
        throw error
      },
    )
  }
  return globalForWorkspaceSchema.__kylrixWorkspaceInviteSchemaReadyV2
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
