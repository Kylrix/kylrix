import type { ReactNode } from 'react'
import { Link } from '@tanstack/react-router'
import { CalendarDays, FileSpreadsheet, FileText, GitFork, Target } from 'lucide-react'

const SWITCHERS = {
  ideas: [
    { key: 'ideas', to: '/ideas', label: 'Ideas', icon: FileText },
    { key: 'forms', to: '/forms', label: 'Forms', icon: FileSpreadsheet },
  ],
  goals: [
    { key: 'goals', to: '/goals', label: 'Goals', icon: Target },
    { key: 'events', to: '/events', label: 'Events', icon: CalendarDays },
  ],
} as const

export function EntitySwitchHeader({
  group,
  active,
  title,
  action,
}: {
  group: 'ideas' | 'goals'
  active: 'ideas' | 'forms' | 'goals' | 'events'
  title: string
  action?: ReactNode
}) {
  return (
    <div className="mb-6 flex w-full flex-wrap items-center justify-between gap-3">
      <h1 className="sr-only">{title}</h1>
      <nav
        aria-label="Switch section"
        className="flex w-fit items-center gap-1.5 rounded-2xl border-2 border-[var(--ob-border)] bg-[var(--ob-surface)] p-1.5 shadow-md select-none sm:gap-2"
      >
        {SWITCHERS[group].map((tab) => {
          const Icon = tab.icon
          const isActive = active === tab.key
          return (
            <Link
              key={tab.key}
              to={tab.to}
              aria-current={isActive ? 'page' : undefined}
              aria-label={tab.label}
              className={`flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-extrabold transition-all sm:px-5 sm:py-2.5 ${
                isActive
                  ? 'border-[var(--ob-primary)] bg-[var(--ob-primary)] text-white shadow-[0_4px_12px_rgba(99,102,241,0.25)]'
                  : 'border-[var(--ob-border)] bg-[var(--ob-canvas)] text-white hover:border-[var(--ob-border-strong)]'
              }`}
            >
              <Icon size={15} className="shrink-0" />
              <span className="hidden sm:inline">{tab.label}</span>
            </Link>
          )
        })}
      </nav>
      <div className="flex items-center gap-2">
        <Link
          to="/flows"
          title="Automations & Flows"
          aria-label="Flows"
          className="relative inline-flex items-center justify-center rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-2.5 text-white shadow-sm transition-all hover:border-[var(--ob-border-strong)] hover:text-white active:scale-95"
        >
          <GitFork size={16} className="text-white" />
        </Link>
        {action}
      </div>
    </div>
  )
}
