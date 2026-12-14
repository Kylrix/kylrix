import { Link } from '@tanstack/react-router'
import {
  CalendarDays,
  FileSpreadsheet,
  FileText,
  Plus,
  Target,
  Workflow,
} from 'lucide-react'
import { Panel } from './Panel'

const ITEMS = [
  { to: '/ideas', label: 'Idea', hint: 'Capture a thought or note', icon: FileText },
  { to: '/goals', label: 'Goal', hint: 'Track something you want to finish', icon: Target },
  { to: '/events', label: 'Event', hint: 'Plan something on a date', icon: CalendarDays },
  { to: '/forms', label: 'Form', hint: 'Ask questions and collect answers', icon: FileSpreadsheet },
  { to: '/flows', label: 'Flow', hint: 'Automate a sequence of steps', icon: Workflow },
] as const

export function CreatePanel({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Panel open={open} onClose={onClose} title="Create" icon={<Plus size={16} />} width={360}>
      <div className="flex flex-col gap-0.5 p-2">
        {ITEMS.map(({ to, label, hint, icon: Icon }) => (
          <Link
            key={to}
            to={to}
            search={{ new: true }}
            onClick={onClose}
            className="flex items-center gap-3 rounded-xl px-3 py-2.5 transition-colors hover:bg-[var(--ob-hover)]"
          >
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--ob-chip)] text-[var(--ob-text-subtle)]">
              <Icon size={16} />
            </span>
            <span className="min-w-0">
              <span className="block text-sm font-semibold text-[var(--ob-text-strong)]">
                {label}
              </span>
              <span className="block truncate text-xs text-[var(--ob-text-muted)]">{hint}</span>
            </span>
          </Link>
        ))}
      </div>
    </Panel>
  )
}
