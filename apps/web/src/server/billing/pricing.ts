const MAX_PLAN_SCAN = 12

export type PricingPlan = {
  index: number
  name: string
  description: string
  priceUsd: number
  ledgerKey: string
}

export type ResolvedPlan = {
  planId: string
  ledgerKey: string
  priceUsd: number
}

function parseEnvInt(value: string | undefined, fallback: number): number {
  const parsed = Number.parseInt(String(value ?? '').trim(), 10)
  return Number.isFinite(parsed) ? parsed : fallback
}

let cachedPlans: PricingPlan[] | null = null

function readPlanCount(): number {
  const explicit = parseEnvInt(process.env.PRICING_PLAN_COUNT, 0)
  if (explicit > 0) return Math.min(explicit, MAX_PLAN_SCAN)

  let detected = 0
  for (let i = 1; i <= MAX_PLAN_SCAN; i++) {
    const hasAny =
      process.env[`PRICING_PLAN_${i}_NAME`] ??
      process.env[`PRICING_PLAN_${i}_PRICE_USD`] ??
      process.env[`PRICING_PLAN_${i}_FEATURES`]
    if (!hasAny) break
    detected = i
  }
  return detected
}

function defaultPlans(): PricingPlan[] {
  return [
    {
      index: 1,
      name: 'Free',
      description: 'Universal cloud sync and the full private vault.',
      priceUsd: 0,
      ledgerKey: 'FREE',
    },
    {
      index: 2,
      name: 'Pro',
      description: '20x API speed, in-app AI agents and unlimited agent keys.',
      priceUsd: 10,
      ledgerKey: 'PRO',
    },
    {
      index: 3,
      name: 'Teams',
      description:
        'Flat $50/mo for the whole team — granular collaborator keys, Security Manager, and unlimited seats.',
      priceUsd: 50,
      ledgerKey: 'TEAMS',
    },
  ]
}

export function getPricingPlans(): PricingPlan[] {
  if (cachedPlans) return cachedPlans

  const count = readPlanCount()
  if (count === 0) {
    cachedPlans = defaultPlans()
    return cachedPlans
  }

  const plans: PricingPlan[] = []
  for (let i = 1; i <= count; i++) {
    plans.push({
      index: i,
      name: process.env[`PRICING_PLAN_${i}_NAME`]?.trim() || `Plan ${i}`,
      description: process.env[`PRICING_PLAN_${i}_DESCRIPTION`]?.trim() || '',
      priceUsd: parseEnvInt(process.env[`PRICING_PLAN_${i}_PRICE_USD`], 0),
      ledgerKey: (process.env[`PRICING_PLAN_${i}_LEDGER`]?.trim() || `PLAN${i}`).toUpperCase(),
    })
  }

  cachedPlans = plans
  return plans
}

export function getPricingPlanByLedger(ledgerKey: string): PricingPlan | undefined {
  const key = String(ledgerKey || '')
    .trim()
    .toUpperCase()
  return getPricingPlans().find((plan) => plan.ledgerKey === key)
}

/**
 * Accepts `PRO`, `PRO_MONTH`, `PRO_YEAR`, `TEAMS`, ... and resolves the
 * priced ledger. Free and unknown ledgers return null — they cannot check out.
 */
export function resolveCheckoutPlan(planId: string): ResolvedPlan | null {
  const raw = String(planId || '')
    .trim()
    .toUpperCase()
    .replace(/_MONTH$/, '')
    .replace(/_YEAR$/, '')
  if (!raw) return null
  const plan = getPricingPlanByLedger(raw)
  if (!plan || plan.priceUsd <= 0) return null
  return { planId, ledgerKey: plan.ledgerKey, priceUsd: plan.priceUsd }
}

/** Months implied by a plan id suffix when the caller omits an explicit count. */
export function monthsFromPlanId(planId: string): number {
  return String(planId || '')
    .trim()
    .toUpperCase()
    .includes('_YEAR')
    ? 12
    : 1
}

function monthlyPrice(tier: string): number {
  const plan = resolveCheckoutPlan(tier)
  return plan ? plan.priceUsd : 0
}

const CARD_YEARLY_MONTHS_CHARGED = 10.5

export function calculateTotalSubscriptionPrice(
  tier: string,
  months: number,
  method: 'CRYPTO' | 'CARD' = 'CRYPTO',
): number {
  const monthly = monthlyPrice(tier)
  if (months >= 12) {
    const years = Math.floor(months / 12)
    const remainingMonths = months % 12
    const yearlyUnits = method === 'CARD' ? CARD_YEARLY_MONTHS_CHARGED : 10
    const total = years * yearlyUnits * monthly + remainingMonths * monthly
    return Math.round(total * 100) / 100
  }
  return Math.round(monthly * Math.max(1, months) * 100) / 100
}
