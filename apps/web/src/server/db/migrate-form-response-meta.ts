import { sql } from 'drizzle-orm'
import { db } from './client'

const globalForFormResponseMetaSchema = globalThis as unknown as {
  __kylrixFormResponseMetaSchemaReady?: Promise<void>
}

const COLUMN_STATEMENTS = [
  'ALTER TABLE form_responses ADD COLUMN device_key TEXT',
  'ALTER TABLE form_responses ADD COLUMN client_key TEXT',
  'ALTER TABLE form_responses ADD COLUMN metadata TEXT',
]

const INDEX_STATEMENTS = [
  'CREATE INDEX IF NOT EXISTS idx_form_responses_form_device ON form_responses(form_id, device_key)',
  'CREATE INDEX IF NOT EXISTS idx_form_responses_form_client ON form_responses(form_id, client_key)',
  'CREATE INDEX IF NOT EXISTS idx_form_responses_form_respondent ON form_responses(form_id, respondent_id)',
]

const META_COLUMNS = ['device_key', 'client_key', 'metadata']
const META_INDEXES = [
  'idx_form_responses_form_device',
  'idx_form_responses_form_client',
  'idx_form_responses_form_respondent',
]

async function formResponseMetaSchemaAlreadyApplied(): Promise<boolean> {
  const rows = await db.all<{ name: string; sql: string | null }>(sql`
    SELECT name, sql FROM sqlite_master
    WHERE type IN ('table', 'index')
      AND name IN (
        'form_responses',
        'idx_form_responses_form_device',
        'idx_form_responses_form_client',
        'idx_form_responses_form_respondent'
      )
  `)
  const definitions = new Map(rows.map((row) => [row.name, (row.sql ?? '').toLowerCase()]))
  const tableDdl = definitions.get('form_responses')
  if (!tableDdl || !META_COLUMNS.every((column) => tableDdl.includes(column))) return false
  return META_INDEXES.every((index) => definitions.has(index))
}

async function applyFormResponseMetaSchema(): Promise<void> {
  const ready = await formResponseMetaSchemaAlreadyApplied().catch(() => false)
  if (ready) return
  for (const statement of COLUMN_STATEMENTS) {
    try {
      await db.run(sql.raw(statement))
    } catch (error) {
      const message = error instanceof Error ? error.message.toLowerCase() : ''
      if (!message.includes('duplicate column') && !message.includes('already exists')) {
        console.warn('form_response_meta_schema.column_failed', { statement, message })
      }
    }
  }
  for (const statement of INDEX_STATEMENTS) {
    try {
      await db.run(sql.raw(statement))
    } catch (error) {
      console.warn('form_response_meta_schema.index_failed', {
        statement,
        message: error instanceof Error ? error.message : String(error),
      })
    }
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
