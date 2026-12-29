import { useRef, useState } from 'react'
import { useRouter } from '@tanstack/react-router'
import { Bot, Check, MoreVertical, Plus, Share2, X } from 'lucide-react'
import type { SidebarLayerApi } from '../sidebar/NativeSidebar'
import { useSidebarPanel } from '../sidebar/NativeSidebar'
import { useLoginDrawer } from '../auth/LoginDrawerProvider'
import {
  createWorkspace,
  getWorkspaceInvite,
  listWorkspaceScopedInvites,
} from '../../server/workspaces'
import type { Workspace } from '../../server/workspaces'
import { useWorkspace } from '../workspace/WorkspaceProvider'

function workspaceSubtitle(workspace: Workspace): string {
  const legacy = workspace.keyScheme === 'legacy'
  if (workspace.isAgentic) return legacy ? 'Agent workspace · legacy (no workspace key)' : 'Agent workspace'
  if (workspace.role === 'member') {
    const kind = workspace.isPersonal ? 'Personal · shared' : 'Shared'
    return `${kind} · ${workspace.scope}${workspace.keychainScope === false ? ' · no keychain' : ''}${legacy ? ' · legacy' : ''}`
  }
  const base = workspace.isPersonal ? 'Personal workspace' : 'Workspace'
  return legacy ? `${base} · legacy (no workspace key)` : base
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
  const { workspaces, active, setActive } = useWorkspace()
  const router = useRouter()
  const [creating, setCreating] = useState(false)
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const busyRef = useRef(false)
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
      const scoped = await listWorkspaceScopedInvites({ data: { workspaceId: workspace.id } }).catch(
        () => [],
      )
      const selected = scoped.find((entry) => !entry.expired) ?? (invite.expired ? null : invite)
      if (!selected) {
        throw new Error('All invite links are expired. Adjust validity in workspace settings.')
      }
      const link = `${window.location.origin}/workspace/${workspace.id}/${selected.code}`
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
    if (!trimmed || busyRef.current) return
    setError(null)
    if (!signedIn) {
      setCreating(false)
      api.close()
      onOpenLogin()
      return
    }
    busyRef.current = true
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
      busyRef.current = false
      setBusy(false)
    }
  }

  const renderWorkspaceCard = (workspace: Workspace) => {
    const isActive = active?.id === workspace.id
    const accent = workspace.isAgentic ? 'var(--ob-tone-indigo-soft)' : 'var(--ob-tone-amber)'
    const isShared = sharedIds.has(workspace.id)
    return (
      <div
        key={workspace.id}
        className={`rounded-xl border p-3 transition-colors ${
          isActive
            ? 'border-[var(--ob-primary)] bg-[var(--ob-surface-alt)]'
            : 'border-[var(--ob-border)] bg-[var(--ob-canvas)] hover:border-[var(--ob-border-strong)]'
        }`}
      >
        <button
          type="button"
          onClick={() => choose(workspace.id)}
          className="flex w-full items-center gap-3 text-left"
        >
          <span
            className="grid h-9 w-9 shrink-0 place-items-center rounded-lg text-xs font-black"
            style={{ backgroundColor: `color-mix(in srgb, ${accent} 15%, transparent)`, color: 'var(--ob-text-strong)' }}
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
            <span className="block truncate text-[11px] font-semibold text-white">
              {workspaceSubtitle(workspace)}
            </span>
          </span>
          {isActive && <Check size={16} className="shrink-0 text-white" />}
        </button>

        <div className="mt-2 flex items-center gap-1.5 border-t border-[var(--ob-border)] pt-2">
          <button
            type="button"
            disabled={workspace.keyScheme === 'legacy'}
            title={
              workspace.keyScheme === 'legacy'
                ? 'Collaboration is temporarily disabled for legacy workspaces'
                : undefined
            }
            onClick={(event) => {
              event.stopPropagation()
              void share(workspace)
            }}
            className={`flex items-center gap-1.5 rounded-lg px-2 py-1 text-[11px] font-bold transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
              isShared
                ? 'border border-emerald-500/30 bg-[var(--ob-surface)] text-white'
                : 'border border-[var(--ob-border)] bg-[var(--ob-surface)] text-white hover:border-[var(--ob-border-strong)]'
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
            className="flex items-center gap-1.5 rounded-lg border border-[var(--ob-border)] bg-[var(--ob-surface)] px-2 py-1 text-[11px] font-bold text-white transition-colors hover:border-[var(--ob-border-strong)]"
          >
            <MoreVertical size={12} />
            Settings
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="flex h-full min-h-0 w-full flex-col bg-[var(--ob-surface)]">
      <div className="flex shrink-0 items-start justify-between gap-3 border-b border-[var(--ob-border)] px-5 py-4">
        <div className="min-w-0">
          <h2 className="m-0 text-base font-black leading-tight text-white [font-family:var(--font-display)]">
            Agent Workspaces
          </h2>
          <p className="mt-0.5 text-[11px] font-semibold text-white">
            {workspaces.length} available — switch, create, or manage
          </p>
        </div>
        <button
          type="button"
          onClick={() => api.close()}
          className="shrink-0 rounded-lg border border-[var(--ob-border)] bg-[var(--ob-canvas)] p-1.5 text-white transition-colors hover:border-[var(--ob-border-strong)]"
          aria-label="Close workspaces"
        >
          <X size={18} />
        </button>
      </div>

      <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto px-4 py-4">
        {active && renderWorkspaceCard(active)}

        {workspaces
          .filter((workspace) => workspace.id !== active?.id)
          .map((workspace) => renderWorkspaceCard(workspace))}

        {shareError && (
          <p className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-[11px] text-white">
            {shareError}
          </p>
        )}
      </div>

      <div className="shrink-0 border-t border-[var(--ob-border)] px-4 py-3">
        {creating ? (
          <form onSubmit={submitCreate} className="flex flex-col gap-2">
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Workspace name"
              autoFocus
              maxLength={120}
              className="h-10 w-full rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 text-sm text-white outline-none placeholder:text-[var(--ob-text-strong)] focus:border-[#6366F1]"
            />
            {error && <p className="text-[11px] text-white">{error}</p>}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCreating(false)}
                className="rounded-lg border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 py-1.5 text-xs font-bold text-white hover:border-[var(--ob-border-strong)]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy || !name.trim()}
                className="rounded-lg bg-[var(--ob-inverse-bg)] px-3 py-1.5 text-xs font-black text-[var(--ob-inverse-fg)] transition-all hover:brightness-95 disabled:opacity-40"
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
            className="flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-[var(--ob-inverse-bg)] text-xs font-black text-[var(--ob-inverse-fg)] transition-all hover:brightness-95"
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
