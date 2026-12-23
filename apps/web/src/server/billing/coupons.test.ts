import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

type Row = Record<string, unknown>

const mocks = vi.hoisted(() => ({
  schema: {
    coupons: {
      id: { col: 'id' },
      status: { col: 'status' },
      expiresAt: { col: 'expiresAt' },
      redemptionCount: { col: 'redemptionCount' },
      redemptionLimit: { col: 'redemptionLimit' },
      targetUserId: { col: 'targetUserId' },
      usedCount: { col: 'usedCount' },
      metadata: { col: 'metadata' },
      createdAt: { col: 'createdAt' },
      updatedAt: { col: 'updatedAt' },
    },
  },
  selectQueue: [] as Row[][],
  selectError: null as Error | null,
  select: vi.fn(),
  update: vi.fn(),
  updates: [] as Array<{ values: Row; condition: unknown }>,
  failUpdateCall: null as number | null,
  updateReturningQueue: [] as Row[][],
  getSession: vi.fn(),
  getRequestHeaders: vi.fn(() => ({ cookie: 'session=abc' })),
  activatePaidSubscription: vi.fn(),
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
vi.mock('drizzle-orm', () => {
  const sql = vi.fn((strings: TemplateStringsArray, ...values: unknown[]) => ({
    op: 'sql',
    strings,
    values,
  }))
  return {
    and: vi.fn((...parts: unknown[]) => ({ op: 'and', parts })),
    desc: vi.fn((left: unknown) => ({ op: 'desc', left })),
    eq: vi.fn((left: unknown, right: unknown) => ({ op: 'eq', left, right })),
    gt: vi.fn((left: unknown, right: unknown) => ({ op: 'gt', left, right })),
    isNull: vi.fn((left: unknown) => ({ op: 'isNull', left })),
    lt: vi.fn((left: unknown, right: unknown) => ({ op: 'lt', left, right })),
    or: vi.fn((...parts: unknown[]) => ({ op: 'or', parts })),
    sql,
  }
})
vi.mock('../db/client', () => ({
  db: { select: mocks.select, update: mocks.update, insert: vi.fn() },
  schema: mocks.schema,
}))
vi.mock('./fulfillment', () => ({
  activatePaidSubscription: mocks.activatePaidSubscription,
}))

import {
  claimCoupon,
  claimCouponForUser,
  consumeCouponForCheckout,
  finalizeCouponRedemption,
  inspectCoupon,
  listMyCoupons,
  releaseCouponRedemption,
  reserveCouponRedemption,
  validateCouponForUser,
} from './coupons'

const NOW = new Date('2026-03-01T12:00:00.000Z')
const PAST = '2026-02-01T00:00:00.000Z'
const FUTURE = '2026-04-01T00:00:00.000Z'

function row(overrides: Row = {}): Row {
  return {
    id: 'coupon-1',
    title: 'Pro Pass',
    discountPercent: 100,
    discountPercentage: null,
    status: 'active',
    expiresAt: null,
    redemptionLimit: 5,
    redemptionCount: 0,
    targetUserId: null,
    metadata: '{}',
    createdAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  }
}

const call = (fn: unknown, input?: unknown) =>
  input === undefined
    ? (fn as () => Promise<unknown>)()
    : (fn as (options: { data: unknown }) => Promise<unknown>)({ data: input })

beforeEach(() => {
  vi.clearAllMocks()
  vi.useFakeTimers()
  vi.setSystemTime(NOW)
  mocks.selectQueue = []
  mocks.selectError = null
  mocks.updates = []
  mocks.failUpdateCall = null
  mocks.updateReturningQueue = []
  mocks.getSession.mockResolvedValue({ user: { id: 'user-1' } })
  mocks.select.mockImplementation(() => ({
    from: vi.fn(() => ({
      where: vi.fn(() => ({
        limit: vi.fn(async () => {
          if (mocks.selectError) throw mocks.selectError
          return mocks.selectQueue.shift() ?? []
        }),
        orderBy: vi.fn(() => ({
          limit: vi.fn(async () => {
            if (mocks.selectError) throw mocks.selectError
            return mocks.selectQueue.shift() ?? []
          }),
        })),
      })),
    })),
  }))
  let updateCall = 0
  mocks.update.mockImplementation(() => {
    updateCall += 1
    const callIndex = updateCall
    return {
      set: vi.fn((values: Row) => ({
        where: vi.fn((condition: unknown) => {
          mocks.updates.push({ values, condition })
          if (mocks.failUpdateCall === callIndex) {
            return Promise.reject(new Error('update failed'))
          }
          return {
            returning: vi.fn(async () => mocks.updateReturningQueue.shift() ?? []),
          }
        }),
      })),
    }
  })
})

afterEach(() => {
  vi.useRealTimers()
})

describe('validateCouponForUser', () => {
  it('rejects empty ids and missing coupons', async () => {
    await expect(validateCouponForUser('user-1', '   ')).resolves.toEqual({
      ok: false,
      error: 'No pass code specified.',
    })
    mocks.selectQueue.push([])
    await expect(validateCouponForUser('user-1', 'missing')).resolves.toEqual({
      ok: false,
      error: 'Coupon not found',
    })
  })

  it('returns a normalized offer from top-level metadata', async () => {
    mocks.selectQueue.push([
      row({
        id: ' coupon-1 ',
        metadata: JSON.stringify({
          planId: 'pro_year',
          months: '3',
          gift: { planId: 'TEAMS_MONTH', months: 9 },
        }),
      }),
    ])
    const result = await validateCouponForUser('user-1', ' coupon-1 ')
    expect(result).toEqual({
      ok: true,
      value: {
        row: expect.objectContaining({ id: ' coupon-1 ' }),
        metadata: expect.objectContaining({ planId: 'pro_year' }),
        alreadyClaimed: false,
        redemptionLimit: 5,
        redemptionCount: 0,
        offer: {
          couponId: 'coupon-1',
          discountPercent: 100,
          planId: 'PRO_YEAR',
          months: 12,
          isLifetime: false,
          targetUserId: null,
        },
      },
    })
  })

  it('falls back to nested gift metadata and default plan', async () => {
    mocks.selectQueue.push([
      row({
        metadata: JSON.stringify({
          gift: { planId: 'teams_month', months: 4 },
        }),
      }),
    ])
    const gift = await validateCouponForUser('user-1', 'coupon-1')
    expect(gift.ok && gift.value.offer).toMatchObject({
      planId: 'TEAMS_MONTH',
      months: 4,
      isLifetime: false,
    })

    mocks.selectQueue.push([row({ metadata: JSON.stringify({ gift: { months: 'bad' } }) })])
    const defaults = await validateCouponForUser('user-1', 'coupon-1')
    expect(defaults.ok && defaults.value.offer).toMatchObject({
      planId: 'PRO_MONTH',
      months: 1,
    })

    mocks.selectQueue.push([row({ metadata: JSON.stringify({ planId: 'lifetime_pass', months: 6 }) })])
    const lifetime = await validateCouponForUser('user-1', 'coupon-1')
    expect(lifetime.ok && lifetime.value.offer).toMatchObject({
      planId: 'LIFETIME_PASS',
      months: 1,
      isLifetime: true,
    })

    mocks.selectQueue.push([row({ metadata: JSON.stringify({ planId: 'PRO_MONTH', months: 0 }) })])
    const zeroMonths = await validateCouponForUser('user-1', 'coupon-1')
    expect(zeroMonths.ok && zeroMonths.value.offer.months).toBe(1)
  })

  it('tolerates malformed or non-object metadata', async () => {
    for (const metadata of [null, '', '{broken', 'null', '"text"', '42']) {
      mocks.selectQueue.push([row({ metadata })])
      const result = await validateCouponForUser('user-1', 'coupon-1')
      expect(result.ok).toBe(true)
      if (result.ok) {
        expect(result.value.metadata).toEqual({})
        expect(result.value.offer.planId).toBe('PRO_MONTH')
      }
    }
  })

  it('detects already-claimed coupons for the same user', async () => {
    mocks.selectQueue.push([
      row({
        metadata: JSON.stringify({ claimedBy: 'user-1', claimState: 'applied' }),
      }),
    ])
    const applied = await validateCouponForUser('user-1', 'coupon-1')
    expect(applied.ok && applied.value.alreadyClaimed).toBe(true)

    mocks.selectQueue.push([
      row({
        metadata: JSON.stringify({ claimedBy: 'user-1', appliedAt: FUTURE }),
      }),
    ])
    const appliedAt = await validateCouponForUser('user-1', 'coupon-1')
    expect(appliedAt.ok && appliedAt.value.alreadyClaimed).toBe(true)

    mocks.selectQueue.push([
      row({
        metadata: JSON.stringify({ claimedBy: 'user-2', claimState: 'applied' }),
      }),
    ])
    const otherUser = await validateCouponForUser('user-1', 'coupon-1')
    expect(otherUser.ok && otherUser.value.alreadyClaimed).toBe(false)

    mocks.selectQueue.push([
      row({
        metadata: JSON.stringify({ claimedBy: 'user-1', claimState: 'reserved' }),
      }),
    ])
    const reserved = await validateCouponForUser('user-1', 'coupon-1')
    expect(reserved.ok && reserved.value.alreadyClaimed).toBe(false)
  })

  it('rejects invalid statuses, expiry, limits, targets, and discounts', async () => {
    for (const status of ['depleted', 'revoked', 'expired', 'applied', 'DEPLETED']) {
      mocks.selectQueue.push([row({ status })])
      await expect(validateCouponForUser('user-1', 'coupon-1')).resolves.toEqual({
        ok: false,
        error: 'Coupon is no longer valid',
      })
    }
    mocks.selectQueue.push([row({ status: null })])
    expect((await validateCouponForUser('user-1', 'coupon-1')).ok).toBe(true)

    mocks.selectQueue.push([row({ expiresAt: PAST })])
    await expect(validateCouponForUser('user-1', 'coupon-1')).resolves.toEqual({
      ok: false,
      error: 'Coupon is no longer valid',
    })
    mocks.selectQueue.push([row({ expiresAt: FUTURE })])
    expect((await validateCouponForUser('user-1', 'coupon-1')).ok).toBe(true)

    mocks.selectQueue.push([row({ redemptionLimit: 2, redemptionCount: 2 })])
    await expect(validateCouponForUser('user-1', 'coupon-1')).resolves.toEqual({
      ok: false,
      error: 'Coupon redemption limit reached',
    })

    mocks.selectQueue.push([row({ targetUserId: 'user-2' })])
    await expect(validateCouponForUser('user-1', 'coupon-1')).resolves.toEqual({
      ok: false,
      error: 'Coupon is reserved for another account',
    })
    mocks.selectQueue.push([row({ targetUserId: ' user-1 ' })])
    const targeted = await validateCouponForUser('user-1', 'coupon-1')
    expect(targeted.ok && targeted.value.offer.targetUserId).toBe('user-1')

    for (const discountPercent of [-1, 101, Number.NaN]) {
      mocks.selectQueue.push([row({ discountPercent })])
      await expect(validateCouponForUser('user-1', 'coupon-1')).resolves.toEqual({
        ok: false,
        error: 'Invalid coupon discount',
      })
    }
    mocks.selectQueue.push([
      row({ discountPercent: null, discountPercentage: 25, redemptionLimit: null, redemptionCount: null }),
    ])
    const fallback = await validateCouponForUser('user-1', 'coupon-1')
    expect(fallback.ok).toBe(true)
    if (fallback.ok) {
      expect(fallback.value.offer.discountPercent).toBe(25)
      expect(fallback.value.redemptionLimit).toBe(1)
      expect(fallback.value.redemptionCount).toBe(0)
    }
  })
})

describe('coupon redemption lifecycle', () => {
  it('reserves a slot atomically and records reserved metadata', async () => {
    mocks.updateReturningQueue.push([{ id: 'coupon-1' }])
    mocks.selectQueue.push([row({ metadata: JSON.stringify({ keep: 'yes' }) })])
    await expect(reserveCouponRedemption(' coupon-1 ', 'user-1')).resolves.toBe('reserved')
    expect(mocks.updates).toHaveLength(2)
    const reservation = mocks.updates[0]
    expect(reservation.values).toMatchObject({
      redemptionCount: expect.objectContaining({ op: 'sql' }),
      usedCount: expect.objectContaining({ op: 'sql' }),
      status: expect.objectContaining({ op: 'sql' }),
      updatedAt: NOW.toISOString(),
    })
    const claim = mocks.updates[1]
    expect(JSON.parse(String(claim.values.metadata))).toEqual({
      keep: 'yes',
      claimedBy: 'user-1',
      reservedAt: NOW.toISOString(),
      claimState: 'reserved',
    })
  })

  it('reserves with fallback metadata when the coupon row disappears', async () => {
    mocks.updateReturningQueue.push([{ id: 'coupon-1' }])
    mocks.selectQueue.push([])
    await expect(reserveCouponRedemption('coupon-1', 'user-2')).resolves.toBe('reserved')
    expect(mocks.updates).toHaveLength(2)
    expect(JSON.parse(String(mocks.updates[1].values.metadata))).toEqual({
      claimedBy: 'user-2',
      reservedAt: NOW.toISOString(),
      claimState: 'reserved',
    })
  })

  it('keeps an existing reserved claim by the same user', async () => {
    mocks.updateReturningQueue.push([{ id: 'coupon-1' }])
    mocks.selectQueue.push([
      row({ metadata: JSON.stringify({ claimedBy: 'user-1', claimState: 'reserved' }) }),
    ])
    await expect(reserveCouponRedemption('coupon-1', 'user-1')).resolves.toBe('reserved')
    expect(mocks.updates).toHaveLength(2)
    expect(JSON.parse(String(mocks.updates[1].values.metadata)).claimState).toBe('reserved')
  })

  it('rolls back and reports already-claimed coupons', async () => {
    mocks.updateReturningQueue.push([{ id: 'coupon-1' }])
    mocks.selectQueue.push([
      row({ metadata: JSON.stringify({ claimedBy: 'user-1', claimState: 'applied' }) }),
    ])
    await expect(reserveCouponRedemption('coupon-1', 'user-1')).resolves.toBe('already')
    expect(mocks.updates).toHaveLength(2)
    expect(mocks.updates[1].values).toMatchObject({
      status: 'active',
      updatedAt: NOW.toISOString(),
    })
  })

  it('reports already or unavailable when the conditional update misses', async () => {
    await expect(reserveCouponRedemption('', 'user-1')).resolves.toBe('unavailable')

    mocks.updateReturningQueue.push([])
    mocks.selectQueue.push([])
    await expect(reserveCouponRedemption('coupon-1', 'user-1')).resolves.toBe('unavailable')

    mocks.updateReturningQueue.push([])
    mocks.selectQueue.push([row({ metadata: JSON.stringify({ claimedBy: 'user-1' }) })])
    await expect(reserveCouponRedemption('coupon-1', 'user-1')).resolves.toBe('already')

    mocks.updateReturningQueue.push([])
    mocks.selectQueue.push([row({ metadata: '{bad' })])
    await expect(reserveCouponRedemption('coupon-1', 'user-1')).resolves.toBe('unavailable')
  })

  it('releases and finalizes redemptions with updated metadata', async () => {
    await releaseCouponRedemption('coupon-1')
    expect(mocks.updates).toHaveLength(1)
    expect(mocks.updates[0].values).toMatchObject({
      redemptionCount: expect.objectContaining({ op: 'sql' }),
      usedCount: expect.objectContaining({ op: 'sql' }),
      status: 'active',
      updatedAt: NOW.toISOString(),
    })

    mocks.updates = []
    await finalizeCouponRedemption({
      couponId: 'coupon-1',
      userId: 'user-1',
      subscriptionId: 'sub-1',
      metadata: { source: 'coupon_claim' },
    })
    expect(mocks.updates).toHaveLength(1)
    expect(JSON.parse(String(mocks.updates[0].values.metadata))).toEqual({
      source: 'coupon_claim',
      claimedBy: 'user-1',
      appliedAt: NOW.toISOString(),
      subscriptionId: 'sub-1',
      claimState: 'applied',
    })
  })

  it('consumeCouponForCheckout is idempotent per subscription and skips missing rows', async () => {
    mocks.selectQueue.push([])
    await consumeCouponForCheckout({
      couponId: 'coupon-1',
      userId: 'user-1',
      subscriptionId: 'sub-1',
    })
    expect(mocks.updates).toHaveLength(0)

    mocks.selectQueue.push([
      row({
        metadata: JSON.stringify({ subscriptionId: 'sub-1' }),
      }),
    ])
    await consumeCouponForCheckout({
      couponId: 'coupon-1',
      userId: 'user-1',
      subscriptionId: 'sub-1',
    })
    expect(mocks.updates).toHaveLength(0)
  })

  it('consumeCouponForCheckout finalizes an existing reservation without new reservation', async () => {
    mocks.selectQueue.push([
      row({
        metadata: JSON.stringify({
          claimedBy: 'user-1',
          claimState: 'reserved',
          source: 'checkout',
        }),
      }),
    ])
    await consumeCouponForCheckout({
      couponId: 'coupon-1',
      userId: 'user-1',
      subscriptionId: 'sub-2',
    })
    expect(mocks.updates).toHaveLength(1)
    expect(JSON.parse(String(mocks.updates[0].values.metadata))).toEqual({
      claimedBy: 'user-1',
      claimState: 'applied',
      source: 'checkout',
      appliedAt: NOW.toISOString(),
      subscriptionId: 'sub-2',
    })
  })

  it('consumeCouponForCheckout reserves on behalf of a user and finalizes', async () => {
    mocks.selectQueue.push([row({ metadata: '{}' })])
    mocks.updateReturningQueue.push([{ id: 'coupon-1' }])
    mocks.selectQueue.push([row({ metadata: '{}' })])
    await consumeCouponForCheckout({
      couponId: 'coupon-1',
      userId: 'user-1',
      subscriptionId: 'sub-3',
    })
    // conditional update, reserve metadata update, finalize update
    expect(mocks.updates).toHaveLength(3)
    expect(JSON.parse(String(mocks.updates[2].values.metadata))).toMatchObject({
      claimedBy: 'user-1',
      claimState: 'applied',
      subscriptionId: 'sub-3',
    })
  })

  it('consumeCouponForCheckout stops when reservation is unavailable or already', async () => {
    mocks.selectQueue.push([row({ metadata: '{}' })])
    mocks.updateReturningQueue.push([])
    mocks.selectQueue.push([])
    await consumeCouponForCheckout({
      couponId: 'coupon-1',
      userId: 'user-1',
      subscriptionId: 'sub-4',
    })
    expect(mocks.updates).toHaveLength(1)

    mocks.updates = []
    mocks.selectQueue.push([row({ metadata: '{}' })])
    mocks.updateReturningQueue.push([])
    mocks.selectQueue.push([row({ metadata: JSON.stringify({ claimedBy: 'user-1' }) })])
    await consumeCouponForCheckout({
      couponId: 'coupon-1',
      userId: 'user-1',
      subscriptionId: 'sub-5',
    })
    expect(mocks.updates).toHaveLength(1)
  })
})

describe('listMyCoupons', () => {
  it('returns an empty list without a session', async () => {
    mocks.getSession.mockResolvedValue(null)
    await expect(call(listMyCoupons)).resolves.toEqual([])
    expect(mocks.select).not.toHaveBeenCalled()
  })

  it('filters inactive, expired, depleted, and maps offer metadata', async () => {
    mocks.selectQueue.push([
      row({ id: 'active-1', metadata: JSON.stringify({ planId: 'pro_year' }) }),
      row({ id: 'inactive', status: 'revoked' }),
      row({ id: 'expired', expiresAt: PAST }),
      row({ id: 'future', expiresAt: FUTURE, discountPercent: null, discountPercentage: 30 }),
      row({ id: 'depleted', redemptionLimit: 1, redemptionCount: 1 }),
      row({
        id: 'unlimited',
        redemptionLimit: 0,
        redemptionCount: 9,
        title: null,
        createdAt: null,
        expiresAt: null,
        metadata: JSON.stringify({ gift: { planId: 'lifetime_x' } }),
      }),
      row({
        id: 'null-fields',
        status: null,
        redemptionLimit: null,
        redemptionCount: null,
        metadata: '{}',
      }),
    ])
    const result = (await call(listMyCoupons)) as Array<Record<string, unknown>>
    expect(result).toEqual([
      {
        couponId: 'active-1',
        title: 'Pro Pass',
        discountPercent: 100,
        planId: 'PRO_YEAR',
        months: 12,
        isLifetime: false,
        createdAt: '2026-01-01T00:00:00.000Z',
        expiresAt: null,
      },
      {
        couponId: 'future',
        title: 'Pro Pass',
        discountPercent: 30,
        planId: 'PRO_MONTH',
        months: 1,
        isLifetime: false,
        createdAt: '2026-01-01T00:00:00.000Z',
        expiresAt: FUTURE,
      },
      {
        couponId: 'unlimited',
        title: null,
        discountPercent: 100,
        planId: 'LIFETIME_X',
        months: 1,
        isLifetime: true,
        createdAt: null,
        expiresAt: null,
      },
      {
        couponId: 'null-fields',
        title: 'Pro Pass',
        discountPercent: 100,
        planId: 'PRO_MONTH',
        months: 1,
        isLifetime: false,
        createdAt: '2026-01-01T00:00:00.000Z',
        expiresAt: null,
      },
    ])
    expect(mocks.getSession).toHaveBeenCalledWith({ headers: { cookie: 'session=abc' } })
  })

  it('swallows query errors and uses fallback metadata values', async () => {
    mocks.selectError = new Error('db down')
    await expect(call(listMyCoupons)).resolves.toEqual([])

    mocks.selectError = null
    mocks.selectQueue.push([row({ discountPercent: null, discountPercentage: null, metadata: '{bad' })])
    const result = (await call(listMyCoupons)) as Array<Record<string, unknown>>
    expect(result[0]).toMatchObject({ discountPercent: 0, months: 1, planId: 'PRO_MONTH' })
  })
})

describe('coupon server functions and claims', () => {
  it('inspectCoupon requires authentication and propagates validation errors', async () => {
    mocks.getSession.mockResolvedValue(null)
    await expect(call(inspectCoupon, { couponId: 'coupon-1' })).resolves.toEqual({
      ok: false,
      error: 'Authentication required',
    })

    mocks.getSession.mockResolvedValue({ user: { id: 'user-1' } })
    await expect(call(inspectCoupon, { couponId: 'missing' })).resolves.toEqual({
      ok: false,
      error: 'Coupon not found',
    })
    mocks.selectQueue.push([row({ status: 'revoked' })])
    await expect(call(inspectCoupon, { couponId: 'coupon-1' })).resolves.toEqual({
      ok: false,
      error: 'Coupon is no longer valid',
    })
  })

  it('inspectCoupon returns full or discounted offers with payment requirements', async () => {
    mocks.selectQueue.push([row({ metadata: JSON.stringify({ planId: 'PRO_MONTH' }) })])
    await expect(call(inspectCoupon, { couponId: 'coupon-1' })).resolves.toEqual({
      ok: true,
      couponId: 'coupon-1',
      discountPercent: 100,
      planId: 'PRO_MONTH',
      months: 1,
      isLifetime: false,
      targetUserId: null,
      alreadyClaimed: false,
      requiresPayment: false,
    })

    mocks.selectQueue.push([row({ discountPercent: 50 })])
    await expect(call(inspectCoupon, { couponId: 'coupon-1' })).resolves.toMatchObject({
      ok: true,
      discountPercent: 50,
      requiresPayment: true,
    })

    mocks.getSession.mockResolvedValue({ user: { id: 'user-1' } })
    await expect(call(inspectCoupon, 'not-an-object')).resolves.toEqual({
      ok: false,
      error: 'No pass code specified.',
    })
    await expect(call(inspectCoupon, { couponId: null })).resolves.toEqual({
      ok: false,
      error: 'No pass code specified.',
    })
  })

  it('claimCoupon requires authentication and delegates to the claim service', async () => {
    mocks.getSession.mockResolvedValue(null)
    await expect(call(claimCoupon, { couponId: 'coupon-1' })).resolves.toEqual({
      ok: false,
      error: 'Authentication required',
    })

    mocks.getSession.mockResolvedValue({ user: { id: 'user-1' } })
    mocks.selectQueue.push([row({ status: 'revoked' })])
    await expect(call(claimCoupon, { couponId: 'coupon-1' })).resolves.toEqual({
      ok: false,
      error: 'Coupon is no longer valid',
    })

    mocks.selectQueue.push([row({ discountPercent: 25 })])
    await expect(call(claimCoupon, null)).resolves.toEqual({
      ok: false,
      error: 'No pass code specified.',
    })
    await expect(call(claimCoupon, { couponId: undefined })).resolves.toEqual({
      ok: false,
      error: 'No pass code specified.',
    })
  })

  it('claimCouponForUser handles validation failure, claimed, and payment-required offers', async () => {
    mocks.selectQueue.push([])
    await expect(claimCouponForUser('user-1', 'missing')).resolves.toEqual({
      ok: false,
      error: 'Coupon not found',
    })

    mocks.selectQueue.push([
      row({
        discountPercent: 100,
        metadata: JSON.stringify({
          claimedBy: 'user-1',
          claimState: 'applied',
          currentPeriodEnd: FUTURE,
        }),
      }),
    ])
    await expect(claimCouponForUser('user-1', 'coupon-1')).resolves.toEqual({
      ok: true,
      couponId: 'coupon-1',
      discountPercent: 100,
      planId: 'PRO_MONTH',
      months: 1,
      isLifetime: false,
      targetUserId: null,
      alreadyClaimed: true,
      requiresPayment: false,
      currentPeriodEnd: FUTURE,
    })

    mocks.selectQueue.push([
      row({
        discountPercent: 100,
        metadata: JSON.stringify({ claimedBy: 'user-1', claimState: 'applied' }),
      }),
    ])
    const withoutPeriod = await claimCouponForUser('user-1', 'coupon-1')
    expect(withoutPeriod).toMatchObject({ ok: true, alreadyClaimed: true })
    expect((withoutPeriod as { currentPeriodEnd?: string }).currentPeriodEnd).toBeUndefined()

    mocks.selectQueue.push([row({ discountPercent: 40 })])
    await expect(claimCouponForUser('user-1', 'coupon-1')).resolves.toMatchObject({
      ok: true,
      alreadyClaimed: false,
      requiresPayment: true,
    })
  })

  it('claimCouponForUser activates full passes and surfaces failures', async () => {
    mocks.selectQueue.push([row({ metadata: JSON.stringify({ source: 'claim' }) })])
    mocks.updateReturningQueue.push([{ id: 'coupon-1' }])
    mocks.selectQueue.push([row({ metadata: JSON.stringify({ source: 'claim' }) })])
    mocks.activatePaidSubscription.mockResolvedValue({
      ok: true,
      subscriptionId: 'sub-1',
      targetUserId: 'user-1',
      currentPeriodEnd: FUTURE,
      isGift: false,
    })
    await expect(claimCouponForUser('user-1', 'coupon-1')).resolves.toEqual({
      ok: true,
      couponId: 'coupon-1',
      discountPercent: 100,
      planId: 'PRO_MONTH',
      months: 1,
      isLifetime: false,
      targetUserId: null,
      alreadyClaimed: false,
      requiresPayment: false,
      subscriptionId: 'sub-1',
      currentPeriodEnd: FUTURE,
    })
    expect(mocks.activatePaidSubscription).toHaveBeenCalledWith(
      expect.objectContaining({
        payerUserId: 'user-1',
        amountUsd: 0,
        provider: 'manual',
        metadata: { couponCode: 'coupon-1', source: 'coupon_claim' },
      }),
    )
    const applied = mocks.updates.at(-1)!
    expect(JSON.parse(String(applied.values.metadata))).toMatchObject({
      claimedBy: 'user-1',
      claimState: 'applied',
      subscriptionId: 'sub-1',
    })
  })

  it('claimCouponForUser returns already when the reservation race is lost', async () => {
    mocks.selectQueue.push([
      row({ metadata: JSON.stringify({ currentPeriodEnd: FUTURE }) }),
    ])
    mocks.updateReturningQueue.push([])
    mocks.selectQueue.push([row({ metadata: JSON.stringify({ claimedBy: 'user-1' }) })])
    await expect(claimCouponForUser('user-1', 'coupon-1')).resolves.toMatchObject({
      ok: true,
      alreadyClaimed: true,
      requiresPayment: false,
      currentPeriodEnd: FUTURE,
    })
  })

  it('claimCouponForUser returns already without a period end when metadata lacks one', async () => {
    mocks.selectQueue.push([row({ metadata: JSON.stringify({ claimedBy: 'user-1' }) })])
    mocks.updateReturningQueue.push([])
    mocks.selectQueue.push([row({ metadata: JSON.stringify({ claimedBy: 'user-1' }) })])
    const result = await claimCouponForUser('user-1', 'coupon-1')
    expect(result).toMatchObject({
      ok: true,
      alreadyClaimed: true,
      requiresPayment: false,
    })
    expect((result as { currentPeriodEnd?: string }).currentPeriodEnd).toBeUndefined()
  })

  it('claimCouponForUser reports unavailable and failed activations', async () => {
    mocks.selectQueue.push([row({})])
    mocks.updateReturningQueue.push([])
    mocks.selectQueue.push([])
    await expect(claimCouponForUser('user-1', 'coupon-1')).resolves.toEqual({
      ok: false,
      error: 'Coupon is no longer valid',
    })

    mocks.updates = []
    mocks.selectQueue.push([row({})])
    mocks.updateReturningQueue.push([{ id: 'coupon-1' }])
    mocks.selectQueue.push([row({})])
    mocks.activatePaidSubscription.mockResolvedValue({
      ok: false,
      reason: 'credit_too_small',
    })
    mocks.failUpdateCall = 4
    await expect(claimCouponForUser('user-1', 'coupon-1')).resolves.toEqual({
      ok: false,
      error: 'This pass could not be applied to your account.',
    })
    // release updates status back to active
    expect(mocks.updates.at(-1)?.values).toMatchObject({ status: 'active' })

    mocks.failUpdateCall = 7
    mocks.selectQueue.push([row({})])
    mocks.updateReturningQueue.push([{ id: 'coupon-1' }])
    mocks.selectQueue.push([row({})])
    mocks.activatePaidSubscription.mockResolvedValue({
      ok: true,
      subscriptionId: 'sub-2',
      targetUserId: 'user-1',
      currentPeriodEnd: FUTURE,
      isGift: false,
    })
    await expect(claimCouponForUser('user-1', 'coupon-1')).resolves.toMatchObject({
      ok: true,
      subscriptionId: 'sub-2',
    })
  })
})
