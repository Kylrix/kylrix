import { useEffect, useMemo, useRef, useState } from 'react'
import { ObjectOverflowButton } from '../context-menu/ObjectOverflowButton'
import { ObjectHistoryControls } from '../sidebar/ObjectHistoryControls'
import {
  Bot,
  Check,
  ChevronDown,
  Copy,
  Globe,
  GlobeLock,
  Pin,
  PinOff,
  Waypoints,
} from 'lucide-react'
import type { SidebarLayerApi } from '../sidebar/NativeSidebar'
import { MarkdownContent } from '../markdown/MarkdownContent'
import { MarkdownEditor } from '../markdown/MarkdownEditor'
import {
  SidebarCard,
  SidebarDoneButton,
  SidebarFrame,
  SidebarGhostButton,
  SidebarLabel,
  SIDEBAR_INPUT,
} from '../sidebar/SidebarChrome'
import { formatRelativeTime } from '../../lib/format'
import type { AgentMessage, AgentSession, AgentSessionHandoff } from '../../server/agents'
import {
  getAgentSession,
  getAgentSessionHandoff,
  listAgentMessages,
  runAgentTurn,
} from '../../server/agents'
import { ToolCallList } from './ToolCallCard'
import {
  buildLocalAgentCheckpoint,
  buildLocalAgentMessage,
  buildPendingAgentDelete,
  buildPendingAgentUpdate,
  deleteLocalAgentSession,
  getLocalAgentSession,
  listLocalAgentCheckpoints,
  listLocalAgentMessages,
  saveLocalAgentCheckpoint,
  saveLocalAgentMessage,
  saveLocalAgentSession,
} from '../../lib/offline/agent-store'
import { cancelPending, enqueuePending } from '../../lib/local-first/queue'
import { nudgeSync } from '../../lib/local-first/sync'
import { SyncStatusDot } from '../common/SyncStatusDot'
import { ObjectMetadataCard } from '../common/ObjectMetadataCard'
import type {
  LocalAgentCheckpoint,
  LocalAgentMessage,
} from '../../lib/offline/agent-store'
import { readCacheEntry, readCacheSync, writeCache } from '../../lib/offline/store'
import { LOCAL_FIRST_TTL_MS } from '../../lib/local-first/freshness'
import { useLiveObjectRow } from '../../lib/local-first/hooks'
import { matchesAgentRealtimeEvent } from '../../lib/agent-session-realtime'

const CHECKPOINT_KINDS = ['progress', 'decision', 'blocker', 'handoff'] as const

type AgentView = AgentSession & { localOnly?: boolean; pendingAction?: 'create' | 'update' }

export function AgentDetailSidebar({ api, id }: { api: SidebarLayerApi; id: string }) {
  const initialSession =
    readCacheSync<AgentSession>(`agent:session:${id}`)?.items.find((row) => row.id === id) ??
    readCacheSync<AgentSession>('agent-sessions')?.items.find((row) => row.id === id) ??
    null
  const initialMessages = readCacheSync<AgentMessage>(`agent:messages:${id}`)?.items ?? []
  const initialHandoff =
    readCacheSync<NonNullable<AgentSessionHandoff>>(`agent:handoff:${id}`)?.items[0] ?? null
  const [session, setSession] = useState<AgentView | null>(initialSession)
  const [messages, setMessages] = useState<AgentMessage[]>(initialMessages)
  const [handoff, setHandoff] = useState<NonNullable<AgentSessionHandoff> | null>(
    initialHandoff,
  )
  const [pendingMessages, setPendingMessages] = useState<LocalAgentMessage[]>([])
  const [pendingCheckpoints, setPendingCheckpoints] = useState<LocalAgentCheckpoint[]>([])
  const [loading, setLoading] = useState(!initialSession)
  const [busy, setBusy] = useState(false)
  const [sending, setSending] = useState(false)
  const [title, setTitle] = useState('')
  const [draft, setDraft] = useState('')
  const [handoffOpen, setHandoffOpen] = useState(false)
  const [copiedHandoff, setCopiedHandoff] = useState(false)
  const [addingCheckpoint, setAddingCheckpoint] = useState(false)
  const [checkpointSummary, setCheckpointSummary] = useState('')
  const [checkpointNext, setCheckpointNext] = useState('')
  const [checkpointKind, setCheckpointKind] = useState<(typeof CHECKPOINT_KINDS)[number]>('progress')
  const [savingCheckpoint, setSavingCheckpoint] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const bottomRef = useRef<HTMLDivElement>(null)

  const applySession = (next: AgentView | null, markLocal: boolean) => {
    setSession(next ? (markLocal ? { ...next, localOnly: true } : next) : next)
    setTitle(next?.title ?? '')
  }

  const restoreSession = (row: Record<string, unknown>) => {
    const next = row as unknown as AgentView
    applySession(next, true)
  }

  useEffect(() => {
    const state = { cancelled: false }
    const isCancelled = () => state.cancelled
    void (async () => {
      const [local, localMessages, localCheckpoints] = await Promise.all([
        getLocalAgentSession(id).catch(() => null),
        listLocalAgentMessages(id).catch(() => []),
        listLocalAgentCheckpoints(id).catch(() => []),
      ])
      if (isCancelled()) return
      if (local?.pendingDelete) {
        applySession(null, false)
        setLoading(false)
        return
      }
      if (local) {
        applySession(local, true)
        setLoading(false)
      }
      setPendingMessages(localMessages)
      setPendingCheckpoints(localCheckpoints)
      const [sessionEntry, messagesEntry, handoffEntry] = await Promise.all([
        readCacheEntry<AgentSession>(`agent:session:${id}`).catch(() => null),
        readCacheEntry<AgentMessage>(`agent:messages:${id}`).catch(() => null),
        readCacheEntry<NonNullable<AgentSessionHandoff>>(`agent:handoff:${id}`).catch(
          () => null,
        ),
      ])
      if (isCancelled()) return
      const cachedSession =
        sessionEntry?.items.find((row) => row.id === id) ??
        readCacheSync<AgentSession>('agent-sessions')?.items.find((row) => row.id === id) ??
        null
      if (!local) {
        if (cachedSession) {
          applySession(cachedSession, false)
          setLoading(false)
        }
        if (messagesEntry) setMessages(messagesEntry.items)
        if (handoffEntry) setHandoff(handoffEntry.items[0] ?? null)
      }
      const savedAt = sessionEntry?.savedAt ? Date.parse(sessionEntry.savedAt) : 0
      const fresh =
        Boolean(sessionEntry?.savedAt) &&
        Number.isFinite(savedAt) &&
        Date.now() - savedAt < LOCAL_FIRST_TTL_MS
      if (fresh && !local) return
      let remote: AgentSession | null = null
      let remoteMessages: AgentMessage[] | null = null
      let remoteHandoff: NonNullable<AgentSessionHandoff> | null | undefined = undefined
      try {
        ;[remote, remoteMessages, remoteHandoff] = await Promise.all([
          !local || !local.localOnly
            ? getAgentSession({ data: { id } }).catch(() => null)
            : Promise.resolve(null),
          listAgentMessages({ data: { sessionId: id } }).catch(() => null),
          getAgentSessionHandoff({ data: { id } }).catch(() => undefined),
        ])
      } catch {
        remote = null
      }
      if (isCancelled()) return
      if (local) {
        if (remote && !local.pendingAction && !local.pendingDelete) {
          const localRow = local
          if ((remote.updatedAt ?? '') > (localRow.updatedAt ?? '')) {
            applySession(remote, false)
            void writeCache(`agent:session:${id}`, [remote]).catch(() => undefined)
          }
        }
      } else if (remote) {
        applySession(remote, false)
        void writeCache(`agent:session:${id}`, [remote]).catch(() => undefined)
      } else if (!cachedSession) {
        applySession(null, false)
      }
      if (remoteMessages) {
        setMessages(remoteMessages)
        void writeCache(`agent:messages:${id}`, remoteMessages).catch(() => undefined)
      }
      if (remoteHandoff !== undefined) {
        setHandoff(remoteHandoff)
        void writeCache(`agent:handoff:${id}`, remoteHandoff ? [remoteHandoff] : []).catch(
          () => undefined,
        )
      }
      setLoading(false)
    })()
    const onSynced = (event: Event) => {
      const detail = (event as CustomEvent<{ kind?: string; id?: string }>).detail
      if (detail.kind !== 'agent' || detail.id !== id) return
      void Promise.all([
        listLocalAgentMessages(id).catch(() => []),
        listLocalAgentCheckpoints(id).catch(() => []),
        listAgentMessages({ data: { sessionId: id } }).catch(() => []),
        getAgentSessionHandoff({ data: { id } }).catch(() => null),
      ]).then(([localMessages, localCheckpoints, remoteMessages, remoteHandoff]) => {
        if (state.cancelled) return
        setPendingMessages(localMessages)
        setPendingCheckpoints(localCheckpoints)
        setMessages(remoteMessages)
        setHandoff(remoteHandoff)
      })
    }
    window.addEventListener('kylrix-local-synced', onSynced)
    return () => {
      state.cancelled = true
      window.removeEventListener('kylrix-local-synced', onSynced)
    }
  }, [id])

  useEffect(() => {
    if (!id) return
    let cancelled = false
    const refresh = async () => {
      const [remoteMessages, remoteHandoff] = await Promise.all([
        listAgentMessages({ data: { sessionId: id } }).catch(() => null),
        getAgentSessionHandoff({ data: { id } }).catch(() => undefined),
      ])
      if (cancelled) return
      if (remoteMessages) {
        setMessages(remoteMessages)
        void writeCache(`agent:messages:${id}`, remoteMessages).catch(() => undefined)
      }
      if (remoteHandoff !== undefined) {
        setHandoff(remoteHandoff)
        void writeCache(`agent:handoff:${id}`, remoteHandoff ? [remoteHandoff] : []).catch(
          () => undefined,
        )
      }
    }
    const onRemote = (event: Event) => {
      const detail = (event as CustomEvent<unknown>).detail
      if (!matchesAgentRealtimeEvent(detail, { sessionId: id })) return
      void refresh()
    }
    window.addEventListener('kylrix-remote-change', onRemote)
    const timer = window.setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return
      void refresh()
    }, 12_000)
    return () => {
      cancelled = true
      window.removeEventListener('kylrix-remote-change', onRemote)
      window.clearInterval(timer)
    }
  }, [id])

  const allMessages = useMemo(() => [...messages, ...pendingMessages], [messages, pendingMessages])

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ block: 'end' })
  }, [allMessages.length])

  const liveSession = useLiveObjectRow<AgentView>('agent', id, `agent:session:${id}`)
  useEffect(() => {
    if (!liveSession) return
    if (session && String(liveSession.updatedAt ?? '') <= String(session.updatedAt ?? '')) return
    setSession((previous) => (previous ? { ...previous, ...liveSession } : liveSession))
    if (liveSession.title && liveSession.title !== title) setTitle(liveSession.title)
    setLoading(false)
  }, [liveSession, session, title])

  const patchSession = async (
    current: AgentView,
    patch: Partial<Pick<AgentSession, 'title' | 'isPinned' | 'isPublic'>>,
  ) => {
    const pending = buildPendingAgentUpdate(current, patch)
    await saveLocalAgentSession(pending)
    await enqueuePending('agent', current.id, 'upsert')
    nudgeSync()
    setSession({ ...pending, localOnly: true })
    if (patch.title !== undefined) setTitle(pending.title)
  }

  const persistPatch = async (
    patch: Partial<Pick<AgentSession, 'title' | 'isPinned' | 'isPublic'>>,
  ) => {
    if (!session || busy) return
    const current = session
    setBusy(true)
    try {
      await patchSession(current, patch)
    } finally {
      setBusy(false)
    }
  }

  const saveTitle = () => {
    const next = title.trim()
    if (!next || !session || next === session.title) return
    void persistPatch({ title: next })
  }

  const remove = async () => {
    if (!session || busy) return
    setBusy(true)
    try {
      if (session.localOnly && session.pendingAction === 'create') {
        await deleteLocalAgentSession(id).catch(() => {})
        await cancelPending('agent', id)
      } else {
        await saveLocalAgentSession(buildPendingAgentDelete(session))
        await enqueuePending('agent', id, 'delete')
        nudgeSync()
      }
      api.close()
    } finally {
      setBusy(false)
    }
  }

  const send = async () => {
    const content = draft.trim()
    if (!content || sending) return
    setSending(true)
    setError(null)
    try {
      const pendingCreate = Boolean(session?.localOnly && session.pendingAction === 'create')
      const online = typeof navigator === 'undefined' || navigator.onLine !== false
      if (!pendingCreate && online) {
        const temp: LocalAgentMessage = {
          ...buildLocalAgentMessage(id, content),
          source: 'kylrix-web',
          localOnly: true,
          pendingSend: false,
        }
        setPendingMessages((rows) => [...rows, temp])
        setDraft('')
        try {
          await runAgentTurn({ data: { sessionId: id, content } })
          const [remoteMessages, remoteHandoff] = await Promise.all([
            listAgentMessages({ data: { sessionId: id } }).catch(() => []),
            getAgentSessionHandoff({ data: { id } }).catch(() => null),
          ])
          setMessages(remoteMessages)
          setHandoff(remoteHandoff)
          setPendingMessages((rows) => rows.filter((row) => row.id !== temp.id))
          void writeCache(`agent:messages:${id}`, remoteMessages).catch(() => undefined)
          void writeCache(`agent:handoff:${id}`, remoteHandoff ? [remoteHandoff] : []).catch(
            () => undefined,
          )
          return
        } catch (runError) {
          setPendingMessages((rows) => rows.filter((row) => row.id !== temp.id))
          if (!(typeof navigator !== 'undefined' && navigator.onLine === false)) {
            console.error('[agent-sidebar] run failed', runError)
            setError('Sidekick could not finish that message. Try again.')
            return
          }
        }
      }
      const queued = buildLocalAgentMessage(id, content)
      await saveLocalAgentMessage(queued)
      setPendingMessages((rows) => [...rows, queued])
      setDraft('')
      nudgeSync()
    } finally {
      setSending(false)
    }
  }

  const saveCheckpoint = async () => {
    if (!checkpointSummary.trim() || savingCheckpoint) return
    setSavingCheckpoint(true)
    setError(null)
    try {
      const queued = buildLocalAgentCheckpoint(id, {
        summary: checkpointSummary,
        next: checkpointNext || undefined,
        kind: checkpointKind,
      })
      await saveLocalAgentCheckpoint(queued)
      setPendingCheckpoints((rows) => [...rows, queued])
      setCheckpointSummary('')
      setCheckpointNext('')
      setCheckpointKind('progress')
      setAddingCheckpoint(false)
      nudgeSync()
    } finally {
      setSavingCheckpoint(false)
    }
  }

  const copyHandoff = async () => {
    if (!handoff) return
    try {
      await navigator.clipboard.writeText(handoff.markdown)
      setCopiedHandoff(true)
      window.setTimeout(() => setCopiedHandoff(false), 1500)
    } catch {
      setCopiedHandoff(false)
    }
  }

  const checkpointCount =
    (handoff?.brief?.checkpointCount ?? handoff?.checkpoints.length ?? 0) +
    pendingCheckpoints.length

  const rows = [
    ...(handoff?.checkpoints ?? []).slice(-6).map((checkpoint) => ({
      id: checkpoint.id,
      label: `#${checkpoint.seq} · ${checkpoint.kind}`,
      summary: checkpoint.summary,
      title: checkpoint.title,
      pending: false,
    })),
    ...pendingCheckpoints.map((checkpoint) => ({
      id: checkpoint.id,
      label: `Draft · ${checkpoint.kind}`,
      summary: checkpoint.summary,
      title: null as string | null,
      pending: true,
    })),
  ]

  return (
    <SidebarFrame
      dataSearchHit={`agent_session:${id}`}
      icon={<Bot size={15} />}
      accent="#F59E0B"
      title={session?.title || 'Agent session'}
      titleAccessory={session ? <SyncStatusDot kind="agent" id={session.id} /> : undefined}
      subtitle={
        session
          ? `${session.harness || 'kylrix'} · ${session.status || 'active'}`
          : loading
            ? 'Loading...'
            : 'Not found'
      }
      onClose={() => api.close()}
      headerActions={
        session ? (
          <>
            <ObjectHistoryControls
              kind="agent"
              id={session.id}
              current={session}
              disabled={busy}
              onRestored={restoreSession}
            />
            <button
              type="button"
              onClick={() => void persistPatch({ isPinned: !session.isPinned })}
              disabled={busy}
              title={session.isPinned ? 'Unpin session' : 'Pin session'}
              className={`flex h-8 w-8 items-center justify-center rounded-xl border transition-all disabled:opacity-40 ${
                session.isPinned
                  ? 'border-[#F59E0B]/40 bg-[#F59E0B]/15 text-white'
                  : 'border-[var(--ob-border)] bg-[var(--ob-surface)] text-white hover:border-[var(--ob-border-strong)]'
              }`}
            >
              {session.isPinned ? <PinOff size={14} /> : <Pin size={14} />}
            </button>
            <button
              type="button"
              onClick={() => void persistPatch({ isPublic: !session.isPublic })}
              disabled={busy}
              title={session.isPublic ? 'Make private' : 'Share session'}
              className={`flex h-8 w-8 items-center justify-center rounded-xl border transition-all disabled:opacity-40 ${
                session.isPublic
                  ? 'border-[#F59E0B]/40 bg-[#F59E0B]/15 text-white'
                  : 'border-[var(--ob-border)] bg-[var(--ob-surface)] text-white hover:border-[var(--ob-border-strong)]'
              }`}
            >
              {session.isPublic ? <GlobeLock size={14} /> : <Globe size={14} />}
            </button>
            <ObjectOverflowButton
  kind="agent"
  id={session.id}
  title={session.title || 'Untitled'}
  workspaceId={session.workspaceId ?? null}
  row={session}
  onDelete={remove}
  disabled={busy}
/>
          </>
        ) : undefined
      }
      footer={
        session ? (
          <div className="flex items-end gap-2">
            <div className="min-w-0 flex-1 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 py-1 transition-colors focus-within:border-[#F59E0B]/50">
              <MarkdownEditor
                value={draft}
                onChange={setDraft}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' && !event.shiftKey) {
                    event.preventDefault()
                    void send()
                  }
                }}
                placeholder="Send a message to this session..."
                minHeight={44}
                className="text-sm"
              />
            </div>
            <SidebarDoneButton
              onClick={() => void send()}
              disabled={!draft.trim()}
              busy={sending}
              label="Send"
              icon={false}
              accent="#F59E0B"
            />
          </div>
        ) : undefined
      }
    >
      {loading ? (
        <p className="py-12 text-center text-xs text-white">Loading session...</p>
      ) : !session ? (
        <p className="py-12 text-center text-xs text-white">This session could not be found.</p>
      ) : (
        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-2 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] p-4">
            <SidebarLabel>Session name</SidebarLabel>
            <input
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              onBlur={saveTitle}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault()
                  event.currentTarget.blur()
                }
              }}
              maxLength={120}
              placeholder="Session name"
              className={SIDEBAR_INPUT}
            />
            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
              <span className="rounded-full border border-[var(--ob-border)] px-2 py-0.5 font-mono text-[10px] uppercase text-white">
                {session.status || 'active'}
              </span>
              <span className="rounded-full border border-[var(--ob-border)] px-2 py-0.5 font-mono text-[10px] uppercase text-white">
                {session.harness || 'kylrix'}
              </span>
              <span className="ml-auto font-mono text-[10px] text-white">
                {formatRelativeTime(session.updatedAt)}
              </span>
            </div>
          </div>

          {error && (
            <p className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-white">
              {error}
            </p>
          )}

          <ObjectMetadataCard
            id={session.id}
            workspaceId={session.workspaceId}
            createdAt={session.createdAt}
            updatedAt={session.updatedAt}
          />

          <section className="rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-canvas)]">
            <button
              type="button"
              onClick={() => setHandoffOpen((value) => !value)}
              className="flex w-full items-center gap-2 px-4 py-3 text-left"
            >
              <Waypoints size={15} className="shrink-0 text-white" />
              <span className="flex-1 text-sm font-bold text-white">Handoff</span>
              <span className="font-mono text-[10px] text-white">
                {checkpointCount} checkpoint{checkpointCount === 1 ? '' : 's'}
              </span>
              <ChevronDown
                size={14}
                className={`shrink-0 text-white transition-transform ${handoffOpen ? 'rotate-180' : ''}`}
              />
            </button>
            {handoffOpen && (
              <div className="border-t border-[var(--ob-border)] px-4 py-4">
                {handoff?.brief?.next && (
                  <div className="mb-2 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-3 py-2">
                    <p className="font-mono text-[10px] tracking-widest text-white uppercase">
                      Start here
                    </p>
                    <MarkdownContent content={handoff.brief.next} className="mt-0.5 text-sm" />
                  </div>
                )}
                {handoff?.brief?.summary && (
                  <MarkdownContent content={handoff.brief.summary} className="mb-2 text-xs" />
                )}
                {handoff?.brief && (handoff.brief.blockers.length || handoff.brief.open.length) ? (
                  <div className="mb-2 flex flex-col gap-1">
                    {handoff.brief.blockers.length ? (
                      <p className="text-xs text-white">
                        Blockers: {handoff.brief.blockers.join('; ')}
                      </p>
                    ) : null}
                    {handoff.brief.open.length ? (
                      <p className="text-xs text-white">
                        Open: {handoff.brief.open.slice(-6).join('; ')}
                      </p>
                    ) : null}
                  </div>
                ) : null}

                {rows.length > 0 && (
                  <ul className="flex flex-col gap-1.5">
                    {rows.map((row) => (
                      <li key={row.id} className="rounded-lg border border-[var(--ob-border)] px-2.5 py-1.5">
                        <p className="font-mono text-[10px] tracking-wider text-white uppercase">
                          {row.label}
                        </p>
                        <MarkdownContent
                          content={row.title ? `**${row.title}:** ${row.summary}` : row.summary}
                          className="mt-0.5 text-xs"
                        />
                      </li>
                    ))}
                  </ul>
                )}

                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void copyHandoff()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--ob-border)] bg-[var(--ob-surface)] px-2.5 py-1.5 text-[11px] font-bold text-white hover:border-[var(--ob-border-strong)]"
                  >
                    {copiedHandoff ? <Check size={12} /> : <Copy size={12} />}
                    {copiedHandoff ? 'Copied handoff' : 'Copy handoff'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setAddingCheckpoint((value) => !value)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--ob-border)] bg-[var(--ob-surface)] px-2.5 py-1.5 text-[11px] font-bold text-white hover:border-[var(--ob-border-strong)]"
                  >
                    <Waypoints size={12} /> Checkpoint
                  </button>
                </div>

                {addingCheckpoint && (
                  <div className="mt-2 flex flex-col gap-2">
                    <div className="flex flex-wrap gap-1.5">
                      {CHECKPOINT_KINDS.map((option) => (
                        <button
                          key={option}
                          type="button"
                          onClick={() => setCheckpointKind(option)}
                          className={`rounded-full border px-2.5 py-0.5 text-[10px] font-bold capitalize ${
                            checkpointKind === option
                              ? 'border-[#F59E0B]/40 bg-[#F59E0B]/15 text-white'
                              : 'border-[var(--ob-border)] bg-[var(--ob-surface)] text-white hover:border-[var(--ob-border-strong)]'
                          }`}
                        >
                          {option}
                        </button>
                      ))}
                    </div>
                    <div className="rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-3 py-1 transition-colors focus-within:border-[#F59E0B]/40">
                      <MarkdownEditor
                        value={checkpointSummary}
                        onChange={setCheckpointSummary}
                        placeholder="What changed since the last checkpoint?"
                        minHeight={64}
                      />
                    </div>
                    <input
                      value={checkpointNext}
                      onChange={(event) => setCheckpointNext(event.target.value)}
                      maxLength={2000}
                      placeholder="Next step (optional)"
                      className={SIDEBAR_INPUT}
                    />
                    <div className="flex items-center gap-2">
                      <SidebarDoneButton
                        onClick={() => void saveCheckpoint()}
                        busy={savingCheckpoint}
                        disabled={!checkpointSummary.trim()}
                        label="Add checkpoint"
                        accent="#F59E0B"
                      />
                      <SidebarGhostButton onClick={() => setAddingCheckpoint(false)}>
                        Cancel
                      </SidebarGhostButton>
                    </div>
                  </div>
                )}
              </div>
            )}
          </section>

          <section className="flex flex-col gap-2">
            <SidebarLabel>Conversation</SidebarLabel>
            {allMessages.length === 0 ? (
              <SidebarCard className="py-8 text-center">
                <Bot size={22} className="mx-auto text-white" />
                <p className="mt-2 text-sm font-bold text-white">No messages yet</p>
                <p className="mt-1 text-xs text-white">
                  Send a note below to start the shared session.
                </p>
              </SidebarCard>
            ) : (
              <div className="flex flex-col gap-2">
                {allMessages.map((message) => {
                  const isUser = message.role === 'user'
                  return (
                    <div
                      key={message.id}
                      className={`flex flex-col gap-1 rounded-2xl border px-3 py-2.5 ${
                        isUser
                          ? 'border-[#F59E0B]/30 bg-[var(--ob-canvas)]'
                          : 'border-[var(--ob-border)] bg-[var(--ob-canvas)]'
                      }`}
                    >
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono text-[10px] font-bold tracking-wider uppercase text-white">
                          {isUser ? message.author || 'You' : 'Sidekick'}
                        </span>
                        {message.source && (
                          <span className="rounded-full border border-[var(--ob-border)] px-1.5 py-0.5 font-mono text-[9px] text-white">
                            {message.source}
                          </span>
                        )}
                        {message.isPublic && <Globe size={10} className="text-white" />}
                        <span className="ml-auto font-mono text-[9px] text-white">
                          {formatRelativeTime(message.createdAt)}
                        </span>
                      </div>
                      {!isUser && message.toolCalls && message.toolCalls.length > 0 && (
                        <ToolCallList calls={message.toolCalls} variant="dark" compact />
                      )}
                      <MarkdownContent content={message.content} className="text-sm" />
                    </div>
                  )
                })}
                <div ref={bottomRef} />
              </div>
            )}
          </section>
        </div>
      )}
    </SidebarFrame>
  )
}
