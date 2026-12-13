import { client } from '@/lib/db';

/**
 * Cross-device user state. One row per (user, key); the value is opaque JSON.
 *
 * This is deliberately raw SQL rather than a Drizzle table: the table is
 * created additively at runtime, and a Drizzle declaration would make every
 * select emit columns before the live table exists.
 */
export const USER_SYNC_TABLE = 'user_sync_state';
export const USER_SYNC_MAX_VALUE_BYTES = 512 * 1024;
export const USER_SYNC_MAX_KEY_LENGTH = 200;

let schemaReady: Promise<void> | null = null;

export function ensureUserSyncSchema(): Promise<void> {
  if (!schemaReady) {
    schemaReady = (async () => {
      await client
        .execute(`CREATE TABLE IF NOT EXISTS user_sync_state (
          user_id TEXT NOT NULL,
          key TEXT NOT NULL,
          value TEXT,
          updated_at TEXT NOT NULL,
          PRIMARY KEY (user_id, key)
        )`)
        .catch(() => {});
      await client
        .execute('CREATE INDEX IF NOT EXISTS idx_user_sync_updated ON user_sync_state (user_id, updated_at)')
        .catch(() => {});
    })().catch(() => {});
  }
  return schemaReady;
}

export type UserSyncEntry = {
  key: string;
  value: unknown;
  updatedAt: string;
};

function parseValue(raw: unknown): unknown {
  if (raw === null || raw === undefined) return null;
  try {
    return JSON.parse(String(raw));
  } catch {
    return null;
  }
}

export function serializeUserSyncValue(value: unknown): string {
  const json = JSON.stringify(value ?? null);
  if (Buffer.byteLength(json, 'utf8') > USER_SYNC_MAX_VALUE_BYTES) {
    throw new Error('Synced value is too large');
  }
  return json;
}

export function normalizeUserSyncKey(key: unknown): string {
  const clean = String(key || '').trim();
  if (!clean) throw new Error('Sync key is required');
  if (clean.length > USER_SYNC_MAX_KEY_LENGTH) throw new Error('Sync key is too long');
  return clean;
}

export async function readUserSyncState(input: {
  userId: string;
  keys?: string[];
  prefix?: string | null;
}): Promise<UserSyncEntry[]> {
  await ensureUserSyncSchema();
  if (!input.userId) return [];
  try {
    if (input.keys && input.keys.length > 0) {
      const unique = Array.from(new Set(input.keys.filter(Boolean))).slice(0, 200);
      if (!unique.length) return [];
      const placeholders = unique.map(() => '?').join(', ');
      const res = await client.execute({
        sql: `SELECT key, value, updated_at FROM user_sync_state WHERE user_id = ? AND key IN (${placeholders})`,
        args: [input.userId, ...unique],
      });
      return (res.rows as any[]).map((row) => ({
        key: String(row.key),
        value: parseValue(row.value),
        updatedAt: String(row.updated_at || ''),
      }));
    }

    if (input.prefix) {
      const res = await client.execute({
        sql: `SELECT key, value, updated_at FROM user_sync_state
          WHERE user_id = ? AND key LIKE ? ESCAPE '\\'
          ORDER BY updated_at DESC LIMIT 500`,
        args: [input.userId, `${String(input.prefix).replace(/[\\%_]/g, '\\$&')}%`],
      });
      return (res.rows as any[]).map((row) => ({
        key: String(row.key),
        value: parseValue(row.value),
        updatedAt: String(row.updated_at || ''),
      }));
    }

    const res = await client.execute({
      sql: 'SELECT key, value, updated_at FROM user_sync_state WHERE user_id = ? ORDER BY updated_at DESC LIMIT 500',
      args: [input.userId],
    });
    return (res.rows as any[]).map((row) => ({
      key: String(row.key),
      value: parseValue(row.value),
      updatedAt: String(row.updated_at || ''),
    }));
  } catch {
    return [];
  }
}

export async function writeUserSyncState(input: {
  userId: string;
  entries: Array<{ key: string; value: unknown }>;
}): Promise<UserSyncEntry[]> {
  await ensureUserSyncSchema();
  if (!input.userId) throw new Error('Unauthorized');
  const now = new Date().toISOString();
  const written: UserSyncEntry[] = [];

  for (const entry of input.entries.slice(0, 100)) {
    const key = normalizeUserSyncKey(entry.key);
    const serialized = serializeUserSyncValue(entry.value);
    await client.execute({
      sql: `INSERT INTO user_sync_state (user_id, key, value, updated_at)
        VALUES (?, ?, ?, ?)
        ON CONFLICT (user_id, key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
      args: [input.userId, key, serialized, now],
    });
    written.push({ key, value: entry.value ?? null, updatedAt: now });
  }

  return written;
}

export async function deleteUserSyncState(input: { userId: string; key: string }): Promise<boolean> {
  await ensureUserSyncSchema();
  const key = normalizeUserSyncKey(input.key);
  await client.execute({
    sql: 'DELETE FROM user_sync_state WHERE user_id = ? AND key = ?',
    args: [input.userId, key],
  });
  return true;
}
