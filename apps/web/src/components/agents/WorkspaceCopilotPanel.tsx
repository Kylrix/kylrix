import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from '@tanstack/react-router'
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
  Trash2,
  User,
  WifiOff,
  X,
} from 'lucide-react'
import type { SidebarLayerApi } from '../sidebar/NativeSidebar'
import { useSidebarPanel } from '../sidebar/NativeSidebar'
import { useWorkspace } from '../workspace/WorkspaceProvider'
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
import {
  createAgentSession,
  deleteAgentSession,
  listAgentMessages,
  listAgentSessions,
  postAgentMessage,
  updateAgentSession,
} from '../../server/agents'
import type { AgentMessage, AgentSession } from '../../server/agents'
import { MarkdownContent } from '../markdown/MarkdownContent'

type Scope = 'workspace' | 'personal' | 'all'
type SessionRow = LocalAgentSession
type DisplayMessage = AgentMessage & { localOnly?: boolean; pendingSend?: boolean }

const QUICK_ACTION_PILLS = [
  { label: 'Draft meeting summary', prompt: 'Create idea: Workspace Meeting Summary' },
  { label: 'List overdue goals', prompt: '/search overdue' },
  { label: 'Export workspace envs', prompt: 'Export workspace envs' },
  { label: 'Provision agent key', prompt: 'Provision agent key' },
]

const WORKSPACE_SLASH_COMMANDS = [
  { label: '/idea', command: '/idea ', description: 'Create an idea immediately in this workspace' },
  { label: '/goal', command: '/goal ', description: 'Create an actionable goal in this workspace' },
  { label: '/search', command: '/search ', description: 'Search ideas, goals, and items locally' },
  { label: '/vault', command: '/vault ', description: 'Find credentials or open vault' },
]

const SOURCE_META: Partial<Record<string, { label: string; color: string }>> = {
  'claude-code': { label: 'Claude Code', color: 'var(--ob-tone-coral)' },
  codex: { label: 'Codex', color: 'var(--ob-tone-openai)' },
  cursor: { label: 'Cursor', color: 'var(--ob-tone-cursor)' },
  'kylrix-web': { label: 'Kylrix', color: 'var(--ob-tone-indigo)' },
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

function messageSignature(rows: Array<{ id: string; content: string }>) {
  return rows.map((row) => `${row.id}:${row.content.length}`).join('|')
}

export function WorkspaceCopilotPanel({
  open,
  onClose,
  signedIn,
}: {
  open: boolean
  onClose: () => void
  signedIn: boolean
}) {
  useSidebarPanel(open, {
    key: 'agent',
    width: 520,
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
        onClose={onClose}
        signedIn={signedIn}
      />
    ),
  })
  return null
}

function WorkspaceCopilotPanelContent({
  api,
  open,
  onClose,
  signedIn,
}: {
  api: SidebarLayerApi
  open: boolean
  onClose: () => void
  signedIn: boolean
}) {
  const router = useRouter()
  const { active } = useWorkspace()
  const workspaceId = active?.id ?? null
  const workspaceTitle = active?.name ?? 'Personal'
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
  const [isOfflineMode, setIsOfflineMode] = useState(false)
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

  useEffect(() => {
    const updateOnlineStatus = () => setIsOfflineMode(!navigator.onLine)
    updateOnlineStatus()
    window.addEventListener('online', updateOnlineStatus)
    window.addEventListener('offline', updateOnlineStatus)
    return () => {
      window.removeEventListener('online', updateOnlineStatus)
      window.removeEventListener('offline', updateOnlineStatus)
    }
  }, [])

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
      .map((row) => localById.get(row.id) ?? row)
    const seen = new Set(merged.map((row) => row.id))
    for (const row of local) {
      if (seen.has(row.id) || row.pendingDelete) continue
      merged.push(row)
    }
    return sortSessions(merged)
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
      if (signedIn && !session.localOnly) {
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
  }, [open, workspaceId, signedIn, fetchSessions, openSession])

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
    await saveLocalAgentMessage(message).catch(() => {})
    pendingSigRef.current = ''
    setPendingMessages((prev) => (prev.some((row) => row.id === message.id) ? prev : [...prev, message]))
    rememberThreadMeta(sessionId, [...messages, ...pendingMessages, message])
  }

  const persistLocalPatch = async (
    session: SessionRow,
    patch: Partial<Pick<AgentSession, 'title' | 'isPinned' | 'isPublic'>>,
  ) => {
    if (session.pendingAction === 'create') {
      await saveLocalAgentSession({
        ...session,
        ...patch,
        updatedAt: new Date().toISOString(),
      }).catch(() => {})
      return
    }
    await saveLocalAgentSession(buildPendingAgentUpdate(session, patch)).catch(() => {})
  }

  const startNewSession = async () => {
    if (sending) return
    setError(null)
    const targetWorkspaceId = effectiveScope === 'personal' ? null : workspaceId
    const title = 'New session'
    const now = new Date().toISOString()
    let row: SessionRow | null = null
    const online = typeof navigator !== 'undefined' ? navigator.onLine : true
    if (signedIn && online) {
      try {
        const created = await createAgentSession({
          data: { title, workspaceId: targetWorkspaceId },
        })
        row = {
          id: created.id,
          title,
          harness: 'kylrix',
          status: 'active',
          isPinned: false,
          isPublic: false,
          workspaceId: targetWorkspaceId,
          createdAt: now,
          updatedAt: now,
        }
        void router.invalidate()
      } catch {
        row = null
      }
    }
    if (!row) {
      const localSession = buildLocalAgentSession({ title, workspaceId: targetWorkspaceId })
      await saveLocalAgentSession(localSession).catch(() => {})
      row = localSession
    }
    const next = row
    setSessions((prev) => sortSessions([next, ...prev.filter((item) => item.id !== next.id)]))
    setActiveSessionId(next.id)
    setActiveSessionTitle(next.title || 'Agent session')
    setView('chat')
    setMessages([])
    setPendingMessages([])
    setOptimistic(null)
    setRenamingId(null)
    messageSigRef.current = ''
    pendingSigRef.current = ''
  }

  const handleSend = async (overridePrompt?: string) => {
    const text = (overridePrompt ?? input).trim()
    if (!text || sendingRef.current) return
    if (!signedIn) {
      setError('Sign in to send a message to your workspace agent.')
      return
    }
    setSending(true)
    sendingRef.current = true
    setError(null)
    setInput('')
    const targetWorkspaceId = effectiveScope === 'personal' ? null : workspaceId
    const optimisticMessage: DisplayMessage = {
      id: `optimistic_${crypto.randomUUID()}`,
      role: 'user',
      content: text,
      source: 'kylrix-web',
      author: null,
      createdAt: new Date().toISOString(),
    }
    setOptimistic(optimisticMessage)
    const online = typeof navigator !== 'undefined' ? navigator.onLine : true
    let session: SessionRow | null = activeSession
    let createdNow = false

    try {
      if (!online) {
        if (!session) {
          const localSession = buildLocalAgentSession({
            title: text.slice(0, 60),
            workspaceId: targetWorkspaceId,
          })
          await saveLocalAgentSession(localSession).catch(() => {})
          session = localSession
          setSessions((prev) =>
            sortSessions([localSession, ...prev.filter((item) => item.id !== localSession.id)]),
          )
          setActiveSessionId(localSession.id)
          setActiveSessionTitle(localSession.title || 'Agent session')
          setView('chat')
          setMessages([])
          setPendingMessages([])
          messageSigRef.current = ''
          pendingSigRef.current = ''
        }
        await queueLocalMessage(session.id, text)
        return
      }

      if (!session) {
        try {
          const title = text.slice(0, 60)
          const created = await createAgentSession({
            data: { title, workspaceId: targetWorkspaceId },
          })
          const now = new Date().toISOString()
          const row: SessionRow = {
            id: created.id,
            title,
            harness: 'kylrix',
            status: 'active',
            isPinned: false,
            isPublic: false,
            workspaceId: targetWorkspaceId,
            createdAt: now,
            updatedAt: now,
          }
          session = row
          createdNow = true
          setSessions((prev) => sortSessions([row, ...prev.filter((item) => item.id !== row.id)]))
          setActiveSessionId(row.id)
          setActiveSessionTitle(row.title || 'Agent session')
          setView('chat')
          setMessages([])
          setPendingMessages([])
          messageSigRef.current = ''
          pendingSigRef.current = ''
        } catch {
          const localSession = buildLocalAgentSession({
            title: text.slice(0, 60),
            workspaceId: targetWorkspaceId,
          })
          await saveLocalAgentSession(localSession).catch(() => {})
          session = localSession
          setSessions((prev) =>
            sortSessions([localSession, ...prev.filter((item) => item.id !== localSession.id)]),
          )
          setActiveSessionId(localSession.id)
          setActiveSessionTitle(localSession.title || 'Agent session')
          setView('chat')
          setMessages([])
          setPendingMessages([])
          messageSigRef.current = ''
          pendingSigRef.current = ''
          await queueLocalMessage(localSession.id, text)
          return
        }
      } else if (session.localOnly) {
        try {
          await createAgentSession({
            data: {
              id: session.id,
              title: session.title || text.slice(0, 60),
              workspaceId: session.workspaceId ?? null,
            },
          })
          await deleteLocalAgentSession(session.id).catch(() => {})
          const upgraded: SessionRow = {
            ...session,
            localOnly: false,
            pendingAction: undefined,
          }
          session = upgraded
          setSessions((prev) =>
            prev.map((item) => (item.id === upgraded.id ? upgraded : item)),
          )
        } catch {
          await queueLocalMessage(session.id, text)
          return
        }
      }

      const activeRow = session
      if (!activeRow.title || activeRow.title === 'New session') {
        const title = text.slice(0, 60)
        const renamed: SessionRow = { ...activeRow, title }
        session = renamed
        setSessions((prev) => prev.map((item) => (item.id === renamed.id ? renamed : item)))
        if (createdNow || activeSessionId === renamed.id) setActiveSessionTitle(title)
        void updateAgentSession({ data: { id: renamed.id, title } }).catch(() => {})
      }

      await postAgentMessage({ data: { sessionId: activeRow.id, content: text } })
      await refreshMessages(session)
      const rows = await fetchSessions()
      if (rows.length) {
        sessionSigRef.current = sessionSignature(rows)
        setSessions(rows)
      }
      void router.invalidate()
    } catch {
      if (session) {
        await queueLocalMessage(session.id, text)
      } else {
        setError('Could not send your message. Try again when you are online.')
      }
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
    const online = typeof navigator !== 'undefined' ? navigator.onLine : true
    try {
      if (!session.localOnly && signedIn && online) {
        await updateAgentSession({ data: { id: session.id, isPinned: nextPinned } })
        void router.invalidate()
      } else {
        await persistLocalPatch(session, { isPinned: nextPinned })
      }
    } catch {
      await persistLocalPatch(session, { isPinned: nextPinned })
    }
  }

  const renameSession = async (id: string, value: string) => {
    const title = value.trim().slice(0, 120)
    if (!title) {
      setRenamingId(null)
      return
    }
    const session = sessions.find((row) => row.id === id)
    setRenamingId(null)
    if (!session) return
    setSessions((prev) => prev.map((row) => (row.id === id ? { ...row, title } : row)))
    if (activeSessionId === id) setActiveSessionTitle(title)
    const online = typeof navigator !== 'undefined' ? navigator.onLine : true
    try {
      if (!session.localOnly && signedIn && online) {
        await updateAgentSession({ data: { id, title } })
        void router.invalidate()
      } else {
        await persistLocalPatch(session, { title })
      }
    } catch {
      await persistLocalPatch(session, { title })
    }
  }

  const removeSession = async (session: SessionRow) => {
    if (
      typeof window !== 'undefined' &&
      !window.confirm(
        `Delete "${session.title || 'Untitled session'}"? Its messages go with it.`,
      )
    ) {
      return
    }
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
    const online = typeof navigator !== 'undefined' ? navigator.onLine : true
    try {
      if (session.localOnly && session.pendingAction === 'create') {
        await deleteLocalAgentSession(session.id).catch(() => {})
      } else if (signedIn && online && !session.localOnly) {
        await deleteAgentSession({ data: { id: session.id } })
        await deleteLocalAgentSession(session.id).catch(() => {})
        void router.invalidate()
      } else {
        await saveLocalAgentSession(buildPendingAgentDelete(session)).catch(() => {})
      }
    } catch {
      await saveLocalAgentSession(buildPendingAgentDelete(session)).catch(() => {})
    }
  }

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
      <div className="flex h-full min-h-0 w-full flex-col overflow-hidden bg-[#0A0908] text-white">
        <div className="flex shrink-0 items-center justify-between border-b border-white/[0.08] px-5 py-4">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#6366F1]/30 bg-[#6366F1]/15">
              <Bot size={18} className="text-[#6366F1]" />
            </div>
            <div className="min-w-0">
              <p className="truncate text-sm font-extrabold tracking-tight text-white [font-family:var(--font-display)]">
                Agent session
              </p>
              <p className="mt-0.5 truncate font-mono text-[10px] text-white/40">
                Shared memory — Claude Code, Codex and MCP agents can read and reply
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => api.close()}
            aria-label="Close agent sessions"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-white/5 text-white/60 transition-colors hover:bg-white/10 hover:text-white"
          >
            <X size={16} />
          </button>
        </div>
        <div className="flex flex-1 items-center justify-center p-6 text-center text-xs font-semibold text-white/45">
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
        className="group flex w-full cursor-pointer items-start gap-3 rounded-2xl border border-white/[0.07] bg-[#121110] px-3.5 py-3 text-left transition-colors hover:border-white/20 hover:bg-[#181511]"
      >
        <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-[#6366F1]/25 bg-[#6366F1]/12">
          <MessageSquare size={14} className="text-[#818CF8]" />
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
                className="min-w-0 flex-1 rounded-lg border border-[#6366F1]/50 bg-[#0A0908] px-2 py-1 text-xs text-white focus:outline-none"
              />
              <button
                type="button"
                aria-label="Save name"
                onClick={() => void renameSession(session.id, renameValue)}
                className="flex h-6 w-6 items-center justify-center rounded-md bg-[#6366F1]/20 text-[#C7D2FE]"
              >
                <Check size={12} />
              </button>
            </div>
          ) : (
            <div className="flex min-w-0 items-center gap-1.5">
              {pinned && <Pin size={11} className="shrink-0 text-[#F472B6]" />}
              <span className="truncate text-[13px] font-bold text-white">
                {session.title || 'Untitled session'}
              </span>
              {meta && (
                <span
                  className="ml-auto shrink-0 rounded px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase tracking-wide"
                  style={{
                    color: meta.color,
                    backgroundColor: `color-mix(in srgb, ${meta.color} 10%, transparent)`,
                  }}
                >
                  {meta.label}
                </span>
              )}
            </div>
          )}
          <p className="mt-0.5 truncate text-[11px] text-white/45">{preview}</p>
          <div className="mt-1 flex items-center gap-2 font-mono text-[10px] text-white/30">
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
            className="flex h-7 w-7 items-center justify-center rounded-lg text-white/40 hover:bg-white/10 hover:text-[#F472B6]"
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
            className="flex h-7 w-7 items-center justify-center rounded-lg text-white/40 hover:bg-white/10 hover:text-white"
          >
            <Pencil size={13} />
          </button>
          <button
            type="button"
            aria-label="Delete session"
            onClick={(event) => {
              event.stopPropagation()
              void removeSession(session)
            }}
            className="flex h-7 w-7 items-center justify-center rounded-lg text-white/40 hover:bg-red-500/15 hover:text-red-300"
          >
            <Trash2 size={13} />
          </button>
        </div>
      </div>
    )
  }

  const header = (
    <div className="flex shrink-0 items-center justify-between border-b border-white/[0.08] bg-[#0A0908] px-5 py-4">
      <div className="flex min-w-0 items-center gap-3">
        {view === 'chat' ? (
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#6366F1]/30 bg-[#6366F1]/15">
            <Bot size={18} className="text-[#6366F1]" />
          </div>
        ) : (
          <button
            type="button"
            onClick={backToChat}
            aria-label="Back to the conversation"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-white/5 text-white/70 hover:bg-white/10 hover:text-white"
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
            {view === 'sessions' && <span className="font-mono text-[10px] text-white/40">•</span>}
            {view === 'sessions' && (
              <span className="max-w-[140px] truncate text-xs font-semibold text-white/70">
                {workspaceTitle}
              </span>
            )}
          </div>
          <p className="mt-0.5 truncate font-mono text-[10px] text-white/40">
            {view === 'chat'
              ? 'Shared memory — Claude Code, Codex and MCP agents can read and reply'
              : 'Every conversation in this context, most recent first'}
          </p>
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-1.5">
        {isOfflineMode && (
          <div className="flex items-center gap-1 rounded-lg border border-amber-500/30 bg-amber-500/15 px-2 py-1 text-[11px] font-bold text-amber-300">
            <WifiOff size={12} />
            <span className="hidden sm:inline">Offline</span>
          </div>
        )}
        {view === 'chat' && (
          <>
            <button
              type="button"
              onClick={openHistory}
              aria-label="Session history"
              title="Session history"
              className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-xl bg-white/5 text-white/60 transition-colors hover:bg-white/10 hover:text-white"
            >
              <History size={15} />
            </button>
            <button
              type="button"
              onClick={() => void startNewSession()}
              disabled={sending}
              aria-label="New session"
              title="New session"
              className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-xl bg-white/5 text-white/60 transition-colors hover:bg-white/10 hover:text-white disabled:opacity-40"
            >
              <Plus size={15} />
            </button>
          </>
        )}
        <button
          type="button"
          onClick={view === 'sessions' ? backToChat : () => api.close()}
          aria-label={view === 'sessions' ? 'Close session history' : 'Close agent sessions'}
          className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-xl bg-white/5 text-white/60 transition-colors hover:bg-white/10 hover:text-white"
        >
          <X size={16} />
        </button>
      </div>
    </div>
  )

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
                  ? 'border-[#6366F1]/50 bg-[#6366F1]/20 text-white'
                  : 'border-white/10 bg-white/[0.03] text-white/55 hover:border-white/25 hover:text-white'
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
        <p className="font-mono text-[10px] leading-relaxed text-white/35">
          {effectiveScope === 'workspace'
            ? 'Sessions here travel with this workspace. Switch workspaces and they stay put.'
            : effectiveScope === 'personal'
              ? 'Personal sessions follow you everywhere. Workspace sessions live under their workspace.'
              : 'Everything you own in one list, so a session never looks lost after a workspace switch.'}
        </p>
      </div>

      <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto px-4 pb-4">
        {loadingSessions && visibleSessions.length === 0 ? (
          <div className="p-6 text-center text-xs font-semibold text-white/40">
            Loading sessions…
          </div>
        ) : visibleSessions.length === 0 ? (
          <div className="mt-6 flex flex-col items-center gap-3 rounded-3xl border border-white/[0.07] bg-[#121110] p-6 text-center">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-[#6366F1]/25 bg-[#6366F1]/12">
              <MessageSquare size={18} className="text-[#818CF8]" />
            </div>
            <div className="space-y-1">
              <p className="text-sm font-bold text-white">No sessions here yet</p>
              <p className="mx-auto max-w-[280px] text-[11px] leading-relaxed text-white/45">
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

      <div className="shrink-0 border-t border-white/[0.08] bg-[#0A0908] p-4">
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
            placeholder="Start a new session — write the first prompt…"
            className="min-w-0 flex-1 rounded-xl border border-white/[0.08] bg-[#161412] px-4 py-3 text-sm text-white placeholder:text-white/30 focus:border-[#6366F1] focus:outline-none"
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
            <Sparkles size={20} className="text-[#818CF8]" />
          </div>
          <div className="max-w-[300px] space-y-1.5 text-center">
            <p className="text-sm font-bold text-white">This session is empty</p>
            <p className="text-[11px] leading-relaxed text-white/45">
              Write what you want here — from your phone, desktop, or through Claude Code and Codex.
              They read this thread and can reply right inside it.
            </p>
          </div>
          <div className="flex flex-wrap justify-center gap-1.5">
            {QUICK_ACTION_PILLS.map((pill) => (
              <button
                key={pill.label}
                type="button"
                onClick={() => void handleSend(pill.prompt)}
                disabled={sending}
                className="whitespace-nowrap rounded-full border border-white/[0.08] bg-white/[0.04] px-2.5 py-1.5 text-[11px] font-medium text-white/80 transition-all hover:border-[#6366F1]/30 hover:bg-[#6366F1]/15 hover:text-white disabled:opacity-50"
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
                  <p className="whitespace-pre-wrap font-mono text-[10px] leading-relaxed text-white/30">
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
                      color: meta.color,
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
                      : 'border border-white/[0.08] bg-[#161412] text-white/90 shadow-sm'
                  }`}
                >
                  <MarkdownContent content={message.content} className="break-words" />
                </div>
                <div
                  className={`flex items-center gap-1.5 px-1 font-mono text-[10px] text-white/30 ${
                    isUser ? 'justify-end' : ''
                  }`}
                >
                  {message.createdAt && <span>{formatRelativeTime(message.createdAt)}</span>}
                </div>
              </div>
            )
          })}
          {sending && (
            <div className="flex animate-pulse items-center gap-2 self-start rounded-2xl border border-white/[0.08] bg-[#161412] px-4 py-3 text-xs text-white/60">
              <Sparkles size={14} className="animate-spin text-[#6366F1]" />
              <span>Kylrix is thinking…</span>
            </div>
          )}
        </div>
      )}

      <div className="flex shrink-0 items-center gap-1.5 overflow-x-auto border-t border-white/[0.05] bg-[#121110] px-4 py-1.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        <span className="mr-1 font-mono text-[10px] uppercase tracking-wider text-white/40">
          Commands:
        </span>
        {WORKSPACE_SLASH_COMMANDS.map((chip) => (
          <button
            key={chip.label}
            type="button"
            onClick={() => setInput(chip.command)}
            className="whitespace-nowrap rounded-md border border-white/[0.06] bg-white/[0.03] px-2 py-0.5 font-mono text-[10px] text-white/60 transition-colors hover:bg-white/[0.08] hover:text-white"
            title={chip.description}
          >
            {chip.label}
          </button>
        ))}
      </div>

      <div className="shrink-0 border-t border-white/[0.08] bg-[#0A0908] p-4">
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
            placeholder="Message this session…"
            className="min-w-0 flex-1 rounded-xl border border-white/[0.08] bg-[#161412] px-4 py-3 text-sm text-white placeholder:text-white/30 focus:border-[#6366F1] focus:outline-none"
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
        <p className="mt-1.5 text-center font-mono text-[10px] text-white/25">
          Session memory syncs across your devices and agents. External tool transcripts are not
          uploaded.
        </p>
      </div>
    </>
  )

  return (
    <div className="flex h-full min-h-0 w-full flex-col overflow-hidden bg-[#0A0908] text-white">
      {header}
      {error && (
        <div className="mx-4 mt-2 rounded-xl border border-red-500/40 bg-red-950/50 px-3 py-2 text-[11px] font-semibold text-red-200">
          {error}
        </div>
      )}
      {view === 'sessions' ? sessionsView : chatView}
    </div>
  )
}
