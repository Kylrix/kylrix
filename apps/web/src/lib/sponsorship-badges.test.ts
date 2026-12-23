import { describe, expect, it } from 'vitest'
import { resolveBadgeForAmount } from './sponsorship-badges'

describe('resolveBadgeForAmount', () => {
  it('maps amounts to the right sponsor badge tiers', () => {
    expect(resolveBadgeForAmount(4.99)).toBeNull()
    expect(resolveBadgeForAmount(5)?.id).toBe('sponsor_supporter')
    expect(resolveBadgeForAmount(24.99)?.id).toBe('sponsor_supporter')
    expect(resolveBadgeForAmount(25)?.id).toBe('sponsor_patron')
    expect(resolveBadgeForAmount(99)?.id).toBe('sponsor_patron')
    expect(resolveBadgeForAmount(100)?.id).toBe('sponsor_builder')
    expect(resolveBadgeForAmount(499)?.id).toBe('sponsor_builder')
    expect(resolveBadgeForAmount(500)?.id).toBe('sponsor_sovereign')
  })
})
