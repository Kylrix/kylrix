import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  createClient: vi.fn(),
  execute: vi.fn(),
  drizzle: vi.fn(() => ({ drizzle: true })),
}))

vi.mock('@libsql/client', () => ({
  createClient: mocks.createClient,
}))

vi.mock('drizzle-orm/libsql', () => ({
  drizzle: mocks.drizzle,
}))

vi.mock('./schema', () => ({ table: 'schema' }))

const globals = globalThis as unknown as {
  window?: unknown
  __kylrixDb?: unknown
  __kylrixDbReady?: Promise<void>
}

const originalUrl = process.env.TURSO_DATABASE_URL
const originalToken = process.env.TURSO_AUTH_TOKEN

async function load() {
  vi.resetModules()
  return import('./client')
}

beforeEach(() => {
  vi.clearAllMocks()
  delete globals.window
  delete globals.__kylrixDb
  delete globals.__kylrixDbReady
  delete process.env.TURSO_DATABASE_URL
  delete process.env.TURSO_AUTH_TOKEN
  mocks.execute.mockResolvedValue(undefined)
  mocks.createClient.mockReturnValue({ execute: mocks.execute })
})

afterEach(() => {
  delete globals.window
  delete globals.__kylrixDb
  delete globals.__kylrixDbReady
  if (originalUrl === undefined) delete process.env.TURSO_DATABASE_URL
  else process.env.TURSO_DATABASE_URL = originalUrl
  if (originalToken === undefined) delete process.env.TURSO_AUTH_TOKEN
  else process.env.TURSO_AUTH_TOKEN = originalToken
  vi.restoreAllMocks()
})

describe('db client', () => {
  it('requires TURSO_DATABASE_URL on the server', async () => {
    await expect(load()).rejects.toThrow('TURSO_DATABASE_URL is not configured')
  })

  it('creates a remote client without applying sqlite pragmas and reuses the cached db', async () => {
    process.env.TURSO_DATABASE_URL = 'libsql://example.turso.io'
    process.env.TURSO_AUTH_TOKEN = 'token'
    const first = await load()
    expect(first.db).toEqual({ drizzle: true })
    expect(mocks.createClient).toHaveBeenCalledWith({
      url: 'libsql://example.turso.io',
      authToken: 'token',
    })
    expect(mocks.drizzle).toHaveBeenCalledWith(
      { execute: mocks.execute },
      { schema: { table: 'schema' } },
    )
    expect(mocks.execute).not.toHaveBeenCalled()
    await expect(first.ensureDatabaseReady()).resolves.toBeUndefined()
    expect(first.schema).toEqual({ table: 'schema' })

    const second = await load()
    expect(second.db).toBe(first.db)
    expect(mocks.createClient).toHaveBeenCalledTimes(1)

    await expect(second.ensureDatabaseReady()).resolves.toBeUndefined()
    expect(mocks.createClient).toHaveBeenCalledTimes(1)
  })

  it.each(['file:local.db', 'sqlite:local.db'])(
    'configures local sqlite pragmas for %s and tolerates failures',
    async (url) => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
      process.env.TURSO_DATABASE_URL = url
      mocks.execute
        .mockRejectedValueOnce(new Error('locked'))
        .mockRejectedValueOnce('raw failure')
        .mockResolvedValue(undefined)

      const mod = await load()
      await mod.ensureDatabaseReady()

      expect(mocks.execute).toHaveBeenCalledTimes(5)
      expect(mocks.execute.mock.calls.map(([sql]) => sql)).toEqual([
        'PRAGMA journal_mode=WAL',
        'PRAGMA busy_timeout=5000',
        'PRAGMA synchronous=NORMAL',
        'PRAGMA foreign_keys=ON',
        'PRAGMA temp_store=MEMORY',
      ])
      expect(warn).toHaveBeenCalledWith('[db] Failed to apply PRAGMA journal_mode=WAL:', 'locked')
      expect(warn).toHaveBeenCalledWith(
        '[db] Failed to apply PRAGMA busy_timeout=5000:',
        'raw failure',
      )
    },
  )

  it('returns a throwing proxy in the browser and skips readiness setup', async () => {
    globals.window = {}
    const mod = await load()
    expect(() => (mod.db as unknown as { select: unknown }).select).toThrow(
      'Database access is server-only',
    )
    await expect(mod.ensureDatabaseReady()).resolves.toBeUndefined()
    expect(mocks.createClient).not.toHaveBeenCalled()
  })

  it('resolves readiness when a cached database has no pending setup promise', async () => {
    globals.window = {}
    const mod = await load()
    globals.__kylrixDb = { cached: true }
    delete globals.window
    await expect(mod.ensureDatabaseReady()).resolves.toBeUndefined()
    expect(mocks.createClient).not.toHaveBeenCalled()
  })

  it('creates the database lazily when ensureDatabaseReady runs before import-time setup', async () => {
    globals.window = {}
    process.env.TURSO_DATABASE_URL = 'libsql://lazy.turso.io'
    const mod = await load()
    expect(mocks.createClient).not.toHaveBeenCalled()

    delete globals.window
    await expect(mod.ensureDatabaseReady()).resolves.toBeUndefined()
    expect(mocks.createClient).toHaveBeenCalledWith({
      url: 'libsql://lazy.turso.io',
      authToken: undefined,
    })
  })
})
