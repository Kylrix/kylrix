import { useState } from 'react'
import { Link, useRouter } from '@tanstack/react-router'
import { MessageCircle, Send } from 'lucide-react'
import type { NoteComment } from '../../server/comments'
import { addNoteComment } from '../../server/comments'
import { formatRelativeTime } from '../../lib/format'

export function NoteComments({
  noteId,
  signedIn,
  comments,
}: {
  noteId: string
  signedIn: boolean
  comments: NoteComment[]
}) {
  const router = useRouter()
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    const content = draft.trim()
    if (!content || busy) return
    setBusy(true)
    setError(null)
    try {
      await addNoteComment({ data: { noteId, content } })
      setDraft('')
      await router.invalidate()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not post the comment')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="mt-6 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-5">
      <h2 className="flex items-center gap-1.5 text-sm font-semibold text-[var(--ob-text-strong)]">
        <MessageCircle size={14} />
        Discussion
        {comments.length > 0 && (
          <span className="text-[var(--ob-text-subtle)]">({comments.length})</span>
        )}
      </h2>

      {comments.length === 0 ? (
        <p className="mt-2 text-sm text-[var(--ob-text-muted)]">
          No comments yet. Start the conversation.
        </p>
      ) : (
        <ul className="mt-4 flex flex-col gap-3">
          {comments.map((comment) => (
            <li key={comment.id} className="rounded-xl border border-[var(--ob-border)] px-3.5 py-2.5">
              <div className="flex items-center justify-between gap-2">
                {comment.authorUsername ? (
                  <Link
                    to="/u/$username"
                    params={{ username: comment.authorUsername }}
                    className="text-xs font-semibold text-[var(--ob-text-strong)] underline-offset-2 hover:underline"
                  >
                    {comment.author}
                  </Link>
                ) : (
                  <span className="text-xs font-semibold text-[var(--ob-text-strong)]">
                    {comment.author}
                  </span>
                )}
                <span className="text-[10px] text-[var(--ob-text-subtle)]">
                  {formatRelativeTime(comment.createdAt)}
                </span>
              </div>
              <p className="mt-1 whitespace-pre-wrap break-words text-sm text-[var(--ob-text)]">
                {comment.content}
              </p>
            </li>
          ))}
        </ul>
      )}

      {signedIn ? (
        <form onSubmit={submit} className="mt-4 flex items-end gap-2">
          <textarea
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            rows={2}
            placeholder="Add a comment"
            className="min-h-[40px] flex-1 resize-y rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3.5 py-2 text-sm text-[var(--ob-text)] outline-none placeholder:text-[var(--ob-text-subtle)] focus:border-[var(--ob-primary)]"
          />
          <button
            type="submit"
            disabled={busy || !draft.trim()}
            className="inline-flex h-[40px] items-center gap-1.5 rounded-xl bg-[var(--ob-primary)] px-3.5 text-sm font-semibold text-[var(--ob-on-primary)] transition-opacity hover:opacity-90 disabled:opacity-40"
          >
            <Send size={14} />
            Post
          </button>
        </form>
      ) : (
        <p className="mt-4 text-xs text-[var(--ob-text-muted)]">Sign in to join the discussion.</p>
      )}

      {error && (
        <p className="mt-2 rounded-xl border border-[var(--ob-danger)]/40 bg-[var(--ob-danger-soft)] px-3 py-2 text-sm text-[var(--ob-danger)]">
          {error}
        </p>
      )}
    </section>
  )
}
