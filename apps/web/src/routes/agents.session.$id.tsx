import { createFileRoute } from '@tanstack/react-router'
import { ogImageUrl, pageHead, plainExcerpt } from '../lib/site-meta'
import { Bot, MessageSquare } from 'lucide-react'
import { Logo } from '../components/brand/Logo'
import { SignInButton } from '../components/auth/SignInButton'
import { ObjectComments } from '../components/comments/ObjectComments'
import { formatDateLabel, isCiphertext } from '../lib/format'
import { getPublicAgentSession } from '../server/agents'
import { listObjectComments } from '../server/comments'
import { getCurrentSession } from '../server/session'
import { MarkdownContent } from '../components/markdown/MarkdownContent'

export const Route = createFileRoute('/agents/session/$id')({
  head: ({ loaderData, params }) => {
    const session = loaderData?.session ?? null
    const title = session?.title || 'Shared chat'
    const firstAssistant = session?.messages.find(
      (message) => message.role === 'assistant' && !isCiphertext(message.content),
    )?.content
    const firstUser = session?.messages.find(
      (message) => message.role === 'user' && !isCiphertext(message.content),
    )?.content
    return pageHead({
      title: `${title} · Kylrix`,
      description: plainExcerpt(
        firstAssistant || firstUser,
        'A shared conversation with Kylie on Kylrix.',
        160,
      ),
      path: `/agents/session/${params.id}`,
      image: ogImageUrl({ kind: 'agent-session', id: params.id, version: session?.updatedAt }),
      imageAlt: title,
      type: 'article',
    })
  },
  loader: async ({ params }) => {
    const [user, session] = await Promise.all([
      getCurrentSession().catch(() => null),
      getPublicAgentSession({ data: { id: params.id } }).catch(() => null),
    ])
    const comments = session
      ? await listObjectComments({
          data: { targetType: 'agent_session', targetId: session.id },
        }).catch(() => [])
      : []
    return { signedIn: Boolean(user), session, comments }
  },
  component: PublicAgentSessionPage,
})

function PublicAgentSessionPage() {
  const { signedIn, session, comments } = Route.useLoaderData()

  return (
    <div className="min-h-dvh bg-[var(--ob-canvas)] text-[var(--ob-text)]">
      <header className="border-b border-[var(--ob-border)] bg-[var(--ob-panel)]">
        <div className="mx-auto flex h-14 w-full max-w-3xl items-center justify-between px-4 sm:px-6">
          <Logo size={24} to="/" />
          <SignInButton className="rounded-xl border border-[var(--ob-border)] px-3.5 py-1.5 text-sm font-medium text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)]" />
        </div>
      </header>

      <main className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6 md:py-12">
        {!session ? (
          <div className="rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-8 text-center">
            <Bot size={22} className="mx-auto text-[var(--ob-text-subtle)]" />
            <h1 className="mt-3 text-lg font-semibold text-[var(--ob-text-strong)]">
              This chat is not public
            </h1>
            <p className="mx-auto mt-1 max-w-sm text-sm text-[var(--ob-text-muted)]">
              The link may be expired, or the owner turned sharing off.
            </p>
          </div>
        ) : (
          <>
            <article className="rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-6 sm:p-8">
              <div className="flex items-start gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-chip)] text-[var(--ob-primary)]">
                  <Bot size={18} />
                </span>
                <div className="min-w-0 flex-1">
                  <span className="text-[10px] font-semibold uppercase tracking-wide text-[var(--ob-text-subtle)]">
                    Shared chat
                  </span>
                  <h1 className="mt-0.5 text-xl font-semibold tracking-tight text-[var(--ob-text-strong)]">
                    {session.title}
                  </h1>
                  <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px] text-[var(--ob-text-subtle)]">
                    <span className="inline-flex items-center gap-1 font-medium">
                      <MessageSquare size={11} />
                      {session.messages.length}{' '}
                      {session.messages.length === 1 ? 'message' : 'messages'}
                    </span>
                    {session.updatedAt && <span>· Updated {formatDateLabel(session.updatedAt)}</span>}
                  </div>
                </div>
              </div>

              <div className="mt-6 flex flex-col gap-3">
                {session.messages.length === 0 ? (
                  <p className="py-6 text-center text-sm text-[var(--ob-text-muted)]">
                    This shared chat has no messages yet.
                  </p>
                ) : (
                  session.messages.map((message) => {
                    const mine = message.role === 'user'
                    return (
                      <div
                        key={message.id}
                        className={`flex ${mine ? 'justify-end' : 'justify-start'}`}
                      >
                        <div
                          className={`max-w-[85%] rounded-2xl border px-3.5 py-2 text-sm leading-6 ${
                            mine
                              ? 'border-[var(--ob-primary)]/30 bg-[var(--ob-chip)] text-[var(--ob-text-strong)]'
                              : 'border-[var(--ob-border)] bg-[var(--ob-canvas)] text-[var(--ob-text)]'
                          }`}
                        >
                          {!mine && (
                            <p className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-[var(--ob-text-subtle)]">
                              {message.role}
                            </p>
                          )}
                          {isCiphertext(message.content) ? (
                            <p className="break-words">Encrypted message</p>
                          ) : (
                            <MarkdownContent content={message.content} className="break-words" />
                          )}
                        </div>
                      </div>
                    )
                  })
                )}
              </div>
            </article>

            <p className="mt-6 text-xs leading-5 text-[var(--ob-text-subtle)]">
              Read-only view. Sign in to start your own chat with Kylrix.
            </p>

            <ObjectComments
              targetType="agent_session"
              targetId={session.id}
              signedIn={signedIn}
              comments={comments}
            />
          </>
        )}
      </main>
    </div>
  )
}
