import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

type Table = { __table?: string }

const mocks = vi.hoisted(() => ({
  schema: {
    billingTransactions: { __table: 'billingTransactions' },
    userSettings: { __table: 'userSettings' },
    subscriptions: { __table: 'subscriptions' },
    profiles: { __table: 'profiles' },
    billingWebhookLogs: { __table: 'billingWebhookLogs' },
  },
  selects: [] as unknown[],
  selectError: null as Error | null,
  inserts: [] as Array<{ table: Table; values: Record<string, unknown> }>,
  updates: [] as Array<{ table: Table; values: Record<string, unknown> }>,
  updateReturning: [] as Array<{ id: string }>,
  failUpdateWhen: null as ((table: Table, values: Record<string, unknown>) => boolean) | null,
  failInsertWhen: null as ((table: Table, values: Record<string, unknown>) => boolean) | null,
  select: vi.fn(),
  insert: vi.fn(),
  update: vi.fn(),
  calculateCredit: vi.fn(),
  invalidateUserPlanContext: vi.fn(),
  markPendingCheckoutConsumed: vi.fn(),
}))

vi.mock('drizzle-orm', () => ({
  and: vi.fn((...parts: unknown[]) => ({ op: 'and', parts })),
  eq: vi.fn((left: unknown, right: unknown) => ({ op: 'eq', left, right })),
  notLike: vi.fn((left: unknown, right: unknown) => ({ op: 'notLike', left, right })),
  desc: vi.fn((left: unknown) => ({ op: 'desc', left })),
}))

const schema = mocks.schema

vi.mock('../db/client', () => ({
  db: {
    select: mocks.select,
    insert: mocks.insert,
    update: mocks.update,
  },
  schema: mocks.schema,
}))

vi.mock('./stack', async () => {
  const actual = await vi.importActual<typeof import('./stack')>('./stack')
  return { ...actual, calculateStackedSubscriptionCredit: mocks.calculateCredit }
})
vi.mock('./pending', () => ({
  markPendingCheckoutConsumed: mocks.markPendingCheckoutConsumed,
}))
vi.mock('./entitlements', () => ({
  invalidateUserPlanContext: mocks.invalidateUserPlanContext,
}))

import {
  activatePaidSubscription,
  logBillingWebhook,
  syncSubscriptionPrefs,
} from './fulfillment'

const NOW = new Date('2026-03-01T12:00:00.000Z')
const PERIOD_START = new Date('2026-03-01T12:00:00.000Z')
const PERIOD_END = new Date('2026-04-01T12:00:00.000Z')

beforeEach(() => {
  vi.clearAllMocks()
  vi.useFakeTimers()
  vi.setSystemTime(NOW)
  mocks.selects = []
  mocks.selectError = null
  mocks.inserts = []
  mocks.updates = []
  mocks.updateReturning = []
  mocks.failUpdateWhen = null
  mocks.failInsertWhen = null
  mocks.calculateCredit.mockResolvedValue({
    currentPeriodStart: PERIOD_START,
    currentPeriodEnd: PERIOD_END,
    creditMs: PERIOD_END.getTime() - PERIOD_START.getTime(),
  })
  mocks.select.mockImplementation(() => ({
    from: vi.fn(() => ({
      where: vi.fn(() => ({
        limit: vi.fn(async () => {
          if (mocks.selectError) throw mocks.selectError
          return mocks.selects
        }),
      })),
    })),
  }))
  mocks.insert.mockImplementation((table: Table) => ({
    values: vi.fn(async (values: Record<string, unknown>) => {
      mocks.inserts.push({ table, values })
      if (mocks.failInsertWhen?.(table, values)) throw new Error('insert failed')
    }),
  }))
  mocks.update.mockImplementation((table: Table) => ({
    set: vi.fn((values: Record<string, unknown>) => ({
      where: vi.fn(() => {
        if (mocks.failUpdateWhen?.(table, values)) throw new Error('update failed')
        mocks.updates.push({ table, values })
        return {
          returning: vi.fn(async () => mocks.updateReturning),
        }
      }),
    })),
  }))
  vi.spyOn(console, 'error').mockImplementation(() => undefined)
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('syncSubscriptionPrefs', () => {
  it('updates existing preferences while preserving unrelated fields', async () => {
    mocks.selects = [{ preferences: JSON.stringify({ theme: 'dark', tier: 'FREE' }) }]
    await syncSubscriptionPrefs('user-1', 'PRO', '2026-04-01T00:00:00.000Z')

    expect(mocks.updates).toHaveLength(1)
    const update = mocks.updates[0]
    expect(update.table).toBe(schema.userSettings)
    const prefs = JSON.parse(String(update.values.preferences))
    expect(prefs).toMatchObject({
      theme: 'dark',
      tier: 'PRO',
      subscriptionTier: 'PRO',
      subscriptionExpiresAt: '2026-04-01T00:00:00.000Z',
      isLifetime: false,
      subscriptionSig: expect.any(String),
    })
    expect(update.values.updatedAt).toBe(NOW.toISOString())
    expect(mocks.inserts).toHaveLength(0)
  })

  it('resets malformed preference JSON and inserts a row when missing', async () => {
    mocks.selects = [{ preferences: '{broken' }]
    await syncSubscriptionPrefs('user-2', 'LIFETIME', '2099-12-31T23:59:59.999Z')
    const updated = JSON.parse(String(mocks.updates[0].values.preferences))
    expect(updated).toMatchObject({ tier: 'LIFETIME', isLifetime: true })
    expect(updated).not.toHaveProperty('theme')

    vi.clearAllMocks()
    mocks.updates = []
    mocks.inserts = []
    mocks.selects = []
    mocks.select.mockImplementation(() => ({
      from: vi.fn(() => ({
        where: vi.fn(() => ({ limit: vi.fn(async () => []) })),
      })),
    }))
    mocks.insert.mockImplementation((table: Table) => ({
      values: vi.fn(async (values: Record<string, unknown>) => {
        mocks.inserts.push({ table, values })
      }),
    }))
    await syncSubscriptionPrefs('user-3', 'TEAMS', '2026-05-01T00:00:00.000Z')
    expect(mocks.inserts).toHaveLength(1)
    const insert = mocks.inserts[0]
    expect(insert.table).toBe(schema.userSettings)
    expect(insert.values).toMatchObject({
      id: 'settings-user-3',
      userId: 'user-3',
      securityFlags: '{}',
      createdAt: NOW.toISOString(),
      updatedAt: NOW.toISOString(),
    })
    expect(JSON.parse(String(insert.values.preferences))).toMatchObject({ tier: 'TEAMS' })
  })

  it('logs database failures without throwing', async () => {
    mocks.selectError = new Error('db down')
    await expect(
      syncSubscriptionPrefs('user-1', 'PRO', '2026-04-01T00:00:00.000Z'),
    ).resolves.toBeUndefined()
    expect(console.error).toHaveBeenCalledWith(
      '[Billing] Failed to sync subscription prefs',
      mocks.selectError,
    )
  })
})

describe('activatePaidSubscription', () => {
  const baseParams = {
    paymentId: 'pay-1',
    payerUserId: 'payer-1',
    planId: 'pro_month',
    months: 1,
    amountUsd: 12,
    provider: 'bachs',
    effectiveRatio: 1,
  }

  it('rejects non-lifetime activation when the credit is too small', async () => {
    mocks.calculateCredit.mockResolvedValue({
      currentPeriodStart: PERIOD_START,
      currentPeriodEnd: PERIOD_START,
      creditMs: 3_599_999,
    })
    await expect(activatePaidSubscription(baseParams)).resolves.toEqual({
      ok: false,
      reason: 'credit_too_small',
    })
    expect(mocks.inserts).toHaveLength(0)
    expect(mocks.markPendingCheckoutConsumed).not.toHaveBeenCalled()
  })

  it('activates a lifetime gift with fixed period, ledger update, and pref sync', async () => {
    mocks.selects = [{ preferences: '{}' }]
    mocks.updateReturning = [{ id: 'tx-1' }]
    const result = await activatePaidSubscription({
      ...baseParams,
      planId: 'teams_month',
      months: 1,
      amountUsd: 0,
      provider: 'manual',
      lifetime: true,
      seats: 8,
      giftRecipientId: 'gift-1',
      giftRecipientName: 'Gift User',
      giftMessage: 'Enjoy',
      metadata: { couponCode: 'PASS' },
    })

    const subscriptionInsert = mocks.inserts.find((row) => row.table === schema.subscriptions)!
    expect(subscriptionInsert).toBeDefined()
    const sub = subscriptionInsert.values
    expect(sub).toMatchObject({
      userId: 'gift-1',
      tier: 'lifetime',
      status: 'active',
      plan: 'LIFETIME',
      currentPeriodStart: PERIOD_START.toISOString(),
      currentPeriodEnd: '2099-12-31T23:59:59.999Z',
      seats: 1,
      createdAt: NOW.toISOString(),
      updatedAt: NOW.toISOString(),
    })
    expect(JSON.parse(String(sub.metadata))).toEqual({
      couponCode: 'PASS',
      planId: 'TEAMS_MONTH',
      months: null,
      isLifetime: true,
    })
    expect(mocks.invalidateUserPlanContext).toHaveBeenCalledWith('gift-1')

    const profileUpdate = mocks.updates.find((row) => row.table === schema.profiles)
    expect(profileUpdate?.values).toEqual({ status: 'LIFETIME', updatedAt: NOW.toISOString() })

    const ledgerUpdate = mocks.updates.find((row) => row.table === schema.billingTransactions)
    expect(ledgerUpdate?.values).toMatchObject({
      plan: 'teams_month',
      amountUsd: '$0.00',
      amount: 0,
      currency: 'USD',
      status: 'completed',
      provider: 'manual',
      updatedAt: NOW.toISOString(),
    })
    const ledgerMeta = JSON.parse(String(ledgerUpdate?.values.metadata))
    expect(ledgerMeta).toMatchObject({
      completedAt: NOW.toISOString(),
      giftRecipientId: 'gift-1',
      giftRecipientName: 'Gift User',
      seats: 8,
      subscriptionId: result.ok ? result.subscriptionId : 'missing',
      couponCode: 'PASS',
    })
    expect(mocks.inserts.filter((row) => row.table === schema.billingTransactions)).toHaveLength(0)
    expect(mocks.markPendingCheckoutConsumed).toHaveBeenCalledWith('pay-1')

    expect(result).toEqual({
      ok: true,
      subscriptionId: expect.any(String),
      targetUserId: 'gift-1',
      currentPeriodEnd: '2099-12-31T23:59:59.999Z',
      isGift: true,
    })
  })

  it('treats a self-gift as non-gift and normalizes team seats', async () => {
    mocks.selects = [{ preferences: '{}' }]
    mocks.updateReturning = []
    const result = await activatePaidSubscription({
      ...baseParams,
      planId: 'TEAMS_YEAR',
      months: 1,
      giftRecipientId: 'payer-1',
      seats: 2,
    })

    const sub = mocks.inserts.find((row) => row.table === schema.subscriptions)!.values
    expect(sub.userId).toBe('payer-1')
    expect(sub.tier).toBe('teams')
    expect(sub.plan).toBe('TEAMS')
    expect(sub.seats).toBe(5)
    expect(mocks.calculateCredit).toHaveBeenCalledWith('payer-1', 12, 1)
    expect(JSON.parse(String(sub.metadata))).toMatchObject({ planId: 'TEAMS_YEAR', months: 12 })
    expect(result).toMatchObject({ ok: true, targetUserId: 'payer-1', isGift: false })

    const transactionInsert = mocks.inserts.find(
      (row) => row.table === schema.billingTransactions,
    )!
    expect(transactionInsert.values).toMatchObject({
      userId: 'payer-1',
      plan: 'TEAMS_YEAR',
      amountUsd: '$12.00',
      amount: 12,
      currency: 'USD',
      status: 'completed',
      provider: 'bachs',
      createdAt: NOW.toISOString(),
      updatedAt: NOW.toISOString(),
    })
  })

  it('stores empty plan ids when activation has no plan id', async () => {
    mocks.selects = [{ preferences: '{}' }]
    await activatePaidSubscription({ ...baseParams, planId: '' })
    const sub = mocks.inserts.find((row) => row.table === schema.subscriptions)!.values
    expect(JSON.parse(String(sub.metadata))).toMatchObject({ planId: '', months: 1 })
  })

  it('caps team seats and normalizes pro seat counts to one', async () => {
    mocks.selects = [{ preferences: '{}' }]
    await activatePaidSubscription({ ...baseParams, planId: 'TEAMS_MONTH', seats: 500 })
    const teamsSub = mocks.inserts.find((row) => row.table === schema.subscriptions)!.values
    expect(teamsSub.userId).toBe('payer-1')
    expect(teamsSub.seats).toBe(100)

    mocks.inserts = []
    await activatePaidSubscription({ ...baseParams, planId: 'PRO_MONTH', seats: 9 })
    const proSub = mocks.inserts.find((row) => row.table === schema.subscriptions)!.values
    expect(proSub.seats).toBe(1)
    expect(proSub.tier).toBe('pro')
  })

  it('logs profile, ledger, and prefs failures without failing activation', async () => {
    mocks.selectError = new Error('prefs down')
    mocks.failUpdateWhen = (table) => table === schema.profiles
    mocks.failInsertWhen = (table) => table === schema.billingTransactions
    mocks.updateReturning = []
    const result = await activatePaidSubscription(baseParams)
    expect(result).toMatchObject({ ok: true, targetUserId: 'payer-1', isGift: false })
    expect(console.error).toHaveBeenCalledWith(
      '[Billing] Failed to sync subscription prefs',
      expect.any(Error),
    )
    expect(console.error).toHaveBeenCalledWith(
      '[Billing] Failed to sync profile tier',
      expect.any(Error),
    )
    expect(console.error).toHaveBeenCalledWith(
      '[Billing] Failed to complete transaction ledger',
      expect.any(Error),
    )
    expect(mocks.markPendingCheckoutConsumed).toHaveBeenCalledWith('pay-1')
  })
})

describe('logBillingWebhook', () => {
  it('truncates oversized payloads, headers, and metadata', async () => {
    await logBillingWebhook({
      paymentId: 'pay-1',
      provider: 'kelviq',
      payload: 'p'.repeat(70_000),
      headers: { 'x-long': 'h'.repeat(5_000) },
      status: 'failed',
      errorMessage: 'bad signature',
      metadata: { note: 'm'.repeat(5_000) },
    })
    const rows = mocks.inserts.filter((row) => row.table === schema.billingWebhookLogs)
    expect(rows).toHaveLength(1)
    const values = rows[0].values
    expect(values).toMatchObject({
      paymentId: 'pay-1',
      provider: 'kelviq',
      status: 'failed',
      errorMessage: 'bad signature',
      createdAt: NOW.toISOString(),
    })
    expect(String(values.payload)).toHaveLength(65_000)
    expect(String(values.headers)).toHaveLength(4_000)
    expect(String(values.metadata)).toHaveLength(4_000)
  })

  it('stores null optional fields and swallows insert errors', async () => {
    await logBillingWebhook({
      provider: 'blockbee',
      payload: '{}',
      status: 'success',
    })
    const values = mocks.inserts[0].values
    expect(values).toMatchObject({
      paymentId: null,
      headers: null,
      errorMessage: null,
      metadata: null,
    })

    mocks.failInsertWhen = (table) => table === schema.billingWebhookLogs
    await expect(
      logBillingWebhook({ provider: 'blockbee', payload: '{}', status: 'success' }),
    ).resolves.toBeUndefined()
    expect(console.error).toHaveBeenCalledWith(
      '[Billing] Failed to write webhook log',
      expect.any(Error),
    )
  })
})
