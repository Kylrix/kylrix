import { useState } from 'react'
import { createFileRoute, Link, Outlet, useNavigate, useParams, useRouterState } from '@tanstack/react-router'
import { ogImageUrl, pageHead, plainExcerpt } from '../lib/site-meta'
import { ArrowRight, Lock, Users } from 'lucide-react'
import { Logo } from '../components/brand/Logo'
import { SignInButton } from '../components/auth/SignInButton'
import { readCache } from '../lib/offline/store'
import { refreshShell } from '../lib/local-first/shell-store'
import { getCurrentSession } from '../server/session'
import { listWorkspaces } from '../server/workspaces'

type ShellSnapshot = {
  user: Awaited<ReturnType<typeof getCurrentSession>>
  workspaces: Awaited<ReturnType<typeof listWorkspaces>>
}

export const Route = createFileRoute('/workspace/$id')({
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
  head: ({ loaderData, params }) => {
    const workspace = loaderData?.workspace ?? null
    const title = workspace?.name || 'Shared workspace'
    return pageHead({
      title: `${title} · Kylrix`,
      description: plainExcerpt(workspace?.description, 'A shared workspace on Kylrix.', 160),
      path: `/workspace/${params.id}`,
      image: ogImageUrl({ kind: 'workspace', id: params.id }),
      imageAlt: title,
    })
  },
  component: WorkspaceSharePage,
})

function WorkspaceSharePage() {
  const { signedIn, workspace, id } = Route.useLoaderData()
  const params = useParams({ strict: false })
  const navigate = useNavigate()
  const [opening, setOpening] = useState(false)
  const hasNestedInvite = useRouterState({
    select: (state) =>
      state.matches.some((match) => {
        const inviteCode = (match.params as { inviteCode?: unknown }).inviteCode
        return typeof inviteCode === 'string' && inviteCode.length > 0
      }),
  })

  const open = async () => {
    if (!workspace || opening) return
    setOpening(true)
    try {
      await refreshShell({ force: true }).catch(() => undefined)
      localStorage.setItem('kylrix_active_workspace', workspace.id)
      window.dispatchEvent(new CustomEvent('kylrix:active-workspace-changed'))
      await navigate({ to: '/ideas' })
    } finally {
      setOpening(false)
    }
  }

  if (hasNestedInvite) {
    return <Outlet />
  }

  return (
    <div className="min-h-dvh bg-[var(--ob-canvas)] text-[var(--ob-text)]">
      <header className="border-b border-[var(--ob-border)] bg-[var(--ob-surface)]">
        <div className="mx-auto flex h-14 w-full max-w-3xl items-center justify-between px-4 sm:px-6">
          <Logo size={24} to="/" />
          {signedIn ? (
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
        <div className="rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-6 sm:p-8">
          {workspace ? (
            <>
              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-white">
                <Users size={12} />
                Shared workspace
              </span>
              <h1 className="mt-2 text-2xl font-semibold tracking-tight text-[var(--ob-text-strong)]">
                {workspace.name}
              </h1>
              {workspace.description && (
                <p className="mt-2 text-sm leading-6 text-white">
                  {workspace.description}
                </p>
              )}
              <button
                type="button"
                onClick={() => void open()}
                disabled={opening}
                className="mt-6 inline-flex items-center gap-2 rounded-xl bg-[var(--ob-primary)] px-4 py-2.5 text-sm font-semibold text-[var(--ob-on-primary)] transition-colors hover:bg-[var(--ob-primary-dark)] disabled:opacity-50"
              >
                Open workspace
                <ArrowRight size={15} />
              </button>
            </>
          ) : (
            <>
              <Lock size={22} className="text-white" />
              <h1 className="mt-3 text-lg font-semibold text-[var(--ob-text-strong)]">
                {signedIn
                  ? 'This workspace is not available'
                  : 'Sign in to open this workspace'}
              </h1>
              <p className="mt-1 max-w-md text-sm leading-6 text-white">
                {signedIn
                  ? 'It may be private, deleted, or shared with a different account. Ask the owner for an invite.'
                  : 'Shared workspaces belong to an account. Sign in to see whether this one is yours.'}
              </p>
              {!signedIn && (
                <div className="mt-5">
                  <SignInButton className="inline-flex items-center justify-center rounded-xl bg-[var(--ob-primary)] px-4 py-2 text-sm font-semibold text-[var(--ob-on-primary)] transition-colors hover:bg-[var(--ob-primary-dark)]" />
                </div>
              )}
              {signedIn && (
                <p className="mt-4 break-all text-[11px] text-white">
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
