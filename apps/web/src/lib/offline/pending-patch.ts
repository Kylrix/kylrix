export type PendingPatchMeta = {
  pendingBaseUpdatedAt?: string | null
  pendingPatch?: Record<string, unknown> | null
}

export function capturePendingPatch(
  row: Record<string, unknown>,
  patch: Record<string, unknown>,
): PendingPatchMeta {
  const isCreate = row.pendingAction === 'create' || row.pendingKind === 'create'
  const hasBase = Object.prototype.hasOwnProperty.call(row, 'pendingBaseUpdatedAt')
  const base = isCreate
    ? null
    : hasBase
      ? ((row.pendingBaseUpdatedAt as string | null | undefined) ?? null)
      : ((row.updatedAt ?? row.createdAt ?? null) as string | null)
  const previous =
    row.pendingPatch && typeof row.pendingPatch === 'object' && !Array.isArray(row.pendingPatch)
      ? (row.pendingPatch as Record<string, unknown>)
      : {}
  const next: Record<string, unknown> = { ...previous }
  for (const [key, value] of Object.entries(patch)) {
    if (value !== undefined) next[key] = value
  }
  return {
    pendingBaseUpdatedAt: base,
    pendingPatch: Object.keys(next).length > 0 ? next : undefined,
  }
}

export function pendingBaseOf(row: Record<string, unknown>): string | null {
  if (typeof row.pendingBaseUpdatedAt === 'string' && row.pendingBaseUpdatedAt) {
    return row.pendingBaseUpdatedAt
  }
  if (row.pendingBaseUpdatedAt === null) return null
  return typeof row.updatedAt === 'string' && row.updatedAt ? row.updatedAt : null
}
