import { useState } from 'react'
import { ogImageUrl, pageHead, plainExcerpt } from '../lib/site-meta'
import { createFileRoute, Link, useRouter } from '@tanstack/react-router'
import { DoorOpen, Users } from 'lucide-react'
import { getWorkspaceJoinPreview, joinWorkspaceByCode } from '../server/workspaces'
import type { WorkspaceJoinPreview } from '../server/workspaces'
import { Logo } from '../components/brand/Logo'
import { SignInButton } from '../components/auth/SignInButton'


function asWorkspaceJoinPreview(value: unknown): WorkspaceJoinPreview | null {
  return value && typeof value === 'object' ? (value as WorkspaceJoinPreview) : null
}

export const Route = createFileRoute('/join/$code')({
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
      path: `/join/${params.code}`,
      image: ogImageUrl({ kind: 'workspace-invite', id: params.code }),
      imageAlt: preview?.name || 'Join a workspace on Kylrix',
    })
  },
  loader: async ({ params }): Promise<WorkspaceJoinPreview | null> =>
    getWorkspaceJoinPreview({ data: { code: params.code } }),
  component: JoinWorkspacePage,
})

function JoinWorkspacePage() {
  const preview = asWorkspaceJoinPreview(Route.useLoaderData())
  const params = Route.useParams()
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const [joined, setJoined] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const join = async () => {
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      const result = await joinWorkspaceByCode({ data: { code: params.code } })
      setJoined(true)
      if (typeof window !== 'undefined' && result?.workspaceId) {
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

  return (
    <div className="min-h-dvh bg-[var(--ob-canvas)] text-[var(--ob-text)]">
      <header className="border-b border-[var(--ob-border)] bg-[var(--ob-panel)]">
        <div className="mx-auto flex h-14 w-full max-w-3xl items-center justify-between px-4 sm:px-6">
          <Logo size={24} to="/" />
          {preview?.signedIn ? (
            <Link
              to="/settings"
              className="rounded-xl border border-[var(--ob-border)] px-3.5 py-1.5 text-sm font-medium text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)]"
            >
              Settings
            </Link>
          ) : (
            <SignInButton className="rounded-xl border border-[var(--ob-border)] px-3.5 py-1.5 text-sm font-medium text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)]" />
          )}
        </div>
      </header>

      <main className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6 md:py-12">
        {!preview ? (
          <div className="rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-8 text-center">
            <DoorOpen size={22} className="mx-auto text-[var(--ob-text-subtle)]" />
            <h1 className="mt-3 text-lg font-semibold text-[var(--ob-text-strong)]">
              This invite link is not valid
            </h1>
            <p className="mx-auto mt-1 max-w-sm text-sm text-[var(--ob-text-muted)]">
              Ask whoever shared it for a fresh link.
            </p>
          </div>
        ) : (
          <div className="rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-6 sm:p-8">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold tracking-wider uppercase text-[var(--ob-text-subtle)]">
              <Users size={12} />
              Workspace invite
            </span>
            <h1 className="mt-2 text-2xl font-semibold tracking-tight text-[var(--ob-text-strong)]">
              Join {preview.name}
            </h1>
            {preview.description && (
              <p className="mt-2 text-sm leading-6 text-[var(--ob-text-muted)]">
                {preview.description}
              </p>
            )}
            <div className="mt-4 flex flex-wrap gap-2 text-[11px] font-semibold">
              <span className="rounded-full border border-[var(--ob-border)] px-2.5 py-1 text-[var(--ob-text-muted)] capitalize">
                {preview.scope} access
              </span>
              <span className="rounded-full border border-[var(--ob-border)] px-2.5 py-1 text-[var(--ob-text-muted)]">
                {preview.keychainScope ? 'Keychain access enabled' : 'No keychain access'}
              </span>
              {preview.scoped && preview.label && (
                <span className="rounded-full border border-[var(--ob-border)] px-2.5 py-1 text-[var(--ob-text-muted)]">
                  {preview.label}
                </span>
              )}
            </div>
            <p className="mt-2 text-xs leading-5 text-[var(--ob-text-muted)]">
              {preview.keychainScope
                ? 'You will be able to view encrypted items pinned to this workspace through the owner’s managed keychain.'
                : 'Encrypted items such as Secrets, Auth codes, and encrypted Ideas and Goals stay hidden without keychain access.'}
            </p>

            {error && (
              <p className="mt-4 rounded-xl border border-[var(--ob-danger)]/40 bg-[var(--ob-danger-soft)] px-3 py-2 text-sm text-[var(--ob-danger)]">
                {error}
              </p>
            )}

            <div className="mt-6">
              {joined || preview.alreadyMember ? (
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                  <p className="text-sm text-[var(--ob-text-muted)]">
                    {joined ? 'You are in.' : 'You are already a member.'}
                  </p>
                  <Link
                    to="/ideas"
                    className="inline-flex items-center justify-center rounded-xl bg-[var(--ob-primary)] px-4 py-2 text-sm font-semibold text-[var(--ob-on-primary)] transition-opacity hover:opacity-90"
                  >
                    Open workspace
                  </Link>
                </div>
              ) : preview.signedIn ? (
                <button
                  type="button"
                  onClick={() => void join()}
                  disabled={busy}
                  className="rounded-xl bg-[var(--ob-primary)] px-4 py-2 text-sm font-semibold text-[var(--ob-on-primary)] transition-opacity hover:opacity-90 disabled:opacity-50"
                >
                  {busy ? 'Joining…' : `Join ${preview.name}`}
                </button>
              ) : (
                <div className="flex flex-col gap-2 text-sm text-[var(--ob-text-muted)]">
                  <p>Sign in first, then join this workspace.</p>
                  <SignInButton className="inline-flex w-fit items-center justify-center rounded-xl bg-[var(--ob-primary)] px-4 py-2 text-sm font-semibold text-[var(--ob-on-primary)] transition-opacity hover:opacity-90" />
                </div>
              )}
            </div>
          </div>
        )}
      </main>
    </div>
  )
}
