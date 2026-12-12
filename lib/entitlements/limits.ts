import type { BillingUiTier } from '@/lib/subscription/tier-resolution';

/**
 * Single source of truth for plan quotas. Plans differ only by request volume
 * and online AI agent access; workspaces and collaboration are unlimited on
 * every tier. Every limit surface (API/MCP rate limiter, UI copy) reads from
 * here — never hardcode a number in another module.
 */
export const PLAN_LIMITS = {
  FREE: {
    // Enough headroom for one agent loop (bursty tool calls) plus a full day
    // of real work; sustained throughput is what Pro sells.
    apiPerMinute: 30,
    apiPerDay: 500,
  },
  PRO: {
    apiPerMinute: 600,
    apiPerDay: 50_000,
  },
  TEAMS: {
    apiPerMinute: 3_000,
    apiPerDay: 500_000,
  },
} as const;

export type PlanLimits = (typeof PLAN_LIMITS)[keyof typeof PLAN_LIMITS];

export function planLimitsForTier(tier: BillingUiTier | string | null | undefined): PlanLimits {
  const key = String(tier || 'FREE').trim().toUpperCase();
  if (key === 'TEAMS' || key === 'ORG' || key === 'LIFETIME') return PLAN_LIMITS.TEAMS;
  if (key === 'PRO' || key === 'CONTRIBUTOR') return PLAN_LIMITS.PRO;
  return PLAN_LIMITS.FREE;
}

/** Non-Telegram (inbox/email) user notifications per rolling month, all plans. */
export const MONTHLY_INBOX_EMAIL_NOTIFICATION_CAP = 5;
