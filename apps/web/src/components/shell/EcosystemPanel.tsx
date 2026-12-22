import { useState } from 'react'
import { useRouter } from '@tanstack/react-router'
import { MoreVertical, Share2, X } from 'lucide-react'
import type { SidebarLayerApi } from '../sidebar/NativeSidebar'
import { useSidebarPanel } from '../sidebar/NativeSidebar'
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

function EcosystemPanelContent({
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
  const [error, setError] = useState<string | null>(null)
  const [shareError, setShareError] = useState<string | null>(null)
  const [copiedId, setCopiedId] = useState<string | null>(null)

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
    if (workspace.keyScheme === 'legacy') {
      setShareError('Collaboration is temporarily disabled for this legacy workspace. Create a new workspace to share.')
      return
    }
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

  const rowClass = (isActive: boolean) =>
    `flex w-full min-w-0 cursor-pointer items-center justify-between gap-2 rounded-[14px] border px-3 py-2.5 text-left transition-colors ${
      isActive
        ? 'border-[#6366F1]/30 bg-[#6366F1]/[0.12] '
        : 'border-white/[0.04] bg-[var(--ob-surface)] hover:border-white/20'
    }`

  const actionClass =
    'flex shrink-0 items-center justify-center rounded-lg p-1.5 transition-all'

  const renderRow = ({
    key,
    title,
    subtitle,
    isActive,
    accent,
    workspace,
    canShare,
  }: {
    key: string
    title: string
    subtitle: string
    isActive: boolean
    accent: string
    workspace: Workspace | null
    canShare: boolean
  }) => (
    <div
      key={key}
      role="button"
      tabIndex={0}
      onClick={() => choose(workspace?.id ?? null)}
      onKeyDown={(event) => {
        if (event.target !== event.currentTarget) return
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault()
          choose(workspace?.id ?? null)
        }
      }}
      className={rowClass(isActive)}
    >
      <div className="min-w-0 flex-1 overflow-hidden pr-1">
        <p className="font-display truncate text-[0.85rem] font-extrabold text-white">
          {title}
        </p>
        <p className="truncate text-[0.72rem] text-white">
          {subtitle}
        </p>
      </div>
      <div className="flex shrink-0 items-center gap-1.5">
        <button
          type="button"
          disabled={!canShare}
          title={
            workspace?.keyScheme === 'legacy'
              ? 'Collaboration is temporarily disabled for legacy workspaces'
              : !canShare
                ? 'Only workspace owners and admins can share'
                : copiedId === workspace?.id
                ? 'Link copied'
                : 'Share agent workspace'
          }
          aria-label={
            workspace?.keyScheme === 'legacy'
              ? 'Collaboration is temporarily disabled for legacy workspaces'
              : !canShare
                ? 'Only workspace owners and admins can share'
                : copiedId === workspace?.id
                ? 'Link copied'
                : 'Share agent workspace'
          }
          onClick={(event) => {
            event.stopPropagation()
            if (workspace) void share(workspace)
          }}
          className={`${actionClass} ${
            !canShare
              ? 'cursor-not-allowed text-white'
              : copiedId === workspace?.id
                ? 'bg-emerald-500/10 text-white'
                : 'text-white hover:text-white'
          }`}
        >
          <Share2 size={14} />
        </button>
        <button
          type="button"
          title="Agent workspace settings"
          aria-label="Agent workspace settings"
          onClick={(event) => {
            event.stopPropagation()
            openSettings()
          }}
          className={`${actionClass} text-white hover:text-white`}
        >
          <MoreVertical size={14} />
        </button>
        {isActive && (
          <span
            className="h-2 w-2 shrink-0 rounded-full"
            style={{ background: accent, boxShadow: `0 0 8px ${accent}` }}
          />
        )}
      </div>
    </div>
  )

  return (
    <div className="flex h-full min-h-0 w-full flex-col overflow-hidden bg-[var(--ob-surface)] text-white">
      <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-3.5 py-3 sm:px-4">
        <div className="flex w-full min-w-0 flex-col gap-3 rounded-[26px] border border-[#6366F1]/[0.22] bg-[var(--ob-canvas)] p-3.5 sm:p-4">
          <div className="flex items-center justify-end">
            <button
              type="button"
              onClick={() => api.close()}
              aria-label="Close ecosystem panel"
              className="flex h-7 w-7 items-center justify-center rounded-full border border-white/[0.06] bg-[var(--ob-surface)] text-white transition-colors hover:border-white/25 hover:text-white"
            >
              <X size={14} />
            </button>
          </div>

          <div className="grid min-w-0 grid-cols-2 gap-2.5">
            <a
              href="https://github.com/Kylrix/kylrix"
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => api.close()}
              className="flex min-w-0 flex-1 items-center justify-center gap-2 overflow-hidden rounded-2xl border border-white/10 bg-[var(--ob-surface)] px-3 py-2.5 text-xs font-bold text-white transition-all hover:border-white/30 [font-family:var(--font-satoshi)]"
            >
              <svg className="h-4 w-4 shrink-0 fill-current" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fillRule="evenodd"
                  clipRule="evenodd"
                  d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0112 6.844c.85.004 1.705.115 2.504.337 1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.019 10.019 0 0022 12.017C22 6.484 17.522 2 12 2z"
                />
              </svg>
              <span className="truncate">GitHub</span>
            </a>
            <a
              href="https://discord.gg/YjF5yCBCmx"
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => api.close()}
              className="flex min-w-0 flex-1 items-center justify-center gap-2 overflow-hidden rounded-2xl border border-[#5865F2]/20 bg-[var(--ob-surface)] px-3 py-2.5 text-xs font-bold text-white transition-all hover:border-[#5865F2]/50 [font-family:var(--font-satoshi)]"
            >
              <svg className="h-4 w-4 shrink-0 fill-current" viewBox="0 0 127.14 96.36" aria-hidden="true">
                <path d="M107.7,8.07A105.15,105.15,0,0,0,77.26,0a77.19,77.19,0,0,0-3.3,6.83A96.67,96.67,0,0,0,53.22,6.83,77.19,77.19,0,0,0,49.88,0,105.15,105.15,0,0,0,19.44,8.07C3.66,31.58-1.86,54.65,1,77.53A105.73,105.73,0,0,0,32,96.36c2.65-3.6,5-7.46,7-11.5a68.88,68.88,0,0,1-11-5.26c.92-.68,1.82-1.39,2.69-2.13A75.14,75.14,0,0,0,96.5,77.47c.87.74,1.77,1.45,2.69,2.13a68.88,68.88,0,0,1-11,5.26c2,4,4.35,7.9,7,11.5a105.73,105.73,0,0,0,31-18.83C129,54.65,122.68,31.58,107.7,8.07ZM42.45,65.69C36.18,65.69,31,60,31,53S36.18,40.36,42.45,40.36,53.9,46,53.9,53,48.72,65.69,42.45,65.69Zm42.24,0C78.41,65.69,73.24,60,73.24,53S78.41,40.36,84.69,40.36,96.14,46,96.14,53,91,65.69,84.69,65.69Z" />
              </svg>
              <span className="truncate">Discord</span>
            </a>
          </div>

          <div className="flex min-w-0 flex-col gap-1.5">
            <div className="mb-0.5 flex w-full min-w-0 items-center justify-between gap-2">
              <span className="text-[0.75rem] font-extrabold uppercase tracking-[0.1em] text-white">
                Agent Workspaces
              </span>
              <button
                type="button"
                onClick={() => {
                  setCreating((value) => !value)
                  setError(null)
                }}
                className="min-w-0 rounded-lg bg-[#6366F1]/10 px-2 py-0.5 text-[0.75rem] font-extrabold text-white transition-colors hover:bg-[#6366F1]/20"
              >
                + New
              </button>
            </div>

            {creating && (
              <form
                onSubmit={submitCreate}
                className="mb-1 flex flex-col gap-2 rounded-[14px] border border-white/[0.08] bg-[var(--ob-surface)] p-2.5"
              >
                <input
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  placeholder="Workspace name"
                  autoFocus
                  maxLength={120}
                  className="h-10 w-full rounded-xl border border-white/10 bg-[var(--ob-canvas)] px-3 text-sm text-white outline-none placeholder:text-[var(--ob-text-strong)] focus:border-[#6366F1]"
                />
                {error && <p className="text-[11px] text-white">{error}</p>}
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setCreating(false)}
                    className="rounded-lg border border-white/[0.08] bg-[var(--ob-canvas)] px-3 py-1.5 text-xs font-bold text-white hover:border-white/25"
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
            )}

            {active &&
              renderRow({
                key: active.id,
                title: active.name,
                subtitle: workspaceSubtitle(active),
                isActive: true,
                accent: active.isAgentic
                  ? 'var(--ob-tone-indigo-soft)'
                  : 'var(--ob-tone-indigo)',
                workspace: active,
                canShare:
                  (active.role === 'owner' || active.scope === 'admin') &&
                  active.keyScheme !== 'legacy',
              })}

            {workspaces
              .filter((workspace) => workspace.id !== active?.id)
              .map((workspace) =>
                renderRow({
                  key: workspace.id,
                  title: workspace.name,
                  subtitle: workspaceSubtitle(workspace),
                  isActive: active?.id === workspace.id,
                  accent: workspace.isAgentic
                    ? 'var(--ob-tone-indigo-soft)'
                    : 'var(--ob-tone-indigo)',
                  workspace,
                  canShare:
                    (workspace.role === 'owner' || workspace.scope === 'admin') &&
                    workspace.keyScheme !== 'legacy',
                }),
              )}

            {shareError && (
              <p className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-[11px] text-white">
                {shareError}
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

export function EcosystemPanel({
  open,
  onClose,
  signedIn,
  onOpenLogin,
}: {
  open: boolean
  onClose: () => void
  signedIn: boolean
  onOpenLogin: () => void
}) {
  useSidebarPanel(open, {
    key: 'ecosystem',
    width: 380,
    presentation: 'top',
    mobileHeight: 55,
    onClose,
    render: (api) => (
      <EcosystemPanelContent
        api={{
          ...api,
          close: (result) => {
            api.close(result)
            onClose()
          },
        }}
        signedIn={signedIn}
        onOpenLogin={onOpenLogin}
      />
    ),
  })
  return null
}
