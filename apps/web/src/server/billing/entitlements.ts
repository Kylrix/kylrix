import { eq } from 'drizzle-orm'
import { db } from '../db/client'
import { subscriptions, user } from '../db/schema'

export type EntitlementTier = 'FREE' | 'CONTRIBUTOR' | 'PRO' | 'TEAMS' | 'ORG' | 'LIFETIME'

const TIER_RANK: Record<EntitlementTier, number> = {
  FREE: 0,
  CONTRIBUTOR: 1,
  PRO: 2,
  TEAMS: 3,
  ORG: 4,
  LIFETIME: 5,
}

export function normalizeBillingTier(value: unknown): EntitlementTier {
  const t = String(value ?? '')
    .trim()
    .toUpperCase()
    .replace(/[-\s]+/g, '_')
  if (!t || t === 'FREE' || t === 'BASIC' || t === 'STARTER') return 'FREE'
  if (t.includes('CONTRIBUTOR')) return 'CONTRIBUTOR'
  if (t.includes('LIFETIME')) return 'LIFETIME'
  if (t === 'ORG' || t === 'ORGANIZATION' || t.includes('_ORG') || t.startsWith('ORG_')) return 'ORG'
  if (t === 'TEAM' || t.includes('TEAM')) return 'TEAMS'
  if (t === 'PRO' || t.includes('PRO')) return 'PRO'
  return 'FREE'
}

function billingMeta(raw: string | null): Record<string, unknown> {
  if (!raw) return {}
  try {
    const parsed: unknown = JSON.parse(raw)
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {}
  } catch {
    return {}
  }
}

function subscriptionExpiry(row: typeof subscriptions.$inferSelect): string | null {
  const meta = billingMeta(row.metadata)
  const candidates = [row.currentPeriodEnd, meta.expiresAt, meta.currentPeriodEnd]
  let latest = Number.NEGATIVE_INFINITY
  for (const candidate of candidates) {
    if (typeof candidate !== 'string' || !candidate) continue
    const ms = new Date(candidate).getTime()
    if (Number.isFinite(ms) && ms > latest) latest = ms
  }
  return Number.isFinite(latest) ? new Date(latest).toISOString() : null
}

function subscriptionTier(
  row: typeof subscriptions.$inferSelect,
  now = Date.now(),
): EntitlementTier {
  if (String(row.status).trim().toLowerCase() !== 'active') return 'FREE'
  const meta = billingMeta(row.metadata)
  let tier = normalizeBillingTier(row.tier)
  if (tier === 'FREE') tier = normalizeBillingTier(row.plan)
  if (tier === 'FREE') tier = normalizeBillingTier(meta.plan ?? meta.planId)
  if (meta.contributorGrant === true) tier = 'CONTRIBUTOR'
  if (tier === 'FREE') return 'FREE'
  if (tier === 'LIFETIME') return 'LIFETIME'
  const expiry = subscriptionExpiry(row)
  if (expiry && new Date(expiry).getTime() <= now) return 'FREE'
  return tier
}

export function selfHostedUnlockEnabled(): boolean {
  const flag = (process.env.SELFHOSTED ?? process.env.SELFHOST_MODE ?? '').trim().toLowerCase()
  return ['true', '1', 'yes', 'on'].includes(flag)
}

export function tierHasTeamsFeatures(tier: EntitlementTier): boolean {
  return tier === 'TEAMS' || tier === 'ORG' || tier === 'LIFETIME'
}

export async function resolveUserBillingTier(
  userId: string,
): Promise<{ tier: EntitlementTier; expiresAt: string | null }> {
  const now = Date.now()
  let tier: EntitlementTier = 'FREE'
  let expiresAt: string | null = null

  const userRow = (
    await db
      .select({ isContributor: user.isContributor, lastChecked: user.contributorLastCheckedAt })
      .from(user)
      .where(eq(user.id, userId))
      .limit(1)
  ).at(0)
  if (userRow?.isContributor) {
    const checkedMs = userRow.lastChecked ? new Date(userRow.lastChecked).getTime() : Number.NaN
    const contributorExpiry = Number.isFinite(checkedMs)
      ? new Date(checkedMs + 30 * 24 * 60 * 60 * 1000).toISOString()
      : null
    if (!contributorExpiry || new Date(contributorExpiry).getTime() > now) {
      tier = 'CONTRIBUTOR'
      expiresAt = contributorExpiry
    }
  }

  const subs = await db
    .select()
    .from(subscriptions)
    .where(eq(subscriptions.userId, userId))
    .limit(10)
  for (const sub of subs) {
    const subTier = subscriptionTier(sub, now)
    if (subTier === 'FREE') continue
    const subExpiry = subTier === 'LIFETIME' ? null : subscriptionExpiry(sub)
    const outranks = tier === 'FREE' || TIER_RANK[subTier] > TIER_RANK[tier]
    if (outranks) {
      tier = subTier
      expiresAt = subExpiry
    } else if (subTier === tier && subExpiry) {
      const currentMs = expiresAt ? new Date(expiresAt).getTime() : Number.NEGATIVE_INFINITY
      if (new Date(subExpiry).getTime() > currentMs) expiresAt = subExpiry
    }
  }

  return { tier, expiresAt }
}

type TeamsCacheEntry = { value: boolean; expiresAt: number }
const teamsAccessCache = new Map<string, TeamsCacheEntry>()
const TEAMS_CACHE_TTL_MS = 30_000

export async function userHasTeamsAccess(userId: string): Promise<boolean> {
  if (!userId) return false
  if (selfHostedUnlockEnabled()) return true
  const now = Date.now()
  const cached = teamsAccessCache.get(userId)
  if (cached && cached.expiresAt > now) return cached.value
  try {
    const { tier } = await resolveUserBillingTier(userId)
    const value = tierHasTeamsFeatures(tier)
    if (teamsAccessCache.size > 5_000) {
      for (const [key, entry] of teamsAccessCache) {
        if (entry.expiresAt <= now) teamsAccessCache.delete(key)
      }
    }
    teamsAccessCache.set(userId, { value, expiresAt: now + TEAMS_CACHE_TTL_MS })
    return value
  } catch {
    return false
  }
}
