import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  select: vi.fn(),
  update: vi.fn(),
  generateAuthenticationOptions: vi.fn(),
  verifyAuthenticationResponse: vi.fn(),
  burnChallenge: vi.fn(),
  createChallengeToken: vi.fn(() => 'challenge-token'),
  parseTransportList: vi.fn((value: unknown) =>
    typeof value === 'string'
      ? value
          .split(',')
          .map((item) => item.trim())
          .filter(Boolean)
      : Array.isArray(value)
        ? value.filter((item): item is string => typeof item === 'string')
        : [],
  ),
  resolveOrigin: vi.fn(() => ({ rpID: 'localhost', origin: 'http://localhost:3000' })),
  updateKeychainPasskeyMetadata: vi.fn(() => ({
    nonce: '{}',
    metadata: '{}',
    updatedAt: '2026-03-01T00:00:00.000Z',
  })),
  verifyChallengeToken: vi.fn(),
}))

vi.mock('drizzle-orm', () => ({
  and: vi.fn((...parts: unknown[]) => ({ op: 'and', parts })),
  eq: vi.fn((left: unknown, right: unknown) => ({ op: 'eq', left, right })),
}))
vi.mock('@simplewebauthn/server', () => ({
  generateAuthenticationOptions: mocks.generateAuthenticationOptions,
  verifyAuthenticationResponse: mocks.verifyAuthenticationResponse,
}))
const schema = vi.hoisted(() => ({
  keychain: {
    id: 'keychain.id',
    userId: 'keychain.userId',
    type: 'keychain.type',
    account: 'keychain.account',
    metadata: 'keychain.metadata',
    nonce: 'keychain.nonce',
  },
  passkey: {
    id: 'passkey.id',
    userId: 'passkey.userId',
    credentialID: 'passkey.credentialID',
    publicKey: 'passkey.publicKey',
    counter: 'passkey.counter',
    transports: 'passkey.transports',
  },
}))
vi.mock('./db/schema', () => schema)
vi.mock('./db/client', () => ({
  db: { select: mocks.select, update: mocks.update },
  schema,
}))
vi.mock('./passkey-core', () => ({
  burnChallenge: mocks.burnChallenge,
  CHALLENGE_TTL_MS: 300_000,
  createChallengeToken: mocks.createChallengeToken,
  parseTransportList: mocks.parseTransportList,
  resolveOrigin: mocks.resolveOrigin,
  updateKeychainPasskeyMetadata: mocks.updateKeychainPasskeyMetadata,
  verifyChallengeToken: mocks.verifyChallengeToken,
}))

import {
  getLockedAccountPasskeyOptions,
  verifyLockedAccountPasskey,
} from './passkey-lockdown'

type Selection = { keychain?: unknown[]; passkey?: unknown[] }

function setupSelect(selection: Selection) {
  mocks.select.mockImplementation(() => ({
    from: (table: unknown) => ({
      where: () => {
        const rows = table === schema.keychain ? selection.keychain ?? [] : selection.passkey ?? []
        const result = Promise.resolve(rows) as Promise<unknown[]> & {
          limit: (count: number) => Promise<unknown[]>
        }
        result.limit = async () => rows
        return result
      },
    }),
  }))
}

function setupUpdate(error?: unknown) {
  const where = vi.fn(async () => {
    if (error) throw error
  })
  const set = vi.fn(() => ({ where }))
  mocks.update.mockReturnValue({ set })
  return { set, where }
}

const keychainMeta = (metadata: Record<string, unknown>) => ({
  account: 'passkey',
  metadata: JSON.stringify(metadata),
  nonce: null,
})

beforeEach(() => {
  vi.clearAllMocks()
  mocks.generateAuthenticationOptions.mockResolvedValue({
    challenge: 'generated-challenge',
    allowCredentials: [],
  })
  mocks.verifyChallengeToken.mockReturnValue({
    valid: true,
    challenge: 'challenge-1',
    expiresAt: Date.now() + 60_000,
  })
  mocks.burnChallenge.mockResolvedValue(true)
  mocks.verifyAuthenticationResponse.mockResolvedValue({
    verified: true,
    authenticationInfo: { newCounter: 5 },
  })
  mocks.updateKeychainPasskeyMetadata.mockReturnValue({
    nonce: '{"counter":5}',
    metadata: '{"counter":5}',
    updatedAt: '2026-03-01T00:00:00.000Z',
  })
  setupUpdate()
})

describe('getLockedAccountPasskeyOptions', () => {
  it('merges keychain and Better Auth credentials with disabled wins', async () => {
    setupSelect({
      keychain: [
        keychainMeta({ credentialId: 'k1', authPasskey: true }),
        keychainMeta({ credentialId: 'k1', authPasskey: false }),
        keychainMeta({ credentialId: 'k2', authPasskey: true }),
        keychainMeta({ credentialId: '', authPasskey: true }),
      ],
      passkey: [
        { credentialID: 'k1' },
        { credentialID: 'k3' },
        { credentialID: '' },
        { credentialID: 'k2' },
      ],
    })
    mocks.generateAuthenticationOptions.mockResolvedValue({
      challenge: 'generated-challenge',
      rpID: 'localhost',
      nested: { ok: true },
    })

    const result = await getLockedAccountPasskeyOptions('user-1')
    expect(mocks.generateAuthenticationOptions).toHaveBeenCalledWith({
      rpID: 'localhost',
      allowCredentials: [
        { id: 'k2', type: 'public-key' },
        { id: 'k3', type: 'public-key' },
      ],
      userVerification: 'preferred',
    })
    expect(result).toEqual({
      success: true,
      options: { challenge: 'generated-challenge', rpID: 'localhost', nested: { ok: true } },
      challengeToken: 'challenge-token',
    })
    expect(mocks.createChallengeToken).toHaveBeenCalledWith(
      'generated-challenge',
      expect.any(Number),
    )
  })

  it('includes Better Auth credentials when keychain has none', async () => {
    setupSelect({ keychain: [], passkey: [{ credentialID: 'ba-1' }] })
    await expect(getLockedAccountPasskeyOptions('user-1')).resolves.toMatchObject({
      success: true,
    })
    expect(mocks.generateAuthenticationOptions).toHaveBeenCalledWith(
      expect.objectContaining({
        allowCredentials: [{ id: 'ba-1', type: 'public-key' }],
      }),
    )
  })

  it('returns an error when no passkey is available', async () => {
    setupSelect({ keychain: [], passkey: [] })
    await expect(getLockedAccountPasskeyOptions('user-1')).resolves.toEqual({
      success: false,
      error: 'No passkey is available for this account.',
    })
    expect(mocks.generateAuthenticationOptions).not.toHaveBeenCalled()
  })

  it('returns thrown errors and a fallback for non-errors', async () => {
    setupSelect({ keychain: [], passkey: [] })
    mocks.select.mockImplementation(() => {
      throw new Error('select failed')
    })
    await expect(getLockedAccountPasskeyOptions('user-1')).resolves.toEqual({
      success: false,
      error: 'select failed',
    })

    mocks.select.mockImplementation(() => {
      throw 'non-error failure'
    })
    await expect(getLockedAccountPasskeyOptions('user-1')).resolves.toEqual({
      success: false,
      error: 'Could not start passkey verification.',
    })
  })
})

describe('verifyLockedAccountPasskey', () => {
  const validResp = { id: 'cred-1' }

  it('validates response shape, credential id, and token presence', async () => {
    await expect(verifyLockedAccountPasskey('u1', null, 'token')).resolves.toEqual({
      success: false,
      error: 'Invalid passkey response.',
    })
    await expect(verifyLockedAccountPasskey('u1', {}, 'token')).resolves.toEqual({
      success: false,
      error: 'Credential not found.',
    })
    await expect(verifyLockedAccountPasskey('u1', { id: '   ' }, 'token')).resolves.toEqual({
      success: false,
      error: 'Credential not found.',
    })
    await expect(verifyLockedAccountPasskey('u1', validResp, '')).resolves.toEqual({
      success: false,
      error: 'Invalid challenge token.',
    })
    expect(mocks.select).not.toHaveBeenCalled()
  })

  it('looks up keychain rows then falls back to Better Auth rows', async () => {
    setupSelect({ keychain: [], passkey: [] })
    await expect(verifyLockedAccountPasskey('u1', validResp, 'token')).resolves.toEqual({
      success: false,
      error: 'Credential not found.',
    })

    setupSelect({
      keychain: [
        keychainMeta({ credentialId: 'other', publicKey: 'AQID', authPasskey: true }),
      ],
      passkey: [
        {
          id: 'ba-1',
          credentialID: 'cred-1',
          publicKey: Buffer.from([1, 2, 3]).toString('base64'),
          counter: 0,
          transports: 'usb,nfc',
        },
      ],
    })
    const { set } = setupUpdate()
    const result = await verifyLockedAccountPasskey('u1', validResp, 'token')
    expect(result).toEqual({ success: true })
    expect(mocks.parseTransportList).toHaveBeenCalledWith('usb,nfc')
    expect(mocks.verifyAuthenticationResponse).toHaveBeenCalledWith(
      expect.objectContaining({
        credential: expect.objectContaining({
          id: 'cred-1',
          counter: 0,
          transports: ['usb', 'nfc'],
        }),
      }),
    )
    expect(set).toHaveBeenCalledWith({ counter: 5 })
  })

  it('rejects disabled keychain passkeys and missing public keys', async () => {
    setupSelect({
      keychain: [keychainMeta({ credentialId: 'cred-1', publicKey: 'AQID', authPasskey: false })],
    })
    await expect(verifyLockedAccountPasskey('u1', validResp, 'token')).resolves.toEqual({
      success: false,
      error: 'This passkey is not authorized for login.',
    })

    setupSelect({
      keychain: [keychainMeta({ credentialId: 'cred-1', authPasskey: true })],
    })
    await expect(verifyLockedAccountPasskey('u1', validResp, 'token')).resolves.toEqual({
      success: false,
      error: 'This passkey is missing its public key.',
    })

    setupSelect({
      keychain: [
        keychainMeta({ credentialId: 'cred-1', publicKey: '====', authPasskey: true }),
      ],
    })
    await expect(verifyLockedAccountPasskey('u1', validResp, 'token')).resolves.toEqual({
      success: false,
      error: 'This passkey is missing its public key.',
    })
  })

  it('uses keychain metadata and updates counters best effort', async () => {
    const keychainRow = {
      ...keychainMeta({ credentialId: 'cred-1', publicKey: 'AQID', authPasskey: true }),
      id: 'keychain-1',
    }
    setupSelect({ keychain: [keychainRow] })
    await expect(verifyLockedAccountPasskey('u1', validResp, 'token')).resolves.toEqual({
      success: true,
    })
    expect(mocks.updateKeychainPasskeyMetadata).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'keychain-1' }),
      { counter: 5 },
    )
    const update = setupUpdate(new Error('write failed'))
    await expect(verifyLockedAccountPasskey('u1', validResp, 'token')).resolves.toEqual({
      success: true,
    })
    expect(update.where).toHaveBeenCalled()

    setupSelect({
      keychain: [],
      passkey: [
        {
          id: 'ba-1',
          credentialID: 'cred-1',
          publicKey: Buffer.from([1]).toString('base64'),
          counter: 2,
          transports: null,
        },
      ],
    })
    const baUpdate = setupUpdate(new Error('ba write failed'))
    await expect(verifyLockedAccountPasskey('u1', validResp, 'token')).resolves.toEqual({
      success: true,
    })
    expect(baUpdate.where).toHaveBeenCalled()
  })

  it('handles challenge verification outcomes', async () => {
    const keychainRow = {
      ...keychainMeta({ credentialId: 'cred-1', publicKey: 'AQID', authPasskey: true }),
      id: 'keychain-1',
    }
    setupSelect({ keychain: [keychainRow] })

    mocks.verifyChallengeToken.mockReturnValueOnce({ valid: false, expired: true })
    await expect(verifyLockedAccountPasskey('u1', validResp, 'token')).resolves.toEqual({
      success: false,
      error: 'Passkey verification expired. Please retry.',
    })

    mocks.verifyChallengeToken.mockReturnValueOnce({ valid: false })
    await expect(verifyLockedAccountPasskey('u1', validResp, 'token')).resolves.toEqual({
      success: false,
      error: 'Invalid challenge token.',
    })

    mocks.verifyChallengeToken.mockReturnValueOnce({
      valid: true,
      challenge: 'c',
      expiresAt: undefined,
    })
    mocks.burnChallenge.mockResolvedValueOnce(false)
    await expect(verifyLockedAccountPasskey('u1', validResp, 'token')).resolves.toEqual({
      success: false,
      error: 'This passkey challenge was already used. Please retry.',
    })
    expect(mocks.burnChallenge).toHaveBeenLastCalledWith('token', 'c', expect.any(Number))
  })

  it('maps WebAuthn failures and outer errors', async () => {
    const keychainRow = {
      ...keychainMeta({ credentialId: 'cred-1', publicKey: 'AQID', authPasskey: true }),
      id: 'keychain-1',
    }
    setupSelect({ keychain: [keychainRow] })

    mocks.verifyAuthenticationResponse.mockRejectedValueOnce(new Error('bad assertion'))
    await expect(verifyLockedAccountPasskey('u1', validResp, 'token')).resolves.toEqual({
      success: false,
      error: 'bad assertion',
    })

    mocks.verifyAuthenticationResponse.mockRejectedValueOnce('string failure')
    await expect(verifyLockedAccountPasskey('u1', validResp, 'token')).resolves.toEqual({
      success: false,
      error: 'Invalid passkey response.',
    })

    mocks.verifyAuthenticationResponse.mockResolvedValueOnce({
      verified: false,
      authenticationInfo: { newCounter: 1 },
    })
    await expect(verifyLockedAccountPasskey('u1', validResp, 'token')).resolves.toEqual({
      success: false,
      error: 'Invalid passkey response.',
    })

    mocks.select.mockImplementation(() => {
      throw new Error('db down')
    })
    await expect(verifyLockedAccountPasskey('u1', validResp, 'token')).resolves.toEqual({
      success: false,
      error: 'db down',
    })
    mocks.select.mockImplementation(() => {
      throw 'non-error'
    })
    await expect(verifyLockedAccountPasskey('u1', validResp, 'token')).resolves.toEqual({
      success: false,
      error: 'Passkey verification failed.',
    })
  })
})
