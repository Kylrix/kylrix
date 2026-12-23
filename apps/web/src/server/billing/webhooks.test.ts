import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const sdk = vi.hoisted(() => {
  class WebhookVerificationError extends Error {}
  return {
    WebhookVerificationError,
    schema: {
      subscriptions: {
        id: { col: 'id' },
        userId: { col: 'userId' },
        createdAt: { col: 'createdAt' },
        status: { col: 'status' },
        tier: { col: 'tier' },
        plan: { col: 'plan' },
        metadata: { col: 'metadata' },
        currentPeriodStart: { col: 'currentPeriodStart' },
        currentPeriodEnd: { col: 'currentPeriodEnd' },
        updatedAt: { col: 'updatedAt' },
      },
      profiles: { userId: { col: 'userId' }, status: { col: 'status' }, updatedAt: { col: 'updatedAt' } },
      billingWebhookLogs: {
        id: { col: 'id' },
        provider: { col: 'provider' },
        paymentId: { col: 'paymentId' },
        status: { col: 'status' },
      },
    },
  }
})

const mocks = vi.hoisted(() => ({
  calculatePrice: vi.fn(() => 100),
  getPending: vi.fn(),
  acquireLock: vi.fn(),
  releaseLock: vi.fn(),
  markConsumed: vi.fn(),
  shouldVerifyBlockBee: vi.fn(() => false),
  verifyBlockBeePost: vi.fn(() => true),
  fetchBlockBeeState: vi.fn(async () => 'paid'),
  validateEvent: vi.fn(),
  verifyBachs: vi.fn(() => true),
  activate: vi.fn(),
  logWebhook: vi.fn(),
  syncPrefs: vi.fn(),
  consumeCoupon: vi.fn(),
  recordSponsorship: vi.fn(),
  tierFromPlan: vi.fn((value: unknown) => {
    const normalized = String(value ?? '').toLowerCase()
    if (normalized.includes('team')) return 'TEAMS'
    if (normalized.includes('pro')) return 'PRO'
    return null
  }),
  dbSelect: vi.fn(),
  dbUpdate: vi.fn(),
  selectQueue: [] as unknown[][],
  selectError: null as Error | null,
  selectErrorOrdered: null as Error | null,
  updates: [] as Array<{ table: unknown; values: Record<string, unknown>; condition: unknown }>,
  updateErrorTable: null as unknown,
  updateError: null as Error | null,
}))

vi.mock('drizzle-orm', () => ({
  and: vi.fn((...parts: unknown[]) => ({ op: 'and', parts })),
  desc: vi.fn((left: unknown) => ({ op: 'desc', left })),
  eq: vi.fn((left: unknown, right: unknown) => ({ op: 'eq', left, right })),
}))
vi.mock('../db/client', () => ({
  db: { select: mocks.dbSelect, update: mocks.dbUpdate },
  schema: sdk.schema,
}))
vi.mock('./pricing', () => ({
  calculateTotalSubscriptionPrice: mocks.calculatePrice,
}))
vi.mock('./pending', () => ({
  acquireCheckoutIpnLock: mocks.acquireLock,
  getPendingCheckout: mocks.getPending,
  markPendingCheckoutConsumed: mocks.markConsumed,
  releaseCheckoutIpnLock: mocks.releaseLock,
}))
vi.mock('./blockbee-verify', () => ({
  fetchBlockBeeCheckoutState: mocks.fetchBlockBeeState,
  shouldVerifyBlockBeeWebhookSignature: mocks.shouldVerifyBlockBee,
  verifyBlockBeeWebhookPostSignature: mocks.verifyBlockBeePost,
}))
vi.mock('./bachs', () => ({
  verifyBachsWebhookSignature: mocks.verifyBachs,
}))
vi.mock('@kelviq/node-sdk', () => ({
  WebhookVerificationError: sdk.WebhookVerificationError,
  validateEvent: mocks.validateEvent,
}))
vi.mock('./fulfillment', () => ({
  activatePaidSubscription: mocks.activate,
  logBillingWebhook: mocks.logWebhook,
  syncSubscriptionPrefs: mocks.syncPrefs,
}))
vi.mock('./coupons', () => ({
  consumeCouponForCheckout: mocks.consumeCoupon,
}))
vi.mock('./kelviq', () => ({
  tierFromKelviqPlanIdentifier: mocks.tierFromPlan,
}))
vi.mock('../sponsorship', () => ({
  recordCompletedSponsorship: mocks.recordSponsorship,
}))

import {
  handleBachsWebhook,
  handleBlockBeeWebhook,
  handleKelviqWebhook,
} from './webhooks'

const NOW = new Date('2026-03-01T12:00:00.000Z')
const KELVIQ_SECRET = process.env.KELVIQ_WEBHOOK_SECRET
const envKeys = ['KELVIQ_WEBHOOK_SECRET'] as const

function request(
  body: string | Record<string, unknown>,
  headers: Record<string, string> = {},
): Request {
  const raw = typeof body === 'string' ? body : JSON.stringify(body)
  return {
    text: async () => raw,
    headers: new Headers(headers),
  } as unknown as Request
}

function unreadableRequest(): Request {
  return {
    text: async () => {
      throw new Error('cannot read')
    },
    headers: new Headers(),
  } as unknown as Request
}

function pendingMeta(overrides: Record<string, unknown> = {}) {
  return {
    meta: {
      paymentId: 'pay-1',
      providerAdapterId: 'blockbee',
      payerUserId: 'user-1',
      planId: 'PRO_MONTH',
      months: 1,
      seats: null,
      countryCode: 'US',
      expectedAmountUsd: 12,
      couponId: null,
      createdAt: '2026-02-01T00:00:00.000Z',
      ...overrides,
    },
  }
}

function blockBeeBody(fields: Record<string, string> = {}) {
  return new URLSearchParams({
    payment_id: 'pay-1',
    is_paid: '1',
    status: 'done',
    paid_amount_fiat: '12',
    ...fields,
  }).toString()
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.useFakeTimers()
  vi.setSystemTime(NOW)
  process.env.KELVIQ_WEBHOOK_SECRET = 'secret'
  mocks.selectQueue = []
  mocks.selectError = null
  mocks.selectErrorOrdered = null
  mocks.updates = []
  mocks.updateErrorTable = null
  mocks.updateError = null
  mocks.calculatePrice.mockReturnValue(100)
  mocks.getPending.mockResolvedValue(pendingMeta())
  mocks.acquireLock.mockResolvedValue('owner')
  mocks.releaseLock.mockResolvedValue(undefined)
  mocks.markConsumed.mockResolvedValue(undefined)
  mocks.shouldVerifyBlockBee.mockReturnValue(false)
  mocks.verifyBlockBeePost.mockReturnValue(true)
  mocks.fetchBlockBeeState.mockResolvedValue('paid')
  mocks.validateEvent.mockReturnValue({ id: 'evt-1', type: 'ignored' })
  mocks.verifyBachs.mockReturnValue(true)
  mocks.activate.mockResolvedValue({
    ok: true,
    subscriptionId: 'sub-1',
    targetUserId: 'user-1',
    currentPeriodEnd: '2026-04-01T00:00:00.000Z',
    isGift: false,
  })
  mocks.logWebhook.mockResolvedValue(undefined)
  mocks.syncPrefs.mockResolvedValue(undefined)
  mocks.consumeCoupon.mockResolvedValue(undefined)
  mocks.recordSponsorship.mockResolvedValue(undefined)
  mocks.tierFromPlan.mockImplementation((value: unknown) => {
    const normalized = String(value ?? '').toLowerCase()
    if (normalized.includes('team')) return 'TEAMS'
    if (normalized.includes('pro')) return 'PRO'
    return null
  })
  mocks.dbSelect.mockImplementation(() => ({
    from: vi.fn(() => ({
      where: vi.fn(() => ({
        limit: vi.fn(async () => {
          if (mocks.selectError) throw mocks.selectError
          return mocks.selectQueue.shift() ?? []
        }),
        orderBy: vi.fn(() => ({
          limit: vi.fn(async () => {
            if (mocks.selectErrorOrdered) throw mocks.selectErrorOrdered
            if (mocks.selectError) throw mocks.selectError
            return mocks.selectQueue.shift() ?? []
          }),
        })),
      })),
    })),
  }))
  mocks.dbUpdate.mockImplementation((table: unknown) => ({
    set: vi.fn((values: Record<string, unknown>) => ({
      where: vi.fn(async (condition: unknown) => {
        mocks.updates.push({ table, values, condition })
        if (mocks.updateErrorTable === table && mocks.updateError) throw mocks.updateError
      }),
    })),
  }))
  vi.spyOn(console, 'error').mockImplementation(() => undefined)
  vi.spyOn(console, 'warn').mockImplementation(() => undefined)
  vi.spyOn(console, 'log').mockImplementation(() => undefined)
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  for (const key of envKeys) {
    if (key === 'KELVIQ_WEBHOOK_SECRET') {
      if (KELVIQ_SECRET === undefined) delete process.env[key]
      else process.env[key] = KELVIQ_SECRET
    }
  }
})

describe('handleBlockBeeWebhook', () => {
  it('rejects unreadable, missing-payment, and incomplete webhook bodies', async () => {
    const bad = await handleBlockBeeWebhook(unreadableRequest())
    expect(bad.status).toBe(400)
    expect(await bad.text()).toBe('Bad body')

    const missing = await handleBlockBeeWebhook(request('is_paid=1&status=done'))
    expect(missing.status).toBe(400)
    expect(await missing.text()).toBe('Missing payment_id')

    for (const body of [
      'payment_id=pay-1',
      'payment_id=pay-1&is_paid=1',
      blockBeeBody({ is_paid: '0', status: 'waiting', confirmed: '0' }),
    ]) {
      const incomplete = await handleBlockBeeWebhook(request(body))
      expect(incomplete.status).toBe(200)
      expect(await incomplete.text()).toBe('*ok*')
    }
    expect(mocks.getPending).not.toHaveBeenCalled()

    const malformedJson = await handleBlockBeeWebhook(request('{"payment_id":'))
    expect(malformedJson.status).toBe(400)
    expect(await malformedJson.text()).toBe('Missing payment_id')
  })

  it('accepts JSON payloads and legacy completion fields', async () => {
    const jsonResponse = await handleBlockBeeWebhook(
      request(
        {
          payment_id: 'pay-1',
          is_paid: 1,
          status: 'done',
          paid_amount_fiat: 12,
          nested: { ignored: true },
          empty: null,
        },
        { 'x-ca-signature': 'sig-json' },
      ),
    )
    expect(jsonResponse.status).toBe(200)
    expect(mocks.getPending).toHaveBeenCalledWith('pay-1')
    expect(mocks.activate).toHaveBeenCalledWith(
      expect.objectContaining({ paymentId: 'pay-1', amountUsd: 12 }),
    )
    expect(console.warn).toHaveBeenCalledWith(
      '[BlockBee IPN] BLOCKBEE_ALLOW_UNSIGNED_WEBHOOKS=true — signatures NOT verified',
    )

    for (const body of [
      blockBeeBody({ is_paid: '', status: 'done' }),
      blockBeeBody({ is_paid: '1', status: '1' }),
      blockBeeBody({ is_paid: '1', status: '2' }),
      blockBeeBody({ is_paid: '', status: '', confirmed: '1' }),
    ]) {
      const response = await handleBlockBeeWebhook(request(body))
      expect(response.status).toBe(200)
    }
    expect(mocks.getPending).toHaveBeenCalledTimes(5)
  })

  it('verifies signatures when required and rejects invalid ones', async () => {
    mocks.shouldVerifyBlockBee.mockReturnValue(true)
    mocks.verifyBlockBeePost.mockReturnValue(false)
    const rejected = await handleBlockBeeWebhook(
      request(blockBeeBody(), { 'x-ca-signature': 'bad' }),
    )
    expect(rejected.status).toBe(401)
    expect(await rejected.text()).toBe('Unauthorized')
    expect(mocks.logWebhook).toHaveBeenCalledWith({
      provider: 'blockbee',
      payload: expect.any(String),
      headers: { signature: 'bad' },
      status: 'signature_failed',
      errorMessage: 'Signature verification failed',
    })
    expect(mocks.getPending).not.toHaveBeenCalled()

    mocks.verifyBlockBeePost.mockReturnValue(false)
    const missingSignature = await handleBlockBeeWebhook(request(blockBeeBody()))
    expect(missingSignature.status).toBe(401)
    expect(mocks.logWebhook).toHaveBeenLastCalledWith(
      expect.objectContaining({ headers: { signature: '' } }),
    )

    mocks.verifyBlockBeePost.mockReturnValue(true)
    const accepted = await handleBlockBeeWebhook(
      request(blockBeeBody(), { 'x-ca-signature': 'good' }),
    )
    expect(accepted.status).toBe(200)
    expect(mocks.verifyBlockBeePost).toHaveBeenLastCalledWith(expect.any(String), 'good')
  })

  it('refuses missing pending checkouts and invalid paid amounts', async () => {
    mocks.getPending.mockResolvedValueOnce(null)
    const missingPending = await handleBlockBeeWebhook(request(blockBeeBody()))
    expect(await missingPending.text()).toBe('*ok*')
    expect(console.error).toHaveBeenCalledWith(
      '[BlockBee IPN] No pending checkout for payment_id=pay-1 — refusing fulfillment',
    )

    const noAmountFields = await handleBlockBeeWebhook(
      request('payment_id=pay-1&is_paid=1&confirmed=1'),
    )
    expect(await noAmountFields.text()).toBe('*ok*')

    for (const value of ['0', '-5', 'abc']) {
      const zeroPaid = await handleBlockBeeWebhook(
        request(blockBeeBody({ paid_amount_fiat: value })),
      )
      expect(await zeroPaid.text()).toBe('*ok*')
    }
    expect(console.warn).toHaveBeenCalledWith('[BlockBee IPN] Missing paid fiat amount')
    expect(mocks.activate).not.toHaveBeenCalled()
  })

  it('supports each paid fiat field and rejects amounts below the floor', async () => {
    for (const field of ['paid_amount_fiat', 'received_amount_fiat', 'value_paid_fiat', 'value_paid']) {
      mocks.getPending.mockClear()
      const body = new URLSearchParams({
        payment_id: 'pay-1',
        is_paid: '1',
        status: 'done',
        [field]: '12',
      }).toString()
      const response = await handleBlockBeeWebhook(request(body))
      expect(response.status).toBe(200)
      expect(mocks.activate).toHaveBeenCalledWith(expect.objectContaining({ amountUsd: 12 }))
      mocks.activate.mockClear()
    }

    mocks.activate.mockClear()
    const below = await handleBlockBeeWebhook(request(blockBeeBody({ paid_amount_fiat: '10.55' })))
    expect(await below.text()).toBe('*ok*')
    expect(console.warn).toHaveBeenCalledWith(
      expect.stringContaining('below expected floor 10.56'),
    )
    expect(mocks.activate).not.toHaveBeenCalled()
  })

  it('checks out-of-band state and lock outcomes', async () => {
    mocks.fetchBlockBeeState.mockResolvedValueOnce('unpaid')
    const unpaid = await handleBlockBeeWebhook(request(blockBeeBody()))
    expect(await unpaid.text()).toBe('*ok*')
    expect(mocks.logWebhook).toHaveBeenCalledWith(
      expect.objectContaining({ errorMessage: 'Out-of-band checkout state is unpaid' }),
    )
    expect(mocks.acquireLock).not.toHaveBeenCalled()

    mocks.acquireLock.mockResolvedValueOnce('skip')
    const skip = await handleBlockBeeWebhook(request(blockBeeBody()))
    expect(await skip.text()).toBe('*ok*')
    expect(mocks.activate).not.toHaveBeenCalled()

    mocks.acquireLock.mockResolvedValueOnce('retry')
    const retry = await handleBlockBeeWebhook(request(blockBeeBody()))
    expect(retry.status).toBe(503)
    expect(await retry.text()).toBe('retry')
    expect(mocks.activate).not.toHaveBeenCalled()
  })

  it('computes effective ratio and falls back to list pricing', async () => {
    await handleBlockBeeWebhook(request(blockBeeBody({ paid_amount_fiat: '10.56' })))
    expect(mocks.activate).toHaveBeenLastCalledWith(
      expect.objectContaining({ amountUsd: 10.56, effectiveRatio: 0.88 }),
    )

    mocks.activate.mockClear()
    mocks.getPending.mockResolvedValueOnce(
      pendingMeta({
        expectedAmountUsd: 0,
        planId: 'TEAMS_MONTH',
        months: 2,
        seats: 7,
        providerAdapterId: '',
      }),
    )
    mocks.calculatePrice.mockReturnValueOnce(50)
    await handleBlockBeeWebhook(request(blockBeeBody({ paid_amount_fiat: '25' })))
    expect(mocks.calculatePrice).toHaveBeenCalledWith('TEAMS_MONTH', 2, 'CRYPTO', 7)
    expect(mocks.activate).toHaveBeenLastCalledWith(
      expect.objectContaining({
        provider: 'blockbee',
        effectiveRatio: 0.5,
        seats: 7,
      }),
    )

    mocks.activate.mockClear()
    mocks.getPending.mockResolvedValueOnce(
      pendingMeta({
        expectedAmountUsd: 0,
        planId: 'PRO_MONTH',
        months: 1,
        seats: null,
      }),
    )
    mocks.calculatePrice.mockReturnValueOnce(0)
    await handleBlockBeeWebhook(request(blockBeeBody({ paid_amount_fiat: '12' })))
    expect(mocks.calculatePrice).toHaveBeenLastCalledWith('PRO_MONTH', 1, 'CRYPTO', undefined)
    expect(mocks.activate).toHaveBeenLastCalledWith(
      expect.objectContaining({ effectiveRatio: 1 }),
    )
  })

  it('records sponsorships instead of activating subscriptions', async () => {
    mocks.getPending.mockResolvedValueOnce(
      pendingMeta({
        planId: 'SPONSOR_GOLD',
        payerUserId: 'sponsor-1',
        giftRecipientName: 'Sponsor Name',
        giftMessage: 'Hello',
        couponId: JSON.stringify({
          tier: 'gold',
          sponsorUrl: 'https://sponsor.example',
          sponsorEmail: 'sponsor@example.test',
          isPublic: false,
          isAnonymous: true,
        }),
      }),
    )
    const response = await handleBlockBeeWebhook(request(blockBeeBody()))
    expect(await response.text()).toBe('*ok*')
    expect(mocks.recordSponsorship).toHaveBeenCalledWith({
      userId: 'sponsor-1',
      sponsorName: 'Sponsor Name',
      sponsorUrl: 'https://sponsor.example',
      sponsorEmail: 'sponsor@example.test',
      sponsorMessage: 'Hello',
      amount: 12,
      provider: 'blockbee',
      tier: 'gold',
      txHash: 'pay-1',
      isPublic: false,
      isAnonymous: true,
      metadata: { blockBeePaymentId: 'pay-1', paidUsd: 12 },
    })
    expect(mocks.markConsumed).toHaveBeenCalledWith('pay-1')
    expect(mocks.logWebhook).toHaveBeenCalledWith(
      expect.objectContaining({
        status: 'success',
        metadata: { sponsorship: true, tier: 'gold' },
      }),
    )
    expect(mocks.activate).not.toHaveBeenCalled()

    mocks.recordSponsorship.mockClear()
    mocks.getPending.mockResolvedValueOnce(
      pendingMeta({
        planId: 'SPONSOR_SILVER',
        payerUserId: 'guest_sponsor',
        couponId: 'not-json',
      }),
    )
    await handleBlockBeeWebhook(request(blockBeeBody()))
    expect(mocks.recordSponsorship).toHaveBeenLastCalledWith(
      expect.objectContaining({
        userId: null,
        sponsorName: null,
        sponsorUrl: null,
        sponsorEmail: null,
        sponsorMessage: null,
        tier: 'silver',
        isPublic: true,
        isAnonymous: false,
      }),
    )

    mocks.recordSponsorship.mockClear()
    mocks.getPending.mockResolvedValueOnce(
      pendingMeta({
        planId: 'SPONSOR_GOLD',
        payerUserId: 'guest_sponsor',
        couponId: 'true',
      }),
    )
    await handleBlockBeeWebhook(request(blockBeeBody()))
    expect(mocks.recordSponsorship).toHaveBeenLastCalledWith(
      expect.objectContaining({ tier: 'gold' }),
    )

    mocks.recordSponsorship.mockClear()
    mocks.getPending.mockResolvedValueOnce(
      pendingMeta({
        planId: 'PRO_MONTH',
        couponId: JSON.stringify({ isSponsorship: true, tier: '' }),
      }),
    )
    await handleBlockBeeWebhook(request(blockBeeBody()))
    expect(mocks.recordSponsorship).toHaveBeenLastCalledWith(
      expect.objectContaining({ tier: 'supporter' }),
    )
  })

  it('consumes coupons, handles small credits, and logs coupon failures', async () => {
    mocks.getPending.mockResolvedValueOnce(
      pendingMeta({
        couponId: 'coupon-1',
        giftRecipientId: 'gift-1',
        giftRecipientName: 'Gift',
        giftMessage: 'Enjoy',
      }),
    )
    mocks.activate.mockResolvedValueOnce({
      ok: true,
      subscriptionId: 'sub-gift',
      targetUserId: 'gift-1',
      currentPeriodEnd: '2026-04-01T00:00:00.000Z',
      isGift: true,
    })
    const success = await handleBlockBeeWebhook(request(blockBeeBody()))
    expect(await success.text()).toBe('*ok*')
    expect(mocks.activate).toHaveBeenCalledWith(
      expect.objectContaining({
        payerUserId: 'user-1',
        giftRecipientId: 'gift-1',
        giftRecipientName: 'Gift',
        giftMessage: 'Enjoy',
        metadata: {
          isGift: true,
          giftRecipientId: 'gift-1',
        },
      }),
    )
    expect(mocks.consumeCoupon).toHaveBeenCalledWith({
      couponId: 'coupon-1',
      userId: 'gift-1',
      subscriptionId: 'sub-gift',
    })
    expect(mocks.logWebhook).toHaveBeenCalledWith(
      expect.objectContaining({
        status: 'success',
        metadata: {
          isGift: true,
          targetUserId: 'gift-1',
          subscriptionId: 'sub-gift',
        },
      }),
    )

    mocks.consumeCoupon.mockRejectedValueOnce(new Error('coupon down'))
    mocks.getPending.mockResolvedValueOnce(pendingMeta({ couponId: 'coupon-1' }))
    await handleBlockBeeWebhook(request(blockBeeBody()))
    expect(console.error).toHaveBeenCalledWith(
      '[BlockBee IPN] Failed to consume coupon',
      expect.any(Error),
    )

    mocks.consumeCoupon.mockReset()
    mocks.consumeCoupon.mockResolvedValue(undefined)
    mocks.activate.mockResolvedValueOnce({ ok: false, reason: 'credit_too_small' })
    const small = await handleBlockBeeWebhook(request(blockBeeBody()))
    expect(await small.text()).toBe('*ok*')
    expect(mocks.releaseLock).toHaveBeenLastCalledWith('pay-1')
  })

  it('releases locks and logs failures for thrown errors', async () => {
    mocks.activate.mockRejectedValueOnce(new Error('boom'))
    const errorResponse = await handleBlockBeeWebhook(request(blockBeeBody()))
    expect(errorResponse.status).toBe(500)
    expect(await errorResponse.text()).toBe('Error')
    expect(mocks.logWebhook).toHaveBeenLastCalledWith(
      expect.objectContaining({
        status: 'failed',
        errorMessage: 'boom',
      }),
    )
    expect(mocks.releaseLock).toHaveBeenLastCalledWith('pay-1')

    mocks.releaseLock.mockClear()
    mocks.getPending.mockResolvedValueOnce(
      pendingMeta({ planId: 'SPONSOR_GOLD', couponId: JSON.stringify({ tier: 'gold' }) }),
    )
    mocks.recordSponsorship.mockRejectedValueOnce('string failure')
    const stringError = await handleBlockBeeWebhook(request(blockBeeBody()))
    expect(stringError.status).toBe(500)
    expect(mocks.logWebhook).toHaveBeenLastCalledWith(
      expect.objectContaining({ errorMessage: 'string failure' }),
    )
    expect(mocks.releaseLock).toHaveBeenLastCalledWith('pay-1')
  })
})

describe('handleKelviqWebhook', () => {
  const eventRequest = (headers: Record<string, string> = {}) =>
    request({ any: 'body' }, { 'webhook-id': 'hdr-1', ...headers })

  it('rejects unreadable bodies, missing secrets, and invalid signatures', async () => {
    const badBody = await handleKelviqWebhook(unreadableRequest())
    expect(badBody.status).toBe(400)
    expect(await badBody.text()).toBe('Bad request body')

    delete process.env.KELVIQ_WEBHOOK_SECRET
    const unconfigured = await handleKelviqWebhook(eventRequest())
    expect(unconfigured.status).toBe(500)
    expect(await unconfigured.text()).toBe('Webhook secret not configured')

    process.env.KELVIQ_WEBHOOK_SECRET = 'secret'
    mocks.validateEvent.mockImplementationOnce(() => {
      throw new sdk.WebhookVerificationError('invalid')
    })
    const invalidSignature = await handleKelviqWebhook(eventRequest())
    expect(invalidSignature.status).toBe(403)
    expect(mocks.logWebhook).toHaveBeenCalledWith(
      expect.objectContaining({
        provider: 'kelviq',
        status: 'signature_failed',
        errorMessage: 'Signature verification failed',
      }),
    )

    mocks.validateEvent.mockImplementationOnce(() => {
      throw new Error('parse failed')
    })
    const invalidPayload = await handleKelviqWebhook(eventRequest())
    expect(invalidPayload.status).toBe(400)
    expect(await invalidPayload.text()).toBe('Invalid payload')
  })

  it('detects duplicate event ids and logs test events', async () => {
    mocks.validateEvent.mockReturnValueOnce({ id: 'evt-1', type: 'ignored' })
    mocks.selectQueue.push([{ id: 'log-1' }])
    const duplicate = await handleKelviqWebhook(eventRequest())
    expect(await duplicate.json()).toEqual({ received: true, duplicate: true })

    mocks.validateEvent.mockReturnValueOnce({ type: 'ignored' })
    const headerFallback = await handleKelviqWebhook(eventRequest({ 'webhook-id': ' hdr-2 ' }))
    expect(await headerFallback.json()).toEqual({ received: true })
    expect(mocks.logWebhook).toHaveBeenLastCalledWith(
      expect.objectContaining({ paymentId: 'hdr-2', status: 'success' }),
    )

    mocks.logWebhook.mockClear()
    mocks.validateEvent.mockReturnValueOnce({ id: 'evt-test', type: 'checkout.completed', test: true })
    const testEvent = await handleKelviqWebhook(eventRequest())
    expect(await testEvent.json()).toEqual({ received: true, test: true })
    expect(mocks.logWebhook).toHaveBeenCalledWith(
      expect.objectContaining({
        paymentId: 'evt-test',
        status: 'success',
        metadata: { type: 'checkout.completed', test: true },
      }),
    )
    expect(mocks.activate).not.toHaveBeenCalled()
  })

  it('ignores unknown events, warns on failed invoices, and logs processing errors', async () => {
    mocks.validateEvent.mockReturnValueOnce({ id: 'evt-notype' })
    const noType = await handleKelviqWebhook(eventRequest())
    expect(await noType.json()).toEqual({ received: true })
    expect(console.log).toHaveBeenCalledWith('[Kelviq Webhook] Ignoring event type', {
      eventType: '',
      eventId: 'evt-notype',
    })

    mocks.validateEvent.mockReturnValueOnce({ id: 'evt-unknown', type: 'Other.Event' })
    const ignored = await handleKelviqWebhook(eventRequest())
    expect(await ignored.json()).toEqual({ received: true })
    expect(console.log).toHaveBeenCalledWith('[Kelviq Webhook] Ignoring event type', {
      eventType: 'other.event',
      eventId: 'evt-unknown',
    })
    expect(mocks.logWebhook).toHaveBeenLastCalledWith(
      expect.objectContaining({ metadata: { type: 'Other.Event' } }),
    )

    mocks.validateEvent.mockReturnValueOnce({
      id: 'evt-invoice',
      type: 'invoice.payment_failed',
      data: { object: { id: 'inv-1' } },
    })
    const failedInvoice = await handleKelviqWebhook(eventRequest())
    expect(await failedInvoice.json()).toEqual({ received: true })
    expect(console.warn).toHaveBeenCalledWith('[Kelviq Webhook] Invoice payment failed', {
      eventId: 'evt-invoice',
      invoice: 'inv-1',
    })

    mocks.validateEvent.mockReturnValueOnce({
      id: 'evt-invoice-empty',
      type: 'invoice.payment_failed',
    })
    const failedInvoiceNoData = await handleKelviqWebhook(eventRequest())
    expect(await failedInvoiceNoData.json()).toEqual({ received: true })
    expect(console.warn).toHaveBeenCalledWith('[Kelviq Webhook] Invoice payment failed', {
      eventId: 'evt-invoice-empty',
      invoice: undefined,
    })

    mocks.logWebhook.mockClear()
    mocks.validateEvent.mockReturnValueOnce({
      id: 'evt-sub',
      type: 'subscription.created',
      data: { object: { customer_id: 'u1' } },
    })
    mocks.selectErrorOrdered = new Error('db down')
    const failed = await handleKelviqWebhook(eventRequest())
    expect(failed.status).toBe(500)
    expect(await failed.json()).toEqual({ received: false, error: 'processing_failed' })
    expect(mocks.logWebhook).toHaveBeenLastCalledWith(
      expect.objectContaining({
        provider: 'kelviq',
        status: 'failed',
        errorMessage: 'db down',
        metadata: { type: 'subscription.created' },
      }),
    )

    mocks.logWebhook.mockClear()
    mocks.validateEvent.mockReturnValueOnce({
      id: 'evt-sub-string',
      type: 'subscription.created',
      data: { object: { customer_id: 'u1' } },
    })
    mocks.selectErrorOrdered = 'string db failure' as unknown as Error
    const failedString = await handleKelviqWebhook(eventRequest())
    expect(failedString.status).toBe(500)
    expect(await failedString.json()).toEqual({ received: false, error: 'processing_failed' })
    expect(mocks.logWebhook).toHaveBeenLastCalledWith(
      expect.objectContaining({ errorMessage: 'string db failure' }),
    )
  })

  it('fulfills checkout.completed with id fallbacks, metadata, and coupon consumption', async () => {
    const objects: Array<[Record<string, unknown>, string]> = [
      [{ id: ' cs-1 ', metadata: { expectedAmountUsd: 12 } }, 'cs-1'],
      [{ checkout_session_id: 'cs-2', metadata: '{"expectedAmountUsd":12}' }, 'cs-2'],
      [{ checkoutSessionId: 'cs-3', metadata: 'not-json' }, 'cs-3'],
      [{ id: 'cs-4', metadata: 'null' }, 'cs-4'],
      [{ metadata: null }, 'evt-1'],
    ]
    for (const [object, expectedId] of objects) {
      mocks.getPending.mockResolvedValueOnce(
        pendingMeta({
          paymentId: expectedId,
          giftRecipientId: 'gift-1',
          giftRecipientName: 'Gift',
          giftMessage: 'Hi',
          couponId: 'coupon-1',
        }),
      )
      mocks.validateEvent.mockReturnValueOnce({
        id: 'evt-1',
        type: 'checkout.completed',
        data: { object },
      })
      const response = await handleKelviqWebhook(eventRequest())
      expect(await response.json()).toEqual({ received: true, fulfilled: true })
      expect(mocks.getPending).toHaveBeenLastCalledWith(expectedId)
    }

    expect(mocks.activate).toHaveBeenCalledWith(
      expect.objectContaining({
        paymentId: 'cs-1',
        payerUserId: 'user-1',
        planId: 'PRO_MONTH',
        months: 1,
        amountUsd: 12,
        provider: 'blockbee',
        effectiveRatio: 1,
        seats: null,
        giftRecipientId: 'gift-1',
        giftRecipientName: 'Gift',
        giftMessage: 'Hi',
        metadata: {
          isGift: true,
          kelviqEventId: 'evt-1',
          kelviqCheckoutSessionId: 'cs-1',
          kelviqSubscriptionId: null,
        },
      }),
    )
    expect(mocks.consumeCoupon).toHaveBeenCalledWith({
      couponId: 'coupon-1',
      userId: 'user-1',
      subscriptionId: 'sub-1',
    })
    expect(mocks.logWebhook).toHaveBeenCalledWith(
      expect.objectContaining({
        provider: 'kelviq',
        paymentId: 'cs-1',
        status: 'success',
        metadata: {
          isGift: false,
          targetUserId: 'user-1',
          subscriptionId: 'sub-1',
        },
      }),
    )

    mocks.getPending.mockResolvedValueOnce(pendingMeta({ paymentId: 'cs-no-event' }))
    mocks.validateEvent.mockReturnValueOnce({
      type: 'checkout.completed',
      data: { object: { id: 'cs-no-event' } },
    })
    const noEventId = await handleKelviqWebhook(eventRequest())
    expect(await noEventId.json()).toEqual({ received: true, fulfilled: true })
    expect(mocks.activate).toHaveBeenLastCalledWith(
      expect.objectContaining({
        metadata: expect.objectContaining({ kelviqEventId: null }),
      }),
    )
  })

  it('covers checkout.completed edge cases and failures', async () => {
    mocks.validateEvent.mockReturnValueOnce({ type: 'checkout.completed' })
    const noData = await handleKelviqWebhook(eventRequest({ 'webhook-id': '' }))
    expect(noData.status).toBe(400)
    expect(await noData.text()).toBe('Missing checkout id')

    mocks.validateEvent.mockReturnValueOnce({ type: 'checkout.completed', data: { object: {} } })
    const missingId = await handleKelviqWebhook(eventRequest({ 'webhook-id': '' }))
    expect(missingId.status).toBe(400)
    expect(await missingId.text()).toBe('Missing checkout id')

    mocks.validateEvent.mockReturnValueOnce({
      id: 'evt-missing',
      type: 'checkout.completed',
      data: { object: { id: 'cs-missing' } },
    })
    mocks.getPending.mockResolvedValueOnce(null)
    const missingPending = await handleKelviqWebhook(eventRequest())
    expect(await missingPending.json()).toEqual({ received: true, status: 'unknown_checkout' })

    mocks.validateEvent.mockReturnValueOnce({
      id: 'evt-nouser',
      type: 'checkout.completed',
      data: { object: { id: 'cs-nouser' } },
    })
    mocks.getPending.mockResolvedValueOnce(pendingMeta({ payerUserId: '' }))
    const noUser = await handleKelviqWebhook(eventRequest())
    expect(await noUser.json()).toEqual({ received: true, status: 'no_user' })

    mocks.validateEvent.mockReturnValueOnce({
      id: 'evt-underpaid',
      type: 'checkout.completed',
      data: { object: { id: 'cs-under', amount: '5' } },
    })
    mocks.getPending.mockResolvedValueOnce(pendingMeta({ expectedAmountUsd: 20 }))
    const underpaid = await handleKelviqWebhook(eventRequest())
    expect(await underpaid.json()).toEqual({ received: true, status: 'underpaid' })
    expect(mocks.logWebhook).toHaveBeenLastCalledWith(
      expect.objectContaining({ status: 'failed', errorMessage: 'Underpaid checkout' }),
    )

    mocks.validateEvent.mockReturnValueOnce({
      id: 'evt-zero',
      type: 'checkout.completed',
      data: { object: { id: 'cs-zero', amount: 'invalid' } },
    })
    mocks.getPending.mockResolvedValueOnce(
      pendingMeta({ expectedAmountUsd: 0, providerAdapterId: '' }),
    )
    await handleKelviqWebhook(eventRequest())
    expect(mocks.activate).toHaveBeenLastCalledWith(
      expect.objectContaining({ amountUsd: 0, provider: 'kelviq' }),
    )
  })

  it('handles lock outcomes, credit failures, coupon errors, and processing errors', async () => {
    mocks.validateEvent.mockReturnValue({
      id: 'evt-response',
      type: 'checkout.completed',
      data: { object: { id: 'cs-lock', amount: '12' } },
    })

    mocks.acquireLock.mockResolvedValueOnce('skip')
    const skip = await handleKelviqWebhook(eventRequest())
    expect(await skip.json()).toEqual({ received: true, fulfilled: true, alreadyProcessed: true })

    mocks.acquireLock.mockResolvedValueOnce('retry')
    const retry = await handleKelviqWebhook(eventRequest())
    expect(retry.status).toBe(503)

    mocks.getPending.mockResolvedValue(pendingMeta({ couponId: 'coupon-1' }))
    mocks.activate.mockResolvedValueOnce({ ok: false, reason: 'credit_too_small' })
    const creditSmall = await handleKelviqWebhook(eventRequest())
    expect(await creditSmall.json()).toEqual({ received: true, status: 'credit_too_small' })
    expect(mocks.releaseLock).toHaveBeenLastCalledWith('cs-lock')

    mocks.validateEvent.mockReturnValueOnce({
      id: 'evt-coupon-error',
      type: 'checkout.completed',
      data: { object: { id: 'cs-coupon', amount: '12', subscription_id: 'ksub-1' } },
    })
    mocks.consumeCoupon.mockRejectedValueOnce(new Error('coupon fail'))
    const couponError = await handleKelviqWebhook(eventRequest())
    expect(await couponError.json()).toEqual({ received: true, fulfilled: true })
    expect(console.error).toHaveBeenCalledWith(
      '[Kelviq Webhook] Failed to consume coupon',
      expect.any(Error),
    )
    expect(mocks.activate).toHaveBeenLastCalledWith(
      expect.objectContaining({
        metadata: expect.objectContaining({ kelviqSubscriptionId: 'ksub-1' }),
      }),
    )

    mocks.validateEvent.mockReturnValueOnce({
      id: 'evt-throw',
      type: 'checkout.completed',
      data: { object: { id: 'cs-throw', amount: '12' } },
    })
    mocks.activate.mockRejectedValueOnce('string failure')
    const thrown = await handleKelviqWebhook(eventRequest())
    expect(thrown.status).toBe(500)
    expect(await thrown.text()).toBe('Internal error')
    expect(mocks.logWebhook).toHaveBeenLastCalledWith(
      expect.objectContaining({ errorMessage: 'string failure' }),
    )

    mocks.validateEvent.mockReturnValueOnce({
      id: 'evt-throw-error',
      type: 'checkout.completed',
      data: { object: { id: 'cs-throw-error', amount: '12' } },
    })
    mocks.activate.mockRejectedValueOnce(new Error('error failure'))
    const thrownError = await handleKelviqWebhook(eventRequest())
    expect(thrownError.status).toBe(500)
    expect(await thrownError.text()).toBe('Internal error')
    expect(mocks.logWebhook).toHaveBeenLastCalledWith(
      expect.objectContaining({ errorMessage: 'error failure' }),
    )
  })

  it('applies active subscription updates with plan and period fallbacks', async () => {
    const events = [
      {
        object: {
          customer_id: 'u1',
          plan: { identifier: 'teams' },
          status: 'active',
          start_date: '2026-03-01',
          end_date: '2026-04-01',
          metadata: JSON.stringify({ keep: 'yes' }),
          id: 'ksub-1',
        },
        expected: { userId: 'u1', tier: 'TEAMS', sync: true },
      },
      {
        object: {
          customer: { customer_id: 'u2' },
          plan: { name: 'pro' },
          status: 'active',
          billing_period_start_time: '2026-03-01',
          billing_period_end_time: '2026-04-01',
        },
        expected: { userId: 'u2', tier: 'PRO', sync: true },
      },
      {
        object: {
          customer: { id: 'u3' },
          plan_identifier: 'unknown',
          status: 'active',
          billingPeriodStartTime: '2026-03-01',
          billingPeriodEndTime: '2026-04-01',
        },
        expected: { userId: 'u3', tier: 'PRO', sync: true },
      },
      {
        object: {
          metadata: JSON.stringify({ userId: 'u4' }),
          plan: { identifier: 'team' },
          status: 'active',
          end_date: 'not-a-date',
        },
        expected: { userId: 'u4', tier: 'TEAMS', sync: false },
      },
      {
        object: {
          customer_id: 'u5',
          plan: { identifier: 'pro' },
          end_date: '2026-04-01',
        },
        expected: { userId: 'u5', tier: 'PRO', sync: true },
      },
    ]
    for (const { object, expected } of events) {
      mocks.updates = []
      mocks.syncPrefs.mockClear()
      mocks.selectQueue.push([{ id: `sub-${expected.userId}`, metadata: '{"keep":"yes"}' }])
      mocks.validateEvent.mockReturnValueOnce({
        type: 'subscription.updated',
        data: { object },
      })
      await handleKelviqWebhook(request({}, {}))
      const subscriptionUpdate = mocks.updates.find(
        (update) => update.table === sdk.schema.subscriptions,
      )
      expect(subscriptionUpdate?.values).toMatchObject({
        status: 'active',
        tier: expected.tier.toLowerCase(),
        plan: expected.tier,
        updatedAt: NOW.toISOString(),
      })
      if (expected.sync) {
        expect(mocks.syncPrefs).toHaveBeenCalledWith(
          expected.userId,
          expected.tier,
          expect.any(String),
        )
      } else {
        expect(mocks.syncPrefs).not.toHaveBeenCalled()
      }
      const meta = JSON.parse(String(subscriptionUpdate?.values.metadata))
      expect(meta.provider).toBe('kelviq')
    }
    const lastSubscriptionUpdate = mocks.updates.find(
      (update) => update.table === sdk.schema.subscriptions,
    )
    expect(JSON.parse(String(lastSubscriptionUpdate?.values.metadata)).kelviqStatus).toBeNull()
  })

  it('handles cancelled, missing, and malformed subscription events', async () => {
    mocks.validateEvent.mockReturnValueOnce({ type: 'subscription.updated' })
    await handleKelviqWebhook(request({}, {}))
    expect(mocks.updates).toHaveLength(0)

    mocks.validateEvent.mockReturnValueOnce({
      type: 'subscription.updated',
      data: { object: {} },
    })
    await handleKelviqWebhook(request({}, {}))
    expect(mocks.updates).toHaveLength(0)

    mocks.validateEvent.mockReturnValueOnce({
      type: 'subscription.updated',
      data: { object: { customer_id: 'u-missing' } },
    })
    mocks.selectQueue.push([])
    await handleKelviqWebhook(request({}, {}))
    expect(mocks.updates).toHaveLength(0)

    mocks.selectQueue.push([{ id: 'sub-cancelled', metadata: '{broken' }])
    mocks.validateEvent.mockReturnValueOnce({
      type: 'subscription.cancelled',
      data: {
        object: {
          customer_id: 'u-cancel',
          plan: { identifier: 'team' },
          status: 'paused',
          end_date: '2020-01-01',
        },
      },
    })
    await handleKelviqWebhook(request({}, {}))
    const subscriptionUpdate = mocks.updates.find(
      (update) => update.table === sdk.schema.subscriptions,
    )
    expect(subscriptionUpdate?.values).toMatchObject({
      status: 'cancelled',
      tier: 'teams',
      plan: 'TEAMS',
      currentPeriodEnd: new Date('2020-01-01').toISOString(),
    })
    expect(JSON.parse(String(subscriptionUpdate?.values.metadata))).toEqual({
      provider: 'kelviq',
      kelviqSubscriptionId: null,
      kelviqStatus: 'paused',
      lastKelviqEventType: 'subscription.cancelled',
      lastKelviqEventId: null,
      updatedAt: NOW.toISOString(),
    })
    const profileUpdate = mocks.updates.find((update) => update.table === sdk.schema.profiles)
    expect(profileUpdate?.values).toEqual({ status: 'FREE', updatedAt: NOW.toISOString() })

    mocks.updates = []
    mocks.updateErrorTable = sdk.schema.profiles
    mocks.updateError = new Error('profile update failed')
    mocks.selectQueue.push([{ id: 'sub-cancel-2', metadata: '{}' }])
    mocks.validateEvent.mockReturnValueOnce({
      type: 'subscription.cancelled',
      data: {
        object: {
          customer_id: 'u-cancel-2',
          plan: { identifier: 'pro' },
          status: 'cancelled',
          end_date: '2020-01-01',
        },
      },
    })
    await handleKelviqWebhook(request({}, {}))
    expect(console.error).toHaveBeenCalledWith(
      '[Kelviq Webhook] Failed to sync profile status',
      expect.any(Error),
    )
  })
})

describe('handleBachsWebhook', () => {
  const bachsRequest = (
    body: string | Record<string, unknown>,
    headers: Record<string, string> = {},
  ) => request(body, headers)

  it('rejects unreadable bodies, invalid signatures, and invalid JSON', async () => {
    const badBody = await handleBachsWebhook(unreadableRequest())
    expect(badBody.status).toBe(400)

    mocks.verifyBachs.mockReturnValueOnce(false)
    const badSignature = await handleBachsWebhook(
      bachsRequest(
        { type: 'checkout.completed' },
        { 'x-bachs-signature-v2': 'sig-v2' },
      ),
    )
    expect(badSignature.status).toBe(401)
    expect(mocks.logWebhook).toHaveBeenCalledWith(
      expect.objectContaining({
        provider: 'bachs',
        status: 'signature_failed',
        headers: { signature: 'sig-v2' },
      }),
    )

    mocks.verifyBachs.mockReturnValueOnce(false)
    await handleBachsWebhook(
      bachsRequest({ type: 'x' }, { 'x-bachs-signature': 'legacy-sig' }),
    )
    expect(mocks.logWebhook).toHaveBeenLastCalledWith(
      expect.objectContaining({ headers: { signature: 'legacy-sig' } }),
    )

    mocks.verifyBachs.mockReturnValueOnce(false)
    await handleBachsWebhook(bachsRequest({ type: 'x' }))
    expect(mocks.logWebhook).toHaveBeenLastCalledWith(
      expect.objectContaining({ headers: { signature: '' } }),
    )

    for (const body of ['not json', 'null']) {
      const invalid = await handleBachsWebhook(bachsRequest(body))
      expect(invalid.status).toBe(400)
      expect(await invalid.text()).toBe('Invalid JSON payload')
    }
  })

  it('ignores other event types and defers unpaid checkouts', async () => {
    const ignored = await handleBachsWebhook(
      bachsRequest({ id: 'evt-ignored', type: 'OTHER', data: 'not-object' }),
    )
    expect(await ignored.json()).toEqual({ received: true, ignored: true })
    expect(mocks.logWebhook).toHaveBeenCalledWith(
      expect.objectContaining({
        provider: 'bachs',
        paymentId: 'evt-ignored',
        status: 'success',
        metadata: { type: 'OTHER', ignored: true },
      }),
    )

    const missingType = await handleBachsWebhook(bachsRequest({}))
    expect(await missingType.json()).toEqual({ received: true, ignored: true })
    expect(mocks.logWebhook).toHaveBeenLastCalledWith(
      expect.objectContaining({ paymentId: null, metadata: { type: null, ignored: true } }),
    )

    const pending = await handleBachsWebhook(
      bachsRequest({ type: 'checkout.completed', data: { payment_status: 'pending' } }),
    )
    expect(await pending.json()).toEqual({ received: true, pending: true })
    expect(mocks.getPending).not.toHaveBeenCalled()
  })

  it('validates checkout ids, pending intent, target user, and amount', async () => {
    const missingId = await handleBachsWebhook(
      bachsRequest({ type: 'collection.succeeded', data: {} }),
    )
    expect(missingId.status).toBe(400)
    expect(await missingId.text()).toBe('Missing checkout_id')

    mocks.getPending.mockResolvedValueOnce(null)
    const unknown = await handleBachsWebhook(
      bachsRequest({ type: 'collection.succeeded', data: { reference: 'ref-1' } }),
    )
    expect(await unknown.json()).toEqual({ received: true, status: 'unknown_checkout' })
    expect(mocks.getPending).toHaveBeenCalledWith('ref-1')

    mocks.getPending.mockResolvedValueOnce(pendingMeta({ payerUserId: '' }))
    const noUser = await handleBachsWebhook(
      bachsRequest({
        type: 'checkout.completed',
        data: { checkout_id: 'chk-1', payment_status: 'no_payment_required' },
      }),
    )
    expect(await noUser.json()).toEqual({ received: true, status: 'no_user' })

    mocks.getPending.mockResolvedValueOnce(pendingMeta({ expectedAmountUsd: 20 }))
    const underpaid = await handleBachsWebhook(
      bachsRequest({
        type: 'checkout.completed',
        data: {
          checkout_id: 'chk-2',
          payment_status: 'paid',
          pricing: { amount: '19.98' },
        },
      }),
    )
    expect(await underpaid.json()).toEqual({ received: true, status: 'underpaid' })
    expect(mocks.logWebhook).toHaveBeenLastCalledWith(
      expect.objectContaining({ errorMessage: 'Underpaid checkout', status: 'failed' }),
    )

    mocks.getPending.mockResolvedValueOnce(
      pendingMeta({ expectedAmountUsd: 10, providerAdapterId: '' }),
    )
    mocks.activate.mockClear()
    const missingAmount = await handleBachsWebhook(
      bachsRequest({
        type: 'checkout.completed',
        data: { checkout_id: 'chk-3', payment_status: 'paid' },
      }),
    )
    expect(await missingAmount.json()).toEqual({ received: true, fulfilled: true })
    expect(mocks.activate).toHaveBeenCalledWith(
      expect.objectContaining({ amountUsd: 10, provider: 'bachs' }),
    )

    mocks.getPending.mockResolvedValueOnce(pendingMeta({ expectedAmountUsd: 0 }))
    mocks.activate.mockClear()
    const zeroExpected = await handleBachsWebhook(
      bachsRequest({
        type: 'checkout.completed',
        data: { checkout_id: 'chk-4', payment_status: 'paid', amount: '12' },
      }),
    )
    expect(await zeroExpected.json()).toEqual({ received: true, fulfilled: true })
    expect(mocks.activate).toHaveBeenCalledWith(expect.objectContaining({ amountUsd: 12 }))

    mocks.getPending.mockResolvedValueOnce(pendingMeta({ expectedAmountUsd: 0 }))
    mocks.activate.mockClear()
    const invalidAmount = await handleBachsWebhook(
      bachsRequest({
        type: 'checkout.completed',
        data: { checkout_id: 'chk-5', payment_status: 'paid', amount: 'invalid' },
      }),
    )
    expect(await invalidAmount.json()).toEqual({ received: true, fulfilled: true })
    expect(mocks.activate).toHaveBeenCalledWith(expect.objectContaining({ amountUsd: 0 }))
  })

  it('handles locks, sponsorships, coupons, credit failures, and errors', async () => {
    const paidEvent = {
      id: 'bevt-1',
      type: 'checkout.completed',
      data: { checkout_id: 'chk-1', payment_status: 'paid', amount: '12' },
    }

    mocks.acquireLock.mockResolvedValueOnce('skip')
    expect(
      await (await handleBachsWebhook(bachsRequest(paidEvent))).json(),
    ).toEqual({ received: true, fulfilled: true, alreadyProcessed: true })

    mocks.acquireLock.mockResolvedValueOnce('retry')
    expect((await handleBachsWebhook(bachsRequest(paidEvent))).status).toBe(503)

    mocks.getPending.mockResolvedValueOnce(
      pendingMeta({
        planId: 'SPONSOR_GOLD',
        providerAdapterId: 'bachs',
        payerUserId: 'sponsor-1',
        giftRecipientName: 'Sponsor',
        giftMessage: 'Hello',
        couponId: JSON.stringify({
          tier: 'gold',
          sponsorUrl: 'https://sponsor.example',
          sponsorEmail: 'sponsor@example.test',
          isPublic: false,
          isAnonymous: true,
        }),
      }),
    )
    const sponsor = await handleBachsWebhook(
      bachsRequest({
        id: 'bevt-sponsor',
        type: 'collection.succeeded',
        data: { checkout_id: 'chk-sponsor', amount: '12' },
      }),
    )
    expect(await sponsor.json()).toEqual({ received: true, fulfilled: true, sponsorship: true })
    expect(mocks.recordSponsorship).toHaveBeenCalledWith({
      userId: 'sponsor-1',
      sponsorName: 'Sponsor',
      sponsorUrl: 'https://sponsor.example',
      sponsorEmail: 'sponsor@example.test',
      sponsorMessage: 'Hello',
      amount: 12,
      provider: 'bachs',
      tier: 'gold',
      txHash: 'chk-sponsor',
      isPublic: false,
      isAnonymous: true,
      metadata: {
        bachsCheckoutId: 'chk-sponsor',
        bachsEventId: 'bevt-sponsor',
        paidUsd: 12,
      },
    })
    expect(mocks.markConsumed).toHaveBeenCalledWith('chk-sponsor')
    expect(mocks.logWebhook).toHaveBeenLastCalledWith(
      expect.objectContaining({ metadata: { sponsorship: true, tier: 'gold' } }),
    )

    mocks.recordSponsorship.mockClear()
    mocks.getPending.mockResolvedValueOnce(
      pendingMeta({
        planId: 'PRO_MONTH',
        couponId: JSON.stringify({ isSponsorship: true, tier: '' }),
        payerUserId: 'guest_sponsor',
      }),
    )
    await handleBachsWebhook(
      bachsRequest({
        type: 'checkout.completed',
        data: { checkout_id: 'chk-sponsor-2', payment_status: 'paid', amount: '12' },
      }),
    )
    expect(mocks.recordSponsorship).toHaveBeenLastCalledWith(
      expect.objectContaining({
        tier: 'supporter',
        userId: null,
        isPublic: true,
        isAnonymous: false,
      }),
    )

    mocks.recordSponsorship.mockClear()
    mocks.getPending.mockResolvedValueOnce(
      pendingMeta({
        planId: 'SPONSOR_PLATINUM',
        providerAdapterId: 'bachs',
      }),
    )
    await handleBachsWebhook(
      bachsRequest({
        type: 'checkout.completed',
        data: { checkout_id: 'chk-sponsor-3', payment_status: 'paid', amount: '12' },
      }),
    )
    expect(mocks.recordSponsorship).toHaveBeenLastCalledWith(
      expect.objectContaining({ tier: 'platinum' }),
    )

    mocks.recordSponsorship.mockReset()
    mocks.getPending.mockResolvedValue(
      pendingMeta({
        providerAdapterId: 'bachs',
        couponId: 'coupon-1',
        giftRecipientId: 'user-1',
      }),
    )
    mocks.activate.mockResolvedValueOnce({
      ok: true,
      subscriptionId: 'sub-bachs',
      targetUserId: 'user-1',
      currentPeriodEnd: '2026-04-01T00:00:00.000Z',
      isGift: false,
    })
    const fulfilled = await handleBachsWebhook(bachsRequest(paidEvent))
    expect(await fulfilled.json()).toEqual({ received: true, fulfilled: true })
    expect(mocks.activate).toHaveBeenLastCalledWith(
      expect.objectContaining({
        provider: 'bachs',
        amountUsd: 12,
        effectiveRatio: 1,
        metadata: {
          isGift: false,
          bachsEventId: 'bevt-1',
          bachsCheckoutId: 'chk-1',
          bachsEventType: 'checkout.completed',
        },
      }),
    )
    expect(mocks.consumeCoupon).toHaveBeenCalledWith({
      couponId: 'coupon-1',
      userId: 'user-1',
      subscriptionId: 'sub-bachs',
    })

    mocks.consumeCoupon.mockRejectedValueOnce(new Error('coupon fail'))
    await handleBachsWebhook(bachsRequest(paidEvent))
    expect(console.error).toHaveBeenCalledWith(
      '[Bachs Webhook] Failed to consume coupon',
      expect.any(Error),
    )

    mocks.consumeCoupon.mockReset()
    mocks.consumeCoupon.mockResolvedValue(undefined)
    mocks.activate.mockResolvedValueOnce({ ok: false, reason: 'credit_too_small' })
    const small = await handleBachsWebhook(bachsRequest(paidEvent))
    expect(await small.json()).toEqual({ received: true, status: 'credit_too_small' })
    expect(mocks.releaseLock).toHaveBeenLastCalledWith('chk-1')

    mocks.activate.mockRejectedValueOnce(new Error('boom'))
    const error = await handleBachsWebhook(bachsRequest(paidEvent))
    expect(error.status).toBe(500)
    expect(await error.text()).toBe('Internal error')
    expect(mocks.logWebhook).toHaveBeenLastCalledWith(
      expect.objectContaining({ errorMessage: 'boom', status: 'failed' }),
    )

    mocks.activate.mockRejectedValueOnce('string failure')
    const stringError = await handleBachsWebhook(bachsRequest(paidEvent))
    expect(stringError.status).toBe(500)
    expect(mocks.logWebhook).toHaveBeenLastCalledWith(
      expect.objectContaining({ errorMessage: 'string failure' }),
    )
  })
})
