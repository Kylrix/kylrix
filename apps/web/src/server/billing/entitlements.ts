import { and, eq, ne, or } from 'drizzle-orm'
import { db } from '../db/client'
import { subscriptions, user, workspaceMembers, workspaces } from '../db/schema'
import {
  LEGACY_TEAM_SEATS_THRESHOLD,
  TEAM_INCLUDED_SEATS,
  normalizeTeamSeats,
} from './pricing-math'
import {
  correctedPeriodEnd,
  loadSubscriptionPlanHints,
  readPlanHint,
} from './period'
import type { SubscriptionPlanHint } from './period'

export const FREE_WORKSPACE_LIMIT = 3
export const FREE_WORKSPACE_MEMBER_LIMIT = 2
export const PRO_WORKSPACE_MEMBER_LIMIT = 3
export const FREE_AGENT_KEY_LIMIT = 1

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

function subscriptionExpiry(
  row: typeof subscriptions.$inferSelect,
  hint?: SubscriptionPlanHint,
): string | null {
  const meta = billingMeta(row.metadata)
  const candidates = [row.currentPeriodEnd, meta.expiresAt, meta.currentPeriodEnd]
  let latest = Number.NEGATIVE_INFINITY
  for (const candidate of candidates) {
    if (typeof candidate !== 'string' || !candidate) continue
    const ms = new Date(candidate).getTime()
    if (Number.isFinite(ms) && ms > latest) latest = ms
  }
  const currentPeriodEnd = Number.isFinite(latest) ? new Date(latest).toISOString() : null
  const metaHint = readPlanHint(row.metadata)
  const planId = metaHint?.planId || hint?.planId || null
  const months = metaHint?.months ?? hint?.months ?? null
  const currentPeriodStart =
    row.currentPeriodStart ??
    (typeof meta.currentPeriodStart === 'string' ? meta.currentPeriodStart : null)
  return correctedPeriodEnd({ currentPeriodEnd, currentPeriodStart, planId, months })
}

function subscriptionTier(
  row: typeof subscriptions.$inferSelect,
  now = Date.now(),
  hint?: SubscriptionPlanHint,
): EntitlementTier {
  if (String(row.status).trim().toLowerCase() !== 'active') return 'FREE'
  const meta = billingMeta(row.metadata)
  let tier = normalizeBillingTier(row.tier)
  if (tier === 'FREE') tier = normalizeBillingTier(row.plan)
  if (tier === 'FREE') tier = normalizeBillingTier(meta.plan ?? meta.planId)
  if (meta.contributorGrant === true) tier = 'CONTRIBUTOR'
  if (tier === 'FREE') return 'FREE'
  if (tier === 'LIFETIME') return 'LIFETIME'
  const expiry = subscriptionExpiry(row, hint)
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

type BillingState = {
  tier: EntitlementTier
  expiresAt: string | null
  seats: number | null
  emailVerified: boolean
}

async function resolveUserBillingState(userId: string): Promise<BillingState> {
  const now = Date.now()
  let tier: EntitlementTier = 'FREE'
  let expiresAt: string | null = null
  let teamSeats: number | null = null
  let legacyUnlimitedSeats = false

  const userRow = (
    await db
      .select({
        isContributor: user.isContributor,
        lastChecked: user.contributorLastCheckedAt,
        emailVerified: user.emailVerified,
      })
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
  const needsPlanHints = subs.some((sub) => {
    if (String(sub.status).trim().toLowerCase() !== 'active') return false
    const metaHint = readPlanHint(sub.metadata)
    return !metaHint?.planId
  })
  const planHints: Map<string, SubscriptionPlanHint> = needsPlanHints
    ? await loadSubscriptionPlanHints(userId)
    : new Map()
  for (const sub of subs) {
    const hint = planHints.get(sub.id)
    const subTier = subscriptionTier(sub, now, hint)
    if (subTier === 'FREE') continue
    const subExpiry = subTier === 'LIFETIME' ? null : subscriptionExpiry(sub, hint)
    if (subTier === 'TEAMS') {
      const rawSeats = Number(sub.seats ?? 1)
      if (!Number.isFinite(rawSeats) || rawSeats < LEGACY_TEAM_SEATS_THRESHOLD) {
        legacyUnlimitedSeats = true
      } else {
        teamSeats = Math.max(teamSeats ?? 0, normalizeTeamSeats(rawSeats))
      }
    }
    const outranks = tier === 'FREE' || TIER_RANK[subTier] > TIER_RANK[tier]
    if (outranks) {
      tier = subTier
      expiresAt = subExpiry
    } else if (subTier === tier && subExpiry) {
      const currentMs = expiresAt ? new Date(expiresAt).getTime() : Number.NEGATIVE_INFINITY
      if (new Date(subExpiry).getTime() > currentMs) expiresAt = subExpiry
    }
  }

  const seats = tier === 'TEAMS' ? (legacyUnlimitedSeats ? null : teamSeats) : null
  return { tier, expiresAt, seats, emailVerified: Boolean(userRow?.emailVerified) }
}

export async function resolveUserBillingTier(
  userId: string,
): Promise<{ tier: EntitlementTier; expiresAt: string | null }> {
  const { tier, expiresAt } = await resolveUserBillingState(userId)
  return { tier, expiresAt }
}

export type EntitlementPlanContext = {
  tier: EntitlementTier
  expiresAt: string | null
  seats: number | null
  proAccess: boolean
  teamsAccess: boolean
  selfHosted: boolean
  emailVerified: boolean
}

export class PlanLimitError extends Error {
  readonly status = 402
  readonly code: string
  constructor(message: string, code = 'plan_limit') {
    super(message)
    this.name = 'PlanLimitError'
    this.code = code
  }
}

export function assertProFeature(context: EntitlementPlanContext, label: string): void {
  if (context.selfHosted || context.proAccess) return
  throw new PlanLimitError(`${label} is available on the Pro and Teams plans.`, 'pro_plan_required')
}

export function workspaceMemberLimit(context: EntitlementPlanContext): number | null {
  if (context.selfHosted) return null
  if (context.teamsAccess) return context.seats
  if (context.proAccess) return PRO_WORKSPACE_MEMBER_LIMIT
  return FREE_WORKSPACE_MEMBER_LIMIT
}

function freePlanContext(): EntitlementPlanContext {
  return {
    tier: 'FREE',
    expiresAt: null,
    seats: null,
    proAccess: false,
    teamsAccess: false,
    selfHosted: false,
    emailVerified: true,
  }
}

type PlanContextCacheEntry = { value: EntitlementPlanContext; expiresAt: number }
const planContextCache = new Map<string, PlanContextCacheEntry>()
const PLAN_CONTEXT_CACHE_TTL_MS = 30_000

export function invalidateUserPlanContext(userId?: string): void {
  if (userId) {
    planContextCache.delete(userId)
    return
  }
  planContextCache.clear()
}

export async function resolveUserPlanContext(userId: string): Promise<EntitlementPlanContext> {
  if (!userId) return freePlanContext()
  if (selfHostedUnlockEnabled()) {
    return {
      tier: 'TEAMS',
      expiresAt: null,
      seats: null,
      proAccess: true,
      teamsAccess: true,
      selfHosted: true,
      emailVerified: true,
    }
  }
  const now = Date.now()
  const cached = planContextCache.get(userId)
  if (cached && cached.expiresAt > now) return cached.value
  try {
    const state = await resolveUserBillingState(userId)
    const value: EntitlementPlanContext = {
      tier: state.tier,
      expiresAt: state.expiresAt,
      seats: state.seats,
      proAccess: state.tier !== 'FREE',
      teamsAccess: tierHasTeamsFeatures(state.tier),
      selfHosted: false,
      emailVerified: state.emailVerified,
    }
    if (planContextCache.size > 5_000) {
      for (const [key, entry] of planContextCache) {
        if (entry.expiresAt <= now) planContextCache.delete(key)
      }
    }
    planContextCache.set(userId, { value, expiresAt: now + PLAN_CONTEXT_CACHE_TTL_MS })
    return value
  } catch {
    return freePlanContext()
  }
}

export async function assertCanCreateWorkspace(userId: string): Promise<void> {
  const context = await resolveUserPlanContext(userId)
  if (context.selfHosted || context.proAccess) return
  const owned = await db
    .select({ id: workspaces.id })
    .from(workspaces)
    .where(
      and(
        or(eq(workspaces.creatorId, userId), eq(workspaces.ownerId, userId)),
        ne(workspaces.id, userId),
      ),
    )
  if (owned.length >= FREE_WORKSPACE_LIMIT) {
    throw new PlanLimitError(
      `Free accounts can own up to ${FREE_WORKSPACE_LIMIT} workspaces. Upgrade to Pro for unlimited workspaces.`,
      'workspace_limit_reached',
    )
  }
}

export async function assertWorkspaceMemberCapacity(
  workspaceOwnerId: string,
  workspaceId: string,
): Promise<void> {
  const context = await resolveUserPlanContext(workspaceOwnerId)
  const limit = workspaceMemberLimit(context)
  if (limit === null) return
  const members = await db
    .select({ id: workspaceMembers.id })
    .from(workspaceMembers)
    .where(eq(workspaceMembers.workspaceId, workspaceId))
  if (members.length >= limit) {
    const message = context.proAccess && !context.teamsAccess
      ? `Pro workspaces include up to ${limit} people total (owner + ${limit - 1} member${limit - 1 === 1 ? '' : 's'}). Upgrade to Teams for up to ${TEAM_INCLUDED_SEATS} seats total, roles, and audit logs.`
      : context.teamsAccess
        ? `This Team plan includes ${limit} seats total (owner included). Add more seats on Team billing to invite more members.`
        : `Free workspaces include up to ${limit} people total (owner + 1 member). Upgrade to Pro for up to ${PRO_WORKSPACE_MEMBER_LIMIT} people (owner + ${PRO_WORKSPACE_MEMBER_LIMIT - 1}), or Teams for more seats.`
    throw new PlanLimitError(message, 'workspace_seat_limit')
  }
}

export async function userHasTeamsAccess(userId: string): Promise<boolean> {
  if (!userId) return false
  return (await resolveUserPlanContext(userId)).teamsAccess
}
