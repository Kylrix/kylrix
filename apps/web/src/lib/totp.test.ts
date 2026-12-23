import { describe, expect, it } from 'vitest'
import { generateTotp, secondsRemaining } from './totp'

// RFC 6238 test vector secret ("12345678901234567890" in base32).
const SECRET = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ'

describe('generateTotp', () => {
  it('matches RFC 6238 vectors for SHA1/SHA256/SHA512', () => {
    const timestamp = 59_000
    expect(generateTotp(SECRET, { timestamp, digits: 8 })).toBe('94287082')
    const secret256 = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQGEZA===='
    const secret512 =
      'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQGEZDGNA='
    expect(generateTotp(secret256, { timestamp, digits: 8, algorithm: 'SHA256' })).toBe('46119246')
    expect(generateTotp(secret512, { timestamp, digits: 8, algorithm: 'SHA-512' })).toBe('90693936')
  })

  it('supports defaults, custom steps, and lowercase/whitespace secrets', () => {
    expect(generateTotp(SECRET.toLowerCase().replace(/(.{4})/g, '$1 '), { timestamp: 59_000 })).toBe(
      '287082',
    )
    expect(generateTotp(SECRET, { timestamp: 59_000, step: 60, digits: 8 })).toHaveLength(8)
    expect(generateTotp(SECRET, { timestamp: 59_000, step: 0, digits: 0 })).toHaveLength(6)
  })

  it('skips invalid base32 characters and defaults the timestamp', () => {
    expect(generateTotp(SECRET + '1!')).toMatch(/^\d{6}$/)
    expect(generateTotp(SECRET + '1!', { timestamp: 59_000 })).toBe(
      generateTotp(SECRET, { timestamp: 59_000 }),
    )
  })

  it('returns dashes for missing secrets', () => {
    expect(generateTotp(null)).toBe('------')
    expect(generateTotp('', { digits: 8 })).toBe('--------')
    expect(generateTotp('', { digits: -1 })).toBe('------')
  })
})

describe('secondsRemaining', () => {
  it('computes remaining seconds within the step', () => {
    expect(secondsRemaining(30, 0)).toBe(30)
    expect(secondsRemaining(30, 29_000)).toBe(1)
    expect(secondsRemaining(0, 0)).toBe(30)
  })
})
