import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  ulid: vi.fn(() => 'ulid-1'),
  selectQueue: [] as unknown[][],
  select: vi.fn(),
  insert: vi.fn(),
  insertValues: [] as Array<Record<string, unknown>>,
  insertFail: false,
  resolveAdapterForMethod: vi.fn(),
  registerPendingCheckout: vi.fn(),
  calculateTotalSubscriptionPrice: vi.fn(),
  monthsFromPlanId: vi.fn(),
  resolveCheckoutPlan: vi.fn(),
  resolveBillingNotifyUrl: vi.fn(() => 'https://kylrix.example/billing/notify'),
  resolveBillingSuccessUrl: vi.fn(() => 'https://kylrix.example/billing/success'),
  validateCouponForUser: vi.fn(),
  reserveCouponRedemption: vi.fn(),
  releaseCouponRedemption: vi.fn(),
  finalizeCouponRedemption: vi.fn(),
  activatePaidSubscription: vi.fn(),
}))

vi.mock('@kylrix/protocol', () => ({ ulid: mocks.ulid }))
vi.mock('drizzle-orm', () => ({
  eq: vi.fn((left: unknown, right: unknown) => ({ op: 'eq', left, right })),
}))
vi.mock('../db/client', () => ({
  db: { select: mocks.select, insert: mocks.insert },
  schema: {
    user: { id: { col: 'id' }, email: { col: 'email' } },
    billingTransactions: { __table: 'billingTransactions' },
  },
}))
vi.mock('./providers', () => ({
  resolveAdapterForMethod: mocks.resolveAdapterForMethod,
}))
vi.mock('./pending', () => ({
  registerPendingCheckout: mocks.registerPendingCheckout,
}))
vi.mock('./pricing', () => ({
  calculateTotalSubscriptionPrice: mocks.calculateTotalSubscriptionPrice,
  monthsFromPlanId: mocks.monthsFromPlanId,
  resolveCheckoutPlan: mocks.resolveCheckoutPlan,
}))
vi.mock('./urls', () => ({
  resolveBillingNotifyUrl: mocks.resolveBillingNotifyUrl,
  resolveBillingSuccessUrl: mocks.resolveBillingSuccessUrl,
}))
vi.mock('./coupons', () => ({
  validateCouponForUser: mocks.validateCouponForUser,
  reserveCouponRedemption: mocks.reserveCouponRedemption,
  releaseCouponRedemption: mocks.releaseCouponRedemption,
  finalizeCouponRedemption: mocks.finalizeCouponRedemption,
}))
vi.mock('./fulfillment', () => ({
  activatePaidSubscription: mocks.activatePaidSubscription,
}))

import {
  resolveBillingEmail,
  startCheckoutForUser,
  validateStartCheckoutInput,
} from './checkout-actions'
import { PaymentMethod } from './types'

const NOW = new Date('2026-03-01T12:00:00.000Z')

function adapter(overrides: Record<string, unknown> = {}) {
  return {
    id: 'blockbee',
    method: PaymentMethod.CRYPTO,
    displayName: 'BlockBee',
    isConfigured: () => true,
    createCheckoutSession: vi.fn(async () => ({
      id: 'pay-1',
      url: 'https://pay.example/checkout',
      provider: PaymentMethod.CRYPTO,
      adapterId: 'blockbee',
    })),
    verifyTransaction: vi.fn(async () => true),
    ...overrides,
  }
}

function plan(overrides: Record<string, unknown> = {}) {
  return { planId: 'PRO_MONTH', ledgerKey: 'PRO', ...overrides }
}

function couponValue(overrides: Record<string, unknown> = {}) {
  return {
    ok: true,
    value: {
      row: {
        id: 'coupon-1',
        title: 'Spring Sale',
        expiresAt: '2026-04-01T00:00:00.000Z',
      },
      metadata: { source: 'test' },
      offer: {
        couponId: 'coupon-1',
        discountPercent: 20,
        planId: 'PRO_MONTH',
        months: 1,
        isLifetime: false,
        targetUserId: null,
      },
      alreadyClaimed: false,
      redemptionLimit: 5,
      redemptionCount: 1,
      ...overrides,
    },
  }
}

const baseData = {
  planId: 'PRO_MONTH',
  method: 'CRYPTO',
  months: 1,
  countryCode: 'US',
  couponId: null,
  giftRecipientId: null,
  giftRecipientName: null,
  giftMessage: null,
  seats: null,
}

const user = { id: 'user-1', email: 'user@example.test' }

beforeEach(() => {
  vi.clearAllMocks()
  vi.useFakeTimers()
  vi.setSystemTime(NOW)
  mocks.ulid.mockReturnValue('ulid-1')
  mocks.selectQueue = []
  mocks.insertValues = []
  mocks.insertFail = false
  mocks.resolveAdapterForMethod.mockReturnValue(adapter())
  mocks.registerPendingCheckout.mockResolvedValue(undefined)
  mocks.calculateTotalSubscriptionPrice.mockReturnValue(12)
  mocks.monthsFromPlanId.mockReturnValue(1)
  mocks.resolveCheckoutPlan.mockReturnValue(plan())
  mocks.resolveBillingNotifyUrl.mockReturnValue('https://kylrix.example/billing/notify')
  mocks.resolveBillingSuccessUrl.mockReturnValue('https://kylrix.example/billing/success')
  mocks.validateCouponForUser.mockResolvedValue(couponValue())
  mocks.reserveCouponRedemption.mockResolvedValue('reserved')
  mocks.releaseCouponRedemption.mockResolvedValue(undefined)
  mocks.finalizeCouponRedemption.mockResolvedValue(undefined)
  mocks.activatePaidSubscription.mockResolvedValue({
    ok: true,
    subscriptionId: 'sub-1',
    targetUserId: 'user-1',
    currentPeriodEnd: '2026-04-01T00:00:00.000Z',
    isGift: false,
  })
  mocks.select.mockImplementation(() => ({
    from: vi.fn(() => ({
      where: vi.fn(() => ({
        limit: vi.fn(async () => mocks.selectQueue.shift() ?? []),
      })),
    })),
  }))
  mocks.insert.mockImplementation(() => ({
    values: vi.fn(async (values: Record<string, unknown>) => {
      mocks.insertValues.push(values)
      if (mocks.insertFail) throw new Error('insert failed')
    }),
  }))
  vi.spyOn(console, 'error').mockImplementation(() => undefined)
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('validateStartCheckoutInput', () => {
  it('normalizes defaults for non-object and partial inputs', () => {
    expect(validateStartCheckoutInput(null)).toEqual({
      planId: '',
      method: '',
      months: null,
      countryCode: 'US',
      couponId: null,
      giftRecipientId: null,
      giftRecipientName: null,
      giftMessage: null,
      seats: null,
    })
    expect(validateStartCheckoutInput('invalid')).toMatchObject({ planId: '', countryCode: 'US' })
  })

  it('trims, uppercases, and parses numeric fields', () => {
    const result = validateStartCheckoutInput({
      planId: ' pro_month ',
      method: ' crypto ',
      months: '12',
      countryCode: ' gb ',
      couponId: ' save ',
      giftRecipientId: 'friend',
      giftRecipientName: 'Friend',
      giftMessage: 'Enjoy',
      seats: '7',
    })
    expect(result).toEqual({
      planId: 'pro_month',
      method: 'CRYPTO',
      months: 12,
      countryCode: 'GB',
      couponId: 'save',
      giftRecipientId: 'friend',
      giftRecipientName: 'Friend',
      giftMessage: 'Enjoy',
      seats: 7,
    })
    expect(validateStartCheckoutInput({ months: 2.5, seats: 'abc' })).toMatchObject({
      months: 2.5,
      seats: null,
    })
    expect(validateStartCheckoutInput({ planId: '   ', method: 42, couponId: '' })).toMatchObject({
      planId: '',
      method: '',
      couponId: null,
    })
  })
})

describe('resolveBillingEmail', () => {
  it('returns the first email or null', async () => {
    mocks.selectQueue.push([{ email: 'found@example.test' }])
    await expect(resolveBillingEmail('user-1')).resolves.toBe('found@example.test')
    mocks.selectQueue.push([])
    await expect(resolveBillingEmail('user-1')).resolves.toBeNull()
  })
})

describe('startCheckoutForUser', () => {
  it('returns coupon validation errors before resolving plans', async () => {
    mocks.validateCouponForUser.mockResolvedValueOnce({ ok: false, error: 'Coupon not found' })
    await expect(startCheckoutForUser(user, { ...baseData, couponId: 'missing' })).resolves.toEqual({
      ok: false,
      error: 'Coupon not found',
    })
    expect(mocks.resolveCheckoutPlan).not.toHaveBeenCalled()
  })

  it('returns early for already-claimed coupons and coupon races', async () => {
    mocks.validateCouponForUser.mockResolvedValueOnce(
      couponValue({ alreadyClaimed: true }),
    )
    const claimed = await startCheckoutForUser(user, { ...baseData, couponId: 'coupon-1' })
    expect(claimed).toEqual({
      ok: true,
      url: 'https://kylrix.example/billing/success?order_id=user-1',
      id: 'coupon-1',
    })
    expect(mocks.resolveAdapterForMethod).not.toHaveBeenCalled()

    mocks.reserveCouponRedemption.mockResolvedValueOnce('already')
    const raced = await startCheckoutForUser(user, { ...baseData, couponId: 'coupon-1' })
    expect(raced).toEqual({
      ok: true,
      url: 'https://kylrix.example/billing/success?order_id=user-1',
      id: 'coupon-1',
    })

    mocks.reserveCouponRedemption.mockResolvedValueOnce('unavailable')
    await expect(
      startCheckoutForUser(user, { ...baseData, couponId: 'coupon-1' }),
    ).resolves.toEqual({ ok: false, error: 'Coupon is no longer valid' })
  })

  it('rejects invalid plans, methods, and unavailable adapters', async () => {
    mocks.resolveCheckoutPlan.mockReturnValueOnce(null)
    await expect(startCheckoutForUser(user, baseData)).resolves.toEqual({
      ok: false,
      error: 'That plan is not available for checkout.',
    })

    await expect(startCheckoutForUser(user, { ...baseData, method: 'BITCOIN' })).resolves.toEqual({
      ok: false,
      error: 'Choose a payment method.',
    })

    mocks.resolveAdapterForMethod.mockReturnValueOnce(null)
    await expect(startCheckoutForUser(user, { ...baseData, method: 'CARD' })).resolves.toEqual({
      ok: false,
      error: "Card payments aren't available right now.",
    })

    mocks.resolveAdapterForMethod.mockReturnValueOnce(null)
    await expect(startCheckoutForUser(user, baseData)).resolves.toEqual({
      ok: false,
      error: "Crypto payments aren't available right now.",
    })
  })

  it('resolves months, teams seats, pricing, notify links, and persists checkout', async () => {
    const provider = adapter()
    mocks.resolveAdapterForMethod.mockReturnValueOnce(provider)
    mocks.resolveCheckoutPlan.mockReturnValueOnce(plan({ planId: 'TEAMS_MONTH', ledgerKey: 'TEAMS' }))
    mocks.monthsFromPlanId.mockReturnValueOnce(24)
    mocks.calculateTotalSubscriptionPrice.mockReturnValueOnce(80)

    const result = await startCheckoutForUser(user, {
      ...baseData,
      planId: 'TEAMS_MONTH',
      method: 'CRYPTO',
      months: 24,
      countryCode: 'GB',
      seats: 8,
      giftRecipientId: 'friend-1',
      giftRecipientName: 'Friend',
      giftMessage: 'Happy birthday',
    })
    expect(result).toEqual({
      ok: true,
      url: 'https://pay.example/checkout',
      id: 'pay-1',
    })
    expect(mocks.calculateTotalSubscriptionPrice).toHaveBeenCalledWith(
      'TEAMS_MONTH',
      24,
      PaymentMethod.CRYPTO,
      8,
    )
    expect(provider.createCheckoutSession).toHaveBeenCalledWith({
      planId: 'TEAMS_MONTH',
      userId: 'user-1',
      countryCode: 'GB',
      months: 24,
      email: 'user@example.test',
      giftDetails: {
        recipientUserId: 'friend-1',
        recipientName: 'Friend',
        giftMessage: 'Happy birthday',
      },
      seats: 8,
      options: undefined,
      amountUsd: 80,
      notifyUrl:
        'https://kylrix.example/billing/notify?order_id=user-1&plan_id=TEAMS_MONTH&months=24&seats=8',
      redirectUrl: 'https://kylrix.example/billing/success?order_id=user-1',
    })
    expect(mocks.insertValues).toHaveLength(1)
    expect(mocks.insertValues[0]).toMatchObject({
      id: 'ulid-1',
      paymentId: 'pay-1',
      userId: 'user-1',
      plan: 'TEAMS_MONTH',
      amountUsd: '$80.00',
      amount: 80,
      currency: 'USD',
      status: 'pending',
      provider: 'blockbee',
      couponId: null,
      createdAt: NOW.toISOString(),
      updatedAt: NOW.toISOString(),
    })
    expect(JSON.parse(String(mocks.insertValues[0].metadata))).toEqual({
      months: 24,
      seats: 8,
      countryCode: 'GB',
      couponId: null,
      discountPercent: null,
      giftRecipientId: 'friend-1',
      giftRecipientName: 'Friend',
      giftMessage: 'Happy birthday',
      createdAt: NOW.toISOString(),
    })
    expect(mocks.registerPendingCheckout).toHaveBeenCalledWith({
      paymentId: 'pay-1',
      providerAdapterId: 'blockbee',
      payerUserId: 'user-1',
      planId: 'TEAMS_MONTH',
      months: 24,
      seats: 8,
      countryCode: 'GB',
      expectedAmountUsd: 80,
      giftRecipientId: 'friend-1',
      giftRecipientName: 'Friend',
      giftMessage: 'Happy birthday',
      couponId: null,
    })
  })

  it('defaults months from the plan and clamps card billing periods', async () => {
    mocks.resolveCheckoutPlan.mockReturnValue(plan({ planId: 'PRO_YEAR', ledgerKey: 'PRO' }))
    mocks.monthsFromPlanId.mockReturnValue(12)
    mocks.calculateTotalSubscriptionPrice.mockReturnValue(50)
    const cardAdapter = adapter({ id: 'kelviq' })
    mocks.resolveAdapterForMethod.mockReturnValue(cardAdapter)

    await startCheckoutForUser(user, { ...baseData, planId: 'PRO_YEAR', method: 'CARD', months: null })
    expect(mocks.monthsFromPlanId).toHaveBeenCalledWith('PRO_YEAR')
    expect(mocks.calculateTotalSubscriptionPrice).toHaveBeenCalledWith(
      'PRO_YEAR',
      12,
      PaymentMethod.CARD,
      undefined,
    )
    expect(mocks.resolveAdapterForMethod).toHaveBeenCalledWith(PaymentMethod.CARD)

    mocks.calculateTotalSubscriptionPrice.mockReturnValue(12)
    mocks.resolveCheckoutPlan.mockReturnValue(plan({ planId: 'PRO_MONTH', ledgerKey: 'PRO' }))
    await startCheckoutForUser(user, {
      ...baseData,
      planId: 'PRO_MONTH',
      method: 'CARD',
      months: 24,
    })
    expect(mocks.calculateTotalSubscriptionPrice).toHaveBeenLastCalledWith(
      'PRO_MONTH',
      12,
      PaymentMethod.CARD,
      undefined,
    )

    mocks.monthsFromPlanId.mockReturnValue(1)
    await startCheckoutForUser(user, {
      ...baseData,
      planId: 'PRO_MONTH',
      method: 'CARD',
      months: 6,
    })
    expect(mocks.calculateTotalSubscriptionPrice).toHaveBeenLastCalledWith(
      'PRO_MONTH',
      1,
      PaymentMethod.CARD,
      undefined,
    )

    await startCheckoutForUser(user, {
      ...baseData,
      planId: 'PRO_MONTH',
      method: 'CRYPTO',
      months: 50,
    })
    expect(mocks.calculateTotalSubscriptionPrice).toHaveBeenLastCalledWith(
      'PRO_MONTH',
      36,
      PaymentMethod.CRYPTO,
      undefined,
    )
  })

  it('applies coupon discounts, offer months, and checkout options', async () => {
    const provider = adapter()
    mocks.resolveAdapterForMethod.mockReturnValueOnce(provider)
    mocks.resolveCheckoutPlan.mockReturnValueOnce(plan({ planId: 'PRO_MONTH', ledgerKey: 'PRO' }))
    mocks.validateCouponForUser.mockResolvedValueOnce(
      couponValue({
        offer: {
          couponId: 'coupon-1',
          discountPercent: 20,
          planId: 'PRO_MONTH',
          months: 12,
          isLifetime: false,
          targetUserId: null,
        },
      }),
    )
    mocks.calculateTotalSubscriptionPrice.mockReturnValueOnce(144)

    const result = await startCheckoutForUser(user, {
      ...baseData,
      planId: 'TEAMS_MONTH',
      months: 1,
      couponId: 'coupon-1',
    })
    expect(result.ok).toBe(true)
    expect(mocks.resolveCheckoutPlan).toHaveBeenCalledWith('PRO_MONTH')
    expect(mocks.calculateTotalSubscriptionPrice).toHaveBeenCalledWith(
      'PRO_MONTH',
      12,
      PaymentMethod.CRYPTO,
      undefined,
    )
    expect(provider.createCheckoutSession).toHaveBeenCalledWith(
      expect.objectContaining({
        amountUsd: 115.2,
        months: 12,
        options: {
          couponId: 'coupon-1',
          discountPercent: 20,
          adjustedAmountUsd: 115.2,
          couponTitle: 'Spring Sale',
          couponExpiresAt: '2026-04-01T00:00:00.000Z',
          couponRedemptionLimit: 5,
          couponRedemptionCount: 1,
        },
      }),
    )
    expect(mocks.insertValues[0]).toMatchObject({ couponId: 'coupon-1', amountUsd: '$115.20' })
    expect(JSON.parse(String(mocks.insertValues[0].metadata))).toMatchObject({
      couponId: 'coupon-1',
      discountPercent: 20,
    })
    expect(mocks.reserveCouponRedemption).toHaveBeenCalledWith('coupon-1', 'user-1')
  })

  it('handles free coupon activation success, finalize failures, and activation failures', async () => {
    mocks.validateCouponForUser.mockResolvedValue(couponValue({
      offer: {
        couponId: 'coupon-1',
        discountPercent: 100,
        planId: 'PRO_MONTH',
        months: 1,
        isLifetime: true,
        targetUserId: null,
      },
    }))
    const provider = adapter()
    mocks.resolveAdapterForMethod.mockReturnValue(provider)

    const success = await startCheckoutForUser(user, { ...baseData, couponId: 'coupon-1' })
    expect(success).toEqual({
      ok: true,
      url: 'https://kylrix.example/billing/success?order_id=user-1',
      id: 'sub-1',
    })
    expect(provider.createCheckoutSession).not.toHaveBeenCalled()
    expect(mocks.activatePaidSubscription).toHaveBeenCalledWith({
      paymentId: 'ulid-1',
      payerUserId: 'user-1',
      planId: 'PRO_MONTH',
      months: 1,
      amountUsd: 0,
      provider: 'manual',
      effectiveRatio: 1,
      lifetime: true,
      seats: null,
      metadata: { couponCode: 'coupon-1', source: 'coupon_checkout', seats: 1 },
    })
    expect(mocks.finalizeCouponRedemption).toHaveBeenCalledWith({
      couponId: 'coupon-1',
      userId: 'user-1',
      subscriptionId: 'sub-1',
      metadata: { source: 'test' },
    })

    mocks.finalizeCouponRedemption.mockRejectedValueOnce(new Error('finalize failed'))
    await startCheckoutForUser(user, { ...baseData, couponId: 'coupon-1' })
    expect(console.error).toHaveBeenCalledWith(
      '[Billing] Failed to finalize coupon redemption',
      expect.any(Error),
    )

    mocks.activatePaidSubscription.mockResolvedValueOnce({
      ok: false,
      reason: 'credit_too_small',
    })
    mocks.releaseCouponRedemption.mockRejectedValueOnce(new Error('release failed'))
    const failed = await startCheckoutForUser(user, { ...baseData, couponId: 'coupon-1' })
    expect(failed).toEqual({
      ok: false,
      error: 'This pass could not be applied to your account.',
    })
    expect(mocks.releaseCouponRedemption).toHaveBeenLastCalledWith('coupon-1')
  })

  it('passes teams seats through free coupon activation', async () => {
    mocks.validateCouponForUser.mockResolvedValueOnce(
      couponValue({
        offer: {
          couponId: 'coupon-1',
          discountPercent: 100,
          planId: 'TEAMS_MONTH',
          months: 1,
          isLifetime: false,
          targetUserId: null,
        },
      }),
    )
    mocks.resolveCheckoutPlan.mockReturnValueOnce(
      plan({ planId: 'TEAMS_MONTH', ledgerKey: 'TEAMS' }),
    )
    const success = await startCheckoutForUser(user, {
      ...baseData,
      couponId: 'coupon-1',
      seats: 8,
    })
    expect(success.ok).toBe(true)
    expect(mocks.activatePaidSubscription).toHaveBeenCalledWith(
      expect.objectContaining({ seats: 8 }),
    )
  })

  it('passes null coupon title and expiry metadata to adapters', async () => {
    const provider = adapter()
    mocks.resolveAdapterForMethod.mockReturnValueOnce(provider)
    mocks.validateCouponForUser.mockResolvedValueOnce(
      couponValue({
        row: { id: 'coupon-1', title: null, expiresAt: null },
      }),
    )
    await startCheckoutForUser(user, { ...baseData, couponId: 'coupon-1' })
    expect(provider.createCheckoutSession).toHaveBeenCalledWith(
      expect.objectContaining({
        options: expect.objectContaining({
          couponTitle: null,
          couponExpiresAt: null,
        }),
      }),
    )
  })

  it('does not release a coupon when a non-coupon checkout fails', async () => {
    const provider = adapter({
      createCheckoutSession: vi.fn(async () => {
        throw new Error('down')
      }),
    })
    mocks.resolveAdapterForMethod.mockReturnValueOnce(provider)
    await expect(startCheckoutForUser(user, baseData)).resolves.toEqual({
      ok: false,
      error: 'down',
    })
    expect(mocks.releaseCouponRedemption).not.toHaveBeenCalled()
  })

  it('releases reservations and maps checkout errors', async () => {
    const provider = adapter({
      createCheckoutSession: vi.fn(async () => {
        throw new Error('processor down')
      }),
    })
    mocks.resolveAdapterForMethod.mockReturnValueOnce(provider)
    mocks.validateCouponForUser.mockResolvedValueOnce(couponValue())
    const failed = await startCheckoutForUser(user, { ...baseData, couponId: 'coupon-1' })
    expect(failed).toEqual({ ok: false, error: 'processor down' })
    expect(mocks.releaseCouponRedemption).toHaveBeenCalledWith('coupon-1')
    expect(console.error).toHaveBeenCalledWith(
      '[Billing] Checkout start failed',
      expect.any(Error),
    )

    mocks.releaseCouponRedemption.mockRejectedValueOnce(new Error('release failed'))
    const provider2 = adapter({
      createCheckoutSession: vi.fn(async () => {
        throw 'non-error failure'
      }),
    })
    mocks.resolveAdapterForMethod.mockReturnValueOnce(provider2)
    const nonError = await startCheckoutForUser(user, { ...baseData, couponId: 'coupon-1' })
    expect(nonError).toEqual({ ok: false, error: 'Could not start checkout.' })
  })

  it('skips pending registration for stub checkouts and tolerates ledger insert errors', async () => {
    const stubAdapter = adapter({
      id: 'stub',
      createCheckoutSession: vi.fn(async () => ({
        id: 'stub-pay',
        url: 'https://pay.example/stub',
        provider: PaymentMethod.CRYPTO,
        adapterId: 'stub',
      })),
    })
    mocks.resolveAdapterForMethod.mockReturnValueOnce(stubAdapter)
    mocks.insertFail = true
    const result = await startCheckoutForUser(user, baseData)
    expect(result).toEqual({ ok: true, url: 'https://pay.example/stub', id: 'stub-pay' })
    expect(mocks.registerPendingCheckout).not.toHaveBeenCalled()
    expect(console.error).toHaveBeenCalledWith(
      '[Billing] Failed to record pending transaction',
      expect.any(Error),
    )
  })

  it('passes optional gift fields as undefined when omitted', async () => {
    const provider = adapter()
    mocks.resolveAdapterForMethod.mockReturnValueOnce(provider)
    await startCheckoutForUser(user, {
      ...baseData,
      giftRecipientId: 'friend',
      giftRecipientName: null,
      giftMessage: null,
    })
    expect(provider.createCheckoutSession).toHaveBeenCalledWith(
      expect.objectContaining({
        giftDetails: {
          recipientUserId: 'friend',
          recipientName: undefined,
          giftMessage: undefined,
        },
      }),
    )
    expect(mocks.registerPendingCheckout).toHaveBeenCalledWith(
      expect.objectContaining({
        giftRecipientId: 'friend',
        giftRecipientName: null,
        giftMessage: null,
      }),
    )
  })
})
