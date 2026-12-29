import { Link } from '@tanstack/react-router'
import { Lock, ShieldCheck } from 'lucide-react'

const TABS = [
  { key: 'vault', to: '/vault', label: 'Vault', icon: Lock },
  { key: 'codes', to: '/codes', label: 'Auth codes', icon: ShieldCheck },
] as const

export function VaultSectionTabs({ active }: { active: 'vault' | 'codes' }) {
  return (
    <nav
      aria-label="Vault sections"
      className="flex w-fit items-center gap-1 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-1 select-none"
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
            className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-2 text-xs font-extrabold transition-all sm:px-3 sm:py-1.5 ${
              isActive
                ? 'border-[var(--ob-primary)] bg-[var(--ob-primary)] text-white shadow-[0_4px_12px_rgba(99,102,241,0.25)]'
                : 'border-[var(--ob-border)] bg-[var(--ob-canvas)] text-white hover:border-[var(--ob-border-strong)]'
            }`}
          >
            <Icon size={14} className="shrink-0" />
            <span className="hidden sm:inline">{tab.label}</span>
          </Link>
        )
      })}
    </nav>
  )
}
