import {
  calculatePlanTotalUsd,
  normalizeTeamSeats,
  PRO_PRICE_USD,
  TEAMS_BASE_PRICE_USD,
} from './pricing-math'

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
      description: 'Higher API limits, unlimited workspaces and agent keys, background flows, and managed AI agents.',
      priceUsd: PRO_PRICE_USD,
      ledgerKey: 'PRO',
    },
    {
      index: 3,
      name: 'Teams',
      description:
        'Team workspace from $60/mo with 5 seats total including the owner (+$10/mo per extra seat) — shared vaults, roles, audit logs, Security Manager, and collaborator keys.',
      priceUsd: TEAMS_BASE_PRICE_USD,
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

export function calculateTotalSubscriptionPrice(
  tier: string,
  months: number,
  _method: 'CRYPTO' | 'CARD' = 'CRYPTO',
  seats?: number | null,
): number {
  const plan = resolveCheckoutPlan(tier)
  if (!plan) return 0
  const teamSeats = plan.ledgerKey === 'TEAMS' ? normalizeTeamSeats(seats) : undefined
  return calculatePlanTotalUsd(plan.priceUsd, months, teamSeats)
}
