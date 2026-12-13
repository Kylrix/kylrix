import { useState } from 'react'
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router'
import { Bot, Pin, Plus } from 'lucide-react'
import { EmptyState, PageHeader } from '../components/shell/PageHeader'
import { formatRelativeTime } from '../lib/format'
import { createAgentSession, listAgentSessions } from '../server/agents'
import { getCurrentSession } from '../server/session'

export const Route = createFileRoute('/_app/agents/')({
  loader: async () => {
    const user = await getCurrentSession()
    const sessions = user ? await listAgentSessions() : []
    return { signedIn: Boolean(user), sessions }
  },
  component: AgentSessionsPage,
})

function AgentSessionsPage() {
  const { signedIn, sessions } = Route.useLoaderData()
  const navigate = useNavigate()
  const [busy, setBusy] = useState(false)

  const start = async () => {
    if (busy) return
    setBusy(true)
    try {
      const { id } = await createAgentSession({ data: {} })
      await navigate({ to: '/agents/$id', params: { id } })
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <PageHeader
        title="Agents"
        description="Sessions shared across Claude Code, Codex, and your phone — pick up where you left off."
        action={
          signedIn ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => void start()}
              className="inline-flex items-center gap-2 rounded-xl bg-[var(--ob-primary)] px-4 py-2 text-sm font-semibold text-[var(--ob-on-primary)] transition-opacity hover:opacity-90 disabled:opacity-50"
            >
              <Plus size={15} />
              New session
            </button>
          ) : undefined
        }
      />

      {!signedIn ? (
        <EmptyState
          icon={<Bot size={22} />}
          title="Sign in to see agent sessions"
          description="Sessions belong to your account and follow you across harnesses."
          action={
            <Link
              to="/sign-in"
              className="rounded-xl bg-[var(--ob-primary)] px-4 py-2 text-sm font-semibold text-[var(--ob-on-primary)]"
            >
              Sign in
            </Link>
          }
        />
      ) : sessions.length === 0 ? (
        <EmptyState
          icon={<Bot size={22} />}
          title="No agent sessions yet"
          description="Start one here, or connect Claude Code or Codex and it will appear automatically."
        />
      ) : (
        <ul className="flex flex-col gap-2">
          {sessions.map((session) => (
            <li key={session.id}>
              <Link
                to="/agents/$id"
                params={{ id: session.id }}
                className="flex items-center gap-3 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-4 py-3 transition-colors hover:border-[var(--ob-border-mid)]"
              >
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--ob-chip)] text-[var(--ob-text-subtle)]">
                  <Bot size={15} />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-1.5 truncate text-sm font-semibold text-[var(--ob-text-strong)]">
                    {session.isPinned && <Pin size={12} className="shrink-0 text-[var(--ob-primary)]" />}
                    {session.title || 'Untitled session'}
                  </p>
                  <p className="text-[11px] text-[var(--ob-text-subtle)]">
                    {session.harness ?? 'kylrix'} · {formatRelativeTime(session.updatedAt)}
                  </p>
                </div>
                {session.status && (
                  <span className="shrink-0 rounded-full border border-[var(--ob-border)] px-2 py-0.5 text-[10px] font-medium uppercase text-[var(--ob-text-subtle)]">
                    {session.status}
                  </span>
                )}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  )
}
