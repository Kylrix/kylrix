import { useMemo, useRef, useState } from 'react'
import { ogImageUrl, pageHead, plainExcerpt } from '../lib/site-meta'
import type { FormEvent } from 'react'
import { createFileRoute } from '@tanstack/react-router'
import { ArrowLeft, Check, CheckCircle2, FileSpreadsheet, RotateCcw } from 'lucide-react'
import { ObjectComments } from '../components/comments/ObjectComments'
import { SharedPageShell, SharedUnavailable } from '../components/share/SharedPageShell'
import { SharedWorkspaceBar } from '../components/share/SharedWorkspaceBar'
import type { FormField } from '../server/forms'
import { getPublicForm, submitFormResponse } from '../server/forms'
import { listObjectComments } from '../server/comments'
import { getCurrentSession } from '../server/session'
import { MarkdownContent } from '../components/markdown/MarkdownContent'

export const Route = createFileRoute('/form/$id')({
  loader: async ({ params }) => {
    const [user, form] = await Promise.all([
      getCurrentSession().catch(() => null),
      getPublicForm({ data: { id: params.id } }).catch(() => null),
    ])
    const comments = form
      ? await listObjectComments({ data: { targetType: 'form', targetId: form.id } }).catch(() => [])
      : []
    return { signedIn: Boolean(user), form, comments }
  },
  head: ({ loaderData, params }) => {
    const form = loaderData?.form ?? null
    const title = form?.title || 'Form'
    return pageHead({
      title: `${title} · Kylrix`,
      description: plainExcerpt(form?.description, 'A public form on Kylrix.', 160),
      path: `/form/${params.id}`,
      image: ogImageUrl({ kind: 'form', id: params.id }),
      imageAlt: title,
      type: 'article',
    })
  },
  component: PublicFormPage,
})

function isChoiceField(field: FormField) {
  return (field.type === 'radio' || field.type === 'select') && field.options.length > 0
}

function isMultiField(field: FormField) {
  return field.type === 'checkbox' && field.options.length > 0
}

function PublicFormPage() {
  const { signedIn, form, comments } = Route.useLoaderData()
  const [answers, setAnswers] = useState<Partial<Record<string, string>>>({})
  const answersRef = useRef<Partial<Record<string, string>>>({})
  const [step, setStep] = useState(0)
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const advanceTimer = useRef<number | null>(null)

  const fields = useMemo(() => form?.fields ?? [], [form?.fields])
  const current = fields.at(step)!

  if (!form) {
    return (
      <SharedPageShell signedIn={signedIn}>
        <SharedUnavailable
          icon={<FileSpreadsheet size={22} />}
          title="This form is not open"
          description="It may be a draft, closed, or the link is wrong."
        />
      </SharedPageShell>
    )
  }

  const total = fields.length
  const progress = done || total === 0 ? 100 : Math.round(((step + 1) / total) * 100)

  const setAnswer = (fieldId: string, value: string) => {
    const next = { ...answersRef.current, [fieldId]: value }
    answersRef.current = next
    setAnswers(next)
  }

  const validateCurrent = (): boolean => {
    const value = (answers[current.id] ?? '').trim()
    if (current.required && !value) {
      setError(`Please answer “${current.label}”`)
      return false
    }
    setError(null)
    return true
  }

  const submitAll = async () => {
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      await submitFormResponse({
        data: { formId: form.id, answers: answersRef.current as Record<string, string> },
      })
      setDone(true)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not submit the form')
    } finally {
      setBusy(false)
    }
  }

  const goNext = () => {
    if (!validateCurrent()) return
    if (step >= total - 1) {
      void submitAll()
      return
    }
    setStep((prev) => Math.min(total - 1, prev + 1))
  }

  const goBack = () => {
    if (advanceTimer.current) window.clearTimeout(advanceTimer.current)
    setError(null)
    setStep((prev) => Math.max(0, prev - 1))
  }

  const queueAdvance = () => {
    if (advanceTimer.current) window.clearTimeout(advanceTimer.current)
    advanceTimer.current = window.setTimeout(() => {
      advanceTimer.current = null
      setError(null)
      if (step >= total - 1) {
        void submitAll()
      } else {
        setStep((prev) => Math.min(total - 1, prev + 1))
      }
    }, 320)
  }

  const onSubmit = (event: FormEvent) => {
    event.preventDefault()
    goNext()
  }

  return (
    <SharedPageShell signedIn={signedIn}>
      <div className="fixed inset-x-0 top-0 z-50 h-[3px] bg-[var(--ob-surface)]">
        <div
          className="h-full bg-[#6366F1] transition-[width] duration-300 ease-out"
          style={{ width: `${progress}%` }}
        />
      </div>

      <div className="mx-auto w-full max-w-2xl px-4 pb-12 pt-4 sm:px-6">
        <SharedWorkspaceBar
          objectType="form"
          signedIn={signedIn}
          itemData={{
            id: form.id,
            title: form.title,
            description: form.description,
            status: form.isClosed ? 'Closed' : 'Open',
            fields: fields.map((field, index) => ({
              label: `Question ${index + 1}`,
              value: field.label,
            })),
          }}
        />

        {form.isClosed ? (
          <div className="rounded-[28px] border border-white/[0.08] bg-[var(--ob-surface)] p-8 text-center sm:p-10">
            <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border-2 border-white/20 bg-[var(--ob-canvas)] text-white">
              <FileSpreadsheet size={22} />
            </span>
            <h1 className="mt-4 text-2xl font-extrabold tracking-tight text-white [font-family:var(--font-display)]">
              This form is closed
            </h1>
            <p className="mx-auto mt-2 max-w-sm text-sm leading-6 text-white">
              The owner is no longer accepting responses.
            </p>
          </div>
        ) : done ? (
          <div className="rounded-[28px] border border-white/[0.08] bg-[var(--ob-surface)] p-8 text-center sm:p-10">
            <span className="mx-auto flex h-16 w-16 items-center justify-center rounded-full border-2 border-emerald-500/40 bg-emerald-500/10 text-white">
              <CheckCircle2 size={30} />
            </span>
            <h1 className="mt-5 text-3xl font-extrabold tracking-tight text-white [font-family:var(--font-display)]">
              Thanks — you&apos;re all set
            </h1>
            <p className="mx-auto mt-2 max-w-sm text-sm leading-6 text-white">
              Your response to {form.title} was saved.
            </p>
            <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => {
                  answersRef.current = {}
                  setAnswers({})
                  setStep(0)
                  setDone(false)
                  setError(null)
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#6366F1] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#5254E8]"
              >
                <RotateCcw size={14} />
                Submit another response
              </button>
            </div>
          </div>
        ) : total === 0 ? (
          <div className="rounded-[28px] border border-white/[0.08] bg-[var(--ob-surface)] p-8 text-center sm:p-10">
            <h1 className="text-3xl font-extrabold tracking-tight text-white [font-family:var(--font-display)]">
              {form.title}
            </h1>
            {form.description && (
              <MarkdownContent
                content={form.description}
                className="mx-auto mt-3 max-w-lg text-sm leading-6 text-white"
              />
            )}
            <p className="mt-6 text-sm text-white">This form has no questions yet.</p>
          </div>
        ) : (
          <form onSubmit={onSubmit}>
            <div className="mb-4 flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={goBack}
                disabled={step === 0}
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/20 bg-[var(--ob-surface)] px-3 py-2 text-xs font-semibold text-white transition-colors hover:border-white/40 disabled:invisible"
              >
                <ArrowLeft size={14} />
                Back
              </button>
              <span className="font-mono text-[11px] font-bold uppercase tracking-[0.16em] text-white">
                {step + 1} of {total}
              </span>
              <span className="w-[70px]" aria-hidden="true" />
            </div>

            <div className="rounded-[28px] border border-white/[0.08] bg-[var(--ob-surface)] p-5 shadow-[0_24px_60px_-24px_rgba(0,0,0,0.9)] sm:p-8">
              {step === 0 && (
                <div className="mb-6 border-b border-white/[0.08] pb-5">
                  <h1 className="break-words text-3xl font-extrabold leading-tight tracking-tight text-white [font-family:var(--font-display)] sm:text-[2.6rem]">
                    {form.title}
                  </h1>
                  {form.description && (
                    <MarkdownContent
                      content={form.description}
                      className="mt-3 text-sm leading-6 text-white"
                    />
                  )}
                </div>
              )}

              {current && (
                <FieldBlock
                  field={current}
                  value={answers[current.id] ?? ''}
                  onChange={(value) => {
                    setAnswer(current.id, value)
                    if (error) setError(null)
                  }}
                  onChoose={(value) => {
                    setAnswer(current.id, value)
                    setError(null)
                    queueAdvance()
                  }}
                />
              )}

              {error && (
                <p className="mt-4 rounded-xl border border-red-500/40 bg-red-500/10 px-3.5 py-2.5 text-sm text-white">
                  {error}
                </p>
              )}

              <div className="mt-7 flex items-center justify-between gap-3">
                <span className="text-[11px] font-medium text-white">
                  {current?.required ? 'Required question' : 'Optional question'}
                </span>
                <button
                  type="submit"
                  disabled={busy}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#6366F1] px-5 py-2.5 text-sm font-bold text-white transition-colors hover:bg-[#5254E8] disabled:opacity-50"
                >
                  {busy ? 'Sending…' : step >= total - 1 ? 'Submit' : 'Continue'}
                </button>
              </div>
            </div>
          </form>
        )}

        {!done && (
          <div className="mt-8">
            <ObjectComments
              targetType="form"
              targetId={form.id}
              signedIn={signedIn}
              comments={comments}
            />
          </div>
        )}

        <p className="mt-8 text-center font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-white">
          Powered by Kylrix
        </p>
      </div>
    </SharedPageShell>
  )
}

function FieldBlock({
  field,
  value,
  onChange,
  onChoose,
}: {
  field: FormField
  value: string
  onChange: (value: string) => void
  onChoose: (value: string) => void
}) {
  const inputClass =
    'w-full rounded-2xl border border-white/[0.08] bg-[var(--ob-canvas)] px-4 py-3 text-[15px] text-white outline-none placeholder:text-[var(--ob-text-strong)] transition-colors focus:border-[#6366F1]'

  const selectedValues = isMultiField(field)
    ? value
        .split(',')
        .map((entry) => entry.trim())
        .filter(Boolean)
    : []

  return (
    <div className="flex flex-col gap-3">
      <label className="text-lg font-bold leading-snug text-white [font-family:var(--font-display)] sm:text-xl">
        {field.label}
        {field.required && <span className="ml-1 text-white">*</span>}
      </label>

      {isChoiceField(field) ? (
        <div className="flex flex-col gap-2.5">
          {field.options.map((option) => {
            const active = value === option
            return (
              <button
                key={option}
                type="button"
                onClick={() => onChoose(option)}
                className={`flex items-center gap-3 rounded-2xl border px-4 py-3.5 text-left text-sm font-semibold transition-all ${
                  active
                    ? 'border-[#6366F1] bg-[#6366F1]/10 text-white'
                    : 'border-white/[0.08] bg-[var(--ob-canvas)] text-white hover:border-white/25'
                }`}
              >
                <span
                  className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 ${
                    active ? 'border-[#6366F1] bg-[#6366F1]' : 'border-white/30'
                  }`}
                >
                  {active && <span className="h-2 w-2 rounded-full bg-[var(--ob-on-primary)]" />}
                </span>
                <span className="min-w-0 flex-1 break-words">{option}</span>
              </button>
            )
          })}
        </div>
      ) : isMultiField(field) ? (
        <div className="flex flex-col gap-2.5">
          {field.options.map((option) => {
            const active = selectedValues.includes(option)
            return (
              <button
                key={option}
                type="button"
                onClick={() => {
                  const next = active
                    ? selectedValues.filter((entry) => entry !== option)
                    : [...selectedValues, option]
                  onChange(next.join(', '))
                }}
                className={`flex items-center gap-3 rounded-2xl border px-4 py-3.5 text-left text-sm font-semibold transition-all ${
                  active
                    ? 'border-[#6366F1] bg-[#6366F1]/10 text-white'
                    : 'border-white/[0.08] bg-[var(--ob-canvas)] text-white hover:border-white/25'
                }`}
              >
                <span
                  className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border-2 ${
                    active ? 'border-[#6366F1] bg-[#6366F1] text-white' : 'border-white/30'
                  }`}
                >
                  {active && <Check size={13} strokeWidth={3} />}
                </span>
                <span className="min-w-0 flex-1 break-words">{option}</span>
              </button>
            )
          })}
        </div>
      ) : field.type === 'textarea' || field.type === 'long_text' ? (
        <textarea
          value={value}
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
              event.currentTarget.form?.requestSubmit()
            }
          }}
          rows={5}
          placeholder="Type your answer…"
          className={`${inputClass} resize-y leading-7`}
        />
      ) : (
        <input
          type={
            field.type === 'email'
              ? 'email'
              : field.type === 'number'
                ? 'number'
                : field.type === 'date'
                  ? 'date'
                  : field.type === 'url'
                    ? 'url'
                    : 'text'
          }
          value={value}
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault()
              event.currentTarget.form?.requestSubmit()
            }
          }}
          placeholder="Type your answer…"
          className={inputClass}
        />
      )}
    </div>
  )
}
