import { useEffect, useRef, useState } from 'react'
import { Link, Outlet, useRouter, useRouterState } from '@tanstack/react-router'
import {
  Bot,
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
  Tag,
  ShieldCheck,
  Target,
  Trash2,
  Workflow,
  X,
} from 'lucide-react'
import { Logo } from '../brand/Logo'
import { IdentityAvatar } from '../common/IdentityAvatar'
import { WorkspaceCopilotPanel } from '../agents/WorkspaceCopilotPanel'
import { Topbar } from './Topbar'
import { CreatePanel } from './CreatePanel'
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

const MOBILE_TABS: { to: string; label: string; icon: typeof FileText }[] = [
  { to: '/ideas', label: 'Ideas', icon: FileText },
  { to: '/goals', label: 'Goals', icon: Target },
  { to: '/events', label: 'Events', icon: CalendarDays },
  { to: '/forms', label: 'Forms', icon: FileSpreadsheet },
  { to: '/vault', label: 'Vault', icon: Lock },
]

type PanelKey =
  | 'search'
  | 'notifications'
  | 'profile'
  | 'workspaces'
  | 'create'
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

function CreateButton({
  collapsed,
  onOpen,
}: {
  collapsed: boolean
  onOpen: () => void
}) {
  return (
    <button
      type="button"
      onClick={onOpen}
      title="Create"
      aria-label="Create"
      className={
        collapsed
          ? 'mb-2 flex h-9 w-full items-center justify-center rounded-xl bg-[var(--ob-primary)] text-[var(--ob-on-primary)] transition-opacity hover:opacity-90'
          : 'mb-2 flex h-9 w-full items-center justify-center gap-2 rounded-xl bg-[var(--ob-primary)] px-3 text-sm font-semibold text-[var(--ob-on-primary)] transition-opacity hover:opacity-90'
      }
    >
      <Plus size={17} />
      {!collapsed && <span>Create</span>}
    </button>
  )
}

function MobileTabBar({ onCreate }: { onCreate: () => void }) {
  const base =
    'flex flex-1 flex-col items-center gap-1 rounded-xl px-1 py-1.5 text-[10px] font-medium text-[var(--ob-text-muted)]'
  const active = `${base} text-[var(--ob-text-strong)]`

  return (
    <>
      <button
        type="button"
        onClick={onCreate}
        aria-label="Create"
        className="fixed bottom-[calc(80px+env(safe-area-inset-bottom))] right-4 z-30 flex h-12 w-12 items-center justify-center rounded-full bg-[var(--ob-primary)] text-[var(--ob-on-primary)] shadow-2xl transition-transform active:scale-95 lg:hidden"
      >
        <Plus size={22} />
      </button>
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
    </>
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
    if (window.matchMedia('(min-width: 1024px)').matches) toggle()
    else setMobileOpen(true)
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
          className={`ob-depth-sidebar sticky top-[88px] z-10 hidden h-[calc(100dvh-88px)] shrink-0 flex-col border-r border-white/[0.18] bg-[var(--ob-surface)] px-2.5 py-3 lg:flex ${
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
          <CreateButton collapsed={collapsed} onOpen={() => openPanel('create')} />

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
            <div className="ob-depth-sidebar relative flex h-full w-[264px] flex-col border-r border-white/[0.18] bg-[var(--ob-surface)] px-3 py-3">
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
              <WorkspaceSwitcher
                collapsed={false}
                open={panel === 'workspaces'}
                onOpen={() => openPanel('workspaces')}
              />
              <div className="mt-2">
                <CreateButton collapsed={false} onOpen={() => openPanel('create')} />
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto">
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
          <main className="mx-auto w-full max-w-[1200px] px-4 pb-24 py-6 sm:px-6 md:py-10 lg:pb-10">
            <Outlet />
          </main>
        </div>
      </div>

      <MobileTabBar onCreate={() => openPanel('create')} />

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
      <CreatePanel open={panel === 'create'} onClose={() => setPanel(null)} />
    </div>
  )
}
