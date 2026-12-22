import { ulid } from '@kylrix/protocol'
import { createServerFn } from '@tanstack/react-start'
import { getRequestHeaders } from '@tanstack/react-start/server'
import { and, desc, eq, gt, isNull, lt, or, sql } from 'drizzle-orm'
import { auth } from '../auth'
import { db, schema } from '../db/client'
import { activatePaidSubscription } from './fulfillment'
import { normalizePlanMonths } from './period'

type CouponRow = typeof schema.coupons.$inferSelect

export type CouponOffer = {
  couponId: string
  discountPercent: number
  planId: string
  months: number
  isLifetime: boolean
  targetUserId: string | null
}

export type CouponCheck =
  | ({ ok: true; alreadyClaimed: boolean; requiresPayment: boolean } & CouponOffer)
  | { ok: false; error: string }

export type CouponClaim =
  | ({
      ok: true
      alreadyClaimed: boolean
      requiresPayment: boolean
      subscriptionId?: string
      currentPeriodEnd?: string
    } & CouponOffer)
  | { ok: false; error: string }

export type ValidatedCoupon = {
  row: CouponRow
  metadata: Record<string, unknown>
  offer: CouponOffer
  alreadyClaimed: boolean
  redemptionLimit: number
  redemptionCount: number
}

export type MyCoupon = {
  couponId: string
  title: string | null
  discountPercent: number
  months: number
  planId: string
  isLifetime: boolean
  createdAt: string | null
  expiresAt: string | null
}

function parseMetadata(raw: string | null): Record<string, unknown> {
  if (!raw) return {}
  try {
    const parsed: unknown = JSON.parse(raw)
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {}
  } catch {
    return {}
  }
}

function nestedGift(metadata: Record<string, unknown>): Record<string, unknown> {
  const gift = metadata.gift
  return gift && typeof gift === 'object' ? (gift as Record<string, unknown>) : {}
}

function positiveInt(value: unknown, fallback: number): number {
  const parsed = typeof value === 'number' ? value : Number.parseInt(String(value ?? ''), 10)
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback
}

export async function validateCouponForUser(
  userId: string,
  couponId: string,
): Promise<{ ok: true; value: ValidatedCoupon } | { ok: false; error: string }> {
  const id = couponId.trim()
  if (!id) return { ok: false, error: 'No pass code specified.' }

  const rows = await db.select().from(schema.coupons).where(eq(schema.coupons.id, id)).limit(1)
  const row = rows.at(0)
  if (!row) return { ok: false, error: 'Coupon not found' }

  const metadata = parseMetadata(row.metadata)
  const gift = nestedGift(metadata)

  const claimedBy = String(metadata.claimedBy ?? '').trim()
  const claimState = String(metadata.claimState ?? '').trim()
  const alreadyClaimed =
    claimedBy === userId && (claimState === 'applied' || Boolean(metadata.appliedAt))

  const status = String(row.status ?? 'active').toLowerCase()
  if (['depleted', 'revoked', 'expired', 'applied'].includes(status)) {
    return { ok: false, error: 'Coupon is no longer valid' }
  }
  if (row.expiresAt && new Date(row.expiresAt).getTime() < Date.now()) {
    return { ok: false, error: 'Coupon is no longer valid' }
  }

  const redemptionLimit = Number(row.redemptionLimit ?? 1)
  const redemptionCount = Number(row.redemptionCount ?? 0)
  if (redemptionCount >= redemptionLimit) {
    return { ok: false, error: 'Coupon redemption limit reached' }
  }

  const targetUserId = row.targetUserId?.trim() || null
  if (targetUserId && targetUserId !== userId) {
    return { ok: false, error: 'Coupon is reserved for another account' }
  }

  const discountPercent = Number(row.discountPercent ?? row.discountPercentage)
  if (!Number.isFinite(discountPercent) || discountPercent < 0 || discountPercent > 100) {
    return { ok: false, error: 'Invalid coupon discount' }
  }

  const planId = String(metadata.planId ?? gift.planId ?? 'PRO_MONTH')
    .trim()
    .toUpperCase()
  const isLifetime = planId.includes('LIFETIME')
  const months = isLifetime
    ? 1
    : normalizePlanMonths(planId, positiveInt(metadata.months ?? gift.months, 1))

  return {
    ok: true,
    value: {
      row,
      metadata,
      alreadyClaimed,
      redemptionLimit,
      redemptionCount,
      offer: {
        couponId: id,
        discountPercent,
        planId,
        months,
        isLifetime,
        targetUserId,
      },
    },
  }
}

export type CouponReservation = 'reserved' | 'already' | 'unavailable'

/**
 * Atomically reserves one redemption slot before any activation/payment work.
 * The conditional UPDATE is the only place the counter increments, so two
 * concurrent claims can never both pass validation.
 */
export async function reserveCouponRedemption(
  couponId: string,
  userId: string,
): Promise<CouponReservation> {
  const id = couponId.trim()
  if (!id) return 'unavailable'
  const now = new Date().toISOString()
  const result = await db
    .update(schema.coupons)
    .set({
      redemptionCount: sql`COALESCE(${schema.coupons.redemptionCount}, 0) + 1`,
      usedCount: sql`COALESCE(${schema.coupons.usedCount}, 0) + 1`,
      status: sql`CASE WHEN COALESCE(${schema.coupons.redemptionCount}, 0) + 1 >= COALESCE(${schema.coupons.redemptionLimit}, 1) THEN 'depleted' ELSE 'active' END`,
      updatedAt: now,
    })
    .where(
      and(
        eq(schema.coupons.id, id),
        or(isNull(schema.coupons.status), eq(schema.coupons.status, 'active')),
        or(isNull(schema.coupons.expiresAt), gt(schema.coupons.expiresAt, now)),
        lt(
          sql`COALESCE(${schema.coupons.redemptionCount}, 0)`,
          sql`COALESCE(${schema.coupons.redemptionLimit}, 1)`,
        ),
        or(isNull(schema.coupons.targetUserId), eq(schema.coupons.targetUserId, userId)),
      ),
    )
    .returning({ id: schema.coupons.id })

  if (result.length > 0) {
    const rows = await db
      .select({ metadata: schema.coupons.metadata })
      .from(schema.coupons)
      .where(eq(schema.coupons.id, id))
      .limit(1)
    const metadata = parseMetadata(rows.at(0)?.metadata ?? null)
    const claimedBy = String(metadata.claimedBy ?? '').trim()
    if (claimedBy === userId && metadata.claimState !== 'reserved') {
      await releaseCouponRedemption(id)
      return 'already'
    }
    await db
      .update(schema.coupons)
      .set({
        metadata: JSON.stringify({
          ...metadata,
          claimedBy: userId,
          reservedAt: now,
          claimState: 'reserved',
        }),
      })
      .where(eq(schema.coupons.id, id))
    return 'reserved'
  }

  const rows = await db
    .select({ metadata: schema.coupons.metadata })
    .from(schema.coupons)
    .where(eq(schema.coupons.id, id))
    .limit(1)
  const metadata = parseMetadata(rows.at(0)?.metadata ?? null)
  if (String(metadata.claimedBy ?? '').trim() === userId) return 'already'
  return 'unavailable'
}

export async function releaseCouponRedemption(couponId: string): Promise<void> {
  const now = new Date().toISOString()
  await db
    .update(schema.coupons)
    .set({
      redemptionCount: sql`MAX(COALESCE(${schema.coupons.redemptionCount}, 0) - 1, 0)`,
      usedCount: sql`MAX(COALESCE(${schema.coupons.usedCount}, 0) - 1, 0)`,
      status: 'active',
      updatedAt: now,
    })
    .where(eq(schema.coupons.id, couponId))
}

export async function finalizeCouponRedemption(params: {
  couponId: string
  userId: string
  subscriptionId: string
  metadata: Record<string, unknown>
}): Promise<void> {
  const now = new Date().toISOString()
  await db
    .update(schema.coupons)
    .set({
      metadata: JSON.stringify({
        ...params.metadata,
        claimedBy: params.userId,
        appliedAt: now,
        subscriptionId: params.subscriptionId,
        claimState: 'applied',
      }),
      updatedAt: now,
    })
    .where(eq(schema.coupons.id, params.couponId))
}

/**
 * Called after a discounted checkout is fulfilled. Idempotent per
 * subscription so a replayed webhook never burns a second redemption.
 */
export async function consumeCouponForCheckout(params: {
  couponId: string
  userId: string
  subscriptionId: string
}): Promise<void> {
  const rows = await db
    .select()
    .from(schema.coupons)
    .where(eq(schema.coupons.id, params.couponId))
    .limit(1)
  const row = rows.at(0)
  if (!row) return

  const metadata = parseMetadata(row.metadata)
  if (metadata.subscriptionId === params.subscriptionId) return

  const reservedByThisUser =
    String(metadata.claimedBy ?? '').trim() === params.userId &&
    metadata.claimState === 'reserved'
  if (!reservedByThisUser) {
    const reservation = await reserveCouponRedemption(params.couponId, params.userId)
    if (reservation !== 'reserved') return
  }

  await finalizeCouponRedemption({
    couponId: params.couponId,
    userId: params.userId,
    subscriptionId: params.subscriptionId,
    metadata,
  })
}

async function currentUserId(): Promise<string | null> {
  const session = await auth.api.getSession({ headers: getRequestHeaders() })
  return session?.user.id ?? null
}

export const listMyCoupons = createServerFn({ method: 'GET' }).handler(
  async (): Promise<MyCoupon[]> => {
    const userId = await currentUserId()
    if (!userId) return []

    const rows = await db
      .select()
      .from(schema.coupons)
      .where(eq(schema.coupons.targetUserId, userId))
      .orderBy(desc(schema.coupons.createdAt))
      .limit(50)
      .catch(() => [])
    const now = Date.now()

    return rows
      .filter((row) => {
        const status = String(row.status ?? 'active').toLowerCase()
        if (status !== 'active') return false
        if (row.expiresAt && new Date(row.expiresAt).getTime() <= now) return false
        const limit = Number(row.redemptionLimit ?? 1)
        const count = Number(row.redemptionCount ?? 0)
        if (limit > 0 && count >= limit) return false
        return true
      })
      .map((row) => {
        const metadata = parseMetadata(row.metadata)
        const gift = nestedGift(metadata)
        const planId = String(metadata.planId ?? gift.planId ?? 'PRO_MONTH')
          .trim()
          .toUpperCase()
        const isLifetime = planId.includes('LIFETIME')
        return {
          couponId: row.id,
          title: row.title ?? null,
          discountPercent: Number(row.discountPercent ?? row.discountPercentage ?? 0),
          months: isLifetime
            ? 1
            : normalizePlanMonths(planId, positiveInt(metadata.months ?? gift.months, 1)),
          planId,
          isLifetime,
          createdAt: row.createdAt ?? null,
          expiresAt: row.expiresAt ?? null,
        }
      })
  },
)

export const inspectCoupon = createServerFn({ method: 'POST' })
  .validator((input: unknown) => ({
    couponId:
      typeof input === 'object' && input !== null
        ? String((input as Record<string, unknown>).couponId ?? '')
        : '',
  }))
  .handler(async ({ data }): Promise<CouponCheck> => {
    const userId = await currentUserId()
    if (!userId) return { ok: false, error: 'Authentication required' }

    const validation = await validateCouponForUser(userId, data.couponId)
    if (!validation.ok) return validation
    const { value } = validation
    return {
      ...value.offer,
      ok: true,
      alreadyClaimed: value.alreadyClaimed,
      requiresPayment: value.offer.discountPercent < 100,
    }
  })

export async function claimCouponForUser(userId: string, couponId: string): Promise<CouponClaim> {
  const validation = await validateCouponForUser(userId, couponId)
  if (!validation.ok) return validation
  const { value } = validation

  if (value.alreadyClaimed) {
    return {
      ...value.offer,
      ok: true,
      alreadyClaimed: true,
      requiresPayment: false,
      currentPeriodEnd:
        typeof value.metadata.currentPeriodEnd === 'string'
          ? value.metadata.currentPeriodEnd
          : undefined,
    }
  }

  if (value.offer.discountPercent < 100) {
    return {
      ...value.offer,
      ok: true,
      alreadyClaimed: false,
      requiresPayment: true,
    }
  }

  const reservation = await reserveCouponRedemption(value.offer.couponId, userId)
  if (reservation === 'already') {
    return {
      ...value.offer,
      ok: true,
      alreadyClaimed: true,
      requiresPayment: false,
      currentPeriodEnd:
        typeof value.metadata.currentPeriodEnd === 'string'
          ? value.metadata.currentPeriodEnd
          : undefined,
    }
  }
  if (reservation !== 'reserved') {
    return { ok: false, error: 'Coupon is no longer valid' }
  }

  const result = await activatePaidSubscription({
    paymentId: ulid(),
    payerUserId: userId,
    planId: value.offer.planId,
    months: value.offer.months,
    amountUsd: 0,
    provider: 'manual',
    effectiveRatio: 1,
    lifetime: value.offer.isLifetime,
    metadata: { couponCode: value.offer.couponId, source: 'coupon_claim' },
  })

  if (!result.ok) {
    await releaseCouponRedemption(value.offer.couponId).catch(() => undefined)
    return { ok: false, error: 'This pass could not be applied to your account.' }
  }

  await finalizeCouponRedemption({
    couponId: value.offer.couponId,
    userId,
    subscriptionId: result.subscriptionId,
    metadata: value.metadata,
  }).catch(() => undefined)

  return {
    ...value.offer,
    ok: true,
    alreadyClaimed: false,
    requiresPayment: false,
    subscriptionId: result.subscriptionId,
    currentPeriodEnd: result.currentPeriodEnd,
  }
}

export const claimCoupon = createServerFn({ method: 'POST' })
  .validator((input: unknown) => ({
    couponId:
      typeof input === 'object' && input !== null
        ? String((input as Record<string, unknown>).couponId ?? '')
        : '',
  }))
  .handler(async ({ data }): Promise<CouponClaim> => {
    const userId = await currentUserId()
    if (!userId) return { ok: false, error: 'Authentication required' }
    return claimCouponForUser(userId, data.couponId)
  })
