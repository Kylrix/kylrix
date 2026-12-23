import { desc, eq } from 'drizzle-orm'
import { db, schema } from '../db/client'

const DAY_MS = 24 * 60 * 60 * 1000

export type SubscriptionPlanHint = {
  planId: string
  months: number | null
}

/**
 * Yearly plan ids (`*_YEAR`) always mean 12 months, even when a separate
 * months value was stored as 1 by an older form.
 */
export function normalizePlanMonths(
  planId: string | null | undefined,
  months: number,
): number {
  const safeMonths = Number.isFinite(months) && months > 0 ? Math.floor(months) : 1
  const normalizedPlan = String(planId ?? '').trim().toUpperCase()
  if (normalizedPlan.includes('_YEAR')) return 12
  return safeMonths
}

export function monthsDurationMs(months: number): number {
  const safeMonths = Math.max(1, Math.floor(Number.isFinite(months) ? months : 1))
  const years = Math.floor(safeMonths / 12)
  const remainder = safeMonths % 12
  return (years * 365 + remainder * 30) * DAY_MS
}

export function readPlanHint(rawMetadata: string | null): SubscriptionPlanHint | null {
  if (!rawMetadata) return null
  try {
    const parsed: unknown = JSON.parse(rawMetadata)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null
    const record = parsed as Record<string, unknown>
    const planId = typeof record.planId === 'string' ? record.planId.trim() : ''
    const monthsRaw = Number(record.months)
    const months = Number.isFinite(monthsRaw) && monthsRaw > 0 ? Math.floor(monthsRaw) : null
    if (!planId && !months) return null
    return { planId, months }
  } catch {
    return null
  }
}

export function correctedPeriodEnd(params: {
  currentPeriodEnd: string | null
  currentPeriodStart: string | null
  planId: string | null
  months: number | null
}): string | null {
  const currentMs = params.currentPeriodEnd ? new Date(params.currentPeriodEnd).getTime() : Number.NaN
  const hasCurrent = Number.isFinite(currentMs)
  const normalizedPlan = String(params.planId ?? '').trim().toUpperCase()
  const yearly = normalizedPlan.includes('_YEAR')
  const twelveMonths =
    params.months !== null && Number.isFinite(params.months) && params.months >= 12
  if (!yearly && !twelveMonths) {
    return hasCurrent ? new Date(currentMs).toISOString() : null
  }
  const startMs = params.currentPeriodStart
    ? new Date(params.currentPeriodStart).getTime()
    : Number.NaN
  if (!Number.isFinite(startMs)) {
    return hasCurrent ? new Date(currentMs).toISOString() : null
  }
  const durationMonths = yearly ? 12 : Math.floor(params.months as number)
  const expectedMs = startMs + monthsDurationMs(durationMonths)
  if (!Number.isFinite(expectedMs)) {
    return hasCurrent ? new Date(currentMs).toISOString() : null
  }
  return new Date(hasCurrent ? Math.max(currentMs, expectedMs) : expectedMs).toISOString()
}

export async function loadSubscriptionPlanHints(
  userId: string,
): Promise<Map<string, SubscriptionPlanHint>> {
  const hints = new Map<string, SubscriptionPlanHint>()
  try {
    const rows = await db
      .select({
        plan: schema.billingTransactions.plan,
        metadata: schema.billingTransactions.metadata,
      })
      .from(schema.billingTransactions)
      .where(eq(schema.billingTransactions.userId, userId))
      .orderBy(desc(schema.billingTransactions.createdAt))
      .limit(100)
    for (const row of rows) {
      if (!row.plan || !row.metadata) continue
      let record: Record<string, unknown>
      try {
        const parsed: unknown = JSON.parse(row.metadata)
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) continue
        record = parsed as Record<string, unknown>
      } catch {
        continue
      }
      const subscriptionId =
        typeof record.subscriptionId === 'string' ? record.subscriptionId.trim() : ''
      if (!subscriptionId || hints.has(subscriptionId)) continue
      const monthsRaw = Number(record.months)
      const months = Number.isFinite(monthsRaw) && monthsRaw > 0 ? Math.floor(monthsRaw) : null
      hints.set(subscriptionId, { planId: row.plan, months })
    }
  } catch {
    return new Map<string, SubscriptionPlanHint>()
  }
  return hints
}
