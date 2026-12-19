import { useState } from 'react'
import { useRouter } from '@tanstack/react-router'
import { Bot, Check, MoreVertical, Plus, Share2, X } from 'lucide-react'
import type { SidebarLayerApi } from '../sidebar/NativeSidebar'
import { useSidebarPanel } from '../sidebar/NativeSidebar'
import { useLoginDrawer } from '../auth/LoginDrawerProvider'
import { createWorkspace, getWorkspaceInvite } from '../../server/workspaces'
import type { Workspace } from '../../server/workspaces'
import { useWorkspace } from '../workspace/WorkspaceProvider'

function workspaceSubtitle(workspace: Workspace): string {
  if (workspace.isAgentic) return 'Agent workspace'
  if (workspace.role === 'member') return 'Shared (member)'
  return 'Workspace'
}

function WorkspacesPanelContent({
  api,
  signedIn,
  onOpenLogin,
}: {
  api: SidebarLayerApi
  signedIn: boolean
  onOpenLogin: () => void
}) {
  const { workspaces, active, defaultWorkspaceName, setActive } = useWorkspace()
  const orderedWorkspaces = active
    ? [active, ...workspaces.filter((workspace) => workspace.id !== active.id)]
    : workspaces
  const router = useRouter()
  const [creating, setCreating] = useState(false)
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [shareError, setShareError] = useState<string | null>(null)
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const [sharedIds, setSharedIds] = useState<Set<string>>(() => new Set())

  const choose = (id: string | null) => {
    setActive(id)
    api.close()
  }

  const openSettings = () => {
    api.close()
    void router.navigate({ to: '/settings', search: { tab: 'workspace' } })
  }

  const share = async (workspace: Workspace) => {
    setShareError(null)
    try {
      const invite = await getWorkspaceInvite({ data: { workspaceId: workspace.id } })
      const link = `${window.location.origin}/join/${invite.code}`
      await navigator.clipboard.writeText(link)
      setSharedIds((prev) => new Set(prev).add(workspace.id))
      setCopiedId(workspace.id)
      window.setTimeout(() => {
        setCopiedId((current) => (current === workspace.id ? null : current))
      }, 2000)
    } catch (caught) {
      setShareError(caught instanceof Error ? caught.message : 'Could not create invite link')
    }
  }

  const submitCreate = async (event: React.FormEvent) => {
    event.preventDefault()
    const trimmed = name.trim()
    if (!trimmed || busy) return
    setError(null)
    if (!signedIn) {
      setCreating(false)
      api.close()
      onOpenLogin()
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

  return (
    <div className="flex h-full min-h-0 w-full flex-col bg-[var(--ob-panel)]">
      <div className="flex shrink-0 items-start justify-between gap-3 border-b border-white/[0.06] px-5 py-4">
        <div className="min-w-0">
          <h2 className="m-0 text-base font-black leading-tight text-white [font-family:var(--font-display)]">
            Agent Workspaces
          </h2>
          <p className="mt-0.5 text-[11px] font-semibold text-[#8E8A86]">
            {workspaces.length + 1} available — switch, create, or manage
          </p>
        </div>
        <button
          type="button"
          onClick={() => api.close()}
          className="shrink-0 rounded-lg p-1.5 text-[#8E8A86] transition-colors hover:bg-black hover:text-white"
          aria-label="Close workspaces"
        >
          <X size={18} />
        </button>
      </div>

      <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto px-4 py-4">
        <div
          className={`rounded-xl border p-3 transition-colors ${
            !active
              ? 'border-[#F59E0B]/40 bg-[#F59E0B]/[0.07]'
              : 'border-white/[0.06] bg-black hover:border-white/[0.14]'
          }`}
        >
          <button
            type="button"
            onClick={() => choose(null)}
            className="flex w-full items-center gap-3 text-left"
          >
            <span
              className="grid h-9 w-9 shrink-0 place-items-center rounded-lg text-xs font-black"
              style={{ backgroundColor: 'color-mix(in srgb, var(--ob-tone-amber) 15%, transparent)', color: 'var(--ob-tone-amber)' }}
            >
              {defaultWorkspaceName.charAt(0).toUpperCase()}
            </span>
            <span className="min-w-0 flex-1">
              <span className="font-display block truncate text-sm font-bold text-white">
                {defaultWorkspaceName}
              </span>
              <span className="block truncate text-[11px] font-semibold text-white/45">
                Default workspace
              </span>
            </span>
            {!active && <Check size={16} className="shrink-0 text-[#F59E0B]" />}
          </button>
          <div className="mt-2 flex items-center gap-1.5 border-t border-white/[0.05] pt-2">
            <button
              type="button"
              disabled
              title={`${defaultWorkspaceName} cannot be shared`}
              className="flex cursor-not-allowed items-center gap-1.5 rounded-lg px-2 py-1 text-[11px] font-bold text-white/25"
            >
              <Share2 size={12} />
              Share
            </button>
            <button
              type="button"
              onClick={openSettings}
              className="flex items-center gap-1.5 rounded-lg px-2 py-1 text-[11px] font-bold text-white/50 transition-colors hover:bg-white/[0.06] hover:text-white"
            >
              <MoreVertical size={12} />
              Settings
            </button>
          </div>
        </div>

        {orderedWorkspaces.map((workspace) => {
          const isActive = active?.id === workspace.id
          const accent = workspace.isAgentic ? 'var(--ob-tone-indigo-soft)' : 'var(--ob-tone-amber)'
          const isShared = sharedIds.has(workspace.id)
          return (
            <div
              key={workspace.id}
              className={`rounded-xl border p-3 transition-colors ${
                isActive
                  ? 'border-[#F59E0B]/40 bg-[#F59E0B]/[0.07]'
                  : 'border-white/[0.06] bg-black hover:border-white/[0.14]'
              }`}
            >
              <button
                type="button"
                onClick={() => choose(workspace.id)}
                className="flex w-full items-center gap-3 text-left"
              >
                <span
                  className="grid h-9 w-9 shrink-0 place-items-center rounded-lg text-xs font-black"
                  style={{ backgroundColor: `color-mix(in srgb, ${accent} 15%, transparent)`, color: accent }}
                >
                  {workspace.isAgentic ? (
                    <Bot size={15} color={accent} />
                  ) : (
                    (workspace.name || 'W').charAt(0).toUpperCase()
                  )}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="font-display block truncate text-sm font-bold text-white">
                    {workspace.name}
                  </span>
                  <span className="block truncate text-[11px] font-semibold text-white/45">
                    {workspaceSubtitle(workspace)}
                  </span>
                </span>
                {isActive && <Check size={16} className="shrink-0 text-[#F59E0B]" />}
              </button>

              <div className="mt-2 flex items-center gap-1.5 border-t border-white/[0.05] pt-2">
                <button
                  type="button"
                  onClick={(event) => {
                    event.stopPropagation()
                    void share(workspace)
                  }}
                  className={`flex items-center gap-1.5 rounded-lg px-2 py-1 text-[11px] font-bold transition-colors ${
                    isShared
                      ? 'bg-emerald-500/10 text-emerald-400 hover:bg-emerald-500/15'
                      : 'text-white/50 hover:bg-white/[0.06] hover:text-white'
                  }`}
                >
                  <Share2 size={12} />
                  {copiedId === workspace.id ? 'Link copied' : isShared ? 'Sharing on' : 'Share'}
                </button>
                <button
                  type="button"
                  onClick={(event) => {
                    event.stopPropagation()
                    openSettings()
                  }}
                  className="flex items-center gap-1.5 rounded-lg px-2 py-1 text-[11px] font-bold text-white/50 transition-colors hover:bg-white/[0.06] hover:text-white"
                >
                  <MoreVertical size={12} />
                  Settings
                </button>
              </div>
            </div>
          )
        })}

        {shareError && (
          <p className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-[11px] text-red-300">
            {shareError}
          </p>
        )}
      </div>

      <div className="shrink-0 border-t border-white/[0.06] px-4 py-3">
        {creating ? (
          <form onSubmit={submitCreate} className="flex flex-col gap-2">
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Workspace name"
              autoFocus
              maxLength={120}
              className="h-10 w-full rounded-xl border border-white/10 bg-[#0A0908] px-3 text-sm text-white outline-none placeholder:text-white/30 focus:border-[#6366F1]"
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
                className="rounded-lg bg-white px-3 py-1.5 text-xs font-black text-black transition-colors hover:bg-white/90 disabled:opacity-40"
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
            className="flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-white text-xs font-black text-black transition-colors hover:bg-white/90"
          >
            <Plus size={14} />
            New agent workspace
          </button>
        )}
      </div>
    </div>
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
  const { open: openLogin } = useLoginDrawer()

  useSidebarPanel(open, {
    key: 'workspaces',
    width: 380,
    presentation: 'bottom',
    mobileHeight: 60,
    onClose,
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
        onOpenLogin={openLogin}
      />
    ),
  })
  return null
}
