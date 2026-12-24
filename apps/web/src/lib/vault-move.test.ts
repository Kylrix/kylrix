import { describe, expect, it, vi } from 'vitest'

vi.mock('../server/vault', () => ({
  prepareVaultShareDek: vi.fn(),
  prepareTotpShareDek: vi.fn(),
  createTotpTempShare: vi.fn(),
}))
import {
  MovePreparationCancelled,
  reencryptEncryptedRowForMove
  
  
} from './vault-move'
import type {MoveScopeResolver, MoveScopeResolvedKey} from './vault-move';
import {
  sealFields,
  TOTP_FIELDS,
  unsealFieldsStrict,
  VAULT_ENCRYPTED_FIELDS,
} from './vault-crypto'
import {
  workspaceObjectAads,
  workspaceObjectAadsForMeta,
  workspaceObjectAadsForKey,
} from './workspace-keys'

const sourceKey = new Uint8Array(32).fill(1)
const targetKey = new Uint8Array(32).fill(2)
const plainSource: MoveScopeResolvedKey = {
  key: sourceKey,
  scheme: 'mek',
  workspaceId: null,
}
const plainTarget: MoveScopeResolvedKey = {
  key: targetKey,
  scheme: 'mek',
  workspaceId: null,
}

describe('MovePreparationCancelled', () => {
  it('exposes a named cancellation error', () => {
    const error = new MovePreparationCancelled()
    expect(error).toBeInstanceOf(Error)
    expect(error.name).toBe('MovePreparationCancelled')
    expect(error.message).toBe('Move cancelled')
  })
})

describe('reencryptEncryptedRowForMove vault rows', () => {
  it('re-encrypts a plain vault row from source key to target key', async () => {
    const original = {
      name: 'My Bank',
      username: 'alice',
      password: 'secret',
      url: 'https://bank.test',
      notes: 'note',
      customFields: '[{"k":"v"}]',
      cardNumber: null,
      cardholderName: null,
      cardExpiry: null,
      cardCVV: null,
      cardPIN: null,
    }
    const sealed = await sealFields(original, VAULT_ENCRYPTED_FIELDS, sourceKey)
    const row = {
      ...sealed.encryptedFields,
      dek: sealed.wrappedDek,
      metadata: JSON.stringify({ dek: sealed.wrappedDek, custom: 'kept' }),
    }
    let scopeCalls = 0
    const resolveScopeKey: MoveScopeResolver = vi.fn(async () => {
      scopeCalls += 1
      return scopeCalls === 1 ? plainSource : plainTarget
    })

    const moved = await reencryptEncryptedRowForMove({
      kind: 'vault',
      id: 'vault-1',
      row,
      sourceWorkspaceId: null,
      targetKeyScopeId: null,
      resolveScopeKey,
    })
    expect(resolveScopeKey).toHaveBeenNthCalledWith(1, null, undefined)
    expect(resolveScopeKey).toHaveBeenNthCalledWith(2, null)

    expect(moved.name).not.toBe('My Bank')
    expect(moved.username).not.toBe('alice')
    expect(moved.dek).toBeTruthy()
    expect(moved.metadata).toBe(moved.pendingMetadata)
    const meta = JSON.parse(String(moved.metadata))
    expect(meta).toMatchObject({ custom: 'kept', dek: moved.dek })
    expect(meta).not.toHaveProperty('keyScheme')

    const unsealed = await unsealFieldsStrict(
      {
        name: moved.name,
        username: moved.username,
        password: moved.password,
        url: moved.url,
        notes: moved.notes,
        customFields: moved.customFields,
        cardNumber: moved.cardNumber,
        cardholderName: moved.cardholderName,
        cardExpiry: moved.cardExpiry,
        cardCVV: moved.cardCVV,
        cardPIN: moved.cardPIN,
        dek: moved.dek as string | null | undefined,
      },
      VAULT_ENCRYPTED_FIELDS,
      targetKey,
    )
    expect(unsealed).toEqual(original)
  })

  it('moves a workspace vault row across workspace keys and AAD schemes', async () => {
    const sourceMeta = {
      keyScheme: 'wdek_v1',
      keyWorkspaceId: 'ws-source',
      keyId: 'source-key-1',
      keyEpoch: 3,
      keyAadVersion: 2,
    }
    const sourceAads = workspaceObjectAadsForMeta(
      {
        workspaceId: 'ws-source',
        workspaceKeyId: 'source-key-1',
        epoch: 3,
        version: 2,
      },
      'vault-2',
    )
    const sealed = await sealFields(
      { name: 'Workspace Secret', username: 'bob', password: 'pw' },
      VAULT_ENCRYPTED_FIELDS,
      sourceKey,
      undefined,
      sourceAads.dataAad,
      sourceAads.dekAad,
    )
    const targetResolved: MoveScopeResolvedKey = {
      key: targetKey,
      scheme: 'wdek_v1',
      workspaceId: 'ws-target',
      keyId: 'target-key-9',
      epoch: 7,
    }
    const targetAads = workspaceObjectAadsForKey(targetResolved, 'vault-2', 2)!
    const row = {
      ...sealed.encryptedFields,
      dek: sealed.wrappedDek,
      metadata: JSON.stringify({ ...sourceMeta, dek: sealed.wrappedDek }),
      pendingMetadata: JSON.stringify({ ...sourceMeta, note: 'pending' }),
    }
    const resolveScopeKey: MoveScopeResolver = vi.fn(async (scopeId, options): Promise<MoveScopeResolvedKey> => {
      if (scopeId === 'ws-source') {
        expect(options).toEqual({ keyId: 'source-key-1', epoch: 3 })
        return {
          key: sourceKey,
          scheme: 'wdek_v1',
          workspaceId: 'ws-source',
          keyId: 'source-key-1',
          epoch: 3,
        }
      }
      return targetResolved
    })

    const moved = await reencryptEncryptedRowForMove({
      kind: 'vault',
      id: 'vault-2',
      row,
      sourceWorkspaceId: 'ws-source',
      targetKeyScopeId: 'ws-target',
      resolveScopeKey,
    })
    const meta = JSON.parse(String(moved.metadata))
    expect(meta).toMatchObject({
      note: 'pending',
      keyScheme: 'wdek_v1',
      keyWorkspaceId: 'ws-target',
      keyId: 'target-key-9',
      keyEpoch: 7,
      keyAadVersion: 2,
      dek: moved.dek as string | null | undefined,
    })

    const unsealed = await unsealFieldsStrict(
      {
        name: moved.name,
        username: moved.username,
        password: moved.password,
        url: moved.url,
        notes: moved.notes,
        customFields: moved.customFields,
        cardNumber: moved.cardNumber,
        cardholderName: moved.cardholderName,
        cardExpiry: moved.cardExpiry,
        cardCVV: moved.cardCVV,
        cardPIN: moved.cardPIN,
        dek: moved.dek as string | null | undefined,
      },
      VAULT_ENCRYPTED_FIELDS,
      targetKey,
      targetAads.dataAad,
      targetAads.dekAad,
    )
    expect(unsealed).toMatchObject({
      name: 'Workspace Secret',
      username: 'bob',
      password: 'pw',
    })
  })

  it('moves vault rows with no fields or wrapped DEK', async () => {
    const moved = await reencryptEncryptedRowForMove({
      kind: 'vault',
      id: 'vault-empty',
      row: {},
      sourceWorkspaceId: null,
      targetKeyScopeId: null,
      resolveScopeKey: async () => plainSource,
    })
    expect(moved.name).toBe('')
    expect(moved.password).toBeNull()
    expect(moved.dek).toBeTruthy()
  })

  it('handles partial vault rows', async () => {
    const sealed = await sealFields({ password: 'pw' }, VAULT_ENCRYPTED_FIELDS, sourceKey)
    const moved = await reencryptEncryptedRowForMove({
      kind: 'vault',
      id: 'vault-3',
      row: {
        ...sealed.encryptedFields,
        dek: sealed.wrappedDek,
        metadata: `{"dek":${JSON.stringify(sealed.wrappedDek)}}`,
      },
      sourceWorkspaceId: null,
      targetKeyScopeId: null,
      resolveScopeKey: async () => plainSource,
    })
    expect(typeof moved.name).toBe('string')
  })
})

describe('reencryptEncryptedRowForMove totp rows', () => {
  it('re-encrypts TOTP secrets, preserves algorithm defaults, and updates workspace metadata', async () => {
    const sourceAads = workspaceObjectAads({
      workspaceId: 'ws-source',
      objectId: 'totp-1',
      workspaceKeyId: 'source-key',
      epoch: 1,
      version: 2,
    })
    const sealed = await sealFields(
      {
        secretKey: 'JBSWY3DPEHPK3PXP',
        issuer: 'Acme',
        accountName: 'alice@example.test',
        url: null,
      },
      TOTP_FIELDS,
      sourceKey,
      undefined,
      sourceAads.dataAad,
      sourceAads.dekAad,
    )
    const targetResolved: MoveScopeResolvedKey = {
      key: targetKey,
      scheme: 'wdek_v1',
      workspaceId: 'ws-target',
      keyId: 'target-key',
      epoch: 4,
    }
    const targetAads = workspaceObjectAadsForKey(targetResolved, 'totp-1', 2)!
    const row = {
      issuer: sealed.encryptedFields.issuer,
      accountName: sealed.encryptedFields.accountName,
      url: sealed.encryptedFields.url,
      encryptedSecret: sealed.encryptedFields.secretKey,
      dek: sealed.wrappedDek,
      algorithm: 'SHA1',
      digits: 6,
      period: 30,
      metadata: JSON.stringify({
        keyScheme: 'wdek_v1',
        keyWorkspaceId: 'ws-source',
        keyId: 'source-key',
        keyEpoch: 1,
        keyAadVersion: 2,
        dek: sealed.wrappedDek,
      }),
    }
    const resolveScopeKey: MoveScopeResolver = vi.fn(async (scopeId, options): Promise<MoveScopeResolvedKey> => {
      if (scopeId === 'ws-source') {
        expect(options).toEqual({ keyId: 'source-key', epoch: 1 })
        return {
          key: sourceKey,
          scheme: 'wdek_v1',
          workspaceId: 'ws-source',
          keyId: 'source-key',
          epoch: 1,
        }
      }
      return targetResolved
    })

    const moved = await reencryptEncryptedRowForMove({
      kind: 'totp',
      id: 'totp-1',
      row,
      sourceWorkspaceId: 'ws-source',
      targetKeyScopeId: 'ws-target',
      resolveScopeKey,
    })
    const meta = JSON.parse(String(moved.metadata))
    expect(meta).toMatchObject({
      algorithm: 'SHA1',
      digits: 6,
      period: 30,
      keyScheme: 'wdek_v1',
      keyWorkspaceId: 'ws-target',
      keyId: 'target-key',
      keyEpoch: 4,
      keyAadVersion: 2,
      dek: moved.dek as string | null | undefined,
    })
    expect(moved.encryptedSecret).not.toBe('JBSWY3DPEHPK3PXP')
    expect(moved.issuer).not.toBe('Acme')

    const unsealed = await unsealFieldsStrict(
      {
        secretKey: moved.encryptedSecret,
        issuer: moved.issuer,
        accountName: moved.accountName,
        url: moved.url,
        dek: moved.dek as string | null | undefined,
      },
      TOTP_FIELDS,
      targetKey,
      targetAads.dataAad,
      targetAads.dekAad,
    )
    expect(unsealed).toMatchObject({
      secretKey: 'JBSWY3DPEHPK3PXP',
      issuer: 'Acme',
      accountName: 'alice@example.test',
    })
  })

  it('moves empty TOTP rows with no wrapped DEK', async () => {
    const moved = await reencryptEncryptedRowForMove({
      kind: 'totp',
      id: 'totp-empty',
      row: {},
      sourceWorkspaceId: null,
      targetKeyScopeId: null,
      resolveScopeKey: async () => plainSource,
    })
    expect(moved.encryptedSecret).toBe('')
    expect(moved.dek).toBeTruthy()
  })

  it('does not overwrite existing algorithm metadata and uses plain targets', async () => {
    const sealed = await sealFields(
      { secretKey: 'SEED', issuer: null, accountName: null, url: null },
      TOTP_FIELDS,
      sourceKey,
    )
    const moved = await reencryptEncryptedRowForMove({
      kind: 'totp',
      id: 'totp-2',
      row: {
        issuer: null,
        accountName: null,
        url: null,
        encryptedSecret: sealed.encryptedFields.secretKey,
        dek: sealed.wrappedDek,
        algorithm: 'SHA256',
        digits: 8,
        period: 60,
        metadata: JSON.stringify({
          dek: sealed.wrappedDek,
          algorithm: 'SHA512',
          digits: 7,
          period: 45,
        }),
      },
      sourceWorkspaceId: null,
      targetKeyScopeId: null,
      resolveScopeKey: async () => plainSource,
    })
    const meta = JSON.parse(String(moved.metadata))
    expect(meta).toMatchObject({
      algorithm: 'SHA512',
      digits: 7,
      period: 45,
    })
    expect(meta.keyScheme).toBeUndefined()
  })
})
