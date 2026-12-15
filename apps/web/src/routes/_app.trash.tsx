import { useEffect, useMemo, useState } from 'react'
import { createFileRoute, useRouter } from '@tanstack/react-router'
import { CalendarDays, FileText, Lightbulb, Lock, RotateCcw, Target, Trash2 } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { EmptyState, PageHeader } from '../components/shell/PageHeader'
import { SignInButton } from '../components/auth/SignInButton'
import { formatRelativeTime } from '../lib/format'
import {
  flushPendingTrashRestores,
  queueTrashRestore,
  settleTrashRestore,
} from '../lib/offline/trash-restore-queue'
import { deleteLocalEvent, listLocalEvents, restoreLocalEvent } from '../lib/offline/event-store'
import { deleteLocalForm, listLocalForms, restoreLocalForm } from '../lib/offline/form-store'
import { deleteLocalGoal, listLocalGoals, restoreLocalGoal } from '../lib/offline/goal-store'
import { deleteLocalIdea, listLocalIdeas, restoreLocalIdea } from '../lib/offline/idea-store'
import {
  deleteLocalVaultItem,
  listLocalVaultItems,
  saveLocalVaultItem,
} from '../lib/offline/vault-store'
import { subscribeLocalChanges } from '../lib/offline/store'
import { cancelPending } from '../lib/local-first/queue'
import { removeTrashCacheItem } from '../lib/local-first/trash-cache'
import type { TrashItem, TrashKind } from '../server/trash'
import { useOnlineTick } from '../lib/offline/online'
import { getCurrentSession } from '../server/session'
import { useLocalFirstCollection } from '../lib/local-first/collection'
import { useShellSession } from '../components/shell/ShellSessionProvider'
import { getShellState } from '../lib/local-first/shell-store'
import { listTrash, purgeTrashItem, restoreTrashItem } from '../server/trash'

type TrashView = TrashItem & { local?: boolean; pendingAction?: 'create' | 'update' }
type TrashCategory = 'all' | TrashKind

const KIND_LABELS: Record<TrashKind, string> = {
  idea: 'Idea',
  goal: 'Goal',
  event: 'Event',
  form: 'Form',
  vault: 'Vault item',
}

const CATEGORIES: { key: TrashCategory; label: string; icon: LucideIcon }[] = [
  { key: 'all', label: 'All', icon: Trash2 },
  { key: 'idea', label: 'Ideas', icon: Lightbulb },
  { key: 'goal', label: 'Goals', icon: Target },
  { key: 'event', label: 'Events', icon: CalendarDays },
  { key: 'form', label: 'Forms', icon: FileText },
  { key: 'vault', label: 'Vault', icon: Lock },
]

export const Route = createFileRoute('/_app/trash')({
  head: () => ({ meta: [{ title: 'Trash · Kylrix' }] }),
  loader: async () => {
    if (typeof window !== 'undefined') {
      const snapshot = getShellState()
      return {
        signedIn: Boolean(snapshot?.user),
        items: [] as TrashItem[],
        offline: false,
        fromServer: false,
      }
    }
    try {
      const [user, items] = await Promise.all([getCurrentSession(), listTrash()])
      return { signedIn: Boolean(user), items, offline: false, fromServer: true }
    } catch {
      return { signedIn: false, items: [] as TrashItem[], offline: true, fromServer: false }
    }
  },
  component: TrashPage,
})

async function listLocalTrash(): Promise<TrashView[]> {
  const [ideas, goals, events, forms, vault] = await Promise.all([
    listLocalIdeas(),
    listLocalGoals(),
    listLocalEvents(),
    listLocalForms(),
    listLocalVaultItems(),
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
  for (const item of vault) {
    if (item.pendingKind !== 'delete') continue
    rows.push({
      kind: 'vault',
      id: item.id,
      title: `Encrypted ${item.type || 'item'}`,
      deletedAt: item.updatedAt,
      local: true,
    })
  }
  return rows
}

async function restoreLocalTrash(kind: TrashItem['kind'], id: string): Promise<void> {
  if (kind === 'idea') await restoreLocalIdea(id)
  if (kind === 'goal') await restoreLocalGoal(id)
  if (kind === 'event') await restoreLocalEvent(id)
  if (kind === 'form') await restoreLocalForm(id)
  if (kind === 'vault') {
    const rows = await listLocalVaultItems()
    const row = rows.find((entry) => entry.id === id)
    if (!row || row.pendingKind !== 'delete') return
    await saveLocalVaultItem({ ...row, pendingKind: undefined })
  }
}

async function removeLocalTrash(kind: TrashItem['kind'], id: string): Promise<void> {
  if (kind === 'idea') await deleteLocalIdea(id)
  if (kind === 'goal') await deleteLocalGoal(id)
  if (kind === 'event') await deleteLocalEvent(id)
  if (kind === 'form') await deleteLocalForm(id)
  if (kind === 'vault') await deleteLocalVaultItem(id)
}

function TrashPage() {
  const loaderData = Route.useLoaderData()
  const shell = useShellSession()
  const signedIn = Boolean(shell.user)
  const { rows: remoteRows, setRows, offline, refresh } = useLocalFirstCollection<TrashItem>({
    cacheName: 'trash',
    initialRows: loaderData.items,
    initialFromServer: loaderData.fromServer,
    initialOffline: loaderData.offline,
    enabled: signedIn,
    fetchRemote: () => listTrash(),
  })
  const router = useRouter()
  const onlineTick = useOnlineTick()
  const [busyKey, setBusyKey] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [localItems, setLocalItems] = useState<TrashView[]>([])
  const [category, setCategory] = useState<TrashCategory>('all')

  useEffect(() => {
    let cancelled = false
    let timer: number | null = null
    const scheduledReload = () => {
      if (timer !== null) window.clearTimeout(timer)
      timer = window.setTimeout(() => {
        timer = null
        void listLocalTrash().then((rows) => {
          if (!cancelled) setLocalItems(rows)
        })
      }, 40)
    }
    scheduledReload()
    const unsubscribe = subscribeLocalChanges((change) => {
      if (
        change.store !== 'ideas' &&
        change.store !== 'goals' &&
        change.store !== 'events' &&
        change.store !== 'forms' &&
        change.store !== 'vault'
      ) {
        return
      }
      scheduledReload()
    })
    return () => {
      cancelled = true
      if (timer !== null) window.clearTimeout(timer)
      unsubscribe()
    }
  }, [onlineTick])

  useEffect(() => {
    if (!signedIn || offline) return
    const state = { cancelled: false }
    void flushPendingTrashRestores().then((restored) => {
      if (!state.cancelled && restored > 0) refresh(true)
    })
    return () => {
      state.cancelled = true
    }
  }, [signedIn, offline, refresh, onlineTick])

  const source = useMemo<TrashView[]>(() => {
    const merged = new Map<string, TrashView>()
    for (const item of remoteRows) merged.set(`${item.kind}-${item.id}`, item)
    for (const item of localItems) merged.set(`${item.kind}-${item.id}`, item)
    return Array.from(merged.values()).sort((a, b) => (a.deletedAt < b.deletedAt ? 1 : -1))
  }, [remoteRows, localItems])

  const counts = useMemo<Record<TrashCategory, number>>(() => {
    const result: Record<TrashCategory, number> = {
      all: source.length,
      idea: 0,
      goal: 0,
      event: 0,
      form: 0,
      vault: 0,
    }
    for (const item of source) result[item.kind] += 1
    return result
  }, [source])

  const visible = useMemo(
    () => (category === 'all' ? source : source.filter((item) => item.kind === category)),
    [source, category],
  )

  const refreshLocal = async () => {
    setLocalItems(await listLocalTrash())
  }

  const removeFromView = (item: TrashView) => {
    setRows(remoteRows.filter((row) => !(row.kind === item.kind && row.id === item.id)))
    setLocalItems((rows) => rows.filter((row) => !(row.kind === item.kind && row.id === item.id)))
  }

  const notifyKind = (kind: TrashKind) => {
    if (kind === 'vault') {
      window.dispatchEvent(new CustomEvent('kylrix:vault-changed'))
    }
  }

  const restore = async (item: TrashView) => {
    const key = `${item.kind}:${item.id}`
    if (busyKey) return
    setActionError(null)
    setBusyKey(key)
    try {
      const onlineReady = signedIn && !offline
      const unsyncedCreate = item.pendingAction === 'create'
      if (!unsyncedCreate) {
        if (onlineReady) {
          await restoreTrashItem({ data: { kind: item.kind, id: item.id } })
          await settleTrashRestore(item.kind, item.id)
        } else {
          await queueTrashRestore(item.kind, item.id)
        }
      }
      await cancelPending(item.kind, item.id)
      await restoreLocalTrash(item.kind, item.id)
      await removeTrashCacheItem(item.kind, item.id)
      removeFromView(item)
      await refreshLocal()
      refresh(true)
      notifyKind(item.kind)
      await router.invalidate()
    } catch (caught) {
      setActionError(caught instanceof Error ? caught.message : 'Could not restore this item')
    } finally {
      setBusyKey(null)
    }
  }

  const purge = async (item: TrashView) => {
    const key = `${item.kind}:${item.id}`
    const serverBacked = item.pendingAction !== 'create'
    const onlineReady = signedIn && !offline
    if (busyKey || (serverBacked && !onlineReady)) return
    setActionError(null)
    setBusyKey(key)
    try {
      if (serverBacked) {
        await purgeTrashItem({ data: { kind: item.kind, id: item.id } })
        await settleTrashRestore(item.kind, item.id)
      }
      await cancelPending(item.kind, item.id)
      await removeLocalTrash(item.kind, item.id)
      await removeTrashCacheItem(item.kind, item.id)
      removeFromView(item)
      await refreshLocal()
      refresh(true)
      notifyKind(item.kind)
      await router.invalidate()
    } catch (caught) {
      setActionError(caught instanceof Error ? caught.message : 'Could not delete this item')
    } finally {
      setBusyKey(null)
    }
  }

  const canPurge = (item: TrashView) =>
    item.pendingAction === 'create' || (signedIn && !offline)
  const canRestore = (item: TrashView) =>
    item.pendingAction === 'create' || Boolean(item.local) || signedIn

  const activeCategory = CATEGORIES.find((entry) => entry.key === category) ?? CATEGORIES[0]
  const ActiveCategoryIcon = activeCategory.icon

  return (
    <>
      <PageHeader
        title="Trash"
        description="Items you removed stay here until you restore or delete them for good."
      />

      <div
        className="mb-4 flex items-center gap-2 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        role="tablist"
        aria-label="Trash categories"
      >
        {CATEGORIES.map((entry) => {
          const Icon = entry.icon
          const isActive = category === entry.key
          const count = counts[entry.key]
          return (
            <button
              key={entry.key}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => setCategory(entry.key)}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors ${
                isActive
                  ? 'border-[var(--ob-primary)] bg-[var(--ob-chip)] text-[var(--ob-text-strong)]'
                  : 'border-[var(--ob-border)] bg-[var(--ob-surface)] text-[var(--ob-text-muted)] hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text-strong)]'
              }`}
            >
              <Icon size={13} />
              {entry.label}
              <span
                className={`min-w-5 rounded-full px-1.5 py-0.5 text-center text-[10px] font-bold ${
                  isActive
                    ? 'bg-[var(--ob-primary)] text-[var(--ob-on-primary)]'
                    : 'bg-[var(--ob-chip)] text-[var(--ob-text-subtle)]'
                }`}
              >
                {count}
              </span>
            </button>
          )
        })}
      </div>

      {actionError ? (
        <p className="mb-4 rounded-xl border border-[var(--ob-danger)]/30 bg-[var(--ob-danger)]/10 px-3 py-2 text-xs font-semibold text-[var(--ob-danger)]">
          {actionError}
        </p>
      ) : null}

      {source.length === 0 ? (
        <EmptyState
          icon={<Trash2 size={22} />}
          title={signedIn ? 'Trash is empty' : 'Nothing waiting in trash'}
          description={
            signedIn
              ? 'Nothing to restore. Items you delete will wait here.'
              : 'Items you delete will appear here.'
          }
          action={!signedIn ? <SignInButton /> : undefined}
        />
      ) : visible.length === 0 ? (
        <EmptyState
          icon={<ActiveCategoryIcon size={22} />}
          title={`No ${activeCategory.label.toLowerCase()} in trash`}
          description="Items of this type you delete will appear here."
        />
      ) : (
        <ul className="flex flex-col gap-2">
          {visible.map((item) => {
            const key = `${item.kind}:${item.id}`
            const busy = busyKey === key
            const categoryEntry = CATEGORIES.find((entry) => entry.key === item.kind)
            const Icon = categoryEntry?.icon ?? Trash2
            return (
              <li
                key={key}
                className="flex flex-col gap-3 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-4 py-3 sm:flex-row sm:items-center"
              >
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--ob-chip)] text-[var(--ob-text-subtle)]">
                    <Icon size={15} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-[var(--ob-text-strong)]">
                      {item.title}
                    </p>
                    <p className="text-[11px] text-[var(--ob-text-subtle)]">
                      {KIND_LABELS[item.kind]} · deleted {formatRelativeTime(item.deletedAt)}
                    </p>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1.5 self-end sm:self-auto">
                  <button
                    type="button"
                    disabled={busy || !canRestore(item)}
                    title={
                      canRestore(item) ? undefined : 'Sign in to restore this item'
                    }
                    onClick={() => void restore(item)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--ob-border)] px-3 py-1.5 text-xs font-medium text-[var(--ob-text-muted)] transition-colors hover:border-[var(--ob-primary)] hover:text-[var(--ob-text-strong)] disabled:opacity-50"
                  >
                    <RotateCcw size={12} />
                    Restore
                  </button>
                  <button
                    type="button"
                    disabled={busy || !canPurge(item)}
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
            )
          })}
        </ul>
      )}
    </>
  )
}
