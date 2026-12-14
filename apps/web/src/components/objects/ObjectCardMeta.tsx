import type { ReactNode } from 'react'

const PRIORITY_COLORS: Record<string, string> = {
  urgent: '#EF4444',
  high: '#F59E0B',
  medium: '#6366F1',
  low: '#22C55E',
}

const TAG_PALETTE = [
  '#6366F1',
  '#8B5CF6',
  '#EC4899',
  '#F43F5E',
  '#F97316',
  '#F59E0B',
  '#22C55E',
  '#14B8A6',
  '#06B6D4',
  '#3B82F6',
]

export function priorityColor(priority: string | null | undefined): string {
  return PRIORITY_COLORS[(priority ?? 'medium').toLowerCase()] ?? '#6366F1'
}

export function colorForTag(name: string): string {
  const lower = name.toLowerCase()
  if (lower === 'urgent' || lower === 'high' || lower === 'medium' || lower === 'low') {
    return PRIORITY_COLORS[lower]
  }
  let hash = 0
  for (let i = 0; i < lower.length; i += 1) {
    hash = (hash * 31 + lower.charCodeAt(i)) >>> 0
  }
  return TAG_PALETTE[hash % TAG_PALETTE.length]
}

function MetaChip({ label, color }: { label: string; color: string }) {
  return (
    <span
      title={label}
      className="ob-depth-chip inline-flex max-w-[7.5rem] flex-shrink-0 items-center gap-1 truncate rounded-lg border px-2 py-0.5 font-mono text-[9px] font-black uppercase tracking-wider"
      style={{ color, backgroundColor: `${color}25`, borderColor: `${color}88` }}
    >
      {label}
    </span>
  )
}

export function ObjectCardMeta({
  tags = [],
  priority,
  maxTags = 3,
  dueLabel,
  extra,
}: {
  tags?: string[]
  priority?: string | null
  maxTags?: number
  dueLabel?: string | null
  extra?: ReactNode
}) {
  const visibleTags = tags.slice(0, maxTags)
  const priorityLabel = priority?.trim()
  if (visibleTags.length === 0 && !priorityLabel && !dueLabel && !extra) return null
  return (
    <div className="flex min-w-0 flex-1 items-center gap-1.5 overflow-hidden pt-2">
      <div className="flex min-w-0 flex-1 items-center gap-1.5 overflow-hidden">
        {visibleTags.map((tag) => (
          <MetaChip key={tag} label={tag} color={colorForTag(tag)} />
        ))}
        {priorityLabel ? (
          <MetaChip label={priorityLabel} color={priorityColor(priorityLabel)} />
        ) : null}
        {extra}
      </div>
      {dueLabel ? (
        <span className="flex-shrink-0 font-mono text-[9px] font-bold uppercase tracking-wider text-white">
          {dueLabel}
        </span>
      ) : null}
    </div>
  )
}
