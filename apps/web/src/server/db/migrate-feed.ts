import { db } from './client'

const FEED_SCHEMA_VERSION = 2

const globalForFeedSchema = globalThis as unknown as {
  __kylrixFeedSchemaReady?: Promise<void>
  __kylrixFeedSchemaVersion?: number
}

type TableDef = {
  name: string
  ddl: string
  columns: string[]
  resetOnMismatch?: boolean
}

const FEED_ITEM_COLUMNS: Record<string, string> = {
  id: "TEXT PRIMARY KEY",
  user_id: "TEXT NOT NULL DEFAULT ''",
  actor_kind: "TEXT NOT NULL DEFAULT 'user'",
  actor_id: 'TEXT',
  actor_name: 'TEXT',
  actor_handle: 'TEXT',
  actor_avatar_url: 'TEXT',
  title: "TEXT NOT NULL DEFAULT ''",
  body: "TEXT NOT NULL DEFAULT ''",
  summary: 'TEXT',
  category: "TEXT NOT NULL DEFAULT 'update'",
  source_kind: 'TEXT',
  source_id: 'TEXT',
  href: 'TEXT',
  cover_color: 'TEXT',
  format: "TEXT NOT NULL DEFAULT 'markdown'",
  metadata: 'TEXT',
  status: "TEXT NOT NULL DEFAULT 'published'",
  is_published: 'INTEGER NOT NULL DEFAULT 1',
  is_pinned: 'INTEGER NOT NULL DEFAULT 0',
  is_featured: 'INTEGER NOT NULL DEFAULT 0',
  is_deleted: 'INTEGER NOT NULL DEFAULT 0',
  published_at: 'TEXT',
  created_at: "TEXT NOT NULL DEFAULT ''",
  updated_at: "TEXT NOT NULL DEFAULT ''",
}

const TABLES: TableDef[] = [
  {
    name: 'feed_items',
    columns: Object.keys(FEED_ITEM_COLUMNS),
    ddl: `CREATE TABLE IF NOT EXISTS feed_items (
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
  },
  {
    name: 'feed_item_objects',
    columns: [
      'id',
      'feed_item_id',
      'entity_kind',
      'entity_id',
      'title',
      'summary',
      'href',
      'image_url',
      'position',
      'metadata',
      'created_at',
    ],
    ddl: `CREATE TABLE IF NOT EXISTS feed_item_objects (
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
  },
  {
    name: 'article_chapters',
    columns: [
      'id',
      'article_id',
      'chapter_id',
      'user_id',
      'position',
      'label',
      'created_at',
      'updated_at',
    ],
    ddl: `CREATE TABLE IF NOT EXISTS article_chapters (
    id TEXT PRIMARY KEY,
    article_id TEXT NOT NULL,
    chapter_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    position INTEGER NOT NULL DEFAULT 0,
    label TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  },
  {
    name: 'feed_likes',
    columns: ['id', 'feed_item_id', 'user_id', 'created_at'],
    resetOnMismatch: true,
    ddl: `CREATE TABLE IF NOT EXISTS feed_likes (
    id TEXT PRIMARY KEY,
    feed_item_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    created_at TEXT NOT NULL
  )`,
  },
  {
    name: 'feed_saves',
    columns: ['id', 'feed_item_id', 'user_id', 'created_at'],
    resetOnMismatch: true,
    ddl: `CREATE TABLE IF NOT EXISTS feed_saves (
    id TEXT PRIMARY KEY,
    feed_item_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    created_at TEXT NOT NULL
  )`,
  },
  {
    name: 'feed_comments',
    columns: ['id', 'feed_item_id', 'user_id', 'body', 'is_deleted', 'created_at', 'updated_at'],
    resetOnMismatch: true,
    ddl: `CREATE TABLE IF NOT EXISTS feed_comments (
    id TEXT PRIMARY KEY,
    feed_item_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    body TEXT NOT NULL DEFAULT '',
    is_deleted INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  },
  {
    name: 'feed_reposts',
    columns: ['id', 'feed_item_id', 'user_id', 'repost_item_id', 'created_at'],
    resetOnMismatch: true,
    ddl: `CREATE TABLE IF NOT EXISTS feed_reposts (
    id TEXT PRIMARY KEY,
    feed_item_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    repost_item_id TEXT,
    created_at TEXT NOT NULL
  )`,
  },
]

const FEED_TEXT_COLUMN_DEFS: Record<string, Record<string, string | undefined>> = {
  feed_items: FEED_ITEM_COLUMNS,
  feed_item_objects: {
    id: 'TEXT PRIMARY KEY',
    feed_item_id: "TEXT NOT NULL DEFAULT ''",
    entity_kind: "TEXT NOT NULL DEFAULT ''",
    entity_id: "TEXT NOT NULL DEFAULT ''",
    title: "TEXT NOT NULL DEFAULT ''",
    summary: 'TEXT',
    href: 'TEXT',
    image_url: 'TEXT',
    position: 'INTEGER NOT NULL DEFAULT 0',
    metadata: 'TEXT',
    created_at: "TEXT NOT NULL DEFAULT ''",
  },
  article_chapters: {
    id: 'TEXT PRIMARY KEY',
    article_id: "TEXT NOT NULL DEFAULT ''",
    chapter_id: "TEXT NOT NULL DEFAULT ''",
    user_id: "TEXT NOT NULL DEFAULT ''",
    position: 'INTEGER NOT NULL DEFAULT 0',
    label: 'TEXT',
    created_at: "TEXT NOT NULL DEFAULT ''",
    updated_at: "TEXT NOT NULL DEFAULT ''",
  },
}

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
  'CREATE UNIQUE INDEX IF NOT EXISTS feed_saves_unique_idx ON feed_saves(feed_item_id, user_id)',
  'CREATE INDEX IF NOT EXISTS feed_saves_user_idx ON feed_saves(user_id)',
  'CREATE INDEX IF NOT EXISTS feed_comments_item_idx ON feed_comments(feed_item_id, created_at)',
  'CREATE UNIQUE INDEX IF NOT EXISTS feed_reposts_unique_idx ON feed_reposts(feed_item_id, user_id)',
  'CREATE INDEX IF NOT EXISTS feed_reposts_user_idx ON feed_reposts(user_id)',
]

async function tableColumns(table: string): Promise<Set<string> | null> {
  try {
    const info = await db.$client.execute(`PRAGMA table_info(${table})`)
    const rows = info.rows as unknown as Array<Record<string, unknown>>
    if (rows.length === 0) return null
    return new Set(rows.map((row) => String(row.name ?? '')).filter(Boolean))
  } catch {
    return null
  }
}

async function ensureTable(definition: TableDef): Promise<void> {
  const existing = await tableColumns(definition.name)
  if (!existing) {
    await db.$client.execute(definition.ddl)
    return
  }
  const missing = definition.columns.filter((column) => !existing.has(column))
  if (missing.length === 0) return
  if (definition.resetOnMismatch) {
    await db.$client.execute(`DROP TABLE ${definition.name}`)
    await db.$client.execute(definition.ddl)
    return
  }
  const defs = FEED_TEXT_COLUMN_DEFS[definition.name]
  for (const column of missing) {
    const columnDef = defs[column]
    if (!columnDef) {
      throw new Error(`Feed table ${definition.name} is missing column ${column}`)
    }
    await db.$client.execute(`ALTER TABLE ${definition.name} ADD COLUMN ${column} ${columnDef}`)
  }
}

async function migrateFeedSchema(): Promise<void> {
  for (const table of TABLES) {
    await ensureTable(table)
  }
  for (const [table, column, definition] of COLUMN_MIGRATIONS) {
    const existing = await tableColumns(table)
    if (existing && !existing.has(column)) {
      await db.$client.execute(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`)
    }
  }
  for (const statement of INDEXES) {
    try {
      await db.$client.execute(statement)
    } catch (error) {
      console.warn('feed_schema.index_failed', {
        statement,
        message: error instanceof Error ? error.message : String(error),
      })
    }
  }
}

export function ensureFeedSchema(): Promise<void> {
  if (typeof window !== 'undefined') return Promise.resolve()
  if (
    globalForFeedSchema.__kylrixFeedSchemaVersion !== FEED_SCHEMA_VERSION ||
    !globalForFeedSchema.__kylrixFeedSchemaReady
  ) {
    globalForFeedSchema.__kylrixFeedSchemaVersion = FEED_SCHEMA_VERSION
    globalForFeedSchema.__kylrixFeedSchemaReady = migrateFeedSchema().catch((error) => {
      globalForFeedSchema.__kylrixFeedSchemaReady = undefined
      globalForFeedSchema.__kylrixFeedSchemaVersion = undefined
      throw error
    })
  }
  return globalForFeedSchema.__kylrixFeedSchemaReady
}
