// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  startAuthentication: vi.fn(),
  startRegistration: vi.fn(),
  parsePasskeyMeta: vi.fn(),
  resolvePasskeyRpId: vi.fn(),
  transportsForPasskeyEntry: vi.fn(),
  arrayBufferToBase64: vi.fn(),
  bufferToBase64Url: vi.fn(),
  isWebAuthnSupported: vi.fn(),
  unwrapMekWithPasskeySeed: vi.fn(),
  wrapMekWithPasskeySeed: vi.fn(),
  getRandomValues: vi.fn(),
}))

vi.mock('@simplewebauthn/browser', () => ({
  startAuthentication: mocks.startAuthentication,
  startRegistration: mocks.startRegistration,
}))
vi.mock('./passkey-webauthn-options', () => ({
  parsePasskeyMeta: mocks.parsePasskeyMeta,
  resolvePasskeyRpId: mocks.resolvePasskeyRpId,
  transportsForPasskeyEntry: mocks.transportsForPasskeyEntry,
}))
vi.mock('./webauthn-utils', () => ({
  arrayBufferToBase64: mocks.arrayBufferToBase64,
  bufferToBase64Url: mocks.bufferToBase64Url,
  isWebAuthnSupported: mocks.isWebAuthnSupported,
}))
vi.mock('./vault-crypto', () => ({
  unwrapMekWithPasskeySeed: mocks.unwrapMekWithPasskeySeed,
  wrapMekWithPasskeySeed: mocks.wrapMekWithPasskeySeed,
}))

import {
  performPasskeyRegistration,
  unlockMekWithPasskey
  
} from './passkey-client'
import type {PasskeyUnlockEntry} from './passkey-client';

const PRF_SALT = new TextEncoder().encode('kylrix-unified-salt-v1')
const MEK = new Uint8Array([10, 11, 12])

function parsedMeta(overrides: Record<string, unknown> = {}) {
  return {
    credentialId: 'parsed-id',
    prf: true,
    transports: ['internal'],
    authPasskey: true,
    rpId: 'parsed.example',
    ...overrides,
  }
}

function validEntry(overrides: PasskeyUnlockEntry = {}): PasskeyUnlockEntry {
  return {
    type: 'passkey',
    credentialId: 'cred-1',
    prf: true,
    wrappedKey: 'wrapped-key',
    transports: ['internal'],
    ...overrides,
  }
}

function authResponse(prfFirst: unknown, id = 'cred-1') {
  return {
    id,
    clientExtensionResults: {
      prf: {
        results: {
          first: prfFirst,
        },
      },
    },
  }
}

function registrationResponse(
  prfFirst: unknown,
  transports: unknown = ['internal'],
  id = 'cred-1',
) {
  return {
    id,
    response: transports === undefined ? undefined : { transports },
    clientExtensionResults: {
      prf: {
        results: {
          first: prfFirst,
        },
      },
    },
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.getRandomValues.mockImplementation((array: Uint8Array) => {
    array.fill(7)
    return array
  })
  vi.stubGlobal('crypto', { getRandomValues: mocks.getRandomValues })
  mocks.bufferToBase64Url.mockReturnValue('challenge-b64')
  mocks.arrayBufferToBase64.mockReturnValue('user-b64')
  mocks.resolvePasskeyRpId.mockReturnValue('example.test')
  mocks.transportsForPasskeyEntry.mockImplementation((entry: { transports?: unknown }) =>
    Array.isArray(entry?.transports) ? entry.transports : ['internal'],
  )
  mocks.parsePasskeyMeta.mockReturnValue(parsedMeta())
  mocks.isWebAuthnSupported.mockReturnValue(true)
  mocks.startAuthentication.mockResolvedValue(
    authResponse(new Uint8Array([1, 2, 3]).buffer),
  )
  mocks.startRegistration.mockResolvedValue(
    registrationResponse(new Uint8Array([4, 5, 6]).buffer),
  )
  mocks.unwrapMekWithPasskeySeed.mockResolvedValue(new Uint8Array([9, 8, 7]))
  mocks.wrapMekWithPasskeySeed.mockResolvedValue('wrapped-out')
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('unlockMekWithPasskey', () => {
  it('requires a browser and at least one usable passkey entry', async () => {
    vi.stubGlobal('window', undefined)
    try {
      await expect(unlockMekWithPasskey({ entries: [validEntry()] })).resolves.toEqual({
        ok: false,
        reason: 'failed',
        error: 'Passkeys are only available in the browser.',
      })
    } finally {
      vi.unstubAllGlobals()
      vi.stubGlobal('crypto', { getRandomValues: mocks.getRandomValues })
    }

    mocks.parsePasskeyMeta.mockReturnValue(
      parsedMeta({ credentialId: null, prf: false }),
    )
    await expect(
      unlockMekWithPasskey({
        entries: [
          { type: 'masterpass', credentialId: 'ignored', prf: true, wrappedKey: 'w' },
          { type: 'passkey', credentialId: 'no-prf', prf: false, wrappedKey: 'w' },
          { type: 'passkey', credentialId: 'no-key', prf: true, wrappedKey: '   ' },
          { type: 'passkey', credentialId: 'bad-key', prf: true, wrappedKey: 42 as never },
          { type: 'passkey', prf: true, wrappedKey: 'w' },
          {
            type: 'passkey',
            account: 'passkey',
            salt: 'salt-1',
            prf: true,
            wrappedKey: 'w',
            credentialId: '   ',
          },
        ],
      }),
    ).resolves.toEqual({ ok: false, reason: 'no-passkeys' })
    expect(mocks.startAuthentication).not.toHaveBeenCalled()
  })

  it('resolves entries using parsed fallbacks and explicit overrides', async () => {
    mocks.parsePasskeyMeta
      .mockReturnValueOnce(parsedMeta({ credentialId: 'parsed-1', transports: ['nfc'] }))
      .mockReturnValueOnce(
        parsedMeta({ credentialId: 'parsed-2', prf: true, transports: ['usb'] }),
      )
      .mockReturnValueOnce(parsedMeta({ credentialId: 'parsed-3', transports: ['hybrid'] }))

    mocks.startAuthentication.mockResolvedValue(
      authResponse(new Uint8Array([1, 2]).buffer, 'parsed-1'),
    )
    await expect(
      unlockMekWithPasskey({
        entries: [
          {
            type: 'passkey',
            account: 'alice',
            params: 'params-1',
            salt: 'salt-1',
            metadata: 'meta-1',
            createdAt: '2026-01-01',
            wrappedKey: ' wrapped-1 ',
          },
          validEntry({ credentialId: undefined, prf: undefined, transports: undefined, wrappedKey: 'w2' }),
          validEntry({
            credentialId: '  explicit-2  ',
            prf: undefined,
            wrappedKey: '  wrapped-2  ',
            transports: ['usb'],
            authPasskey: true,
            rpId: '  explicit.example  ',
          }),
        ],
      }),
    ).resolves.toMatchObject({ ok: true, credentialId: 'parsed-1' })

    expect(mocks.parsePasskeyMeta).toHaveBeenNthCalledWith(1, {
      account: 'alice',
      params: 'params-1',
      nonce: 'salt-1',
      metadata: 'meta-1',
      createdAt: '2026-01-01',
    })
    expect(mocks.parsePasskeyMeta).toHaveBeenNthCalledWith(2, {
      account: undefined,
      params: null,
      nonce: null,
      metadata: undefined,
      createdAt: undefined,
    })
    const options = mocks.startAuthentication.mock.calls[0][0].optionsJSON
    expect(options.challenge).toBe('challenge-b64')
    expect(options.rpId).toBe('example.test')
    expect(options.allowCredentials).toEqual([
      { id: 'parsed-1', type: 'public-key', transports: ['nfc'] },
      { id: 'parsed-2', type: 'public-key', transports: ['usb'] },
      { id: 'explicit-2', type: 'public-key', transports: ['usb'] },
    ])
    expect(options.userVerification).toBe('preferred')
    expect(options.timeout).toBe(60000)
    expect(options.extensions).toEqual({
      prf: {
        eval: {
          first: PRF_SALT,
        },
      },
    })
    expect(mocks.getRandomValues).toHaveBeenCalledWith(expect.any(Uint8Array))
    expect(mocks.getRandomValues.mock.calls[0][0]).toHaveLength(32)
    expect(mocks.bufferToBase64Url).toHaveBeenCalledWith(expect.any(ArrayBuffer))
    expect(mocks.resolvePasskeyRpId).toHaveBeenCalledWith(window.location.hostname)
  })

  it('unwraps the MEK with normalized ArrayBuffer and view PRF results', async () => {
    const arrayBuffer = new Uint8Array([1, 2, 3, 4]).buffer
    mocks.startAuthentication.mockResolvedValueOnce(authResponse(arrayBuffer))
    mocks.unwrapMekWithPasskeySeed.mockResolvedValueOnce(new Uint8Array([5, 6, 7]))
    await expect(unlockMekWithPasskey({ entries: [validEntry()] })).resolves.toEqual({
      ok: true,
      mek: new Uint8Array([5, 6, 7]),
      credentialId: 'cred-1',
    })
    const firstSeed = mocks.unwrapMekWithPasskeySeed.mock.calls[0][0] as Uint8Array
    expect(Array.from(firstSeed)).toEqual([1, 2, 3, 4])
    expect(firstSeed).not.toBe(arrayBuffer)
    expect(mocks.unwrapMekWithPasskeySeed).toHaveBeenCalledWith(
      expect.any(Uint8Array),
      'wrapped-key',
    )

    const backing = new Uint8Array([0, 9, 8, 0])
    const view = new Uint8Array(backing.buffer, 1, 2)
    mocks.startAuthentication.mockResolvedValueOnce(authResponse(view))
    mocks.unwrapMekWithPasskeySeed.mockResolvedValueOnce(new Uint8Array([7]))
    await expect(unlockMekWithPasskey({ entries: [validEntry()] })).resolves.toMatchObject({
      ok: true,
      credentialId: 'cred-1',
    })
    const secondSeed = mocks.unwrapMekWithPasskeySeed.mock.calls[1][0] as Uint8Array
    expect(Array.from(secondSeed)).toEqual([9, 8])
  })

  it('rejects missing or empty PRF results', async () => {
    const values: unknown[] = [
      undefined,
      null,
      new ArrayBuffer(0),
      new Uint8Array(0),
      'not-bytes',
      {},
    ]
    for (const value of values) {
      mocks.startAuthentication.mockResolvedValueOnce(authResponse(value))
      await expect(unlockMekWithPasskey({ entries: [validEntry()] })).resolves.toEqual({
        ok: false,
        reason: 'failed',
        error:
          'This passkey cannot unlock your vault because it did not provide a PRF result. Use your master password instead.',
      })
    }
    mocks.startAuthentication.mockResolvedValueOnce({ id: 'cred-1' })
    await expect(unlockMekWithPasskey({ entries: [validEntry()] })).resolves.toMatchObject({
      ok: false,
      reason: 'failed',
    })
    expect(mocks.unwrapMekWithPasskeySeed).not.toHaveBeenCalled()
  })

  it('handles cancelled, aborted, and failed authentication ceremonies', async () => {
    const preAborted = new AbortController()
    preAborted.abort()
    await expect(
      unlockMekWithPasskey({ entries: [validEntry()], signal: preAborted.signal }),
    ).resolves.toEqual({ ok: false, reason: 'cancelled' })
    expect(mocks.startAuthentication).not.toHaveBeenCalled()

    let resolveAuth: ((value: unknown) => void) | null = null
    mocks.startAuthentication.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveAuth = resolve
      }),
    )
    const midAbort = new AbortController()
    const pending = unlockMekWithPasskey({
      entries: [validEntry()],
      signal: midAbort.signal,
    })
    await Promise.resolve()
    midAbort.abort()
    await expect(pending).resolves.toEqual({ ok: false, reason: 'cancelled' })
    ;(resolveAuth as ((value: unknown) => void) | null)?.(authResponse(new Uint8Array([1]).buffer))

    const abortError = Object.assign(new Error('aborted'), { name: 'AbortError' })
    mocks.startAuthentication.mockRejectedValueOnce(abortError)
    await expect(unlockMekWithPasskey({ entries: [validEntry()] })).resolves.toEqual({
      ok: false,
      reason: 'cancelled',
    })

    const notAllowed = Object.assign(new Error('denied'), { name: 'NotAllowedError' })
    mocks.startAuthentication.mockRejectedValueOnce(notAllowed)
    await expect(unlockMekWithPasskey({ entries: [validEntry()] })).resolves.toEqual({
      ok: false,
      reason: 'cancelled',
    })

    mocks.startAuthentication.mockRejectedValueOnce(new Error('device error'))
    await expect(unlockMekWithPasskey({ entries: [validEntry()] })).resolves.toEqual({
      ok: false,
      reason: 'failed',
      error: 'device error',
    })

    mocks.startAuthentication.mockRejectedValueOnce({})
    await expect(unlockMekWithPasskey({ entries: [validEntry()] })).resolves.toEqual({
      ok: false,
      reason: 'failed',
      error: 'Passkey verification failed',
    })

    const syncAbort = new AbortController()
    mocks.startAuthentication.mockImplementationOnce(() => {
      syncAbort.abort()
      return Promise.resolve(authResponse(new Uint8Array([1]).buffer)) as never
    })
    await expect(
      unlockMekWithPasskey({ entries: [validEntry()], signal: syncAbort.signal }),
    ).resolves.toEqual({ ok: false, reason: 'cancelled' })

    const signaled = new AbortController()
    mocks.startAuthentication.mockRejectedValueOnce(new Error('denied with signal'))
    await expect(
      unlockMekWithPasskey({ entries: [validEntry()], signal: signaled.signal }),
    ).resolves.toEqual({
      ok: false,
      reason: 'failed',
      error: 'denied with signal',
    })

    mocks.startAuthentication.mockResolvedValueOnce(
      authResponse(new Uint8Array([2, 3]).buffer),
    )
    mocks.unwrapMekWithPasskeySeed.mockResolvedValueOnce(new Uint8Array([4]))
    await expect(
      unlockMekWithPasskey({
        entries: [validEntry()],
        signal: new AbortController().signal,
      }),
    ).resolves.toMatchObject({ ok: true, mek: new Uint8Array([4]) })
  })

  it('rejects unregistered credentials and failed unwraps', async () => {
    mocks.startAuthentication.mockResolvedValueOnce(
      authResponse(new Uint8Array([1, 2]).buffer, 'other-credential'),
    )
    await expect(unlockMekWithPasskey({ entries: [validEntry()] })).resolves.toEqual({
      ok: false,
      reason: 'failed',
      error: 'Authenticated with an unregistered passkey.',
    })

    mocks.startAuthentication.mockResolvedValueOnce({
      id: 42,
      clientExtensionResults: { prf: { results: { first: new Uint8Array([1]).buffer } } },
    })
    await expect(unlockMekWithPasskey({ entries: [validEntry()] })).resolves.toEqual({
      ok: false,
      reason: 'failed',
      error: 'Authenticated with an unregistered passkey.',
    })

    mocks.startAuthentication.mockResolvedValueOnce(
      authResponse(new Uint8Array([1, 2]).buffer),
    )
    mocks.unwrapMekWithPasskeySeed.mockResolvedValueOnce(null)
    await expect(unlockMekWithPasskey({ entries: [validEntry()] })).resolves.toEqual({
      ok: false,
      reason: 'failed',
      error:
        'This passkey did not unwrap your vault key. Use your master password, or add a new passkey from an unlocked vault.',
    })
  })
})

describe('performPasskeyRegistration', () => {
  it('requires a supported browser', async () => {
    mocks.isWebAuthnSupported.mockReturnValueOnce(false)
    await expect(
      performPasskeyRegistration({ userId: 'user-1', name: 'Laptop', mek: MEK }),
    ).rejects.toThrow('Passkeys are not supported in this browser.')

    vi.stubGlobal('window', undefined)
    try {
      await expect(
        performPasskeyRegistration({ userId: 'user-1', name: 'Laptop', mek: MEK }),
      ).rejects.toThrow('Passkeys are not supported in this browser.')
    } finally {
      vi.unstubAllGlobals()
      vi.stubGlobal('crypto', { getRandomValues: mocks.getRandomValues })
    }
    expect(mocks.startRegistration).not.toHaveBeenCalled()
  })

  it('registers a passkey, wraps the MEK, and filters transports', async () => {
    const prfView = new Uint8Array(new Uint8Array([0, 4, 5, 0]).buffer, 1, 2)
    const regResp = registrationResponse(prfView, ['internal', '  hybrid  ', 42, '', 'usb'])
    mocks.startRegistration.mockResolvedValueOnce(regResp)
    const result = await performPasskeyRegistration({
      userId: 'user-1',
      name: 'Laptop',
      mek: MEK,
    })
    expect(result).toMatchObject({
      expectedChallenge: 'challenge-b64',
      wrappedKey: 'wrapped-out',
      prfEnabled: true,
      rpId: 'example.test',
      credentialId: 'cred-1',
      transports: ['internal', 'hybrid', 'usb'],
    })
    expect(result.registrationResponse).toBe(regResp)
    const options = mocks.startRegistration.mock.calls[0][0].optionsJSON
    expect(options.challenge).toBe('challenge-b64')
    expect(options.rp).toEqual({ name: 'Kylrix', id: 'example.test' })
    expect(options.user).toEqual({
      id: 'user-b64',
      name: 'user-1',
      displayName: 'user-1',
    })
    expect(options.pubKeyCredParams).toEqual([
      { alg: -7, type: 'public-key' },
      { alg: -257, type: 'public-key' },
    ])
    expect(options.authenticatorSelection).toEqual({
      authenticatorAttachment: 'platform',
      residentKey: 'required',
      userVerification: 'preferred',
    })
    expect(options.timeout).toBe(60000)
    expect(options.attestation).toBe('none')
    expect(options.extensions).toEqual({
      prf: {
        eval: {
          first: PRF_SALT,
        },
      },
    })
    expect(mocks.resolvePasskeyRpId).toHaveBeenCalledWith(window.location.hostname)
    const encodedUserId = mocks.arrayBufferToBase64.mock.calls[0][0] as ArrayBuffer
    expect(new TextDecoder().decode(encodedUserId)).toBe('user-1')
    const wrappedSeed = mocks.wrapMekWithPasskeySeed.mock.calls[0][0] as Uint8Array
    expect(Array.from(wrappedSeed)).toEqual([4, 5])
    expect(mocks.wrapMekWithPasskeySeed).toHaveBeenCalledWith(expect.any(Uint8Array), MEK)
  })

  it('rejects registrations without a usable PRF result', async () => {
    const values: unknown[] = [
      undefined,
      new ArrayBuffer(0),
      new Uint8Array(0),
      'bad',
      null,
    ]
    for (const value of values) {
      mocks.startRegistration.mockResolvedValueOnce(registrationResponse(value))
      await expect(
        performPasskeyRegistration({ userId: 'user-1', name: 'Laptop', mek: MEK }),
      ).rejects.toThrow('does not support the PRF extension')
    }
    mocks.startRegistration.mockResolvedValueOnce({ id: 'cred-1' })
    await expect(
      performPasskeyRegistration({ userId: 'user-1', name: 'Laptop', mek: MEK }),
    ).rejects.toThrow('does not support the PRF extension')
    expect(mocks.wrapMekWithPasskeySeed).not.toHaveBeenCalled()
  })

  it('returns no transports when the response omits them and propagates ceremony errors', async () => {
    mocks.startRegistration.mockResolvedValueOnce({
      id: 'cred-1',
      clientExtensionResults: {
        prf: { results: { first: new Uint8Array([4, 5]).buffer } },
      },
    })
    await expect(
      performPasskeyRegistration({ userId: 'user-1', name: 'Laptop', mek: MEK }),
    ).resolves.toMatchObject({ transports: [] })

    mocks.startRegistration.mockResolvedValueOnce(
      registrationResponse(new Uint8Array([4, 5]).buffer, 'internal'),
    )
    await expect(
      performPasskeyRegistration({ userId: 'user-1', name: 'Laptop', mek: MEK }),
    ).resolves.toMatchObject({ transports: [] })

    mocks.startRegistration.mockRejectedValueOnce(new Error('registration cancelled'))
    await expect(
      performPasskeyRegistration({ userId: 'user-1', name: 'Laptop', mek: MEK }),
    ).rejects.toThrow('registration cancelled')
  })
})
