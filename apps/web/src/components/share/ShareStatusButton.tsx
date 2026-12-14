import { Check, Share2 } from 'lucide-react'

const ACCENT_TOKENS: Record<string, string> = {
  '#6366F1': 'var(--ob-tone-indigo)',
  '#10B981': 'var(--ob-tone-emerald)',
  '#22C55E': 'var(--ob-tone-green)',
  '#F59E0B': 'var(--ob-tone-amber)',
  '#A855F7': 'var(--ob-tone-purple)',
  '#EC4899': 'var(--ob-tone-pink)',
  '#F472B6': 'var(--ob-tone-pink-soft)',
  '#EF4444': 'var(--ob-tone-red)',
  '#3B82F6': 'var(--ob-tone-blue)',
  '#38BDF8': 'var(--ob-tone-sky)',
}

export function ShareStatusButton({
  isPublic,
  accentColor = '#6366F1',
  busy = false,
  copied = false,
  onClick,
  label,
}: {
  isPublic: boolean
  accentColor?: string
  busy?: boolean
  copied?: boolean
  onClick: () => void | Promise<void>
  label: string
}) {
  const tip = busy ? 'Confirming share…' : copied ? 'Link copied' : isPublic ? 'Stop sharing' : 'Share publicly'
  const accent = ACCENT_TOKENS[accentColor] ?? accentColor
  return (
    <button
      type="button"
      onClick={(event) => {
        event.preventDefault()
        event.stopPropagation()
        void onClick()
      }}
      disabled={busy}
      title={tip}
      aria-label={label}
      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border text-[14px] transition-all duration-300 hover:scale-110 disabled:opacity-50"
      style={{
        color: isPublic || copied ? accent : 'rgba(var(--ob-ink-rgb), 0.45)',
        backgroundColor:
          isPublic || copied ? `color-mix(in srgb, ${accent} 15%, transparent)` : 'transparent',
        borderColor:
          isPublic || copied ? `color-mix(in srgb, ${accent} 30%, transparent)` : 'transparent',
      }}
    >
      {copied ? <Check size={14} /> : <Share2 size={14} />}
    </button>
  )
}
