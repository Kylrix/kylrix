import { useEffect, useState } from 'react'
import { useRouter } from '@tanstack/react-router'
import { Bell } from 'lucide-react'
import { Panel } from './Panel'
import { formatRelativeTime } from '../../lib/format'
import {
  applyPendingReads,
  clearAllNotificationReads,
  getPendingNotificationReads,
  queueAllNotificationsRead,
  queueNotificationRead,
  settleNotificationRead,
} from '../../lib/offline/notification-reads'
import { markAllNotificationsRead, markNotificationRead } from '../../server/notifications'
import type { Notification } from '../../server/notifications'

export function NotificationsPanel({
  open,
  onClose,
  notifications,
  online,
}: {
  open: boolean
  onClose: () => void
  notifications: Notification[]
  online: boolean
}) {
  const [rows, setRows] = useState(notifications)
  const router = useRouter()

  useEffect(() => {
    const state = { cancelled: false }
    void getPendingNotificationReads().then((pending) => {
      if (!state.cancelled) setRows(applyPendingReads(notifications, pending))
    })
    return () => {
      state.cancelled = true
    }
  }, [notifications])

  const unread = rows.filter((item) => !item.isRead).length

  const openItem = (item: Notification) => {
    onClose()
    if (!item.isRead) {
      setRows((list) => list.map((row) => (row.id === item.id ? { ...row, isRead: true } : row)))
      void (async () => {
        await queueNotificationRead(item.id)
        if (!online) return
        try {
          await markNotificationRead({ data: { id: item.id } })
          await settleNotificationRead(item.id)
          await router.invalidate()
        } catch {
          // stays queued and flushes on the next reconnect
        }
      })()
    }
    if (item.pointer) router.history.push(item.pointer)
  }

  const markAllRead = () => {
    setRows((list) => list.map((row) => ({ ...row, isRead: true })))
    void (async () => {
      await queueAllNotificationsRead()
      if (!online) return
      try {
        await markAllNotificationsRead()
        await clearAllNotificationReads()
        await router.invalidate()
      } catch {
        // stays queued and flushes on the next reconnect
      }
    })()
  }

  return (
    <Panel
      open={open}
      onClose={onClose}
      title="Notifications"
      icon={<Bell size={16} />}
      width={420}
    >
      <div className="flex items-center justify-between gap-2 border-b border-[var(--ob-border)] px-4 py-2.5">
        <span className="text-xs font-semibold uppercase tracking-wide text-[var(--ob-text-subtle)]">
          {unread > 0 ? `${unread} unread` : 'All caught up'}
        </span>
        {unread > 0 && (
          <button
            type="button"
            onClick={markAllRead}
            className="text-[11px] font-medium text-[var(--ob-primary)] transition-opacity hover:opacity-80"
          >
            Mark all read
          </button>
        )}
      </div>

      {rows.length === 0 ? (
        <p className="px-4 py-12 text-center text-xs text-[var(--ob-text-subtle)]">
          Nothing yet. Mentions, invites, and updates land here.
        </p>
      ) : (
        <ul>
          {rows.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                onClick={() => openItem(item)}
                className="flex w-full items-start gap-2.5 border-b border-[var(--ob-border)]/60 px-4 py-3 text-left transition-colors hover:bg-[var(--ob-hover)]"
              >
                <span
                  className={`mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full ${
                    item.isRead ? 'bg-transparent' : 'bg-[var(--ob-primary)]'
                  }`}
                />
                <span className="min-w-0 flex-1">
                  <span
                    className={`block truncate text-sm ${
                      item.isRead
                        ? 'text-[var(--ob-text-muted)]'
                        : 'font-semibold text-[var(--ob-text-strong)]'
                    }`}
                  >
                    {item.title}
                  </span>
                  {item.body && (
                    <span className="mt-0.5 block line-clamp-2 text-xs leading-5 text-[var(--ob-text-muted)]">
                      {item.body}
                    </span>
                  )}
                  <span className="mt-0.5 block text-[10px] text-[var(--ob-text-subtle)]">
                    {formatRelativeTime(item.createdAt)}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  )
}
