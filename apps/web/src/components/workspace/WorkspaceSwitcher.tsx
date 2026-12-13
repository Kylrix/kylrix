import { useEffect, useRef, useState } from 'react'
import { useRouter } from '@tanstack/react-router'
import { Check, ChevronDown, Home, Plus, Sparkles } from 'lucide-react'
import { useLoginDrawer } from '../auth/LoginDrawerProvider'
import { createWorkspace } from '../../server/workspaces'
import { useWorkspace } from './WorkspaceProvider'

export function WorkspaceSwitcher({
  collapsed,
  signedIn,
}: {
  collapsed: boolean
  signedIn: boolean
}) {
  const { workspaces, active, setActive } = useWorkspace()
  const { open: openLogin } = useLoginDrawer()
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [creating, setCreating] = useState(false)
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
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

  const submitCreate = async (event: React.FormEvent) => {
    event.preventDefault()
    const trimmed = name.trim()
    if (!trimmed || busy) return
    setError(null)
    if (!signedIn) {
      setCreating(false)
      setOpen(false)
      openLogin()
      return
    }
    setBusy(true)
    try {
      const { id } = await createWorkspace({ data: { name: trimmed } })
      await router.invalidate()
      setActive(id)
      setName('')
      setCreating(false)
      setOpen(false)
    } catch {
      setError('Workspaces need a connection. Try again when you are back online.')
    } finally {
      setBusy(false)
    }
  }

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

          <div className="mt-1 border-t border-[var(--ob-border)] pt-1">
            {creating ? (
              <form onSubmit={submitCreate} className="flex flex-col gap-1 px-1 py-1">
                <div className="flex items-center gap-1.5">
                  <input
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                    placeholder="Workspace name"
                    autoFocus
                    maxLength={120}
                    className="h-8 min-w-0 flex-1 rounded-lg border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-2.5 text-sm text-[var(--ob-text)] outline-none placeholder:text-[var(--ob-text-subtle)] focus:border-[var(--ob-primary)]"
                  />
                  <button
                    type="submit"
                    disabled={busy || !name.trim()}
                    className="h-8 rounded-lg bg-[var(--ob-primary)] px-2.5 text-xs font-semibold text-[var(--ob-on-primary)] disabled:opacity-40"
                  >
                    {busy ? '…' : 'Create'}
                  </button>
                </div>
                {error && <p className="px-0.5 text-[11px] text-[var(--ob-danger)]">{error}</p>}
              </form>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setCreating(true)
                  setError(null)
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-sm text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)]"
              >
                <Plus size={15} />
                <span className="flex-1 text-left">New workspace</span>
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
