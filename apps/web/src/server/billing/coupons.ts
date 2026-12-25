import { createServerFn } from '@tanstack/react-start'
import {
  claimCouponForRequest,
  inspectCouponForRequest,
  listMyCouponsForRequest,
} from './coupons.server'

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

export const listMyCoupons = createServerFn({ method: 'GET' }).handler(() =>
  listMyCouponsForRequest(),
)

export const inspectCoupon = createServerFn({ method: 'POST' })
  .validator((input: unknown) => ({
    couponId:
      typeof input === 'object' && input !== null
        ? String((input as Record<string, unknown>).couponId ?? '')
        : '',
  }))
  .handler(({ data }) => inspectCouponForRequest(data.couponId))

export const claimCoupon = createServerFn({ method: 'POST' })
  .validator((input: unknown) => ({
    couponId:
      typeof input === 'object' && input !== null
        ? String((input as Record<string, unknown>).couponId ?? '')
        : '',
  }))
  .handler(({ data }) => claimCouponForRequest(data.couponId))
