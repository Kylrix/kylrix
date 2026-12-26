import { createClient } from '@libsql/client'
import { drizzle } from 'drizzle-orm/libsql'
import * as schema from './schema'
import { isGoArchEnabled } from '../go-arch'

type Database = ReturnType<typeof createDb>
type Client = ReturnType<typeof createClient>

const globalForDb = globalThis as unknown as {
  __kylrixDb?: Database
  __kylrixDbReady?: Promise<void>
}

function isLocalSqliteUrl(url: string): boolean {
  return url.startsWith('file:') || url.startsWith('sqlite:')
}

async function configureLocalSqlite(client: Client): Promise<void> {
  // WAL lets readers continue while a single writer commits; NORMAL sync keeps
  // commits durable across app crashes without fsync on every transaction.
  const pragmas = [
    'PRAGMA journal_mode=WAL',
    'PRAGMA busy_timeout=5000',
    'PRAGMA synchronous=NORMAL',
    'PRAGMA foreign_keys=ON',
    'PRAGMA temp_store=MEMORY',
  ]
  for (const pragma of pragmas) {
    try {
      await client.execute(pragma)
    } catch (error) {
      console.warn(
        `[db] Failed to apply ${pragma}:`,
        error instanceof Error ? error.message : String(error),
      )
    }
  }
}

function createDb() {
  const url = process.env.TURSO_DATABASE_URL
  const authToken = process.env.TURSO_AUTH_TOKEN
  if (!url) {
    throw new Error('TURSO_DATABASE_URL is not configured')
  }
  const client = createClient({ url, authToken })
  globalForDb.__kylrixDbReady = isLocalSqliteUrl(url)
    ? configureLocalSqlite(client)
    : Promise.resolve()
  return drizzle(client, { schema })
}

// Plain (non-createServerFn) exports in server modules pull this file into the
// browser module graph. Building a client there would read an undefined
// `process` and abort hydration, so the browser gets a proxy that only fails
// if a real query is attempted.
function unavailableDb(message: string): Database {
  return new Proxy({} as Database, {
    get() {
      throw new Error(message)
    },
  })
}

export const db: Database =
  typeof window === 'undefined'
    ? isGoArchEnabled()
      ? unavailableDb('Standard database access is disabled in GO_ARCH mode')
      : (globalForDb.__kylrixDb ??= createDb())
    : unavailableDb('Database access is server-only')

export function ensureDatabaseReady(): Promise<void> {
  if (typeof window !== 'undefined' || isGoArchEnabled()) return Promise.resolve()
  if (!globalForDb.__kylrixDb) {
    globalForDb.__kylrixDb = createDb()
  }
  return globalForDb.__kylrixDbReady ?? Promise.resolve()
}

export { schema }
