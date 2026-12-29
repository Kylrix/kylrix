import { useEffect, useMemo, useRef, useState } from 'react'
import { Check, Copy, History, Loader2, Send, Sparkles } from 'lucide-react'
import type { SidebarLayerApi } from './NativeSidebar'
import { SidebarCard, SidebarFrame, SidebarGhostButton } from './SidebarChrome'
import type { ObjectKind } from './object-sidebar-context'
import { OBJECT_KIND_LABELS } from './ObjectCrudSidebar'
import { MarkdownContent } from '../markdown/MarkdownContent'
import { ToolCallList } from '../agents/ToolCallCard'
import { loadObjectCrudChatRpc, ensureObjectAgentSessionRpc } from '../../server/object-agent-sessions'
import { runAgentTurn } from '../../server/agents'
import { formatRelativeTime } from '../../lib/format'
import { matchesAgentRealtimeEvent } from '../../lib/agent-session-realtime'
import {
  crudChatCacheKind,
  formatSessionMessagesForCopy,
  mergeCrudChatMessages,
  readLocalCrudChat,
  readLocalCrudChatSync,
  subscribeLocalCrudChat,
  writeLocalCrudChat,
} from '../../lib/local-first/crud-chat'
import type { CrudChatMessage } from '../../lib/local-first/crud-chat'
import type { SessionHistoryMessage } from '../../lib/agent-session-history'

type SessionKind = 'crud' | 'sidekick'

const SOURCE_META: Partial<Record<string, { label: string; color: string }>> = {
  'kylrix-sidekick': { label: 'Sidekick', color: 'var(--ob-tone-indigo)' },
  'kylrix-web': { label: 'Kylrix', color: 'var(--ob-tone-indigo)' },
  'kylrix-web-offline': { label: 'Offline', color: 'var(--ob-tone-amber)' },
  'kylrix-agent': { label: 'Agent', color: 'var(--ob-tone-indigo)' },
  'kylrix-idea-ai': { label: 'Idea AI', color: 'var(--ob-tone-pink)' },
  'kylrix-form-ai': { label: 'Form AI', color: 'var(--ob-tone-indigo)' },
  'kylrix-flow-ai': { label: 'Flow AI', color: 'var(--ob-tone-sky)' },
  'kylrix-goal-ai': { label: 'Goal AI', color: 'var(--ob-tone-amber)' },
  'kylrix-event-ai': { label: 'Event AI', color: 'var(--ob-tone-emerald)' },
  'kylrix-feed-ai': { label: 'Feed AI', color: 'var(--ob-tone-indigo)' },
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

async function writeClipboard(text: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text)
    return
  } catch {
    /* fall through to legacy copy */
  }
  const area = document.createElement('textarea')
  area.value = text
  area.setAttribute('readonly', '')
  area.style.position = 'fixed'
  area.style.top = '-9999px'
  document.body.appendChild(area)
  area.select()
  area.setSelectionRange(0, text.length)
  try {
    if (!document.execCommand('copy')) throw new Error('Clipboard unavailable')
  } finally {
    area.remove()
  }
}

export function formatCrudChatForCopy(
  messages: Array<{ role: string; content: string }>,
  limit = 19_999,
): string {
  return formatSessionMessagesForCopy(messages, limit)
}

export function ObjectCrudLogsSidebar({
  api,
  kind,
  id,
  title,
  workspaceId,
  initialTab = 'crud',
}: {
  api: SidebarLayerApi
  kind: ObjectKind
  id: string
  title?: string | null
  workspaceId?: string | null
  initialTab?: SessionKind
}) {
  const [activeKind, setActiveKind] = useState<SessionKind>(initialTab)
  const initial = readLocalCrudChatSync(crudChatCacheKind(kind, initialTab), id)
  const [messages, setMessages] = useState<CrudChatMessage[]>(initial?.messages ?? [])
  const [sessionTitle, setSessionTitle] = useState(initial?.title || title?.trim() || '')
  const [sessionId, setSessionId] = useState<string | null>(null)
  const [syncing, setSyncing] = useState(true)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [optimistic, setOptimistic] = useState<SessionHistoryMessage | null>(null)
  const [input, setInput] = useState('')
  const [copied, setCopied] = useState(false)
  const [copyError, setCopyError] = useState<string | null>(null)
  const [refreshTick, setRefreshTick] = useState(0)
  const copyTimerRef = useRef<number | null>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const sendingRef = useRef(false)
  sendingRef.current = sending

  useEffect(() => {
    let cancelled = false
    const isCancelled = () => cancelled
    const cacheKind = crudChatCacheKind(kind, activeKind)
    const cached = readLocalCrudChatSync(cacheKind, id)
    setOptimistic(null)
    setMessages(cached?.messages ?? [])
    setSessionTitle(cached?.title || title?.trim() || '')
    setError(null)
    setSyncing(true)

    const unsubscribe = subscribeLocalCrudChat(cacheKind, id, (record) => {
      if (isCancelled() || !record) return
      setMessages(record.messages)
      if (record.title) setSessionTitle(record.title)
    })

    void (async () => {
      const disk = await readLocalCrudChat(cacheKind, id).catch(() => null)
      if (isCancelled()) return
      if (disk) {
        setMessages((previous) =>
          previous.length === 0 ? disk.messages : mergeCrudChatMessages(disk.messages, previous),
        )
        if (disk.title) setSessionTitle((previous) => previous || disk.title)
      }
      try {
        const result = await loadObjectCrudChatRpc({
          data: {
            targetType: kind,
            targetId: id,
            kind: activeKind,
            workspaceId: workspaceId ?? null,
            objectTitle: title ?? null,
          },
        })
        if (isCancelled()) return
        const latestLocal = readLocalCrudChatSync(cacheKind, id)
        const merged = mergeCrudChatMessages(result.messages, latestLocal?.messages ?? [])
        const nextTitle =
          result.session.title.trim() || latestLocal?.title || title?.trim() || ''
        if (merged.length > 0 || result.session.updatedAt || latestLocal) {
          void writeLocalCrudChat(cacheKind, id, {
            title: nextTitle,
            messages: merged,
            updatedAt: result.session.updatedAt ?? new Date().toISOString(),
          }).catch(() => undefined)
        }
        setMessages(merged)
        setSessionId(result.session.id)
        if (nextTitle) setSessionTitle(nextTitle)
        setError(null)
      } catch (caught) {
        if (isCancelled()) return
        const local = readLocalCrudChatSync(cacheKind, id)
        if (!local || local.messages.length === 0) {
          setError(
            caught instanceof Error ? caught.message : 'Could not load this session history.',
          )
        }
      } finally {
        if (!isCancelled()) setSyncing(false)
      }
    })()

    return () => {
      cancelled = true
      unsubscribe()
    }
  }, [kind, id, activeKind, workspaceId, title, refreshTick])

  useEffect(() => {
    const scheduleRefresh = () => {
      setRefreshTick((tick) => tick + 1)
    }
    const onRemote = (event: Event) => {
      const detail = (event as CustomEvent<unknown>).detail
      if (
        !matchesAgentRealtimeEvent(detail, {
          sessionId,
          targetType: kind,
          targetId: id,
          sessionKind: activeKind,
        })
      ) {
        return
      }
      scheduleRefresh()
    }
    window.addEventListener('kylrix-remote-change', onRemote)
    const timer = window.setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return
      if (sendingRef.current) return
      scheduleRefresh()
    }, 12_000)
    return () => {
      window.removeEventListener('kylrix-remote-change', onRemote)
      window.clearInterval(timer)
    }
  }, [kind, id, activeKind, sessionId])

  useEffect(() => {
    const node = scrollRef.current
    if (!node) return
    node.scrollTop = node.scrollHeight
  }, [messages.length, optimistic?.id, sending])

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current)
    }
  }, [])

  const allMessages: SessionHistoryMessage[] = useMemo(
    () => [
      ...messages.map((message) => ({
        ...message,
        id: message.id ?? `local-${message.role}-${message.content.length}`,
        source: message.source ?? null,
        author: message.author ?? null,
        createdAt: message.createdAt ?? null,
      })),
      ...(optimistic ? [optimistic] : []),
    ],
    [messages, optimistic],
  )
  const copyText = useMemo(() => formatSessionMessagesForCopy(allMessages), [allMessages])

  const copyConversation = async () => {
    if (!copyText) return
    setCopyError(null)
    try {
      await writeClipboard(copyText)
      setCopied(true)
      if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current)
      copyTimerRef.current = window.setTimeout(() => setCopied(false), 2200)
    } catch {
      setCopyError('Could not copy the conversation. Try again.')
    }
  }

  const sendMessage = async () => {
    const content = input.trim()
    if (!content || sendingRef.current) return
    setSending(true)
    sendingRef.current = true
    setError(null)
    setInput('')
    const pending: SessionHistoryMessage = {
      id: `pending-${Date.now()}`,
      role: 'user',
      content,
      source: 'kylrix-web',
      author: null,
      createdAt: new Date().toISOString(),
      localOnly: true,
      pendingSend: true,
    }
    setOptimistic(pending)
    try {
      let targetId = sessionId
      if (!targetId) {
        const info = await ensureObjectAgentSessionRpc({
          data: {
            targetType: kind,
            targetId: id,
            kind: activeKind,
            workspaceId: workspaceId ?? null,
            objectTitle: title ?? null,
          },
        })
        targetId = info.id
        setSessionId(info.id)
        if (info.title) setSessionTitle(info.title)
      }
      await runAgentTurn({ data: { sessionId: targetId, content } })
      setOptimistic(null)
      setRefreshTick((tick) => tick + 1)
    } catch (caught) {
      setOptimistic(null)
      setError(
        caught instanceof Error && caught.message
          ? caught.message
          : 'Sidekick could not finish that request. Try again.',
      )
      setRefreshTick((tick) => tick + 1)
    } finally {
      setSending(false)
      sendingRef.current = false
    }
  }

  const hasMessages = allMessages.length > 0

  return (
    <SidebarFrame
      icon={<History size={15} />}
      accent="#6366F1"
      title="Sessions"
      subtitle={`${OBJECT_KIND_LABELS[kind]} · ${sessionTitle || 'Untitled'}`}
      onClose={() => api.close()}
      headerActions={
        <button
          type="button"
          onClick={() => void copyConversation()}
          disabled={!copyText}
          title="Copy conversation"
          className="flex h-8 items-center gap-1.5 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-2.5 text-[11px] font-bold text-white transition-all hover:border-[var(--ob-border-strong)] disabled:opacity-40"
        >
          {copied ? <Check size={13} /> : <Copy size={13} />}
          {copied ? 'Copied' : 'Copy'}
        </button>
      }
      bodyClassName="p-0"
      footer={
        <>
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-[10px] text-white">
              {allMessages.length} {allMessages.length === 1 ? 'message' : 'messages'}
              {syncing ? ' · Refreshing…' : ''}
            </span>
            <span className="font-mono text-[10px] text-white">
              {activeKind === 'crud' ? 'CRUD session' : 'Sidekick session'} · live
            </span>
          </div>
          <div
            className={`flex items-end gap-2 rounded-2xl border bg-[var(--ob-canvas)] p-2 transition-colors ${
              error
                ? 'border-red-500/40'
                : 'border-[var(--ob-border)] focus-within:border-[#6366F1]/60'
            }`}
          >
            <textarea
              value={input}
              onChange={(event) => setInput(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.shiftKey) {
                  event.preventDefault()
                  void sendMessage()
                }
              }}
              rows={1}
              maxLength={4_000}
              disabled={sending}
              placeholder={
                activeKind === 'crud'
                  ? 'Ask about this object or request a change…'
                  : 'Ask Sidekick about this object…'
              }
              aria-label={activeKind === 'crud' ? 'Message CRUD session' : 'Message Sidekick'}
              className="max-h-28 min-h-[38px] flex-1 resize-none bg-transparent px-1.5 py-2 text-xs leading-5 text-white outline-none placeholder:text-white disabled:opacity-60"
            />
            <button
              type="button"
              onClick={() => void sendMessage()}
              disabled={sending || !input.trim()}
              aria-label="Send message"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#6366F1] bg-[#6366F1] text-white transition-all hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {sending ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
            </button>
          </div>
          {copyError && (
            <p className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-[11px] text-white">
              {copyError}
            </p>
          )}
        </>
      }
    >
      <div className="flex h-full min-h-0 flex-col">
        <div className="flex shrink-0 items-center gap-1.5 border-b border-[var(--ob-border)] bg-[var(--ob-panel)] px-4 py-2">
          <button
            type="button"
            onClick={() => setActiveKind('crud')}
            aria-pressed={activeKind === 'crud'}
            className={`flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-[11px] font-extrabold transition-colors ${
              activeKind === 'crud'
                ? 'border-[var(--ob-primary)] bg-[var(--ob-primary)] text-white'
                : 'border-[var(--ob-border)] bg-[var(--ob-canvas)] text-white hover:border-[var(--ob-border-strong)]'
            }`}
          >
            <Sparkles size={12} />
            CRUD session
          </button>
          <button
            type="button"
            onClick={() => setActiveKind('sidekick')}
            aria-pressed={activeKind === 'sidekick'}
            className={`flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-[11px] font-extrabold transition-colors ${
              activeKind === 'sidekick'
                ? 'border-[var(--ob-primary)] bg-[var(--ob-primary)] text-white'
                : 'border-[var(--ob-border)] bg-[var(--ob-canvas)] text-white hover:border-[var(--ob-border-strong)]'
            }`}
          >
            <History size={12} />
            Sidekick session
          </button>
          <span className="ml-auto font-mono text-[10px] text-white">
            {sending ? 'Running…' : 'Shared object memory'}
          </span>
        </div>

        <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4">
          {!hasMessages && syncing ? (
            <div className="flex flex-col items-center gap-2 py-14 text-center">
              <Loader2 size={18} className="animate-spin text-white" />
              <p className="text-xs font-semibold text-white">Loading session history…</p>
            </div>
          ) : !hasMessages && error ? (
            <SidebarCard className="flex flex-col items-center gap-3 text-center">
              <p className="text-sm font-bold text-white">Could not load session history</p>
              <p className="text-xs leading-5 text-white">{error}</p>
              <SidebarGhostButton onClick={() => setRefreshTick((tick) => tick + 1)}>
                Retry
              </SidebarGhostButton>
            </SidebarCard>
          ) : !hasMessages ? (
            <div className="rounded-2xl border border-dashed border-[var(--ob-border-strong)] bg-[var(--ob-canvas)] px-4 py-10 text-center">
              <p className="text-sm font-bold text-white">
                {activeKind === 'crud' ? 'No CRUD session yet' : 'No Sidekick session yet'}
              </p>
              <p className="mt-1 text-xs leading-5 text-white">
                {activeKind === 'crud'
                  ? 'Create with Sidekick or ask a question below to start this object’s CRUD conversation.'
                  : 'Ask Sidekick anything about this object to start its sidekick conversation.'}
              </p>
            </div>
          ) : (
            <div className="flex flex-col gap-4">
              {error && (
                <SidebarCard className="flex items-center justify-between gap-2 py-2.5">
                  <p className="text-[11px] leading-5 text-white">{error}</p>
                  <SidebarGhostButton onClick={() => setRefreshTick((tick) => tick + 1)}>
                    Retry
                  </SidebarGhostButton>
                </SidebarCard>
              )}
              {allMessages.map((message) => {
                const isUser = message.role === 'user'
                const isSystem = message.role === 'system' || message.role === 'tool'
                const meta = sourceMeta(message.source)
                if (isSystem) {
                  return (
                    <div
                      key={message.id}
                      className="max-w-[88%] self-center rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 py-2 text-center"
                    >
                      <p className="whitespace-pre-wrap font-mono text-[10px] leading-5 text-white">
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
                  <span>
                    {activeKind === 'crud' ? 'CRUD agent is working…' : 'Sidekick is running tools…'}
                  </span>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </SidebarFrame>
  )
}
