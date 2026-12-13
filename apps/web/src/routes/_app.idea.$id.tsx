import { useEffect, useState } from 'react'
import { createFileRoute, Link, useNavigate, useRouter } from '@tanstack/react-router'
import { ArrowLeft, Globe, Lock, Pin, Trash2 } from 'lucide-react'
import { NoteComments } from '../components/comments/NoteComments'
import { SignInButton } from '../components/auth/SignInButton'
import { formatDateLabel, formatRelativeTime } from '../lib/format'
import { listNoteComments } from '../server/comments'
import { getCurrentSession } from '../server/session'
import type { Idea } from '../server/ideas'
import { deleteIdea, getIdea, updateIdea } from '../server/ideas'
import { readCache } from '../lib/offline/store'

export const Route = createFileRoute('/_app/idea/$id')({
  loader: async ({ params }) => {
    try {
      const user = await getCurrentSession()
      const idea = user ? await getIdea({ data: { id: params.id } }) : null
      const comments = idea?.isPublic ? await listNoteComments({ data: { noteId: idea.id } }) : []
      return { signedIn: Boolean(user), idea, comments, offline: false }
    } catch {
      return { signedIn: false, idea: null, comments: [], offline: true }
    }
  },
  component: IdeaDetailPage,
})

function IdeaDetailPage() {
  const { signedIn, idea, comments, offline } = Route.useLoaderData()
  const { id } = Route.useParams()
  const router = useRouter()
  const navigate = useNavigate()

  const [title, setTitle] = useState(idea?.title ?? '')
  const [content, setContent] = useState(idea?.content ?? '')
  const [busy, setBusy] = useState(false)
  const [savedAt, setSavedAt] = useState<string | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [tagDraft, setTagDraft] = useState('')
  const [cachedIdea, setCachedIdea] = useState<Idea | null>(null)

  useEffect(() => {
    setTitle(idea?.title ?? '')
    setContent(idea?.content ?? '')
  }, [idea?.id, idea?.title, idea?.content])

  useEffect(() => {
    if (!offline) return
    let cancelled = false
    void readCache<Idea>('ideas').then((rows) => {
      if (!cancelled) setCachedIdea(rows.find((row) => row.id === id) ?? null)
    })
    return () => {
      cancelled = true
    }
  }, [offline, id])

  if (offline) {
    if (!cachedIdea) {
      return (
        <div className="mx-auto max-w-xl rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-6 text-center">
          <p className="text-sm text-[var(--ob-text-muted)]">
            You are offline and this idea is not saved on this device.
          </p>
          <Link
            to="/ideas"
            className="mt-4 inline-flex rounded-xl bg-[var(--ob-primary)] px-4 py-2 text-sm font-semibold text-[var(--ob-on-primary)]"
          >
            Back to ideas
          </Link>
        </div>
      )
    }
    const hidden = cachedIdea.isEncrypted || cachedIdea.isLocked
    return (
      <article className="mx-auto max-w-2xl">
        <Link
          to="/ideas"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-[var(--ob-primary)] hover:underline"
        >
          <ArrowLeft size={14} />
          Back to ideas
        </Link>
        <div className="mt-4 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-6">
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <span className="rounded-full border border-[var(--ob-border)] px-2 py-0.5 text-[10px] font-medium text-[var(--ob-text-subtle)]">
              Saved copy
            </span>
            {cachedIdea.isPinned && <Pin size={13} className="text-[var(--ob-primary)]" />}
            <span className="ml-auto text-[11px] text-[var(--ob-text-subtle)]">
              {formatRelativeTime(cachedIdea.updatedAt)}
            </span>
          </div>
          <h1 className="text-xl font-semibold text-[var(--ob-text-strong)]">
            {hidden ? 'Encrypted idea' : cachedIdea.title || 'Untitled idea'}
          </h1>
          <p className="mt-3 whitespace-pre-wrap text-sm leading-7 text-[var(--ob-text)]">
            {hidden ? 'Unlock in a Kylrix app to read this idea.' : cachedIdea.content}
          </p>
          {cachedIdea.tags.length > 0 && (
            <div className="mt-4 flex flex-wrap gap-1.5">
              {cachedIdea.tags.map((tag) => (
                <span
                  key={tag}
                  className="rounded-full border border-[var(--ob-border)] px-2 py-0.5 text-[10px] font-medium text-[var(--ob-text-subtle)]"
                >
                  {tag}
                </span>
              ))}
            </div>
          )}
        </div>
      </article>
    )
  }

  if (!signedIn) {
    return (
      <div className="mx-auto max-w-xl rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-6 text-center">
        <p className="text-sm text-[var(--ob-text-muted)]">Sign in to open this idea.</p>
        <SignInButton className="mt-4 inline-flex rounded-xl bg-[var(--ob-primary)] px-4 py-2 text-sm font-semibold text-[var(--ob-on-primary)]" />
      </div>
    )
  }

  if (!idea) {
    return (
      <div className="mx-auto max-w-xl rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-6 text-center">
        <p className="text-sm text-[var(--ob-text-muted)]">This idea could not be found.</p>
        <Link
          to="/ideas"
          className="mt-4 inline-flex rounded-xl bg-[var(--ob-primary)] px-4 py-2 text-sm font-semibold text-[var(--ob-on-primary)]"
        >
          Back to ideas
        </Link>
      </div>
    )
  }

  const locked = idea.isEncrypted || idea.isLocked
  const dirty = !locked && (title !== idea.title || content !== idea.content)

  const save = async () => {
    if (busy || !dirty) return
    setBusy(true)
    setError(null)
    try {
      await updateIdea({ data: { id, title, content } })
      await router.invalidate()
      setSavedAt(new Date().toISOString())
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not save the idea')
    } finally {
      setBusy(false)
    }
  }

  const togglePin = async () => {
    if (busy) return
    setBusy(true)
    try {
      await updateIdea({ data: { id, isPinned: !idea.isPinned } })
      await router.invalidate()
    } finally {
      setBusy(false)
    }
  }

  const setTags = async (next: string[]) => {
    if (busy) return
    setBusy(true)
    try {
      await updateIdea({ data: { id, tags: next } })
      await router.invalidate()
    } finally {
      setBusy(false)
    }
  }

  const addTag = () => {
    const tag = tagDraft.trim().toLowerCase()
    if (!tag) return
    if (idea.tags.includes(tag)) {
      setTagDraft('')
      return
    }
    setTagDraft('')
    void setTags([...idea.tags, tag])
  }

  const toggleShare = async () => {
    if (busy || locked) return
    setBusy(true)
    try {
      await updateIdea({ data: { id, isPublic: !idea.isPublic } })
      await router.invalidate()
    } finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    if (busy) return
    setBusy(true)
    try {
      await deleteIdea({ data: { id } })
      await router.invalidate()
      await navigate({ to: '/ideas' })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="mx-auto max-w-3xl">
      <div className="mb-4 flex items-center justify-between gap-3">
        <Link
          to="/ideas"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-[var(--ob-text-muted)] transition-colors hover:text-[var(--ob-text)]"
        >
          <ArrowLeft size={15} />
          Ideas
        </Link>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={toggleShare}
            disabled={busy || locked}
            aria-pressed={idea.isPublic}
            aria-label={idea.isPublic ? 'Stop sharing publicly' : 'Share publicly'}
            title={idea.isPublic ? 'Public link is on' : 'Share publicly'}
            className={`flex h-8 w-8 items-center justify-center rounded-lg border transition-colors disabled:opacity-50 ${
              idea.isPublic
                ? 'border-[var(--ob-primary)] bg-[var(--ob-chip)] text-[var(--ob-primary)]'
                : 'border-[var(--ob-border)] text-[var(--ob-text-muted)] hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)]'
            }`}
          >
            <Globe size={14} />
          </button>
          <button
            type="button"
            onClick={togglePin}
            disabled={busy}
            aria-pressed={idea.isPinned}
            aria-label={idea.isPinned ? 'Unpin idea' : 'Pin idea'}
            className={`flex h-8 w-8 items-center justify-center rounded-lg border transition-colors disabled:opacity-50 ${
              idea.isPinned
                ? 'border-[var(--ob-primary)] bg-[var(--ob-chip)] text-[var(--ob-primary)]'
                : 'border-[var(--ob-border)] text-[var(--ob-text-muted)] hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)]'
            }`}
          >
            <Pin size={14} />
          </button>
          <button
            type="button"
            onClick={() => {
              if (!confirmDelete) {
                setConfirmDelete(true)
                return
              }
              setConfirmDelete(false)
              void remove()
            }}
            disabled={busy}
            aria-label={confirmDelete ? 'Confirm move to trash' : 'Move idea to trash'}
            title={confirmDelete ? 'Click again to move to trash' : 'Move idea to trash'}
            className={`flex h-8 items-center justify-center rounded-lg border border-[var(--ob-border)] transition-colors hover:bg-[var(--ob-hover)] disabled:opacity-50 ${
              confirmDelete
                ? 'px-2 text-xs font-semibold text-[var(--ob-danger)]'
                : 'w-8 text-[var(--ob-text-muted)] hover:text-[var(--ob-danger)]'
            }`}
          >
            {confirmDelete ? 'Trash?' : <Trash2 size={14} />}
          </button>
        </div>
      </div>

      {idea.isPublic && !locked && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--ob-primary)]/30 bg-[var(--ob-chip)] px-4 py-3">
          <p className="flex items-center gap-1.5 text-xs text-[var(--ob-text-muted)]">
            <Globe size={13} className="text-[var(--ob-primary)]" />
            Anyone with this link can read the note.
          </p>
          <Link
            to="/note/$id"
            params={{ id: idea.id }}
            target="_blank"
            className="text-xs font-semibold text-[var(--ob-primary)] hover:underline"
          >
            Open public link
          </Link>
        </div>
      )}

      {locked ? (
        <div className="rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-8 text-center">
          <Lock size={22} className="mx-auto text-[var(--ob-text-subtle)]" />
          <h1 className="mt-3 text-lg font-semibold text-[var(--ob-text-strong)]">Encrypted idea</h1>
          <p className="mx-auto mt-1 max-w-sm text-sm text-[var(--ob-text-muted)]">
            This idea is encrypted on the client. Open it in a Kylrix app with your vault unlocked to
            read or edit it.
          </p>
        </div>
      ) : (
        <div className="rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-5 sm:p-6">
          <input
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder="Untitled idea"
            maxLength={206}
            className="w-full bg-transparent text-2xl font-semibold tracking-tight text-[var(--ob-text-strong)] outline-none placeholder:text-[var(--ob-text-subtle)]"
          />
          <textarea
            value={content}
            onChange={(event) => setContent(event.target.value)}
            placeholder="Write here…"
            rows={16}
            className="mt-4 min-h-[320px] w-full resize-y bg-transparent text-sm leading-7 text-[var(--ob-text)] outline-none placeholder:text-[var(--ob-text-subtle)]"
          />

          {error && (
            <p className="mt-3 rounded-xl border border-[var(--ob-danger)]/40 bg-[var(--ob-danger-soft)] px-3 py-2 text-sm text-[var(--ob-danger)]">
              {error}
            </p>
          )}

          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--ob-border)] pt-4">
            <div className="flex flex-wrap items-center gap-1.5">
              {idea.tags.map((tag) => (
                <span
                  key={tag}
                  className="inline-flex items-center gap-1 rounded-full border border-[var(--ob-border)] px-2 py-0.5 text-[10px] font-medium text-[var(--ob-text-subtle)]"
                >
                  {tag}
                  <button
                    type="button"
                    onClick={() => void setTags(idea.tags.filter((item) => item !== tag))}
                    aria-label={`Remove tag ${tag}`}
                    className="text-[var(--ob-text-subtle)] transition-colors hover:text-[var(--ob-danger)]"
                  >
                    ×
                  </button>
                </span>
              ))}
              <input
                value={tagDraft}
                onChange={(event) => setTagDraft(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' || event.key === ',') {
                    event.preventDefault()
                    addTag()
                  }
                }}
                onBlur={addTag}
                placeholder="Add tag"
                maxLength={40}
                className="w-20 rounded-full border border-dashed border-[var(--ob-border)] bg-transparent px-2 py-0.5 text-[10px] text-[var(--ob-text)] outline-none placeholder:text-[var(--ob-text-subtle)] focus:border-[var(--ob-primary)]"
              />
              <span className="text-[11px] text-[var(--ob-text-subtle)]">
                Updated {formatRelativeTime(idea.updatedAt)}
                {idea.createdAt && ` · Created ${formatDateLabel(idea.createdAt)}`}
              </span>
            </div>
            <div className="flex items-center gap-2">
              {savedAt && !dirty && (
                <span className="text-xs text-[var(--ob-success)]">Saved</span>
              )}
              <button
                type="button"
                onClick={save}
                disabled={busy || !dirty}
                className="rounded-xl bg-[var(--ob-primary)] px-4 py-2 text-sm font-semibold text-[var(--ob-on-primary)] transition-opacity hover:opacity-90 disabled:opacity-50"
              >
                {busy ? 'Saving…' : 'Save'}
              </button>
            </div>
          </div>
        </div>
      )}

      {idea.isPublic && (
        <NoteComments noteId={idea.id} signedIn comments={comments} />
      )}
    </div>
  )
}
