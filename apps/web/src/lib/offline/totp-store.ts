import type { TotpSecretRow } from '../../server/vault'
import { createLocalStore } from './store'

export type LocalTotpItem = TotpSecretRow & {
  localOnly?: boolean
  pendingKind?: 'create' | 'update' | 'delete'
  pendingAccount?: string
  pendingMetadata?: string | null
}

const store = createLocalStore<LocalTotpItem>('totp')

export async function listLocalTotpItems(): Promise<LocalTotpItem[]> {
  const rows = await store.list()
  return rows.sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))
}

export async function saveLocalTotpItem(item: LocalTotpItem): Promise<void> {
  await store.save(item)
}

export async function deleteLocalTotpItem(id: string): Promise<void> {
  await store.remove(id)
}
