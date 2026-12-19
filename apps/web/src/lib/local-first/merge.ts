import type { LocalRow } from './registry'
import { isDeletedRow, isPendingRow } from './registry'

export type MergedRow<T> = T & { cachedOnly?: boolean }

function validRows<T extends LocalRow>(value: unknown): T[] {
  if (!Array.isArray(value)) return []
  return value.filter(
    (row): row is T =>
      typeof row === 'object' &&
      row !== null &&
      typeof (row as { id?: unknown }).id === 'string' &&
      Boolean((row as { id?: string }).id),
  )
}

export function mergeLocalRows<T extends LocalRow>(
  server: T[],
  cache: T[],
  local: T[],
): Array<MergedRow<T>> {
  const serverRows = validRows<T>(server)
  const cacheRows = validRows<T>(cache)
  const localRows = validRows<T>(local)
  const localById = new Map(localRows.map((row) => [row.id, row]))
  const cacheById = new Map(cacheRows.map((row) => [row.id, row]))
  const deletedIds = new Set(localRows.filter((row) => isDeletedRow(row)).map((row) => row.id))
  const seen = new Set<string>()
  const merged: Array<MergedRow<T>> = []

  const pick = (remote: T): T => {
    const localRow = localById.get(remote.id)
    if (!localRow) return remote
    if (isPendingRow(localRow)) return localRow
    if ((localRow.updatedAt ?? '') >= (remote.updatedAt ?? '')) return localRow
    return remote
  }
  const preferPendingMove = (base: T, incoming: T): T => {
    const baseMove = Boolean((base as Record<string, unknown>).pendingMove)
    const incomingMove = Boolean((incoming as Record<string, unknown>).pendingMove)
    if (baseMove !== incomingMove) return baseMove ? base : incoming
    return String(incoming.updatedAt ?? '') > String(base.updatedAt ?? '') ? incoming : base
  }

  for (const row of serverRows) {
    if (deletedIds.has(row.id) || seen.has(row.id)) continue
    seen.add(row.id)
    const cached = cacheById.get(row.id)
    const newer = cached ? preferPendingMove(row, cached) : row
    merged.push(pick(newer))
  }

  for (const row of cacheRows) {
    if (deletedIds.has(row.id) || seen.has(row.id)) continue
    seen.add(row.id)
    const picked = pick(row)
    merged.push({ ...picked, cachedOnly: true })
  }

  for (const row of localRows) {
    if (deletedIds.has(row.id) || seen.has(row.id)) continue
    seen.add(row.id)
    merged.push(row)
  }

  return merged
}
