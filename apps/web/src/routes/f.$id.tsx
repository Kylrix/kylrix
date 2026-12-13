import { useState } from 'react'
import { createFileRoute, Link } from '@tanstack/react-router'
import { CheckCircle2, FileSpreadsheet } from 'lucide-react'
import { ObjectComments } from '../components/comments/ObjectComments'
import { listObjectComments } from '../server/comments'
import type { FormField } from '../server/forms'
import { getPublicForm, submitFormResponse } from '../server/forms'
import { getCurrentSession } from '../server/session'

export const Route = createFileRoute('/f/$id')({
  loader: async ({ params }) => {
    const [user, form] = await Promise.all([
      getCurrentSession(),
      getPublicForm({ data: { id: params.id } }),
    ])
    const comments = form
      ? await listObjectComments({ data: { targetType: 'form', targetId: form.id } })
      : []
    return { signedIn: Boolean(user), form, comments }
  },
  component: PublicFormPage,
})

function PublicFormPage() {
  const { signedIn, form, comments } = Route.useLoaderData()
  const [answers, setAnswers] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const setAnswer = (fieldId: string, value: string) => {
    setAnswers((prev) => ({ ...prev, [fieldId]: value }))
  }

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!form || busy) return
    setBusy(true)
    setError(null)
    try {
      await submitFormResponse({ data: { formId: form.id, answers } })
      setDone(true)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not submit the form')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="min-h-dvh bg-[var(--ob-canvas)] text-[var(--ob-text)]">
      <header className="border-b border-[var(--ob-border)] bg-[var(--ob-panel)]">
        <div className="mx-auto flex h-14 w-full max-w-2xl items-center justify-between px-4 sm:px-6">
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

      <main className="mx-auto w-full max-w-2xl px-4 py-8 sm:px-6 md:py-12">
        {!form ? (
          <div className="rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-8 text-center">
            <FileSpreadsheet size={22} className="mx-auto text-[var(--ob-text-subtle)]" />
            <h1 className="mt-3 text-lg font-semibold text-[var(--ob-text-strong)]">
              This form is not open
            </h1>
            <p className="mx-auto mt-1 max-w-sm text-sm text-[var(--ob-text-muted)]">
              It may be a draft, closed, or the link is wrong.
            </p>
          </div>
        ) : done ? (
          <div className="rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-8 text-center">
            <CheckCircle2 size={26} className="mx-auto text-[var(--ob-success)]" />
            <h1 className="mt-3 text-lg font-semibold text-[var(--ob-text-strong)]">
              Response received
            </h1>
            <p className="mx-auto mt-1 max-w-sm text-sm text-[var(--ob-text-muted)]">
              Thanks! Your answers were saved.
            </p>
          </div>
        ) : form.isClosed ? (
          <div className="rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-8 text-center">
            <FileSpreadsheet size={22} className="mx-auto text-[var(--ob-text-subtle)]" />
            <h1 className="mt-3 text-lg font-semibold text-[var(--ob-text-strong)]">
              This form is closed
            </h1>
            <p className="mx-auto mt-1 max-w-sm text-sm text-[var(--ob-text-muted)]">
              The owner is no longer accepting responses.
            </p>
          </div>
        ) : (
          <form
            onSubmit={submit}
            className="rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-6 sm:p-8"
          >
            <h1 className="text-2xl font-semibold tracking-tight text-[var(--ob-text-strong)]">
              {form.title}
            </h1>
            {form.description && (
              <p className="mt-2 text-sm leading-6 text-[var(--ob-text-muted)]">{form.description}</p>
            )}

            <div className="mt-6 flex flex-col gap-5">
              {form.fields.map((field) => (
                <FieldInput
                  key={field.id}
                  field={field}
                  value={answers[field.id] ?? ''}
                  onChange={(value) => setAnswer(field.id, value)}
                />
              ))}
            </div>

            {error && (
              <p className="mt-4 rounded-xl border border-[var(--ob-danger)]/40 bg-[var(--ob-danger-soft)] px-3 py-2 text-sm text-[var(--ob-danger)]">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={busy}
              className="mt-6 w-full rounded-xl bg-[var(--ob-primary)] px-4 py-2.5 text-sm font-semibold text-[var(--ob-on-primary)] transition-opacity hover:opacity-90 disabled:opacity-50"
            >
              {busy ? 'Sending…' : 'Submit'}
            </button>
          </form>
        )}

        {form && (
          <div className="mt-6">
            <ObjectComments
              targetType="form"
              targetId={form.id}
              signedIn={signedIn}
              comments={comments}
            />
          </div>
        )}
      </main>
    </div>
  )
}

function FieldInput({
  field,
  value,
  onChange,
}: {
  field: FormField
  value: string
  onChange: (value: string) => void
}) {
  const inputClass =
    'w-full rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3.5 py-2.5 text-sm text-[var(--ob-text)] outline-none placeholder:text-[var(--ob-text-subtle)] focus:border-[var(--ob-primary)]'

  const choices =
    field.type === 'radio' || field.type === 'select' || field.type === 'checkbox'
      ? field.options
      : []

  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-sm font-medium text-[var(--ob-text-strong)]">
        {field.label}
        {field.required && <span className="ml-1 text-[var(--ob-danger)]">*</span>}
      </span>

      {choices.length > 0 ? (
        <div className="flex flex-col gap-1.5">
          {choices.map((option) => (
            <label
              key={option}
              className="flex items-center gap-2 rounded-xl border border-[var(--ob-border)] px-3 py-2 text-sm text-[var(--ob-text)]"
            >
              <input
                type="radio"
                name={field.id}
                value={option}
                checked={value === option}
                onChange={() => onChange(option)}
                className="accent-[var(--ob-primary)]"
              />
              {option}
            </label>
          ))}
        </div>
      ) : field.type === 'textarea' || field.type === 'long_text' ? (
        <textarea
          value={value}
          onChange={(event) => onChange(event.target.value)}
          rows={4}
          className={`${inputClass} resize-y`}
        />
      ) : (
        <input
          type={field.type === 'email' ? 'email' : field.type === 'number' ? 'number' : 'text'}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          className={inputClass}
        />
      )}
    </label>
  )
}
