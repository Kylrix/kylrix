import { describe, expect, it } from 'vitest';
import {
  resolveBillingTierFromSubscriptionRow,
  resolveSubscriptionRowExpiry,
} from './tier-resolution';

const NOW = new Date('2026-12-05T00:00:00.000Z').getTime();
const PAST = '2026-10-14T05:22:14.781Z';
const FUTURE = '2026-12-20T00:00:00.000Z';

describe('resolveBillingTierFromSubscriptionRow', () => {
  it('resolves an active paid window', () => {
    expect(
      resolveBillingTierFromSubscriptionRow(
        { tier: 'pro', status: 'active', currentPeriodEnd: FUTURE },
        NOW,
      ),
    ).toBe('PRO');
  });

  it('returns FREE for an expired paid window', () => {
    expect(
      resolveBillingTierFromSubscriptionRow(
        { tier: 'pro', status: 'active', currentPeriodEnd: PAST },
        NOW,
      ),
    ).toBe('FREE');
  });

  it('keeps a contributor grant valid when metadata expires after the ledger period', () => {
    expect(
      resolveBillingTierFromSubscriptionRow(
        {
          tier: 'pro',
          status: 'active',
          currentPeriodEnd: PAST,
          metadata: JSON.stringify({ contributorGrant: true, expiresAt: FUTURE }),
        },
        NOW,
      ),
    ).toBe('CONTRIBUTOR');
  });

  it('expires a contributor grant when the metadata window is past', () => {
    expect(
      resolveBillingTierFromSubscriptionRow(
        {
          tier: 'pro',
          status: 'active',
          currentPeriodEnd: PAST,
          metadata: JSON.stringify({ contributorGrant: true, expiresAt: PAST }),
        },
        NOW,
      ),
    ).toBe('FREE');
  });

  it('treats an active row with no expiry as non-expiring', () => {
    expect(
      resolveBillingTierFromSubscriptionRow(
        { tier: 'pro', status: 'active', currentPeriodEnd: null },
        NOW,
      ),
    ).toBe('PRO');
  });
});

describe('resolveSubscriptionRowExpiry', () => {
  it('returns the later of the ledger period and metadata expiry', () => {
    expect(
      resolveSubscriptionRowExpiry({
        currentPeriodEnd: PAST,
        metadata: JSON.stringify({ contributorGrant: true, expiresAt: FUTURE }),
      }),
    ).toBe(FUTURE);
  });
});
