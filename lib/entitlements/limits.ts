import type { BillingUiTier } from '@/lib/subscription/tier-resolution';

/**
 * Single source of truth for plan quotas. Every limit surface (API/MCP rate
 * limiter, collaborator caps, UI copy) reads from here — never hardcode a
 * number in another module.
 */
export const PLAN_LIMITS = {
  FREE: {
    apiPerMinute: 5,
    apiPerDay: 50,
    /** Total people on a resource or workspace, owner included. */
    collaboratorsTotal: 3,
  },
  PRO: {
    apiPerMinute: 600,
    apiPerDay: 50_000,
    collaboratorsTotal: 5,
  },
  TEAMS: {
    apiPerMinute: 3_000,
    apiPerDay: 500_000,
    collaboratorsTotal: Number.POSITIVE_INFINITY,
  },
} as const;

export type PlanLimits = (typeof PLAN_LIMITS)[keyof typeof PLAN_LIMITS];

export function planLimitsForTier(tier: BillingUiTier | string | null | undefined): PlanLimits {
  const key = String(tier || 'FREE').trim().toUpperCase();
  if (key === 'TEAMS' || key === 'ORG' || key === 'LIFETIME') return PLAN_LIMITS.TEAMS;
  if (key === 'PRO' || key === 'CONTRIBUTOR') return PLAN_LIMITS.PRO;
  return PLAN_LIMITS.FREE;
}

/** Owner occupies one seat, so this is the number of people they can invite. */
export function maxExternalCollaboratorsForTier(tier: BillingUiTier | string | null | undefined): number {
  return planLimitsForTier(tier).collaboratorsTotal - 1;
}

/** Non-Telegram (inbox/email) user notifications per rolling month, all plans. */
export const MONTHLY_INBOX_EMAIL_NOTIFICATION_CAP = 5;
