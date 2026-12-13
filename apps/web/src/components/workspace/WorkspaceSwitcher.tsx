import { useEffect, useRef, useState } from 'react'
import { Check, ChevronDown, Home, Sparkles } from 'lucide-react'
import { useWorkspace } from './WorkspaceProvider'

export function WorkspaceSwitcher({ collapsed }: { collapsed: boolean }) {
  const { workspaces, active, setActive } = useWorkspace()
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onPointerDown = (event: PointerEvent) => {
      if (!ref.current?.contains(event.target as Node)) setOpen(false)
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false)
    }
    window.addEventListener('pointerdown', onPointerDown)
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('pointerdown', onPointerDown)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [open])

  const label = active?.name ?? 'Personal'

  return (
    <div ref={ref} className="relative w-full">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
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

      {open && (
        <div
          role="menu"
          className="absolute left-0 top-full z-30 mt-2 max-h-80 w-64 overflow-y-auto rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface-raised)] p-1 shadow-xl"
        >
          <button
            type="button"
            role="menuitemradio"
            aria-checked={!active}
            onClick={() => {
              setActive(null)
              setOpen(false)
            }}
            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-sm text-[var(--ob-text)] transition-colors hover:bg-[var(--ob-hover)]"
          >
            <Home size={15} className="text-[var(--ob-text-muted)]" />
            <span className="flex-1 text-left">Personal</span>
            {!active && <Check size={14} className="text-[var(--ob-primary)]" />}
          </button>

          {workspaces.map((workspace) => {
            const isActive = active?.id === workspace.id
            return (
              <button
                key={workspace.id}
                type="button"
                role="menuitemradio"
                aria-checked={isActive}
                onClick={() => {
                  setActive(workspace.id)
                  setOpen(false)
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-sm text-[var(--ob-text)] transition-colors hover:bg-[var(--ob-hover)]"
              >
                {workspace.isAgentic ? (
                  <Sparkles size={15} className="text-[var(--ob-text-muted)]" />
                ) : (
                  <Home size={15} className="text-[var(--ob-text-muted)]" />
                )}
                <span className="flex-1 truncate text-left">{workspace.name}</span>
                {workspace.role === 'member' && (
                  <span className="text-[10px] font-medium uppercase text-[var(--ob-text-subtle)]">
                    Shared
                  </span>
                )}
                {isActive && <Check size={14} className="text-[var(--ob-primary)]" />}
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}
