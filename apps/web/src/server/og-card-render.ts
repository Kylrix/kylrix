import type { OgCardModel, OgVisualData } from './og-data'
import {
  FORM_OG_FONT_BODY_20,
  FORM_OG_FONT_BODY_24,
  FORM_OG_FONT_BOLD_13,
  FORM_OG_FONT_BOLD_15,
  FORM_OG_FONT_CHARS,
  FORM_OG_FONT_DISPLAY_22,
  FORM_OG_FONT_DISPLAY_28,
  FORM_OG_FONT_DISPLAY_48,
} from './og-card-fonts'
import type { FormOgFont, FormOgGlyph } from './og-card-fonts'

const WIDTH = 1200
const HEIGHT = 630

type Rgb = [number, number, number]
type GlyphState = { glyphs: FormOgGlyph[]; atlas: Uint8Array }
type Canvas = {
  pixels: Uint8Array
  palette: Rgb[]
  paletteKeys: Map<string, number>
}

const CHAR_LIST = Array.from(FORM_OG_FONT_CHARS)
const CHAR_INDEX = new Map<string, number>()
for (let index = 0; index < CHAR_LIST.length; index += 1) {
  CHAR_INDEX.set(CHAR_LIST[index], index)
}
const FALLBACK_CHAR_INDEX = CHAR_INDEX.get('?') ?? 0
const SPACE_INDEX = CHAR_INDEX.get(' ') ?? 0

const styleStates = new Map<FormOgFont, GlyphState>()

function decodeBase64(value: string): Uint8Array {
  const binary = atob(value)
  const bytes = new Uint8Array(binary.length)
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index)
  }
  return bytes
}

function getStyleState(font: FormOgFont): GlyphState {
  const cached = styleStates.get(font)
  if (cached) return cached
  const state = { glyphs: font.glyphs, atlas: decodeBase64(font.atlas) }
  styleStates.set(font, state)
  return state
}

function parseHex(hex: string, fallback: Rgb = [255, 255, 255]): Rgb {
  const clean = hex.trim().replace('#', '')
  if (clean.length === 3) {
    return [
      Number.parseInt(clean[0] + clean[0], 16),
      Number.parseInt(clean[1] + clean[1], 16),
      Number.parseInt(clean[2] + clean[2], 16),
    ]
  }
  if (clean.length !== 6) return fallback
  const value = Number.parseInt(clean, 16)
  if (!Number.isFinite(value)) return fallback
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255]
}

function mixRgb(left: Rgb, right: Rgb, amount: number): Rgb {
  const t = Math.max(0, Math.min(1, amount))
  return [
    Math.round(left[0] + (right[0] - left[0]) * t),
    Math.round(left[1] + (right[1] - left[1]) * t),
    Math.round(left[2] + (right[2] - left[2]) * t),
  ]
}

function createCanvas(): Canvas {
  return {
    pixels: new Uint8Array(WIDTH * HEIGHT),
    palette: [],
    paletteKeys: new Map(),
  }
}

function addColor(canvas: Canvas, rgb: Rgb): number {
  const key = `${rgb[0]},${rgb[1]},${rgb[2]}`
  const existing = canvas.paletteKeys.get(key)
  if (existing !== undefined) return existing
  if (canvas.palette.length >= 256) return canvas.palette.length - 1
  const index = canvas.palette.length
  canvas.palette.push(rgb)
  canvas.paletteKeys.set(key, index)
  return index
}

function addHex(canvas: Canvas, hex: string): number {
  return addColor(canvas, parseHex(hex))
}

function fillRect(canvas: Canvas, x: number, y: number, w: number, h: number, color: number): void {
  const x0 = Math.max(0, Math.floor(x))
  const y0 = Math.max(0, Math.floor(y))
  const x1 = Math.min(WIDTH, Math.floor(x + w))
  const y1 = Math.min(HEIGHT, Math.floor(y + h))
  if (x1 <= x0 || y1 <= y0) return
  const span = x1 - x0
  for (let yy = y0; yy < y1; yy += 1) {
    canvas.pixels.fill(color, yy * WIDTH + x0, yy * WIDTH + x0 + span)
  }
}

function fillRoundedRect(
  canvas: Canvas,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number,
  color: number,
): void {
  const r = Math.max(0, Math.min(radius, Math.floor(Math.min(w, h) / 2)))
  if (r === 0) {
    fillRect(canvas, x, y, w, h, color)
    return
  }
  const x0 = Math.floor(x)
  const y0 = Math.floor(y)
  const x1 = Math.floor(x + w)
  const y1 = Math.floor(y + h)
  const rr = r * r
  for (let yy = Math.max(0, y0); yy < Math.min(HEIGHT, y1); yy += 1) {
    let inset = 0
    if (yy < y0 + r) {
      const dy = r - (yy - y0)
      inset = r - Math.floor(Math.sqrt(Math.max(0, rr - dy * dy)))
    } else if (yy >= y1 - r) {
      const dy = r - (y1 - 1 - yy)
      inset = r - Math.floor(Math.sqrt(Math.max(0, rr - dy * dy)))
    }
    const left = Math.max(0, x0 + inset)
    const right = Math.min(WIDTH, x1 - inset)
    if (right > left) canvas.pixels.fill(color, yy * WIDTH + left, yy * WIDTH + right)
  }
}

function roundedRect(
  canvas: Canvas,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number,
  fill: number,
  border?: number,
  borderWidth = 1,
): void {
  if (border !== undefined) {
    fillRoundedRect(canvas, x, y, w, h, radius, border)
    fillRoundedRect(
      canvas,
      x + borderWidth,
      y + borderWidth,
      w - borderWidth * 2,
      h - borderWidth * 2,
      Math.max(0, radius - borderWidth),
      fill,
    )
    return
  }
  fillRoundedRect(canvas, x, y, w, h, radius, fill)
}

function fillCircle(
  canvas: Canvas,
  cx: number,
  cy: number,
  radius: number,
  color: number,
): void {
  const r2 = radius * radius
  for (let yy = Math.floor(cy - radius); yy <= Math.ceil(cy + radius); yy += 1) {
    if (yy < 0 || yy >= HEIGHT) continue
    const dy = yy - cy
    const span = Math.sqrt(Math.max(0, r2 - dy * dy))
    const left = Math.max(0, Math.floor(cx - span))
    const right = Math.min(WIDTH, Math.ceil(cx + span))
    if (right > left) canvas.pixels.fill(color, yy * WIDTH + left, yy * WIDTH + right)
  }
}

function sanitizeText(value: string): string {
  let result = ''
  for (const char of value.replace(/\r\n?/g, '\n')) {
    if (char === '\n') {
      result += '\n'
      continue
    }
    if (char === '\t') {
      result += ' '
      continue
    }
    const code = char.codePointAt(0) ?? 0
    if (code < 32) continue
    if (CHAR_INDEX.has(char)) {
      result += char
      continue
    }
    if (char === '’' || char === '‘') result += "'"
    else if (char === '“' || char === '”') result += '"'
    else if (char === '–' || char === '—') result += '-'
    else result += '?'
  }
  return result
}

function normalizeInline(value: string | null | undefined): string {
  return sanitizeText(value ?? '').replace(/\s+/g, ' ').trim()
}

function glyphFor(state: GlyphState, char: string): FormOgGlyph | null {
  const index = CHAR_INDEX.get(char)
  if (index === undefined) {
    return state.glyphs[FALLBACK_CHAR_INDEX] ?? null
  }
  return state.glyphs[index] ?? null
}

function measureText(
  font: FormOgFont,
  text: string,
  tracking = 0,
): number {
  const state = getStyleState(font)
  const chars = Array.from(sanitizeText(text))
  let width = 0
  for (let index = 0; index < chars.length; index += 1) {
    const glyph = glyphFor(state, chars[index])
    width += glyph ? glyph[4] : 0
    if (index < chars.length - 1) width += tracking
  }
  return width
}

function blendGlyphColor(
  canvas: Canvas,
  background: number,
  foreground: number,
  alpha: number,
): number {
  const key = `${background}|${foreground}|${alpha}`
  const existing = canvas.paletteKeys.get(`blend:${key}`)
  if (existing !== undefined) return existing
  const bg = canvas.palette[background] ?? [22, 20, 18]
  const fg = canvas.palette[foreground] ?? [255, 255, 255]
  const t = alpha / 15
  const blended: Rgb = [
    Math.round(bg[0] + (fg[0] - bg[0]) * t),
    Math.round(bg[1] + (fg[1] - bg[1]) * t),
    Math.round(bg[2] + (fg[2] - bg[2]) * t),
  ]
  const rgbKey = `${blended[0]},${blended[1]},${blended[2]}`
  let colorIndex = canvas.paletteKeys.get(rgbKey)
  if (colorIndex === undefined) {
    if (canvas.palette.length >= 256) {
      colorIndex = alpha >= 8 ? foreground : background
    } else {
      colorIndex = canvas.palette.length
      canvas.palette.push(blended)
      canvas.paletteKeys.set(rgbKey, colorIndex)
    }
  }
  canvas.paletteKeys.set(`blend:${key}`, colorIndex)
  return colorIndex
}

function drawText(
  canvas: Canvas,
  font: FormOgFont,
  text: string,
  x: number,
  yTop: number,
  color: string | number,
  tracking = 0,
): number {
  const state = getStyleState(font)
  const foreground = typeof color === 'number' ? color : addHex(canvas, color)
  const chars = Array.from(sanitizeText(text))
  let pen = Math.round(x)
  const baseline = Math.round(yTop + font.ascent)
  for (const char of chars) {
    if (char === '\n') continue
    const charIndex = CHAR_INDEX.get(char) ?? FALLBACK_CHAR_INDEX
    if (charIndex === SPACE_INDEX || char === ' ') {
      pen += glyphFor(state, ' ')?.[4] ?? Math.max(4, Math.floor(font.size / 3))
      pen += tracking
      continue
    }
    const glyph = state.glyphs[charIndex] ?? state.glyphs[FALLBACK_CHAR_INDEX]
    const [w, h, xOffset, yOffset, advance, offset] = glyph
    const gx = Math.round(pen + xOffset)
    const gy = Math.round(baseline + yOffset)
    if (w > 0 && h > 0) {
      const pixelCount = w * h
      for (let i = 0; i < pixelCount; i += 1) {
        const byte = state.atlas[offset + (i >> 1)] ?? 0
        const alpha = i & 1 ? byte & 0x0f : byte >> 4
        if (alpha === 0) continue
        const px = gx + (i % w)
        const py = gy + Math.floor(i / w)
        if (px < 0 || px >= WIDTH || py < 0 || py >= HEIGHT) continue
        const pixelIndex = py * WIDTH + px
        const background = canvas.pixels[pixelIndex]
        canvas.pixels[pixelIndex] =
          alpha === 15 ? foreground : blendGlyphColor(canvas, background, foreground, alpha)
      }
    }
    pen += advance + tracking
  }
  return pen - x
}

function fitText(
  font: FormOgFont,
  text: string,
  maxWidth: number,
  tracking = 0,
): string {
  const normalized = normalizeInline(text)
  if (measureText(font, normalized, tracking) <= maxWidth) return normalized
  const chars = Array.from(normalized)
  while (chars.length > 0) {
    chars.pop()
    const candidate = chars.join('').trimEnd() + '…'
    if (measureText(font, candidate, tracking) <= maxWidth) return candidate
  }
  return '…'
}

function wrapText(
  font: FormOgFont,
  value: string,
  maxWidth: number,
  maxLines: number,
  tracking = 0,
): string[] {
  const text = normalizeInline(value)
  if (!text) return []
  const words = text.split(' ')
  const lines: string[] = []
  let current = ''
  const pushCurrent = () => {
    if (current) {
      lines.push(current)
      current = ''
    }
  }
  for (const word of words) {
    if (!word) continue
    const candidate = current ? `${current} ${word}` : word
    if (measureText(font, candidate, tracking) <= maxWidth) {
      current = candidate
      continue
    }
    pushCurrent()
    if (measureText(font, word, tracking) <= maxWidth) {
      current = word
      continue
    }
    let fragment = ''
    for (const char of Array.from(word)) {
      if (measureText(font, fragment + char, tracking) <= maxWidth) {
        fragment += char
      } else {
        if (fragment) lines.push(fragment)
        fragment = char
      }
    }
    current = fragment
  }
  pushCurrent()
  if (lines.length <= maxLines) return lines
  const trimmed = lines.slice(0, maxLines)
  const lastIndex = trimmed.length - 1
  let last = trimmed[lastIndex]
  while (last.length > 0 && measureText(font, `${last}…`, tracking) > maxWidth) {
    last = Array.from(last).slice(0, -1).join('').trimEnd()
  }
  trimmed[lastIndex] = `${last}…`
  return trimmed
}

function drawLines(
  canvas: Canvas,
  font: FormOgFont,
  lines: string[],
  x: number,
  startY: number,
  lineHeight: number,
  color: string | number,
  tracking = 0,
): number {
  let y = startY
  for (const line of lines) {
    drawText(canvas, font, line, x, y, color, tracking)
    y += lineHeight
  }
  return y
}

function drawRightAligned(
  canvas: Canvas,
  font: FormOgFont,
  text: string,
  rightX: number,
  yTop: number,
  color: string | number,
  tracking = 0,
): void {
  const width = measureText(font, text, tracking)
  drawText(canvas, font, text, rightX - width, yTop, color, tracking)
}

function drawChip(
  canvas: Canvas,
  label: string,
  x: number,
  y: number,
  maxWidth: number,
  surface: number,
  border: number,
  textColor: number,
): number {
  const labelText = fitText(FORM_OG_FONT_BOLD_15, label, maxWidth - 28)
  const width = Math.min(maxWidth, Math.ceil(measureText(FORM_OG_FONT_BOLD_15, labelText)) + 28)
  roundedRect(canvas, x, y, width, 36, 12, surface, border, 1)
  drawText(canvas, FORM_OG_FONT_BOLD_15, labelText, x + 14, y + 8, textColor)
  return width
}

function fieldTypeLabel(type: string): string {
  const normalized = type.trim().toLowerCase()
  if (!normalized) return 'TEXT'
  if (normalized === 'textarea') return 'LONG TEXT'
  if (normalized === 'select') return 'SELECT'
  if (normalized === 'radio') return 'CHOICE'
  if (normalized === 'checkbox') return 'CHECKBOX'
  if (normalized === 'date') return 'DATE'
  if (normalized === 'email') return 'EMAIL'
  if (normalized === 'number') return 'NUMBER'
  return normalized.toUpperCase().slice(0, 12)
}

const CARD_X = 696
const CARD_Y = 104
const CARD_W = 448
const CARD_H = 460
const INNER_X = CARD_X + 26
const INNER_W = CARD_W - 52
const INNER_RIGHT = INNER_X + INNER_W
const CARD_BOTTOM = CARD_Y + CARD_H
const CONTENT_Y = CARD_Y + 68

type RenderColors = {
  accentA: Rgb
  accentB: Rgb
  surfaceRgb: Rgb
  whiteRgb: Rgb
  bg: number
  surface: number
  border: number
  borderSoft: number
  white: number
  accentPrimary: number
  accentSecondary: number
  rowFill: number
  accentRowFill: number
  accentRowBorder: number
  accentBadgeFill: number
  accentBadgeBorder: number
  accentSquareBorder: number
  green: number
}

function goalStatusLabel(status: string): string {
  switch (status) {
    case 'in_progress':
      return 'In progress'
    case 'done':
      return 'Done'
    case 'blocked':
      return 'Blocked'
    default:
      return 'To do'
  }
}

function titleCase(value: string): string {
  return value ? value.charAt(0).toUpperCase() + value.slice(1) : ''
}

function centeredText(
  canvas: Canvas,
  font: FormOgFont,
  text: string,
  centerX: number,
  yTop: number,
  color: string | number,
  tracking = 0,
): void {
  const width = measureText(font, text, tracking)
  drawText(canvas, font, text, centerX - width / 2, yTop, color, tracking)
}

function drawPanelHeader(
  canvas: Canvas,
  colors: RenderColors,
  label: string,
  badge: string,
): void {
  const badgeText = fitText(FORM_OG_FONT_BOLD_13, badge, 132, 1.1)
  const badgeW = badgeText
    ? Math.ceil(measureText(FORM_OG_FONT_BOLD_13, badgeText, 1.1)) + 22
    : 0
  const badgeX = INNER_RIGHT - badgeW
  const badgeY = CARD_Y + 20
  if (badgeText) {
    roundedRect(canvas, badgeX, badgeY, badgeW, 26, 9, colors.accentBadgeFill, colors.accentBadgeBorder, 1)
    drawText(canvas, FORM_OG_FONT_BOLD_13, badgeText, badgeX + 11, badgeY + 5, colors.white, 1.1)
  }
  const labelWidth = INNER_W - (badgeText ? badgeW + 14 : 0)
  const labelText = fitText(FORM_OG_FONT_BOLD_15, label, labelWidth, 1.3)
  drawText(canvas, FORM_OG_FONT_BOLD_15, labelText, INNER_X, CARD_Y + 24, colors.accentPrimary, 1.3)
}

function drawPanelFooter(
  canvas: Canvas,
  colors: RenderColors,
  left: string,
  right: string,
): void {
  const footerY = CARD_BOTTOM - 51
  fillRect(canvas, INNER_X, footerY - 12, INNER_W, 1, colors.borderSoft)
  const rightText = fitText(FORM_OG_FONT_BOLD_13, right, 172, 1.1)
  const rightWidth = measureText(FORM_OG_FONT_BOLD_13, rightText, 1.1)
  const leftText = fitText(FORM_OG_FONT_BOLD_15, left, INNER_W - rightWidth - 18)
  drawText(canvas, FORM_OG_FONT_BOLD_15, leftText, INNER_X, footerY, colors.white)
  drawRightAligned(
    canvas,
    FORM_OG_FONT_BOLD_13,
    rightText,
    INNER_RIGHT,
    footerY + 2,
    colors.accentPrimary,
    1.1,
  )
}

function drawRowList(
  canvas: Canvas,
  colors: RenderColors,
  items: string[],
  startY: number,
  bottomY: number,
  numbered = false,
): number {
  let y = startY
  const rowH = 52
  const gap = 10
  const list = items.map((item) => normalizeInline(item)).filter(Boolean).slice(0, 4)
  for (let index = 0; index < list.length; index += 1) {
    if (y + rowH > bottomY) break
    roundedRect(canvas, INNER_X, y, INNER_W, rowH, 12, colors.rowFill, colors.borderSoft, 1)
    if (numbered) {
      fillCircle(canvas, INNER_X + 27, y + rowH / 2, 13, colors.accentPrimary)
      const number = String(index + 1)
      const numberWidth = measureText(FORM_OG_FONT_BOLD_13, number)
      drawText(
        canvas,
        FORM_OG_FONT_BOLD_13,
        number,
        INNER_X + 27 - numberWidth / 2,
        y + rowH / 2 - 9,
        colors.surface,
      )
    } else {
      fillRoundedRect(canvas, INNER_X + 16, y + 15, 4, rowH - 30, 2, colors.accentPrimary)
    }
    const labelX = numbered ? INNER_X + 52 : INNER_X + 34
    const label = fitText(FORM_OG_FONT_BODY_20, list[index], INNER_RIGHT - labelX - 14)
    drawText(canvas, FORM_OG_FONT_BODY_20, label, labelX, y + 13, colors.white)
    y += rowH + gap
  }
  return y
}

function drawTagChips(
  canvas: Canvas,
  colors: RenderColors,
  tags: string[],
  startY: number,
  bottomY: number,
): number {
  let x = INNER_X
  let y = startY
  for (const raw of tags.slice(0, 8)) {
    const tag = normalizeInline(raw)
    if (!tag) continue
    if (y + 36 > bottomY) break
    const label = `#${tag}`
    const maxW = Math.min(INNER_W, 220)
    const labelText = fitText(FORM_OG_FONT_BOLD_15, label, maxW - 28)
    const width = Math.min(maxW, Math.ceil(measureText(FORM_OG_FONT_BOLD_15, labelText)) + 28)
    if (x > INNER_X && x + width > INNER_RIGHT) {
      x = INNER_X
      y += 46
    }
    if (y + 36 > bottomY) break
    drawChip(canvas, label, x, y, maxW, colors.surface, colors.border, colors.white)
    x += width + 10
  }
  return y
}

function drawProgressBar(
  canvas: Canvas,
  colors: RenderColors,
  percent: number,
  y: number,
): void {
  const safePercent = Math.max(0, Math.min(100, Math.round(percent)))
  roundedRect(canvas, INNER_X, y, INNER_W, 10, 5, colors.surface, colors.borderSoft, 1)
  const width = Math.round((INNER_W - 4) * (safePercent / 100))
  if (width > 0) {
    fillRoundedRect(canvas, INNER_X + 2, y + 2, Math.max(4, width), 6, 3, colors.accentPrimary)
  }
}

type PanelMeta = { label: string; badge: string }

function panelMeta(model: OgCardModel): PanelMeta {
  const data = model.data ?? {}
  const eyebrow = normalizeInline(model.eyebrow)
  switch (model.visual) {
    case 'idea':
      return {
        label: model.kind === 'article' ? 'ARTICLE · SHARED NOTE' : 'IDEA · SHARED NOTE',
        badge: model.kind === 'page' ? 'PRODUCT' : 'PUBLIC',
      }
    case 'goal': {
      const status = goalStatusLabel(data.status ?? 'in_progress')
      return { label: 'GOAL · TRACKER', badge: status.toUpperCase() }
    }
    case 'form':
      if (data.isPoll) {
        return {
          label: data.isClosed ? 'POLL · CLOSED' : 'POLL · LIVE',
          badge: data.isClosed ? 'CLOSED' : data.pollPublicVotes ? 'PUBLIC' : 'VOTE',
        }
      }
      return {
        label: data.isClosed ? 'FORM · CLOSED' : 'FORM · PUBLIC',
        badge: data.isClosed ? 'CLOSED' : 'OPEN',
      }
    case 'flow': {
      const steps = data.steps?.length ?? 0
      return {
        label: 'FLOW · AUTOMATION',
        badge: steps > 0 ? `${steps} STEPS` : 'AUTOMATION',
      }
    }
    case 'event':
      return { label: 'EVENT · SHARED', badge: model.kind === 'page' ? 'PRODUCT' : 'PUBLIC' }
    case 'code': {
      const period = Math.max(10, data.codePeriod ?? 30)
      return { label: 'AUTH CODE · TOTP', badge: `${period}s` }
    }
    case 'vault': {
      const itemType = normalizeInline(data.itemType ?? 'credential')
      return { label: 'VAULT · ENCRYPTED', badge: fitText(FORM_OG_FONT_BOLD_13, itemType.toUpperCase(), 118, 1.1) }
    }
    case 'profile':
      return { label: 'PROFILE · KYLRIX', badge: 'PUBLIC' }
    case 'workspace': {
      if (data.isInvite) {
        return {
          label: 'WORKSPACE · INVITE',
          badge: `${normalizeInline(data.inviteScope || 'Read').toUpperCase()} ACCESS`,
        }
      }
      return { label: 'WORKSPACE · SHARED', badge: model.kind === 'page' ? 'PRODUCT' : 'PUBLIC' }
    }
    case 'agent':
      if (eyebrow === 'INBOX') return { label: 'INBOX · CONVERSATIONS', badge: 'CHATS' }
      return {
        label: model.kind === 'agent-message' ? 'AGENT INBOX · MESSAGE' : 'AGENT INBOX · CHAT',
        badge: data.messageCount ? `${data.messageCount} MSG` : 'CHAT',
      }
    case 'coupon': {
      const coupon = data.coupon
      return {
        label: coupon?.active ? 'ACCESS PASS · COUPON' : `ACCESS PASS · ${(coupon?.statusLabel ?? 'Pass').toUpperCase()}`,
        badge: coupon?.active ? 'ACTIVE' : (coupon?.statusLabel ?? 'PASS').toUpperCase(),
      }
    }
    case 'tags':
      if (eyebrow === 'FEED') return { label: 'FEED · PUBLIC', badge: 'LIVE' }
      return { label: 'TAGS · ORGANIZATION', badge: 'BROWSE' }
    case 'trash':
      return { label: 'TRASH · RECOVERY', badge: 'RESTORE' }
    case 'plan':
      return { label: `${eyebrow || 'PLANS'} · PRICING`, badge: model.kind === 'page' ? 'PLANS' : 'ACCESS' }
    case 'docs':
      return { label: 'DOCS · DEVELOPERS', badge: 'API' }
    case 'sponsor':
      return { label: 'SPONSOR · OPEN SOURCE', badge: 'BACK US' }
    case 'legal':
      return { label: `${eyebrow || 'LEGAL'} · POLICY`, badge: 'PLAIN' }
    case 'auth':
      return { label: `${eyebrow || 'ACCOUNT'} · ACCESS`, badge: 'SECURE' }
    case 'search':
      return { label: 'SEARCH · WORKSPACE', badge: 'FIND' }
    case 'settings':
      return { label: `${eyebrow || 'SETTINGS'} · WORKSPACE`, badge: 'CONTROL' }
    default:
      return { label: `${eyebrow || 'KYLRIX'} · KYLRIX`, badge: 'PUBLIC' }
  }
}

function footerCopy(model: OgCardModel): string {
  const data = model.data ?? {}
  switch (model.visual) {
    case 'idea':
      return 'kylrix.tech · Ideas that stay with you'
    case 'goal':
      return 'kylrix.tech · Goals in motion'
    case 'event':
      return 'kylrix.tech · Every moment, in its place'
    case 'form':
      return data.isPoll
        ? 'kylrix.tech · Live polls that feel effortless'
        : 'kylrix.tech · Forms that feel effortless'
    case 'flow':
      return 'kylrix.tech · Automations that keep running'
    case 'code':
      return 'kylrix.tech · One-time codes, without the clutter'
    case 'vault':
      return 'kylrix.tech · Secrets that stay on your side'
    case 'agent':
      return 'kylrix.tech · Persistent memory for agents'
    case 'workspace':
      return 'kylrix.tech · Shared context, in sync'
    case 'settings':
      return 'kylrix.tech · Your workspace, your way'
    case 'tags':
      return model.eyebrow === 'FEED'
        ? 'kylrix.tech · What the community is shipping'
        : 'kylrix.tech · Find related work fast'
    case 'trash':
      return 'kylrix.tech · A safety net for deleted work'
    case 'plan':
      return 'kylrix.tech · Simple plans for builders'
    case 'docs':
      return 'kylrix.tech · Docs for every agent'
    case 'sponsor':
      return 'kylrix.tech · Back open-source Kylrix'
    case 'coupon':
      return 'kylrix.tech · A pass to unlock more'
    case 'legal':
      return 'kylrix.tech · Written plainly'
    case 'auth':
      return 'kylrix.tech · Welcome to Kylrix'
    case 'profile':
      return 'kylrix.tech · Build and share in public'
    case 'search':
      return 'kylrix.tech · Find anything, fast'
    default:
      return 'kylrix.tech · Local-first workspace'
  }
}

function drawUnavailablePanel(canvas: Canvas, colors: RenderColors): void {
  const centerX = INNER_X + INNER_W / 2
  const circleY = CARD_Y + 168
  fillCircle(canvas, centerX, circleY, 48, colors.accentBadgeFill)
  fillCircle(canvas, centerX, circleY, 44, colors.surface)
  centeredText(canvas, FORM_OG_FONT_DISPLAY_48, '*', centerX, circleY - 27, colors.accentPrimary)
  centeredText(canvas, FORM_OG_FONT_DISPLAY_28, 'Private or unavailable', centerX, CARD_Y + 238, colors.white)
  const body = wrapText(
    FORM_OG_FONT_BODY_20,
    'This link may be private, deleted, or shared with a different account.',
    INNER_W - 30,
    3,
  )
  let y = CARD_Y + 290
  for (const line of body) {
    centeredText(canvas, FORM_OG_FONT_BODY_20, line, centerX, y, colors.white)
    y += 28
  }
  drawPanelFooter(canvas, colors, 'Kylrix share link', 'Open on Kylrix')
}

function drawFormPanel(canvas: Canvas, model: OgCardModel, colors: RenderColors): void {
  const data = model.data ?? {}
  const isPoll = Boolean(data.isPoll)
  const isClosed = Boolean(data.isClosed)
  const footerY = CARD_BOTTOM - 51
  if (isPoll) {
    const question = data.pollQuestion || model.title || 'Poll question'
    const questionLines = wrapText(FORM_OG_FONT_DISPLAY_28, question, INNER_W, 2)
    let qy = drawLines(canvas, FORM_OG_FONT_DISPLAY_28, questionLines, INNER_X, CARD_Y + 62, 34, colors.white)
    qy += 14
    const options = (data.pollOptions?.length
      ? data.pollOptions
      : [{ label: 'Option one' }, { label: 'Option two' }, { label: 'Option three' }]
    ).slice(0, 4)
    const publicVotes = Boolean(data.pollPublicVotes)
    const totalVotes = data.pollTotalVotes ?? 0
    const maxVotes = options.reduce((max, option) => Math.max(max, option.votes ?? 0), 0)
    const rowH = 54
    const gap = 10
    const maxOptionBottom = footerY - 16
    options.forEach((option, index) => {
      const rowY = qy + index * (rowH + gap)
      if (rowY + rowH > maxOptionBottom) return
      const votes = option.votes ?? 0
      const percent = Math.max(0, Math.min(100, option.percent ?? 0))
      const leading = publicVotes && maxVotes > 0 && votes === maxVotes
      roundedRect(
        canvas,
        INNER_X,
        rowY,
        INNER_W,
        rowH,
        12,
        publicVotes ? colors.surface : colors.rowFill,
        leading ? colors.accentRowBorder : colors.borderSoft,
        1,
      )
      if (publicVotes && percent > 0) {
        const barW = Math.max(18, Math.round(((INNER_W - 4) * percent) / 100))
        roundedRect(canvas, INNER_X + 2, rowY + 2, barW, rowH - 4, 10, colors.accentRowFill)
      }
      fillCircle(
        canvas,
        INNER_X + 22,
        rowY + rowH / 2,
        7,
        leading ? colors.accentPrimary : addColor(canvas, mixRgb(colors.surfaceRgb, colors.whiteRgb, 0.16)),
      )
      if (leading) fillCircle(canvas, INNER_X + 22, rowY + rowH / 2, 3, colors.surface)
      const rightArea = publicVotes ? 78 : 0
      const labelWidth = INNER_W - 48 - rightArea - 12
      const label = fitText(FORM_OG_FONT_BODY_20, option.label || 'Option', labelWidth)
      drawText(canvas, FORM_OG_FONT_BODY_20, label, INNER_X + 40, rowY + 12, colors.white)
      if (publicVotes) {
        const rightLabel = `${votes} · ${percent}%`
        drawRightAligned(canvas, FORM_OG_FONT_BOLD_15, rightLabel, INNER_RIGHT - 14, rowY + 16, colors.white)
      }
    })
    const voteLabel = publicVotes
      ? `${totalVotes} ${totalVotes === 1 ? 'vote' : 'votes'}`
      : 'Votes are private'
    drawPanelFooter(canvas, colors, voteLabel, isClosed ? 'CLOSED' : 'LIVE')
    return
  }

  const fields = (data.fields?.length
    ? data.fields
    : [
        { label: 'Your name', type: 'text', required: true },
        { label: 'Email address', type: 'email', required: false },
        { label: 'Your response', type: 'textarea', required: false },
      ]
  ).slice(0, 4)
  const rowH = 68
  const rowGap = 12
  let rowY = CARD_Y + 66
  for (const field of fields) {
    if (rowY + rowH > footerY - 16) break
    roundedRect(canvas, INNER_X, rowY, INNER_W, rowH, 14, colors.rowFill, colors.borderSoft, 1)
    fillRect(canvas, INNER_X + 16, rowY + 18, 4, rowH - 36, colors.accentPrimary)
    const typeLabel = `${fieldTypeLabel(field.type)}${field.required ? ' *' : ''}`
    const typeWidth = Math.ceil(measureText(FORM_OG_FONT_BOLD_13, typeLabel, 0.8))
    const label = fitText(FORM_OG_FONT_BODY_20, field.label || 'Untitled field', INNER_W - 48 - typeWidth - 16)
    drawText(canvas, FORM_OG_FONT_BODY_20, label, INNER_X + 30, rowY + 20, colors.white)
    drawRightAligned(
      canvas,
      FORM_OG_FONT_BOLD_13,
      typeLabel,
      INNER_RIGHT - 14,
      rowY + 25,
      colors.accentPrimary,
      0.8,
    )
    rowY += rowH + rowGap
  }
  const responseCount = data.responseCount ?? 0
  const responses = responseCount
    ? `${responseCount} ${responseCount === 1 ? 'response' : 'responses'}`
    : 'No responses yet'
  drawPanelFooter(canvas, colors, responses, isClosed ? 'CLOSED' : 'ACCEPTING RESPONSES')
}

function drawIdeaPanel(canvas: Canvas, model: OgCardModel, colors: RenderColors): void {
  const data = model.data ?? {}
  const titleLines = wrapText(FORM_OG_FONT_DISPLAY_28, model.title || 'Untitled idea', INNER_W, 2)
  let y = drawLines(canvas, FORM_OG_FONT_DISPLAY_28, titleLines, INNER_X, CONTENT_Y, 34, colors.white)
  y += 10
  const description = wrapText(
    FORM_OG_FONT_BODY_20,
    model.description || 'Read this shared idea on Kylrix.',
    INNER_W,
    3,
  )
  y = drawLines(canvas, FORM_OG_FONT_BODY_20, description, INNER_X, y, 27, colors.white)
  const tags = (data.tags?.length ? data.tags : model.chips).slice(0, 8)
  const chipsY = Math.min(y + 14, CARD_Y + CARD_H - 126)
  drawTagChips(canvas, colors, tags, chipsY, CARD_BOTTOM - 72)
  const left = model.kind === 'article' ? 'Shared article on Kylrix' : 'Captured in Kylrix'
  const right = model.kind === 'page' ? 'Explore ideas' : model.kind === 'article' ? 'Read the article' : 'Read the idea'
  drawPanelFooter(canvas, colors, left, right)
}

function drawGoalPanel(canvas: Canvas, model: OgCardModel, colors: RenderColors): void {
  const data = model.data ?? {}
  const status = data.status ?? 'in_progress'
  const progress =
    status === 'done' ? 100 : status === 'in_progress' ? 62 : status === 'blocked' ? 34 : 12
  const titleLines = wrapText(FORM_OG_FONT_DISPLAY_28, model.title || 'Untitled goal', INNER_W, 2)
  let y = drawLines(canvas, FORM_OG_FONT_DISPLAY_28, titleLines, INNER_X, CONTENT_Y, 34, colors.white)
  y += 8
  const description = wrapText(
    FORM_OG_FONT_BODY_20,
    model.description || 'Track this goal on Kylrix.',
    INNER_W,
    2,
  )
  y = drawLines(canvas, FORM_OG_FONT_BODY_20, description, INNER_X, y, 27, colors.white)
  y += 16
  drawText(canvas, FORM_OG_FONT_BOLD_13, 'PROGRESS', INNER_X, y, colors.accentPrimary, 1.1)
  drawRightAligned(canvas, FORM_OG_FONT_BOLD_13, `${progress}%`, INNER_RIGHT, y, colors.white, 1.1)
  drawProgressBar(canvas, colors, progress, y + 24)
  const boxW = (INNER_W - 10) / 2
  const boxY = CARD_BOTTOM - 108
  const boxH = 50
  const boxes = [
    ['PRIORITY', data.priority ?? 'medium'],
    ['DUE', data.dueDate ? fitText(FORM_OG_FONT_BOLD_15, data.dueDate, boxW - 22) : 'No due date'],
  ]
  boxes.forEach(([label, value], index) => {
    const boxX = INNER_X + index * (boxW + 10)
    roundedRect(canvas, boxX, boxY, boxW, boxH, 12, colors.surface, colors.borderSoft, 1)
    drawText(canvas, FORM_OG_FONT_BOLD_13, label, boxX + 11, boxY + 8, colors.accentPrimary, 1)
    drawText(canvas, FORM_OG_FONT_BOLD_15, value, boxX + 11, boxY + 24, colors.white)
  })
  drawPanelFooter(canvas, colors, 'Tracked on Kylrix', 'View goal')
}

function drawEventPanel(canvas: Canvas, model: OgCardModel, colors: RenderColors): void {
  const data = model.data ?? {}
  const boxX = INNER_X
  const boxY = CONTENT_Y
  const boxW = 96
  const boxH = 116
  roundedRect(canvas, boxX, boxY, boxW, boxH, 18, colors.surface, colors.accentRowBorder, 1)
  centeredText(
    canvas,
    FORM_OG_FONT_BOLD_15,
    data.dateMonth ?? 'EVENT',
    boxX + boxW / 2,
    boxY + 18,
    colors.white,
    1.4,
  )
  centeredText(
    canvas,
    FORM_OG_FONT_DISPLAY_48,
    data.dateDay ?? '--',
    boxX + boxW / 2,
    boxY + 42,
    colors.white,
  )
  const rightX = INNER_X + 116
  const rightW = INNER_W - 116
  drawText(canvas, FORM_OG_FONT_BOLD_15, 'UPCOMING', rightX, CONTENT_Y + 2, colors.accentPrimary, 1.3)
  const titleLines = wrapText(FORM_OG_FONT_DISPLAY_28, model.title || 'Untitled event', rightW, 2)
  const ty = drawLines(canvas, FORM_OG_FONT_DISPLAY_28, titleLines, rightX, CONTENT_Y + 26, 32, colors.white)
  const dateTime = fitText(FORM_OG_FONT_BODY_20, data.dateTime || 'Save the date', rightW)
  drawText(canvas, FORM_OG_FONT_BODY_20, dateTime, rightX, Math.min(ty + 6, CONTENT_Y + 88), colors.white)
  const description = wrapText(
    FORM_OG_FONT_BODY_20,
    model.description || 'Open this event on Kylrix for details.',
    INNER_W,
    3,
  )
  drawLines(canvas, FORM_OG_FONT_BODY_20, description, INNER_X, CONTENT_Y + 138, 27, colors.white)
  drawPanelFooter(
    canvas,
    colors,
    data.location ? fitText(FORM_OG_FONT_BOLD_15, data.location, 220) : 'Event details on Kylrix',
    'View event',
  )
}

function drawFlowPanel(canvas: Canvas, model: OgCardModel, colors: RenderColors): void {
  const data = model.data ?? {}
  const steps = (data.steps?.length ? data.steps : ['Trigger', 'Enrich & summarize', 'Deliver result'])
  const titleLines = wrapText(FORM_OG_FONT_DISPLAY_28, model.title || 'Untitled flow', INNER_W, 2)
  let y = drawLines(canvas, FORM_OG_FONT_DISPLAY_28, titleLines, INNER_X, CONTENT_Y, 34, colors.white)
  y += 8
  const description = wrapText(
    FORM_OG_FONT_BODY_20,
    model.description || 'A public automation flow on Kylrix.',
    INNER_W,
    2,
  )
  y = drawLines(canvas, FORM_OG_FONT_BODY_20, description, INNER_X, y, 27, colors.white)
  y += 14
  drawRowList(canvas, colors, steps, y, CARD_BOTTOM - 70, true)
  const trigger = data.triggers?.length ? `Trigger: ${data.triggers.join(', ')}` : 'Ready to install'
  drawPanelFooter(canvas, colors, trigger, `${data.installs ?? 0} installs`)
}

function drawCodePanel(canvas: Canvas, model: OgCardModel, colors: RenderColors): void {
  const data = model.data ?? {}
  const digits = Math.max(4, Math.min(10, data.codeDigits ?? 6))
  const period = Math.max(10, data.codePeriod ?? 30)
  const split = Math.ceil(digits / 2)
  const groups = [split, digits - split].filter((count) => count > 0)
  const titleLines = wrapText(FORM_OG_FONT_DISPLAY_28, model.title || 'Shared authenticator', INNER_W, 2)
  const y = drawLines(canvas, FORM_OG_FONT_DISPLAY_28, titleLines, INNER_X, CONTENT_Y, 34, colors.white)
  const boxY = y + 12
  const boxH = 112
  roundedRect(canvas, INNER_X, boxY, INNER_W, boxH, 16, colors.surface, colors.accentRowBorder, 1)
  const barW = 12
  const barH = 34
  const barGap = 7
  const groupGap = 20
  const totalW = groups.reduce((sum, count) => sum + count * barW + (count - 1) * barGap, 0)
    + (groups.length - 1) * groupGap
  let x = INNER_X + (INNER_W - totalW) / 2
  groups.forEach((count, groupIndex) => {
    for (let index = 0; index < count; index += 1) {
      fillRoundedRect(
        canvas,
        x,
        boxY + (boxH - barH) / 2,
        barW,
        barH,
        5,
        groupIndex === 0 ? colors.accentSecondary : colors.white,
      )
      x += barW + barGap
    }
    if (groupIndex < groups.length - 1) x += groupGap - barGap
  })
  const refreshY = boxY + boxH + 18
  drawText(canvas, FORM_OG_FONT_BOLD_13, 'REFRESHES', INNER_X, refreshY, colors.accentPrimary, 1.1)
  drawRightAligned(canvas, FORM_OG_FONT_BOLD_13, `every ${period} seconds`, INNER_RIGHT, refreshY, colors.white, 1)
  drawProgressBar(canvas, colors, 62, refreshY + 22)
  const description = wrapText(
    FORM_OG_FONT_BODY_20,
    model.description || 'A live one-time code shared through Kylrix.',
    INNER_W,
    2,
  )
  drawLines(canvas, FORM_OG_FONT_BODY_20, description, INNER_X, refreshY + 48, 25, colors.white)
  drawPanelFooter(canvas, colors, 'Live one-time code', 'Open code')
}

function drawVaultPanel(canvas: Canvas, model: OgCardModel, colors: RenderColors): void {
  const data = model.data ?? {}
  const titleLines = wrapText(FORM_OG_FONT_DISPLAY_28, model.title || 'Shared vault item', INNER_W, 2)
  let y = drawLines(canvas, FORM_OG_FONT_DISPLAY_28, titleLines, INNER_X, CONTENT_Y, 34, colors.white)
  y += 8
  const description = wrapText(
    FORM_OG_FONT_BODY_20,
    model.description || 'An encrypted secret shared through Kylrix.',
    INNER_W,
    2,
  )
  y = drawLines(canvas, FORM_OG_FONT_BODY_20, description, INNER_X, y, 27, colors.white)
  const boxY = y + 14
  const boxH = 126
  roundedRect(canvas, INNER_X, boxY, INNER_W, boxH, 16, colors.surface, colors.accentRowBorder, 1)
  const lockX = INNER_X + INNER_W / 2 - 24
  const lockY = boxY + 24
  fillRoundedRect(canvas, lockX + 10, lockY, 28, 30, 14, colors.accentPrimary)
  fillRoundedRect(canvas, lockX + 16, lockY + 6, 16, 22, 8, colors.surface)
  fillRoundedRect(canvas, lockX, lockY + 18, 48, 40, 10, colors.accentPrimary)
  fillCircle(canvas, lockX + 24, lockY + 38, 5, colors.surface)
  centeredText(
    canvas,
    FORM_OG_FONT_BOLD_13,
    `${normalizeInline(data.itemType || 'credential').toUpperCase()} · ENCRYPTED`,
    INNER_X + INNER_W / 2,
    boxY + 92,
    colors.white,
    1.1,
  )
  drawPanelFooter(canvas, colors, 'Encrypted share', 'Unlock on device')
}

function drawProfilePanel(canvas: Canvas, model: OgCardModel, colors: RenderColors): void {
  const data = model.data ?? {}
  const displayName = data.displayName || model.title || 'Kylrix profile'
  const username = data.username ? `@${data.username}` : model.chips[0] || '@kylrix'
  const avatarX = INNER_X + 42
  const avatarY = CONTENT_Y + 42
  fillCircle(canvas, avatarX, avatarY, 38, colors.accentPrimary)
  const initial = Array.from(displayName.replace(/^@/, '').trim())[0]?.toUpperCase() ?? 'K'
  centeredText(canvas, FORM_OG_FONT_DISPLAY_48, initial, avatarX, avatarY - 27, colors.surface)
  const nameX = INNER_X + 98
  const nameW = INNER_W - 98
  const nameLines = wrapText(FORM_OG_FONT_DISPLAY_28, displayName, nameW, 2)
  const y = drawLines(canvas, FORM_OG_FONT_DISPLAY_28, nameLines, nameX, CONTENT_Y + 8, 32, colors.white)
  drawText(canvas, FORM_OG_FONT_BODY_20, fitText(FORM_OG_FONT_BODY_20, username, nameW), nameX, y + 2, colors.accentPrimary)
  if (data.website) {
    drawText(canvas, FORM_OG_FONT_BOLD_15, fitText(FORM_OG_FONT_BOLD_15, data.website, nameW), nameX, y + 28, colors.white)
  }
  const bio = wrapText(
    FORM_OG_FONT_BODY_20,
    data.bio || model.description || 'A public profile on Kylrix.',
    INNER_W,
    3,
  )
  drawLines(canvas, FORM_OG_FONT_BODY_20, bio, INNER_X, CONTENT_Y + 106, 27, colors.white)
  drawPanelFooter(canvas, colors, data.website || 'Kylrix profile', 'View profile')
}

function drawWorkspacePanel(canvas: Canvas, model: OgCardModel, colors: RenderColors): void {
  const data = model.data ?? {}
  const titleLines = wrapText(FORM_OG_FONT_DISPLAY_28, model.title || 'Shared workspace', INNER_W, 2)
  let y = drawLines(canvas, FORM_OG_FONT_DISPLAY_28, titleLines, INNER_X, CONTENT_Y, 34, colors.white)
  y += 8
  const description = wrapText(
    FORM_OG_FONT_BODY_20,
    data.description || model.description || 'A shared space for ideas, goals, events, and flows.',
    INNER_W,
    3,
  )
  y = drawLines(canvas, FORM_OG_FONT_BODY_20, description, INNER_X, y, 27, colors.white)
  y += 12
  drawRowList(
    canvas,
    colors,
    data.counts?.length ? data.counts : ['Ideas', 'Goals', 'Flows'],
    y,
    CARD_BOTTOM - 70,
    false,
  )
  drawPanelFooter(
    canvas,
    colors,
    data.isInvite ? 'You are invited' : 'Shared on Kylrix',
    data.isInvite ? 'Join workspace' : 'Open workspace',
  )
}

function drawAgentPanel(canvas: Canvas, model: OgCardModel, colors: RenderColors): void {
  const data = model.data ?? {}
  const userText = data.chatUser || model.title || 'Shared conversation'
  const assistantText = data.chatAssistant || model.description || 'Open this conversation on Kylrix.'
  const bubbles: { label: string; text: string; user: boolean }[] = [
    { label: 'USER', text: userText, user: true },
    { label: 'ASSISTANT', text: assistantText, user: false },
  ]
  let y = CONTENT_Y + 2
  for (const bubble of bubbles) {
    const lines = wrapText(FORM_OG_FONT_BODY_20, bubble.text, INNER_W - 28, 2)
    if (lines.length === 0) continue
    const height = 30 + lines.length * 26 + 12
    if (y + height > CARD_BOTTOM - 70) break
    roundedRect(
      canvas,
      INNER_X,
      y,
      INNER_W,
      height,
      14,
      bubble.user ? colors.accentRowFill : colors.surface,
      bubble.user ? colors.accentRowBorder : colors.borderSoft,
      1,
    )
    drawText(
      canvas,
      FORM_OG_FONT_BOLD_13,
      bubble.label,
      INNER_X + 14,
      y + 10,
      bubble.user ? colors.accentPrimary : colors.white,
      1.2,
    )
    drawLines(canvas, FORM_OG_FONT_BODY_20, lines, INNER_X + 14, y + 28, 26, colors.white)
    y += height + 10
  }
  const messageCount = data.messageCount ?? 1
  drawPanelFooter(
    canvas,
    colors,
    `${messageCount} ${messageCount === 1 ? 'message' : 'messages'}`,
    model.eyebrow === 'INBOX' ? 'Open inbox' : 'Open chat',
  )
}

function drawCouponPanel(canvas: Canvas, model: OgCardModel, colors: RenderColors): void {
  const data = model.data ?? {}
  const coupon = data.coupon ?? {
    discountPercent: 100,
    planLabel: 'Kylrix',
    duration: 'Access pass',
    statusLabel: 'Active',
    active: true,
    lifetime: false,
  }
  const offer = coupon.discountPercent >= 100 ? 'FREE' : `${coupon.discountPercent}%`
  const offerNote = coupon.discountPercent >= 100
    ? `${coupon.planLabel} · ${coupon.duration}`
    : `off ${coupon.planLabel} · ${coupon.duration}`
  const boxY = CONTENT_Y + 10
  const boxH = 188
  roundedRect(canvas, INNER_X, boxY, INNER_W, boxH, 18, colors.surface, colors.accentRowBorder, 1)
  centeredText(canvas, FORM_OG_FONT_DISPLAY_48, offer, INNER_X + INNER_W / 2, boxY + 38, colors.accentPrimary)
  centeredText(
    canvas,
    FORM_OG_FONT_BODY_20,
    fitText(FORM_OG_FONT_BODY_20, offerNote, INNER_W - 36),
    INNER_X + INNER_W / 2,
    boxY + 102,
    colors.white,
  )
  const statusLabel = coupon.active ? 'Active' : coupon.statusLabel || 'Unavailable'
  const badgeWidth = Math.ceil(measureText(FORM_OG_FONT_BOLD_13, statusLabel.toUpperCase(), 1.1)) + 22
  const badgeX = INNER_X + (INNER_W - badgeWidth) / 2
  const badgeY = boxY + 140
  roundedRect(canvas, badgeX, badgeY, badgeWidth, 26, 9, colors.accentBadgeFill, colors.accentBadgeBorder, 1)
  drawText(canvas, FORM_OG_FONT_BOLD_13, statusLabel.toUpperCase(), badgeX + 11, badgeY + 5, colors.white, 1.1)
  drawPanelFooter(
    canvas,
    colors,
    coupon.active ? 'Ready to redeem' : statusLabel,
    coupon.active ? 'Redeem pass' : 'View details',
  )
}

function drawRowsPanel(canvas: Canvas, model: OgCardModel, colors: RenderColors): void {
  const data = model.data ?? {}
  const isTags = model.visual === 'tags' && model.eyebrow !== 'FEED'
  if (isTags) {
    const tags = data.tags?.length ? data.tags : model.chips
    drawTagChips(canvas, colors, tags, CONTENT_Y + 8, CARD_BOTTOM - 72)
  } else {
    const items = data.counts?.length
      ? data.counts
      : data.tags?.length
        ? data.tags
        : model.chips
    drawRowList(canvas, colors, items, CONTENT_Y + 6, CARD_BOTTOM - 70, false)
  }
  drawPanelFooter(
    canvas,
    colors,
    titleCase(normalizeInline(model.eyebrow || 'Kylrix')),
    model.kind === 'page' ? 'Open on Kylrix' : 'View on Kylrix',
  )
}

function drawVisualPanel(canvas: Canvas, model: OgCardModel, colors: RenderColors): void {
  const meta = panelMeta(model)
  drawPanelHeader(canvas, colors, meta.label, meta.badge)
  if (model.data?.unavailable) {
    drawUnavailablePanel(canvas, colors)
    return
  }
  switch (model.visual) {
    case 'form':
      drawFormPanel(canvas, model, colors)
      return
    case 'idea':
      drawIdeaPanel(canvas, model, colors)
      return
    case 'goal':
      drawGoalPanel(canvas, model, colors)
      return
    case 'event':
      drawEventPanel(canvas, model, colors)
      return
    case 'flow':
      drawFlowPanel(canvas, model, colors)
      return
    case 'code':
      drawCodePanel(canvas, model, colors)
      return
    case 'vault':
      drawVaultPanel(canvas, model, colors)
      return
    case 'profile':
      drawProfilePanel(canvas, model, colors)
      return
    case 'workspace':
      drawWorkspacePanel(canvas, model, colors)
      return
    case 'agent':
      drawAgentPanel(canvas, model, colors)
      return
    case 'coupon':
      drawCouponPanel(canvas, model, colors)
      return
    default:
      drawRowsPanel(canvas, model, colors)
  }
}

function renderCard(canvas: Canvas, model: OgCardModel): void {
  const accentA = parseHex(model.accent[0], [34, 211, 238])
  const accentB = parseHex(model.accent[1], [59, 130, 246])
  const bgRgb = parseHex('#161412')
  const surfaceRgb = parseHex('#000000')
  const whiteRgb: Rgb = [255, 255, 255]
  const bg = addColor(canvas, bgRgb)
  const grid = addColor(canvas, mixRgb(bgRgb, whiteRgb, 0.045))
  const surface = addColor(canvas, surfaceRgb)
  const border = addColor(canvas, mixRgb(bgRgb, whiteRgb, 0.12))
  const borderSoft = addColor(canvas, mixRgb(bgRgb, whiteRgb, 0.07))
  const white = addColor(canvas, whiteRgb)
  const accentPrimary = addColor(canvas, accentA)
  const accentSecondary = addColor(canvas, accentB)
  const rowFill = addColor(canvas, mixRgb(surfaceRgb, whiteRgb, 0.03))
  const accentRowFill = addColor(canvas, mixRgb(surfaceRgb, accentA, 0.12))
  const accentRowBorder = addColor(canvas, mixRgb(surfaceRgb, accentA, 0.62))
  const accentBadgeFill = addColor(canvas, mixRgb(surfaceRgb, accentA, 0.16))
  const accentBadgeBorder = addColor(canvas, mixRgb(surfaceRgb, accentA, 0.5))
  const accentSquareBorder = addColor(canvas, mixRgb(accentA, whiteRgb, 0.28))
  const green = addColor(canvas, parseHex('#22C55E'))
  const colors: RenderColors = {
    accentA,
    accentB,
    surfaceRgb,
    whiteRgb,
    bg,
    surface,
    border,
    borderSoft,
    white,
    accentPrimary,
    accentSecondary,
    rowFill,
    accentRowFill,
    accentRowBorder,
    accentBadgeFill,
    accentBadgeBorder,
    accentSquareBorder,
    green,
  }

  fillRect(canvas, 0, 0, WIDTH, HEIGHT, bg)
  for (let x = 60; x < WIDTH; x += 78) fillRect(canvas, x, 0, 1, HEIGHT, grid)
  for (let y = 40; y < HEIGHT; y += 78) fillRect(canvas, 0, y, WIDTH, 1, grid)

  // Brand row
  roundedRect(canvas, 56, 42, 38, 38, 11, accentPrimary, accentSquareBorder, 1)
  const kGlyph = measureText(FORM_OG_FONT_DISPLAY_22, 'K')
  drawText(canvas, FORM_OG_FONT_DISPLAY_22, 'K', 56 + (38 - kGlyph) / 2, 47, white)
  drawText(canvas, FORM_OG_FONT_DISPLAY_22, 'Kylrix', 106, 47, white)
  const topLabel = model.kind === 'page'
    ? 'PRODUCT · KYLRIX'
    : model.kind === 'brand'
      ? 'LOCAL-FIRST WORKSPACE'
      : 'SHARED ON KYLRIX'
  drawRightAligned(canvas, FORM_OG_FONT_BOLD_13, topLabel, 1144, 51, white, 1.4)

  // Left column
  const leftX = 56
  const leftWidth = 606
  const eyebrow = fitText(FORM_OG_FONT_BOLD_15, model.eyebrow || 'KYLRIX', leftWidth, 1.4)
  drawText(canvas, FORM_OG_FONT_BOLD_15, eyebrow, leftX, 132, accentPrimary, 1.4)

  const titleLines = wrapText(
    FORM_OG_FONT_DISPLAY_48,
    model.title || 'Kylrix',
    leftWidth,
    3,
  )
  let y = drawLines(canvas, FORM_OG_FONT_DISPLAY_48, titleLines, leftX, 164, 54, white)

  const descriptionLines = wrapText(
    FORM_OG_FONT_BODY_24,
    model.description || 'Open this link on Kylrix.',
    leftWidth,
    3,
  )
  y += 12
  y = drawLines(canvas, FORM_OG_FONT_BODY_24, descriptionLines, leftX, y, 33, white)

  // Chips anchored near the bottom of the left column
  const chipY = 486
  let chipX = leftX
  const chips = model.chips.filter(Boolean).slice(0, 4)
  for (const chip of chips) {
    const available = 1144 - chipX
    if (available < 72) break
    const width = drawChip(
      canvas,
      chip,
      chipX,
      chipY,
      Math.min(250, available),
      surface,
      border,
      white,
    )
    chipX += width + 10
  }

  // Footer
  drawText(canvas, FORM_OG_FONT_BOLD_15, fitText(FORM_OG_FONT_BOLD_15, footerCopy(model), 468), 56, 580, white)
  drawRightAligned(
    canvas,
    FORM_OG_FONT_BOLD_13,
    'OPEN SOURCE · AGPL-3.0',
    1144,
    582,
    white,
    1.2,
  )

  // Right preview card
  roundedRect(canvas, CARD_X, CARD_Y, CARD_W, CARD_H, 22, surface, border, 2)
  drawVisualPanel(canvas, model, colors)

  // Accent corner glow blocks (kept flat for fast edge rendering)
  fillRoundedRect(canvas, 1104, 72, 34, 6, 3, accentSecondary)
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256)
  for (let n = 0; n < 256; n += 1) {
    let c = n
    for (let k = 0; k < 8; k += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    }
    table[n] = c >>> 0
  }
  return table
})()

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff
  for (const byte of bytes) {
    crc = (CRC_TABLE[(crc ^ byte) & 0xff] ?? 0) ^ (crc >>> 8)
  }
  return (crc ^ 0xffffffff) >>> 0
}

function writeUint32(target: Uint8Array, offset: number, value: number): void {
  target[offset] = (value >>> 24) & 255
  target[offset + 1] = (value >>> 16) & 255
  target[offset + 2] = (value >>> 8) & 255
  target[offset + 3] = value & 255
}

function makeChunk(type: string, data: Uint8Array): Uint8Array {
  const chunk = new Uint8Array(12 + data.length)
  writeUint32(chunk, 0, data.length)
  for (let index = 0; index < 4; index += 1) {
    chunk[4 + index] = type.charCodeAt(index)
  }
  chunk.set(data, 8)
  const crc = crc32(chunk.subarray(4, 8 + data.length))
  writeUint32(chunk, 8 + data.length, crc)
  return chunk
}

function concatBytes(parts: Uint8Array[]): Uint8Array {
  let total = 0
  for (const part of parts) total += part.length
  const output = new Uint8Array(total)
  let offset = 0
  for (const part of parts) {
    output.set(part, offset)
    offset += part.length
  }
  return output
}

function adler32(bytes: Uint8Array): number {
  let a = 1
  let b = 0
  for (const byte of bytes) {
    a = (a + byte) % 65521
    b = (b + a) % 65521
  }
  return ((b << 16) | a) >>> 0
}

function storedZlib(bytes: Uint8Array): Uint8Array {
  const blocks: Uint8Array[] = []
  const header = new Uint8Array([0x78, 0x01])
  blocks.push(header)
  let offset = 0
  while (offset < bytes.length) {
    const size = Math.min(65535, bytes.length - offset)
    const final = offset + size >= bytes.length
    const block = new Uint8Array(5 + size)
    block[0] = final ? 1 : 0
    block[1] = size & 255
    block[2] = (size >>> 8) & 255
    block[3] = ~size & 255
    block[4] = (~size >>> 8) & 255
    block.set(bytes.subarray(offset, offset + size), 5)
    blocks.push(block)
    offset += size
  }
  const checksum = new Uint8Array(4)
  writeUint32(checksum, 0, adler32(bytes))
  blocks.push(checksum)
  return concatBytes(blocks)
}

async function deflateZlib(bytes: Uint8Array): Promise<Uint8Array> {
  if (typeof CompressionStream !== 'undefined') {
    try {
      const stream = new Blob([bytes as unknown as BlobPart])
        .stream()
        .pipeThrough(new CompressionStream('deflate'))
      const compressed = await new Response(stream).arrayBuffer()
      return new Uint8Array(compressed)
    } catch {
      // Fall back to stored deflate below if the runtime rejects CompressionStream.
    }
  }
  return storedZlib(bytes)
}

async function encodePng(canvas: Canvas): Promise<Uint8Array> {
  const palette = canvas.palette.length > 0 ? canvas.palette : [[0, 0, 0]]
  const paletteBytes = new Uint8Array(palette.length * 3)
  for (let index = 0; index < palette.length; index += 1) {
    const color = palette[index]
    paletteBytes[index * 3] = color[0]
    paletteBytes[index * 3 + 1] = color[1]
    paletteBytes[index * 3 + 2] = color[2]
  }
  const scanlines = new Uint8Array((WIDTH + 1) * HEIGHT)
  for (let y = 0; y < HEIGHT; y += 1) {
    scanlines[y * (WIDTH + 1)] = 0
    scanlines.set(
      canvas.pixels.subarray(y * WIDTH, (y + 1) * WIDTH),
      y * (WIDTH + 1) + 1,
    )
  }
  const idat = await deflateZlib(scanlines)
  const ihdr = new Uint8Array(13)
  writeUint32(ihdr, 0, WIDTH)
  writeUint32(ihdr, 4, HEIGHT)
  ihdr[8] = 8
  ihdr[9] = 3
  ihdr[10] = 0
  ihdr[11] = 0
  ihdr[12] = 0
  const signature = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])
  return concatBytes([
    signature,
    makeChunk('IHDR', ihdr),
    makeChunk('PLTE', paletteBytes),
    makeChunk('IDAT', idat),
    makeChunk('IEND', new Uint8Array(0)),
  ])
}

export async function renderOgCardPng(model: OgCardModel): Promise<Response> {
  const canvas = createCanvas()
  renderCard(canvas, model)
  const png = await encodePng(canvas)
  return new Response(png as unknown as BodyInit, {
    status: 200,
    headers: {
      'Content-Type': 'image/png',
      'Cache-Control': 'public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800',
    },
  })
}
