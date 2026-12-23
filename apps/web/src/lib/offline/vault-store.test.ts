import { beforeEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({
  rows: new Map<string, Record<string, unknown>>(),
}))

vi.mock('./store', () => ({
  createLocalStore: () => ({
    list: async () => [...state.rows.values()],
    save: async (row: Record<string, unknown>) => {
      state.rows.set(String(row.id), row)
    },
    remove: async (id: string) => {
      state.rows.delete(id)
    },
  }),
}))

import type { VaultSecretRow } from '../../server/vault'
import {
  buildLocalVaultItem,
  buildPendingVaultDelete,
  buildPendingVaultUpdate,
  deleteLocalVaultItem,
  listLocalVaultItems,
  saveLocalVaultItem,
  vaultFieldsFromRow,
} from './vault-store'

beforeEach(() => {
  state.rows.clear()
})

const baseFields = {
  type: 'login',
  name: 'Example',
  fields: {
    username: 'user',
    password: 'pass',
    url: 'https://example.test',
    notes: 'note',
    customFields: '[]',
    cardNumber: '4242',
    cardholderName: 'Holder',
    cardExpiry: '12/30',
    cardCVV: '123',
    cardPIN: '0000',
  },
}

function baseRow(): VaultSecretRow {
  return {
    id: 'vault-1',
    type: 'login',
    itemType: 'login',
    storageVersion: 2,
    workspaceId: 'ws-1',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    name: 'Example',
    username: 'user',
    password: 'pass',
    url: 'https://example.test',
    notes: 'note',
    customFields: '[]',
    cardNumber: null,
    cardholderName: null,
    cardExpiry: null,
    cardCVV: null,
    cardPIN: null,
    dek: 'dek',
    metadata: null,
  }
}

describe('local vault store', () => {
  it('lists sorted items and supports save/delete', async () => {
    const older = {
      ...buildLocalVaultItem(baseFields),
      id: 'older',
      updatedAt: '2026-01-01T00:00:00.000Z',
    }
    const newer = {
      ...buildLocalVaultItem(baseFields),
      id: 'newer',
      updatedAt: '2026-02-01T00:00:00.000Z',
    }
    await saveLocalVaultItem(older)
    await saveLocalVaultItem(newer)
    expect((await listLocalVaultItems()).map((row) => row.id)).toEqual(['newer', 'older'])
    await deleteLocalVaultItem('older')
    expect((await listLocalVaultItems()).map((row) => row.id)).toEqual(['newer'])
  })

  it('extracts vault field records from rows', () => {
    const row = baseRow()
    expect(vaultFieldsFromRow(row)).toEqual({
      username: 'user',
      password: 'pass',
      url: 'https://example.test',
      notes: 'note',
      customFields: '[]',
      cardNumber: null,
      cardholderName: null,
      cardExpiry: null,
      cardCVV: null,
      cardPIN: null,
    })
  })

  it('builds local vault items with defaults and options', () => {
    const timestamps = expect.any(String)
    const defaulted = buildLocalVaultItem({
      type: 'note',
      name: 'Secure note',
      fields: {},
    })
    expect(defaulted).toMatchObject({
      type: 'note',
      itemType: 'note',
      storageVersion: 2,
      workspaceId: null,
      name: 'Secure note',
      username: null,
      password: null,
      url: null,
      notes: null,
      customFields: null,
      cardNumber: null,
      cardholderName: null,
      cardExpiry: null,
      cardCVV: null,
      cardPIN: null,
      dek: null,
      metadata: null,
      isPublic: false,
      localOnly: true,
      pendingKind: 'create',
      pendingType: 'note',
      pendingMetadata: null,
      createdAt: timestamps,
      updatedAt: timestamps,
    })
    expect(defaulted.id).toEqual(expect.any(String))

    const explicit = buildLocalVaultItem({
      ...baseFields,
      id: 'fixed',
      metadata: '{"m":1}',
      dek: 'dek',
      workspaceId: 'ws-1',
      pendingKind: 'update',
    })
    expect(explicit).toMatchObject({
      id: 'fixed',
      metadata: '{"m":1}',
      pendingMetadata: '{"m":1}',
      dek: 'dek',
      workspaceId: 'ws-1',
      pendingKind: 'update',
      username: 'user',
      cardCVV: '123',
    })
  })

  it('builds pending updates and deletes', () => {
    const row = baseRow()
    const updated = buildPendingVaultUpdate(row, {
      name: 'Changed',
      username: 'new-user',
      isPublic: true,
      pendingType: 'card',
      pendingMetadata: '{"x":1}',
    })
    expect(updated).toMatchObject({
      name: 'Changed',
      username: 'new-user',
      isPublic: true,
      pendingKind: 'update',
      pendingType: 'card',
      pendingMetadata: '{"x":1}',
      shareChanged: true,
      localOnly: true,
      pendingBaseUpdatedAt: row.updatedAt,
      pendingPatch: {
        name: 'Changed',
        username: 'new-user',
        isPublic: true,
        pendingType: 'card',
        pendingMetadata: '{"x":1}',
      },
    })
    expect(updated.updatedAt).toEqual(expect.any(String))

    const local = { ...row, ...buildLocalVaultItem(baseFields), id: 'vault-1' }
    const createUpdate = buildPendingVaultUpdate(local, { notes: 'changed' })
    expect(createUpdate).toMatchObject({
      pendingKind: 'create',
      pendingBaseUpdatedAt: null,
      pendingPatch: { notes: 'changed' },
    })

    const typeFallback = buildPendingVaultUpdate(row, { type: 'card' })
    expect(typeFallback.pendingType).toBe('card')
    const itemTypeFallback = buildPendingVaultUpdate(row, { itemType: 'ssh' })
    expect(itemTypeFallback.pendingType).toBe('ssh')
    const existingFallback = buildPendingVaultUpdate(
      { ...row, metadata: '{"itemType":"api"}' },
      { name: 'keep-type' },
    )
    expect(existingFallback.pendingType).toBe('login')
    const pendingFallback = buildPendingVaultUpdate(
      { ...row, pendingType: 'passkey' } as never,
      { name: 'keep-type' },
    )
    expect(pendingFallback.pendingType).toBe('passkey')
    const explicitSharePreserved = buildPendingVaultUpdate(
      { ...row, shareChanged: true } as never,
      { notes: 'changed' },
    )
    expect(explicitSharePreserved.shareChanged).toBe(true)
    const shareOverride = buildPendingVaultUpdate(row, { shareChanged: false })
    expect(shareOverride.shareChanged).toBe(false)

    const deleted = buildPendingVaultDelete(row)
    expect(deleted).toMatchObject({
      id: 'vault-1',
      pendingKind: 'delete',
      pendingBaseUpdatedAt: row.updatedAt,
      localOnly: true,
      updatedAt: expect.any(String),
    })
    const createDeleted = buildPendingVaultDelete({ ...row, updatedAt: '' })
    expect(createDeleted.pendingBaseUpdatedAt).toBeNull()
  })
})
