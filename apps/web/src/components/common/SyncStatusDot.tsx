import type { ObjectKind } from '../../lib/local-first/queue'
import { useSyncPending } from '../../lib/local-first/sync-status'

type SyncStatusTarget = {
  kind?: ObjectKind | null
  id?: string | null
  pending?: boolean | null
  className?: string
}

function useResolvedPending({ kind, id, pending }: SyncStatusTarget): boolean {
  const queued = useSyncPending(kind, id)
  return typeof pending === 'boolean' ? pending : queued
}

export function SyncStatusDot({
  kind,
  id,
  pending: pendingOverride,
  className = '',
}: SyncStatusTarget) {
  const pending = useResolvedPending({ kind, id, pending: pendingOverride })
  return (
    <span
      role="status"
      aria-label={pending ? 'Syncing changes...' : 'Synced to cloud'}
      title={pending ? 'Syncing changes...' : 'Synced to cloud'}
      className={`block h-2 min-h-2 w-2 min-w-2 flex-none shrink-0 rounded-full ${
        pending
          ? 'animate-pulse bg-amber-500 shadow-[0_0_8px_rgba(245,158,11,0.6)]'
          : 'bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.6)]'
      } ${className}`}
    />
  )
}

export function SyncStatusLabel({
  kind,
  id,
  pending: pendingOverride,
  className = '',
}: SyncStatusTarget) {
  const pending = useResolvedPending({ kind, id, pending: pendingOverride })
  return (
    <span
      className={`text-[10px] font-semibold text-[var(--ob-text-subtle)] ${className}`}
    >
      {pending ? 'Syncing changes...' : 'Synced to cloud'}
    </span>
  )
}

export function SyncStatusDetail(props: SyncStatusTarget) {
  return (
    <span className="flex items-center gap-1.5">
      <SyncStatusDot {...props} />
      <SyncStatusLabel {...props} />
    </span>
  )
}
