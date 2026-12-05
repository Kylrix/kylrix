'use server';

import { getAuthenticatedUserForBillingAction } from '@/lib/services/internal/billing';
import { resolveBillingNotifyUrl, resolveBillingSuccessUrl } from '@/lib/billing/callback-urls';
import { registerPendingCheckoutWithAdapter } from '@/lib/billing/pending-checkout';
import { resolveBillingAdapterForMethod } from '@/lib/billing/providers/registry';
import { PaymentMethod } from '@/lib/billing/types';
import { SponsorshipService } from '@/lib/services/sponsorship-service';
import { BadgeTier, resolveBadgeForAmount } from '@/lib/types/badges';

export async function createSponsorshipCheckoutAction(input: {
  amountUsd: number;
  tier?: BadgeTier;
  sponsorName?: string;
  sponsorUrl?: string;
  sponsorEmail?: string;
  sponsorMessage?: string;
  isPublic?: boolean;
  isAnonymous?: boolean;
  method?: 'CRYPTO' | 'CARD';
  jwt?: string;
}) {
  const {
    amountUsd,
    tier = 'supporter',
    sponsorName,
    sponsorUrl,
    sponsorEmail,
    sponsorMessage,
    isPublic = true,
    isAnonymous = false,
    method,
    jwt,
  } = input;

  if (!amountUsd || amountUsd < 1) {
    throw new Error('Minimum sponsorship amount is $1.00 USD');
  }

  const user = await getAuthenticatedUserForBillingAction({ jwt }).catch(() => null);
  const userId = user?.$id || 'guest_sponsor';

  const paymentMethod = String(method).toUpperCase() === PaymentMethod.CRYPTO
    ? PaymentMethod.CRYPTO
    : PaymentMethod.CARD;
  const adapter = resolveBillingAdapterForMethod(paymentMethod);
  if (adapter.id === 'stub' || !adapter.isConfigured()) {
    throw new Error(
      paymentMethod === PaymentMethod.CARD
        ? 'Card sponsorship checkout is not configured for this deployment. Choose crypto instead.'
        : 'Crypto sponsorship checkout requires a configured crypto billing provider (e.g. blockbee).',
    );
  }

  const resolvedTier = resolveBadgeForAmount(amountUsd)?.tier || tier || 'supporter';
  const planId = `SPONSOR_${resolvedTier.toUpperCase()}`;

  const notifyUrl = new URL(resolveBillingNotifyUrl());
  notifyUrl.searchParams.set('order_id', userId);
  notifyUrl.searchParams.set('plan_id', planId);
  notifyUrl.searchParams.set('is_sponsorship', '1');
  notifyUrl.searchParams.set('tier', resolvedTier);

  const redirectUrl = new URL(resolveBillingSuccessUrl());
  redirectUrl.searchParams.set('order_id', userId);
  redirectUrl.searchParams.set('sponsor', '1');

  const emailToUse = sponsorEmail || user?.email;

  const couponMeta = JSON.stringify({
    isSponsorship: true,
    tier: resolvedTier,
    isPublic,
    isAnonymous,
    sponsorUrl: sponsorUrl || null,
    sponsorEmail: emailToUse || null,
  });

  const session = await adapter.createCheckoutSession({
    planId,
    userId,
    countryCode: 'US',
    months: 1,
    email: emailToUse,
    amountUsd,
    notifyUrl: notifyUrl.toString(),
    redirectUrl: redirectUrl.toString(),
    options: { couponId: couponMeta },
  });

  const paymentId = session.id;

  await registerPendingCheckoutWithAdapter({
    paymentId,
    providerAdapterId: adapter.id,
    payerUserId: userId,
    planId,
    months: 1,
    countryCode: 'US',
    expectedAmountUsd: amountUsd,
    giftRecipientId: null,
    giftRecipientName: sponsorName || (isAnonymous ? 'Anonymous' : user?.name || null),
    giftMessage: sponsorMessage || null,
    couponId: couponMeta,
  });

  return {
    success: true,
    paymentId,
    url: session.url,
  };
}

export async function getPublicSponsorsAction() {
  return await SponsorshipService.listPublicSponsors(60);
}

export async function getUserBadgesAction(userId?: string, jwt?: string) {
  let targetUserId = userId;
  if (!targetUserId) {
    const user = await getAuthenticatedUserForBillingAction({ jwt }).catch(() => null);
    targetUserId = user?.$id;
  }
  if (!targetUserId) return [];
  return await SponsorshipService.getUserBadges(targetUserId);
}

export async function recordLightningZapOrTipAction(input: {
  amountUsd: number;
  provider: 'lightning' | 'crypto' | 'manual';
  txHash?: string;
  sponsorName?: string;
  sponsorMessage?: string;
  isAnonymous?: boolean;
  isPublic?: boolean;
  jwt?: string;
}) {
  const { amountUsd, provider, txHash, sponsorName, sponsorMessage, isAnonymous, isPublic, jwt } = input;
  const user = await getAuthenticatedUserForBillingAction({ jwt }).catch(() => null);

  if (!user?.$id) {
    return { success: false, error: 'Sign in to record a sponsorship.' } as const;
  }
  if (!Number.isFinite(amountUsd) || amountUsd <= 0 || amountUsd > 100_000) {
    return { success: false, error: 'Invalid sponsorship amount.' } as const;
  }
  if (provider === 'manual') {
    const { requireAdmin } = await import('@/lib/services/internal/admin');
    try {
      requireAdmin(user);
    } catch {
      return { success: false, error: 'Only admins can record manual sponsorships.' } as const;
    }
  } else if (!String(txHash || '').trim()) {
    return { success: false, error: 'Payment reference is required.' } as const;
  }

  if (txHash) {
    const { db } = await import('@/lib/db');
    const schema = await import('@/lib/db/schema');
    const { eq } = await import('drizzle-orm');
    const existing = await db
      .select({ id: schema.sponsorships.id })
      .from(schema.sponsorships)
      .where(eq(schema.sponsorships.txHash, txHash))
      .limit(1);
    if (existing.length) {
      return { success: false, error: 'This payment reference was already recorded.' } as const;
    }
  }

  const resolvedBadge = resolveBadgeForAmount(amountUsd);
  const tier = resolvedBadge?.tier || 'supporter';

  const sponsorship = await SponsorshipService.recordCompletedSponsorship({
    userId: user?.$id || null,
    sponsorName: sponsorName || (isAnonymous ? 'Anonymous Zap' : user?.name || null),
    sponsorMessage,
    amount: amountUsd,
    currency: 'USD',
    provider,
    tier,
    txHash: txHash || `zap_${Date.now()}`,
    isPublic: isPublic ?? true,
    isAnonymous: isAnonymous ?? false,
    metadata: {
      timestamp: new Date().toISOString(),
      lightningZap: provider === 'lightning',
    },
  });

  return {
    success: true,
    sponsorship,
  };
}
