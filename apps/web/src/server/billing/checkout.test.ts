import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  listEnabledPaymentMethods: vi.fn(),
  getPricingPlans: vi.fn(),
  startCheckoutForUser: vi.fn(),
  validateStartCheckoutInput: vi.fn((input: unknown) => input),
  getSession: vi.fn(),
  getRequestHeaders: vi.fn(() => ({ cookie: 'session=abc' })),
}))

vi.mock('@tanstack/react-start', () => ({
  createServerFn: () => {
    let validate: (input: unknown) => unknown = (input) => input
    const builder = {
      validator: (fn: (input: unknown) => unknown) => {
        validate = fn
        return builder
      },
      handler: (handler: (context: { data: unknown }) => unknown) => {
        return (options?: { data?: unknown }) =>
          handler({ data: validate(options && 'data' in options ? options.data : options) })
      },
    }
    return builder
  },
}))
vi.mock('@tanstack/react-start/server', () => ({
  getRequestHeaders: mocks.getRequestHeaders,
}))
vi.mock('../auth', () => ({
  auth: { api: { getSession: mocks.getSession } },
}))
vi.mock('./providers', () => ({
  listEnabledPaymentMethods: mocks.listEnabledPaymentMethods,
}))
vi.mock('./pricing', () => ({
  getPricingPlans: mocks.getPricingPlans,
}))
vi.mock('./checkout-actions', () => ({
  startCheckoutForUser: mocks.startCheckoutForUser,
  validateStartCheckoutInput: mocks.validateStartCheckoutInput,
}))

import {
  billingCommerceEnabled,
  getBillingOptions,
  startCheckout,
} from './checkout'

const envKeys = [
  'SELFHOSTED',
  'SELFHOST_MODE',
  'BILLING_COMMERCE_ENABLED',
  'PRICING_TIERS_ENABLED',
] as const
const saved = Object.fromEntries(envKeys.map((key) => [key, process.env[key]]))

const call = (fn: unknown, input?: unknown) =>
  input === undefined
    ? (fn as () => Promise<unknown>)()
    : (fn as (options: { data: unknown }) => Promise<unknown>)({ data: input })

beforeEach(() => {
  vi.clearAllMocks()
  for (const key of envKeys) delete process.env[key]
  mocks.listEnabledPaymentMethods.mockReturnValue(['CRYPTO', 'CARD'])
  mocks.getPricingPlans.mockReturnValue([
    {
      ledgerKey: 'PRO',
      name: 'Pro',
      priceUsd: 12,
      description: 'Pro plan',
      extra: 'ignored',
    },
  ])
  mocks.getSession.mockResolvedValue({ user: { id: 'user-1', email: 'u@example.test' } })
  mocks.startCheckoutForUser.mockResolvedValue({ ok: true, url: 'https://pay.test', id: 'pay-1' })
})

afterEach(() => {
  for (const key of envKeys) {
    const value = saved[key]
    if (value === undefined) delete process.env[key]
    else process.env[key] = value
  }
})

describe('billingCommerceEnabled', () => {
  it('follows deployment and explicit flags', () => {
    expect(billingCommerceEnabled()).toBe(true)

    for (const value of ['true', '1', 'yes', 'on', ' YES ']) {
      process.env.BILLING_COMMERCE_ENABLED = value
      expect(billingCommerceEnabled()).toBe(true)
    }
    for (const value of ['false', '0', 'off', 'no']) {
      process.env.BILLING_COMMERCE_ENABLED = value
      expect(billingCommerceEnabled()).toBe(false)
    }

    process.env.BILLING_COMMERCE_ENABLED = 'true'
    process.env.SELFHOSTED = 'on'
    expect(billingCommerceEnabled()).toBe(false)

    delete process.env.SELFHOSTED
    process.env.SELFHOST_MODE = 'yes'
    expect(billingCommerceEnabled()).toBe(false)

    delete process.env.SELFHOST_MODE
    delete process.env.BILLING_COMMERCE_ENABLED
    process.env.PRICING_TIERS_ENABLED = 'false'
    expect(billingCommerceEnabled()).toBe(false)

    process.env.PRICING_TIERS_ENABLED = ''
    expect(billingCommerceEnabled()).toBe(true)
  })
})

describe('getBillingOptions', () => {
  it('returns disabled options when commerce is off', async () => {
    process.env.BILLING_COMMERCE_ENABLED = 'false'
    expect(await call(getBillingOptions)).toEqual({ enabled: false, methods: [], plans: [] })
    expect(mocks.listEnabledPaymentMethods).not.toHaveBeenCalled()
  })

  it('returns enabled methods and trimmed plan fields', async () => {
    expect(await call(getBillingOptions)).toEqual({
      enabled: true,
      methods: ['CRYPTO', 'CARD'],
      plans: [{ ledgerKey: 'PRO', name: 'Pro', priceUsd: 12, description: 'Pro plan' }],
    })
  })
})

describe('startCheckout', () => {
  it('returns disabled result when commerce is off', async () => {
    process.env.BILLING_COMMERCE_ENABLED = 'false'
    await expect(call(startCheckout, { planId: 'PRO' })).resolves.toEqual({
      ok: false,
      error: 'Checkout is disabled on this deployment.',
    })
    expect(mocks.getSession).not.toHaveBeenCalled()
  })

  it('requires auth before starting checkout', async () => {
    mocks.getSession.mockResolvedValue(null)
    await expect(call(startCheckout, { planId: 'PRO' })).resolves.toEqual({
      ok: false,
      error: 'Sign in to continue checkout',
      authRequired: true,
    })
    expect(mocks.startCheckoutForUser).not.toHaveBeenCalled()
  })

  it('starts checkout for the signed-in user', async () => {
    await expect(call(startCheckout, { planId: 'PRO' })).resolves.toEqual({
      ok: true,
      url: 'https://pay.test',
      id: 'pay-1',
    })
    expect(mocks.validateStartCheckoutInput).toHaveBeenCalledWith({ planId: 'PRO' })
    expect(mocks.startCheckoutForUser).toHaveBeenCalledWith(
      { id: 'user-1', email: 'u@example.test' },
      { planId: 'PRO' },
    )
  })
})
