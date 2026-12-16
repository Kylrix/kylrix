import { useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { useRouter } from '@tanstack/react-router'
import {
  Bell,
  CheckCheck,
  ChevronRight,
  Heart,
  MessageSquare,
  RotateCw,
  ShieldCheck,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react'
import type { SidebarLayerApi } from '../sidebar/NativeSidebar'
import { useSidebarPanel } from '../sidebar/NativeSidebar'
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
import type { SessionUser } from '../../server/session'

type Category = 'all' | 'replies' | 'likes' | 'follows' | 'system'
type ItemCategory = Exclude<Category, 'all'>

const ACCENT = 'var(--ob-tone-indigo)'

const CATEGORY_ACCENTS: Record<ItemCategory, string> = {
  replies: 'var(--ob-tone-indigo)',
  likes: 'var(--ob-tone-pink-soft)',
  follows: 'var(--ob-tone-emerald)',
  system: 'var(--ob-tone-amber)',
}

function categoryFor(type: string): ItemCategory {
  const value = type.toLowerCase()
  if (value.includes('reply') || value.includes('comment') || value.includes('mention')) {
    return 'replies'
  }
  if (value.includes('like') || value.includes('reaction')) return 'likes'
  if (value.includes('follow')) return 'follows'
  return 'system'
}

function categoryIcon(category: ItemCategory, size = 17): ReactNode {
  switch (category) {
    case 'replies':
      return <MessageSquare size={size} strokeWidth={2.4} />
    case 'likes':
      return <Heart size={size} strokeWidth={2.4} />
    case 'follows':
      return <UserPlus size={size} strokeWidth={2.4} />
    case 'system':
    default:
      return <ShieldCheck size={size} strokeWidth={2.4} />
  }
}

const TABS: Array<{ id: Category; label: string; icon: ReactNode }> = [
  { id: 'all', label: 'All', icon: <Bell size={13} /> },
  { id: 'replies', label: 'Replies', icon: <MessageSquare size={13} /> },
  { id: 'likes', label: 'Likes', icon: <Heart size={13} /> },
  { id: 'follows', label: 'Follows', icon: <UserPlus size={13} /> },
  { id: 'system', label: 'System', icon: <ShieldCheck size={13} /> },
]

function NotificationsPanelContent({
  api,
  notifications,
  online,
  user,
}: {
  api: SidebarLayerApi
  notifications: Notification[]
  online: boolean
  user: SessionUser | null
}) {
  const router = useRouter()
  const [rows, setRows] = useState(notifications)
  const [activeTab, setActiveTab] = useState<Category>('all')
  const [dismissedIds, setDismissedIds] = useState<Set<string>>(() => new Set())
  const [syncing, setSyncing] = useState(false)

  const dismissedStorageKey = `kylrix_notif_dismissed_${user?.id ?? 'guest'}_default`

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(dismissedStorageKey)
      setDismissedIds(saved ? new Set(JSON.parse(saved) as string[]) : new Set())
    } catch {
      setDismissedIds(new Set())
    }
  }, [dismissedStorageKey])

  useEffect(() => {
    const state = { cancelled: false }
    void getPendingNotificationReads().then((pending) => {
      if (!state.cancelled) setRows(applyPendingReads(notifications, pending))
    })
    return () => {
      state.cancelled = true
    }
  }, [notifications])

  const persistDismissed = (next: Set<string>) => {
    setDismissedIds(next)
    try {
      window.localStorage.setItem(dismissedStorageKey, JSON.stringify(Array.from(next)))
    } catch {
      /* storage unavailable */
    }
  }

  const visibleRows = useMemo(() => {
    return rows
      .filter((row) => !dismissedIds.has(row.id))
      .map((row) => ({ ...row, category: categoryFor(row.type) }))
      .sort((a, b) => {
        const aTime = Date.parse(a.createdAt) || 0
        const bTime = Date.parse(b.createdAt) || 0
        return bTime - aTime
      })
  }, [rows, dismissedIds])

  const unreadCounts = useMemo(() => {
    const counts: Record<Category, number> = {
      all: 0,
      replies: 0,
      likes: 0,
      follows: 0,
      system: 0,
    }
    for (const row of visibleRows) {
      if (!row.isRead) {
        counts.all += 1
        counts[row.category] += 1
      }
    }
    return counts
  }, [visibleRows])

  const filteredRows = useMemo(() => {
    if (activeTab === 'all') return visibleRows
    return visibleRows.filter((row) => row.category === activeTab)
  }, [visibleRows, activeTab])

  const unread = unreadCounts.all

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

  const dismiss = (id: string) => {
    const next = new Set(dismissedIds)
    next.add(id)
    persistDismissed(next)
  }

  const clearAll = () => {
    const next = new Set(dismissedIds)
    for (const row of visibleRows) next.add(row.id)
    persistDismissed(next)
  }

  const sync = async () => {
    if (syncing) return
    setSyncing(true)
    try {
      await router.invalidate()
    } finally {
      setSyncing(false)
    }
  }

  return (
    <div className="flex h-full min-h-0 w-full flex-col overflow-hidden bg-[var(--ob-surface)] text-white select-none">
      <div className="shrink-0 border-b border-white/[0.08] px-6 pb-[18px] pt-[22px]">
        <div className="mb-[14px] flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-[10px]">
            <div
              className="grid h-[34px] w-[34px] shrink-0 place-items-center rounded-[10px] border"
              style={{
                backgroundColor: `color-mix(in srgb, ${ACCENT} 14%, transparent)`,
                borderColor: `color-mix(in srgb, ${ACCENT} 28%, transparent)`,
                color: ACCENT,
              }}
            >
              <Bell size={16} strokeWidth={2.5} />
            </div>
            <div className="min-w-0">
              <h2 className="m-0 truncate text-[1.05rem] font-black leading-[1.15] tracking-[-0.02em] text-white [font-family:var(--font-display)]">
                Notifications
              </h2>
              <p className="m-0 truncate text-[0.62rem] font-extrabold uppercase leading-tight tracking-[0.14em] text-white/[0.42]">
                {unread > 0 ? `${unread} unread` : 'All caught up'}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-[6px]">
            <button
              type="button"
              onClick={() => void sync()}
              disabled={syncing}
              title="Sync activity"
              aria-label="Sync activity"
              className="grid h-8 w-8 place-items-center rounded-[10px] border border-white/10 text-white/65 transition-colors hover:bg-white/[0.06] hover:text-white disabled:opacity-60"
            >
              <RotateCw
                size={14}
                className={syncing ? 'animate-spin text-[#F59E0B]' : ''}
              />
            </button>
            <button
              type="button"
              onClick={() => api.close()}
              aria-label="Close notifications"
              className="grid h-8 w-8 place-items-center rounded-[10px] border border-white/10 text-white/65 transition-colors hover:border-white/25 hover:bg-white/[0.06] hover:text-white"
            >
              <X size={14} />
            </button>
          </div>
        </div>

        <div className="flex w-full items-center gap-[6px] overflow-x-auto pb-px [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {TABS.map((tab) => {
            const isActive = activeTab === tab.id
            const count = unreadCounts[tab.id]
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`flex shrink-0 items-center gap-[6px] whitespace-nowrap rounded-full border px-[11px] py-[6px] text-[11.5px] leading-none transition-all ${
                  isActive
                    ? 'font-extrabold text-white'
                    : 'bg-[#161412] font-semibold text-white'
                }`}
                style={
                  isActive
                    ? {
                        borderColor: ACCENT,
                        backgroundColor: `color-mix(in srgb, ${ACCENT} 22%, transparent)`,
                      }
                    : { borderColor: 'rgba(var(--ob-ink-rgb), 0.12)' }
                }
              >
                <span className={isActive ? 'flex items-center opacity-100' : 'flex items-center opacity-85'}>
                  {tab.icon}
                </span>
                <span>{tab.label}</span>
                {count > 0 && (
                  <span
                    className="rounded-full px-[6px] py-px text-[9px] font-black"
                    style={{
                      backgroundColor: isActive ? ACCENT : 'rgba(var(--ob-ink-rgb), 0.14)',
                      color: isActive ? 'var(--ob-on-primary)' : 'var(--ob-text-strong)',
                    }}
                  >
                    {count}
                  </span>
                )}
              </button>
            )
          })}
        </div>
      </div>

      <div className="flex min-h-0 w-full flex-1 flex-col gap-2 overflow-y-auto overflow-x-hidden overscroll-contain px-6 py-5">
        {filteredRows.map((row) => {
          const accent = CATEGORY_ACCENTS[row.category]
          return (
            <div
              key={row.id}
              className="flex w-full items-start gap-[10px] rounded-[14px] border px-[14px] py-3 transition-all hover:-translate-y-px hover:bg-[#1C1917]"
              style={{
                backgroundColor: row.isRead ? 'var(--ob-canvas)' : 'var(--ob-chip)',
                borderColor: row.isRead
                  ? 'rgba(var(--ob-ink-rgb), 0.12)'
                  : `color-mix(in srgb, ${accent} 35%, transparent)`,
              }}
            >
              <button
                type="button"
                onClick={() => openItem(row)}
                className="flex min-w-0 flex-1 items-start gap-[10px] border-0 bg-transparent p-0 text-left text-white"
              >
                <span className="relative mt-1 shrink-0">
                  <span
                    className="grid h-9 w-9 place-items-center rounded-[11px] border"
                    style={{
                      backgroundColor: `color-mix(in srgb, ${accent} 14%, transparent)`,
                      borderColor: `color-mix(in srgb, ${accent} 24%, transparent)`,
                      color: accent,
                    }}
                  >
                    {categoryIcon(row.category)}
                  </span>
                </span>

                <span className="flex min-w-0 flex-1 flex-col gap-[3px] pr-2">
                  <span className="flex items-center justify-between gap-2">
                    <span
                      className={`font-display min-w-0 flex-1 truncate text-[0.88rem] leading-[1.25] text-white ${
                        row.isRead ? 'font-bold' : 'font-black'
                      }`}
                    >
                      {row.title}
                    </span>
                    <span className="shrink-0 whitespace-nowrap text-[0.7rem] font-semibold text-white/65">
                      {formatRelativeTime(row.createdAt)}
                    </span>
                  </span>
                  {row.body && (
                    <span
                      className={`line-clamp-2 text-[0.78rem] font-medium leading-[1.35] text-white ${
                        row.isRead ? 'opacity-75' : 'opacity-95'
                      }`}
                    >
                      {row.body}
                    </span>
                  )}
                </span>
              </button>

              <div className="flex shrink-0 items-center gap-1 self-start pt-1">
                <button
                  type="button"
                  onClick={(event) => {
                    event.stopPropagation()
                    dismiss(row.id)
                  }}
                  title="Dismiss"
                  aria-label="Dismiss notification"
                  className="grid h-[26px] w-[26px] place-items-center rounded-lg text-white/50 opacity-70 transition-colors hover:bg-red-500/15 hover:text-[#EF4444] hover:opacity-100"
                >
                  <X size={13} />
                </button>
                <ChevronRight size={15} className="shrink-0 text-white/40" />
              </div>
            </div>
          )
        })}

        {filteredRows.length === 0 && (
          <div className="grid place-items-center rounded-[16px] border border-white/[0.08] bg-[#161412] px-3 py-6 text-center">
            <div className="mb-3 grid h-12 w-12 place-items-center rounded-[16px] bg-white/[0.06] text-white">
              <Bell size={22} strokeWidth={2} />
            </div>
            <p className="font-display m-0 mb-1 text-[0.92rem] font-extrabold text-white">No Notifications</p>
            <p className="m-0 max-w-[240px] text-[0.78rem] leading-[1.35] text-white/65">
              All caught up across ecosystem activity.
            </p>
          </div>
        )}
      </div>

      <div className="grid w-full shrink-0 grid-cols-2 gap-2 border-t border-white/[0.08] px-6 py-[18px]">
        <button
          type="button"
          onClick={markAllRead}
          disabled={visibleRows.length === 0}
          className="flex min-h-[40px] min-w-0 items-center justify-center gap-1.5 overflow-hidden rounded-xl border border-white/[0.12] bg-[#161412] px-4 py-2 text-[0.82rem] font-extrabold text-white transition-colors hover:border-white/20 hover:bg-[#1C1917] disabled:opacity-35"
        >
          <CheckCheck size={14} className="shrink-0" />
          <span className="min-w-0 truncate leading-[1.3]">Mark all read</span>
        </button>
        <button
          type="button"
          onClick={clearAll}
          disabled={visibleRows.length === 0}
          className="flex min-h-[40px] min-w-0 items-center justify-center gap-1.5 overflow-hidden rounded-xl border border-[#FF4D4D]/25 bg-[#161412] px-4 py-2 text-[0.82rem] font-extrabold text-[#FF4D4D] transition-colors hover:bg-[#FF4D4D]/15 disabled:opacity-35"
        >
          <Trash2 size={14} className="shrink-0" />
          <span className="min-w-0 truncate leading-[1.3]">Clear all</span>
        </button>
      </div>
    </div>
  )
}

export function NotificationsPanel({
  open,
  onClose,
  notifications,
  online,
  user,
}: {
  open: boolean
  onClose: () => void
  notifications: Notification[]
  online: boolean
  user: SessionUser | null
}) {
  useSidebarPanel(open, {
    key: 'notifications',
    width: 440,
    presentation: 'top',
    mobileHeight: 64,
    onClose,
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
        user={user}
      />
    ),
  })
  return null
}
