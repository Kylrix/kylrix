import { useState } from 'react'
import { Link, useRouter } from '@tanstack/react-router'
import { Check, Home, Plus, Sparkles, Users } from 'lucide-react'
import type { SidebarLayerApi } from '../sidebar/NativeSidebar'
import { useSidebarPanel } from '../sidebar/NativeSidebar'
import { SIDEBAR_INPUT, SidebarFrame } from '../sidebar/SidebarChrome'
import { useLoginDrawer } from '../auth/LoginDrawerProvider'
import { createWorkspace } from '../../server/workspaces'
import { useWorkspace } from '../workspace/WorkspaceProvider'

function WorkspacesPanelContent({
  api,
  signedIn,
}: {
  api: SidebarLayerApi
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
    api.close()
  }

  const submitCreate = async (event: React.FormEvent) => {
    event.preventDefault()
    const trimmed = name.trim()
    if (!trimmed || busy) return
    setError(null)
    if (!signedIn) {
      setCreating(false)
      api.close()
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
      api.close()
    } catch {
      setError('Workspaces need a connection. Try again when you are back online.')
    } finally {
      setBusy(false)
    }
  }

  const row =
    'flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm text-white/75 transition-colors hover:bg-white/[0.06] hover:text-white'

  return (
    <SidebarFrame
      icon={<Users size={15} />}
      accent="#6366F1"
      title="Workspaces"
      subtitle="Everything you create lands in the active workspace."
      onClose={() => api.close()}
    >
      <div className="flex flex-col gap-0.5 p-2">
        <button type="button" onClick={() => choose(null)} className={row}>
          <Home size={16} className="text-white/40" />
          <span className="flex-1 text-left">Personal</span>
          {!active && <Check size={15} className="text-[#818CF8]" />}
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
                <Sparkles size={16} className="text-white/40" />
              ) : (
                <Home size={16} className="text-white/40" />
              )}
              <span className="flex-1 truncate text-left">{workspace.name}</span>
              {workspace.role === 'member' && (
                <span className="text-[10px] font-bold uppercase text-white/35">Shared</span>
              )}
              {isActive && <Check size={15} className="text-[#818CF8]" />}
            </button>
          )
        })}
      </div>

      <div className="border-t border-white/5 p-3">
        {creating ? (
          <form onSubmit={submitCreate} className="flex flex-col gap-2">
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Workspace name"
              autoFocus
              maxLength={120}
              className={SIDEBAR_INPUT}
            />
            {error && <p className="text-[11px] text-red-400">{error}</p>}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCreating(false)}
                className="rounded-lg px-3 py-1.5 text-xs font-bold text-white/50 hover:bg-white/[0.06] hover:text-white"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy || !name.trim()}
                className="rounded-lg bg-[#6366F1] px-3 py-1.5 text-xs font-extrabold text-white disabled:opacity-40"
              >
                {busy ? 'Creating...' : 'Create'}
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
            className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-sm text-white/55 transition-colors hover:bg-white/[0.06] hover:text-white"
          >
            <Plus size={16} />
            New workspace
          </button>
        )}

        <Link
          to="/settings"
          search={{ tab: 'workspace' }}
          onClick={() => api.close()}
          className="mt-1 block px-3 py-1 text-[11px] font-bold text-[#818CF8] hover:underline"
        >
          Manage workspaces and members
        </Link>
      </div>
    </SidebarFrame>
  )
}

export function WorkspacesPanel({
  open,
  onClose,
  signedIn,
}: {
  open: boolean
  onClose: () => void
  signedIn: boolean
}) {
  useSidebarPanel(open, {
    key: 'workspaces',
    width: 380,
    render: (api) => (
      <WorkspacesPanelContent
        api={{
          ...api,
          close: (result) => {
            api.close(result)
            onClose()
          },
        }}
        signedIn={signedIn}
      />
    ),
  })
  return null
}
