import { describe, expect, it } from 'vitest'
import {
  calculatePlanTotalUsd,
  extraTeamSeats,
  formatUsdPrice,
  normalizeTeamSeats,
  PRO_PRICE_USD,
  roundUsd,
  TEAM_EXTRA_SEAT_PRICE_USD,
  TEAM_INCLUDED_SEATS,
  TEAM_MAX_SEATS,
  TEAM_MIN_SEATS,
  TEAMS_BASE_PRICE_USD,
  teamMonthlyPriceUsd,
  yearlyPlanPriceUsd,
  YEARLY_MONTHS_CHARGED,
} from './pricing-math'

describe('pricing constants', () => {
  it('match the canonical pricing', () => {
    expect(PRO_PRICE_USD).toBe(12)
    expect(TEAMS_BASE_PRICE_USD).toBe(60)
    expect(TEAM_INCLUDED_SEATS).toBe(5)
    expect(TEAM_EXTRA_SEAT_PRICE_USD).toBe(10)
    expect(TEAM_MIN_SEATS).toBe(5)
    expect(TEAM_MAX_SEATS).toBe(100)
    expect(YEARLY_MONTHS_CHARGED).toBe(10.5)
  })
})

describe('team seats and pricing', () => {
  it('normalizes invalid, fractional, low and high seat counts', () => {
    expect(normalizeTeamSeats(null)).toBe(5)
    expect(normalizeTeamSeats(undefined)).toBe(5)
    expect(normalizeTeamSeats(Number.NaN)).toBe(5)
    expect(normalizeTeamSeats(0)).toBe(5)
    expect(normalizeTeamSeats(7.9)).toBe(7)
    expect(normalizeTeamSeats(500)).toBe(100)
  })

  it('computes extra seats and monthly pricing', () => {
    expect(extraTeamSeats(5)).toBe(0)
    expect(extraTeamSeats(8)).toBe(3)
    expect(extraTeamSeats(1)).toBe(0)
    expect(teamMonthlyPriceUsd(5)).toBe(60)
    expect(teamMonthlyPriceUsd(8)).toBe(90)
    expect(teamMonthlyPriceUsd(100)).toBe(1010)
  })
})

describe('plan totals', () => {
  it('rounds to cents', () => {
    expect(roundUsd(1.006)).toBe(1.01)
    expect(roundUsd(12)).toBe(12)
  })

  it('charges monthly plans with optional extra seats', () => {
    expect(calculatePlanTotalUsd(12, 1)).toBe(12)
    expect(calculatePlanTotalUsd(12, 3)).toBe(36)
    expect(calculatePlanTotalUsd(12, 0)).toBe(12)
    expect(calculatePlanTotalUsd(-5, 2)).toBe(0)
    expect(calculatePlanTotalUsd(60, 2, 8)).toBe(180)
    expect(calculatePlanTotalUsd(60, 2, null)).toBe(120)
  })

  it('bills twelve-month blocks at 10.5 months and handles remainders', () => {
    expect(calculatePlanTotalUsd(12, 12)).toBe(126)
    expect(calculatePlanTotalUsd(12, 24)).toBe(252)
    expect(calculatePlanTotalUsd(12, 14)).toBe(150)
    expect(calculatePlanTotalUsd(60, 12, 8)).toBe(945)
    expect(calculatePlanTotalUsd(12, 12.9)).toBe(126)
    expect(yearlyPlanPriceUsd(12)).toBe(126)
    expect(yearlyPlanPriceUsd(60)).toBe(630)
  })
})

describe('formatUsdPrice', () => {
  it('formats integers and decimals cleanly', () => {
    expect(formatUsdPrice(12)).toBe('12')
    expect(formatUsdPrice(126)).toBe('126')
    expect(formatUsdPrice(12.5)).toBe('12.5')
    expect(formatUsdPrice(12.55)).toBe('12.55')
    expect(formatUsdPrice(12.1)).toBe('12.1')
    expect(formatUsdPrice(12.05)).toBe('12.05')
  })
})
