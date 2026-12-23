import { createHash } from 'node:crypto'
import { afterEach, describe, expect, it } from 'vitest'
import { fingerprintKey, getEnvRootKeyBuffer, parseKeyMaterial } from './env-key'

const original = { mek: process.env.KYLRIX_MEK, nodeEnv: process.env.NODE_ENV }
afterEach(() => {
  if (original.mek === undefined) delete process.env.KYLRIX_MEK
  else process.env.KYLRIX_MEK = original.mek
  if (original.nodeEnv === undefined) delete process.env.NODE_ENV
  else process.env.NODE_ENV = original.nodeEnv
})

describe('parseKeyMaterial', () => {
  it('parses 64-char hex, 44-char base64, and hashes anything else', () => {
    expect(parseKeyMaterial('ab'.repeat(32)).equals(Buffer.from('ab'.repeat(32), 'hex'))).toBe(true)
    const b64 = Buffer.alloc(32, 7).toString('base64')
    expect(b64).toHaveLength(44)
    expect(parseKeyMaterial(b64).equals(Buffer.alloc(32, 7))).toBe(true)
    const arbitrary = 'my arbitrary secret'
    expect(parseKeyMaterial(arbitrary).equals(createHash('sha256').update(arbitrary).digest())).toBe(true)
    expect(parseKeyMaterial('')).toHaveLength(32)
  })
})

describe('getEnvRootKeyBuffer', () => {
  it('uses KYLRIX_MEK when configured', () => {
    process.env.KYLRIX_MEK = 'ab'.repeat(32)
    expect(getEnvRootKeyBuffer().toString('hex')).toBe('ab'.repeat(32))
  })

  it('uses a deterministic dev key outside production', () => {
    delete process.env.KYLRIX_MEK
    delete process.env.NODE_ENV
    const expected = createHash('sha256').update('kylrix-dev-master-encryption-key-local-only').digest()
    expect(getEnvRootKeyBuffer().equals(expected)).toBe(true)
  })

  it('throws in production without KYLRIX_MEK', () => {
    delete process.env.KYLRIX_MEK
    process.env.NODE_ENV = 'production'
    expect(() => getEnvRootKeyBuffer()).toThrow('KYLRIX_MEK must be configured in production')
  })
})

describe('fingerprintKey', () => {
  it('returns a stable 16-character fingerprint', () => {
    const key = Buffer.from('abc')
    const fp = fingerprintKey(key)
    expect(fp).toHaveLength(16)
    expect(fp).toBe(createHash('sha256').update(key).digest('hex').slice(0, 16))
  })
})
