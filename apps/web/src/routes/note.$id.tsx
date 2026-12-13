import { createFileRoute, Link } from '@tanstack/react-router'
import { Globe } from 'lucide-react'
import { NoteComments } from '../components/comments/NoteComments'
import { formatDateLabel } from '../lib/format'
import { listNoteComments } from '../server/comments'
import { getPublicIdea } from '../server/public'
import { getCurrentSession } from '../server/session'

export const Route = createFileRoute('/note/$id')({
  loader: async ({ params }) => {
    const [user, idea] = await Promise.all([getCurrentSession(), getPublicIdea({ data: { id: params.id } })])
    const comments = idea ? await listNoteComments({ data: { noteId: idea.id } }) : []
    return { signedIn: Boolean(user), idea, comments }
  },
  component: PublicNotePage,
})

function PublicNotePage() {
  const { signedIn, idea, comments } = Route.useLoaderData()

  return (
    <div className="min-h-dvh bg-[var(--ob-canvas)] text-[var(--ob-text)]">
      <header className="border-b border-[var(--ob-border)] bg-[var(--ob-panel)]">
        <div className="mx-auto flex h-14 w-full max-w-3xl items-center justify-between px-4 sm:px-6">
          <Link to="/" className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[var(--ob-primary)] text-sm font-bold text-[var(--ob-on-primary)]">
              K
            </span>
            <span className="text-base font-semibold tracking-tight text-[var(--ob-text-strong)]">
              Kylrix
            </span>
          </Link>
          <Link
            to="/sign-in"
            className="rounded-xl border border-[var(--ob-border)] px-3.5 py-1.5 text-sm font-medium text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)]"
          >
            Sign in
          </Link>
        </div>
      </header>

      <main className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6 md:py-12">
        {!idea ? (
          <div className="rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-8 text-center">
            <Globe size={22} className="mx-auto text-[var(--ob-text-subtle)]" />
            <h1 className="mt-3 text-lg font-semibold text-[var(--ob-text-strong)]">
              This note is not public
            </h1>
            <p className="mx-auto mt-1 max-w-sm text-sm text-[var(--ob-text-muted)]">
              The link may be expired, or the author turned sharing off.
            </p>
          </div>
        ) : (
          <article className="rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-6 sm:p-8">
            <h1 className="text-2xl font-semibold tracking-tight text-[var(--ob-text-strong)]">
              {idea.title}
            </h1>
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--ob-text-subtle)]">
                <Globe size={11} />
                Public note
              </span>
              <span className="text-[11px] text-[var(--ob-text-subtle)]">
                · Updated {formatDateLabel(idea.updatedAt)}
              </span>
            </div>
            <div className="mt-6 whitespace-pre-wrap break-words text-sm leading-7 text-[var(--ob-text)]">
              {idea.content}
            </div>
            {idea.tags.length > 0 && (
              <div className="mt-6 flex flex-wrap gap-1.5 border-t border-[var(--ob-border)] pt-4">
                {idea.tags.map((tag) => (
                  <span
                    key={tag}
                    className="rounded-full border border-[var(--ob-border)] px-2 py-0.5 text-[10px] font-medium text-[var(--ob-text-subtle)]"
                  >
                    {tag}
                  </span>
                ))}
              </div>
            )}
          </article>
        )}

        {idea && (
          <NoteComments noteId={idea.id} signedIn={signedIn} comments={comments} />
        )}
      </main>
    </div>
  )
}
