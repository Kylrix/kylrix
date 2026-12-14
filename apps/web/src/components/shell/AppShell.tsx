import { useEffect, useRef, useState } from 'react'
import { Link, Outlet, useRouter, useRouterState } from '@tanstack/react-router'
import {
  CalendarDays,
  FileSpreadsheet,
  FileText,
  GitBranch,
  Heart,
  Lock,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Settings,
  ShieldCheck,
  Target,
  X,
} from 'lucide-react'
import { Logo } from '../brand/Logo'
import { IdentityAvatar } from '../common/IdentityAvatar'
import { WorkspaceCopilotPanel } from '../agents/WorkspaceCopilotPanel'
import { Topbar } from './Topbar'
import { NotificationsPanel } from './NotificationsPanel'
import { ProfilePanel } from './ProfilePanel'
import { SearchPanel } from './SearchPanel'
import { WorkspacesPanel } from './WorkspacesPanel'
import { useLoginDrawer } from '../auth/LoginDrawerProvider'
import { useNativeSidebar } from '../sidebar/NativeSidebar'
import { WorkspaceSwitcher } from '../workspace/WorkspaceSwitcher'
import { flushPendingTrashRestores } from '../../lib/offline/trash-restore-queue'
import { initSyncEngine, setSyncEnabled } from '../../lib/local-first/sync'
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
  { to: '/forms', label: 'Forms', icon: FileSpreadsheet },
  { to: '/goals', label: 'Goals', icon: Target },
  { to: '/events', label: 'Events', icon: CalendarDays },
  { to: '/vault', label: 'Vault', icon: Lock },
  { to: '/totp', label: 'TOTPs', icon: ShieldCheck },
  { to: '/settings', label: 'Settings', icon: Settings },
]

const COLLAPSE_KEY = 'kylrix_sidebar_collapsed'

type PanelKey =
  | 'search'
  | 'notifications'
  | 'profile'
  | 'workspaces'
  | 'agent'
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
  const base = `group flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)] ${
    collapsed ? 'justify-center px-0' : ''
  }`
  const active = `${base} bg-[var(--ob-chip)] text-[var(--ob-text-strong)] shadow-[inset_2px_0_0_var(--ob-primary),0_3px_10px_-4px_rgba(0,0,0,0.9)]`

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

function isCoreSurface(pathname: string) {
  if (pathname.startsWith('/vault/reset')) return false
  if (pathname.startsWith('/vault/totp') || pathname.startsWith('/totp')) return true
  if (pathname.startsWith('/vault') || pathname.startsWith('/credentials')) return true
  return (
    pathname.startsWith('/ideas') ||
    pathname.startsWith('/idea') ||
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
  if (!isCoreSurface(pathname)) return null
  const currentTab = pathname.startsWith('/ideas') ||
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
        : pathname.startsWith('/totp')
          ? 'vault'
          : pathname.startsWith('/settings')
            ? 'settings'
            : null

  const leftItems = [
    { key: 'idea', to: '/ideas', label: 'Ideas', icon: FileText },
    { key: 'goal', to: '/goals', label: 'Goals', icon: Target },
  ] as const
  const rightItems = [
    { key: 'vault', to: '/vault', label: 'Vault', icon: Lock },
    { key: 'settings', to: '/settings', label: 'Settings', icon: Settings },
  ] as const
  const item = (entry: (typeof leftItems)[number] | (typeof rightItems)[number]) => {
    const Icon = entry.icon
    const isSelected = currentTab === entry.key
    return (
      <Link
        key={entry.key}
        to={entry.to}
        aria-current={isSelected ? 'page' : undefined}
        className="group flex h-full flex-1 flex-col items-center justify-center rounded-xl py-1 transition-transform active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6366F1]"
        style={{ color: isSelected ? '#6366F1' : '#FFFFFF' }}
      >
        <div className="relative flex items-center justify-center transition-all">
          <Icon
            size={22}
            strokeWidth={isSelected ? 2.3 : 1.8}
            style={{
              color: isSelected ? '#6366F1' : '#FFFFFF',
              filter: isSelected ? 'drop-shadow(0 0 6px #6366F180)' : undefined,
            }}
          />
          {isSelected && (
            <span className="absolute -bottom-1.5 h-1.5 w-1.5 rounded-full bg-[#6366F1]" />
          )}
        </div>
        <span
          className="mt-1 text-[10px] font-bold tracking-tight [font-family:var(--font-satoshi)]"
          style={{ color: isSelected ? '#6366F1' : '#FFFFFF' }}
        >
          {entry.label}
        </span>
      </Link>
    )
  }

  return (
    <footer
      className="pointer-events-auto fixed inset-x-0 bottom-0 z-[1300] block select-none md:hidden"
      style={{ touchAction: 'manipulation' }}
    >
      <div className="w-full rounded-t-[24px] border-t-2 border-white/30 bg-black px-2 pt-1 pb-[max(0.5rem,env(safe-area-inset-bottom))] shadow-2xl">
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
  const [mobileOpen, setMobileOpen] = useState(false)
  const [panel, setPanel] = useState<PanelKey>(null)
  const [online, setOnline] = useState(true)
  const { open: openLogin } = useLoginDrawer()
  const { width: railWidth, dismissNonSticky } = useNativeSidebar()
  const router = useRouter()
  const pathname = useRouterState({ select: (state) => state.location.pathname })
  const previousPathname = useRef(pathname)

  useEffect(() => {
    if (previousPathname.current === pathname) return
    previousPathname.current = pathname
    dismissNonSticky()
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
    let timer: number | null = null
    const onSynced = () => {
      if (timer !== null) window.clearTimeout(timer)
      timer = window.setTimeout(() => {
        timer = null
        void router.invalidate()
      }, 150)
    }
    window.addEventListener('kylrix-local-synced', onSynced)
    return () => {
      if (timer !== null) window.clearTimeout(timer)
      window.removeEventListener('kylrix-local-synced', onSynced)
    }
  }, [router])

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
        setPanel('search')
      }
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

  const openPanel = (key: PanelKey) => {
    setMobileOpen(false)
    setPanel(key)
  }

  const onLogoClick = () => {
    if (!user) {
      openLogin()
      return
    }
    if (window.matchMedia('(min-width: 768px)').matches) toggle()
    else setMobileOpen(true)
  }

  const handleMobileCreate = (currentPath: string) => {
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
    if (currentPath.startsWith('/totp')) {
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
          className={`ob-depth-sidebar sticky top-[88px] z-10 hidden h-[calc(100dvh-88px)] shrink-0 flex-col border-r border-white/[0.18] bg-[var(--ob-surface)] px-2.5 py-3 md:flex ${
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
          <div className="fixed inset-0 top-[88px] z-40 md:hidden">
            <button
              type="button"
              aria-label="Close menu"
              className="absolute inset-0 bg-black/50"
              onClick={() => setMobileOpen(false)}
            />
            <div className="animate-slide-up absolute inset-x-0 bottom-0 flex max-h-[calc(100dvh-100px)] flex-col rounded-t-[28px] border-t border-white/[0.14] bg-[var(--ob-surface)] px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3 shadow-[0_-24px_60px_rgba(0,0,0,0.75)]">
              <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-white/20" />
              <div className="flex items-center justify-between px-1.5 pb-3">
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
              <WorkspaceSwitcher
                collapsed={false}
                open={panel === 'workspaces'}
                onOpen={() => openPanel('workspaces')}
              />
              <div className="min-h-0 flex-1 overflow-y-auto pt-2">
                <NavList collapsed={false} onNavigate={() => setMobileOpen(false)} />
              </div>
              <SidebarSupportLinks collapsed={false} onNavigate={() => setMobileOpen(false)} />
            </div>
          </div>
        )}

        <div
          style={{ '--rail-w': `${railWidth}px` } as React.CSSProperties}
          className="min-w-0 flex-1 transition-[margin-right] duration-300 [transition-timing-function:cubic-bezier(0.16,1,0.3,1)] md:mr-[var(--rail-w)]"
        >
          <main
            className={`mx-auto w-full max-w-[1200px] px-4 pt-6 sm:px-6 md:py-10 ${
              isCoreSurface(pathname)
                ? 'pb-[calc(96px+env(safe-area-inset-bottom))]'
                : 'pb-[calc(24px+env(safe-area-inset-bottom))]'
            }`}
          >
            <Outlet />
          </main>
        </div>
      </div>

      <MobileBottomBar pathname={pathname} onCreate={handleMobileCreate} />

      <SearchPanel
        open={panel === 'search'}
        onClose={() => setPanel(null)}
        user={user}
        online={online}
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
      <WorkspaceCopilotPanel
        open={panel === 'agent'}
        onClose={() => setPanel(null)}
        signedIn={Boolean(user)}
      />
    </div>
  )
}
