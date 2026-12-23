import crypto from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const savedKeys = {
  KYLRIX_MEK: process.env.KYLRIX_MEK,
  NODE_ENV: process.env.NODE_ENV,
}

function hkdf(ikm: Buffer, salt: string, info: string): Buffer {
  const prk = crypto.createHmac('sha256', salt).update(ikm).digest()
  return crypto.createHmac('sha256', prk).update(Buffer.concat([Buffer.from(info), Buffer.from([1])])).digest()
}

function encryptLegacy(value: string, rootKey: Buffer): string {
  const key = hkdf(rootKey, 'kylrix:at-rest:salt:v1', 'kylrix:at-rest:key:v1')
  const iv = crypto.randomBytes(12)
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv)
  cipher.setAAD(Buffer.from('kylrix:at-rest:v1', 'utf8'))
  const ciphertext = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()])
  const tag = cipher.getAuthTag()
  return `kenc1:${iv.toString('base64url')}:${tag.toString('base64url')}:${ciphertext.toString('base64url')}`
}

beforeEach(() => {
  vi.resetModules()
  process.env.NODE_ENV = 'test'
  process.env.KYLRIX_MEK = 'test-root-material'
})

afterEach(() => {
  for (const [key, value] of Object.entries(savedKeys)) {
    if (value === undefined) delete process.env[key]
    else process.env[key] = value
  }
})

async function load() {
  return import('./at-rest')
}

describe('at-rest envelope detection', () => {
  it('recognizes current and legacy envelopes only', async () => {
    const mod = await load()
    const current = `kenc2:${'a'.repeat(16)}:${'b'.repeat(22)}:${'c'}`
    const legacy = `kenc1:${'a'.repeat(16)}:${'b'.repeat(22)}:${'c'}`
    expect(mod.isAtRestEncrypted(current)).toBe(true)
    expect(mod.isCurrentAtRestEncrypted(current)).toBe(true)
    expect(mod.isLegacyAtRestEncrypted(current)).toBe(false)
    expect(mod.isAtRestEncrypted(legacy)).toBe(true)
    expect(mod.isCurrentAtRestEncrypted(legacy)).toBe(false)
    expect(mod.isLegacyAtRestEncrypted(legacy)).toBe(true)
    for (const value of ['', null, undefined, 123, 'kenc2:short', `kenc3:${'a'.repeat(16)}:${'b'.repeat(22)}:${'c'}`]) {
      expect(mod.isAtRestEncrypted(value)).toBe(false)
    }
  })
})

describe('current key encryption', () => {
  it('requires initialization before encrypting or decrypting current values', async () => {
    const mod = await load()
    expect(() => mod.encryptAtRestValue('secret')).toThrow(
      'At-rest encryption key is not initialized',
    )
    const current = `kenc2:${'a'.repeat(16)}:${'b'.repeat(22)}:${'c'}`
    expect(() => mod.decryptAtRestValue(current)).toThrow(
      'At-rest encryption key is not initialized',
    )
  })

  it('round-trips strings with randomized envelopes and leaves plain values untouched', async () => {
    const mod = await load()
    mod.setAtRestRootKey(Buffer.from('active-root-key'))
    expect(mod.encryptAtRestValue('')).toBe('')
    expect(mod.decryptAtRestValue('')).toBe('')

    const first = mod.encryptAtRestValue('top secret')
    const second = mod.encryptAtRestValue('top secret')
    expect(first).not.toBe(second)
    expect(mod.isCurrentAtRestEncrypted(first)).toBe(true)
    expect(first).toMatch(/^kenc2:/)
    expect(mod.decryptAtRestValue(first)).toBe('top secret')
    expect(mod.decryptAtRestValue('plain text')).toBe('plain text')
    expect(mod.decryptNullableAtRestValue(null)).toBeNull()
    expect(mod.decryptNullableAtRestValue(undefined)).toBeNull()
    expect(mod.decryptNullableAtRestValue(42)).toBe('42')
    expect(mod.decryptNullableAtRestValue(first)).toBe('top secret')
  })

  it('fails on tampered current ciphertext and malformed segments', async () => {
    const mod = await load()
    mod.setAtRestRootKey(Buffer.from('active-root-key'))
    const encrypted = mod.encryptAtRestValue('secret value')
    const parts = encrypted.slice('kenc2:'.length).split(':')
    const tamperedTag = Buffer.from(parts[1], 'base64url')
    tamperedTag[0] ^= 1
    const tampered = `kenc2:${parts[0]}:${tamperedTag.toString('base64url')}:${parts[2]}`
    expect(() => mod.decryptAtRestValue(tampered)).toThrow('Failed to decrypt at-rest value')

    const malformed = `kenc2:${parts[0]}:${parts[1]}:`
    expect(mod.decryptAtRestValue(malformed)).toBe(malformed)
    expect(mod.decryptAtRestValue('kenc2:a:b')).toBe('kenc2:a:b')
  })
})

describe('legacy key fallback', () => {
  it('decrypts legacy envelopes using the env-derived key and caches per fingerprint', async () => {
    const mod = await load()
    const { getEnvRootKeyBuffer } = await import('./env-key')
    const legacy = encryptLegacy('legacy secret', getEnvRootKeyBuffer())
    expect(mod.isLegacyAtRestEncrypted(legacy)).toBe(true)
    expect(mod.decryptAtRestValue(legacy)).toBe('legacy secret')
    expect(mod.decryptAtRestValue(legacy)).toBe('legacy secret')

    process.env.KYLRIX_MEK = 'rotated-root-material'
    const rotated = encryptLegacy('rotated secret', getEnvRootKeyBuffer())
    expect(mod.decryptAtRestValue(rotated)).toBe('rotated secret')
  })

  it('rejects legacy ciphertext encrypted with a different key', async () => {
    const mod = await load()
    process.env.KYLRIX_MEK = 'other-root'
    const { getEnvRootKeyBuffer } = await import('./env-key')
    const legacy = encryptLegacy('legacy secret', getEnvRootKeyBuffer())
    process.env.KYLRIX_MEK = 'test-root-material'
    expect(() => mod.decryptAtRestValue(legacy)).toThrow('Failed to decrypt at-rest value')
  })
})
