import { calculateTotalSubscriptionPrice } from './pricing'
import {
  acquireCheckoutIpnLock,
  getPendingCheckout,
  markPendingCheckoutConsumed,
  releaseCheckoutIpnLock,
  updatePaymentState,
  updatePaymentStatusFromProvider,
} from './pending'
import {
  fetchBlockBeeCheckoutState,
  shouldVerifyBlockBeeWebhookSignature,
  verifyBlockBeeWebhookPostSignature,
} from './blockbee-verify'
import { verifyBachsWebhookSignature } from './bachs'
import { validateEvent, WebhookVerificationError } from '@kelviq/node-sdk'
import { and, desc, eq } from 'drizzle-orm'
import { db, schema } from '../db/client'
import {
  activatePaidSubscription,
  logBillingWebhook,
  syncSubscriptionPrefs,
} from './fulfillment'
import { consumeCouponForCheckout } from './coupons.server'
import { tierFromKelviqPlanIdentifier } from './kelviq'
import { recordCompletedSponsorship } from '../sponsorship.server'

function parseSponsorshipMeta(raw: string | null): Record<string, unknown> {
  if (!raw) return {}
  try {
    const parsed: unknown = JSON.parse(raw)
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {}
  } catch {
    return {}
  }
}

function parseWebhookParams(rawBody: string): URLSearchParams {
  const trimmed = rawBody.trim()
  if (trimmed.startsWith('{')) {
    try {
      const parsed: unknown = JSON.parse(trimmed)
      if (parsed && typeof parsed === 'object') {
        const params = new URLSearchParams()
        for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
          if (value === undefined || value === null) continue
          params.set(key, typeof value === 'object' ? JSON.stringify(value) : String(value))
        }
        return params
      }
    } catch {
      return new URLSearchParams(trimmed)
    }
  }
  return new URLSearchParams(trimmed)
}

function parsePaidUsd(params: URLSearchParams): number {
  const raw =
    params.get('paid_amount_fiat') ??
    params.get('received_amount_fiat') ??
    params.get('value_paid_fiat') ??
    params.get('value_paid') ??
    '0'
  const parsed = Number.parseFloat(raw)
  return Number.isFinite(parsed) ? parsed : 0
}

function paymentLooksComplete(params: URLSearchParams): boolean {
  const isPaid = params.get('is_paid')
  const status = String(params.get('status') ?? '').toLowerCase()
  const confirmed = params.get('confirmed')
  const paidOk = isPaid === '1' || confirmed === '1' || status === 'done'
  const checkoutDone = status === 'done'
  const legacyNumeric = status === '1' || status === '2'
  return paidOk && (checkoutDone || legacyNumeric || confirmed === '1')
}

export async function handleBlockBeeWebhook(request: Request): Promise<Response> {
  let rawBody = ''
  try {
    rawBody = await request.text()
  } catch {
    return new Response('Bad body', { status: 400 })
  }

  const signature = request.headers.get('x-ca-signature')

  if (shouldVerifyBlockBeeWebhookSignature()) {
    if (!verifyBlockBeeWebhookPostSignature(rawBody, signature)) {
      await logBillingWebhook({
        provider: 'blockbee',
        payload: rawBody,
        headers: { signature: signature ?? '' },
        status: 'signature_failed',
        errorMessage: 'Signature verification failed',
      })
      return new Response('Unauthorized', { status: 401 })
    }
  } else {
    console.warn('[BlockBee IPN] BLOCKBEE_ALLOW_UNSIGNED_WEBHOOKS=true — signatures NOT verified')
  }

  const params = parseWebhookParams(rawBody)
  const paymentId = String(params.get('payment_id') ?? '').trim()
  if (!paymentId) return new Response('Missing payment_id', { status: 400 })
  const webhookAt = new Date().toISOString()
  if (!paymentLooksComplete(params)) {
    const rawStatus = String(params.get('status') ?? '').toLowerCase()
    const expired =
      rawStatus === 'expired' ||
      params.get('is_expired') === '1' ||
      params.get('is_expired') === 'true'
    const pending =
      rawStatus === 'pending' ||
      rawStatus === 'confirming' ||
      rawStatus === 'confirm' ||
      rawStatus === 'processing' ||
      params.get('is_pending') === '1' ||
      params.get('is_pending') === 'true' ||
      params.get('is_paid') === '1' ||
      params.get('confirmed') === '1'
    if (expired) {
      await updatePaymentStatusFromProvider({
        paymentId,
        status: 'expired',
        providerState: rawStatus || 'expired',
        lastWebhookAt: webhookAt,
      })
    } else if (pending) {
      await updatePaymentStatusFromProvider({
        paymentId,
        status: 'confirming',
        providerState: rawStatus || 'pending',
        lastWebhookAt: webhookAt,
      })
    }
    return new Response('*ok*', { status: 200 })
  }

  const pending = await getPendingCheckout(paymentId)
  if (!pending) {
    console.error(`[BlockBee IPN] No pending checkout for payment_id=${paymentId} — refusing fulfillment`)
    return new Response('*ok*', { status: 200 })
  }

  const meta = pending.meta
  const valuePaidUsd = parsePaidUsd(params)
  if (valuePaidUsd <= 0) {
    console.warn('[BlockBee IPN] Missing paid fiat amount')
    await updatePaymentState(paymentId, {
      providerState: 'missing_paid_amount',
      lastWebhookAt: webhookAt,
    })
    return new Response('*ok*', { status: 200 })
  }

  const floor = meta.expectedAmountUsd * 0.88
  if (valuePaidUsd + 1e-6 < floor) {
    console.warn(
      `[BlockBee IPN] Paid ${valuePaidUsd} below expected floor ${floor} (registered ${meta.expectedAmountUsd})`,
    )
    await updatePaymentStatusFromProvider({
      paymentId,
      status: 'underpaid',
      providerState: 'underpaid',
      hostedUrl: meta.hostedUrl ?? undefined,
      amountUsd: meta.expectedAmountUsd,
      paidAmountUsd: valuePaidUsd,
      amountRemainingUsd: Math.max(0, meta.expectedAmountUsd - valuePaidUsd),
      method: meta.method ?? undefined,
      provider: meta.providerAdapterId || 'blockbee',
      lastWebhookAt: webhookAt,
    })
    return new Response('*ok*', { status: 200 })
  }

  const remoteState = await fetchBlockBeeCheckoutState(paymentId)
  if (remoteState === 'unpaid') {
    await logBillingWebhook({
      paymentId,
      provider: 'blockbee',
      payload: rawBody,
      status: 'failed',
      errorMessage: 'Out-of-band checkout state is unpaid',
    })
    await updatePaymentStatusFromProvider({
      paymentId,
      status: 'awaiting_payment',
      providerState: 'unpaid',
      hostedUrl: meta.hostedUrl ?? undefined,
      amountUsd: meta.expectedAmountUsd,
      amountRemainingUsd: meta.expectedAmountUsd,
      method: meta.method ?? undefined,
      provider: meta.providerAdapterId || 'blockbee',
      lastWebhookAt: webhookAt,
    })
    return new Response('*ok*', { status: 200 })
  }

  // Discounted checkouts register their adjusted price; fall back to list
  // price only for intents created before coupons were recorded.
  const expectedPrice =
    Number(meta.expectedAmountUsd) ||
    calculateTotalSubscriptionPrice(meta.planId, meta.months, 'CRYPTO', meta.seats ?? undefined)
  const safeExpected = expectedPrice > 0 ? expectedPrice : 0.0001
  const ratio = valuePaidUsd / safeExpected
  const effectiveRatio = ratio >= 0.95 ? 1 : ratio

  const lock = await acquireCheckoutIpnLock(paymentId)
  if (lock === 'skip') return new Response('*ok*', { status: 200 })
  if (lock === 'retry') return new Response('retry', { status: 503 })

  try {
    const sponsorMeta = parseSponsorshipMeta(meta.couponId ?? null)
    if (meta.planId.toUpperCase().startsWith('SPONSOR_') || sponsorMeta.isSponsorship === true) {
      const tier =
        String(sponsorMeta.tier ?? meta.planId.replace(/^SPONSOR_/i, '').toLowerCase()) ||
        'supporter'
      await recordCompletedSponsorship({
        userId:
          meta.payerUserId && meta.payerUserId !== 'guest_sponsor' ? meta.payerUserId : null,
        sponsorName: meta.giftRecipientName ?? null,
        sponsorUrl: typeof sponsorMeta.sponsorUrl === 'string' ? sponsorMeta.sponsorUrl : null,
        sponsorEmail: typeof sponsorMeta.sponsorEmail === 'string' ? sponsorMeta.sponsorEmail : null,
        sponsorMessage: meta.giftMessage ?? null,
        amount: valuePaidUsd,
        provider: 'blockbee',
        tier,
        txHash: paymentId,
        isPublic: sponsorMeta.isPublic !== false,
        isAnonymous: sponsorMeta.isAnonymous === true,
        metadata: { blockBeePaymentId: paymentId, paidUsd: valuePaidUsd },
      })

      await markPendingCheckoutConsumed(paymentId, {
        paidAmountUsd: valuePaidUsd,
        providerState: 'completed',
      })
      await logBillingWebhook({
        paymentId,
        provider: 'blockbee',
        payload: rawBody,
        headers: { signature: signature ?? '' },
        status: 'success',
        metadata: { sponsorship: true, tier },
      })
      return new Response('*ok*', { status: 200 })
    }

    const result = await activatePaidSubscription({
      paymentId,
      payerUserId: meta.payerUserId,
      planId: meta.planId,
      months: meta.months,
      amountUsd: valuePaidUsd,
      provider: meta.providerAdapterId || 'blockbee',
      effectiveRatio,
      seats: meta.seats ?? null,
      giftRecipientId: meta.giftRecipientId ?? null,
      giftRecipientName: meta.giftRecipientName ?? null,
      giftMessage: meta.giftMessage ?? null,
      metadata: {
        isGift: Boolean(meta.giftRecipientId && meta.giftRecipientId !== meta.payerUserId),
        giftRecipientId: meta.giftRecipientId ?? null,
      },
    })

    if (!result.ok) {
      console.warn(`[BlockBee IPN] Payment too small after ratio for ${meta.payerUserId}`)
      await releaseCheckoutIpnLock(paymentId)
      await updatePaymentStatusFromProvider({
        paymentId,
        status: 'underpaid',
        providerState: 'credit_too_small',
        hostedUrl: meta.hostedUrl ?? undefined,
        amountUsd: meta.expectedAmountUsd,
        paidAmountUsd: valuePaidUsd,
        amountRemainingUsd: Math.max(0, meta.expectedAmountUsd - valuePaidUsd),
        method: meta.method ?? undefined,
        provider: meta.providerAdapterId || 'blockbee',
        lastWebhookAt: webhookAt,
      })
      return new Response('*ok*', { status: 200 })
    }

    if (meta.couponId) {
      await consumeCouponForCheckout({
        couponId: meta.couponId,
        userId: result.targetUserId,
        subscriptionId: result.subscriptionId,
      }).catch((error: unknown) => {
        console.error('[BlockBee IPN] Failed to consume coupon', error)
      })
    }

    await logBillingWebhook({
      paymentId,
      provider: 'blockbee',
      payload: rawBody,
      headers: { signature: signature ?? '' },
      status: 'success',
      metadata: {
        isGift: result.isGift,
        targetUserId: result.targetUserId,
        subscriptionId: result.subscriptionId,
      },
    })

    return new Response('*ok*', { status: 200 })
  } catch (error) {
    console.error('[BlockBee IPN] Error processing:', error)
    await logBillingWebhook({
      paymentId,
      provider: 'blockbee',
      payload: rawBody,
      headers: { signature: signature ?? '' },
      status: 'failed',
      errorMessage: error instanceof Error ? error.message : String(error),
    })
    await releaseCheckoutIpnLock(paymentId)
    return new Response('Error', { status: 500 })
  }
}

type KelviqEvent = {
  id?: string
  type?: string
  test?: boolean
  created_at?: string
  data?: { object?: Record<string, unknown> }
}

const KELVIQ_SUBSCRIPTION_EVENTS = new Set([
  'subscription.created',
  'subscription.updated',
  'subscription.plan_changed',
  'subscription.cancelled',
])

function parseMaybeJson(value: unknown): Record<string, unknown> {
  if (!value) return {}
  if (typeof value === 'object') return value as Record<string, unknown>
  try {
    const parsed: unknown = JSON.parse(String(value))
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {}
  } catch {
    return {}
  }
}

function readStringField(record: Record<string, unknown>, key: string): string {
  const value = record[key]
  return typeof value === 'string' ? value.trim() : ''
}

function toIso(value: unknown): string | null {
  if (!value) return null
  const ms = new Date(String(value)).getTime()
  return Number.isFinite(ms) ? new Date(ms).toISOString() : null
}

async function fulfillKelviqCheckout(
  event: KelviqEvent,
  rawBody: string,
): Promise<Response> {
  const object = event.data?.object ?? {}
  const metadata = parseMaybeJson(object.metadata)
  const checkoutId =
    readStringField(object, 'id') ||
    readStringField(object, 'checkout_session_id') ||
    readStringField(object, 'checkoutSessionId') ||
    String(event.id ?? '').trim()
  if (!checkoutId) return new Response('Missing checkout id', { status: 400 })

  const pending = await getPendingCheckout(checkoutId)
  if (!pending) {
    console.error(`[Kelviq Webhook] No registered checkout intent for checkoutId=${checkoutId}`)
    return Response.json({ received: true, status: 'unknown_checkout' })
  }

  const meta = pending.meta
  const targetUserId = meta.giftRecipientId || meta.payerUserId
  if (!targetUserId) return Response.json({ received: true, status: 'no_user' })

  const expectedAmountUsd = Number(meta.expectedAmountUsd) || 0
  const collectedRaw = object.amount ?? metadata.expectedAmountUsd
  const hasCollectedField =
    collectedRaw !== undefined &&
    collectedRaw !== null &&
    String(collectedRaw).trim() !== ''
  const parsedCollected = hasCollectedField ? Number.parseFloat(String(collectedRaw)) : NaN
  const collectedUsd = hasCollectedField
    ? Number.isFinite(parsedCollected)
      ? parsedCollected
      : 0
    : expectedAmountUsd
  const tolerance = 0.01
  if (expectedAmountUsd > 0 && collectedUsd + tolerance < expectedAmountUsd) {
    console.warn(
      `[Kelviq Webhook] Collected ${collectedUsd} below expected ${expectedAmountUsd} for checkoutId=${checkoutId}`,
    )
    await logBillingWebhook({
      paymentId: checkoutId,
      provider: 'kelviq',
      payload: rawBody,
      status: 'failed',
      errorMessage: 'Underpaid checkout',
    })
    await updatePaymentStatusFromProvider({
      paymentId: checkoutId,
      status: 'underpaid',
      providerState: 'underpaid',
      hostedUrl: meta.hostedUrl ?? undefined,
      amountUsd: expectedAmountUsd,
      paidAmountUsd: collectedUsd,
      amountRemainingUsd: Math.max(0, expectedAmountUsd - collectedUsd),
      method: meta.method ?? undefined,
      provider: meta.providerAdapterId || 'kelviq',
      lastWebhookAt: new Date().toISOString(),
    })
    return Response.json({ received: true, status: 'underpaid' })
  }

  const lock = await acquireCheckoutIpnLock(checkoutId)
  if (lock === 'skip') return Response.json({ received: true, fulfilled: true, alreadyProcessed: true })
  if (lock === 'retry') return new Response('retry', { status: 503 })

  try {
    const result = await activatePaidSubscription({
      paymentId: checkoutId,
      payerUserId: meta.payerUserId,
      planId: meta.planId,
      months: meta.months,
      amountUsd: expectedAmountUsd > 0 ? expectedAmountUsd : collectedUsd,
      provider: meta.providerAdapterId || 'kelviq',
      effectiveRatio: 1,
      seats: meta.seats ?? null,
      giftRecipientId: meta.giftRecipientId ?? null,
      giftRecipientName: meta.giftRecipientName ?? null,
      giftMessage: meta.giftMessage ?? null,
      metadata: {
        isGift: Boolean(meta.giftRecipientId && meta.giftRecipientId !== meta.payerUserId),
        kelviqEventId: event.id ?? null,
        kelviqCheckoutSessionId: checkoutId,
        kelviqSubscriptionId: readStringField(object, 'subscription_id') || null,
      },
    })

    if (!result.ok) {
      await releaseCheckoutIpnLock(checkoutId)
      await updatePaymentStatusFromProvider({
        paymentId: checkoutId,
        status: 'underpaid',
        providerState: 'credit_too_small',
        hostedUrl: meta.hostedUrl ?? undefined,
        amountUsd: expectedAmountUsd,
        paidAmountUsd: collectedUsd,
        amountRemainingUsd: Math.max(0, expectedAmountUsd - collectedUsd),
        method: meta.method ?? undefined,
        provider: meta.providerAdapterId || 'kelviq',
        lastWebhookAt: new Date().toISOString(),
      })
      return Response.json({ received: true, status: 'credit_too_small' })
    }

    if (meta.couponId) {
      await consumeCouponForCheckout({
        couponId: meta.couponId,
        userId: result.targetUserId,
        subscriptionId: result.subscriptionId,
      }).catch((error: unknown) => {
        console.error('[Kelviq Webhook] Failed to consume coupon', error)
      })
    }

    await logBillingWebhook({
      paymentId: checkoutId,
      provider: 'kelviq',
      payload: rawBody,
      status: 'success',
      metadata: {
        isGift: result.isGift,
        targetUserId: result.targetUserId,
        subscriptionId: result.subscriptionId,
      },
    })

    return Response.json({ received: true, fulfilled: true })
  } catch (error) {
    console.error('[Kelviq Webhook] Error fulfilling subscription:', error)
    await logBillingWebhook({
      paymentId: checkoutId,
      provider: 'kelviq',
      payload: rawBody,
      status: 'failed',
      errorMessage: error instanceof Error ? error.message : String(error),
    })
    await releaseCheckoutIpnLock(checkoutId)
    return new Response('Internal error', { status: 500 })
  }
}

async function applyKelviqSubscriptionEvent(event: KelviqEvent, eventType: string): Promise<void> {
  const object = event.data?.object ?? {}
  const metadata = parseMaybeJson(object.metadata)
  const customer =
    object.customer && typeof object.customer === 'object'
      ? (object.customer as Record<string, unknown>)
      : {}
  const userId =
    readStringField(object, 'customer_id') ||
    readStringField(customer, 'customer_id') ||
    readStringField(customer, 'id') ||
    readStringField(metadata, 'userId')
  if (!userId) return

  const planRecord =
    object.plan && typeof object.plan === 'object'
      ? (object.plan as Record<string, unknown>)
      : {}
  const tier =
    tierFromKelviqPlanIdentifier(
      readStringField(planRecord, 'identifier') ||
        readStringField(planRecord, 'name') ||
        readStringField(object, 'plan_identifier'),
    ) || 'PRO'

  const statusRaw = readStringField(object, 'status').toLowerCase()
  const cancelled =
    eventType === 'subscription.cancelled' ||
    ['cancelled', 'canceled', 'expired', 'incomplete_expired', 'paused', 'unpaid'].includes(
      statusRaw,
    )
  const periodEnd =
    toIso(object.end_date) ||
    toIso(object.billing_period_end_time) ||
    toIso(object.billingPeriodEndTime)
  const periodStart =
    toIso(object.start_date) ||
    toIso(object.billing_period_start_time) ||
    toIso(object.billingPeriodStartTime)

  const rows = await db
    .select()
    .from(schema.subscriptions)
    .where(eq(schema.subscriptions.userId, userId))
    .orderBy(desc(schema.subscriptions.createdAt))
    .limit(1)
  const existing = rows.at(0)
  if (!existing) return

  const now = new Date().toISOString()
  await db
    .update(schema.subscriptions)
    .set({
      status: cancelled ? 'cancelled' : 'active',
      tier: tier.toLowerCase(),
      plan: tier,
      ...(periodStart ? { currentPeriodStart: periodStart } : {}),
      ...(periodEnd ? { currentPeriodEnd: periodEnd } : {}),
      metadata: JSON.stringify({
        ...parseMaybeJson(existing.metadata),
        provider: 'kelviq',
        kelviqSubscriptionId: readStringField(object, 'id') || null,
        kelviqStatus: statusRaw || null,
        lastKelviqEventType: eventType,
        lastKelviqEventId: event.id ?? null,
        updatedAt: now,
      }),
      updatedAt: now,
    })
    .where(eq(schema.subscriptions.id, existing.id))

  if (periodEnd) {
    await syncSubscriptionPrefs(userId, tier, periodEnd)
  }
  if (cancelled && periodEnd && new Date(periodEnd).getTime() <= Date.now()) {
    await db
      .update(schema.profiles)
      .set({ status: 'FREE', updatedAt: now })
      .where(eq(schema.profiles.userId, userId))
      .catch((error: unknown) => {
        console.error('[Kelviq Webhook] Failed to sync profile status', error)
      })
  }
}

export async function handleKelviqWebhook(request: Request): Promise<Response> {
  let rawBody = ''
  try {
    rawBody = await request.text()
  } catch {
    return new Response('Bad request body', { status: 400 })
  }

  const secret = process.env.KELVIQ_WEBHOOK_SECRET?.trim()
  if (!secret) {
    console.error('[Kelviq Webhook] KELVIQ_WEBHOOK_SECRET is not configured')
    return new Response('Webhook secret not configured', { status: 500 })
  }

  const headerRecord = Object.fromEntries(request.headers.entries())
  let event: KelviqEvent
  try {
    event = validateEvent(rawBody, headerRecord, secret)
  } catch (error) {
    if (error instanceof WebhookVerificationError) {
      console.error('[Kelviq Webhook] Invalid signature rejected')
      await logBillingWebhook({
        provider: 'kelviq',
        payload: rawBody,
        status: 'signature_failed',
        errorMessage: 'Signature verification failed',
      })
      return new Response('Invalid signature', { status: 403 })
    }
    console.error('[Kelviq Webhook] Failed to validate payload:', error)
    return new Response('Invalid payload', { status: 400 })
  }

  const eventId = String(event.id || (headerRecord['webhook-id'] ?? '')).trim() || null
  if (eventId) {
    const duplicate = await db
      .select({ id: schema.billingWebhookLogs.id })
      .from(schema.billingWebhookLogs)
      .where(
        and(
          eq(schema.billingWebhookLogs.provider, 'kelviq'),
          eq(schema.billingWebhookLogs.paymentId, eventId),
          eq(schema.billingWebhookLogs.status, 'success'),
        ),
      )
      .limit(1)
    if (duplicate.length > 0) return Response.json({ received: true, duplicate: true })
  }

  if (event.test === true) {
    await logBillingWebhook({
      paymentId: eventId,
      provider: 'kelviq',
      payload: rawBody,
      status: 'success',
      metadata: { type: event.type, test: true },
    })
    return Response.json({ received: true, test: true })
  }

  const eventType = String(event.type ?? '').trim().toLowerCase()
  try {
    if (eventType === 'checkout.completed') {
      return await fulfillKelviqCheckout(event, rawBody)
    }
    if (KELVIQ_SUBSCRIPTION_EVENTS.has(eventType)) {
      await applyKelviqSubscriptionEvent(event, eventType)
    } else if (eventType === 'invoice.payment_failed') {
      // Dunning: keep access while Kelviq retries; cancellation arrives later.
      console.warn('[Kelviq Webhook] Invoice payment failed', {
        eventId: event.id,
        invoice: (event.data?.object ?? {}).id,
      })
    } else {
      console.log('[Kelviq Webhook] Ignoring event type', { eventType, eventId: event.id })
    }
  } catch (error) {
    console.error('[Kelviq Webhook] Processing failed:', error)
    await logBillingWebhook({
      paymentId: eventId,
      provider: 'kelviq',
      payload: rawBody,
      status: 'failed',
      errorMessage: error instanceof Error ? error.message : String(error),
      metadata: { type: event.type },
    })
    return Response.json({ received: false, error: 'processing_failed' }, { status: 500 })
  }

  await logBillingWebhook({
    paymentId: eventId,
    provider: 'kelviq',
    payload: rawBody,
    status: 'success',
    metadata: { type: event.type },
  })
  return Response.json({ received: true })
}

type BachsEvent = {
  id?: string
  type?: string
  data?: Record<string, unknown>
}

export async function handleBachsWebhook(request: Request): Promise<Response> {
  let rawBody = ''
  try {
    rawBody = await request.text()
  } catch {
    return new Response('Bad request body', { status: 400 })
  }

  const headers = Object.fromEntries(request.headers.entries())
  if (!verifyBachsWebhookSignature(rawBody, request.headers)) {
    console.error('[Bachs Webhook] Invalid signature rejected')
    await logBillingWebhook({
      provider: 'bachs',
      payload: rawBody,
      headers: { signature: request.headers.get('x-bachs-signature-v2') || request.headers.get('x-bachs-signature') || '' },
      status: 'signature_failed',
      errorMessage: 'Signature verification failed',
    })
    return new Response('Invalid signature', { status: 401 })
  }

  let event: BachsEvent
  try {
    const parsed: unknown = JSON.parse(rawBody)
    if (!parsed || typeof parsed !== 'object') throw new Error('not an object')
    event = parsed
  } catch {
    return new Response('Invalid JSON payload', { status: 400 })
  }

  const eventType = String(event.type || '').trim().toLowerCase()
  const eventData = event.data && typeof event.data === 'object' ? event.data : {}
  const isCheckoutCompleted = eventType === 'checkout.completed'
  const isCollectionSucceeded = eventType === 'collection.succeeded'

  if (!isCheckoutCompleted && !isCollectionSucceeded) {
    await logBillingWebhook({
      paymentId: String(event.id ?? '').trim() || null,
      provider: 'bachs',
      payload: rawBody,
      headers,
      status: 'success',
      metadata: { type: event.type ?? null, ignored: true },
    })
    return Response.json({ received: true, ignored: true })
  }

  const checkoutId = String(eventData.checkout_id || eventData.reference || '').trim()
  if (
    isCheckoutCompleted &&
    eventData.payment_status !== 'paid' &&
    eventData.payment_status !== 'no_payment_required'
  ) {
    if (checkoutId) {
      const paymentStatus = String(eventData.payment_status || 'pending').toLowerCase()
      await updatePaymentStatusFromProvider({
        paymentId: checkoutId,
        status: paymentStatus === 'failed' || paymentStatus === 'declined' ? 'failed' : 'confirming',
        providerState: paymentStatus,
        lastWebhookAt: new Date().toISOString(),
      })
    }
    return Response.json({ received: true, pending: true })
  }
  if (!checkoutId) {
    return new Response('Missing checkout_id', { status: 400 })
  }

  const pending = await getPendingCheckout(checkoutId)
  if (!pending) {
    console.error(
      `[Bachs Webhook] No registered checkout intent for checkoutId=${checkoutId} — refusing fulfillment`,
    )
    return Response.json({ received: true, status: 'unknown_checkout' })
  }

  const meta = pending.meta
  const targetUserId = meta.giftRecipientId || meta.payerUserId
  if (!targetUserId) {
    return Response.json({ received: true, status: 'no_user' })
  }

  const expectedAmountUsd = Number(meta.expectedAmountUsd) || 0
  const pricing =
    eventData.pricing && typeof eventData.pricing === 'object'
      ? (eventData.pricing as Record<string, unknown>)
      : {}
  const rawCollected = eventData.amount ?? pricing.amount
  const hasCollectedField =
    rawCollected !== undefined &&
    rawCollected !== null &&
    String(rawCollected).trim() !== ''
  const parsedCollected = hasCollectedField ? Number.parseFloat(String(rawCollected)) : NaN
  const collectedUsd = hasCollectedField
    ? Number.isFinite(parsedCollected)
      ? parsedCollected
      : 0
    : expectedAmountUsd
  if (expectedAmountUsd > 0 && collectedUsd + 0.01 < expectedAmountUsd) {
    console.warn(
      `[Bachs Webhook] Collected ${collectedUsd} below expected ${expectedAmountUsd} for checkoutId=${checkoutId}`,
    )
    await logBillingWebhook({
      paymentId: checkoutId,
      provider: 'bachs',
      payload: rawBody,
      headers,
      status: 'failed',
      errorMessage: 'Underpaid checkout',
    })
    await updatePaymentStatusFromProvider({
      paymentId: checkoutId,
      status: 'underpaid',
      providerState: 'underpaid',
      hostedUrl: meta.hostedUrl ?? undefined,
      amountUsd: expectedAmountUsd,
      paidAmountUsd: collectedUsd,
      amountRemainingUsd: Math.max(0, expectedAmountUsd - collectedUsd),
      method: meta.method ?? undefined,
      provider: meta.providerAdapterId || 'bachs',
      lastWebhookAt: new Date().toISOString(),
    })
    return Response.json({ received: true, status: 'underpaid' })
  }

  const lock = await acquireCheckoutIpnLock(checkoutId)
  if (lock === 'skip') {
    return Response.json({ received: true, fulfilled: true, alreadyProcessed: true })
  }
  if (lock === 'retry') {
    return new Response('retry', { status: 503 })
  }

  try {
    const sponsorMeta = parseSponsorshipMeta(meta.couponId ?? null)
    if (meta.planId.toUpperCase().startsWith('SPONSOR_') || sponsorMeta.isSponsorship === true) {
      const tier =
        String(sponsorMeta.tier ?? meta.planId.replace(/^SPONSOR_/i, '').toLowerCase()) ||
        'supporter'
      await recordCompletedSponsorship({
        userId:
          meta.payerUserId && meta.payerUserId !== 'guest_sponsor' ? meta.payerUserId : null,
        sponsorName: meta.giftRecipientName ?? null,
        sponsorUrl: typeof sponsorMeta.sponsorUrl === 'string' ? sponsorMeta.sponsorUrl : null,
        sponsorEmail: typeof sponsorMeta.sponsorEmail === 'string' ? sponsorMeta.sponsorEmail : null,
        sponsorMessage: meta.giftMessage ?? null,
        amount: collectedUsd,
        provider: 'bachs',
        tier,
        txHash: checkoutId,
        isPublic: sponsorMeta.isPublic !== false,
        isAnonymous: sponsorMeta.isAnonymous === true,
        metadata: {
          bachsCheckoutId: checkoutId,
          bachsEventId: event.id ?? null,
          paidUsd: collectedUsd,
        },
      })

      await markPendingCheckoutConsumed(checkoutId, {
        paidAmountUsd: collectedUsd,
        providerState: 'completed',
      })
      await logBillingWebhook({
        paymentId: checkoutId,
        provider: 'bachs',
        payload: rawBody,
        headers,
        status: 'success',
        metadata: { sponsorship: true, tier },
      })
      return Response.json({ received: true, fulfilled: true, sponsorship: true })
    }

    const result = await activatePaidSubscription({
      paymentId: checkoutId,
      payerUserId: meta.payerUserId,
      planId: meta.planId,
      months: meta.months,
      amountUsd: collectedUsd,
      provider: meta.providerAdapterId || 'bachs',
      effectiveRatio: 1,
      seats: meta.seats ?? null,
      giftRecipientId: meta.giftRecipientId ?? null,
      giftRecipientName: meta.giftRecipientName ?? null,
      giftMessage: meta.giftMessage ?? null,
      metadata: {
        isGift: Boolean(meta.giftRecipientId && meta.giftRecipientId !== meta.payerUserId),
        bachsEventId: event.id ?? null,
        bachsCheckoutId: checkoutId,
        bachsEventType: eventType,
      },
    })

    if (!result.ok) {
      await releaseCheckoutIpnLock(checkoutId)
      await updatePaymentStatusFromProvider({
        paymentId: checkoutId,
        status: 'underpaid',
        providerState: 'credit_too_small',
        hostedUrl: meta.hostedUrl ?? undefined,
        amountUsd: expectedAmountUsd,
        paidAmountUsd: collectedUsd,
        amountRemainingUsd: Math.max(0, expectedAmountUsd - collectedUsd),
        method: meta.method ?? undefined,
        provider: meta.providerAdapterId || 'kelviq',
        lastWebhookAt: new Date().toISOString(),
      })
      return Response.json({ received: true, status: 'credit_too_small' })
    }

    if (meta.couponId) {
      await consumeCouponForCheckout({
        couponId: meta.couponId,
        userId: result.targetUserId,
        subscriptionId: result.subscriptionId,
      }).catch((error: unknown) => {
        console.error('[Bachs Webhook] Failed to consume coupon', error)
      })
    }

    await logBillingWebhook({
      paymentId: checkoutId,
      provider: 'bachs',
      payload: rawBody,
      headers,
      status: 'success',
      metadata: {
        isGift: result.isGift,
        targetUserId: result.targetUserId,
        subscriptionId: result.subscriptionId,
      },
    })

    return Response.json({ received: true, fulfilled: true })
  } catch (error) {
    console.error('[Bachs Webhook] Error fulfilling subscription:', error)
    await logBillingWebhook({
      paymentId: checkoutId,
      provider: 'bachs',
      payload: rawBody,
      headers,
      status: 'failed',
      errorMessage: error instanceof Error ? error.message : String(error),
    })
    await releaseCheckoutIpnLock(checkoutId)
    return new Response('Internal error', { status: 500 })
  }
}
