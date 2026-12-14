import { Kelviq, environmentFromEnv } from '@kelviq/node-sdk'

let cachedClient: Kelviq | null = null

export function isKelviqConfigured(): boolean {
  return Boolean(process.env.KELVIQ_SERVER_API_KEY?.trim())
}

export function getKelviqClient(): Kelviq {
  const accessToken = process.env.KELVIQ_SERVER_API_KEY?.trim()
  if (!accessToken) throw new Error('KELVIQ_SERVER_API_KEY is not configured')
  if (!cachedClient) {
    cachedClient = new Kelviq({
      accessToken,
      environment: environmentFromEnv(process.env.KELVIQ_ENV),
    })
  }
  return cachedClient
}

export type KelviqTier = 'PRO' | 'TEAMS'
export type KelviqChargePeriod = 'MONTHLY' | 'YEARLY'

export type KelviqPlanMapping = {
  planIdentifier: string
  chargePeriod: KelviqChargePeriod
  tier: KelviqTier
  months: number
}

/**
 * Kelviq publishes only the `pro` and `teams` plans, each monthly or yearly.
 * Multi-month prepayment stays crypto-only, so card checkouts collapse to the
 * closest published period.
 */
export function resolveKelviqPlan(planId: string, months = 1): KelviqPlanMapping | null {
  const normalized = String(planId || '').trim().toUpperCase()
  let tier: KelviqTier
  let planIdentifier: string

  if (normalized.startsWith('TEAMS') || normalized === 'TEAM') {
    tier = 'TEAMS'
    planIdentifier = 'teams'
  } else if (normalized.startsWith('PRO')) {
    tier = 'PRO'
    planIdentifier = 'pro'
  } else {
    return null
  }

  const chargePeriod: KelviqChargePeriod =
    normalized.includes('YEAR') || months >= 12 ? 'YEARLY' : 'MONTHLY'

  return {
    planIdentifier,
    chargePeriod,
    tier,
    months: chargePeriod === 'YEARLY' ? 12 : 1,
  }
}

export function tierFromKelviqPlanIdentifier(value: unknown): KelviqTier | null {
  const raw = String(value || '').trim().toLowerCase()
  if (!raw) return null
  if (raw.includes('teams') || raw === 'team') return 'TEAMS'
  if (raw.includes('pro')) return 'PRO'
  return null
}

export function appPlanIdForKelviq(tier: KelviqTier, chargePeriod: KelviqChargePeriod): string {
  return `${tier}_${chargePeriod === 'YEARLY' ? 'YEAR' : 'MONTH'}`
}
