import { useState } from 'react'
import { createFileRoute, Link, useNavigate, useRouter } from '@tanstack/react-router'
import { Bell, CheckCheck } from 'lucide-react'
import { EmptyState, PageHeader } from '../components/shell/PageHeader'
import { formatRelativeTime } from '../lib/format'
import type { Notification } from '../server/notifications'
import {
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from '../server/notifications'
import { getCurrentSession } from '../server/session'

export const Route = createFileRoute('/_app/inbox')({
  loader: async () => {
    const user = await getCurrentSession()
    const items = user ? await listNotifications() : []
    return { signedIn: Boolean(user), items }
  },
  component: InboxPage,
})

function InboxPage() {
  const { signedIn, items } = Route.useLoaderData()
  const router = useRouter()
  const navigate = useNavigate()
  const [busy, setBusy] = useState(false)

  const unread = items.filter((item) => !item.isRead).length

  const markOne = async (item: Notification) => {
    if (item.isRead || busy) return
    setBusy(true)
    try {
      await markNotificationRead({ data: { id: item.id } })
      await router.invalidate()
    } finally {
      setBusy(false)
    }
  }

  const open = async (item: Notification) => {
    if (!item.isRead) await markOne(item)
    const [kind, id] = item.pointer?.split(':') ?? []
    if (!id) return
    if (kind === 'note') await navigate({ to: '/idea/$id', params: { id } })
    else if (kind === 'goal') await navigate({ to: '/goals/$id', params: { id } })
    else if (kind === 'event') await navigate({ to: '/events/$id', params: { id } })
    else if (kind === 'form') await navigate({ to: '/forms/$id', params: { id } })
    else if (kind === 'flow') await navigate({ to: '/flows/$id', params: { id } })
    else if (kind === 'chat') await navigate({ to: '/chats/$id', params: { id } })
    else if (kind === 'agent_session' || kind === 'session')
      await navigate({ to: '/agents/$id', params: { id } })
    else if (kind === 'workspace') await navigate({ to: '/settings' })
  }

  const markAll = async () => {
    if (busy || unread === 0) return
    setBusy(true)
    try {
      await markAllNotificationsRead()
      await router.invalidate()
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <PageHeader
        title="Inbox"
        description="Digests, mentions, and updates from your workspace."
        action={
          signedIn && unread > 0 ? (
            <button
              type="button"
              onClick={() => void markAll()}
              disabled={busy}
              className="inline-flex items-center gap-2 rounded-xl border border-[var(--ob-border)] px-3.5 py-2 text-sm font-medium text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)] disabled:opacity-50"
            >
              <CheckCheck size={15} />
              Mark all read
            </button>
          ) : undefined
        }
      />

      {!signedIn ? (
        <EmptyState
          icon={<Bell size={22} />}
          title="Sign in to see your inbox"
          description="Notifications are tied to your account."
          action={
            <Link
              to="/sign-in"
              className="rounded-xl bg-[var(--ob-primary)] px-4 py-2 text-sm font-semibold text-[var(--ob-on-primary)]"
            >
              Sign in
            </Link>
          }
        />
      ) : items.length === 0 ? (
        <EmptyState
          icon={<Bell size={22} />}
          title="All quiet"
          description="Updates and digests will land here."
        />
      ) : (
        <ul className="flex flex-col gap-2">
          {items.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                onClick={() => void open(item)}
                className={`flex w-full items-start gap-3 rounded-2xl border px-4 py-3 text-left transition-colors ${
                  item.isRead
                    ? 'border-[var(--ob-border)] bg-[var(--ob-surface)]'
                    : 'border-[var(--ob-primary)]/40 bg-[var(--ob-surface-raised)]'
                }`}
              >
                <span className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--ob-chip)] text-[var(--ob-text-subtle)]">
                  <Bell size={15} />
                  {!item.isRead && (
                    <span className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-[var(--ob-primary)]" />
                  )}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-[var(--ob-text-strong)]">{item.title}</p>
                  {item.body && (
                    <p className="mt-0.5 line-clamp-3 whitespace-pre-wrap text-sm text-[var(--ob-text-muted)]">
                      {item.body}
                    </p>
                  )}
                </div>
                <span className="shrink-0 text-[11px] text-[var(--ob-text-subtle)]">
                  {formatRelativeTime(item.createdAt)}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  )
}
