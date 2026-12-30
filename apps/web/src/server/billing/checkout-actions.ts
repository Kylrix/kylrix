import { ulid } from '@kylrix/protocol'
import { eq } from 'drizzle-orm'
import { db, schema } from '../db/client'
import { resolveAdapterForMethod } from './providers'
import { registerPendingCheckout } from './pending'
import {
  calculateTotalSubscriptionPrice,
  monthsFromPlanId,
  resolveCheckoutPlan,
} from './pricing'
import { PaymentMethod } from './types'
import type { CheckoutGiftDetails } from './types'
import { resolveBillingNotifyUrl, resolveBillingSuccessUrl } from './urls'
import { normalizeTeamSeats } from './pricing-math'
import {
  finalizeCouponRedemption,
  releaseCouponRedemption,
  reserveCouponRedemption,
  validateCouponForUser,
} from './coupons.server'
import type { ValidatedCoupon } from './coupons.server'
import { activatePaidSubscription } from './fulfillment'
import { normalizePlanMonths } from './period'
import {
  buildPaymentNextAction,
  buildPaymentStatePatch,
  DEFAULT_PAYMENT_TTL_MS,
} from './payment-state'
import type { PaymentIntent, PaymentNextAction, PaymentStatus } from './payment-state'

export type StartCheckoutInput = {
  planId: string
  method: string
  months: number | null
  countryCode: string
  couponId: string | null
  giftRecipientId: string | null
  giftRecipientName: string | null
  giftMessage: string | null
  seats: number | null
}

export type StartCheckoutSuccess = {
  ok: true
  url: string
  id: string
  paymentId: string | null
  status: PaymentStatus
  amountUsd: number
  amountRemainingUsd: number
  expiresAt: string | null
  pollAfterMs: number
  nextAction: PaymentNextAction
  payment: PaymentIntent | null
  requiresHostedPayment: boolean
}

export type StartCheckoutResult =
  | StartCheckoutSuccess
  | { ok: false; error: string; authRequired?: boolean }

function completedCouponResult(input: {
  url: string
  id: string
  message: string
}): StartCheckoutSuccess {
  const base = buildPaymentNextAction({
    status: 'completed',
    paymentId: input.id,
    provider: 'manual',
    method: 'COUPON',
    amountUsd: 0,
    amountRemainingUsd: 0,
  })
  const nextAction: PaymentNextAction = {
    ...base,
    message: input.message,
    instructions: [input.message],
  }
  return {
    ok: true,
    url: input.url,
    id: input.id,
    paymentId: null,
    status: 'completed',
    amountUsd: 0,
    amountRemainingUsd: 0,
    expiresAt: null,
    pollAfterMs: 0,
    nextAction,
    payment: null,
    requiresHostedPayment: false,
  }
}

function readStringField(input: Record<string, unknown>, key: string): string | null {
  const value = input[key]
  if (typeof value === 'string' && value.trim()) return value.trim()
  return null
}

function readNumberField(input: Record<string, unknown>, key: string): number | null {
  const value = input[key]
  const parsed = typeof value === 'number' ? value : Number.parseInt(String(value ?? ''), 10)
  return Number.isFinite(parsed) ? parsed : null
}

export function validateStartCheckoutInput(input: unknown): StartCheckoutInput {
  const record = typeof input === 'object' && input !== null ? (input as Record<string, unknown>) : {}
  return {
    planId: readStringField(record, 'planId') ?? '',
    method: (readStringField(record, 'method') ?? '').toUpperCase(),
    months: readNumberField(record, 'months'),
    countryCode: (readStringField(record, 'countryCode') ?? 'US').toUpperCase(),
    couponId: readStringField(record, 'couponId'),
    giftRecipientId: readStringField(record, 'giftRecipientId'),
    giftRecipientName: readStringField(record, 'giftRecipientName'),
    giftMessage: readStringField(record, 'giftMessage'),
    seats: readNumberField(record, 'seats'),
  }
}

export async function resolveBillingEmail(userId: string): Promise<string | null> {
  const rows = await db
    .select({ email: schema.user.email })
    .from(schema.user)
    .where(eq(schema.user.id, userId))
    .limit(1)
  return rows.at(0)?.email ?? null
}

export async function startCheckoutForUser(
  user: { id: string; email: string },
  data: StartCheckoutInput,
): Promise<StartCheckoutResult> {
  let coupon: ValidatedCoupon | null = null
  if (data.couponId) {
    const validation = await validateCouponForUser(user.id, data.couponId)
    if (!validation.ok) return { ok: false, error: validation.error }
    coupon = validation.value

    if (coupon.alreadyClaimed) {
      const applied = new URL(resolveBillingSuccessUrl())
      applied.searchParams.set('order_id', user.id)
      return completedCouponResult({
        url: applied.toString(),
        id: coupon.offer.couponId,
        message: 'This coupon has already been claimed and applied to the account. No payment is required.',
      })
    }
  }

  const plan = resolveCheckoutPlan(coupon ? coupon.offer.planId : data.planId)
  if (!plan) return { ok: false, error: 'That plan is not available for checkout.' }

  const method = data.method === 'CARD' ? PaymentMethod.CARD : data.method === 'CRYPTO' ? PaymentMethod.CRYPTO : null
  if (!method) return { ok: false, error: 'Choose a payment method.' }

  const adapter = resolveAdapterForMethod(method)
  if (!adapter) {
    return { ok: false, error: `${method === PaymentMethod.CARD ? 'Card' : 'Crypto'} payments aren't available right now.` }
  }

  const isTeamsPlan = plan.ledgerKey === 'TEAMS'
  const teamSeats = isTeamsPlan ? normalizeTeamSeats(data.seats) : 1

  const rawRequestedMonths = coupon
    ? coupon.offer.months
    : data.months && data.months > 0
      ? Math.min(data.months, 36)
      : monthsFromPlanId(plan.planId)
  const requestedMonths = Math.min(
    normalizePlanMonths(coupon ? coupon.offer.planId : plan.planId, rawRequestedMonths),
    36,
  )
  // Card processors bill monthly or yearly only; multi-month prepay stays crypto.
  const months = method === PaymentMethod.CARD ? (requestedMonths >= 12 ? 12 : 1) : requestedMonths

  const baseAmountUsd = calculateTotalSubscriptionPrice(
    plan.planId,
    months,
    method,
    isTeamsPlan ? teamSeats : undefined,
  )
  const discountPercent = coupon?.offer.discountPercent ?? 0
  const amountUsd = Math.round(baseAmountUsd * (1 - discountPercent / 100) * 100) / 100

  const successUrl = (): string => {
    const redirect = new URL(resolveBillingSuccessUrl())
    redirect.searchParams.set('order_id', user.id)
    return redirect.toString()
  }

  let couponReserved = false
  if (coupon) {
    const reservation = await reserveCouponRedemption(coupon.offer.couponId, user.id)
    if (reservation === 'already') {
      return completedCouponResult({
        url: successUrl(),
        id: coupon.offer.couponId,
        message: 'This coupon has already been claimed and applied to the account. No payment is required.',
      })
    }
    if (reservation !== 'reserved') {
      return { ok: false, error: 'Coupon is no longer valid' }
    }
    couponReserved = true
  }

  if (coupon && amountUsd <= 0.00001) {
    const activation = await activatePaidSubscription({
      paymentId: ulid(),
      payerUserId: user.id,
      planId: plan.planId,
      months,
      amountUsd: 0,
      provider: 'manual',
      effectiveRatio: 1,
      lifetime: coupon.offer.isLifetime,
      seats: isTeamsPlan ? teamSeats : null,
      metadata: { couponCode: coupon.offer.couponId, source: 'coupon_checkout', seats: teamSeats },
    })
    if (!activation.ok) {
      await releaseCouponRedemption(coupon.offer.couponId).catch(() => undefined)
      couponReserved = false
      return { ok: false, error: 'This pass could not be applied to your account.' }
    }
    await finalizeCouponRedemption({
      couponId: coupon.offer.couponId,
      userId: user.id,
      subscriptionId: activation.subscriptionId,
      metadata: coupon.metadata,
    }).catch((error: unknown) => {
      console.error('[Billing] Failed to finalize coupon redemption', error)
    })
    couponReserved = false
    return completedCouponResult({
      url: successUrl(),
      id: activation.subscriptionId,
      message: 'Fully discounted pass activated immediately. No payment is required.',
    })
  }

  const notify = new URL(resolveBillingNotifyUrl())
  notify.searchParams.set('order_id', user.id)
  notify.searchParams.set('plan_id', plan.planId)
  notify.searchParams.set('months', String(months))
  if (isTeamsPlan) notify.searchParams.set('seats', String(teamSeats))

  const redirect = new URL(resolveBillingSuccessUrl())
  redirect.searchParams.set('order_id', user.id)

  const giftDetails: CheckoutGiftDetails | undefined = data.giftRecipientId
    ? {
        recipientUserId: data.giftRecipientId,
        recipientName: data.giftRecipientName ?? undefined,
        giftMessage: data.giftMessage ?? undefined,
      }
    : undefined

  try {
    const checkout = await adapter.createCheckoutSession({
      planId: plan.planId,
      userId: user.id,
      countryCode: data.countryCode,
      months,
      email: user.email,
      giftDetails,
      seats: isTeamsPlan ? teamSeats : null,
      options: coupon
        ? {
            couponId: coupon.offer.couponId,
            discountPercent: coupon.offer.discountPercent,
            adjustedAmountUsd: amountUsd,
            couponTitle: coupon.row.title ?? null,
            couponExpiresAt: coupon.row.expiresAt ?? null,
            couponRedemptionLimit: coupon.redemptionLimit,
            couponRedemptionCount: coupon.redemptionCount,
          }
        : undefined,
      amountUsd,
      notifyUrl: notify.toString(),
      redirectUrl: redirect.toString(),
    })

    const now = new Date().toISOString()
    const expiresAt = new Date(Date.now() + DEFAULT_PAYMENT_TTL_MS).toISOString()
    const ledgerId = ulid()
    const lifecycle = buildPaymentStatePatch({
      status: 'awaiting_payment',
      paymentId: checkout.id,
      hostedUrl: checkout.url,
      amountUsd,
      amountRemainingUsd: amountUsd,
      paidAmountUsd: 0,
      method,
      provider: checkout.adapterId,
      providerState: 'created',
      expiresAt,
    })
    const nextAction = lifecycle.nextAction as PaymentNextAction
    await db.insert(schema.billingTransactions).values({
      id: ledgerId,
      paymentId: checkout.id,
      userId: user.id,
      plan: plan.planId,
      amountUsd: `$${amountUsd.toFixed(2)}`,
      amount: amountUsd,
      currency: 'USD',
      status: 'pending',
      provider: checkout.adapterId,
      couponId: coupon?.offer.couponId ?? null,
      metadata: JSON.stringify({
        planId: plan.planId,
        expectedAmountUsd: amountUsd,
        months,
        seats: isTeamsPlan ? teamSeats : null,
        countryCode: data.countryCode,
        couponId: coupon?.offer.couponId ?? null,
        discountPercent: coupon?.offer.discountPercent ?? null,
        giftRecipientId: data.giftRecipientId,
        giftRecipientName: data.giftRecipientName,
        giftMessage: data.giftMessage,
        method,
        provider: checkout.adapterId,
        providerAdapterId: checkout.adapterId,
        hostedUrl: checkout.url,
        ...lifecycle,
        createdAt: now,
      }),
      createdAt: now,
      updatedAt: now,
    })

    if (checkout.adapterId !== 'stub') {
      await registerPendingCheckout({
        paymentId: checkout.id,
        providerAdapterId: checkout.adapterId,
        payerUserId: user.id,
        planId: plan.planId,
        months,
        seats: isTeamsPlan ? teamSeats : null,
        countryCode: data.countryCode,
        expectedAmountUsd: amountUsd,
        giftRecipientId: data.giftRecipientId,
        giftRecipientName: data.giftRecipientName,
        giftMessage: data.giftMessage,
        couponId: coupon?.offer.couponId ?? null,
        method,
        hostedUrl: checkout.url,
        expiresAt,
        paymentStatus: 'awaiting_payment',
        providerState: 'created',
        pollAfterMs: nextAction.pollAfterMs,
        amountUsd,
        amountRemainingUsd: amountUsd,
        paidAmountUsd: 0,
        nextAction,
        instructions: nextAction.instructions,
      })
    }

    const payment: PaymentIntent = {
      id: checkout.id,
      paymentId: checkout.id,
      ledgerId,
      plan: plan.planId,
      planId: plan.planId,
      months,
      seats: isTeamsPlan ? teamSeats : null,
      amountUsd,
      amount: amountUsd,
      currency: 'USD',
      amountRemainingUsd: amountUsd,
      paidAmountUsd: 0,
      status: 'awaiting_payment',
      provider: checkout.adapterId,
      providerAdapterId: checkout.adapterId,
      method,
      hostedUrl: checkout.url,
      url: checkout.url,
      expiresAt,
      pollAfterMs: nextAction.pollAfterMs,
      nextAction,
      instructions: nextAction.instructions,
      providerState: 'created',
      couponId: coupon?.offer.couponId ?? null,
      createdAt: now,
      updatedAt: now,
      completedAt: null,
      cancelledAt: null,
      resumedByPaymentId: null,
      resumedFromPaymentId: null,
      isGift: Boolean(data.giftRecipientId),
    }

    return {
      ok: true,
      url: checkout.url,
      id: checkout.id,
      paymentId: checkout.id,
      status: 'awaiting_payment',
      amountUsd,
      amountRemainingUsd: amountUsd,
      expiresAt,
      pollAfterMs: nextAction.pollAfterMs,
      nextAction,
      payment,
      requiresHostedPayment: true,
    }
  } catch (error) {
    if (couponReserved && coupon) {
      await releaseCouponRedemption(coupon.offer.couponId).catch(() => undefined)
    }
    const message = error instanceof Error ? error.message : 'Could not start checkout.'
    console.error('[Billing] Checkout start failed', error)
    return { ok: false, error: message }
  }
}
