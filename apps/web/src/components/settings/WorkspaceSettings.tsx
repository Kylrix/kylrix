import { useEffect, useState } from 'react'
import { useRouter } from '@tanstack/react-router'
import {
  Check,
  Copy,
  Link2,
  Loader2,
  LogOut,
  Pencil,
  RefreshCw,
  Settings2,
  ShieldAlert,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { IdentityAvatar } from '../common/IdentityAvatar'
import { useWorkspace } from '../workspace/WorkspaceProvider'
import { useVaultSession } from '../vault/vault-session-context'
import { purgeLocalWorkspaceData } from '../../lib/offline/store'
import { hydrateInboxConversationList } from '../../lib/local-first/inbox-hydrate'
import type { Workspace, WorkspaceMemberView } from '../../server/workspaces'
import {
  deleteWorkspace,
  leaveWorkspace,
  listWorkspaceMembers,
  removeWorkspaceMember,
} from '../../server/workspaces'
import {
  AddCollaboratorSidebar,
  EditCollaboratorSidebar,
  ScopedInvitesSidebar,
  WorkspaceDetailsSidebar,
} from './WorkspaceSidebars'

const WORKSPACE_SURFACES = {
  surface: 'rounded-[26px] border-2 border-[var(--ob-border)] bg-[var(--ob-surface)] shadow-[0_18px_48px_-28px_rgba(0,0,0,0.85)]',
  panel: 'rounded-[22px] border border-[var(--ob-border-mid)] bg-[var(--ob-surface)]',
  raised: 'rounded-[20px] border border-[var(--ob-border)] bg-[var(--ob-surface)]',
  inset: 'rounded-[18px] border border-[var(--ob-border)] bg-[var(--ob-surface)]',
  featured: 'rounded-[26px] border-2 border-[var(--ob-border-strong)] bg-[var(--ob-surface)] shadow-[0_18px_48px_-28px_rgba(0,0,0,0.85)]',
} as const

type WorkspaceCardVariant = keyof typeof WORKSPACE_SURFACES

function WorkspaceCard({
  children,
  className = '',
  variant = 'surface',
}: {
  children: React.ReactNode
  className?: string
  variant?: WorkspaceCardVariant
}) {
  return (
    <section className={`${WORKSPACE_SURFACES[variant]} p-5 md:p-6 ${className}`}>{children}</section>
  )
}

const WORKSPACE_TONES: Record<string, string> = {
  indigo: 'var(--ob-tone-indigo)',
  emerald: 'var(--ob-tone-emerald)',
  teal: 'var(--ob-tone-teal)',
  amber: 'var(--ob-tone-amber)',
  rose: 'var(--ob-tone-rose)',
  danger: 'var(--ob-danger)',
}

function WorkspaceHeading({
  icon: Icon,
  title,
  description,
  action,
  tone = 'indigo',
}: {
  icon: LucideIcon
  title: string
  description?: string
  action?: React.ReactNode
  tone?: keyof typeof WORKSPACE_TONES
}) {
  const accent = WORKSPACE_TONES[tone]
  const toneVar = tone === 'danger' ? 'var(--ob-danger)' : `var(--ob-tone-${tone === 'indigo' ? 'indigo-soft' : tone})`
  return (
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="flex min-w-0 items-start gap-3">
        <span
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border"
          style={{
            color: toneVar,
            backgroundColor: `color-mix(in srgb, ${accent} 14%, var(--ob-surface))`,
            borderColor: `color-mix(in srgb, ${accent} 32%, transparent)`,
          }}
        >
          <Icon size={18} />
        </span>
        <div className="min-w-0">
          <h2 className="text-base font-black tracking-tight text-[var(--ob-text-strong)] [font-family:var(--font-display)]">
            {title}
          </h2>
          {description && (
            <p className="mt-1 text-xs leading-5 text-white">{description}</p>
          )}
        </div>
      </div>
      {action}
    </div>
  )
}

function WorkspaceDetailsCard({ workspace }: { workspace: Workspace }) {
  const [editOpen, setEditOpen] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const [copiedId, setCopiedId] = useState(false)
  const isOwner = workspace.role === 'owner'

  const copyId = async () => {
    try {
      await navigator.clipboard.writeText(workspace.id)
      setCopiedId(true)
      window.setTimeout(() => setCopiedId(false), 1600)
    } catch {
      // Clipboard may be unavailable.
    }
  }

  return (
    <WorkspaceCard variant="featured">
      <WorkspaceHeading
        icon={Settings2}
        tone="indigo"
        title="Workspace details"
        description="The name and description shown to everyone in this workspace."
        action={
          <div className="flex items-center gap-2">
            {isOwner && (
              <button
                type="button"
                onClick={() => {
                  setNotice(null)
                  setEditOpen(true)
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 py-1.5 text-xs font-semibold text-[var(--ob-text-strong)] transition-colors hover:border-[var(--ob-border-strong)]"
              >
                <Pencil size={13} />
                Edit details
              </button>
            )}
            {workspace.isPersonal && (
              <span className="shrink-0 rounded-full border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-2.5 py-1 text-[10px] font-bold tracking-wide text-white uppercase">
                Personal
              </span>
            )}
            <span className="shrink-0 rounded-full border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-2.5 py-1 text-[10px] font-bold tracking-wide text-white uppercase">
              {workspace.role}
            </span>
          </div>
        }
      />

      <div className="mt-5">
        <div className="flex flex-col gap-4">
          <div className="rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3.5 py-3">
            <p className="text-[10px] font-semibold tracking-wide text-white uppercase">
              Name
            </p>
            <p className="mt-1 text-sm font-semibold text-[var(--ob-text-strong)]">
              {workspace.name}
            </p>
          </div>
          <div className="rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3.5 py-3">
            <p className="text-[10px] font-semibold tracking-wide text-white uppercase">
              Description
            </p>
            <p className="mt-1 text-sm leading-6 text-white">
              {workspace.description || 'No description added yet.'}
            </p>
          </div>
          {!isOwner && (
            <p className="text-xs leading-5 text-white">
              Only the workspace owner can change these details.
            </p>
          )}
          {notice && <p className="text-xs font-medium text-white">{notice}</p>}
        </div>

        <div className="mt-4 flex items-center justify-between gap-3 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3.5 py-2.5">
          <div className="min-w-0">
            <p className="text-[10px] font-semibold tracking-wide text-white uppercase">
              Workspace ID
            </p>
            <p className="mt-0.5 truncate font-mono text-[11px] text-white">
              {workspace.id}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void copyId()}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-[var(--ob-border)] bg-[var(--ob-surface)] px-2.5 py-1.5 text-[11px] font-semibold text-white transition-colors hover:border-[var(--ob-border-strong)] hover:text-[var(--ob-text-strong)]"
          >
            {copiedId ? <Check size={12} className="text-white" /> : <Copy size={12} />}
            {copiedId ? 'Copied' : 'Copy'}
          </button>
        </div>
      </div>

      {isOwner && (
        <WorkspaceDetailsSidebar
          open={editOpen}
          workspace={workspace}
          onClose={() => setEditOpen(false)}
          onSaved={(nextNotice) => {
            setEditOpen(false)
            setNotice(nextNotice)
          }}
        />
      )}
    </WorkspaceCard>
  )
}

function normalizeMembers(raw: unknown): WorkspaceMemberView[] {
  return Array.isArray(raw) ? (raw as WorkspaceMemberView[]) : []
}

function WorkspaceCollaboratorsCard({
  workspaceId,
  workspaceName,
  keyScheme,
  canManage,
}: {
  workspaceId: string
  workspaceName: string
  keyScheme?: Workspace['keyScheme']
  canManage: boolean
}) {
  const collaborationDisabled = keyScheme === 'legacy'
  const { ensureWorkspaceKey, unlockVaultForAction } = useVaultSession()
  const [members, setMembers] = useState<WorkspaceMemberView[] | null>(null)
  const [refresh, setRefresh] = useState(0)
  const [refreshing, setRefreshing] = useState(false)
  const [addOpen, setAddOpen] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [confirmRemoveId, setConfirmRemoveId] = useState<string | null>(null)
  const [removingId, setRemovingId] = useState<string | null>(null)
  const [editingMember, setEditingMember] = useState<WorkspaceMemberView | null>(null)
  const [scopedOpen, setScopedOpen] = useState(false)

  useEffect(() => {
    let cancelled = false
    const load = async () => {
      try {
        const rows: unknown = await listWorkspaceMembers({ data: { workspaceId } })
        if (!cancelled) {
          setMembers(normalizeMembers(rows))
          if (!collaborationDisabled) {
            void ensureWorkspaceKey(workspaceId).catch(() => undefined)
          }
        }
      } catch (caught) {
        if (!cancelled) {
          setMembers((previous) => previous ?? [])
          setError(caught instanceof Error ? caught.message : 'Could not load collaborators')
        }
      } finally {
        if (!cancelled) setRefreshing(false)
      }
    }
    void load()
    return () => {
      cancelled = true
    }
  }, [workspaceId, refresh, collaborationDisabled, ensureWorkspaceKey])

  const removeMember = async (userId: string) => {
    if (removingId) return
    const target = members?.find((member) => member.userId === userId)
    if (target?.keychainScope) {
      const unlocked = await unlockVaultForAction(
        'Unlock your vault to remove a collaborator with keychain access',
      )
      if (!unlocked) return
    }
    setRemovingId(userId)
    setError(null)
    setNotice(null)
    try {
      await removeWorkspaceMember({ data: { workspaceId, userId } })
      await hydrateInboxConversationList().catch(() => undefined)
      if (target?.keychainScope) {
        await ensureWorkspaceKey(workspaceId, { force: true }).catch(() => undefined)
      }
      setConfirmRemoveId(null)
      setNotice('Collaborator removed.')
      setRefresh((count) => count + 1)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not remove that collaborator')
    } finally {
      setRemovingId(null)
    }
  }

  const memberCount = members?.length ?? null

  return (
    <WorkspaceCard variant="raised">
      <WorkspaceHeading
        icon={Users}
        tone="teal"
        title="Collaborators"
        description="People who can work inside this workspace."
        action={
          <div className="flex items-center gap-2">
            {memberCount !== null && (
              <span className="rounded-full border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-2.5 py-1 text-[10px] font-bold text-white">
                {memberCount}
              </span>
            )}
            <button
              type="button"
              onClick={() => {
                setRefreshing(true)
                setRefresh((count) => count + 1)
              }}
              disabled={refreshing}
              aria-label="Refresh collaborators"
              className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] text-white transition-colors hover:border-[var(--ob-border-strong)] hover:text-[var(--ob-text-strong)] disabled:opacity-50"
            >
              <RefreshCw size={13} className={refreshing ? 'animate-spin' : ''} />
            </button>
          </div>
        }
      />

      <div className="mt-4 flex flex-col gap-2">
        {members === null ? (
          <div className="flex items-center gap-2 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3.5 py-3 text-xs font-medium text-white">
            <Loader2 size={14} className="animate-spin" />
            Loading collaborators…
          </div>
        ) : members.length === 0 ? (
          <p className="rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3.5 py-3 text-xs text-white">
            No collaborators yet.
          </p>
        ) : (
          <ul className="flex flex-col gap-2">
            {members.map((member) => {
              const confirming = confirmRemoveId === member.userId
              const removing = removingId === member.userId
              const canRemove = canManage && member.role !== 'owner' && !member.isYou
              const canEdit = canRemove && !collaborationDisabled
              return (
                <li
                  key={member.userId}
                  className="flex flex-col gap-2 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3.5 py-3"
                >
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        setError(null)
                        setNotice(null)
                        setEditingMember(member)
                      }}
                      disabled={!canEdit}
                      aria-label={canEdit ? `Edit permissions for ${member.name}` : undefined}
                      title={canEdit ? 'Edit permissions' : undefined}
                      className={`flex min-w-0 flex-1 items-center gap-3 text-left ${
                        canEdit ? 'cursor-pointer' : 'cursor-default'
                      }`}
                    >
                      <IdentityAvatar
                        src={member.image}
                        userId={member.userId}
                        displayName={member.name}
                        username={member.username}
                        email={member.email}
                        size={36}
                        borderRadius={12}
                      />
                      <span className="min-w-0 flex-1">
                        <span className="flex min-w-0 items-center gap-1.5">
                          <span className="truncate text-sm font-semibold text-[var(--ob-text-strong)]">
                            {member.name}
                            {member.isYou ? ' (you)' : ''}
                          </span>
                          {canEdit && (
                            <Pencil size={12} className="shrink-0 text-white" aria-hidden="true" />
                          )}
                        </span>
                        <span className="block truncate text-xs text-white">
                          {member.username ? `@${member.username} · ` : ''}
                          {member.email}
                        </span>
                      </span>
                    </button>
                    <span className="shrink-0 rounded-full border border-[var(--ob-border)] bg-[var(--ob-surface)] px-2 py-0.5 text-[10px] font-bold tracking-wide text-white uppercase">
                      {member.role === 'owner' ? 'owner' : member.scope}
                    </span>
                    {member.keychainScope && (
                      <span className="shrink-0 rounded-full border border-[var(--ob-border)] bg-[var(--ob-surface)] px-2 py-0.5 text-[10px] font-bold tracking-wide text-white uppercase">
                        keychain
                      </span>
                    )}
                    {canRemove && !confirming && (
                      <button
                        type="button"
                        onClick={() => setConfirmRemoveId(member.userId)}
                        aria-label={`Remove ${member.name}`}
                        className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-[var(--ob-border)] bg-[var(--ob-surface)] text-white transition-colors hover:border-[var(--ob-danger)]/40 hover:text-white"
                      >
                        <X size={15} />
                      </button>
                    )}
                  </div>
                  {confirming && canRemove && (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--ob-danger)]/25 bg-[var(--ob-surface)] px-3 py-2">
                      <p className="text-xs leading-5 text-white">
                        Remove {member.name} from this workspace?
                      </p>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setConfirmRemoveId(null)}
                          disabled={removing}
                          className="rounded-lg border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-2.5 py-1 text-xs font-medium text-white transition-colors hover:border-[var(--ob-border-strong)] disabled:opacity-50"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={() => void removeMember(member.userId)}
                          disabled={removing}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--ob-danger)]/40 bg-[var(--ob-canvas)] px-2.5 py-1 text-xs font-semibold text-white transition-colors hover:bg-[var(--ob-danger)]/10 disabled:opacity-50"
                        >
                          {removing && <Loader2 size={12} className="animate-spin" />}
                          {removing ? 'Removing…' : 'Remove'}
                        </button>
                      </div>
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
        )}
      </div>

      {collaborationDisabled ? (
        <p className="mt-4 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3.5 py-3 text-xs leading-5 text-white">
          Collaboration is temporarily disabled for this legacy workspace because it does not have
          a workspace key. Create a new workspace to add collaborators and share invite links.
          Existing collaborators can still be removed.
        </p>
      ) : canManage ? (
        <>
          <button
            type="button"
            onClick={() => {
              setError(null)
              setNotice(null)
              setAddOpen(true)
            }}
            className="mt-4 inline-flex w-fit items-center justify-center gap-1.5 rounded-xl bg-[var(--ob-primary)] px-4 py-2 text-xs font-bold text-[var(--ob-on-primary)] transition-colors hover:bg-[var(--ob-primary-dark)]"
          >
            <UserPlus size={14} />
            Add collaborator
          </button>

          <AddCollaboratorSidebar
            open={addOpen}
            workspaceId={workspaceId}
            onClose={() => setAddOpen(false)}
            onAdded={(nextNotice) => {
              setAddOpen(false)
              setNotice(nextNotice)
              setRefresh((count) => count + 1)
            }}
          />

          <EditCollaboratorSidebar
            open={Boolean(editingMember)}
            workspaceId={workspaceId}
            member={editingMember}
            onClose={() => setEditingMember(null)}
            onUpdated={(nextNotice) => {
              setEditingMember(null)
              setNotice(nextNotice)
              setRefresh((count) => count + 1)
            }}
          />

          <div className="mt-4 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3.5 py-3">
            <div className="flex items-center gap-2">
              <Link2 size={14} className="text-white" />
              <p className="text-xs font-semibold text-[var(--ob-text-strong)]">Invite</p>
            </div>
            <p className="mt-1 text-[11px] leading-5 text-white">
              Share a link with explicit read, write, or admin access and optional keychain access.
              Open the invite panel to copy the default link, mint fresh links, or manage existing
              link permissions.
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setError(null)
                  setNotice(null)
                  setScopedOpen(true)
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--ob-border)] bg-[var(--ob-surface)] px-2.5 py-1.5 text-[11px] font-semibold text-[var(--ob-text-strong)] transition-colors hover:border-[var(--ob-border-strong)]"
              >
                <Copy size={12} />
                Copy invite link
              </button>
              <span className="text-[11px] text-white">
                Default link, permissions, and multiple invites.
              </span>
            </div>
          </div>

          <ScopedInvitesSidebar
            open={scopedOpen}
            workspaceId={workspaceId}
            workspaceName={workspaceName}
            onClose={() => setScopedOpen(false)}
          />
        </>
      ) : (
        <p className="mt-4 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3.5 py-3 text-xs leading-5 text-white">
          Only workspace owners and admins can add, edit, or remove collaborators and share invite
          links.
        </p>
      )}

      {(notice || error) && (
        <p
          className={`mt-3 text-xs font-medium ${
            error ? 'text-white' : 'text-white'
          }`}
        >
          {error || notice}
        </p>
      )}
    </WorkspaceCard>
  )
}

function WorkspaceDangerCard({ workspace }: { workspace: Workspace }) {
  const router = useRouter()
  const { setActive } = useWorkspace()
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const isOwner = workspace.role === 'owner'

  const act = async () => {
    setBusy(true)
    setError(null)
    try {
      if (isOwner) {
        await deleteWorkspace({ data: { id: workspace.id } })
      } else {
        await leaveWorkspace({ data: { id: workspace.id } })
      }
      await purgeLocalWorkspaceData(workspace.id)
      setActive(null)
      await router.invalidate()
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : isOwner
            ? 'Could not delete the workspace'
            : 'Could not leave the workspace',
      )
      setBusy(false)
      setConfirming(false)
    }
  }

  return (
    <WorkspaceCard variant="panel" className="border-[var(--ob-danger)]/20">
      <WorkspaceHeading
        icon={ShieldAlert}
        title={isOwner ? 'Delete workspace' : 'Leave workspace'}
        description={
          isOwner
            ? 'Deleting removes the workspace, its collaborators, and its links to shared items.'
            : 'You will lose access to this workspace and its shared items.'
        }
        tone="danger"
      />
      <div className="mt-4 flex flex-col gap-3">
        {!confirming ? (
          <button
            type="button"
            onClick={() => {
              setConfirming(true)
              setError(null)
            }}
            className="inline-flex w-fit items-center gap-2 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:border-[var(--ob-danger)] hover:text-white"
          >
            {isOwner ? <Trash2 size={14} /> : <LogOut size={14} />}
            {isOwner ? 'Delete workspace' : 'Leave workspace'}
          </button>
        ) : (
          <div className="flex flex-col gap-2 rounded-xl border border-[var(--ob-danger)]/25 bg-[var(--ob-canvas)] px-3.5 py-3">
            <p className="text-xs leading-5 font-medium text-white">
              {isOwner
                ? 'This cannot be undone. The workspace, its collaborators, and its links to shared items will be removed. The items themselves are not deleted.'
                : 'You will need a new invite to rejoin this workspace.'}
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void act()}
                disabled={busy}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--ob-danger)] bg-[var(--ob-danger)]/10 px-3.5 py-2 text-xs font-bold text-white transition-colors hover:bg-[var(--ob-danger)]/20 disabled:opacity-40"
              >
                {busy && <Loader2 size={13} className="animate-spin" />}
                {busy
                  ? isOwner
                    ? 'Deleting…'
                    : 'Leaving…'
                  : isOwner
                    ? 'Yes, delete permanently'
                    : 'Yes, leave this workspace'}
              </button>
              <button
                type="button"
                onClick={() => setConfirming(false)}
                disabled={busy}
                className="rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-3.5 py-2 text-xs font-medium text-white transition-colors hover:border-[var(--ob-border-strong)] disabled:opacity-40"
              >
                Cancel
              </button>
            </div>
          </div>
        )}
        {error && <p className="text-xs font-medium text-white">{error}</p>}
      </div>
    </WorkspaceCard>
  )
}

export function WorkspaceSettings() {
  const { active } = useWorkspace()

  if (!active) {
    return (
      <WorkspaceCard variant="inset" className="flex flex-col items-center gap-3 py-10 text-center">
        <span className="flex h-12 w-12 items-center justify-center rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] text-white">
          <Users size={22} />
        </span>
        <div>
          <h3 className="text-base font-black tracking-tight text-[var(--ob-text-strong)] [font-family:var(--font-display)]">
            You&apos;re using your personal space
          </h3>
          <p className="mx-auto mt-1 max-w-md text-xs leading-5 text-white">
            Shared workspace settings, collaborators, and invite links appear here when a workspace
            is active. Use the workspace switcher in the sidebar to create or join one.
          </p>
        </div>
      </WorkspaceCard>
    )
  }

  const isPersonalOwner = active.isPersonal && active.role === 'owner'
  return (
    <div className="flex flex-col gap-5">
      <WorkspaceDetailsCard key={`details:${active.id}`} workspace={active} />
      <WorkspaceCollaboratorsCard
        key={`collaborators:${active.id}`}
        workspaceId={active.id}
        workspaceName={active.name}
        keyScheme={active.keyScheme}
        canManage={active.role === 'owner' || active.scope === 'admin'}
      />
      {!isPersonalOwner && <WorkspaceDangerCard key={`danger:${active.id}`} workspace={active} />}
    </div>
  )
}
