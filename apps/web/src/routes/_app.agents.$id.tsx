import { ogImageUrl, pageHead, plainExcerpt } from '../lib/site-meta'
import { useEffect, useMemo, useRef, useState } from 'react'
import { ObjectOverflowButton } from '../components/context-menu/ObjectOverflowButton'
import { createFileRoute, Link, redirect, useNavigate } from '@tanstack/react-router'
import {
  ArrowLeft,
  Bot,
  Check,
  ChevronDown,
  Copy,
  Globe,
  GlobeLock,
  Pin,
  PinOff,
  Send,
  Waypoints,
} from 'lucide-react'
import { EmptyState, PageHeader } from '../components/shell/PageHeader'
import { useShellSession } from '../components/shell/ShellSessionProvider'
import { getShellState } from '../lib/local-first/shell-store'
import { LOCAL_FIRST_TTL_MS } from '../lib/local-first/freshness'
import { SignInButton } from '../components/auth/SignInButton'
import { useShareSidebar } from '../components/share/ShareSidebarProvider'
import { formatTimeLabel, isCiphertext } from '../lib/format'
import {
  buildLocalAgentCheckpoint,
  buildLocalAgentMessage,
  buildPendingAgentDelete,
  buildPendingAgentUpdate,
  deleteLocalAgentCheckpoint,
  deleteLocalAgentSession,
  getLocalAgentSession,
  listLocalAgentCheckpoints,
  listLocalAgentMessages,
  saveLocalAgentCheckpoint,
  saveLocalAgentMessage,
  saveLocalAgentSession,
} from '../lib/offline/agent-store'
import type {
  LocalAgentCheckpoint,
  LocalAgentMessage,
  LocalAgentSession,
} from '../lib/offline/agent-store'
import { useOnlineTick } from '../lib/offline/online'
import { cancelPending, enqueuePending } from '../lib/local-first/queue'
import { nudgeSync } from '../lib/local-first/sync'
import { useLiveObjectRow } from '../lib/local-first/hooks'
import { readCacheEntry, readCacheSync, writeCache } from '../lib/offline/store'
import {
  addAgentCheckpoint,
  createAgentSession,
  deleteAgentSession,
  getAgentSession,
  getAgentSessionHandoff,
  getPublicAgentSession,
  listAgentMessages,
  runAgentTurn,
  setAgentMessagePublic,
  setAgentSessionPublic,
  updateAgentSession,
} from '../server/agents'
import type { AgentMessage, AgentSession, AgentSessionHandoff } from '../server/agents'
import { getCurrentSession } from '../server/session'
import { MarkdownContent } from '../components/markdown/MarkdownContent'
import { MarkdownEditor } from '../components/markdown/MarkdownEditor'
import { ToolCallList } from '../components/agents/ToolCallCard'

export const Route = createFileRoute('/_app/agents/$id')({
  head: ({ loaderData, params }) => {
    const session = loaderData?.session ?? null
    const messages = loaderData?.messages ?? []
    const title = session?.title || 'Agent session'
    const firstAssistant = messages.find(
      (message) => message.role === 'assistant' && !isCiphertext(message.content),
    )?.content
    const firstUser = messages.find(
      (message) => message.role === 'user' && !isCiphertext(message.content),
    )?.content
    return pageHead({
      title: `${title} · Kylrix`,
      description: plainExcerpt(
        firstAssistant || firstUser,
        'Track this agent session on Kylrix.',
        160,
      ),
      path: `/agents/${params.id}`,
      image: ogImageUrl({ kind: 'agent-session', id: params.id, version: session?.updatedAt }),
      imageAlt: title,
      noindex: Boolean(session) && !session?.isPublic,
    })
  },
  loader: async ({ params }) => {
    if (typeof window !== 'undefined') {
      const snapshot = getShellState()
      return {
        signedIn: Boolean(snapshot?.user),
        sessionId: params.id,
        messages: [] as AgentMessage[],
        session: null as AgentSession | null,
        handoff: null as AgentSessionHandoff | null,
        offline: false,
        fromServer: false,
      }
    }
    let user: Awaited<ReturnType<typeof getCurrentSession>> = null
    try {
      user = await getCurrentSession()
    } catch {
      return {
        signedIn: false,
        sessionId: params.id,
        messages: [],
        session: null,
        handoff: null,
        offline: true,
        fromServer: false,
      }
    }
    let messages: AgentMessage[] = []
    let session: AgentSession | null = null
    let handoff: AgentSessionHandoff | null = null
    let loadFailed = false
    if (user) {
      try {
        ;[messages, session, handoff] = await Promise.all([
          listAgentMessages({ data: { sessionId: params.id } }),
          getAgentSession({ data: { id: params.id } }),
          getAgentSessionHandoff({ data: { id: params.id } }),
        ])
      } catch {
        loadFailed = true
      }
    }
    if (!session) {
      const shared = await getPublicAgentSession({ data: { id: params.id } }).catch(() => null)
      if (shared) throw redirect({ to: '/agents/session/$id', params: { id: params.id } })
      return {
        signedIn: Boolean(user),
        sessionId: params.id,
        messages: [],
        session: null,
        handoff: null,
        offline: loadFailed,
        fromServer: false,
      }
    }
    return {
      signedIn: true,
      sessionId: params.id,
      messages,
      session,
      handoff,
      offline: false,
      fromServer: true,
    }
  },
  component: AgentSessionPage,
})

const CHECKPOINT_KINDS = ['progress', 'decision', 'blocker', 'handoff'] as const

function HandoffPanel({
  handoff,
  pending,
  onSave,
}: {
  handoff: NonNullable<AgentSessionHandoff> & { sessionId: string }
  pending: LocalAgentCheckpoint[]
  onSave: (input: { summary: string; next?: string; kind: string }) => Promise<void>
}) {
  const [open, setOpen] = useState(Boolean(handoff.brief?.next))
  const [copied, setCopied] = useState(false)
  const [adding, setAdding] = useState(false)
  const [summary, setSummary] = useState('')
  const [next, setNext] = useState('')
  const [kind, setKind] = useState<(typeof CHECKPOINT_KINDS)[number]>('progress')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const { brief, checkpoints } = handoff
  const count = (brief?.checkpointCount ?? checkpoints.length) + pending.length
  const recentCheckpoints = [...checkpoints, ...pending].slice(-6).map((checkpoint) =>
    'localOnly' in checkpoint
      ? {
          id: checkpoint.id,
          seqLabel: 'Draft',
          kind: checkpoint.kind,
          harness: null as string | null,
          title: null as string | null,
          summary: checkpoint.summary,
          pending: true,
        }
      : {
          id: checkpoint.id,
          seqLabel: `#${checkpoint.seq}`,
          kind: checkpoint.kind,
          harness: checkpoint.harness,
          title: checkpoint.title,
          summary: checkpoint.summary,
          pending: false,
        },
  )

  const saveCheckpoint = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!summary.trim() || saving) return
    setSaving(true)
    setError(null)
    try {
      await onSave({ summary, next: next || undefined, kind })
      setSummary('')
      setNext('')
      setKind('progress')
      setAdding(false)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not save the checkpoint')
    } finally {
      setSaving(false)
    }
  }

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(handoff.markdown)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1500)
    } catch {
      setCopied(false)
    }
  }

  return (
    <section className="mb-3 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)]">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        className="flex w-full items-center gap-2 px-4 py-2.5 text-left"
      >
        <Waypoints size={15} className="shrink-0 text-[var(--ob-text-muted)]" />
        <span className="flex-1 text-sm font-semibold text-[var(--ob-text-strong)]">Handoff</span>
        <span className="text-[11px] text-[var(--ob-text-subtle)]">
          {count} checkpoint{count === 1 ? '' : 's'}
        </span>
        <ChevronDown
          size={14}
          className={`shrink-0 text-[var(--ob-text-subtle)] transition-transform ${
            open ? 'rotate-180' : ''
          }`}
        />
      </button>

      {open && (
        <div className="border-t border-[var(--ob-border)] px-4 py-3">
          {brief?.next && (
            <div className="mb-2 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 py-2">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-[var(--ob-text-subtle)]">
                Start here
              </p>
              <MarkdownContent
                content={brief.next}
                className="mt-0.5 break-words text-sm text-[var(--ob-text)]"
              />
            </div>
          )}

          {brief?.summary && (
            <MarkdownContent
              content={brief.summary}
              className="mb-2 break-words text-xs leading-5 text-[var(--ob-text-muted)]"
            />
          )}

          {brief && (brief.blockers.length > 0 || brief.open.length > 0) && (
            <div className="mb-2 flex flex-col gap-1.5">
              {brief.blockers.length > 0 && (
                <p className="text-xs text-[var(--ob-danger)]">
                  Blockers: {brief.blockers.join('; ')}
                </p>
              )}
              {brief.open.length > 0 && (
                <p className="text-xs text-[var(--ob-text-muted)]">
                  Open: {brief.open.slice(-6).join('; ')}
                </p>
              )}
            </div>
          )}

          {recentCheckpoints.length > 0 && (
            <ul className="flex flex-col gap-1.5">
              {recentCheckpoints.map((checkpoint) => (
                <li
                  key={checkpoint.id}
                  className="rounded-lg border border-[var(--ob-border)] px-2.5 py-1.5"
                >
                  <p className="flex items-center gap-1.5 text-[10px] font-medium uppercase tracking-wide text-[var(--ob-text-subtle)]">
                    {checkpoint.seqLabel} · {checkpoint.kind}
                    {checkpoint.harness ? ` · ${checkpoint.harness}` : ''}
                  </p>
                  <MarkdownContent
                    content={
                      checkpoint.title
                        ? `**${checkpoint.title}:** ${checkpoint.summary}`
                        : checkpoint.summary
                    }
                    className="mt-0.5 break-words text-xs text-[var(--ob-text)]"
                  />
                </li>
              ))}
            </ul>
          )}

          <div className="mt-2 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void copy()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--ob-border)] px-2.5 py-1.5 text-xs font-medium text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)]"
            >
              {copied ? <Check size={12} /> : <Copy size={12} />}
              {copied ? 'Copied handoff' : 'Copy handoff for the next agent'}
            </button>
            <button
              type="button"
              onClick={() => setAdding((value) => !value)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--ob-border)] px-2.5 py-1.5 text-xs font-medium text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)]"
            >
              <Waypoints size={12} />
              Record checkpoint
            </button>
          </div>

          {adding && (
            <form onSubmit={saveCheckpoint} className="mt-2 flex flex-col gap-2">
              <div className="flex flex-wrap gap-1.5">
                {CHECKPOINT_KINDS.map((option) => (
                  <button
                    key={option}
                    type="button"
                    onClick={() => setKind(option)}
                    className={`rounded-full border px-2.5 py-0.5 text-[10px] font-medium capitalize ${
                      kind === option
                        ? 'border-[var(--ob-primary)] bg-[var(--ob-chip)] text-[var(--ob-text-strong)]'
                        : 'border-[var(--ob-border)] text-[var(--ob-text-muted)]'
                    }`}
                  >
                    {option}
                  </button>
                ))}
              </div>
              <div className="rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 py-1">
                <MarkdownEditor
                  value={summary}
                  onChange={setSummary}
                  minHeight={64}
                  placeholder="What changed since the last checkpoint?"
                  className="text-xs text-[var(--ob-text)]"
                />
              </div>
              <input
                value={next}
                onChange={(event) => setNext(event.target.value)}
                maxLength={2000}
                placeholder="Next step (optional)"
                className="h-8 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 text-xs text-[var(--ob-text)] outline-none placeholder:text-[var(--ob-text-subtle)] focus:border-[var(--ob-primary)]"
              />
              <div className="flex items-center gap-2">
                <button
                  type="submit"
                  disabled={saving || !summary.trim()}
                  className="rounded-lg bg-[var(--ob-primary)] px-3 py-1.5 text-xs font-semibold text-[var(--ob-on-primary)] disabled:opacity-40"
                >
                  {saving ? 'Saving…' : 'Save checkpoint'}
                </button>
                <button
                  type="button"
                  onClick={() => setAdding(false)}
                  className="rounded-lg border border-[var(--ob-border)] px-3 py-1.5 text-xs font-medium text-[var(--ob-text-muted)] hover:bg-[var(--ob-hover)]"
                >
                  Cancel
                </button>
              </div>
            </form>
          )}

          {error && <p className="mt-2 text-xs text-[var(--ob-danger)]">{error}</p>}
        </div>
      )}
    </section>
  )
}

type CachedThread = {
  session: AgentSession | null
  messages: AgentMessage[]
  handoff: NonNullable<AgentSessionHandoff> | null
}

function AgentSessionPage() {
  const {
    sessionId,
    messages: loaderMessages,
    session: loaderSession,
    handoff: loaderHandoff,
    offline: loaderOffline,
    fromServer,
  } = Route.useLoaderData()
  const shell = useShellSession()
  const signedIn = Boolean(shell.user)
  const navigate = useNavigate()
  const { openShare } = useShareSidebar()
  const cachedSessionSync =
    readCacheSync<AgentSession>(`agent:session:${sessionId}`)?.items.find(
      (row) => row.id === sessionId,
    ) ?? null
  const cachedMessagesSync =
    readCacheSync<AgentMessage>(`agent:messages:${sessionId}`)?.items ?? []
  const cachedHandoffSync =
    readCacheSync<NonNullable<AgentSessionHandoff>>(`agent:handoff:${sessionId}`)?.items[0] ??
    null
  const [session, setSession] = useState<AgentSession | null>(loaderSession ?? cachedSessionSync)
  const [messages, setMessages] = useState<AgentMessage[]>(
    fromServer ? loaderMessages : loaderMessages.length > 0 ? loaderMessages : cachedMessagesSync,
  )
  const [handoff, setHandoff] = useState<AgentSessionHandoff | null>(
    loaderHandoff ?? cachedHandoffSync,
  )
  const [offline, setOffline] = useState(loaderOffline)
  const [revalidateTick, setRevalidateTick] = useState(0)
  const [draft, setDraft] = useState('')
  const [sending, setSending] = useState(false)
  const [title, setTitle] = useState('')
  const [busy, setBusy] = useState(false)
  const [messageShareId, setMessageShareId] = useState<string | null>(null)
  const [cachedThread, setCachedThread] = useState<CachedThread | null>(
    cachedSessionSync || cachedMessagesSync.length > 0 || cachedHandoffSync
      ? {
          session: cachedSessionSync,
          messages: cachedMessagesSync,
          handoff: cachedHandoffSync,
        }
      : null,
  )
  const [pendingSession, setPendingSession] = useState<LocalAgentSession | null>(null)
  const [pendingMessages, setPendingMessages] = useState<LocalAgentMessage[]>([])
  const [pendingCheckpoints, setPendingCheckpoints] = useState<LocalAgentCheckpoint[]>([])
  const bottomRef = useRef<HTMLDivElement>(null)
  const syncing = useRef(false)
  const onlineTick = useOnlineTick()
  const localMode = offline || !signedIn
  const liveSession = useLiveObjectRow<LocalAgentSession>(
    'agent',
    sessionId,
    `agent:session:${sessionId}`,
  )

  useEffect(() => {
    if (!liveSession || liveSession.localOnly) return
    setSession((previous) =>
      !previous || String(liveSession.updatedAt ?? '') > String(previous.updatedAt ?? '')
        ? liveSession
        : previous,
    )
    setCachedThread((previous) =>
      previous
        ? { ...previous, session: liveSession }
        : { session: liveSession, messages: [], handoff: null },
    )
  }, [liveSession])

  const current: LocalAgentSession | null = pendingSession
    ? pendingSession
    : localMode
      ? cachedThread?.session ?? null
      : session

  useEffect(() => {
    setTitle(current?.title ?? '')
  }, [current?.title])

  useEffect(() => {
    if (offline || !signedIn || !session) return
    void writeCache(`agent:session:${sessionId}`, [session])
    void writeCache(`agent:messages:${sessionId}`, messages)
    void writeCache(`agent:handoff:${sessionId}`, handoff ? [handoff] : [])
  }, [offline, signedIn, sessionId, session, messages, handoff])

  useEffect(() => {
    const state = { cancelled: false }
    void Promise.all([
      getLocalAgentSession(sessionId),
      listLocalAgentMessages(sessionId),
      listLocalAgentCheckpoints(sessionId),
    ]).then(([row, localMessages, localCheckpoints]) => {
      if (state.cancelled) return
      setPendingSession(row)
      setPendingMessages(localMessages)
      setPendingCheckpoints(localCheckpoints)
    })
    return () => {
      state.cancelled = true
    }
  }, [sessionId])

  useEffect(() => {
    if (!localMode) return
    const state = { cancelled: false }
    void Promise.all([
      readCacheEntry<AgentSession>(`agent:session:${sessionId}`).catch(() => null),
      readCacheEntry<AgentMessage>(`agent:messages:${sessionId}`).catch(() => null),
      readCacheEntry<NonNullable<AgentSessionHandoff>>(`agent:handoff:${sessionId}`).catch(
        () => null,
      ),
    ]).then(([cachedSessionEntry, cachedMessagesEntry, cachedHandoffEntry]) => {
      if (state.cancelled) return
      setCachedThread({
        session: cachedSessionEntry?.items.find((row) => row.id === sessionId) ?? null,
        messages: cachedMessagesEntry?.items ?? [],
        handoff: cachedHandoffEntry?.items[0] ?? null,
      })
    })
    return () => {
      state.cancelled = true
    }
  }, [localMode, sessionId])

  useEffect(() => {
    if (!signedIn || localMode) return
    const state = { cancelled: false }
    const isCancelled = () => state.cancelled
    void (async () => {
      const [sessionEntry, messagesEntry, handoffEntry] = await Promise.all([
        readCacheEntry<AgentSession>(`agent:session:${sessionId}`).catch(() => null),
        readCacheEntry<AgentMessage>(`agent:messages:${sessionId}`).catch(() => null),
        readCacheEntry<NonNullable<AgentSessionHandoff>>(`agent:handoff:${sessionId}`).catch(
          () => null,
        ),
      ])
      if (isCancelled()) return
      const cachedSession = sessionEntry?.items.find((row) => row.id === sessionId) ?? null
      if (cachedSession && !session) setSession(cachedSession)
      if (messagesEntry?.items.length && messages.length === 0) setMessages(messagesEntry.items)
      if (handoffEntry?.items[0] && !handoff) setHandoff(handoffEntry.items[0])
      const savedAt = sessionEntry?.savedAt ? Date.parse(sessionEntry.savedAt) : 0
      const fresh =
        revalidateTick === 0 &&
        Boolean(sessionEntry?.savedAt) &&
        Number.isFinite(savedAt) &&
        Date.now() - savedAt < LOCAL_FIRST_TTL_MS
      if (fresh && cachedSession) {
        setOffline(false)
        return
      }
      try {
        const [remoteMessages, remoteSession, remoteHandoff] = await Promise.all([
          listAgentMessages({ data: { sessionId } }).catch(() => null),
          getAgentSession({ data: { id: sessionId } }).catch(() => null),
          getAgentSessionHandoff({ data: { id: sessionId } }).catch(() => undefined),
        ])
        if (isCancelled()) return
        if (remoteSession) {
          setSession(remoteSession)
          void writeCache(`agent:session:${sessionId}`, [remoteSession]).catch(() => undefined)
          if (remoteMessages) {
            setMessages(remoteMessages)
            void writeCache(`agent:messages:${sessionId}`, remoteMessages).catch(() => undefined)
          }
          if (remoteHandoff !== undefined) {
            setHandoff(remoteHandoff)
            void writeCache(
              `agent:handoff:${sessionId}`,
              remoteHandoff ? [remoteHandoff] : [],
            ).catch(() => undefined)
          }
          setOffline(false)
          return
        }
        if (!cachedSession && remoteMessages) {
          const shared = await getPublicAgentSession({ data: { id: sessionId } }).catch(() => null)
          if (!isCancelled() && shared) {
            await navigate({ to: '/agents/session/$id', params: { id: sessionId }, replace: true })
          }
        }
      } catch {
        if (!isCancelled() && typeof navigator !== 'undefined' && navigator.onLine === false) {
          setOffline(true)
        }
      }
    })()
    return () => {
      state.cancelled = true
    }
  }, [signedIn, localMode, sessionId, revalidateTick])

  useEffect(() => {
    const onSynced = (event: Event) => {
      const detail = (event as CustomEvent<{ kind?: string; id?: string } | null>).detail
      if (detail?.kind !== 'agent' || detail.id !== sessionId) return
      void listLocalAgentMessages(sessionId)
        .then((rows) => setPendingMessages(rows))
        .catch(() => {})
      setRevalidateTick((nextTick) => nextTick + 1)
    }
    window.addEventListener('kylrix-local-synced', onSynced)
    return () => window.removeEventListener('kylrix-local-synced', onSynced)
  }, [sessionId])

  useEffect(() => {
    if (localMode || syncing.current) return
    const hasPending =
      Boolean(pendingSession) || pendingMessages.length > 0 || pendingCheckpoints.length > 0
    if (!hasPending) return
    syncing.current = true
    void (async () => {
      try {
        if (pendingSession?.pendingDelete) {
          await deleteAgentSession({ data: { id: sessionId } })
          await deleteLocalAgentSession(sessionId)
          setPendingSession(null)
          setRevalidateTick((nextTick) => nextTick + 1)
          return
        }
        if (pendingSession?.pendingAction === 'create') {
          await createAgentSession({
            data: {
              id: sessionId,
              title: pendingSession.title,
              workspaceId: pendingSession.workspaceId,
            },
          })
          if (pendingSession.isPublic) {
            await setAgentSessionPublic({ data: { id: sessionId, isPublic: true } })
          }
          await deleteLocalAgentSession(sessionId)
          setPendingSession(null)
        } else if (pendingSession?.pendingAction === 'update') {
          await updateAgentSession({
            data: { id: sessionId, title: pendingSession.title, isPinned: pendingSession.isPinned },
          })
          await setAgentSessionPublic({
            data: { id: sessionId, isPublic: pendingSession.isPublic },
          })
          await deleteLocalAgentSession(sessionId)
          setPendingSession(null)
        }
        for (const checkpoint of pendingCheckpoints) {
          await addAgentCheckpoint({
            data: {
              id: sessionId,
              summary: checkpoint.summary,
              next: checkpoint.next,
              kind: checkpoint.kind,
            },
          })
          await deleteLocalAgentCheckpoint(checkpoint.id)
          setPendingCheckpoints((rows) => rows.filter((row) => row.id !== checkpoint.id))
        }
        setRevalidateTick((nextTick) => nextTick + 1)
      } catch {
        // Keep the queued change for the next reconnect.
      } finally {
        syncing.current = false
      }
    })()
  }, [
    offline,
    signedIn,
    sessionId,
    pendingSession,
    pendingMessages,
    pendingCheckpoints,
    onlineTick,
  ])

  const baseMessages = useMemo(() => {
    if (pendingSession?.pendingDelete) return []
    return localMode ? cachedThread?.messages ?? [] : messages
  }, [pendingSession, localMode, cachedThread, messages])

  const allMessages = useMemo(
    () => [...baseMessages, ...pendingMessages],
    [baseMessages, pendingMessages],
  )

  const displayHandoff = useMemo(() => {
    if (pendingSession?.pendingDelete) return null
    return localMode ? cachedThread?.handoff ?? null : handoff
  }, [pendingSession, localMode, cachedThread, handoff])

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ block: 'end' })
  }, [allMessages.length])

  const signature = `${messages.length}:${messages[messages.length - 1]?.id ?? ''}`
  const signatureRef = useRef(signature)
  signatureRef.current = signature

  useEffect(() => {
    if (!signedIn || offline) return
    const tick = async () => {
      if (document.hidden) return
      try {
        const latest = await listAgentMessages({ data: { sessionId } })
        const next = `${latest.length}:${latest[latest.length - 1]?.id ?? ''}`
        if (next !== signatureRef.current) {
          signatureRef.current = next
          setRevalidateTick((nextTick) => nextTick + 1)
        }
      } catch {
        // keep polling; the next tick retries
      }
    }
    const interval = window.setInterval(() => void tick(), 10_000)
    const onVisible = () => void tick()
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('focus', onVisible)
    return () => {
      window.clearInterval(interval)
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('focus', onVisible)
    }
  }, [signedIn, offline, sessionId])

  const queueSessionUpdate = async (
    patch: Partial<Pick<AgentSession, 'title' | 'isPinned' | 'isPublic'>>,
  ) => {
    if (!current) return
    const queued = buildPendingAgentUpdate(current, patch)
    await saveLocalAgentSession(queued)
    setPendingSession(queued)
  }

  const saveTitle = async () => {
    const next = title.trim()
    if (!next || next === current?.title || busy) return
    setBusy(true)
    try {
      setSession((previous) => (previous ? { ...previous, title: next } : previous))
      await queueSessionUpdate({ title: next })
    } finally {
      setBusy(false)
    }
  }

  const togglePin = async () => {
    if (!current || busy) return
    setBusy(true)
    try {
      const nextPinned = !current.isPinned
      setSession((previous) =>
        previous ? { ...previous, isPinned: nextPinned } : previous,
      )
      await queueSessionUpdate({ isPinned: nextPinned })
    } finally {
      setBusy(false)
    }
  }

  const sessionShareUrl = `${window.location.origin}/agents/session/${sessionId}`

  const setSessionShared = async (next: boolean): Promise<string | null> => {
    if (!current) return null
    setSession((previous) => (previous ? { ...previous, isPublic: next } : previous))
    await queueSessionUpdate({ isPublic: next })
    return next ? sessionShareUrl : null
  }

  const openSessionSharePanel = () => {
    if (!current) return
    openShare({
      resourceType: 'agent session',
      resourceId: sessionId,
      title: current.title || 'Untitled session',
      isPublic: current.isPublic,
      accentColor: '#8B5CF6',
      description: 'Share this session with a public link. Stop sharing anytime from this panel.',
      getShareUrl: async () => (current.isPublic ? sessionShareUrl : setSessionShared(true)),
      enableShare: () => setSessionShared(true),
      disableShare: async () => {
        await setSessionShared(false)
      },
    })
  }

  const messageShareUrl = (messageId: string) =>
    `${window.location.origin}/agents/chat/${sessionId}__${messageId}`

  const setMessageShared = async (
    message: AgentMessage,
    next: boolean,
  ): Promise<string | null> => {
    if (messageShareId) return null
    setMessageShareId(message.id)
    try {
      await setAgentMessagePublic({
        data: { sessionId, messageId: message.id, isPublic: next },
      })
      setMessages((rows) =>
        rows.map((row) => (row.id === message.id ? { ...row, isPublic: next } : row)),
      )
      setRevalidateTick((nextTick) => nextTick + 1)
      return next ? messageShareUrl(message.id) : null
    } finally {
      setMessageShareId(null)
    }
  }

  const openMessageSharePanel = (message: AgentMessage) => {
    if (localMode || messageShareId) return
    openShare({
      resourceType: 'agent message',
      resourceId: message.id,
      title: current?.title ? `${current.title} · message` : 'Session message',
      isPublic: Boolean(message.isPublic),
      accentColor: '#8B5CF6',
      description: 'Share this message with a public link. Stop sharing anytime from this panel.',
      getShareUrl: async () =>
        message.isPublic ? messageShareUrl(message.id) : setMessageShared(message, true),
      enableShare: () => setMessageShared(message, true),
      disableShare: async () => {
        await setMessageShared(message, false)
      },
    })
  }

  const remove = async () => {
    if (busy) return
    setBusy(true)
    try {
      if (current) {
        if (current.localOnly && current.pendingAction === 'create') {
          await deleteLocalAgentSession(sessionId).catch(() => {})
          await cancelPending('agent', sessionId)
        } else {
          const tombstone = buildPendingAgentDelete(current)
          await saveLocalAgentSession(tombstone)
          await enqueuePending('agent', sessionId, 'delete')
          nudgeSync()
        }
      }
      await navigate({ to: '/agents' })
    } finally {
      setBusy(false)
    }
  }

  const saveCheckpoint = async (input: { summary: string; next?: string; kind: string }) => {
    const queued = buildLocalAgentCheckpoint(sessionId, input)
    setPendingCheckpoints((rows) => [...rows, queued])
    await saveLocalAgentCheckpoint(queued)
  }

  const send = async () => {
    const content = draft.trim()
    if (!content || sending) return
    setSending(true)
    try {
      const pendingCreate = Boolean(
        pendingSession?.pendingAction === 'create' ||
          (current?.localOnly && current.pendingAction === 'create'),
      )
      const online = typeof navigator === 'undefined' || navigator.onLine !== false
      if (!localMode && !pendingCreate && online) {
        const temp: LocalAgentMessage = {
          ...buildLocalAgentMessage(sessionId, content),
          source: 'kylrix-web',
          localOnly: true,
          pendingSend: false,
        }
        setPendingMessages((rows) => [...rows, temp])
        setDraft('')
        try {
          await runAgentTurn({ data: { sessionId, content } })
          const [remoteMessages, remoteHandoff] = await Promise.all([
            listAgentMessages({ data: { sessionId } }).catch(() => []),
            getAgentSessionHandoff({ data: { id: sessionId } }).catch(() => null),
          ])
          setMessages(remoteMessages)
          setHandoff(remoteHandoff)
          setPendingMessages((rows) => rows.filter((row) => row.id !== temp.id))
          void writeCache(`agent:messages:${sessionId}`, remoteMessages).catch(() => undefined)
          void writeCache(
            `agent:handoff:${sessionId}`,
            remoteHandoff ? [remoteHandoff] : [],
          ).catch(() => undefined)
          setRevalidateTick((nextTick) => nextTick + 1)
          return
        } catch (runError) {
          setPendingMessages((rows) => rows.filter((row) => row.id !== temp.id))
          if (!(typeof navigator !== 'undefined' && navigator.onLine === false)) {
            console.error('[agent-session] run failed', runError)
            return
          }
        }
      }
      const queued = buildLocalAgentMessage(sessionId, content)
      setPendingMessages((rows) => [...rows, queued])
      setDraft('')
      await saveLocalAgentMessage(queued)
    } finally {
      setSending(false)
    }
  }

  if (!current) {
    if (localMode) {
      return (
        <>
          <PageHeader title="Session" description="Conversation shared with your harness." />
          <EmptyState
            icon={<Bot size={22} />}
            title="This session is not available"
            description="Sign in to open this session, or start a new one here."
            action={<SignInButton />}
          />
        </>
      )
    }
    return (
      <>
        <PageHeader title="Session not found" description="It may have been removed." />
        <Link
          to="/agents"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-[var(--ob-primary)] hover:underline"
        >
          <ArrowLeft size={14} /> Back to sessions
        </Link>
      </>
    )
  }

  return (
    <div className="flex min-h-[70dvh] flex-col">
      <div className="mb-4">
        <Link
          to="/agents"
          className="mb-3 inline-flex items-center gap-1.5 text-xs font-medium text-[var(--ob-text-muted)] hover:text-[var(--ob-text)]"
        >
          <ArrowLeft size={13} />
          All sessions
        </Link>
        <div className="flex items-center gap-2">
          <input
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            onBlur={() => void saveTitle()}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault()
                event.currentTarget.blur()
              }
            }}
            placeholder="Session name"
            maxLength={120}
            className="min-w-0 flex-1 rounded-lg border border-transparent bg-transparent px-1.5 py-0.5 text-xl font-semibold tracking-tight text-[var(--ob-text-strong)] outline-none transition-colors hover:border-[var(--ob-border)] focus:border-[var(--ob-primary)] focus:bg-[var(--ob-surface)]"
          />
          <button
            type="button"
            disabled={busy}
            onClick={() => void togglePin()}
            aria-label={current.isPinned ? 'Unpin session' : 'Pin session'}
            className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition-colors hover:bg-[var(--ob-hover)] disabled:opacity-50 ${
              current.isPinned
                ? 'text-[var(--ob-primary)]'
                : 'text-[var(--ob-text-subtle)] hover:text-[var(--ob-text)]'
            }`}
          >
            {current.isPinned ? <PinOff size={14} /> : <Pin size={14} />}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={openSessionSharePanel}
            aria-label={current.isPublic ? 'Manage sharing' : 'Share session publicly'}
            className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition-colors hover:bg-[var(--ob-hover)] disabled:opacity-50 ${
              current.isPublic
                ? 'text-[var(--ob-success)]'
                : 'text-[var(--ob-text-subtle)] hover:text-[var(--ob-text)]'
            }`}
          >
            {current.isPublic ? <Globe size={14} /> : <GlobeLock size={14} />}
          </button>
          <ObjectOverflowButton
            kind="agent"
            id={sessionId}
            title={current.title || 'Untitled session'}
            workspaceId={current.workspaceId ?? null}
            row={current}
            onDelete={remove}
            disabled={busy}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[var(--ob-text-subtle)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)] disabled:opacity-50"
          />
        </div>
      </div>

      <div className="flex-1 overflow-y-auto">
        {(displayHandoff || pendingCheckpoints.length > 0) && (
          <HandoffPanel
            handoff={{
              ...(displayHandoff ?? { brief: null, checkpoints: [], markdown: '' }),
              sessionId,
            }}
            pending={pendingCheckpoints}
            onSave={saveCheckpoint}
          />
        )}
        {allMessages.length === 0 ? (
          <EmptyState
            icon={<Bot size={22} />}
            title="Nothing here yet"
            description="Ask Sidekick to create, update, search, or connect anything in your workspace."
          />
        ) : (
          <ul className="flex flex-col gap-2 pb-4">
            {allMessages.map((message) => {
              const mine = message.role === 'user'
              const isSystem = message.role === 'system'
              if (isSystem) return null
              const encrypted = isCiphertext(message.content)
              return (
                <li key={message.id} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
                  <div
                    className={`max-w-[85%] rounded-2xl border px-3.5 py-2 text-sm leading-6 ${
                      mine
                        ? 'border-[var(--ob-primary)]/30 bg-[var(--ob-chip)] text-[var(--ob-text-strong)]'
                        : 'border-[var(--ob-border)] bg-[var(--ob-surface)] text-[var(--ob-text)]'
                    }`}
                  >
                    {!mine && (
                      <p className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-[var(--ob-text-subtle)]">
                        {message.source === 'kylrix-sidekick' ? 'sidekick' : message.role}
                        {message.author ? ` · ${message.author}` : ''}
                      </p>
                    )}
                    {!mine && !encrypted && message.toolCalls && message.toolCalls.length > 0 && (
                      <div className="mb-1.5">
                        <ToolCallList calls={message.toolCalls} variant="page" compact />
                      </div>
                    )}
                    {encrypted ? (
                      <p className="break-words">Encrypted message</p>
                    ) : (
                      <MarkdownContent content={message.content} className="break-words" />
                    )}
                    <div className="mt-1 flex items-center justify-end gap-1.5 text-[10px] text-[var(--ob-text-subtle)]">
                      <span>
                        {message.createdAt ? formatTimeLabel(message.createdAt) : ''}
                      </span>
                      {!localMode && !('localOnly' in message && message.localOnly) && (
                        <button
                          type="button"
                          disabled={messageShareId === message.id}
                          onClick={() => openMessageSharePanel(message)}
                          aria-label={
                            message.isPublic ? 'Manage message sharing' : 'Share message publicly'
                          }
                          title={
                            message.isPublic
                              ? 'Manage message sharing'
                              : 'Share message with a public link'
                          }
                          className={`flex h-4 w-4 items-center justify-center rounded transition-colors hover:text-[var(--ob-text)] disabled:opacity-50 ${
                            message.isPublic
                              ? 'text-[var(--ob-success)]'
                              : 'text-[var(--ob-text-subtle)]'
                          }`}
                        >
                          {message.isPublic ? <Globe size={10} /> : <GlobeLock size={10} />}
                        </button>
                      )}
                    </div>
                  </div>
                </li>
              )
            })}
          </ul>
        )}
        <div ref={bottomRef} />
      </div>

      <form
        onSubmit={(event) => {
          event.preventDefault()
          void send()
        }}
        className="sticky bottom-0 mt-4 flex items-end gap-2 border-t border-[var(--ob-border)] bg-[var(--ob-canvas)] py-3"
      >
        <div className="flex-1 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-3.5 py-1 focus-within:border-[var(--ob-primary)]">
          <MarkdownEditor
            value={draft}
            onChange={setDraft}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.shiftKey) {
                event.preventDefault()
                void send()
              }
            }}
            minHeight={44}
            placeholder="Message this session"
            className="text-sm text-[var(--ob-text)]"
          />
        </div>
        <button
          type="submit"
          disabled={sending || !draft.trim()}
          aria-label="Send message"
          className="flex h-[42px] w-[42px] items-center justify-center rounded-xl bg-[var(--ob-primary)] text-[var(--ob-on-primary)] transition-opacity hover:opacity-90 disabled:opacity-40"
        >
          <Send size={16} />
        </button>
      </form>
    </div>
  )
}
