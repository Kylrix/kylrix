export function normalizeFormClosesAt(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  if (!trimmed) return null
  const time = new Date(trimmed).getTime()
  if (!Number.isFinite(time)) return null
  return new Date(time).toISOString()
}

export function isFormClosureDue(
  closesAt: string | null | undefined,
  now = Date.now(),
): boolean {
  if (!closesAt) return false
  const time = new Date(closesAt).getTime()
  return Number.isFinite(time) && time <= now
}

export function isFormEffectivelyClosed(
  isClosed: boolean | null | undefined,
  closesAt: string | null | undefined,
  now = Date.now(),
): boolean {
  return Boolean(isClosed) || isFormClosureDue(closesAt, now)
}
