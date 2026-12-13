import { createFileRoute, Link } from '@tanstack/react-router'
import { Workflow } from 'lucide-react'
import { ObjectComments } from '../components/comments/ObjectComments'
import { listObjectComments } from '../server/comments'
import { getPublicFlow } from '../server/flows'
import { getCurrentSession } from '../server/session'

export const Route = createFileRoute('/flow/$id')({
  loader: async ({ params }) => {
    const [user, flow] = await Promise.all([
      getCurrentSession(),
      getPublicFlow({ data: { id: params.id } }),
    ])
    const comments = flow
      ? await listObjectComments({ data: { targetType: 'flow', targetId: flow.id } })
      : []
    return { signedIn: Boolean(user), flow, comments }
  },
  component: PublicFlowPage,
})

function PublicFlowPage() {
  const { signedIn, flow, comments } = Route.useLoaderData()

  return (
    <div className="min-h-dvh bg-[var(--ob-canvas)] text-[var(--ob-text)]">
      <header className="border-b border-[var(--ob-border)] bg-[var(--ob-panel)]">
        <div className="mx-auto flex h-14 w-full max-w-3xl items-center justify-between px-4 sm:px-6">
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

      <main className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6 md:py-12">
        {!flow ? (
          <div className="rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-8 text-center">
            <Workflow size={22} className="mx-auto text-[var(--ob-text-subtle)]" />
            <h1 className="mt-3 text-lg font-semibold text-[var(--ob-text-strong)]">
              This flow is not public
            </h1>
            <p className="mx-auto mt-1 max-w-sm text-sm text-[var(--ob-text-muted)]">
              It may be private or the link is wrong.
            </p>
          </div>
        ) : (
          <div className="flex flex-col gap-6">
            <div>
              <p className="text-[11px] font-semibold tracking-wider uppercase text-[var(--ob-text-subtle)]">
                Shared flow
              </p>
              <h1 className="mt-1 text-2xl font-semibold tracking-tight text-[var(--ob-text-strong)]">
                {flow.name || 'Untitled flow'}
              </h1>
              <p className="mt-2 text-sm text-[var(--ob-text-muted)]">
                {flow.kind} · {flow.stepCount} {flow.stepCount === 1 ? 'step' : 'steps'} ·{' '}
                {flow.triggerCount} {flow.triggerCount === 1 ? 'trigger' : 'triggers'}
              </p>
            </div>

            {flow.description && (
              <section className="rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-5">
                <h2 className="text-sm font-semibold text-[var(--ob-text-strong)]">About</h2>
                <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-[var(--ob-text-muted)]">
                  {flow.description}
                </p>
              </section>
            )}

            {flow.triggers.length > 0 && (
              <section className="rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-5">
                <h2 className="text-sm font-semibold text-[var(--ob-text-strong)]">Triggers</h2>
                <ol className="mt-3 flex flex-col gap-2">
                  {flow.triggers.map((step, index) => (
                    <li
                      key={`trigger-${index}-${step.title}`}
                      className="rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 py-2"
                    >
                      <p className="text-sm font-medium text-[var(--ob-text-strong)]">
                        {step.title}
                      </p>
                      {step.detail && (
                        <p className="mt-0.5 text-xs leading-5 text-[var(--ob-text-muted)]">
                          {step.detail}
                        </p>
                      )}
                    </li>
                  ))}
                </ol>
              </section>
            )}

            {flow.steps.length > 0 && (
              <section className="rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-5">
                <h2 className="text-sm font-semibold text-[var(--ob-text-strong)]">Steps</h2>
                <ol className="mt-3 flex flex-col gap-2">
                  {flow.steps.map((step, index) => (
                    <li
                      key={`step-${index}-${step.title}`}
                      className="rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 py-2"
                    >
                      <p className="text-sm font-medium text-[var(--ob-text-strong)]">
                        {index + 1}. {step.title}
                      </p>
                      {step.detail && (
                        <p className="mt-0.5 whitespace-pre-wrap break-words text-xs leading-5 text-[var(--ob-text-muted)]">
                          {step.detail}
                        </p>
                      )}
                    </li>
                  ))}
                </ol>
              </section>
            )}

            <ObjectComments
              targetType="flow"
              targetId={flow.id}
              signedIn={signedIn}
              initialComments={comments}
            />
          </div>
        )}
      </main>
    </div>
  )
}
