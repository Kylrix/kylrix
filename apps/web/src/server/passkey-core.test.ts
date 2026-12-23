import { createHmac } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  getRequestHeaders: vi.fn(),
  configuredPublicOrigin: vi.fn(() => 'https://kylrix.tech'),
  insert: vi.fn(),
}))

vi.mock('@tanstack/react-start/server', () => ({
  getRequestHeaders: mocks.getRequestHeaders,
}))
vi.mock('../lib/deployment-mode', () => ({
  configuredPublicOrigin: mocks.configuredPublicOrigin,
}))
const schema = vi.hoisted(() => ({
  verification: { id: 'verification.id' },
}))
vi.mock('./db/schema', () => schema)
vi.mock('./db/client', () => ({
  db: { insert: mocks.insert },
  schema,
}))

import {
  CHALLENGE_TTL_MS,
  burnChallenge,
  createChallengeToken,
  parseTransportList,
  passkeySecret,
  resolveOrigin,
  updateKeychainPasskeyMetadata,
  verifyChallengeToken,
} from './passkey-core'

const savedEnv = {
  BETTER_AUTH_SECRET: process.env.BETTER_AUTH_SECRET,
  APPWRITE_API: process.env.APPWRITE_API,
  NODE_ENV: process.env.NODE_ENV,
}

function restoreEnv() {
  for (const [key, value] of Object.entries(savedEnv)) {
    if (value === undefined) delete process.env[key]
    else process.env[key] = value
  }
}

function headersFor(host: string | null, forwarded?: string) {
  const map = new Map<string, string>()
  if (host !== null) map.set('host', host)
  if (forwarded !== undefined) map.set('x-forwarded-host', forwarded)
  return { get: (name: string) => map.get(name) ?? null }
}

beforeEach(() => {
  vi.clearAllMocks()
  delete process.env.BETTER_AUTH_SECRET
  delete process.env.APPWRITE_API
  process.env.NODE_ENV = 'test'
  mocks.getRequestHeaders.mockReturnValue(headersFor('localhost:3000'))
  mocks.configuredPublicOrigin.mockReturnValue('https://kylrix.tech')
  mocks.insert.mockReset()
})

afterEach(() => {
  restoreEnv()
  vi.useRealTimers()
})

describe('passkeySecret', () => {
  it('prefers env secrets and falls back in development', () => {
    expect(passkeySecret()).toBe('secret-key-fallback-dev-only')
    process.env.APPWRITE_API = 'appwrite-secret'
    expect(passkeySecret()).toBe('appwrite-secret')
    process.env.BETTER_AUTH_SECRET = 'better-secret'
    expect(passkeySecret()).toBe('better-secret')
  })

  it('throws in production without a secret', () => {
    process.env.NODE_ENV = 'production'
    expect(() => passkeySecret()).toThrow(
      'A challenge signing secret must be configured in production',
    )
  })
})

describe('resolveOrigin', () => {
  it('uses loopback request hosts outside production', () => {
    mocks.getRequestHeaders.mockReturnValue(headersFor('LocalHost:3000'))
    expect(resolveOrigin()).toEqual({ rpID: 'localhost', origin: 'http://localhost:3000' })

    mocks.getRequestHeaders.mockReturnValue(headersFor(null, '127.0.0.1:5173, proxy.local'))
    expect(resolveOrigin()).toEqual({ rpID: '127.0.0.1', origin: 'http://127.0.0.1:5173' })

    mocks.getRequestHeaders.mockReturnValue(headersFor('[::1]:3000'))
    expect(resolveOrigin()).toEqual({ rpID: '::1', origin: 'http://[::1]:3000' })

    mocks.getRequestHeaders.mockReturnValue(headersFor('example.test:3000'))
    expect(resolveOrigin()).toEqual({ rpID: 'kylrix.tech', origin: 'https://kylrix.tech' })
  })

  it('rejects malformed hosts and production loopback hosts', () => {
    for (const host of ['', '   ', 'bad/host', 'bad host', 'user@host', 'a?b', 'x'.repeat(254), 'localhost:abc']) {
      mocks.getRequestHeaders.mockReturnValue(headersFor(host))
      expect(resolveOrigin()).toEqual({ rpID: 'kylrix.tech', origin: 'https://kylrix.tech' })
    }

    mocks.getRequestHeaders.mockImplementation(() => {
      throw new Error('headers unavailable')
    })
    expect(resolveOrigin()).toEqual({ rpID: 'kylrix.tech', origin: 'https://kylrix.tech' })

    mocks.getRequestHeaders.mockReturnValue(headersFor('localhost:3000'))
    process.env.NODE_ENV = 'production'
    expect(resolveOrigin()).toEqual({ rpID: 'kylrix.tech', origin: 'https://kylrix.tech' })
  })

  it('normalizes configured origins and tolerates invalid ones', () => {
    mocks.getRequestHeaders.mockReturnValue(headersFor(''))
    mocks.configuredPublicOrigin.mockReturnValue('https://www.kylrix.space/base/')
    expect(resolveOrigin()).toEqual({ rpID: 'kylrix.space', origin: 'https://www.kylrix.space' })

    mocks.configuredPublicOrigin.mockReturnValue('not a url')
    expect(resolveOrigin()).toEqual({ rpID: 'localhost', origin: 'not a url' })

    mocks.configuredPublicOrigin.mockReturnValue('')
    expect(resolveOrigin()).toEqual({ rpID: 'localhost', origin: '' })
  })
})

describe('challenge tokens', () => {
  it('creates and verifies signed tokens', () => {
    process.env.BETTER_AUTH_SECRET = 'signing-secret'
    const expiresAt = Date.now() + 60_000
    const token = createChallengeToken('challenge-1', expiresAt)
    expect(verifyChallengeToken(token)).toEqual({
      valid: true,
      challenge: 'challenge-1',
      expiresAt,
    })
  })

  it('rejects malformed, tampered, expired, and production-missing-secret tokens', () => {
    process.env.BETTER_AUTH_SECRET = 'signing-secret'
    const expiresAt = Date.now() + 60_000
    const token = createChallengeToken('challenge-1', expiresAt)
    for (const bad of ['', 'a', 'a.b.c', '.sig', 'payload.', `${token}tampered`]) {
      expect(verifyChallengeToken(bad)).toEqual({ valid: false })
    }

    const sign = (payload: string) => {
      const payloadB64 = Buffer.from(payload).toString('base64url')
      const sig = createHmac('sha256', 'signing-secret').update(payloadB64).digest('base64url')
      return `${payloadB64}.${sig}`
    }
    expect(verifyChallengeToken(sign('not json'))).toEqual({ valid: false })
    expect(verifyChallengeToken(sign(JSON.stringify({ c: '', e: expiresAt })))).toEqual({
      valid: false,
    })
    expect(verifyChallengeToken(sign(JSON.stringify({ c: 'x', e: 'nope' })))).toEqual({
      valid: false,
    })

    const expired = createChallengeToken('old', Date.now() - 1)
    expect(verifyChallengeToken(expired)).toEqual({ valid: false, expired: true })

    delete process.env.BETTER_AUTH_SECRET
    process.env.NODE_ENV = 'production'
    expect(verifyChallengeToken(token)).toEqual({ valid: false })
  })
})

describe('burnChallenge', () => {
  it('inserts a hashed verification id and reports conflicts', async () => {
    mocks.insert.mockImplementation(() => ({
      values: (values: unknown) => {
        expect(values).toMatchObject({
          identifier: 'passkey-login-challenge',
          value: 'challenge-1',
        })
        expect((values as { id: string }).id).toMatch(/^pkchal_[a-f0-9]{64}$/)
        expect((values as { expiresAt: Date }).expiresAt).toBeInstanceOf(Date)
        return {
          onConflictDoNothing: () => ({
            returning: async () => [{ id: (values as { id: string }).id }],
          }),
        }
      },
    }))
    await expect(burnChallenge('token-1', 'challenge-1', Date.now())).resolves.toBe(true)

    mocks.insert.mockImplementationOnce(() => ({
      values: () => ({
        onConflictDoNothing: () => ({ returning: async () => [] }),
      }),
    }))
    await expect(burnChallenge('token-1', 'challenge-1', Date.now())).resolves.toBe(false)

    mocks.insert.mockImplementationOnce(() => {
      throw new Error('db failed')
    })
    await expect(burnChallenge('token-1', 'challenge-1', Date.now())).resolves.toBe(false)
  })
})

describe('keychain metadata helpers', () => {
  const baseRow = {
    id: 'k1',
    userId: 'u1',
    account: 'passkey',
    type: 'passkey',
    encryptedPayload: 'x',
    nonce: null,
    metadata: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  }

  it('merges patches into metadata and params', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-03-01T00:00:00.000Z'))
    const result = updateKeychainPasskeyMetadata(
      {
        ...baseRow,
        metadata: JSON.stringify({ name: 'Old', params: JSON.stringify({ keep: true }) }),
      } as never,
      { name: 'New', authPasskey: false, counter: 3 },
    )
    expect(result.nonce).toBe(JSON.stringify({ keep: true, name: 'New', authPasskey: false, counter: 3 }))
    expect(JSON.parse(result.metadata)).toEqual({
      name: 'New',
      authPasskey: false,
      counter: 3,
      params: result.nonce,
    })
    expect(result.updatedAt).toBe('2026-03-01T00:00:00.000Z')
    vi.useRealTimers()
  })

  it('handles string/object/array/malformed metadata and nonce fallbacks', () => {
    expect(
      JSON.parse(updateKeychainPasskeyMetadata({ ...baseRow } as never, {}).metadata),
    ).toEqual({ params: '{}' })

    const invalidMeta = updateKeychainPasskeyMetadata(
      { ...baseRow, metadata: 'not-json', nonce: '{"fromNonce":1}' } as never,
      { counter: 1 },
    )
    expect(JSON.parse(invalidMeta.nonce)).toEqual({ fromNonce: 1, counter: 1 })
    expect(JSON.parse(invalidMeta.metadata)).toEqual({
      counter: 1,
      params: invalidMeta.nonce,
    })

    const arrayMeta = updateKeychainPasskeyMetadata(
      { ...baseRow, metadata: '[1,2]', nonce: '[3]' } as never,
      { name: 'Only Name' },
    )
    expect(JSON.parse(arrayMeta.nonce)).toEqual({ name: 'Only Name' })
    expect(JSON.parse(arrayMeta.metadata)).toEqual({
      name: 'Only Name',
      params: arrayMeta.nonce,
    })

    const objectValue = updateKeychainPasskeyMetadata(
      {
        ...baseRow,
        metadata: { existing: 'yes', params: { inner: 1 } } as never,
      } as never,
      { authPasskey: true },
    )
    expect(JSON.parse(objectValue.metadata).existing).toBe('yes')
    expect(JSON.parse(objectValue.nonce)).toEqual({ inner: 1, authPasskey: true })

    const nonObjectParams = updateKeychainPasskeyMetadata(
      { ...baseRow, metadata: JSON.stringify({ params: '[]' }) } as never,
      {},
    )
    expect(nonObjectParams.nonce).toBe('{}')

    const blankMetadata = updateKeychainPasskeyMetadata(
      { ...baseRow, metadata: '   ' } as never,
      {},
    )
    expect(blankMetadata.nonce).toBe('{}')
  })

  it('parses transport lists and challenge TTL', () => {
    expect(CHALLENGE_TTL_MS).toBe(300_000)
    expect(parseTransportList([' usb ', '', 1, 'nfc'])).toEqual(['usb', 'nfc'])
    expect(parseTransportList(' usb, hybrid ,, nfc ')).toEqual(['usb', 'hybrid', 'nfc'])
    expect(parseTransportList('   ')).toEqual([])
    expect(parseTransportList(123)).toEqual([])
    expect(parseTransportList(null)).toEqual([])
  })
})
