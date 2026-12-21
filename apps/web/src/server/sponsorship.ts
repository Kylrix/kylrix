import { ulid } from '@kylrix/protocol'
import { createServerFn } from '@tanstack/react-start'
import { getRequestHeaders } from '@tanstack/react-start/server'
import { and, desc, eq } from 'drizzle-orm'
import { auth } from './auth'
import { db, schema } from './db/client'
import { resolveCryptoBillingAdapter } from './billing/providers'
import { registerPendingCheckout } from './billing/pending'
import { resolveBillingNotifyUrl, resolveBillingSuccessUrl } from './billing/urls'

export type BadgeTier = 'supporter' | 'patron' | 'builder' | 'sovereign' | 'custom'

export type BadgeDefinition = {
  id: string
  tier: BadgeTier
  name: string
  description: string
  minAmountUsd: number
  icon: string
  color: string
}

export const SPONSOR_BADGE_DEFINITIONS: Record<string, BadgeDefinition> = {
  sponsor_supporter: {
    id: 'sponsor_supporter',
    tier: 'supporter',
    name: 'Kylrix Supporter',
    description: 'Backed the open-source mission with community support.',
    minAmountUsd: 5,
    icon: 'heart',
    color: '#EC4899',
  },
  sponsor_patron: {
    id: 'sponsor_patron',
    tier: 'patron',
    name: 'Sovereign Patron',
    description: 'Empowers ongoing development and independent infrastructure.',
    minAmountUsd: 25,
    icon: 'sparkles',
    color: '#6366F1',
  },
  sponsor_builder: {
    id: 'sponsor_builder',
    tier: 'builder',
    name: 'Ecosystem Builder',
    description: 'Major backer accelerating core features and protocol research.',
    minAmountUsd: 100,
    icon: 'hammer',
    color: '#10B981',
  },
  sponsor_sovereign: {
    id: 'sponsor_sovereign',
    tier: 'sovereign',
    name: 'Founding Sponsor',
    description: 'Top-tier founding sponsor securing long-term development.',
    minAmountUsd: 500,
    icon: 'crown',
    color: '#F59E0B',
  },
}

export function resolveBadgeForAmount(amountUsd: number): BadgeDefinition | null {
  if (amountUsd >= 500) return SPONSOR_BADGE_DEFINITIONS.sponsor_sovereign
  if (amountUsd >= 100) return SPONSOR_BADGE_DEFINITIONS.sponsor_builder
  if (amountUsd >= 25) return SPONSOR_BADGE_DEFINITIONS.sponsor_patron
  if (amountUsd >= 5) return SPONSOR_BADGE_DEFINITIONS.sponsor_supporter
  return null
}

export type Sponsorship = {
  id: string
  userId: string | null
  sponsorName: string | null
  sponsorUrl: string | null
  sponsorMessage: string | null
  amount: number
  currency: string
  provider: string
  tier: string
  status: string
  txHash: string | null
  isPublic: boolean
  isAnonymous: boolean
  createdAt: string
}

export type UserBadge = {
  id: string
  badgeId: string
  tier: string | null
  name: string
  description: string | null
  icon: string | null
  awardedAt: string | null
  sponsorshipId: string | null
}

function sanitizeSponsorText(raw: string | null | undefined, max: number): string | null {
  const value = typeof raw === 'string' ? raw.trim().slice(0, max) : ''
  return value || null
}

function sanitizeSponsorUrl(raw: string | null | undefined): string | null {
  const trimmed = typeof raw === 'string' ? raw.trim().slice(0, 300) : ''
  if (!trimmed) return null
  const hasScheme = /^[a-z][a-z0-9+.-]*:/i.test(trimmed)
  if (hasScheme && !/^https?:\/\//i.test(trimmed)) return null
  if (trimmed.startsWith('//')) return null
  const candidate = hasScheme ? trimmed : `https://${trimmed}`
  try {
    const parsed = new URL(candidate)
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null
    return parsed.toString().slice(0, 300)
  } catch {
    return null
  }
}

export async function listPublicSponsors(limit = 60): Promise<Sponsorship[]> {
  try {
    const rows = await db
      .select()
      .from(schema.sponsorships)
      .where(
        and(eq(schema.sponsorships.status, 'completed'), eq(schema.sponsorships.isPublic, 1)),
      )
      .orderBy(desc(schema.sponsorships.createdAt))
      .limit(limit)

    return rows.map((row) => ({
      id: row.id,
      userId: row.userId,
      sponsorName: sanitizeSponsorText(row.sponsorName, 120),
      sponsorUrl: sanitizeSponsorUrl(row.sponsorUrl),
      sponsorMessage: sanitizeSponsorText(row.sponsorMessage, 500),
      amount: Number.parseFloat(row.amount) || 0,
      currency: row.currency ?? 'USD',
      provider: row.provider ?? 'crypto',
      tier: row.tier,
      status: row.status ?? 'completed',
      txHash: row.txHash,
      isPublic: row.isPublic === 1,
      isAnonymous: row.isAnonymous === 1,
      createdAt: row.createdAt ?? '',
    }))
  } catch (error) {
    console.warn('[Sponsorship] Failed to list public sponsors', error)
    return []
  }
}

export async function getUserBadges(userId: string): Promise<UserBadge[]> {
  if (!userId) return []
  try {
    const rows = await db
      .select()
      .from(schema.userBadges)
      .where(eq(schema.userBadges.userId, userId))
      .orderBy(desc(schema.userBadges.awardedAt))
      .limit(20)

    return rows.map((row) => ({
      id: row.id,
      badgeId: row.badgeId,
      tier: row.tier,
      name: row.name,
      description: row.description,
      icon: row.icon,
      awardedAt: row.awardedAt,
      sponsorshipId: row.sponsorshipId,
    }))
  } catch (error) {
    console.warn('[Sponsorship] Failed to load user badges', error)
    return []
  }
}

export async function awardBadgeToUser(input: {
  userId: string
  tier: string
  amountUsd: number
  sponsorshipId: string
}): Promise<void> {
  const badgeDef =
    resolveBadgeForAmount(input.amountUsd) ??
    Object.values(SPONSOR_BADGE_DEFINITIONS).find((entry) => entry.tier === input.tier) ??
    SPONSOR_BADGE_DEFINITIONS.sponsor_supporter

  const now = new Date().toISOString()
  try {
    const existing = await db
      .select()
      .from(schema.userBadges)
      .where(
        and(
          eq(schema.userBadges.userId, input.userId),
          eq(schema.userBadges.badgeId, badgeDef.id),
        ),
      )
      .limit(1)

    const current = existing.at(0)
    if (current) {
      await db
        .update(schema.userBadges)
        .set({
          awardedAt: now,
          sponsorshipId: input.sponsorshipId || current.sponsorshipId,
          isPublic: 1,
        })
        .where(eq(schema.userBadges.id, current.id))
      return
    }

    await db.insert(schema.userBadges).values({
      id: ulid(),
      userId: input.userId,
      badgeId: badgeDef.id,
      badgeType: 'sponsor',
      tier: badgeDef.tier,
      name: badgeDef.name,
      description: badgeDef.description,
      icon: badgeDef.icon,
      isPublic: 1,
      awardedAt: now,
      sponsorshipId: input.sponsorshipId,
      metadata: JSON.stringify({ amountUsd: input.amountUsd, accent: badgeDef.color }),
    })
  } catch (error) {
    console.error('[Sponsorship] Failed to award badge', error)
  }
}

export async function recordCompletedSponsorship(input: {
  userId: string | null
  sponsorName: string | null
  sponsorUrl: string | null
  sponsorEmail: string | null
  sponsorMessage: string | null
  amount: number
  provider: string
  tier: string
  txHash: string
  isPublic: boolean
  isAnonymous: boolean
  metadata?: Record<string, unknown>
}): Promise<Sponsorship> {
  const resolvedTier =
    resolveBadgeForAmount(input.amount)?.tier ?? (input.tier || 'supporter')
  const now = new Date().toISOString()
  const id = ulid()

  await db.insert(schema.sponsorships).values({
    id,
    userId: input.userId,
    sponsorName:
      sanitizeSponsorText(input.sponsorName, 120) ||
      (input.isAnonymous ? 'Anonymous Supporter' : null),
    sponsorUrl: sanitizeSponsorUrl(input.sponsorUrl),
    sponsorEmail: input.sponsorEmail,
    sponsorMessage: sanitizeSponsorText(input.sponsorMessage, 500),
    amount: String(input.amount),
    currency: 'USD',
    provider: input.provider,
    tier: resolvedTier,
    status: 'completed',
    txHash: input.txHash,
    isPublic: input.isPublic ? 1 : 0,
    isAnonymous: input.isAnonymous ? 1 : 0,
    badgeAward: input.userId ? 1 : 0,
    metadata: input.metadata ? JSON.stringify(input.metadata) : null,
    createdAt: now,
  })

  if (input.userId) {
    await awardBadgeToUser({
      userId: input.userId,
      tier: resolvedTier,
      amountUsd: input.amount,
      sponsorshipId: id,
    })
  }

  return {
    id,
    userId: input.userId,
    sponsorName: sanitizeSponsorText(input.sponsorName, 120),
    sponsorUrl: sanitizeSponsorUrl(input.sponsorUrl),
    sponsorMessage: sanitizeSponsorText(input.sponsorMessage, 500),
    amount: input.amount,
    currency: 'USD',
    provider: input.provider,
    tier: resolvedTier,
    status: 'completed',
    txHash: input.txHash,
    isPublic: input.isPublic,
    isAnonymous: input.isAnonymous,
    createdAt: now,
  }
}

export type SponsorPageData = {
  sponsors: Sponsorship[]
  badges: UserBadge[]
  viewerName: string | null
  signedIn: boolean
}

export const getSponsorPageData = createServerFn({ method: 'GET' }).handler(
  async (): Promise<SponsorPageData> => {
    const session = await auth.api.getSession({ headers: getRequestHeaders() })
    const [sponsors, badges] = await Promise.all([
      listPublicSponsors(60),
      session ? getUserBadges(session.user.id) : Promise.resolve([]),
    ])
    return {
      sponsors,
      badges,
      viewerName: session?.user.name ?? null,
      signedIn: Boolean(session),
    }
  },
)

type SponsorshipCheckoutInput = {
  amountUsd: number
  tier: string
  sponsorName: string | null
  sponsorUrl: string | null
  sponsorMessage: string | null
  isPublic: boolean
  isAnonymous: boolean
  method: string
}

export type SponsorshipCheckoutResult =
  | { ok: true; url: string }
  | { ok: false; error: string }

function readStringField(input: Record<string, unknown>, key: string): string | null {
  const value = input[key]
  if (typeof value === 'string' && value.trim()) return value.trim()
  return null
}

function validateSponsorshipCheckoutInput(input: unknown): SponsorshipCheckoutInput {
  const record = typeof input === 'object' && input !== null ? (input as Record<string, unknown>) : {}
  const amount = typeof record.amountUsd === 'number' ? record.amountUsd : Number.parseFloat(String(record.amountUsd ?? ''))
  return {
    amountUsd: Number.isFinite(amount) ? amount : 0,
    tier: (readStringField(record, 'tier') ?? '').toLowerCase(),
    sponsorName: sanitizeSponsorText(readStringField(record, 'sponsorName'), 120),
    sponsorUrl: sanitizeSponsorUrl(readStringField(record, 'sponsorUrl')),
    sponsorMessage: sanitizeSponsorText(readStringField(record, 'sponsorMessage'), 500),
    isPublic: record.isPublic !== false,
    isAnonymous: record.isAnonymous === true,
    method: (readStringField(record, 'method') ?? 'CRYPTO').toUpperCase(),
  }
}

export const createSponsorshipCheckout = createServerFn({ method: 'POST' })
  .validator(validateSponsorshipCheckoutInput)
  .handler(async ({ data }): Promise<SponsorshipCheckoutResult> => {
    if (data.amountUsd < 1) {
      return { ok: false, error: 'Minimum sponsorship amount is $1.00 USD.' }
    }
    if (data.amountUsd > 100_000) {
      return { ok: false, error: 'That amount is larger than we can process here.' }
    }
    if (data.method === 'CARD') {
      return { ok: false, error: 'Crypto is the only supported payment method for sponsorships.' }
    }

    let adapter
    try {
      adapter = resolveCryptoBillingAdapter()
    } catch {
      return { ok: false, error: 'Sponsorship checkout is not configured on this deployment.' }
    }
    if (adapter.id === 'stub') {
      return { ok: false, error: 'Sponsorship checkout is not configured on this deployment.' }
    }

    const session = await auth.api.getSession({ headers: getRequestHeaders() })
    const userId = session?.user.id ?? 'guest_sponsor'
    const resolvedTier = resolveBadgeForAmount(data.amountUsd)?.tier ?? 'supporter'
    const planId = `SPONSOR_${resolvedTier.toUpperCase()}`
    const safeName = data.isAnonymous ? 'Anonymous' : data.sponsorName || session?.user.name || null
    const sponsorEmail = session?.user.email ?? null

    const notify = new URL(resolveBillingNotifyUrl())
    notify.searchParams.set('order_id', userId)
    notify.searchParams.set('plan_id', planId)
    notify.searchParams.set('is_sponsorship', '1')
    notify.searchParams.set('tier', resolvedTier)

    const redirect = new URL(resolveBillingSuccessUrl())
    redirect.searchParams.set('order_id', userId)
    redirect.searchParams.set('sponsor', '1')

    const couponMeta = JSON.stringify({
      isSponsorship: true,
      tier: resolvedTier,
      isPublic: data.isPublic,
      isAnonymous: data.isAnonymous,
      sponsorUrl: data.sponsorUrl,
      sponsorEmail,
    })

    try {
      const checkout = await adapter.createCheckoutSession({
        planId,
        userId,
        countryCode: 'US',
        months: 1,
        email: sponsorEmail ?? undefined,
        amountUsd: data.amountUsd,
        notifyUrl: notify.toString(),
        redirectUrl: redirect.toString(),
        options: { couponId: couponMeta },
      })

      await registerPendingCheckout({
        paymentId: checkout.id,
        providerAdapterId: adapter.id,
        payerUserId: userId,
        planId,
        months: 1,
        countryCode: 'US',
        expectedAmountUsd: data.amountUsd,
        giftRecipientId: null,
        giftRecipientName: safeName,
        giftMessage: data.sponsorMessage,
        couponId: couponMeta,
      })

      return { ok: true, url: checkout.url }
    } catch (error) {
      console.error('[Sponsorship] Checkout start failed', error)
      return { ok: false, error: 'Could not start sponsorship checkout. Please try again.' }
    }
  })
