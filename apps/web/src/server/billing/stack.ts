import { desc, eq } from 'drizzle-orm'
import { db, schema } from '../db/client'
import {
  correctedPeriodEnd,
  loadSubscriptionPlanHints,
  monthsDurationMs,
  readPlanHint,
} from './period'

async function latestActivePeriodEnd(userId: string, now: Date): Promise<Date | null> {
  const rows = await db
    .select({
      id: schema.subscriptions.id,
      status: schema.subscriptions.status,
      currentPeriodStart: schema.subscriptions.currentPeriodStart,
      currentPeriodEnd: schema.subscriptions.currentPeriodEnd,
      metadata: schema.subscriptions.metadata,
    })
    .from(schema.subscriptions)
    .where(eq(schema.subscriptions.userId, userId))
    .orderBy(desc(schema.subscriptions.createdAt))
    .limit(100)
  const hints = await loadSubscriptionPlanHints(userId)

  let latest: number | null = null
  for (const row of rows) {
    if (String(row.status).toLowerCase() !== 'active' || !row.currentPeriodEnd) continue
    const metaHint = readPlanHint(row.metadata)
    const ledgerHint = hints.get(row.id)
    const endIso = correctedPeriodEnd({
      currentPeriodEnd: row.currentPeriodEnd,
      currentPeriodStart: row.currentPeriodStart,
      planId: metaHint?.planId || ledgerHint?.planId || null,
      months: metaHint?.months ?? ledgerHint?.months ?? null,
    })
    if (!endIso) continue
    const end = new Date(endIso).getTime()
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
  const intendedDurationMs = monthsDurationMs(safeMonths)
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
