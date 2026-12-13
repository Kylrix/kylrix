import { useRouter } from '@tanstack/react-router'

const EDGES = [
  { x1: 15, y1: 30, x2: 50, y2: 10, color: '#EC4899' },
  { x1: 50, y1: 10, x2: 85, y2: 30, color: '#10B981' },
  { x1: 85, y1: 30, x2: 85, y2: 70, color: '#EC4899' },
  { x1: 85, y1: 70, x2: 50, y2: 90, color: '#A855F7' },
  { x1: 50, y1: 90, x2: 15, y2: 70, color: '#EC4899' },
  { x1: 15, y1: 70, x2: 15, y2: 30, color: '#F59E0B' },
  { x1: 50, y1: 50, x2: 15, y2: 30, color: '#A855F7' },
  { x1: 50, y1: 50, x2: 85, y2: 30, color: '#F59E0B' },
  { x1: 50, y1: 50, x2: 50, y2: 90, color: '#10B981' },
] as const

const VERTICES = [
  [50, 10],
  [15, 30],
  [85, 30],
  [15, 70],
  [50, 90],
  [85, 70],
] as const

export function LogoMark({ size = 32 }: { size?: number }) {
  return (
    <svg
      viewBox="0 0 100 100"
      width={size}
      height={size}
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      style={{ filter: 'drop-shadow(0 2px 4px rgba(0,0,0,0.3))' }}
    >
      {EDGES.map((edge, index) => (
        <line
          key={index}
          x1={edge.x1}
          y1={edge.y1}
          x2={edge.x2}
          y2={edge.y2}
          stroke={edge.color}
          strokeWidth="3.5"
          strokeLinecap="round"
        />
      ))}
      {VERTICES.map(([cx, cy]) => (
        <circle
          key={`${cx}-${cy}`}
          cx={cx}
          cy={cy}
          r="4"
          fill="#6366F1"
          stroke="#000000"
          strokeWidth="1.5"
        />
      ))}
      <circle cx="50" cy="50" r="5.5" fill="#6366F1" stroke="#000000" strokeWidth="2" />
    </svg>
  )
}

export function Logo({
  size = 32,
  variant = 'full',
  to = '/',
  className = '',
}: {
  size?: number
  variant?: 'full' | 'icon'
  to?: string
  className?: string
}) {
  const router = useRouter()

  return (
    <a
      href={to}
      onClick={(event) => {
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) {
          return
        }
        event.preventDefault()
        void router.history.push(to)
      }}
      className={`inline-flex items-center gap-2.5 no-underline ${className}`}
      aria-label="Kylrix"
    >
      <LogoMark size={size} />
      {variant === 'full' && (
        <span
          className="hidden text-[var(--ob-text-strong)] sm:block"
          style={{
            fontWeight: 900,
            letterSpacing: '-0.04em',
            fontSize: `${Math.round(size * 0.66)}px`,
            lineHeight: 1,
          }}
        >
          KYLRIX
        </span>
      )}
    </a>
  )
}
