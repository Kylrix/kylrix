const CANONICAL_ORIGIN = 'https://kylrix.tech'

export function siteOrigin(): string {
  const explicit =
    typeof process !== 'undefined'
      ? (process.env.KYLRIX_APP_URL ??
        process.env.BETTER_AUTH_URL ??
        process.env.NEXT_PUBLIC_APP_URL ??
        '')
      : ''
  const normalized = explicit.trim().replace(/\/+$/, '')
  if (
    normalized &&
    !normalized.includes('localhost') &&
    !normalized.includes('127.0.0.1')
  ) {
    return normalized
  }
  return CANONICAL_ORIGIN
}

export function siteMetaImagePath(): string {
  return `${siteOrigin()}/og-image-card.png`
}
