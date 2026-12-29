import { useState } from 'react'
import { Link, useRouter } from '@tanstack/react-router'
import { MessageCircle, Send } from 'lucide-react'
import type { CommentTargetType, NoteComment } from '../../server/comments'
import { addObjectComment } from '../../server/comments'
import { formatRelativeTime } from '../../lib/format'
import { MarkdownContent } from '../markdown/MarkdownContent'
import { MarkdownEditor } from '../markdown/MarkdownEditor'

export function ObjectComments({
  targetType,
  targetId,
  signedIn,
  comments,
}: {
  targetType: CommentTargetType
  targetId: string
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
      await addObjectComment({ data: { targetType, targetId, content } })
      setDraft('')
      await router.invalidate()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not post the comment')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="mt-5 rounded-[22px] border border-[var(--ob-border)] bg-[var(--ob-surface)] p-5 sm:p-6">
      <h2 className="flex items-center gap-2 font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-white">
        <MessageCircle size={13} className="text-white" />
        Discussion
        {comments.length > 0 && <span className="font-mono">({comments.length})</span>}
      </h2>

      {comments.length === 0 ? (
        <p className="mt-3 text-sm font-medium text-white">
          No comments yet. Start the conversation.
        </p>
      ) : (
        <ul className="mt-4 flex flex-col gap-2.5">
          {comments.map((comment) => (
            <li
              key={comment.id}
              className="rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-4 py-3.5"
            >
              <div className="flex items-center justify-between gap-2">
                {comment.authorUsername ? (
                  <Link
                    to="/u/$username"
                    params={{ username: comment.authorUsername }}
                    className="text-xs font-bold text-white underline-offset-2 hover:underline"
                  >
                    {comment.author}
                  </Link>
                ) : (
                  <span className="text-xs font-bold text-white">{comment.author}</span>
                )}
                <span className="text-[10px] font-medium text-white">
                  {formatRelativeTime(comment.createdAt)}
                </span>
              </div>
              <MarkdownContent content={comment.content} className="mt-1.5 text-sm" />
            </li>
          ))}
        </ul>
      )}

      {signedIn ? (
        <form onSubmit={submit} className="mt-4 flex items-end gap-2">
          <div className="min-h-[44px] flex-1 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3.5 py-2 transition-colors focus-within:border-[#6366F1]">
            <MarkdownEditor
              value={draft}
              onChange={setDraft}
              placeholder="Add a comment…"
              minHeight={64}
            />
          </div>
          <button
            type="submit"
            disabled={busy || !draft.trim()}
            aria-label="Post comment"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#6366F1] text-[var(--ob-on-tone-fill)] transition-colors hover:bg-[#5254E8] disabled:opacity-40"
          >
            <Send size={15} />
          </button>
        </form>
      ) : (
        <p className="mt-4 text-xs font-medium text-white">Sign in to join the discussion.</p>
      )}

      {error && (
        <p className="mt-3 rounded-xl border border-red-500/40 bg-red-500/10 px-3 py-2 text-sm text-white">
          {error}
        </p>
      )}
    </section>
  )
}
