import { useMemo } from 'react'
import type { CSSProperties } from 'react'

const IDENTICON_COLORS = [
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
  '#E11D48',
  '#10B981',
]

export function Identicon({
  seed,
  size = 32,
  borderRadius = '50%',
  className,
  style,
}: {
  seed?: string | null
  size?: number
  borderRadius?: string | number
  className?: string
  style?: CSSProperties
}) {
  const { cells, primary, secondary } = useMemo(() => {
    const value = seed || 'kylrix'
    let h1 = 0xdeadbeef
    let h2 = 0x41c6ce57
    for (let i = 0; i < value.length; i += 1) {
      const ch = value.charCodeAt(i)
      h1 = Math.imul(h1 ^ ch, 2654435761)
      h2 = Math.imul(h2 ^ ch, 1597334677)
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909)
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909)
    const bytes = new Uint8Array(16)
    const view = new DataView(bytes.buffer)
    view.setUint32(0, h1 >>> 0)
    view.setUint32(4, h2 >>> 0)
    view.setUint32(8, Math.imul(h1 ^ h2, 2654435761) >>> 0)
    view.setUint32(12, Math.imul(h2 ^ h1, 1597334677) >>> 0)

    const primaryColor = IDENTICON_COLORS[bytes[0] % IDENTICON_COLORS.length]
    const secondaryColor = IDENTICON_COLORS[(bytes[1] + 3) % IDENTICON_COLORS.length]
    const cellSize = Math.max(1, Math.round(size * 0.145))
    const gap = Math.max(1, Math.round(size * 0.035))
    const total = 5 * cellSize + 4 * gap
    const offset = Math.round((size - total) / 2)

    const grid: Array<{ x: number; y: number; color: string; filled: boolean }> = []
    for (let row = 0; row < 5; row += 1) {
      for (let col = 0; col < 5; col += 1) {
        const sourceCol = col < 3 ? col : 4 - col
        const bitIndex = row * 3 + sourceCol
        const byteIndex = Math.floor(bitIndex / 8) + 1
        const byteValue = bytes[byteIndex] || 0
        const bit = (byteValue >> (bitIndex % 8)) & 1
        const center = row === 2 && col === 2
        const filled = bit === 1 || center
        const secondaryCell = ((bytes[2] >> (row % 8)) & 1) === 1 && (col === 1 || col === 3)
        grid.push({
          x: offset + col * (cellSize + gap),
          y: offset + row * (cellSize + gap),
          color: filled ? (secondaryCell ? secondaryColor : primaryColor) : 'rgba(255,255,255,0.04)',
          filled,
        })
      }
    }
    return { cells: grid, primary: primaryColor, secondary: secondaryColor }
  }, [seed, size])

  const cellSize = Math.max(1, Math.round(size * 0.145))
  const radius = Math.max(1, Math.round(cellSize * 0.22))

  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
      role="img"
      aria-label="Identicon"
      data-primary={primary}
      data-secondary={secondary}
      className={className}
      style={{
        display: 'block',
        flexShrink: 0,
        borderRadius,
        border: '1px solid rgba(255,255,255,0.08)',
        background: '#0E0D0C',
        ...style,
      }}
    >
      <rect width={size} height={size} fill="#0E0D0C" />
      {cells.map((cell, index) => (
        <rect
          key={index}
          x={cell.x}
          y={cell.y}
          width={cellSize}
          height={cellSize}
          rx={radius}
          ry={radius}
          fill={cell.color}
          opacity={cell.filled ? 1 : 0.35}
        />
      ))}
    </svg>
  )
}
