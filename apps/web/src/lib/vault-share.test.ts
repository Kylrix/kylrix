// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  prepareVaultShareDek: vi.fn(),
  prepareTotpShareDek: vi.fn(),
  createTotpTempShare: vi.fn(),
  unwrapDekBase64: vi.fn(),
}))

vi.mock('../server/vault', () => ({
  prepareVaultShareDek: mocks.prepareVaultShareDek,
  prepareTotpShareDek: mocks.prepareTotpShareDek,
  createTotpTempShare: mocks.createTotpTempShare,
}))

vi.mock('./vault-crypto', async () => {
  const actual = await vi.importActual<typeof import('./vault-crypto')>('./vault-crypto')
  return { ...actual, unwrapDekBase64: mocks.unwrapDekBase64 }
})

import {
  buildCredentialShareLink,
  buildPublicOriginPath,
  buildTotpShareLink,
  buildTotpTempShareUrl,
  decodeDekFragment,
  mergeMetadataJson,
  parseMetadataObject,
  readWrappedDek,
  rotateTotpShareDek,
  rotateTotpShareDekWithKey,
  rotateVaultShareDek,
  rotateVaultShareDekWithKey,
  sealedTotpFieldPatch,
  sealedVaultFieldPatch,
} from './vault-share'
import { encodeDekFragment } from './vault-crypto'

const mek = new Uint8Array(32)

beforeEach(() => {
  vi.clearAllMocks()
  mocks.unwrapDekBase64.mockResolvedValue('ZGVrLWJ5dGVz')
  mocks.prepareVaultShareDek.mockResolvedValue({
    dek: 'new-wrapped',
    metadata: '{"dek":"new-wrapped"}',
    fields: { password: 'cipher' },
  })
  mocks.prepareTotpShareDek.mockResolvedValue({
    dek: 'new-totp',
    metadata: '{"dek":"new-totp"}',
    fields: { secretKey: 'cipher' },
  })
  mocks.createTotpTempShare.mockResolvedValue({ token: 'temp-token' })
})

describe('metadata and fields helpers', () => {
  it('parses and merges metadata safely', () => {
    expect(parseMetadataObject(null)).toEqual({})
    expect(parseMetadataObject('[1]')).toEqual({})
    expect(parseMetadataObject('{bad')).toEqual({})
    expect(parseMetadataObject('{"a":1}')).toEqual({ a: 1 })
    expect(mergeMetadataJson('{"a":1}', { b: 2 })).toBe('{"a":1,"b":2}')
    expect(mergeMetadataJson('bad', { b: 2 })).toBe('{"b":2}')
  })

  it('reads wrapped DEKs from row fields and metadata fallbacks', () => {
    expect(readWrappedDek({ id: 'x', dek: '  row-dek  ' })).toBe('row-dek')
    expect(readWrappedDek({ id: 'x', metadata: JSON.stringify({ dek: ' meta-dek ' }) })).toBe(
      'meta-dek',
    )
    expect(
      readWrappedDek({
        id: 'x',
        metadata: 'bad',
        pendingMetadata: JSON.stringify({ dek: 'pending-dek' }),
      }),
    ).toBe('pending-dek')
    expect(readWrappedDek({ id: 'x', dek: ' ', metadata: '{"dek":" "}' })).toBeNull()
  })

  it('maps sealed field patches with null fallbacks', () => {
    expect(sealedVaultFieldPatch(null, 'Name')).toEqual({})
    expect(sealedVaultFieldPatch(undefined, 'Name')).toEqual({})
    expect(
      sealedVaultFieldPatch(
        {
          name: null,
          username: 'u',
          password: undefined as never,
          url: null,
          notes: 'n',
          customFields: null,
          cardNumber: '1',
          cardholderName: null,
          cardExpiry: '12/30',
          cardCVV: null,
          cardPIN: '0000',
        },
        'Fallback',
      ),
    ).toEqual({
      name: 'Fallback',
      username: 'u',
      url: null,
      notes: 'n',
      customFields: null,
      cardNumber: '1',
      cardholderName: null,
      cardExpiry: '12/30',
      cardCVV: null,
      cardPIN: '0000',
    })
    expect(sealedVaultFieldPatch({ password: null }, 'N')).toEqual({ password: null })
    expect(
      sealedVaultFieldPatch(
        {
          username: null,
          notes: null,
          cardNumber: null,
          cardExpiry: null,
          cardPIN: null,
        },
        'N',
      ),
    ).toEqual({
      username: null,
      notes: null,
      cardNumber: null,
      cardExpiry: null,
      cardPIN: null,
    })

    expect(sealedTotpFieldPatch(null)).toEqual({})
    expect(
      sealedTotpFieldPatch({
        issuer: null,
        accountName: 'acct',
        url: undefined as never,
        secretKey: 'secret',
      }),
    ).toEqual({ issuer: null, accountName: 'acct', encryptedSecret: 'secret' })
    expect(sealedTotpFieldPatch({ issuer: 'Iss', url: null, secretKey: '' })).toEqual({
      issuer: 'Iss',
      url: null,
    })
    expect(sealedTotpFieldPatch({ url: 'https://example', accountName: null })).toEqual({
      url: 'https://example',
      accountName: null,
    })
  })

  it('builds public origin paths for vault and authenticators', () => {
    expect(buildPublicOriginPath('vault', 'id-1')).toBe(`${window.location.origin}/vault/id-1`)
    expect(buildPublicOriginPath('totp', 'id-2')).toBe(`${window.location.origin}/code/id-2`)
  })

  it('builds relative origin paths without a window object', () => {
    vi.stubGlobal('window', undefined)
    try {
      expect(buildPublicOriginPath('vault', 'id-1')).toBe('/vault/id-1')
      expect(buildPublicOriginPath('totp', 'id-2')).toBe('/code/id-2')
    } finally {
      vi.unstubAllGlobals()
    }
  })
})

describe('build share links', () => {
  it('reuses wrapped DEKs and puts the DEK in the fragment', async () => {
    const link = await buildCredentialShareLink(
      { id: 'v1', dek: ' wrapped-dek ' },
      mek,
      'user-aad',
      'dek-aad',
    )
    expect(mocks.unwrapDekBase64).toHaveBeenCalledWith(
      { dek: 'wrapped-dek' },
      mek,
      'dek-aad',
    )
    expect(link.url).toBe(`${window.location.origin}/vault/v1#${encodeDekFragment('ZGVrLWJ5dGVz')}`)
    expect(link.wrappedDek).toBe('wrapped-dek')
    expect(link.metadata).toBeNull()
    expect(link.fields).toBeNull()
    expect(decodeDekFragment(new URL(link.url).hash.slice(1))).toBe('ZGVrLWJ5dGVz')
  })

  it('creates new DEKs when missing on non-workspace rows', async () => {
    const link = await buildCredentialShareLink({ id: 'v2', metadata: '{"dek":null}' }, mek)
    expect(mocks.prepareVaultShareDek).toHaveBeenCalledWith({
      data: { id: 'v2', mek: expect.any(String), fields: {} },
    })
    expect(link.wrappedDek).toBe('new-wrapped')
    expect(link.metadata).toBe('{"dek":"new-wrapped"}')
    expect(link.fields).toEqual({ password: 'cipher' })
    expect(mocks.unwrapDekBase64).toHaveBeenCalledWith(
      { dek: 'new-wrapped' },
      mek,
      undefined,
    )
  })

  it('requires a DEK for workspace-scoped rows', async () => {
    await expect(
      buildCredentialShareLink({ id: 'v3' }, mek, 'aad'),
    ).rejects.toThrow('This workspace item is missing its encrypted data key')
    await expect(
      buildCredentialShareLink({ id: 'v3' }, mek, null, 'dek-aad'),
    ).rejects.toThrow('This workspace item is missing its encrypted data key')
    await expect(buildTotpShareLink({ id: 't3' }, mek, 'aad')).rejects.toThrow(
      'This workspace authenticator is missing its encrypted data key',
    )
    await expect(buildTotpShareLink({ id: 't3' }, mek, null, 'dek-aad')).rejects.toThrow(
      'This workspace authenticator is missing its encrypted data key',
    )
  })

  it('builds totp links and surfaces unlock errors', async () => {
    const link = await buildTotpShareLink(
      { id: 't1', metadata: JSON.stringify({ dek: 'meta-dek' }) },
      mek,
      'aad',
    )
    expect(link.url).toBe(`${window.location.origin}/code/t1#${encodeDekFragment('ZGVrLWJ5dGVz')}`)
    expect(link.wrappedDek).toBe('meta-dek')

    const created = await buildTotpShareLink({ id: 't2' }, mek)
    expect(mocks.prepareTotpShareDek).toHaveBeenCalledWith({
      data: { id: 't2', mek: expect.any(String), fields: {} },
    })
    expect(created.wrappedDek).toBe('new-totp')
    expect(created.fields).toEqual({ secretKey: 'cipher' })

    mocks.unwrapDekBase64.mockResolvedValueOnce(null)
    await expect(buildTotpShareLink({ id: 't4', dek: 'd' }, mek)).rejects.toThrow(
      'Unlock your vault to create a share link',
    )
  })
})

describe('rotation helpers', () => {
  it('rotates vault and totp share DEKs through server preparation', async () => {
    const vault = await rotateVaultShareDek({ id: 'v1' }, mek)
    expect(vault).toEqual({
      url: '',
      wrappedDek: 'new-wrapped',
      metadata: '{"dek":"new-wrapped"}',
      fields: { password: 'cipher' },
    })
    expect(mocks.prepareVaultShareDek).toHaveBeenCalledWith({
      data: { id: 'v1', mek: expect.any(String), fields: {}, rotate: true },
    })

    const totp = await rotateTotpShareDek({ id: 't1' }, mek)
    expect(totp.wrappedDek).toBe('new-totp')
    expect(mocks.prepareTotpShareDek).toHaveBeenCalledWith({
      data: { id: 't1', mek: expect.any(String), fields: {}, rotate: true },
    })
  })

  it('re-encrypts fields with a supplied key and returns null without fields', async () => {
    expect(await rotateVaultShareDekWithKey(null, mek)).toBeNull()
    expect(await rotateTotpShareDekWithKey(undefined, mek)).toBeNull()
    const vault = await rotateVaultShareDekWithKey(
      { name: 'Site', username: 'user', password: 'secret' },
      mek,
      'aad',
      'dek-aad',
    )
    expect(vault?.wrappedDek).toBeTruthy()
    expect(vault?.fields.name).not.toBe('Site')
    expect(vault?.fields.password).not.toBe('secret')

    const totp = await rotateTotpShareDekWithKey({ secretKey: 'seed' }, mek, 'aad', 'dek-aad')
    expect(totp?.wrappedDek).toBeTruthy()
    expect(totp?.fields.secretKey).not.toBe('seed')

    const vaultAad = await rotateVaultShareDekWithKey({ name: 'Site' }, mek, 'aad')
    expect(vaultAad?.wrappedDek).toBeTruthy()
    const vaultNoAad = await rotateVaultShareDekWithKey({ name: 'Site' }, mek)
    expect(vaultNoAad?.wrappedDek).toBeTruthy()
    const totpAad = await rotateTotpShareDekWithKey({ secretKey: 'seed' }, mek, 'aad')
    expect(totpAad?.wrappedDek).toBeTruthy()
    const totpNoAad = await rotateTotpShareDekWithKey({ secretKey: 'seed' }, mek)
    expect(totpNoAad?.wrappedDek).toBeTruthy()
  })
})

describe('temporary totp share URLs', () => {
  it('encrypts payload and returns token with fragment key', async () => {
    const url = await buildTotpTempShareUrl({
      id: 't9',
      secretKey: '  seed  ',
      now: 1000,
    })
    expect(url.startsWith(`${window.location.origin}/code/t9/temp/temp-token#`)).toBe(true)
    expect(mocks.createTotpTempShare).toHaveBeenCalledWith({
      data: { id: 't9', ciphertext: expect.any(String) },
    })
    const key = new URL(url).hash.slice(1)
    expect(decodeDekFragment(key)).toBeTruthy()

    await buildTotpTempShareUrl({
      id: 't10',
      secretKey: 'seed',
      digits: 8,
      period: 60,
      algorithm: 'SHA256',
    })
    await expect(buildTotpTempShareUrl({ id: 't11', secretKey: '   ' })).rejects.toThrow(
      'Unlock your vault to create a temporary link',
    )
  })
})
