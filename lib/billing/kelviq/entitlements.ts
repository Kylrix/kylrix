import { getKelviqClient } from '@/lib/billing/kelviq/client';

/**
 * Kelviq feature gate. The published Pro/Teams plans currently declare no
 * feature flags, so this returns false for every id until a feature is added
 * to a Kelviq plan. Fail closed on any API error.
 */
export async function kelviqHasFeature(
  customerId: string | null | undefined,
  featureId: string | null | undefined,
): Promise<boolean> {
  const id = String(customerId || '').trim();
  const feature = String(featureId || '').trim();
  if (!id || !feature) return false;

  try {
    const client = getKelviqClient();
    return Boolean(await client.entitlements.hasAccess({ customerId: id, featureId: feature }));
  } catch (error) {
    console.error('[Kelviq] Entitlement check failed:', error);
    return false;
  }
}
