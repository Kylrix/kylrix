import { ulid } from '@kylrix/protocol'
import { db } from './db/client'
import { resolveUserPlanContext, selfHostedUnlockEnabled } from './billing/entitlements'
import type { EntitlementTier } from './billing/entitlements'
import { TokenRateLimitError } from './pats.server'
import type { BearerAuth } from './pats'
import { scheduleBackgroundTask } from './realtime'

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
    })().catch((error) => {
      rateSchemaReady = null
      throw error
    })
  }
  return rateSchemaReady
}

type RateCounters = { minuteCount: number; dayCount: number }

type RateState = {
  minuteKey: string
  dayKey: string
  minuteCount: number
  dayCount: number
  pendingMinute: number
  pendingDay: number
  loadedAt: number
  lastPersistAt: number
  hydrating: Promise<void> | null
  flushing: boolean
}

const RATE_STATE_MAX = 5_000
const RATE_FLUSH_INTERVAL_MS = 15_000
const RATE_FLUSH_BATCH = 10
const rateStates = new Map<string, RateState>()

async function hydrateUserCounters(
  userId: string,
  state: RateState,
): Promise<void> {
  const result = await db.$client.execute({
    sql: `SELECT minute_key, minute_count, hour_key, hour_count
      FROM api_user_rate_state
      WHERE user_id = ?`,
    args: [userId],
  })
  const row = result.rows.at(0)
  if (row) {
    state.minuteCount =
      row.minute_key === state.minuteKey ? Number(row.minute_count ?? 0) : 0
    state.dayCount =
      row.hour_key === state.dayKey ? Number(row.hour_count ?? 0) : 0
  }
  state.loadedAt = Date.now()
}

async function flushUserCounters(userId: string, state: RateState): Promise<void> {
  if (state.flushing) return
  const minuteKey = state.minuteKey
  const dayKey = state.dayKey
  const pendingMinute = state.pendingMinute
  const pendingDay = state.pendingDay
  if (pendingMinute === 0 && pendingDay === 0) return
  state.pendingMinute = 0
  state.pendingDay = 0
  state.flushing = true
  try {
    await ensureRateLimitSchema()
    await db.$client.execute({
      sql: `INSERT INTO api_user_rate_state
        (id, user_id, minute_key, minute_count, hour_key, hour_count, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(user_id) DO UPDATE SET
          minute_count = CASE WHEN api_user_rate_state.minute_key = excluded.minute_key THEN api_user_rate_state.minute_count + excluded.minute_count ELSE excluded.minute_count END,
          minute_key = excluded.minute_key,
          hour_count = CASE WHEN api_user_rate_state.hour_key = excluded.hour_key THEN api_user_rate_state.hour_count + excluded.hour_count ELSE excluded.hour_count END,
          hour_key = excluded.hour_key,
          updated_at = excluded.updated_at`,
      args: [
        ulid(),
        userId,
        minuteKey,
        pendingMinute,
        dayKey,
        pendingDay,
        new Date().toISOString(),
      ],
    })
    state.lastPersistAt = Date.now()
  } catch (error) {
    state.pendingMinute += pendingMinute
    state.pendingDay += pendingDay
    state.lastPersistAt = 0
    console.warn(
      '[rate-limit] Failed to persist counters:',
      error instanceof Error ? error.message : String(error),
    )
  } finally {
    state.flushing = false
  }
}

function scheduleCounterFlush(userId: string, state: RateState, nowMs: number): void {
  const due =
    state.pendingMinute >= RATE_FLUSH_BATCH ||
    state.pendingDay >= RATE_FLUSH_BATCH * 4 ||
    nowMs - state.lastPersistAt >= RATE_FLUSH_INTERVAL_MS
  if (!due) return
  scheduleBackgroundTask(flushUserCounters(userId, state))
}

function pruneRateStates(nowMs: number): void {
  if (rateStates.size < RATE_STATE_MAX) return
  for (const [key, value] of rateStates) {
    if (!value.flushing && nowMs - value.loadedAt > 10 * 60_000) {
      rateStates.delete(key)
    }
  }
  if (rateStates.size >= RATE_STATE_MAX) rateStates.clear()
}

async function stateForUser(
  userId: string,
  minuteKey: string,
  dayKey: string,
): Promise<RateState> {
  const nowMs = Date.now()
  let state = rateStates.get(userId)
  if (!state) {
    pruneRateStates(nowMs)
    state = {
      minuteKey,
      dayKey,
      minuteCount: 0,
      dayCount: 0,
      pendingMinute: 0,
      pendingDay: 0,
      loadedAt: nowMs,
      lastPersistAt: 0,
      hydrating: null,
      flushing: false,
    }
    rateStates.set(userId, state)
    const hydrating = ensureRateLimitSchema()
      .then(() => hydrateUserCounters(userId, state!))
      .catch(() => {
        rateSchemaReady = null
        return ensureRateLimitSchema().then(() => hydrateUserCounters(userId, state!))
      })
      .catch((error) => {
        rateStates.delete(userId)
        console.error(
          '[rate-limit] Failed to enforce API rate limit:',
          error instanceof Error ? error.message : String(error),
        )
        const unavailable = new TokenRateLimitError(
          'Rate limiting is temporarily unavailable. Please try again shortly.',
          'RATE_LIMIT_UNAVAILABLE',
          5,
        )
        unavailable.status = 503
        throw unavailable
      })
    state.hydrating = hydrating
    await hydrating
  } else if (state.hydrating) {
    await state.hydrating
  }
  if (state.minuteKey !== minuteKey) {
    if (state.pendingMinute > 0) scheduleBackgroundTask(flushUserCounters(userId, state))
    state.minuteKey = minuteKey
    state.minuteCount = 0
    state.pendingMinute = 0
  }
  if (state.dayKey !== dayKey) {
    if (state.pendingDay > 0) scheduleBackgroundTask(flushUserCounters(userId, state))
    state.dayKey = dayKey
    state.dayCount = 0
    state.pendingDay = 0
  }
  return state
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
      sql: `SELECT COALESCE(SUM(hour_count), 0) AS used
        FROM api_user_rate_state
        WHERE user_id = ? AND hour_key = ?`,
      args: [userId, dayKey],
    })
    const cached = rateStates.get(userId)
    const pending =
      cached && cached.dayKey === dayKey && !cached.flushing ? cached.pendingDay : 0
    return Number(result.rows.at(0)?.used ?? 0) + pending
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
  const nowMs = now.getTime()
  const keys = rateKeys(now)
  const state = await stateForUser(auth.userId, keys.minuteKey, keys.dayKey)
  state.minuteCount += 1
  state.pendingMinute += 1
  state.dayCount += 1
  state.pendingDay += 1
  const counters: RateCounters = {
    minuteCount: state.minuteCount,
    dayCount: state.dayCount,
  }
  scheduleCounterFlush(auth.userId, state, nowMs)
  if (counters.minuteCount > limits.perMinute) {
    scheduleBackgroundTask(flushUserCounters(auth.userId, state))
    throw new TokenRateLimitError(
      unverified
        ? `Unverified actors are limited to ${limits.perMinute} requests per minute. Verify an email to unlock standard rate limits.`
        : `Rate limit exceeded: ${limits.perMinute} requests per minute on your plan. Upgrade for higher limits.`,
      'RATE_LIMITED',
      keys.minuteRetryAfter,
    )
  }
  if (counters.dayCount > limits.perDay) {
    scheduleBackgroundTask(flushUserCounters(auth.userId, state))
    throw new TokenRateLimitError(
      unverified
        ? `Unverified actors are limited to ${limits.perDay} requests per day. Verify an email to unlock standard rate limits.`
        : `Rate limit exceeded: ${limits.perDay} requests per day on your plan. Upgrade for higher limits.`,
      'USAGE_EXCEEDED',
      keys.dayRetryAfter,
    )
  }
}
