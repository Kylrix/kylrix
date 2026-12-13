import { useState } from 'react'
import { createFileRoute, Link, useRouter } from '@tanstack/react-router'
import { ArrowLeft, Globe, GlobeLock, Workflow } from 'lucide-react'
import { EmptyState, PageHeader } from '../components/shell/PageHeader'
import { formatRelativeTime } from '../lib/format'
import type { FlowStep } from '../server/flows'
import { getFlow, setFlowPublic } from '../server/flows'
import { getCurrentSession } from '../server/session'

export const Route = createFileRoute('/_app/flows/$id')({
  loader: async ({ params }) => {
    const user = await getCurrentSession()
    const flow = user ? await getFlow({ data: { id: params.id } }) : null
    return { signedIn: Boolean(user), flow }
  },
  component: FlowDetailPage,
})

function StepList({ title, steps, empty }: { title: string; steps: FlowStep[]; empty: string }) {
  return (
    <section className="rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-5">
      <h2 className="text-sm font-semibold text-[var(--ob-text-strong)]">{title}</h2>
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
              <div className="min-w-0">
                <p className="text-sm font-medium text-[var(--ob-text-strong)]">{step.title}</p>
                {step.detail && (
                  <p className="mt-0.5 whitespace-pre-wrap break-words text-xs leading-5 text-[var(--ob-text-muted)]">
                    {step.detail}
                  </p>
                )}
              </div>
            </li>
          ))}
        </ol>
      )}
    </section>
  )
}

function FlowDetailPage() {
  const { signedIn, flow } = Route.useLoaderData()
  const router = useRouter()
  const [busy, setBusy] = useState(false)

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
        <div className="flex items-center gap-2">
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
        </div>
      </div>

      <div className="flex flex-col gap-4">
        {flow.description && (
          <section className="rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-5">
            <h2 className="text-sm font-semibold text-[var(--ob-text-strong)]">About</h2>
            <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-[var(--ob-text-muted)]">
              {flow.description}
            </p>
          </section>
        )}
        <StepList title="Triggers" steps={flow.triggers} empty="No triggers yet." />
        <StepList title="Steps" steps={flow.steps} empty="This flow has no steps yet." />
      </div>
    </>
  )
}
