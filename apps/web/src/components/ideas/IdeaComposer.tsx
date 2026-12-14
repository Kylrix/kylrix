import { useState } from 'react'
import { useRouter } from '@tanstack/react-router'
import { Panel } from '../shell/Panel'
import { createIdea } from '../../server/ideas'
import type { Idea } from '../../server/ideas'
import { buildLocalIdea, saveLocalIdea } from '../../lib/offline/idea-store'

export function IdeaComposer({
  open,
  onClose,
  workspaceId,
  signedIn,
  onLocalSaved,
}: {
  open: boolean
  onClose: () => void
  workspaceId: string | null
  signedIn: boolean
  onLocalSaved?: (idea: Idea) => void
}) {
  const router = useRouter()
  const [title, setTitle] = useState('')
  const [content, setContent] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (busy) return
    setError(null)
    setBusy(true)
    try {
      if (!signedIn) {
        const idea = buildLocalIdea({ title, content, workspaceId })
        await saveLocalIdea(idea)
        onLocalSaved?.(idea)
      } else {
        try {
          await createIdea({ data: { title, content, workspaceId } })
          await router.invalidate()
        } catch {
          const idea = buildLocalIdea({ title, content, workspaceId })
          await saveLocalIdea(idea)
          onLocalSaved?.(idea)
        }
      }
      setTitle('')
      setContent('')
      onClose()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not save the idea')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Panel
      open={open}
      onClose={() => {
        if (!busy) onClose()
      }}
      title="New idea"
      width={440}
    >
      <form onSubmit={submit} className="flex flex-col p-4">
        <input
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          placeholder="Title"
          autoFocus
          maxLength={206}
          className="rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3.5 py-2.5 text-sm text-[var(--ob-text-strong)] outline-none placeholder:text-[var(--ob-text-subtle)] focus:border-[var(--ob-primary)]"
        />
        <textarea
          value={content}
          onChange={(event) => setContent(event.target.value)}
          placeholder="Write it down before it disappears…"
          rows={7}
          className="mt-3 min-h-[160px] resize-y rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3.5 py-2.5 text-sm leading-6 text-[var(--ob-text)] outline-none placeholder:text-[var(--ob-text-subtle)] focus:border-[var(--ob-primary)]"
        />

        {!signedIn && (
          <p className="mt-3 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 py-2 text-xs text-[var(--ob-text-muted)]">
            This idea saves on this device first. Sign in whenever you want it to sync everywhere.
          </p>
        )}

        {error && (
          <p className="mt-3 rounded-xl border border-[var(--ob-danger)]/40 bg-[var(--ob-danger-soft)] px-3 py-2 text-sm text-[var(--ob-danger)]">
            {error}
          </p>
        )}

        <div className="mt-4 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="rounded-xl px-3.5 py-2 text-sm font-medium text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)] disabled:opacity-60"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={busy || (!title.trim() && !content.trim())}
            className="rounded-xl bg-[var(--ob-primary)] px-4 py-2 text-sm font-semibold text-[var(--ob-on-primary)] transition-opacity hover:opacity-90 disabled:opacity-50"
          >
            {busy ? 'Saving…' : 'Save idea'}
          </button>
        </div>
      </form>
    </Panel>
  )
}
