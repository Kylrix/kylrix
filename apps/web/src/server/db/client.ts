import { createClient } from '@libsql/client'
import { drizzle } from 'drizzle-orm/libsql'
import * as schema from './schema'

const url = process.env.TURSO_DATABASE_URL
const authToken = process.env.TURSO_AUTH_TOKEN

if (!url) {
  throw new Error('TURSO_DATABASE_URL is not configured')
}
const databaseUrl: string = url

const globalForDb = globalThis as unknown as {
  __kylrixDb?: ReturnType<typeof createDb>
}

function createDb() {
  return drizzle(createClient({ url: databaseUrl, authToken }), { schema })
}

export const db = (globalForDb.__kylrixDb ??= createDb())
export { schema }
