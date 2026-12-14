import { Check, Share2 } from 'lucide-react'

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
        color: isPublic || copied ? accentColor : 'rgba(255, 255, 255, 0.4)',
        backgroundColor: isPublic || copied ? `${accentColor}26` : 'transparent',
        borderColor: isPublic || copied ? `${accentColor}4D` : 'transparent',
      }}
    >
      {copied ? <Check size={14} /> : <Share2 size={14} />}
    </button>
  )
}
