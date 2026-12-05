import { cache } from 'react';
import { db } from '@/lib/db';
import * as schema from '@/lib/db/schema';
import { inArray } from 'drizzle-orm';
import { getOpenSuiteEntitlement, isSelfHostedDeployment } from '@/lib/entitlements';
import {
  maxBillingUiTier,
  resolveBillingTierFromSubscriptionRow,
  resolveSubscriptionRowExpiry,
  type BillingUiTier,
} from '@/lib/subscription/tier-resolution';
import { verifySubscriptionSig } from './subscription-prefs-merge';

export type SubscriptionEntitlementSource =
  | 'subscription_row'
  | 'prefs_lifetime'
  | 'prefs_org'
  | 'prefs_sync'
  | 'none';

type EntitlementResult = {
  active: boolean;
  expiresAt: string | null;
  source: SubscriptionEntitlementSource;
  uiTier: BillingUiTier;
};

const entitlementCache = new Map<string, { data: EntitlementResult; expiresAt: number }>();
const ENTITLEMENT_TTL_MS = 60000; // 60 seconds
const CONTRIBUTOR_RECHECK_MS = 24 * 60 * 60 * 1000;
const CONTRIBUTOR_GRANT_MS = 30 * 24 * 60 * 60 * 1000;
const contributorVerificationAttempts = new Map<string, number>();

export function invalidateEntitlementCache(userId?: string) {
  if (userId) {
    entitlementCache.delete(userId);
  } else {
    entitlementCache.clear();
  }
}

export async function suspendAccountAndLogIpSecure(_params: {
  userId: string;
  ipAddress?: string;
  userAgent?: string;
  reason?: string;
}): Promise<boolean> {
  return true;
}

export const getVerifiedProEntitlementForUser = cache(async function getVerifiedProEntitlementForUser(userId: string): Promise<EntitlementResult> {
  const cleanUserId = String(userId || '').trim();
  if (!cleanUserId) {
    return { active: false, expiresAt: null, source: 'none', uiTier: 'FREE' };
  }

  if (isSelfHostedDeployment()) {
    const open = getOpenSuiteEntitlement();
    return {
      active: open.active,
      expiresAt: open.expiresAt,
      source: 'prefs_lifetime',
      uiTier: open.uiTier,
    };
  }

  const cached = entitlementCache.get(cleanUserId);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  // 1. Resolve user email and check matching account IDs for subscriptions or contributor flag
  try {
    const { resolveAllUserIds } = await import('@/lib/actions/turso-ops');
    const resolvedIds = await resolveAllUserIds(cleanUserId).catch(() => [cleanUserId]);
    const allUserIds = Array.from(new Set([cleanUserId, ...resolvedIds]));

    const { or } = await import('drizzle-orm');
    const matchingUsers = await db
      .select({
        id: schema.user.id,
        email: schema.user.email,
        isContributor: schema.user.isContributor,
        contributorLastCheckedAt: schema.user.contributorLastCheckedAt,
        appwriteAccountId: schema.user.appwriteAccountId,
      })
      .from(schema.user)
      .where(
        or(
          inArray(schema.user.id, allUserIds),
          inArray(schema.user.appwriteAccountId, allUserIds)
        )
      );

    const nowMs = Date.now();
    const lastCheckedMs = matchingUsers.reduce((latest, u) => {
      const checked = u.contributorLastCheckedAt ? new Date(u.contributorLastCheckedAt).getTime() : 0;
      return Number.isFinite(checked) && checked > latest ? checked : latest;
    }, 0);
    const hasContributorFlag = matchingUsers.some((u) => Boolean(u.isContributor));
    // A legacy flag without a verification timestamp is treated as non-expiring;
    // current flags roll with the 30-day contribution window.
    const contributorGraceExpiresAt = hasContributorFlag
      ? (lastCheckedMs > 0 ? new Date(lastCheckedMs + CONTRIBUTOR_GRANT_MS).toISOString() : null)
      : null;
    const contributorGraceActive = hasContributorFlag
      && (contributorGraceExpiresAt === null || new Date(contributorGraceExpiresAt).getTime() > nowMs);

    if (contributorGraceActive) {
      const res: EntitlementResult = {
        active: true,
        expiresAt: contributorGraceExpiresAt,
        source: 'subscription_row',
        uiTier: 'CONTRIBUTOR',
      };
      entitlementCache.set(cleanUserId, { data: res, expiresAt: Date.now() + ENTITLEMENT_TTL_MS });
      return res;
    }

    const targetUserIds = Array.from(new Set([...allUserIds, ...matchingUsers.map((u) => u.id).filter(Boolean)]));

    const tursoSub = await db
      .select()
      .from(schema.subscriptions)
      .where(inArray(schema.subscriptions.userId, targetUserIds))
      .limit(10);

    let bestTier: BillingUiTier = 'FREE';
    let bestExpiresAt: string | null = null;
    let bestExpiryMs = Number.NEGATIVE_INFINITY;
    for (const sub of tursoSub) {
      const tier = resolveBillingTierFromSubscriptionRow(sub);
      if (tier === 'FREE') continue;

      const expiresAt = resolveSubscriptionRowExpiry(sub);
      const expiryMs = expiresAt ? new Date(expiresAt).getTime() : Number.POSITIVE_INFINITY;

      const outranks = bestTier === 'FREE' || maxBillingUiTier(bestTier, tier) === tier;
      if (outranks && tier !== bestTier) {
        bestTier = tier;
        bestExpiresAt = expiresAt;
        bestExpiryMs = expiryMs;
      } else if (tier === bestTier && expiryMs > bestExpiryMs) {
        bestExpiresAt = expiresAt;
        bestExpiryMs = expiryMs;
      }
    }

    if (bestTier !== 'FREE') {
      const res: EntitlementResult = {
        active: true,
        expiresAt: bestExpiresAt,
        source: 'subscription_row',
        uiTier: bestTier,
      };
      entitlementCache.set(cleanUserId, { data: res, expiresAt: Date.now() + ENTITLEMENT_TTL_MS });
      return res;
    }

    // Self-heal contributor status from a linked GitHub account (at most once per day).
    const lastAttemptMs = contributorVerificationAttempts.get(cleanUserId) ?? 0;
    if (lastCheckedMs < nowMs - CONTRIBUTOR_RECHECK_MS && lastAttemptMs < nowMs - CONTRIBUTOR_RECHECK_MS) {
      if (contributorVerificationAttempts.size > 5000) contributorVerificationAttempts.clear();
      contributorVerificationAttempts.set(cleanUserId, nowMs);
      try {
        const { verifyAndApplyContributorStatus } = await import('@/lib/actions/contributor-ops');
        const verified = await verifyAndApplyContributorStatus(cleanUserId).catch(() => null);
        if (verified?.isContributor) {
          const res: EntitlementResult = {
            active: true,
            expiresAt: new Date(Date.now() + CONTRIBUTOR_GRANT_MS).toISOString(),
            source: 'subscription_row',
            uiTier: 'CONTRIBUTOR',
          };
          entitlementCache.set(cleanUserId, { data: res, expiresAt: Date.now() + ENTITLEMENT_TTL_MS });
          return res;
        }
      } catch {}
    }
  } catch (_e) {
    // Turso DB lookup optional fallback
  }

  // 2. Verified fallback check: check signed user prefs (HMAC verified)
  try {
    const { createSystemClient } = await import('@/lib/data');
    const { users } = createSystemClient();
    const appwriteUser = await users.get(userId).catch(() => null);
    if (appwriteUser?.prefs) {
      const p = appwriteUser.prefs as any;
      const prefTier = String(p.subscriptionTier || p.tier || '').toUpperCase();
      const expIso = p.subscriptionExpiresAt;
      const sig = p.subscriptionSig;

      if (
        prefTier &&
        prefTier !== 'FREE' &&
        expIso &&
        sig &&
        new Date(expIso).getTime() > Date.now() &&
        verifySubscriptionSig(userId, prefTier, expIso, sig)
      ) {
        const resTier = (prefTier === 'PRO' || prefTier === 'TEAMS' || prefTier === 'LIFETIME' || prefTier === 'CONTRIBUTOR')
          ? (prefTier as BillingUiTier)
          : 'PRO';
        return {
          active: true,
          expiresAt: expIso,
          source: 'prefs_sync',
          uiTier: resTier,
        };
      }
    }
  } catch (_e) {}

  return {
    active: false,
    expiresAt: null,
    source: 'none',
    uiTier: 'FREE',
  };
});

export async function hasPaidKylrixPlanServer(userId: string): Promise<boolean> {
  const entitlement = await getVerifiedProEntitlementForUser(userId);
  return entitlement.active;
}

export async function getUserSubscriptionTierServer(userId: string): Promise<BillingUiTier> {
  const entitlement = await getVerifiedProEntitlementForUser(userId);
  return entitlement.uiTier;
}
