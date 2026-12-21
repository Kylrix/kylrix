export type ProfileBannerMode = 'split' | 'solid'

export type ProfileBannerStyle = {
  mode: ProfileBannerMode
  from: string
  to: string
  angle: number
}

export const DEFAULT_PROFILE_BANNER: ProfileBannerStyle = {
  mode: 'split',
  from: '#6366F1',
  to: '#4F46E5',
  angle: 135,
}

export const PROFILE_BANNER_PRESETS: Array<{ name: string; style: ProfileBannerStyle }> = [
  { name: 'Kylrix', style: DEFAULT_PROFILE_BANNER },
  { name: 'Sunset', style: { mode: 'split', from: '#F97316', to: '#EC4899', angle: 135 } },
  { name: 'Ocean', style: { mode: 'split', from: '#06B6D4', to: '#3B82F6', angle: 135 } },
  { name: 'Forest', style: { mode: 'split', from: '#10B981', to: '#0F766E', angle: 135 } },
  { name: 'Berry', style: { mode: 'split', from: '#8B5CF6', to: '#EC4899', angle: 135 } },
  { name: 'Ember', style: { mode: 'split', from: '#F59E0B', to: '#EF4444', angle: 135 } },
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
  const mode =
    record.mode === 'solid'
      ? 'solid'
      : record.mode === 'split' || record.mode === 'gradient'
        ? 'split'
        : null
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

  const match = /^(?:split|linear-gradient)\(\s*(.+)\s*\)$/i.exec(value)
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

  return { mode: 'split', from: colors[0], to: colors[1], angle }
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

function splitPolygonPoints(angle: number): string {
  const radians = (angle * Math.PI) / 180
  const dx = Math.sin(radians)
  const dy = -Math.cos(radians)
  const px = -dy
  const py = dx

  const intersections: Array<{ x: number; y: number }> = []
  if (Math.abs(px) > 1e-9) {
    for (const x of [-0.5, 0.5]) {
      const t = x / px
      const y = t * py
      if (y >= -0.5 - 1e-9 && y <= 0.5 + 1e-9) intersections.push({ x, y })
    }
  }
  if (Math.abs(py) > 1e-9) {
    for (const y of [-0.5, 0.5]) {
      const t = y / py
      const x = t * px
      if (x >= -0.5 - 1e-9 && x <= 0.5 + 1e-9) intersections.push({ x, y })
    }
  }

  const points: Array<{ x: number; y: number }> = []
  for (const corner of [
    { x: -0.5, y: -0.5 },
    { x: 0.5, y: -0.5 },
    { x: 0.5, y: 0.5 },
    { x: -0.5, y: 0.5 },
  ]) {
    if (corner.x * dx + corner.y * dy >= -1e-9) points.push(corner)
  }
  for (const point of intersections) {
    if (!points.some((existing) => Math.abs(existing.x - point.x) < 1e-6 && Math.abs(existing.y - point.y) < 1e-6)) {
      points.push(point)
    }
  }
  points.sort((a, b) => Math.atan2(a.y, a.x) - Math.atan2(b.y, b.x))
  return points.map((point) => `${((point.x + 0.5) * 100).toFixed(1)},${((point.y + 0.5) * 100).toFixed(1)}`).join(' ')
}

export function bannerBackground(style: ProfileBannerStyle | null | undefined): string {
  const value = style ?? DEFAULT_PROFILE_BANNER
  if (value.mode === 'solid') return value.from
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100' preserveAspectRatio='none'><rect width='100' height='100' fill='${value.from}'/><polygon points='${splitPolygonPoints(value.angle)}' fill='${value.to}'/></svg>`
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}") center / 100% 100% no-repeat`
}

export function formatProfileBannerCode(style: ProfileBannerStyle): string {
  if (style.mode === 'solid') return style.from
  return `split(${style.angle}deg, ${style.from}, ${style.to})`
}
