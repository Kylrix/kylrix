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

function stableValue(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableValue).join(',')}]`
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>
    const keys = Object.keys(record)
      .filter((key) => key !== 'localOnly' && !key.startsWith('pending'))
      .sort()
    return `{${keys.map((key) => `${JSON.stringify(key)}:${stableValue(record[key])}`).join(',')}}`
  }
  if (value === undefined) return 'undefined'
  return JSON.stringify(value) ?? 'null'
}

export function rowVersion(row: LocalRow): string {
  return String(row.updatedAt ?? row.createdAt ?? '')
}

export function isTrashedRow(row: LocalRow): boolean {
  const record = row as Record<string, unknown>
  return Boolean(
    (typeof record.deletedAt === 'string' && record.deletedAt) ||
      record.isTrashed === true ||
      record.isTrash === true ||
      record.isDeleted === true,
  )
}

/**
 * Deterministic preference between two candidates for the same row id.
 * Returns > 0 when `a` wins, < 0 when `b` wins, 0 when identical.
 * Pending local rows win so offline work is never hidden; otherwise the
 * newest server-issued version wins, with deterministic content/id tie-breaks
 * (never source order or client wall-clock ordering).
 */
export function compareMergePreference<T extends LocalRow>(a: T, b: T): number {
  const aPending = isPendingRow(a) ? 1 : 0
  const bPending = isPendingRow(b) ? 1 : 0
  if (aPending !== bPending) return aPending - bPending

  const aVersion = rowVersion(a)
  const bVersion = rowVersion(b)
  if (aVersion !== bVersion) return aVersion > bVersion ? 1 : -1

  if (a.id !== b.id) return a.id < b.id ? 1 : -1

  const aSignature = stableValue(a)
  const bSignature = stableValue(b)
  if (aSignature === bSignature) return 0
  return aSignature > bSignature ? 1 : -1
}

export function chooseMergeRow<T extends LocalRow>(
  ...candidates: Array<T | null | undefined>
): T | null {
  let winner: T | null = null
  for (const candidate of candidates) {
    if (!candidate || typeof candidate.id !== 'string' || !candidate.id) continue
    if (!winner || compareMergePreference(candidate, winner) > 0) {
      winner = candidate
    }
  }
  return winner
}

export function sortMergedRows<T extends LocalRow>(rows: T[]): T[] {
  return [...rows].sort((a, b) => {
    const version = rowVersion(b).localeCompare(rowVersion(a))
    if (version !== 0) return version
    const id = a.id.localeCompare(b.id)
    if (id !== 0) return id
    return stableValue(a).localeCompare(stableValue(b))
  })
}

type MergeSource<T extends LocalRow> = {
  rows: T[]
  server?: boolean
  cache?: boolean
}

export function mergeRowSources<T extends LocalRow>(
  sources: MergeSource<T>[],
): Array<MergedRow<T>> {
  const tombstoned = new Set<string>()
  const hasServer = new Set<string>()
  const hasCache = new Set<string>()
  const chosen = new Map<string, T>()

  for (const source of sources) {
    for (const row of validRows<T>(source.rows)) {
      if (isDeletedRow(row)) {
        tombstoned.add(row.id)
        continue
      }
      if (isTrashedRow(row)) continue
      if (source.server) hasServer.add(row.id)
      if (source.cache) hasCache.add(row.id)
      const previous = chosen.get(row.id)
      if (!previous || compareMergePreference(row, previous) > 0) {
        chosen.set(row.id, row)
      }
    }
  }

  return sortMergedRows(
    Array.from(chosen.values()).filter((row) => !tombstoned.has(row.id)),
  ).map((row) => {
    if (!hasServer.has(row.id) && hasCache.has(row.id)) {
      return { ...row, cachedOnly: true }
    }
    return row
  })
}

export function mergeLocalRows<T extends LocalRow>(
  server: T[],
  cache: T[],
  local: T[],
): Array<MergedRow<T>> {
  return mergeRowSources<T>([
    { rows: server, server: true },
    { rows: cache, cache: true },
    { rows: local },
  ])
}
