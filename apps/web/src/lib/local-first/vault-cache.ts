import type { TotpSecretRow, VaultSecretRow } from '../../server/vault'
import type { LocalRow } from './registry'
import { listCacheKeys, readCache, readCacheEntry, writeCache } from '../offline/store'
import { LOCAL_FIRST_TTL_MS } from './freshness'
import { chooseMergeRow, compareMergePreference, sortMergedRows } from './merge'

export { LOCAL_FIRST_TTL_MS }

const VAULT_CACHE_PREFIX = 'vault_credentials_'
const TOTP_CACHE_PREFIX = 'vault_totp_'

type ScopeableRow = {
  workspaceId?: string | null
  workspaceIds?: string[]
  isWorkspace?: boolean
}

export function vaultScopeName(scope?: string | null): string {
  return scope && scope !== 'personal' ? scope : 'personal'
}

export function vaultSecretsCacheKey(userId: string, scope?: string | null): string {
  return `${VAULT_CACHE_PREFIX}${userId}_${vaultScopeName(scope)}`
}

export function vaultSecretsFallbackKey(userId: string): string {
  return `${VAULT_CACHE_PREFIX}${userId}`
}

export function vaultTotpCacheKey(userId: string, scope?: string | null): string {
  return `${TOTP_CACHE_PREFIX}${userId}_${vaultScopeName(scope)}`
}

export function vaultTotpFallbackKey(userId: string): string {
  return `${TOTP_CACHE_PREFIX}${userId}`
}

export function vaultItemMatchesScope(
  row: ScopeableRow | null | undefined,
  scope?: string | null,
  personalWorkspaceId?: string | null,
): boolean {
  if (!row || typeof row !== 'object') return false
  const workspaceIds = new Set<string>()
  if (typeof row.workspaceId === 'string' && row.workspaceId) workspaceIds.add(row.workspaceId)
  const ids = Array.isArray(row.workspaceIds) ? row.workspaceIds : []
  for (const id of ids) {
    if (typeof id === 'string' && id) workspaceIds.add(id)
  }
  if (!scope || scope === 'personal') {
    if (workspaceIds.size === 0) return !row.isWorkspace
    if (!personalWorkspaceId) return false
    for (const id of workspaceIds) {
      if (id !== personalWorkspaceId) return false
    }
    return true
  }
  return workspaceIds.has(scope)
}

function scopeableRows<T extends LocalRow & ScopeableRow>(rows: unknown): T[] {
  if (!Array.isArray(rows)) return []
  return rows.filter(
    (row): row is T =>
      typeof row === 'object' &&
      row !== null &&
      typeof (row as { id?: unknown }).id === 'string' &&
      Boolean((row as { id?: string }).id),
  )
}

function dedupeById<T extends LocalRow>(rows: T[]): T[] {
  const byId = new Map<string, T>()
  for (const row of scopeableRows<T & ScopeableRow>(rows) as T[]) {
    const previous = byId.get(row.id)
    if (!previous || compareMergePreference(row, previous) > 0) {
      byId.set(row.id, row)
    }
  }
  return sortMergedRows(Array.from(byId.values()))
}

function sortVaultRows<T extends LocalRow>(rows: T[]): T[] {
  return sortMergedRows(rows)
}

function sortTotpRows<T extends LocalRow>(rows: T[]): T[] {
  return sortMergedRows(rows)
}

export type ScopedCacheRead<T> = {
  items: T[]
  savedAt: string | null
  fromFallback: boolean
}

async function readScopedCache<T extends LocalRow & ScopeableRow>(
  key: string,
  fallbackKey: string,
  scope?: string | null,
  personalWorkspaceId?: string | null,
): Promise<ScopedCacheRead<T>> {
  const scopedEntry = await readCacheEntry<T>(key)
  const scoped = scopeableRows<T>(scopedEntry?.items)
  if (scoped.length > 0) {
    return { items: scoped, savedAt: scopedEntry?.savedAt ?? null, fromFallback: false }
  }
  const fallbackEntry = await readCacheEntry<T>(fallbackKey)
  const fallback = scopeableRows<T>(fallbackEntry?.items)
  if (fallback.length > 0) {
    return {
      items: fallback.filter((row) => vaultItemMatchesScope(row, scope, personalWorkspaceId)),
      savedAt: fallbackEntry?.savedAt ?? null,
      fromFallback: true,
    }
  }
  return {
    items: scoped,
    savedAt: scopedEntry?.savedAt ?? fallbackEntry?.savedAt ?? null,
    fromFallback: false,
  }
}

export async function readVaultSecretsCache(
  userId: string,
  scope?: string | null,
): Promise<ScopedCacheRead<VaultSecretRow>> {
  if (!userId) return { items: [], savedAt: null, fromFallback: false }
  return readScopedCache<VaultSecretRow>(
    vaultSecretsCacheKey(userId, scope),
    vaultSecretsFallbackKey(userId),
    scope,
    userId,
  )
}

export async function writeVaultSecretsCache(
  userId: string,
  scope: string | null | undefined,
  rows: VaultSecretRow[],
): Promise<VaultSecretRow[]> {
  if (!userId) return []
  const all = sortVaultRows(dedupeById(scopeableRows<VaultSecretRow & ScopeableRow>(rows) as VaultSecretRow[]))
  const scopedKey = vaultSecretsCacheKey(userId, scope)
  const fallbackKey = vaultSecretsFallbackKey(userId)
  const scoped = all.filter((row) => vaultItemMatchesScope(row, scope, userId))
  await writeCache(scopedKey, scoped)
  await writeCache(fallbackKey, all)
  return scoped
}

export async function readVaultTotpCache(
  userId: string,
  scope?: string | null,
): Promise<ScopedCacheRead<TotpSecretRow>> {
  if (!userId) return { items: [], savedAt: null, fromFallback: false }
  return readScopedCache<TotpSecretRow>(
    vaultTotpCacheKey(userId, scope),
    vaultTotpFallbackKey(userId),
    scope,
    userId,
  )
}

export async function writeVaultTotpCache(
  userId: string,
  scope: string | null | undefined,
  rows: TotpSecretRow[],
): Promise<TotpSecretRow[]> {
  if (!userId) return []
  const all = sortTotpRows(dedupeById(scopeableRows<TotpSecretRow & ScopeableRow>(rows) as TotpSecretRow[]))
  const scopedKey = vaultTotpCacheKey(userId, scope)
  const fallbackKey = vaultTotpFallbackKey(userId)
  const scoped = all.filter((row) => vaultItemMatchesScope(row, scope, userId))
  await writeCache(scopedKey, scoped)
  await writeCache(fallbackKey, all)
  return scoped
}

export async function resolveCachedShelfUserId(): Promise<string | null> {
  try {
    const shell = await readCache<{ user?: { id?: string } | null }>('shell')
    const shellId = shell.find((entry) => entry.user?.id)?.user?.id
    if (shellId) return shellId
  } catch {
    /* ignore */
  }
  try {
    const rows = await readCache<{ name?: string; userId?: string }>('vault:session-user')
    const match = rows.find((row) => row.name === 'session-user' && row.userId) ?? rows.at(0)
    return match?.userId ?? null
  } catch {
    return null
  }
}

function parseScopedKey(key: string, prefix: string, userId: string): string {
  const head = `${prefix}${userId}_`
  return key.slice(head.length) || 'personal'
}

async function upsertVaultCacheRow(userId: string, row: VaultSecretRow): Promise<void> {
  const fallbackKey = vaultSecretsFallbackKey(userId)
  const existingFallback = await readCache<VaultSecretRow>(fallbackKey).catch(() => [])
  const fallbackWinner =
    chooseMergeRow<LocalRow>(existingFallback.find((item) => item.id === row.id), row) ?? row
  await writeCache(
    fallbackKey,
    sortVaultRows(
      dedupeById(
        existingFallback.filter((item) => item.id !== row.id).concat(fallbackWinner as VaultSecretRow),
      ),
    ),
  )
  const keys = await listCacheKeys(`${VAULT_CACHE_PREFIX}${userId}_`)
  for (const key of keys) {
    const scope = parseScopedKey(key, VAULT_CACHE_PREFIX, userId)
    const existing = await readCache<VaultSecretRow>(key).catch(() => [])
    const winner =
      chooseMergeRow<LocalRow>(existing.find((item) => item.id === row.id), row) ?? row
    const filtered = existing.filter((item) => item.id !== row.id)
    if (vaultItemMatchesScope(winner as VaultSecretRow, scope, userId)) filtered.push(winner as VaultSecretRow)
    await writeCache(key, sortVaultRows(filtered))
  }
}

export async function putVaultCacheRow(
  row: VaultSecretRow,
  userIdHint?: string | null,
): Promise<void> {
  const userId = row.userId || userIdHint || (await resolveCachedShelfUserId())
  if (!userId) return
  const withUser = { ...row, userId } as VaultSecretRow
  await upsertVaultCacheRow(userId, withUser)
}

export async function removeVaultCacheRow(id: string, userIdHint?: string | null): Promise<void> {
  const userId = userIdHint || (await resolveCachedShelfUserId())
  if (!userId) return
  const fallbackKey = vaultSecretsFallbackKey(userId)
  const fallback = await readCache<VaultSecretRow>(fallbackKey).catch(() => [])
  if (fallback.some((row) => row.id === id)) {
    await writeCache(
      fallbackKey,
      fallback.filter((row) => row.id !== id),
    )
  }
  const keys = await listCacheKeys(`${VAULT_CACHE_PREFIX}${userId}_`)
  for (const key of keys) {
    const existing = await readCache<VaultSecretRow>(key).catch(() => [])
    if (!existing.some((row) => row.id === id)) continue
    await writeCache(
      key,
      existing.filter((row) => row.id !== id),
    )
  }
}

async function upsertTotpCacheRow(userId: string, row: TotpSecretRow): Promise<void> {
  const fallbackKey = vaultTotpFallbackKey(userId)
  const existingFallback = await readCache<TotpSecretRow>(fallbackKey).catch(() => [])
  const fallbackWinner =
    chooseMergeRow<LocalRow>(existingFallback.find((item) => item.id === row.id), row) ?? row
  await writeCache(
    fallbackKey,
    sortTotpRows(
      dedupeById(
        existingFallback.filter((item) => item.id !== row.id).concat(fallbackWinner as TotpSecretRow),
      ),
    ),
  )
  const keys = await listCacheKeys(`${TOTP_CACHE_PREFIX}${userId}_`)
  for (const key of keys) {
    const scope = parseScopedKey(key, TOTP_CACHE_PREFIX, userId)
    const existing = await readCache<TotpSecretRow>(key).catch(() => [])
    const winner =
      chooseMergeRow<LocalRow>(existing.find((item) => item.id === row.id), row) ?? row
    const filtered = existing.filter((item) => item.id !== row.id)
    if (vaultItemMatchesScope(winner as TotpSecretRow, scope, userId)) filtered.push(winner as TotpSecretRow)
    await writeCache(key, sortTotpRows(filtered))
  }
}

export async function putVaultTotpCacheRow(
  row: TotpSecretRow,
  userIdHint?: string | null,
): Promise<void> {
  const userId = userIdHint || (await resolveCachedShelfUserId())
  if (!userId) return
  await upsertTotpCacheRow(userId, row)
}

export async function removeVaultTotpCacheRow(
  id: string,
  userIdHint?: string | null,
): Promise<void> {
  const userId = userIdHint || (await resolveCachedShelfUserId())
  if (!userId) return
  const fallbackKey = vaultTotpFallbackKey(userId)
  const fallback = await readCache<TotpSecretRow>(fallbackKey).catch(() => [])
  if (fallback.some((row) => row.id === id)) {
    await writeCache(
      fallbackKey,
      fallback.filter((row) => row.id !== id),
    )
  }
  const keys = await listCacheKeys(`${TOTP_CACHE_PREFIX}${userId}_`)
  for (const key of keys) {
    const existing = await readCache<TotpSecretRow>(key).catch(() => [])
    if (!existing.some((row) => row.id === id)) continue
    await writeCache(
      key,
      existing.filter((row) => row.id !== id),
    )
  }
}

export function isScopedVaultCacheKey(key: string): boolean {
  return key.startsWith(VAULT_CACHE_PREFIX) || key.startsWith(TOTP_CACHE_PREFIX)
}

export async function findCachedVaultSecret(
  id: string,
): Promise<{ row: VaultSecretRow; savedAt: string | null } | null> {
  const keys = await listCacheKeys(VAULT_CACHE_PREFIX)
  for (const key of [...keys, 'vault:secrets']) {
    const entry = await readCacheEntry<VaultSecretRow>(key).catch(() => null)
    const row = scopeableRows<VaultSecretRow & ScopeableRow>(entry?.items).find((item) => item.id === id)
    if (row) return { row, savedAt: key === 'vault:secrets' ? null : (entry?.savedAt ?? null) }
  }
  return null
}

export async function findCachedTotpSecret(
  id: string,
): Promise<{ row: TotpSecretRow; savedAt: string | null } | null> {
  const keys = await listCacheKeys(TOTP_CACHE_PREFIX)
  for (const key of [...keys, 'vault:totp']) {
    const entry = await readCacheEntry<TotpSecretRow>(key).catch(() => null)
    const row = scopeableRows<TotpSecretRow & ScopeableRow>(entry?.items).find((item) => item.id === id)
    if (row) return { row, savedAt: key === 'vault:totp' ? null : (entry?.savedAt ?? null) }
  }
  return null
}
