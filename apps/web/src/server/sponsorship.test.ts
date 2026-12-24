import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => {
  const schema = {
    sponsorships: {
      id: { col: 'sponsorships.id' },
      userId: { col: 'sponsorships.userId' },
      status: { col: 'sponsorships.status' },
      isPublic: { col: 'sponsorships.isPublic' },
      createdAt: { col: 'sponsorships.createdAt' },
      sponsorName: { col: 'sponsorships.sponsorName' },
      sponsorUrl: { col: 'sponsorships.sponsorUrl' },
      sponsorMessage: { col: 'sponsorships.sponsorMessage' },
      amount: { col: 'sponsorships.amount' },
      currency: { col: 'sponsorships.currency' },
      provider: { col: 'sponsorships.provider' },
      tier: { col: 'sponsorships.tier' },
      txHash: { col: 'sponsorships.txHash' },
      isAnonymous: { col: 'sponsorships.isAnonymous' },
    },
    userBadges: {
      id: { col: 'userBadges.id' },
      userId: { col: 'userBadges.userId' },
      badgeId: { col: 'userBadges.badgeId' },
      awardedAt: { col: 'userBadges.awardedAt' },
      isPublic: { col: 'userBadges.isPublic' },
      sponsorshipId: { col: 'userBadges.sponsorshipId' },
    },
  }
  const badgeDefinitions = {
    sponsor_supporter: {
      id: 'sponsor_supporter',
      tier: 'supporter',
      name: 'Kylrix Supporter',
      description: 'Community support.',
      minAmountUsd: 5,
      icon: 'heart',
      color: '#EC4899',
    },
    sponsor_patron: {
      id: 'sponsor_patron',
      tier: 'patron',
      name: 'Sovereign Patron',
      description: 'Ongoing support.',
      minAmountUsd: 25,
      icon: 'sparkles',
      color: '#6366F1',
    },
  }
  return {
    schema,
    badgeDefinitions,
    ulid: vi.fn(() => 'ulid-1'),
    getSession: vi.fn(),
    getRequestHeaders: vi.fn(() => ({ cookie: 'session=abc' })),
    resolveCryptoBillingAdapter: vi.fn(),
    registerPendingCheckout: vi.fn(),
    resolveBillingNotifyUrl: vi.fn(() => 'https://notify.example/pay?existing=1'),
    resolveBillingSuccessUrl: vi.fn(() => 'https://success.example/sponsor?existing=1'),
    resolveBadgeForAmount: vi.fn(),
    eq: vi.fn((left: unknown, right: unknown) => ({ op: 'eq', left, right })),
    and: vi.fn((...conditions: unknown[]) => ({ op: 'and', conditions })),
    desc: vi.fn((column: unknown) => ({ op: 'desc', column })),
    selectQueue: [] as unknown[],
    selectCalls: [] as unknown[],
    limitCalls: [] as number[],
    updateCalls: [] as Array<{ table: unknown; values: Record<string, unknown>; condition: unknown }>,
    insertCalls: [] as Array<{ table: unknown; values: Record<string, unknown> }>,
    select: vi.fn(),
    update: vi.fn(),
    insert: vi.fn(),
  }
})

vi.mock('@kylrix/protocol', () => ({ ulid: mocks.ulid }))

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
          handler({
            data: validate(options && typeof options === 'object' && 'data' in options ? options.data : options),
          })
      },
    }
    return builder
  },
}))

vi.mock('@tanstack/react-start/server', () => ({
  getRequestHeaders: mocks.getRequestHeaders,
}))

vi.mock('drizzle-orm', () => ({
  and: mocks.and,
  desc: mocks.desc,
  eq: mocks.eq,
}))

vi.mock('./auth', () => ({
  auth: { api: { getSession: mocks.getSession } },
}))

vi.mock('./db/client', () => ({
  db: {
    select: mocks.select,
    update: mocks.update,
    insert: mocks.insert,
  },
  schema: mocks.schema,
}))

vi.mock('./billing/providers', () => ({
  resolveCryptoBillingAdapter: mocks.resolveCryptoBillingAdapter,
}))

vi.mock('./billing/pending', () => ({
  registerPendingCheckout: mocks.registerPendingCheckout,
}))

vi.mock('./billing/urls', () => ({
  resolveBillingNotifyUrl: mocks.resolveBillingNotifyUrl,
  resolveBillingSuccessUrl: mocks.resolveBillingSuccessUrl,
}))

vi.mock('../lib/sponsorship-badges', () => ({
  SPONSOR_BADGE_DEFINITIONS: mocks.badgeDefinitions,
  resolveBadgeForAmount: mocks.resolveBadgeForAmount,
}))

import {
  awardBadgeToUser,
  createSponsorshipCheckout,
  getSponsorPageData,
  getUserBadges,
  listPublicSponsors,
  recordCompletedSponsorship,
} from './sponsorship'

const call = (fn: unknown, input?: unknown) =>
  Promise.resolve().then(() =>
    input === undefined
      ? (fn as () => unknown)()
      : (fn as (options: { data: unknown }) => unknown)({ data: input }),
  )

const castServer = (fn: unknown) => fn as (options?: { data?: unknown }) => Promise<unknown>

const sponsorRow = (overrides: Record<string, unknown> = {}) => ({
  id: 'sp-1',
  userId: 'u-1',
  sponsorName: '  Bob  ',
  sponsorUrl: 'example.com/path',
  sponsorMessage: '  Hello  ',
  amount: '25.5',
  currency: 'EUR',
  provider: 'card',
  tier: 'patron',
  status: 'completed',
  txHash: '0xabc',
  isPublic: 1,
  isAnonymous: 0,
  createdAt: '2026-01-01T00:00:00.000Z',
  ...overrides,
})

const badgeRow = (overrides: Record<string, unknown> = {}) => ({
  id: 'badge-1',
  badgeId: 'sponsor_patron',
  tier: 'patron',
  name: 'Sovereign Patron',
  description: 'Ongoing support.',
  icon: 'sparkles',
  awardedAt: '2026-01-01T00:00:00.000Z',
  sponsorshipId: 'sp-1',
  ...overrides,
})

const checkoutInput = (overrides: Record<string, unknown> = {}) => ({
  amountUsd: 25,
  tier: 'patron',
  sponsorName: '  Alice  ',
  sponsorUrl: 'https://alice.example',
  sponsorMessage: '  Great work  ',
  isPublic: true,
  isAnonymous: false,
  method: 'crypto',
  ...overrides,
})

beforeEach(() => {
  vi.clearAllMocks()
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-06-01T12:00:00.000Z'))
  mocks.selectQueue = []
  mocks.selectCalls = []
  mocks.limitCalls = []
  mocks.updateCalls = []
  mocks.insertCalls = []
  mocks.getSession.mockResolvedValue(null)
  mocks.resolveBadgeForAmount.mockReset()
  mocks.resolveBadgeForAmount.mockImplementation((amount: number) => {
    if (amount >= 25) return mocks.badgeDefinitions.sponsor_patron
    if (amount >= 5) return mocks.badgeDefinitions.sponsor_supporter
    return null
  })
  mocks.resolveCryptoBillingAdapter.mockReset()
  mocks.resolveCryptoBillingAdapter.mockReturnValue({
    id: 'crypto-provider',
    createCheckoutSession: vi.fn(async () => ({
      id: 'checkout-1',
      url: 'https://checkout.example/pay',
    })),
  })
  mocks.registerPendingCheckout.mockReset()
  mocks.registerPendingCheckout.mockResolvedValue(undefined)

  mocks.select.mockImplementation(() => {
    const next = mocks.selectQueue.shift() ?? []
    if (next instanceof Error) throw next
    mocks.selectCalls.push(next)
    const chain: Record<string, unknown> = {}
    chain.from = vi.fn(() => chain)
    chain.where = vi.fn(() => chain)
    chain.orderBy = vi.fn(() => chain)
    chain.limit = vi.fn(async (limit: number) => {
      mocks.limitCalls.push(limit)
      return next
    })
    return chain
  })

  mocks.update.mockImplementation((table: unknown) => ({
    set: vi.fn((values: Record<string, unknown>) => ({
      where: vi.fn(async (condition: unknown) => {
        mocks.updateCalls.push({ table, values, condition })
      }),
    })),
  }))

  mocks.insert.mockImplementation((table: unknown) => ({
    values: vi.fn(async (values: Record<string, unknown>) => {
      mocks.insertCalls.push({ table, values })
    }),
  }))

  vi.spyOn(console, 'warn').mockImplementation(() => undefined)
  vi.spyOn(console, 'error').mockImplementation(() => undefined)
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('listPublicSponsors', () => {
  it('maps public rows and sanitizes text and urls', async () => {
    mocks.selectQueue = [
      [
        sponsorRow(),
        sponsorRow({
          id: 'sp-2',
          sponsorName: null,
          sponsorUrl: null,
          sponsorMessage: undefined,
          amount: 'bad',
          currency: null,
          provider: null,
          status: null,
          isPublic: 0,
          isAnonymous: 0,
          createdAt: null,
          txHash: null,
        }),
        sponsorRow({ sponsorUrl: 'javascript:alert(1)' }),
        sponsorRow({ sponsorUrl: '//evil.example' }),
        sponsorRow({ sponsorUrl: 'https://Example.com/a b' }),
        sponsorRow({ sponsorUrl: '   ' }),
        sponsorRow({ sponsorUrl: 'http://[' }),
        sponsorRow({ sponsorUrl: 123 }),
      ],
    ]

    const rows = await listPublicSponsors()
    expect(mocks.limitCalls).toEqual([60])
    expect(mocks.and).toHaveBeenCalledWith(
      { op: 'eq', left: mocks.schema.sponsorships.status, right: 'completed' },
      { op: 'eq', left: mocks.schema.sponsorships.isPublic, right: 1 },
    )
    expect(mocks.desc).toHaveBeenCalledWith(mocks.schema.sponsorships.createdAt)
    expect(rows).toHaveLength(8)
    expect(rows[0]).toEqual({
      id: 'sp-1',
      userId: 'u-1',
      sponsorName: 'Bob',
      sponsorUrl: 'https://example.com/path',
      sponsorMessage: 'Hello',
      amount: 25.5,
      currency: 'EUR',
      provider: 'card',
      tier: 'patron',
      status: 'completed',
      txHash: '0xabc',
      isPublic: true,
      isAnonymous: false,
      createdAt: '2026-01-01T00:00:00.000Z',
    })
    expect(rows[1]).toMatchObject({
      sponsorName: null,
      sponsorUrl: null,
      sponsorMessage: null,
      amount: 0,
      currency: 'USD',
      provider: 'crypto',
      status: 'completed',
      isPublic: false,
      isAnonymous: false,
      createdAt: '',
    })
    expect(rows[2]?.sponsorUrl).toBeNull()
    expect(rows[3]?.sponsorUrl).toBeNull()
    expect(rows[4]?.sponsorUrl).toBe('https://example.com/a%20b')
    expect(rows[5]?.sponsorUrl).toBeNull()
    expect(rows[6]?.sponsorUrl).toBeNull()
    expect(rows[7]?.sponsorUrl).toBeNull()
  })

  it('returns an empty list on failure', async () => {
    mocks.selectQueue = [new Error('db down')]
    await expect(listPublicSponsors(5)).resolves.toEqual([])
    expect(console.warn).toHaveBeenCalledWith(
      '[Sponsorship] Failed to list public sponsors',
      expect.any(Error),
    )
  })
})

describe('getUserBadges', () => {
  it('returns empty for missing users and maps badge rows', async () => {
    await expect(getUserBadges('')).resolves.toEqual([])
    expect(mocks.select).not.toHaveBeenCalled()

    mocks.selectQueue = [
      [
        badgeRow(),
        badgeRow({
          id: 'badge-2',
          tier: null,
          description: null,
          icon: null,
          awardedAt: null,
          sponsorshipId: null,
        }),
      ],
    ]
    await expect(getUserBadges('u-1')).resolves.toEqual([
      badgeRow(),
      badgeRow({
        id: 'badge-2',
        tier: null,
        description: null,
        icon: null,
        awardedAt: null,
        sponsorshipId: null,
      }),
    ])
    expect(mocks.limitCalls).toEqual([20])
  })

  it('returns empty on failure', async () => {
    mocks.selectQueue = [new Error('badge fail')]
    await expect(getUserBadges('u-1')).resolves.toEqual([])
    expect(console.warn).toHaveBeenCalledWith(
      '[Sponsorship] Failed to load user badges',
      expect.any(Error),
    )
  })
})

describe('awardBadgeToUser', () => {
  it('updates existing badges and preserves sponsorship ids', async () => {
    mocks.selectQueue = [[{ id: 'existing-1', sponsorshipId: 'old-sponsor' }]]
    await awardBadgeToUser({
      userId: 'u-1',
      tier: 'patron',
      amountUsd: 25,
      sponsorshipId: '',
    })
    expect(mocks.updateCalls[0]).toEqual({
      table: mocks.schema.userBadges,
      values: {
        awardedAt: '2026-06-01T12:00:00.000Z',
        sponsorshipId: 'old-sponsor',
        isPublic: 1,
      },
      condition: { op: 'eq', left: mocks.schema.userBadges.id, right: 'existing-1' },
    })

    mocks.updateCalls = []
    mocks.selectQueue = [[{ id: 'existing-2', sponsorshipId: 'old' }]]
    await awardBadgeToUser({
      userId: 'u-1',
      tier: 'other',
      amountUsd: 1,
      sponsorshipId: 'new-sponsor',
    })
    expect(mocks.updateCalls[0]?.values.sponsorshipId).toBe('new-sponsor')
  })

  it('inserts new badges using tier fallback and default definitions', async () => {
    mocks.selectQueue = [[]]
    await awardBadgeToUser({
      userId: 'u-1',
      tier: 'patron',
      amountUsd: 1,
      sponsorshipId: 'sp-1',
    })
    expect(mocks.insertCalls[0]).toEqual({
      table: mocks.schema.userBadges,
      values: {
        id: 'ulid-1',
        userId: 'u-1',
        badgeId: 'sponsor_patron',
        badgeType: 'sponsor',
        tier: 'patron',
        name: 'Sovereign Patron',
        description: 'Ongoing support.',
        icon: 'sparkles',
        isPublic: 1,
        awardedAt: '2026-06-01T12:00:00.000Z',
        sponsorshipId: 'sp-1',
        metadata: JSON.stringify({ amountUsd: 1, accent: '#6366F1' }),
      },
    })

    mocks.insertCalls = []
    mocks.selectQueue = [[]]
    await awardBadgeToUser({
      userId: 'u-2',
      tier: 'unknown',
      amountUsd: 0,
      sponsorshipId: 'sp-2',
    })
    expect(mocks.insertCalls[0]?.values.badgeId).toBe('sponsor_supporter')
    expect(mocks.insertCalls[0]?.values.tier).toBe('supporter')

    mocks.insertCalls = []
    mocks.selectQueue = [[]]
    await awardBadgeToUser({
      userId: 'u-3',
      tier: 'patron',
      amountUsd: 25,
      sponsorshipId: 'sp-3',
    })
    expect(mocks.insertCalls[0]?.values.badgeId).toBe('sponsor_patron')
  })

  it('logs and swallows failures', async () => {
    mocks.selectQueue = [new Error('insert fail')]
    await expect(
      awardBadgeToUser({
        userId: 'u-1',
        tier: 'supporter',
        amountUsd: 5,
        sponsorshipId: 'sp-1',
      }),
    ).resolves.toBeUndefined()
    expect(console.error).toHaveBeenCalledWith(
      '[Sponsorship] Failed to award badge',
      expect.any(Error),
    )
  })
})

describe('recordCompletedSponsorship', () => {
  it('records anonymous and identified sponsorships with metadata and badges', async () => {
    const anonymous = await recordCompletedSponsorship({
      userId: null,
      sponsorName: '   ',
      sponsorUrl: '  ',
      sponsorEmail: null,
      sponsorMessage: ' hi ',
      amount: 25,
      provider: 'crypto',
      tier: '',
      txHash: '0x1',
      isPublic: false,
      isAnonymous: true,
    })
    expect(anonymous).toMatchObject({
      userId: null,
      sponsorName: null,
      sponsorUrl: null,
      sponsorMessage: 'hi',
      amount: 25,
      tier: 'patron',
      isPublic: false,
      isAnonymous: true,
      createdAt: '2026-06-01T12:00:00.000Z',
    })
    expect(mocks.insertCalls[0]).toEqual({
      table: mocks.schema.sponsorships,
      values: {
        id: 'ulid-1',
        userId: null,
        sponsorName: 'Anonymous Supporter',
        sponsorUrl: null,
        sponsorEmail: null,
        sponsorMessage: 'hi',
        amount: '25',
        currency: 'USD',
        provider: 'crypto',
        tier: 'patron',
        status: 'completed',
        txHash: '0x1',
        isPublic: 0,
        isAnonymous: 1,
        badgeAward: 0,
        metadata: null,
        createdAt: '2026-06-01T12:00:00.000Z',
      },
    })

    mocks.insertCalls = []
    mocks.selectQueue = [[]]
    const identified = await recordCompletedSponsorship({
      userId: 'u-1',
      sponsorName: null,
      sponsorUrl: 'alice.example',
      sponsorEmail: 'alice@example.com',
      sponsorMessage: null,
      amount: 2,
      provider: 'crypto',
      tier: 'builder',
      txHash: '0x2',
      isPublic: true,
      isAnonymous: false,
      metadata: { source: 'test' },
    })
    expect(identified).toMatchObject({
      userId: 'u-1',
      sponsorName: null,
      sponsorUrl: 'https://alice.example/',
      sponsorMessage: null,
      amount: 2,
      tier: 'builder',
      isPublic: true,
      isAnonymous: false,
    })
    expect(mocks.insertCalls[0]?.values).toMatchObject({
      sponsorName: null,
      sponsorEmail: 'alice@example.com',
      isPublic: 1,
      isAnonymous: 0,
      badgeAward: 1,
      metadata: JSON.stringify({ source: 'test' }),
      tier: 'builder',
    })
    expect(mocks.insertCalls.some((call) => call.table === mocks.schema.userBadges)).toBe(true)
  })

  it('falls back to supporter when no badge definition matches an empty tier', async () => {
    await recordCompletedSponsorship({
      userId: null,
      sponsorName: 'Bob',
      sponsorUrl: null,
      sponsorEmail: null,
      sponsorMessage: null,
      amount: 0,
      provider: 'crypto',
      tier: '',
      txHash: '0x3',
      isPublic: true,
      isAnonymous: false,
    })
    expect(mocks.insertCalls[0]?.values.tier).toBe('supporter')
  })
})

describe('getSponsorPageData', () => {
  it('returns public data without a session', async () => {
    mocks.selectQueue = [[sponsorRow()]]
    const result = await call(getSponsorPageData)
    expect(result).toEqual({
      sponsors: [expect.objectContaining({ id: 'sp-1' })],
      badges: [],
      viewerName: null,
      signedIn: false,
    })
    expect(mocks.getSession).toHaveBeenCalledWith({ headers: { cookie: 'session=abc' } })
    expect(mocks.select).toHaveBeenCalledTimes(1)
  })

  it('returns viewer badges and handles missing user names', async () => {
    mocks.getSession.mockResolvedValue({
      user: { id: 'u-1', name: undefined, email: 'viewer@example.com' },
    })
    mocks.selectQueue = [[], [badgeRow()]]
    const result = await getSponsorPageData()
    expect(result).toEqual({
      sponsors: [],
      badges: [badgeRow()],
      viewerName: null,
      signedIn: true,
    })

    mocks.getSession.mockResolvedValue({
      user: { id: 'u-2', name: 'Viewer', email: 'viewer@example.com' },
    })
    mocks.selectQueue = [[], []]
    const named = await getSponsorPageData()
    expect(named.viewerName).toBe('Viewer')
  })
})

describe('createSponsorshipCheckout', () => {
  it('validates malformed, small, large, and card inputs', async () => {
    const fn = castServer(createSponsorshipCheckout)
    await expect(fn()).resolves.toEqual({
      ok: false,
      error: 'Minimum sponsorship amount is $1.00 USD.',
    })
    await expect(fn({ data: 'not-an-object' })).resolves.toEqual({
      ok: false,
      error: 'Minimum sponsorship amount is $1.00 USD.',
    })
    await expect(fn({ data: { amountUsd: '0.5' } })).resolves.toEqual({
      ok: false,
      error: 'Minimum sponsorship amount is $1.00 USD.',
    })
    await expect(
      fn({ data: { amountUsd: 100001, method: 'CARD' } }),
    ).resolves.toEqual({
      ok: false,
      error: 'That amount is larger than we can process here.',
    })
    await expect(
      fn({ data: { amountUsd: 10, method: ' CARD ' } }),
    ).resolves.toEqual({
      ok: false,
      error: 'Crypto is the only supported payment method for sponsorships.',
    })
  })

  it('rejects missing and stub crypto adapters', async () => {
    const fn = castServer(createSponsorshipCheckout)
    mocks.resolveCryptoBillingAdapter.mockImplementationOnce(() => {
      throw new Error('not configured')
    })
    await expect(fn({ data: checkoutInput() })).resolves.toEqual({
      ok: false,
      error: 'Sponsorship checkout is not configured on this deployment.',
    })

    mocks.resolveCryptoBillingAdapter.mockReturnValueOnce({ id: 'stub' })
    await expect(fn({ data: checkoutInput() })).resolves.toEqual({
      ok: false,
      error: 'Sponsorship checkout is not configured on this deployment.',
    })
  })

  it('creates a guest checkout with defaults and pending registration', async () => {
    const fn = castServer(createSponsorshipCheckout)
    const adapter = {
      id: 'crypto-provider',
      createCheckoutSession: vi.fn(async (..._args: any[]) => ({
        id: 'checkout-guest',
        url: 'https://checkout.example/guest',
      })),
    }
    mocks.resolveCryptoBillingAdapter.mockReturnValueOnce(adapter)
    await expect(
      fn({
        data: {
          amountUsd: '2',
          method: undefined,
          sponsorName: null,
          sponsorUrl: null,
          sponsorMessage: null,
          isPublic: false,
          isAnonymous: true,
        },
      }),
    ).resolves.toEqual({ ok: true, url: 'https://checkout.example/guest' })

    expect(mocks.resolveBadgeForAmount).toHaveBeenCalledWith(2)
    expect(mocks.getSession).toHaveBeenCalledWith({ headers: { cookie: 'session=abc' } })
    expect(adapter.createCheckoutSession).toHaveBeenCalledWith({
      planId: 'SPONSOR_SUPPORTER',
      userId: 'guest_sponsor',
      countryCode: 'US',
      months: 1,
      email: undefined,
      amountUsd: 2,
      notifyUrl: expect.stringContaining('order_id=guest_sponsor'),
      redirectUrl: expect.stringContaining('order_id=guest_sponsor'),
      options: {
        couponId: JSON.stringify({
          isSponsorship: true,
          tier: 'supporter',
          isPublic: false,
          isAnonymous: true,
          sponsorUrl: null,
          sponsorEmail: null,
        }),
      },
    })
    const checkoutOptions = adapter.createCheckoutSession.mock.calls[0][0]
    const notify = new URL(checkoutOptions.notifyUrl)
    expect(notify.origin + notify.pathname).toBe('https://notify.example/pay')
    expect(notify.searchParams.get('existing')).toBe('1')
    expect(notify.searchParams.get('order_id')).toBe('guest_sponsor')
    expect(notify.searchParams.get('plan_id')).toBe('SPONSOR_SUPPORTER')
    expect(notify.searchParams.get('is_sponsorship')).toBe('1')
    expect(notify.searchParams.get('tier')).toBe('supporter')
    const redirect = new URL(checkoutOptions.redirectUrl)
    expect(redirect.origin + redirect.pathname).toBe('https://success.example/sponsor')
    expect(redirect.searchParams.get('existing')).toBe('1')
    expect(redirect.searchParams.get('order_id')).toBe('guest_sponsor')
    expect(redirect.searchParams.get('sponsor')).toBe('1')
    expect(mocks.registerPendingCheckout).toHaveBeenCalledWith({
      paymentId: 'checkout-guest',
      providerAdapterId: 'crypto-provider',
      payerUserId: 'guest_sponsor',
      planId: 'SPONSOR_SUPPORTER',
      months: 1,
      countryCode: 'US',
      expectedAmountUsd: 2,
      giftRecipientId: null,
      giftRecipientName: 'Anonymous',
      giftMessage: null,
      couponId: JSON.stringify({
        isSponsorship: true,
        tier: 'supporter',
        isPublic: false,
        isAnonymous: true,
        sponsorUrl: null,
        sponsorEmail: null,
      }),
    })
  })

  it('uses the signed-in identity, sponsor name, and missing-name fallbacks', async () => {
    const fn = castServer(createSponsorshipCheckout)
    mocks.getSession.mockResolvedValueOnce({
      user: { id: 'u-1', name: 'Signed In', email: 'sign@example.com' },
    })
    const adapter = {
      id: 'crypto-provider',
      createCheckoutSession: vi.fn(async () => ({
        id: 'checkout-user',
        url: 'https://checkout.example/user',
      })),
    }
    mocks.resolveCryptoBillingAdapter.mockReturnValueOnce(adapter)
    await expect(
      fn({ data: checkoutInput({ sponsorName: '  ', sponsorMessage: '  ', isPublic: false }) }),
    ).resolves.toEqual({ ok: true, url: 'https://checkout.example/user' })
    expect(adapter.createCheckoutSession).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 'u-1', planId: 'SPONSOR_PATRON', email: 'sign@example.com' }),
    )
    expect(mocks.registerPendingCheckout).toHaveBeenCalledWith(
      expect.objectContaining({
        payerUserId: 'u-1',
        giftRecipientName: 'Signed In',
        giftMessage: null,
        couponId: JSON.stringify({
          isSponsorship: true,
          tier: 'patron',
          isPublic: false,
          isAnonymous: false,
          sponsorUrl: 'https://alice.example/',
          sponsorEmail: 'sign@example.com',
        }),
      }),
    )

    mocks.getSession.mockResolvedValueOnce({
      user: { id: 'u-2', name: 'Signed In', email: 'sign@example.com' },
    })
    mocks.resolveCryptoBillingAdapter.mockReturnValueOnce({
      id: 'crypto-provider',
      createCheckoutSession: vi.fn(async () => ({ id: 'c2', url: 'https://checkout.example/2' })),
    })
    await fn({ data: checkoutInput({ sponsorName: 'Bob', isAnonymous: true }) })
    expect(mocks.registerPendingCheckout).toHaveBeenLastCalledWith(
      expect.objectContaining({ giftRecipientName: 'Anonymous' }),
    )

    mocks.getSession.mockResolvedValueOnce({
      user: { id: 'u-3', name: undefined, email: undefined },
    })
    mocks.resolveCryptoBillingAdapter.mockReturnValueOnce({
      id: 'crypto-provider',
      createCheckoutSession: vi.fn(async () => ({ id: 'c3', url: 'https://checkout.example/3' })),
    })
    await fn({
      data: checkoutInput({ sponsorName: null, isAnonymous: false, amountUsd: 0.99 + 0.01 }),
    })
    expect(mocks.registerPendingCheckout).toHaveBeenLastCalledWith(
      expect.objectContaining({ giftRecipientName: null, giftMessage: 'Great work' }),
    )
  })

  it('handles adapter failures and registration failures', async () => {
    const fn = castServer(createSponsorshipCheckout)
    const adapter = {
      id: 'crypto-provider',
      createCheckoutSession: vi.fn(async () => {
        throw new Error('adapter down')
      }),
    }
    mocks.resolveCryptoBillingAdapter.mockReturnValueOnce(adapter)
    await expect(fn({ data: checkoutInput() })).resolves.toEqual({
      ok: false,
      error: 'Could not start sponsorship checkout. Please try again.',
    })
    expect(console.error).toHaveBeenCalledWith(
      '[Sponsorship] Checkout start failed',
      expect.any(Error),
    )

    mocks.registerPendingCheckout.mockRejectedValueOnce(new Error('pending fail'))
    await expect(fn({ data: checkoutInput() })).resolves.toEqual({
      ok: false,
      error: 'Could not start sponsorship checkout. Please try again.',
    })
  })
})
