import { staticPageHead } from '../lib/site-meta'
import { useMemo, useState } from 'react'
import { createFileRoute } from '@tanstack/react-router'
import { Bot, Pin, Plus } from 'lucide-react'
import { ObjectOverflowButton } from '../components/context-menu/ObjectOverflowButton'
import { ContextMenuTarget } from '../components/context-menu/ContextMenuTarget'
import { useContextMenu } from '../components/context-menu/ContextMenuProvider'
import { buildObjectMenuItems } from '../components/context-menu/ObjectMenu'
import { useWorkspaceMove } from '../components/context-menu/WorkspaceMoveMenu'
import { EmptyState, PageHeader } from '../components/shell/PageHeader'
import { SignInButton } from '../components/auth/SignInButton'
import { ObjectCrudSidebar } from '../components/sidebar/ObjectCrudSidebar'
import { SyncStatusDot } from '../components/common/SyncStatusDot'
import { useObjectSidebar } from '../components/sidebar/object-sidebar-context'
import { getStoredActiveWorkspaceId, useWorkspace, workspaceScopeId } from '../components/workspace/WorkspaceProvider'
import { formatRelativeTime } from '../lib/format'
import type { LocalAgentSession } from '../lib/offline/agent-store'
import {
  buildPendingAgentDelete,
  deleteLocalAgentSession,
  saveLocalAgentSession,
} from '../lib/offline/agent-store'
import { cancelPending, enqueuePending } from '../lib/local-first/queue'
import { nudgeSync } from '../lib/local-first/sync'
import type { AgentSession } from '../server/agents'
import { listAgentSessions } from '../server/agents'
import { useCachedRows, useLocalRows } from '../lib/local-first/hooks'
import { useLocalFirstCollection } from '../lib/local-first/collection'
import { useShellSession } from '../components/shell/ShellSessionProvider'
import { getShellState } from '../lib/local-first/shell-store'
import { mergeLocalRows } from '../lib/local-first/merge'
import { getCurrentSession } from '../server/session'

export const Route = createFileRoute('/_app/agents/')({
  head: () => staticPageHead('agents'),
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
  const { active } = useWorkspace()
  const storedWorkspaceId = getStoredActiveWorkspaceId()
  const activeWorkspaceId = active ? workspaceScopeId(active) : storedWorkspaceId
  const { rows: sessions, offline } = useLocalFirstCollection<AgentSession>({
    cacheName: 'agent-sessions',
    initialRows: loaderData.sessions,
    initialFromServer: loaderData.fromServer,
    initialOffline: loaderData.offline,
    enabled: signedIn,
    fetchRemote: () => listAgentSessions(),
    revalidateKey: activeWorkspaceId ?? 'personal',
    hasScopedRows: (rows) =>
      rows.some((session) =>
        active ? session.workspaceId === active.id : Boolean(session.workspaceId),
      ),
  })
  const { openDetail, confirmDelete } = useObjectSidebar()
  const { openMenu } = useContextMenu()
  const getMoveItems = useWorkspaceMove()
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

  const removeSession = async (session: SessionView) => {
    if (session.localOnly && session.pendingAction === 'create') {
      await deleteLocalAgentSession(session.id).catch(() => {})
      await cancelPending('agent', session.id)
      return
    }
    await saveLocalAgentSession(buildPendingAgentDelete(session)).catch(() => {})
    await enqueuePending('agent', session.id, 'delete')
    nudgeSync()
  }

  const showSessionMenu = (session: SessionView) => {
    const title = session.title || 'Untitled session'
    openMenu({
      title: `Session: ${title}`,
      items: buildObjectMenuItems({
        kind: 'agent',
        title,
        isPinned: session.isPinned,
        moveItems: getMoveItems({
          kind: 'agent',
          id: session.id,
          title,
          row: session,
          sourceWorkspaceId: session.workspaceId ?? null,
        }),
        onOpen: () => openDetail('agent', session.id),
        onCopyText: () => navigator.clipboard.writeText(title),
        onDelete: () =>
          confirmDelete({
            kind: 'agent',
            id: session.id,
            title,
            onConfirm: () => removeSession(session),
          }),
      }),
    })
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
              className="inline-flex items-center gap-2 rounded-xl bg-[var(--ob-primary)] px-4 py-2 text-sm font-semibold text-[var(--ob-on-primary)] transition-colors hover:bg-[var(--ob-primary-dark)] disabled:opacity-50"
            >
              <Plus size={15} />
              New session
            </button>
          ) : undefined
        }
      />

      {signedIn && (
        <div className="mb-4 inline-flex items-center gap-1 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-1">
          {(['workspace', 'personal', 'all'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setChosenScope(tab)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium capitalize transition-colors ${
                scope === tab
                  ? 'bg-[var(--ob-primary)] text-[var(--ob-on-primary)]'
                  : 'bg-[var(--ob-canvas)] text-white'
              }`}
            >
              {tab === 'workspace' && active ? active.name : tab} ({counts[tab]})
            </button>
          ))}
        </div>
      )}

      {!signedIn && allSessions.length === 0 ? (
        <EmptyState
          icon={<Bot size={22} />}
          title="No agent sessions yet"
          description="Start one here, or connect Claude Code or Codex and it will appear automatically."
          action={<SignInButton />}
        />
      ) : visible.length === 0 ? (
        <EmptyState
          icon={<Bot size={22} />}
          title={
            scope === 'workspace'
              ? 'No sessions in this workspace yet'
              : scope === 'personal'
                ? 'No personal sessions yet'
                : 'No agent sessions yet'
          }
          description="Start one here, or connect Claude Code or Codex and it will appear automatically."
          action={
            scope !== 'all' && allSessions.length > 0 ? (
              <button
                type="button"
                onClick={() => setChosenScope('all')}
                className="rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-4 py-2 text-sm font-medium text-white transition-colors hover:border-[var(--ob-border-strong)]"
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
              'flex items-center gap-3 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-4 py-3 transition-colors hover:border-[var(--ob-border-strong)]'
            const body = (
              <>
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--ob-canvas)] text-white">
                  <Bot size={15} />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex min-w-0 items-center gap-1.5">
                    <p className="flex min-w-0 flex-1 items-center gap-1.5 truncate text-sm font-semibold text-[var(--ob-text-strong)]">
                      {session.isPinned && <Pin size={12} className="shrink-0 text-white" />}
                      {session.title || 'Untitled session'}
                    </p>
                    <SyncStatusDot kind="agent" id={session.id} />
                  </div>
                  <p className="text-[11px] text-white">
                    {session.harness ?? 'kylrix'} · {formatRelativeTime(session.updatedAt)}
                  </p>
                </div>
                {session.status && (
                  <span className="shrink-0 rounded-full border border-[var(--ob-border)] px-2 py-0.5 text-[10px] font-medium uppercase text-white">
                    {session.status}
                  </span>
                )}
              </>
            )
            return (
              <li key={session.id}>
                <ContextMenuTarget
                  data-search-hit={`agent_session:${session.id}`}
                  onMenu={() => showSessionMenu(session)}
                  className={`${cardClass} group`}
                >
                  <button
                    type="button"
                    onClick={() => openDetail('agent', session.id)}
                    className="flex min-w-0 flex-1 items-center gap-3 text-left"
                  >
                    {body}
                  </button>
                  <ObjectOverflowButton
                    kind="agent"
                    id={session.id}
                    title={session.title || 'Untitled session'}
                    workspaceId={session.workspaceId ?? null}
                    row={session}
                    onDelete={() => removeSession(session)}
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] text-white transition-colors hover:border-[var(--ob-border-strong)]"
                  />
                </ContextMenuTarget>
              </li>
            )
          })}
        </ul>
      )}
      <ObjectCrudSidebar
        mode="create"
        kind="agent"
        open={composerOpen}
        onClose={() => setComposerOpen(false)}
        signedIn={signedIn && !offline}
        workspaceId={scope === 'workspace' ? active?.id ?? null : null}
        onSelect={(id) => openDetail('agent', id)}
      />
    </>
  )
}
