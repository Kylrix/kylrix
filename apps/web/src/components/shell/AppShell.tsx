import { useEffect, useRef, useState } from 'react'
import { Link, Outlet, useRouter, useRouterState } from '@tanstack/react-router'
import {
  CalendarDays,
  FileSpreadsheet,
  FileText,
  Heart,
  Lock,
  MessagesSquare,
  Plus,
  Rss,
  Settings,
  ShieldCheck,
  Target,
} from 'lucide-react'
import { IdentityAvatar } from '../common/IdentityAvatar'
import { WorkspaceCopilotPanel } from '../agents/WorkspaceCopilotPanel'
import { Topbar } from './Topbar'
import { NotificationsPanel } from './NotificationsPanel'
import { ProfilePanel } from './ProfilePanel'
import { SearchPanel } from './SearchPanel'
import { OPEN_SEARCH_EVENT } from '../../lib/search/open-search'
import type { OpenSearchDetail } from '../../lib/search/open-search'
import { OPEN_OBJECT_SIDEKICK_EVENT } from '../../lib/agents/open-object-sidekick'
import type { OpenObjectSidekickDetail } from '../../lib/agents/open-object-sidekick'
import { SponsorPanel } from './SponsorPanel'
import { WorkspacesPanel } from './WorkspacesPanel'
import { EcosystemPanel } from './EcosystemPanel'
import { useLoginDrawer } from '../auth/LoginDrawerProvider'
import { useNativeSidebar } from '../sidebar/NativeSidebar'
import { WorkspaceSwitcher } from '../workspace/WorkspaceSwitcher'
import { flushPendingTrashRestores } from '../../lib/offline/trash-restore-queue'
import { flushPendingNow, initSyncEngine, setSyncEnabled } from '../../lib/local-first/sync'
import { connectRealtime } from '../../lib/realtime'
import { refreshShell } from '../../lib/local-first/shell-store'
import { hydrateInboxConversationList } from '../../lib/local-first/inbox-hydrate'
import type { RemoteRealtimeDetail } from '../../lib/realtime'
import {
  applyRemotePreferences,
  subscribeToLocalPreferenceChanges,
  syncPreferencesFromServer,
} from '../../lib/preference-sync'
import type { Notification } from '../../server/notifications'
import type { SessionUser } from '../../server/session'

type NavItem = {
  to: string
  label: string
  icon: typeof FileText
  exact?: boolean
}

const NAV_ITEMS: NavItem[] = [
  { to: '/ideas', label: 'Ideas', icon: FileText },
  { to: '/goals', label: 'Goals', icon: Target },
  { to: '/events', label: 'Events', icon: CalendarDays },
  { to: '/forms', label: 'Forms', icon: FileSpreadsheet },
  { to: '/inbox', label: 'Inbox', icon: MessagesSquare },
  { to: '/feed', label: 'Feed', icon: Rss },
  { to: '/vault', label: 'Vault', icon: Lock },
  { to: '/codes', label: 'Auth codes', icon: ShieldCheck },
  { to: '/settings', label: 'Settings', icon: Settings },
]

const COLLAPSE_KEY = 'kylrix_sidebar_collapsed'

type PanelKey =
  | 'search'
  | 'notifications'
  | 'profile'
  | 'workspaces'
  | 'ecosystem'
  | 'agent'
  | 'sponsor'
  | null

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
  const base = `group flex items-center gap-3 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface-alt)] px-3 py-2.5 text-sm font-medium text-white transition-colors hover:border-[var(--ob-border-strong)] hover:text-[var(--ob-text)] ${
    collapsed ? 'justify-center px-0' : ''
  }`
  const active = `${base} border-[var(--ob-primary)] text-[var(--ob-text-strong)] shadow-[inset_2px_0_0_var(--ob-primary),0_3px_10px_-4px_rgba(0,0,0,0.9)]`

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
  onSponsor,
}: {
  collapsed: boolean
  onNavigate?: () => void
  onSponsor: () => void
}) {
  const itemStyle: React.CSSProperties = {
    display: 'flex',
    alignItems: 'center',
    justifyContent: collapsed ? 'center' : 'flex-start',
    gap: collapsed ? 0 : 10,
    width: collapsed ? 42 : '100%',
    height: 34,
    borderRadius: 8,
    cursor: 'pointer',
    transition: 'all 0.2s ease',
    textDecoration: 'none',
    boxSizing: 'border-box',
    paddingLeft: collapsed ? 0 : 10,
    paddingRight: collapsed ? 0 : 10,
    margin: collapsed ? '0 auto' : 0,
    font: 'inherit',
    textAlign: 'left',
    appearance: 'none',
  }
  const labelStyle: React.CSSProperties = {
    fontFamily: 'var(--font-satoshi)',
    fontWeight: 700,
    fontSize: '0.78rem',
    letterSpacing: '0.01em',
  }
  const hover = (
    event: React.MouseEvent<HTMLElement>,
    colors: { color: string; background?: string; border: string },
  ) => {
    const target = event.currentTarget
    target.style.color = colors.color
    if (colors.background) target.style.backgroundColor = colors.background
    target.style.borderColor = colors.border
  }

  return (
    <div className="mt-3 flex flex-col gap-3 border-t border-[var(--ob-border)] px-0.5 pt-1.5">
      <button
        type="button"
        aria-label="Sponsor Kylrix"
        title="Sponsor Kylrix"
        onClick={onSponsor}
        style={{
          ...itemStyle,
          color: '#6366F1',
          backgroundColor: 'var(--ob-canvas)',
          border: '1px solid rgba(99, 102, 241, 0.2)',
        }}
        onMouseEnter={(event) =>
          hover(event, {
            color: '#818CF8',
            border: 'rgba(99, 102, 241, 0.4)',
          })
        }
        onMouseLeave={(event) =>
          hover(event, {
            color: '#6366F1',
            background: 'var(--ob-canvas)',
            border: 'rgba(99, 102, 241, 0.2)',
          })
        }
      >
        <Heart size={15} style={{ flexShrink: 0 }} />
        {!collapsed && <span style={labelStyle}>Sponsor</span>}
      </button>

      <a
        href="https://github.com/Kylrix/kylrix"
        target="_blank"
        rel="noopener noreferrer"
        title="View Source on GitHub"
        aria-label="View Source on GitHub"
        style={{
          ...itemStyle,
          color: 'var(--ob-text-strong)',
          backgroundColor: 'var(--ob-canvas)',
          border: '1px solid rgba(var(--ob-ink-rgb), 0.08)',
        }}
        onMouseEnter={(event) =>
          hover(event, {
            color: 'var(--ob-text-strong)',
            border: 'rgba(255, 255, 255, 0.18)',
          })
        }
        onMouseLeave={(event) =>
          hover(event, {
            color: 'var(--ob-text-strong)',
            background: 'var(--ob-surface)',
            border: 'rgba(var(--ob-ink-rgb), 0.08)',
          })
        }
      >
        <svg
          style={{ width: 15, height: 15, fill: 'currentColor', flexShrink: 0 }}
          viewBox="0 0 24 24"
          aria-hidden="true"
        >
          <path
            fillRule="evenodd"
            clipRule="evenodd"
            d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0112 6.844c.85.004 1.705.115 2.504.337 1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.019 10.019 0 0022 12.017C22 6.484 17.522 2 12 2z"
          />
        </svg>
        {!collapsed && <span style={labelStyle}>GitHub</span>}
      </a>

      <a
        href="https://discord.gg/YjF5yCBCmx"
        target="_blank"
        rel="noopener noreferrer"
        title="Join our Discord Community"
        aria-label="Join our Discord Community"
        onClick={onNavigate}
        style={{
          ...itemStyle,
          color: 'var(--ob-text-strong)',
          backgroundColor: 'var(--ob-canvas)',
          border: '1px solid rgba(88, 101, 242, 0.3)',
        }}
        onMouseEnter={(event) =>
          hover(event, {
            color: 'var(--ob-text-strong)',
            border: 'rgba(88, 101, 242, 0.5)',
          })
        }
        onMouseLeave={(event) =>
          hover(event, {
            color: 'var(--ob-text-strong)',
            background: 'var(--ob-surface)',
            border: 'rgba(88, 101, 242, 0.3)',
          })
        }
      >
        <svg
          style={{ width: 15, height: 15, fill: 'currentColor', flexShrink: 0 }}
          viewBox="0 0 127.14 96.36"
          aria-hidden="true"
        >
          <path d="M107.7,8.07A105.15,105.15,0,0,0,77.26,0a77.19,77.19,0,0,0-3.3,6.83A96.67,96.67,0,0,0,53.22,6.83,77.19,77.19,0,0,0,49.88,0,105.15,105.15,0,0,0,19.44,8.07C3.66,31.58-1.86,54.65,1,77.53A105.73,105.73,0,0,0,32,96.36c2.65-3.6,5-7.46,7-11.5a68.88,68.88,0,0,1-11-5.26c.92-.68,1.82-1.39,2.69-2.13A75.14,75.14,0,0,0,96.5,77.47c.87.74,1.77,1.45,2.69,2.13a68.88,68.88,0,0,1-11,5.26c2,4,4.35,7.9,7,11.5a105.73,105.73,0,0,0,31-18.83C129,54.65,122.68,31.58,107.7,8.07ZM42.45,65.69C36.18,65.69,31,60,31,53S36.18,40.36,42.45,40.36,53.9,46,53.9,53,48.72,65.69,42.45,65.69Zm42.24,0C78.41,65.69,73.24,60,73.24,53S78.41,40.36,84.69,40.36,96.14,46,96.14,53,91,65.69,84.69,65.69Z" />
        </svg>
        {!collapsed && <span style={labelStyle}>Discord</span>}
      </a>
    </div>
  )
}

function isCoreSurface(pathname: string) {
  if (pathname.startsWith('/vault/reset')) return false
  if (pathname.startsWith('/vault/totp') || pathname.startsWith('/totp') || pathname.startsWith('/codes')) return true
  if (pathname.startsWith('/vault') || pathname.startsWith('/credentials')) return true
  return (
    pathname.startsWith('/ideas') ||
    pathname.startsWith('/idea') ||
    pathname.startsWith('/feed') ||
    pathname.startsWith('/inbox') ||
    pathname.startsWith('/notes') ||
    pathname === '/app' ||
    pathname.startsWith('/app/') ||
    pathname.startsWith('/forms') ||
    pathname.startsWith('/form') ||
    pathname.startsWith('/goals') ||
    pathname.startsWith('/goal') ||
    pathname.startsWith('/events') ||
    pathname.startsWith('/event')
  )
}

function MobileBottomBar({
  pathname,
  onCreate,
}: {
  pathname: string
  onCreate: (target: string) => void
}) {
  if (
    !isCoreSurface(pathname) ||
    pathname === '/inbox' ||
    pathname.startsWith('/inbox/')
  ) {
    return null
  }
  const currentTab = pathname.startsWith('/inbox') || pathname.startsWith('/feed')
    ? 'inbox'
    : pathname.startsWith('/ideas') ||
    pathname.startsWith('/idea') ||
    pathname.startsWith('/notes') ||
    pathname === '/app' ||
    pathname.startsWith('/app/')
    ? 'idea'
    : pathname.startsWith('/goals') ||
        pathname.startsWith('/goal') ||
        pathname.startsWith('/events') ||
        pathname.startsWith('/event') ||
        pathname.startsWith('/forms') ||
        pathname.startsWith('/form')
      ? 'goal'
      : pathname.startsWith('/vault')
        ? 'vault'
        : pathname.startsWith('/totp') || pathname.startsWith('/codes')
          ? 'vault'
          : null

  const leftItems = [
    { key: 'idea', to: '/ideas', label: 'Ideas', icon: FileText },
    { key: 'goal', to: '/goals', label: 'Goals', icon: Target },
  ] as const
  const rightItems = [
    { key: 'vault', to: '/vault', label: 'Vault', icon: Lock },
    { key: 'inbox', to: '/inbox', label: 'Inbox', icon: MessagesSquare },
  ] as const
  const item = (entry: (typeof leftItems)[number] | (typeof rightItems)[number]) => {
    const Icon = entry.icon
    const isSelected = currentTab === entry.key
    return (
      <Link
        key={entry.key}
        to={entry.to}
        aria-label={entry.label}
        title={entry.label}
        aria-current={isSelected ? 'page' : undefined}
        className="group flex h-full flex-1 items-center justify-center rounded-xl transition-transform active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6366F1]"
        style={{ color: 'var(--ob-text-strong)' }}
      >
        <div className="relative flex items-center justify-center transition-all">
          <Icon
            size={24}
            strokeWidth={isSelected ? 2.3 : 1.8}
            style={{
              color: 'var(--ob-text-strong)',
              filter: isSelected ? 'drop-shadow(0 0 6px #6366F180)' : undefined,
            }}
          />
          {isSelected && (
            <span className="absolute -bottom-1.5 h-1.5 w-1.5 rounded-full bg-[var(--ob-tone-indigo)]" />
          )}
        </div>
      </Link>
    )
  }

  return (
    <footer
      className="pointer-events-auto fixed inset-x-0 bottom-0 z-[1300] block select-none md:hidden"
      style={{ touchAction: 'manipulation' }}
    >
      <div className="w-full rounded-t-[24px] border-t-2 border-[var(--ob-border)] bg-[var(--ob-surface)] px-2 pt-1 pb-[max(0.5rem,env(safe-area-inset-bottom))] shadow-2xl">
        <nav className="flex h-[64px] w-full items-center justify-around" aria-label="Bottom Navigation">
          {leftItems.map(item)}
          <div className="flex items-center justify-center px-1">
            <button
              type="button"
              onClick={() => onCreate(pathname)}
              aria-label="Create new item"
              title="Create new item"
              className="flex h-12 w-12 items-center justify-center rounded-2xl border border-black/20 bg-[#6366F1] text-black shadow-lg transition-all duration-300 active:scale-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6366F1]"
              style={{ boxShadow: '0 6px 20px #6366F166' }}
            >
              <Plus size={26} strokeWidth={3} className="text-black transition-transform duration-200" />
            </button>
          </div>
          {rightItems.map(item)}
        </nav>
      </div>
    </footer>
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
  const [panel, setPanel] = useState<PanelKey>(null)
  const [searchPreset, setSearchPreset] = useState<OpenSearchDetail | null>(null)
  const [sidekickFocus, setSidekickFocus] = useState<OpenObjectSidekickDetail | null>(null)
  const [online, setOnline] = useState(true)
  const { open: openLogin } = useLoginDrawer()
  const { width: railWidth, dismissNonSticky } = useNativeSidebar()
  const router = useRouter()
  const pathname = useRouterState({ select: (state) => state.location.pathname })
  const previousPathname = useRef(pathname)

  useEffect(() => {
    if (previousPathname.current === pathname) return
    previousPathname.current = pathname
    dismissNonSticky(pathname)
  }, [pathname, dismissNonSticky])

  const unreadCount = notifications.filter((item) => !item.isRead).length

  useEffect(() => {
    const stop = initSyncEngine()
    return () => {
      setSyncEnabled(false)
      stop()
    }
  }, [])

  useEffect(() => {
    setSyncEnabled(Boolean(user))
  }, [user])

  useEffect(() => {
    if (!user?.id) return
    return connectRealtime(user.id)
  }, [user?.id])

  useEffect(() => {
    if (!user?.id) return
    const userId = user.id
    let cancelled = false
    const announce = () => {
      if (cancelled) return
      void syncPreferencesFromServer(userId)
    }
    const onVisible = () => {
      if (document.visibilityState === 'visible') announce()
    }
    const unsubscribe = subscribeToLocalPreferenceChanges(userId)
    window.addEventListener('online', announce)
    window.addEventListener('focus', announce)
    window.addEventListener('kylrix:realtime:connected', announce)
    document.addEventListener('visibilitychange', onVisible)
    announce()
    return () => {
      cancelled = true
      unsubscribe()
      window.removeEventListener('online', announce)
      window.removeEventListener('focus', announce)
      window.removeEventListener('kylrix:realtime:connected', announce)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [user?.id])

  useEffect(() => {
    let timer: number | null = null
    const onRemote = (event: Event) => {
      const detail = (event as CustomEvent<RemoteRealtimeDetail | null>).detail
      if (!detail) return
      const kind = detail.kind
      if (!kind) return
      if (kind === 'preferences') {
        if (user?.id && detail.payload) applyRemotePreferences(user.id, detail.payload)
        return
      }
      if (kind === 'vault') {
        window.dispatchEvent(new CustomEvent('kylrix:vault-changed'))
        return
      }
      if (kind === 'totp') {
        window.dispatchEvent(new CustomEvent('kylrix:totp-changed'))
        return
      }
      if (kind === 'workspace') {
        if (timer !== null) window.clearTimeout(timer)
        timer = window.setTimeout(() => {
          timer = null
          void refreshShell({ force: true }).catch(() => undefined)
          void hydrateInboxConversationList().catch(() => undefined)
          void router.invalidate()
        }, 200)
      }
    }
    window.addEventListener('kylrix-remote-change', onRemote)
    return () => {
      if (timer !== null) window.clearTimeout(timer)
      window.removeEventListener('kylrix-remote-change', onRemote)
    }
  }, [router, user?.id])

  useEffect(() => {
    if (!online || !user) return
    const state = { cancelled: false }
    const isCancelled = () => state.cancelled
    void (async () => {
      const restored = await flushPendingTrashRestores()
      if (isCancelled() || restored === 0) return
      await flushPendingNow()
      if (!isCancelled()) void router.invalidate()
    })()
    return () => {
      state.cancelled = true
    }
  }, [online, user, router])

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
      const key = event.key.toLowerCase()
      if ((event.metaKey || event.ctrlKey) && (key === 'k' || key === 'f')) {
        event.preventDefault()
        setSearchPreset(null)
        setPanel('search')
      }
    }
    const onOpenSearch = (event: Event) => {
      const detail = (event as CustomEvent<OpenSearchDetail>).detail
      setSearchPreset({
        query: typeof detail.query === 'string' ? detail.query : '',
        nonce: typeof detail.nonce === 'number' ? detail.nonce : Date.now(),
      })
      setSidekickFocus(null)
      setPanel('search')
    }
    const onOpenSidekick = (event: Event) => {
      const detail = (event as CustomEvent<OpenObjectSidekickDetail>).detail
      if (!detail.targetId) return
      setSearchPreset(null)
      setSidekickFocus({
        targetType: detail.targetType,
        targetId: detail.targetId,
        title: detail.title ?? null,
        workspaceId: detail.workspaceId ?? null,
        nonce: typeof detail.nonce === 'number' ? detail.nonce : Date.now(),
      })
      setPanel('agent')
    }
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener(OPEN_SEARCH_EVENT, onOpenSearch)
    window.addEventListener(OPEN_OBJECT_SIDEKICK_EVENT, onOpenSidekick)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener(OPEN_SEARCH_EVENT, onOpenSearch)
      window.removeEventListener(OPEN_OBJECT_SIDEKICK_EVENT, onOpenSidekick)
    }
  }, [])

  const openPanel = (key: PanelKey) => {
    if (key === 'search') setSearchPreset(null)
    if (key === 'agent') setSidekickFocus(null)
    setPanel(key)
  }

  const closePanel = () => {
    setSearchPreset(null)
    setSidekickFocus(null)
    setPanel(null)
  }

  const onLogoClick = () => {
    if (!user) {
      openLogin()
      return
    }
    if (window.matchMedia('(min-width: 768px)').matches) toggle()
    else setPanel((current) => (current === 'ecosystem' ? null : 'ecosystem'))
  }

  const handleMobileCreate = (currentPath: string) => {
    if (currentPath.startsWith('/feed')) {
      window.dispatchEvent(new CustomEvent('kylrix:feed-new'))
      return
    }
    if (currentPath.startsWith('/inbox')) {
      window.dispatchEvent(new CustomEvent('kylrix:inbox-new'))
      return
    }
    if (currentPath.startsWith('/goals') || currentPath.startsWith('/goal')) {
      window.dispatchEvent(new CustomEvent('kylrix:open-create-goal'))
      void router.navigate({ to: '/goals', search: { new: true } })
      return
    }
    if (currentPath.startsWith('/events') || currentPath.startsWith('/event')) {
      window.dispatchEvent(new CustomEvent('kylrix:open-create-event'))
      void router.navigate({ to: '/events', search: { new: true } })
      return
    }
    if (currentPath.startsWith('/forms') || currentPath.startsWith('/form')) {
      void router.navigate({ to: '/forms', search: { new: true } })
      return
    }
    if (currentPath.startsWith('/totp') || currentPath.startsWith('/codes')) {
      window.dispatchEvent(new CustomEvent('kylrix:totp-add'))
      return
    }
    if (currentPath.startsWith('/vault')) {
      window.dispatchEvent(new CustomEvent('kylrix:vault-add'))
      return
    }
    void router.navigate({ to: '/ideas', search: { new: true } })
  }

  return (
    <div className="flex min-h-dvh flex-col bg-[var(--ob-canvas)] text-[var(--ob-text)]">
      <Topbar
        mode="app"
        signedIn={Boolean(user)}
        unreadCount={unreadCount}
        avatar={
          user ? (
            <IdentityAvatar
              src={user.image}
              userId={user.id}
              displayName={user.name}
              username={user.username}
              email={user.email}
              fallback={(user.name || user.email || 'U').charAt(0).toUpperCase()}
              size={38}
            />
          ) : null
        }
        onLogoClick={onLogoClick}
        onOpenSearch={() => openPanel('search')}
        onOpenNotifications={() => openPanel('notifications')}
        onOpenProfile={() => openPanel('profile')}
        onOpenAgent={() => openPanel('agent')}
      />

      <div className="h-[88px] shrink-0" aria-hidden="true" />

      <div className="flex min-h-0 flex-1">
        <aside
          data-testid="sidebar"
          className={`ob-depth-sidebar sticky top-[88px] z-10 hidden h-[calc(100dvh-88px)] shrink-0 flex-col border-r border-[var(--ob-border)] bg-[var(--ob-surface)] px-2.5 py-3 md:flex ${
            collapsed ? 'w-[72px]' : 'w-[232px]'
          }`}
        >
          <div className="pb-2">
            <WorkspaceSwitcher
              collapsed={collapsed}
              open={panel === 'workspaces'}
              onOpen={() => openPanel('workspaces')}
            />
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto">
            <NavList collapsed={collapsed} />
          </div>

          <SidebarSupportLinks collapsed={collapsed} onSponsor={() => openPanel('sponsor')} />
        </aside>

        <div
          style={{ '--rail-w': `${railWidth}px` } as React.CSSProperties}
          className="min-w-0 flex-1 transition-[margin-right] duration-300 [transition-timing-function:cubic-bezier(0.16,1,0.3,1)] md:mr-[var(--rail-w)]"
        >
          <main
            className={
              pathname === '/inbox' || pathname.startsWith('/inbox/')
                ? 'h-[calc(100dvh-88px)] w-full overflow-hidden p-0'
                : `mx-auto w-full max-w-[1200px] px-4 pt-6 sm:px-6 md:py-10 ${
                    isCoreSurface(pathname)
                      ? 'pb-[calc(96px+env(safe-area-inset-bottom))]'
                      : 'pb-[calc(24px+env(safe-area-inset-bottom))]'
                  }`
            }
          >
            <Outlet />
          </main>
        </div>
      </div>

      <MobileBottomBar pathname={pathname} onCreate={handleMobileCreate} />

      <SearchPanel
        open={panel === 'search'}
        onClose={closePanel}
        user={user}
        online={online}
        preset={searchPreset}
        onOpenAgent={() => openPanel('agent')}
      />
      <NotificationsPanel
        open={panel === 'notifications'}
        onClose={() => setPanel(null)}
        notifications={notifications}
        online={online}
        user={user}
      />
      <ProfilePanel
        open={panel === 'profile'}
        onClose={() => setPanel(null)}
        user={user}
        onOpenWorkspaces={() => setPanel('workspaces')}
      />
      <WorkspacesPanel
        open={panel === 'workspaces'}
        onClose={() => setPanel(null)}
        signedIn={Boolean(user)}
      />
      <EcosystemPanel
        open={panel === 'ecosystem'}
        onClose={() => setPanel(null)}
        signedIn={Boolean(user)}
        onOpenLogin={openLogin}
      />
      <WorkspaceCopilotPanel
        open={panel === 'agent'}
        onClose={() => {
          setSidekickFocus(null)
          setPanel(null)
        }}
        signedIn={Boolean(user)}
        focusTarget={sidekickFocus}
      />
      <SponsorPanel
        open={panel === 'sponsor'}
        onClose={() => setPanel(null)}
        signedIn={Boolean(user)}
      />
    </div>
  )
}
