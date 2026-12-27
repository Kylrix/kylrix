import { useEffect, useMemo, useRef, useState } from 'react'
import { Check, Copy, History, Loader2 } from 'lucide-react'
import type { SidebarLayerApi } from './NativeSidebar'
import { SidebarCard, SidebarFrame, SidebarGhostButton } from './SidebarChrome'
import type { ObjectKind } from './object-sidebar-context'
import { OBJECT_KIND_LABELS } from './ObjectCrudSidebar'
import { MarkdownContent } from '../markdown/MarkdownContent'
import { loadObjectCrudChatRpc } from '../../server/object-agent-sessions'

type ChatMessage = { role: string; content: string }

const COPY_CHAR_LIMIT = 19_999

function roleLabel(role: string): string {
  if (role === 'user') return 'User'
  if (role === 'assistant') return 'Assistant'
  if (role === 'system') return 'System'
  return role || 'Message'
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
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [sessionTitle, setSessionTitle] = useState(title?.trim() ?? '')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const [copyError, setCopyError] = useState<string | null>(null)
  const [refreshTick, setRefreshTick] = useState(0)
  const copyTimerRef = useRef<number | null>(null)

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError(null)
    void loadObjectCrudChatRpc({
      data: {
        targetType: kind,
        targetId: id,
        workspaceId: workspaceId ?? null,
        objectTitle: title ?? null,
      },
    })
      .then((result) => {
        if (cancelled) return
        setMessages(result.messages)
        if (result.session.title) setSessionTitle(result.session.title)
      })
      .catch((caught) => {
        if (cancelled) return
        setError(
          caught instanceof Error ? caught.message : 'Could not load this CRUD session.',
        )
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [kind, id, workspaceId, title, refreshTick])

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current)
    }
  }, [])

  const copyText = useMemo(() => formatCrudChatForCopy(messages), [messages])

  const copyConversation = async () => {
    if (!copyText || loading) return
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
          disabled={loading || !copyText}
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
            {loading
              ? 'Loading chat logs…'
              : `${messages.length} ${messages.length === 1 ? 'message' : 'messages'}`}
          </span>
          <span className="font-mono text-[10px] text-white">
            Copy keeps the latest {Math.min(copyText.length, COPY_CHAR_LIMIT).toLocaleString()} chars
          </span>
        </div>
      }
    >
      {loading ? (
        <div className="flex flex-col items-center gap-2 py-14 text-center">
          <Loader2 size={18} className="animate-spin text-white" />
          <p className="text-xs font-semibold text-white">Loading CRUD chat logs…</p>
        </div>
      ) : error ? (
        <SidebarCard className="flex flex-col items-center gap-3 text-center">
          <p className="text-sm font-bold text-white">Could not load chat logs</p>
          <p className="text-xs leading-5 text-white">{error}</p>
          <SidebarGhostButton onClick={() => setRefreshTick((tick) => tick + 1)}>
            Retry
          </SidebarGhostButton>
        </SidebarCard>
      ) : messages.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[var(--ob-border-strong)] bg-[var(--ob-canvas)] px-4 py-10 text-center">
          <p className="text-sm font-bold text-white">No chat logs yet</p>
          <p className="mt-1 text-xs leading-5 text-white">
            Conversation history for this object&apos;s CRUD session will appear here.
          </p>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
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
