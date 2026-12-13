import { useState } from 'react'
import { createFileRoute, Link, useRouter } from '@tanstack/react-router'
import { DoorOpen, Users } from 'lucide-react'
import { getWorkspaceJoinPreview, joinWorkspaceByCode } from '../server/workspaces'

export const Route = createFileRoute('/join/$code')({
  loader: ({ params }) => getWorkspaceJoinPreview({ data: { code: params.code } }),
  component: JoinWorkspacePage,
})

function JoinWorkspacePage() {
  const preview = Route.useLoaderData()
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
      await joinWorkspaceByCode({ data: { code: params.code } })
      setJoined(true)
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
          <Link to="/" className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[var(--ob-primary)] text-sm font-bold text-[var(--ob-on-primary)]">
              K
            </span>
            <span className="text-base font-semibold tracking-tight text-[var(--ob-text-strong)]">
              Kylrix
            </span>
          </Link>
          <Link
            to={preview?.signedIn ? '/settings' : '/sign-in'}
            className="rounded-xl border border-[var(--ob-border)] px-3.5 py-1.5 text-sm font-medium text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)]"
          >
            {preview?.signedIn ? 'Settings' : 'Sign in'}
          </Link>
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
                  <p>Sign in first, then open this link again to join.</p>
                  <Link
                    to="/sign-in"
                    className="inline-flex w-fit items-center justify-center rounded-xl bg-[var(--ob-primary)] px-4 py-2 text-sm font-semibold text-[var(--ob-on-primary)] transition-opacity hover:opacity-90"
                  >
                    Sign in
                  </Link>
                </div>
              )}
            </div>
          </div>
        )}
      </main>
    </div>
  )
}
