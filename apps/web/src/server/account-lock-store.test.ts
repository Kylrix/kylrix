import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  execute: vi.fn(),
  select: vi.fn(),
  insert: vi.fn(),
  delete: vi.fn(),
  update: vi.fn(),
}))

vi.mock('drizzle-orm', () => ({
  eq: vi.fn((left: unknown, right: unknown) => ({ op: 'eq', left, right })),
}))
const schema = vi.hoisted(() => ({
  accountLockdowns: {
    userId: 'accountLockdowns.userId',
    lockedAt: 'accountLockdowns.lockedAt',
    lockedBySessionId: 'accountLockdowns.lockedBySessionId',
    failedAttempts: 'accountLockdowns.failedAttempts',
    attemptWindowStartedAt: 'accountLockdowns.attemptWindowStartedAt',
    lockedUntil: 'accountLockdowns.lockedUntil',
    updatedAt: 'accountLockdowns.updatedAt',
  },
}))
vi.mock('./db/schema', () => schema)
vi.mock('./db/client', () => ({
  db: {
    $client: { execute: mocks.execute },
    select: mocks.select,
    insert: mocks.insert,
    delete: mocks.delete,
    update: mocks.update,
  },
}))

import type * as LockStore from './account-lock-store'

const globals = globalThis as unknown as { window?: unknown }

function mockSelectRows(rows: unknown[]) {
  mocks.select.mockReturnValue({
    from: vi.fn(() => ({
      where: vi.fn(() => ({
        limit: vi.fn(async () => rows),
      })),
    })),
  })
}

function mockUpdate(result: Promise<unknown> = Promise.resolve(undefined)) {
  const where = vi.fn(() => result)
  const set = vi.fn(() => ({ where }))
  mocks.update.mockReturnValue({ set })
  return { set, where }
}

beforeEach(async () => {
  vi.clearAllMocks()
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-03-01T00:00:00.000Z'))
  mocks.execute.mockResolvedValue(undefined)
  mocks.select.mockReset()
  mocks.update.mockReset()
  mocks.insert.mockReset()
  mocks.delete.mockReset()
  vi.resetModules()
})

afterEach(() => {
  delete globals.window
  vi.useRealTimers()
})

async function load(): Promise<typeof LockStore> {
  return import('./account-lock-store')
}

const row = {
  userId: 'user-1',
  lockedAt: '2026-01-01T00:00:00.000Z',
  lockedBySessionId: 'session-1',
  failedAttempts: 0,
  attemptWindowStartedAt: null,
  lockedUntil: null,
  updatedAt: '2026-01-01T00:00:00.000Z',
}

describe('account lock schema and lookups', () => {
  it('shares schema setup and retries after failures', async () => {
    mocks.execute.mockRejectedValueOnce(new Error('db down'))
    const store = await load()
    const first = store.ensureAccountLockSchema()
    const second = store.ensureAccountLockSchema()
    expect(second).toBe(first)
    await first
    await vi.waitFor(async () => {
      await store.ensureAccountLockSchema()
      expect(mocks.execute).toHaveBeenCalledTimes(2)
    })
    await store.ensureAccountLockSchema()
    expect(mocks.execute).toHaveBeenCalledTimes(2)
    expect(mocks.execute).toHaveBeenCalledWith(
      expect.stringContaining('CREATE TABLE IF NOT EXISTS account_lockdowns'),
    )
  })

  it('treats browser execution as a no-op', async () => {
    globals.window = {}
    const store = await load()
    await expect(store.ensureAccountLockSchema()).resolves.toBeUndefined()
    await expect(store.getAccountLockdown('user-1')).resolves.toBeNull()
    await expect(store.isUserLocked('user-1')).resolves.toBe(false)
    await store.lockAccount('user-1', null)
    await store.clearAccountLockdown('user-1')
    await expect(store.registerUnlockFailure('user-1')).resolves.toEqual({
      retryAfterSeconds: 0,
      attemptsRemaining: 0,
      lockedUntil: null,
    })
    await store.resetUnlockFailures('user-1')
    expect(mocks.execute).not.toHaveBeenCalled()
  })

  it('reads lockdown rows and handles failures', async () => {
    const store = await load()
    await expect(store.getAccountLockdown('')).resolves.toBeNull()
    await expect(store.isUserLocked(null)).resolves.toBe(false)
    await expect(store.isUserLocked('')).resolves.toBe(false)

    mockSelectRows([row])
    await expect(store.getAccountLockdown('user-1')).resolves.toEqual(row)
    await expect(store.isUserLocked('user-1')).resolves.toBe(true)

    mockSelectRows([])
    await expect(store.isUserLocked('user-1')).resolves.toBe(false)

    mocks.select.mockImplementation(() => {
      throw new Error('select failed')
    })
    await expect(store.getAccountLockdown('user-1')).resolves.toBeNull()
  })

  it('locks and clears accounts', async () => {
    const values = vi.fn(() => ({ onConflictDoUpdate: vi.fn(async () => undefined) }))
    mocks.insert.mockReturnValue({ values })
    const delWhere = vi.fn(async () => undefined)
    mocks.delete.mockReturnValue({ where: delWhere })

    const store = await load()
    await store.lockAccount('', null)
    expect(mocks.insert).not.toHaveBeenCalled()

    await store.lockAccount('user-1', 'session-1')
    expect(values).toHaveBeenCalledWith({
      userId: 'user-1',
      lockedAt: '2026-03-01T00:00:00.000Z',
      lockedBySessionId: 'session-1',
      failedAttempts: 0,
      attemptWindowStartedAt: null,
      lockedUntil: null,
      updatedAt: '2026-03-01T00:00:00.000Z',
    })
    const conflict = values.mock.results[0].value.onConflictDoUpdate
    expect(conflict).toHaveBeenCalledWith({
      target: schema.accountLockdowns.userId,
      set: {
        lockedAt: '2026-03-01T00:00:00.000Z',
        lockedBySessionId: 'session-1',
        failedAttempts: 0,
        attemptWindowStartedAt: null,
        lockedUntil: null,
        updatedAt: '2026-03-01T00:00:00.000Z',
      },
    })

    await store.clearAccountLockdown('')
    expect(mocks.delete).not.toHaveBeenCalled()
    await store.clearAccountLockdown('user-1')
    expect(delWhere).toHaveBeenCalledWith(expect.objectContaining({ op: 'eq' }))
  })
})

describe('unlock attempt state', () => {
  const now = Date.parse('2026-03-01T00:00:00.000Z')

  it('reports defaults without a row', async () => {
    mockSelectRows([])
    const store = await load()
    await expect(store.getUnlockAttemptState('user-1')).resolves.toEqual({
      retryAfterSeconds: 0,
      attemptsRemaining: 6,
      lockedUntil: null,
    })
  })

  it('reports active cooldowns and falls back to window accounting', async () => {
    const store = await load()
    mockSelectRows([
      {
        ...row,
        lockedUntil: new Date(now + 90_500).toISOString(),
      },
    ])
    await expect(store.getUnlockAttemptState('user-1')).resolves.toEqual({
      retryAfterSeconds: 91,
      attemptsRemaining: 0,
      lockedUntil: new Date(now + 90_500).toISOString(),
    })

    mockSelectRows([
      {
        ...row,
        failedAttempts: 2,
        attemptWindowStartedAt: new Date(now - 60_000).toISOString(),
        lockedUntil: new Date(now - 1000).toISOString(),
      },
    ])
    await expect(store.getUnlockAttemptState('user-1')).resolves.toEqual({
      retryAfterSeconds: 0,
      attemptsRemaining: 4,
      lockedUntil: null,
    })

    mockSelectRows([
      {
        ...row,
        failedAttempts: 2,
        attemptWindowStartedAt: null,
        lockedUntil: null,
      },
    ])
    await expect(store.getUnlockAttemptState('user-1')).resolves.toEqual({
      retryAfterSeconds: 0,
      attemptsRemaining: 6,
      lockedUntil: null,
    })

    mockSelectRows([
      {
        ...row,
        failedAttempts: 9,
        attemptWindowStartedAt: new Date(now - 10 * 60_000).toISOString(),
        lockedUntil: 'not-a-date',
      },
    ])
    await expect(store.getUnlockAttemptState('user-1')).resolves.toEqual({
      retryAfterSeconds: 0,
      attemptsRemaining: 6,
      lockedUntil: null,
    })

    mockSelectRows([
      {
        ...row,
        failedAttempts: 9,
        attemptWindowStartedAt: new Date(now - 60_000).toISOString(),
        lockedUntil: 'not-a-date',
      },
    ])
    await expect(store.getUnlockAttemptState('user-1')).resolves.toEqual({
      retryAfterSeconds: 0,
      attemptsRemaining: 0,
      lockedUntil: null,
    })
  })

  it('registers failures, starts windows, and enters cooldown', async () => {
    const store = await load()
    await expect(store.registerUnlockFailure('')).resolves.toEqual({
      retryAfterSeconds: 0,
      attemptsRemaining: 0,
      lockedUntil: null,
    })

    mockSelectRows([])
    await expect(store.registerUnlockFailure('user-1')).resolves.toEqual({
      retryAfterSeconds: 0,
      attemptsRemaining: 0,
      lockedUntil: null,
    })
    expect(mocks.update).not.toHaveBeenCalled()

    mockSelectRows([
      {
        ...row,
        failedAttempts: 1,
        attemptWindowStartedAt: new Date(now - 60_000).toISOString(),
      },
    ])
    let update = mockUpdate()
    await expect(store.registerUnlockFailure('user-1')).resolves.toEqual({
      retryAfterSeconds: 0,
      attemptsRemaining: 4,
      lockedUntil: null,
    })
    expect(update.set).toHaveBeenCalledWith({
      failedAttempts: 2,
      attemptWindowStartedAt: new Date(now - 60_000).toISOString(),
      lockedUntil: null,
      updatedAt: '2026-03-01T00:00:00.000Z',
    })

    mockSelectRows([
      {
        ...row,
        failedAttempts: 5,
        attemptWindowStartedAt: new Date(now - 60_000).toISOString(),
      },
    ])
    update = mockUpdate()
    const cooldownUntil = new Date(now + 2 * 60_000).toISOString()
    await expect(store.registerUnlockFailure('user-1')).resolves.toEqual({
      retryAfterSeconds: 120,
      attemptsRemaining: 0,
      lockedUntil: cooldownUntil,
    })
    expect(update.set).toHaveBeenCalledWith({
      failedAttempts: 0,
      attemptWindowStartedAt: null,
      lockedUntil: cooldownUntil,
      updatedAt: '2026-03-01T00:00:00.000Z',
    })

    mockSelectRows([
      {
        ...row,
        failedAttempts: 0,
        attemptWindowStartedAt: null,
        lockedUntil: null,
      },
    ])
    update = mockUpdate()
    await expect(store.registerUnlockFailure('user-1')).resolves.toEqual({
      retryAfterSeconds: 0,
      attemptsRemaining: 5,
      lockedUntil: null,
    })
    expect(update.set).toHaveBeenCalledWith({
      failedAttempts: 1,
      attemptWindowStartedAt: '2026-03-01T00:00:00.000Z',
      lockedUntil: null,
      updatedAt: '2026-03-01T00:00:00.000Z',
    })

    mockSelectRows([
      {
        ...row,
        failedAttempts: 3,
        attemptWindowStartedAt: new Date(now - 10 * 60_000).toISOString(),
      },
    ])
    update = mockUpdate()
    await expect(store.registerUnlockFailure('user-1')).resolves.toEqual({
      retryAfterSeconds: 0,
      attemptsRemaining: 5,
      lockedUntil: null,
    })
    expect(update.set).toHaveBeenCalledWith({
      failedAttempts: 1,
      attemptWindowStartedAt: '2026-03-01T00:00:00.000Z',
      lockedUntil: null,
      updatedAt: '2026-03-01T00:00:00.000Z',
    })
  })

  it('resets failures and swallows reset errors', async () => {
    const store = await load()
    await store.resetUnlockFailures('')
    expect(mocks.update).not.toHaveBeenCalled()

    const update = mockUpdate()
    await store.resetUnlockFailures('user-1')
    expect(update.set).toHaveBeenCalledWith({
      failedAttempts: 0,
      attemptWindowStartedAt: null,
      lockedUntil: null,
      updatedAt: '2026-03-01T00:00:00.000Z',
    })

    mockUpdate(Promise.reject(new Error('update failed')))
    await expect(store.resetUnlockFailures('user-1')).resolves.toBeUndefined()
  })
})
