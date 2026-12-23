import { useState } from 'react'
import { ogImageUrl, pageHead, plainExcerpt } from '../lib/site-meta'
import { createFileRoute, Link, useNavigate, useRouter } from '@tanstack/react-router'
import { DoorOpen, LogIn, Users } from 'lucide-react'
import { Logo } from '../components/brand/Logo'
import { SignInButton } from '../components/auth/SignInButton'
import { refreshShell } from '../lib/local-first/shell-store'
import { getWorkspaceJoinPreview, joinWorkspaceByCode } from '../server/workspaces'
import type { WorkspaceJoinPreview } from '../server/workspaces'


function asWorkspaceJoinPreview(value: unknown): WorkspaceJoinPreview | null {
  return value && typeof value === 'object' ? (value as WorkspaceJoinPreview) : null
}

export const Route = createFileRoute('/workspace/$id/$inviteCode')({
  loader: async ({ params }): Promise<WorkspaceJoinPreview | null> => {
    const preview = await getWorkspaceJoinPreview({ data: { code: params.inviteCode } }).catch(
      () => null,
    )
    return preview && preview.workspaceId === params.id ? preview : null
  },
  head: ({ loaderData, params }) => {
    const preview = asWorkspaceJoinPreview(loaderData)
    const title = preview?.name ? `Join ${preview.name}` : 'Join workspace'
    return pageHead({
      title: `${title} · Kylrix`,
      description: plainExcerpt(
        preview?.description,
        'You are invited to a shared workspace on Kylrix.',
        160,
      ),
      path: `/workspace/${params.id}/${params.inviteCode}`,
      image: ogImageUrl({ kind: 'workspace-invite', id: params.inviteCode }),
      imageAlt: preview?.name || 'Join a workspace on Kylrix',
    })
  },
  component: WorkspaceInvitePage,
})

function WorkspaceInvitePage() {
  const preview = asWorkspaceJoinPreview(Route.useLoaderData())
  const params = Route.useParams()
  const router = useRouter()
  const navigate = useNavigate()
  const [busy, setBusy] = useState(false)
  const [joined, setJoined] = useState(false)
  const [resultNote, setResultNote] = useState<string | null>(null)
  const [opening, setOpening] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const join = async () => {
    if (busy || !preview) return
    setBusy(true)
    setError(null)
    try {
      const result = await joinWorkspaceByCode({ data: { code: params.inviteCode } })
      await refreshShell({ force: true }).catch(() => undefined)
      setResultNote(
        result.permissionsUpdated
          ? 'Your workspace permissions were updated.'
          : result.alreadyMember
            ? 'You are already a member.'
            : 'You are in.',
      )
      setJoined(true)
      {
        localStorage.setItem('kylrix_active_workspace', result.workspaceId)
        window.dispatchEvent(new CustomEvent('kylrix:active-workspace-changed'))
      }
      await router.invalidate()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not join this workspace')
    } finally {
      setBusy(false)
    }
  }

  const openWorkspace = async () => {
    if (!preview || opening) return
    setOpening(true)
    try {
      await refreshShell({ force: true }).catch(() => undefined)
      localStorage.setItem('kylrix_active_workspace', preview.workspaceId)
      window.dispatchEvent(new CustomEvent('kylrix:active-workspace-changed'))
      await navigate({ to: '/ideas' })
    } finally {
      setOpening(false)
    }
  }

  return (
    <div className="min-h-dvh bg-[var(--ob-canvas)] text-[var(--ob-text)]">
      <header className="border-b border-[var(--ob-border)] bg-[var(--ob-surface)]">
        <div className="mx-auto flex h-14 w-full max-w-3xl items-center justify-between px-4 sm:px-6">
          <Logo size={24} to="/" />
          {preview?.signedIn ? (
            <Link
              to="/settings"
              className="rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3.5 py-1.5 text-sm font-medium text-white transition-colors hover:border-[var(--ob-border-strong)]"
            >
              Settings
            </Link>
          ) : (
            <SignInButton className="rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3.5 py-1.5 text-sm font-medium text-white transition-colors hover:border-[var(--ob-border-strong)]" />
          )}
        </div>
      </header>

      <main className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6 md:py-12">
        {!preview ? (
          <div className="rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-8 text-center">
            <DoorOpen size={22} className="mx-auto text-white" />
            <h1 className="mt-3 text-lg font-semibold text-[var(--ob-text-strong)]">
              This invite link is not valid
            </h1>
            <p className="mx-auto mt-1 max-w-sm text-sm leading-6 text-white">
              It may have expired or belong to a different workspace. Ask the owner for a fresh
              link.
            </p>
          </div>
        ) : (
          <div className="rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-6 sm:p-8">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold tracking-wider uppercase text-white">
              <Users size={12} />
              Workspace invite
            </span>
            <h1 className="mt-2 text-2xl font-semibold tracking-tight text-[var(--ob-text-strong)]">
              Join {preview.name}
            </h1>
            {preview.description && (
              <p className="mt-2 text-sm leading-6 text-white">
                {preview.description}
              </p>
            )}
            <div className="mt-4 flex flex-wrap gap-2 text-[11px] font-semibold">
              <span className="rounded-full border border-[var(--ob-border)] px-2.5 py-1 text-white capitalize">
                {preview.scope} access
              </span>
              <span className="rounded-full border border-[var(--ob-border)] px-2.5 py-1 text-white">
                {preview.keychainScope ? 'Workspace key access enabled' : 'No workspace key access'}
              </span>
              {preview.scoped && preview.label && (
                <span className="rounded-full border border-[var(--ob-border)] px-2.5 py-1 text-white">
                  {preview.label}
                </span>
              )}
            </div>
            <p className="mt-2 text-xs leading-5 text-white">
              {preview.keychainScope
                ? 'You will be able to view encrypted items pinned to this workspace through the workspace key.'
                : 'Encrypted items such as Secrets, Auth codes, and encrypted Ideas and Goals stay hidden without workspace key access.'}
            </p>

            {error && (
              <p className="mt-4 rounded-xl border border-[var(--ob-danger)]/40 bg-[var(--ob-danger-soft)] px-3 py-2 text-sm text-white">
                {error}
              </p>
            )}

            <div className="mt-6">
              {joined ? (
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                  <p className="text-sm text-white">{resultNote ?? 'You are in.'}</p>
                  <button
                    type="button"
                    onClick={() => void openWorkspace()}
                    disabled={opening}
                    className="inline-flex items-center justify-center rounded-xl bg-[var(--ob-primary)] px-4 py-2 text-sm font-semibold text-[var(--ob-on-primary)] transition-colors hover:bg-[var(--ob-primary-dark)] disabled:opacity-50"
                  >
                    Open workspace
                  </button>
                </div>
              ) : preview.collaborationDisabled ? (
                <div className="flex flex-col gap-3">
                  <p className="rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 py-2 text-sm leading-6 text-white">
                    Collaboration is temporarily disabled for this legacy workspace because it does
                    not have a workspace key. Ask the owner to create a new workspace to share it.
                  </p>
                  {preview.signedIn && (preview.isOwner || preview.alreadyMember) && (
                    <button
                      type="button"
                      onClick={() => void openWorkspace()}
                      disabled={opening}
                      className="inline-flex w-fit items-center justify-center rounded-xl bg-[var(--ob-primary)] px-4 py-2 text-sm font-semibold text-[var(--ob-on-primary)] transition-colors hover:bg-[var(--ob-primary-dark)] disabled:opacity-50"
                    >
                      Open workspace
                    </button>
                  )}
                </div>
              ) : preview.isOwner ? (
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                  <p className="text-sm text-white">
                    You own this workspace. Owner access stays admin with keychain access.
                  </p>
                  <button
                    type="button"
                    onClick={() => void openWorkspace()}
                    disabled={opening}
                    className="inline-flex items-center justify-center rounded-xl bg-[var(--ob-primary)] px-4 py-2 text-sm font-semibold text-[var(--ob-on-primary)] transition-colors hover:bg-[var(--ob-primary-dark)] disabled:opacity-50"
                  >
                    Open workspace
                  </button>
                </div>
              ) : preview.alreadyMember && preview.signedIn ? (
                <div className="flex flex-col gap-3">
                  <p className="text-xs leading-5 text-white">
                    You are already a member
                    {preview.currentScope
                      ? ` with ${preview.currentScope} access${preview.currentKeychainScope ? ' and keychain access' : ' without keychain access'}`
                      : ''}
                    . Accepting this invite replaces your permissions with {preview.scope} access
                    {preview.keychainScope ? ' and keychain access' : ' without keychain access'}.
                  </p>
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                    <button
                      type="button"
                      onClick={() => void join()}
                      disabled={busy}
                      className="inline-flex items-center justify-center rounded-xl bg-[var(--ob-primary)] px-4 py-2 text-sm font-semibold text-[var(--ob-on-primary)] transition-colors hover:bg-[var(--ob-primary-dark)] disabled:opacity-50"
                    >
                      {busy
                        ? 'Applying…'
                        : preview.permissionsDiffer
                          ? 'Accept and replace permissions'
                          : 'Accept invite'}
                    </button>
                    <button
                      type="button"
                      onClick={() => void openWorkspace()}
                      disabled={opening}
                      className="inline-flex items-center justify-center rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-4 py-2 text-sm font-medium text-white transition-colors hover:border-[var(--ob-border-strong)] disabled:opacity-50"
                    >
                      Open workspace
                    </button>
                  </div>
                </div>
              ) : preview.signedIn ? (
                <button
                  type="button"
                  onClick={() => void join()}
                  disabled={busy}
                  className="rounded-xl bg-[var(--ob-primary)] px-4 py-2 text-sm font-semibold text-[var(--ob-on-primary)] transition-colors hover:bg-[var(--ob-primary-dark)] disabled:opacity-50"
                >
                  {busy ? 'Joining…' : `Join ${preview.name}`}
                </button>
              ) : (
                <div className="flex flex-col gap-2 text-sm text-white">
                  <p className="inline-flex items-center gap-1.5">
                    <LogIn size={14} />
                    Sign in first, then join this workspace.
                  </p>
                  <SignInButton className="inline-flex w-fit items-center justify-center rounded-xl bg-[var(--ob-primary)] px-4 py-2 text-sm font-semibold text-[var(--ob-on-primary)] transition-colors hover:bg-[var(--ob-primary-dark)]" />
                </div>
              )}
            </div>
          </div>
        )}
      </main>
    </div>
  )
}
