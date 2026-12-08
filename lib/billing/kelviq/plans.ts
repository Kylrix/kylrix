export type KelviqTier = 'PRO' | 'TEAMS';
export type KelviqChargePeriod = 'MONTHLY' | 'YEARLY';

export type KelviqPlanMapping = {
  planIdentifier: string;
  chargePeriod: KelviqChargePeriod;
  tier: KelviqTier;
  months: number;
};

/**
 * Published Kelviq plans are only `pro` and `teams`, each with MONTHLY/YEARLY
 * periods. Multi-month prepayment stays crypto-only; card checkouts collapse to
 * the monthly or yearly period.
 */
export function resolveKelviqPlan(planId: string, months = 1): KelviqPlanMapping | null {
  const normalized = String(planId || '').trim().toUpperCase();
  let tier: KelviqTier;
  let planIdentifier: string;

  if (normalized.startsWith('TEAMS') || normalized === 'TEAM') {
    tier = 'TEAMS';
    planIdentifier = 'teams';
  } else if (normalized.startsWith('PRO')) {
    tier = 'PRO';
    planIdentifier = 'pro';
  } else {
    return null;
  }

  const chargePeriod: KelviqChargePeriod =
    normalized.includes('YEAR') || months >= 12 ? 'YEARLY' : 'MONTHLY';

  return {
    planIdentifier,
    chargePeriod,
    tier,
    months: chargePeriod === 'YEARLY' ? 12 : 1,
  };
}

export function tierFromKelviqPlanIdentifier(value: unknown): KelviqTier | null {
  const raw = String(value || '').trim().toLowerCase();
  if (!raw) return null;
  if (raw.includes('teams') || raw === 'team') return 'TEAMS';
  if (raw.includes('pro')) return 'PRO';
  return null;
}

export function appPlanIdForKelviq(tier: KelviqTier, chargePeriod: KelviqChargePeriod): string {
  return `${tier}_${chargePeriod === 'YEARLY' ? 'YEAR' : 'MONTH'}`;
}

export function monthsFromKelviqSubscription(sub: Record<string, any> | null | undefined): number {
  if (!sub) return 1;

  const unitRaw = sub.recurrenceUnit ?? sub.recurrence_unit;
  const unit = Number.isFinite(Number(unitRaw)) && Number(unitRaw) > 0 ? Number(unitRaw) : 1;
  const recurrence = String(sub.recurrence || sub.recurrenceType || sub.recurrence_type || '').toLowerCase();

  if (recurrence.includes('year') || String(sub.charge_period || '').toLowerCase() === 'yearly') {
    return unit * 12;
  }
  if (recurrence.includes('month') || String(sub.charge_period || '').toLowerCase() === 'monthly') {
    return unit;
  }

  const start = new Date(String(sub.billing_period_start_time || sub.billingPeriodStartTime || sub.start_date || '')).getTime();
  const end = new Date(String(sub.billing_period_end_time || sub.billingPeriodEndTime || sub.end_date || '')).getTime();
  if (Number.isFinite(start) && Number.isFinite(end) && end > start) {
    return Math.max(1, Math.round((end - start) / (30 * 24 * 60 * 60 * 1000)));
  }
  return 1;
}
