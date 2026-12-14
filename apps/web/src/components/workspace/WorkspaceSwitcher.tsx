import { ChevronDown, Home, Sparkles } from 'lucide-react'
import { useWorkspace } from './WorkspaceProvider'

export function WorkspaceSwitcher({
  collapsed,
  onOpen,
}: {
  collapsed: boolean
  onOpen: () => void
}) {
  const { active } = useWorkspace()
  const label = active?.name ?? 'Personal'

  return (
    <button
      type="button"
      onClick={onOpen}
      aria-haspopup="dialog"
      aria-label={`Workspace: ${label}. Open workspace switcher.`}
      className={`flex w-full items-center gap-2.5 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-2.5 py-2 text-left transition-colors hover:bg-[var(--ob-hover)] ${
        collapsed ? 'justify-center px-0' : ''
      }`}
    >
      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[var(--ob-primary)]/15 text-[var(--ob-primary)]">
        {active?.isAgentic ? <Sparkles size={15} /> : <Home size={15} />}
      </span>
      {!collapsed && (
        <>
          <span className="min-w-0 flex-1">
            <span className="block text-[10px] font-medium tracking-wider uppercase text-[var(--ob-text-subtle)]">
              Workspace
            </span>
            <span className="block truncate text-sm font-semibold text-[var(--ob-text-strong)]">
              {label}
            </span>
          </span>
          <ChevronDown size={14} className="text-[var(--ob-text-subtle)]" />
        </>
      )}
    </button>
  )
}
