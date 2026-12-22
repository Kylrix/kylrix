import { db } from './client'

const globalForWorkspaceSchema = globalThis as unknown as {
  __kylrixWorkspaceInviteSchemaReadyV3?: Promise<void>
}

const MEMBER_COLUMN_MIGRATIONS: Record<string, string> = {
  access_scope: "TEXT NOT NULL DEFAULT 'write'",
  keychain_scope: 'INTEGER NOT NULL DEFAULT 0',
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
    keychain_scope INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  )`)
  for (const [column, definition] of Object.entries(MEMBER_COLUMN_MIGRATIONS)) {
    await ensureColumn('workspace_members', column, definition)
  }
  await ensureColumn('workspaces', 'invite_access_scope', "TEXT NOT NULL DEFAULT 'read'")
  await ensureColumn('workspaces', 'invite_keychain_scope', 'INTEGER NOT NULL DEFAULT 0')
  await ensureColumn('workspaces', 'invite_expires_at', 'TEXT')
  await ensureColumn('workspaces', 'key_scheme', "TEXT NOT NULL DEFAULT 'legacy'")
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
  await db.$client.execute(`CREATE TABLE IF NOT EXISTS user_identity_keys (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
    key_id TEXT NOT NULL,
    public_key TEXT NOT NULL,
    algorithm TEXT NOT NULL DEFAULT 'ECDH-P256',
    status TEXT NOT NULL DEFAULT 'active',
    created_at TEXT NOT NULL,
    revoked_at TEXT
  )`)
  await db.$client.execute(
    'CREATE UNIQUE INDEX IF NOT EXISTS user_identity_keys_user_key_idx ON user_identity_keys(user_id, key_id)',
  )
  await db.$client.execute(
    'CREATE INDEX IF NOT EXISTS user_identity_keys_user_status_idx ON user_identity_keys(user_id, status)',
  )
  await db.$client.execute(`CREATE TABLE IF NOT EXISTS workspace_keys (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    epoch INTEGER NOT NULL,
    status TEXT NOT NULL DEFAULT 'active',
    created_at TEXT NOT NULL,
    rotated_at TEXT
  )`)
  await db.$client.execute(
    'CREATE UNIQUE INDEX IF NOT EXISTS workspace_keys_workspace_epoch_idx ON workspace_keys(workspace_id, epoch)',
  )
  await db.$client.execute(
    'CREATE INDEX IF NOT EXISTS workspace_keys_workspace_status_idx ON workspace_keys(workspace_id, status)',
  )
  await db.$client.execute(`CREATE TABLE IF NOT EXISTS workspace_key_envelopes (
    id TEXT PRIMARY KEY,
    workspace_key_id TEXT NOT NULL REFERENCES workspace_keys(id) ON DELETE CASCADE,
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    recipient_user_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
    recipient_key_id TEXT NOT NULL,
    wrapped_wdek TEXT NOT NULL,
    created_at TEXT NOT NULL,
    revoked_at TEXT
  )`)
  await db.$client.execute(
    'CREATE UNIQUE INDEX IF NOT EXISTS workspace_key_envelopes_recipient_idx ON workspace_key_envelopes(workspace_key_id, recipient_user_id, recipient_key_id)',
  )
  await db.$client.execute(
    'CREATE INDEX IF NOT EXISTS workspace_key_envelopes_workspace_user_idx ON workspace_key_envelopes(workspace_id, recipient_user_id)',
  )
  // Legacy workspaces have no WDEK and cannot grant keychain access safely.
  await db.$client.execute(
    `UPDATE workspace_members SET keychain_scope = 0 WHERE role != 'owner' AND keychain_scope = 1 AND workspace_id IN (SELECT id FROM workspaces WHERE key_scheme != 'wdek_v1')`,
  )
  await db.$client.execute(
    `UPDATE workspace_scoped_invites SET keychain_scope = 0 WHERE keychain_scope = 1 AND workspace_id IN (SELECT id FROM workspaces WHERE key_scheme != 'wdek_v1')`,
  )
  await db.$client.execute(
    `UPDATE workspaces SET invite_keychain_scope = 0 WHERE invite_keychain_scope = 1 AND key_scheme != 'wdek_v1'`,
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
