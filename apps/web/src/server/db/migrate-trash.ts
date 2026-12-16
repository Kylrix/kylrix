import { sql } from 'drizzle-orm'
import { db } from './client'

const globalForTrashSchema = globalThis as unknown as {
  __kylrixTrashSchemaReady?: Promise<void>
}

const COLUMN_STATEMENTS = [
  'ALTER TABLE ideas ADD COLUMN deleted_at TEXT',
  'ALTER TABLE goals ADD COLUMN deleted_at TEXT',
  'ALTER TABLE events ADD COLUMN deleted_at TEXT',
  'ALTER TABLE forms ADD COLUMN deleted_at TEXT',
  'ALTER TABLE vault_items ADD COLUMN deleted_at TEXT',
  'ALTER TABLE totp_secrets ADD COLUMN is_trashed INTEGER DEFAULT 0',
  'ALTER TABLE totp_secrets ADD COLUMN deleted_at TEXT',
  'ALTER TABLE workflows ADD COLUMN is_trash INTEGER DEFAULT 0',
  'ALTER TABLE workflows ADD COLUMN deleted_at TEXT',
  'ALTER TABLE agentic_sessions ADD COLUMN is_trash INTEGER DEFAULT 0',
  'ALTER TABLE agentic_sessions ADD COLUMN deleted_at TEXT',
]

const INDEX_STATEMENTS = [
  'CREATE INDEX IF NOT EXISTS idx_ideas_deleted_at ON ideas (deleted_at)',
  'CREATE INDEX IF NOT EXISTS idx_goals_deleted_at ON goals (deleted_at)',
  'CREATE INDEX IF NOT EXISTS idx_events_deleted_at ON events (deleted_at)',
  'CREATE INDEX IF NOT EXISTS idx_forms_deleted_at ON forms (deleted_at)',
  'CREATE INDEX IF NOT EXISTS idx_vault_items_deleted_at ON vault_items (deleted_at)',
  'CREATE INDEX IF NOT EXISTS idx_totp_secrets_deleted_at ON totp_secrets (deleted_at)',
  'CREATE INDEX IF NOT EXISTS idx_workflows_deleted_at ON workflows (deleted_at)',
  'CREATE INDEX IF NOT EXISTS idx_agentic_sessions_deleted_at ON agentic_sessions (deleted_at)',
]

const BACKFILL_STATEMENTS = [
  'UPDATE ideas SET deleted_at = updated_at WHERE is_trashed = 1 AND deleted_at IS NULL',
  'UPDATE goals SET deleted_at = updated_at WHERE is_trashed = 1 AND deleted_at IS NULL',
  'UPDATE events SET deleted_at = updated_at WHERE is_trash = 1 AND deleted_at IS NULL',
  'UPDATE forms SET deleted_at = updated_at WHERE is_trash = 1 AND deleted_at IS NULL',
  'UPDATE vault_items SET deleted_at = updated_at WHERE is_trashed = 1 AND deleted_at IS NULL',
  'UPDATE totp_secrets SET deleted_at = created_at WHERE is_trashed = 1 AND deleted_at IS NULL',
  'UPDATE workflows SET deleted_at = updated_at WHERE is_trash = 1 AND deleted_at IS NULL',
  'UPDATE agentic_sessions SET deleted_at = updated_at WHERE is_trash = 1 AND deleted_at IS NULL',
]

async function applyTrashSchema(): Promise<void> {
  if (typeof window !== 'undefined') return
  for (const statement of COLUMN_STATEMENTS) {
    try {
      await db.run(sql.raw(statement))
    } catch (error) {
      const message = error instanceof Error ? error.message.toLowerCase() : ''
      if (!message.includes('duplicate column') && !message.includes('already exists')) {
        console.warn('trash_schema.column_failed', { statement, message })
      }
    }
  }
  for (const statement of [...INDEX_STATEMENTS, ...BACKFILL_STATEMENTS]) {
    try {
      await db.run(sql.raw(statement))
    } catch (error) {
      console.warn('trash_schema.statement_failed', {
        statement,
        message: error instanceof Error ? error.message : String(error),
      })
    }
  }
}

export function ensureTrashSchema(): Promise<void> {
  if (typeof window !== 'undefined') return Promise.resolve()
  if (!globalForTrashSchema.__kylrixTrashSchemaReady) {
    globalForTrashSchema.__kylrixTrashSchemaReady = applyTrashSchema().catch((error) => {
      globalForTrashSchema.__kylrixTrashSchemaReady = undefined
      throw error
    })
  }
  return globalForTrashSchema.__kylrixTrashSchemaReady
}
