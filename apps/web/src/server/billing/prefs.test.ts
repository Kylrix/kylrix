import { afterEach, describe, expect, it } from 'vitest'
import {
  applyProSubscriptionWindowToPrefs,
  computeSubscriptionSig,
  verifySubscriptionSig,
} from './prefs'

const keys = ['VIEWER_TOKEN_SECRET', 'SUBSCRIPTION_SIGNING_SECRET', 'BETTER_AUTH_SECRET', 'NODE_ENV']
const original = Object.fromEntries(keys.map((key) => [key, process.env[key]]))

afterEach(() => {
  for (const key of keys) {
    if (original[key] === undefined) delete process.env[key]
    else process.env[key] = original[key]
  }
})

describe('subscription signatures', () => {
  it('computes and verifies signatures with configured secret', () => {
    process.env.BETTER_AUTH_SECRET = 'test-secret'
    const sig = computeSubscriptionSig('user-1', 'PRO', '2027-01-01T00:00:00.000Z')
    expect(sig).toMatch(/^[0-9a-f]{64}$/)
    expect(verifySubscriptionSig('user-1', 'PRO', '2027-01-01T00:00:00.000Z', sig)).toBe(true)
    expect(verifySubscriptionSig('user-2', 'PRO', '2027-01-01T00:00:00.000Z', sig)).toBe(false)
    expect(verifySubscriptionSig('user-1', 'PRO', '2027-01-01T00:00:00.000Z', '')).toBe(false)
  })

  it('prefers viewer token secret and allows dev fallback', () => {
    delete process.env.VIEWER_TOKEN_SECRET
    delete process.env.SUBSCRIPTION_SIGNING_SECRET
    delete process.env.BETTER_AUTH_SECRET
    delete process.env.NODE_ENV
    const devSig = computeSubscriptionSig('u', 'PRO', 'x')
    process.env.NODE_ENV = 'production'
    expect(() => computeSubscriptionSig('u', 'PRO', 'x')).toThrow(
      'A subscription signing secret must be configured',
    )
    process.env.SUBSCRIPTION_SIGNING_SECRET = 'sub-secret'
    const subSig = computeSubscriptionSig('u', 'PRO', 'x')
    delete process.env.SUBSCRIPTION_SIGNING_SECRET
    process.env.VIEWER_TOKEN_SECRET = 'viewer-secret'
    const viewerSig = computeSubscriptionSig('u', 'PRO', 'x')
    expect(devSig).not.toBe(subSig)
    expect(subSig).not.toBe(viewerSig)
  })
})

describe('applyProSubscriptionWindowToPrefs', () => {
  it('normalizes tiers and preserves existing prefs', () => {
    process.env.BETTER_AUTH_SECRET = 'test-secret'
    const result = applyProSubscriptionWindowToPrefs({ theme: 'dark' }, '2027-01-01T00:00:00.000Z', 'lifetime', 'u1')
    expect(result).toMatchObject({
      theme: 'dark',
      tier: 'LIFETIME',
      subscriptionTier: 'LIFETIME',
      subscriptionExpiresAt: '2027-01-01T00:00:00.000Z',
      isLifetime: true,
    })
    expect(result.subscriptionSig).toBe(
      computeSubscriptionSig('u1', 'LIFETIME', '2027-01-01T00:00:00.000Z'),
    )
    expect(
      applyProSubscriptionWindowToPrefs({}, 'x', 'teams', 'u1'),
    ).toMatchObject({ tier: 'TEAMS', isLifetime: false })
    expect(
      applyProSubscriptionWindowToPrefs({}, 'x', 'org', 'u1'),
    ).toMatchObject({ tier: 'ORG', isLifetime: false })
    expect(
      applyProSubscriptionWindowToPrefs({}, 'x', 'something', 'u1'),
    ).toMatchObject({ tier: 'PRO', isLifetime: false })
  })
})
