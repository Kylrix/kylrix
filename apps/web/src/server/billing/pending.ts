import { and, eq, lt, or } from 'drizzle-orm'
import { db, schema } from '../db/client'

export type PendingCheckoutMeta = {
  paymentId: string
  providerAdapterId: string
  payerUserId: string
  planId: string
  months: number
  seats?: number | null
  countryCode: string
  expectedAmountUsd: number
  giftRecipientId?: string | null
  giftRecipientName?: string | null
  giftMessage?: string | null
  couponId?: string | null
  createdAt: string
}

export async function registerPendingCheckout(
  meta: Omit<PendingCheckoutMeta, 'createdAt'>,
): Promise<void> {
  const now = new Date().toISOString()
  try {
    await db
      .insert(schema.billingTransactions)
      .values({
        id: `bbp_${meta.paymentId}`,
        paymentId: meta.paymentId,
        userId: meta.payerUserId,
        plan: meta.planId,
        amountUsd: `$${meta.expectedAmountUsd.toFixed(2)}`,
        status: 'pending',
        provider: meta.providerAdapterId,
        couponId: meta.couponId ?? null,
        metadata: JSON.stringify({ ...meta, createdAt: now }),
        createdAt: now,
        updatedAt: now,
      })
      .onConflictDoNothing()
  } catch (error) {
    console.error('[Billing] Failed to register pending checkout', error)
  }
}

export async function getPendingCheckout(
  paymentId: string,
): Promise<{ meta: PendingCheckoutMeta } | null> {
  try {
    const rows = await db
      .select()
      .from(schema.billingTransactions)
      .where(eq(schema.billingTransactions.paymentId, paymentId))
      .limit(1)
    const row = rows.at(0)
    if (!row?.metadata) return null
    return { meta: JSON.parse(row.metadata) as PendingCheckoutMeta }
  } catch {
    return null
  }
}

export async function markPendingCheckoutConsumed(paymentId: string): Promise<void> {
  try {
    await db
      .update(schema.billingTransactions)
      .set({ status: 'completed', updatedAt: new Date().toISOString() })
      .where(eq(schema.billingTransactions.paymentId, paymentId))
  } catch (error) {
    console.error('[Billing] Failed to mark checkout consumed', error)
  }
}

/**
 * Atomically claims one fulfillment pass per payment so a replayed webhook
 * cannot re-activate a subscription. Claims older than 15 minutes are
 * reclaimable in case a handler crashed mid-flight.
 */
export async function acquireCheckoutIpnLock(
  paymentId: string,
): Promise<'owner' | 'skip' | 'retry'> {
  try {
    const now = new Date()
    const staleIso = new Date(now.getTime() - 15 * 60_000).toISOString()
    const rows = await db
      .update(schema.billingTransactions)
      .set({ status: 'processing', updatedAt: now.toISOString() })
      .where(
        and(
          eq(schema.billingTransactions.paymentId, paymentId),
          or(
            eq(schema.billingTransactions.status, 'pending'),
            and(
              eq(schema.billingTransactions.status, 'processing'),
              lt(schema.billingTransactions.updatedAt, staleIso),
            ),
          ),
        ),
      )
      .returning({ id: schema.billingTransactions.id })
    return rows.length > 0 ? 'owner' : 'skip'
  } catch {
    return 'retry'
  }
}

export async function releaseCheckoutIpnLock(paymentId: string): Promise<void> {
  try {
    await db
      .update(schema.billingTransactions)
      .set({ status: 'pending', updatedAt: new Date().toISOString() })
      .where(
        and(
          eq(schema.billingTransactions.paymentId, paymentId),
          eq(schema.billingTransactions.status, 'processing'),
        ),
      )
  } catch (error) {
    console.error('[Billing] Failed to release checkout lock', error)
  }
}
