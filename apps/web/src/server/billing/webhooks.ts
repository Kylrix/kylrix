import { calculateTotalSubscriptionPrice } from './pricing'
import {
  acquireCheckoutIpnLock,
  getPendingCheckout,
  markPendingCheckoutConsumed,
  releaseCheckoutIpnLock,
} from './pending'
import {
  fetchBlockBeeCheckoutState,
  shouldVerifyBlockBeeWebhookSignature,
  verifyBlockBeeWebhookPostSignature,
} from './blockbee-verify'
import { verifyBachsWebhookSignature } from './bachs-verify'
import { activatePaidSubscription, logBillingWebhook } from './fulfillment'
import { consumeCouponForCheckout } from './coupons'
import { recordCompletedSponsorship } from '../sponsorship'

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
  if (!paymentLooksComplete(params)) return new Response('*ok*', { status: 200 })

  const pending = await getPendingCheckout(paymentId)
  if (!pending) {
    console.error(`[BlockBee IPN] No pending checkout for payment_id=${paymentId} — refusing fulfillment`)
    return new Response('*ok*', { status: 200 })
  }

  const meta = pending.meta
  const valuePaidUsd = parsePaidUsd(params)
  if (valuePaidUsd <= 0) {
    console.warn('[BlockBee IPN] Missing paid fiat amount')
    return new Response('*ok*', { status: 200 })
  }

  const floor = meta.expectedAmountUsd * 0.88
  if (valuePaidUsd + 1e-6 < floor) {
    console.warn(
      `[BlockBee IPN] Paid ${valuePaidUsd} below expected floor ${floor} (registered ${meta.expectedAmountUsd})`,
    )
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
    return new Response('*ok*', { status: 200 })
  }

  // Discounted checkouts register their adjusted price; fall back to list
  // price only for intents created before coupons were recorded.
  const expectedPrice =
    Number(meta.expectedAmountUsd) ||
    calculateTotalSubscriptionPrice(meta.planId, meta.months, 'CRYPTO')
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

      await markPendingCheckoutConsumed(paymentId)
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

export async function handleBachsWebhook(request: Request): Promise<Response> {
  let rawBody = ''
  try {
    rawBody = await request.text()
  } catch {
    return new Response('Bad request body', { status: 400 })
  }

  if (!verifyBachsWebhookSignature(rawBody, request.headers)) {
    console.error('[Bachs Webhook] Invalid signature rejected')
    await logBillingWebhook({
      provider: 'bachs',
      payload: rawBody,
      status: 'signature_failed',
      errorMessage: 'Signature verification failed',
    })
    return new Response('Invalid signature', { status: 401 })
  }

  let event: Record<string, unknown>
  try {
    const parsed: unknown = JSON.parse(rawBody)
    if (!parsed || typeof parsed !== 'object') throw new Error('not an object')
    event = parsed as Record<string, unknown>
  } catch {
    return new Response('Invalid JSON payload', { status: 400 })
  }

  const eventType = String(event.type ?? '').toLowerCase()
  const eventData =
    event.data && typeof event.data === 'object' ? (event.data as Record<string, unknown>) : {}
  const isCheckoutCompleted = eventType === 'checkout.completed'
  const isCollectionSucceeded = eventType === 'collection.succeeded'

  if (!isCheckoutCompleted && !isCollectionSucceeded) {
    return Response.json({ received: true, ignored: true })
  }

  if (
    isCheckoutCompleted &&
    eventData.payment_status !== 'paid' &&
    eventData.payment_status !== 'no_payment_required'
  ) {
    return Response.json({ received: true, pending: true })
  }

  const checkoutId = String(eventData.checkout_id ?? eventData.reference ?? '').trim()
  if (!checkoutId) return new Response('Missing checkout_id', { status: 400 })

  const pending = await getPendingCheckout(checkoutId)
  if (!pending) {
    console.error(`[Bachs Webhook] No registered checkout intent for checkoutId=${checkoutId}`)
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
  const collectedUsd =
    Number.parseFloat(String(eventData.amount ?? pricing.amount ?? '')) || expectedAmountUsd
  if (expectedAmountUsd > 0 && collectedUsd + 0.01 < expectedAmountUsd) {
    console.warn(
      `[Bachs Webhook] Collected ${collectedUsd} below expected ${expectedAmountUsd} for checkoutId=${checkoutId}`,
    )
    return Response.json({ received: true, status: 'underpaid' })
  }

  const lock = await acquireCheckoutIpnLock(checkoutId)
  if (lock === 'skip') {
    return Response.json({ received: true, fulfilled: true, alreadyProcessed: true })
  }
  if (lock === 'retry') return new Response('retry', { status: 503 })

  try {
    const result = await activatePaidSubscription({
      paymentId: checkoutId,
      payerUserId: meta.payerUserId,
      planId: meta.planId,
      months: meta.months,
      amountUsd: collectedUsd,
      provider: meta.providerAdapterId || 'bachs',
      effectiveRatio: 1,
      giftRecipientId: meta.giftRecipientId ?? null,
      giftRecipientName: meta.giftRecipientName ?? null,
      giftMessage: meta.giftMessage ?? null,
      metadata: {
        isGift: Boolean(meta.giftRecipientId && meta.giftRecipientId !== meta.payerUserId),
        bachsEventId: event.id ?? null,
      },
    })

    if (!result.ok) {
      await releaseCheckoutIpnLock(checkoutId)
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
      status: 'failed',
      errorMessage: error instanceof Error ? error.message : String(error),
    })
    await releaseCheckoutIpnLock(checkoutId)
    return new Response('Internal error', { status: 500 })
  }
}
