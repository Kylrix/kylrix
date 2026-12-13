import { useEffect, useRef, useState } from 'react'
import { createFileRoute, Link, useRouter } from '@tanstack/react-router'
import { ArrowLeft, MessageSquare, Send } from 'lucide-react'
import { EmptyState, PageHeader } from '../components/shell/PageHeader'
import { formatDayLabel, formatTimeLabel, isCiphertext } from '../lib/format'
import { listChatMessages, sendChatMessage } from '../server/chats'
import { getCurrentSession } from '../server/session'

export const Route = createFileRoute('/_app/chats/$id')({
  loader: async ({ params }) => {
    const user = await getCurrentSession()
    const messages = user ? await listChatMessages({ data: { conversationId: params.id } }) : []
    return { signedIn: Boolean(user), conversationId: params.id, messages }
  },
  component: ChatDetailPage,
})

function ChatDetailPage() {
  const { signedIn, conversationId, messages } = Route.useLoaderData()
  const router = useRouter()
  const [draft, setDraft] = useState('')
  const [sending, setSending] = useState(false)
  const bottomRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ block: 'end' })
  }, [messages.length])

  const signature = `${messages.length}:${messages[messages.length - 1]?.id ?? ''}`
  const signatureRef = useRef(signature)
  signatureRef.current = signature

  useEffect(() => {
    if (!signedIn) return
    const tick = async () => {
      if (document.hidden) return
      try {
        const latest = await listChatMessages({ data: { conversationId } })
        const next = `${latest.length}:${latest[latest.length - 1]?.id ?? ''}`
        if (next !== signatureRef.current) {
          signatureRef.current = next
          await router.invalidate()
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
  }, [signedIn, conversationId, router])

  const send = async () => {
    const content = draft.trim()
    if (!content || sending) return
    setSending(true)
    try {
      await sendChatMessage({ data: { conversationId, content } })
      setDraft('')
      await router.invalidate()
    } finally {
      setSending(false)
    }
  }

  if (!signedIn) {
    return (
      <>
        <PageHeader title="Chat" description="Conversation history for this chat." />
        <EmptyState
          icon={<MessageSquare size={22} />}
          title="Sign in to open this chat"
          description="Conversations are tied to your account."
          action={
            <Link
              to="/sign-in"
              className="rounded-xl bg-[var(--ob-primary)] px-4 py-2 text-sm font-semibold text-[var(--ob-on-primary)]"
            >
              Sign in
            </Link>
          }
        />
      </>
    )
  }

  let lastDay = ''
  return (
    <div className="flex min-h-[70dvh] flex-col">
      <div className="mb-4">
        <Link
          to="/chats"
          className="mb-3 inline-flex items-center gap-1.5 text-xs font-medium text-[var(--ob-text-muted)] hover:text-[var(--ob-text)]"
        >
          <ArrowLeft size={13} />
          All chats
        </Link>
        <h1 className="text-xl font-semibold tracking-tight text-[var(--ob-text-strong)]">
          Conversation
        </h1>
      </div>

      <div className="flex-1 overflow-y-auto">
        {messages.length === 0 ? (
          <EmptyState
            icon={<MessageSquare size={22} />}
            title="No messages yet"
            description="Say hello to start the conversation."
          />
        ) : (
          <ul className="flex flex-col gap-2 pb-4">
            {messages.map((message) => {
              const day = formatDayLabel(message.createdAt)
              const showDay = day !== lastDay
              lastDay = day
              const encrypted = isCiphertext(message.content)
              return (
                <li key={message.id} className="flex flex-col">
                  {showDay && (
                    <div className="my-3 flex items-center gap-3">
                      <span className="h-px flex-1 bg-[var(--ob-border)]" />
                      <span className="text-[10px] font-medium uppercase tracking-wide text-[var(--ob-text-subtle)]">
                        {day}
                      </span>
                      <span className="h-px flex-1 bg-[var(--ob-border)]" />
                    </div>
                  )}
                  <div className={`flex ${message.mine ? 'justify-end' : 'justify-start'}`}>
                    <div
                      className={`max-w-[85%] rounded-2xl border px-3.5 py-2 text-sm leading-6 ${
                        message.mine
                          ? 'border-[var(--ob-primary)]/30 bg-[var(--ob-chip)] text-[var(--ob-text-strong)]'
                          : 'border-[var(--ob-border)] bg-[var(--ob-surface)] text-[var(--ob-text)]'
                      }`}
                    >
                      <p className="whitespace-pre-wrap break-words">
                        {encrypted ? 'Encrypted message' : message.content}
                      </p>
                      <p className="mt-1 text-right text-[10px] text-[var(--ob-text-subtle)]">
                        {formatTimeLabel(message.createdAt)}
                      </p>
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
        <textarea
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.shiftKey) {
              event.preventDefault()
              void send()
            }
          }}
          rows={1}
          placeholder="Write a message"
          className="max-h-40 min-h-[42px] flex-1 resize-none rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-3.5 py-2.5 text-sm text-[var(--ob-text)] outline-none placeholder:text-[var(--ob-text-subtle)] focus:border-[var(--ob-primary)]"
        />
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
