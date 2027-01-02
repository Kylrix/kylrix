import { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react'
import { ogImageUrl, pageHead, plainExcerpt } from '../lib/site-meta'
import type { FormEvent } from 'react'
import { createFileRoute, redirect } from '@tanstack/react-router'
import { ArrowLeft, BarChart3, CheckCircle2, FileSpreadsheet, Pencil, RotateCcw } from 'lucide-react'
import { SharedPageShell, SharedUnavailable } from '../components/share/SharedPageShell'
import { SharedWorkspaceBar } from '../components/share/SharedWorkspaceBar'
import type { FormField, PollResults, PublicFormSubmission } from '../server/forms'
import {
  getFormDetail,
  getPublicForm,
  getPublicFormSubmission,
  submitFormResponse,
} from '../server/forms'
import { listObjectComments } from '../server/comments'
import type { NoteComment } from '../server/comments'
import { getCurrentSession } from '../server/session'
import { MarkdownContent } from '../components/markdown/MarkdownContent'
import { FormAnswerControl } from '../components/forms/FormAnswerControl'
import {
  getFormVisitorId,
  readLocalFormSubmission,
  writeLocalFormSubmission,
} from '../lib/local-first/form-visitor'

const ObjectComments = lazy(() =>
  import('../components/comments/ObjectComments').then((module) => ({
    default: module.ObjectComments,
  })),
)

export const Route = createFileRoute('/form/$id')({
  loader: async ({ params }) => {
    const user = await getCurrentSession().catch(() => null)
    if (user) {
      const ownForm = await getFormDetail({ data: { id: params.id } }).catch(() => null)
      if (ownForm) throw redirect({ to: '/forms/$id', params: { id: params.id } })
    }
    const form = await getPublicForm({ data: { id: params.id } }).catch(() => null)
    return { form }
  },
  head: ({ loaderData, params }) => {
    const form = loaderData?.form ?? null
    const isPoll = Boolean(form?.isPoll)
    const title = form?.title || (isPoll ? 'Poll' : 'Form')
    return pageHead({
      title: `${title} · Kylrix`,
      description: plainExcerpt(
        form?.description,
        isPoll ? 'Vote in this live poll on Kylrix.' : 'A public form on Kylrix.',
        160,
      ),
      path: `/form/${params.id}`,
      image: ogImageUrl({ kind: 'form', id: params.id, version: form?.updatedAt }),
      imageAlt: isPoll ? `${title} — live poll on Kylrix` : title,
      type: 'article',
    })
  },
  component: PublicFormPage,
})

function PublicFormPage() {
  const { form } = Route.useLoaderData()
  const [signedIn, setSignedIn] = useState(false)
  const [comments, setComments] = useState<NoteComment[]>([])
  const [mounted, setMounted] = useState(false)
  const [answers, setAnswers] = useState<Partial<Record<string, string>>>({})
  const answersRef = useRef<Partial<Record<string, string>>>({})
  const [step, setStep] = useState(0)
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)
  const [alreadySubmitted, setAlreadySubmitted] = useState(false)
  const [wasUpdated, setWasUpdated] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [submission, setSubmission] = useState<{ id: string; answers: Record<string, string> } | null>(
    null,
  )
  const [error, setError] = useState<string | null>(null)
  const [results, setResults] = useState<PollResults>(form?.results ?? {})
  const visitorIdRef = useRef('')

  const fields = useMemo(() => form?.fields ?? [], [form?.fields])
  const current = fields.at(step)!

  useEffect(() => {
    setMounted(true)
  }, [])

  useEffect(() => {
    if (!form) return
    let cancelled = false
    void Promise.all([
      getCurrentSession().catch(() => null),
      listObjectComments({ data: { targetType: 'form', targetId: form.id } }).catch(() => []),
    ]).then(([user, loadedComments]) => {
      if (cancelled) return
      setSignedIn(Boolean(user))
      setComments(loadedComments)
    })
    return () => {
      cancelled = true
    }
  }, [form])

  useEffect(() => {
    if (!form || form.isClosed) return
    const activeForm = form
    let cancelled = false
    const isCancelled = () => cancelled
    void (async () => {
      const visitorId = await getFormVisitorId().catch(() => '')
      if (isCancelled()) return
      visitorIdRef.current = visitorId
      const local = await readLocalFormSubmission(activeForm.id).catch(() => null)
      let server: PublicFormSubmission | null = null
      let serverAvailable = false
      try {
        server = await getPublicFormSubmission({
          data: { formId: activeForm.id, visitorId: visitorId || undefined },
        })
        serverAvailable = true
      } catch {
        serverAvailable = false
      }
      if (isCancelled()) return
      const resolvedId = serverAvailable ? server?.id ?? '' : local?.responseId ?? ''
      const resolvedAnswers = (serverAvailable ? server?.answers : local?.answers) ?? {}
      if (!resolvedId) return
      const normalized = { id: resolvedId, answers: resolvedAnswers }
      setSubmission(normalized)
      if (serverAvailable && server) {
        void writeLocalFormSubmission({
          formId: activeForm.id,
          responseId: server.id,
          answers: normalized.answers,
          submittedAt: server.createdAt,
        }).catch(() => {})
      }
      const canEdit =
        activeForm.allowResponseEdit !== false &&
        (serverAvailable ? Boolean(server?.canEdit) : true)
      if (!activeForm.allowMultipleSubmissions) {
        if (canEdit) {
          answersRef.current = normalized.answers
          setAnswers(normalized.answers)
          setEditingId(normalized.id)
          setStep(0)
        } else {
          setAlreadySubmitted(true)
          setDone(true)
        }
      }
    })()
    return () => {
      cancelled = true
    }
  }, [form])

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
  const isPoll = Boolean(form.isPoll)
  const showPublicResults = isPoll && Boolean(form.pollPublicVotes)
  const allowEdit = form.allowResponseEdit !== false
  const allowMultiple = Boolean(form.allowMultipleSubmissions)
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

  const startEditing = (target: { id: string; answers: Record<string, string> } | null) => {
    if (!target) return
    answersRef.current = target.answers
    setAnswers(target.answers)
    setEditingId(target.id)
    setStep(0)
    setDone(false)
    setAlreadySubmitted(false)
    setError(null)
    setWasUpdated(false)
  }

  const cancelEditing = () => {
    setEditingId(null)
    setError(null)
    if (allowMultiple) {
      answersRef.current = {}
      setAnswers({})
      setStep(0)
      setDone(false)
      return
    }
    if (submission) {
      answersRef.current = submission.answers
      setAnswers(submission.answers)
    }
    setAlreadySubmitted(true)
    setDone(true)
  }

  const startAnotherResponse = () => {
    answersRef.current = {}
    setAnswers({})
    setStep(0)
    setDone(false)
    setAlreadySubmitted(false)
    setEditingId(null)
    setError(null)
    setWasUpdated(false)
  }

  const submitAll = async () => {
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      const visitorId = visitorIdRef.current || (await getFormVisitorId().catch(() => ''))
      visitorIdRef.current = visitorId
      const response = await submitFormResponse({
        data: {
          formId: form.id,
          answers: answersRef.current as Record<string, string>,
          visitorId: visitorId || undefined,
          ...(editingId ? { responseId: editingId } : {}),
        },
      })
      if ('results' in response) {
        const nextResults = response.results
        if (nextResults) setResults(nextResults)
      }
      if ('alreadySubmitted' in response && response.alreadySubmitted) {
        setAlreadySubmitted(true)
        setEditingId(null)
        setDone(true)
        return
      }
      if ('responseId' in response && response.responseId) {
        const saved = { id: response.responseId, answers: response.answers }
        setSubmission(saved)
        setWasUpdated(Boolean(response.updated))
        setEditingId(null)
        setAlreadySubmitted(false)
        setDone(true)
        void writeLocalFormSubmission({
          formId: form.id,
          responseId: saved.id,
          answers: saved.answers,
        }).catch(() => {})
      } else {
        setDone(true)
      }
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
    setError(null)
    setStep((prev) => Math.max(0, prev - 1))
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
          <div className="rounded-[28px] border border-[var(--ob-border)] bg-[var(--ob-surface)] p-8 text-center sm:p-10">
            <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border-2 border-[var(--ob-border)] bg-[var(--ob-canvas)] text-white">
              <FileSpreadsheet size={22} />
            </span>
            <h1 className="mt-4 text-2xl font-extrabold tracking-tight text-white [font-family:var(--font-display)]">
              {isPoll ? 'This poll is closed' : 'This form is closed'}
            </h1>
            <p className="mx-auto mt-2 max-w-sm text-sm leading-6 text-white">
              {isPoll
                ? 'The owner is no longer accepting votes.'
                : 'The owner is no longer accepting responses.'}
            </p>
            {showPublicResults && (
              <div className="mt-6 text-left">
                <PollResultsView fields={fields} results={results} />
              </div>
            )}
          </div>
        ) : done ? (
          <div className="rounded-[28px] border border-[var(--ob-border)] bg-[var(--ob-surface)] p-8 text-center sm:p-10">
            <span
              className={`mx-auto flex h-16 w-16 items-center justify-center rounded-full border-2 text-white ${
                alreadySubmitted
                  ? 'border-amber-500/40 bg-amber-500/10'
                  : 'border-emerald-500/40 bg-emerald-500/10'
              }`}
            >
              <CheckCircle2 size={30} />
            </span>
            <h1 className="mt-5 text-3xl font-extrabold tracking-tight text-white [font-family:var(--font-display)]">
              {alreadySubmitted
                ? "You've already responded"
                : wasUpdated
                  ? isPoll
                    ? 'Vote updated'
                    : 'Response updated'
                  : isPoll
                    ? 'Thanks for voting'
                    : "Thanks — you're all set"}
            </h1>
            <p className="mx-auto mt-2 max-w-sm text-sm leading-6 text-white">
              {alreadySubmitted
                ? isPoll
                  ? `A vote from this account or device is already recorded for ${form.title}.`
                  : `A response from this account or device is already recorded for ${form.title}.`
                : wasUpdated
                  ? isPoll
                    ? `Your vote in ${form.title} was updated.`
                    : `Your response to ${form.title} was updated.`
                  : isPoll
                    ? `Your vote in ${form.title} was saved.`
                    : `Your response to ${form.title} was saved.`}
            </p>
            {showPublicResults && (
              <div className="mt-6 text-left">
                <PollResultsView fields={fields} results={results} />
              </div>
            )}
            {(allowEdit || allowMultiple) && submission && (
              <div className="mt-6 flex flex-col gap-2 text-left">
                {allowEdit && (
                  <button
                    type="button"
                    onClick={() => startEditing(submission)}
                    className="flex w-full items-center gap-3 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-4 py-3.5 text-left transition-colors hover:border-[var(--ob-border-strong)]"
                  >
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] text-white">
                      <Pencil size={15} />
                    </span>
                    <span className="min-w-0">
                      <span className="block text-sm font-bold text-white">Edit submission</span>
                      <span className="block text-xs leading-5 text-white">
                        Review and update your {isPoll ? 'vote' : 'answers'} anytime.
                      </span>
                    </span>
                  </button>
                )}
                {allowMultiple && (
                  <button
                    type="button"
                    onClick={startAnotherResponse}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#6366F1] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#5254E8]"
                  >
                    <RotateCcw size={14} />
                    {isPoll ? 'Vote again' : 'Submit another response'}
                  </button>
                )}
              </div>
            )}
            {(allowEdit || allowMultiple) && !submission && allowMultiple && (
              <div className="mt-6 flex justify-center">
                <button
                  type="button"
                  onClick={startAnotherResponse}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#6366F1] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#5254E8]"
                >
                  <RotateCcw size={14} />
                  {isPoll ? 'Vote again' : 'Submit another response'}
                </button>
              </div>
            )}
          </div>
        ) : total === 0 ? (
          <div className="rounded-[28px] border border-[var(--ob-border)] bg-[var(--ob-surface)] p-8 text-center sm:p-10">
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
            {editingId && (
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#6366F1]/35 bg-[#6366F1]/10 px-4 py-3">
                <div className="flex items-center gap-2.5">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-[#6366F1]/35 bg-[var(--ob-surface)] text-white">
                    <Pencil size={14} />
                  </span>
                  <div>
                    <p className="text-xs font-bold text-white">Editing your submission</p>
                    <p className="text-[11px] leading-4 text-white">
                      Update your answers and save when you&apos;re done.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={cancelEditing}
                  className="rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-3 py-2 text-xs font-semibold text-white transition-colors hover:border-[var(--ob-border-strong)]"
                >
                  Cancel
                </button>
              </div>
            )}
            {!editingId && submission && allowEdit && (
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-4 py-3">
                <p className="text-xs font-semibold text-white">
                  You already have a saved response.
                </p>
                <button
                  type="button"
                  onClick={() => startEditing(submission)}
                  className="rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 py-2 text-xs font-semibold text-white transition-colors hover:border-[var(--ob-border-strong)]"
                >
                  Edit submission
                </button>
              </div>
            )}
            <div className="mb-4 flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={goBack}
                disabled={step === 0}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-3 py-2 text-xs font-semibold text-white transition-colors hover:border-[var(--ob-border-strong)] disabled:invisible"
              >
                <ArrowLeft size={14} />
                Back
              </button>
              <span className="font-mono text-[11px] font-bold uppercase tracking-[0.16em] text-white">
                {step + 1} of {total}
              </span>
              <span className="w-[70px]" aria-hidden="true" />
            </div>

            <div className="rounded-[28px] border border-[var(--ob-border)] bg-[var(--ob-surface)] p-5 shadow-[0_24px_60px_-24px_rgba(0,0,0,0.9)] sm:p-8">
              {step === 0 && (
                <div className="mb-6 border-b border-[var(--ob-border)] pb-5">
                  {isPoll && (
                    <span className="mb-3 inline-flex items-center gap-1.5 rounded-full border border-[#6366F1]/35 bg-[#6366F1]/15 px-2.5 py-1 font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-white">
                      {form.pollPublicVotes ? 'Poll · Public votes' : 'Poll'}
                    </span>
                  )}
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

              <FieldBlock
                field={current}
                value={answers[current.id] ?? ''}
                onChange={(value) => {
                  setAnswer(current.id, value)
                  if (error) setError(null)
                }}
              />

              {error && (
                <p className="mt-4 rounded-xl border border-red-500/40 bg-red-500/10 px-3.5 py-2.5 text-sm text-white">
                  {error}
                </p>
              )}

              <div className="mt-7 flex items-center justify-between gap-3">
                <span className="text-[11px] font-medium text-white">
                  {current.required ? 'Required question' : 'Optional question'}
                </span>
                <button
                  type="submit"
                  disabled={busy}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#6366F1] px-5 py-2.5 text-sm font-bold text-white transition-colors hover:bg-[#5254E8] disabled:opacity-50"
                >
                  {busy
                    ? 'Saving…'
                    : step >= total - 1
                      ? editingId
                        ? isPoll
                          ? 'Update vote'
                          : 'Update response'
                        : isPoll
                          ? 'Vote'
                          : 'Submit'
                      : 'Continue'}
                </button>
              </div>
            </div>
          </form>
        )}

        {mounted && !done && (
          <div className="mt-8">
            <Suspense fallback={null}>
              <ObjectComments
                targetType="form"
                targetId={form.id}
                signedIn={signedIn}
                comments={comments}
              />
            </Suspense>
          </div>
        )}

        <p className="mt-8 text-center font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-white">
          Powered by Kylrix
        </p>
      </div>
    </SharedPageShell>
  )
}

function PollResultsView({
  fields,
  results,
}: {
  fields: FormField[]
  results: PollResults
}) {
  const pollFields = fields.filter(
    (field) =>
      Object.hasOwn(results, field.id) &&
      (field.type === 'radio' || field.type === 'select'),
  )
  if (pollFields.length === 0) return null

  return (
    <div className="flex flex-col gap-4">
      <p className="inline-flex items-center gap-2 font-mono text-[11px] font-bold uppercase tracking-[0.14em] text-white">
        <BarChart3 size={14} />
        Results
      </p>
      {pollFields.map((field) => {
        const counts = results[field.id] ?? {}
        const total = Object.values(counts).reduce(
          (sum, count) => sum + (Number(count) || 0),
          0,
        )
        const options =
          field.options.length > 0 ? field.options : Object.keys(counts)
        return (
          <div
            key={field.id}
            className="rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] p-4"
          >
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <p className="text-sm font-bold text-white">{field.label}</p>
              <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-white">
                {total} {total === 1 ? 'vote' : 'votes'}
              </span>
            </div>
            <div className="mt-3 flex flex-col gap-2.5">
              {options.map((option) => {
                const count = Number(counts[option] ?? 0)
                const pct = total > 0 ? Math.round((count / total) * 100) : 0
                return (
                  <div key={option} className="flex flex-col gap-1">
                    <div className="flex items-center justify-between gap-3 text-xs font-semibold text-white">
                      <span className="min-w-0 break-words">{option}</span>
                      <span className="shrink-0 font-mono text-[11px] text-white">
                        {count} · {pct}%
                      </span>
                    </div>
                    <div className="h-2 overflow-hidden rounded-full border border-[var(--ob-border)] bg-[var(--ob-surface)]">
                      <div
                        className="h-full rounded-full bg-[#6366F1] transition-[width] duration-300"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        )
      })}
    </div>
  )
}

function FieldBlock({
  field,
  value,
  onChange,
}: {
  field: FormField
  value: string
  onChange: (value: string) => void
}) {
  return (
    <div className="flex flex-col gap-3">
      <label className="text-lg font-bold leading-snug text-white [font-family:var(--font-display)] sm:text-xl">
        {field.label}
        {field.required && <span className="ml-1 text-white">*</span>}
      </label>
      <FormAnswerControl field={field} value={value} onChange={onChange} />
    </div>
  )
}
