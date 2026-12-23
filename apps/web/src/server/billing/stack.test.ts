import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  select: vi.fn(),
  orderBy: vi.fn(),
  loadSubscriptionPlanHints: vi.fn(),
}))

vi.mock('drizzle-orm', () => ({
  desc: vi.fn((column: unknown) => ({ op: 'desc', column })),
  eq: vi.fn((left: unknown, right: unknown) => ({ op: 'eq', left, right })),
}))
vi.mock('../db/client', () => ({
  db: { select: mocks.select },
  schema: {
    subscriptions: {
      id: { name: 'id' },
      status: { name: 'status' },
      currentPeriodStart: { name: 'currentPeriodStart' },
      currentPeriodEnd: { name: 'currentPeriodEnd' },
      metadata: { name: 'metadata' },
      userId: { name: 'userId' },
      createdAt: { name: 'createdAt' },
    },
  },
}))
vi.mock('./period', async () => {
  const actual = await vi.importActual<typeof import('./period')>('./period')
  return {
    ...actual,
    loadSubscriptionPlanHints: mocks.loadSubscriptionPlanHints,
  }
})

import { calculateStackedSubscriptionCredit, planTierFromPlanId } from './stack'

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-03-01T00:00:00.000Z'))
  vi.clearAllMocks()
  mocks.orderBy.mockImplementation(() => ({
    limit: async () => [],
  }))
  mocks.select.mockImplementation(() => ({
    from: vi.fn(() => ({
      where: vi.fn(() => ({
        orderBy: mocks.orderBy,
      })),
    })),
  }))
  mocks.loadSubscriptionPlanHints.mockResolvedValue(new Map())
})

afterEach(() => {
  vi.useRealTimers()
})

function setSubscriptionRows(rows: unknown[]) {
  mocks.orderBy.mockImplementation(() => ({
    limit: async () => rows,
  }))
}

describe('calculateStackedSubscriptionCredit', () => {
  it('starts from now with no active subscription', async () => {
    const result = await calculateStackedSubscriptionCredit('user-1', 1, 1)
    expect(result).toEqual({
      currentPeriodStart: new Date('2026-03-01T00:00:00.000Z'),
      currentPeriodEnd: new Date('2026-03-31T00:00:00.000Z'),
      creditMs: 30 * 24 * 60 * 60 * 1000,
    })
  })

  it('stacks after the latest active future period using metadata and ledger hints', async () => {
    setSubscriptionRows([
      {
        id: 'inactive',
        status: 'canceled',
        currentPeriodStart: '2026-01-01T00:00:00.000Z',
        currentPeriodEnd: '2027-01-01T00:00:00.000Z',
        metadata: null,
      },
      {
        id: 'expired',
        status: 'active',
        currentPeriodStart: '2026-03-01T00:00:00.000Z',
        currentPeriodEnd: '2026-03-01T00:00:00.000Z',
        metadata: null,
      },
      {
        id: 'active-meta',
        status: 'ACTIVE',
        currentPeriodStart: '2026-03-01T00:00:00.000Z',
        currentPeriodEnd: '2026-04-01T00:00:00.000Z',
        metadata: JSON.stringify({ planId: 'PRO_YEAR', months: 12 }),
      },
      {
        id: 'active-hint',
        status: 'active',
        currentPeriodStart: '2026-03-01T00:00:00.000Z',
        currentPeriodEnd: '2026-04-15T00:00:00.000Z',
        metadata: 'not json',
      },
      {
        id: 'invalid-end',
        status: 'active',
        currentPeriodStart: null,
        currentPeriodEnd: 'not-a-date',
        metadata: null,
      },
    ])
    mocks.loadSubscriptionPlanHints.mockResolvedValue(
      new Map([['active-hint', { planId: 'PRO_YEAR', months: 12 }]]),
    )

    const result = await calculateStackedSubscriptionCredit('user-1', 2, 0.5)
    expect(mocks.loadSubscriptionPlanHints).toHaveBeenCalledWith('user-1')
    const start = Date.parse('2027-03-01T00:00:00.000Z')
    expect(result.currentPeriodStart.toISOString()).toBe('2027-03-01T00:00:00.000Z')
    expect(result.creditMs).toBe(30 * 24 * 60 * 60 * 1000)
    expect(result.currentPeriodEnd.getTime()).toBe(start + result.creditMs)
  })

  it('clamps months and effective ratio and ignores db errors', async () => {
    mocks.select.mockImplementation(() => {
      throw new Error('db down')
    })
    const result = await calculateStackedSubscriptionCredit('user-1', 12, -2)
    expect(result.currentPeriodStart).toEqual(new Date('2026-03-01T00:00:00.000Z'))
    expect(result.creditMs).toBe(0)

    const floored = await calculateStackedSubscriptionCredit('user-1', 0.2, 0.5)
    expect(floored.creditMs).toBe(15 * 24 * 60 * 60 * 1000)
    expect(floored.currentPeriodEnd.getTime()).toBe(
      floored.currentPeriodStart.getTime() + floored.creditMs,
    )
  })
})

describe('planTierFromPlanId', () => {
  it('maps teams ids to TEAMS and everything else to PRO', () => {
    expect(planTierFromPlanId('teams_year')).toBe('TEAMS')
    expect(planTierFromPlanId(' TEAMS ')).toBe('TEAMS')
    expect(planTierFromPlanId('PRO_YEAR')).toBe('PRO')
    expect(planTierFromPlanId('')).toBe('PRO')
  })
})
