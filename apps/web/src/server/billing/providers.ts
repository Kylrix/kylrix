import { PaymentMethod } from './types'
import type {
  BillingProviderAdapter,
  CheckoutSession,
  CreateCheckoutInput,
} from './types'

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
}

class BachsBillingAdapter implements BillingProviderAdapter {
  id = 'bachs'
  method = PaymentMethod.CARD
  displayName = 'Card (Bachs)'

  isConfigured(): boolean {
    return Boolean(process.env.BACHS_API_KEY?.trim())
  }

  private apiBase(apiKey: string): string {
    const override = process.env.BACHS_API_BASE?.trim().replace(/\/+$/, '')
    if (override) return override
    const env = (process.env.BACHS_ENVIRONMENT ?? '').trim().toLowerCase()
    if (env === 'sandbox' || apiKey.startsWith('sk_sandbox_')) return 'https://sandbox-api.bachs.io'
    return 'https://api.bachs.io'
  }

  async createCheckoutSession(input: CreateCheckoutInput): Promise<CheckoutSession> {
    const apiKey = process.env.BACHS_API_KEY?.trim()
    if (!apiKey) throw new Error('BACHS_API_KEY is not configured')

    const payload: Record<string, unknown> = {
      pricing: { currency: 'USD', amount: input.amountUsd.toFixed(2), price_type: 'fixed' },
      payment_method_types: ['USD_CARD'],
      success_url: input.redirectUrl,
      cancel_url: input.redirectUrl,
      metadata: {
        planId: input.planId,
        userId: input.userId,
        months: String(input.months),
        countryCode: input.countryCode,
        couponId: input.options?.couponId ?? '',
        giftRecipientId: input.giftDetails?.recipientUserId ?? '',
        giftRecipientName: input.giftDetails?.recipientName ?? '',
      },
    }
    if (input.email) payload.customer = { email: input.email }

    const response = await fetch(`${this.apiBase(apiKey)}/v1/checkout-sessions`, {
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
      throw new Error(`Bachs API error (${response.status}): ${describeProviderError(data)}`)
    }

    const checkoutId = readString(data, 'checkout_id') || readString(data, 'id')
    const checkoutUrl = readString(data, 'checkout_url') || readString(data, 'url')
    if (!checkoutId || !checkoutUrl) {
      throw new Error('Bachs returned an incomplete checkout session')
    }

    return { id: checkoutId, url: checkoutUrl, provider: this.method, adapterId: this.id }
  }

  async verifyTransaction(checkoutId: string): Promise<boolean> {
    const apiKey = process.env.BACHS_API_KEY?.trim()
    if (!apiKey) return false
    try {
      const response = await fetch(
        `${this.apiBase(apiKey)}/v1/checkout-sessions/${encodeURIComponent(checkoutId)}`,
        {
          headers: { Authorization: `Bearer ${apiKey}`, Accept: 'application/json' },
          signal: AbortSignal.timeout(CHECKOUT_TIMEOUT_MS),
        },
      )
      if (!response.ok) return false
      const data = asRecord(await response.json())
      return readString(data, 'status') === 'completed' || readString(data, 'payment_status') === 'paid'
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
    const paymentId = `stub_${input.userId}_${Date.now()}`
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
      methods.push({
        id: 'CARD',
        label: 'Card',
        description: 'Visa and Mastercard, securely processed by Bachs.',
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
