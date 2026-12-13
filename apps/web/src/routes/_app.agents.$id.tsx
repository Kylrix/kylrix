import { useEffect, useRef, useState } from 'react'
import { createFileRoute, Link, useRouter } from '@tanstack/react-router'
import { ArrowLeft, Bot, Send } from 'lucide-react'
import { EmptyState, PageHeader } from '../components/shell/PageHeader'
import { formatTimeLabel, isCiphertext } from '../lib/format'
import { listAgentMessages, postAgentMessage } from '../server/agents'
import { getCurrentSession } from '../server/session'

export const Route = createFileRoute('/_app/agents/$id')({
  loader: async ({ params }) => {
    const user = await getCurrentSession()
    const messages = user ? await listAgentMessages({ data: { sessionId: params.id } }) : []
    return { signedIn: Boolean(user), sessionId: params.id, messages }
  },
  component: AgentSessionPage,
})

function AgentSessionPage() {
  const { signedIn, sessionId, messages } = Route.useLoaderData()
  const router = useRouter()
  const [draft, setDraft] = useState('')
  const [sending, setSending] = useState(false)
  const bottomRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ block: 'end' })
  }, [messages.length])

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
        <h1 className="text-xl font-semibold tracking-tight text-[var(--ob-text-strong)]">
          Agent session
        </h1>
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
