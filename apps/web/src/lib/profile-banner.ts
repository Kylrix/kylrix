export type ProfileBannerMode = 'gradient' | 'solid'

export type ProfileBannerStyle = {
  mode: ProfileBannerMode
  from: string
  to: string
  angle: number
}

export const DEFAULT_PROFILE_BANNER: ProfileBannerStyle = {
  mode: 'gradient',
  from: '#6366F1',
  to: '#4F46E5',
  angle: 135,
}

export const PROFILE_BANNER_PRESETS: Array<{ name: string; style: ProfileBannerStyle }> = [
  { name: 'Kylrix', style: DEFAULT_PROFILE_BANNER },
  { name: 'Sunset', style: { mode: 'gradient', from: '#F97316', to: '#EC4899', angle: 135 } },
  { name: 'Ocean', style: { mode: 'gradient', from: '#06B6D4', to: '#3B82F6', angle: 135 } },
  { name: 'Forest', style: { mode: 'gradient', from: '#10B981', to: '#0F766E', angle: 135 } },
  { name: 'Berry', style: { mode: 'gradient', from: '#8B5CF6', to: '#EC4899', angle: 135 } },
  { name: 'Ember', style: { mode: 'gradient', from: '#F59E0B', to: '#EF4444', angle: 135 } },
]

const DIRECTION_ANGLES: Record<string, number | undefined> = {
  'to top': 0,
  'to top right': 45,
  'to right': 90,
  'to bottom right': 135,
  'to bottom': 180,
  'to bottom left': 225,
  'to left': 270,
  'to top left': 315,
}

export function normalizeHexColor(value: unknown): string | null {
  if (typeof value !== 'string') return null
  let raw = value.trim()
  if (!raw) return null
  if (!raw.startsWith('#')) raw = `#${raw}`
  if (/^#[0-9a-fA-F]{3}$/.test(raw)) {
    raw = `#${raw
      .slice(1)
      .split('')
      .map((char) => `${char}${char}`)
      .join('')}`
  }
  if (!/^#[0-9a-fA-F]{6}$/.test(raw)) return null
  return raw.toUpperCase()
}

function clampAngle(value: unknown): number {
  const numeric =
    typeof value === 'number' ? value : typeof value === 'string' ? Number.parseFloat(value) : NaN
  if (!Number.isFinite(numeric)) return DEFAULT_PROFILE_BANNER.angle
  return Math.min(360, Math.max(0, Math.round(numeric)))
}

export function sanitizeProfileBanner(value: unknown): ProfileBannerStyle | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const record = value as Record<string, unknown>
  const mode = record.mode === 'solid' || record.mode === 'gradient' ? record.mode : null
  const from = normalizeHexColor(record.from)
  if (!mode || !from) return null
  const to = normalizeHexColor(record.to) ?? from
  return { mode, from, to, angle: clampAngle(record.angle) }
}

export function parseProfileBannerCode(raw: unknown): ProfileBannerStyle | null {
  if (typeof raw !== 'string') return null
  const value = raw.trim()
  if (!value) return null

  const solid = normalizeHexColor(value)
  if (solid) {
    return { mode: 'solid', from: solid, to: solid, angle: DEFAULT_PROFILE_BANNER.angle }
  }

  const match = /^linear-gradient\(\s*(.+)\s*\)$/i.exec(value)
  if (!match) return null

  const segments = match[1].split(',').map((part) => part.trim())
  if (segments.length < 2) return null

  let angle = 180
  let start = 0
  const first = segments[0]
  if (/^-?\d+(?:\.\d+)?deg$/i.test(first)) {
    angle = clampAngle(first.replace(/deg$/i, ''))
    start = 1
  } else {
    const direction = DIRECTION_ANGLES[first.toLowerCase()]
    if (direction !== undefined) {
      angle = direction
      start = 1
    }
  }

  const colors: string[] = []
  for (const segment of segments.slice(start)) {
    const hex = /#[0-9a-fA-F]{3,6}\b/.exec(segment)?.[0]
    const normalized = normalizeHexColor(hex)
    if (normalized) colors.push(normalized)
  }
  if (colors.length < 2) return null

  return { mode: 'gradient', from: colors[0], to: colors[1], angle }
}

export function sameProfileBanner(
  a: ProfileBannerStyle | null | undefined,
  b: ProfileBannerStyle | null | undefined,
): boolean {
  const left = a ?? DEFAULT_PROFILE_BANNER
  const right = b ?? DEFAULT_PROFILE_BANNER
  return (
    left.mode === right.mode &&
    left.from === right.from &&
    left.to === right.to &&
    left.angle === right.angle
  )
}

export function bannerBackground(style: ProfileBannerStyle | null | undefined): string {
  const value = style ?? DEFAULT_PROFILE_BANNER
  if (value.mode === 'solid') return value.from
  return `linear-gradient(${value.angle}deg, ${value.from}, ${value.to})`
}

export function formatProfileBannerCode(style: ProfileBannerStyle): string {
  if (style.mode === 'solid') return style.from
  return `linear-gradient(${style.angle}deg, ${style.from}, ${style.to})`
}
