import { createServerFn } from '@tanstack/react-start'
import { getRequestHeaders } from '@tanstack/react-start/server'
import { eq } from 'drizzle-orm'
import { auth } from '../auth'
import { db, schema } from '../db/client'
import {
  listEnabledPaymentMethods,
  resolveAdapterForMethod,
} from './providers'
import type { EnabledPaymentMethod } from './providers'
import { registerPendingCheckout } from './pending'
import {
  calculateTotalSubscriptionPrice,
  getPricingPlans,
  monthsFromPlanId,
  resolveCheckoutPlan,
} from './pricing'
import { PaymentMethod } from './types'
import type { CheckoutGiftDetails } from './types'
import { resolveBillingNotifyUrl, resolveBillingSuccessUrl } from './urls'
import { recordCouponRedemption, validateCouponForUser } from './coupons'
import type { ValidatedCoupon } from './coupons'
import { activatePaidSubscription } from './fulfillment'

export type BillingOptions = {
  enabled: boolean
  methods: EnabledPaymentMethod[]
  plans: Array<{ ledgerKey: string; name: string; priceUsd: number; description: string }>
}

/**
 * Commerce follows the deployment surface: self-hosting turns checkout off,
 * cloud keeps it on unless explicitly disabled. TanStack deployments do not
 * depend on NEXT_PUBLIC flags, so PRICING_TIERS_ENABLED alone must not gate.
 */
export function billingCommerceEnabled(): boolean {
  const selfHosted = (process.env.SELFHOSTED ?? process.env.SELFHOST_MODE ?? '').trim()
  if (['true', '1', 'yes', 'on'].includes(selfHosted.toLowerCase())) return false
  const explicit = process.env.BILLING_COMMERCE_ENABLED ?? process.env.PRICING_TIERS_ENABLED
  if (explicit === undefined || explicit.trim() === '') return true
  return ['true', '1', 'yes', 'on'].includes(explicit.trim().toLowerCase())
}

export const getBillingOptions = createServerFn({ method: 'GET' }).handler(
  async (): Promise<BillingOptions> => {
    if (!billingCommerceEnabled()) return { enabled: false, methods: [], plans: [] }
    return {
      enabled: true,
      methods: listEnabledPaymentMethods(),
      plans: getPricingPlans().map((plan) => ({
        ledgerKey: plan.ledgerKey,
        name: plan.name,
        priceUsd: plan.priceUsd,
        description: plan.description,
      })),
    }
  },
)

export type StartCheckoutInput = {
  planId: string
  method: string
  months: number | null
  countryCode: string
  couponId: string | null
  giftRecipientId: string | null
  giftRecipientName: string | null
  giftMessage: string | null
}

export type StartCheckoutResult =
  | { ok: true; url: string; id: string }
  | { ok: false; error: string; authRequired?: boolean }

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

function validateStartCheckoutInput(input: unknown): StartCheckoutInput {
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
      return { ok: true, url: applied.toString(), id: coupon.offer.couponId }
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

  const requestedMonths = coupon
    ? Math.min(coupon.offer.months, 36)
    : data.months && data.months > 0
      ? Math.min(data.months, 36)
      : monthsFromPlanId(plan.planId)
  // Card processors bill monthly or yearly only; multi-month prepay stays crypto.
  const months = method === PaymentMethod.CARD ? (requestedMonths >= 12 ? 12 : 1) : requestedMonths

  const baseAmountUsd = calculateTotalSubscriptionPrice(plan.planId, months, method)
  const discountPercent = coupon?.offer.discountPercent ?? 0
  const amountUsd = Math.round(baseAmountUsd * (1 - discountPercent / 100) * 100) / 100

  const successUrl = (): string => {
    const redirect = new URL(resolveBillingSuccessUrl())
    redirect.searchParams.set('order_id', user.id)
    return redirect.toString()
  }

  if (coupon && amountUsd <= 0.00001) {
    const activation = await activatePaidSubscription({
      paymentId: `coupon_checkout_${coupon.offer.couponId}_${user.id}_${Date.now()}`,
      payerUserId: user.id,
      planId: plan.planId,
      months,
      amountUsd: 0,
      provider: 'manual',
      effectiveRatio: 1,
      lifetime: coupon.offer.isLifetime,
      metadata: { couponCode: coupon.offer.couponId, source: 'coupon_checkout' },
    })
    if (!activation.ok) {
      return { ok: false, error: 'This pass could not be applied to your account.' }
    }
    await recordCouponRedemption({
      couponId: coupon.offer.couponId,
      userId: user.id,
      subscriptionId: activation.subscriptionId,
      redemptionCount: coupon.redemptionCount,
      redemptionLimit: coupon.redemptionLimit,
      metadata: coupon.metadata,
    }).catch((error: unknown) => {
      console.error('[Billing] Failed to record coupon redemption', error)
    })
    return { ok: true, url: successUrl(), id: activation.subscriptionId }
  }

  const notify = new URL(resolveBillingNotifyUrl())
  notify.searchParams.set('order_id', user.id)
  notify.searchParams.set('plan_id', plan.planId)
  notify.searchParams.set('months', String(months))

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
      options: coupon
        ? {
            couponId: coupon.offer.couponId,
            discountPercent: coupon.offer.discountPercent,
            adjustedAmountUsd: amountUsd,
          }
        : undefined,
      amountUsd,
      notifyUrl: notify.toString(),
      redirectUrl: redirect.toString(),
    })

    const now = new Date().toISOString()
    await db
      .insert(schema.billingTransactions)
      .values({
        id: `tx_${crypto.randomUUID()}`,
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
          months,
          countryCode: data.countryCode,
          couponId: coupon?.offer.couponId ?? null,
          discountPercent: coupon?.offer.discountPercent ?? null,
          giftRecipientId: data.giftRecipientId,
          giftRecipientName: data.giftRecipientName,
          giftMessage: data.giftMessage,
          createdAt: now,
        }),
        createdAt: now,
        updatedAt: now,
      })
      .catch((error: unknown) => {
        console.error('[Billing] Failed to record pending transaction', error)
      })

    if (checkout.adapterId !== 'stub') {
      await registerPendingCheckout({
        paymentId: checkout.id,
        providerAdapterId: checkout.adapterId,
        payerUserId: user.id,
        planId: plan.planId,
        months,
        countryCode: data.countryCode,
        expectedAmountUsd: amountUsd,
        giftRecipientId: data.giftRecipientId,
        giftRecipientName: data.giftRecipientName,
        giftMessage: data.giftMessage,
        couponId: coupon?.offer.couponId ?? null,
      })
    }

    return { ok: true, url: checkout.url, id: checkout.id }
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Could not start checkout.'
    console.error('[Billing] Checkout start failed', error)
    return { ok: false, error: message }
  }
}

export const startCheckout = createServerFn({ method: 'POST' })
  .validator(validateStartCheckoutInput)
  .handler(async ({ data }): Promise<StartCheckoutResult> => {
    if (!billingCommerceEnabled()) {
      return { ok: false, error: 'Checkout is disabled on this deployment.' }
    }
    const session = await auth.api.getSession({ headers: getRequestHeaders() })
    if (!session) {
      return { ok: false, error: 'Sign in to continue checkout', authRequired: true }
    }
    return startCheckoutForUser({ id: session.user.id, email: session.user.email }, data)
  })
