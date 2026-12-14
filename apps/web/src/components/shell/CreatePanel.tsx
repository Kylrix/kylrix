import { Link } from '@tanstack/react-router'
import {
  Bot,
  CalendarDays,
  FileSpreadsheet,
  FileText,
  Plus,
  Target,
  Workflow,
} from 'lucide-react'
import { useSidebarPanel } from '../sidebar/NativeSidebar'
import { SidebarFrame } from '../sidebar/SidebarChrome'

const ITEMS = [
  { to: '/ideas', label: 'Idea', hint: 'Capture a thought or note', icon: FileText, accent: 'var(--ob-tone-pink)' },
  { to: '/goals', label: 'Goal', hint: 'Track something you want to finish', icon: Target, accent: 'var(--ob-tone-purple)' },
  { to: '/events', label: 'Event', hint: 'Plan something on a date', icon: CalendarDays, accent: 'var(--ob-tone-green)' },
  { to: '/forms', label: 'Form', hint: 'Ask questions and collect answers', icon: FileSpreadsheet, accent: 'var(--ob-tone-indigo)' },
  { to: '/flows', label: 'Flow', hint: 'Automate a sequence of steps', icon: Workflow, accent: 'var(--ob-tone-purple)' },
  { to: '/agents', label: 'Agent', hint: 'Start a working session', icon: Bot, accent: 'var(--ob-tone-amber)' },
] as const

export function CreatePanel({ open, onClose }: { open: boolean; onClose: () => void }) {
  useSidebarPanel(open, {
    key: 'create',
    width: 380,
    render: (api) => (
      <SidebarFrame
        icon={<Plus size={15} />}
        accent="#6366F1"
        title="Create"
        subtitle="What do you want to add?"
        onClose={() => {
          api.close()
          onClose()
        }}
      >
        <div className="flex flex-col gap-0.5 p-2">
          {ITEMS.map(({ to, label, hint, icon: Icon, accent }) => (
            <Link
              key={to}
              to={to}
              search={{ new: true }}
              onClick={() => {
                api.close()
                onClose()
              }}
              className="flex items-center gap-3 rounded-xl px-2.5 py-2.5 transition-colors hover:bg-white/[0.06]"
            >
              <span
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border"
                style={{
                  backgroundColor: `color-mix(in srgb, ${accent} 10%, transparent)`,
                  borderColor: `color-mix(in srgb, ${accent} 20%, transparent)`,
                  color: accent,
                }}
              >
                <Icon size={16} />
              </span>
              <span className="min-w-0">
                <span className="block text-sm font-bold text-white">{label}</span>
                <span className="block truncate text-xs text-white/45">{hint}</span>
              </span>
            </Link>
          ))}
        </div>
      </SidebarFrame>
    ),
  })
  return null
}
