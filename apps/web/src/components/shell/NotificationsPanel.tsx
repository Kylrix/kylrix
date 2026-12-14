import { useEffect, useState } from 'react'
import { useRouter } from '@tanstack/react-router'
import { Bell } from 'lucide-react'
import type { SidebarLayerApi } from '../sidebar/NativeSidebar'
import { useSidebarPanel } from '../sidebar/NativeSidebar'
import { SidebarFrame } from '../sidebar/SidebarChrome'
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

function NotificationsPanelContent({
  api,
  notifications,
  online,
}: {
  api: SidebarLayerApi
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
    api.close()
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
    <SidebarFrame
      icon={<Bell size={15} />}
      accent="#F59E0B"
      title="Notifications"
      subtitle={unread > 0 ? `${unread} unread` : 'All caught up'}
      onClose={() => api.close()}
      headerActions={
        unread > 0 ? (
          <button
            type="button"
            onClick={markAllRead}
            className="rounded-lg border border-white/10 bg-white/[0.03] px-2.5 py-1.5 text-[11px] font-bold text-white/60 transition-colors hover:bg-white/[0.06] hover:text-white"
          >
            Mark all read
          </button>
        ) : undefined
      }
    >
      {rows.length === 0 ? (
        <p className="px-4 py-12 text-center text-xs text-white/35">
          Nothing yet. Mentions, invites, and updates land here.
        </p>
      ) : (
        <ul>
          {rows.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                onClick={() => openItem(item)}
                className="flex w-full items-start gap-2.5 border-b border-white/5 px-4 py-3 text-left transition-colors hover:bg-white/[0.04]"
              >
                <span
                  className={`mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full ${
                    item.isRead ? 'bg-transparent' : 'bg-[#6366F1]'
                  }`}
                />
                <span className="min-w-0 flex-1">
                  <span
                    className={`block truncate text-sm ${
                      item.isRead ? 'text-white/55' : 'font-semibold text-white'
                    }`}
                  >
                    {item.title}
                  </span>
                  {item.body && (
                    <span className="mt-0.5 block line-clamp-2 text-xs leading-5 text-white/50">
                      {item.body}
                    </span>
                  )}
                  <span className="mt-0.5 block text-[10px] text-white/35">
                    {formatRelativeTime(item.createdAt)}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </SidebarFrame>
  )
}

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
  useSidebarPanel(open, {
    key: 'notifications',
    width: 420,
    render: (api) => (
      <NotificationsPanelContent
        api={{
          ...api,
          close: (result) => {
            api.close(result)
            onClose()
          },
        }}
        notifications={notifications}
        online={online}
      />
    ),
  })
  return null
}
