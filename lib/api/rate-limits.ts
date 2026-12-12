import { Permission, Query, Role } from '@/lib/data';
import { systemTables } from '@/lib/data/system-tables';
import { KYLRIX_CONFIG } from '@/lib/data';
import { client } from '@/lib/db';
import { PLAN_LIMITS } from '@/lib/entitlements/limits';
import { getVerifiedProEntitlementForUser } from '@/lib/services/internal/subscription-entitlement';
import { BillingUiTier } from '@/lib/subscription/tier-resolution';

const DB = KYLRIX_CONFIG.DATABASES.FLOW;
const PAT_RATE = 'pat_rate_state';
const USER_RATE = 'api_user_rate_state';

export type ApiRateLimits = {
  tier: BillingUiTier;
  perMinute: number;
  perDay: number;
  remainingMinute: number;
  remainingDay: number;
  resetMinuteEpoch: number;
  resetDayEpoch: number;
};

export const TIER_RATE_LIMITS = {
  FREE: {
    windowMs: 60_000,
    maxRequests: PLAN_LIMITS.FREE.apiPerMinute,
    dailyToolInvocations: PLAN_LIMITS.FREE.apiPerDay,
  },
  PRO: {
    windowMs: 60_000,
    maxRequests: PLAN_LIMITS.PRO.apiPerMinute,
    dailyToolInvocations: PLAN_LIMITS.PRO.apiPerDay,
  },
  TEAMS: {
    windowMs: 60_000,
    maxRequests: PLAN_LIMITS.TEAMS.apiPerMinute,
    dailyToolInvocations: PLAN_LIMITS.TEAMS.apiPerDay,
  },
} as const;

export async function resolveApiRateLimits(userId: string): Promise<{ tier: BillingUiTier; perMinute: number; perDay: number }> {
  try {
    const entitlement = await getVerifiedProEntitlementForUser(userId);
    const tier = entitlement.uiTier;
    if (tier === 'TEAMS' || tier === 'ORG' || tier === 'LIFETIME') {
      return {
        tier,
        perMinute: TIER_RATE_LIMITS.TEAMS.maxRequests,
        perDay: TIER_RATE_LIMITS.TEAMS.dailyToolInvocations,
      };
    }
    if (tier === 'PRO' || tier === 'CONTRIBUTOR') {
      return {
        tier,
        perMinute: TIER_RATE_LIMITS.PRO.maxRequests,
        perDay: TIER_RATE_LIMITS.PRO.dailyToolInvocations,
      };
    }
  } catch {}
  return {
    tier: 'FREE',
    perMinute: TIER_RATE_LIMITS.FREE.maxRequests,
    perDay: TIER_RATE_LIMITS.FREE.dailyToolInvocations,
  };
}

function minuteKey(d = new Date()) {
  return `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, '0')}${String(d.getUTCDate()).padStart(2, '0')}${String(d.getUTCHours()).padStart(2, '0')}${String(d.getUTCMinutes()).padStart(2, '0')}`;
}

function dayKey(d = new Date()) {
  return `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, '0')}${String(d.getUTCDate()).padStart(2, '0')}`;
}

class RateLimitError extends Error {
  status = 429;
  code = 'rate_limit_exceeded';
  type: 'per_minute' | 'per_day';
  resetAt: number;
  retryAfterSec: number;
  tier?: BillingUiTier;
  /** The cap that was hit, and which bucket enforced it. */
  limit: number;
  scope: 'pat' | 'user' | 'ip';

  constructor(
    message: string,
    type: 'per_minute' | 'per_day',
    resetAt: number,
    tier: BillingUiTier = 'FREE',
    limit = 0,
    scope: 'pat' | 'user' | 'ip' = 'pat',
  ) {
    super(message);
    this.type = type;
    this.resetAt = resetAt;
    this.retryAfterSec = Math.max(1, Math.ceil(resetAt - Date.now() / 1000));
    this.tier = tier;
    this.limit = limit;
    this.scope = scope;
  }
}

function rejectRateLimit(opts: {
  userId: string;
  rowId: string;
  max: number;
  type: 'per_minute' | 'per_day';
  resetAt: number;
  tier?: BillingUiTier;
  scope?: 'pat' | 'user' | 'ip';
}): never {
  const timeframe = opts.type === 'per_minute' ? '1-minute' : '24-hour';
  void import('@/lib/services/internal/team-audit')
    .then(({ recordTeamAuditEvent }) =>
      recordTeamAuditEvent({
        userId: opts.userId,
        action: 'rate_limit.hit',
        resourceType: 'api',
        resourceId: opts.rowId,
        status: 'denied',
        metadata: { scope: opts.scope || 'pat', window: opts.type, limit: opts.max, tier: opts.tier || 'FREE' },
      }),
    )
    .catch(() => {});
  throw new RateLimitError(
    `You have exceeded your rolling ${timeframe} limit of ${opts.max} requests.`,
    opts.type,
    opts.resetAt,
    opts.tier || 'FREE',
    opts.max,
    opts.scope || 'pat',
  );
}

async function bumpCounter(opts: {
  tableId: string;
  rowId: string;
  userId: string;
  column: 'minuteCount' | 'hourCount';
  max: number;
  type: 'per_minute' | 'per_day';
  resetAt: number;
  tier?: BillingUiTier;
  scope?: 'pat' | 'user' | 'ip';
}) {
  const column = opts.column === 'minuteCount' ? 'minute_count' : 'hour_count';
  try {
    // Conditional atomic increment: the cap is enforced inside the UPDATE, so
    // concurrent requests cannot race past it. The generic adapter's
    // incrementRowColumn ignores `max` and would silently allow overshoot.
    const res = await client.execute({
      sql: `UPDATE ${opts.tableId} SET ${column} = COALESCE(${column}, 0) + 1, updated_at = ? WHERE id = ? AND COALESCE(${column}, 0) < ?`,
      args: [new Date().toISOString(), opts.rowId, opts.max],
    });
    if (!res.rowsAffected) rejectRateLimit(opts);
  } catch (err: any) {
    if (err instanceof RateLimitError) throw err;
    const msg = String(err?.message || err || '');
    if (/max|maximum|limit/i.test(msg) || err?.code === 400) {
      rejectRateLimit(opts);
    }
    throw err;
  }
}

async function ensurePatRateRow(patId: string, userId: string) {
  const tables = systemTables();
  const existing = await tables.listRows({
    databaseId: DB,
    tableId: PAT_RATE,
    queries: [Query.equal('patId', patId), Query.limit(1)],
  });
  if (existing.rows[0]) return existing.rows[0] as any;

  const now = new Date();
  try {
    return await tables.createRow({
      databaseId: DB,
      tableId: PAT_RATE,
      rowId: patId,
      data: {
        patId,
        userId,
        minuteKey: minuteKey(now),
        minuteCount: 0,
        hourKey: dayKey(now),
        hourCount: 0,
        updatedAt: now.toISOString(),
      },
      permissions: [
        Permission.read(Role.user(userId)),
      ],
    });
  } catch {
    const again = await tables.listRows({
      databaseId: DB,
      tableId: PAT_RATE,
      queries: [Query.equal('patId', patId), Query.limit(1)],
    });
    return again.rows[0] as any;
  }
}

async function ensureUserRateRow(userId: string) {
  const tables = systemTables();
  const existing = await tables.listRows({
    databaseId: DB,
    tableId: USER_RATE,
    queries: [Query.equal('userId', userId), Query.limit(1)],
  });
  if (existing.rows[0]) return existing.rows[0] as any;

  const now = new Date();
  try {
    return await tables.createRow({
      databaseId: DB,
      tableId: USER_RATE,
      rowId: userId,
      data: {
        userId,
        minuteKey: minuteKey(now),
        minuteCount: 0,
        hourKey: dayKey(now),
        hourCount: 0,
        updatedAt: now.toISOString(),
      },
      permissions: [
        Permission.read(Role.user(userId)),
      ],
    });
  } catch {
    const again = await tables.listRows({
      databaseId: DB,
      tableId: USER_RATE,
      queries: [Query.equal('userId', userId), Query.limit(1)],
    });
    return again.rows[0] as any;
  }
}

async function rollAndBump(opts: {
  tableId: string;
  row: any;
  userId: string;
  limits: { tier: BillingUiTier; perMinute: number; perDay: number };
}): Promise<{ remainingMinute: number; remainingDay: number; resetMinuteEpoch: number; resetDayEpoch: number }> {
  const tables = systemTables();
  const now = new Date();
  const mKey = minuteKey(now);
  const dKey = dayKey(now);
  const rowId = opts.row.$id;

  const patch: Record<string, unknown> = { updatedAt: now.toISOString() };
  let needPatch = false;

  let currentMinCount = typeof opts.row.minuteCount === 'number' ? opts.row.minuteCount : 0;
  let currentDayCount = typeof opts.row.hourCount === 'number' ? opts.row.hourCount : 0;

  if (opts.row.minuteKey !== mKey) {
    patch.minuteKey = mKey;
    patch.minuteCount = 0;
    currentMinCount = 0;
    needPatch = true;
  }
  if (opts.row.hourKey !== dKey) {
    patch.hourKey = dKey;
    patch.hourCount = 0;
    currentDayCount = 0;
    needPatch = true;
  }

  if (needPatch) {
    await tables.updateRow({
      databaseId: DB,
      tableId: opts.tableId,
      rowId,
      data: patch,
    });
  }

  const resetMinuteEpoch = Math.floor((Math.floor(now.getTime() / 60000) * 60000 + 60000) / 1000);
  const resetDayEpoch = Math.floor((Math.floor(now.getTime() / 86400000) * 86400000 + 86400000) / 1000);
  const scope: 'pat' | 'user' = opts.tableId === USER_RATE ? 'user' : 'pat';

  await bumpCounter({
    tableId: opts.tableId,
    rowId,
    userId: opts.userId,
    column: 'minuteCount',
    max: opts.limits.perMinute,
    type: 'per_minute',
    resetAt: resetMinuteEpoch,
    tier: opts.limits.tier,
    scope,
  });
  await bumpCounter({
    tableId: opts.tableId,
    rowId,
    userId: opts.userId,
    column: 'hourCount',
    max: opts.limits.perDay,
    type: 'per_day',
    resetAt: resetDayEpoch,
    tier: opts.limits.tier,
    scope,
  });

  return {
    remainingMinute: Math.max(0, opts.limits.perMinute - (currentMinCount + 1)),
    remainingDay: Math.max(0, opts.limits.perDay - (currentDayCount + 1)),
    resetMinuteEpoch,
    resetDayEpoch,
  };
}

const memoryBuckets = new Map<string, { count: number; resetAt: number }>();

function checkMemoryBurst(
  key: string,
  limit: number,
  tier: BillingUiTier = 'FREE',
  scope: 'pat' | 'user' | 'ip' = 'pat',
): { count: number; resetAt: number } {
  const now = Date.now();
  const existing = memoryBuckets.get(key);
  if (!existing || now >= existing.resetAt) {
    const next = { count: 1, resetAt: now + 60_000 };
    memoryBuckets.set(key, next);
    return next;
  }
  existing.count += 1;
  if (existing.count > limit) {
    const resetEpoch = Math.ceil(existing.resetAt / 1000);
    throw new RateLimitError(
      `You have exceeded your rolling 1-minute limit of ${limit} requests.`,
      'per_minute',
      resetEpoch,
      tier,
      limit,
      scope,
    );
  }
  return existing;
}

/**
 * Enforce PAT + account rate limits with 1–2 row reads and atomic increments.
 */
export async function enforceApiRateLimits(params: {
  userId: string;
  patId: string;
}): Promise<{ limits: ApiRateLimits }> {
  const baseLimits = await resolveApiRateLimits(params.userId);

  // Fast in-memory shield: reject burst traffic without hitting the database cluster
  checkMemoryBurst(`pat:${params.patId}`, baseLimits.perMinute, baseLimits.tier, 'pat');
  checkMemoryBurst(`user:${params.userId}`, baseLimits.perMinute, baseLimits.tier, 'user');

  const patRow = await ensurePatRateRow(params.patId, params.userId);
  const patStats = await rollAndBump({ tableId: PAT_RATE, row: patRow, userId: params.userId, limits: baseLimits });

  const userRow = await ensureUserRateRow(params.userId);
  const userStats = await rollAndBump({ tableId: USER_RATE, row: userRow, userId: params.userId, limits: baseLimits });

  return {
    limits: {
      tier: baseLimits.tier,
      perMinute: baseLimits.perMinute,
      perDay: baseLimits.perDay,
      remainingMinute: Math.min(patStats.remainingMinute, userStats.remainingMinute),
      remainingDay: Math.min(patStats.remainingDay, userStats.remainingDay),
      resetMinuteEpoch: patStats.resetMinuteEpoch,
      resetDayEpoch: patStats.resetDayEpoch,
    },
  };
}

export { RateLimitError };
