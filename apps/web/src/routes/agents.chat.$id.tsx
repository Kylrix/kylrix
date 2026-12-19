import { createFileRoute, Link } from '@tanstack/react-router'
import { ogImageUrl, pageHead, plainExcerpt } from '../lib/site-meta'
import { ArrowUpRight, MessageSquare } from 'lucide-react'
import { Logo } from '../components/brand/Logo'
import { SignInButton } from '../components/auth/SignInButton'
import { formatDateLabel, isCiphertext } from '../lib/format'
import { getPublicAgentMessage } from '../server/agents'
import { getCurrentSession } from '../server/session'
import { MarkdownContent } from '../components/markdown/MarkdownContent'

export const Route = createFileRoute('/agents/chat/$id')({
  head: ({ loaderData, params }) => {
    const payload = loaderData?.payload ?? null
    const safeContent =
      payload && !isCiphertext(payload.message.content) ? payload.message.content : ''
    const title = payload?.sessionTitle || plainExcerpt(safeContent, 'Shared message', 60)
    return pageHead({
      title: `${title} · Kylrix`,
      description: plainExcerpt(safeContent, 'A shared message from Kylrix.', 160),
      path: `/agents/chat/${params.id}`,
      image: ogImageUrl({ kind: 'agent-message', id: params.id }),
      imageAlt: title,
      type: 'article',
    })
  },
  loader: async ({ params }) => {
    const [user, payload] = await Promise.all([
      getCurrentSession().catch(() => null),
      getPublicAgentMessage({ data: { id: params.id } }).catch(() => null),
    ])
    return { signedIn: Boolean(user), payload }
  },
  component: PublicAgentMessagePage,
})

function PublicAgentMessagePage() {
  const { payload } = Route.useLoaderData()

  return (
    <div className="min-h-dvh bg-[var(--ob-canvas)] text-[var(--ob-text)]">
      <header className="border-b border-[var(--ob-border)] bg-[var(--ob-panel)]">
        <div className="mx-auto flex h-14 w-full max-w-3xl items-center justify-between px-4 sm:px-6">
          <Logo size={24} to="/" />
          <SignInButton className="rounded-xl border border-[var(--ob-border)] px-3.5 py-1.5 text-sm font-medium text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)]" />
        </div>
      </header>

      <main className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6 md:py-12">
        {!payload ? (
          <div className="rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-8 text-center">
            <MessageSquare size={22} className="mx-auto text-[var(--ob-text-subtle)]" />
            <h1 className="mt-3 text-lg font-semibold text-[var(--ob-text-strong)]">
              This message is not public
            </h1>
            <p className="mx-auto mt-1 max-w-sm text-sm text-[var(--ob-text-muted)]">
              The link may be expired, or the owner turned sharing off.
            </p>
          </div>
        ) : (
          <>
            <article className="rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-6 sm:p-8">
              <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wide text-[var(--ob-text-subtle)]">
                <MessageSquare size={12} />
                Shared message
                {payload.message.createdAt && (
                  <span className="font-medium normal-case tracking-normal">
                    · {formatDateLabel(payload.message.createdAt)}
                  </span>
                )}
              </div>
              <div
                className={`mt-4 flex ${
                  payload.message.role === 'user' ? 'justify-end' : 'justify-start'
                }`}
              >
                <div
                  className={`max-w-[85%] rounded-2xl border px-3.5 py-2 text-sm leading-6 ${
                    payload.message.role === 'user'
                      ? 'border-[var(--ob-primary)]/30 bg-[var(--ob-chip)] text-[var(--ob-text-strong)]'
                      : 'border-[var(--ob-border)] bg-[var(--ob-canvas)] text-[var(--ob-text)]'
                  }`}
                >
                  {payload.message.role === 'assistant' && (
                    <p className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-[var(--ob-text-subtle)]">
                      assistant{payload.message.author ? ` · ${payload.message.author}` : ''}
                    </p>
                  )}
                  {isCiphertext(payload.message.content) ? (
                    <p className="break-words">Encrypted message</p>
                  ) : (
                    <MarkdownContent content={payload.message.content} className="break-words" />
                  )}
                </div>
              </div>

              {payload.sessionIsPublic && (
                <Link
                  to="/agents/session/$id"
                  params={{ id: payload.sessionId }}
                  className="mt-6 inline-flex items-center gap-1.5 rounded-xl border border-[var(--ob-border)] px-3 py-1.5 text-xs font-medium text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)]"
                >
                  Open the full conversation
                  <ArrowUpRight size={12} />
                </Link>
              )}
            </article>

            <p className="mt-6 text-xs leading-5 text-[var(--ob-text-subtle)]">
              Read-only view. Sign in to start your own chat with Kylrix.
            </p>
          </>
        )}
      </main>
    </div>
  )
}
