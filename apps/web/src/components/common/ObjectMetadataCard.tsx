import { useState } from 'react'
import { Check, Copy } from 'lucide-react'

function formatTimestamp(value: string | null | undefined): string {
  if (!value) return '—'
  const date = new Date(value)
  if (!Number.isFinite(date.getTime())) return '—'
  return new Intl.DateTimeFormat(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(date)
}

function CopyableValue({
  label,
  value,
  emptyLabel,
}: {
  label: string
  value: string | null
  emptyLabel: string
}) {
  const [copied, setCopied] = useState(false)

  const copy = async () => {
    if (!value) return
    try {
      await navigator.clipboard.writeText(value)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1500)
    } catch {
      setCopied(false)
    }
  }

  return (
    <div className="min-w-0">
      <dt className="text-[10px] font-mono font-bold tracking-widest text-white uppercase">
        {label}
      </dt>
      <dd className="mt-1 flex min-w-0 items-center gap-1.5">
        {value ? (
          <>
            <code
              title={value}
              className="min-w-0 flex-1 truncate rounded-lg border border-[var(--ob-border)] bg-[var(--ob-surface)] px-2 py-1 font-mono text-[11px] text-white"
            >
              {value}
            </code>
            <button
              type="button"
              onClick={() => void copy()}
              aria-label={copied ? `${label} copied` : `Copy ${label}`}
              title={copied ? 'Copied' : `Copy ${label}`}
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[var(--ob-border)] bg-[var(--ob-surface)] text-white transition-colors hover:border-[var(--ob-border-strong)] hover:text-white"
            >
              {copied ? <Check size={13} className="text-white" /> : <Copy size={13} />}
            </button>
          </>
        ) : (
          <span className="truncate text-xs text-white">{emptyLabel}</span>
        )}
      </dd>
    </div>
  )
}

export function ObjectMetadataCard({
  id,
  workspaceId,
  workspaceIds,
  createdAt,
  updatedAt,
  className = '',
}: {
  id: string
  workspaceId?: string | null
  workspaceIds?: string[] | null
  createdAt?: string | null
  updatedAt?: string | null
  className?: string
}) {
  const resolvedWorkspaceId =
    workspaceId || workspaceIds?.find((candidate) => Boolean(candidate)) || null

  return (
    <div
      className={`rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] p-4 ${className}`}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <CopyableValue label="Object ID" value={id || null} emptyLabel="—" />
        <CopyableValue
          label="Workspace ID"
          value={resolvedWorkspaceId}
          emptyLabel="Personal workspace"
        />
      </div>
      <dl className="mt-3 grid grid-cols-2 gap-3 border-t border-[var(--ob-border)] pt-3">
        <div className="min-w-0">
          <dt className="text-[10px] font-mono font-bold tracking-widest text-white uppercase">
            Created at
          </dt>
          <dd className="mt-1 truncate text-xs text-white">{formatTimestamp(createdAt)}</dd>
        </div>
        <div className="min-w-0">
          <dt className="text-[10px] font-mono font-bold tracking-widest text-white uppercase">
            Updated at
          </dt>
          <dd className="mt-1 truncate text-xs text-white">{formatTimestamp(updatedAt)}</dd>
        </div>
      </dl>
    </div>
  )
}
