import { and, desc, eq, sql } from 'drizzle-orm';
import { db } from '@/lib/db';
import * as schema from '@/lib/db/schema';
import { ulid } from '@/lib/utils/ulid';
import { applyProSubscriptionWindowToPrefs } from '@/lib/services/internal/subscription-prefs-merge';
import { invalidateEntitlementCache } from '@/lib/services/internal/subscription-entitlement';
import {
  notifyGiftSubscriptionActivated,
  notifySubscriptionActivated,
} from '@/lib/billing/subscription-notifications';
import { calculateStackedSubscriptionCredit } from '@/lib/billing/subscription-stack';
import { getKelviqClient } from '@/lib/billing/kelviq/client';
import {
  appPlanIdForKelviq,
  monthsFromKelviqSubscription,
  resolveKelviqPlan,
  tierFromKelviqPlanIdentifier,
  type KelviqChargePeriod,
  type KelviqTier,
} from '@/lib/billing/kelviq/plans';

const PROVIDER = 'kelviq';
const SUBSCRIPTION_EVENT_TYPES = new Set([
  'subscription.created',
  'subscription.updated',
  'subscription.plan_changed',
  'subscription.cancelled',
]);

export type KelviqWebhookEvent = {
  id?: string;
  type?: string;
  created_at?: string;
  test?: boolean;
  data?: {
    object?: Record<string, any>;
    previous_attributes?: Record<string, any>;
  };
};

function asRecord(value: unknown): Record<string, any> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, any>)
    : {};
}

function parseMaybeJson(value: unknown): Record<string, any> {
  if (!value) return {};
  if (typeof value === 'object') return asRecord(value);
  try {
    return asRecord(JSON.parse(String(value)));
  } catch {
    return {};
  }
}

function pickString(...values: unknown[]): string | null {
  for (const value of values) {
    const text = String(value ?? '').trim();
    if (text) return text;
  }
  return null;
}

function toIso(value: unknown): string | null {
  if (!value) return null;
  const ms = new Date(String(value)).getTime();
  return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
}

function mapKelviqStatus(raw: unknown): 'active' | 'cancelled' {
  const status = String(raw || '').trim().toLowerCase();
  if (
    status === 'cancelled' ||
    status === 'canceled' ||
    status === 'expired' ||
    status === 'incomplete_expired' ||
    status === 'paused' ||
    status === 'unpaid'
  ) {
    return 'cancelled';
  }
  // active, trialing, past_due, incomplete and unknown states keep access.
  return 'active';
}

function jsonResponse(body: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

async function logWebhook(input: {
  eventId: string | null;
  rawBody: string;
  headers: Record<string, string | string[] | undefined>;
  status: 'processed' | 'failed' | 'test-ignored';
  errorMessage?: string | null;
  metadata?: Record<string, unknown>;
}) {
  try {
    await db.insert(schema.billingWebhookLogs).values({
      id: ulid(),
      paymentId: input.eventId,
      provider: PROVIDER,
      payload: input.rawBody.slice(0, 20_000),
      headers: JSON.stringify(input.headers),
      status: input.status,
      errorMessage: input.errorMessage || null,
      metadata: input.metadata ? JSON.stringify(input.metadata) : null,
      createdAt: new Date().toISOString(),
    });
  } catch (error) {
    console.error('[Kelviq Webhook] Failed to persist webhook log:', error);
  }
}

async function findKelviqSubscriptionRow(
  kelviqSubscriptionId: string | null,
  customerId: string,
): Promise<Record<string, any> | null> {
  if (kelviqSubscriptionId) {
    const byId = await db
      .select()
      .from(schema.subscriptions)
      .where(
        sql`json_extract(${schema.subscriptions.metadata}, '$.kelviqSubscriptionId') = ${kelviqSubscriptionId}`,
      )
      .limit(1);
    if (byId[0]) return byId[0] as Record<string, any>;
  }

  const byCustomer = await db
    .select()
    .from(schema.subscriptions)
    .where(
      sql`json_extract(${schema.subscriptions.metadata}, '$.kelviqCustomerId') = ${customerId}`,
    )
    .orderBy(desc(schema.subscriptions.updatedAt))
    .limit(1);

  return (byCustomer[0] as Record<string, any> | undefined) || null;
}

async function syncUserBillingWindow(input: {
  userId: string;
  tier: KelviqTier | null;
  expiresAtIso: string;
  active: boolean;
}) {
  const { userId, tier, expiresAtIso, active } = input;
  const now = new Date().toISOString();
  const effectiveTier = tier || 'PRO';

  try {
    const settings = await db
      .select()
      .from(schema.userSettings)
      .where(eq(schema.userSettings.userId, userId))
      .limit(1);
    const prefs = parseMaybeJson(settings[0]?.preferences);
    const updatedPrefs = applyProSubscriptionWindowToPrefs(
      prefs,
      expiresAtIso,
      effectiveTier,
      userId,
    );
    if (settings.length > 0) {
      await db
        .update(schema.userSettings)
        .set({ preferences: JSON.stringify(updatedPrefs), updatedAt: now })
        .where(eq(schema.userSettings.userId, userId));
    } else {
      await db.insert(schema.userSettings).values({
        id: `settings-${userId}`,
        userId,
        preferences: JSON.stringify(updatedPrefs),
        securityFlags: '{}',
        createdAt: now,
        updatedAt: now,
      });
    }
  } catch (error) {
    console.error('[Kelviq Webhook] Failed to sync user prefs:', error);
  }

  try {
    await db
      .update(schema.profiles)
      .set({ status: active ? effectiveTier : 'FREE', updatedAt: now })
      .where(eq(schema.profiles.userId, userId));
  } catch (error) {
    console.error('[Kelviq Webhook] Failed to sync profile status:', error);
  }

  invalidateEntitlementCache(userId);
}

async function upsertSubscriptionRow(input: {
  targetUserId: string;
  customerId: string;
  kelviqSubscriptionId: string | null;
  tier: KelviqTier;
  status: 'active' | 'cancelled';
  currentPeriodStart: string;
  currentPeriodEnd: string;
  appPlanId: string;
  eventId: string | null;
  eventType: string;
  reassignGift: boolean;
}): Promise<{ id: string; userId: string; currentPeriodEnd: string }> {
  const now = new Date().toISOString();
  const existing = await findKelviqSubscriptionRow(input.kelviqSubscriptionId, input.customerId);
  const mergedMetadata = JSON.stringify({
    ...parseMaybeJson(existing?.metadata),
    source: 'kelviq',
    provider: 'kelviq',
    kelviqCustomerId: input.customerId,
    kelviqSubscriptionId: input.kelviqSubscriptionId,
    kelviqStatus: input.status,
    planId: input.appPlanId,
    lastKelviqEventType: input.eventType,
    lastKelviqEventId: input.eventId,
    updatedAt: now,
  });

  const values = {
    userId: input.targetUserId,
    tier: input.tier.toLowerCase(),
    status: input.status,
    plan: input.tier,
    currentPeriodStart: input.currentPeriodStart,
    currentPeriodEnd: input.currentPeriodEnd,
    metadata: mergedMetadata,
    updatedAt: now,
  };

  if (existing) {
    const reassign =
      input.reassignGift &&
      existing.userId !== input.targetUserId &&
      existing.userId === input.customerId;
    await db
      .update(schema.subscriptions)
      .set(reassign ? { ...values, userId: input.targetUserId } : values)
      .where(eq(schema.subscriptions.id, existing.id));
    return {
      id: existing.id,
      userId: reassign ? input.targetUserId : existing.userId,
      currentPeriodEnd: input.currentPeriodEnd,
    };
  }

  const id = ulid();
  await db.insert(schema.subscriptions).values({
    id,
    ...values,
    createdAt: now,
  });
  return { id, userId: input.targetUserId, currentPeriodEnd: input.currentPeriodEnd };
}

async function resolveRemoteSubscription(customerId: string): Promise<Record<string, any> | null> {
  try {
    const client = getKelviqClient();
    const result = await client.subscriptions.list({ customerId });
    const rows = Array.isArray(result?.results) ? result.results : [];
    if (rows.length === 0) return null;
    return [...rows].sort((a, b) => {
      const aEnd = new Date(String(a.billingPeriodEndTime || a.endDate || 0)).getTime();
      const bEnd = new Date(String(b.billingPeriodEndTime || b.endDate || 0)).getTime();
      return (Number.isFinite(bEnd) ? bEnd : 0) - (Number.isFinite(aEnd) ? aEnd : 0);
    })[0] as Record<string, any>;
  } catch (error) {
    console.error('[Kelviq Webhook] Failed to resolve remote subscription:', error);
    return null;
  }
}

async function handleCheckoutCompleted(event: KelviqWebhookEvent) {
  const object = asRecord(event.data?.object);
  const metadata = asRecord(object.metadata);
  const customerId = pickString(
    object.customer?.customer_id,
    object.customer_id,
    object.customer?.id,
  );
  const giftRecipientId = pickString(metadata.giftRecipientId);
  const targetUserId = giftRecipientId || customerId;
  if (!targetUserId) {
    console.warn('[Kelviq Webhook] checkout.completed without a resolvable user', {
      eventId: event.id,
    });
    return;
  }

  const metadataMonths = Number(metadata.months);
  let mapping = resolveKelviqPlan(
    String(metadata.planId || ''),
    Number.isFinite(metadataMonths) && metadataMonths > 0 ? metadataMonths : 1,
  );

  if (!mapping) {
    const tier = tierFromKelviqPlanIdentifier(
      object.plan?.identifier || object.plan_identifier || object.plan?.name,
    );
    if (!tier) {
      console.warn('[Kelviq Webhook] checkout.completed for an unsupported plan', {
        eventId: event.id,
        plan: object.plan,
      });
      return;
    }
    const period = String(
      object.charge_period || object.chargePeriod || metadata.chargePeriod || 'MONTHLY',
    ).toUpperCase() as KelviqChargePeriod;
    mapping = {
      planIdentifier: tier === 'TEAMS' ? 'teams' : 'pro',
      chargePeriod: period === 'YEARLY' ? 'YEARLY' : 'MONTHLY',
      tier,
      months: period === 'YEARLY' ? 12 : 1,
    };
  }

  const customerIdForSubscription = customerId || String(metadata.userId || '');
  const remote = customerIdForSubscription
    ? await resolveRemoteSubscription(customerIdForSubscription)
    : null;

  let currentPeriodStart =
    toIso(remote?.billingPeriodStartTime || remote?.billing_period_start_time) ||
    toIso(object.billing_period_start_time || event.created_at) ||
    new Date().toISOString();
  let currentPeriodEnd =
    toIso(remote?.billingPeriodEndTime || remote?.billing_period_end_time) ||
    toIso(object.billing_period_end_time) ||
    '';

  const appPlanId = appPlanIdForKelviq(mapping.tier, mapping.chargePeriod);
  if (!currentPeriodEnd) {
    const stacked = await calculateStackedSubscriptionCredit(
      null,
      targetUserId,
      appPlanId,
      mapping.months,
      1,
    );
    currentPeriodStart = stacked.currentPeriodStart.toISOString();
    currentPeriodEnd = stacked.currentPeriodEnd.toISOString();
  }

  const checkoutSessionId =
    pickString(object.id, object.checkout_session_id, object.checkoutSessionId) ||
    pickString(event.id);

  const row = await upsertSubscriptionRow({
    targetUserId,
    customerId: customerIdForSubscription,
    kelviqSubscriptionId: pickString(remote?.id, object.subscription_id, metadata.subscriptionId),
    tier: mapping.tier,
    status: 'active',
    currentPeriodStart,
    currentPeriodEnd,
    appPlanId,
    eventId: event.id || null,
    eventType: event.type || 'checkout.completed',
    reassignGift: Boolean(giftRecipientId && customerId && giftRecipientId !== customerId),
  });

  await syncUserBillingWindow({
    userId: row.userId,
    tier: mapping.tier,
    expiresAtIso: currentPeriodEnd,
    active: true,
  });

  void import('@/lib/services/internal/team-audit')
    .then(({ recordTeamAuditEvent }) =>
      recordTeamAuditEvent({
        userId: row.userId,
        action: 'plan.changed',
        resourceType: 'subscription',
        resourceId: row.id,
        metadata: {
          tier: mapping.tier,
          planId: appPlanId,
          months: mapping.months,
          periodEnd: currentPeriodEnd,
          provider: 'kelviq',
        },
      }),
    )
    .catch(() => {});

  const amount = Number(object.amount ?? remote?.amount ?? metadata.expectedAmountUsd ?? 0);
  const normalizedAmount = Number.isFinite(amount) ? amount : 0;
  const now = new Date().toISOString();

  if (checkoutSessionId) {
    const existingLedger = await db
      .select({ id: schema.billingTransactions.id, metadata: schema.billingTransactions.metadata })
      .from(schema.billingTransactions)
      .where(eq(schema.billingTransactions.paymentId, checkoutSessionId))
      .limit(1);

    const ledgerMetadata = JSON.stringify({
      ...parseMaybeJson(existingLedger[0]?.metadata),
      completedAt: now,
      kelviqEventId: event.id || null,
      kelviqCheckoutSessionId: checkoutSessionId,
      kelviqSubscriptionId: pickString(remote?.id, object.subscription_id, metadata.subscriptionId),
      subscriptionId: row.id,
      isGift: Boolean(giftRecipientId && giftRecipientId !== customerId),
      giftRecipientId: giftRecipientId || null,
    });

    if (existingLedger[0]) {
      await db
        .update(schema.billingTransactions)
        .set({
          status: 'completed',
          amountUsd: `$${normalizedAmount.toFixed(2)}`,
          metadata: ledgerMetadata,
          updatedAt: now,
        })
        .where(eq(schema.billingTransactions.id, existingLedger[0].id));
    } else {
      await db
        .insert(schema.billingTransactions)
        .values({
          id: ulid(),
          paymentId: checkoutSessionId,
          userId: customerId || targetUserId,
          plan: appPlanId,
          amountUsd: `$${normalizedAmount.toFixed(2)}`,
          status: 'completed',
          provider: PROVIDER,
          metadata: ledgerMetadata,
          createdAt: now,
          updatedAt: now,
        })
        .catch((error) => console.error('[Kelviq Webhook] Ledger insert failed:', error));
    }
  }

  const months = remote ? monthsFromKelviqSubscription(remote) : mapping.months;
  if (giftRecipientId && giftRecipientId !== customerId) {
    await notifyGiftSubscriptionActivated({
      recipientUserId: giftRecipientId,
      giverName: 'A friend',
      plan: appPlanId,
      months,
      expiresAt: currentPeriodEnd,
    }).catch(() => {});
  } else if (customerId) {
    await notifySubscriptionActivated({
      userId: customerId,
      plan: appPlanId,
      months,
      currentPeriodEnd,
      sourceLabel: 'Card payment (Kelviq)',
      bodyCopy: `Your subscription is confirmed and access is active through ${new Date(
        currentPeriodEnd,
      ).toLocaleDateString()}.`,
    }).catch(() => {});
  }
}

async function handleSubscriptionEvent(event: KelviqWebhookEvent, eventType: string) {
  const object = asRecord(event.data?.object);
  const customerId = pickString(
    object.customer_id,
    object.customer?.customer_id,
    object.customer?.id,
  );
  if (!customerId) return;

  const tier = tierFromKelviqPlanIdentifier(
    object.plan?.identifier || object.plan_identifier || object.plan?.name,
  );
  const kelviqSubscriptionId = pickString(object.id, object.subscription_id);
  const existing = await findKelviqSubscriptionRow(kelviqSubscriptionId, customerId);

  if (!tier && !existing) {
    console.warn('[Kelviq Webhook] Subscription event without a supported plan', {
      eventId: event.id,
      eventType,
    });
    return;
  }

  const effectiveTier: KelviqTier =
    tier || (String(existing?.tier || '').toLowerCase() === 'teams' ? 'TEAMS' : 'PRO');
  const statusRaw = String(object.status || '').toLowerCase();
  const mappedStatus = mapKelviqStatus(statusRaw);
  const isCancelled = eventType === 'subscription.cancelled' || mappedStatus === 'cancelled';

  const periodStart =
    toIso(object.billing_period_start_time || object.billingPeriodStartTime) ||
    toIso(object.start_date) ||
    toIso(existing?.currentPeriodStart) ||
    new Date().toISOString();
  const periodEnd =
    toIso(object.end_date) ||
    toIso(object.billing_period_end_time || object.billingPeriodEndTime) ||
    toIso(existing?.currentPeriodEnd) ||
    '';

  if (!periodEnd) {
    console.warn('[Kelviq Webhook] Subscription event without an end date', {
      eventId: event.id,
      eventType,
    });
    return;
  }

  const period: KelviqChargePeriod =
    String(object.charge_period || object.billingPeriod || '').toUpperCase() === 'YEARLY' ||
    String(object.recurrence || '').toLowerCase().includes('year')
      ? 'YEARLY'
      : 'MONTHLY';
  const appPlanId =
    pickString(existing?.metadata && parseMaybeJson(existing.metadata).planId) ||
    appPlanIdForKelviq(effectiveTier, period);

  if (!existing && isCancelled) {
    return;
  }

  const row = await upsertSubscriptionRow({
    targetUserId: pickString(existing?.userId) || customerId,
    customerId,
    kelviqSubscriptionId,
    tier: effectiveTier,
    status: isCancelled ? 'cancelled' : 'active',
    currentPeriodStart: periodStart,
    currentPeriodEnd: periodEnd,
    appPlanId,
    eventId: event.id || null,
    eventType,
    reassignGift: false,
  });

  const active = !isCancelled && new Date(periodEnd).getTime() > Date.now();
  await syncUserBillingWindow({
    userId: row.userId,
    tier: effectiveTier,
    expiresAtIso: periodEnd,
    active,
  });
}

async function dispatchKelviqEvent(event: KelviqWebhookEvent) {
  const eventType = String(event.type || '').trim().toLowerCase();

  if (eventType === 'checkout.completed') {
    await handleCheckoutCompleted(event);
    return;
  }

  if (SUBSCRIPTION_EVENT_TYPES.has(eventType)) {
    await handleSubscriptionEvent(event, eventType);
    return;
  }

  if (eventType === 'invoice.payment_failed') {
    // Dunning: keep access while Kelviq retries. Cancellation arrives as
    // subscription.cancelled once the subscription actually ends.
    console.warn('[Kelviq Webhook] Invoice payment failed', {
      eventId: event.id,
      invoice: asRecord(event.data?.object).id,
    });
    return;
  }

  console.log('[Kelviq Webhook] Ignoring event type', { eventType, eventId: event.id });
}

export async function handleKelviqWebhook(
  event: KelviqWebhookEvent,
  rawBody: string,
  headers: Record<string, string | string[] | undefined>,
): Promise<Response> {
  const eventId = pickString(event.id, headers['webhook-id']);

  if (eventId) {
    const duplicate = await db
      .select({ id: schema.billingWebhookLogs.id })
      .from(schema.billingWebhookLogs)
      .where(
        and(
          eq(schema.billingWebhookLogs.provider, PROVIDER),
          eq(schema.billingWebhookLogs.paymentId, eventId),
          eq(schema.billingWebhookLogs.status, 'processed'),
        ),
      )
      .limit(1);
    if (duplicate.length > 0) {
      return jsonResponse({ received: true, duplicate: true });
    }
  }

  if (event.test === true) {
    await logWebhook({
      eventId,
      rawBody,
      headers,
      status: 'test-ignored',
      metadata: { type: event.type },
    });
    return jsonResponse({ received: true, test: true });
  }

  try {
    await dispatchKelviqEvent(event);
  } catch (error: any) {
    console.error('[Kelviq Webhook] Processing failed:', error);
    await logWebhook({
      eventId,
      rawBody,
      headers,
      status: 'failed',
      errorMessage: error?.message || String(error),
      metadata: { type: event.type },
    });
    return jsonResponse({ received: false, error: 'processing_failed' }, 500);
  }

  await logWebhook({
    eventId,
    rawBody,
    headers,
    status: 'processed',
    metadata: { type: event.type },
  });

  return jsonResponse({ received: true });
}
