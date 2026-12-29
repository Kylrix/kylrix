import { Link } from '@tanstack/react-router'
import { MessagesSquare, Rss } from 'lucide-react'

const TABS = [
  { key: 'inbox', to: '/inbox', label: 'Inbox', icon: MessagesSquare },
  { key: 'feed', to: '/feed', label: 'Feed', icon: Rss },
] as const

export function InboxSectionTabs({ active }: { active: 'inbox' | 'feed' }) {
  return (
    <nav
      aria-label="Inbox sections"
      className="flex w-fit items-center gap-1.5 rounded-2xl border-2 border-[var(--ob-border)] bg-[var(--ob-surface)] p-1.5 shadow-md select-none sm:gap-2"
    >
      {TABS.map((tab) => {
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
  )
}
