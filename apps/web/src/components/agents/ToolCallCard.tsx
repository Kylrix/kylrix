import { useState } from 'react'
import { CheckCircle2, ChevronDown, CircleAlert, Wrench } from 'lucide-react'
import type { AgentToolCall } from '../../server/agent-tool-types'

function humanizeToolName(name: string): string {
  return name
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^\w/, (char) => char.toUpperCase())
}

function argSummary(args: Record<string, unknown>): string {
  for (const value of Object.values(args)) {
    if (typeof value === 'string' && value.trim()) {
      const text = value.trim().replace(/\s+/g, ' ')
      return text.length > 54 ? `${text.slice(0, 54)}…` : text
    }
  }
  const keys = Object.keys(args)
  return keys.length > 0 ? keys.slice(0, 2).join(', ') : ''
}

function formatDuration(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return ''
  if (ms < 1000) return `${Math.round(ms)}ms`
  return `${(ms / 1000).toFixed(1)}s`
}

function ToolCallCard({
  call,
  variant = 'dark',
}: {
  call: AgentToolCall
  variant?: 'dark' | 'page'
}) {
  const [open, setOpen] = useState(false)
  const failed = call.status === 'error'
  const summary = argSummary(call.arguments)
  const duration = formatDuration(call.durationMs)
  const dark = variant === 'dark'
  const shell = dark
    ? 'border-white/10 bg-black/20 text-white/80'
    : 'border-[var(--ob-border)] bg-[var(--ob-surface)] text-[var(--ob-text)]'
  const muted = dark ? 'text-white/45' : 'text-[var(--ob-text-subtle)]'
  const detailBox = dark
    ? 'border-white/10 bg-black/30 text-white/70'
    : 'border-[var(--ob-border)] bg-[var(--ob-chip)] text-[var(--ob-text-muted)]'

  return (
    <div className={`rounded-xl border ${shell}`}>
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        className="flex w-full items-center gap-2.5 px-3 py-2 text-left"
      >
        <span
          className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-lg ${
            failed
              ? 'bg-red-500/15 text-red-400'
              : dark
                ? 'bg-[var(--ob-tone-indigo)]/20 text-[var(--ob-tone-indigo)]'
                : 'bg-[var(--ob-primary-soft)] text-[var(--ob-primary)]'
          }`}
        >
          {failed ? <CircleAlert size={13} /> : <Wrench size={12} />}
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1.5">
            <span className="truncate text-xs font-semibold">{humanizeToolName(call.name)}</span>
            {!failed && (
              <CheckCircle2 size={12} className="shrink-0 text-emerald-500" />
            )}
          </span>
          {summary && (
            <span className={`block truncate text-[11px] ${muted}`}>{summary}</span>
          )}
        </span>
        <span className="flex shrink-0 items-center gap-2">
          {duration && <span className={`text-[10px] ${muted}`}>{duration}</span>}
          <ChevronDown
            size={13}
            className={`${muted} transition-transform ${open ? 'rotate-180' : ''}`}
          />
        </span>
      </button>
      {open && (
        <div className={`space-y-2 border-t px-3 py-2 ${dark ? 'border-white/10' : 'border-[var(--ob-border)]'}`}>
          {Object.keys(call.arguments).length > 0 && (
            <div>
              <p className={`mb-1 text-[10px] font-semibold uppercase tracking-wide ${muted}`}>
                Arguments
              </p>
              <pre className={`overflow-x-auto whitespace-pre-wrap break-words rounded-lg border p-2 text-[11px] ${detailBox}`}>
                {JSON.stringify(call.arguments, null, 2)}
              </pre>
            </div>
          )}
          <div>
            <p className={`mb-1 text-[10px] font-semibold uppercase tracking-wide ${muted}`}>
              {failed ? 'Error' : 'Result'}
            </p>
            <pre
              className={`overflow-x-auto whitespace-pre-wrap break-words rounded-lg border p-2 text-[11px] ${
                failed ? 'border-red-500/20 bg-red-500/5 text-red-400' : detailBox
              }`}
            >
              {failed ? call.error || 'Tool failed' : call.resultPreview || 'Done'}
            </pre>
          </div>
        </div>
      )}
    </div>
  )
}

export function ToolCallList({
  calls,
  variant = 'dark',
  compact = false,
}: {
  calls: AgentToolCall[]
  variant?: 'dark' | 'page'
  compact?: boolean
}) {
  if (calls.length === 0) return null
  return (
    <div className={`flex flex-col ${compact ? 'gap-1' : 'gap-1.5'}`}>
      {calls.map((call) => (
        <ToolCallCard key={call.id} call={call} variant={variant} />
      ))}
    </div>
  )
}
