import { sql } from 'drizzle-orm'
import { db } from './client'

const globalForRealtimeSchema = globalThis as unknown as {
  __kylrixRealtimeSchemaReady?: Promise<void>
}

const STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS realtime_events (
    seq INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id TEXT,
    kind TEXT NOT NULL,
    row_id TEXT NOT NULL DEFAULT '',
    action TEXT NOT NULL DEFAULT 'update',
    workspace_id TEXT,
    table_id TEXT,
    payload TEXT,
    created_at INTEGER NOT NULL
  )`,
  'CREATE INDEX IF NOT EXISTS realtime_events_user_seq_idx ON realtime_events(user_id, seq)',
  'CREATE INDEX IF NOT EXISTS realtime_events_workspace_seq_idx ON realtime_events(workspace_id, seq)',
  'CREATE INDEX IF NOT EXISTS realtime_events_created_idx ON realtime_events(created_at)',
]

async function applyRealtimeSchema(): Promise<void> {
  const client = (db as unknown as {
    $client?: { batch?: (statements: string[], mode?: 'write' | 'read') => Promise<unknown> }
  }).$client
  if (typeof client?.batch === 'function') {
    await client.batch(STATEMENTS, 'write')
    return
  }
  for (const statement of STATEMENTS) {
    await db.run(sql.raw(statement))
  }
}

export function ensureRealtimeEventsSchema(): Promise<void> {
  if (typeof window !== 'undefined') return Promise.resolve()
  if (!globalForRealtimeSchema.__kylrixRealtimeSchemaReady) {
    globalForRealtimeSchema.__kylrixRealtimeSchemaReady = applyRealtimeSchema().catch((error) => {
      globalForRealtimeSchema.__kylrixRealtimeSchemaReady = undefined
      throw error
    })
  }
  return globalForRealtimeSchema.__kylrixRealtimeSchemaReady
}
