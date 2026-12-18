import { Kelviq, environmentFromEnv } from '@kelviq/node-sdk'

let cachedClient: Kelviq | null = null
const planProductIdCache = new Map<string, string>()
const KELVIQ_REQUEST_TIMEOUT_MS = 20_000

export const KELVIQ_TEAM_EXTRA_SEATS_FEATURE = 'extra-seats'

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

function kelviqApiBase(): string {
  const environment = environmentFromEnv(process.env.KELVIQ_ENV)
  const host =
    environment === 'sandbox' ? 'https://sandboxapi.kelviq.com' : 'https://api.kelviq.com'
  return `${host}/api/v1`
}

function readErrorMessage(record: Record<string, unknown>): string {
  for (const key of ['detail', 'message', 'error']) {
    const value = record[key]
    if (typeof value === 'string' && value.trim()) return value.trim()
  }
  return ''
}

async function kelviqApiRequest<T>(
  method: 'GET' | 'POST' | 'PATCH',
  path: string,
  body?: Record<string, unknown>,
): Promise<T> {
  const token = process.env.KELVIQ_SERVER_API_KEY?.trim()
  if (!token) throw new Error('KELVIQ_SERVER_API_KEY is not configured')
  const headers: Record<string, string> = {
    Authorization: `Bearer ${token}`,
    Accept: 'application/json',
  }
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  const response = await fetch(`${kelviqApiBase()}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(KELVIQ_REQUEST_TIMEOUT_MS),
  })
  const text = await response.text()
  let payload: unknown = {}
  if (text) {
    try {
      payload = JSON.parse(text)
    } catch {
      payload = text
    }
  }
  if (!response.ok) {
    const record =
      payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : {}
    const message = readErrorMessage(record) || (typeof payload === 'string' ? payload : '')
    throw new Error(
      `Kelviq API ${method} ${path} failed (${response.status})${message ? `: ${message.slice(0, 300)}` : ''}`,
    )
  }
  return payload as T
}

function extractKelviqResults<T>(payload: unknown): T[] {
  if (Array.isArray(payload)) return payload as T[]
  if (payload && typeof payload === 'object') {
    const record = payload as Record<string, unknown>
    if (Array.isArray(record.results)) return record.results as T[]
  }
  return []
}

async function kelviqPlanProductId(planIdentifier: string): Promise<string> {
  const cached = planProductIdCache.get(planIdentifier)
  if (cached) return cached
  const plan = await kelviqApiRequest<Record<string, unknown>>(
    'GET',
    `/catalog/plans/${encodeURIComponent(planIdentifier)}/`,
  )
  const product =
    plan.product && typeof plan.product === 'object'
      ? (plan.product as Record<string, unknown>)
      : {}
  const productId = typeof product.id === 'string' ? product.id.trim() : ''
  if (!productId) throw new Error(`Kelviq plan "${planIdentifier}" has no product id`)
  planProductIdCache.set(planIdentifier, productId)
  return productId
}

type KelviqDiscountRecord = {
  id?: string
  code?: string
  discountType?: string
  percentageOff?: number | null
  isActive?: boolean
}

async function findKelviqDiscountByCode(code: string): Promise<KelviqDiscountRecord | null> {
  const response = await kelviqApiRequest<Record<string, unknown>>(
    'GET',
    `/discount/?search=${encodeURIComponent(code)}&page_size=100`,
  )
  const rows = extractKelviqResults<KelviqDiscountRecord>(response)
  return rows.find((row) => String(row.code ?? '').toUpperCase() === code) ?? null
}

function buildKelviqDiscountCode(couponId: string): string {
  const sanitized = couponId.replace(/[^A-Za-z0-9]/g, '').toUpperCase()
  if (!sanitized) return ''
  if (sanitized.length <= 32) return sanitized
  let hash = 0x811c9dc5
  for (let i = 0; i < sanitized.length; i += 1) {
    hash ^= sanitized.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193) >>> 0
  }
  return `${sanitized.slice(0, 24)}${hash.toString(16).toUpperCase().padStart(8, '0')}`
}

export type KelviqDiscountInput = {
  couponId: string
  couponTitle?: string | null
  planIdentifier: string
  discountPercent: number
  redemptionLimit: number
  redemptionCount: number
  expiresAt?: string | null
}

/**
 * Kelviq discounts require integer percentages and uppercase alphanumeric
 * codes. Mirror each local coupon as a deterministic one-time discount code
 * restricted to the selected plan so the provider charges exactly what the
 * app registered as the expected checkout amount.
 */
export async function ensureKelviqDiscountCode(input: KelviqDiscountInput): Promise<string> {
  const rawPercent = Number(input.discountPercent)
  const percentageOff = Math.round(rawPercent)
  if (
    !Number.isFinite(rawPercent) ||
    rawPercent <= 0 ||
    rawPercent >= 100 ||
    Math.abs(rawPercent - percentageOff) > 1e-6
  ) {
    throw new Error('Kelviq discounts support whole percentages between 1 and 99.')
  }
  const code = buildKelviqDiscountCode(input.couponId)
  if (!code) throw new Error('Coupon id cannot be represented as a Kelviq discount code.')

  const existing = await findKelviqDiscountByCode(code)
  if (existing) {
    if (
      existing.discountType !== 'PERCENTAGE' ||
      Number(existing.percentageOff) !== percentageOff
    ) {
      throw new Error(`Kelviq discount code conflict for coupon ${input.couponId}.`)
    }
    if (existing.isActive === false && existing.id) {
      await kelviqApiRequest('PATCH', `/discount/${encodeURIComponent(existing.id)}/`, {
        isActive: true,
      })
    }
    return code
  }

  const productId = await kelviqPlanProductId(input.planIdentifier)
  const expiresMs = input.expiresAt ? new Date(input.expiresAt).getTime() : Number.NaN
  const redeemBy =
    Number.isFinite(expiresMs) && expiresMs > Date.now()
      ? new Date(expiresMs).toISOString()
      : undefined
  const redemptionLimit = Math.max(1, Math.floor(Number(input.redemptionLimit) || 1))
  const redemptionCount = Math.max(0, Math.floor(Number(input.redemptionCount) || 0))
  const maxRedemptions = Math.max(1, redemptionLimit - redemptionCount)
  const fallbackName = `Kylrix coupon ${input.couponId.slice(0, 8)}`
  const name = (input.couponTitle?.trim() || fallbackName).slice(0, 120)

  try {
    await kelviqApiRequest('POST', '/discount/', {
      discountType: 'PERCENTAGE',
      name,
      code,
      percentageOff,
      duration: 'ONCE',
      maxRedemptions,
      appliesTo: [{ product: productId, plans: [input.planIdentifier] }],
      isActive: true,
      ...(redeemBy ? { redeemBy } : {}),
    })
  } catch (error) {
    const raced = await findKelviqDiscountByCode(code).catch(() => null)
    if (raced && pushedDiscountMatches(raced, percentageOff)) return code
    throw error
  }
  return code
}

function pushedDiscountMatches(
  discount: KelviqDiscountRecord,
  percentageOff: number,
): boolean {
  return discount.discountType === 'PERCENTAGE' && Number(discount.percentageOff) === percentageOff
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

  const effectiveMonths =
    Number.isFinite(months) && months > 0
      ? months
      : normalized.includes('YEAR')
        ? 12
        : 1
  const chargePeriod: KelviqChargePeriod = effectiveMonths >= 12 ? 'YEARLY' : 'MONTHLY'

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
