import { db } from './client'

const globalForInboxSchema = globalThis as unknown as {
  __kylrixInboxSchemaReady?: Promise<void>
}

async function existingColumns(): Promise<Map<string, Set<string>>> {
  const info = await db.$client.execute(
    `SELECT m.name AS table_name, p.name AS column_name
     FROM sqlite_master AS m
     JOIN pragma_table_info(m.name) AS p
     WHERE m.type = 'table'`,
  )
  const columns = new Map<string, Set<string>>()
  for (const row of info.rows as unknown as Array<Record<string, unknown>>) {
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

const TABLES = [
  `CREATE TABLE IF NOT EXISTS conversations (
    id TEXT PRIMARY KEY,
    creator_id TEXT NOT NULL,
    type TEXT NOT NULL DEFAULT 'direct',
    name TEXT,
    title TEXT,
    last_message_id TEXT,
    last_message_at TEXT,
    last_message_text TEXT,
    last_message_sender_id TEXT,
    participant_count INTEGER DEFAULT 1,
    is_deleted INTEGER DEFAULT 0,
    is_workspace INTEGER DEFAULT 0,
    workspace_id TEXT,
    created_at TEXT,
    updated_at TEXT,
    inbox_type TEXT NOT NULL DEFAULT 'direct',
    dm_key TEXT,
    interaction_count INTEGER NOT NULL DEFAULT 0
  )`,
  `CREATE TABLE IF NOT EXISTS conversation_members (
    id TEXT PRIMARY KEY,
    conversation_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    role TEXT DEFAULT 'member',
    joined_at INTEGER,
    member_kind TEXT NOT NULL DEFAULT 'user',
    agent_id TEXT,
    last_read_at TEXT,
    is_pinned INTEGER NOT NULL DEFAULT 0,
    is_muted INTEGER NOT NULL DEFAULT 0
  )`,
  `CREATE TABLE IF NOT EXISTS messages (
    id TEXT PRIMARY KEY,
    conversation_id TEXT NOT NULL,
    sender_id TEXT NOT NULL,
    type TEXT NOT NULL DEFAULT 'text',
    content TEXT DEFAULT '',
    attachments TEXT,
    reply_to TEXT,
    read_by TEXT,
    is_pinned INTEGER DEFAULT 0,
    is_voice INTEGER DEFAULT 0,
    metadata TEXT,
    is_bookmark INTEGER DEFAULT 0,
    channel_id TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    sender_kind TEXT NOT NULL DEFAULT 'user',
    is_encrypted INTEGER NOT NULL DEFAULT 0,
    thread_count INTEGER NOT NULL DEFAULT 0
  )`,
  `CREATE TABLE IF NOT EXISTS inbox_channels (
    id TEXT PRIMARY KEY,
    conversation_id TEXT NOT NULL,
    name TEXT NOT NULL,
    slug TEXT NOT NULL,
    kind TEXT DEFAULT 'custom',
    created_by TEXT,
    position INTEGER DEFAULT 0,
    created_at TEXT,
    updated_at TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS threads (
    id TEXT PRIMARY KEY,
    creator_id TEXT NOT NULL,
    target_kind TEXT NOT NULL,
    target_id TEXT NOT NULL,
    title TEXT,
    is_locked INTEGER DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS thread_messages (
    id TEXT PRIMARY KEY,
    thread_id TEXT NOT NULL,
    sender_id TEXT NOT NULL,
    content TEXT NOT NULL,
    metadata TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    sender_kind TEXT NOT NULL DEFAULT 'user',
    is_encrypted INTEGER NOT NULL DEFAULT 0
  )`,
  `CREATE TABLE IF NOT EXISTS agents (
    id TEXT PRIMARY KEY,
    owner_id TEXT NOT NULL,
    parent_id TEXT,
    public_key TEXT NOT NULL,
    config TEXT NOT NULL,
    status TEXT DEFAULT 'idle',
    is_public INTEGER DEFAULT 0,
    is_guest INTEGER DEFAULT 0,
    created_at TEXT,
    updated_at TEXT,
    username TEXT,
    display_name TEXT,
    email TEXT,
    bio TEXT,
    avatar_url TEXT,
    agent_type TEXT,
    is_standalone INTEGER NOT NULL DEFAULT 0,
    owner_linked INTEGER NOT NULL DEFAULT 1,
    detached_at TEXT,
    last_seen_at TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS agent_memories (
    id TEXT PRIMARY KEY,
    agent_id TEXT NOT NULL,
    owner_id TEXT NOT NULL,
    key TEXT NOT NULL,
    content TEXT NOT NULL DEFAULT '',
    metadata TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS agent_contexts (
    id TEXT PRIMARY KEY,
    agent_id TEXT NOT NULL,
    owner_id TEXT NOT NULL,
    key TEXT NOT NULL,
    content TEXT NOT NULL DEFAULT '',
    metadata TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS agent_permissions (
    id TEXT PRIMARY KEY,
    agent_id TEXT NOT NULL,
    principal_id TEXT NOT NULL,
    principal_kind TEXT NOT NULL DEFAULT 'user',
    permission TEXT NOT NULL DEFAULT 'read',
    granted_by TEXT,
    created_at TEXT NOT NULL,
    revoked_at TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS agent_ownership_events (
    id TEXT PRIMARY KEY,
    agent_id TEXT NOT NULL,
    action TEXT NOT NULL DEFAULT 'detach',
    requested_by TEXT NOT NULL,
    requester_kind TEXT NOT NULL DEFAULT 'user',
    owner_consent_at TEXT,
    agent_consent_at TEXT,
    owner_consent_by TEXT,
    target_owner_id TEXT,
    status TEXT NOT NULL DEFAULT 'pending',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    resolved_at TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS agent_keychains (
    id TEXT PRIMARY KEY,
    agent_id TEXT NOT NULL,
    key_id TEXT NOT NULL,
    public_key TEXT NOT NULL,
    sealed_mek TEXT NOT NULL,
    algorithm TEXT NOT NULL DEFAULT 'X25519',
    mode TEXT NOT NULL DEFAULT 'managed',
    status TEXT NOT NULL DEFAULT 'active',
    created_at TEXT NOT NULL,
    rotated_at TEXT
  )`,
]

const INDEXES = [
  'CREATE INDEX IF NOT EXISTS conversations_last_message_idx ON conversations(last_message_at)',
  'CREATE INDEX IF NOT EXISTS conversations_rank_idx ON conversations(interaction_count, last_message_at)',
  'CREATE INDEX IF NOT EXISTS conversations_inbox_type_idx ON conversations(inbox_type)',
  'CREATE INDEX IF NOT EXISTS conversations_dm_key_idx ON conversations(dm_key)',
  'CREATE INDEX IF NOT EXISTS conversation_members_conversation_idx ON conversation_members(conversation_id)',
  'CREATE INDEX IF NOT EXISTS conversation_members_user_idx ON conversation_members(user_id)',
  'CREATE INDEX IF NOT EXISTS messages_conversation_created_idx ON messages(conversation_id, created_at)',
  'CREATE INDEX IF NOT EXISTS messages_conversation_channel_created_idx ON messages(conversation_id, channel_id, created_at)',
  'CREATE INDEX IF NOT EXISTS inbox_channels_conversation_idx ON inbox_channels(conversation_id)',
  'CREATE INDEX IF NOT EXISTS threads_target_idx ON threads(target_kind, target_id)',
  'CREATE INDEX IF NOT EXISTS idx_thread_messages_thread ON thread_messages(thread_id, created_at)',
  'CREATE INDEX IF NOT EXISTS agents_owner_idx ON agents(owner_id)',
  'CREATE INDEX IF NOT EXISTS agents_parent_idx ON agents(parent_id)',
  'CREATE INDEX IF NOT EXISTS agents_username_idx ON agents(username)',
  'CREATE INDEX IF NOT EXISTS agents_email_idx ON agents(email)',
  'CREATE INDEX IF NOT EXISTS agents_owner_linked_idx ON agents(owner_id, owner_linked)',
  'CREATE UNIQUE INDEX IF NOT EXISTS agent_memories_agent_key_idx ON agent_memories(agent_id, key)',
  'CREATE UNIQUE INDEX IF NOT EXISTS agent_contexts_agent_key_idx ON agent_contexts(agent_id, key)',
  'CREATE UNIQUE INDEX IF NOT EXISTS agent_permissions_principal_idx ON agent_permissions(agent_id, principal_id, principal_kind)',
  'CREATE INDEX IF NOT EXISTS agent_permissions_agent_idx ON agent_permissions(agent_id)',
  'CREATE INDEX IF NOT EXISTS agent_ownership_events_agent_idx ON agent_ownership_events(agent_id, status)',
  'CREATE INDEX IF NOT EXISTS agent_keychains_agent_idx ON agent_keychains(agent_id, status)',
]

async function applyInboxSchema(): Promise<void> {
  const columns = await existingColumns()
  const columnMigrations: Array<[string, string, string]> = [
    ['conversations', 'inbox_type', "TEXT NOT NULL DEFAULT 'direct'"],
    ['conversations', 'dm_key', 'TEXT'],
    ['conversations', 'interaction_count', 'INTEGER NOT NULL DEFAULT 0'],
    ['conversation_members', 'member_kind', "TEXT NOT NULL DEFAULT 'user'"],
    ['conversation_members', 'agent_id', 'TEXT'],
    ['conversation_members', 'last_read_at', 'TEXT'],
    ['conversation_members', 'is_pinned', 'INTEGER NOT NULL DEFAULT 0'],
    ['conversation_members', 'is_muted', 'INTEGER NOT NULL DEFAULT 0'],
    ['messages', 'channel_id', 'TEXT'],
    ['messages', 'sender_kind', "TEXT NOT NULL DEFAULT 'user'"],
    ['messages', 'is_encrypted', 'INTEGER NOT NULL DEFAULT 0'],
    ['messages', 'thread_count', 'INTEGER NOT NULL DEFAULT 0'],
    ['thread_messages', 'sender_kind', "TEXT NOT NULL DEFAULT 'user'"],
    ['thread_messages', 'is_encrypted', 'INTEGER NOT NULL DEFAULT 0'],
    ['agents', 'username', 'TEXT'],
    ['agents', 'display_name', 'TEXT'],
    ['agents', 'email', 'TEXT'],
    ['agents', 'bio', 'TEXT'],
    ['agents', 'avatar_url', 'TEXT'],
    ['agents', 'agent_type', 'TEXT'],
    ['agents', 'is_standalone', 'INTEGER NOT NULL DEFAULT 0'],
    ['agents', 'owner_linked', 'INTEGER NOT NULL DEFAULT 1'],
    ['agents', 'detached_at', 'TEXT'],
    ['agents', 'last_seen_at', 'TEXT'],
  ]
  columnMigrations.push(['agent_ownership_events', 'owner_consent_by', 'TEXT'])
  const statements = [...TABLES]
  for (const [table, column, definition] of columnMigrations) {
    const existing = columns.get(table)
    if (existing && !existing.has(column)) {
      statements.push(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`)
    }
  }
  statements.push(...INDEXES)
  await db.$client.batch(statements, 'write')
}

export function ensureInboxSchema(): Promise<void> {
  if (typeof window !== 'undefined') return Promise.resolve()
  if (!globalForInboxSchema.__kylrixInboxSchemaReady) {
    globalForInboxSchema.__kylrixInboxSchemaReady = applyInboxSchema().catch((error) => {
      globalForInboxSchema.__kylrixInboxSchemaReady = undefined
      throw error
    })
  }
  return globalForInboxSchema.__kylrixInboxSchemaReady
}
