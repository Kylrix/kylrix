import { ulid } from '@kylrix/protocol'
import { and, eq, notLike } from 'drizzle-orm'
import { db, schema } from '../db/client'
import { markPendingCheckoutConsumed } from './pending'
import { applyProSubscriptionWindowToPrefs } from './prefs'
import { calculateStackedSubscriptionCredit, planTierFromPlanId } from './stack'
import { normalizeTeamSeats } from './pricing-math'
import { invalidateUserPlanContext } from './entitlements'
import { normalizePlanMonths } from './period'
import {
  buildPaymentStatePatch,
  mergePaymentMetadata,
  parsePaymentMetadata,
} from './payment-state'

const ONE_HOUR_MS = 60 * 60 * 1000

export type ActivationParams = {
  paymentId: string
  payerUserId: string
  planId: string
  months: number
  amountUsd: number
  provider: string
  effectiveRatio: number
  seats?: number | null
  lifetime?: boolean
  giftRecipientId?: string | null
  giftRecipientName?: string | null
  giftMessage?: string | null
  metadata?: Record<string, unknown>
}

export type ActivationResult =
  | {
      ok: true
      subscriptionId: string
      targetUserId: string
      currentPeriodEnd: string
      isGift: boolean
    }
  | { ok: false; reason: 'credit_too_small' }

async function completeLedgerRow(params: ActivationParams & { subscriptionId: string }): Promise<void> {
  const now = new Date().toISOString()
  const amountUsd = `$${params.amountUsd.toFixed(2)}`

  try {
    // The checkout flow pre-registers a pending ledger row; upgrade it in
    // place. The `bbp_` registry mirror is finished by markPendingCheckoutConsumed.
    const existingRows = await db
      .select({ metadata: schema.billingTransactions.metadata })
      .from(schema.billingTransactions)
      .where(
        and(
          eq(schema.billingTransactions.paymentId, params.paymentId),
          notLike(schema.billingTransactions.id, 'bbp_%'),
        ),
      )
      .limit(1)
    const existingMeta = parsePaymentMetadata(existingRows.at(0)?.metadata)
    const rawExpected = existingMeta.expectedAmountUsd
    const parsedExpected =
      typeof rawExpected === 'number'
        ? rawExpected
        : Number.parseFloat(String(rawExpected ?? ''))
    const expectedAmount = Number.isFinite(parsedExpected) && parsedExpected > 0
      ? parsedExpected
      : params.amountUsd
    const completionState = buildPaymentStatePatch({
      status: 'completed',
      paymentId: params.paymentId,
      hostedUrl:
        typeof existingMeta.hostedUrl === 'string' ? existingMeta.hostedUrl : undefined,
      amountUsd: expectedAmount,
      amountRemainingUsd: 0,
      paidAmountUsd: params.amountUsd,
      method: typeof existingMeta.method === 'string' ? existingMeta.method : undefined,
      provider: params.provider,
      providerState: 'completed',
      completedAt: now,
    })
    const mergedMeta = mergePaymentMetadata(existingMeta, {
      planId: params.planId,
      expectedAmountUsd: expectedAmount,
      months: params.months,
      giftRecipientId: params.giftRecipientId ?? null,
      giftRecipientName: params.giftRecipientName ?? null,
      seats: params.seats ?? null,
      subscriptionId: params.subscriptionId,
      ...(params.metadata ?? {}),
      ...completionState,
      paymentStatus: 'completed',
      amountRemainingUsd: 0,
      paidAmountUsd: params.amountUsd,
      pollAfterMs: 0,
      completedAt: now,
      updatedAt: now,
    })
    const metadata = JSON.stringify(mergedMeta)

    const updated = await db
      .update(schema.billingTransactions)
      .set({
        plan: params.planId,
        amountUsd,
        amount: params.amountUsd,
        currency: 'USD',
        status: 'completed',
        provider: params.provider,
        metadata,
        updatedAt: now,
      })
      .where(
        and(
          eq(schema.billingTransactions.paymentId, params.paymentId),
          notLike(schema.billingTransactions.id, 'bbp_%'),
        ),
      )
      .returning({ id: schema.billingTransactions.id })

    if (updated.length === 0) {
      await db.insert(schema.billingTransactions).values({
        id: ulid(),
        paymentId: params.paymentId,
        userId: params.payerUserId,
        plan: params.planId,
        amountUsd,
        amount: params.amountUsd,
        currency: 'USD',
        status: 'completed',
        provider: params.provider,
        metadata,
        createdAt: now,
        updatedAt: now,
      })
    }
  } catch (error) {
    console.error('[Billing] Failed to complete transaction ledger', error)
  }
}

export async function syncSubscriptionPrefs(
  userId: string,
  tier: 'PRO' | 'TEAMS' | 'LIFETIME',
  expiresAtIso: string,
): Promise<void> {
  const now = new Date().toISOString()
  try {
    const rows = await db
      .select({ preferences: schema.userSettings.preferences })
      .from(schema.userSettings)
      .where(eq(schema.userSettings.userId, userId))
      .limit(1)
    const existing = rows.at(0)

    let prefs: Record<string, unknown> = {}
    if (existing?.preferences) {
      try {
        const parsed: unknown = JSON.parse(existing.preferences)
        if (parsed && typeof parsed === 'object') prefs = parsed as Record<string, unknown>
      } catch {
        prefs = {}
      }
    }

    const next = applyProSubscriptionWindowToPrefs(prefs, expiresAtIso, tier, userId)
    if (existing) {
      await db
        .update(schema.userSettings)
        .set({ preferences: JSON.stringify(next), updatedAt: now })
        .where(eq(schema.userSettings.userId, userId))
    } else {
      await db.insert(schema.userSettings).values({
        id: `settings-${userId}`,
        userId,
        preferences: JSON.stringify(next),
        securityFlags: '{}',
        createdAt: now,
        updatedAt: now,
      })
    }
  } catch (error) {
    console.error('[Billing] Failed to sync subscription prefs', error)
  }
}

/**
 * Grants paid time for a verified payment. The caller must already hold the
 * per-payment IPN lock so this runs exactly once per payment.
 */
export async function activatePaidSubscription(params: ActivationParams): Promise<ActivationResult> {
  const targetUserId = params.giftRecipientId || params.payerUserId
  const isGift = Boolean(params.giftRecipientId && params.giftRecipientId !== params.payerUserId)
  const lifetimeEnd = '2099-12-31T23:59:59.999Z'
  const tier: 'PRO' | 'TEAMS' | 'LIFETIME' = params.lifetime
    ? 'LIFETIME'
    : planTierFromPlanId(params.planId)

  const effectiveMonths = params.lifetime
    ? 1
    : normalizePlanMonths(params.planId, params.months)
  const stacked = await calculateStackedSubscriptionCredit(
    targetUserId,
    effectiveMonths,
    params.effectiveRatio,
  )
  const currentPeriodStart = stacked.currentPeriodStart
  const currentPeriodEnd = params.lifetime ? new Date(lifetimeEnd) : stacked.currentPeriodEnd

  if (!params.lifetime && stacked.creditMs < ONE_HOUR_MS) {
    return { ok: false, reason: 'credit_too_small' }
  }

  const now = new Date().toISOString()
  const subscriptionId = ulid()

  await db.insert(schema.subscriptions).values({
    id: subscriptionId,
    userId: targetUserId,
    tier: tier.toLowerCase(),
    status: 'active',
    plan: tier,
    currentPeriodStart: currentPeriodStart.toISOString(),
    currentPeriodEnd: currentPeriodEnd.toISOString(),
    seats: tier === 'TEAMS' ? normalizeTeamSeats(params.seats) : 1,
    metadata: JSON.stringify({
      ...(params.metadata ?? {}),
      planId: String(params.planId || '').trim().toUpperCase(),
      months: params.lifetime ? null : effectiveMonths,
      isLifetime: Boolean(params.lifetime),
    }),
    createdAt: now,
    updatedAt: now,
  })

  invalidateUserPlanContext(targetUserId)
  await syncSubscriptionPrefs(targetUserId, tier, currentPeriodEnd.toISOString())

  try {
    await db
      .update(schema.profiles)
      .set({ status: tier, updatedAt: now })
      .where(eq(schema.profiles.userId, targetUserId))
  } catch (error) {
    console.error('[Billing] Failed to sync profile tier', error)
  }

  await completeLedgerRow({ ...params, subscriptionId })
  await markPendingCheckoutConsumed(params.paymentId, {
    paidAmountUsd: params.amountUsd,
    providerState: 'completed',
  })

  return {
    ok: true,
    subscriptionId,
    targetUserId,
    currentPeriodEnd: currentPeriodEnd.toISOString(),
    isGift,
  }
}

export async function logBillingWebhook(input: {
  paymentId?: string | null
  provider: string
  payload: string
  headers?: Record<string, string>
  status: 'success' | 'signature_failed' | 'failed'
  errorMessage?: string | null
  metadata?: Record<string, unknown>
}): Promise<void> {
  try {
    await db.insert(schema.billingWebhookLogs).values({
      id: ulid(),
      paymentId: input.paymentId ?? null,
      provider: input.provider,
      payload: input.payload.slice(0, 65_000),
      headers: input.headers ? JSON.stringify(input.headers).slice(0, 4_000) : null,
      status: input.status,
      errorMessage: input.errorMessage ?? null,
      metadata: input.metadata ? JSON.stringify(input.metadata).slice(0, 4_000) : null,
      createdAt: new Date().toISOString(),
    })
  } catch (error) {
    console.error('[Billing] Failed to write webhook log', error)
  }
}
