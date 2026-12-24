import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  arrayBufferToBase64,
  base64ToArrayBuffer,
  base64UrlToBuffer,
  bufferToBase64Url,
  isWebAuthnGetAvailable,
  isWebAuthnSupported,
  performNativePasskeyAuthentication,
} from './webauthn-utils'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  vi.resetModules()
})

describe('webauthn buffer helpers', () => {
  it('round-trips base64 and base64url values', () => {
    const bytes = new Uint8Array([0, 1, 2, 250, 251, 252, 253, 254, 255])
    const url = bufferToBase64Url(bytes)
    expect(url).not.toContain('+')
    expect(url).not.toContain('/')
    expect(url).not.toContain('=')
    expect(new Uint8Array(base64UrlToBuffer(url))).toEqual(bytes)

    const standard = arrayBufferToBase64(bytes.buffer)
    expect(new Uint8Array(base64ToArrayBuffer(standard))).toEqual(bytes)
    expect(new Uint8Array(base64ToArrayBuffer(url))).toEqual(bytes)
  })

  it('handles null and invalid inputs', () => {
    expect(bufferToBase64Url(null)).toBe('')
    expect(bufferToBase64Url(undefined)).toBe('')
    expect(bufferToBase64Url(new Uint8Array(bytesUndefinedView()).subarray(0, 0))).toBe('')
    expect(bufferToBase64Url({} as never)).toBe('')
    expect(arrayBufferToBase64(null)).toBe('')
    expect(base64UrlToBuffer(null).byteLength).toBe(0)
    expect(base64UrlToBuffer('').byteLength).toBe(0)
    expect(base64ToArrayBuffer(null).byteLength).toBe(0)
    expect(base64ToArrayBuffer('').byteLength).toBe(0)
  })

  it('handles views with offsets', () => {
    const buffer = new ArrayBuffer(4)
    new Uint8Array(buffer).set([10, 20, 30, 40])
    const view = new Uint8Array(buffer, 1, 2)
    expect(bufferToBase64Url(view)).toBe('FB4')
    expect(arrayBufferToBase64(view)).toBe(arrayBufferToBase64(new Uint8Array([20, 30])))
  })

  it('reports browser capability safely in node', () => {
    expect(isWebAuthnGetAvailable()).toBe(false)
    expect(isWebAuthnSupported()).toBe(false)
  })

  it('cleans prototype bindings on module load and reports cleanup errors', async () => {
    const prototype = { toJSON: vi.fn() }
    vi.stubGlobal('window', { PublicKeyCredential: { prototype } })
    vi.resetModules()
    await import('./webauthn-utils')
    expect('toJSON' in prototype).toBe(false)

    const lockedPrototype: Record<string, unknown> = {}
    Object.defineProperty(lockedPrototype, 'toJSON', {
      configurable: false,
      value: vi.fn(),
    })
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.stubGlobal('window', { PublicKeyCredential: { prototype: lockedPrototype } })
    vi.resetModules()
    await import('./webauthn-utils')
    expect(errorSpy).toHaveBeenCalledWith(
      'Failed to clean up WebAuthn prototype bindings:',
      expect.any(TypeError),
    )
  })

  it('checks each browser capability branch', () => {
    vi.stubGlobal('window', {})
    vi.stubGlobal('navigator', undefined)
    expect(isWebAuthnGetAvailable()).toBe(false)

    vi.stubGlobal('navigator', {})
    expect(isWebAuthnGetAvailable()).toBe(false)

    vi.stubGlobal('navigator', { credentials: {} })
    expect(isWebAuthnGetAvailable()).toBe(false)

    vi.stubGlobal('navigator', { credentials: { get: () => null } })
    expect(isWebAuthnGetAvailable()).toBe(true)

    expect(isWebAuthnSupported()).toBe(false)
    vi.stubGlobal('window', { PublicKeyCredential: function PublicKeyCredential() {} })
    expect(isWebAuthnSupported()).toBe(true)
  })

  it('performs native passkey authentication and serializes credentials', async () => {
    const rawId = new Uint8Array([1, 2, 3]).buffer
    const authenticatorData = new Uint8Array([4, 5]).buffer
    const clientDataJSON = new Uint8Array([6, 7]).buffer
    const signature = new Uint8Array([8, 9]).buffer
    const userHandle = new Uint8Array([10, 11]).buffer
    const get = vi.fn().mockResolvedValue({
      id: 'credential-id',
      rawId,
      type: 'public-key',
      response: {
        authenticatorData,
        clientDataJSON,
        signature,
        userHandle,
      },
      authenticatorAttachment: 'platform',
      getClientExtensionResults: () => ({ prf: true }),
    })
    vi.stubGlobal('window', {})
    vi.stubGlobal('navigator', { credentials: { get } })

    const result = await performNativePasskeyAuthentication({
      challenge: bufferToBase64Url(new Uint8Array([1, 2])),
      allowCredentials: [{ id: bufferToBase64Url(rawId), type: 'public-key', transports: ['internal'] }],
      timeout: 60000,
    })

    expect(get).toHaveBeenCalledWith({
      publicKey: expect.objectContaining({
        challenge: expect.any(ArrayBuffer),
        allowCredentials: [
          {
            id: expect.any(ArrayBuffer),
            type: 'public-key',
            transports: ['internal'],
          },
        ],
        timeout: 60000,
      }),
    })
    const calledPublicKey = get.mock.calls[0][0].publicKey
    expect(new Uint8Array(calledPublicKey.challenge)).toEqual(new Uint8Array([1, 2]))
    expect(new Uint8Array(calledPublicKey.allowCredentials[0].id)).toEqual(new Uint8Array([1, 2, 3]))
    expect(result).toEqual({
      id: 'credential-id',
      rawId: bufferToBase64Url(rawId),
      type: 'public-key',
      response: {
        authenticatorData: bufferToBase64Url(authenticatorData),
        clientDataJSON: bufferToBase64Url(clientDataJSON),
        signature: bufferToBase64Url(signature),
        userHandle: bufferToBase64Url(userHandle),
      },
      authenticatorAttachment: 'platform',
      clientExtensionResults: { prf: true },
    })
  })

  it('drops absent allow credentials and tolerates optional assertion fields', async () => {
    const response = {
      authenticatorData: new Uint8Array([1]).buffer,
      clientDataJSON: new Uint8Array([2]).buffer,
      signature: new Uint8Array([3]).buffer,
      userHandle: null,
    }
    const get = vi.fn().mockResolvedValue({
      id: 'cred-2',
      rawId: new Uint8Array([4]).buffer,
      type: 'public-key',
      response,
      getClientExtensionResults: () => ({}),
    })
    vi.stubGlobal('window', {})
    vi.stubGlobal('navigator', { credentials: { get } })

    const result = await performNativePasskeyAuthentication({
      challenge: bufferToBase64Url(new Uint8Array([5])),
      allowCredentials: [],
    })
    expect(get.mock.calls[0][0].publicKey).not.toHaveProperty('allowCredentials')
    expect((result.response as any).userHandle).toBeNull()
    expect(result.authenticatorAttachment).toBeNull()

    await performNativePasskeyAuthentication({
      challenge: bufferToBase64Url(new Uint8Array([6])),
      allowCredentials: 'bad',
    })
    expect(get.mock.calls[1][0].publicKey).not.toHaveProperty('allowCredentials')
  })

  it('rejects unsupported browsers, cancelled prompts, and missing assertions', async () => {
    vi.stubGlobal('window', {})
    vi.stubGlobal('navigator', {})
    await expect(performNativePasskeyAuthentication({ challenge: 'AQI' })).rejects.toThrow(
      'WebAuthn is not supported in this browser',
    )

    const get = vi.fn().mockResolvedValue(null)
    vi.stubGlobal('navigator', { credentials: { get } })
    await expect(performNativePasskeyAuthentication({ challenge: 'AQI' })).rejects.toThrow(
      'Authentication was not completed',
    )
  })
})

function bytesUndefinedView(): ArrayBuffer {
  return new ArrayBuffer(0)
}
