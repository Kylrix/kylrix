import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const keys = new Set<string>()
for (let i = 1; i <= 12; i += 1) {
  for (const suffix of ['NAME', 'PRICE_USD', 'FEATURES', 'DESCRIPTION', 'LEDGER']) {
    keys.add(`PRICING_PLAN_${i}_${suffix}`)
  }
}
keys.add('PRICING_PLAN_COUNT')
const saved = new Map([...keys].map((key) => [key, process.env[key]]))

function clearEnv() {
  for (const key of keys) delete process.env[key]
}

beforeEach(() => {
  vi.resetModules()
  clearEnv()
})

afterEach(() => {
  for (const key of keys) {
    const value = saved.get(key)
    if (value === undefined) delete process.env[key]
    else process.env[key] = value
  }
})

async function loadPricing() {
  return import('./pricing')
}

describe('pricing plans', () => {
  it('returns canonical default plans', async () => {
    const { getPricingPlans } = await loadPricing()
    const plans = getPricingPlans()
    expect(plans).toMatchObject([
      { index: 1, name: 'Free', priceUsd: 0, ledgerKey: 'FREE' },
      { index: 2, name: 'Pro', priceUsd: 12, ledgerKey: 'PRO' },
      { index: 3, name: 'Teams', priceUsd: 60, ledgerKey: 'TEAMS' },
    ])
    expect(getPricingPlans()).toBe(plans)
  })

  it('reads configured plans with explicit counts and fallbacks', async () => {
    process.env.PRICING_PLAN_COUNT = '99'
    process.env.PRICING_PLAN_1_NAME = '  Starter  '
    process.env.PRICING_PLAN_1_PRICE_USD = '7.9'
    process.env.PRICING_PLAN_1_DESCRIPTION = '  Desc  '
    process.env.PRICING_PLAN_1_LEDGER = ' starter '
    process.env.PRICING_PLAN_2_PRICE_USD = 'not-a-number'
    process.env.PRICING_PLAN_2_FEATURES = 'a,b'
    const { getPricingPlans } = await loadPricing()
    const plans = getPricingPlans()
    expect(plans).toHaveLength(12)
    expect(plans[0]).toEqual({
      index: 1,
      name: 'Starter',
      description: 'Desc',
      priceUsd: 7,
      ledgerKey: 'STARTER',
    })
    expect(plans[1]).toEqual({
      index: 2,
      name: 'Plan 2',
      description: '',
      priceUsd: 0,
      ledgerKey: 'PLAN2',
    })
  })

  it('detects configured plan count until the first gap', async () => {
    process.env.PRICING_PLAN_1_NAME = 'One'
    process.env.PRICING_PLAN_2_PRICE_USD = '5'
    process.env.PRICING_PLAN_4_NAME = 'Ignored'
    const { getPricingPlans } = await loadPricing()
    expect(getPricingPlans().map((plan) => plan.index)).toEqual([1, 2])
  })

  it('resolves checkout plans, months, and totals', async () => {
    const {
      calculateTotalSubscriptionPrice,
      getPricingPlanByLedger,
      monthsFromPlanId,
      resolveCheckoutPlan,
    } = await loadPricing()
    expect(getPricingPlanByLedger(' pro ')).toMatchObject({ ledgerKey: 'PRO' })
    expect(getPricingPlanByLedger('missing')).toBeUndefined()
    expect(getPricingPlanByLedger('')).toBeUndefined()

    expect(resolveCheckoutPlan('pro_month')).toEqual({
      planId: 'pro_month',
      ledgerKey: 'PRO',
      priceUsd: 12,
    })
    expect(resolveCheckoutPlan('PRO_YEAR')).toMatchObject({ ledgerKey: 'PRO' })
    expect(resolveCheckoutPlan('free')).toBeNull()
    expect(resolveCheckoutPlan('unknown')).toBeNull()
    expect(resolveCheckoutPlan('')).toBeNull()
    expect(resolveCheckoutPlan('   ')).toBeNull()

    expect(monthsFromPlanId('pro_year')).toBe(12)
    expect(monthsFromPlanId('PRO_MONTH')).toBe(1)
    expect(monthsFromPlanId('')).toBe(1)

    expect(calculateTotalSubscriptionPrice('unknown', 1)).toBe(0)
    expect(calculateTotalSubscriptionPrice('free', 1)).toBe(0)
    expect(calculateTotalSubscriptionPrice('pro_month', 1)).toBe(12)
    expect(calculateTotalSubscriptionPrice('pro_year', 12)).toBe(126)
    expect(calculateTotalSubscriptionPrice('teams_month', 1, 'CARD', 7)).toBe(80)
    expect(calculateTotalSubscriptionPrice('teams_month', 1, 'CARD', 1)).toBe(60)
    expect(calculateTotalSubscriptionPrice('teams_year', 12, 'CRYPTO', 7)).toBe(840)
  })
})
