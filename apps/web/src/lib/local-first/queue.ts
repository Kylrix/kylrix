import { createLocalStore } from '../offline/store'

export type ObjectKind =
  | 'goal'
  | 'idea'
  | 'event'
  | 'form'
  | 'flow'
  | 'vault'
  | 'totp'
  | 'agent'
  | 'feed'
  | 'inbox'
  | 'inbox_message'
  | 'inbox_channel'
  | 'inbox_thread'
  | 'inbox_thread_message'
  | 'inbox_draft'

export type PendingAction = 'upsert' | 'delete' | 'move' | 'restore'

export type PendingEntry = {
  key: string
  kind: ObjectKind
  id: string
  action: PendingAction
  revision: number
  attempts: number
  queuedAt: number
  nextAttemptAt?: number
  sourceWorkspaceId?: string | null
  targetWorkspaceId?: string | null
  expectedUpdatedAt?: string | null
}

export type QueueOptions = { typing?: boolean; expectedUpdatedAt?: string | null }

const pendingStore = createLocalStore<PendingEntry>('pending', (entry) => entry.key)

let revisionSequence = 0

export function makeRevision(): number {
  revisionSequence = (revisionSequence + 1) % 1000
  return Date.now() * 1000 + revisionSequence
}

export function pendingKey(kind: ObjectKind, id: string): string {
  return `${kind}:${id}`
}

export function pendingMoveKey(kind: ObjectKind, id: string): string {
  return `move:${kind}:${id}`
}

export async function listPending(): Promise<PendingEntry[]> {
  const rows = await pendingStore.list()
  return rows.sort((a, b) => a.queuedAt - b.queuedAt)
}

export async function getPending(kind: ObjectKind, id: string): Promise<PendingEntry | null> {
  const rows = await pendingStore.list()
  return rows.find((row) => row.key === pendingKey(kind, id)) ?? null
}

export async function getPendingMove(
  kind: ObjectKind,
  id: string,
): Promise<PendingEntry | null> {
  const rows = await pendingStore.list()
  return rows.find((row) => row.key === pendingMoveKey(kind, id)) ?? null
}

export async function enqueuePending(
  kind: ObjectKind,
  id: string,
  action: PendingAction,
  options: QueueOptions = {},
): Promise<PendingEntry> {
  const key = pendingKey(kind, id)
  const existing = await getPending(kind, id)
  const effectiveAction: PendingAction =
    action === 'upsert' && existing?.action === 'restore' ? 'restore' : action
  if (effectiveAction === 'delete' || effectiveAction === 'restore') {
    await pendingStore.remove(pendingMoveKey(kind, id))
  }
  const now = Date.now()
  const entry: PendingEntry = {
    key,
    kind,
    id,
    action: effectiveAction,
    revision: makeRevision(),
    attempts: existing?.action === effectiveAction ? existing.attempts : 0,
    queuedAt: existing?.queuedAt ?? now,
    nextAttemptAt: undefined,
    sourceWorkspaceId: existing?.sourceWorkspaceId,
    targetWorkspaceId: existing?.targetWorkspaceId,
  }
  if (effectiveAction === 'restore') {
    entry.expectedUpdatedAt =
      options.expectedUpdatedAt !== undefined
        ? options.expectedUpdatedAt
        : existing?.action === 'restore'
          ? (existing.expectedUpdatedAt ?? null)
          : null
  }
  await pendingStore.save(entry)
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent<{ entry: PendingEntry; typing: boolean }>('kylrix-local-queued', {
        detail: { entry, typing: options.typing === true },
      }),
    )
  }
  return entry
}

export async function enqueuePendingMove(
  kind: ObjectKind,
  id: string,
  options: { sourceWorkspaceId?: string | null; targetWorkspaceId?: string | null } = {},
): Promise<PendingEntry> {
  const key = pendingMoveKey(kind, id)
  const rows = await pendingStore.list()
  const existing = rows.find((row) => row.key === key) ?? null
  const now = Date.now()
  const entry: PendingEntry = {
    key,
    kind,
    id,
    action: 'move',
    revision: makeRevision(),
    attempts: existing?.action === 'move' ? existing.attempts : 0,
    queuedAt: existing?.queuedAt ?? now,
    nextAttemptAt: undefined,
    sourceWorkspaceId: options.sourceWorkspaceId ?? null,
    targetWorkspaceId: options.targetWorkspaceId ?? null,
  }
  await pendingStore.save(entry)
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent<{ entry: PendingEntry; typing: boolean }>('kylrix-local-queued', {
        detail: { entry, typing: false },
      }),
    )
  }
  return entry
}

export async function ackPending(key: string, revision: number): Promise<boolean> {
  const rows = await pendingStore.list()
  const current = rows.find((row) => row.key === key)
  if (!current || current.revision !== revision) return false
  await pendingStore.remove(key)
  return true
}

export async function updatePending(
  entry: PendingEntry,
  patch: Partial<PendingEntry>,
): Promise<void> {
  const rows = await pendingStore.list()
  const current = rows.find((row) => row.key === entry.key)
  if (!current || current.revision !== entry.revision) return
  await pendingStore.save({ ...current, ...patch })
}

export async function cancelPendingUpsert(kind: ObjectKind, id: string): Promise<void> {
  await pendingStore.remove(pendingKey(kind, id))
}

export async function cancelPendingMove(kind: ObjectKind, id: string): Promise<void> {
  await pendingStore.remove(pendingMoveKey(kind, id))
}

export async function cancelPending(kind: ObjectKind, id: string): Promise<void> {
  await pendingStore.remove(pendingKey(kind, id))
  await pendingStore.remove(pendingMoveKey(kind, id))
}

export async function clearPendingForId(kind: ObjectKind, id: string): Promise<void> {
  await cancelPending(kind, id)
}
