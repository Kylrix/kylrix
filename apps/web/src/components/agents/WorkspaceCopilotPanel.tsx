import { ulid } from '@kylrix/protocol'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ObjectOverflowButton } from '../context-menu/ObjectOverflowButton'
import {
  Bot,
  Check,
  ChevronLeft,
  FolderKanban,
  History,
  MessageSquare,
  Pencil,
  Pin,
  PinOff,
  Plus,
  Send,
  Sparkles,
  User,
  X,
} from 'lucide-react'
import type { SidebarLayerApi } from '../sidebar/NativeSidebar'
import { useSidebarPanel } from '../sidebar/NativeSidebar'
import { useWorkspace, workspaceScopeId } from '../workspace/WorkspaceProvider'
import { formatRelativeTime } from '../../lib/format'
import {
  buildLocalAgentMessage,
  buildLocalAgentSession,
  buildPendingAgentDelete,
  buildPendingAgentUpdate,
  deleteLocalAgentSession,
  listLocalAgentMessages,
  listLocalAgentSessions,
  saveLocalAgentMessage,
  saveLocalAgentSession,
} from '../../lib/offline/agent-store'
import type { LocalAgentMessage, LocalAgentSession } from '../../lib/offline/agent-store'
import { readCache, writeCache } from '../../lib/offline/store'
import { openSearch } from '../../lib/search/open-search'
import type { OpenObjectSidekickDetail } from '../../lib/agents/open-object-sidekick'
import { matchesAgentRealtimeEvent } from '../../lib/agent-session-realtime'
import {
  createAgentSession,
  listAgentMessages,
  listAgentSessions,
  runAgentTurn,
} from '../../server/agents'
import { ensureObjectAgentSessionRpc } from '../../server/object-agent-sessions'
import { cancelPending, enqueuePending } from '../../lib/local-first/queue'
import { nudgeSync } from '../../lib/local-first/sync'
import type { AgentMessage, AgentSession } from '../../server/agents'
import { MarkdownContent } from '../markdown/MarkdownContent'
import { ToolCallList } from './ToolCallCard'

type Scope = 'workspace' | 'personal' | 'all'
type SessionRow = LocalAgentSession
type DisplayMessage = AgentMessage & { localOnly?: boolean; pendingSend?: boolean }

const QUICK_ACTION_PILLS = [
  {
    label: 'Draft meeting note',
    prompt: '/idea Workspace Meeting Summary | Key points, decisions, and next steps.',
  },
  { label: 'List my goals', prompt: '/list goals' },
  { label: 'List vault items', prompt: '/vault' },
  { label: 'See all commands', prompt: '/help' },
]

const WORKSPACE_SLASH_COMMANDS = [
  { label: '/idea', command: '/idea ', description: 'Create an idea or note: /idea Title | details' },
  { label: '/goal', command: '/goal ', description: 'Create a goal: /goal Title | details' },
  {
    label: '/event',
    command: '/event ',
    description: 'Create an event: /event Title | tomorrow | details',
  },
  { label: '/search', command: '/search ', description: 'Open the search drawer' },
  {
    label: '/list',
    command: '/list ',
    description: 'List any object type: ideas, goals, events, forms, flows, vault, sessions',
  },
  { label: '/vault', command: '/vault', description: 'List vault item names' },
  { label: '/tools', command: '/tools ', description: 'Find any object or action tool' },
  { label: '/help', command: '/help', description: 'Show everything Sidekick can do' },
]

const SOURCE_META: Partial<Record<string, { label: string; color: string }>> = {
  'claude-code': { label: 'Claude Code', color: 'var(--ob-tone-coral)' },
  codex: { label: 'Codex', color: 'var(--ob-tone-openai)' },
  cursor: { label: 'Cursor', color: 'var(--ob-tone-cursor)' },
  'kylrix-web': { label: 'Kylrix', color: 'var(--ob-tone-indigo)' },
  'kylrix-sidekick': { label: 'Sidekick', color: 'var(--ob-tone-indigo)' },
  'kylrix-web-offline': { label: 'Offline', color: 'var(--ob-tone-amber)' },
  kylrix: { label: 'Kylrix', color: 'var(--ob-tone-indigo)' },
  api: { label: 'API', color: 'var(--ob-tone-amber)' },
  mcp: { label: 'MCP', color: 'var(--ob-tone-sky)' },
  offline: { label: 'Offline', color: 'var(--ob-tone-amber)' },
  history: { label: 'Earlier', color: 'var(--ob-text-muted)' },
}

function sourceMeta(source?: string | null) {
  if (!source) return null
  const key = source.toLowerCase()
  return SOURCE_META[key] || { label: source, color: 'var(--ob-text-muted)' }
}

function sortSessions(rows: SessionRow[]): SessionRow[] {
  return [...rows].sort((a, b) => {
    const ap = a.isPinned ? 1 : 0
    const bp = b.isPinned ? 1 : 0
    if (ap !== bp) return bp - ap
    return (b.updatedAt ?? '').localeCompare(a.updatedAt ?? '')
  })
}

function filterSessionsForScope(
  rows: SessionRow[],
  scope: Scope,
  workspaceId: string | null,
): SessionRow[] {
  if (scope === 'workspace') {
    return rows.filter((row) => workspaceId !== null && row.workspaceId === workspaceId)
  }
  if (scope === 'personal') return rows.filter((row) => !row.workspaceId)
  return rows
}

function sessionSignature(rows: SessionRow[]) {
  return rows
    .map((row) => `${row.id}:${row.title}:${row.isPinned ? 1 : 0}:${row.updatedAt ?? ''}`)
    .join('|')
}

function messageSignature(rows: Array<{ id: string; content: string; toolCalls?: unknown[] }>) {
  return rows
    .map((row) => `${row.id}:${row.content.length}:${row.toolCalls?.length ?? 0}`)
    .join('|')
}

export function WorkspaceCopilotPanel({
  open,
  onClose,
  signedIn,
  focusTarget,
}: {
  open: boolean
  onClose: () => void
  signedIn: boolean
  focusTarget?: OpenObjectSidekickDetail | null
}) {
  useSidebarPanel(open, {
    key: 'agent',
    width: 520,
    presentation: 'bottom',
    mobileHeight: 60,
    revision: focusTarget?.nonce ?? null,
    onClose,
    render: (api) => (
      <WorkspaceCopilotPanelContent
        api={{
          ...api,
          close: (result) => {
            api.close(result)
            onClose()
          },
        }}
        open={open}
        signedIn={signedIn}
        focusTarget={focusTarget}
      />
    ),
  })
  return null
}

function WorkspaceCopilotPanelContent({
  api,
  open,
  signedIn,
  focusTarget,
}: {
  api: SidebarLayerApi
  open: boolean
  signedIn: boolean
  focusTarget?: OpenObjectSidekickDetail | null
}) {
  const { active, defaultWorkspaceName } = useWorkspace()
  const workspaceId = workspaceScopeId(active)
  const workspaceTitle = active?.name ?? defaultWorkspaceName
  const personalContext = !workspaceId

  const [scope, setScope] = useState<Scope>(() => (workspaceId ? 'workspace' : 'personal'))
  const [view, setView] = useState<'sessions' | 'chat'>('chat')
  const [sessions, setSessions] = useState<SessionRow[]>([])
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null)
  const [activeSessionTitle, setActiveSessionTitle] = useState('')
  const [messages, setMessages] = useState<DisplayMessage[]>([])
  const [pendingMessages, setPendingMessages] = useState<LocalAgentMessage[]>([])
  const [optimistic, setOptimistic] = useState<DisplayMessage | null>(null)
  const [previews, setPreviews] = useState<Record<string, string>>({})
  const [messageCounts, setMessageCounts] = useState<Record<string, number>>({})
  const [input, setInput] = useState('')
  const [sending, setSending] = useState(false)
  const [loadingSessions, setLoadingSessions] = useState(false)
  const [renamingId, setRenamingId] = useState<string | null>(null)
  const [renameValue, setRenameValue] = useState('')
  const [error, setError] = useState<string | null>(null)

  const listRef = useRef<HTMLDivElement>(null)
  const prevCountRef = useRef(0)
  const sessionSigRef = useRef('')
  const messageSigRef = useRef('')
  const pendingSigRef = useRef('')
  const sendingRef = useRef(false)
  const sessionsRef = useRef<SessionRow[]>([])

  useEffect(() => {
    sendingRef.current = sending
  }, [sending])

  useEffect(() => {
    sessionsRef.current = sessions
  }, [sessions])

  const effectiveScope: Scope =
    personalContext && scope === 'workspace' ? 'personal' : scope
  const activeSession = sessions.find((row) => row.id === activeSessionId) ?? null
  const tabs: Scope[] = personalContext ? ['personal', 'all'] : ['workspace', 'personal', 'all']
  const visibleSessions = useMemo(
    () => filterSessionsForScope(sessions, effectiveScope, workspaceId),
    [sessions, effectiveScope, workspaceId],
  )
  const allMessages = useMemo(() => {
    const rows: DisplayMessage[] = [
      ...messages,
      ...pendingMessages,
      ...(optimistic ? [optimistic] : []),
    ]
    return rows.sort((a, b) => (a.createdAt ?? '').localeCompare(b.createdAt ?? ''))
  }, [messages, pendingMessages, optimistic])

  const slashMenu = useMemo(() => {
    const trimmed = input.trim()
    if (!trimmed.startsWith('/') || trimmed.includes(' ')) return []
    const query = trimmed.slice(1).toLowerCase()
    return WORKSPACE_SLASH_COMMANDS.filter((chip) =>
      chip.label.slice(1).toLowerCase().startsWith(query),
    )
  }, [input])

  const rememberThreadMeta = useCallback((sessionId: string, rows: DisplayMessage[]) => {
    const last = rows.at(-1)
    const preview = last
      ? last.content.replace(/\s+/g, ' ').trim().slice(0, 140)
      : ''
    setPreviews((prev) => (prev[sessionId] === preview ? prev : { ...prev, [sessionId]: preview }))
    setMessageCounts((prev) =>
      prev[sessionId] === rows.length ? prev : { ...prev, [sessionId]: rows.length },
    )
  }, [])

  const fetchSessions = useCallback(async (): Promise<SessionRow[]> => {
    let remote: AgentSession[] = []
    if (signedIn) {
      try {
        remote = await listAgentSessions()
        void writeCache('agent-sessions', remote)
      } catch {
        remote = []
      }
      if (remote.length === 0) {
        remote = await readCache<AgentSession>('agent-sessions').catch(() => [])
      }
    }
    const local = await listLocalAgentSessions().catch(() => [])
    const localById = new Map(local.map((row) => [row.id, row]))
    const merged: SessionRow[] = remote
      .filter((row) => !localById.get(row.id)?.pendingDelete)
      .map((row) => {
        const localRow = localById.get(row.id)
        if (!localRow) return row
        return {
          ...row,
          ...localRow,
          sessionKind: row.sessionKind ?? localRow.sessionKind ?? null,
          targetType: row.targetType ?? localRow.targetType ?? null,
          targetId: row.targetId ?? localRow.targetId ?? null,
        }
      })
    const seen = new Set(merged.map((row) => row.id))
    for (const row of local) {
      if (seen.has(row.id) || row.pendingDelete || row.sessionKind === 'crud') continue
      merged.push(row)
    }
    return sortSessions(merged.filter((row) => row.sessionKind !== 'crud'))
  }, [signedIn])

  const applyRemoteMessages = useCallback((rows: DisplayMessage[]) => {
    const signature = messageSignature(rows)
    if (signature === messageSigRef.current) return
    messageSigRef.current = signature
    setMessages(rows)
  }, [])

  const applyPendingMessages = useCallback((rows: LocalAgentMessage[]) => {
    const signature = messageSignature(rows)
    if (signature === pendingSigRef.current) return
    pendingSigRef.current = signature
    setPendingMessages(rows)
  }, [])

  const refreshMessages = useCallback(
    async (session: SessionRow) => {
      const local = await listLocalAgentMessages(session.id).catch(() => [])
      let remote: AgentMessage[] = []
      if (signedIn) {
        try {
          remote = await listAgentMessages({ data: { sessionId: session.id } })
        } catch {
          remote = []
        }
      }
      applyRemoteMessages(remote)
      applyPendingMessages(local)
      rememberThreadMeta(session.id, [...remote, ...local])
    },
    [signedIn, applyRemoteMessages, applyPendingMessages, rememberThreadMeta],
  )

  const openSession = useCallback(
    async (session: SessionRow) => {
      setActiveSessionId(session.id)
      setActiveSessionTitle(session.title || 'Agent session')
      setView('chat')
      setRenamingId(null)
      setError(null)
      setOptimistic(null)
      messageSigRef.current = ''
      pendingSigRef.current = ''
      setMessages([])
      setPendingMessages([])
      await refreshMessages(session)
    },
    [refreshMessages],
  )

  useEffect(() => {
    if (!open) return
    if (focusTarget?.targetId) return
    const state = { cancelled: false }
    const initialScope: Scope = workspaceId ? 'workspace' : 'personal'
    setScope(initialScope)
    setView('chat')
    setActiveSessionId(null)
    setActiveSessionTitle('')
    setMessages([])
    setPendingMessages([])
    setOptimistic(null)
    setInput('')
    setError(null)
    setRenamingId(null)
    messageSigRef.current = ''
    pendingSigRef.current = ''
    sessionSigRef.current = ''
    setLoadingSessions(true)
    void (async () => {
      const rows = await fetchSessions()
      if (state.cancelled) return
      sessionSigRef.current = sessionSignature(rows)
      setSessions(rows)
      const matched = filterSessionsForScope(rows, initialScope, workspaceId)
      const first = matched.at(0)
      if (first) await openSession(first)
      setLoadingSessions(false)
    })()
    return () => {
      state.cancelled = true
    }
  }, [open, workspaceId, signedIn, fetchSessions, openSession, focusTarget?.targetId])

  useEffect(() => {
    if (!open || !signedIn || !focusTarget?.targetId) return
    let cancelled = false
    const focusObjectSidekick = async () => {
      setView('chat')
      setInput('')
      setError(null)
      setRenamingId(null)
      setOptimistic(null)
      setScope(focusTarget.workspaceId ? 'workspace' : 'personal')
      setLoadingSessions(true)
      try {
        let session = sessionsRef.current.find(
          (row) =>
            row.sessionKind === 'sidekick' &&
            row.targetType === focusTarget.targetType &&
            row.targetId === focusTarget.targetId,
        )
        if (!session) {
          const cached = await readCache<AgentSession>('agent-sessions').catch(() => [])
          if (cancelled) return
          const cachedMatch = cached.find(
            (row) =>
              row.sessionKind === 'sidekick' &&
              row.targetType === focusTarget.targetType &&
              row.targetId === focusTarget.targetId,
          )
          if (cachedMatch) session = cachedMatch
        }
        if (!session) {
          const info = await ensureObjectAgentSessionRpc({
            data: {
              targetType: focusTarget.targetType,
              targetId: focusTarget.targetId,
              kind: 'sidekick',
              workspaceId: focusTarget.workspaceId ?? null,
              objectTitle: focusTarget.title ?? null,
            },
          })
          if (cancelled) return
          const now = info.updatedAt ?? new Date().toISOString()
          session = {
            id: info.id,
            title: info.title,
            harness: 'kylrix',
            status: 'active',
            isPinned: false,
            isPublic: false,
            isPublished: false,
            workspaceId: info.workspaceId ?? focusTarget.workspaceId ?? null,
            targetType: info.targetType,
            targetId: info.targetId,
            sessionKind: 'sidekick',
            createdAt: info.createdAt ?? now,
            updatedAt: now,
            localOnly: false,
          }
          setSessions((prev) =>
            sortSessions([session!, ...prev.filter((row) => row.id !== session!.id)]),
          )
        }
        if (cancelled) return
        await openSession(session)
      } catch (focusError) {
        if (cancelled) return
        console.error('[sidekick] failed to open object sidekick', focusError)
        setError(
          focusError instanceof Error
            ? focusError.message
            : 'Could not open Sidekick for this object.',
        )
      } finally {
        if (!cancelled) setLoadingSessions(false)
      }
    }
    void focusObjectSidekick()
    return () => {
      cancelled = true
    }
  }, [open, signedIn, focusTarget, openSession])

  useEffect(() => {
    const grew = allMessages.length > prevCountRef.current
    prevCountRef.current = allMessages.length
    if ((grew || sending) && listRef.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight
    }
  }, [allMessages.length, sending])

  useEffect(() => {
    if (!open || view !== 'chat' || !activeSessionId || !signedIn) return
    let cancelled = false
    const isCancelled = () => cancelled
    const pull = async () => {
      if (sendingRef.current) return
      const session = sessionsRef.current.find((row) => row.id === activeSessionId)
      if (!session) return
      const local = await listLocalAgentMessages(activeSessionId).catch(() => [])
      if (isCancelled()) return
      const localSignature = messageSignature(local)
      if (localSignature !== pendingSigRef.current) {
        pendingSigRef.current = localSignature
        setPendingMessages(local)
      }
      if (session.localOnly) {
        rememberThreadMeta(activeSessionId, local)
        return
      }
      try {
        const remote = await listAgentMessages({ data: { sessionId: activeSessionId } })
        if (isCancelled()) return
        const signature = messageSignature(remote)
        if (signature !== messageSigRef.current) {
          messageSigRef.current = signature
          setMessages(remote)
        }
        rememberThreadMeta(activeSessionId, [...remote, ...local])
      } catch {
        /* keep the current thread */
      }
    }
    const timer = window.setInterval(() => {
      void pull()
    }, 9000)
    return () => {
      cancelled = true
      window.clearInterval(timer)
    }
  }, [open, view, activeSessionId, signedIn, rememberThreadMeta])

  const queueLocalMessage = async (sessionId: string, text: string) => {
    const message = buildLocalAgentMessage(sessionId, text)
    setPendingMessages((prev) =>
      prev.some((row) => row.id === message.id) ? prev : [...prev, message],
    )
    pendingSigRef.current = ''
    rememberThreadMeta(sessionId, [...messages, ...pendingMessages, message])
    await saveLocalAgentMessage(message).catch(() => {})
    nudgeSync()
  }

  const persistLocalPatch = async (
    session: SessionRow,
    patch: Partial<Pick<AgentSession, 'title' | 'isPinned' | 'isPublic'>>,
  ): Promise<SessionRow> => {
    const next: SessionRow =
      session.pendingAction === 'create'
        ? {
            ...session,
            ...patch,
            updatedAt: new Date().toISOString(),
          }
        : buildPendingAgentUpdate(session, patch)
    await saveLocalAgentSession(next).catch(() => {})
    await enqueuePending('agent', session.id, 'upsert')
    nudgeSync()
    return next
  }

  const startNewSession = async () => {
    if (sending) return
    setError(null)
    const targetWorkspaceId = effectiveScope === 'personal' ? null : workspaceId
    const localSession = buildLocalAgentSession({ title: 'New session', workspaceId: targetWorkspaceId })
    setSessions((prev) => sortSessions([localSession, ...prev.filter((item) => item.id !== localSession.id)]))
    setActiveSessionId(localSession.id)
    setActiveSessionTitle(localSession.title || 'Agent session')
    setView('chat')
    setMessages([])
    setPendingMessages([])
    setOptimistic(null)
    setRenamingId(null)
    messageSigRef.current = ''
    pendingSigRef.current = ''
    await saveLocalAgentSession(localSession).catch(() => {})
    await enqueuePending('agent', localSession.id, 'upsert')
    nudgeSync()
  }

  const handleSend = async (overridePrompt?: string) => {
    const text = (overridePrompt ?? input).trim()
    if (!text || sendingRef.current) return
    if (/^\/search(?:\s|$)/i.test(text)) {
      const query = text.replace(/^\/search\s*/i, '').trim()
      setInput('')
      setError(null)
      api.close()
      openSearch(query)
      return
    }
    setSending(true)
    sendingRef.current = true
    setError(null)
    setInput('')
    const targetWorkspaceId = effectiveScope === 'personal' ? null : workspaceId
    let session: SessionRow | null = view === 'sessions' ? null : activeSession
    let createdFresh = false
    try {
      const seedTitle = text.startsWith('/')
        ? `Session · ${text.slice(0, 48)}`
        : text.slice(0, 60)
      if (!session) {
        const localSession = buildLocalAgentSession({
          title: seedTitle,
          workspaceId: targetWorkspaceId,
        })
        session = localSession
        createdFresh = true
        setSessions((prev) =>
          sortSessions([localSession, ...prev.filter((item) => item.id !== localSession.id)]),
        )
        setActiveSessionId(localSession.id)
        setActiveSessionTitle(localSession.title || 'Agent session')
        setView('chat')
        setMessages([])
        setPendingMessages([])
        setOptimistic(null)
        setRenamingId(null)
        messageSigRef.current = ''
        pendingSigRef.current = ''
      } else if (!session.title || session.title === 'New session') {
        const queued = await persistLocalPatch(session, { title: seedTitle })
        session = queued
        setSessions((prev) =>
          sortSessions(prev.map((item) => (item.id === queued.id ? queued : item))),
        )
        setActiveSessionTitle(seedTitle)
      }

      const needsServerSession =
        createdFresh || Boolean(session.localOnly && session.pendingAction === 'create')
      let offlineFallback = false
      if (needsServerSession) {
        try {
          await createAgentSession({
            data: {
              id: session.id,
              title: session.title || 'New session',
              workspaceId: session.workspaceId ?? null,
            },
          })
          if (!createdFresh) {
            await deleteLocalAgentSession(session.id).catch(() => {})
            await cancelPending('agent', session.id)
          }
          const onlineSession: SessionRow = {
            ...session,
            localOnly: false,
            pendingAction: undefined,
          }
          session = onlineSession
          setSessions((prev) =>
            sortSessions(prev.map((item) => (item.id === onlineSession.id ? onlineSession : item))),
          )
        } catch {
          offlineFallback = true
        }
      }

      if (offlineFallback) {
        const localSession: SessionRow = {
          ...session,
          localOnly: true,
          pendingAction: 'create',
        }
        await saveLocalAgentSession(localSession).catch(() => {})
        await enqueuePending('agent', localSession.id, 'upsert')
        setSessions((prev) =>
          sortSessions(prev.map((item) => (item.id === localSession.id ? localSession : item))),
        )
        await queueLocalMessage(localSession.id, text)
        setError('Sidekick is offline right now — your message will run when you reconnect.')
        return
      }

      const optimisticMessage: DisplayMessage = {
        id: ulid(),
        role: 'user',
        content: text,
        source: 'kylrix-web',
        author: null,
        createdAt: new Date().toISOString(),
        localOnly: true,
      }
      setOptimistic(optimisticMessage)
      try {
        await runAgentTurn({ data: { sessionId: session.id, content: text } })
        setOptimistic(null)
        await refreshMessages(session)
        const rows = await fetchSessions()
        if (rows.length > 0) {
          sessionSigRef.current = sessionSignature(rows)
          setSessions(rows)
          const fresh = rows.find((row) => row.id === session!.id)
          if (fresh?.title) setActiveSessionTitle(fresh.title)
        }
      } catch (runError) {
        setOptimistic(null)
        if (typeof navigator !== 'undefined' && navigator.onLine === false) {
          await queueLocalMessage(session.id, text)
          setError('Sidekick is offline right now — your message will run when you reconnect.')
        } else {
          console.error('[sidekick] run failed', runError)
          setError('Sidekick could not finish that request. Try again.')
        }
      }
    } catch {
      setError('Could not send your message. Try again.')
    } finally {
      setOptimistic(null)
      setSending(false)
      sendingRef.current = false
    }
  }

  const togglePin = async (session: SessionRow) => {
    const nextPinned = !session.isPinned
    const nextRow: SessionRow = { ...session, isPinned: nextPinned }
    setSessions((prev) => sortSessions(prev.map((row) => (row.id === session.id ? nextRow : row))))
    const queued = await persistLocalPatch(session, { isPinned: nextPinned }).catch(() => null)
    if (queued) {
      setSessions((prev) =>
        sortSessions(prev.map((row) => (row.id === queued.id ? queued : row))),
      )
    }
  }

  const renameSession = async (id: string, value: string) => {
    const title = value.trim().slice(0, 120)
    if (!title) {
      setRenamingId(null)
      return
    }
    const session = sessions.find((row) => row.id === id) as SessionRow
    setRenamingId(null)
    setSessions((prev) => prev.map((row) => (row.id === id ? { ...row, title } : row)))
    if (activeSessionId === id) setActiveSessionTitle(title)
    const queued = await persistLocalPatch(session, { title }).catch(() => null)
    if (queued) {
      setSessions((prev) => prev.map((row) => (row.id === id ? queued : row)))
    }
  }

  const removeSession = async (session: SessionRow) => {
    setSessions((prev) => prev.filter((row) => row.id !== session.id))
    if (activeSessionId === session.id) {
      setActiveSessionId(null)
      setActiveSessionTitle('')
      setMessages([])
      setPendingMessages([])
      setOptimistic(null)
      messageSigRef.current = ''
      pendingSigRef.current = ''
    }
    if (session.localOnly && session.pendingAction === 'create') {
      await deleteLocalAgentSession(session.id).catch(() => {})
      await cancelPending('agent', session.id)
      return
    }
    await saveLocalAgentSession(buildPendingAgentDelete(session)).catch(() => {})
    await enqueuePending('agent', session.id, 'delete')
    nudgeSync()
  }

  useEffect(() => {
    const onSynced = (event: Event) => {
      const detail = (event as CustomEvent<{ kind?: string; id?: string } | null>).detail
      if (detail?.kind !== 'agent') return
      if (detail.id === activeSessionId) {
        const session = sessionsRef.current.find((row) => row.id === detail.id)
        if (session) void refreshMessages(session)
      }
      void fetchSessions().then((rows) => {
        if (rows.length) {
          sessionSigRef.current = sessionSignature(rows)
          setSessions(rows)
        }
      })
    }
    window.addEventListener('kylrix-local-synced', onSynced)
    return () => window.removeEventListener('kylrix-local-synced', onSynced)
  }, [activeSessionId, refreshMessages, fetchSessions])

  useEffect(() => {
    if (!open || !signedIn) return
    const onRemote = (event: Event) => {
      const detail = (event as CustomEvent<unknown>).detail
      if (!detail || typeof detail !== 'object') return
      const record = detail as { kind?: string; id?: string | null }
      if (record.kind === 'agent') {
        void fetchSessions().then((rows) => {
          if (rows.length > 0) {
            sessionSigRef.current = sessionSignature(rows)
            setSessions(rows)
          }
        })
        return
      }
      const activeRow = sessionsRef.current.find((row) => row.id === activeSessionId)
      const matches = matchesAgentRealtimeEvent(detail, {
        sessionId: activeSessionId,
        targetType: activeRow?.targetType ?? focusTarget?.targetType ?? null,
        targetId: activeRow?.targetId ?? focusTarget?.targetId ?? null,
        sessionKind: activeRow?.sessionKind ?? (focusTarget ? 'sidekick' : null),
      })
      if (!matches) return
      if (activeSessionId) {
        const session = sessionsRef.current.find((row) => row.id === activeSessionId)
        if (session) void refreshMessages(session)
      }
    }
    window.addEventListener('kylrix-remote-change', onRemote)
    return () => window.removeEventListener('kylrix-remote-change', onRemote)
  }, [open, signedIn, activeSessionId, refreshMessages, fetchSessions, focusTarget])

  const openHistory = () => {
    setRenamingId(null)
    setView('sessions')
    setError(null)
    void (async () => {
      const rows = await fetchSessions()
      sessionSigRef.current = sessionSignature(rows)
      setSessions(rows)
    })()
  }

  const backToChat = () => {
    setRenamingId(null)
    setView('chat')
  }

  const switchScope = (next: Scope) => {
    setScope(next)
  }

  if (!signedIn) {
    return (
      <div className="flex h-full min-h-0 w-full flex-col overflow-hidden bg-[var(--ob-surface)] text-white">
        <div className="flex shrink-0 items-center justify-between border-b border-[var(--ob-border)] bg-[var(--ob-canvas)] px-5 py-4">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#6366F1]/30 bg-[#6366F1]/15">
              <Bot size={18} className="text-white" />
            </div>
            <div className="min-w-0">
              <p className="truncate text-sm font-extrabold tracking-tight text-white [font-family:var(--font-display)]">
                Agent session
              </p>
              <p className="mt-0.5 truncate font-mono text-[10px] text-white">
                Shared memory — Claude Code, Codex and MCP agents can read and reply
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => api.close()}
            aria-label="Close agent sessions"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] text-white transition-colors hover:text-white"
          >
            <X size={16} />
          </button>
        </div>
        <div className="flex flex-1 items-center justify-center p-6 text-center text-xs font-semibold text-white">
          Sign in to chat with your workspace agent.
        </div>
      </div>
    )
  }

  const renderSessionRow = (session: SessionRow) => {
    const pinned = session.isPinned
    const isRenaming = renamingId === session.id
    const meta = session.harness ? sourceMeta(session.harness) : null
    const knownCount = messageCounts[session.id]
    const hasKnownCount = Object.prototype.hasOwnProperty.call(messageCounts, session.id)
    const preview =
      previews[session.id] ||
      (knownCount === 0 ? 'No messages yet — start the conversation.' : 'Open conversation')
    return (
      <div
        key={session.id}
        role="button"
        tabIndex={0}
        onClick={() => {
          if (!isRenaming) void openSession(session)
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && !isRenaming) void openSession(session)
        }}
        className="group flex w-full cursor-pointer items-start gap-3 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3.5 py-3 text-left transition-colors hover:border-[var(--ob-border-strong)]"
      >
        <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-[#6366F1]/25 bg-[#6366F1]/12">
          <MessageSquare size={14} className="text-white" />
        </div>
        <div className="min-w-0 flex-1">
          {isRenaming ? (
            <div
              className="flex items-center gap-1.5"
              onClick={(event) => event.stopPropagation()}
            >
              <input
                autoFocus
                value={renameValue}
                onChange={(event) => setRenameValue(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') void renameSession(session.id, renameValue)
                  if (event.key === 'Escape') setRenamingId(null)
                }}
                className="min-w-0 flex-1 rounded-lg border border-[#6366F1]/50 bg-[var(--ob-surface)] px-2 py-1 text-xs text-white focus:outline-none"
              />
              <button
                type="button"
                aria-label="Save name"
                onClick={() => void renameSession(session.id, renameValue)}
                className="flex h-6 w-6 items-center justify-center rounded-md bg-[#6366F1]/20 text-white"
              >
                <Check size={12} />
              </button>
            </div>
          ) : (
            <div className="flex min-w-0 items-center gap-1.5">
              {pinned && <Pin size={11} className="shrink-0 text-white" />}
              <span className="font-display truncate text-[13px] font-bold text-white">
                {session.title || 'Untitled session'}
              </span>
              {meta && (
                <span
                  className="ml-auto shrink-0 rounded px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase tracking-wide"
                  style={{
                    color: 'var(--ob-text-strong)',
                    backgroundColor: `color-mix(in srgb, ${meta.color} 10%, transparent)`,
                  }}
                >
                  {meta.label}
                </span>
              )}
            </div>
          )}
          <p className="mt-0.5 truncate text-[11px] text-white">{preview}</p>
          <div className="mt-1 flex items-center gap-2 font-mono text-[10px] text-white">
            <span>{session.updatedAt ? formatRelativeTime(session.updatedAt) : 'new'}</span>
            {hasKnownCount && (
              <>
                <span>•</span>
                <span>
                  {knownCount} {knownCount === 1 ? 'message' : 'messages'}
                </span>
              </>
            )}
            {session.workspaceId && (
              <>
                <span>•</span>
                <span className="flex items-center gap-1">
                  <FolderKanban size={9} />
                  workspace
                </span>
              </>
            )}
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1 opacity-100 transition-opacity md:opacity-0 md:group-hover:opacity-100">
          <button
            type="button"
            aria-label={pinned ? 'Unpin session' : 'Pin session'}
            onClick={(event) => {
              event.stopPropagation()
              void togglePin(session)
            }}
            className="flex h-7 w-7 items-center justify-center rounded-lg border border-transparent text-white hover:border-[var(--ob-border-strong)] hover:text-white"
          >
            {pinned ? <PinOff size={13} /> : <Pin size={13} />}
          </button>
          <button
            type="button"
            aria-label="Rename session"
            onClick={(event) => {
              event.stopPropagation()
              setRenamingId(session.id)
              setRenameValue(session.title)
            }}
            className="flex h-7 w-7 items-center justify-center rounded-lg border border-transparent text-white hover:border-[var(--ob-border-strong)] hover:text-white"
          >
            <Pencil size={13} />
          </button>
          <ObjectOverflowButton
            kind="agent"
            id={session.id}
            title={session.title || 'Untitled session'}
            workspaceId={(session as { workspaceId?: string | null }).workspaceId ?? null}
            row={session}
            onDelete={() => removeSession(session)}
            className="flex h-7 w-7 items-center justify-center rounded-lg border border-transparent text-white hover:border-[var(--ob-border-strong)] hover:text-white"
            iconSize={13}
          />
        </div>
      </div>
    )
  }

  const header = (
    <div className="flex shrink-0 items-center justify-between border-b border-[var(--ob-border)] bg-[var(--ob-canvas)] px-5 py-4">
      <div className="flex min-w-0 items-center gap-3">
        {view === 'chat' ? (
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#6366F1]/30 bg-[#6366F1]/15">
            <Bot size={18} className="text-white" />
          </div>
        ) : (
          <button
            type="button"
            onClick={backToChat}
            aria-label="Back to the conversation"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] text-white hover:text-white"
          >
            <ChevronLeft size={16} />
          </button>
        )}
        <div className="min-w-0">
          <div className="flex min-w-0 items-center gap-2">
            <span className="truncate text-sm font-extrabold tracking-tight text-white [font-family:var(--font-display)]">
              {view === 'chat'
                ? activeSessionTitle || activeSession?.title || 'Agent session'
                : 'Session history'}
            </span>
            {view === 'sessions' && <span className="font-mono text-[10px] text-white">•</span>}
            {view === 'sessions' && (
              <span className="max-w-[140px] truncate text-xs font-semibold text-white">
                {workspaceTitle}
              </span>
            )}
          </div>
          <p className="mt-0.5 truncate font-mono text-[10px] text-white">
            {view === 'chat'
              ? 'Every object and action is a tool — ask naturally or use / commands'
              : 'Every conversation in this context, most recent first'}
          </p>
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-1.5">
        {view === 'chat' && (
          <>
            <button
              type="button"
              onClick={openHistory}
              aria-label="Session history"
              title="Session history"
              className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] text-white transition-colors hover:text-white"
            >
              <History size={15} />
            </button>
            <button
              type="button"
              onClick={() => void startNewSession()}
              disabled={sending}
              aria-label="New session"
              title="New session"
              className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] text-white transition-colors hover:text-white disabled:opacity-40"
            >
              <Plus size={15} />
            </button>
          </>
        )}
        <button
          type="button"
          onClick={view === 'sessions' ? backToChat : () => api.close()}
          aria-label={view === 'sessions' ? 'Close session history' : 'Close agent sessions'}
          className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] text-white transition-colors hover:text-white"
        >
          <X size={16} />
        </button>
      </div>
    </div>
  )

  const slashMenuNode =
    slashMenu.length > 0 ? (
      <div className="mb-2 flex max-h-52 flex-col overflow-y-auto rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-1.5">
        {slashMenu.map((chip) => (
          <button
            key={chip.label}
            type="button"
            onClick={() => setInput(chip.command)}
            className="flex items-baseline gap-2 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-2.5 py-1.5 text-left transition-colors hover:border-[var(--ob-border-strong)] hover:bg-[var(--ob-surface-alt)]"
          >
            <span className="shrink-0 font-mono text-[11px] font-bold text-white">
              {chip.label}
            </span>
            <span className="truncate text-[11px] text-white">{chip.description}</span>
          </button>
        ))}
      </div>
    ) : null

  const sessionsView = (
    <>
      <div className="flex shrink-0 items-center gap-1.5 px-4 pb-2 pt-3">
        {tabs.map((tab) => {
          const isActive = effectiveScope === tab
          const label = tab === 'workspace' ? 'Workspace' : tab === 'personal' ? 'Personal' : 'All'
          const Icon = tab === 'workspace' ? FolderKanban : tab === 'personal' ? User : Sparkles
          return (
            <button
              key={tab}
              type="button"
              onClick={() => switchScope(tab)}
              aria-pressed={isActive}
              className={`flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-[11px] font-extrabold transition-colors ${
                isActive
                  ? 'border-[#6366F1] bg-[#6366F1] text-white'
                  : 'border-[var(--ob-border)] bg-[var(--ob-canvas)] text-white hover:border-[var(--ob-border-strong)]'
              }`}
            >
              <Icon size={12} />
              {label}
            </button>
          )
        })}
        <button
          type="button"
          onClick={() => void startNewSession()}
          className="ml-auto flex shrink-0 items-center gap-1.5 rounded-xl bg-[#6366F1] px-3 py-1.5 text-[11px] font-extrabold text-white transition-colors hover:bg-[#5254E8]"
        >
          <Plus size={13} strokeWidth={2.5} />
          New
        </button>
      </div>

      <div className="shrink-0 px-4 pb-2">
        <p className="font-mono text-[10px] leading-relaxed text-white">
          {effectiveScope === 'workspace'
            ? 'Sessions here travel with this workspace. Switch workspaces and they stay put.'
            : effectiveScope === 'personal'
              ? 'Personal sessions follow you everywhere. Workspace sessions live under their workspace.'
              : 'Everything you own in one list, so a session never looks lost after a workspace switch.'}
        </p>
      </div>

      <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto px-4 pb-4">
        {loadingSessions && visibleSessions.length === 0 ? (
          <div className="p-6 text-center text-xs font-semibold text-white">
            Loading sessions…
          </div>
        ) : visibleSessions.length === 0 ? (
          <div className="mt-6 flex flex-col items-center gap-3 rounded-3xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] p-6 text-center">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-[#6366F1]/25 bg-[#6366F1]/12">
              <MessageSquare size={18} className="text-white" />
            </div>
            <div className="space-y-1">
              <p className="font-display text-sm font-bold text-white">No sessions here yet</p>
              <p className="mx-auto max-w-[280px] text-[11px] leading-relaxed text-white">
                {effectiveScope === 'workspace'
                  ? 'Start a session for this workspace. Anything you write is available to your external agents too.'
                  : effectiveScope === 'personal'
                    ? 'Start a personal session. It stays with you in every workspace.'
                    : 'Nothing yet. Create a session and it will show up here.'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => void startNewSession()}
              className="mt-1 inline-flex items-center gap-1.5 rounded-xl bg-[#6366F1] px-3.5 py-2 text-xs font-extrabold text-white hover:bg-[#5254E8]"
            >
              <Plus size={14} strokeWidth={2.5} />
              New session
            </button>
          </div>
        ) : (
          visibleSessions.map(renderSessionRow)
        )}
      </div>

      <div className="shrink-0 border-t border-[var(--ob-border)] bg-[var(--ob-canvas)] p-4">
        {slashMenuNode}
        <div className="flex items-center gap-2">
          <input
            value={input}
            onChange={(event) => setInput(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.shiftKey) {
                event.preventDefault()
                void handleSend()
              }
            }}
            placeholder="Start a new session — ask Sidekick or type / for commands…"
            className="min-w-0 flex-1 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-4 py-3 text-sm text-white placeholder:text-[var(--ob-text-strong)] focus:border-[#6366F1] focus:outline-none"
          />
          <button
            type="button"
            onClick={() => void handleSend()}
            disabled={sending || !input.trim()}
            aria-label="Start session"
            className="flex shrink-0 cursor-pointer items-center justify-center rounded-xl bg-[#6366F1] px-4 py-3 font-bold text-white transition-all hover:bg-[#5254E8] disabled:opacity-40"
          >
            <Send size={16} />
          </button>
        </div>
      </div>
    </>
  )

  const chatView = (
    <>
      {allMessages.length === 0 ? (
        <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-4 overflow-y-auto px-5 py-6">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-[#6366F1]/25 bg-[#6366F1]/12">
            <Sparkles size={20} className="text-white" />
          </div>
          <div className="max-w-[320px] space-y-1.5 text-center">
            <p className="font-display text-sm font-bold text-white">What should Sidekick do?</p>
            <p className="text-[11px] leading-relaxed text-white">
              Sidekick can create, update, list, search, and run anything in your workspace.
              Ask in plain English or try one of these.
            </p>
          </div>
          <div className="flex flex-wrap justify-center gap-1.5">
            {QUICK_ACTION_PILLS.map((pill) => (
              <button
                key={pill.label}
                type="button"
                onClick={() => void handleSend(pill.prompt)}
                disabled={sending}
                className="whitespace-nowrap rounded-full border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-2.5 py-1.5 text-[11px] font-medium text-white transition-all hover:border-[#6366F1]/40 disabled:opacity-50"
              >
                {pill.label}
              </button>
            ))}
          </div>
        </div>
      ) : (
        <div
          ref={listRef}
          className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 py-4"
        >
          {allMessages.map((message) => {
            const isUser = message.role === 'user'
            const isSystem = message.role === 'system' || message.role === 'tool'
            const meta = sourceMeta(message.source)
            if (isSystem) {
              return (
                <div key={message.id} className="max-w-[88%] self-center text-center">
                  <p className="whitespace-pre-wrap font-mono text-[10px] leading-relaxed text-white">
                    {message.content}
                  </p>
                </div>
              )
            }
            return (
              <div
                key={message.id}
                className={`flex max-w-[88%] flex-col gap-1 ${
                  isUser ? 'items-end self-end' : 'items-start self-start'
                }`}
              >
                {!isUser && meta && (
                  <span
                    className="rounded px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase tracking-wider"
                    style={{
                      color: 'var(--ob-text-strong)',
                      backgroundColor: `color-mix(in srgb, ${meta.color} 10%, transparent)`,
                    }}
                  >
                    {meta.label}
                    {message.author ? ` · ${message.author}` : ''}
                  </span>
                )}
                <div
                  className={`rounded-2xl px-4 py-3 text-[13px] leading-relaxed ${
                    isUser
                      ? 'bg-[#6366F1] font-medium text-white shadow-sm'
                      : 'border border-[var(--ob-border)] bg-[var(--ob-canvas)] text-white shadow-sm'
                  }`}
                >
                  {!isUser && message.toolCalls && message.toolCalls.length > 0 && (
                    <div className="mb-2">
                      <ToolCallList calls={message.toolCalls} variant="dark" compact />
                    </div>
                  )}
                  <MarkdownContent content={message.content} className="break-words" />
                </div>
                <div
                  className={`flex items-center gap-1.5 px-1 font-mono text-[10px] text-white ${
                    isUser ? 'justify-end' : ''
                  }`}
                >
                  {message.pendingSend && <span>Waiting to sync…</span>}
                  {message.createdAt && <span>{formatRelativeTime(message.createdAt)}</span>}
                </div>
              </div>
            )
          })}
          {sending && (
            <div className="flex animate-pulse items-center gap-2 self-start rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-4 py-3 text-xs text-white">
              <Sparkles size={14} className="animate-spin text-white" />
              <span>Sidekick is running tools…</span>
            </div>
          )}
        </div>
      )}

      <div className="flex shrink-0 items-center gap-1.5 overflow-x-auto border-t border-[var(--ob-border)] bg-[var(--ob-canvas)] px-4 py-1.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        <span className="mr-1 font-mono text-[10px] uppercase tracking-wider text-white">
          Commands:
        </span>
        {WORKSPACE_SLASH_COMMANDS.map((chip) => (
          <button
            key={chip.label}
            type="button"
            onClick={() => setInput(chip.command)}
            className="whitespace-nowrap rounded-md border border-[var(--ob-border)] bg-[var(--ob-surface)] px-2 py-0.5 font-mono text-[10px] text-white transition-colors hover:border-[var(--ob-border-strong)]"
            title={chip.description}
          >
            {chip.label}
          </button>
        ))}
      </div>

      <div className="shrink-0 border-t border-[var(--ob-border)] bg-[var(--ob-canvas)] p-4">
        {slashMenuNode}
        <div className="flex items-center gap-2">
          <input
            value={input}
            onChange={(event) => setInput(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.shiftKey) {
                event.preventDefault()
                void handleSend()
              }
            }}
            placeholder="Ask Sidekick to do anything, or type / for commands…"
            className="min-w-0 flex-1 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-4 py-3 text-sm text-white placeholder:text-[var(--ob-text-strong)] focus:border-[#6366F1] focus:outline-none"
          />
          <button
            type="button"
            onClick={() => void handleSend()}
            disabled={sending || !input.trim()}
            aria-label="Send message"
            className="flex shrink-0 cursor-pointer items-center justify-center rounded-xl bg-[#6366F1] px-4 py-3 font-bold text-white transition-all hover:bg-[#5254E8] disabled:opacity-40"
          >
            <Send size={16} />
          </button>
        </div>
        <p className="mt-1.5 text-center font-mono text-[10px] text-white">
          Every action runs as a tool under your account and is recorded in your audit log.
        </p>
      </div>
    </>
  )

  return (
    <div className="flex h-full min-h-0 w-full flex-col overflow-hidden bg-[var(--ob-surface)] text-white">
      {header}
      {error && (
        <div className="mx-4 mt-2 rounded-xl border border-red-500/40 bg-[var(--ob-canvas)] px-3 py-2 text-[11px] font-semibold text-white">
          {error}
        </div>
      )}
      {view === 'sessions' ? sessionsView : chatView}
    </div>
  )
}
