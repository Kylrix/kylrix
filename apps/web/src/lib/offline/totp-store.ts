import { ulid } from '@kylrix/protocol'
import type { TotpSecretRow } from '../../server/vault'
import { createLocalStore } from './store'
import { capturePendingPatch, pendingBaseOf } from './pending-patch'
import { recordObjectHistory } from './object-history'

export type LocalTotpItem = TotpSecretRow & {
  localOnly?: boolean
  pendingKind?: 'create' | 'update' | 'delete'
  pendingAccount?: string
  pendingMetadata?: string | null
  shareChanged?: boolean
  pendingBaseUpdatedAt?: string | null
  pendingPatch?: Record<string, unknown> | null
}

const store = createLocalStore<LocalTotpItem>('totp')

export async function listLocalTotpItems(): Promise<LocalTotpItem[]> {
  const rows = await store.list()
  return rows.sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))
}

export async function getLocalTotpItem(id: string): Promise<LocalTotpItem | null> {
  const rows = await store.list()
  return rows.find((row) => row.id === id) ?? null
}

export async function saveLocalTotpItem(item: LocalTotpItem): Promise<void> {
  await store.save(item)
}

export async function deleteLocalTotpItem(id: string): Promise<void> {
  await store.remove(id)
}

export async function restoreLocalTotpItem(id: string): Promise<void> {
  const row = await store.list().then((rows) => rows.find((item) => item.id === id))
  if (!row || row.pendingKind !== 'delete') return
  await store.save({ ...row, pendingKind: undefined })
}

export function buildLocalTotpItem(input: {
  id?: string
  issuer: string | null
  accountName: string | null
  encryptedSecret: string
  dek: string | null
  metadata?: string | null
  pendingAccount?: string
  url?: string | null
  workspaceId?: string | null
  algorithm?: string
  digits?: number
  period?: number
}): LocalTotpItem {
  const now = new Date().toISOString()
  return {
    id: input.id ?? ulid(),
    createdAt: now,
    updatedAt: now,
    account: input.pendingAccount ?? input.issuer ?? input.accountName ?? 'Authenticator',
    encryptedSecret: input.encryptedSecret,
    metadata: input.metadata ?? null,
    accountName: input.accountName,
    issuer: input.issuer,
    url: input.url ?? null,
    workspaceId: input.workspaceId ?? null,
    dek: input.dek,
    algorithm: input.algorithm ?? 'SHA1',
    digits: input.digits ?? 6,
    period: input.period ?? 30,
    isPublic: false,
    localOnly: true,
    pendingKind: 'create',
    pendingAccount: input.pendingAccount ?? input.issuer ?? input.accountName ?? 'Authenticator',
    pendingMetadata: input.metadata ?? null,
  }
}

export function buildPendingTotpUpdate(
  item: TotpSecretRow & { localOnly?: boolean; pendingKind?: 'create' | 'update' | 'delete'; pendingMetadata?: string | null; pendingAccount?: string; shareChanged?: boolean },
  patch: Partial<
    Pick<
      TotpSecretRow,
      | 'account'
      | 'accountName'
      | 'issuer'
      | 'url'
      | 'encryptedSecret'
      | 'dek'
      | 'algorithm'
      | 'digits'
      | 'period'
      | 'workspaceId'
      | 'isPublic'
      | 'isGuest'
      | 'isShared'
    >
  > & { pendingMetadata?: string | null; pendingAccount?: string; shareChanged?: boolean },
): LocalTotpItem {
  const next: LocalTotpItem = {
    ...item,
    ...patch,
    ...capturePendingPatch(item, patch),
    updatedAt: new Date().toISOString(),
    localOnly: true,
    pendingKind: item.localOnly && item.pendingKind === 'create' ? 'create' : 'update',
    pendingMetadata:
      patch.pendingMetadata !== undefined ? patch.pendingMetadata : (item.pendingMetadata ?? null),
    pendingAccount: patch.pendingAccount ?? patch.account ?? patch.issuer ?? item.pendingAccount,
    shareChanged:
      patch.shareChanged ?? (patch.isPublic !== undefined ? true : Boolean(item.shareChanged)),
  }
  recordObjectHistory('totp', item.id, item, next)
  return next
}

export function buildPendingTotpDelete(
  item: TotpSecretRow & { pendingKind?: 'create' | 'update' | 'delete' },
): LocalTotpItem {
  return {
    ...item,
    pendingBaseUpdatedAt: pendingBaseOf(item),
    localOnly: true,
    pendingKind: 'delete',
  }
}
