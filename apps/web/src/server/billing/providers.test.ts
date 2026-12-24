import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const kelviqMocks = vi.hoisted(() => ({
  KELVIQ_TEAM_EXTRA_SEATS_FEATURE: 'team_extra_seats',
  ensureKelviqDiscountCode: vi.fn(),
  getKelviqClient: vi.fn(),
  isKelviqConfigured: vi.fn(),
  resolveKelviqPlan: vi.fn(),
}))

vi.mock('./kelviq', () => kelviqMocks)

const ENV_KEYS = [
  'BILLING_ENABLED_METHODS',
  'BILLING_CRYPTO_PROVIDER',
  'BILLING_CARD_PROVIDER',
  'BLOCKBEE_API',
  'BLOCKBEE_API_BASE',
  'BACHS_API',
  'BACHS_API_KEY',
  'BACHS_SECRET_KEY',
  'KELVIQ_SERVER_API_KEY',
]

const savedEnv = Object.fromEntries(ENV_KEYS.map((key) => [key, process.env[key]]))

const fetchMock = vi.fn()
let providers: typeof import('./providers')
let PaymentMethod: typeof import('./types').PaymentMethod

function input(overrides: Record<string, unknown> = {}) {
  return {
    planId: 'PRO_MONTH',
    userId: 'user-1',
    countryCode: 'US',
    months: 1,
    seats: null,
    email: 'buyer@example.test',
    amountUsd: 12,
    notifyUrl: 'https://kylrix.example/notify',
    redirectUrl: 'https://kylrix.example/success',
    ...overrides,
  }
}

function jsonResponse(body: unknown) {
  return { json: async () => body }
}

beforeEach(async () => {
  vi.clearAllMocks()
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
  for (const key of ENV_KEYS) delete process.env[key]
  delete process.env.KELVIQ_SERVER_API_KEY
  kelviqMocks.isKelviqConfigured.mockImplementation(() =>
    Boolean(process.env.KELVIQ_SERVER_API_KEY?.trim()),
  )
  kelviqMocks.getKelviqClient.mockReturnValue({
    checkout: { createSession: vi.fn(async () => ({ checkoutSessionId: 'cs-1', checkoutUrl: 'https://pay.example/cs-1' })) },
    subscriptions: { list: vi.fn(async () => ({ results: [] })) },
  })
  kelviqMocks.ensureKelviqDiscountCode.mockResolvedValue('SAVE15')
  kelviqMocks.resolveKelviqPlan.mockReturnValue(null)
  vi.resetModules()
  providers = await import('./providers')
  PaymentMethod = (await import('./types')).PaymentMethod
})

afterEach(() => {
  vi.unstubAllGlobals()
  for (const key of ENV_KEYS) {
    if (savedEnv[key] === undefined) delete process.env[key]
    else process.env[key] = savedEnv[key]
  }
})

describe('parseEnabledMethods', () => {
  it('defaults to crypto and card, filters unknown entries, and preserves order', () => {
    expect(providers.parseEnabledMethods()).toEqual(['CRYPTO', 'CARD'])
    process.env.BILLING_ENABLED_METHODS = ' card , crypto , btc '
    expect(providers.parseEnabledMethods()).toEqual(['CARD', 'CRYPTO'])
    process.env.BILLING_ENABLED_METHODS = 'invalid'
    expect(providers.parseEnabledMethods()).toEqual([])
  })
})

describe('adapter registry', () => {
  it('looks up adapters case-insensitively and exposes registry metadata', () => {
    const blockbee = providers.getBillingAdapter(' BlockBee ')
    expect(blockbee).toMatchObject({
      id: 'blockbee',
      method: 'CRYPTO',
      displayName: 'Crypto (BlockBee)',
    })
    expect(providers.getBillingAdapter('missing')).toBeUndefined()
    const coins = providers.getSupportedBillingCoins()
    expect(coins).toHaveLength(9)
    expect(coins.filter((coin) => coin.recommended).map((coin) => coin.ticker)).toEqual([
      'polygon/usdt',
      'solana/usdt',
      'tron/usdt',
    ])
  })

  it('validates and registers custom adapters once', async () => {
    const custom = {
      id: ' Custom ',
      method: PaymentMethod.CARD,
      displayName: 'Custom Pay',
      isConfigured: () => true,
      createCheckoutSession: vi.fn(),
    }
    expect(() => providers.registerBillingAdapter({ ...custom, id: '   ' })).toThrow(
      'Billing adapter id is required',
    )
    expect(() => providers.registerBillingAdapter({ ...custom, id: 'blockbee' })).toThrow(
      'Billing adapter "blockbee" is already registered',
    )
    providers.registerBillingAdapter(custom)
    expect(providers.getBillingAdapter('CUSTOM')).toMatchObject({ id: ' Custom ' })
    expect(() => providers.registerBillingAdapter(custom)).toThrow(
      'Billing adapter "custom" is already registered',
    )
  })
})

describe('adapter resolution', () => {
  it('resolves crypto adapters with explicit overrides and stub fallback', () => {
    expect(providers.resolveCryptoBillingAdapter().id).toBe('stub')
    process.env.BLOCKBEE_API = ' key '
    expect(providers.resolveCryptoBillingAdapter().id).toBe('blockbee')

    process.env.BILLING_CRYPTO_PROVIDER = ' Stub '
    expect(providers.resolveCryptoBillingAdapter().id).toBe('stub')

    process.env.BILLING_CRYPTO_PROVIDER = 'missing'
    expect(() => providers.resolveCryptoBillingAdapter()).toThrow(
      'Unknown BILLING_CRYPTO_PROVIDER="missing"',
    )

    delete process.env.BLOCKBEE_API
    process.env.BILLING_CRYPTO_PROVIDER = 'blockbee'
    expect(() => providers.resolveCryptoBillingAdapter()).toThrow(
      'Billing adapter "blockbee" is not configured for this deployment.',
    )

    providers.registerBillingAdapter({
      id: 'customcrypto',
      method: PaymentMethod.CRYPTO,
      displayName: 'Custom Crypto',
      isConfigured: () => false,
      createCheckoutSession: vi.fn(),
    })
    process.env.BILLING_CRYPTO_PROVIDER = 'customcrypto'
    expect(() => providers.resolveCryptoBillingAdapter()).toThrow(
      'Billing adapter "customcrypto" is not configured for this deployment.',
    )
  })

  it('resolves card adapters with bachs precedence, kelviq fallback, overrides, and null', () => {
    expect(providers.resolveCardBillingAdapter()).toBeNull()

    process.env.KELVIQ_SERVER_API_KEY = 'kelviq-key'
    expect(providers.resolveCardBillingAdapter()?.id).toBe('kelviq')

    process.env.BACHS_API = 'bachs-key'
    expect(providers.resolveCardBillingAdapter()?.id).toBe('bachs')

    process.env.BILLING_CARD_PROVIDER = ' kelviq '
    expect(providers.resolveCardBillingAdapter()?.id).toBe('kelviq')

    delete process.env.KELVIQ_SERVER_API_KEY
    expect(() => providers.resolveCardBillingAdapter()).toThrow(
      'Billing adapter "kelviq" is not configured for this deployment.',
    )

    process.env.BILLING_CARD_PROVIDER = 'unknown'
    expect(() => providers.resolveCardBillingAdapter()).toThrow(
      'Unknown BILLING_CARD_PROVIDER="unknown"',
    )

    delete process.env.BILLING_CARD_PROVIDER
    providers.registerBillingAdapter({
      id: 'customcard',
      method: PaymentMethod.CARD,
      displayName: 'Custom Card',
      isConfigured: () => true,
      createCheckoutSession: vi.fn(),
    })
    process.env.BILLING_CARD_PROVIDER = 'customcard'
    expect(providers.resolveCardBillingAdapter()?.id).toBe('customcard')
  })

  it('resolves adapters by payment method', () => {
    expect(providers.resolveAdapterForMethod(PaymentMethod.CRYPTO)?.id).toBe('stub')
    process.env.BACHS_API = 'key'
    expect(providers.resolveAdapterForMethod(PaymentMethod.CARD)?.id).toBe('bachs')
  })
})

describe('listEnabledPaymentMethods', () => {
  it('lists crypto and card with processor-specific metadata', () => {
    process.env.BLOCKBEE_API = 'key'
    process.env.BACHS_API = 'key'
    expect(providers.listEnabledPaymentMethods()).toEqual([
      {
        id: 'CRYPTO',
        label: 'Crypto',
        description: 'BTC, ETH, USDT and other assets via BlockBee.',
        adapterId: 'blockbee',
      },
      {
        id: 'CARD',
        label: 'Card',
        description: 'Visa and Mastercard, securely processed by Bachs.',
        adapterId: 'bachs',
      },
    ])

    delete process.env.BACHS_API
    delete process.env.BLOCKBEE_API
    process.env.KELVIQ_SERVER_API_KEY = 'key'
    expect(providers.listEnabledPaymentMethods()).toEqual([
      {
        id: 'CRYPTO',
        label: 'Crypto',
        description: 'BTC, ETH, USDT and other assets via BlockBee.',
        adapterId: 'stub',
      },
      {
        id: 'CARD',
        label: 'Card',
        description: 'Visa and Mastercard, securely processed by Kelviq.',
        adapterId: 'kelviq',
      },
    ])
  })

  it('uses custom adapter display names and honors enabled method filters', () => {
    providers.registerBillingAdapter({
      id: 'custompay',
      method: PaymentMethod.CARD,
      displayName: 'Custom Pay',
      isConfigured: () => true,
      createCheckoutSession: vi.fn(),
    })
    process.env.BILLING_CARD_PROVIDER = 'custompay'
    process.env.BILLING_ENABLED_METHODS = 'card'
    expect(providers.listEnabledPaymentMethods()).toEqual([
      {
        id: 'CARD',
        label: 'Card',
        description: 'Visa and Mastercard, securely processed by Custom Pay.',
        adapterId: 'custompay',
      },
    ])

    process.env.BILLING_ENABLED_METHODS = 'btc'
    expect(providers.listEnabledPaymentMethods()).toEqual([])
  })

  it('hides card when no card adapter is configured', () => {
    process.env.BILLING_ENABLED_METHODS = 'card'
    expect(providers.listEnabledPaymentMethods()).toEqual([])
  })
})

describe('BlockBeeBillingAdapter', () => {
  it('checks configuration and builds checkout requests', async () => {
    const blockbee = providers.getBillingAdapter('blockbee')!
    expect(blockbee.isConfigured()).toBe(false)
    await expect(blockbee.createCheckoutSession(input())).rejects.toThrow(
      'BLOCKBEE_API is not configured',
    )
    await expect(blockbee.verifyTransaction!('tx')).resolves.toBe(true)

    process.env.BLOCKBEE_API = ' key '
    expect(blockbee.isConfigured()).toBe(true)
    fetchMock.mockResolvedValueOnce(
      jsonResponse({
        status: 'success',
        payment_id: ' pay-1 ',
        payment_url: ' https://pay.example/1 ',
      }),
    )
    const session = await blockbee.createCheckoutSession(
      input({
        amountUsd: 12.5,
        redirectUrl: 'https://kylrix.example/done',
        notifyUrl: 'https://kylrix.example/notify',
      }),
    )
    expect(session).toEqual({
      id: 'pay-1',
      url: 'https://pay.example/1',
      provider: PaymentMethod.CRYPTO,
      adapterId: 'blockbee',
    })
    const [requestUrl, init] = fetchMock.mock.calls[0]
    const url = new URL(String(requestUrl))
    expect(`${url.origin}${url.pathname}`).toBe('https://api.blockbee.io/checkout/request/')
    expect(Object.fromEntries(url.searchParams.entries())).toEqual({
      apikey: 'key',
      value: '12.5',
      currency: 'USD',
      redirect_url: 'https://kylrix.example/done',
      notify_url: 'https://kylrix.example/notify',
      post: '1',
      customer_email: 'buyer@example.test',
    })
    expect(init).toEqual({ signal: expect.any(AbortSignal) })

    process.env.BLOCKBEE_API_BASE = 'https://bb.example///'
    fetchMock.mockResolvedValueOnce(
      jsonResponse({ status: 'success', payment_id: 'pay-2', payment_url: 'https://pay.example/2' }),
    )
    await blockbee.createCheckoutSession(input({ email: undefined }))
    const secondUrl = new URL(String(fetchMock.mock.calls[1][0]))
    expect(secondUrl.origin).toBe('https://bb.example')
    expect(secondUrl.searchParams.has('customer_email')).toBe(false)
  })

  it('surfaces provider errors and incomplete sessions', async () => {
    process.env.BLOCKBEE_API = 'key'
    const blockbee = providers.getBillingAdapter('blockbee')!
    for (const [body, message] of [
      [{ detail: ' Detail ' }, 'Detail'],
      [{ message: ' Message ' }, 'Message'],
      [{ error: ' Error ' }, 'Error'],
      [{ other: 'value' }, '{"status":"failed","other":"value"}'],
    ] as const) {
      fetchMock.mockResolvedValueOnce(jsonResponse({ status: 'failed', ...body }))
      await expect(blockbee.createCheckoutSession(input())).rejects.toThrow(
        `BlockBee API error: ${message}`,
      )
    }

    fetchMock.mockResolvedValueOnce(jsonResponse(null))
    await expect(blockbee.createCheckoutSession(input())).rejects.toThrow(
      'BlockBee API error: {}',
    )

    fetchMock.mockResolvedValueOnce(
      jsonResponse({ status: 'success', payment_id: 'pay-1' }),
    )
    await expect(blockbee.createCheckoutSession(input())).rejects.toThrow(
      'BlockBee returned an incomplete checkout session',
    )
  })
})

describe('KelviqBillingAdapter', () => {
  it('delegates configuration and rejects unsupported plans', async () => {
    const kelviq = providers.getBillingAdapter('kelviq')!
    expect(kelviq.isConfigured()).toBe(false)
    process.env.KELVIQ_SERVER_API_KEY = 'key'
    expect(kelviq.isConfigured()).toBe(true)
    await expect(kelviq.createCheckoutSession(input())).rejects.toThrow(
      'Kelviq checkout supports the Pro and Teams plans only.',
    )
  })

  it('creates team checkout sessions with discounts, seats, and metadata', async () => {
    const createSession = vi.fn(async () => ({
      checkoutSessionId: 'cs-1',
      checkoutUrl: 'https://pay.example/cs-1',
    }))
    kelviqMocks.getKelviqClient.mockReturnValue({
      checkout: { createSession },
      subscriptions: { list: vi.fn() },
    })
    kelviqMocks.resolveKelviqPlan.mockReturnValue({
      planIdentifier: 'teams',
      chargePeriod: 'YEARLY',
      tier: 'TEAMS',
      months: 12,
    })
    const kelviq = providers.getBillingAdapter('kelviq')!

    const session = await kelviq.createCheckoutSession(
      input({
        planId: 'TEAMS_YEAR',
        months: 12,
        seats: 8,
        countryCode: 'GB',
        redirectUrl: 'https://kylrix.example/done',
        options: {
          couponId: 'save',
          discountPercent: 15,
          couponTitle: 'Save 15',
          couponRedemptionLimit: 9,
          couponRedemptionCount: 2,
          couponExpiresAt: '2026-04-01T00:00:00.000Z',
        },
        giftDetails: {
          recipientUserId: 'friend',
          recipientName: 'Friend',
          giftMessage: 'Hello',
        },
      }),
    )
    expect(session).toEqual({
      id: 'cs-1',
      url: 'https://pay.example/cs-1',
      provider: PaymentMethod.CARD,
      adapterId: 'kelviq',
    })
    expect(kelviqMocks.resolveKelviqPlan).toHaveBeenCalledWith('TEAMS_YEAR', 12)
    expect(kelviqMocks.ensureKelviqDiscountCode).toHaveBeenCalledWith({
      couponId: 'save',
      couponTitle: 'Save 15',
      planIdentifier: 'teams',
      discountPercent: 15,
      redemptionLimit: 9,
      redemptionCount: 2,
      expiresAt: '2026-04-01T00:00:00.000Z',
    })
    expect(createSession).toHaveBeenCalledWith({
      planIdentifier: 'teams',
      chargePeriod: 'YEARLY',
      customerId: 'user-1',
      successUrl: 'https://kylrix.example/done',
      cancelUrl: 'https://kylrix.example/done',
      email: 'buyer@example.test',
      lockEmail: true,
      defaultBillingCountry: 'GB',
      plansEnabled: ['teams'],
      billingPeriodsEnabled: ['YEARLY'],
      discountsEnabled: false,
      discountCode: 'SAVE15',
      features: [{ identifier: 'team_extra_seats', quantity: 3 }],
      customization: {
        visibility: {
          planSelector: false,
          meteredFeatures: false,
          discountCodeField: false,
        },
      },
      metadata: {
        source: 'kylrix',
        planId: 'TEAMS_YEAR',
        userId: 'user-1',
        months: 12,
        seats: 8,
        extraSeats: 3,
        chargePeriod: 'YEARLY',
        countryCode: 'GB',
        couponId: 'save',
        giftRecipientId: 'friend',
        giftRecipientName: 'Friend',
        giftMessage: 'Hello',
      },
    })
  })

  it('omits discounts and features for pro and partial coupon options', async () => {
    const createSession = vi
      .fn()
      .mockResolvedValue({ checkoutSessionId: 'cs-1', checkoutUrl: 'https://pay.example/cs-1' })
    kelviqMocks.getKelviqClient.mockReturnValue({
      checkout: { createSession },
      subscriptions: { list: vi.fn() },
    })
    kelviqMocks.resolveKelviqPlan.mockReturnValue({
      planIdentifier: 'pro',
      chargePeriod: 'MONTHLY',
      tier: 'PRO',
      months: 1,
    })
    const kelviq = providers.getBillingAdapter('kelviq')!

    await kelviq.createCheckoutSession(
      input({
        planId: 'PRO_MONTH',
        seats: 9,
        email: undefined,
        countryCode: '',
        options: { couponId: 'free', discountPercent: 100 },
      }),
    )
    const firstPayload = createSession.mock.calls[0][0]
    expect(firstPayload).not.toHaveProperty('discountCode')
    expect(firstPayload).not.toHaveProperty('features')
    expect(firstPayload).toMatchObject({
      email: null,
      lockEmail: false,
      defaultBillingCountry: null,
      metadata: { seats: 9, extraSeats: 0, giftRecipientId: null },
    })
    expect(kelviqMocks.ensureKelviqDiscountCode).not.toHaveBeenCalled()

    await kelviq.createCheckoutSession(
      input({ options: { discountPercent: 15 }, email: 'buyer@example.test' }),
    )
    await kelviq.createCheckoutSession(
      input({ options: { couponId: 'save', discountPercent: 10 } }),
    )
    const lastEnsureCall = kelviqMocks.ensureKelviqDiscountCode.mock.calls.at(-1)
    expect(lastEnsureCall).toEqual([
      {
        couponId: 'save',
        couponTitle: null,
        planIdentifier: 'pro',
        discountPercent: 10,
        redemptionLimit: 1,
        redemptionCount: 0,
        expiresAt: null,
      },
    ])
  })

  it('rejects incomplete sessions from Kelviq', async () => {
    kelviqMocks.resolveKelviqPlan.mockReturnValue({
      planIdentifier: 'pro',
      chargePeriod: 'MONTHLY',
      tier: 'PRO',
      months: 1,
    })
    const kelviq = providers.getBillingAdapter('kelviq')!
    for (const session of [
      { checkoutSessionId: 'cs-1' },
      { checkoutUrl: 'https://pay.example/cs-1' },
      {},
    ]) {
      kelviqMocks.getKelviqClient.mockReturnValue({
        checkout: { createSession: vi.fn(async () => session) },
        subscriptions: { list: vi.fn() },
      })
      await expect(kelviq.createCheckoutSession(input())).rejects.toThrow(
        'Kelviq returned an incomplete checkout session',
      )
    }
  })

  it('verifies active and trialing subscriptions defensively', async () => {
    const list = vi.fn(async () => ({
      results: [
        { id: 'sub-1', externalSubscriptionId: 'ext-1' },
        { id: 'sub-2' },
      ],
    }))
    kelviqMocks.getKelviqClient.mockReturnValue({
      checkout: { createSession: vi.fn() },
      subscriptions: { list },
    })
    const kelviq = providers.getBillingAdapter('kelviq')!
    await expect(kelviq.verifyTransaction!('sub-1')).resolves.toBe(true)
    await expect(kelviq.verifyTransaction!('ext-1')).resolves.toBe(true)
    await expect(kelviq.verifyTransaction!('missing')).resolves.toBe(false)
    expect(list).toHaveBeenCalledWith({ status: ['active', 'trialing'] })

    list.mockResolvedValueOnce({ results: null as never })
    await expect(kelviq.verifyTransaction!('sub-1')).resolves.toBe(false)

    list.mockRejectedValueOnce(new Error('network'))
    await expect(kelviq.verifyTransaction!('sub-1')).resolves.toBe(false)
  })
})

describe('StubBillingAdapter', () => {
  it('creates deterministic stub checkout redirects with preserved query params', async () => {
    const stub = providers.getBillingAdapter('stub')!
    expect(stub.isConfigured()).toBe(true)
    const session = await stub.createCheckoutSession(
      input({
        planId: 'PRO_MONTH',
        redirectUrl: 'https://kylrix.example/done?order_id=user-1',
      }),
    )
    expect(session.provider).toBe(PaymentMethod.CRYPTO)
    expect(session.adapterId).toBe('stub')
    expect(session.id).toMatch(/^[0-9A-Z]{26}$/)
    const url = new URL(session.url)
    expect(url.origin + url.pathname).toBe('https://kylrix.example/done')
    expect(url.searchParams.get('order_id')).toBe('user-1')
    expect(url.searchParams.get('stub_checkout')).toBe('1')
    expect(url.searchParams.get('payment_id')).toBe(session.id)
    expect(url.searchParams.get('plan_id')).toBe('PRO_MONTH')
  })
})
