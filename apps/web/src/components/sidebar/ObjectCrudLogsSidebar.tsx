import { useEffect, useMemo, useRef, useState } from 'react'
import { Check, Copy, History, Loader2 } from 'lucide-react'
import type { SidebarLayerApi } from './NativeSidebar'
import { SidebarCard, SidebarFrame, SidebarGhostButton } from './SidebarChrome'
import type { ObjectKind } from './object-sidebar-context'
import { OBJECT_KIND_LABELS } from './ObjectCrudSidebar'
import { MarkdownContent } from '../markdown/MarkdownContent'
import { loadObjectCrudChatRpc } from '../../server/object-agent-sessions'
import {
  readLocalCrudChat,
  readLocalCrudChatSync,
  subscribeLocalCrudChat,
  writeLocalCrudChat,
} from '../../lib/local-first/crud-chat'
import type { CrudChatMessage } from '../../lib/local-first/crud-chat'

type ChatMessage = CrudChatMessage

const COPY_CHAR_LIMIT = 19_999

function roleLabel(role: string): string {
  if (role === 'user') return 'User'
  if (role === 'assistant') return 'Assistant'
  if (role === 'system') return 'System'
  return role || 'Message'
}

function sameMessage(left: ChatMessage, right: ChatMessage): boolean {
  return left.role === right.role && left.content === right.content
}

function mergeMessages(remote: ChatMessage[], local: ChatMessage[]): ChatMessage[] {
  if (remote.length === 0) return local
  if (local.length === 0) return remote
  if (remote.length === local.length && remote.every((message, index) => sameMessage(message, local[index]))) {
    return remote
  }
  if (local.length >= remote.length && remote.every((message, index) => sameMessage(message, local[index]))) {
    return local
  }
  if (remote.length >= local.length && local.every((message, index) => sameMessage(message, remote[index]))) {
    return remote
  }
  return remote
}

export function formatCrudChatForCopy(
  messages: ChatMessage[],
  limit = COPY_CHAR_LIMIT,
): string {
  const text = messages
    .map((message) => `${roleLabel(message.role)}:\n${message.content.trim()}`)
    .filter((block) => block.trim().length > 0)
    .join('\n\n')
  if (text.length <= limit) return text
  let tail = text.slice(text.length - limit)
  const first = tail.charCodeAt(0)
  if (first >= 0xdc00 && first <= 0xdfff) tail = tail.slice(1)
  return tail.replace(/^\s+/, '')
}

async function writeClipboard(text: string): Promise<void> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text)
      return
    } catch {
      /* fall through to legacy copy */
    }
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

export function ObjectCrudLogsSidebar({
  api,
  kind,
  id,
  title,
  workspaceId,
}: {
  api: SidebarLayerApi
  kind: ObjectKind
  id: string
  title?: string | null
  workspaceId?: string | null
}) {
  const initial = readLocalCrudChatSync(kind, id)
  const [messages, setMessages] = useState<ChatMessage[]>(initial?.messages ?? [])
  const [sessionTitle, setSessionTitle] = useState(
    initial?.title || title?.trim() || '',
  )
  const [syncing, setSyncing] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const [copyError, setCopyError] = useState<string | null>(null)
  const [refreshTick, setRefreshTick] = useState(0)
  const copyTimerRef = useRef<number | null>(null)

  useEffect(() => {
    let cancelled = false
    const cached = readLocalCrudChatSync(kind, id)
    if (cached) {
      setMessages(cached.messages)
      if (cached.title) setSessionTitle(cached.title)
    } else if (title?.trim()) {
      setSessionTitle(title.trim())
    }
    setError(null)
    setSyncing(true)

    const unsubscribe = subscribeLocalCrudChat(kind, id, (record) => {
      if (cancelled || !record) return
      setMessages(record.messages)
      if (record.title) setSessionTitle(record.title)
    })

    void (async () => {
      const disk = await readLocalCrudChat(kind, id).catch(() => null)
      if (cancelled) return
      if (disk) {
        setMessages((previous) =>
          previous.length === 0 ? disk.messages : mergeMessages(previous, disk.messages),
        )
        if (disk.title) {
          setSessionTitle((previous) => previous || disk.title)
        }
      }
      try {
        const result = await loadObjectCrudChatRpc({
          data: {
            targetType: kind,
            targetId: id,
            workspaceId: workspaceId ?? null,
            objectTitle: title ?? null,
          },
        })
        if (cancelled) return
        const remoteMessages = result.messages ?? []
        const latestLocal = readLocalCrudChatSync(kind, id)
        const merged = mergeMessages(remoteMessages, latestLocal?.messages ?? [])
        const nextTitle =
          result.session.title?.trim() || latestLocal?.title || title?.trim() || ''
        if (merged.length > 0 || result.session.updatedAt || latestLocal) {
          void writeLocalCrudChat(kind, id, {
            title: nextTitle,
            messages: merged,
            updatedAt: result.session.updatedAt ?? new Date().toISOString(),
          }).catch(() => undefined)
        }
        setMessages(merged)
        if (nextTitle) setSessionTitle(nextTitle)
        setError(null)
      } catch (caught) {
        if (cancelled) return
        const local = readLocalCrudChatSync(kind, id)
        if (!local || local.messages.length === 0) {
          setError(
            caught instanceof Error ? caught.message : 'Could not load this CRUD session.',
          )
        }
      } finally {
        if (!cancelled) setSyncing(false)
      }
    })()

    return () => {
      cancelled = true
      unsubscribe()
    }
  }, [kind, id, workspaceId, title, refreshTick])

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current)
    }
  }, [])

  const copyText = useMemo(() => formatCrudChatForCopy(messages), [messages])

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

  const hasMessages = messages.length > 0

  return (
    <SidebarFrame
      icon={<History size={15} />}
      accent="#6366F1"
      title="Chat logs"
      subtitle={`${OBJECT_KIND_LABELS[kind]} · CRUD session${
        sessionTitle ? ` · ${sessionTitle}` : ''
      }`}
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
      footer={
        <div className="flex items-center justify-between gap-2">
          <span className="font-mono text-[10px] text-white">
            {syncing
              ? `${messages.length} ${messages.length === 1 ? 'message' : 'messages'} · Refreshing…`
              : `${messages.length} ${messages.length === 1 ? 'message' : 'messages'}`}
          </span>
          <span className="font-mono text-[10px] text-white">
            Copy keeps the latest {Math.min(copyText.length, COPY_CHAR_LIMIT).toLocaleString()} chars
          </span>
        </div>
      }
    >
      {!hasMessages && syncing ? (
        <div className="flex flex-col items-center gap-2 py-14 text-center">
          <Loader2 size={18} className="animate-spin text-white" />
          <p className="text-xs font-semibold text-white">Loading CRUD chat logs…</p>
        </div>
      ) : !hasMessages && error ? (
        <SidebarCard className="flex flex-col items-center gap-3 text-center">
          <p className="text-sm font-bold text-white">Could not load chat logs</p>
          <p className="text-xs leading-5 text-white">{error}</p>
          <SidebarGhostButton onClick={() => setRefreshTick((tick) => tick + 1)}>
            Retry
          </SidebarGhostButton>
        </SidebarCard>
      ) : !hasMessages ? (
        <div className="rounded-2xl border border-dashed border-[var(--ob-border-strong)] bg-[var(--ob-canvas)] px-4 py-10 text-center">
          <p className="text-sm font-bold text-white">No chat logs yet</p>
          <p className="mt-1 text-xs leading-5 text-white">
            Conversation history for this object&apos;s CRUD session will appear here.
          </p>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          {error && (
            <SidebarCard className="flex items-center justify-between gap-2 py-2.5">
              <p className="text-[11px] leading-5 text-white">{error}</p>
              <SidebarGhostButton onClick={() => setRefreshTick((tick) => tick + 1)}>
                Retry
              </SidebarGhostButton>
            </SidebarCard>
          )}
          {messages.map((message, index) => {
            const isUser = message.role === 'user'
            const isSystem = message.role === 'system' || message.role === 'tool'
            if (isSystem) {
              return (
                <div
                  key={`${index}-${message.role}`}
                  className="rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 py-2 font-mono text-[10px] leading-5 whitespace-pre-wrap text-white"
                >
                  {message.content}
                </div>
              )
            }
            return (
              <div
                key={`${index}-${message.role}`}
                className={`flex max-w-[92%] flex-col gap-1 ${
                  isUser ? 'items-end self-end' : 'items-start self-start'
                }`}
              >
                <span className="px-1 font-mono text-[9px] font-bold uppercase tracking-wider text-white">
                  {isUser ? 'You' : 'Assistant'}
                </span>
                <div
                  className={`rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed ${
                    isUser
                      ? 'bg-[#6366F1] text-white'
                      : 'border border-[var(--ob-border)] bg-[var(--ob-canvas)] text-white'
                  }`}
                >
                  <MarkdownContent content={message.content} className="break-words" />
                </div>
              </div>
            )
          })}
        </div>
      )}
      {copyError && (
        <p className="mt-3 rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-[11px] text-white">
          {copyError}
        </p>
      )}
    </SidebarFrame>
  )
}
