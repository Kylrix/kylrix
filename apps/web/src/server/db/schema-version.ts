import { db } from './client'

export const SCHEMA_VERSIONS_TABLE = 'kylrix_schema_versions'

const CREATE_TABLE_SQL = `CREATE TABLE IF NOT EXISTS ${SCHEMA_VERSIONS_TABLE} (
  key TEXT PRIMARY KEY,
  version INTEGER NOT NULL,
  updated_at TEXT NOT NULL
)`

const globalForSchemaVersions = globalThis as unknown as {
  __kylrixSchemaVersionCache?: Map<string, { version: number; promise: Promise<void> }>
}

function versionCache(): Map<string, { version: number; promise: Promise<void> }> {
  if (!globalForSchemaVersions.__kylrixSchemaVersionCache) {
    globalForSchemaVersions.__kylrixSchemaVersionCache = new Map()
  }
  return globalForSchemaVersions.__kylrixSchemaVersionCache
}

async function readSchemaVersion(key: string): Promise<number> {
  try {
    const result = await db.$client.execute({
      sql: `SELECT version FROM ${SCHEMA_VERSIONS_TABLE} WHERE key = ? LIMIT 1`,
      args: [key],
    })
    const row = result.rows[0] as unknown as { version?: unknown } | undefined
    const version = Number(row?.version ?? 0)
    return Number.isFinite(version) ? version : 0
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    if (/no such table/i.test(message)) return 0
    throw error
  }
}

export function withSchemaVersion(
  key: string,
  version: number,
  migrate: () => Promise<void>,
): Promise<void> {
  if (typeof window !== 'undefined') return Promise.resolve()
  const cache = versionCache()
  const cached = cache.get(key)
  if (cached && cached.version >= version) return cached.promise

  const run = async () => {
    if (cached) await cached.promise.catch(() => undefined)
    const current = await readSchemaVersion(key)
    if (current >= version) return
    await migrate()
    await db.$client.execute(CREATE_TABLE_SQL)
    await db.$client.execute({
      sql: `INSERT INTO ${SCHEMA_VERSIONS_TABLE} (key, version, updated_at)
            VALUES (?, ?, ?)
            ON CONFLICT(key) DO UPDATE SET version = excluded.version, updated_at = excluded.updated_at`,
      args: [key, version, new Date().toISOString()],
    })
  }

  const promise = run().catch((error) => {
    const entry = cache.get(key)
    if (entry && entry.promise === promise) cache.delete(key)
    throw error
  })
  cache.set(key, { version, promise })
  return promise
}
