import { ulid } from '@kylrix/protocol'
import type { VaultSecretRow } from '../../server/vault'
import { createLocalStore } from './store'
import { capturePendingPatch, pendingBaseOf } from './pending-patch'
import { recordObjectHistory } from './object-history'

export type LocalVaultItem = VaultSecretRow & {
  localOnly?: boolean
  pendingKind?: 'create' | 'update' | 'delete'
  pendingType?: string
  pendingMetadata?: string | null
  shareChanged?: boolean
  pendingBaseUpdatedAt?: string | null
  pendingPatch?: Record<string, unknown> | null
}

const store = createLocalStore<LocalVaultItem>('vault')

export async function listLocalVaultItems(): Promise<LocalVaultItem[]> {
  const rows = await store.list()
  return rows.sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1))
}

export async function getLocalVaultItem(id: string): Promise<LocalVaultItem | null> {
  const rows = await store.list()
  return rows.find((row) => row.id === id) ?? null
}

export async function saveLocalVaultItem(item: LocalVaultItem): Promise<void> {
  await store.save(item)
}

export async function deleteLocalVaultItem(id: string): Promise<void> {
  await store.remove(id)
}

export function vaultFieldsFromRow(row: VaultSecretRow): Record<string, string | null> {
  return {
    username: row.username,
    password: row.password,
    url: row.url,
    notes: row.notes,
    customFields: row.customFields,
    cardNumber: row.cardNumber,
    cardholderName: row.cardholderName,
    cardExpiry: row.cardExpiry,
    cardCVV: row.cardCVV,
    cardPIN: row.cardPIN,
  }
}

export function buildLocalVaultItem(input: {
  id?: string
  type: string
  name: string
  fields: Partial<Record<keyof ReturnType<typeof vaultFieldsFromRow>, string | null>>
  metadata?: string | null
  dek?: string | null
  workspaceId?: string | null
  pendingKind?: 'create' | 'update'
}): LocalVaultItem {
  const now = new Date().toISOString()
  const fields = input.fields
  return {
    id: input.id ?? ulid(),
    type: input.type,
    itemType: input.type,
    storageVersion: 2,
    workspaceId: input.workspaceId ?? null,
    createdAt: now,
    updatedAt: now,
    name: input.name,
    username: fields.username ?? null,
    password: fields.password ?? null,
    url: fields.url ?? null,
    notes: fields.notes ?? null,
    customFields: fields.customFields ?? null,
    cardNumber: fields.cardNumber ?? null,
    cardholderName: fields.cardholderName ?? null,
    cardExpiry: fields.cardExpiry ?? null,
    cardCVV: fields.cardCVV ?? null,
    cardPIN: fields.cardPIN ?? null,
    dek: input.dek ?? null,
    metadata: input.metadata ?? null,
    isPublic: false,
    localOnly: true,
    pendingKind: input.pendingKind ?? 'create',
    pendingType: input.type,
    pendingMetadata: input.metadata ?? null,
  }
}

export function buildPendingVaultUpdate(
  item: VaultSecretRow & { localOnly?: boolean; pendingKind?: 'create' | 'update' | 'delete'; pendingType?: string; pendingMetadata?: string | null; shareChanged?: boolean },
  patch: Partial<
    Pick<
      VaultSecretRow,
      | 'name'
      | 'username'
      | 'password'
      | 'url'
      | 'notes'
      | 'customFields'
      | 'cardNumber'
      | 'cardholderName'
      | 'cardExpiry'
      | 'cardCVV'
      | 'cardPIN'
      | 'dek'
      | 'isPublic'
      | 'isGuest'
      | 'isShared'
      | 'workspaceId'
      | 'type'
      | 'itemType'
    >
  > & { pendingMetadata?: string | null; pendingType?: string; shareChanged?: boolean },
): LocalVaultItem {
  const next: LocalVaultItem = {
    ...item,
    ...patch,
    ...capturePendingPatch(item, patch),
    updatedAt: new Date().toISOString(),
    localOnly: true,
    pendingKind:
      item.localOnly && item.pendingKind === 'create' ? 'create' : 'update',
    pendingMetadata:
      patch.pendingMetadata !== undefined ? patch.pendingMetadata : (item.pendingMetadata ?? null),
    pendingType:
      patch.pendingType ?? patch.type ?? patch.itemType ?? item.pendingType ?? item.itemType,
    shareChanged:
      patch.shareChanged ?? (patch.isPublic !== undefined ? true : Boolean(item.shareChanged)),
  }
  recordObjectHistory('vault', item.id, item, next)
  return next
}

export function buildPendingVaultDelete(
  item: VaultSecretRow & { pendingKind?: 'create' | 'update' | 'delete' },
): LocalVaultItem {
  return {
    ...item,
    pendingBaseUpdatedAt: pendingBaseOf(item),
    updatedAt: new Date().toISOString(),
    localOnly: true,
    pendingKind: 'delete',
  }
}
