import { createClient } from '@libsql/client'
import { drizzle } from 'drizzle-orm/libsql'
import * as schema from './schema'

type Database = ReturnType<typeof createDb>

const globalForDb = globalThis as unknown as {
  __kylrixDb?: Database
}

function createDb() {
  const url = process.env.TURSO_DATABASE_URL
  const authToken = process.env.TURSO_AUTH_TOKEN
  if (!url) {
    throw new Error('TURSO_DATABASE_URL is not configured')
  }
  return drizzle(createClient({ url, authToken }), { schema })
}

// Plain (non-createServerFn) exports in server modules pull this file into the
// browser module graph. Building a client there would read an undefined
// `process` and abort hydration, so the browser gets a proxy that only fails
// if a real query is attempted.
export const db: Database =
  typeof window === 'undefined'
    ? (globalForDb.__kylrixDb ??= createDb())
    : (new Proxy({} as Database, {
        get() {
          throw new Error('Database access is server-only')
        },
      }) as Database)

export { schema }
