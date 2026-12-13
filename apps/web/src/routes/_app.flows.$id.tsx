import { useState } from 'react'
import { createFileRoute, Link, useNavigate, useRouter } from '@tanstack/react-router'
import { ArrowLeft, Globe, GlobeLock, Pencil, Plus, Trash2, Workflow, X } from 'lucide-react'
import { EmptyState, PageHeader } from '../components/shell/PageHeader'
import { formatRelativeTime } from '../lib/format'
import type { FlowStep } from '../server/flows'
import { deleteFlow, getFlow, setFlowPublic, updateFlow } from '../server/flows'
import { getCurrentSession } from '../server/session'

export const Route = createFileRoute('/_app/flows/$id')({
  loader: async ({ params }) => {
    const user = await getCurrentSession()
    const flow = user ? await getFlow({ data: { id: params.id } }) : null
    return { signedIn: Boolean(user), flow }
  },
  component: FlowDetailPage,
})

function StepList({
  title,
  steps,
  empty,
  busy,
  onChange,
}: {
  title: string
  steps: FlowStep[]
  empty: string
  busy: boolean
  onChange: (next: FlowStep[]) => void
}) {
  const [adding, setAdding] = useState(false)
  const [stepTitle, setStepTitle] = useState('')
  const [stepDetail, setStepDetail] = useState('')

  const add = (event: React.FormEvent) => {
    event.preventDefault()
    const nextTitle = stepTitle.trim()
    if (!nextTitle) return
    onChange([...steps, { title: nextTitle, detail: stepDetail.trim() }])
    setStepTitle('')
    setStepDetail('')
    setAdding(false)
  }

  return (
    <section className="rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-5">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-[var(--ob-text-strong)]">{title}</h2>
        <button
          type="button"
          onClick={() => setAdding((value) => !value)}
          className="inline-flex items-center gap-1 rounded-lg border border-[var(--ob-border)] px-2.5 py-1 text-[11px] font-medium text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)]"
        >
          {adding ? <X size={11} /> : <Plus size={11} />}
          {adding ? 'Cancel' : 'Add'}
        </button>
      </div>

      {steps.length === 0 ? (
        <p className="mt-2 text-sm text-[var(--ob-text-muted)]">{empty}</p>
      ) : (
        <ol className="mt-3 flex flex-col gap-2">
          {steps.map((step, index) => (
            <li
              key={`${title}-${index}-${step.title}`}
              className="flex gap-3 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 py-2"
            >
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-[var(--ob-chip)] text-[11px] font-semibold text-[var(--ob-text-muted)]">
                {index + 1}
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-[var(--ob-text-strong)]">{step.title}</p>
                {step.detail && (
                  <p className="mt-0.5 whitespace-pre-wrap break-words text-xs leading-5 text-[var(--ob-text-muted)]">
                    {step.detail}
                  </p>
                )}
              </div>
              <button
                type="button"
                aria-label={`Remove ${step.title}`}
                disabled={busy}
                onClick={() => onChange(steps.filter((_, i) => i !== index))}
                className="flex h-6 w-6 shrink-0 items-center justify-center self-start rounded-lg text-[var(--ob-text-subtle)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-danger)] disabled:opacity-40"
              >
                <X size={13} />
              </button>
            </li>
          ))}
        </ol>
      )}

      {adding && (
        <form
          onSubmit={add}
          className="mt-3 flex flex-col gap-1.5 rounded-xl border border-dashed border-[var(--ob-border)] p-2.5"
        >
          <input
            value={stepTitle}
            onChange={(event) => setStepTitle(event.target.value)}
            placeholder={title === 'Triggers' ? 'When this happens…' : 'What to do…'}
            autoFocus
            maxLength={140}
            className="rounded-lg border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-2.5 py-1.5 text-sm text-[var(--ob-text-strong)] outline-none placeholder:text-[var(--ob-text-subtle)] focus:border-[var(--ob-primary)]"
          />
          <textarea
            value={stepDetail}
            onChange={(event) => setStepDetail(event.target.value)}
            rows={2}
            placeholder="Details (optional)"
            className="resize-y rounded-lg border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-2.5 py-1.5 text-xs text-[var(--ob-text)] outline-none placeholder:text-[var(--ob-text-subtle)] focus:border-[var(--ob-primary)]"
          />
          <button
            type="submit"
            disabled={busy || !stepTitle.trim()}
            className="self-end rounded-lg bg-[var(--ob-primary)] px-3 py-1.5 text-xs font-semibold text-[var(--ob-on-primary)] disabled:opacity-40"
          >
            Add {title === 'Triggers' ? 'trigger' : 'step'}
          </button>
        </form>
      )}
    </section>
  )
}

function FlowDetailPage() {
  const { signedIn, flow } = Route.useLoaderData()
  const router = useRouter()
  const navigate = useNavigate()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [editing, setEditing] = useState(false)
  const [nameDraft, setNameDraft] = useState(flow?.name ?? '')
  const [descriptionDraft, setDescriptionDraft] = useState(flow?.description ?? '')
  const [confirmDelete, setConfirmDelete] = useState(false)

  if (!signedIn) {
    return (
      <EmptyState
        icon={<Workflow size={22} />}
        title="Sign in to open this flow"
        description="Flows are tied to your account."
        action={
          <Link
            to="/sign-in"
            className="rounded-xl bg-[var(--ob-primary)] px-4 py-2 text-sm font-semibold text-[var(--ob-on-primary)]"
          >
            Sign in
          </Link>
        }
      />
    )
  }

  if (!flow) {
    return (
      <>
        <PageHeader title="Flow not found" description="It may have been removed." />
        <Link
          to="/flows"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-[var(--ob-primary)] hover:underline"
        >
          <ArrowLeft size={14} /> Back to flows
        </Link>
      </>
    )
  }

  const save = async (patch: {
    name?: string
    description?: string
    steps?: FlowStep[]
    triggers?: FlowStep[]
  }) => {
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      await updateFlow({ data: { id: flow.id, ...patch } })
      await router.invalidate()
      setEditing(false)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not save the flow')
    } finally {
      setBusy(false)
    }
  }

  const togglePublic = async () => {
    if (busy) return
    setBusy(true)
    try {
      await setFlowPublic({ data: { id: flow.id, isPublic: !flow.isPublic } })
      await router.invalidate()
    } finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      await deleteFlow({ data: { id: flow.id } })
      await router.invalidate()
      await navigate({ to: '/flows' })
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not delete the flow')
      setBusy(false)
    }
  }

  return (
    <>
      <div className="mb-3">
        <Link
          to="/flows"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--ob-text-muted)] transition-colors hover:text-[var(--ob-text)]"
        >
          <ArrowLeft size={13} /> All flows
        </Link>
      </div>

      <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-xl font-semibold tracking-tight text-[var(--ob-text-strong)]">
            {flow.name || 'Untitled flow'}
          </h1>
          <p className="mt-1 text-sm text-[var(--ob-text-muted)]">
            {flow.kind} · {flow.stepCount} {flow.stepCount === 1 ? 'step' : 'steps'} ·{' '}
            {flow.triggerCount} {flow.triggerCount === 1 ? 'trigger' : 'triggers'} · updated{' '}
            {formatRelativeTime(flow.updatedAt)}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {flow.isPublic && (
            <Link
              to="/flow/$id"
              params={{ id: flow.id }}
              className="rounded-xl border border-[var(--ob-border)] px-3 py-1.5 text-xs font-medium text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)]"
            >
              Public page
            </Link>
          )}
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setNameDraft(flow.name)
              setDescriptionDraft(flow.description)
              setEditing((value) => !value)
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--ob-border)] px-3 py-1.5 text-xs font-medium text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)] disabled:opacity-50"
          >
            <Pencil size={13} />
            Edit
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void togglePublic()}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors disabled:opacity-50 ${
              flow.isPublic
                ? 'border-[var(--ob-success)]/50 text-[var(--ob-success)]'
                : 'border-[var(--ob-border)] text-[var(--ob-text-muted)] hover:bg-[var(--ob-hover)]'
            }`}
          >
            {flow.isPublic ? <Globe size={13} /> : <GlobeLock size={13} />}
            {flow.isPublic ? 'Public' : 'Private'}
          </button>
          {confirmDelete ? (
            <span className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--ob-danger)]/40 bg-[var(--ob-danger-soft,var(--ob-chip))] px-2.5 py-1.5 text-xs text-[var(--ob-danger)]">
              Delete this flow?
              <button
                type="button"
                disabled={busy}
                onClick={() => void remove()}
                className="font-semibold hover:underline disabled:opacity-50"
              >
                Yes
              </button>
              <button
                type="button"
                onClick={() => setConfirmDelete(false)}
                className="hover:underline"
              >
                No
              </button>
            </span>
          ) : (
            <button
              type="button"
              aria-label="Delete flow"
              disabled={busy}
              onClick={() => setConfirmDelete(true)}
              className="flex h-8 w-8 items-center justify-center rounded-xl border border-[var(--ob-border)] text-[var(--ob-text-subtle)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-danger)] disabled:opacity-40"
            >
              <Trash2 size={14} />
            </button>
          )}
        </div>
      </div>

      {error && <p className="mb-3 text-xs text-[var(--ob-danger)]">{error}</p>}

      <div className="flex flex-col gap-4">
        <section className="rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-5">
          <h2 className="text-sm font-semibold text-[var(--ob-text-strong)]">About</h2>
          {editing ? (
            <form
              onSubmit={(event) => {
                event.preventDefault()
                void save({ name: nameDraft, description: descriptionDraft })
              }}
              className="mt-2 flex flex-col gap-2"
            >
              <input
                value={nameDraft}
                onChange={(event) => setNameDraft(event.target.value)}
                placeholder="Flow name"
                maxLength={200}
                className="rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 py-2 text-sm text-[var(--ob-text-strong)] outline-none focus:border-[var(--ob-primary)]"
              />
              <textarea
                value={descriptionDraft}
                onChange={(event) => setDescriptionDraft(event.target.value)}
                rows={3}
                placeholder="What does this flow take care of?"
                className="resize-y rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 py-2 text-sm text-[var(--ob-text)] outline-none focus:border-[var(--ob-primary)]"
              />
              <div className="flex items-center gap-2">
                <button
                  type="submit"
                  disabled={busy}
                  className="rounded-xl bg-[var(--ob-primary)] px-3.5 py-1.5 text-xs font-semibold text-[var(--ob-on-primary)] disabled:opacity-50"
                >
                  {busy ? 'Saving…' : 'Save'}
                </button>
                <button
                  type="button"
                  onClick={() => setEditing(false)}
                  className="text-xs text-[var(--ob-text-subtle)] hover:text-[var(--ob-text)]"
                >
                  Cancel
                </button>
              </div>
            </form>
          ) : flow.description ? (
            <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-[var(--ob-text-muted)]">
              {flow.description}
            </p>
          ) : (
            <p className="mt-2 text-sm text-[var(--ob-text-muted)]">
              No description yet. Use Edit to add one.
            </p>
          )}
        </section>

        <StepList
          title="Triggers"
          steps={flow.triggers}
          empty="No triggers yet."
          busy={busy}
          onChange={(next) => void save({ triggers: next })}
        />
        <StepList
          title="Steps"
          steps={flow.steps}
          empty="This flow has no steps yet."
          busy={busy}
          onChange={(next) => void save({ steps: next })}
        />
      </div>
    </>
  )
}
