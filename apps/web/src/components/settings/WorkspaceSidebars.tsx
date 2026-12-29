import { useEffect, useRef, useState } from 'react'
import {
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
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
import type {
  Workspace,
  WorkspaceInvite,
  WorkspaceAccessScope,
  WorkspaceInviteLink,
  WorkspaceMemberView,
  WorkspaceScopedInviteView,
} from '../../server/workspaces'
import { LiveUserSearchInput } from '../common/LiveUserSearchInput'
import {
  addWorkspaceMember,
  ensureWorkspaceInviteForPermissions,
  getWorkspaceInvite,
  listWorkspaceScopedInvites,
  revokeWorkspaceScopedInvite,
  updateWorkspace,
  updateWorkspaceDefaultInvite,
  updateWorkspaceMember,
  updateWorkspaceScopedInvite,
} from '../../server/workspaces'
import {
  workspaceDefaultInviteCacheKey,
  workspaceScopedInvitesCacheKey,
} from '../../lib/local-first/connection-cache'
import { readCacheSync, writeCache } from '../../lib/offline/store'
import { hydrateInboxConversationList } from '../../lib/local-first/inbox-hydrate'
import { useVaultSession } from '../vault/vault-session-context'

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
          <span className="text-right font-mono text-[10px] text-white">
            {description.length}/500
          </span>
        </label>

        {error && (
          <p className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs leading-5 font-medium text-white">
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
  const { ensureWorkspaceKey, prepareWorkspaceKeyForAction } = useVaultSession()
  const [identifier, setIdentifier] = useState('')
  const [keychainScope, setKeychainScope] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const submit = async () => {
    const value = identifier.trim()
    if (!value || busy) return
    setBusy(true)
    setError(null)
    try {
      if (keychainScope) {
        const ready = await prepareWorkspaceKeyForAction(
          workspaceId,
          'Unlock your vault to add a collaborator with keychain access',
        )
        if (!ready) return
      }
      await addWorkspaceMember({ data: { workspaceId, identifier: value, keychainScope } })
      await hydrateInboxConversationList().catch(() => undefined)
      if (keychainScope) {
        await ensureWorkspaceKey(workspaceId, { force: true }).catch(() => undefined)
      }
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
        <div className="flex flex-col gap-2 rounded-[18px] border border-[var(--ob-border)] bg-[var(--ob-surface)] p-3.5">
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
          <p className="m-0 text-xs leading-5 font-medium text-white">
            Pick a live account or enter an exact email/username. They must already have a Kylrix
            account and gain access right away.
          </p>
        </div>

        <KeychainToggle checked={keychainScope} onChange={setKeychainScope} surface="surface" />

        {error && (
          <p className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs leading-5 font-medium text-white">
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
                : `border-[var(--ob-border)] ${surface === 'canvas' ? 'bg-[var(--ob-canvas)]' : 'bg-[var(--ob-surface)]'} text-white hover:border-[var(--ob-border-strong)] hover:text-white`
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
    <label className={`flex cursor-pointer items-start gap-2.5 rounded-xl border border-[var(--ob-border)] px-3 py-2.5 ${surface === 'canvas' ? 'bg-[var(--ob-canvas)]' : 'bg-[var(--ob-surface)]'}`}>
      <input
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        className="mt-0.5 h-3.5 w-3.5 accent-[#6366F1]"
      />
      <span className="min-w-0">
        <span className="flex items-center gap-1.5 text-xs font-bold text-white">
          <KeyRound size={12} />
          Workspace key access
        </span>
        <span className="mt-1 block text-[11px] leading-4 font-medium text-white">
          Independent of the role above: gives the recipient this workspace’s key so they can
          decrypt items secured to this workspace (Secrets, Auth codes, encrypted Ideas/Goals).
          They receive only the workspace key, never your personal vault key.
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
        ? 'Also decrypts and views items secured by the workspace key.'
        : 'Items secured by the workspace key stay excluded.'}
    </p>
  )
}

export function EditCollaboratorSidebar({
  open,
  workspaceId,
  member,
  onClose,
  onUpdated,
}: {
  open: boolean
  workspaceId: string
  member: WorkspaceMemberView | null
  onClose: () => void
  onUpdated: (notice: string) => void
}) {
  useSidebarPanel(open && Boolean(member), {
    key: `workspace-edit-collaborator-${workspaceId}-${member?.userId ?? 'none'}`,
    width: 440,
    presentation: 'bottom',
    mobileHeight: 64,
    onClose,
    render: (api) =>
      member ? (
        <EditCollaboratorContent
          api={api}
          workspaceId={workspaceId}
          member={member}
          onUpdated={onUpdated}
        />
      ) : null,
  })
  return null
}

function EditCollaboratorContent({
  api,
  workspaceId,
  member,
  onUpdated,
}: {
  api: SidebarLayerApi
  workspaceId: string
  member: WorkspaceMemberView
  onUpdated: (notice: string) => void
}) {
  const { ensureWorkspaceKey, prepareWorkspaceKeyForAction, unlockVaultForAction } =
    useVaultSession()
  const [scope, setScope] = useState<WorkspaceAccessScope>(member.scope)
  const [keychainScope, setKeychainScope] = useState(member.keychainScope)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const dirty = scope !== member.scope || keychainScope !== member.keychainScope

  const save = async () => {
    if (busy || !dirty) return
    setBusy(true)
    setError(null)
    try {
      const keychainChanged = keychainScope !== member.keychainScope
      if (keychainChanged) {
        if (keychainScope) {
          const ready = await prepareWorkspaceKeyForAction(
            workspaceId,
            'Unlock your vault to grant keychain access',
          )
          if (!ready) return
        } else {
          const unlocked = await unlockVaultForAction(
            'Unlock your vault to rotate the workspace key',
          )
          if (!unlocked) return
        }
      }
      await updateWorkspaceMember({
        data: { workspaceId, userId: member.userId, scope, keychainScope },
      })
      if (keychainChanged) {
        await ensureWorkspaceKey(workspaceId, { force: true }).catch(() => undefined)
      }
      onUpdated('Collaborator permissions updated.')
      api.close()
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : 'Could not update collaborator permissions',
      )
    } finally {
      setBusy(false)
    }
  }

  return (
    <SidebarFrame
      icon={<ShieldCheck size={15} />}
      accent={TEAL}
      title="Edit collaborator"
      subtitle={member.username ? `@${member.username} · ${member.name}` : member.name}
      onClose={() => api.close()}
      footer={
        <div className="flex items-center gap-2">
          <SidebarGhostButton onClick={() => api.close()} disabled={busy} className="flex-1">
            Cancel
          </SidebarGhostButton>
          <SidebarPrimaryButton
            onClick={() => void save()}
            disabled={busy || !dirty}
            accent={TEAL}
            className="flex-[1.4]"
          >
            {busy ? 'Saving…' : 'Save permissions'}
          </SidebarPrimaryButton>
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-0.5 rounded-[18px] border border-[var(--ob-border)] bg-[var(--ob-surface)] p-3.5">
          <p className="truncate text-sm font-semibold text-[var(--ob-text-strong)]">
            {member.name}
          </p>
          <p className="truncate text-xs text-white">{member.email}</p>
        </div>

        <div className="flex flex-col gap-3 rounded-[18px] border border-[var(--ob-border)] bg-[var(--ob-surface)] p-3.5">
          <div className="flex flex-col gap-1.5">
            <SidebarLabel>Access scope</SidebarLabel>
            <ScopePicker value={scope} onChange={setScope} />
          </div>
          <KeychainToggle checked={keychainScope} onChange={setKeychainScope} />
          <PermissionSummary scope={scope} keychainScope={keychainScope} />
        </div>

        <p className="text-[11px] leading-4 font-medium text-white">
          Changes take effect as soon as you save.
        </p>

        {error && (
          <p className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs leading-5 font-medium text-white">
            {error}
          </p>
        )}
      </div>
    </SidebarFrame>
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

function normalizeScopeValue(value: unknown): WorkspaceAccessScope {
  return value === 'write' || value === 'admin' || value === 'read' ? value : 'read'
}

function normalizeUses(raw: unknown): WorkspaceInviteLink['uses'] {
  return Array.isArray(raw) ? (raw as WorkspaceInviteLink['uses']) : []
}

function normalizeDefaultInvite(raw: unknown): WorkspaceInvite | null {
  if (!raw || typeof raw !== 'object') return null
  const value = raw as Partial<WorkspaceInvite>
  if (typeof value.code !== 'string' || !value.code) return null
  return {
    kind: 'default',
    id: 'default',
    workspaceId: typeof value.workspaceId === 'string' ? value.workspaceId : '',
    name: typeof value.name === 'string' ? value.name : 'Workspace',
    code: value.code,
    label: null,
    scope: normalizeScopeValue(value.scope),
    keychainScope: Boolean(value.keychainScope),
    expiresAt: typeof value.expiresAt === 'string' && value.expiresAt ? value.expiresAt : null,
    expired: Boolean(value.expired),
    createdAt: typeof value.createdAt === 'string' ? value.createdAt : null,
    createdByYou: Boolean(value.createdByYou),
    uses: normalizeUses(value.uses),
  }
}

function normalizeScopedInvite(raw: unknown): WorkspaceScopedInviteView | null {
  if (!raw || typeof raw !== 'object') return null
  const value = raw as Partial<WorkspaceScopedInviteView>
  const id = typeof value.id === 'string' ? value.id : ''
  const code = typeof value.code === 'string' ? value.code : ''
  if (!id || !code) return null
  return {
    kind: 'scoped',
    id,
    workspaceId: typeof value.workspaceId === 'string' ? value.workspaceId : '',
    code,
    label: typeof value.label === 'string' && value.label ? value.label : null,
    scope: normalizeScopeValue(value.scope),
    keychainScope: Boolean(value.keychainScope),
    expiresAt: typeof value.expiresAt === 'string' && value.expiresAt ? value.expiresAt : null,
    expired: Boolean(value.expired),
    createdAt: typeof value.createdAt === 'string' ? value.createdAt : '',
    createdByYou: Boolean(value.createdByYou),
    uses: normalizeUses(value.uses),
  }
}

function normalizeLink(raw: unknown): WorkspaceInviteLink | null {
  if (!raw || typeof raw !== 'object') return null
  const kind = (raw as { kind?: unknown }).kind
  if (kind === 'default') return normalizeDefaultInvite(raw)
  return normalizeScopedInvite(raw)
}

function formatInviteWhen(iso: string | null | undefined): string {
  if (!iso) return '—'
  const date = new Date(iso)
  if (!Number.isFinite(date.getTime())) return '—'
  return date.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
}

function formatExpiryStatus(expiresAt: string | null, expired: boolean): string {
  if (!expiresAt) return 'Never expires'
  if (expired) return `Expired ${formatInviteWhen(expiresAt)}`
  return `Expires ${formatInviteWhen(expiresAt)}`
}

function isoToLocalInput(iso: string | null): string {
  if (!iso) return ''
  const date = new Date(iso)
  if (!Number.isFinite(date.getTime())) return ''
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}

function localInputToIso(value: string): string | null {
  if (!value) return null
  const date = new Date(value)
  return Number.isFinite(date.getTime()) ? date.toISOString() : null
}

function expiryDaysFromNow(expiresAt: string): number | null {
  const parsed = Date.parse(expiresAt)
  if (!Number.isFinite(parsed)) return null
  return (parsed - Date.now()) / (24 * 60 * 60 * 1000)
}

const VALIDITY_PRESETS: Array<{ key: string; label: string; days: number | null }> = [
  { key: 'forever', label: 'Forever', days: null },
  { key: '7d', label: '7 days', days: 7 },
  { key: '30d', label: '30 days', days: 30 },
  { key: '90d', label: '90 days', days: 90 },
]

function presetIsActive(expiresAt: string | null, expired: boolean, days: number | null): boolean {
  if (days === null) return !expiresAt
  if (!expiresAt || expired) return false
  const remaining = expiryDaysFromNow(expiresAt)
  if (remaining === null || remaining <= 0) return false
  if (days === 7) return remaining <= 7.5
  if (days === 30) return remaining > 7.5 && remaining <= 30.5
  return remaining > 30.5 && remaining <= 90.5
}

function InviteUsagePanel({
  link,
  open,
  onToggle,
}: {
  link: WorkspaceInviteLink
  open: boolean
  onToggle: () => void
}) {
  const uses = link.uses
  const joinedCount = uses.filter((use) => Boolean(use.joinedAt)).length
  const uniqueCount = uses.length
  return (
    <div className="flex flex-col gap-2 rounded-lg border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-2.5 py-2">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className="flex w-full cursor-pointer items-center justify-between gap-2 text-left"
      >
        <span className="flex items-center gap-1.5 text-[11px] font-bold text-white">
          <span>Views &amp; joins</span>
          <span className="rounded-full border border-[var(--ob-border)] bg-[var(--ob-surface)] px-1.5 py-0.5 text-[10px] font-bold text-white">
            {uniqueCount} unique
          </span>
          <span className="rounded-full border border-[var(--ob-border)] bg-[var(--ob-surface)] px-1.5 py-0.5 text-[10px] font-bold text-white">
            {joinedCount} joined
          </span>
        </span>
        {open ? (
          <ChevronUp size={13} className="shrink-0 text-white" />
        ) : (
          <ChevronDown size={13} className="shrink-0 text-white" />
        )}
      </button>
      {open && (
        <div className="flex flex-col gap-1.5">
          {uses.length === 0 ? (
            <p className="text-[11px] leading-4 font-medium text-white">
              No one has opened this invite link yet.
            </p>
          ) : (
            <ul className="flex flex-col gap-1.5">
              {uses.map((use) => (
                <li
                  key={use.id}
                  className="flex flex-col gap-0.5 rounded-md border border-[var(--ob-border)] bg-[var(--ob-surface)] px-2 py-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="min-w-0 truncate text-[11px] font-bold text-white">
                      {use.anonymous ? 'Anonymous' : use.name}
                      {!use.anonymous && use.username ? (
                        <span className="ml-1 font-mono text-[10px] font-medium text-white">
                          @{use.username}
                        </span>
                      ) : null}
                    </span>
                    <span
                      className={`shrink-0 rounded-full border px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-white ${
                        use.joinedAt
                          ? 'border-emerald-500/35 bg-emerald-500/10'
                          : 'border-[var(--ob-border)] bg-[var(--ob-canvas)]'
                      }`}
                    >
                      {use.joinedAt ? 'Joined' : 'Viewed'}
                    </span>
                  </div>
                  {!use.anonymous && use.email && (
                    <span className="truncate text-[10px] font-medium text-white">{use.email}</span>
                  )}
                  <span className="text-[10px] font-medium text-white">
                    {use.joinedAt
                      ? `Joined ${formatInviteWhen(use.joinedAt)} · `
                      : 'Viewed only · '}
                    {use.viewCount} view{use.viewCount === 1 ? '' : 's'} · Last{' '}
                    {formatInviteWhen(use.lastViewedAt)}
                  </span>
                </li>
              ))}
            </ul>
          )}
          <p className="text-[10px] leading-4 font-medium text-white">
            Counts include signed-in and anonymous visitors who opened or joined with this link.
          </p>
        </div>
      )}
    </div>
  )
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
  const { prepareWorkspaceKeyForAction } = useVaultSession()
  const defaultCacheKey = workspaceDefaultInviteCacheKey(workspaceId)
  const invitesCacheKey = workspaceScopedInvitesCacheKey(workspaceId)
  const [initial] = useState(() => {
    const cachedDefault = normalizeDefaultInvite(
      readCacheSync<WorkspaceInvite>(defaultCacheKey)?.items[0] ?? null,
    )
    const cachedInvitesRaw = readCacheSync<WorkspaceScopedInviteView>(invitesCacheKey)
    const cachedInvites = cachedInvitesRaw
      ? cachedInvitesRaw.items
          .map(normalizeScopedInvite)
          .filter((item): item is WorkspaceScopedInviteView => Boolean(item))
      : null
    return { cachedDefault, cachedInvites }
  })

  const [origin] = useState(() => window.location.origin)
  const [defaultInvite, setDefaultInvite] = useState<WorkspaceInvite | null>(
    initial.cachedDefault,
  )
  const [invites, setInvites] = useState<WorkspaceScopedInviteView[] | null>(
    initial.cachedInvites,
  )
  const [activeKey, setActiveKey] = useState<string | null>(() =>
    initial.cachedDefault ? 'default' : null,
  )
  const [loading, setLoading] = useState(
    !initial.cachedDefault || initial.cachedInvites === null,
  )
  const [loadError, setLoadError] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [selectionNotice, setSelectionNotice] = useState<'existing' | 'created' | null>(null)
  const [copiedKey, setCopiedKey] = useState<string | null>(null)

  const [draftScope, setDraftScope] = useState<WorkspaceAccessScope>(
    initial.cachedDefault?.scope ?? 'read',
  )
  const [draftKeychain, setDraftKeychain] = useState(
    initial.cachedDefault?.keychainScope ?? false,
  )
  const [ensuring, setEnsuring] = useState(false)

  const [expandedUses, setExpandedUses] = useState<Record<string, boolean>>({})
  const [editingKey, setEditingKey] = useState<string | null>(null)
  const [editScope, setEditScope] = useState<WorkspaceAccessScope>('read')
  const [editKeychain, setEditKeychain] = useState(false)
  const [editLabel, setEditLabel] = useState('')
  const [editExpiresAt, setEditExpiresAt] = useState<string | null>(null)
  const [savingKey, setSavingKey] = useState<string | null>(null)
  const [editError, setEditError] = useState<string | null>(null)
  const [revokingId, setRevokingId] = useState<string | null>(null)
  const [confirmRevokeId, setConfirmRevokeId] = useState<string | null>(null)

  const defaultMutationRef = useRef(0)
  const invitesMutationRef = useRef(0)
  const selectionTouchedRef = useRef(false)
  const selectionSeqRef = useRef(0)
  const ensureTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const updateInvitesState = (
    updater: (current: WorkspaceScopedInviteView[]) => WorkspaceScopedInviteView[],
  ) => {
    setInvites((current) => {
      const next = updater(current ?? [])
      void writeCache(invitesCacheKey, next).catch(() => undefined)
      return next
    })
  }

  const applyInvite = (invite: WorkspaceInviteLink) => {
    if (invite.kind === 'default') {
      defaultMutationRef.current += 1
      setDefaultInvite(invite)
      void writeCache(defaultCacheKey, [invite]).catch(() => undefined)
      return
    }
    invitesMutationRef.current += 1
    updateInvitesState((base) => [invite, ...base.filter((item) => item.id !== invite.id)])
  }

  const findExistingMatch = (
    scope: WorkspaceAccessScope,
    keychainScope: boolean,
  ): WorkspaceInviteLink | null => {
    if (
      defaultInvite &&
      !defaultInvite.expired &&
      defaultInvite.scope === scope &&
      defaultInvite.keychainScope === keychainScope
    ) {
      return defaultInvite
    }
    return (
      (invites ?? []).find(
        (invite) =>
          !invite.expired &&
          invite.scope === scope &&
          invite.keychainScope === keychainScope,
      ) ?? null
    )
  }

  const ensureInviteForSelection = async (
    seq: number,
    scope: WorkspaceAccessScope,
    keychainScope: boolean,
  ) => {
    try {
      if (keychainScope) {
        const ready = await prepareWorkspaceKeyForAction(
          workspaceId,
          'Unlock your vault to prepare a keychain-access invite',
        )
        if (!ready) {
          if (selectionSeqRef.current === seq) {
            setActionError('Unlock your vault to prepare a keychain-access invite.')
          }
          return
        }
      }
      const result = await ensureWorkspaceInviteForPermissions({
        data: { workspaceId, scope, keychainScope },
      })
      const invite = normalizeLink(result.invite)
      if (!invite) throw new Error('Could not prepare an invite link')
      applyInvite(invite)
      if (selectionSeqRef.current === seq) {
        setActiveKey(invite.id)
        setSelectionNotice(result.reused ? 'existing' : 'created')
        setActionError(null)
      }
    } catch (caught) {
      if (selectionSeqRef.current === seq) {
        setActionError(
          caught instanceof Error ? caught.message : 'Could not prepare an invite link',
        )
      }
    } finally {
      if (selectionSeqRef.current === seq) setEnsuring(false)
    }
  }

  const selectPermissions = (
    nextScope: WorkspaceAccessScope,
    nextKeychain: boolean,
  ) => {
    selectionTouchedRef.current = true
    setDraftScope(nextScope)
    setDraftKeychain(nextKeychain)
    setActionError(null)
    if (ensureTimerRef.current) {
      clearTimeout(ensureTimerRef.current)
      ensureTimerRef.current = null
    }
    const seq = selectionSeqRef.current + 1
    selectionSeqRef.current = seq
    const match = findExistingMatch(nextScope, nextKeychain)
    if (match) {
      setEnsuring(false)
      setActiveKey(match.id)
      setSelectionNotice('existing')
      return
    }
    setActiveKey(null)
    setSelectionNotice(null)
    setEnsuring(true)
    ensureTimerRef.current = setTimeout(() => {
      ensureTimerRef.current = null
      void ensureInviteForSelection(seq, nextScope, nextKeychain)
    }, 220)
  }

  const focusLink = (link: WorkspaceInviteLink) => {
    selectionTouchedRef.current = true
    selectionSeqRef.current += 1
    if (ensureTimerRef.current) {
      clearTimeout(ensureTimerRef.current)
      ensureTimerRef.current = null
    }
    setEnsuring(false)
    setActiveKey(link.id)
    setDraftScope(link.scope)
    setDraftKeychain(link.keychainScope)
    setSelectionNotice(null)
  }

  useEffect(() => {
    return () => {
      if (ensureTimerRef.current) clearTimeout(ensureTimerRef.current)
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    setLoadError(null)
    const refresh = async () => {
      const defaultAtStart = defaultMutationRef.current
      const invitesAtStart = invitesMutationRef.current
      try {
        const [inviteRaw, rowsRaw] = await Promise.all([
          getWorkspaceInvite({ data: { workspaceId } }),
          listWorkspaceScopedInvites({ data: { workspaceId } }),
        ])
        if (cancelled) return
        const invite = normalizeDefaultInvite(inviteRaw)
        const rows = rowsRaw
          .map(normalizeScopedInvite)
          .filter((item): item is WorkspaceScopedInviteView => Boolean(item))
        if (defaultMutationRef.current === defaultAtStart) {
          setDefaultInvite(invite)
          if (invite) void writeCache(defaultCacheKey, [invite]).catch(() => undefined)
          if (!selectionTouchedRef.current && invite) {
            setDraftScope(invite.scope)
            setDraftKeychain(invite.keychainScope)
          }
        }
        if (invitesMutationRef.current === invitesAtStart) {
          setInvites(rows)
          void writeCache(invitesCacheKey, rows).catch(() => undefined)
        } else {
          updateInvitesState((current) => {
            const currentById = new Map(current.map((item) => [item.id, item]))
            const merged = rows.map((row) => currentById.get(row.id) ?? row)
            const known = new Set(rows.map((row) => row.id))
            const extras = current.filter((item) => !known.has(item.id))
            return [...extras, ...merged]
          })
        }
        if (!selectionTouchedRef.current) {
          setActiveKey((current) => current ?? (invite ? 'default' : rows.find((row) => !row.expired)?.id ?? null))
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

  const scopedInvites = invites ?? []
  const activeLink: WorkspaceInviteLink | null =
    activeKey === 'default'
      ? defaultInvite
      : activeKey
        ? scopedInvites.find((invite) => invite.id === activeKey) ?? null
        : null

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

  const toggleUses = (key: string) => {
    setExpandedUses((current) => ({ ...current, [key]: !current[key] }))
  }

  const startEdit = (link: WorkspaceInviteLink) => {
    focusLink(link)
    setEditingKey(link.id)
    setEditScope(link.scope)
    setEditKeychain(link.keychainScope)
    setEditLabel(link.label ?? '')
    setEditExpiresAt(link.expiresAt)
    setEditError(null)
    setActionError(null)
  }

  const cancelEdit = () => {
    setEditingKey(null)
    setEditError(null)
  }

  const updateValidity = async (link: WorkspaceInviteLink, expiresAt: string | null) => {
    if (savingKey) return
    setSavingKey(link.id)
    setActionError(null)
    try {
      const updatedRaw =
        link.kind === 'default'
          ? await updateWorkspaceDefaultInvite({
              data: { workspaceId, expiresAt },
            })
          : await updateWorkspaceScopedInvite({
              data: { workspaceId, id: link.id, expiresAt },
            })
      const updated = normalizeLink(updatedRaw)
      if (updated) applyInvite(updated)
      if (editingKey === link.id) setEditExpiresAt(expiresAt)
    } catch (caught) {
      setActionError(
        caught instanceof Error ? caught.message : 'Could not update invite validity',
      )
    } finally {
      setSavingKey(null)
    }
  }

  const saveEdit = async (link: WorkspaceInviteLink) => {
    const key = link.id
    if (savingKey) return
    setSavingKey(key)
    setEditError(null)
    const expiryForSave =
      link.expired && editExpiresAt === link.expiresAt ? undefined : editExpiresAt
    try {
      if (editKeychain && !link.keychainScope) {
        const ready = await prepareWorkspaceKeyForAction(
          workspaceId,
          'Unlock your vault to save keychain-access permissions',
        )
        if (!ready) {
          setEditError('Unlock your vault to save keychain-access permissions.')
          return
        }
      }
      if (link.kind === 'default') {
        const updatedRaw = await updateWorkspaceDefaultInvite({
          data: {
            workspaceId,
            scope: editScope,
            keychainScope: editKeychain,
            ...(expiryForSave !== undefined ? { expiresAt: expiryForSave } : {}),
          },
        })
        const updated = normalizeLink(updatedRaw)
        if (updated) applyInvite(updated)
        setDraftScope(editScope)
        setDraftKeychain(editKeychain)
      } else {
        const updatedRaw = await updateWorkspaceScopedInvite({
          data: {
            workspaceId,
            id: key,
            scope: editScope,
            keychainScope: editKeychain,
            label: editLabel.trim().slice(0, 80) || null,
            ...(expiryForSave !== undefined ? { expiresAt: expiryForSave } : {}),
          },
        })
        const updated = normalizeLink(updatedRaw)
        if (updated) applyInvite(updated)
        if (activeKey === key) {
          setDraftScope(editScope)
          setDraftKeychain(editKeychain)
        }
      }
      setEditingKey(null)
      setSelectionNotice(null)
    } catch (caught) {
      setEditError(caught instanceof Error ? caught.message : 'Could not update invite link')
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
      if (activeKey === id) {
        if (defaultInvite) {
          setActiveKey('default')
          setDraftScope(defaultInvite.scope)
          setDraftKeychain(defaultInvite.keychainScope)
        } else {
          setActiveKey(null)
        }
      }
      setConfirmRevokeId(null)
      if (editingKey === id) cancelEdit()
    } catch (caught) {
      setLoadError(caught instanceof Error ? caught.message : 'Could not revoke invite')
    } finally {
      setRevokingId(null)
    }
  }

  const renderPermissionBadges = (scope: WorkspaceAccessScope, keychainScope: boolean) => (
    <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[10px] font-bold tracking-wide text-white uppercase">
      <span className="rounded-full border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-2 py-0.5">
        {scope}
      </span>
      <span className="inline-flex items-center gap-1 rounded-full border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-2 py-0.5">
        <KeyRound size={10} />
        {keychainScope ? 'Keychain access' : 'No keychain'}
      </span>
      <span className="inline-flex items-center gap-1 rounded-full border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-2 py-0.5">
        <Clock size={10} />
        {scope === 'read' ? 'Read-only' : scope === 'write' ? 'Write' : 'Admin'}
      </span>
    </p>
  )

  const renderValidityPresets = (link: WorkspaceInviteLink) => {
    const saving = savingKey === link.id
    return (
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="mr-0.5 text-[10px] font-bold uppercase tracking-wide text-white">
          Validity
        </span>
        {VALIDITY_PRESETS.map((preset) => {
          const active = presetIsActive(link.expiresAt, link.expired, preset.days)
          return (
            <button
              key={preset.key}
              type="button"
              disabled={saving}
              onClick={() => {
                const next =
                  preset.days === null
                    ? null
                    : new Date(Date.now() + preset.days * 24 * 60 * 60 * 1000).toISOString()
                void updateValidity(link, next)
              }}
              className={`rounded-md border px-2 py-1 text-[10px] font-bold transition-colors disabled:opacity-50 ${
                active
                  ? 'border-[#6366F1]/50 bg-[#6366F1]/15 text-white'
                  : 'border-[var(--ob-border)] bg-[var(--ob-canvas)] text-white hover:border-[var(--ob-border-strong)]'
              }`}
            >
              {preset.label}
            </button>
          )
        })}
        {saving && <Loader2 size={11} className="animate-spin text-white" />}
      </div>
    )
  }

  const renderManageControls = (link: WorkspaceInviteLink) => {
    const key = link.id
    const saving = savingKey === key
    return (
      <div className="flex flex-col gap-2.5 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] p-3">
        {link.kind === 'scoped' && (
          <label className="flex flex-col gap-1.5">
            <SidebarLabel>Label (optional)</SidebarLabel>
            <input
              value={editLabel}
              onChange={(event) => setEditLabel(event.target.value)}
              placeholder="Contractor, design review…"
              maxLength={80}
              className={`${SIDEBAR_INPUT} !bg-[var(--ob-surface)]`}
            />
          </label>
        )}
        <div className="flex flex-col gap-1.5">
          <SidebarLabel>Access scope</SidebarLabel>
          <ScopePicker surface="surface" value={editScope} onChange={setEditScope} />
          <PermissionSummary scope={editScope} keychainScope={editKeychain} />
        </div>
        <KeychainToggle surface="surface" checked={editKeychain} onChange={setEditKeychain} />
        <div className="flex flex-col gap-1.5">
          <SidebarLabel>Valid until</SidebarLabel>
          <p className="text-[11px] font-medium text-white">
            {formatExpiryStatus(editExpiresAt, editExpiresAt ? Date.parse(editExpiresAt) <= Date.now() : false)}
          </p>
          <div className="flex flex-wrap items-center gap-1.5">
            {VALIDITY_PRESETS.map((preset) => (
              <button
                key={preset.key}
                type="button"
                disabled={saving}
                onClick={() =>
                  setEditExpiresAt(
                    preset.days === null
                      ? null
                      : new Date(Date.now() + preset.days * 24 * 60 * 60 * 1000).toISOString(),
                  )
                }
                className={`rounded-md border px-2 py-1 text-[10px] font-bold transition-colors disabled:opacity-50 ${
                  presetIsActive(
                    editExpiresAt,
                    editExpiresAt ? Date.parse(editExpiresAt) <= Date.now() : false,
                    preset.days,
                  )
                    ? 'border-[#6366F1]/50 bg-[#6366F1]/15 text-white'
                    : 'border-[var(--ob-border)] bg-[var(--ob-surface)] text-white hover:border-[var(--ob-border-strong)]'
                }`}
              >
                {preset.label}
              </button>
            ))}
          </div>
          <input
            type="datetime-local"
            value={isoToLocalInput(editExpiresAt)}
            onChange={(event) => setEditExpiresAt(localInputToIso(event.target.value))}
            disabled={saving}
            className={`${SIDEBAR_INPUT} !bg-[var(--ob-surface)]`}
          />
          <p className="text-[10px] leading-4 font-medium text-white">
            Leave empty or choose Forever to keep the link active until revoked. Expired links stop
            resolving immediately.
          </p>
        </div>
        <p className="text-[10px] leading-4 font-medium text-white">
          Changes apply when you save. Existing recipients keep the permissions they joined with;
          revoke the link to cut off sharing immediately.
        </p>
        {editError && (
          <p className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-[11px] leading-4 font-medium text-white">
            {editError}
          </p>
        )}
        <div className="flex items-center justify-end gap-1.5">
          <button
            type="button"
            onClick={cancelEdit}
            disabled={saving}
            className="rounded-lg border border-[var(--ob-border)] bg-[var(--ob-surface)] px-2.5 py-1.5 text-[11px] font-semibold text-white transition-colors hover:border-[var(--ob-border-strong)] disabled:opacity-50"
          >
            Cancel
          </button>
          <SidebarPrimaryButton
            onClick={() => void saveEdit(link)}
            disabled={saving}
            accent={INDIGO}
          >
            {saving ? (
              <>
                <Loader2 size={12} className="animate-spin" />
                Saving…
              </>
            ) : (
              'Save changes'
            )}
          </SidebarPrimaryButton>
        </div>
      </div>
    )
  }

  const renderLinkBody = (link: WorkspaceInviteLink, copyKeyId: string) => {
    const linkUrl = `${origin}/workspace/${workspaceId}/${link.code}`
    const copied = copiedKey === copyKeyId
    const disabledCopy = link.expired
    return (
      <>
        <div className="flex items-center gap-2 rounded-lg border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-2.5 py-1.5">
          <Link2 size={12} className="shrink-0 text-white" />
          <span className="min-w-0 flex-1 truncate font-mono text-[10px] text-white">
            {linkUrl}
          </span>
          <button
            type="button"
            disabled={disabledCopy}
            title={disabledCopy ? 'This link has expired — extend validity to share it again' : 'Copy invite link'}
            onClick={() => void copyLink(copyKeyId, link.code)}
            className="inline-flex shrink-0 items-center gap-1 rounded-md border border-[var(--ob-border)] bg-[var(--ob-surface)] px-2 py-1 text-[10px] font-bold text-white transition-colors hover:border-[var(--ob-border-strong)] hover:text-white disabled:cursor-not-allowed disabled:opacity-50"
          >
            {copied ? (
              <Check size={11} className="text-white" />
            ) : (
              <Copy size={11} />
            )}
            {disabledCopy ? 'Expired' : copied ? 'Copied' : 'Copy'}
          </button>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="flex items-center gap-1.5 text-[11px] font-semibold text-white">
            <Clock size={11} />
            {formatExpiryStatus(link.expiresAt, link.expired)}
          </p>
          {link.expired && (
            <span className="rounded-full border border-red-500/35 bg-red-500/10 px-2 py-0.5 text-[9px] font-bold uppercase tracking-wide text-white">
              Expired
            </span>
          )}
        </div>
      </>
    )
  }

  const linkCount = scopedInvites.length + (defaultInvite ? 1 : 0)
  const activeLabel =
    activeLink?.kind === 'default'
      ? 'Default invite link'
      : activeLink?.label || 'Invite link'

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
        <div className="rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-3.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Link2 size={14} className="text-white" />
              <p className="text-xs font-bold text-white">Share permissions</p>
            </div>
            <span className="text-[10px] font-bold tracking-wide text-white uppercase">
              {ensuring ? 'Preparing…' : 'Auto-reuse'}
            </span>
          </div>
          <p className="mt-1 text-[11px] leading-4 font-medium text-white">
            Choose what a recipient can do. If a link already exists for that exact permission and
            keychain combination, we reuse it; otherwise we mint one new link. Links never expire
            unless you set a validity below.
          </p>

          <div className="mt-3 flex flex-col gap-3">
            <div className="flex flex-col gap-1.5">
              <SidebarLabel>Access scope</SidebarLabel>
              <ScopePicker
                surface="canvas"
                value={draftScope}
                onChange={(next) => selectPermissions(next, draftKeychain)}
              />
              <PermissionSummary scope={draftScope} keychainScope={draftKeychain} />
            </div>

            <KeychainToggle
              surface="canvas"
              checked={draftKeychain}
              onChange={(next) => selectPermissions(draftScope, next)}
            />

            {selectionNotice && activeLink && !ensuring && (
              <p className="rounded-lg border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-2.5 py-1.5 text-[10px] font-semibold text-white">
                {selectionNotice === 'existing'
                  ? 'Using the existing link for these permissions.'
                  : 'Created a new link for this permission combination.'}
              </p>
            )}

            {actionError && (
              <p className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-[11px] leading-4 font-medium text-white">
                {actionError}
              </p>
            )}

            {ensuring ? (
              <p className="flex items-center gap-2 rounded-lg border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 py-2.5 text-xs font-medium text-white">
                <Loader2 size={13} className="animate-spin" />
                Finding or creating an invite link…
              </p>
            ) : activeLink ? (
              <div className="flex flex-col gap-2 rounded-lg border border-[#6366F1]/35 bg-[var(--ob-canvas)] p-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-[10px] font-bold tracking-wide text-white uppercase">
                      Active invite link
                    </p>
                    <p className="truncate text-xs font-bold text-white">{activeLabel}</p>
                    {renderPermissionBadges(activeLink.scope, activeLink.keychainScope)}
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      editingKey === activeLink.id
                        ? cancelEdit()
                        : startEdit(activeLink)
                    }
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[var(--ob-border)] bg-[var(--ob-surface)] px-2 py-1 text-[10px] font-bold text-white transition-colors hover:border-[var(--ob-border-strong)]"
                  >
                    <Settings2 size={11} />
                    {editingKey === activeLink.id ? 'Close' : 'Manage'}
                  </button>
                </div>
                {renderLinkBody(activeLink, `active:${activeLink.id}`)}
                {renderValidityPresets(activeLink)}
              </div>
            ) : loading ? (
              <p className="flex items-center gap-2 rounded-lg border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 py-2.5 text-xs font-medium text-white">
                <Loader2 size={13} className="animate-spin" />
                Loading invite links…
              </p>
            ) : (
              <p className="rounded-lg border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 py-2.5 text-xs font-medium text-white">
                Select permissions to find or create an invite link.
              </p>
            )}
          </div>
        </div>

        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[10px] font-bold tracking-wide text-white uppercase">
              Invite links
            </p>
            <span className="rounded-full border border-[var(--ob-border)] bg-[var(--ob-surface)] px-2 py-0.5 text-[10px] font-bold text-white">
              {linkCount}
            </span>
          </div>

          {defaultInvite ? (
            <div
              className={`flex flex-col gap-2 rounded-xl border px-3.5 py-3 ${
                activeLink?.kind === 'default'
                  ? 'border-[#6366F1]/35 bg-[var(--ob-surface)]'
                  : 'border-[var(--ob-border)] bg-[var(--ob-surface)]'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-white">Default invite</p>
                  {renderPermissionBadges(defaultInvite.scope, defaultInvite.keychainScope)}
                </div>
                <button
                  type="button"
                  onClick={() =>
                    editingKey === 'default' ? cancelEdit() : startEdit(defaultInvite)
                  }
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-2 py-1 text-[10px] font-bold text-white transition-colors hover:border-[var(--ob-border-strong)]"
                >
                  <Settings2 size={11} />
                  {editingKey === 'default' ? 'Close' : 'Manage'}
                </button>
              </div>
              {renderLinkBody(defaultInvite, defaultInvite.id)}
              {editingKey === 'default' && renderManageControls(defaultInvite)}
              <InviteUsagePanel
                link={defaultInvite}
                open={Boolean(expandedUses.default)}
                onToggle={() => toggleUses('default')}
              />
            </div>
          ) : loading ? (
            <p className="flex items-center gap-2 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-3.5 py-3 text-xs leading-5 font-medium text-white">
              <Loader2 size={13} className="animate-spin" />
              Preparing default invite link…
            </p>
          ) : (
            <p className="rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-3.5 py-3 text-xs leading-5 font-medium text-white">
              Default invite link is unavailable right now.
            </p>
          )}

          {invites === null && loading ? (
            <p className="flex items-center gap-2 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-3.5 py-3 text-xs leading-5 font-medium text-white">
              <Loader2 size={13} className="animate-spin" />
              Loading invite links…
            </p>
          ) : scopedInvites.length > 0 ? (
            <ul className="flex flex-col gap-2">
              {scopedInvites.map((invite) => {
                const confirming = confirmRevokeId === invite.id
                const revoking = revokingId === invite.id
                const editing = editingKey === invite.id
                const isActive = activeLink?.id === invite.id
                return (
                  <li
                    key={invite.id}
                    className={`flex flex-col gap-2 rounded-xl border px-3.5 py-3 ${
                      isActive
                        ? 'border-[#6366F1]/35 bg-[var(--ob-surface)]'
                        : 'border-[var(--ob-border)] bg-[var(--ob-surface)]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold text-white">
                          {invite.label || 'Invite link'}
                        </p>
                        {renderPermissionBadges(invite.scope, invite.keychainScope)}
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          onClick={() => (editing ? cancelEdit() : startEdit(invite))}
                          className="inline-flex items-center gap-1 rounded-lg border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-2 py-1 text-[10px] font-bold text-white transition-colors hover:border-[var(--ob-border-strong)]"
                        >
                          <Settings2 size={11} />
                          {editing ? 'Close' : 'Manage'}
                        </button>
                        {!confirming && (
                          <button
                            type="button"
                            onClick={() => setConfirmRevokeId(invite.id)}
                            aria-label="Revoke invite"
                            className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border border-[var(--ob-border)] bg-[var(--ob-canvas)] text-white transition-colors hover:border-red-500/40 hover:text-white"
                          >
                            <X size={14} />
                          </button>
                        )}
                      </div>
                    </div>

                    {renderLinkBody(invite, invite.id)}
                    {editing && renderManageControls(invite)}
                    <InviteUsagePanel
                      link={invite}
                      open={Boolean(expandedUses[invite.id])}
                      onToggle={() => toggleUses(invite.id)}
                    />

                    {confirming && (
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-red-500/25 bg-[var(--ob-canvas)] px-3 py-2">
                        <p className="text-[11px] font-medium text-white">
                          Revoke this invite link? Anyone using it will lose access.
                        </p>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setConfirmRevokeId(null)}
                            disabled={revoking}
                            className="rounded-lg border border-[var(--ob-border)] bg-[var(--ob-surface)] px-2 py-1 text-[11px] font-semibold text-white transition-colors hover:border-[var(--ob-border-strong)] disabled:opacity-50"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            onClick={() => void revoke(invite.id)}
                            disabled={revoking}
                            className="inline-flex items-center gap-1 rounded-lg border border-red-500/40 bg-[var(--ob-canvas)] px-2 py-1 text-[11px] font-bold text-white transition-colors hover:bg-red-500/10 disabled:opacity-50"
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
            <p className="rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-3.5 py-3 text-xs leading-5 font-medium text-white">
              Pick a permission combination above and its link will appear here automatically.
            </p>
          )}

          {loadError && (
            <p className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs leading-5 font-medium text-white">
              {loadError}
            </p>
          )}
        </div>
      </div>
    </SidebarFrame>
  )
}
