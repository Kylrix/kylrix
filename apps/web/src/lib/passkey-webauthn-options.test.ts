import { describe, expect, it } from 'vitest'
import {
  isLocalPasskeyHostname,
  passkeyDeviceKind,
  passkeyMatchesHostname,
  passkeyUseLabels,
  parsePasskeyMeta,
  resolvePasskeyRpId,
  transportsForPasskeyEntry
  
} from './passkey-webauthn-options'
import type {PasskeyTransport} from './passkey-webauthn-options';

describe('parsePasskeyMeta', () => {
  it('parses JSON metadata and params with fallbacks', () => {
    const parsed = parsePasskeyMeta({
      account: 'alice@example.test',
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
      metadata: JSON.stringify({
        credentialId: 'cred-1',
        publicKey: 'pub',
        counter: 4.8,
        transports: [' internal ', 'usb', 3, ''],
        authPasskey: false,
        rpId: 'kylrix.tech',
        prf: true,
        name: 'Laptop',
        created: '2025-01-01',
        deviceType: 'singleDevice',
        backedUp: 'true',
        aaguid: 'guid-1',
      }),
    })
    expect(parsed).toEqual({
      credentialId: 'cred-1',
      publicKey: 'pub',
      counter: 4,
      transports: ['internal', 'usb'],
      authPasskey: false,
      rpId: 'kylrix.tech',
      prf: true,
      name: 'Laptop',
      created: '2025-01-01',
      deviceType: 'singleDevice',
      backedUp: true,
      aaguid: 'guid-1',
    })
  })

  it('reads params, string transports, defaults and invalid records', () => {
    const parsed = parsePasskeyMeta({
      account: 'passkey',
      nonce: JSON.stringify({
        credentialId: 'cred-2',
        counter: -2,
        transports: 'usb, nfc,',
        authPasskey: 'false',
        backedUp: 'false',
        prf: 1,
      }),
      createdAt: 'not-a-date',
    })
    expect(parsed).toMatchObject({
      credentialId: 'cred-2',
      counter: 0,
      transports: ['usb', 'nfc'],
      authPasskey: false,
      backedUp: false,
      prf: true,
      created: 'not-a-date',
    })

    const fallback = parsePasskeyMeta({
      account: 'fallback',
      metadata: '{bad json',
      params: 'not-json',
      createdAt: new Date('invalid'),
    })
    expect(fallback).toMatchObject({
      credentialId: 'fallback',
      authPasskey: true,
      backedUp: null,
      created: null,
      transports: [],
    })
    expect(parsePasskeyMeta({ account: 'masterpass' }).credentialId).toBeNull()
    expect(parsePasskeyMeta({ metadata: { params: { name: 'Nested' }, authPasskey: 1 } }).authPasskey).toBe(true)
    expect(parsePasskeyMeta({ metadata: { backedUp: null, counter: '3' } }).counter).toBe(3)
    expect(parsePasskeyMeta({ metadata: { backedUp: 'other' } }).backedUp).toBeNull()
    expect(parsePasskeyMeta({ metadata: { params: { credentialId: 'p' } } }).created).toBeNull()
    expect(
      parsePasskeyMeta({
        account: 'blank',
        metadata: '   ',
        params: '',
        nonce: '  ',
        createdAt: new Date('2026-02-02T00:00:00.000Z'),
      }),
    ).toMatchObject({ credentialId: 'blank', created: '2026-02-02T00:00:00.000Z' })
    expect(
      parsePasskeyMeta({ metadata: '[]', params: '"text"', nonce: '42' }),
    ).toMatchObject({ credentialId: null, created: null })
    expect(parsePasskeyMeta({ metadata: { backedUp: true } }).backedUp).toBe(true)
    expect(parsePasskeyMeta({ metadata: { backedUp: false } }).backedUp).toBe(false)
  })
})

describe('rp id helpers', () => {
  it('resolves trusted hosts and preserves unknown hosts', () => {
    expect(resolvePasskeyRpId('')).toBe('localhost')
    expect(resolvePasskeyRpId('LOCALHOST.')).toBe('localhost')
    expect(resolvePasskeyRpId('127.0.0.1')).toBe('127.0.0.1')
    expect(resolvePasskeyRpId('www.kylrix.tech')).toBe('kylrix.tech')
    expect(resolvePasskeyRpId('kylrix.space')).toBe('kylrix.space')
    expect(resolvePasskeyRpId('sub.kylrix.tech')).toBe('sub.kylrix.tech')
  })

  it('identifies local hostnames', () => {
    expect(isLocalPasskeyHostname('localhost')).toBe(true)
    expect(isLocalPasskeyHostname('127.0.0.1')).toBe(true)
    expect(isLocalPasskeyHostname('kylrix.tech')).toBe(false)
  })

  it('matches passkeys to hosts', () => {
    expect(passkeyMatchesHostname(null, 'example.test')).toBe(true)
    expect(passkeyMatchesHostname('anything', '')).toBe(false)
    expect(passkeyMatchesHostname('localhost', 'localhost')).toBe(true)
    expect(passkeyMatchesHostname('127.0.0.1', '127.0.0.1')).toBe(true)
    expect(passkeyMatchesHostname('kylrix.tech', 'localhost')).toBe(false)
    expect(passkeyMatchesHostname('kylrix.tech', 'www.kylrix.tech')).toBe(true)
    expect(passkeyMatchesHostname('kylrix.tech', 'sub.kylrix.tech')).toBe(false)
    expect(passkeyMatchesHostname('kylrix.space', 'www.kylrix.space')).toBe(true)
    expect(passkeyMatchesHostname('Kylrix.Tech', 'KYLRIX.TECH.')).toBe(true)
    expect(passkeyMatchesHostname('example.test', 'example.test')).toBe(true)
    expect(passkeyMatchesHostname('example.test', 'other.test')).toBe(false)
  })
})

describe('transport and display helpers', () => {
  it('filters transports and defaults to internal', () => {
    expect(transportsForPasskeyEntry(null)).toEqual(['internal'])
    expect(transportsForPasskeyEntry(undefined)).toEqual(['internal'])
    expect(transportsForPasskeyEntry({ transports: ['usb', 'unknown', ' nfc '] })).toEqual([
      'usb',
      'nfc',
    ])
    expect(transportsForPasskeyEntry({ transports: 'USB, BLE' })).toEqual(['usb', 'ble'])
    expect(transportsForPasskeyEntry({ transports: 'unknown' })).toEqual(['internal'])
    expect(
      transportsForPasskeyEntry({
        metadata: JSON.stringify({ params: { transports: ['hybrid'] } }),
      }),
    ).toEqual(['hybrid'])
    expect(
      transportsForPasskeyEntry({
        metadata: JSON.stringify({ transports: 'nfc' }),
      }),
    ).toEqual(['nfc'])
    expect(transportsForPasskeyEntry({ transports: [] })).toEqual(['internal'])
    expect(transportsForPasskeyEntry({ transports: [1, 'usb'] })).toEqual(['usb'])
  })

  it('classifies device kinds', () => {
    expect(passkeyDeviceKind(['internal'])).toBe('This device')
    expect(passkeyDeviceKind(['HYBRID'])).toBe('This device')
    expect(passkeyDeviceKind(['usb'])).toBe('Security key')
    expect(passkeyDeviceKind(['nfc'])).toBe('Security key')
    expect(passkeyDeviceKind(['ble'])).toBe('Security key')
    expect(passkeyDeviceKind([] as PasskeyTransport[])).toBe('Passkey')
    expect(passkeyDeviceKind(['other'])).toBe('Passkey')
  })

  it('builds passkey use labels', () => {
    expect(passkeyUseLabels({ authPasskey: true, hasVaultKey: true })).toEqual(['Sign in', 'Unlock'])
    expect(passkeyUseLabels({ authPasskey: false, hasVaultKey: false })).toEqual([])
    expect(passkeyUseLabels({ hasLogin: true })).toEqual(['Sign in', 'Unlock'])
    expect(passkeyUseLabels({})).toEqual(['Unlock'])
  })
})
