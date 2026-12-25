import { Link } from '@tanstack/react-router'
import { MessageSquare, Rss } from 'lucide-react'

const TABS = [
  { key: 'inbox', to: '/inbox', label: 'Inbox', icon: MessageSquare },
  { key: 'feed', to: '/feed', label: 'Feed', icon: Rss },
] as const

export function InboxSectionTabs({ active }: { active: 'inbox' | 'feed' }) {
  return (
    <nav
      aria-label="Inbox sections"
      className="flex w-fit items-center gap-1 rounded-xl border border-white/20 bg-[var(--ob-surface)] p-1 select-none"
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
            className={`flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-extrabold transition-all ${
              isActive
                ? 'border-[#6366F1] bg-[#6366F1] text-white shadow-[0_4px_12px_rgba(99,102,241,0.25)]'
                : 'border-white/10 bg-[var(--ob-canvas)] text-white hover:border-white/30'
            }`}
          >
            <Icon size={14} className="shrink-0" />
            <span>{tab.label}</span>
          </Link>
        )
      })}
    </nav>
  )
}
