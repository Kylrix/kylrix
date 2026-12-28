import { eq } from 'drizzle-orm'
import { db } from './db/client'
import { accountLockdowns } from './db/schema'

export type AccountLockdownRow = {
  userId: string
  lockedAt: string
  lockedBySessionId: string | null
  failedAttempts: number
  attemptWindowStartedAt: string | null
  lockedUntil: string | null
  updatedAt: string
}

const MAX_FAILED_ATTEMPTS = 6
const ATTEMPT_WINDOW_MS = 5 * 60 * 1000
const ATTEMPT_COOLDOWN_MS = 2 * 60 * 1000

const LOCK_CACHE_TTL_MS = 15_000
const LOCK_CACHE_MAX = 5_000
const lockCache = new Map<string, { locked: boolean; expiresAt: number }>()

let schemaPromise: Promise<void> | null = null

async function migrateSchema(): Promise<void> {
  await db.$client.execute(`CREATE TABLE IF NOT EXISTS account_lockdowns (
    user_id TEXT PRIMARY KEY,
    locked_at TEXT NOT NULL,
    locked_by_session_id TEXT,
    failed_attempts INTEGER NOT NULL DEFAULT 0,
    attempt_window_started_at TEXT,
    locked_until TEXT,
    updated_at TEXT NOT NULL
  )`)
}

export function ensureAccountLockSchema(): Promise<void> {
  if (typeof window !== 'undefined') return Promise.resolve()
  if (!schemaPromise) {
    schemaPromise = migrateSchema().catch(() => {
      schemaPromise = null
    })
  }
  return schemaPromise
}

export async function getAccountLockdown(userId: string): Promise<AccountLockdownRow | null> {
  if (typeof window !== 'undefined' || !userId) return null
  await ensureAccountLockSchema()
  try {
    const row = (
      await db.select().from(accountLockdowns).where(eq(accountLockdowns.userId, userId)).limit(1)
    ).at(0)
    return row ?? null
  } catch {
    return null
  }
}

export async function isUserLocked(userId: string | null | undefined): Promise<boolean> {
  if (!userId || typeof window !== 'undefined') return false
  const now = Date.now()
  const cached = lockCache.get(userId)
  if (cached && cached.expiresAt > now) return cached.locked
  const locked = Boolean(await getAccountLockdown(userId))
  if (lockCache.size >= LOCK_CACHE_MAX) {
    for (const [key, entry] of lockCache) {
      if (entry.expiresAt <= now) lockCache.delete(key)
    }
    if (lockCache.size >= LOCK_CACHE_MAX) lockCache.clear()
  }
  lockCache.set(userId, { locked, expiresAt: now + LOCK_CACHE_TTL_MS })
  return locked
}

export async function lockAccount(userId: string, currentSessionId: string | null): Promise<void> {
  if (typeof window !== 'undefined' || !userId) return
  await ensureAccountLockSchema()
  lockCache.set(userId, { locked: true, expiresAt: Date.now() + LOCK_CACHE_TTL_MS })
  const now = new Date().toISOString()
  await db
    .insert(accountLockdowns)
    .values({
      userId,
      lockedAt: now,
      lockedBySessionId: currentSessionId,
      failedAttempts: 0,
      attemptWindowStartedAt: null,
      lockedUntil: null,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: accountLockdowns.userId,
      set: {
        lockedAt: now,
        lockedBySessionId: currentSessionId,
        failedAttempts: 0,
        attemptWindowStartedAt: null,
        lockedUntil: null,
        updatedAt: now,
      },
    })
}

export async function clearAccountLockdown(userId: string): Promise<void> {
  if (typeof window !== 'undefined' || !userId) return
  await ensureAccountLockSchema()
  await db.delete(accountLockdowns).where(eq(accountLockdowns.userId, userId))
  lockCache.set(userId, { locked: false, expiresAt: Date.now() + LOCK_CACHE_TTL_MS })
}

export type AttemptState = {
  retryAfterSeconds: number
  attemptsRemaining: number
  lockedUntil: string | null
}

export async function getUnlockAttemptState(userId: string): Promise<AttemptState> {
  const row = await getAccountLockdown(userId)
  if (!row) return { retryAfterSeconds: 0, attemptsRemaining: MAX_FAILED_ATTEMPTS, lockedUntil: null }
  const now = Date.now()
  if (row.lockedUntil) {
    const until = new Date(row.lockedUntil).getTime()
    if (Number.isFinite(until) && until > now) {
      return {
        retryAfterSeconds: Math.ceil((until - now) / 1000),
        attemptsRemaining: 0,
        lockedUntil: row.lockedUntil,
      }
    }
  }
  const windowStart = row.attemptWindowStartedAt
    ? new Date(row.attemptWindowStartedAt).getTime()
    : 0
  const inWindow = Number.isFinite(windowStart) && now - windowStart < ATTEMPT_WINDOW_MS
  const attempts = inWindow ? row.failedAttempts : 0
  return {
    retryAfterSeconds: 0,
    attemptsRemaining: Math.max(0, MAX_FAILED_ATTEMPTS - attempts),
    lockedUntil: null,
  }
}

export async function registerUnlockFailure(userId: string): Promise<AttemptState> {
  if (typeof window !== 'undefined' || !userId) {
    return { retryAfterSeconds: 0, attemptsRemaining: 0, lockedUntil: null }
  }
  await ensureAccountLockSchema()
  const row = await getAccountLockdown(userId)
  if (!row) return { retryAfterSeconds: 0, attemptsRemaining: 0, lockedUntil: null }
  const now = Date.now()
  const nowIso = new Date(now).toISOString()
  const windowStart = row.attemptWindowStartedAt
    ? new Date(row.attemptWindowStartedAt).getTime()
    : 0
  const inWindow = Number.isFinite(windowStart) && now - windowStart < ATTEMPT_WINDOW_MS
  const failedAttempts = (inWindow ? row.failedAttempts : 0) + 1
  const cooldown = failedAttempts >= MAX_FAILED_ATTEMPTS
  const lockedUntil = cooldown ? new Date(now + ATTEMPT_COOLDOWN_MS).toISOString() : null
  const nextWindowStart = inWindow ? row.attemptWindowStartedAt : nowIso
  await db
    .update(accountLockdowns)
    .set({
      failedAttempts: cooldown ? 0 : failedAttempts,
      attemptWindowStartedAt: cooldown ? null : nextWindowStart,
      lockedUntil,
      updatedAt: nowIso,
    })
    .where(eq(accountLockdowns.userId, userId))
  return {
    retryAfterSeconds: cooldown ? Math.ceil(ATTEMPT_COOLDOWN_MS / 1000) : 0,
    attemptsRemaining: cooldown ? 0 : Math.max(0, MAX_FAILED_ATTEMPTS - failedAttempts),
    lockedUntil,
  }
}

export async function resetUnlockFailures(userId: string): Promise<void> {
  if (typeof window !== 'undefined' || !userId) return
  await ensureAccountLockSchema()
  await db
    .update(accountLockdowns)
    .set({
      failedAttempts: 0,
      attemptWindowStartedAt: null,
      lockedUntil: null,
      updatedAt: new Date().toISOString(),
    })
    .where(eq(accountLockdowns.userId, userId))
    .catch(() => undefined)
}
