import type { VaultSecretRow } from '../../server/vault'
import { createLocalStore } from './store'

export type LocalVaultItem = VaultSecretRow & {
  localOnly?: boolean
  pendingKind?: 'create' | 'update' | 'delete'
  pendingType?: string
  pendingMetadata?: string | null
}

const store = createLocalStore<LocalVaultItem>('vault')

export async function listLocalVaultItems(): Promise<LocalVaultItem[]> {
  const rows = await store.list()
  return rows.sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1))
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
