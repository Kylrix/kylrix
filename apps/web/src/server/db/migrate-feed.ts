import { db } from './client'

const globalForFeedSchema = globalThis as unknown as {
  __kylrixFeedSchemaReady?: Promise<void>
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
  `CREATE TABLE IF NOT EXISTS feed_items (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    actor_kind TEXT NOT NULL DEFAULT 'user',
    actor_id TEXT,
    actor_name TEXT,
    actor_handle TEXT,
    actor_avatar_url TEXT,
    title TEXT NOT NULL DEFAULT '',
    body TEXT NOT NULL DEFAULT '',
    summary TEXT,
    category TEXT NOT NULL DEFAULT 'update',
    source_kind TEXT,
    source_id TEXT,
    href TEXT,
    cover_color TEXT,
    format TEXT NOT NULL DEFAULT 'markdown',
    metadata TEXT,
    status TEXT NOT NULL DEFAULT 'published',
    is_published INTEGER NOT NULL DEFAULT 1,
    is_pinned INTEGER NOT NULL DEFAULT 0,
    is_featured INTEGER NOT NULL DEFAULT 0,
    is_deleted INTEGER NOT NULL DEFAULT 0,
    published_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS feed_item_objects (
    id TEXT PRIMARY KEY,
    feed_item_id TEXT NOT NULL,
    entity_kind TEXT NOT NULL,
    entity_id TEXT NOT NULL,
    title TEXT NOT NULL DEFAULT '',
    summary TEXT,
    href TEXT,
    image_url TEXT,
    position INTEGER NOT NULL DEFAULT 0,
    metadata TEXT,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS article_chapters (
    id TEXT PRIMARY KEY,
    article_id TEXT NOT NULL,
    chapter_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    position INTEGER NOT NULL DEFAULT 0,
    label TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS feed_likes (
    id TEXT PRIMARY KEY,
    feed_item_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS feed_comments (
    id TEXT PRIMARY KEY,
    feed_item_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    body TEXT NOT NULL DEFAULT '',
    is_deleted INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS feed_reposts (
    id TEXT PRIMARY KEY,
    feed_item_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    repost_item_id TEXT,
    created_at TEXT NOT NULL
  )`,
]

const COLUMN_MIGRATIONS: Array<[string, string, string]> = [
  ['ideas', 'is_article', 'INTEGER NOT NULL DEFAULT 0'],
  ['goals', 'is_published', 'INTEGER NOT NULL DEFAULT 0'],
  ['events', 'is_published', 'INTEGER NOT NULL DEFAULT 0'],
  ['workflows', 'is_published', 'INTEGER NOT NULL DEFAULT 0'],
  ['agents', 'is_published', 'INTEGER NOT NULL DEFAULT 0'],
  ['agentic_sessions', 'is_published', 'INTEGER NOT NULL DEFAULT 0'],
]

const INDEXES = [
  'CREATE INDEX IF NOT EXISTS feed_items_user_published_idx ON feed_items(user_id, is_published, published_at)',
  'CREATE INDEX IF NOT EXISTS feed_items_published_idx ON feed_items(is_published, published_at)',
  'CREATE INDEX IF NOT EXISTS feed_items_source_idx ON feed_items(source_kind, source_id)',
  'CREATE UNIQUE INDEX IF NOT EXISTS feed_items_source_unique_idx ON feed_items(source_kind, source_id) WHERE source_kind IS NOT NULL AND source_id IS NOT NULL',
  'CREATE INDEX IF NOT EXISTS feed_item_objects_item_idx ON feed_item_objects(feed_item_id, position)',
  'CREATE UNIQUE INDEX IF NOT EXISTS feed_item_objects_unique_idx ON feed_item_objects(feed_item_id, entity_kind, entity_id)',
  'CREATE INDEX IF NOT EXISTS article_chapters_article_idx ON article_chapters(article_id, position)',
  'CREATE UNIQUE INDEX IF NOT EXISTS article_chapters_unique_idx ON article_chapters(article_id, chapter_id)',
  'CREATE UNIQUE INDEX IF NOT EXISTS feed_likes_unique_idx ON feed_likes(feed_item_id, user_id)',
  'CREATE INDEX IF NOT EXISTS feed_likes_user_idx ON feed_likes(user_id)',
  'CREATE INDEX IF NOT EXISTS feed_comments_item_idx ON feed_comments(feed_item_id, created_at)',
  'CREATE UNIQUE INDEX IF NOT EXISTS feed_reposts_unique_idx ON feed_reposts(feed_item_id, user_id)',
  'CREATE INDEX IF NOT EXISTS feed_reposts_user_idx ON feed_reposts(user_id)',
]

async function migrateFeedSchema(): Promise<void> {
  const columns = await existingColumns()
  const statements = [...TABLES]
  for (const [table, column, definition] of COLUMN_MIGRATIONS) {
    const existing = columns.get(table)
    if (existing && !existing.has(column)) {
      statements.push(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`)
    }
  }
  statements.push(...INDEXES)
  await db.$client.batch(statements, 'write')
}

export function ensureFeedSchema(): Promise<void> {
  if (typeof window !== 'undefined') return Promise.resolve()
  if (!globalForFeedSchema.__kylrixFeedSchemaReady) {
    globalForFeedSchema.__kylrixFeedSchemaReady = migrateFeedSchema().catch((error) => {
      globalForFeedSchema.__kylrixFeedSchemaReady = undefined
      throw error
    })
  }
  return globalForFeedSchema.__kylrixFeedSchemaReady
}
