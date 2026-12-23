import { describe, expect, it } from 'vitest'
import {
  AET_MAX_DEK_ENTRIES,
  AET_REGEX,
  ZeroExposureError,
  isAgentEnclaveToken,
  toBearerCredential,
  validateAetEnvelope,
} from './zero-exposure'

function b64(bytes: number): string {
  return btoa(String.fromCharCode(...new Array(bytes).fill(0)))
}

function validEnvelope(overrides: Record<string, unknown> = {}) {
  return {
    v: 1,
    alg: 'AES-256-GCM',
    kdf: 'HKDF-SHA256',
    salt: b64(16),
    resources: { credential: true, totp: false, note: true },
    createdAt: '2026-01-01T00:00:00.000Z',
    deks: {
      'credential:abc': {
        algorithm: 'AES-256-GCM',
        iv: b64(12),
        wrappedDek: b64(48),
      },
    },
    ...overrides,
  }
}

describe('AET token helpers', () => {
  const token = `kyl_aet_${'a1b2c3d4'}_${'A'.repeat(32)}.etk_${'ab'.repeat(32)}`

  it('recognizes full agent enclave tokens', () => {
    expect(isAgentEnclaveToken(token)).toBe(true)
    expect(isAgentEnclaveToken(` ${token} `)).toBe(true)
    expect(isAgentEnclaveToken(token.split('.')[0])).toBe(false)
    expect(isAgentEnclaveToken(42)).toBe(false)
    expect(AET_REGEX.test(token)).toBe(true)
  })

  it('strips the encrypted tail for bearer credentials', () => {
    expect(toBearerCredential(token)).toBe(token.split('.')[0])
    expect(toBearerCredential(` ${token} `)).toBe(token.split('.')[0])
    expect(toBearerCredential('plain-token')).toBe('plain-token')
    expect(toBearerCredential('kyl_aet_no_dot')).toBe('kyl_aet_no_dot')
  })
})

describe('validateAetEnvelope', () => {
  it('accepts a valid envelope', () => {
    const envelope = validEnvelope()
    expect(validateAetEnvelope(envelope)).toBe(envelope)
  })

  it('rejects non-objects and mismatched versions/algorithms', () => {
    for (const value of [null, undefined, 'x', 1, []]) {
      expect(() => validateAetEnvelope(value)).toThrow(ZeroExposureError)
    }
    expect(() => validateAetEnvelope(validEnvelope({ v: 2 }))).toThrow('Invalid agent key envelope')
    expect(() => validateAetEnvelope(validEnvelope({ alg: 'AES-128-GCM' }))).toThrow()
    expect(() => validateAetEnvelope(validEnvelope({ kdf: 'PBKDF2' }))).toThrow()
    expect(() => validateAetEnvelope(validEnvelope({ salt: 'short' }))).toThrow()
    expect(() => validateAetEnvelope(validEnvelope({ salt: 123 }))).toThrow()
  })

  it('validates resources and timestamps', () => {
    expect(() => validateAetEnvelope(validEnvelope({ resources: null }))).toThrow()
    expect(() => validateAetEnvelope(validEnvelope({ resources: { credential: true, totp: true, note: 'yes' } }))).toThrow()
    expect(() => validateAetEnvelope(validEnvelope({ createdAt: '' }))).toThrow()
    expect(() => validateAetEnvelope(validEnvelope({ createdAt: 1 }))).toThrow()
  })

  it('validates DEK maps and entries', () => {
    expect(() => validateAetEnvelope(validEnvelope({ deks: null }))).toThrow()
    expect(() => validateAetEnvelope(validEnvelope({ deks: { 'bad key': {} } }))).toThrow()
    expect(() => validateAetEnvelope(validEnvelope({ deks: { 'note:abc': null } }))).toThrow()
    expect(() =>
      validateAetEnvelope(
        validEnvelope({ deks: { 'note:abc': { algorithm: 'AES-128-GCM', iv: b64(12), wrappedDek: b64(48) } } }),
      ),
    ).toThrow()
    expect(() =>
      validateAetEnvelope(
        validEnvelope({ deks: { 'note:abc': { algorithm: 'AES-256-GCM', iv: 'short', wrappedDek: b64(48) } } }),
      ),
    ).toThrow()
    expect(() =>
      validateAetEnvelope(
        validEnvelope({ deks: { 'note:abc': { algorithm: 'AES-256-GCM', iv: b64(12), wrappedDek: b64(12) } } }),
      ),
    ).toThrow()

    const tooMany: Record<string, unknown> = {}
    for (let i = 0; i <= AET_MAX_DEK_ENTRIES; i += 1) {
      tooMany[`note:n${i}`] = { algorithm: 'AES-256-GCM', iv: b64(12), wrappedDek: b64(48) }
    }
    expect(() => validateAetEnvelope(validEnvelope({ deks: tooMany }))).toThrow()
  })
})
