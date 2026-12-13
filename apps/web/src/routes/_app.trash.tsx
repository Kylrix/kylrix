import { useEffect, useMemo, useState } from 'react'
import { createFileRoute, useRouter } from '@tanstack/react-router'
import { CloudOff, RotateCcw, Trash2 } from 'lucide-react'
import { EmptyState, PageHeader } from '../components/shell/PageHeader'
import { SignInButton } from '../components/auth/SignInButton'
import { formatRelativeTime } from '../lib/format'
import { readCache, writeCache } from '../lib/offline/store'
import {
  flushPendingTrashRestores,
  queueTrashRestore,
  settleTrashRestore,
} from '../lib/offline/trash-restore-queue'
import { deleteLocalEvent, listLocalEvents, restoreLocalEvent } from '../lib/offline/event-store'
import { deleteLocalForm, listLocalForms, restoreLocalForm } from '../lib/offline/form-store'
import { deleteLocalGoal, listLocalGoals, restoreLocalGoal } from '../lib/offline/goal-store'
import { deleteLocalIdea, listLocalIdeas, restoreLocalIdea } from '../lib/offline/idea-store'
import { useOnlineTick } from '../lib/offline/online'
import { getCurrentSession } from '../server/session'
import type { TrashItem } from '../server/trash'
import { listTrash, purgeTrashItem, restoreTrashItem } from '../server/trash'

type TrashView = TrashItem & { local?: boolean; pendingAction?: 'create' | 'update' }

const KIND_LABELS: Record<TrashItem['kind'], string> = {
  idea: 'Idea',
  goal: 'Goal',
  event: 'Event',
  form: 'Form',
  vault: 'Vault item',
}

export const Route = createFileRoute('/_app/trash')({
  head: () => ({ meta: [{ title: 'Trash · Kylrix' }] }),
  loader: async () => {
    try {
      const user = await getCurrentSession()
      const items = user ? await listTrash() : []
      return { signedIn: Boolean(user), items, offline: false }
    } catch {
      return { signedIn: false, items: [], offline: true }
    }
  },
  component: TrashPage,
})

async function listLocalTrash(): Promise<TrashView[]> {
  const [ideas, goals, events, forms] = await Promise.all([
    listLocalIdeas(),
    listLocalGoals(),
    listLocalEvents(),
    listLocalForms(),
  ])
  const rows: TrashView[] = []
  for (const idea of ideas) {
    if (!idea.pendingDelete) continue
    rows.push({
      kind: 'idea',
      id: idea.id,
      title: idea.title || 'Untitled idea',
      deletedAt: idea.updatedAt,
      local: true,
      pendingAction: idea.pendingAction,
    })
  }
  for (const goal of goals) {
    if (!goal.pendingDelete) continue
    rows.push({
      kind: 'goal',
      id: goal.id,
      title: goal.title || 'Untitled goal',
      deletedAt: goal.updatedAt,
      local: true,
      pendingAction: goal.pendingAction,
    })
  }
  for (const event of events) {
    if (!event.pendingDelete) continue
    rows.push({
      kind: 'event',
      id: event.id,
      title: event.title || 'Untitled event',
      deletedAt: event.updatedAt,
      local: true,
      pendingAction: event.pendingAction,
    })
  }
  for (const form of forms) {
    if (!form.pendingDelete) continue
    rows.push({
      kind: 'form',
      id: form.id,
      title: form.title || 'Untitled form',
      deletedAt: form.updatedAt,
      local: true,
      pendingAction: form.pendingAction,
    })
  }
  return rows
}

async function restoreLocalTrash(kind: TrashItem['kind'], id: string): Promise<void> {
  if (kind === 'idea') await restoreLocalIdea(id)
  if (kind === 'goal') await restoreLocalGoal(id)
  if (kind === 'event') await restoreLocalEvent(id)
  if (kind === 'form') await restoreLocalForm(id)
}

async function removeLocalTrash(kind: TrashItem['kind'], id: string): Promise<void> {
  if (kind === 'idea') await deleteLocalIdea(id)
  if (kind === 'goal') await deleteLocalGoal(id)
  if (kind === 'event') await deleteLocalEvent(id)
  if (kind === 'form') await deleteLocalForm(id)
}

function TrashPage() {
  const { signedIn, items, offline } = Route.useLoaderData()
  const router = useRouter()
  const onlineTick = useOnlineTick()
  const [busyId, setBusyId] = useState<string | null>(null)
  const [cachedItems, setCachedItems] = useState<TrashItem[]>([])
  const [localItems, setLocalItems] = useState<TrashView[]>([])

  useEffect(() => {
    if (signedIn && !offline) void writeCache('trash', items)
  }, [signedIn, offline, items])

  useEffect(() => {
    if (signedIn && !offline) return
    const state = { cancelled: false }
    void readCache<TrashItem>('trash').then((rows) => {
      if (!state.cancelled) setCachedItems(rows)
    })
    return () => {
      state.cancelled = true
    }
  }, [offline, signedIn])

  useEffect(() => {
    const state = { cancelled: false }
    void listLocalTrash().then((rows) => {
      if (!state.cancelled) setLocalItems(rows)
    })
    return () => {
      state.cancelled = true
    }
  }, [onlineTick])

  useEffect(() => {
    if (!signedIn || offline) return
    const state = { cancelled: false }
    void flushPendingTrashRestores().then((restored) => {
      if (!state.cancelled && restored > 0) void router.invalidate()
    })
    return () => {
      state.cancelled = true
    }
  }, [signedIn, offline, router, onlineTick])

  const source = useMemo<TrashView[]>(() => {
    const merged = new Map<string, TrashView>()
    const base = signedIn && !offline ? items : cachedItems
    for (const item of base) merged.set(`${item.kind}-${item.id}`, item)
    for (const item of localItems) merged.set(`${item.kind}-${item.id}`, item)
    return Array.from(merged.values()).sort((a, b) => (a.deletedAt < b.deletedAt ? 1 : -1))
  }, [signedIn, offline, items, cachedItems, localItems])

  const refreshLocal = async () => {
    setLocalItems(await listLocalTrash())
  }

  const restore = async (item: TrashView) => {
    if (busyId) return
    setBusyId(item.id)
    try {
      if (item.pendingAction !== 'create') {
        if (signedIn && !offline) {
          await restoreTrashItem({ data: { kind: item.kind, id: item.id } })
        } else {
          await queueTrashRestore(item.kind, item.id)
        }
      }
      await restoreLocalTrash(item.kind, item.id)
      await refreshLocal()
      await router.invalidate()
    } finally {
      setBusyId(null)
    }
  }

  const purge = async (item: TrashView) => {
    const serverBacked = item.pendingAction !== 'create'
    if (busyId || (serverBacked && (!signedIn || offline))) return
    setBusyId(item.id)
    try {
      if (serverBacked) {
        await purgeTrashItem({ data: { kind: item.kind, id: item.id } })
        await settleTrashRestore(item.kind, item.id)
      }
      await removeLocalTrash(item.kind, item.id)
      await refreshLocal()
      await router.invalidate()
    } finally {
      setBusyId(null)
    }
  }

  const canPurge = (item: TrashView) =>
    item.pendingAction === 'create' || (signedIn && !offline)
  const canRestore = (item: TrashView) => Boolean(item.local) || (signedIn && !offline)

  return (
    <>
      <PageHeader
        title="Trash"
        description="Items you removed stay here until you restore or delete them for good."
      />

      {offline && (
        <div className="mb-5 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-4 py-3 text-sm text-[var(--ob-text-muted)]">
          <CloudOff size={15} className="shrink-0 text-[var(--ob-text-subtle)]" />
          <span>
            You are offline. Showing deleted items saved on this device. You can restore them here;
            items that were already synced need a connection to delete for good.
          </span>
        </div>
      )}

      {source.length === 0 ? (
        <EmptyState
          icon={<Trash2 size={22} />}
          title={
            offline
              ? 'Trash not saved on this device'
              : signedIn
                ? 'Trash is empty'
                : 'Nothing waiting in trash on this device'
          }
          description={
            offline
              ? 'Open this page once while online so deleted items can show here next time.'
              : signedIn
                ? 'Nothing to restore. Items you delete will wait here.'
                : 'Items you delete while signed out wait here. Sign in to sync them with your account.'
          }
          action={!signedIn && !offline ? <SignInButton /> : undefined}
        />
      ) : (
        <ul className="flex flex-col gap-2">
          {source.map((item) => (
            <li
              key={`${item.kind}-${item.id}`}
              className="flex items-center gap-3 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-4 py-3"
            >
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--ob-chip)] text-[var(--ob-text-subtle)]">
                <Trash2 size={15} />
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-[var(--ob-text-strong)]">
                  {item.title}
                </p>
                <p className="text-[11px] text-[var(--ob-text-subtle)]">
                  {KIND_LABELS[item.kind]} · deleted {formatRelativeTime(item.deletedAt)}
                  {item.local ? ' · saved on this device' : ''}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  disabled={busyId === item.id || !canRestore(item)}
                  title={
                    canRestore(item) ? undefined : 'Sign in and reconnect to restore this item'
                  }
                  onClick={() => void restore(item)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--ob-border)] px-3 py-1.5 text-xs font-medium text-[var(--ob-text-muted)] transition-colors hover:border-[var(--ob-primary)] hover:text-[var(--ob-text-strong)] disabled:opacity-50"
                >
                  <RotateCcw size={12} />
                  Restore
                </button>
                <button
                  type="button"
                  disabled={busyId === item.id || !canPurge(item)}
                  title={
                    canPurge(item) ? undefined : 'Sign in and reconnect to delete this for good'
                  }
                  onClick={() => void purge(item)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--ob-border)] px-3 py-1.5 text-xs font-medium text-[var(--ob-text-muted)] transition-colors hover:border-[var(--ob-danger)]/40 hover:text-[var(--ob-danger)] disabled:opacity-50"
                >
                  <Trash2 size={12} />
                  Delete forever
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </>
  )
}
