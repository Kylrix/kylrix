import { client } from '@/lib/db';

let schemaReady: Promise<void> | null = null;

/**
 * Idempotent guard for deployments created before agentic session messages
 * existed. Also backfills session columns added after the original table.
 * Runs once per server process; failures stay silent so legacy reads still work.
 */
export async function ensureAgentSessionSchema(): Promise<void> {
  if (!schemaReady) {
    schemaReady = (async () => {
      await client
        .execute(`CREATE TABLE IF NOT EXISTS agentic_session_messages (
          id TEXT PRIMARY KEY,
          session_id TEXT NOT NULL,
          user_id TEXT NOT NULL,
          role TEXT NOT NULL,
          content TEXT NOT NULL,
          source TEXT,
          author TEXT,
          metadata TEXT,
          blocks TEXT,
          created_at TEXT,
          updated_at TEXT
        )`)
        .catch(() => {});
      await client
        .execute('CREATE INDEX IF NOT EXISTS idx_agentic_session_messages_session ON agentic_session_messages(session_id, created_at)')
        .catch(() => {});
      await client
        .execute('CREATE INDEX IF NOT EXISTS idx_agentic_session_messages_user ON agentic_session_messages(user_id, created_at)')
        .catch(() => {});
      await client
        .execute(`CREATE TABLE IF NOT EXISTS agentic_session_checkpoints (
          id TEXT PRIMARY KEY,
          session_id TEXT NOT NULL,
          user_id TEXT NOT NULL,
          workspace_id TEXT,
          seq INTEGER NOT NULL,
          kind TEXT DEFAULT 'progress',
          title TEXT,
          summary TEXT NOT NULL,
          state TEXT,
          refs TEXT,
          repo TEXT,
          branch TEXT,
          commit_ref TEXT,
          harness TEXT,
          author TEXT,
          dedupe_key TEXT,
          created_at TEXT,
          updated_at TEXT
        )`)
        .catch(() => {});
      await client
        .execute('CREATE UNIQUE INDEX IF NOT EXISTS idx_agentic_session_checkpoints_seq ON agentic_session_checkpoints(session_id, seq)')
        .catch(() => {});
      await client
        .execute('CREATE UNIQUE INDEX IF NOT EXISTS idx_agentic_session_checkpoints_dedupe ON agentic_session_checkpoints(session_id, dedupe_key) WHERE dedupe_key IS NOT NULL')
        .catch(() => {});
      await client
        .execute('CREATE INDEX IF NOT EXISTS idx_agentic_session_checkpoints_session ON agentic_session_checkpoints(session_id, created_at)')
        .catch(() => {});
      await client
        .execute('CREATE INDEX IF NOT EXISTS idx_agentic_session_checkpoints_repo ON agentic_session_checkpoints(user_id, repo, created_at)')
        .catch(() => {});
      for (const column of [
        'agent_id TEXT',
        'agentic_meta TEXT',
        'session_title TEXT',
        'status TEXT',
        'workspace_id TEXT',
        'metadata TEXT',
      ]) {
        await client.execute(`ALTER TABLE agentic_sessions ADD COLUMN ${column}`).catch(() => {});
      }
    })().catch(() => {});
  }
  return schemaReady ?? Promise.resolve();
}
