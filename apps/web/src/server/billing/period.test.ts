import { describe, expect, it, vi } from 'vitest'
import { correctedPeriodEnd, monthsDurationMs, normalizePlanMonths, readPlanHint } from './period'

describe('normalizePlanMonths', () => {
  it('forces yearly plans to twelve months and sanitizes other values', () => {
    expect(normalizePlanMonths('PRO_YEAR', 1)).toBe(12)
    expect(normalizePlanMonths(' teams_year ', 3)).toBe(12)
    expect(normalizePlanMonths('PRO_MONTH', 3)).toBe(3)
    expect(normalizePlanMonths(null, 2.8)).toBe(2)
    expect(normalizePlanMonths(undefined, 0)).toBe(1)
    expect(normalizePlanMonths('PRO_MONTH', Number.NaN)).toBe(1)
    expect(normalizePlanMonths('PRO_MONTH', -2)).toBe(1)
  })
})

describe('monthsDurationMs', () => {
  const DAY_MS = 24 * 60 * 60 * 1000
  it('uses 365 days per year and 30 days per remaining month', () => {
    expect(monthsDurationMs(1)).toBe(30 * DAY_MS)
    expect(monthsDurationMs(12)).toBe(365 * DAY_MS)
    expect(monthsDurationMs(14)).toBe((365 + 60) * DAY_MS)
    expect(monthsDurationMs(0)).toBe(30 * DAY_MS)
    expect(monthsDurationMs(Number.NaN)).toBe(30 * DAY_MS)
  })
})

describe('readPlanHint', () => {
  it('parses valid metadata and rejects invalid shapes', () => {
    expect(readPlanHint(null)).toBeNull()
    expect(readPlanHint('')).toBeNull()
    expect(readPlanHint('not-json')).toBeNull()
    expect(readPlanHint('[]')).toBeNull()
    expect(readPlanHint('"text"')).toBeNull()
    expect(readPlanHint('{}')).toBeNull()
    expect(readPlanHint(JSON.stringify({ planId: ' PRO_YEAR ', months: 12.9 }))).toEqual({
      planId: 'PRO_YEAR',
      months: 12,
    })
    expect(readPlanHint(JSON.stringify({ months: 2 }))).toEqual({ planId: '', months: 2 })
    expect(readPlanHint(JSON.stringify({ planId: 42, months: -1 }))).toBeNull()
    expect(readPlanHint(JSON.stringify({ planId: '   ' }))).toBeNull()
  })
})

describe('correctedPeriodEnd', () => {
  it('returns the current end for non-yearly plans', () => {
    const now = '2026-03-01T00:00:00.000Z'
    expect(correctedPeriodEnd({ currentPeriodEnd: now, currentPeriodStart: null, planId: 'PRO_MONTH', months: 1 })).toBe(now)
    expect(correctedPeriodEnd({ currentPeriodEnd: 'bad', currentPeriodStart: null, planId: null, months: null })).toBeNull()
  })

  it('extends yearly periods from the start and preserves larger current ends', () => {
    const start = '2026-01-01T00:00:00.000Z'
    const shortEnd = '2026-02-01T00:00:00.000Z'
    const longEnd = '2028-01-01T00:00:00.000Z'
    const expected = new Date(new Date(start).getTime() + monthsDurationMs(12)).toISOString()
    expect(correctedPeriodEnd({ currentPeriodEnd: shortEnd, currentPeriodStart: start, planId: 'PRO_YEAR', months: 1 })).toBe(expected)
    expect(correctedPeriodEnd({ currentPeriodEnd: longEnd, currentPeriodStart: start, planId: 'PRO_YEAR', months: null })).toBe(longEnd)
    expect(correctedPeriodEnd({ currentPeriodEnd: null, currentPeriodStart: start, planId: 'PRO_YEAR', months: 12 })).toBe(expected)
    expect(correctedPeriodEnd({ currentPeriodEnd: shortEnd, currentPeriodStart: 'bad', planId: 'PRO_YEAR', months: 12 })).toBe(shortEnd)
    expect(correctedPeriodEnd({ currentPeriodEnd: null, currentPeriodStart: 'bad', planId: 'PRO_YEAR', months: 12 })).toBeNull()
  })

  it('handles multi-month durations and invalid ranges', () => {
    const start = '2026-01-01T00:00:00.000Z'
    const expected = new Date(new Date(start).getTime() + monthsDurationMs(14)).toISOString()
    expect(correctedPeriodEnd({ currentPeriodEnd: null, currentPeriodStart: start, planId: 'PRO_MONTH', months: 14 })).toBe(expected)
    expect(correctedPeriodEnd({ currentPeriodEnd: null, currentPeriodStart: start, planId: 'PRO_MONTH', months: Infinity })).toBeNull()
  })
})

const dbMock = vi.hoisted(() => ({ rows: [] as unknown[] }))

vi.mock('../db/client', async () => {
  const schema = await vi.importActual<typeof import('../db/schema')>('../db/schema')
  return {
    schema,
    db: {
      select: () => ({
        from: () => ({
          where: () => ({
            orderBy: () => ({
              limit: async () => dbMock.rows,
            }),
          }),
        }),
      }),
    },
  }
})

describe('loadSubscriptionPlanHints', () => {
  it('builds a map from transaction metadata and skips invalid rows', async () => {
    dbMock.rows = [
      { plan: 'PRO_YEAR', metadata: JSON.stringify({ subscriptionId: 'sub1', months: 12 }) },
      { plan: 'PRO_YEAR', metadata: JSON.stringify({ subscriptionId: 'sub1', months: 1 }) },
      { plan: 'PRO_MONTH', metadata: JSON.stringify({ subscriptionId: 'sub2', months: 0 }) },
      { plan: 'PRO_MONTH', metadata: 'not-json' },
      { plan: 'PRO_MONTH', metadata: '[]' },
      { plan: null, metadata: JSON.stringify({ subscriptionId: 'sub3' }) },
      { plan: 'PRO_MONTH', metadata: JSON.stringify({ subscriptionId: '  ' }) },
    ]
    const { loadSubscriptionPlanHints } = await import('./period')
    const hints = await loadSubscriptionPlanHints('u1')
    expect([...hints.entries()]).toEqual([
      ['sub1', { planId: 'PRO_YEAR', months: 12 }],
      ['sub2', { planId: 'PRO_MONTH', months: null }],
    ])
  })
})
