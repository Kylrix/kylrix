import { useEffect, useRef, useState } from 'react'
import { createFileRoute, Link, useNavigate, useRouter } from '@tanstack/react-router'
import { ArrowLeft, Bot, Pin, PinOff, Send, Trash2 } from 'lucide-react'
import { EmptyState, PageHeader } from '../components/shell/PageHeader'
import { formatTimeLabel, isCiphertext } from '../lib/format'
import {
  deleteAgentSession,
  getAgentSession,
  listAgentMessages,
  postAgentMessage,
  updateAgentSession,
} from '../server/agents'
import { getCurrentSession } from '../server/session'

export const Route = createFileRoute('/_app/agents/$id')({
  loader: async ({ params }) => {
    const user = await getCurrentSession()
    const [messages, session] = user
      ? await Promise.all([
          listAgentMessages({ data: { sessionId: params.id } }),
          getAgentSession({ data: { id: params.id } }),
        ])
      : [[], null]
    return { signedIn: Boolean(user), sessionId: params.id, messages, session }
  },
  component: AgentSessionPage,
})

function AgentSessionPage() {
  const { signedIn, sessionId, messages, session } = Route.useLoaderData()
  const router = useRouter()
  const navigate = useNavigate()
  const [draft, setDraft] = useState('')
  const [sending, setSending] = useState(false)
  const [title, setTitle] = useState(session?.title ?? '')
  const [busy, setBusy] = useState(false)
  const bottomRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    setTitle(session?.title ?? '')
  }, [session?.title])

  const saveTitle = async () => {
    const next = title.trim()
    if (!next || next === session?.title || busy) return
    setBusy(true)
    try {
      await updateAgentSession({ data: { id: sessionId, title: next } })
      await router.invalidate()
    } finally {
      setBusy(false)
    }
  }

  const togglePin = async () => {
    if (!session || busy) return
    setBusy(true)
    try {
      await updateAgentSession({ data: { id: sessionId, isPinned: !session.isPinned } })
      await router.invalidate()
    } finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    if (busy) return
    setBusy(true)
    try {
      await deleteAgentSession({ data: { id: sessionId } })
      await navigate({ to: '/agents' })
    } finally {
      setBusy(false)
    }
  }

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
        const latest = await listAgentMessages({ data: { sessionId } })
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
  }, [signedIn, sessionId, router])

  const send = async () => {
    const content = draft.trim()
    if (!content || sending) return
    setSending(true)
    try {
      await postAgentMessage({ data: { sessionId, content } })
      setDraft('')
      await router.invalidate()
    } finally {
      setSending(false)
    }
  }

  if (!signedIn) {
    return (
      <>
        <PageHeader title="Session" description="Conversation shared with your harness." />
        <EmptyState
          icon={<Bot size={22} />}
          title="Sign in to open this session"
          description="Sessions are tied to your account."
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
            aria-label={session?.isPinned ? 'Unpin session' : 'Pin session'}
            className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition-colors hover:bg-[var(--ob-hover)] disabled:opacity-50 ${
              session?.isPinned
                ? 'text-[var(--ob-primary)]'
                : 'text-[var(--ob-text-subtle)] hover:text-[var(--ob-text)]'
            }`}
          >
            {session?.isPinned ? <PinOff size={14} /> : <Pin size={14} />}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void remove()}
            aria-label="Delete session"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[var(--ob-text-subtle)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-danger)] disabled:opacity-50"
          >
            <Trash2 size={14} />
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto">
        {messages.length === 0 ? (
          <EmptyState
            icon={<Bot size={22} />}
            title="Nothing here yet"
            description="Post the first message and any connected harness will see it on its next poll."
          />
        ) : (
          <ul className="flex flex-col gap-2 pb-4">
            {messages.map((message) => {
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
                        {message.role}
                        {message.author ? ` · ${message.author}` : ''}
                      </p>
                    )}
                    <p className="whitespace-pre-wrap break-words">
                      {encrypted ? 'Encrypted message' : message.content}
                    </p>
                    {message.createdAt && (
                      <p className="mt-1 text-right text-[10px] text-[var(--ob-text-subtle)]">
                        {formatTimeLabel(message.createdAt)}
                      </p>
                    )}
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
          placeholder="Message this session"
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
