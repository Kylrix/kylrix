import { useState } from 'react'
import { createFileRoute, Link, useNavigate, useRouter } from '@tanstack/react-router'
import { Plus, Workflow } from 'lucide-react'
import { EmptyState, PageHeader } from '../components/shell/PageHeader'
import { formatRelativeTime } from '../lib/format'
import { createFlow, listFlows } from '../server/flows'
import { getCurrentSession } from '../server/session'

const FLOW_KINDS = ['automation', 'agent', 'template'] as const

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
  const router = useRouter()
  const navigate = useNavigate()
  const [creating, setCreating] = useState(false)
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [kind, setKind] = useState<(typeof FLOW_KINDS)[number]>('automation')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      const { id } = await createFlow({ data: { name, description, kind } })
      setCreating(false)
      setName('')
      setDescription('')
      setKind('automation')
      await router.invalidate()
      await navigate({ to: '/flows/$id', params: { id } })
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not create the flow')
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <PageHeader
        title="Flows"
        description="Automations that run the busywork while you do the real work."
        action={
          signedIn ? (
            <button
              type="button"
              onClick={() => setCreating(true)}
              className="inline-flex items-center gap-2 rounded-xl bg-[var(--ob-primary)] px-4 py-2 text-sm font-semibold text-[var(--ob-on-primary)] transition-opacity hover:opacity-90"
            >
              <Plus size={16} strokeWidth={2.5} />
              New flow
            </button>
          ) : undefined
        }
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
          description="Write down the triggers and steps once, then reuse them whenever the work comes back."
          action={
            <button
              type="button"
              onClick={() => setCreating(true)}
              className="rounded-xl bg-[var(--ob-primary)] px-4 py-2 text-sm font-semibold text-[var(--ob-on-primary)]"
            >
              Create your first flow
            </button>
          }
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

      {creating && (
        <div className="fixed inset-0 z-50 flex items-end justify-center p-0 sm:items-center sm:p-4">
          <button
            type="button"
            aria-label="Close"
            className="absolute inset-0 bg-black/50"
            onClick={() => {
              if (!busy) setCreating(false)
            }}
          />
          <form
            onSubmit={submit}
            className="relative w-full max-w-md rounded-t-2xl border border-[var(--ob-border)] bg-[var(--ob-surface-raised)] p-5 shadow-2xl sm:rounded-2xl"
          >
            <h2 className="mb-3 text-base font-semibold text-[var(--ob-text-strong)]">New flow</h2>
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Weekly project review"
              autoFocus
              maxLength={200}
              className="w-full rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3.5 py-2.5 text-sm text-[var(--ob-text-strong)] outline-none placeholder:text-[var(--ob-text-subtle)] focus:border-[var(--ob-primary)]"
            />
            <textarea
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              rows={3}
              placeholder="What does this flow take care of?"
              className="mt-2 w-full resize-y rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3.5 py-2.5 text-sm text-[var(--ob-text)] outline-none placeholder:text-[var(--ob-text-subtle)] focus:border-[var(--ob-primary)]"
            />
            <div className="mt-2 flex flex-wrap gap-1.5">
              {FLOW_KINDS.map((value) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setKind(value)}
                  className={`rounded-full border px-3 py-1 text-xs font-medium capitalize transition-colors ${
                    kind === value
                      ? 'border-[var(--ob-primary)] bg-[var(--ob-chip)] text-[var(--ob-text-strong)]'
                      : 'border-[var(--ob-border)] text-[var(--ob-text-muted)] hover:bg-[var(--ob-hover)]'
                  }`}
                >
                  {value}
                </button>
              ))}
            </div>
            {error && <p className="mt-2 text-xs text-[var(--ob-danger)]">{error}</p>}
            <div className="mt-4 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setCreating(false)}
                disabled={busy}
                className="rounded-xl px-3.5 py-2 text-sm font-medium text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)] disabled:opacity-60"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="rounded-xl bg-[var(--ob-primary)] px-4 py-2 text-sm font-semibold text-[var(--ob-on-primary)] transition-opacity hover:opacity-90 disabled:opacity-50"
              >
                {busy ? 'Creating…' : 'Create flow'}
              </button>
            </div>
          </form>
        </div>
      )}
    </>
  )
}
