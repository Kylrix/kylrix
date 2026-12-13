import { useEffect, useState } from 'react'
import { createFileRoute, useRouter } from '@tanstack/react-router'
import { CloudOff, RotateCcw, Trash2 } from 'lucide-react'
import { EmptyState, PageHeader } from '../components/shell/PageHeader'
import { SignInButton } from '../components/auth/SignInButton'
import { formatRelativeTime } from '../lib/format'
import { readCache, writeCache } from '../lib/offline/store'
import { getCurrentSession } from '../server/session'
import type { TrashItem } from '../server/trash'
import { listTrash, purgeTrashItem, restoreTrashItem } from '../server/trash'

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

function TrashPage() {
  const { signedIn, items, offline } = Route.useLoaderData()
  const router = useRouter()
  const [busyId, setBusyId] = useState<string | null>(null)
  const [cachedItems, setCachedItems] = useState<TrashItem[]>([])

  useEffect(() => {
    if (signedIn && !offline) void writeCache('trash', items)
  }, [signedIn, offline, items])

  useEffect(() => {
    if (!offline) return
    const state = { cancelled: false }
    void readCache<TrashItem>('trash').then((rows) => {
      if (!state.cancelled) setCachedItems(rows)
    })
    return () => {
      state.cancelled = true
    }
  }, [offline])

  const source = offline ? cachedItems : items

  const restore = async (item: TrashItem) => {
    if (offline) return
    setBusyId(item.id)
    try {
      await restoreTrashItem({ data: { kind: item.kind, id: item.id } })
      await router.invalidate()
    } finally {
      setBusyId(null)
    }
  }

  const purge = async (item: TrashItem) => {
    if (offline) return
    setBusyId(item.id)
    try {
      await purgeTrashItem({ data: { kind: item.kind, id: item.id } })
      await router.invalidate()
    } finally {
      setBusyId(null)
    }
  }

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
            You are offline. Showing deleted items saved on this device. Restore and delete need a
            connection.
          </span>
        </div>
      )}

      {!signedIn && !offline ? (
        <EmptyState
          icon={<Trash2 size={22} />}
          title="Sign in to see your trash"
          description="Deleted items belong to your account."
          action={
            <SignInButton />
          }
        />
      ) : source.length === 0 ? (
        <EmptyState
          icon={<Trash2 size={22} />}
          title={offline ? 'Trash not saved on this device' : 'Trash is empty'}
          description={
            offline
              ? 'Open this page once while online so deleted items can show here next time.'
              : 'Nothing to restore. Items you delete will wait here.'
          }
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
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  disabled={busyId === item.id || offline}
                  title={offline ? 'Reconnect to restore this item' : undefined}
                  onClick={() => void restore(item)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--ob-border)] px-3 py-1.5 text-xs font-medium text-[var(--ob-text-muted)] transition-colors hover:border-[var(--ob-primary)] hover:text-[var(--ob-text-strong)] disabled:opacity-50"
                >
                  <RotateCcw size={12} />
                  Restore
                </button>
                <button
                  type="button"
                  disabled={busyId === item.id || offline}
                  title={offline ? 'Reconnect to delete this item' : undefined}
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
