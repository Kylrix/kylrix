import { desc, eq } from 'drizzle-orm'
import { db, schema } from '../db/client'

const DAY_MS = 24 * 60 * 60 * 1000

async function latestActivePeriodEnd(userId: string, now: Date): Promise<Date | null> {
  const rows = await db
    .select({
      status: schema.subscriptions.status,
      currentPeriodEnd: schema.subscriptions.currentPeriodEnd,
    })
    .from(schema.subscriptions)
    .where(eq(schema.subscriptions.userId, userId))
    .orderBy(desc(schema.subscriptions.createdAt))
    .limit(100)

  let latest: number | null = null
  for (const row of rows) {
    if (String(row.status).toLowerCase() !== 'active' || !row.currentPeriodEnd) continue
    const end = new Date(row.currentPeriodEnd).getTime()
    if (!Number.isFinite(end) || end <= now.getTime()) continue
    if (latest === null || end > latest) latest = end
  }
  return latest === null ? null : new Date(latest)
}

/**
 * New paid time stacks after the latest active period. `effectiveRatio` lets an
 * underpayment of the expected amount shorten the granted duration (crypto can
 * be flexibly funded).
 */
export async function calculateStackedSubscriptionCredit(
  userId: string,
  months: number,
  effectiveRatio: number,
): Promise<{ currentPeriodStart: Date; currentPeriodEnd: Date; creditMs: number }> {
  const now = new Date()
  const existingEnd = await latestActivePeriodEnd(userId, now).catch(() => null)
  const currentPeriodStart = existingEnd ?? now

  const safeMonths = Math.max(1, Math.floor(months))
  const years = Math.floor(safeMonths / 12)
  const remainder = safeMonths % 12
  const intendedDurationMs = (years * 365 + remainder * 30) * DAY_MS
  const creditMs = Math.floor(intendedDurationMs * Math.max(0, effectiveRatio))

  return {
    currentPeriodStart,
    currentPeriodEnd: new Date(currentPeriodStart.getTime() + creditMs),
    creditMs,
  }
}

export function planTierFromPlanId(planId: string): 'PRO' | 'TEAMS' {
  return String(planId || '')
    .trim()
    .toUpperCase()
    .startsWith('TEAMS')
    ? 'TEAMS'
    : 'PRO'
}
