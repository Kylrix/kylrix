import { client } from '@/lib/db';

let schemaReady: Promise<void> | null = null;

/**
 * Idempotent guard for deployments created before inbox channels existed.
 * Runs once per server process; failures stay silent so legacy reads still work.
 */
export async function ensureInboxSchema(): Promise<void> {
  if (!schemaReady) {
    schemaReady = (async () => {
      await client
        .execute(`CREATE TABLE IF NOT EXISTS inbox_channels (
          id TEXT PRIMARY KEY,
          conversation_id TEXT NOT NULL,
          name TEXT NOT NULL,
          slug TEXT NOT NULL,
          kind TEXT DEFAULT 'custom',
          created_by TEXT,
          position INTEGER DEFAULT 0,
          created_at TEXT,
          updated_at TEXT
        )`)
        .catch(() => {});
      await client.execute('ALTER TABLE messages ADD COLUMN channel_id TEXT').catch(() => {});
      await client
        .execute('CREATE INDEX IF NOT EXISTS idx_messages_conv_channel ON messages(conversation_id, channel_id, created_at)')
        .catch(() => {});
      await client
        .execute('CREATE INDEX IF NOT EXISTS idx_inbox_channels_conv ON inbox_channels(conversation_id, position)')
        .catch(() => {});
      await client
        .execute('CREATE UNIQUE INDEX IF NOT EXISTS idx_inbox_channels_conv_slug ON inbox_channels(conversation_id, slug)')
        .catch(() => {});
    })().catch(() => {});
  }
  return schemaReady ?? Promise.resolve();
}
