import { ulid } from '@kylrix/protocol'
import { db } from './db/client'
import { resolveUserPlanContext, selfHostedUnlockEnabled } from './billing/entitlements'
import type { EntitlementTier } from './billing/entitlements'
import { TokenRateLimitError } from './pats'
import type { BearerAuth } from './pats'

export type RateLimitWindow = { perMinute: number; perDay: number }

export const UNVERIFIED_RATE_LIMITS: RateLimitWindow = { perMinute: 8, perDay: 125 }

export const TIER_RATE_LIMITS: Record<EntitlementTier, RateLimitWindow> = {
  FREE: { perMinute: 30, perDay: 500 },
  CONTRIBUTOR: { perMinute: 600, perDay: 50_000 },
  PRO: { perMinute: 600, perDay: 50_000 },
  TEAMS: { perMinute: 3_000, perDay: 500_000 },
  ORG: { perMinute: 3_000, perDay: 500_000 },
  LIFETIME: { perMinute: 3_000, perDay: 500_000 },
}

export function rateLimitsForTier(tier: EntitlementTier): RateLimitWindow {
  const limits = (TIER_RATE_LIMITS as Partial<Record<string, RateLimitWindow>>)[tier]
  return limits ?? TIER_RATE_LIMITS.FREE
}

let rateSchemaReady: Promise<void> | null = null

function ensureRateLimitSchema(): Promise<void> {
  if (!rateSchemaReady) {
    rateSchemaReady = (async () => {
      await db.$client.execute(`CREATE TABLE IF NOT EXISTS api_user_rate_state (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL UNIQUE,
        minute_key TEXT NOT NULL,
        minute_count INTEGER DEFAULT 0,
        hour_key TEXT NOT NULL,
        hour_count INTEGER DEFAULT 0,
        updated_at TEXT
      )`)
      await db.$client.execute(`CREATE TABLE IF NOT EXISTS pat_rate_state (
        id TEXT PRIMARY KEY,
        pat_id TEXT NOT NULL UNIQUE,
        user_id TEXT NOT NULL,
        minute_key TEXT NOT NULL,
        minute_count INTEGER DEFAULT 0,
        hour_key TEXT NOT NULL,
        hour_count INTEGER DEFAULT 0,
        updated_at TEXT
      )`)
      await db.$client.execute(`CREATE INDEX IF NOT EXISTS idx_pat_rate_state_user ON pat_rate_state(user_id)`)
    })().catch((error) => {
      rateSchemaReady = null
      throw error
    })
  }
  return rateSchemaReady
}

type RateCounters = { minuteCount: number; dayCount: number }

async function incrementPatCounters(
  patId: string,
  userId: string,
  minuteKey: string,
  dayKey: string,
  nowIso: string,
): Promise<RateCounters> {
  const result = await db.$client.execute({
    sql: `INSERT INTO pat_rate_state
      (id, pat_id, user_id, minute_key, minute_count, hour_key, hour_count, updated_at)
      VALUES (?, ?, ?, ?, 1, ?, 1, ?)
      ON CONFLICT(pat_id) DO UPDATE SET
        user_id = excluded.user_id,
        minute_count = CASE WHEN pat_rate_state.minute_key = excluded.minute_key THEN pat_rate_state.minute_count + 1 ELSE 1 END,
        minute_key = excluded.minute_key,
        hour_count = CASE WHEN pat_rate_state.hour_key = excluded.hour_key THEN pat_rate_state.hour_count + 1 ELSE 1 END,
        hour_key = excluded.hour_key,
        updated_at = excluded.updated_at
      RETURNING minute_count, hour_count`,
    args: [ulid(), patId, userId, minuteKey, dayKey, nowIso],
  })
  const row = result.rows.at(0)
  return {
    minuteCount: Number(row?.minute_count ?? 1),
    dayCount: Number(row?.hour_count ?? 1),
  }
}

async function incrementUserCounters(
  userId: string,
  minuteKey: string,
  dayKey: string,
  nowIso: string,
): Promise<RateCounters> {
  const result = await db.$client.execute({
    sql: `INSERT INTO api_user_rate_state
      (id, user_id, minute_key, minute_count, hour_key, hour_count, updated_at)
      VALUES (?, ?, ?, 1, ?, 1, ?)
      ON CONFLICT(user_id) DO UPDATE SET
        minute_count = CASE WHEN api_user_rate_state.minute_key = excluded.minute_key THEN api_user_rate_state.minute_count + 1 ELSE 1 END,
        minute_key = excluded.minute_key,
        hour_count = CASE WHEN api_user_rate_state.hour_key = excluded.hour_key THEN api_user_rate_state.hour_count + 1 ELSE 1 END,
        hour_key = excluded.hour_key,
        updated_at = excluded.updated_at
      RETURNING minute_count, hour_count`,
    args: [ulid(), userId, minuteKey, dayKey, nowIso],
  })
  const row = result.rows.at(0)
  return {
    minuteCount: Number(row?.minute_count ?? 1),
    dayCount: Number(row?.hour_count ?? 1),
  }
}

function pad2(value: number): string {
  return String(value).padStart(2, '0')
}

function rateKeys(now: Date): { minuteKey: string; dayKey: string; minuteRetryAfter: number; dayRetryAfter: number } {
  const year = now.getUTCFullYear()
  const month = pad2(now.getUTCMonth() + 1)
  const day = pad2(now.getUTCDate())
  const hour = pad2(now.getUTCHours())
  const minute = pad2(now.getUTCMinutes())
  const seconds = now.getUTCSeconds()
  const secondsIntoDay = now.getUTCHours() * 3600 + now.getUTCMinutes() * 60 + seconds
  return {
    minuteKey: `${year}${month}${day}${hour}${minute}`,
    dayKey: `${year}${month}${day}`,
    minuteRetryAfter: Math.max(1, 60 - seconds),
    dayRetryAfter: Math.max(1, 86400 - secondsIntoDay),
  }
}

export async function getUserDailyUsage(userId: string, now = new Date()): Promise<number> {
  const dayKey = rateKeys(now).dayKey
  try {
    await ensureRateLimitSchema()
    const result = await db.$client.execute({
      sql: `SELECT
        COALESCE((SELECT SUM(hour_count) FROM api_user_rate_state WHERE user_id = ? AND hour_key = ?), 0)
        + COALESCE((SELECT SUM(hour_count) FROM pat_rate_state WHERE user_id = ? AND hour_key = ?), 0) AS used`,
      args: [userId, dayKey, userId, dayKey],
    })
    return Number(result.rows.at(0)?.used ?? 0)
  } catch (error) {
    console.warn(
      '[rate-limit] Failed to read daily usage:',
      error instanceof Error ? error.message : String(error),
    )
    return 0
  }
}

export async function enforceApiRateLimit(auth: BearerAuth): Promise<void> {
  if (selfHostedUnlockEnabled()) return
  const context = await resolveUserPlanContext(auth.userId)
  const unverified = !context.emailVerified
  const limits = unverified ? UNVERIFIED_RATE_LIMITS : rateLimitsForTier(context.tier)
  const now = new Date()
  const keys = rateKeys(now)
  try {
    await ensureRateLimitSchema()
    const usePat = auth.kind !== 'oauth' && Boolean(auth.tokenId)
    const counters = usePat
      ? await incrementPatCounters(auth.tokenId, auth.userId, keys.minuteKey, keys.dayKey, now.toISOString())
      : await incrementUserCounters(auth.userId, keys.minuteKey, keys.dayKey, now.toISOString())
    if (counters.minuteCount > limits.perMinute) {
      throw new TokenRateLimitError(
        unverified
          ? `Unverified actors are limited to ${limits.perMinute} requests per minute. Verify an email to unlock standard rate limits.`
          : `Rate limit exceeded: ${limits.perMinute} requests per minute on your plan. Upgrade for higher limits.`,
        'RATE_LIMITED',
        keys.minuteRetryAfter,
      )
    }
    if (counters.dayCount > limits.perDay) {
      throw new TokenRateLimitError(
        unverified
          ? `Unverified actors are limited to ${limits.perDay} requests per day. Verify an email to unlock standard rate limits.`
          : `Rate limit exceeded: ${limits.perDay} requests per day on your plan. Upgrade for higher limits.`,
        'USAGE_EXCEEDED',
        keys.dayRetryAfter,
      )
    }
  } catch (error) {
    if (error instanceof TokenRateLimitError) throw error
    console.warn('[rate-limit] Failed to enforce API rate limit:', error instanceof Error ? error.message : String(error))
  }
}
