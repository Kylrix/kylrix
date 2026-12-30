import { and, eq, lt, or } from 'drizzle-orm'
import { db, schema } from '../db/client'
import {
  buildPaymentStatePatch,
  mergePaymentMetadata,
  parsePaymentMetadata,
} from './payment-state'
import type { PaymentNextAction } from './payment-state'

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
  method?: string | null
  hostedUrl?: string | null
  expiresAt?: string | null
  paymentStatus?: string
  providerState?: string | null
  pollAfterMs?: number
  amountUsd?: number
  amountRemainingUsd?: number
  paidAmountUsd?: number
  nextAction?: PaymentNextAction | null
  instructions?: string[]
  createdAt: string
}

function numberOrNull(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null
  const parsed = typeof value === 'number' ? value : Number.parseFloat(String(value))
  return Number.isFinite(parsed) ? parsed : null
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
      .limit(10)
    const parsed = rows
      .map((row) => ({ id: row.id, meta: parsePaymentMetadata(row.metadata) }))
      .filter((entry) => Object.keys(entry.meta).length > 0)
    if (parsed.length === 0) return null
    const preferred =
      parsed.find(
        (entry) => entry.id.startsWith('bbp_') && numberOrNull(entry.meta.expectedAmountUsd) !== null,
      ) ??
      parsed.find((entry) => numberOrNull(entry.meta.expectedAmountUsd) !== null) ??
      parsed.find((entry) => entry.id.startsWith('bbp_')) ??
      parsed[0]
    return { meta: preferred.meta as PendingCheckoutMeta }
  } catch {
    return null
  }
}

export async function updatePaymentState(
  paymentId: string,
  patch: Record<string, unknown>,
  options: { allowCompletedUpdate?: boolean } = {},
): Promise<void> {
  const now = new Date().toISOString()
  const rows = await db
    .select({ id: schema.billingTransactions.id, metadata: schema.billingTransactions.metadata })
    .from(schema.billingTransactions)
    .where(eq(schema.billingTransactions.paymentId, paymentId))
    .limit(10)
  for (const row of rows) {
    const existing = parsePaymentMetadata(row.metadata)
    if (existing.paymentStatus === 'completed' && !options.allowCompletedUpdate) continue
    const merged = mergePaymentMetadata(existing, { ...patch, updatedAt: now })
    await db
      .update(schema.billingTransactions)
      .set({ metadata: JSON.stringify(merged), updatedAt: now })
      .where(eq(schema.billingTransactions.id, row.id))
  }
}

export async function markPendingCheckoutConsumed(
  paymentId: string,
  patch: Record<string, unknown> = {},
): Promise<void> {
  try {
    const now = new Date().toISOString()
    const rows = await db
      .select({
        id: schema.billingTransactions.id,
        metadata: schema.billingTransactions.metadata,
        amount: schema.billingTransactions.amount,
        amountUsd: schema.billingTransactions.amountUsd,
      })
      .from(schema.billingTransactions)
      .where(eq(schema.billingTransactions.paymentId, paymentId))
      .limit(10)
    for (const row of rows) {
      const existing = parsePaymentMetadata(row.metadata)
      const expected =
        numberOrNull(existing.expectedAmountUsd) ??
        numberOrNull(existing.amountUsd) ??
        numberOrNull(row.amount) ??
        numberOrNull(String(row.amountUsd).replace(/[^0-9.-]/g, '')) ??
        0
      const paid =
        numberOrNull(patch.paidAmountUsd) ??
        numberOrNull(existing.paidAmountUsd) ??
        expected
      const completion = buildPaymentStatePatch({
        status: 'completed',
        paymentId,
        hostedUrl:
          typeof existing.hostedUrl === 'string' ? existing.hostedUrl : undefined,
        amountUsd: expected,
        amountRemainingUsd: 0,
        paidAmountUsd: paid,
        method: typeof existing.method === 'string' ? existing.method : undefined,
        provider:
          typeof existing.provider === 'string'
            ? existing.provider
            : typeof existing.providerAdapterId === 'string'
              ? existing.providerAdapterId
              : undefined,
        providerState: 'completed',
        completedAt: now,
      })
      const merged = mergePaymentMetadata(existing, {
        ...completion,
        ...patch,
        paymentStatus: 'completed',
        amountRemainingUsd: 0,
        pollAfterMs: 0,
        completedAt: now,
        updatedAt: now,
      })
      await db
        .update(schema.billingTransactions)
        .set({
          status: 'completed',
          metadata: JSON.stringify(merged),
          updatedAt: now,
        })
        .where(eq(schema.billingTransactions.id, row.id))
    }
    if (rows.length === 0) {
      await db
        .update(schema.billingTransactions)
        .set({ status: 'completed', updatedAt: now })
        .where(eq(schema.billingTransactions.paymentId, paymentId))
    }
  } catch (error) {
    console.error('[Billing] Failed to mark checkout consumed', error)
  }
}

export async function updatePaymentStatusFromProvider(input: {
  paymentId: string
  status: 'awaiting_payment' | 'confirming' | 'underpaid' | 'expired' | 'failed'
  providerState?: string | null
  hostedUrl?: string | null
  amountUsd?: number | null
  amountRemainingUsd?: number | null
  paidAmountUsd?: number | null
  method?: string | null
  provider?: string | null
  lastCheckedAt?: string | null
  lastWebhookAt?: string | null
}): Promise<void> {
  try {
    const patch = buildPaymentStatePatch({
      ...input,
      providerState: input.providerState ?? undefined,
      lastCheckedAt: input.lastCheckedAt ?? undefined,
      lastWebhookAt: input.lastWebhookAt ?? undefined,
    })
    await updatePaymentState(input.paymentId, patch)
  } catch (error) {
    console.error('[Billing] Failed to update payment state', error)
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
