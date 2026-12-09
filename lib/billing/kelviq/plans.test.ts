import { describe, it, expect } from 'vitest';
import { resolveKelviqPlan } from './plans';
import { calculateTotalSubscriptionPrice, getCardYearlyDiscountedPrice } from '@/lib/subscription/ppp';

describe('Kelviq plan mapping', () => {
  it('maps monthly Pro and Teams plans', () => {
    expect(resolveKelviqPlan('PRO_MONTH', 1)).toMatchObject({
      planIdentifier: 'pro',
      chargePeriod: 'MONTHLY',
    });
    expect(resolveKelviqPlan('TEAMS_MONTH', 1)).toMatchObject({
      planIdentifier: 'teams',
      chargePeriod: 'MONTHLY',
    });
  });

  it('maps yearly Pro and Teams plans', () => {
    expect(resolveKelviqPlan('PRO_YEAR', 12)).toMatchObject({
      planIdentifier: 'pro',
      chargePeriod: 'YEARLY',
    });
    expect(resolveKelviqPlan('TEAMS_YEAR', 12)).toMatchObject({
      planIdentifier: 'teams',
      chargePeriod: 'YEARLY',
    });
  });
});

describe('card yearly pricing', () => {
  it('matches the Kelviq production yearly prices', () => {
    expect(getCardYearlyDiscountedPrice('PRO')).toBe(105);
    expect(getCardYearlyDiscountedPrice('TEAMS')).toBe(525);
    expect(calculateTotalSubscriptionPrice('PRO', 12, 'CARD')).toBe(105);
    expect(calculateTotalSubscriptionPrice('TEAMS', 12, 'CARD')).toBe(525);
  });
});
