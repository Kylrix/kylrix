import { getVerifiedProEntitlementForUser } from '@/lib/services/internal/subscription-entitlement';

/** Server-only: article mode requires an active paid entitlement. */
export async function canUseArticleMode(userId: string): Promise<boolean> {
  const entitlement = await getVerifiedProEntitlementForUser(userId).catch(() => null);
  return Boolean(entitlement?.active);
}
