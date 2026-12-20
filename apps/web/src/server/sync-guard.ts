export type SyncConflictKind = 'stale' | 'trashed'

export type SyncMutationResult = {
  id: string
  updatedAt?: string | null
  conflict?: SyncConflictKind
  currentUpdatedAt?: string | null
}

export function parseExpectedUpdatedAt(value: unknown): string | null | undefined {
  if (value === undefined) return undefined
  if (value === null) return null
  const trimmed = String(value).trim()
  return trimmed ? trimmed : null
}

export function isStaleExpected(
  expected: string | null | undefined,
  current: string | null | undefined,
): boolean {
  return Boolean(expected) && expected !== (current ?? '')
}

export function conflictResult(
  id: string,
  conflict: SyncConflictKind,
  currentUpdatedAt: string | null | undefined,
): SyncMutationResult {
  return { id, conflict, currentUpdatedAt: currentUpdatedAt ?? null }
}
