import { useEffect, useRef, useState } from 'react'
import {
  Check,
  Copy,
  KeyRound,
  Link2,
  Loader2,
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
import type { Workspace, WorkspaceInvite } from '../../server/workspaces'
import { LiveUserSearchInput } from '../common/LiveUserSearchInput'
import {
  addWorkspaceMember,
  createWorkspaceScopedInvite,
  getWorkspaceInvite,
  listWorkspaceScopedInvites,
  revokeWorkspaceScopedInvite,
  updateWorkspace,
  updateWorkspaceDefaultInvite,
  updateWorkspaceScopedInvite,
} from '../../server/workspaces'
import type { WorkspaceAccessScope, WorkspaceScopedInviteView } from '../../server/workspaces'
import {
  workspaceDefaultInviteCacheKey,
  workspaceScopedInvitesCacheKey,
} from '../../lib/local-first/connection-cache'
import { readCacheSync, writeCache } from '../../lib/offline/store'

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
        <div className="flex flex-col gap-2 rounded-[18px] border border-white/[0.14] bg-[var(--ob-surface)] p-3.5">
          <label
            htmlFor="workspace-collaborator-search"
            className="font-mono text-[10px] font-bold tracking-[0.16em] text-white uppercase"
          >
            Email or username
          </label>
          <LiveUserSearchInput
            id="workspace-collaborator-search"
            value={identifier}
            onChange={(value) => {
              setIdentifier(value)
              setError(null)
            }}
            onSelect={(selected) => {
              setIdentifier(selected.username ? `@${selected.username}` : selected.id)
              setError(null)
            }}
            placeholder="Search name or @username"
            autoFocus
            disabled={busy}
            maxResults={6}
          />
          <p className="m-0 text-xs leading-5 font-medium text-[var(--ob-text-muted)]">
            Pick a live account or enter an exact email/username. They must already have a Kylrix
            account and gain access right away.
          </p>
        </div>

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

function ScopePicker({
  value,
  onChange,
  surface = 'canvas',
}: {
  value: WorkspaceAccessScope
  onChange: (value: WorkspaceAccessScope) => void
  surface?: 'canvas' | 'surface'
}) {
  return (
    <div className="grid grid-cols-3 gap-1.5">
      {SCOPES.map((entry) => {
        const selected = entry.value === value
        return (
          <button
            key={entry.value}
            type="button"
            onClick={() => onChange(entry.value)}
            className={`rounded-xl border px-2.5 py-2 text-xs font-bold transition-colors ${
              selected
                ? 'border-[#6366F1]/50 bg-[#6366F1]/15 text-white'
                : `border-white/[0.08] ${surface === 'canvas' ? 'bg-[var(--ob-canvas)]' : 'bg-[var(--ob-surface)]'} text-white hover:border-white/20 hover:text-white`
            }`}
          >
            {entry.label}
          </button>
        )
      })}
    </div>
  )
}

function KeychainToggle({
  checked,
  onChange,
  surface = 'canvas',
}: {
  checked: boolean
  onChange: (checked: boolean) => void
  surface?: 'canvas' | 'surface'
}) {
  return (
    <label className={`flex cursor-pointer items-start gap-2.5 rounded-xl border border-white/[0.08] px-3 py-2.5 ${surface === 'canvas' ? 'bg-[var(--ob-canvas)]' : 'bg-[var(--ob-surface)]'}`}>
      <input
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        className="mt-0.5 h-3.5 w-3.5 accent-[#6366F1]"
      />
      <span className="min-w-0">
        <span className="flex items-center gap-1.5 text-xs font-bold text-white">
          <KeyRound size={12} />
          Keychain access
        </span>
        <span className="mt-1 block text-[11px] leading-4 font-medium text-white">
          Independent of the role above: lets the recipient decrypt and view items secured by your
          managed keychain (Secrets, Auth codes, encrypted Ideas/Goals) within the chosen role. It
          never grants keychain management.
        </span>
      </span>
    </label>
  )
}

function PermissionSummary({
  scope,
  keychainScope,
}: {
  scope: WorkspaceAccessScope
  keychainScope: boolean
}) {
  return (
    <p className="text-[11px] leading-4 font-medium text-white">
      {SCOPES.find((entry) => entry.value === scope)?.description}{' '}
      {keychainScope
        ? 'Also decrypts and views items secured by the managed keychain.'
        : 'Items secured by the keychain stay excluded.'}
    </p>
  )
}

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
        key={workspaceId}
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
  const defaultCacheKey = workspaceDefaultInviteCacheKey(workspaceId)
  const invitesCacheKey = workspaceScopedInvitesCacheKey(workspaceId)
  const initialDefaultInvite =
    readCacheSync<WorkspaceInvite>(defaultCacheKey)?.items[0] ?? null
  const initialInvites = readCacheSync<WorkspaceScopedInviteView>(invitesCacheKey)?.items ?? null

  const [origin] = useState(() =>
    typeof window !== 'undefined' ? window.location.origin : '',
  )
  const [defaultInvite, setDefaultInvite] = useState<WorkspaceInvite | null>(
    initialDefaultInvite,
  )
  const [invites, setInvites] = useState<WorkspaceScopedInviteView[] | null>(initialInvites)
  const [loading, setLoading] = useState(!initialDefaultInvite || initialInvites === null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [copiedKey, setCopiedKey] = useState<string | null>(null)

  const [activeInvite, setActiveInviteState] = useState<WorkspaceScopedInviteView | null>(null)
  const activeInviteRef = useRef<WorkspaceScopedInviteView | null>(null)
  const [activeScope, setActiveScope] = useState<WorkspaceAccessScope>('read')
  const [activeKeychain, setActiveKeychain] = useState(false)
  const [activeLabel, setActiveLabel] = useState('')
  const [minting, setMinting] = useState(true)
  const [mintError, setMintError] = useState<string | null>(null)
  const [activeError, setActiveError] = useState<string | null>(null)
  const [savingPermissions, setSavingPermissions] = useState(false)
  const desiredRef = useRef({
    scope: 'read' as WorkspaceAccessScope,
    keychainScope: false,
    label: '',
  })
  const mintPromiseRef = useRef<Promise<WorkspaceScopedInviteView> | null>(null)
  const pendingUpdateRef = useRef<{
    id: string
    scope: WorkspaceAccessScope
    keychainScope: boolean
    label: string | null
  } | null>(null)
  const updateRunningRef = useRef(false)

  const [editingKey, setEditingKey] = useState<string | null>(null)
  const [editScope, setEditScope] = useState<WorkspaceAccessScope>('read')
  const [editKeychain, setEditKeychain] = useState(false)
  const [savingKey, setSavingKey] = useState<string | null>(null)
  const [editError, setEditError] = useState<string | null>(null)
  const [revokingId, setRevokingId] = useState<string | null>(null)
  const [confirmRevokeId, setConfirmRevokeId] = useState<string | null>(null)
  const defaultMutationRef = useRef(0)
  const invitesMutationRef = useRef(0)

  const setActiveInvite = (next: WorkspaceScopedInviteView | null) => {
    activeInviteRef.current = next
    setActiveInviteState(next)
  }

  const updateInvitesState = (
    updater: (current: WorkspaceScopedInviteView[]) => WorkspaceScopedInviteView[],
  ) => {
    setInvites((current) => {
      const next = updater(current ?? [])
      void writeCache(invitesCacheKey, next).catch(() => undefined)
      return next
    })
  }

  const flushActiveUpdate = async () => {
    if (updateRunningRef.current) return
    const job = pendingUpdateRef.current
    if (!job) return
    pendingUpdateRef.current = null
    updateRunningRef.current = true
    setSavingPermissions(true)
    setActiveError(null)
    try {
      const updated = await updateWorkspaceScopedInvite({
        data: {
          workspaceId,
          id: job.id,
          scope: job.scope,
          keychainScope: job.keychainScope,
          label: job.label,
        },
      })
      invitesMutationRef.current += 1
      const latest = desiredRef.current
      const current = activeInviteRef.current
      const optimistic = {
        ...updated,
        scope: latest.scope,
        keychainScope: latest.keychainScope,
        label: latest.label.trim().slice(0, 80) || null,
      }
      if (current && current.id === updated.id) setActiveInvite(optimistic)
      updateInvitesState((base) =>
        base.map((invite) => (invite.id === updated.id ? optimistic : invite)),
      )
    } catch (caught) {
      setActiveError(
        caught instanceof Error ? caught.message : 'Could not update this invite link',
      )
    } finally {
      updateRunningRef.current = false
      setSavingPermissions(false)
      if (pendingUpdateRef.current) void flushActiveUpdate()
    }
  }

  const queueActiveUpdate = () => {
    const current = activeInviteRef.current
    if (!current) return
    const desired = desiredRef.current
    pendingUpdateRef.current = {
      id: current.id,
      scope: desired.scope,
      keychainScope: desired.keychainScope,
      label: desired.label.trim().slice(0, 80) || null,
    }
    void flushActiveUpdate()
  }

  const changeActivePermission = (
    nextScope: WorkspaceAccessScope,
    nextKeychain: boolean,
  ) => {
    desiredRef.current = {
      ...desiredRef.current,
      scope: nextScope,
      keychainScope: nextKeychain,
    }
    setActiveScope(nextScope)
    setActiveKeychain(nextKeychain)
    const current = activeInviteRef.current
    if (!current) return
    const optimistic = { ...current, scope: nextScope, keychainScope: nextKeychain }
    setActiveInvite(optimistic)
    updateInvitesState((base) =>
      base.map((invite) => (invite.id === optimistic.id ? optimistic : invite)),
    )
    queueActiveUpdate()
  }

  const changeActiveLabel = (value: string) => {
    desiredRef.current = { ...desiredRef.current, label: value }
    setActiveLabel(value)
  }

  const commitActiveLabel = () => {
    const current = activeInviteRef.current
    if (!current) return
    const label = desiredRef.current.label.trim().slice(0, 80) || null
    if (current.label === label) return
    const optimistic = { ...current, label }
    setActiveInvite(optimistic)
    updateInvitesState((base) =>
      base.map((invite) => (invite.id === optimistic.id ? optimistic : invite)),
    )
    queueActiveUpdate()
  }

  const mintActiveInvite = () => {
    if (mintPromiseRef.current) return
    setMinting(true)
    setMintError(null)
    const desired = desiredRef.current
    const promise = createWorkspaceScopedInvite({
      data: {
        workspaceId,
        scope: desired.scope,
        keychainScope: desired.keychainScope,
        label: desired.label.trim().slice(0, 80) || undefined,
      },
    })
    mintPromiseRef.current = promise
    promise
      .then((created) => {
        if (mintPromiseRef.current !== promise) return
        invitesMutationRef.current += 1
        updateInvitesState((base) =>
          base.some((invite) => invite.id === created.id) ? base : [created, ...base],
        )
        const latest = desiredRef.current
        const latestLabel = latest.label.trim().slice(0, 80) || null
        const differs =
          latest.scope !== created.scope ||
          latest.keychainScope !== created.keychainScope ||
          latestLabel !== created.label
        if (differs) {
          const optimistic = {
            ...created,
            scope: latest.scope,
            keychainScope: latest.keychainScope,
            label: latestLabel,
          }
          setActiveInvite(optimistic)
          updateInvitesState((base) =>
            base.map((invite) => (invite.id === optimistic.id ? optimistic : invite)),
          )
          pendingUpdateRef.current = {
            id: created.id,
            scope: latest.scope,
            keychainScope: latest.keychainScope,
            label: latestLabel,
          }
          void flushActiveUpdate()
        } else {
          setActiveInvite(created)
        }
        setMinting(false)
      })
      .catch((caught) => {
        if (mintPromiseRef.current !== promise) return
        mintPromiseRef.current = null
        setMinting(false)
        setMintError(
          caught instanceof Error ? caught.message : 'Could not create an invite link',
        )
      })
  }

  useEffect(() => {
    void mintActiveInvite()
    // Proactively mint one fresh link per drawer session; the previous one stays listed below.
  }, [workspaceId])

  useEffect(() => {
    let cancelled = false
    setLoadError(null)
    const refresh = async () => {
      const defaultAtStart = defaultMutationRef.current
      const invitesAtStart = invitesMutationRef.current
      try {
        const [invite, rows] = await Promise.all([
          getWorkspaceInvite({ data: { workspaceId } }),
          listWorkspaceScopedInvites({ data: { workspaceId } }),
        ])
        if (cancelled) return
        if (defaultMutationRef.current === defaultAtStart) {
          setDefaultInvite(invite)
          void writeCache(defaultCacheKey, [invite]).catch(() => undefined)
        }
        if (invitesMutationRef.current === invitesAtStart) {
          const active = activeInviteRef.current
          const merged =
            active && !rows.some((row) => row.id === active.id) ? [active, ...rows] : rows
          setInvites(merged)
          void writeCache(invitesCacheKey, merged).catch(() => undefined)
        }
      } catch (caught) {
        if (cancelled) return
        setInvites((current) => current ?? [])
        setLoadError(caught instanceof Error ? caught.message : 'Could not load invite links')
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    void refresh()
    return () => {
      cancelled = true
    }
  }, [workspaceId, defaultCacheKey, invitesCacheKey])

  const copyLink = async (key: string, code: string) => {
    const link = `${origin}/workspace/${workspaceId}/${code}`
    try {
      await navigator.clipboard.writeText(link)
      setCopiedKey(key)
      window.setTimeout(() => {
        setCopiedKey((current) => (current === key ? null : current))
      }, 1600)
    } catch {
      setCopiedKey(null)
    }
  }

  const startEdit = (
    key: string,
    currentScope: WorkspaceAccessScope,
    currentKeychain: boolean,
  ) => {
    setEditingKey(key)
    setEditScope(currentScope)
    setEditKeychain(currentKeychain)
    setEditError(null)
  }

  const cancelEdit = () => {
    setEditingKey(null)
    setEditError(null)
  }

  const saveEdit = async (key: string) => {
    if (savingKey) return
    setSavingKey(key)
    setEditError(null)
    try {
      if (key === 'default') {
        const updated = await updateWorkspaceDefaultInvite({
          data: { workspaceId, scope: editScope, keychainScope: editKeychain },
        })
        defaultMutationRef.current += 1
        setDefaultInvite(updated)
        void writeCache(defaultCacheKey, [updated]).catch(() => undefined)
      } else {
        const updated = await updateWorkspaceScopedInvite({
          data: { workspaceId, id: key, scope: editScope, keychainScope: editKeychain },
        })
        invitesMutationRef.current += 1
        updateInvitesState((base) =>
          base.map((invite) => (invite.id === key ? updated : invite)),
        )
      }
      setEditingKey(null)
    } catch (caught) {
      setEditError(caught instanceof Error ? caught.message : 'Could not update invite permissions')
    } finally {
      setSavingKey(null)
    }
  }

  const revoke = async (id: string) => {
    if (revokingId) return
    setRevokingId(id)
    setLoadError(null)
    try {
      await revokeWorkspaceScopedInvite({ data: { workspaceId, id } })
      invitesMutationRef.current += 1
      updateInvitesState((base) => base.filter((invite) => invite.id !== id))
      setConfirmRevokeId(null)
      if (editingKey === id) cancelEdit()
    } catch (caught) {
      setLoadError(caught instanceof Error ? caught.message : 'Could not revoke invite')
    } finally {
      setRevokingId(null)
    }
  }

  const renderManageControls = (key: string) => {
    const saving = savingKey === key
    return (
      <div className="flex flex-col gap-2.5 rounded-xl border border-white/[0.08] bg-[var(--ob-canvas)] p-3">
        <div className="flex flex-col gap-1.5">
          <SidebarLabel>Access scope</SidebarLabel>
          <ScopePicker surface="surface" value={editScope} onChange={setEditScope} />
          <PermissionSummary scope={editScope} keychainScope={editKeychain} />
        </div>
        <KeychainToggle surface="surface" checked={editKeychain} onChange={setEditKeychain} />
        <p className="text-[10px] leading-4 font-medium text-white">
          Changes apply when you save. Existing recipients keep access until they rejoin with this
          link; revoke the link to cut off sharing immediately.
        </p>
        {editError && (
          <p className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-[11px] leading-4 font-medium text-red-300">
            {editError}
          </p>
        )}
        <div className="flex items-center justify-end gap-1.5">
          <button
            type="button"
            onClick={cancelEdit}
            disabled={saving}
            className="rounded-lg border border-white/[0.1] bg-[var(--ob-surface)] px-2.5 py-1.5 text-[11px] font-semibold text-white transition-colors hover:border-white/25 disabled:opacity-50"
          >
            Cancel
          </button>
          <SidebarPrimaryButton
            onClick={() => void saveEdit(key)}
            disabled={saving}
            accent={INDIGO}
          >
            {saving ? (
              <>
                <Loader2 size={12} className="animate-spin" />
                Saving…
              </>
            ) : (
              'Save permissions'
            )}
          </SidebarPrimaryButton>
        </div>
      </div>
    )
  }

  const previousInvites = (invites ?? []).filter((invite) => invite.id !== activeInvite?.id)
  const previousCount = previousInvites.length + (defaultInvite ? 1 : 0)

  return (
    <SidebarFrame
      icon={<ShieldCheck size={15} />}
      accent={INDIGO}
      title="Invite"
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
        <div className="rounded-xl border border-white/[0.08] bg-[var(--ob-surface)] p-3.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Link2 size={14} className="text-white" />
              <p className="text-xs font-bold text-white">New invite link</p>
            </div>
            <span className="text-[10px] font-bold tracking-wide text-white uppercase">
              {savingPermissions ? 'Saving…' : activeInvite ? 'Live' : 'Minting…'}
            </span>
          </div>
          <p className="mt-1 text-[11px] leading-4 font-medium text-white">
            Minted automatically. Changing permissions updates this link immediately.
          </p>

          {activeInvite ? (
            <div className="mt-3 flex items-center gap-2 rounded-lg border border-white/[0.08] bg-[var(--ob-canvas)] px-2.5 py-1.5">
              <Link2 size={12} className="shrink-0 text-white" />
              <span className="min-w-0 flex-1 truncate font-mono text-[10px] text-white">
                {origin}/workspace/{workspaceId}/{activeInvite.code}
              </span>
              <button
                type="button"
                onClick={() => void copyLink(`active:${activeInvite.id}`, activeInvite.code)}
                className="inline-flex shrink-0 items-center gap-1 rounded-md border border-white/[0.1] bg-[var(--ob-surface)] px-2 py-1 text-[10px] font-bold text-white transition-colors hover:border-white/25 hover:text-white"
              >
                {copiedKey === `active:${activeInvite.id}` ? (
                  <Check size={11} className="text-emerald-400" />
                ) : (
                  <Copy size={11} />
                )}
                {copiedKey === `active:${activeInvite.id}` ? 'Copied' : 'Copy'}
              </button>
            </div>
          ) : minting ? (
            <p className="mt-3 flex items-center gap-2 rounded-lg border border-white/[0.08] bg-[var(--ob-canvas)] px-2.5 py-2 text-[11px] font-medium text-white">
              <Loader2 size={12} className="animate-spin" />
              Minting your invite link…
            </p>
          ) : (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-red-500/25 bg-[var(--ob-canvas)] px-2.5 py-2">
              <p className="text-[11px] font-medium text-red-300">
                {mintError || 'Could not create an invite link.'}
              </p>
              <button
                type="button"
                onClick={() => void mintActiveInvite()}
                className="rounded-md border border-white/[0.1] bg-[var(--ob-surface)] px-2 py-1 text-[10px] font-bold text-white transition-colors hover:border-white/25"
              >
                Retry
              </button>
            </div>
          )}

          <div className="mt-3 flex flex-col gap-3">
            <label className="flex flex-col gap-1.5">
              <SidebarLabel>Label (optional)</SidebarLabel>
              <input
                value={activeLabel}
                onChange={(event) => changeActiveLabel(event.target.value)}
                onBlur={commitActiveLabel}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') event.currentTarget.blur()
                }}
                placeholder="Contractor, design review…"
                maxLength={80}
                className={`${SIDEBAR_INPUT} !bg-[var(--ob-canvas)]`}
              />
            </label>

            <div className="flex flex-col gap-1.5">
              <SidebarLabel>Access scope</SidebarLabel>
              <ScopePicker
                surface="canvas"
                value={activeScope}
                onChange={(next) => changeActivePermission(next, activeKeychain)}
              />
              <PermissionSummary scope={activeScope} keychainScope={activeKeychain} />
            </div>

            <KeychainToggle
              surface="canvas"
              checked={activeKeychain}
              onChange={(next) => changeActivePermission(activeScope, next)}
            />

            {activeError && (
              <p className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-[11px] leading-4 font-medium text-red-300">
                {activeError}
              </p>
            )}
          </div>
        </div>

        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[10px] font-bold tracking-wide text-white uppercase">
              Previous links
            </p>
            <span className="rounded-full border border-white/[0.08] bg-[var(--ob-surface)] px-2 py-0.5 text-[10px] font-bold text-white">
              {previousCount}
            </span>
          </div>

          {defaultInvite ? (
            <div className="flex flex-col gap-2 rounded-xl border border-white/[0.08] bg-[var(--ob-surface)] px-3.5 py-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-white">Default invite</p>
                  <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[10px] font-bold tracking-wide text-white uppercase">
                    <span className="rounded-full border border-white/[0.1] bg-[var(--ob-canvas)] px-2 py-0.5">
                      {defaultInvite.scope}
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-full border border-white/[0.1] bg-[var(--ob-canvas)] px-2 py-0.5">
                      <KeyRound size={10} />
                      {defaultInvite.keychainScope ? 'Keychain access' : 'No keychain'}
                    </span>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    editingKey === 'default'
                      ? cancelEdit()
                      : startEdit('default', defaultInvite.scope, defaultInvite.keychainScope)
                  }
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-white/[0.1] bg-[var(--ob-canvas)] px-2 py-1 text-[10px] font-bold text-white transition-colors hover:border-white/25"
                >
                  <Settings2 size={11} />
                  {editingKey === 'default' ? 'Close' : 'Manage'}
                </button>
              </div>
              <div className="flex items-center gap-2 rounded-lg border border-white/[0.08] bg-[var(--ob-canvas)] px-2.5 py-1.5">
                <Link2 size={12} className="shrink-0 text-white" />
                <span className="min-w-0 flex-1 truncate font-mono text-[10px] text-white">
                  {origin}/workspace/{workspaceId}/{defaultInvite.code}
                </span>
                <button
                  type="button"
                  onClick={() => void copyLink('default', defaultInvite.code)}
                  className="inline-flex shrink-0 items-center gap-1 rounded-md border border-white/[0.1] bg-[var(--ob-surface)] px-2 py-1 text-[10px] font-bold text-white transition-colors hover:border-white/25 hover:text-white"
                >
                  {copiedKey === 'default' ? (
                    <Check size={11} className="text-emerald-400" />
                  ) : (
                    <Copy size={11} />
                  )}
                  {copiedKey === 'default' ? 'Copied' : 'Copy'}
                </button>
              </div>
              {editingKey === 'default' && renderManageControls('default')}
            </div>
          ) : loading ? (
            <p className="flex items-center gap-2 rounded-xl border border-white/[0.08] bg-[var(--ob-surface)] px-3.5 py-3 text-xs leading-5 font-medium text-white">
              <Loader2 size={13} className="animate-spin" />
              Preparing default invite link…
            </p>
          ) : (
            <p className="rounded-xl border border-white/[0.08] bg-[var(--ob-surface)] px-3.5 py-3 text-xs leading-5 font-medium text-white">
              Default invite link is unavailable right now.
            </p>
          )}

          {invites === null && loading ? (
            <p className="flex items-center gap-2 rounded-xl border border-white/[0.08] bg-[var(--ob-surface)] px-3.5 py-3 text-xs leading-5 font-medium text-white">
              <Loader2 size={13} className="animate-spin" />
              Loading previous invite links…
            </p>
          ) : previousInvites.length > 0 ? (
            <ul className="flex flex-col gap-2">
              {previousInvites.map((invite) => {
                const link = `${origin}/workspace/${workspaceId}/${invite.code}`
                const confirming = confirmRevokeId === invite.id
                const revoking = revokingId === invite.id
                const editing = editingKey === invite.id
                return (
                  <li
                    key={invite.id}
                    className="flex flex-col gap-2 rounded-xl border border-white/[0.08] bg-[var(--ob-surface)] px-3.5 py-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold text-white">
                          {invite.label || 'Invite link'}
                        </p>
                        <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[10px] font-bold tracking-wide text-white uppercase">
                          <span className="rounded-full border border-white/[0.1] bg-[var(--ob-canvas)] px-2 py-0.5">
                            {invite.scope}
                          </span>
                          <span className="inline-flex items-center gap-1 rounded-full border border-white/[0.1] bg-[var(--ob-canvas)] px-2 py-0.5">
                            <KeyRound size={10} />
                            {invite.keychainScope ? 'Keychain access' : 'No keychain'}
                          </span>
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          onClick={() =>
                            editing
                              ? cancelEdit()
                              : startEdit(invite.id, invite.scope, invite.keychainScope)
                          }
                          className="inline-flex items-center gap-1 rounded-lg border border-white/[0.1] bg-[var(--ob-canvas)] px-2 py-1 text-[10px] font-bold text-white transition-colors hover:border-white/25"
                        >
                          <Settings2 size={11} />
                          {editing ? 'Close' : 'Manage'}
                        </button>
                        {!confirming && (
                          <button
                            type="button"
                            onClick={() => setConfirmRevokeId(invite.id)}
                            aria-label="Revoke invite"
                            className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border border-white/10 bg-[var(--ob-canvas)] text-white transition-colors hover:border-red-500/40 hover:text-red-300"
                          >
                            <X size={14} />
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 rounded-lg border border-white/[0.08] bg-[var(--ob-canvas)] px-2.5 py-1.5">
                      <Link2 size={12} className="shrink-0 text-white" />
                      <span className="min-w-0 flex-1 truncate font-mono text-[10px] text-white">
                        {link}
                      </span>
                      <button
                        type="button"
                        onClick={() => void copyLink(invite.id, invite.code)}
                        className="inline-flex shrink-0 items-center gap-1 rounded-md border border-white/[0.1] bg-[var(--ob-surface)] px-2 py-1 text-[10px] font-bold text-white transition-colors hover:border-white/25 hover:text-white"
                      >
                        {copiedKey === invite.id ? (
                          <Check size={11} className="text-emerald-400" />
                        ) : (
                          <Copy size={11} />
                        )}
                        {copiedKey === invite.id ? 'Copied' : 'Copy'}
                      </button>
                    </div>

                    {editing && renderManageControls(invite.id)}

                    {confirming && (
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-red-500/25 bg-[var(--ob-canvas)] px-3 py-2">
                        <p className="text-[11px] font-medium text-white">
                          Revoke this invite link?
                        </p>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setConfirmRevokeId(null)}
                            disabled={revoking}
                            className="rounded-lg border border-white/[0.1] bg-[var(--ob-surface)] px-2 py-1 text-[11px] font-semibold text-white transition-colors hover:border-white/25 disabled:opacity-50"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            onClick={() => void revoke(invite.id)}
                            disabled={revoking}
                            className="inline-flex items-center gap-1 rounded-lg border border-red-500/40 bg-[var(--ob-canvas)] px-2 py-1 text-[11px] font-bold text-red-300 transition-colors hover:bg-red-500/10 disabled:opacity-50"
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
            <p className="rounded-xl border border-white/[0.08] bg-[var(--ob-surface)] px-3.5 py-3 text-xs leading-5 font-medium text-white">
              Previous links will appear here as you open new invite sessions.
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
