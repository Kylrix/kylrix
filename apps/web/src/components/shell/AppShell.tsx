import { useEffect, useState } from 'react'
import { Link, Outlet } from '@tanstack/react-router'
import {
  CalendarDays,
  ChevronDown,
  FileSpreadsheet,
  FileText,
  Lock,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  ShieldCheck,
  Sparkles,
  Target,
  UserRound,
  X,
} from 'lucide-react'
import { ThemeMenu } from './ThemeMenu'

type NavItem = {
  to: string
  label: string
  icon: typeof FileText
  exact?: boolean
}

const NAV_ITEMS: NavItem[] = [
  { to: '/', label: 'Ideas', icon: FileText, exact: true },
  { to: '/forms', label: 'Forms', icon: FileSpreadsheet },
  { to: '/goals', label: 'Goals', icon: Target },
  { to: '/events', label: 'Events', icon: CalendarDays },
  { to: '/vault', label: 'Vault', icon: Lock },
  { to: '/vault/totp', label: 'TOTPs', icon: ShieldCheck },
  { to: '/settings', label: 'Settings', icon: Settings },
]

const COLLAPSE_KEY = 'kylrix_sidebar_collapsed'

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

function WorkspaceChip({ collapsed }: { collapsed: boolean }) {
  return (
    <button
      type="button"
      className={`flex w-full items-center gap-2.5 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-2.5 py-2 text-left transition-colors hover:bg-[var(--ob-hover)] ${
        collapsed ? 'justify-center px-0' : ''
      }`}
    >
      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[var(--ob-primary)]/15 text-[var(--ob-primary)]">
        <Sparkles size={15} />
      </span>
      {!collapsed && (
        <>
          <span className="min-w-0 flex-1">
            <span className="block text-[10px] font-medium tracking-wider uppercase text-[var(--ob-text-subtle)]">
              Workspace
            </span>
            <span className="block truncate text-sm font-semibold text-[var(--ob-text-strong)]">
              Personal
            </span>
          </span>
          <ChevronDown size={14} className="text-[var(--ob-text-subtle)]" />
        </>
      )}
    </button>
  )
}

export function AppShell() {
  const { collapsed, toggle } = useSidebarCollapsed()
  const [mobileOpen, setMobileOpen] = useState(false)

  useEffect(() => {
    if (!mobileOpen) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMobileOpen(false)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [mobileOpen])

  return (
    <div className="flex min-h-dvh bg-[var(--ob-canvas)] text-[var(--ob-text)]">
      <aside
        className={`sticky top-0 hidden h-dvh shrink-0 flex-col border-r border-[var(--ob-border)] bg-[var(--ob-panel)] px-2.5 py-3 lg:flex ${
          collapsed ? 'w-[72px]' : 'w-[232px]'
        }`}
      >
        <div className={`flex items-center gap-2 px-1.5 pb-4 ${collapsed ? 'justify-center' : ''}`}>
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[var(--ob-primary)] text-sm font-bold text-[var(--ob-on-primary)]">
            K
          </span>
          {!collapsed && (
            <span className="text-base font-semibold tracking-tight text-[var(--ob-text-strong)]">
              Kylrix
            </span>
          )}
        </div>

        <div className="pb-3">
          <WorkspaceChip collapsed={collapsed} />
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto">
          <NavList collapsed={collapsed} />
        </div>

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
        <div className="fixed inset-0 z-40 lg:hidden">
          <button
            type="button"
            aria-label="Close menu"
            className="absolute inset-0 bg-black/50"
            onClick={() => setMobileOpen(false)}
          />
          <div className="relative flex h-full w-[264px] flex-col border-r border-[var(--ob-border)] bg-[var(--ob-panel)] px-3 py-3">
            <div className="flex items-center justify-between px-1.5 pb-4">
              <span className="text-base font-semibold tracking-tight text-[var(--ob-text-strong)]">
                Kylrix
              </span>
              <button
                type="button"
                aria-label="Close menu"
                onClick={() => setMobileOpen(false)}
                className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--ob-text-muted)] hover:bg-[var(--ob-hover)]"
              >
                <X size={17} />
              </button>
            </div>
            <WorkspaceChip collapsed={false} />
            <div className="mt-3 min-h-0 flex-1 overflow-y-auto">
              <NavList collapsed={false} onNavigate={() => setMobileOpen(false)} />
            </div>
          </div>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-14 items-center gap-2 border-b border-[var(--ob-border)] bg-[var(--ob-canvas)]/95 px-3 backdrop-blur sm:px-5">
          <button
            type="button"
            aria-label="Open menu"
            onClick={() => setMobileOpen(true)}
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] lg:hidden"
          >
            <Menu size={17} />
          </button>
          <div className="hidden min-w-0 flex-1 items-center gap-2 sm:flex">
            <span className="truncate text-sm font-medium text-[var(--ob-text-muted)]">
              Personal workspace
            </span>
          </div>
          <div className="flex-1 sm:hidden" />
          <div className="flex items-center gap-1.5">
            <ThemeMenu />
            <button
              type="button"
              aria-label="Account"
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)]"
            >
              <UserRound size={16} />
            </button>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1200px] flex-1 px-4 py-6 sm:px-6 md:py-10">
          <Outlet />
        </main>
      </div>
    </div>
  )
}
