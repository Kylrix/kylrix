import { useSyncExternalStore } from 'react'
import { listPending, pendingKey } from './queue'
import type { ObjectKind, PendingEntry } from './queue'
import { subscribeLocalChanges } from '../offline/store'

type SyncStatusListener = () => void

const listeners = new Set<SyncStatusListener>()
let pendingKeys: ReadonlySet<string> = new Set()
let started = false
let refreshTimer: number | null = null
let stopWatching: (() => void) | null = null

function hasSameKeys(next: Set<string>): boolean {
  if (next.size !== pendingKeys.size) return false
  for (const key of next) {
    if (!pendingKeys.has(key)) return false
  }
  return true
}

function publish(next: Set<string>): void {
  if (hasSameKeys(next)) return
  pendingKeys = next
  for (const listener of listeners) listener()
}

async function refreshPendingKeys(): Promise<void> {
  const rows = await listPending().catch(() => [])
  publish(new Set(rows.map((entry) => entry.key)))
}

function scheduleRefresh(): void {
  if (typeof window === 'undefined' || refreshTimer !== null) return
  refreshTimer = window.setTimeout(() => {
    refreshTimer = null
    void refreshPendingKeys()
  }, 0)
}

function startWatching(): void {
  /* v8 ignore start -- React only invokes subscribe in browser environments */
  if (typeof window === 'undefined') return
  /* v8 ignore stop */
  started = true

  const unsubscribeChanges = subscribeLocalChanges((change) => {
    if (change.store === 'pending') scheduleRefresh()
  })

  const onQueued = (event: Event) => {
    const entry = (event as CustomEvent<{ entry?: PendingEntry } | null>).detail?.entry
    if (!entry?.key) return
    if (pendingKeys.has(entry.key)) return
    const next = new Set(pendingKeys)
    next.add(entry.key)
    publish(next)
  }

  const onSynced = (event: Event) => {
    const detail = (event as CustomEvent<{ kind?: ObjectKind; id?: string } | null>).detail
    if (!detail?.kind || !detail.id) return
    const key = pendingKey(detail.kind, detail.id)
    if (!pendingKeys.has(key)) return
    const next = new Set(pendingKeys)
    next.delete(key)
    publish(next)
  }

  window.addEventListener('kylrix-local-queued', onQueued)
  window.addEventListener('kylrix-local-synced', onSynced)

  stopWatching = () => {
    unsubscribeChanges()
    window.removeEventListener('kylrix-local-queued', onQueued)
    window.removeEventListener('kylrix-local-synced', onSynced)
    if (refreshTimer !== null) {
      window.clearTimeout(refreshTimer)
      refreshTimer = null
    }
    started = false
    stopWatching = null
  }

  void refreshPendingKeys()
}

function subscribeSyncStatus(listener: SyncStatusListener): () => void {
  listeners.add(listener)
  if (!started) startWatching()
  return () => {
    listeners.delete(listener)
    if (listeners.size === 0) stopWatching?.()
  }
}

export function useSyncPending(
  kind: ObjectKind | null | undefined,
  id: string | null | undefined,
): boolean {
  const key = kind && id ? pendingKey(kind, id) : null
  return useSyncExternalStore(
    subscribeSyncStatus,
    () => (key ? pendingKeys.has(key) : false),
    () => false,
  )
}
