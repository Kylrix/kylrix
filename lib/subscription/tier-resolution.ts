export type BillingUiTier = 'FREE' | 'CONTRIBUTOR' | 'PRO' | 'TEAMS' | 'ORG' | 'LIFETIME';

/** Canonical display names for every billing tier. */
export const BILLING_TIER_LABELS: Record<BillingUiTier, string> = {
  FREE: 'Free',
  CONTRIBUTOR: 'Contributor',
  PRO: 'Pro',
  TEAMS: 'Teams',
  ORG: 'Organization',
  LIFETIME: 'Lifetime'};

/** Normalize any tier/plan label (e.g. `pro`, `PRO_YEAR`, `Contributor`) to a UI tier. */
export function normalizeBillingTier(value: unknown): BillingUiTier {
  const t = String(value ?? '').trim().toUpperCase().replace(/[-\s]+/g, '_');
  if (!t || t === 'FREE' || t === 'BASIC' || t === 'STARTER') return 'FREE';
  if (t.includes('CONTRIBUTOR')) return 'CONTRIBUTOR';
  if (t.includes('LIFETIME')) return 'LIFETIME';
  if (t === 'ORG' || t === 'ORGANIZATION' || t.includes('_ORG') || t.startsWith('ORG_')) return 'ORG';
  if (t === 'TEAM' || t.includes('TEAM')) return 'TEAMS';
  if (t === 'PRO' || t.includes('PRO')) return 'PRO';
  return 'FREE';
}

export function billingTierLabel(tier: BillingUiTier | string | null | undefined): string {
  return BILLING_TIER_LABELS[normalizeBillingTier(tier)] ?? BILLING_TIER_LABELS.FREE;
}

export function normalizeBillingPrefsTier(prefs: Record<string, unknown> | null | undefined): BillingUiTier {
  if (!prefs) return 'FREE';

  const raw = prefs.subscriptionTier ?? prefs.tier;
  const tier = String(raw ?? 'FREE').trim().toUpperCase();
  const expRaw = prefs.subscriptionExpiresAt;
  const expMs = typeof expRaw === 'string' && expRaw ? new Date(expRaw).getTime() : Number.NaN;
  const expiryValid = () => Number.isFinite(expMs) && expMs > Date.now();

  if (tier === 'LIFETIME') return 'LIFETIME';
  if (tier === 'CONTRIBUTOR') {
    if (expiryValid()) return 'CONTRIBUTOR';
    return 'FREE';
  }
  if (tier === 'TEAMS') {
    if (expiryValid()) return 'TEAMS';
    return 'FREE';
  }
  if (tier === 'ORG') {
    if (expiryValid()) return 'ORG';
    return 'FREE';
  }
  if (tier === 'PRO') {
    if (expiryValid()) return 'PRO';
    return 'FREE';
  }
  return 'FREE';
}

/** CONTRIBUTOR, PRO, TEAMS, ORG, and LIFETIME unlock Pro-gated UX. */
export function billingTierHasPaidAccess(tier: BillingUiTier | string): boolean {
  const t = normalizeBillingTier(tier);
  return t === 'CONTRIBUTOR' || t === 'PRO' || t === 'TEAMS' || t === 'ORG' || t === 'LIFETIME';
}

const TIER_RANK: Record<BillingUiTier, number> = {
  FREE: 0,
  CONTRIBUTOR: 1,
  PRO: 2,
  TEAMS: 3,
  ORG: 4,
  LIFETIME: 5};

/** Map subscription ledger plan labels to a normalized UI tier. */
export function planLabelToUiTier(plan: string | null | undefined): BillingUiTier {
  const p = String(plan || '').trim().toUpperCase().replace(/-/g, '_');
  if (!p || p === 'FREE') return 'FREE';
  if (p.includes('LIFETIME')) return 'LIFETIME';
  if (p === 'ORG' || p.includes('ORG')) return 'ORG';
  if (p.includes('TEAMS') || p === 'TEAM') return 'TEAMS';
  if (p.includes('CONTRIBUTOR')) return 'CONTRIBUTOR';
  if (p.includes('PRO')) return 'PRO';
  return 'PRO';
}

export function maxBillingUiTier(...tiers: BillingUiTier[]): BillingUiTier {
  return tiers.reduce(
    (best, tier) => ((TIER_RANK[tier] ?? 0) > (TIER_RANK[best] ?? 0) ? tier : best),
    'FREE');
}

export type BillingSubscriptionRowLike = {
  tier?: unknown;
  plan?: unknown;
  status?: unknown;
  currentPeriodEnd?: unknown;
  metadata?: unknown;
};

function parseSubscriptionMetadata(raw: unknown): Record<string, unknown> {
  if (!raw) return {};
  if (typeof raw === 'object') return raw as Record<string, unknown>;
  if (typeof raw !== 'string') return {};
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

function toTimestampMs(value: unknown): number {
  if (value === null || value === undefined || value === '') return Number.NaN;
  const parsed = new Date(value as string).getTime();
  return Number.isFinite(parsed) ? parsed : Number.NaN;
}

/**
 * Effective expiry for a ledger row. Contributor grants store their window in
 * `metadata.expiresAt`, while paid rows use `current_period_end`; taking the
 * later value keeps a grant valid even when attached to an older paid row.
 * `null` means the row has no expiry and is treated as non-expiring.
 */
export function resolveSubscriptionRowExpiry(row: BillingSubscriptionRowLike): string | null {
  const metadata = parseSubscriptionMetadata(row.metadata);
  const candidates = [
    row.currentPeriodEnd,
    metadata.expiresAt,
    metadata.currentPeriodEnd,
  ];

  let latestMs = Number.NEGATIVE_INFINITY;
  for (const candidate of candidates) {
    const ms = toTimestampMs(candidate);
    if (Number.isFinite(ms) && ms > latestMs) latestMs = ms;
  }

  return Number.isFinite(latestMs) ? new Date(latestMs).toISOString() : null;
}

/**
 * Canonical subscription ledger row → UI tier.
 * Contributor grants are written as `tier: 'pro'` with `metadata.contributorGrant`,
 * so they must surface as CONTRIBUTOR rather than PRO or FREE.
 */
export function resolveBillingTierFromSubscriptionRow(
  row: BillingSubscriptionRowLike,
  now = Date.now()): BillingUiTier {
  if (String(row.status ?? '').trim().toLowerCase() !== 'active') return 'FREE';

  const metadata = parseSubscriptionMetadata(row.metadata);

  let tier = normalizeBillingTier(row.tier);
  if (tier === 'FREE') tier = normalizeBillingTier(row.plan);
  if (tier === 'FREE') tier = normalizeBillingTier(metadata.plan ?? metadata.planId);
  if (metadata.contributorGrant === true) tier = 'CONTRIBUTOR';
  if (tier === 'FREE') return 'FREE';
  if (tier === 'LIFETIME') return 'LIFETIME';

  const expiresAt = resolveSubscriptionRowExpiry(row);
  if (expiresAt && new Date(expiresAt).getTime() <= now) return 'FREE';

  return tier;
}

