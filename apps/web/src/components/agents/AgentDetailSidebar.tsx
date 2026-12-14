import { useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from '@tanstack/react-router'
import {
  Bot,
  Check,
  ChevronDown,
  Copy,
  Globe,
  GlobeLock,
  Pin,
  PinOff,
  Trash2,
  Waypoints,
} from 'lucide-react'
import type { SidebarLayerApi } from '../sidebar/NativeSidebar'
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
  addAgentCheckpoint,
  deleteAgentSession,
  getAgentSession,
  getAgentSessionHandoff,
  listAgentMessages,
  postAgentMessage,
  setAgentSessionPublic,
  updateAgentSession,
} from '../../server/agents'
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
import type {
  LocalAgentCheckpoint,
  LocalAgentMessage,
} from '../../lib/offline/agent-store'
import { readCache } from '../../lib/offline/store'

const CHECKPOINT_KINDS = ['progress', 'decision', 'blocker', 'handoff'] as const

type AgentView = AgentSession & { localOnly?: boolean; pendingAction?: 'create' | 'update' }

export function AgentDetailSidebar({ api, id }: { api: SidebarLayerApi; id: string }) {
  const router = useRouter()
  const [session, setSession] = useState<AgentView | null>(null)
  const [messages, setMessages] = useState<AgentMessage[]>([])
  const [handoff, setHandoff] = useState<NonNullable<AgentSessionHandoff> | null>(null)
  const [pendingMessages, setPendingMessages] = useState<LocalAgentMessage[]>([])
  const [pendingCheckpoints, setPendingCheckpoints] = useState<LocalAgentCheckpoint[]>([])
  const [loading, setLoading] = useState(true)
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
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const bottomRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const state = { cancelled: false }
    const isCancelled = () => state.cancelled
    void (async () => {
      const [local, localMessages, localCheckpoints] = await Promise.all([
        getLocalAgentSession(id).catch(() => null),
        listLocalAgentMessages(id).catch(() => []),
        listLocalAgentCheckpoints(id).catch(() => []),
      ])
      let remote: AgentSession | null = null
      let remoteMessages: AgentMessage[] = []
      let remoteHandoff: NonNullable<AgentSessionHandoff> | null = null
      try {
        ;[remote, remoteMessages, remoteHandoff] = await Promise.all([
          getAgentSession({ data: { id } }),
          listAgentMessages({ data: { sessionId: id } }),
          getAgentSessionHandoff({ data: { id } }),
        ])
      } catch {
        remote = null
      }
      if (isCancelled()) return
      if (local?.pendingDelete) {
        setLoading(false)
        return
      }
      let next: AgentView | null = null
      if (local) {
        next = {
          ...(remote ?? {
            id: local.id,
            title: local.title,
            harness: local.harness,
            status: local.status,
            isPinned: local.isPinned,
            isPublic: local.isPublic,
            workspaceId: local.workspaceId,
            createdAt: local.createdAt,
            updatedAt: local.updatedAt,
          }),
          ...local,
          localOnly: true,
        }
      } else if (remote) {
        next = remote
      } else {
        const cached = await readCache<AgentSession>(`agent:session:${id}`).catch(() => [])
        const hit = cached.find((row) => row.id === id) ?? null
        if (hit) next = hit
      }
      if (isCancelled()) return
      setSession(next)
      setTitle(next?.title ?? '')
      setMessages(remoteMessages)
      setHandoff(remoteHandoff)
      setPendingMessages(localMessages)
      setPendingCheckpoints(localCheckpoints)
      setLoading(false)
    })()
    return () => {
      state.cancelled = true
    }
  }, [id])

  const allMessages = useMemo(() => [...messages, ...pendingMessages], [messages, pendingMessages])

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ block: 'end' })
  }, [allMessages.length])

  const patchSession = async (
    patch: Partial<Pick<AgentSession, 'title' | 'isPinned' | 'isPublic'>>,
  ) => {
    if (!session) return
    const next = { ...session, ...patch, localOnly: true }
    await saveLocalAgentSession(buildPendingAgentUpdate(session, patch))
    setSession(next)
  }

  const persistPatch = async (
    patch: Partial<Pick<AgentSession, 'title' | 'isPinned' | 'isPublic'>>,
  ) => {
    if (!session || busy) return
    setBusy(true)
    try {
      if (!session.localOnly) {
        if (patch.title !== undefined || patch.isPinned !== undefined) {
          await updateAgentSession({
            data: {
              id,
              title: patch.title,
              isPinned: patch.isPinned,
            },
          })
        }
        if (patch.isPublic !== undefined) {
          await setAgentSessionPublic({ data: { id, isPublic: patch.isPublic } })
        }
        setSession({ ...session, ...patch })
        await router.invalidate()
        return
      }
      throw new Error('local')
    } catch {
      await patchSession(patch)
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
      try {
        if (!session.localOnly && session.pendingAction !== 'create') {
          await deleteAgentSession({ data: { id } })
          await router.invalidate()
        } else {
          throw new Error('local')
        }
      } catch {
        await saveLocalAgentSession(buildPendingAgentDelete(session))
      }
      await deleteLocalAgentSession(id).catch(() => {})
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
      if (session && !session.localOnly) {
        try {
          await postAgentMessage({ data: { sessionId: id, content } })
          setDraft('')
          setMessages(await listAgentMessages({ data: { sessionId: id } }))
          await router.invalidate()
          return
        } catch {
          // queue locally below
        }
      }
      const queued = buildLocalAgentMessage(id, content)
      await saveLocalAgentMessage(queued)
      setPendingMessages((rows) => [...rows, queued])
      setDraft('')
    } finally {
      setSending(false)
    }
  }

  const saveCheckpoint = async () => {
    if (!checkpointSummary.trim() || savingCheckpoint) return
    setSavingCheckpoint(true)
    setError(null)
    try {
      if (session && !session.localOnly) {
        try {
          await addAgentCheckpoint({
            data: {
              id,
              summary: checkpointSummary,
              next: checkpointNext || undefined,
              kind: checkpointKind,
            },
          })
          setCheckpointSummary('')
          setCheckpointNext('')
          setCheckpointKind('progress')
          setAddingCheckpoint(false)
          setHandoff(await getAgentSessionHandoff({ data: { id } }))
          return
        } catch {
          // queue locally below
        }
      }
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
      icon={<Bot size={15} />}
      accent="#F59E0B"
      title={session?.title || 'Agent session'}
      subtitle={
        session
          ? `${session.harness || 'kylrix'} · ${session.status || 'active'}`
          : loading
            ? 'Loading...'
            : 'Not found'
      }
      onBack={() => api.close()}
      headerActions={
        session ? (
          <>
            <button
              type="button"
              onClick={() => void persistPatch({ isPinned: !session.isPinned })}
              disabled={busy}
              title={session.isPinned ? 'Unpin session' : 'Pin session'}
              className={`flex h-8 w-8 items-center justify-center rounded-xl border transition-all disabled:opacity-40 ${
                session.isPinned
                  ? 'border-[#F59E0B]/40 bg-[#F59E0B]/15 text-[#FBBF24]'
                  : 'border-white/10 bg-[#0A0908] text-white/60 hover:border-white/20 hover:text-white'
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
                  ? 'border-[#F59E0B]/40 bg-[#F59E0B]/15 text-[#FBBF24]'
                  : 'border-white/10 bg-[#0A0908] text-white/60 hover:border-white/20 hover:text-white'
              }`}
            >
              {session.isPublic ? <GlobeLock size={14} /> : <Globe size={14} />}
            </button>
            <button
              type="button"
              onClick={() => {
                if (!confirmDelete) {
                  setConfirmDelete(true)
                  return
                }
                void remove()
              }}
              disabled={busy}
              title={confirmDelete ? 'Click again to delete' : 'Delete session'}
              className={`flex h-8 items-center justify-center rounded-xl border border-red-500/20 bg-red-500/10 text-red-400 transition-all hover:bg-red-500/20 disabled:opacity-40 ${
                confirmDelete ? 'px-2 text-[11px] font-bold' : 'w-8'
              }`}
            >
              {confirmDelete ? 'Delete?' : <Trash2 size={14} />}
            </button>
          </>
        ) : undefined
      }
      footer={
        session ? (
          <div className="flex items-end gap-2">
            <textarea
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.shiftKey) {
                  event.preventDefault()
                  void send()
                }
              }}
              rows={2}
              placeholder="Send a message to this session..."
              className={`${SIDEBAR_INPUT} min-h-[44px] flex-1 resize-none`}
            />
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
        <p className="py-12 text-center text-xs text-white/35">Loading session...</p>
      ) : !session ? (
        <p className="py-12 text-center text-xs text-white/35">This session could not be found.</p>
      ) : (
        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-2 rounded-2xl border border-white/10 bg-black p-3.5">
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
              <span className="rounded-full border border-white/10 px-2 py-0.5 font-mono text-[10px] uppercase text-white/45">
                {session.status || 'active'}
              </span>
              <span className="rounded-full border border-white/10 px-2 py-0.5 font-mono text-[10px] uppercase text-white/45">
                {session.harness || 'kylrix'}
              </span>
              {session.localOnly && (
                <span className="rounded-full border border-[#F59E0B]/30 bg-[#F59E0B]/10 px-2 py-0.5 font-mono text-[10px] uppercase text-[#FBBF24]">
                  On this device
                </span>
              )}
              <span className="ml-auto font-mono text-[10px] text-white/30">
                {formatRelativeTime(session.updatedAt)}
              </span>
            </div>
          </div>

          {error && (
            <p className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-400">
              {error}
            </p>
          )}

          <section className="rounded-[18px] border border-white/[0.05] bg-[#0A0908]">
            <button
              type="button"
              onClick={() => setHandoffOpen((value) => !value)}
              className="flex w-full items-center gap-2 px-3.5 py-2.5 text-left"
            >
              <Waypoints size={15} className="shrink-0 text-[#FBBF24]" />
              <span className="flex-1 text-sm font-bold text-white">Handoff</span>
              <span className="font-mono text-[10px] text-white/35">
                {checkpointCount} checkpoint{checkpointCount === 1 ? '' : 's'}
              </span>
              <ChevronDown
                size={14}
                className={`shrink-0 text-white/40 transition-transform ${handoffOpen ? 'rotate-180' : ''}`}
              />
            </button>
            {handoffOpen && (
              <div className="border-t border-white/5 px-3.5 py-3">
                {handoff?.brief?.next && (
                  <div className="mb-2 rounded-xl border border-white/10 bg-[#161412] px-3 py-2">
                    <p className="font-mono text-[10px] tracking-widest text-white/35 uppercase">
                      Start here
                    </p>
                    <p className="mt-0.5 text-sm break-words whitespace-pre-wrap text-white/80">
                      {handoff.brief.next}
                    </p>
                  </div>
                )}
                {handoff?.brief?.summary && (
                  <p className="mb-2 text-xs leading-5 break-words whitespace-pre-wrap text-white/50">
                    {handoff.brief.summary}
                  </p>
                )}
                {handoff?.brief && (handoff.brief.blockers.length || handoff.brief.open.length) ? (
                  <div className="mb-2 flex flex-col gap-1">
                    {handoff.brief.blockers.length ? (
                      <p className="text-xs text-red-400">
                        Blockers: {handoff.brief.blockers.join('; ')}
                      </p>
                    ) : null}
                    {handoff.brief.open.length ? (
                      <p className="text-xs text-white/50">
                        Open: {handoff.brief.open.slice(-6).join('; ')}
                      </p>
                    ) : null}
                  </div>
                ) : null}

                {rows.length > 0 && (
                  <ul className="flex flex-col gap-1.5">
                    {rows.map((row) => (
                      <li key={row.id} className="rounded-lg border border-white/10 px-2.5 py-1.5">
                        <p className="font-mono text-[10px] tracking-wider text-white/35 uppercase">
                          {row.label}
                          {row.pending ? ' · waiting to sync' : ''}
                        </p>
                        <p className="mt-0.5 text-xs break-words whitespace-pre-wrap text-white/75">
                          {row.title ? `${row.title}: ` : ''}
                          {row.summary}
                        </p>
                      </li>
                    ))}
                  </ul>
                )}

                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void copyHandoff()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 px-2.5 py-1.5 text-[11px] font-bold text-white/55 hover:bg-white/5 hover:text-white"
                  >
                    {copiedHandoff ? <Check size={12} /> : <Copy size={12} />}
                    {copiedHandoff ? 'Copied handoff' : 'Copy handoff'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setAddingCheckpoint((value) => !value)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 px-2.5 py-1.5 text-[11px] font-bold text-white/55 hover:bg-white/5 hover:text-white"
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
                              ? 'border-[#F59E0B]/40 bg-[#F59E0B]/15 text-[#FBBF24]'
                              : 'border-white/10 text-white/45 hover:text-white'
                          }`}
                        >
                          {option}
                        </button>
                      ))}
                    </div>
                    <textarea
                      value={checkpointSummary}
                      onChange={(event) => setCheckpointSummary(event.target.value)}
                      rows={2}
                      maxLength={8000}
                      placeholder="What changed since the last checkpoint?"
                      className={`${SIDEBAR_INPUT} resize-y text-xs`}
                    />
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
                        label="Save checkpoint"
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
                <Bot size={22} className="mx-auto text-white/25" />
                <p className="mt-2 text-sm font-bold text-white">No messages yet</p>
                <p className="mt-1 text-xs text-white/45">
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
                          ? 'border-[#F59E0B]/20 bg-[#F59E0B]/[0.06]'
                          : 'border-white/[0.06] bg-[#0A0908]'
                      }`}
                    >
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono text-[10px] font-bold tracking-wider uppercase text-white/45">
                          {isUser ? message.author || 'You' : 'Assistant'}
                        </span>
                        {message.source && (
                          <span className="rounded-full border border-white/10 px-1.5 py-0.5 font-mono text-[9px] text-white/35">
                            {message.source}
                          </span>
                        )}
                        {message.isPublic && <Globe size={10} className="text-[#FBBF24]" />}
                        <span className="ml-auto font-mono text-[9px] text-white/25">
                          {formatRelativeTime(message.createdAt)}
                        </span>
                      </div>
                      <p className="text-sm leading-6 break-words whitespace-pre-wrap text-white/80">
                        {message.content}
                      </p>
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
