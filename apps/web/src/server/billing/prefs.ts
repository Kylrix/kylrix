// Namespace import (not named) so Vite's browser-external shim is only touched
// when one of these functions actually runs on the server. Named imports are
// rewritten to top-level property reads and abort client hydration.
import * as nodeCrypto from 'node:crypto'

function signingSecret(): string {
  // KYLRIX_MEK is deliberately excluded: rotating the seal root must not
  // invalidate existing subscription signatures.
  const configured = (
    process.env.VIEWER_TOKEN_SECRET ??
    process.env.SUBSCRIPTION_SIGNING_SECRET ??
    process.env.BETTER_AUTH_SECRET ??
    ''
  ).trim()
  if (configured) return configured
  if (process.env.NODE_ENV === 'production') {
    throw new Error('A subscription signing secret must be configured')
  }
  return 'kylrix-subscription-key-dev-only'
}

export function computeSubscriptionSig(userId: string, tier: string, expiresAtIso: string): string {
  return nodeCrypto.createHmac('sha256', signingSecret()).update(`${userId}:${tier}:${expiresAtIso}`).digest('hex')
}

export function verifySubscriptionSig(
  userId: string,
  tier: string,
  expiresAtIso: string,
  sig: string,
): boolean {
  if (!sig) return false
  const expected = computeSubscriptionSig(userId, tier, expiresAtIso)
  const sigHash = nodeCrypto.createHash('sha256').update(sig).digest()
  const expectedHash = nodeCrypto.createHash('sha256').update(expected).digest()
  return nodeCrypto.timingSafeEqual(sigHash, expectedHash)
}

/**
 * Mirrors the billing keys other clients read from user prefs, so entitlement
 * gates stay aligned with the subscriptions table after an activation.
 */
export function applyProSubscriptionWindowToPrefs(
  prefs: Record<string, unknown>,
  expiresAtIso: string,
  tier: string,
  userId: string,
): Record<string, unknown> {
  const raw = String(tier).toUpperCase()
  const normalized =
    raw === 'LIFETIME' || raw === 'TEAMS' || raw === 'ORG' ? raw : 'PRO'
  return {
    ...prefs,
    tier: normalized,
    subscriptionTier: normalized,
    subscriptionExpiresAt: expiresAtIso,
    isLifetime: normalized === 'LIFETIME',
    subscriptionSig: computeSubscriptionSig(userId, normalized, expiresAtIso),
  }
}
