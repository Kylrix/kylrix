import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  select: vi.fn(),
}))

vi.mock('drizzle-orm', () => ({
  desc: vi.fn((column: unknown) => ({ op: 'desc', column })),
  eq: vi.fn((left: unknown, right: unknown) => ({ op: 'eq', left, right })),
}))
vi.mock('../db/client', () => ({
  db: { select: mocks.select },
  schema: {
    billingTransactions: {
      plan: { name: 'plan' },
      metadata: { name: 'metadata' },
      userId: { name: 'userId' },
      createdAt: { name: 'createdAt' },
    },
  },
}))

import {
  correctedPeriodEnd,
  loadSubscriptionPlanHints,
  monthsDurationMs,
  normalizePlanMonths,
  readPlanHint,
} from './period'

const DAY = 24 * 60 * 60 * 1000

beforeEach(() => {
  vi.clearAllMocks()
})

describe('period helpers', () => {
  it('normalizes plan months and durations', () => {
    expect(normalizePlanMonths('PRO_YEAR', 1)).toBe(12)
    expect(normalizePlanMonths(' pro_year ', 0)).toBe(12)
    expect(normalizePlanMonths('PRO_MONTH', 3.9)).toBe(3)
    expect(normalizePlanMonths(null, 0)).toBe(1)
    expect(normalizePlanMonths(null, Number.NaN)).toBe(1)
    expect(monthsDurationMs(1)).toBe(30 * DAY)
    expect(monthsDurationMs(12)).toBe(365 * DAY)
    expect(monthsDurationMs(13)).toBe(395 * DAY)
    expect(monthsDurationMs(0)).toBe(30 * DAY)
    expect(monthsDurationMs(Number.NaN)).toBe(30 * DAY)
  })

  it('reads plan hints from metadata', () => {
    expect(readPlanHint(null)).toBeNull()
    expect(readPlanHint('')).toBeNull()
    expect(readPlanHint('[1]')).toBeNull()
    expect(readPlanHint('null')).toBeNull()
    expect(readPlanHint('{bad')).toBeNull()
    expect(readPlanHint('{}')).toBeNull()
    expect(readPlanHint(JSON.stringify({ planId: ' PRO ', months: '3' }))).toEqual({
      planId: 'PRO',
      months: 3,
    })
    expect(readPlanHint(JSON.stringify({ planId: 123, months: -1 }))).toBeNull()
    expect(readPlanHint(JSON.stringify({ months: 12.9 }))).toEqual({ planId: '', months: 12 })
  })

  it('corrects yearly and twelve-month period ends', () => {
    expect(
      correctedPeriodEnd({
        currentPeriodEnd: '2026-02-01T00:00:00.000Z',
        currentPeriodStart: '2026-01-01T00:00:00.000Z',
        planId: 'PRO_MONTH',
        months: 1,
      }),
    ).toBe('2026-02-01T00:00:00.000Z')
    expect(
      correctedPeriodEnd({
        currentPeriodEnd: 'bad',
        currentPeriodStart: '2026-01-01T00:00:00.000Z',
        planId: 'PRO_MONTH',
        months: 1,
      }),
    ).toBeNull()
    expect(
      correctedPeriodEnd({
        currentPeriodEnd: '2026-02-01T00:00:00.000Z',
        currentPeriodStart: '2026-01-01T00:00:00.000Z',
        planId: 'PRO_YEAR',
        months: null,
      }),
    ).toBe('2027-01-01T00:00:00.000Z')
    expect(
      correctedPeriodEnd({
        currentPeriodEnd: '2028-05-01T00:00:00.000Z',
        currentPeriodStart: '2026-01-01T00:00:00.000Z',
        planId: 'PRO_YEAR',
        months: 12,
      }),
    ).toBe('2028-05-01T00:00:00.000Z')
    expect(
      correctedPeriodEnd({
        currentPeriodEnd: null,
        currentPeriodStart: '2026-01-01T00:00:00.000Z',
        planId: 'CUSTOM',
        months: 12,
      }),
    ).toBe('2027-01-01T00:00:00.000Z')
    expect(
      correctedPeriodEnd({
        currentPeriodEnd: '2028-02-01T00:00:00.000Z',
        currentPeriodStart: null,
        planId: 'PRO_YEAR',
        months: null,
      }),
    ).toBe('2028-02-01T00:00:00.000Z')
    expect(
      correctedPeriodEnd({
        currentPeriodEnd: null,
        currentPeriodStart: 'bad',
        planId: 'PRO_YEAR',
        months: 12,
      }),
    ).toBeNull()
    expect(
      correctedPeriodEnd({
        currentPeriodEnd: '2026-02-01T00:00:00.000Z',
        currentPeriodStart: '2026-01-01T00:00:00.000Z',
        planId: 'CUSTOM',
        months: 1e308,
      }),
    ).toBe('2026-02-01T00:00:00.000Z')
    expect(
      correctedPeriodEnd({
        currentPeriodEnd: null,
        currentPeriodStart: '2026-01-01T00:00:00.000Z',
        planId: 'CUSTOM',
        months: 1e308,
      }),
    ).toBeNull()
  })
})

describe('loadSubscriptionPlanHints', () => {
  function mockRows(rows: unknown[]) {
    mocks.select.mockReturnValue({
      from: vi.fn(() => ({
        where: vi.fn(() => ({
          orderBy: vi.fn(() => ({
            limit: vi.fn(async () => rows),
          })),
        })),
      })),
    })
  }

  it('loads first occurrence hints for each subscription', async () => {
    mockRows([
      { plan: null, metadata: '{}' },
      { plan: 'PRO', metadata: null },
      { plan: 'PRO', metadata: '[1]' },
      { plan: 'PRO', metadata: '{bad' },
      { plan: 'PRO', metadata: JSON.stringify({ subscriptionId: '  ' }) },
      { plan: 'PRO', metadata: JSON.stringify({ subscriptionId: 42 }) },
      { plan: 'PRO', metadata: JSON.stringify({ subscriptionId: 'sub-1', months: 12.8 }) },
      { plan: 'TEAMS', metadata: JSON.stringify({ subscriptionId: 'sub-1', months: 1 }) },
      { plan: 'TEAMS', metadata: JSON.stringify({ subscriptionId: 'sub-2', months: 'bad' }) },
    ])
    const hints = await loadSubscriptionPlanHints('user-1')
    expect([...hints.entries()]).toEqual([
      ['sub-1', { planId: 'PRO', months: 12 }],
      ['sub-2', { planId: 'TEAMS', months: null }],
    ])
  })

  it('returns empty hints on query failure', async () => {
    mocks.select.mockImplementation(() => {
      throw new Error('db down')
    })
    const hints = await loadSubscriptionPlanHints('user-1')
    expect(hints.size).toBe(0)
  })
})
