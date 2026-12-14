import { useState } from 'react'
import { Link, useRouter } from '@tanstack/react-router'
import { Check, Home, Plus, Sparkles, Users } from 'lucide-react'
import { Panel } from './Panel'
import { useLoginDrawer } from '../auth/LoginDrawerProvider'
import { createWorkspace } from '../../server/workspaces'
import { useWorkspace } from '../workspace/WorkspaceProvider'

export function WorkspacesPanel({
  open,
  onClose,
  signedIn,
}: {
  open: boolean
  onClose: () => void
  signedIn: boolean
}) {
  const { workspaces, active, setActive } = useWorkspace()
  const { open: openLogin } = useLoginDrawer()
  const router = useRouter()
  const [creating, setCreating] = useState(false)
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const choose = (id: string | null) => {
    setActive(id)
    onClose()
  }

  const submitCreate = async (event: React.FormEvent) => {
    event.preventDefault()
    const trimmed = name.trim()
    if (!trimmed || busy) return
    setError(null)
    if (!signedIn) {
      setCreating(false)
      onClose()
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
      onClose()
    } catch {
      setError('Workspaces need a connection. Try again when you are back online.')
    } finally {
      setBusy(false)
    }
  }

  const row =
    'flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm text-[var(--ob-text)] transition-colors hover:bg-[var(--ob-hover)]'

  return (
    <Panel
      open={open}
      onClose={onClose}
      title="Workspaces"
      subtitle="Everything you create lands in the active workspace."
      icon={<Users size={16} />}
      width={380}
    >
      <div className="flex flex-col gap-0.5 p-2">
        <button type="button" onClick={() => choose(null)} className={row}>
          <Home size={16} className="text-[var(--ob-text-muted)]" />
          <span className="flex-1 text-left">Personal</span>
          {!active && <Check size={15} className="text-[var(--ob-primary)]" />}
        </button>

        {workspaces.map((workspace) => {
          const isActive = active?.id === workspace.id
          return (
            <button
              key={workspace.id}
              type="button"
              onClick={() => choose(workspace.id)}
              className={row}
            >
              {workspace.isAgentic ? (
                <Sparkles size={16} className="text-[var(--ob-text-muted)]" />
              ) : (
                <Home size={16} className="text-[var(--ob-text-muted)]" />
              )}
              <span className="flex-1 truncate text-left">{workspace.name}</span>
              {workspace.role === 'member' && (
                <span className="text-[10px] font-medium uppercase text-[var(--ob-text-subtle)]">
                  Shared
                </span>
              )}
              {isActive && <Check size={15} className="text-[var(--ob-primary)]" />}
            </button>
          )
        })}
      </div>

      <div className="border-t border-[var(--ob-border)] p-3">
        {creating ? (
          <form onSubmit={submitCreate} className="flex flex-col gap-2">
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Workspace name"
              autoFocus
              maxLength={120}
              className="h-10 w-full rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 text-sm text-[var(--ob-text)] outline-none placeholder:text-[var(--ob-text-subtle)] focus:border-[var(--ob-primary)]"
            />
            {error && <p className="text-[11px] text-[var(--ob-danger)]">{error}</p>}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCreating(false)}
                className="rounded-lg px-3 py-1.5 text-xs font-medium text-[var(--ob-text-muted)] hover:bg-[var(--ob-hover)]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy || !name.trim()}
                className="rounded-lg bg-[var(--ob-primary)] px-3 py-1.5 text-xs font-semibold text-[var(--ob-on-primary)] disabled:opacity-40"
              >
                {busy ? 'Creating…' : 'Create'}
              </button>
            </div>
          </form>
        ) : (
          <button
            type="button"
            onClick={() => {
              setCreating(true)
              setError(null)
            }}
            className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-sm text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)]"
          >
            <Plus size={16} />
            New workspace
          </button>
        )}

        <Link
          to="/settings"
          search={{ tab: 'workspace' }}
          onClick={onClose}
          className="mt-1 block px-3 py-1 text-[11px] font-medium text-[var(--ob-primary)] hover:underline"
        >
          Manage workspaces and members
        </Link>
      </div>
    </Panel>
  )
}
