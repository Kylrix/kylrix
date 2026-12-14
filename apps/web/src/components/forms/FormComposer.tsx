import { useState } from 'react'
import { useRouter } from '@tanstack/react-router'
import { Panel } from '../shell/Panel'
import { createForm } from '../../server/forms'
import { buildLocalForm, saveLocalForm } from '../../lib/offline/form-store'
import type { LocalForm } from '../../lib/offline/form-store'

export function FormComposer({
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
  onLocalSaved?: (form: LocalForm) => void
}) {
  const router = useRouter()
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [questions, setQuestions] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const fields = questions
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (busy) return
    setError(null)
    setBusy(true)
    try {
      if (!signedIn) {
        const saved = buildLocalForm({ title, description, fields, workspaceId })
        await saveLocalForm(saved)
        onLocalSaved?.(saved)
      } else {
        try {
          await createForm({ data: { title, description, fields, workspaceId } })
          await router.invalidate()
        } catch {
          const saved = buildLocalForm({ title, description, fields, workspaceId })
          await saveLocalForm(saved)
          onLocalSaved?.(saved)
        }
      }
      setTitle('')
      setDescription('')
      setQuestions('')
      onClose()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not save the form')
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
      title="New form"
      width={440}
    >
      <form onSubmit={submit} className="flex flex-col p-4">
        <input
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          placeholder="Form title"
          autoFocus
          maxLength={200}
          className="rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3.5 py-2.5 text-sm text-[var(--ob-text-strong)] outline-none placeholder:text-[var(--ob-text-subtle)] focus:border-[var(--ob-primary)]"
        />
        <textarea
          value={description}
          onChange={(event) => setDescription(event.target.value)}
          placeholder="A short description people see before they start"
          rows={2}
          className="mt-3 resize-y rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3.5 py-2.5 text-sm leading-6 text-[var(--ob-text)] outline-none placeholder:text-[var(--ob-text-subtle)] focus:border-[var(--ob-primary)]"
        />
        <textarea
          value={questions}
          onChange={(event) => setQuestions(event.target.value)}
          placeholder={'One question per line\nYour name\nWhat are you building?\nHow can we help?'}
          rows={6}
          className="mt-3 min-h-[140px] resize-y rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3.5 py-2.5 text-sm leading-6 text-[var(--ob-text)] outline-none placeholder:text-[var(--ob-text-subtle)] focus:border-[var(--ob-primary)]"
        />
        <p className="mt-1.5 text-[11px] text-[var(--ob-text-subtle)]">
          {fields.length} {fields.length === 1 ? 'question' : 'questions'} · the form starts as a
          draft you can publish later.
        </p>

        {!signedIn && (
          <p className="mt-3 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 py-2 text-xs text-[var(--ob-text-muted)]">
            This form saves on this device first. Sign in whenever you want it to sync everywhere.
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
            disabled={busy || !title.trim() || fields.length === 0}
            className="rounded-xl bg-[var(--ob-primary)] px-4 py-2 text-sm font-semibold text-[var(--ob-on-primary)] transition-opacity hover:opacity-90 disabled:opacity-50"
          >
            {busy ? 'Saving…' : 'Create form'}
          </button>
        </div>
      </form>
    </Panel>
  )
}
