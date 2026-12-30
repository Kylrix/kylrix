import { and, desc, eq, sql } from 'drizzle-orm'
import { db, schema } from '../db/client'
import {
  buildPaymentIntentsFromRows,
  buildPaymentIntentFromRows,
  buildPaymentStatePatch,
  parsePaymentMetadata,
} from './payment-state'
import type { PaymentIntent, PaymentStatus } from './payment-state'
import { updatePaymentState } from './pending'
import {
  resolveBillingEmail,
  startCheckoutForUser,
} from './checkout-actions'
import type { StartCheckoutInput, StartCheckoutSuccess } from './checkout-actions'
import { fetchBlockBeeCheckoutState } from './blockbee-verify'
import {
  fetchBachsCheckoutState,
  isBachsConfigured,
} from './bachs'
import { getBillingAdapter } from './providers'

export class PaymentServiceError extends Error {
  status: number
  code: string

  constructor(status: number, message: string, code = 'payment_error') {
    super(message)
    this.status = status
    this.code = code
  }
}

type PaymentRow = typeof schema.billingTransactions.$inferSelect

function loadRowsForUserPayment(userId: string, paymentId: string): Promise<PaymentRow[]> {
  return db
    .select()
    .from(schema.billingTransactions)
    .where(
      and(
        eq(schema.billingTransactions.userId, userId),
        eq(schema.billingTransactions.paymentId, paymentId),
      ),
    )
    .limit(10)
}

function collectMetadata(rows: PaymentRow[]): Record<string, unknown> {
  const registry = rows.find((row) => row.id.startsWith('bbp_'))
  const primary = rows.find((row) => !row.id.startsWith('bbp_')) ?? registry ?? rows[0]
  if (primary.id === registry?.id) return parsePaymentMetadata(primary.metadata)
  return {
    ...(registry ? parsePaymentMetadata(registry.metadata) : {}),
    ...parsePaymentMetadata(primary.metadata),
  }
}

function stringValue(record: Record<string, unknown>, key: string): string | null {
  const value = record[key]
  return typeof value === 'string' && value.trim() ? value.trim() : null
}

function numberValue(record: Record<string, unknown>, key: string): number | null {
  const value = record[key]
  if (value === null || value === undefined || value === '') return null
  const parsed = typeof value === 'number' ? value : Number.parseInt(String(value), 10)
  return Number.isFinite(parsed) ? parsed : null
}

function isPast(iso: string | null, nowMs: number): boolean {
  if (!iso) return false
  const ms = new Date(iso).getTime()
  return Number.isFinite(ms) && ms <= nowMs
}

export type PaymentRefreshInfo = {
  checkedAt: string
  providerChecked: boolean
  providerState: 'paid' | 'pending' | 'expired' | 'failed' | 'unknown'
  statusChanged: boolean
  webhookAuthoritative: true
  note: string
}

export type RefreshedPaymentIntent = PaymentIntent & { refresh: PaymentRefreshInfo }

export async function listBillingPayments(
  userId: string,
  options: { status?: string | null; limit?: number } = {},
): Promise<{ payments: PaymentIntent[]; count: number }> {
  const limit = Math.min(Math.max(1, options.limit ?? 20), 100)
  const rows = await db
    .select()
    .from(schema.billingTransactions)
    .where(
      and(
        eq(schema.billingTransactions.userId, userId),
        sql`COALESCE(${schema.billingTransactions.provider}, '') <> 'manual'`,
        sql`CAST(REPLACE(COALESCE(${schema.billingTransactions.amountUsd}, '0'), '$', '') AS REAL) > 0`,
      ),
    )
    .orderBy(desc(schema.billingTransactions.createdAt))
    .limit(Math.min(200, limit * 4))
  const statusFilter = options.status?.trim().toLowerCase() || null
  const intents = buildPaymentIntentsFromRows(rows).filter((intent) =>
    statusFilter ? intent.status === statusFilter : true,
  )
  const payments = intents.slice(0, limit)
  return { payments, count: payments.length }
}

export async function getBillingPayment(
  userId: string,
  paymentId: string,
): Promise<PaymentIntent> {
  const id = paymentId.trim()
  if (!id) throw new PaymentServiceError(400, 'paymentId is required', 'missing_payment_id')
  const rows = await loadRowsForUserPayment(userId, id)
  const intent = buildPaymentIntentFromRows(rows)
  if (!intent) throw new PaymentServiceError(404, 'Payment not found', 'payment_not_found')
  return intent
}

async function checkProviderState(
  provider: string,
  paymentId: string,
): Promise<{
  checked: boolean
  state: 'paid' | 'pending' | 'expired' | 'failed' | 'unknown'
}> {
  const normalized = provider.trim().toLowerCase()
  if (normalized === 'blockbee') {
    if (!process.env.BLOCKBEE_API?.trim()) return { checked: false, state: 'unknown' }
    const state = await fetchBlockBeeCheckoutState(paymentId)
    if (state === 'paid') return { checked: true, state: 'paid' }
    if (state === 'unpaid') return { checked: true, state: 'expired' }
    return { checked: true, state: 'unknown' }
  }
  if (normalized === 'bachs') {
    if (!isBachsConfigured()) return { checked: false, state: 'unknown' }
    return { checked: true, state: await fetchBachsCheckoutState(paymentId) }
  }
  if (normalized === 'kelviq') {
    const adapter = getBillingAdapter('kelviq')
    if (!adapter?.isConfigured()) return { checked: false, state: 'unknown' }
    const verify = adapter.verifyTransaction
    const paid = verify
      ? await verify.call(adapter, paymentId).catch(() => false)
      : false
    return { checked: true, state: paid ? 'paid' : 'unknown' }
  }
  return { checked: false, state: 'unknown' }
}

function statusAfterProviderRefresh(input: {
  current: PaymentStatus
  providerState: 'paid' | 'pending' | 'expired' | 'failed' | 'unknown'
  expiresAt: string | null
  nowMs: number
}): PaymentStatus {
  const { current, providerState } = input
  if (providerState === 'paid') return 'confirming'
  if (providerState === 'expired') return 'expired'
  if (providerState === 'failed') return 'failed'
  if (providerState === 'pending') {
    if (current === 'awaiting_payment' && isPast(input.expiresAt, input.nowMs)) return 'expired'
    return current
  }
  if (current === 'awaiting_payment' && isPast(input.expiresAt, input.nowMs)) return 'expired'
  return current
}

function providerStateLabel(
  state: 'paid' | 'pending' | 'expired' | 'failed' | 'unknown',
): string | undefined {
  if (state === 'paid') return 'provider_reported_paid'
  if (state === 'pending') return 'provider_pending'
  if (state === 'expired') return 'provider_expired'
  if (state === 'failed') return 'provider_failed'
  return undefined
}

function refreshNote(
  checked: boolean,
  state: PaymentRefreshInfo['providerState'],
): string {
  if (!checked) {
    return 'No out-of-band provider check is available for this payment; local lifecycle rules were applied.'
  }
  if (state === 'paid') {
    return 'Provider reports payment; the signed provider webhook remains authoritative and will complete fulfillment.'
  }
  if (state === 'expired') return 'Provider reports the checkout expired. Resume to start a fresh checkout.'
  if (state === 'failed') return 'Provider reports the payment failed. Resume to start a fresh checkout.'
  if (state === 'pending') return 'Provider reports payment is still pending.'
  return 'Provider state is unavailable; local lifecycle rules were applied.'
}

export async function refreshBillingPayment(
  userId: string,
  paymentId: string,
): Promise<RefreshedPaymentIntent> {
  const intent = await getBillingPayment(userId, paymentId)
  const now = new Date().toISOString()
  const nowMs = Date.now()
  if (intent.status === 'completed') {
    return {
      ...intent,
      refresh: {
        checkedAt: now,
        providerChecked: false,
        providerState: 'paid',
        statusChanged: false,
        webhookAuthoritative: true,
        note: 'Payment is already completed; no provider check is needed.',
      },
    }
  }

  const check = await checkProviderState(intent.provider || intent.providerAdapterId || '', paymentId)
  const nextStatus = statusAfterProviderRefresh({
    current: intent.status,
    providerState: check.state,
    expiresAt: intent.expiresAt,
    nowMs,
  })
  const label = providerStateLabel(check.state)
  const remaining =
    nextStatus === 'awaiting_payment' || nextStatus === 'confirming'
      ? Math.max(0, intent.amountUsd - intent.paidAmountUsd)
      : nextStatus === 'underpaid'
        ? intent.amountRemainingUsd > 0
          ? intent.amountRemainingUsd
          : Math.max(0, intent.amountUsd - intent.paidAmountUsd)
        : intent.amountRemainingUsd
  const patch = buildPaymentStatePatch({
    status: nextStatus,
    paymentId,
    hostedUrl: intent.hostedUrl ?? undefined,
    amountUsd: intent.amountUsd,
    amountRemainingUsd: remaining,
    paidAmountUsd: intent.paidAmountUsd,
    method: intent.method ?? undefined,
    provider: intent.provider,
    providerState:
      label ??
      (nextStatus === 'expired' ? 'expired_locally' : intent.providerState ?? undefined),
    expiresAt: intent.expiresAt ?? undefined,
    lastCheckedAt: now,
  })
  await updatePaymentState(paymentId, patch)
  const refreshed = await getBillingPayment(userId, paymentId)
  if (refreshed.status === 'completed') {
    return {
      ...refreshed,
      refresh: {
        checkedAt: now,
        providerChecked: check.checked,
        providerState: 'paid',
        statusChanged: true,
        webhookAuthoritative: true,
        note: 'A signed provider webhook completed fulfillment during refresh.',
      },
    }
  }
  return {
    ...refreshed,
    refresh: {
      checkedAt: now,
      providerChecked: check.checked,
      providerState: check.state,
      statusChanged: refreshed.status !== intent.status,
      webhookAuthoritative: true,
      note: refreshNote(check.checked, check.state),
    },
  }
}

export async function cancelBillingPayment(
  userId: string,
  paymentId: string,
): Promise<PaymentIntent> {
  const intent = await getBillingPayment(userId, paymentId)
  if (intent.status === 'completed') {
    throw new PaymentServiceError(
      409,
      'Payment already completed; it cannot be cancelled.',
      'already_completed',
    )
  }
  if (intent.status === 'cancelled') return intent
  const now = new Date().toISOString()
  const patch = buildPaymentStatePatch({
    status: 'cancelled',
    paymentId,
    hostedUrl: intent.hostedUrl ?? undefined,
    amountUsd: intent.amountUsd,
    amountRemainingUsd: intent.amountRemainingUsd,
    paidAmountUsd: intent.paidAmountUsd,
    method: intent.method ?? undefined,
    provider: intent.provider,
    providerState: 'cancelled_locally',
    cancelledAt: now,
    lastCheckedAt: now,
  })
  await updatePaymentState(paymentId, patch)
  const updated = await getBillingPayment(userId, paymentId)
  if (updated.status === 'completed') {
    throw new PaymentServiceError(
      409,
      'Payment completed before it could be cancelled.',
      'already_completed',
    )
  }
  return updated
}

export type ReopenedPaymentResult = PaymentIntent & {
  ok: true
  action: 'reopened'
  resumedFrom: string
}

export type RestartedPaymentResult = StartCheckoutSuccess & {
  action: 'restarted'
  resumedFrom: string
  previous: {
    paymentId: string
    status: PaymentStatus
    expiresAt: string | null
  }
}

export type ResumePaymentResult = ReopenedPaymentResult | RestartedPaymentResult

export async function resumeBillingPayment(
  userId: string,
  paymentId: string,
): Promise<ResumePaymentResult> {
  const rows = await loadRowsForUserPayment(userId, paymentId)
  const intent = buildPaymentIntentFromRows(rows)
  if (!intent) throw new PaymentServiceError(404, 'Payment not found', 'payment_not_found')
  if (intent.status === 'completed') {
    throw new PaymentServiceError(
      409,
      'Payment already completed; nothing to resume.',
      'already_completed',
    )
  }
  if (intent.status === 'awaiting_payment' || intent.status === 'confirming') {
    return {
      ...intent,
      ok: true,
      action: 'reopened',
      resumedFrom: paymentId,
    }
  }

  const email = await resolveBillingEmail(userId)
  if (!email) throw new PaymentServiceError(400, 'Account email missing', 'missing_email')
  if (email.endsWith('@unverified.kylrix.local')) {
    throw new PaymentServiceError(
      403,
      'Verify a real email before paid checkout: use POST /api/v1/auth/otp/send then /auth/otp/verify, or /auth/email/send then /auth/email/verify.',
      'email_verification_required',
    )
  }

  const meta = collectMetadata(rows)
  const method = stringValue(meta, 'method') ?? intent.method ?? ''
  if (!method) {
    throw new PaymentServiceError(
      400,
      'This payment has no stored method; start a new checkout with POST /api/v1/billing/checkout.',
      'missing_payment_method',
    )
  }
  const input: StartCheckoutInput = {
    planId: stringValue(meta, 'planId') ?? intent.planId,
    method,
    months: numberValue(meta, 'months') ?? intent.months,
    countryCode: stringValue(meta, 'countryCode') ?? 'US',
    couponId: stringValue(meta, 'couponId'),
    giftRecipientId: stringValue(meta, 'giftRecipientId'),
    giftRecipientName: stringValue(meta, 'giftRecipientName'),
    giftMessage: stringValue(meta, 'giftMessage'),
    seats: numberValue(meta, 'seats') ?? intent.seats,
  }
  const result = await startCheckoutForUser({ id: userId, email }, input)
  if (!result.ok) {
    throw new PaymentServiceError(400, result.error, 'checkout_start_failed')
  }
  const now = new Date().toISOString()
  if (result.paymentId) {
    await updatePaymentState(paymentId, {
      resumedByPaymentId: result.paymentId,
      lastCheckedAt: now,
    })
    await updatePaymentState(result.paymentId, {
      resumedFromPaymentId: paymentId,
      lastCheckedAt: now,
    })
  }
  const payment =
    result.payment && result.paymentId
      ? { ...result.payment, resumedFromPaymentId: paymentId, updatedAt: now }
      : result.payment
  return {
    ...result,
    payment,
    action: 'restarted',
    resumedFrom: paymentId,
    previous: {
      paymentId,
      status: intent.status,
      expiresAt: intent.expiresAt,
    },
  }
}
