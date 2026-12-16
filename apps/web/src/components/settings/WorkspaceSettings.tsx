import { useEffect, useState } from 'react'
import { useRouter } from '@tanstack/react-router'
import {
  Check,
  Copy,
  Link2,
  Loader2,
  LogOut,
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
import type { Workspace, WorkspaceMemberView } from '../../server/workspaces'
import {
  addWorkspaceMember,
  deleteWorkspace,
  getWorkspaceInvite,
  leaveWorkspace,
  listWorkspaceMembers,
  removeWorkspaceMember,
  updateWorkspace,
} from '../../server/workspaces'

const INPUT_CLASS =
  'h-10 w-full rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 text-sm text-[var(--ob-text)] outline-none placeholder:text-[var(--ob-text-subtle)] focus:border-[var(--ob-primary)]'

const WORKSPACE_SURFACES = {
  surface: 'rounded-[26px] border-2 border-[var(--ob-border)] bg-[var(--ob-surface)] shadow-[0_18px_48px_-28px_rgba(0,0,0,0.85)]',
  panel: 'rounded-[22px] border border-[var(--ob-border-mid)] bg-[var(--ob-panel)]',
  raised: 'rounded-[20px] border border-[var(--ob-border)] bg-[var(--ob-surface-raised)]',
  inset: 'rounded-[18px] border border-[var(--ob-border)] bg-[var(--ob-surface-alt)]',
  featured: 'rounded-[26px] border-2 border-[var(--ob-border-strong)] bg-[var(--ob-panel)] shadow-[0_18px_48px_-28px_rgba(0,0,0,0.85)]',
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
  const accent = WORKSPACE_TONES[tone] ?? WORKSPACE_TONES.indigo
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
            <p className="mt-1 text-xs leading-5 text-[var(--ob-text-muted)]">{description}</p>
          )}
        </div>
      </div>
      {action}
    </div>
  )
}

function WorkspaceDetailsCard({ workspace }: { workspace: Workspace }) {
  const router = useRouter()
  const [nameInput, setNameInput] = useState(workspace.name)
  const [descriptionInput, setDescriptionInput] = useState(workspace.description)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [copiedId, setCopiedId] = useState(false)
  const isOwner = workspace.role === 'owner'

  useEffect(() => {
    setNameInput(workspace.name)
    setDescriptionInput(workspace.description)
  }, [workspace.id, workspace.name, workspace.description])

  const dirty =
    nameInput.trim() !== workspace.name || descriptionInput.trim() !== workspace.description

  const save = async (event: React.FormEvent) => {
    event.preventDefault()
    if (busy || !dirty) return
    setBusy(true)
    setError(null)
    setNotice(null)
    try {
      await updateWorkspace({
        data: { id: workspace.id, name: nameInput, description: descriptionInput },
      })
      setNotice('Workspace details updated.')
      await router.invalidate()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not update the workspace')
    } finally {
      setBusy(false)
    }
  }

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
          <span className="shrink-0 rounded-full border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-2.5 py-1 text-[10px] font-bold tracking-wide text-[var(--ob-text-subtle)] uppercase">
            {workspace.role}
          </span>
        }
      />

      <div className="mt-5">
        {isOwner ? (
          <form onSubmit={(event) => void save(event)} className="flex flex-col gap-4">
            <label className="flex flex-col gap-1.5">
              <span className="text-xs font-semibold text-[var(--ob-text-muted)]">Workspace name</span>
              <input
                value={nameInput}
                onChange={(event) => {
                  setNameInput(event.target.value)
                  setNotice(null)
                }}
                placeholder="Workspace name"
                maxLength={120}
                className={INPUT_CLASS}
              />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="text-xs font-semibold text-[var(--ob-text-muted)]">
                What is this workspace for?
              </span>
              <textarea
                value={descriptionInput}
                onChange={(event) => {
                  setDescriptionInput(event.target.value)
                  setNotice(null)
                }}
                placeholder="Describe the team, project, or shared work."
                maxLength={500}
                rows={3}
                className="w-full resize-y rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 py-2.5 text-sm leading-6 text-[var(--ob-text)] outline-none placeholder:text-[var(--ob-text-subtle)] focus:border-[var(--ob-primary)]"
              />
            </label>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="submit"
                disabled={busy || !dirty}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--ob-primary)] px-4 py-2 text-xs font-bold text-[var(--ob-on-primary)] transition-opacity hover:opacity-90 disabled:opacity-40"
              >
                {busy && <Loader2 size={13} className="animate-spin" />}
                {busy ? 'Saving…' : 'Save changes'}
              </button>
              {notice && <span className="text-xs font-medium text-[var(--ob-success)]">{notice}</span>}
              {error && <span className="text-xs font-medium text-[var(--ob-danger)]">{error}</span>}
            </div>
          </form>
        ) : (
          <div className="flex flex-col gap-4">
            <div className="rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3.5 py-3">
              <p className="text-[10px] font-semibold tracking-wide text-[var(--ob-text-subtle)] uppercase">
                Name
              </p>
              <p className="mt-1 text-sm font-semibold text-[var(--ob-text-strong)]">
                {workspace.name}
              </p>
            </div>
            <div className="rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3.5 py-3">
              <p className="text-[10px] font-semibold tracking-wide text-[var(--ob-text-subtle)] uppercase">
                Description
              </p>
              <p className="mt-1 text-sm leading-6 text-[var(--ob-text-muted)]">
                {workspace.description || 'No description added yet.'}
              </p>
            </div>
            <p className="text-xs leading-5 text-[var(--ob-text-muted)]">
              Only the workspace owner can change these details.
            </p>
          </div>
        )}

        <div className="mt-4 flex items-center justify-between gap-3 rounded-xl border border-[var(--ob-border)] px-3.5 py-2.5">
          <div className="min-w-0">
            <p className="text-[10px] font-semibold tracking-wide text-[var(--ob-text-subtle)] uppercase">
              Workspace ID
            </p>
            <p className="mt-0.5 truncate font-mono text-[11px] text-[var(--ob-text-muted)]">
              {workspace.id}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void copyId()}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-[var(--ob-border)] px-2.5 py-1.5 text-[11px] font-semibold text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text-strong)]"
          >
            {copiedId ? <Check size={12} className="text-[var(--ob-success)]" /> : <Copy size={12} />}
            {copiedId ? 'Copied' : 'Copy'}
          </button>
        </div>
      </div>
    </WorkspaceCard>
  )
}

function WorkspaceCollaboratorsCard({
  workspaceId,
  canManage,
}: {
  workspaceId: string
  canManage: boolean
}) {
  const [members, setMembers] = useState<WorkspaceMemberView[] | null>(null)
  const [refresh, setRefresh] = useState(0)
  const [refreshing, setRefreshing] = useState(false)
  const [identifier, setIdentifier] = useState('')
  const [adding, setAdding] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [confirmRemoveId, setConfirmRemoveId] = useState<string | null>(null)
  const [removingId, setRemovingId] = useState<string | null>(null)
  const [inviteCode, setInviteCode] = useState<string | null>(null)
  const [inviteLoading, setInviteLoading] = useState(canManage)
  const [inviteError, setInviteError] = useState<string | null>(null)
  const [copiedInvite, setCopiedInvite] = useState(false)
  const [origin, setOrigin] = useState('')

  useEffect(() => {
    setOrigin(window.location.origin)
  }, [])

  useEffect(() => {
    let cancelled = false
    const load = async (manual = false) => {
      if (manual) setRefreshing(true)
      try {
        const rows = await listWorkspaceMembers({ data: { workspaceId } })
        if (!cancelled) setMembers(rows)
      } catch (caught) {
        if (!cancelled) {
          setMembers((previous) => previous ?? [])
          setError(caught instanceof Error ? caught.message : 'Could not load collaborators')
        }
      } finally {
        if (!cancelled && manual) setRefreshing(false)
      }
    }
    void load(false)
    return () => {
      cancelled = true
    }
  }, [workspaceId, refresh])

  useEffect(() => {
    if (!canManage) {
      setInviteLoading(false)
      return
    }
    let cancelled = false
    setInviteLoading(true)
    setInviteError(null)
    getWorkspaceInvite({ data: { workspaceId } })
      .then((invite) => {
        if (!cancelled) setInviteCode(invite.code)
      })
      .catch((caught) => {
        if (!cancelled) {
          setInviteCode(null)
          setInviteError(caught instanceof Error ? caught.message : 'Could not create an invite link')
        }
      })
      .finally(() => {
        if (!cancelled) setInviteLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [workspaceId, canManage])

  const addMember = async (event: React.FormEvent) => {
    event.preventDefault()
    const value = identifier.trim()
    if (!value || adding) return
    setAdding(true)
    setError(null)
    setNotice(null)
    try {
      await addWorkspaceMember({ data: { workspaceId, identifier: value } })
      setIdentifier('')
      setNotice('Collaborator added.')
      setRefresh((count) => count + 1)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not add that collaborator')
    } finally {
      setAdding(false)
    }
  }

  const removeMember = async (userId: string) => {
    if (removingId) return
    setRemovingId(userId)
    setError(null)
    setNotice(null)
    try {
      await removeWorkspaceMember({ data: { workspaceId, userId } })
      setConfirmRemoveId(null)
      setNotice('Collaborator removed.')
      setRefresh((count) => count + 1)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not remove that collaborator')
    } finally {
      setRemovingId(null)
    }
  }

  const copyInvite = async () => {
    if (!inviteCode) return
    const link = `${origin}/join/${inviteCode}`
    try {
      await navigator.clipboard.writeText(link)
      setCopiedInvite(true)
      window.setTimeout(() => setCopiedInvite(false), 1600)
    } catch {
      setCopiedInvite(false)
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
              <span className="rounded-full border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-2.5 py-1 text-[10px] font-bold text-[var(--ob-text-subtle)]">
                {memberCount}
              </span>
            )}
            <button
              type="button"
              onClick={() => setRefresh((count) => count + 1)}
              disabled={refreshing}
              aria-label="Refresh collaborators"
              className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text-strong)] disabled:opacity-50"
            >
              <RefreshCw size={13} className={refreshing ? 'animate-spin' : ''} />
            </button>
          </div>
        }
      />

      <div className="mt-4 flex flex-col gap-2">
        {members === null ? (
          <div className="flex items-center gap-2 rounded-xl border border-[var(--ob-border)] px-3.5 py-3 text-xs font-medium text-[var(--ob-text-muted)]">
            <Loader2 size={14} className="animate-spin" />
            Loading collaborators…
          </div>
        ) : members.length === 0 ? (
          <p className="rounded-xl border border-[var(--ob-border)] px-3.5 py-3 text-xs text-[var(--ob-text-muted)]">
            No collaborators yet.
          </p>
        ) : (
          <ul className="flex flex-col gap-2">
            {members.map((member) => {
              const confirming = confirmRemoveId === member.userId
              const removing = removingId === member.userId
              const canRemove = canManage && member.role !== 'owner' && !member.isYou
              return (
                <li
                  key={member.userId}
                  className="flex flex-col gap-2 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3.5 py-3"
                >
                  <div className="flex items-center gap-3">
                    <IdentityAvatar
                      userId={member.userId}
                      displayName={member.name}
                      username={member.username}
                      email={member.email}
                      size={36}
                      borderRadius={12}
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-[var(--ob-text-strong)]">
                        {member.name}
                        {member.isYou ? ' (you)' : ''}
                      </p>
                      <p className="truncate text-xs text-[var(--ob-text-muted)]">
                        {member.username ? `@${member.username} · ` : ''}
                        {member.email}
                      </p>
                    </div>
                    <span className="shrink-0 rounded-full border border-[var(--ob-border)] px-2 py-0.5 text-[10px] font-bold tracking-wide text-[var(--ob-text-subtle)] uppercase">
                      {member.role}
                    </span>
                    {canRemove && !confirming && (
                      <button
                        type="button"
                        onClick={() => setConfirmRemoveId(member.userId)}
                        aria-label={`Remove ${member.name}`}
                        className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-danger)]"
                      >
                        <X size={15} />
                      </button>
                    )}
                  </div>
                  {confirming && canRemove && (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--ob-danger)]/25 px-3 py-2">
                      <p className="text-xs leading-5 text-[var(--ob-text-muted)]">
                        Remove {member.name} from this workspace?
                      </p>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setConfirmRemoveId(null)}
                          disabled={removing}
                          className="rounded-lg border border-[var(--ob-border)] px-2.5 py-1 text-xs font-medium text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] disabled:opacity-50"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={() => void removeMember(member.userId)}
                          disabled={removing}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--ob-danger)]/40 px-2.5 py-1 text-xs font-semibold text-[var(--ob-danger)] transition-colors hover:bg-[var(--ob-danger)]/10 disabled:opacity-50"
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

      {canManage ? (
        <>
          <form onSubmit={(event) => void addMember(event)} className="mt-4 flex flex-col gap-2 sm:flex-row">
            <input
              value={identifier}
              onChange={(event) => {
                setIdentifier(event.target.value)
                setError(null)
                setNotice(null)
              }}
              placeholder="Add by email or username"
              className={`${INPUT_CLASS} flex-1`}
            />
            <button
              type="submit"
              disabled={adding || !identifier.trim()}
              className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[var(--ob-primary)] px-4 text-xs font-bold text-[var(--ob-on-primary)] transition-opacity hover:opacity-90 disabled:opacity-40"
            >
              {adding ? <Loader2 size={13} className="animate-spin" /> : <UserPlus size={14} />}
              {adding ? 'Adding…' : 'Add collaborator'}
            </button>
          </form>

          <div className="mt-4 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3.5 py-3">
            <div className="flex items-center gap-2">
              <Link2 size={14} className="text-[var(--ob-text-muted)]" />
              <p className="text-xs font-semibold text-[var(--ob-text-strong)]">Invite link</p>
            </div>
            {inviteLoading ? (
              <p className="mt-2 flex items-center gap-2 text-xs text-[var(--ob-text-muted)]">
                <Loader2 size={13} className="animate-spin" />
                Preparing invite link…
              </p>
            ) : inviteCode ? (
              <>
                <p className="mt-1 text-[11px] leading-5 text-[var(--ob-text-muted)]">
                  Anyone with this link can join this workspace.
                </p>
                <div className="mt-2 flex items-center gap-2 rounded-lg border border-[var(--ob-border)] bg-[var(--ob-surface)] px-3 py-2">
                  <span className="min-w-0 flex-1 truncate font-mono text-[11px] text-[var(--ob-text-muted)]">
                    {origin}/join/{inviteCode}
                  </span>
                  <button
                    type="button"
                    onClick={() => void copyInvite()}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-[var(--ob-border)] px-2.5 py-1 text-[11px] font-semibold text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text-strong)]"
                  >
                    {copiedInvite ? (
                      <Check size={12} className="text-[var(--ob-success)]" />
                    ) : (
                      <Copy size={12} />
                    )}
                    {copiedInvite ? 'Copied' : 'Copy link'}
                  </button>
                </div>
              </>
            ) : (
              <p className="mt-2 text-xs text-[var(--ob-text-muted)]">
                {inviteError || 'Invite links are unavailable right now.'}
              </p>
            )}
          </div>
        </>
      ) : (
        <p className="mt-4 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3.5 py-3 text-xs leading-5 text-[var(--ob-text-muted)]">
          Only workspace owners can add or remove collaborators and share invite links.
        </p>
      )}

      {(notice || error) && (
        <p
          className={`mt-3 text-xs font-medium ${
            error ? 'text-[var(--ob-danger)]' : 'text-[var(--ob-success)]'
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
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      if (isOwner) {
        await deleteWorkspace({ data: { id: workspace.id } })
      } else {
        await leaveWorkspace({ data: { id: workspace.id } })
      }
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
            className="inline-flex w-fit items-center gap-2 rounded-xl border border-[var(--ob-border)] px-3.5 py-2 text-xs font-semibold text-[var(--ob-text-muted)] transition-colors hover:border-[var(--ob-danger)] hover:text-[var(--ob-danger)]"
          >
            {isOwner ? <Trash2 size={14} /> : <LogOut size={14} />}
            {isOwner ? 'Delete workspace' : 'Leave workspace'}
          </button>
        ) : (
          <div className="flex flex-col gap-2 rounded-xl border border-[var(--ob-danger)]/25 bg-[var(--ob-canvas)] px-3.5 py-3">
            <p className="text-xs leading-5 font-medium text-[var(--ob-text-muted)]">
              {isOwner
                ? 'This cannot be undone. The workspace, its collaborators, and its links to shared items will be removed. The items themselves are not deleted.'
                : 'You will need a new invite to rejoin this workspace.'}
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void act()}
                disabled={busy}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--ob-danger)] bg-[var(--ob-danger-soft,var(--ob-chip))] px-3.5 py-2 text-xs font-bold text-[var(--ob-danger)] transition-opacity hover:opacity-90 disabled:opacity-40"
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
                className="rounded-xl border border-[var(--ob-border)] px-3.5 py-2 text-xs font-medium text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] disabled:opacity-40"
              >
                Cancel
              </button>
            </div>
          </div>
        )}
        {error && <p className="text-xs font-medium text-[var(--ob-danger)]">{error}</p>}
      </div>
    </WorkspaceCard>
  )
}

export function WorkspaceSettings() {
  const { active } = useWorkspace()

  if (!active) {
    return (
      <WorkspaceCard variant="inset" className="flex flex-col items-center gap-3 py-10 text-center">
        <span className="flex h-12 w-12 items-center justify-center rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] text-[var(--ob-text-muted)]">
          <Users size={22} />
        </span>
        <div>
          <h3 className="text-base font-black tracking-tight text-[var(--ob-text-strong)] [font-family:var(--font-display)]">
            You&apos;re using your personal space
          </h3>
          <p className="mx-auto mt-1 max-w-md text-xs leading-5 text-[var(--ob-text-muted)]">
            Shared workspace settings, collaborators, and invite links appear here when a workspace
            is active. Use the workspace switcher in the sidebar to create or join one.
          </p>
        </div>
      </WorkspaceCard>
    )
  }

  return (
    <div className="flex flex-col gap-5">
      <WorkspaceDetailsCard key={`details:${active.id}`} workspace={active} />
      <WorkspaceCollaboratorsCard
        key={`collaborators:${active.id}`}
        workspaceId={active.id}
        canManage={active.role === 'owner'}
      />
      <WorkspaceDangerCard key={`danger:${active.id}`} workspace={active} />
    </div>
  )
}
