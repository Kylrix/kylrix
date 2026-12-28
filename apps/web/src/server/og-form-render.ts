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
} from './og-form-fonts'
import type { FormOgFont, FormOgGlyph } from './og-form-fonts'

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

function renderCard(canvas: Canvas, model: OgCardModel): void {
  const data: OgVisualData = model.data ?? {}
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

  fillRect(canvas, 0, 0, WIDTH, HEIGHT, bg)
  for (let x = 60; x < WIDTH; x += 78) fillRect(canvas, x, 0, 1, HEIGHT, grid)
  for (let y = 40; y < HEIGHT; y += 78) fillRect(canvas, 0, y, WIDTH, 1, grid)

  // Brand row
  roundedRect(canvas, 56, 42, 38, 38, 11, accentPrimary, accentSquareBorder, 1)
  const kGlyph = measureText(FORM_OG_FONT_DISPLAY_22, 'K')
  drawText(canvas, FORM_OG_FONT_DISPLAY_22, 'K', 56 + (38 - kGlyph) / 2, 47, white)
  drawText(canvas, FORM_OG_FONT_DISPLAY_22, 'Kylrix', 106, 47, white)
  const topLabel = fitText(FORM_OG_FONT_BOLD_13, 'SHARED ON KYLRIX', 210, 1)
  drawRightAligned(canvas, FORM_OG_FONT_BOLD_13, topLabel, 1144, 51, white, 1.4)

  // Left column
  const leftX = 56
  const leftWidth = 606
  const eyebrow = fitText(FORM_OG_FONT_BOLD_15, model.eyebrow || 'FORM', leftWidth, 1.4)
  drawText(canvas, FORM_OG_FONT_BOLD_15, eyebrow, leftX, 132, accentPrimary, 1.4)

  const titleLines = wrapText(FORM_OG_FONT_DISPLAY_48, model.title || 'Untitled form', leftWidth, 3)
  let y = drawLines(canvas, FORM_OG_FONT_DISPLAY_48, titleLines, leftX, 164, 54, white)

  const descriptionLines = wrapText(
    FORM_OG_FONT_BODY_24,
    model.description || 'Open this form to respond on Kylrix.',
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
  const isPoll = Boolean(data.isPoll)
  const footerText = isPoll
    ? 'kylrix.tech · Live polls that feel effortless'
    : 'kylrix.tech · Forms that feel effortless'
  drawText(canvas, FORM_OG_FONT_BOLD_15, footerText, 56, 580, white)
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
  const cardX = 696
  const cardY = 104
  const cardW = 448
  const cardH = 460
  roundedRect(canvas, cardX, cardY, cardW, cardH, 22, surface, border, 2)
  const innerX = cardX + 26
  const innerW = cardW - 52
  const innerRight = innerX + innerW
  const isClosed = Boolean(data.isClosed)

  const sectionLabel = isPoll
    ? isClosed
      ? 'POLL · CLOSED'
      : 'POLL · LIVE'
    : 'FORM FIELDS'
  drawText(canvas, FORM_OG_FONT_BOLD_15, sectionLabel, innerX, cardY + 24, accentPrimary, 1.3)
  const badgeText = isPoll
    ? isClosed
      ? 'CLOSED'
      : data.pollPublicVotes
        ? 'PUBLIC'
        : 'VOTE'
    : isClosed
      ? 'CLOSED'
      : 'OPEN'
  const badgeTextWidth = measureText(FORM_OG_FONT_BOLD_13, badgeText, 1.1)
  const badgeW = Math.ceil(badgeTextWidth) + 22
  const badgeX = innerRight - badgeW
  const badgeY = cardY + 20
  roundedRect(canvas, badgeX, badgeY, badgeW, 26, 9, accentBadgeFill, accentBadgeBorder, 1)
  drawText(canvas, FORM_OG_FONT_BOLD_13, badgeText, badgeX + 11, badgeY + 5, white, 1.1)

  if (isPoll) {
    const question = data.pollQuestion || model.title || 'Poll question'
    const questionLines = wrapText(FORM_OG_FONT_DISPLAY_28, question, innerW, 2)
    let qy = drawLines(canvas, FORM_OG_FONT_DISPLAY_28, questionLines, innerX, cardY + 62, 34, white)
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
    const maxOptionBottom = cardY + cardH - 28
    options.forEach((option, index) => {
      const rowY = qy + index * (rowH + gap)
      if (rowY + rowH > maxOptionBottom) return
      const votes = option.votes ?? 0
      const percent = Math.max(0, Math.min(100, option.percent ?? 0))
      const leading = publicVotes && maxVotes > 0 && votes === maxVotes
      roundedRect(
        canvas,
        innerX,
        rowY,
        innerW,
        rowH,
        12,
        publicVotes ? surface : rowFill,
        leading ? accentRowBorder : borderSoft,
        1,
      )
      if (publicVotes && percent > 0) {
        const barW = Math.max(18, Math.round(((innerW - 4) * percent) / 100))
        roundedRect(canvas, innerX + 2, rowY + 2, barW, rowH - 4, 10, accentRowFill)
      }
      fillCircle(
        canvas,
        innerX + 22,
        rowY + rowH / 2,
        7,
        leading ? accentPrimary : addColor(canvas, mixRgb(surfaceRgb, whiteRgb, 0.16)),
      )
      if (leading) fillCircle(canvas, innerX + 22, rowY + rowH / 2, 3, surface)
      const rightArea = publicVotes ? 78 : 0
      const labelWidth = innerW - 48 - rightArea - 12
      const label = fitText(FORM_OG_FONT_BODY_20, option.label || 'Option', labelWidth)
      drawText(canvas, FORM_OG_FONT_BODY_20, label, innerX + 40, rowY + 12, white)
      if (publicVotes) {
        const rightLabel = `${votes} · ${percent}%`
        drawRightAligned(canvas, FORM_OG_FONT_BOLD_15, rightLabel, innerRight - 14, rowY + 16, white)
      }
    })
    const voteLabel = publicVotes
      ? `${totalVotes} ${totalVotes === 1 ? 'vote' : 'votes'}`
      : 'Votes are private'
    const footerY = cardY + cardH - 51
    fillRect(canvas, innerX, footerY - 12, innerW, 1, borderSoft)
    drawText(canvas, FORM_OG_FONT_BOLD_15, voteLabel, innerX, footerY, white)
    drawRightAligned(
      canvas,
      FORM_OG_FONT_BOLD_13,
      isClosed ? 'CLOSED' : 'LIVE',
      innerRight,
      footerY + 2,
      accentPrimary,
      1.1,
    )
  } else {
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
    let rowY = cardY + 66
    for (const field of fields) {
      if (rowY + rowH > cardY + cardH - 66) break
      roundedRect(canvas, innerX, rowY, innerW, rowH, 14, rowFill, borderSoft, 1)
      fillRect(canvas, innerX + 16, rowY + 18, 4, rowH - 36, accentPrimary)
      const typeLabel = `${fieldTypeLabel(field.type)}${field.required ? ' *' : ''}`
      const typeWidth = Math.ceil(measureText(FORM_OG_FONT_BOLD_13, typeLabel, 0.8))
      const label = fitText(FORM_OG_FONT_BODY_20, field.label || 'Untitled field', innerW - 48 - typeWidth - 16)
      drawText(canvas, FORM_OG_FONT_BODY_20, label, innerX + 30, rowY + 20, white)
      drawRightAligned(
        canvas,
        FORM_OG_FONT_BOLD_13,
        typeLabel,
        innerRight - 14,
        rowY + 25,
        accentPrimary,
        0.8,
      )
      rowY += rowH + rowGap
    }
    const responseCount = data.responseCount ?? 0
    const responses = responseCount
      ? `${responseCount} ${responseCount === 1 ? 'response' : 'responses'}`
      : 'No responses yet'
    const footerY = cardY + cardH - 51
    fillRect(canvas, innerX, footerY - 12, innerW, 1, borderSoft)
    drawText(canvas, FORM_OG_FONT_BOLD_15, responses, innerX, footerY, white)
    drawRightAligned(
      canvas,
      FORM_OG_FONT_BOLD_13,
      isClosed ? 'CLOSED' : 'ACCEPTING RESPONSES',
      innerRight,
      footerY + 2,
      accentPrimary,
      1.1,
    )
  }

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

export async function renderFormOgCard(model: OgCardModel): Promise<Response> {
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
