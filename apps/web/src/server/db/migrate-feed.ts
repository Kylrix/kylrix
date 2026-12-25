import { db } from './client'

const globalForFeedSchema = globalThis as unknown as {
  __kylrixFeedSchemaReady?: Promise<void>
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

async function migrateFeedSchema(): Promise<void> {
  await db.$client.execute(`CREATE TABLE IF NOT EXISTS feed_items (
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
  )`)
  await db.$client.execute(
    'CREATE INDEX IF NOT EXISTS feed_items_user_published_idx ON feed_items(user_id, is_published, published_at)',
  )
  await db.$client.execute(
    'CREATE INDEX IF NOT EXISTS feed_items_published_idx ON feed_items(is_published, published_at)',
  )
  await db.$client.execute(
    'CREATE INDEX IF NOT EXISTS feed_items_source_idx ON feed_items(source_kind, source_id)',
  )
  await db.$client.execute(
    'CREATE UNIQUE INDEX IF NOT EXISTS feed_items_source_unique_idx ON feed_items(source_kind, source_id) WHERE source_kind IS NOT NULL AND source_id IS NOT NULL',
  )
  await db.$client.execute(`CREATE TABLE IF NOT EXISTS feed_item_objects (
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
  )`)
  await db.$client.execute(
    'CREATE INDEX IF NOT EXISTS feed_item_objects_item_idx ON feed_item_objects(feed_item_id, position)',
  )
  await db.$client.execute(
    'CREATE UNIQUE INDEX IF NOT EXISTS feed_item_objects_unique_idx ON feed_item_objects(feed_item_id, entity_kind, entity_id)',
  )
  await db.$client.execute(`CREATE TABLE IF NOT EXISTS article_chapters (
    id TEXT PRIMARY KEY,
    article_id TEXT NOT NULL,
    chapter_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    position INTEGER NOT NULL DEFAULT 0,
    label TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`)
  await db.$client.execute(
    'CREATE INDEX IF NOT EXISTS article_chapters_article_idx ON article_chapters(article_id, position)',
  )
  await db.$client.execute(
    'CREATE UNIQUE INDEX IF NOT EXISTS article_chapters_unique_idx ON article_chapters(article_id, chapter_id)',
  )
  await ensureColumn('ideas', 'is_article', 'INTEGER NOT NULL DEFAULT 0')
  await ensureColumn('goals', 'is_published', 'INTEGER NOT NULL DEFAULT 0')
  await ensureColumn('events', 'is_published', 'INTEGER NOT NULL DEFAULT 0')
  await ensureColumn('workflows', 'is_published', 'INTEGER NOT NULL DEFAULT 0')
  await ensureColumn('agents', 'is_published', 'INTEGER NOT NULL DEFAULT 0')
  await ensureColumn('agentic_sessions', 'is_published', 'INTEGER NOT NULL DEFAULT 0')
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
