import { useEffect, useMemo, useState } from 'react'
import { createFileRoute } from '@tanstack/react-router'
import { Bot, CloudOff, Pin, Plus } from 'lucide-react'
import { EmptyState, PageHeader } from '../components/shell/PageHeader'
import { SignInButton } from '../components/auth/SignInButton'
import { AgentComposer } from '../components/agents/AgentComposer'
import { SyncStatusDot } from '../components/common/SyncStatusDot'
import { useObjectSidebar } from '../components/sidebar/ObjectSidebarProvider'
import { useWorkspace } from '../components/workspace/WorkspaceProvider'
import { formatRelativeTime } from '../lib/format'
import type { LocalAgentSession } from '../lib/offline/agent-store'
import type { AgentSession } from '../server/agents'
import { listAgentSessions } from '../server/agents'
import { useCachedRows, useLocalRows } from '../lib/local-first/hooks'
import { useLocalFirstCollection } from '../lib/local-first/collection'
import { useShellSession } from '../components/shell/ShellSessionProvider'
import { getShellState } from '../lib/local-first/shell-store'
import { mergeLocalRows } from '../lib/local-first/merge'
import { getCurrentSession } from '../server/session'

export const Route = createFileRoute('/_app/agents/')({
  head: () => ({ meta: [{ title: 'Agents · Kylrix' }] }),
  loader: async () => {
    if (typeof window !== 'undefined') {
      const snapshot = getShellState()
      return {
        signedIn: Boolean(snapshot?.user),
        sessions: [] as AgentSession[],
        offline: false,
        fromServer: false,
      }
    }
    try {
      const [user, sessions] = await Promise.all([getCurrentSession(), listAgentSessions()])
      return { signedIn: Boolean(user), sessions, offline: false, fromServer: true }
    } catch {
      return { signedIn: false, sessions: [] as AgentSession[], offline: true, fromServer: false }
    }
  },
  component: AgentSessionsPage,
})

type AgentSessionScope = 'workspace' | 'personal' | 'all'

type SessionView = AgentSession & {
  localOnly?: boolean
  cachedOnly?: boolean
  pendingAction?: 'create' | 'update'
}

function AgentSessionsPage() {
  const loaderData = Route.useLoaderData()
  const shell = useShellSession()
  const signedIn = Boolean(shell.user)
  const { rows: sessions, offline } = useLocalFirstCollection<AgentSession>({
    cacheName: 'agent-sessions',
    initialRows: loaderData.sessions,
    initialFromServer: loaderData.fromServer,
    initialOffline: loaderData.offline,
    enabled: signedIn,
    fetchRemote: () => listAgentSessions(),
  })
  const { active } = useWorkspace()
  const { openDetail } = useObjectSidebar()
  const [composerOpen, setComposerOpen] = useState(false)
  const [chosenScope, setChosenScope] = useState<AgentSessionScope | null>(null)
  const { rows: localSessions } = useLocalRows<LocalAgentSession>('agent')
  const cachedSessions = useCachedRows<AgentSession>('agent-sessions')

  const allSessions = useMemo<SessionView[]>(() => {
    const merged = mergeLocalRows<AgentSession>(sessions, cachedSessions, localSessions)
    return [...merged].sort((a, b) =>
      (a.updatedAt ?? '') < (b.updatedAt ?? '') ? 1 : -1,
    )
  }, [cachedSessions, sessions, localSessions])

  // Default to the active workspace tab; personal when no workspace is open.
  // "All" is always one click away so sessions can never look lost.
  const scope: AgentSessionScope = chosenScope ?? (active ? 'workspace' : 'personal')
  const inScope = (session: AgentSession) => {
    if (scope === 'all') return true
    if (scope === 'personal') return !session.workspaceId
    return active ? session.workspaceId === active.id : Boolean(session.workspaceId)
  }
  const visible = allSessions.filter(inScope)
  const counts: Record<AgentSessionScope, number> = {
    workspace: allSessions.filter((session) =>
      active ? session.workspaceId === active.id : Boolean(session.workspaceId),
    ).length,
    personal: allSessions.filter((session) => !session.workspaceId).length,
    all: allSessions.length,
  }

  return (
    <>
      <PageHeader
        title="Agents"
        description="Sessions shared across Claude Code, Codex, and your phone — pick up where you left off."
        action={
          signedIn || offline ? (
            <button
              type="button"
              onClick={() => setComposerOpen(true)}
              className="inline-flex items-center gap-2 rounded-xl bg-[var(--ob-primary)] px-4 py-2 text-sm font-semibold text-[var(--ob-on-primary)] transition-opacity hover:opacity-90 disabled:opacity-50"
            >
              <Plus size={15} />
              New session
            </button>
          ) : undefined
        }
      />

      {offline && (
        <div className="mb-4 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-4 py-3 text-sm text-[var(--ob-text-muted)]">
          <CloudOff size={15} className="shrink-0 text-[var(--ob-text-subtle)]" />
          <span>You are offline. Showing sessions saved on this device.</span>
        </div>
      )}

      {signedIn && (
        <div className="mb-4 inline-flex items-center gap-1 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-1">
          {(['workspace', 'personal', 'all'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setChosenScope(tab)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium capitalize transition-colors ${
                scope === tab
                  ? 'bg-[var(--ob-chip)] text-[var(--ob-text-strong)]'
                  : 'text-[var(--ob-text-muted)] hover:text-[var(--ob-text)]'
              }`}
            >
              {tab === 'workspace' && active ? active.name : tab} ({counts[tab]})
            </button>
          ))}
        </div>
      )}

      {!signedIn && !offline && allSessions.length === 0 ? (
        <EmptyState
          icon={<Bot size={22} />}
          title="No sessions on this device yet"
          description="Start one here and it is saved first. Sign in and it follows you across harnesses."
          action={<SignInButton />}
        />
      ) : visible.length === 0 ? (
        <EmptyState
          icon={<Bot size={22} />}
          title={
            offline
              ? 'Sessions not saved on this device'
              : scope === 'workspace'
                ? 'No sessions in this workspace yet'
                : scope === 'personal'
                  ? 'No personal sessions yet'
                  : 'No agent sessions yet'
          }
          description={
            offline
              ? 'Open a session while online so it can open here next time.'
              : 'Start one here, or connect Claude Code or Codex and it will appear automatically.'
          }
          action={
            !offline && scope !== 'all' && allSessions.length > 0 ? (
              <button
                type="button"
                onClick={() => setChosenScope('all')}
                className="rounded-xl border border-[var(--ob-border)] px-4 py-2 text-sm font-medium text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)]"
              >
                Show all sessions
              </button>
            ) : undefined
          }
        />
      ) : (
        <ul className="flex flex-col gap-2">
          {visible.map((session) => {
            const cardClass =
              'flex items-center gap-3 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-4 py-3 transition-colors hover:border-[var(--ob-border-mid)]'
            const body = (
              <>
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--ob-chip)] text-[var(--ob-text-subtle)]">
                  <Bot size={15} />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex min-w-0 items-center gap-1.5">
                    <p className="flex min-w-0 flex-1 items-center gap-1.5 truncate text-sm font-semibold text-[var(--ob-text-strong)]">
                      {session.isPinned && <Pin size={12} className="shrink-0 text-[var(--ob-primary)]" />}
                      {session.title || 'Untitled session'}
                    </p>
                    <SyncStatusDot kind="agent" id={session.id} />
                  </div>
                  <p className="text-[11px] text-[var(--ob-text-subtle)]">
                    {session.harness ?? 'kylrix'} · {formatRelativeTime(session.updatedAt)}
                  </p>
                </div>
                {session.localOnly && (
                  <span className="shrink-0 rounded-full border border-[var(--ob-border)] px-2 py-0.5 text-[10px] font-medium text-[var(--ob-text-subtle)]">
                    {session.pendingAction === 'update' ? 'Waiting to sync' : 'On this device'}
                  </span>
                )}
                {session.cachedOnly && (offline || !signedIn) && (
                  <span className="shrink-0 rounded-full border border-[var(--ob-border)] px-2 py-0.5 text-[10px] font-medium text-[var(--ob-text-subtle)]">
                    Saved copy
                  </span>
                )}
                {session.status && (
                  <span className="shrink-0 rounded-full border border-[var(--ob-border)] px-2 py-0.5 text-[10px] font-medium uppercase text-[var(--ob-text-subtle)]">
                    {session.status}
                  </span>
                )}
              </>
            )
            return (
              <li key={session.id}>
                <button
                  type="button"
                  onClick={() => openDetail('agent', session.id)}
                  className={`${cardClass} w-full text-left`}
                >
                  {body}
                </button>
              </li>
            )
          })}
        </ul>
      )}
      <AgentComposer
        open={composerOpen}
        onClose={() => setComposerOpen(false)}
        signedIn={signedIn && !offline}
        workspaceId={scope === 'workspace' ? active?.id ?? null : null}
        onSelect={(id) => openDetail('agent', id)}
      />
    </>
  )
}
