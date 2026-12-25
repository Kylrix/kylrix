const TILE_WIDTH = 440
const TILE_HEIGHT = 380
const STROKE_COLOR = '#8f8a84'

type MotifType =
  | 'bubble'
  | 'reply'
  | 'at'
  | 'hash'
  | 'lock'
  | 'link'
  | 'clip'
  | 'spark'
  | 'heart'
  | 'check'
  | 'bell'
  | 'pin'
  | 'search'
  | 'send'
  | 'code'
  | 'note'
  | 'calendar'
  | 'smile'
  | 'mic'
  | 'image'
  | 'folder'
  | 'star'
  | 'bolt'
  | 'mail'
  | 'dots'

type Motif = {
  x: number
  y: number
  rotate: number
  scale: number
  opacity: number
  type: MotifType
}

const MOTIF_TYPES: MotifType[] = [
  'bubble',
  'reply',
  'at',
  'hash',
  'lock',
  'link',
  'clip',
  'spark',
  'heart',
  'check',
  'bell',
  'pin',
  'search',
  'send',
  'code',
  'note',
  'calendar',
  'smile',
  'mic',
  'image',
  'folder',
  'star',
  'bolt',
  'mail',
  'dots',
  'bubble',
  'reply',
  'at',
  'heart',
  'spark',
]

function createRng(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0
    return seed / 0x100000000
  }
}

function line(x1: number, y1: number, x2: number, y2: number) {
  return `<line x1='${x1.toFixed(1)}' y1='${y1.toFixed(1)}' x2='${x2.toFixed(1)}' y2='${y2.toFixed(1)}'/>`
}

function path(d: string) {
  return `<path d='${d}'/>`
}

function rect(x: number, y: number, w: number, h: number, rx = 2) {
  return `<rect x='${x}' y='${y}' width='${w}' height='${h}' rx='${rx}'/>`
}

function circle(cx: number, cy: number, r: number) {
  return `<circle cx='${cx}' cy='${cy}' r='${r}'/>`
}

function motifBody(type: MotifType): string {
  switch (type) {
    case 'bubble':
      return `${path('M4 5 H20 V15 H12 L8 20 V15 H4 Z')}${line(7, 9, 17, 9)}${line(7, 12, 14, 12)}`
    case 'reply':
      return `${path('M9 7 L4 12 L9 17')}${path('M4 12 H14 C17 12 19 14 19 17')}`
    case 'at':
      return `${circle(12, 12, 4)}${path('M16 8 V13 C16 15 17 16 19 16 C21 16 22 14 22 12 C22 6 18 3 12 3 C6 3 2 7 2 12 C2 18 7 22 13 22')}`
    case 'hash':
      return `${line(9, 4, 7, 20)}${line(17, 4, 15, 20)}${line(4, 9, 20, 9)}${line(3, 15, 19, 15)}`
    case 'lock':
      return `${rect(5, 10, 14, 11, 2)}${path('M8 10 V7 C8 5 10 3 12 3 C14 3 16 5 16 7 V10')}${circle(12, 15, 1.2)}`
    case 'link':
      return `${path('M9 8 C6 8 4 10 4 13 C4 16 6 18 9 18 H11')}${path('M15 10 H17 C20 10 22 12 22 15 C22 18 20 20 17 20 H14')}${line(9, 14, 15, 14)}`
    case 'clip':
      return `${path('M8 11 L15 4 C17 2 20 4 18 6 L9 15 C7 17 4 15 6 13 L14 5 C16 3 19 5 17 7')}`
    case 'spark':
      return `${line(12, 2, 12, 22)}${line(2, 12, 22, 12)}${line(5, 5, 19, 19)}${line(19, 5, 5, 19)}`
    case 'heart':
      return `${path('M12 21 C12 21 4 16 4 10 C4 6 7 3 10 3 C11 3 12 4 12 5 C12 4 13 3 14 3 C17 3 20 6 20 10 C20 16 12 21 12 21 Z')}`
    case 'check':
      return `${path('M4 12 L9 17 L20 5')}`
    case 'bell':
      return `${path('M7 17 H17 C17 15 18 14 18 12 V10 C18 7 16 5 12 5 C8 5 6 7 6 10 V12 C6 14 7 15 7 17 Z')}${line(10, 17, 11, 20)}${line(14, 17, 13, 20)}`
    case 'pin':
      return `${path('M12 3 C8 3 5 6 5 10 C5 15 12 22 12 22 C12 22 19 15 19 10 C19 6 16 3 12 3 Z')}${circle(12, 10, 2.5)}`
    case 'search':
      return `${circle(10, 10, 6)}${line(15, 15, 21, 21)}`
    case 'send':
      return `${path('M3 12 L22 3 L15 22 L12 14 Z')}${line(12, 14, 8, 18)}`
    case 'code':
      return `${line(9, 5, 4, 12)}${line(4, 12, 9, 19)}${line(15, 5, 20, 12)}${line(20, 12, 15, 19)}`
    case 'note':
      return `${path('M6 3 H15 L19 7 V21 H6 Z')}${path('M15 3 V7 H19')}${line(9, 11, 16, 11)}${line(9, 14, 14, 14)}`
    case 'calendar':
      return `${rect(4, 5, 16, 16, 2)}${line(4, 10, 20, 10)}${line(8, 3, 8, 7)}${line(16, 3, 16, 7)}${line(8, 14, 11, 14)}${line(13, 14, 16, 14)}`
    case 'smile':
      return `${circle(12, 12, 9)}${line(8, 9, 9, 9)}${line(15, 9, 16, 9)}${path('M7 14 C9 17 15 17 17 14')}`
    case 'mic':
      return `${rect(9, 3, 6, 11, 3)}${path('M6 12 C6 16 8 18 12 18 C16 18 18 16 18 12')}${line(12, 18, 12, 21)}${line(9, 21, 15, 21)}`
    case 'image':
      return `${rect(3, 4, 18, 16, 2)}${circle(8, 9, 1.5)}${path('M4 17 L10 11 L14 15 L17 12 L21 16')}`
    case 'folder':
      return `${path('M3 6 H10 L12 8 H21 V19 H3 Z')}`
    case 'star':
      return `${path('M12 3 L14.5 9 L21 9.5 L16 13.5 L17.5 20 L12 16.5 L6.5 20 L8 13.5 L3 9.5 L9.5 9 Z')}`
    case 'bolt':
      return `${path('M13 2 L5 13 H11 L10 22 L19 10 H13 Z')}`
    case 'mail':
      return `${rect(3, 5, 18, 14, 2)}${line(3, 7, 12, 13)}${line(21, 7, 12, 13)}`
    case 'dots':
      return `${circle(6, 12, 1.4)}${circle(12, 12, 1.4)}${circle(18, 12, 1.4)}`
    default:
      return ''
  }
}

function buildMotifs(): Motif[] {
  const rng = createRng(0x4b79a17)
  const cols = 12
  const rows = 10
  const stepX = TILE_WIDTH / cols
  const stepY = TILE_HEIGHT / rows
  const motifs: Motif[] = []
  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < cols; col += 1) {
      const index = row * cols + col
      const offset = (row % 2) * stepX * 0.35
      motifs.push({
        type: MOTIF_TYPES[index % MOTIF_TYPES.length] ?? 'bubble',
        x: col * stepX + stepX / 2 + offset + (rng() - 0.5) * stepX * 0.25,
        y: row * stepY + stepY / 2 + (rng() - 0.5) * stepY * 0.25,
        rotate: (rng() - 0.5) * 24,
        scale: 0.36 + rng() * 0.24,
        opacity: 0.2 + rng() * 0.22,
      })
    }
  }
  return motifs
}

function buildTileSvg(): string {
  const motifs = buildMotifs()
  const body = motifs
    .map(
      (motif) =>
        `<g transform='translate(${motif.x.toFixed(1)} ${motif.y.toFixed(1)}) rotate(${motif.rotate.toFixed(1)} 12 12) scale(${motif.scale.toFixed(2)})' opacity='${motif.opacity.toFixed(2)}'>${motifBody(motif.type)}</g>`,
    )
    .join('')
  return `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 ${TILE_WIDTH} ${TILE_HEIGHT}'><g fill='none' stroke='${STROKE_COLOR}' stroke-width='1.35' stroke-linecap='round' stroke-linejoin='round'>${body}</g></svg>`
}

export const INBOX_BACKDROP_PATTERN = `url("data:image/svg+xml,${encodeURIComponent(buildTileSvg())}")`
export const INBOX_BACKDROP_SIZE = `${TILE_WIDTH}px ${TILE_HEIGHT}px`
