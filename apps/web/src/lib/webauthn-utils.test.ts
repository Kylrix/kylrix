import { describe, expect, it } from 'vitest'
import {
  arrayBufferToBase64,
  base64ToArrayBuffer,
  base64UrlToBuffer,
  bufferToBase64Url,
  isWebAuthnGetAvailable,
  isWebAuthnSupported,
} from './webauthn-utils'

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
})

function bytesUndefinedView(): ArrayBuffer {
  return new ArrayBuffer(0)
}
