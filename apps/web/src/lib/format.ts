export function formatRelativeTime(value: string | null | undefined): string {
  if (!value) return ''
  const time = new Date(value).getTime()
  if (!Number.isFinite(time)) return ''
  const seconds = Math.round((time - Date.now()) / 1000)
  const abs = Math.abs(seconds)
  const formatter = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' })

  if (abs < 60) return 'just now'
  if (abs < 3600) return formatter.format(Math.round(seconds / 60), 'minute')
  if (abs < 86_400) return formatter.format(Math.round(seconds / 3600), 'hour')
  if (abs < 604_800) return formatter.format(Math.round(seconds / 86_400), 'day')
  if (abs < 2_592_000) return formatter.format(Math.round(seconds / 604_800), 'week')
  return formatter.format(Math.round(seconds / 2_592_000), 'month')
}

export function isCiphertext(value: string | null | undefined): boolean {
  if (!value) return false
  const trimmed = value.trim()
  if (trimmed.length < 24 || /\s/.test(trimmed)) return false
  return /^[A-Za-z0-9+/]+={0,2}$/.test(trimmed)
}
