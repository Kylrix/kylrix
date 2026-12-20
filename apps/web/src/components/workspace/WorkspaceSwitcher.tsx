import { Bot, ChevronDown } from 'lucide-react'
import { useWorkspace } from './WorkspaceProvider'

export function WorkspaceSwitcher({
  collapsed,
  open = false,
  onOpen,
}: {
  collapsed: boolean
  open?: boolean
  onOpen: () => void
}) {
  const { active, defaultWorkspaceName } = useWorkspace()
  const label = active?.name ?? defaultWorkspaceName
  const accent = active?.isAgentic ? 'var(--ob-tone-indigo-soft)' : 'var(--ob-tone-amber)'
  const subtitle = active?.isAgentic
    ? 'Agent workspace'
    : !active
      ? 'Personal workspace'
      : active.isPersonal
        ? active.role === 'owner'
          ? 'Personal workspace'
          : 'Shared personal workspace'
        : 'Workspace'

  return (
    <button
      type="button"
      onClick={onOpen}
      aria-haspopup="dialog"
      aria-expanded={open}
      aria-label={`Workspace: ${label}. Open workspace switcher.`}
      className={`flex w-full min-w-0 items-center justify-between gap-2 rounded-xl border text-left transition-all ${
        collapsed ? 'justify-center p-1' : 'px-2.5 py-2'
      } ${
        open
          ? 'border-white/[0.16] bg-[#161412]'
          : 'border-white/[0.08] bg-white/[0.04] hover:border-white/[0.18] hover:bg-[#161412]'
      }`}
    >
      <span className={`flex min-w-0 items-center gap-2.5 ${collapsed ? '' : 'flex-1'}`}>
        <span
          className="grid h-7 w-7 shrink-0 place-items-center rounded-lg text-[0.8rem] font-black"
          style={{ backgroundColor: `color-mix(in srgb, ${accent} 15%, transparent)`, color: accent }}
        >
          {active?.isAgentic ? (
            <Bot size={14} color={accent} />
          ) : (
            (label || 'W').charAt(0).toUpperCase()
          )}
        </span>
        {!collapsed && (
          <span className="min-w-0 flex-1 overflow-hidden text-left">
            <span className="block truncate text-[0.82rem] font-extrabold leading-tight text-[var(--ob-text-strong)]">
              {label}
            </span>
            <span className="block truncate text-[0.68rem] font-semibold leading-tight text-[var(--ob-text-strong)] opacity-60">
              {subtitle}
            </span>
          </span>
        )}
      </span>
      {!collapsed && (
        <ChevronDown
          size={15}
          className={`shrink-0 text-[var(--ob-text-strong)] opacity-70 transition-transform ${
            open ? 'rotate-180' : ''
          }`}
        />
      )}
    </button>
  )
}
