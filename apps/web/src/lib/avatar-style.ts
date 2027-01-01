export type AvatarStyle = 'provider' | 'identicon' | 'initials'

export const AVATAR_STYLES: AvatarStyle[] = ['provider', 'identicon', 'initials']

export function sanitizeAvatarStyle(value: unknown): AvatarStyle | null {
  return value === 'provider' || value === 'identicon' || value === 'initials'
    ? value
    : null
}

const INITIALS_COLORS = [
  '#6366F1',
  '#8B5CF6',
  '#EC4899',
  '#10B981',
  '#3B82F6',
  '#F59E0B',
  '#06B6D4',
  '#14B8A6',
  '#F43F5E',
  '#D946EF',
]

function clean(value: string | null | undefined): string {
  return (value ?? '').replace(/^@+/, '').trim()
}

export function avatarInitials(
  displayName?: string | null,
  username?: string | null,
  email?: string | null,
): string {
  const name = clean(displayName)
  if (name) {
    const words = name
      .split(/\s+/)
      .map((word) => word.replace(/[^\p{L}\p{N}]+/gu, ''))
      .filter(Boolean)
    if (words.length >= 2) {
      const first = Array.from(words[0])[0] ?? ''
      const last = Array.from(words[words.length - 1])[0] ?? ''
      const combined = `${first}${last}`.toUpperCase()
      if (combined) return combined
    }
    if (words.length === 1) {
      const letters = Array.from(words[0]).slice(0, 2).join('').toUpperCase()
      if (letters) return letters
    }
  }
  const handle = clean(username)
  if (handle) {
    const letters = Array.from(handle.replace(/[^\p{L}\p{N}]+/gu, '')).slice(0, 2).join('').toUpperCase()
    if (letters) return letters
  }
  const mail = clean(email)
  if (mail) {
    const local = mail.split('@')[0] ?? ''
    const letters = Array.from(local.replace(/[^\p{L}\p{N}]+/gu, '')).slice(0, 2).join('').toUpperCase()
    if (letters) return letters
  }
  return 'U'
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

export function initialsAvatarDataUri(
  displayName?: string | null,
  username?: string | null,
  email?: string | null,
): string {
  const initials = avatarInitials(displayName, username, email)
  const seed = `${displayName ?? ''}|${username ?? ''}|${email ?? ''}`
  let hash = 0
  for (let index = 0; index < seed.length; index += 1) {
    hash = (Math.imul(hash, 31) + seed.charCodeAt(index)) >>> 0
  }
  const color = INITIALS_COLORS[hash % INITIALS_COLORS.length]
  const fontSize = initials.length > 1 ? 40 : 46
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'><rect width='100' height='100' fill='${color}'/><text x='50' y='51' text-anchor='middle' dominant-baseline='central' font-family='Satoshi, Inter, system-ui, sans-serif' font-size='${fontSize}' font-weight='800' fill='#FFFFFF'>${escapeXml(initials)}</text></svg>`
  return `data:image/svg+xml,${encodeURIComponent(svg)}`
}
