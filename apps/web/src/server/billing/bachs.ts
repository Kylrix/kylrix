// Namespace import avoids Vite's browser-external top-level property access
// when this server module is reachable from a client module graph.
import * as nodeCrypto from 'node:crypto'
import { PaymentMethod } from './types'
import type {
  BillingProviderAdapter,
  CheckoutSession,
  CreateCheckoutInput,
} from './types'

const CHECKOUT_TIMEOUT_MS = 25_000
const DEFAULT_SANDBOX_API_BASE = 'https://sandbox-api.bachs.io'
const DEFAULT_LIVE_API_BASE = 'https://api.bachs.io'

export function resolveBachsApiKey(): string {
  return (
    process.env.BACHS_API ||
    process.env.BACHS_API_KEY ||
    process.env.BACHS_SECRET_KEY ||
    ''
  ).trim()
}

export function isBachsConfigured(): boolean {
  return Boolean(resolveBachsApiKey())
}

export function resolveBachsApiBase(apiKey: string): string {
  const override = process.env.BACHS_API_BASE?.trim().replace(/\/+$/, '')
  if (override) return override

  const env = (process.env.BACHS_ENVIRONMENT || '').trim().toLowerCase()
  if (env === 'sandbox' || apiKey.startsWith('sk_sandbox_')) {
    return DEFAULT_SANDBOX_API_BASE
  }
  return DEFAULT_LIVE_API_BASE
}

function asRecord(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {}
}

function readString(record: Record<string, unknown>, key: string): string {
  const value = record[key]
  return typeof value === 'string' ? value.trim() : ''
}

export type BachsCheckoutState = 'paid' | 'pending' | 'expired' | 'failed' | 'unknown'

/**
 * Read-only provider state lookup used by payment refresh. A `paid` result is
 * normalized to confirming only; signed webhooks remain the fulfillment authority.
 */
export async function fetchBachsCheckoutState(
  checkoutId: string,
): Promise<BachsCheckoutState> {
  const apiKey = resolveBachsApiKey()
  if (!apiKey || !checkoutId) return 'unknown'
  try {
    const response = await fetch(
      `${resolveBachsApiBase(apiKey)}/v1/checkout-sessions/${encodeURIComponent(checkoutId)}`,
      {
        headers: {
          Authorization: `Bearer ${apiKey}`,
          Accept: 'application/json',
        },
        signal: AbortSignal.timeout(10_000),
      },
    )
    if (!response.ok) return 'unknown'
    const data = asRecord(await response.json())
    const status = readString(data, 'status').toLowerCase()
    const paymentStatus = readString(data, 'payment_status').toLowerCase()
    if (status === 'completed' || paymentStatus === 'paid') return 'paid'
    if (['expired', 'cancelled', 'canceled'].includes(status)) return 'expired'
    if (['failed', 'declined'].includes(status) || ['failed', 'declined'].includes(paymentStatus)) {
      return 'failed'
    }
    if (
      ['pending', 'open', 'created', 'processing', 'requires_payment_method'].includes(status) ||
      ['pending', 'processing', 'requires_payment_method'].includes(paymentStatus)
    ) {
      return 'pending'
    }
    return 'unknown'
  } catch {
    return 'unknown'
  }
}

export class BachsBillingAdapter implements BillingProviderAdapter {
  id = 'bachs'
  method = PaymentMethod.CARD
  displayName = 'Credit / Debit Card (Bachs)'

  isConfigured(): boolean {
    return isBachsConfigured()
  }

  async createCheckoutSession(input: CreateCheckoutInput): Promise<CheckoutSession> {
    const apiKey = resolveBachsApiKey()
    if (!apiKey) {
      throw new Error('BACHS_API is not configured')
    }

    const apiBase = resolveBachsApiBase(apiKey)
    const payload: Record<string, unknown> = {
      pricing: {
        currency: 'USD',
        amount: input.amountUsd.toFixed(2),
        price_type: 'fixed',
      },
      payment_method_types: ['USD_CARD'],
      success_url: input.redirectUrl,
      cancel_url: input.redirectUrl,
      metadata: {
        planId: input.planId,
        userId: input.userId,
        months: String(input.months),
        seats: input.seats ? String(input.seats) : '',
        countryCode: input.countryCode,
        couponId: input.options?.couponId || '',
        giftRecipientId: input.giftDetails?.recipientUserId || '',
        giftRecipientName: input.giftDetails?.recipientName || '',
        giftMessage: input.giftDetails?.giftMessage || '',
      },
    }
    if (input.email) {
      payload.customer = { email: input.email }
    }

    const response = await fetch(`${apiBase}/v1/checkout-sessions`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(CHECKOUT_TIMEOUT_MS),
    })

    const data = asRecord(await response.json().catch(() => ({})))
    if (!response.ok) {
      const message =
        readString(data, 'detail') ||
        readString(data, 'message') ||
        readString(data, 'error_code') ||
        JSON.stringify(data)
      throw new Error(`Bachs API error (${response.status}): ${message}`)
    }

    const checkoutId = readString(data, 'checkout_id') || readString(data, 'id')
    const checkoutUrl = readString(data, 'checkout_url') || readString(data, 'url')
    if (!checkoutId || !checkoutUrl) {
      throw new Error('Bachs returned an incomplete checkout session')
    }

    return {
      id: checkoutId,
      url: checkoutUrl,
      provider: this.method,
      adapterId: this.id,
    }
  }

  async verifyTransaction(transactionId: string): Promise<boolean> {
    return (await fetchBachsCheckoutState(transactionId)) === 'paid'
  }
}

/**
 * Bachs sends either `X-Bachs-Signature-V2: t=...,v1=...,v1=...` or the legacy
 * pair `X-Bachs-Signature` + `X-Bachs-Timestamp`. Both sign `"{timestamp}.{rawBody}"`
 * with HMAC-SHA256 hex using BACHS_WEBHOOK_SECRET.
 */
export function verifyBachsWebhookSignature(
  rawBody: string,
  headers: Headers | Record<string, string | null | undefined>,
  secret?: string,
  toleranceSeconds = 300,
): boolean {
  const signingSecret = (secret || process.env.BACHS_WEBHOOK_SECRET || '').trim()
  if (!signingSecret) {
    return (
      process.env.NODE_ENV === 'development' &&
      process.env.BACHS_ALLOW_UNSIGNED_WEBHOOKS === 'true'
    )
  }

  const getHeader = (name: string): string => {
    if (typeof (headers as Headers).get === 'function') {
      return (headers as Headers).get(name) || ''
    }
    const map = headers as Record<string, string | null | undefined>
    return map[name] || map[name.toLowerCase()] || map[name.toUpperCase()] || ''
  }

  const checkSignature = (timestamp: number, signatures: string[]): boolean => {
    if (!Number.isFinite(timestamp) || Math.abs(Date.now() / 1000 - timestamp) > toleranceSeconds) {
      return false
    }
    const expected = nodeCrypto.createHmac('sha256', signingSecret)
      .update(`${timestamp}.${rawBody}`, 'utf8')
      .digest('hex')
    const expectedBuffer = Buffer.from(expected)
    return signatures.some((sig) => {
      const candidate = Buffer.from(sig)
      return (
        candidate.length === expectedBuffer.length &&
        nodeCrypto.timingSafeEqual(expectedBuffer, candidate)
      )
    })
  }

  const v2Header = getHeader('x-bachs-signature-v2')
  if (v2Header) {
    const parts = v2Header.split(',').reduce<Partial<Record<string, string[]>>>((acc, pair) => {
      const [key, value] = pair.split('=')
      if (key && value) {
        const list = acc[key] ?? []
        list.push(value)
        acc[key] = list
      }
      return acc
    }, {})
    const timestamp = Number.parseInt(parts.t?.[0] ?? '', 10)
    return checkSignature(timestamp, parts.v1 ?? [])
  }

  const timestampHeader = getHeader('x-bachs-timestamp')
  const signatureHeader = getHeader('x-bachs-signature')
  if (!timestampHeader || !signatureHeader) return false
  return checkSignature(Number.parseInt(timestampHeader, 10), [signatureHeader])
}
