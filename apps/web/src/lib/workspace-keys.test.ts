import { describe, expect, it } from 'vitest'
import {
  bytesToBase64,
  parseKeyToBytes,
  sealFields,
  unwrapDekBase64,
  unsealFieldsStrict,
} from './vault-crypto'
import {
  decodeWdek,
  encodeWdek,
  generateIdentityKeyPair,
  generateWdek,
  parseWorkspaceObjectKeyMeta,
  unwrapIdentityPrivateKey,
  unwrapWorkspaceKeyFromEnvelope,
  WORKSPACE_KEY_SCHEME,
  workspaceKeyEnvelopeAad,
  workspaceKeyMetadataPatch,
  workspaceObjectAad,
  workspaceObjectAads,
  workspaceObjectAadsForKey,
  workspaceObjectAadsForMeta,
  workspaceObjectDataAad,
  workspaceObjectDekAad,
  wrapIdentityPrivateKey,
  wrapWorkspaceKeyForRecipient,
} from './workspace-keys'

const MEK = new Uint8Array(32).fill(5)

describe('workspace key helpers', () => {
  it('generates and wraps identity keys', async () => {
    const pair = await generateIdentityKeyPair()
    expect(pair.publicKey.crv).toBe('X25519')
    expect(pair.privateKey.d).toBeTruthy()
    const wrapped = await wrapIdentityPrivateKey(pair.privateKey, MEK)
    expect(wrapped).toBeTruthy()
    expect(await unwrapIdentityPrivateKey(wrapped, MEK)).toEqual(pair.privateKey)

    const bad = await wrapIdentityPrivateKey({ kty: 'EC', d: 'x' }, MEK)
    await expect(unwrapIdentityPrivateKey(bad, MEK)).rejects.toThrow(
      'Identity key payload is invalid',
    )
    const iv = crypto.getRandomValues(new Uint8Array(12))
    const encrypted = new Uint8Array(
      await crypto.subtle.encrypt(
        { name: 'AES-GCM', iv },
        await crypto.subtle.importKey('raw', MEK, { name: 'AES-GCM' }, false, ['encrypt']),
        new TextEncoder().encode('null'),
      ),
    )
    const combined = new Uint8Array(12 + encrypted.length)
    combined.set(iv, 0)
    combined.set(encrypted, 12)
    await expect(unwrapIdentityPrivateKey(bytesToBase64(combined), MEK)).rejects.toThrow(
      'Identity key payload is invalid',
    )
    await expect(unwrapIdentityPrivateKey('AAAA', MEK)).rejects.toThrow(
      'Wrapped identity key is invalid',
    )
  })

  it('generates, encodes and decodes WDEKs', () => {
    const wdek = generateWdek()
    expect(wdek).toHaveLength(32)
    expect(decodeWdek(encodeWdek(wdek))).toEqual(wdek)
    expect(() => decodeWdek(encodeWdek(new Uint8Array(16)))).toThrow(
      'Workspace key has invalid length',
    )
  })

  it('builds AAD strings for both key versions', () => {
    const base = {
      workspaceId: 'ws-1',
      objectId: 'obj-1',
      workspaceKeyId: 'key-1',
      epoch: 2,
    }
    expect(workspaceKeyEnvelopeAad({ ...base, recipientUserId: 'u', recipientKeyId: 'rk' })).toBe(
      'kylrix-workspace-key-envelope:v1:ws-1:key-1:2:u:rk',
    )
    expect(workspaceObjectAad(base)).toBe('kylrix-workspace-object:v1:ws-1:obj-1:key-1:2')
    expect(workspaceObjectDataAad(base)).toBe('kylrix-workspace-object-data:v2:ws-1:obj-1')
    expect(workspaceObjectDekAad(base)).toBe(
      'kylrix-workspace-object-dek:v2:ws-1:obj-1:key-1:2',
    )
    const legacy = workspaceObjectAads({ ...base, version: 1 })
    expect(legacy).toEqual({
      dataAad: 'kylrix-workspace-object:v1:ws-1:obj-1:key-1:2',
      dekAad: 'kylrix-workspace-object:v1:ws-1:obj-1:key-1:2',
    })
    const v2 = workspaceObjectAads({ ...base, version: 2 })
    expect(v2.dataAad).toContain('data:v2')
    expect(v2.dekAad).toContain('dek:v2')
    expect(
      workspaceObjectAadsForMeta(
        { workspaceId: 'ws-1', workspaceKeyId: 'key-1', epoch: 2, version: 2 },
        'obj-1',
      ),
    ).toEqual(v2)
    expect(
      workspaceObjectAadsForKey(
        { scheme: WORKSPACE_KEY_SCHEME, workspaceId: 'ws-1', keyId: 'key-1', epoch: 2 },
        'obj-1',
      ),
    ).toEqual(v2)
    expect(
      workspaceObjectAadsForKey(
        { scheme: WORKSPACE_KEY_SCHEME, workspaceId: 'ws-1', keyId: 'key-1', epoch: 2 },
        'obj-1',
        1,
      ),
    ).toEqual(legacy)
    expect(workspaceObjectAadsForKey({ scheme: 'legacy', workspaceId: 'ws-1' }, 'obj-1')).toBeUndefined()
    expect(
      workspaceObjectAadsForKey(
        { scheme: WORKSPACE_KEY_SCHEME, workspaceId: null, keyId: 'key-1', epoch: 2 },
        'obj-1',
      ),
    ).toBeUndefined()
  })

  it('wraps and unwraps workspace keys for recipients', async () => {
    const recipient = await generateIdentityKeyPair()
    const other = await generateIdentityKeyPair()
    const wdek = generateWdek()
    const input = {
      wdek,
      recipientPublicKey: recipient.publicKey,
      workspaceId: 'ws-1',
      workspaceKeyId: 'key-1',
      epoch: 3,
      recipientUserId: 'user-1',
      recipientKeyId: 'rk-1',
    }
    const envelope = await wrapWorkspaceKeyForRecipient(input)
    const parsed = JSON.parse(envelope) as Record<string, unknown>
    expect(parsed.v).toBe(1)
    expect(parsed.aad).toBe(workspaceKeyEnvelopeAad(input))
    expect(
      await unwrapWorkspaceKeyFromEnvelope({
        wrappedEnvelope: envelope,
        recipientPrivateKey: recipient.privateKey,
        ...input,
      }),
    ).toEqual(wdek)
    await expect(
      unwrapWorkspaceKeyFromEnvelope({
        wrappedEnvelope: envelope,
        recipientPrivateKey: other.privateKey,
        ...input,
      }),
    ).rejects.toThrow('Could not unlock the workspace key with this identity key')
    const shortEnvelope = await wrapWorkspaceKeyForRecipient({
      ...input,
      wdek: new Uint8Array(16),
    })
    await expect(
      unwrapWorkspaceKeyFromEnvelope({
        wrappedEnvelope: shortEnvelope,
        recipientPrivateKey: recipient.privateKey,
        ...input,
      }),
    ).rejects.toThrow('Could not unlock the workspace key with this identity key')
  })

  it('validates malformed workspace key envelopes', async () => {
    const key = await generateIdentityKeyPair()
    const base = {
      recipientPrivateKey: key.privateKey,
      workspaceId: 'ws-1',
      workspaceKeyId: 'key-1',
      epoch: 1,
      recipientUserId: 'u',
      recipientKeyId: 'rk',
    }
    await expect(
      unwrapWorkspaceKeyFromEnvelope({ ...base, wrappedEnvelope: 'not json' }),
    ).rejects.toThrow('Workspace key envelope is invalid')
    await expect(
      unwrapWorkspaceKeyFromEnvelope({ ...base, wrappedEnvelope: '[]' }),
    ).rejects.toThrow('Unsupported workspace key envelope')
    await expect(
      unwrapWorkspaceKeyFromEnvelope({ ...base, wrappedEnvelope: '{}' }),
    ).rejects.toThrow('Unsupported workspace key envelope')
    await expect(
      unwrapWorkspaceKeyFromEnvelope({
        ...base,
        wrappedEnvelope: JSON.stringify({
          v: 1,
          alg: 'x',
          epk: {},
          salt: 's',
          iv: 'i',
          ct: 'c',
          aad: 'a',
        }),
      }),
    ).rejects.toThrow('Unsupported workspace key envelope')
    await expect(
      unwrapWorkspaceKeyFromEnvelope({
        ...base,
        wrappedEnvelope: JSON.stringify({
          v: 1,
          alg: 'X25519-HKDF-SHA256-AES-256-GCM',
          epk: {},
          salt: 's',
          iv: 'i',
          ct: 'c',
          aad: 'wrong',
        }),
      }),
    ).rejects.toThrow('Workspace key envelope is bound to a different workspace or member')
  })

  it('builds metadata patch and parses object key metadata', () => {
    expect(
      workspaceKeyMetadataPatch({
        scheme: WORKSPACE_KEY_SCHEME,
        workspaceId: 'ws-1',
        keyId: 'key-1',
        epoch: 2,
      }),
    ).toEqual({
      keyScheme: WORKSPACE_KEY_SCHEME,
      keyWorkspaceId: 'ws-1',
      keyId: 'key-1',
      keyEpoch: 2,
      keyAadVersion: 2,
    })
    expect(workspaceKeyMetadataPatch({ scheme: 'legacy', workspaceId: 'ws' })).toEqual({})
    expect(workspaceKeyMetadataPatch({ scheme: WORKSPACE_KEY_SCHEME, workspaceId: 'ws' })).toEqual({})
    expect(parseWorkspaceObjectKeyMeta(null)).toBeNull()
    expect(parseWorkspaceObjectKeyMeta('not json')).toBeNull()
    expect(parseWorkspaceObjectKeyMeta('{}')).toBeNull()
    expect(
      parseWorkspaceObjectKeyMeta(
        JSON.stringify({
          keyScheme: WORKSPACE_KEY_SCHEME,
          keyWorkspaceId: 'ws-1',
          keyId: 'key-1',
          keyEpoch: 2,
          keyAadVersion: 2,
        }),
      ),
    ).toEqual({ workspaceId: 'ws-1', workspaceKeyId: 'key-1', epoch: 2, version: 2 })
    expect(
      parseWorkspaceObjectKeyMeta(
        JSON.stringify({
          keyScheme: WORKSPACE_KEY_SCHEME,
          keyWorkspaceId: 'ws-1',
          keyId: 'key-1',
          keyEpoch: 2,
        }),
      ),
    ).toEqual({ workspaceId: 'ws-1', workspaceKeyId: 'key-1', epoch: 2, version: 1 })
    for (const invalid of [
      { keyScheme: WORKSPACE_KEY_SCHEME },
      { keyScheme: WORKSPACE_KEY_SCHEME, keyWorkspaceId: 'ws', keyId: '', keyEpoch: 1 },
      { keyScheme: WORKSPACE_KEY_SCHEME, keyWorkspaceId: 'ws', keyId: 'k', keyEpoch: '1' },
    ]) {
      expect(parseWorkspaceObjectKeyMeta(JSON.stringify(invalid))).toBeNull()
    }
  })
})
