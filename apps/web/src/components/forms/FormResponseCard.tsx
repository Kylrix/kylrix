import { ChevronRight } from 'lucide-react'
import { formatDateLabel } from '../../lib/format'
import type { FormResponse } from '../../server/forms'

export function FormResponseCard({
  response,
  index,
  total,
  fieldCount,
  onOpen,
  variant = 'sidebar',
}: {
  response: FormResponse
  index: number
  total: number
  fieldCount: number
  onOpen: () => void
  variant?: 'sidebar' | 'page'
}) {
  const entries = Object.values(response.answers)
  const answered = entries.filter((value) => Boolean(value && value.trim())).length
  const totalFields = fieldCount > 0 ? fieldCount : entries.length
  const number = Math.max(total - index, 1)

  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={`Open response ${number}`}
      className={`group flex w-full cursor-pointer items-center justify-between gap-3 text-left transition-colors hover:border-[var(--ob-border-strong)] ${
        variant === 'page'
          ? 'ob-depth-card rounded-[26px] border border-[var(--ob-border)] bg-[var(--ob-surface)] p-5'
          : 'rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] p-4'
      }`}
    >
      <div className="flex min-w-0 items-center gap-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#6366F1]/35 bg-[#6366F1]/15 font-mono text-[11px] font-bold text-white">
          {number}
        </span>
        <div className="flex min-w-0 flex-col gap-1">
          <span className="truncate text-sm font-bold text-white">Response {number}</span>
          <span className="font-mono text-[10px] font-bold tracking-wider text-white uppercase">
            {formatDateLabel(response.createdAt)}
          </span>
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <span className="ob-depth-chip inline-flex shrink-0 items-center rounded-lg border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-2 py-0.5 font-mono text-[9px] font-bold tracking-wider whitespace-nowrap text-white uppercase">
          {answered}/{totalFields} answered
        </span>
        <ChevronRight
          size={15}
          className="text-white transition-transform group-hover:translate-x-0.5"
        />
      </div>
    </button>
  )
}
