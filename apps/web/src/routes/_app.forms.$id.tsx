import { useMemo } from 'react'
import { createFileRoute, Link, useRouter } from '@tanstack/react-router'
import { ArrowLeft, FileSpreadsheet, Globe, GlobeLock, Trash2 } from 'lucide-react'
import { EmptyState, PageHeader } from '../components/shell/PageHeader'
import { formatDateLabel, formatRelativeTime } from '../lib/format'
import {
  deleteForm,
  getFormDetail,
  listFormResponses,
  setFormPublished,
} from '../server/forms'
import { getCurrentSession } from '../server/session'

export const Route = createFileRoute('/_app/forms/$id')({
  loader: async ({ params }) => {
    const user = await getCurrentSession()
    if (!user) return { signedIn: false, form: null, responses: [] }
    const form = await getFormDetail({ data: { id: params.id } })
    const responses = form ? await listFormResponses({ data: { formId: params.id } }) : []
    return { signedIn: true, form, responses }
  },
  component: FormDetailPage,
})

function FormDetailPage() {
  const { signedIn, form, responses } = Route.useLoaderData()
  const router = useRouter()

  const labelById = useMemo(() => {
    const map = new Map<string, string>()
    for (const field of form?.fields ?? []) map.set(field.id, field.label)
    return map
  }, [form])

  if (!signedIn) {
    return (
      <>
        <PageHeader title="Form" description="Questions and responses." />
        <EmptyState
          icon={<FileSpreadsheet size={22} />}
          title="Sign in to view this form"
          description="Forms are tied to your account."
          action={
            <Link
              to="/sign-in"
              className="rounded-xl bg-[var(--ob-primary)] px-4 py-2 text-sm font-semibold text-[var(--ob-on-primary)]"
            >
              Sign in
            </Link>
          }
        />
      </>
    )
  }

  if (!form) {
    return (
      <>
        <PageHeader title="Form not found" description="This form may have been moved to trash." />
        <Link
          to="/forms"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-[var(--ob-primary)] hover:underline"
        >
          <ArrowLeft size={14} />
          Back to forms
        </Link>
      </>
    )
  }

  const remove = async () => {
    await deleteForm({ data: { id: form.id } })
    await router.invalidate()
    await router.navigate({ to: '/forms' })
  }

  const togglePublished = async () => {
    await setFormPublished({ data: { id: form.id, published: !form.isPublished } })
    await router.invalidate()
  }

  return (
    <>
      <Link
        to="/forms"
        className="mb-4 inline-flex items-center gap-1.5 text-xs font-medium text-[var(--ob-text-muted)] hover:text-[var(--ob-text)]"
      >
        <ArrowLeft size={13} />
        All forms
      </Link>

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-xl font-semibold tracking-tight text-[var(--ob-text-strong)]">
            {form.title || 'Untitled form'}
          </h1>
          {form.description && (
            <p className="mt-1 max-w-2xl text-sm text-[var(--ob-text-muted)]">{form.description}</p>
          )}
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => void togglePublished()}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors ${
              form.isPublished
                ? 'border-[var(--ob-primary)] bg-[var(--ob-chip)] text-[var(--ob-primary)]'
                : 'border-[var(--ob-border)] text-[var(--ob-text-muted)] hover:border-[var(--ob-primary)] hover:text-[var(--ob-text-strong)]'
            }`}
          >
            {form.isPublished ? <GlobeLock size={13} /> : <Globe size={13} />}
            {form.isPublished ? 'Unpublish' : 'Publish'}
          </button>
          <button
            type="button"
            onClick={() => void remove()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--ob-border)] px-3 py-1.5 text-xs font-medium text-[var(--ob-text-muted)] transition-colors hover:border-[var(--ob-danger)]/40 hover:text-[var(--ob-danger)]"
          >
            <Trash2 size={13} />
            Move to trash
          </button>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-1.5">
        <span
          className={`rounded-full border px-2.5 py-0.5 text-[10px] font-medium uppercase ${
            form.isClosed
              ? 'border-[var(--ob-border)] text-[var(--ob-text-subtle)]'
              : form.isPublished
                ? 'border-[var(--ob-success)] text-[var(--ob-success)]'
                : 'border-[var(--ob-border)] text-[var(--ob-text-muted)]'
          }`}
        >
          {form.isClosed ? 'Closed' : form.isPublished ? 'Live' : 'Draft'}
        </span>
        <span className="rounded-full border border-[var(--ob-border)] px-2.5 py-0.5 text-[10px] font-medium text-[var(--ob-text-subtle)]">
          {form.fieldCount} {form.fieldCount === 1 ? 'field' : 'fields'}
        </span>
        <span className="rounded-full border border-[var(--ob-border)] px-2.5 py-0.5 text-[10px] font-medium text-[var(--ob-text-subtle)]">
          {form.responseCount} {form.responseCount === 1 ? 'response' : 'responses'}
        </span>
        <span className="text-[11px] text-[var(--ob-text-subtle)]">
          Updated {formatRelativeTime(form.updatedAt)}
        </span>
      </div>

      {form.isPublished && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--ob-primary)]/30 bg-[var(--ob-chip)] px-4 py-3">
          <p className="flex items-center gap-1.5 text-xs text-[var(--ob-text-muted)]">
            <Globe size={13} className="text-[var(--ob-primary)]" />
            Anyone with this link can fill out the form.
          </p>
          <Link
            to="/f/$id"
            params={{ id: form.id }}
            target="_blank"
            className="text-xs font-semibold text-[var(--ob-primary)] hover:underline"
          >
            Open public form
          </Link>
        </div>
      )}

      {form.fields.length > 0 && (
        <section className="mt-8">
          <h2 className="mb-3 text-xs font-semibold tracking-wider uppercase text-[var(--ob-text-subtle)]">
            Questions
          </h2>
          <ol className="flex flex-col gap-2">
            {form.fields.map((field, index) => (
              <li
                key={field.id || index}
                className="flex items-center gap-3 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-4 py-3"
              >
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--ob-chip)] text-[11px] font-semibold text-[var(--ob-text-subtle)]">
                  {index + 1}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-[var(--ob-text-strong)]">
                    {field.label}
                    {field.required && <span className="ml-1 text-[var(--ob-danger)]">*</span>}
                  </p>
                  {field.options.length > 0 && (
                    <p className="truncate text-xs text-[var(--ob-text-muted)]">
                      {field.options.join(' · ')}
                    </p>
                  )}
                </div>
                <span className="shrink-0 rounded-full border border-[var(--ob-border)] px-2 py-0.5 text-[10px] font-medium uppercase text-[var(--ob-text-subtle)]">
                  {field.type}
                </span>
              </li>
            ))}
          </ol>
        </section>
      )}

      <section className="mt-8">
        <h2 className="mb-3 text-xs font-semibold tracking-wider uppercase text-[var(--ob-text-subtle)]">
          Responses
        </h2>
        {responses.length === 0 ? (
          <EmptyState
            icon={<FileSpreadsheet size={22} />}
            title="No responses yet"
            description="Responses will appear here as people fill out the form."
          />
        ) : (
          <ul className="flex flex-col gap-3">
            {responses.map((response, index) => (
              <li
                key={response.id}
                className="rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-4"
              >
                <div className="mb-2 flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[var(--ob-text-strong)]">
                    Response {responses.length - index}
                  </span>
                  <span className="text-[11px] text-[var(--ob-text-subtle)]">
                    {formatDateLabel(response.createdAt)}
                  </span>
                </div>
                <dl className="flex flex-col gap-1.5">
                  {Object.entries(response.answers).map(([key, value]) => (
                    <div key={key} className="flex flex-col gap-0.5">
                      <dt className="text-[11px] text-[var(--ob-text-subtle)]">
                        {labelById.get(key) ?? key}
                      </dt>
                      <dd className="whitespace-pre-wrap break-words text-sm text-[var(--ob-text)]">
                        {value || '—'}
                      </dd>
                    </div>
                  ))}
                </dl>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  )
}
