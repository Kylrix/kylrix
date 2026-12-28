import { sql } from 'drizzle-orm'
import { db } from './client'

const globalForFormResponseMetaSchema = globalThis as unknown as {
  __kylrixFormResponseMetaSchemaReady?: Promise<void>
}

const COLUMN_MIGRATIONS: Array<{ table: string; column: string; ddl: string }> = [
  { table: 'form_responses', column: 'device_key', ddl: 'device_key TEXT' },
  { table: 'form_responses', column: 'client_key', ddl: 'client_key TEXT' },
  { table: 'form_responses', column: 'metadata', ddl: 'metadata TEXT' },
  { table: 'forms', column: 'allow_response_edit', ddl: 'allow_response_edit INTEGER DEFAULT 1' },
  {
    table: 'forms',
    column: 'allow_multiple_submissions',
    ddl: 'allow_multiple_submissions INTEGER DEFAULT 0',
  },
  { table: 'forms', column: 'closes_at', ddl: 'closes_at TEXT' },
]

const INDEX_STATEMENTS = [
  'CREATE INDEX IF NOT EXISTS idx_form_responses_form_device ON form_responses(form_id, device_key)',
  'CREATE INDEX IF NOT EXISTS idx_form_responses_form_client ON form_responses(form_id, client_key)',
  'CREATE INDEX IF NOT EXISTS idx_form_responses_form_respondent ON form_responses(form_id, respondent_id)',
]

async function existingColumns(table: string): Promise<Set<string>> {
  const rows = await db.all<{ name: string }>(
    sql.raw(`PRAGMA table_info("${table}")`),
  )
  return new Set(rows.map((row) => String(row.name)))
}

async function applyFormResponseMetaSchema(): Promise<void> {
  const tables = new Map<string, Set<string>>()
  for (const migration of COLUMN_MIGRATIONS) {
    let columns = tables.get(migration.table)
    if (!columns) {
      columns = await existingColumns(migration.table)
      tables.set(migration.table, columns)
    }
    if (columns.has(migration.column)) continue
    await db.run(
      sql.raw(`ALTER TABLE "${migration.table}" ADD COLUMN ${migration.ddl}`),
    )
    columns.add(migration.column)
  }
  for (const statement of INDEX_STATEMENTS) {
    await db.run(sql.raw(statement))
  }
}

export function ensureFormResponseMetaSchema(): Promise<void> {
  if (typeof window !== 'undefined') return Promise.resolve()
  if (!globalForFormResponseMetaSchema.__kylrixFormResponseMetaSchemaReady) {
    globalForFormResponseMetaSchema.__kylrixFormResponseMetaSchemaReady =
      applyFormResponseMetaSchema().catch((error) => {
        globalForFormResponseMetaSchema.__kylrixFormResponseMetaSchemaReady = undefined
        throw error
      })
  }
  return globalForFormResponseMetaSchema.__kylrixFormResponseMetaSchemaReady
}
