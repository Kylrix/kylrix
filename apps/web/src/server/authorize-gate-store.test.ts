import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  schema: {
    authorizeGateVerifications: { __table: 'authorizeGateVerifications' },
  },
  selectQueue: [] as unknown[][],
  selectError: null as Error | null,
  inserts: [] as Array<{ table: unknown; values: Record<string, unknown> }>,
  updates: [] as Array<{ table: unknown; values: Record<string, unknown>; condition: unknown }>,
  conflict: null as unknown,
  execute: vi.fn(),
  executeError: null as Error | null,
  select: vi.fn(),
  insert: vi.fn(),
  update: vi.fn(),
}))

vi.mock('drizzle-orm', () => ({
  and: vi.fn((...parts: unknown[]) => ({ op: 'and', parts })),
  eq: vi.fn((left: unknown, right: unknown) => ({ op: 'eq', left, right })),
  gt: vi.fn((left: unknown, right: unknown) => ({ op: 'gt', left, right })),
}))
vi.mock('./db/schema', () => mocks.schema)
vi.mock('./db/client', () => ({
  db: {
    $client: { execute: mocks.execute },
    select: mocks.select,
    insert: mocks.insert,
    update: mocks.update,
  },
}))

const NOW = new Date('2026-03-01T12:00:00.000Z')

let store: typeof import('./authorize-gate-store')

function row(overrides: Record<string, unknown> = {}) {
  return {
    userId: 'user-1',
    sessionId: 'session-1',
    verifiedAt: '2026-03-01T11:00:00.000Z',
    expiresAt: '2026-03-01T13:00:00.000Z',
    method: 'passkey',
    failedAttempts: 0,
    attemptWindowStartedAt: null,
    lockedUntil: null,
    updatedAt: '2026-03-01T11:00:00.000Z',
    ...overrides,
  }
}

beforeEach(async () => {
  vi.clearAllMocks()
  vi.useFakeTimers()
  vi.setSystemTime(NOW)
  mocks.selectQueue = []
  mocks.selectError = null
  mocks.inserts = []
  mocks.updates = []
  mocks.conflict = null
  mocks.executeError = null
  mocks.execute.mockImplementation(async () => {
    if (mocks.executeError) throw mocks.executeError
    return undefined
  })
  mocks.select.mockImplementation(() => ({
    from: vi.fn(() => ({
      where: vi.fn(() => ({
        limit: vi.fn(async () => {
          if (mocks.selectError) throw mocks.selectError
          return mocks.selectQueue.shift() ?? []
        }),
      })),
    })),
  }))
  mocks.insert.mockImplementation((table: unknown) => ({
    values: vi.fn((values: Record<string, unknown>) => {
      mocks.inserts.push({ table, values })
      return {
        onConflictDoUpdate: vi.fn(async (conflict: unknown) => {
          mocks.conflict = conflict
        }),
      }
    }),
  }))
  mocks.update.mockImplementation((table: unknown) => ({
    set: vi.fn((values: Record<string, unknown>) => ({
      where: vi.fn(async (condition: unknown) => {
        mocks.updates.push({ table, values, condition })
      }),
    })),
  }))
  vi.resetModules()
  store = await import('./authorize-gate-store')
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('ensureAuthorizeGateSchema', () => {
  it('runs idempotent DDL once and retries after failures', async () => {
    await store.ensureAuthorizeGateSchema()
    await store.ensureAuthorizeGateSchema()
    expect(mocks.execute).toHaveBeenCalledTimes(3)
    expect(String(mocks.execute.mock.calls[0][0])).toContain('CREATE TABLE IF NOT EXISTS')
    expect(String(mocks.execute.mock.calls[1][0])).toContain('CREATE UNIQUE INDEX IF NOT EXISTS')
    expect(String(mocks.execute.mock.calls[2][0])).toContain('CREATE INDEX IF NOT EXISTS')

    vi.resetModules()
    const fresh = await import('./authorize-gate-store')
    mocks.execute.mockClear()
    mocks.executeError = new Error('db locked')
    await expect(fresh.ensureAuthorizeGateSchema()).resolves.toBeUndefined()
    expect(mocks.execute).toHaveBeenCalledTimes(1)
    mocks.executeError = null
    await expect(fresh.ensureAuthorizeGateSchema()).resolves.toBeUndefined()
    expect(mocks.execute).toHaveBeenCalledTimes(4)
  })

  it('is a no-op in the browser', async () => {
    vi.stubGlobal('window', {})
    await expect(store.ensureAuthorizeGateSchema()).resolves.toBeUndefined()
    expect(mocks.execute).not.toHaveBeenCalled()
  })
})

describe('getAuthorizeGateRow', () => {
  it('returns null for invalid identifiers or browser contexts', async () => {
    await expect(store.getAuthorizeGateRow('', 'session')).resolves.toBeNull()
    await expect(store.getAuthorizeGateRow('user', '')).resolves.toBeNull()
    vi.stubGlobal('window', {})
    await expect(store.getAuthorizeGateRow('user', 'session')).resolves.toBeNull()
    expect(mocks.select).not.toHaveBeenCalled()
  })

  it('maps rows and filters unknown methods', async () => {
    mocks.selectQueue.push([row()])
    await expect(store.getAuthorizeGateRow('user-1', 'session-1')).resolves.toEqual(row())
    mocks.selectQueue.push([row({ method: 'bogus' })])
    await expect(store.getAuthorizeGateRow('user-1', 'session-1')).resolves.toMatchObject({
      method: null,
    })
    mocks.selectQueue.push([row({ method: 'telegram_code' })])
    await expect(store.getAuthorizeGateRow('user-1', 'session-1')).resolves.toMatchObject({
      method: 'telegram_code',
    })
    mocks.selectQueue.push([])
    await expect(store.getAuthorizeGateRow('user-1', 'session-1')).resolves.toBeNull()
  })

  it('returns null when the query fails', async () => {
    mocks.selectError = new Error('db down')
    await expect(store.getAuthorizeGateRow('user-1', 'session-1')).resolves.toBeNull()
  })
})

describe('freshness checks', () => {
  it('checks the exact user/session expiration row', async () => {
    await expect(store.isAuthorizeGateFresh(null, 'session')).resolves.toBe(false)
    await expect(store.isAuthorizeGateFresh('user', null)).resolves.toBe(false)

    mocks.selectQueue.push([])
    await expect(store.isAuthorizeGateFresh('user-1', 'session-1')).resolves.toBe(false)

    mocks.selectQueue.push([row({ expiresAt: null })])
    await expect(store.isAuthorizeGateFresh('user-1', 'session-1')).resolves.toBe(false)

    mocks.selectQueue.push([row({ expiresAt: 'not-a-date' })])
    await expect(store.isAuthorizeGateFresh('user-1', 'session-1')).resolves.toBe(false)

    mocks.selectQueue.push([row({ expiresAt: '2026-03-01T11:59:59.999Z' })])
    await expect(store.isAuthorizeGateFresh('user-1', 'session-1')).resolves.toBe(false)

    mocks.selectQueue.push([row({ expiresAt: '2026-03-01T12:00:00.001Z' })])
    await expect(store.isAuthorizeGateFresh('user-1', 'session-1')).resolves.toBe(true)
  })

  it('checks any fresh verification for a user', async () => {
    await expect(store.isAuthorizeGateFreshForUser(null)).resolves.toBe(false)
    mocks.selectQueue.push([{ expiresAt: '2026-03-01T13:00:00.000Z' }])
    await expect(store.isAuthorizeGateFreshForUser('user-1')).resolves.toBe(true)
    mocks.selectQueue.push([])
    await expect(store.isAuthorizeGateFreshForUser('user-1')).resolves.toBe(false)
    mocks.selectError = new Error('down')
    await expect(store.isAuthorizeGateFreshForUser('user-1')).resolves.toBe(false)

    vi.stubGlobal('window', {})
    await expect(store.isAuthorizeGateFreshForUser('user-1')).resolves.toBe(false)
  })
})

describe('getAuthorizeGateAttemptState', () => {
  it('defaults missing rows to full attempts', async () => {
    mocks.selectQueue.push([])
    await expect(store.getAuthorizeGateAttemptState('user-1', 'session-1')).resolves.toEqual({
      retryAfterSeconds: 0,
      attemptsRemaining: 6,
      lockedUntil: null,
    })
  })

  it('reports active locks, expired locks, and attempt windows', async () => {
    const activeLock = new Date(NOW.getTime() + 90_500).toISOString()
    mocks.selectQueue.push([row({ lockedUntil: activeLock, failedAttempts: 4 })])
    await expect(store.getAuthorizeGateAttemptState('user-1', 'session-1')).resolves.toEqual({
      retryAfterSeconds: 91,
      attemptsRemaining: 0,
      lockedUntil: activeLock,
    })

    mocks.selectQueue.push([
      row({
        lockedUntil: '2026-03-01T11:00:00.000Z',
        failedAttempts: 2,
        attemptWindowStartedAt: '2026-03-01T11:59:00.000Z',
      }),
    ])
    await expect(store.getAuthorizeGateAttemptState('user-1', 'session-1')).resolves.toEqual({
      retryAfterSeconds: 0,
      attemptsRemaining: 4,
      lockedUntil: null,
    })

    mocks.selectQueue.push([
      row({
        lockedUntil: 'invalid',
        failedAttempts: 2,
        attemptWindowStartedAt: '2026-03-01T11:00:00.000Z',
      }),
    ])
    await expect(store.getAuthorizeGateAttemptState('user-1', 'session-1')).resolves.toEqual({
      retryAfterSeconds: 0,
      attemptsRemaining: 6,
      lockedUntil: null,
    })

    mocks.selectQueue.push([row({ failedAttempts: 2, attemptWindowStartedAt: null })])
    await expect(store.getAuthorizeGateAttemptState('user-1', 'session-1')).resolves.toEqual({
      retryAfterSeconds: 0,
      attemptsRemaining: 6,
      lockedUntil: null,
    })
  })
})

describe('registerAuthorizeGateFailure', () => {
  it('returns a default state for invalid identifiers or browser contexts', async () => {
    await expect(store.registerAuthorizeGateFailure('', 'session')).resolves.toEqual({
      retryAfterSeconds: 0,
      attemptsRemaining: 0,
      lockedUntil: null,
    })
    vi.stubGlobal('window', {})
    await expect(store.registerAuthorizeGateFailure('user', 'session')).resolves.toEqual({
      retryAfterSeconds: 0,
      attemptsRemaining: 0,
      lockedUntil: null,
    })
    expect(mocks.insert).not.toHaveBeenCalled()
  })

  it('inserts a first failure row with encoded id', async () => {
    mocks.selectQueue.push([])
    await expect(store.registerAuthorizeGateFailure('user/1', 'session/1')).resolves.toEqual({
      retryAfterSeconds: 0,
      attemptsRemaining: 5,
      lockedUntil: null,
    })
    expect(mocks.inserts).toHaveLength(1)
    expect(mocks.inserts[0].values).toEqual({
      id: 'user%2F1:session%2F1',
      userId: 'user/1',
      sessionId: 'session/1',
      verifiedAt: null,
      expiresAt: null,
      method: null,
      failedAttempts: 1,
      attemptWindowStartedAt: NOW.toISOString(),
      lockedUntil: null,
      updatedAt: NOW.toISOString(),
    })
  })

  it('increments attempts in an active window and preserves window start', async () => {
    const windowStart = '2026-03-01T11:59:00.000Z'
    mocks.selectQueue.push([
      row({ failedAttempts: 2, attemptWindowStartedAt: windowStart }),
    ])
    await expect(store.registerAuthorizeGateFailure('user-1', 'session-1')).resolves.toEqual({
      retryAfterSeconds: 0,
      attemptsRemaining: 3,
      lockedUntil: null,
    })
    expect(mocks.updates).toHaveLength(1)
    expect(mocks.updates[0]).toMatchObject({
      values: {
        failedAttempts: 3,
        attemptWindowStartedAt: windowStart,
        lockedUntil: null,
        updatedAt: NOW.toISOString(),
      },
    })
    expect(mocks.inserts).toHaveLength(0)
  })

  it('locks out and resets the counter on the sixth failure', async () => {
    const expectedLock = new Date(NOW.getTime() + 120_000).toISOString()
    mocks.selectQueue.push([
      row({ failedAttempts: 5, attemptWindowStartedAt: '2026-03-01T11:59:00.000Z' }),
    ])
    await expect(store.registerAuthorizeGateFailure('user-1', 'session-1')).resolves.toEqual({
      retryAfterSeconds: 120,
      attemptsRemaining: 0,
      lockedUntil: expectedLock,
    })
    expect(mocks.updates[0].values).toEqual({
      failedAttempts: 0,
      attemptWindowStartedAt: null,
      lockedUntil: expectedLock,
      updatedAt: NOW.toISOString(),
    })
  })

  it('resets expired attempt windows', async () => {
    mocks.selectQueue.push([
      row({ failedAttempts: 4, attemptWindowStartedAt: '2026-03-01T11:00:00.000Z' }),
    ])
    await expect(store.registerAuthorizeGateFailure('user-1', 'session-1')).resolves.toEqual({
      retryAfterSeconds: 0,
      attemptsRemaining: 5,
      lockedUntil: null,
    })
    expect(mocks.updates[0].values).toMatchObject({
      failedAttempts: 1,
      attemptWindowStartedAt: NOW.toISOString(),
    })
  })
})

describe('markAuthorizeGateVerified', () => {
  it('rejects invalid identifiers or browser contexts', async () => {
    await expect(store.markAuthorizeGateVerified('', 'session', 'passkey')).rejects.toThrow(
      'Cannot record authorization verification.',
    )
    vi.stubGlobal('window', {})
    await expect(
      store.markAuthorizeGateVerified('user', 'session', 'passkey'),
    ).rejects.toThrow('Cannot record authorization verification.')
  })

  it('upserts a verified gate row with TTL', async () => {
    const result = await store.markAuthorizeGateVerified('user-1', 'session-1', 'two_factor')
    const expiresAt = new Date(NOW.getTime() + 2 * 60 * 60 * 1000).toISOString()
    expect(result).toEqual({ verifiedAt: NOW.toISOString(), expiresAt })
    expect(mocks.inserts[0].values).toEqual({
      id: 'user-1:session-1',
      userId: 'user-1',
      sessionId: 'session-1',
      verifiedAt: NOW.toISOString(),
      expiresAt,
      method: 'two_factor',
      failedAttempts: 0,
      attemptWindowStartedAt: null,
      lockedUntil: null,
      updatedAt: NOW.toISOString(),
    })
    expect(mocks.conflict).toEqual({
      target: (mocks.schema.authorizeGateVerifications as any).id,
      set: {
        verifiedAt: NOW.toISOString(),
        expiresAt,
        method: 'two_factor',
        failedAttempts: 0,
        attemptWindowStartedAt: null,
        lockedUntil: null,
        updatedAt: NOW.toISOString(),
      },
    })
  })
})
