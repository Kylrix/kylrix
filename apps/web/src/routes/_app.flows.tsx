import { createFileRoute, Link } from '@tanstack/react-router'
import { Workflow } from 'lucide-react'
import { EmptyState, PageHeader } from '../components/shell/PageHeader'
import { formatRelativeTime } from '../lib/format'
import { listFlows } from '../server/flows'
import { getCurrentSession } from '../server/session'

export const Route = createFileRoute('/_app/flows')({
  loader: async () => {
    const user = await getCurrentSession()
    const flows = user ? await listFlows() : []
    return { signedIn: Boolean(user), flows }
  },
  component: FlowsPage,
})

function FlowsPage() {
  const { signedIn, flows } = Route.useLoaderData()

  return (
    <>
      <PageHeader
        title="Flows"
        description="Automations that run the busywork while you do the real work."
      />

      {!signedIn ? (
        <EmptyState
          icon={<Workflow size={22} />}
          title="Sign in to see your flows"
          description="Flows you build belong to your account."
          action={
            <Link
              to="/sign-in"
              className="rounded-xl bg-[var(--ob-primary)] px-4 py-2 text-sm font-semibold text-[var(--ob-on-primary)]"
            >
              Sign in
            </Link>
          }
        />
      ) : flows.length === 0 ? (
        <EmptyState
          icon={<Workflow size={22} />}
          title="No flows yet"
          description="Flows you build will show up here with their steps and triggers."
        />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {flows.map((flow) => (
            <Link
              key={flow.id}
              to="/flows/$id"
              params={{ id: flow.id }}
              className="flex flex-col gap-2 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-4 transition-colors hover:border-[var(--ob-primary)]/50"
            >
              <h3 className="text-sm font-semibold text-[var(--ob-text-strong)]">
                {flow.name || 'Untitled flow'}
              </h3>
              {flow.description && (
                <p className="line-clamp-2 text-sm text-[var(--ob-text-muted)]">
                  {flow.description}
                </p>
              )}
              <div className="mt-auto flex flex-wrap items-center gap-1.5 pt-1">
                <span className="rounded-full border border-[var(--ob-border)] px-2 py-0.5 text-[10px] font-medium capitalize text-[var(--ob-text-subtle)]">
                  {flow.kind}
                </span>
                <span
                  className={`rounded-full border px-2 py-0.5 text-[10px] font-medium uppercase ${
                    flow.isPublic
                      ? 'border-[var(--ob-success)] text-[var(--ob-success)]'
                      : 'border-[var(--ob-border)] text-[var(--ob-text-muted)]'
                  }`}
                >
                  {flow.isPublic ? 'Public' : 'Private'}
                </span>
                <span className="rounded-full border border-[var(--ob-border)] px-2 py-0.5 text-[10px] font-medium text-[var(--ob-text-subtle)]">
                  {flow.stepCount} {flow.stepCount === 1 ? 'step' : 'steps'}
                </span>
                <span className="rounded-full border border-[var(--ob-border)] px-2 py-0.5 text-[10px] font-medium text-[var(--ob-text-subtle)]">
                  {flow.triggerCount} {flow.triggerCount === 1 ? 'trigger' : 'triggers'}
                </span>
                <span className="ml-auto text-[11px] text-[var(--ob-text-subtle)]">
                  {formatRelativeTime(flow.updatedAt)}
                </span>
              </div>
            </Link>
          ))}
        </div>
      )}
    </>
  )
}
