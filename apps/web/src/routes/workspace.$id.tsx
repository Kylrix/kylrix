import { createFileRoute, Link, useNavigate, useParams } from '@tanstack/react-router'
import { ArrowRight, CloudOff, Lock, Users } from 'lucide-react'
import { Logo } from '../components/brand/Logo'
import { SignInButton } from '../components/auth/SignInButton'
import { readCache } from '../lib/offline/store'
import { getCurrentSession } from '../server/session'
import { listWorkspaces } from '../server/workspaces'

type ShellSnapshot = {
  user: Awaited<ReturnType<typeof getCurrentSession>>
  workspaces: Awaited<ReturnType<typeof listWorkspaces>>
}

export const Route = createFileRoute('/workspace/$id')({
  head: () => ({ meta: [{ title: 'Workspace · Kylrix' }] }),
  loader: async ({ params }) => {
    try {
      const user = await getCurrentSession()
      const workspaces = user ? await listWorkspaces() : []
      return {
        signedIn: Boolean(user),
        workspace: workspaces.find((workspace) => workspace.id === params.id) ?? null,
        id: params.id,
        offline: false,
      }
    } catch {
      const cached = await readCache<ShellSnapshot>('shell')
      const workspaces = cached[0]?.workspaces ?? []
      return {
        signedIn: Boolean(cached[0]?.user),
        workspace: workspaces.find((workspace) => workspace.id === params.id) ?? null,
        id: params.id,
        offline: true,
      }
    }
  },
  component: WorkspaceSharePage,
})

function WorkspaceSharePage() {
  const { signedIn, workspace, id, offline } = Route.useLoaderData()
  const params = useParams({ strict: false })
  const navigate = useNavigate()

  const open = () => {
    if (!workspace) return
    localStorage.setItem('kylrix_active_workspace', workspace.id)
    void navigate({ to: '/ideas' })
  }

  return (
    <div className="min-h-dvh bg-[var(--ob-canvas)] text-[var(--ob-text)]">
      <header className="border-b border-[var(--ob-border)] bg-[var(--ob-panel)]">
        <div className="mx-auto flex h-14 w-full max-w-3xl items-center justify-between px-4 sm:px-6">
          <Logo size={24} to="/" />
          {signedIn ? (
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
        <div className="rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-6 sm:p-8">
          {workspace ? (
            <>
              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--ob-text-subtle)]">
                <Users size={12} />
                Shared workspace
              </span>
              {offline && (
                <span className="ml-2 inline-flex items-center gap-1 rounded-full border border-[var(--ob-border)] px-2 py-0.5 text-[10px] font-medium text-[var(--ob-text-muted)]">
                  <CloudOff size={10} />
                  Saved on this device
                </span>
              )}
              <h1 className="mt-2 text-2xl font-semibold tracking-tight text-[var(--ob-text-strong)]">
                {workspace.name}
              </h1>
              {workspace.description && (
                <p className="mt-2 text-sm leading-6 text-[var(--ob-text-muted)]">
                  {workspace.description}
                </p>
              )}
              <button
                type="button"
                onClick={open}
                className="mt-6 inline-flex items-center gap-2 rounded-xl bg-[var(--ob-primary)] px-4 py-2.5 text-sm font-semibold text-[var(--ob-on-primary)] transition-opacity hover:opacity-90"
              >
                Open workspace
                <ArrowRight size={15} />
              </button>
            </>
          ) : (
            <>
              <Lock size={22} className="text-[var(--ob-text-subtle)]" />
              <h1 className="mt-3 text-lg font-semibold text-[var(--ob-text-strong)]">
                {offline
                  ? 'Workspace not saved on this device'
                  : signedIn
                    ? 'This workspace is not available'
                    : 'Sign in to open this workspace'}
              </h1>
              <p className="mt-1 max-w-md text-sm leading-6 text-[var(--ob-text-muted)]">
                {offline
                  ? 'Open this workspace once while online so it can show up here next time.'
                  : signedIn
                    ? 'It may be private, deleted, or shared with a different account. Ask the owner for an invite.'
                    : 'Shared workspaces belong to an account. Sign in to see whether this one is yours.'}
              </p>
              {!signedIn && !offline && (
                <div className="mt-5">
                  <SignInButton className="inline-flex items-center justify-center rounded-xl bg-[var(--ob-primary)] px-4 py-2 text-sm font-semibold text-[var(--ob-on-primary)] transition-opacity hover:opacity-90" />
                </div>
              )}
              {(offline || signedIn) && (
                <p className="mt-4 break-all text-[11px] text-[var(--ob-text-subtle)]">
                  Workspace {params.id ?? id}
                </p>
              )}
            </>
          )}
        </div>
      </main>
    </div>
  )
}
