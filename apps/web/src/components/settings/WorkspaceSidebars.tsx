import { useEffect, useState } from 'react'
import {
  Check,
  Copy,
  KeyRound,
  Link2,
  Loader2,
  Plus,
  Settings2,
  ShieldCheck,
  UserPlus,
  X,
} from 'lucide-react'
import { useRouter } from '@tanstack/react-router'
import type { SidebarLayerApi } from '../sidebar/NativeSidebar'
import { useSidebarPanel } from '../sidebar/NativeSidebar'
import {
  SIDEBAR_INPUT,
  SIDEBAR_TEXTAREA,
  SidebarFrame,
  SidebarGhostButton,
  SidebarLabel,
  SidebarPrimaryButton,
} from '../sidebar/SidebarChrome'
import type { Workspace } from '../../server/workspaces'
import {
  addWorkspaceMember,
  createWorkspaceScopedInvite,
  listWorkspaceScopedInvites,
  revokeWorkspaceScopedInvite,
  updateWorkspace,
} from '../../server/workspaces'
import type { WorkspaceAccessScope, WorkspaceScopedInviteView } from '../../server/workspaces'

const INDIGO = '#6366F1'
const TEAL = '#14B8A6'

export function WorkspaceDetailsSidebar({
  open,
  workspace,
  onClose,
  onSaved,
}: {
  open: boolean
  workspace: Workspace
  onClose: () => void
  onSaved: (notice: string) => void
}) {
  useSidebarPanel(open, {
    key: `workspace-details-${workspace.id}`,
    width: 460,
    presentation: 'bottom',
    mobileHeight: 70,
    onClose,
    render: (api) => (
      <WorkspaceDetailsContent api={api} workspace={workspace} onSaved={onSaved} />
    ),
  })
  return null
}

function WorkspaceDetailsContent({
  api,
  workspace,
  onSaved,
}: {
  api: SidebarLayerApi
  workspace: Workspace
  onSaved: (notice: string) => void
}) {
  const router = useRouter()
  const [name, setName] = useState(workspace.name)
  const [description, setDescription] = useState(workspace.description)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const dirty = name.trim() !== workspace.name || description.trim() !== workspace.description

  const save = async () => {
    if (busy || !dirty || !name.trim()) return
    setBusy(true)
    setError(null)
    try {
      await updateWorkspace({
        data: { id: workspace.id, name: name.trim(), description: description.trim() },
      })
      await router.invalidate()
      onSaved('Workspace details updated.')
      api.close()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not update the workspace')
    } finally {
      setBusy(false)
    }
  }

  return (
    <SidebarFrame
      icon={<Settings2 size={15} />}
      accent={INDIGO}
      title="Edit workspace"
      subtitle={workspace.name}
      onClose={() => api.close()}
      footer={
        <div className="flex items-center gap-2">
          <SidebarGhostButton onClick={() => api.close()} disabled={busy} className="flex-1">
            Cancel
          </SidebarGhostButton>
          <SidebarPrimaryButton
            onClick={() => void save()}
            disabled={busy || !dirty || !name.trim()}
            accent={INDIGO}
            className="flex-[1.4]"
          >
            {busy ? 'Saving…' : 'Save changes'}
          </SidebarPrimaryButton>
        </div>
      }
    >
      <form
        onSubmit={(event) => {
          event.preventDefault()
          void save()
        }}
        className="flex flex-col gap-4"
      >
        <label className="flex flex-col gap-1.5">
          <SidebarLabel>Workspace name</SidebarLabel>
          <input
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="Workspace name"
            maxLength={120}
            autoFocus
            className={SIDEBAR_INPUT}
          />
        </label>

        <label className="flex flex-col gap-1.5">
          <SidebarLabel>What is this workspace for?</SidebarLabel>
          <textarea
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            placeholder="Describe the team, project, or shared work."
            maxLength={500}
            rows={4}
            className={SIDEBAR_TEXTAREA}
          />
          <span className="text-right font-mono text-[10px] text-white/30">
            {description.length}/500
          </span>
        </label>

        {error && (
          <p className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs leading-5 font-medium text-red-300">
            {error}
          </p>
        )}
      </form>
    </SidebarFrame>
  )
}

export function AddCollaboratorSidebar({
  open,
  workspaceId,
  onClose,
  onAdded,
}: {
  open: boolean
  workspaceId: string
  onClose: () => void
  onAdded: (notice: string) => void
}) {
  useSidebarPanel(open, {
    key: `workspace-add-collaborator-${workspaceId}`,
    width: 440,
    presentation: 'bottom',
    mobileHeight: 56,
    onClose,
    render: (api) => (
      <AddCollaboratorContent
        api={api}
        workspaceId={workspaceId}
        onAdded={onAdded}
      />
    ),
  })
  return null
}

function AddCollaboratorContent({
  api,
  workspaceId,
  onAdded,
}: {
  api: SidebarLayerApi
  workspaceId: string
  onAdded: (notice: string) => void
}) {
  const [identifier, setIdentifier] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const submit = async () => {
    const value = identifier.trim()
    if (!value || busy) return
    setBusy(true)
    setError(null)
    try {
      await addWorkspaceMember({ data: { workspaceId, identifier: value } })
      onAdded('Collaborator added.')
      api.close()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not add that collaborator')
    } finally {
      setBusy(false)
    }
  }

  return (
    <SidebarFrame
      icon={<UserPlus size={15} />}
      accent={TEAL}
      title="Add collaborator"
      subtitle="Invite someone to this workspace"
      onClose={() => api.close()}
      footer={
        <div className="flex items-center gap-2">
          <SidebarGhostButton onClick={() => api.close()} disabled={busy} className="flex-1">
            Cancel
          </SidebarGhostButton>
          <SidebarPrimaryButton
            onClick={() => void submit()}
            disabled={busy || !identifier.trim()}
            accent={TEAL}
            className="flex-[1.4]"
          >
            {busy ? 'Adding…' : 'Add collaborator'}
          </SidebarPrimaryButton>
        </div>
      }
    >
      <form
        onSubmit={(event) => {
          event.preventDefault()
          void submit()
        }}
        className="flex flex-col gap-4"
      >
        <label className="flex flex-col gap-1.5">
          <SidebarLabel>Email or username</SidebarLabel>
          <input
            value={identifier}
            onChange={(event) => {
              setIdentifier(event.target.value)
              setError(null)
            }}
            placeholder="name@example.com or @handle"
            autoCapitalize="none"
            autoComplete="off"
            spellCheck={false}
            autoFocus
            className={SIDEBAR_INPUT}
          />
        </label>
        <p className="text-xs leading-5 font-medium text-white/45">
          The person must already have a Kylrix account. They will gain access to this workspace
          and its shared items right away.
        </p>

        {error && (
          <p className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs leading-5 font-medium text-red-300">
            {error}
          </p>
        )}
      </form>
    </SidebarFrame>
  )
}


const SCOPES: Array<{ value: WorkspaceAccessScope; label: string; description: string }> = [
  { value: 'read', label: 'Read', description: 'View unencrypted workspace items.' },
  { value: 'write', label: 'Write', description: 'Create and edit workspace items.' },
  { value: 'admin', label: 'Admin', description: 'Manage members, invites, and settings.' },
]

export function ScopedInvitesSidebar({
  open,
  workspaceId,
  workspaceName,
  onClose,
}: {
  open: boolean
  workspaceId: string
  workspaceName: string
  onClose: () => void
}) {
  useSidebarPanel(open, {
    key: `workspace-scoped-invites-${workspaceId}`,
    width: 500,
    presentation: 'bottom',
    mobileHeight: 82,
    onClose,
    render: (api) => (
      <ScopedInvitesContent
        api={api}
        workspaceId={workspaceId}
        workspaceName={workspaceName}
      />
    ),
  })
  return null
}

function ScopedInvitesContent({
  api,
  workspaceId,
  workspaceName,
}: {
  api: SidebarLayerApi
  workspaceId: string
  workspaceName: string
}) {
  const [origin, setOrigin] = useState('')
  const [invites, setInvites] = useState<WorkspaceScopedInviteView[] | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [label, setLabel] = useState('')
  const [scope, setScope] = useState<WorkspaceAccessScope>('read')
  const [keychainScope, setKeychainScope] = useState(false)
  const [creating, setCreating] = useState(false)
  const [createError, setCreateError] = useState<string | null>(null)
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const [revokingId, setRevokingId] = useState<string | null>(null)
  const [confirmRevokeId, setConfirmRevokeId] = useState<string | null>(null)

  useEffect(() => {
    setOrigin(window.location.origin)
  }, [])

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setLoadError(null)
    listWorkspaceScopedInvites({ data: { workspaceId } })
      .then((rows) => {
        if (!cancelled) setInvites(rows)
      })
      .catch((caught) => {
        if (!cancelled) {
          setInvites([])
          setLoadError(caught instanceof Error ? caught.message : 'Could not load scoped invites')
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [workspaceId])

  const createInvite = async () => {
    if (creating) return
    setCreating(true)
    setCreateError(null)
    try {
      const created = await createWorkspaceScopedInvite({
        data: {
          workspaceId,
          scope,
          keychainScope,
          label: label.trim() || undefined,
        },
      })
      setInvites((current) => [created, ...(current ?? [])])
      setLabel('')
      setScope('read')
      setKeychainScope(false)
    } catch (caught) {
      setCreateError(caught instanceof Error ? caught.message : 'Could not create scoped invite')
    } finally {
      setCreating(false)
    }
  }

  const copyLink = async (invite: WorkspaceScopedInviteView) => {
    const link = `${origin}/workspace/${workspaceId}/${invite.code}`
    try {
      await navigator.clipboard.writeText(link)
      setCopiedId(invite.id)
      window.setTimeout(() => {
        setCopiedId((current) => (current === invite.id ? null : current))
      }, 1600)
    } catch {
      setCopiedId(null)
    }
  }

  const revoke = async (id: string) => {
    if (revokingId) return
    setRevokingId(id)
    setLoadError(null)
    try {
      await revokeWorkspaceScopedInvite({ data: { workspaceId, id } })
      setInvites((current) => (current ?? []).filter((invite) => invite.id !== id))
      setConfirmRevokeId(null)
    } catch (caught) {
      setLoadError(caught instanceof Error ? caught.message : 'Could not revoke invite')
    } finally {
      setRevokingId(null)
    }
  }

  const activeScope = SCOPES.find((entry) => entry.value === scope) ?? SCOPES[0]

  return (
    <SidebarFrame
      icon={<ShieldCheck size={15} />}
      accent={INDIGO}
      title="Scoped invites"
      subtitle={workspaceName}
      onClose={() => api.close()}
      footer={
        <SidebarPrimaryButton
          onClick={() => api.close()}
          accent={INDIGO}
          className="w-full"
        >
          Done
        </SidebarPrimaryButton>
      }
    >
      <div className="flex flex-col gap-4">
        <div className="rounded-xl border border-white/[0.08] bg-black p-3.5">
          <div className="flex items-center gap-2">
            <Plus size={14} className="text-white" />
            <p className="text-xs font-bold text-white">Create scoped invite</p>
          </div>

          <div className="mt-3 flex flex-col gap-3">
            <label className="flex flex-col gap-1.5">
              <SidebarLabel>Label (optional)</SidebarLabel>
              <input
                value={label}
                onChange={(event) => setLabel(event.target.value)}
                placeholder="Contractor, design review…"
                maxLength={80}
                className={SIDEBAR_INPUT}
              />
            </label>

            <div className="flex flex-col gap-1.5">
              <SidebarLabel>Access scope</SidebarLabel>
              <div className="grid grid-cols-3 gap-1.5">
                {SCOPES.map((entry) => {
                  const selected = entry.value === scope
                  return (
                    <button
                      key={entry.value}
                      type="button"
                      onClick={() => setScope(entry.value)}
                      className={`rounded-xl border px-2.5 py-2 text-xs font-bold transition-colors ${
                        selected
                          ? 'border-[#6366F1]/50 bg-[#6366F1]/15 text-white'
                          : 'border-white/[0.08] bg-black text-white hover:bg-[#1f1d1b] hover:text-white'
                      }`}
                    >
                      {entry.label}
                    </button>
                  )
                })}
              </div>
              <p className="text-[11px] leading-4 font-medium text-white">
                {activeScope.description}
              </p>
            </div>

            <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-white/[0.08] bg-black px-3 py-2.5">
              <input
                type="checkbox"
                checked={keychainScope}
                onChange={(event) => setKeychainScope(event.target.checked)}
                className="mt-0.5 h-3.5 w-3.5 accent-[#6366F1]"
              />
              <span className="min-w-0">
                <span className="flex items-center gap-1.5 text-xs font-bold text-white">
                  <KeyRound size={12} />
                  Keychain scope
                </span>
                <span className="mt-1 block text-[11px] leading-4 font-medium text-white">
                  Lets this person use your managed keychain to decrypt and view encrypted Secrets,
                  Auth codes, and encrypted Ideas/Goals in this workspace. Fails closed for personal
                  keychains.
                </span>
              </span>
            </label>

            {createError && (
              <p className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs leading-5 font-medium text-red-300">
                {createError}
              </p>
            )}

            <SidebarPrimaryButton
              onClick={() => void createInvite()}
              disabled={creating}
              accent={INDIGO}
              className="w-full"
            >
              {creating ? (
                <>
                  <Loader2 size={13} className="animate-spin" />
                  Creating…
                </>
              ) : (
                'Create scoped invite'
              )}
            </SidebarPrimaryButton>
          </div>
        </div>

        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[10px] font-bold tracking-wide text-white uppercase">
              Active scoped invites
            </p>
            {invites && (
              <span className="rounded-full border border-white/[0.08] px-2 py-0.5 text-[10px] font-bold text-white">
                {invites.length}
              </span>
            )}
          </div>

          {loading ? (
            <p className="flex items-center gap-2 rounded-xl border border-white/[0.08] px-3 py-3 text-xs font-medium text-white">
              <Loader2 size={13} className="animate-spin" />
              Loading scoped invites…
            </p>
          ) : invites && invites.length > 0 ? (
            <ul className="flex flex-col gap-2">
              {invites.map((invite) => {
                const link = `${origin}/workspace/${workspaceId}/${invite.code}`
                const confirming = confirmRevokeId === invite.id
                const revoking = revokingId === invite.id
                return (
                  <li
                    key={invite.id}
                    className="flex flex-col gap-2 rounded-xl border border-white/[0.08] bg-black px-3.5 py-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold text-white">
                          {invite.label || 'Scoped invite'}
                        </p>
                        <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[10px] font-bold tracking-wide text-white uppercase">
                          <span className="rounded-full border border-white/[0.1] px-2 py-0.5">
                            {invite.scope}
                          </span>
                          <span className="inline-flex items-center gap-1 rounded-full border border-white/[0.1] px-2 py-0.5">
                            <KeyRound size={10} />
                            {invite.keychainScope ? 'Keychain access' : 'No keychain'}
                          </span>
                        </p>
                      </div>
                      {!confirming && (
                        <button
                          type="button"
                          onClick={() => setConfirmRevokeId(invite.id)}
                          aria-label="Revoke invite"
                          className="flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-lg text-white transition-colors hover:bg-[#1f1d1b] hover:text-red-300"
                        >
                          <X size={14} />
                        </button>
                      )}
                    </div>

                    <div className="flex items-center gap-2 rounded-lg border border-white/[0.08] bg-black px-2.5 py-1.5">
                      <Link2 size={12} className="shrink-0 text-white" />
                      <span className="min-w-0 flex-1 truncate font-mono text-[10px] text-white">
                        {link}
                      </span>
                      <button
                        type="button"
                        onClick={() => void copyLink(invite)}
                        className="inline-flex shrink-0 items-center gap-1 rounded-md border border-white/[0.1] px-2 py-1 text-[10px] font-bold text-white transition-colors hover:bg-[#1f1d1b] hover:text-white"
                      >
                        {copiedId === invite.id ? (
                          <Check size={11} className="text-emerald-400" />
                        ) : (
                          <Copy size={11} />
                        )}
                        {copiedId === invite.id ? 'Copied' : 'Copy'}
                      </button>
                    </div>

                    {confirming && (
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-red-500/25 px-3 py-2">
                        <p className="text-[11px] font-medium text-white">
                          Revoke this invite link?
                        </p>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setConfirmRevokeId(null)}
                            disabled={revoking}
                            className="rounded-lg border border-white/[0.1] px-2 py-1 text-[11px] font-semibold text-white transition-colors hover:bg-[#1f1d1b] disabled:opacity-50"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            onClick={() => void revoke(invite.id)}
                            disabled={revoking}
                            className="inline-flex items-center gap-1 rounded-lg border border-red-500/40 px-2 py-1 text-[11px] font-bold text-red-300 transition-colors hover:bg-red-500/10 disabled:opacity-50"
                          >
                            {revoking && <Loader2 size={11} className="animate-spin" />}
                            {revoking ? 'Revoking…' : 'Revoke'}
                          </button>
                        </div>
                      </div>
                    )}
                  </li>
                )
              })}
            </ul>
          ) : (
            <p className="rounded-xl border border-white/[0.08] px-3.5 py-3 text-xs leading-5 font-medium text-white">
              No scoped invites yet. Create one above to copy a link with explicit scope and
              optional keychain access.
            </p>
          )}

          {loadError && (
            <p className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs leading-5 font-medium text-red-300">
              {loadError}
            </p>
          )}
        </div>
      </div>
    </SidebarFrame>
  )
}
