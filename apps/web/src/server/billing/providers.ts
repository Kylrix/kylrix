import { ulid } from '@kylrix/protocol'
import { PaymentMethod } from './types'
import type {
  BillingProviderAdapter,
  CheckoutSession,
  CreateCheckoutInput,
} from './types'
import {
  KELVIQ_TEAM_EXTRA_SEATS_FEATURE,
  ensureKelviqDiscountCode,
  getKelviqClient,
  isKelviqConfigured,
  resolveKelviqPlan,
} from './kelviq'
import { BachsBillingAdapter } from './bachs'
import { extraTeamSeats } from './pricing-math'

const CHECKOUT_TIMEOUT_MS = 25_000

function asRecord(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {}
}

function readString(record: Record<string, unknown>, key: string): string {
  const value = record[key]
  return typeof value === 'string' ? value.trim() : ''
}

function describeProviderError(record: Record<string, unknown>): string {
  const message = readString(record, 'detail') || readString(record, 'message') || readString(record, 'error')
  if (message) return message
  return JSON.stringify(record)
}

export function parseEnabledMethods(): PaymentMethod[] {
  const raw = (process.env.BILLING_ENABLED_METHODS ?? '').trim()
  if (!raw) return [PaymentMethod.CRYPTO, PaymentMethod.CARD]
  const allowed = new Set<string>(Object.values(PaymentMethod))
  return raw
    .split(',')
    .map((entry) => entry.trim().toUpperCase())
    .filter((entry): entry is PaymentMethod => allowed.has(entry))
}

class BlockBeeBillingAdapter implements BillingProviderAdapter {
  id = 'blockbee'
  method = PaymentMethod.CRYPTO
  displayName = 'Crypto (BlockBee)'

  isConfigured(): boolean {
    return Boolean(process.env.BLOCKBEE_API?.trim())
  }

  async createCheckoutSession(input: CreateCheckoutInput): Promise<CheckoutSession> {
    const apiKey = process.env.BLOCKBEE_API?.trim()
    if (!apiKey) throw new Error('BLOCKBEE_API is not configured')

    const apiBase = (process.env.BLOCKBEE_API_BASE ?? 'https://api.blockbee.io').replace(/\/+$/, '')
    const params: Record<string, string> = {
      apikey: apiKey,
      value: input.amountUsd.toString(),
      currency: 'USD',
      redirect_url: input.redirectUrl,
      notify_url: input.notifyUrl,
      post: '1',
    }
    if (input.email) params.customer_email = input.email

    const response = await fetch(
      `${apiBase}/checkout/request/?${new URLSearchParams(params).toString()}`,
      { signal: AbortSignal.timeout(CHECKOUT_TIMEOUT_MS) },
    )
    const data = asRecord(await response.json())

    if (readString(data, 'status') !== 'success') {
      throw new Error(`BlockBee API error: ${describeProviderError(data)}`)
    }

    const paymentId = readString(data, 'payment_id')
    const paymentUrl = readString(data, 'payment_url')
    if (!paymentId || !paymentUrl) {
      throw new Error('BlockBee returned an incomplete checkout session')
    }

    return { id: paymentId, url: paymentUrl, provider: this.method, adapterId: this.id }
  }

  async verifyTransaction(): Promise<boolean> {
    return true
  }

  getSupportedCoins(): Array<{
    ticker: string
    name: string
    network: string
    symbol: string
    recommended?: boolean
  }> {
    return [
      { ticker: 'polygon/usdt', name: 'Tether USD (Polygon POS)', network: 'Polygon', symbol: 'USDT', recommended: true },
      { ticker: 'solana/usdt', name: 'Tether USD (Solana)', network: 'Solana', symbol: 'USDT', recommended: true },
      { ticker: 'tron/usdt', name: 'Tether USD (TRON TRC-20)', network: 'TRON', symbol: 'USDT', recommended: true },
      { ticker: 'btc', name: 'Bitcoin', network: 'Bitcoin', symbol: 'BTC' },
      { ticker: 'eth', name: 'Ethereum', network: 'Ethereum', symbol: 'ETH' },
      { ticker: 'sol', name: 'Solana', network: 'Solana', symbol: 'SOL' },
      { ticker: 'trx', name: 'TRON', network: 'TRON', symbol: 'TRX' },
      { ticker: 'ltc', name: 'Litecoin', network: 'Litecoin', symbol: 'LTC' },
      { ticker: 'doge', name: 'Dogecoin', network: 'Dogecoin', symbol: 'DOGE' },
    ]
  }
}

class KelviqBillingAdapter implements BillingProviderAdapter {
  id = 'kelviq'
  method = PaymentMethod.CARD
  displayName = 'Credit / Debit Card (Kelviq)'

  isConfigured(): boolean {
    return isKelviqConfigured()
  }

  async createCheckoutSession(input: CreateCheckoutInput): Promise<CheckoutSession> {
    const mapping = resolveKelviqPlan(input.planId, input.months)
    if (!mapping) {
      throw new Error('Kelviq checkout supports the Pro and Teams plans only.')
    }

    const extraSeats = mapping.tier === 'TEAMS' ? extraTeamSeats(input.seats) : 0
    const couponId = input.options?.couponId ?? null
    const discountPercent = Number(input.options?.discountPercent ?? 0)
    let discountCode: string | null = null
    if (discountPercent > 0 && discountPercent < 100 && couponId) {
      discountCode = await ensureKelviqDiscountCode({
        couponId,
        couponTitle: input.options?.couponTitle ?? null,
        planIdentifier: mapping.planIdentifier,
        discountPercent,
        redemptionLimit: input.options?.couponRedemptionLimit ?? 1,
        redemptionCount: input.options?.couponRedemptionCount ?? 0,
        expiresAt: input.options?.couponExpiresAt ?? null,
      })
    }

    const session = await getKelviqClient().checkout.createSession({
      planIdentifier: mapping.planIdentifier,
      chargePeriod: mapping.chargePeriod,
      customerId: input.userId,
      successUrl: input.redirectUrl,
      cancelUrl: input.redirectUrl,
      email: input.email ?? null,
      lockEmail: Boolean(input.email),
      defaultBillingCountry: input.countryCode || null,
      plansEnabled: [mapping.planIdentifier],
      billingPeriodsEnabled: [mapping.chargePeriod],
      discountsEnabled: false,
      ...(discountCode ? { discountCode } : {}),
      ...(extraSeats > 0
        ? {
            features: [
              { identifier: KELVIQ_TEAM_EXTRA_SEATS_FEATURE, quantity: extraSeats },
            ],
          }
        : {}),
      customization: {
        visibility: {
          planSelector: false,
          meteredFeatures: false,
          discountCodeField: false,
        },
      },
      metadata: {
        source: 'kylrix',
        planId: input.planId,
        userId: input.userId,
        months: mapping.months,
        seats: input.seats ?? null,
        extraSeats,
        chargePeriod: mapping.chargePeriod,
        countryCode: input.countryCode,
        couponId: input.options?.couponId ?? null,
        giftRecipientId: input.giftDetails?.recipientUserId ?? null,
        giftRecipientName: input.giftDetails?.recipientName ?? null,
        giftMessage: input.giftDetails?.giftMessage ?? null,
      },
    })

    if (!session.checkoutSessionId || !session.checkoutUrl) {
      throw new Error('Kelviq returned an incomplete checkout session')
    }

    return {
      id: session.checkoutSessionId,
      url: session.checkoutUrl,
      provider: this.method,
      adapterId: this.id,
    }
  }

  async verifyTransaction(transactionId: string): Promise<boolean> {
    try {
      const subscriptions = await getKelviqClient().subscriptions.list({
        status: ['active', 'trialing'],
      })
      const rows = Array.isArray(subscriptions.results) ? subscriptions.results : []
      return rows.some(
        (subscription) =>
          subscription.id === transactionId ||
          subscription.externalSubscriptionId === transactionId,
      )
    } catch {
      return false
    }
  }
}

/** Local/self-host checkout with no processor attached — proves the flow only. */
class StubBillingAdapter implements BillingProviderAdapter {
  id = 'stub'
  method = PaymentMethod.CRYPTO
  displayName = 'Stub (no processor)'

  isConfigured(): boolean {
    return true
  }

  async createCheckoutSession(input: CreateCheckoutInput): Promise<CheckoutSession> {
    const paymentId = ulid()
    const url = new URL(input.redirectUrl)
    url.searchParams.set('stub_checkout', '1')
    url.searchParams.set('payment_id', paymentId)
    url.searchParams.set('plan_id', input.planId)
    return { id: paymentId, url: url.toString(), provider: this.method, adapterId: this.id }
  }
}

const BUILTIN_ADAPTERS: BillingProviderAdapter[] = [
  new BlockBeeBillingAdapter(),
  new BachsBillingAdapter(),
  new KelviqBillingAdapter(),
  new StubBillingAdapter(),
]

const adapterById = new Map(BUILTIN_ADAPTERS.map((adapter) => [adapter.id, adapter]))

export function registerBillingAdapter(adapter: BillingProviderAdapter): void {
  const id = adapter.id.trim().toLowerCase()
  if (!id) throw new Error('Billing adapter id is required')
  if (adapterById.has(id)) throw new Error(`Billing adapter "${id}" is already registered`)
  adapterById.set(id, adapter)
}

export function getBillingAdapter(adapterId: string): BillingProviderAdapter | undefined {
  return adapterById.get(adapterId.trim().toLowerCase())
}

export function getSupportedBillingCoins() {
  const blockbee = getBillingAdapter('blockbee')
  return blockbee instanceof BlockBeeBillingAdapter ? blockbee.getSupportedCoins() : []
}

export function resolveCryptoBillingAdapter(): BillingProviderAdapter {
  const explicit = (process.env.BILLING_CRYPTO_PROVIDER ?? '').trim().toLowerCase()
  if (explicit) {
    const adapter = getBillingAdapter(explicit)
    if (!adapter) throw new Error(`Unknown BILLING_CRYPTO_PROVIDER="${explicit}"`)
    if (!adapter.isConfigured()) {
      throw new Error(`Billing adapter "${explicit}" is not configured for this deployment.`)
    }
    return adapter
  }
  const blockbee = getBillingAdapter('blockbee')
  if (blockbee?.isConfigured()) return blockbee
  const stub = getBillingAdapter('stub')
  if (!stub) throw new Error('Billing stub adapter is not registered')
  return stub
}

export function resolveCardBillingAdapter(): BillingProviderAdapter | null {
  const explicit = (process.env.BILLING_CARD_PROVIDER ?? '').trim().toLowerCase()
  if (explicit) {
    const adapter = getBillingAdapter(explicit)
    if (!adapter) throw new Error(`Unknown BILLING_CARD_PROVIDER="${explicit}"`)
    if (!adapter.isConfigured()) {
      throw new Error(`Billing adapter "${explicit}" is not configured for this deployment.`)
    }
    return adapter
  }
  const bachs = getBillingAdapter('bachs')
  if (bachs?.isConfigured()) return bachs
  const kelviq = getBillingAdapter('kelviq')
  if (kelviq?.isConfigured()) return kelviq
  return null
}

export type EnabledPaymentMethod = {
  id: 'CRYPTO' | 'CARD'
  label: string
  description: string
  adapterId: string
}

/**
 * Methods this deployment can actually charge with. A method whose adapter is
 * unconfigured is hidden instead of failing at click time.
 */
export function listEnabledPaymentMethods(): EnabledPaymentMethod[] {
  const allowed = parseEnabledMethods()
  const methods: EnabledPaymentMethod[] = []

  if (allowed.includes(PaymentMethod.CRYPTO)) {
    const adapter = resolveCryptoBillingAdapter()
    methods.push({
      id: 'CRYPTO',
      label: 'Crypto',
      description: 'BTC, ETH, USDT and other assets via BlockBee.',
      adapterId: adapter.id,
    })
  }

  if (allowed.includes(PaymentMethod.CARD)) {
    const adapter = resolveCardBillingAdapter()
    if (adapter) {
      const processor =
        adapter.id === 'bachs'
          ? 'Bachs'
          : adapter.id === 'kelviq'
            ? 'Kelviq'
            : adapter.displayName
      methods.push({
        id: 'CARD',
        label: 'Card',
        description: `Visa and Mastercard, securely processed by ${processor}.`,
        adapterId: adapter.id,
      })
    }
  }

  return methods
}

export function resolveAdapterForMethod(
  method: PaymentMethod,
): BillingProviderAdapter | null {
  return method === PaymentMethod.CRYPTO
    ? resolveCryptoBillingAdapter()
    : resolveCardBillingAdapter()
}
