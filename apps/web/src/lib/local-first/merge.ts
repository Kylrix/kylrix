import type { LocalRow } from './registry'
import { isDeletedRow, isPendingRow } from './registry'

export type MergedRow<T> = T & { cachedOnly?: boolean }

export function mergeLocalRows<T extends LocalRow>(
  server: T[],
  cache: T[],
  local: T[],
): Array<MergedRow<T>> {
  const localById = new Map(local.map((row) => [row.id, row]))
  const cacheById = new Map(cache.map((row) => [row.id, row]))
  const deletedIds = new Set(local.filter((row) => isDeletedRow(row)).map((row) => row.id))
  const seen = new Set<string>()
  const merged: Array<MergedRow<T>> = []

  const pick = (remote: T): T => {
    const localRow = localById.get(remote.id)
    if (!localRow) return remote
    if (isPendingRow(localRow)) return localRow
    if ((localRow.updatedAt ?? '') >= (remote.updatedAt ?? '')) return localRow
    return remote
  }

  for (const row of server) {
    if (deletedIds.has(row.id) || seen.has(row.id)) continue
    seen.add(row.id)
    const cached = cacheById.get(row.id)
    const newer =
      cached && String(cached.updatedAt ?? '') > String(row.updatedAt ?? '') ? cached : row
    merged.push(pick(newer))
  }

  for (const row of cache) {
    if (deletedIds.has(row.id) || seen.has(row.id)) continue
    seen.add(row.id)
    const picked = pick(row)
    merged.push({ ...picked, cachedOnly: true })
  }

  for (const row of local) {
    if (deletedIds.has(row.id) || seen.has(row.id)) continue
    seen.add(row.id)
    merged.push(row)
  }

  return merged
}
