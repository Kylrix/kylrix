import { and, eq, gt } from 'drizzle-orm'
import { db } from './db/client'
import { authorizeGateVerifications } from './db/schema'

export type AuthorizeGateMethod =
  | 'passkey'
  | 'masterpass'
  | 'two_factor'
  | 'telegram_code'
  | 'email_code'

export type AuthorizeGateAttemptState = {
  retryAfterSeconds: number
  attemptsRemaining: number
  lockedUntil: string | null
}

export type AuthorizeGateRow = {
  userId: string
  sessionId: string
  verifiedAt: string | null
  expiresAt: string | null
  method: AuthorizeGateMethod | null
  failedAttempts: number
  attemptWindowStartedAt: string | null
  lockedUntil: string | null
  updatedAt: string
}

export const AUTHORIZE_GATE_TTL_MS = 2 * 60 * 60 * 1000
export const AUTHORIZE_GATE_WINDOW_SECONDS = Math.floor(AUTHORIZE_GATE_TTL_MS / 1000)
const MAX_FAILED_ATTEMPTS = 6
const ATTEMPT_WINDOW_MS = 5 * 60 * 1000
const ATTEMPT_COOLDOWN_MS = 2 * 60 * 1000

let schemaPromise: Promise<void> | null = null

async function migrateSchema(): Promise<void> {
  await db.$client.execute(`CREATE TABLE IF NOT EXISTS authorize_gate_verifications (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    session_id TEXT NOT NULL,
    verified_at TEXT,
    expires_at TEXT,
    method TEXT,
    failed_attempts INTEGER NOT NULL DEFAULT 0,
    attempt_window_started_at TEXT,
    locked_until TEXT,
    updated_at TEXT NOT NULL
  )`)
  await db.$client.execute(
    `CREATE UNIQUE INDEX IF NOT EXISTS authorize_gate_verifications_user_session_uidx ON authorize_gate_verifications(user_id, session_id)`,
  )
  await db.$client.execute(
    `CREATE INDEX IF NOT EXISTS authorize_gate_verifications_user_expires_idx ON authorize_gate_verifications(user_id, expires_at)`,
  )
}

export function ensureAuthorizeGateSchema(): Promise<void> {
  if (typeof window !== 'undefined') return Promise.resolve()
  if (!schemaPromise) {
    schemaPromise = migrateSchema().catch(() => {
      schemaPromise = null
    })
  }
  return schemaPromise
}

function gateId(userId: string, sessionId: string): string {
  return `${encodeURIComponent(userId)}:${encodeURIComponent(sessionId)}`
}

function isMethod(value: string | null): value is AuthorizeGateMethod {
  return (
    value === 'passkey' ||
    value === 'masterpass' ||
    value === 'two_factor' ||
    value === 'telegram_code' ||
    value === 'email_code'
  )
}

function toRow(row: typeof authorizeGateVerifications.$inferSelect): AuthorizeGateRow {
  return {
    userId: row.userId,
    sessionId: row.sessionId,
    verifiedAt: row.verifiedAt,
    expiresAt: row.expiresAt,
    method: row.method && isMethod(row.method) ? row.method : null,
    failedAttempts: row.failedAttempts,
    attemptWindowStartedAt: row.attemptWindowStartedAt,
    lockedUntil: row.lockedUntil,
    updatedAt: row.updatedAt,
  }
}

export async function getAuthorizeGateRow(
  userId: string,
  sessionId: string,
): Promise<AuthorizeGateRow | null> {
  if (!userId || !sessionId || typeof window !== 'undefined') return null
  await ensureAuthorizeGateSchema()
  try {
    const row = (
      await db
        .select()
        .from(authorizeGateVerifications)
        .where(
          and(
            eq(authorizeGateVerifications.userId, userId),
            eq(authorizeGateVerifications.sessionId, sessionId),
          ),
        )
        .limit(1)
    ).at(0)
    return row ? toRow(row) : null
  } catch {
    return null
  }
}

export async function isAuthorizeGateFresh(
  userId: string | null | undefined,
  sessionId: string | null | undefined,
): Promise<boolean> {
  if (!userId || !sessionId) return false
  const row = await getAuthorizeGateRow(userId, sessionId)
  if (!row?.expiresAt) return false
  const expires = new Date(row.expiresAt).getTime()
  return Number.isFinite(expires) && expires > Date.now()
}

export async function isAuthorizeGateFreshForUser(
  userId: string | null | undefined,
): Promise<boolean> {
  if (!userId || typeof window !== 'undefined') return false
  await ensureAuthorizeGateSchema()
  const now = new Date().toISOString()
  try {
    const rows = await db
      .select({ expiresAt: authorizeGateVerifications.expiresAt })
      .from(authorizeGateVerifications)
      .where(
        and(
          eq(authorizeGateVerifications.userId, userId),
          gt(authorizeGateVerifications.expiresAt, now),
        ),
      )
      .limit(1)
    return rows.length > 0
  } catch {
    return false
  }
}

export async function getAuthorizeGateAttemptState(
  userId: string,
  sessionId: string,
): Promise<AuthorizeGateAttemptState> {
  const row = await getAuthorizeGateRow(userId, sessionId)
  if (!row) {
    return { retryAfterSeconds: 0, attemptsRemaining: MAX_FAILED_ATTEMPTS, lockedUntil: null }
  }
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

export async function registerAuthorizeGateFailure(
  userId: string,
  sessionId: string,
): Promise<AuthorizeGateAttemptState> {
  if (!userId || !sessionId || typeof window !== 'undefined') {
    return { retryAfterSeconds: 0, attemptsRemaining: 0, lockedUntil: null }
  }
  await ensureAuthorizeGateSchema()
  const row = await getAuthorizeGateRow(userId, sessionId)
  const now = Date.now()
  const nowIso = new Date(now).toISOString()
  const windowStart = row?.attemptWindowStartedAt
    ? new Date(row.attemptWindowStartedAt).getTime()
    : 0
  const inWindow = Number.isFinite(windowStart) && now - windowStart < ATTEMPT_WINDOW_MS
  const failedAttempts = (inWindow ? (row?.failedAttempts ?? 0) : 0) + 1
  const cooldown = failedAttempts >= MAX_FAILED_ATTEMPTS
  const lockedUntil = cooldown ? new Date(now + ATTEMPT_COOLDOWN_MS).toISOString() : null
  const nextWindowStart = inWindow ? (row?.attemptWindowStartedAt ?? nowIso) : nowIso
  const values = {
    failedAttempts: cooldown ? 0 : failedAttempts,
    attemptWindowStartedAt: cooldown ? null : nextWindowStart,
    lockedUntil,
    updatedAt: nowIso,
  }
  if (row) {
    await db
      .update(authorizeGateVerifications)
      .set(values)
      .where(
        and(
          eq(authorizeGateVerifications.userId, userId),
          eq(authorizeGateVerifications.sessionId, sessionId),
        ),
      )
  } else {
    await db.insert(authorizeGateVerifications).values({
      id: gateId(userId, sessionId),
      userId,
      sessionId,
      verifiedAt: null,
      expiresAt: null,
      method: null,
      ...values,
    })
  }
  return {
    retryAfterSeconds: cooldown ? Math.ceil(ATTEMPT_COOLDOWN_MS / 1000) : 0,
    attemptsRemaining: cooldown ? 0 : Math.max(0, MAX_FAILED_ATTEMPTS - failedAttempts),
    lockedUntil,
  }
}

export async function markAuthorizeGateVerified(
  userId: string,
  sessionId: string,
  method: AuthorizeGateMethod,
): Promise<{ verifiedAt: string; expiresAt: string }> {
  if (!userId || !sessionId || typeof window !== 'undefined') {
    throw new Error('Cannot record authorization verification.')
  }
  await ensureAuthorizeGateSchema()
  const now = Date.now()
  const verifiedAt = new Date(now).toISOString()
  const expiresAt = new Date(now + AUTHORIZE_GATE_TTL_MS).toISOString()
  await db
    .insert(authorizeGateVerifications)
    .values({
      id: gateId(userId, sessionId),
      userId,
      sessionId,
      verifiedAt,
      expiresAt,
      method,
      failedAttempts: 0,
      attemptWindowStartedAt: null,
      lockedUntil: null,
      updatedAt: verifiedAt,
    })
    .onConflictDoUpdate({
      target: authorizeGateVerifications.id,
      set: {
        verifiedAt,
        expiresAt,
        method,
        failedAttempts: 0,
        attemptWindowStartedAt: null,
        lockedUntil: null,
        updatedAt: verifiedAt,
      },
    })
  return { verifiedAt, expiresAt }
}
