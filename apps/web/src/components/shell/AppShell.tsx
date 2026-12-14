import { useEffect, useRef, useState } from 'react'
import { Link, Outlet, useNavigate, useRouter } from '@tanstack/react-router'
import {
  Bell,
  Bot,
  CalendarDays,
  CloudOff,
  FileSpreadsheet,
  FileText,
  GitBranch,
  Heart,
  Lock,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Settings,
  Tag,
  ShieldCheck,
  Target,
  Trash2,
  Workflow,
  X,
} from 'lucide-react'
import { Logo, LogoMark } from '../brand/Logo'
import { AccountMenu } from './AccountMenu'
import { ThemeMenu } from './ThemeMenu'
import { WorkspaceSwitcher } from '../workspace/WorkspaceSwitcher'
import { formatRelativeTime } from '../../lib/format'
import {
  applyPendingReads,
  clearAllNotificationReads,
  flushPendingNotificationReads,
  getPendingNotificationReads,
  queueAllNotificationsRead,
  queueNotificationRead,
  settleNotificationRead,
} from '../../lib/offline/notification-reads'
import { searchLocalEverything } from '../../lib/offline/quick-search'
import { flushPendingTrashRestores } from '../../lib/offline/trash-restore-queue'
import type { QuickHit } from '../../lib/offline/quick-search'
import { markAllNotificationsRead, markNotificationRead } from '../../server/notifications'
import type { Notification } from '../../server/notifications'
import { searchAll } from '../../server/search'
import type { SearchHit } from '../../server/search'
import type { SessionUser } from '../../server/session'

type NavItem = {
  to: string
  label: string
  icon: typeof FileText
  exact?: boolean
}

const NAV_ITEMS: NavItem[] = [
  { to: '/ideas', label: 'Ideas', icon: FileText },
  { to: '/forms', label: 'Forms', icon: FileSpreadsheet },
  { to: '/agents', label: 'Agents', icon: Bot },
  { to: '/flows', label: 'Flows', icon: Workflow },
  { to: '/goals', label: 'Goals', icon: Target },
  { to: '/events', label: 'Events', icon: CalendarDays },
  { to: '/vault', label: 'Vault', icon: Lock },
  { to: '/totp', label: 'TOTPs', icon: ShieldCheck },
  { to: '/tags', label: 'Tags', icon: Tag },
  { to: '/trash', label: 'Trash', icon: Trash2 },
  { to: '/settings', label: 'Settings', icon: Settings },
]

const COLLAPSE_KEY = 'kylrix_sidebar_collapsed'

const QUICK_KIND_META: Record<QuickHit['kind'], { label: string; icon: typeof FileText }> = {
  idea: { label: 'Idea', icon: FileText },
  goal: { label: 'Goal', icon: Target },
  event: { label: 'Event', icon: CalendarDays },
  form: { label: 'Form', icon: FileSpreadsheet },
  flow: { label: 'Flow', icon: Workflow },
  agent_session: { label: 'Session', icon: Bot },
}

const MOBILE_TABS: { to: string; label: string; icon: typeof FileText }[] = [
  { to: '/ideas', label: 'Ideas', icon: FileText },
  { to: '/goals', label: 'Goals', icon: Target },
  { to: '/events', label: 'Events', icon: CalendarDays },
  { to: '/forms', label: 'Forms', icon: FileSpreadsheet },
  { to: '/vault', label: 'Vault', icon: Lock },
]

function useSidebarCollapsed() {
  const [collapsed, setCollapsed] = useState(false)

  useEffect(() => {
    setCollapsed(localStorage.getItem(COLLAPSE_KEY) === '1')
  }, [])

  const toggle = () => {
    setCollapsed((value) => {
      const next = !value
      localStorage.setItem(COLLAPSE_KEY, next ? '1' : '0')
      return next
    })
  }

  return { collapsed, toggle }
}

function NavList({ collapsed, onNavigate }: { collapsed: boolean; onNavigate?: () => void }) {
  const base = `group flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)] ${
    collapsed ? 'justify-center px-0' : ''
  }`
  const active = `${base} bg-[var(--ob-chip)] text-[var(--ob-text-strong)] shadow-[inset_2px_0_0_var(--ob-primary)]`

  return (
    <nav className="flex flex-col gap-1">
      {NAV_ITEMS.map(({ to, label, icon: Icon, exact }) => (
        <Link
          key={to}
          to={to}
          onClick={onNavigate}
          activeOptions={{ exact }}
          activeProps={{ className: active }}
          className={base}
          title={label}
          aria-label={label}
        >
          <Icon size={18} className="shrink-0" />
          {!collapsed && <span className="truncate">{label}</span>}
        </Link>
      ))}
    </nav>
  )
}

function SidebarSupportLinks({
  collapsed,
  onNavigate,
}: {
  collapsed: boolean
  onNavigate?: () => void
}) {
  const base = `group flex items-center gap-3 rounded-xl px-3 py-2 text-sm text-[var(--ob-text-subtle)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)] ${
    collapsed ? 'justify-center px-0' : ''
  }`

  return (
    <div className="mt-3 flex flex-col gap-1 border-t border-[var(--ob-border)] pt-2">
      <Link
        to="/sponsor"
        onClick={onNavigate}
        title="Sponsor Kylrix"
        aria-label="Sponsor Kylrix"
        className={base}
      >
        <Heart size={17} className="shrink-0 text-[var(--ob-primary)]" />
        {!collapsed && <span>Sponsor</span>}
      </Link>
      <a
        href="https://github.com/Kylrix/kylrix"
        target="_blank"
        rel="noreferrer"
        title="View source on GitHub"
        aria-label="View source on GitHub"
        className={base}
      >
        <GitBranch size={17} className="shrink-0" />
        {!collapsed && <span>Source</span>}
      </a>
    </div>
  )
}

function MobileTabBar() {
  const base =
    'flex flex-1 flex-col items-center gap-1 rounded-xl px-1 py-1.5 text-[10px] font-medium text-[var(--ob-text-muted)]'
  const active = `${base} text-[var(--ob-text-strong)]`

  return (
    <nav
      aria-label="Primary"
      className="fixed inset-x-0 bottom-0 z-30 flex border-t border-[var(--ob-border)] bg-[var(--ob-panel)] px-1.5 pb-[max(6px,env(safe-area-inset-bottom))] pt-1.5 lg:hidden"
    >
      {MOBILE_TABS.map(({ to, label, icon: Icon }) => (
        <Link
          key={to}
          to={to}
          activeProps={{ className: active }}
          className={base}
          aria-label={label}
        >
          <Icon size={18} />
          <span>{label}</span>
        </Link>
      ))}
    </nav>
  )
}

export function AppShell({
  user,
  notifications,
}: {
  user: SessionUser | null
  notifications: Notification[]
}) {
  const { collapsed, toggle } = useSidebarCollapsed()
  const [mobileOpen, setMobileOpen] = useState(false)
  const [searchOpen, setSearchOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [quickHits, setQuickHits] = useState<QuickHit[]>([])
  const [hitIndex, setHitIndex] = useState(-1)
  const [online, setOnline] = useState(true)
  const [notifList, setNotifList] = useState(notifications)
  const [notifOpen, setNotifOpen] = useState(false)
  const searchRef = useRef<HTMLInputElement>(null)
  const notifRef = useRef<HTMLDivElement>(null)
  const navigate = useNavigate()
  const router = useRouter()

  useEffect(() => {
    const state = { cancelled: false }
    void getPendingNotificationReads().then((pending) => {
      if (!state.cancelled) setNotifList(applyPendingReads(notifications, pending))
    })
    return () => {
      state.cancelled = true
    }
  }, [notifications])

  useEffect(() => {
    if (!online || !user) return
    const state = { cancelled: false }
    void flushPendingTrashRestores().then((restored) => {
      if (!state.cancelled && restored > 0) void router.invalidate()
    })
    return () => {
      state.cancelled = true
    }
  }, [online, user, router])

  useEffect(() => {
    if (!online || !user) return
    const state = { cancelled: false }
    void getPendingNotificationReads().then((pending) => {
      if (state.cancelled) return
      if (!pending.all && pending.ids.length === 0) return
      void flushPendingNotificationReads().then(() => {
        if (!state.cancelled) void router.invalidate()
      })
    })
    return () => {
      state.cancelled = true
    }
  }, [online, user, router])

  useEffect(() => {
    if (!notifOpen) return
    const onPointerDown = (event: PointerEvent) => {
      if (!notifRef.current?.contains(event.target as Node)) setNotifOpen(false)
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setNotifOpen(false)
    }
    window.addEventListener('pointerdown', onPointerDown)
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('pointerdown', onPointerDown)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [notifOpen])

  const unreadCount = notifList.filter((item) => !item.isRead).length

  const openNotification = (item: Notification) => {
    setNotifOpen(false)
    if (!item.isRead) {
      setNotifList((rows) =>
        rows.map((row) => (row.id === item.id ? { ...row, isRead: true } : row)),
      )
      void (async () => {
        await queueNotificationRead(item.id)
        if (!online) return
        try {
          await markNotificationRead({ data: { id: item.id } })
          await settleNotificationRead(item.id)
        } catch {
          // stays queued and flushes on the next reconnect
        }
      })()
    }
    if (item.pointer) router.history.push(item.pointer)
  }

  const markAllRead = () => {
    setNotifList((rows) => rows.map((row) => ({ ...row, isRead: true })))
    void (async () => {
      await queueAllNotificationsRead()
      if (!online) return
      try {
        await markAllNotificationsRead()
        await clearAllNotificationReads()
      } catch {
        // stays queued and flushes on the next reconnect
      }
    })()
  }

  const submitSearch = (event: React.FormEvent) => {
    event.preventDefault()
    const q = query.trim()
    if (q.length < 2) return
    setSearchOpen(false)
    void navigate({ to: '/search', search: { q } })
  }

  const openSearch = () => {
    setSearchOpen(true)
    window.requestAnimationFrame(() => {
      searchRef.current?.focus()
      searchRef.current?.select()
    })
  }

  useEffect(() => {
    if (!searchOpen) {
      setQuickHits([])
      return
    }
    const state = { cancelled: false }
    setHitIndex(-1)
    const timer = window.setTimeout(() => {
      void Promise.all([
        searchLocalEverything(query),
        user && online
          ? searchAll({ data: { query: query.trim() } }).catch((): SearchHit[] => [])
          : Promise.resolve<SearchHit[]>([]),
      ]).then(([local, remote]) => {
        if (state.cancelled) return
        const merged: QuickHit[] = [...local]
        const seen = new Set(local.map((hit) => `${hit.kind}-${hit.id}`))
        for (const hit of remote) {
          const key = `${hit.kind}-${hit.id}`
          if (seen.has(key)) continue
          seen.add(key)
          merged.push({
            id: hit.id,
            kind: hit.kind,
            title: hit.title,
            snippet: hit.snippet,
            updatedAt: hit.updatedAt,
          })
        }
        setQuickHits(merged.slice(0, 8))
      })
    }, 120)
    return () => {
      state.cancelled = true
      window.clearTimeout(timer)
    }
  }, [searchOpen, query, user, online])

  const openQuickHit = (hit: QuickHit) => {
    setSearchOpen(false)
    setQuery('')
    const params = { id: hit.id }
    if (hit.kind === 'idea') void navigate({ to: '/idea/$id', params })
    else if (hit.kind === 'goal') void navigate({ to: '/goals/$id', params })
    else if (hit.kind === 'event') void navigate({ to: '/events/$id', params })
    else if (hit.kind === 'form') void navigate({ to: '/forms/$id', params })
    else if (hit.kind === 'flow') void navigate({ to: '/flows/$id', params })
    else void navigate({ to: '/agents/$id', params })
  }

  useEffect(() => {
    setOnline(navigator.onLine)
    const goOnline = () => {
      setOnline(true)
      void router.invalidate()
    }
    const goOffline = () => setOnline(false)
    window.addEventListener('online', goOnline)
    window.addEventListener('offline', goOffline)
    return () => {
      window.removeEventListener('online', goOnline)
      window.removeEventListener('offline', goOffline)
    }
  }, [router])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        setSearchOpen(true)
        window.requestAnimationFrame(() => {
          searchRef.current?.focus()
          searchRef.current?.select()
        })
      }
      if (event.key === 'Escape') setSearchOpen(false)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  useEffect(() => {
    if (!mobileOpen) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMobileOpen(false)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [mobileOpen])

  return (
    <div className="flex min-h-dvh flex-col bg-[var(--ob-canvas)] text-[var(--ob-text)]">
      <header className="fixed inset-x-0 top-0 z-40 flex h-[88px] w-full items-center rounded-b-[28px] border-b-2 border-[var(--ob-border)] bg-[var(--ob-panel)] shadow-[0_16px_42px_rgba(0,0,0,0.35)]">
        <div className="mx-auto grid h-full w-full max-w-[1440px] grid-cols-[auto_1fr_auto] items-center gap-2 px-4 sm:gap-3 md:grid-cols-[1fr_auto_1fr] md:px-8">
          <div className="flex min-w-0 items-center gap-2 sm:gap-3">
            <button
              type="button"
              aria-label="Open menu"
              onClick={() => setMobileOpen(true)}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] lg:hidden"
            >
              <Menu size={17} />
            </button>

            <button
              type="button"
              aria-label="Kylrix"
              onClick={() => void navigate({ to: '/app' })}
              className="inline-flex shrink-0 items-center gap-2.5 transition-opacity hover:opacity-90"
            >
              <LogoMark size={32} />
              <span className="hidden text-[21px] font-black leading-none tracking-[-0.04em] text-[var(--ob-text-strong)] sm:block">
                KYLRIX
              </span>
            </button>
          </div>

          <div className="flex min-w-0 justify-center px-1 sm:px-4">
            {searchOpen ? (
              <div className="relative w-full max-w-[520px]">
                <form onSubmit={submitSearch} className="relative">
                  <Search
                    size={15}
                    strokeWidth={2.5}
                    className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--ob-text-subtle)]"
                  />
                  <input
                    ref={searchRef}
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    onKeyDown={(event) => {
                      if (quickHits.length === 0) return
                      if (event.key === 'ArrowDown') {
                        event.preventDefault()
                        setHitIndex((index) => (index + 1) % quickHits.length)
                      } else if (event.key === 'ArrowUp') {
                        event.preventDefault()
                        setHitIndex((index) => (index <= 0 ? quickHits.length - 1 : index - 1))
                      } else if (event.key === 'Enter' && hitIndex >= 0 && hitIndex < quickHits.length) {
                        event.preventDefault()
                        openQuickHit(quickHits[hitIndex])
                      }
                    }}
                    placeholder="Search everything"
                    aria-label="Search your workspace"
                    className="h-11 w-full rounded-full border border-[var(--ob-primary)]/35 bg-[var(--ob-canvas)] pl-10 pr-10 text-sm font-semibold text-[var(--ob-text)] outline-none placeholder:text-[var(--ob-text-subtle)] shadow-[0_0_26px_rgba(99,102,241,0.12)]"
                  />
                  <button
                    type="button"
                    onClick={() => setSearchOpen(false)}
                    aria-label="Close search"
                    className="absolute right-2 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full text-[var(--ob-text-subtle)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)]"
                  >
                    <X size={15} />
                  </button>
                </form>

                {query.trim().length >= 2 && (
                  <div className="absolute inset-x-0 top-full z-50 mt-2 overflow-hidden rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface-raised)] shadow-2xl">
                    {quickHits.length === 0 ? (
                      <p className="px-3.5 py-6 text-center text-xs text-[var(--ob-text-subtle)]">
                        Nothing saved on this device matches yet. Press Enter for a full search.
                      </p>
                    ) : (
                      <ul className="max-h-80 overflow-y-auto py-1">
                        {quickHits.map((hit, index) => {
                          const meta = QUICK_KIND_META[hit.kind]
                          const Icon = meta.icon
                          return (
                            <li key={`${hit.kind}-${hit.id}`}>
                              <button
                                type="button"
                                onClick={() => openQuickHit(hit)}
                                onMouseEnter={() => setHitIndex(index)}
                                className={`flex w-full items-start gap-2.5 px-3.5 py-2 text-left transition-colors hover:bg-[var(--ob-hover)] ${
                                  index === hitIndex ? 'bg-[var(--ob-hover)]' : ''
                                }`}
                              >
                                <Icon
                                  size={15}
                                  className="mt-0.5 shrink-0 text-[var(--ob-text-subtle)]"
                                />
                                <span className="min-w-0 flex-1">
                                  <span className="block truncate text-sm font-semibold text-[var(--ob-text-strong)]">
                                    {hit.title}
                                  </span>
                                  {hit.snippet && (
                                    <span className="mt-0.5 block truncate text-xs text-[var(--ob-text-muted)]">
                                      {hit.snippet}
                                    </span>
                                  )}
                                </span>
                                <span className="mt-0.5 shrink-0 rounded-full border border-[var(--ob-border)] px-2 py-0.5 text-[10px] font-medium text-[var(--ob-text-subtle)]">
                                  {meta.label}
                                </span>
                              </button>
                            </li>
                          )
                        })}
                      </ul>
                    )}
                    <button
                      type="button"
                      onClick={(event) => submitSearch(event)}
                      className="flex w-full items-center justify-between gap-2 border-t border-[var(--ob-border)] px-3.5 py-2.5 text-xs font-medium text-[var(--ob-primary)] transition-colors hover:bg-[var(--ob-hover)]"
                    >
                      <span>See all results</span>
                      <span className="text-[var(--ob-text-subtle)]">Enter</span>
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <button
                type="button"
                onClick={openSearch}
                aria-label="Search"
                className="inline-flex h-11 w-11 items-center justify-center gap-2 rounded-full border border-[var(--ob-border)] bg-[var(--ob-canvas)] text-[var(--ob-text)] shadow-[0_8px_24px_rgba(0,0,0,0.18)] transition-colors hover:border-[var(--ob-primary)]/40 hover:bg-[var(--ob-hover)] md:w-[160px]"
              >
                <Search size={17} strokeWidth={2.5} className="shrink-0" />
                <span className="hidden text-sm font-semibold md:inline">Search</span>
              </button>
            )}
          </div>

          <div className="flex shrink-0 items-center justify-end gap-1.5">
            {!online && (
              <span
                className="hidden items-center gap-1.5 rounded-full border border-[var(--ob-border)] px-2.5 py-1 text-[11px] font-medium text-[var(--ob-text-muted)] sm:inline-flex"
                title="You are offline. Changes stay on this device and sync when you reconnect."
              >
                <CloudOff size={12} />
                Offline
              </span>
            )}
            {user && (
              <Link
                to="/agents"
                aria-label="Agent sessions"
                title="Agent sessions"
                className="flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)]"
              >
                <Bot size={16} />
              </Link>
            )}
            {user && (
              <div ref={notifRef} className="relative">
                <button
                  type="button"
                  aria-label={
                    unreadCount > 0 ? `Notifications, ${unreadCount} unread` : 'Notifications'
                  }
                  aria-haspopup="menu"
                  aria-expanded={notifOpen}
                  onClick={() => setNotifOpen((value) => !value)}
                  className="relative flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)]"
                >
                  <Bell size={16} />
                  {unreadCount > 0 && (
                    <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-[var(--ob-primary)] px-1 text-[9px] font-bold text-[var(--ob-on-primary)]">
                      {unreadCount > 9 ? '9+' : unreadCount}
                    </span>
                  )}
                </button>

                {notifOpen && (
                  <div
                    role="menu"
                    className="absolute right-0 top-full z-50 mt-2 w-80 overflow-hidden rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface-raised)] shadow-2xl"
                  >
                    <div className="flex items-center justify-between gap-2 border-b border-[var(--ob-border)] px-3.5 py-2.5">
                      <span className="text-xs font-semibold uppercase tracking-wide text-[var(--ob-text-subtle)]">
                        Notifications
                      </span>
                      {unreadCount > 0 && (
                        <button
                          type="button"
                          onClick={markAllRead}
                          className="text-[11px] font-medium text-[var(--ob-primary)] transition-opacity hover:opacity-80"
                        >
                          Mark all read
                        </button>
                      )}
                    </div>
                    {notifList.length === 0 ? (
                      <p className="px-3.5 py-8 text-center text-xs text-[var(--ob-text-subtle)]">
                        Nothing yet. Mentions, invites, and updates land here.
                      </p>
                    ) : (
                      <ul className="max-h-80 overflow-y-auto">
                        {notifList.slice(0, 12).map((item) => (
                          <li key={item.id}>
                            <button
                              type="button"
                              onClick={() => openNotification(item)}
                              className="flex w-full items-start gap-2.5 px-3.5 py-2.5 text-left transition-colors hover:bg-[var(--ob-hover)]"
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
                  </div>
                )}
              </div>
            )}
            <ThemeMenu />
            <AccountMenu user={user} />
          </div>
        </div>
      </header>

      <div className="h-[88px] shrink-0" aria-hidden="true" />

      <div className="flex min-h-0 flex-1">
        <aside
          className={`sticky top-[88px] hidden h-[calc(100dvh-88px)] shrink-0 flex-col border-r border-[var(--ob-border)] bg-[var(--ob-panel)] px-2.5 py-3 lg:flex ${
            collapsed ? 'w-[72px]' : 'w-[232px]'
          }`}
        >
          <div className="pb-3">
            <WorkspaceSwitcher collapsed={collapsed} signedIn={Boolean(user)} />
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto">
            <NavList collapsed={collapsed} />
          </div>

          <SidebarSupportLinks collapsed={collapsed} />

          <button
            type="button"
            onClick={toggle}
            className={`mt-3 flex items-center gap-3 rounded-xl px-3 py-2 text-sm text-[var(--ob-text-subtle)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)] ${
              collapsed ? 'justify-center px-0' : ''
            }`}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {collapsed ? <PanelLeftOpen size={17} /> : <PanelLeftClose size={17} />}
            {!collapsed && <span>Collapse</span>}
          </button>
        </aside>

        {mobileOpen && (
          <div className="fixed inset-x-0 bottom-0 top-[88px] z-40 lg:hidden">
            <button
              type="button"
              aria-label="Close menu"
              className="absolute inset-0 bg-black/50"
              onClick={() => setMobileOpen(false)}
            />
            <div className="relative flex h-full w-[264px] flex-col border-r border-[var(--ob-border)] bg-[var(--ob-panel)] px-3 py-3">
              <div className="flex items-center justify-between px-1.5 pb-4">
                <Logo size={26} to={user ? '/app' : '/'} />
                <button
                  type="button"
                  aria-label="Close menu"
                  onClick={() => setMobileOpen(false)}
                  className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--ob-text-muted)] hover:bg-[var(--ob-hover)]"
                >
                  <X size={17} />
                </button>
              </div>
              <WorkspaceSwitcher collapsed={false} signedIn={Boolean(user)} />
              <div className="mt-3 min-h-0 flex-1 overflow-y-auto">
                <NavList collapsed={false} onNavigate={() => setMobileOpen(false)} />
              </div>
              <SidebarSupportLinks collapsed={false} onNavigate={() => setMobileOpen(false)} />
            </div>
          </div>
        )}

        <main className="mx-auto w-full max-w-[1200px] flex-1 px-4 pb-24 py-6 sm:px-6 md:py-10 lg:pb-10">
          <Outlet />
        </main>
      </div>

      <MobileTabBar />
    </div>
  )
}
