import { useEffect, useMemo, useRef, useState } from 'react'
import { createFileRoute, useRouter } from '@tanstack/react-router'
import { Bot, CloudOff, Pin, Plus } from 'lucide-react'
import { EmptyState, PageHeader } from '../components/shell/PageHeader'
import { SignInButton } from '../components/auth/SignInButton'
import { AgentComposer } from '../components/agents/AgentComposer'
import { useObjectSidebar } from '../components/sidebar/ObjectSidebarProvider'
import { useWorkspace } from '../components/workspace/WorkspaceProvider'
import { formatRelativeTime } from '../lib/format'
import {
  deleteLocalAgentSession,
  listLocalAgentSessions,
} from '../lib/offline/agent-store'
import type { LocalAgentSession } from '../lib/offline/agent-store'
import { useOnlineTick } from '../lib/offline/online'
import { readCache, writeCache } from '../lib/offline/store'
import type { AgentSession } from '../server/agents'
import {
  createAgentSession,
  deleteAgentSession,
  listAgentSessions,
  updateAgentSession,
} from '../server/agents'
import { getCurrentSession } from '../server/session'

export const Route = createFileRoute('/_app/agents/')({
  head: () => ({ meta: [{ title: 'Agents · Kylrix' }] }),
  loader: async () => {
    try {
      const user = await getCurrentSession()
      const sessions = user ? await listAgentSessions() : []
      return { signedIn: Boolean(user), sessions, offline: false }
    } catch {
      return { signedIn: false, sessions: [], offline: true }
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
  const { signedIn, sessions, offline } = Route.useLoaderData()
  const { active } = useWorkspace()
  const router = useRouter()
  const { openDetail } = useObjectSidebar()
  const [composerOpen, setComposerOpen] = useState(false)
  const [chosenScope, setChosenScope] = useState<AgentSessionScope | null>(null)
  const [localSessions, setLocalSessions] = useState<LocalAgentSession[]>([])
  const [cachedSessions, setCachedSessions] = useState<AgentSession[]>([])
  const syncing = useRef(false)
  const onlineTick = useOnlineTick()

  useEffect(() => {
    const state = { cancelled: false }
    void listLocalAgentSessions().then((rows) => {
      if (!state.cancelled) setLocalSessions(rows)
    })
    return () => {
      state.cancelled = true
    }
  }, [])

  useEffect(() => {
    if (signedIn && !offline) void writeCache('agent-sessions', sessions)
  }, [signedIn, offline, sessions])

  useEffect(() => {
    if (signedIn && !offline) return
    const state = { cancelled: false }
    void readCache<AgentSession>('agent-sessions').then((rows) => {
      if (!state.cancelled) setCachedSessions(rows)
    })
    return () => {
      state.cancelled = true
    }
  }, [offline, signedIn])

  useEffect(() => {
    if (offline || !signedIn || localSessions.length === 0 || syncing.current) return
    syncing.current = true
    void (async () => {
      const pushed: string[] = []
      try {
        for (const session of localSessions) {
          if (session.pendingDelete) {
            if (session.pendingAction !== 'create') {
              await deleteAgentSession({ data: { id: session.id } })
            }
          } else if (session.pendingAction === 'update') {
            await updateAgentSession({
              data: { id: session.id, title: session.title, isPinned: session.isPinned },
            })
          } else {
            await createAgentSession({
              data: { id: session.id, title: session.title, workspaceId: session.workspaceId },
            })
          }
          await deleteLocalAgentSession(session.id)
          pushed.push(session.id)
        }
        setLocalSessions((rows) => rows.filter((row) => !pushed.includes(row.id)))
        await router.invalidate()
      } catch {
        if (pushed.length > 0) {
          setLocalSessions((rows) => rows.filter((row) => !pushed.includes(row.id)))
        }
      } finally {
        syncing.current = false
      }
    })()
  }, [offline, signedIn, localSessions, router, onlineTick])

  const allSessions = useMemo<SessionView[]>(() => {
    const source = offline || !signedIn ? cachedSessions : sessions
    const localById = new Map(localSessions.map((row) => [row.id, row]))
    const deletedIds = new Set(
      localSessions.filter((row) => row.pendingDelete).map((row) => row.id),
    )
    const seen = new Set<string>()
    const merged: SessionView[] = []
    for (const session of source) {
      if (deletedIds.has(session.id)) continue
      seen.add(session.id)
      merged.push(localById.get(session.id) ?? session)
    }
    for (const session of localSessions) {
      if (seen.has(session.id) || session.pendingDelete) continue
      seen.add(session.id)
      merged.push(session)
    }
    return merged
  }, [offline, signedIn, cachedSessions, sessions, localSessions])

  const refreshLocal = async () => {
    setLocalSessions(await listLocalAgentSessions())
  }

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

  const refreshLocal = async () => {
    setLocalSessions(await listLocalAgentSessions())
  }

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
                  <p className="flex items-center gap-1.5 truncate text-sm font-semibold text-[var(--ob-text-strong)]">
                    {session.isPinned && <Pin size={12} className="shrink-0 text-[var(--ob-primary)]" />}
                    {session.title || 'Untitled session'}
                  </p>
                  <p className="text-[11px] text-[var(--ob-text-subtle)]">
                    {session.harness ?? 'kylrix'} · {formatRelativeTime(session.updatedAt)}
                  </p>
                </div>
                {session.localOnly && (
                  <span className="shrink-0 rounded-full border border-[var(--ob-border)] px-2 py-0.5 text-[10px] font-medium text-[var(--ob-text-subtle)]">
                    {session.pendingAction === 'update' ? 'Waiting to sync' : 'On this device'}
                  </span>
                )}
                {session.cachedOnly && (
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
        onClose={() => {
          setComposerOpen(false)
          void refreshLocal()
        }}
        signedIn={signedIn && !offline}
        workspaceId={scope === 'workspace' ? active?.id ?? null : null}
        onSelect={(id) => openDetail('agent', id)}
      />
    </>
  )
}
