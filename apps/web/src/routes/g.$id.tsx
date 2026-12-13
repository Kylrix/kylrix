import { createFileRoute, Link } from '@tanstack/react-router'
import { Globe, Target } from 'lucide-react'
import { ObjectComments } from '../components/comments/ObjectComments'
import { formatDateLabel } from '../lib/format'
import { listObjectComments } from '../server/comments'
import { getPublicGoal } from '../server/goals'
import { getCurrentSession } from '../server/session'

export const Route = createFileRoute('/g/$id')({
  loader: async ({ params }) => {
    const [user, goal] = await Promise.all([
      getCurrentSession(),
      getPublicGoal({ data: { id: params.id } }),
    ])
    const comments = goal
      ? await listObjectComments({ data: { targetType: 'goal', targetId: goal.id } })
      : []
    return { signedIn: Boolean(user), goal, comments }
  },
  component: PublicGoalPage,
})

const STATUS_LABEL: Record<string, string> = {
  todo: 'To do',
  in_progress: 'In progress',
  done: 'Done',
  blocked: 'Blocked',
}

function PublicGoalPage() {
  const { signedIn, goal, comments } = Route.useLoaderData()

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
        {!goal ? (
          <div className="rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-8 text-center">
            <Target size={22} className="mx-auto text-[var(--ob-text-subtle)]" />
            <h1 className="mt-3 text-lg font-semibold text-[var(--ob-text-strong)]">
              This goal is not public
            </h1>
            <p className="mx-auto mt-1 max-w-sm text-sm text-[var(--ob-text-muted)]">
              The link may be expired, or the owner turned sharing off.
            </p>
          </div>
        ) : (
          <article className="rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-6 sm:p-8">
            <h1 className="text-2xl font-semibold tracking-tight text-[var(--ob-text-strong)]">
              {goal.title}
            </h1>
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--ob-text-subtle)]">
                <Globe size={11} />
                Public goal
              </span>
              <span className="text-[11px] text-[var(--ob-text-subtle)]">
                · {STATUS_LABEL[goal.status] ?? goal.status}
                {goal.dueDate ? ` · due ${formatDateLabel(goal.dueDate)}` : ''}
              </span>
            </div>
            {goal.description && (
              <div className="mt-6 whitespace-pre-wrap break-words text-sm leading-7 text-[var(--ob-text)]">
                {goal.description}
              </div>
            )}
            {goal.tags.length > 0 && (
              <div className="mt-6 flex flex-wrap gap-1.5 border-t border-[var(--ob-border)] pt-4">
                {goal.tags.map((tag) => (
                  <span
                    key={tag}
                    className="rounded-full border border-[var(--ob-border)] px-2 py-0.5 text-[10px] font-medium text-[var(--ob-text-subtle)]"
                  >
                    {tag}
                  </span>
                ))}
              </div>
            )}
          </article>
        )}

        {goal && (
          <ObjectComments
            targetType="goal"
            targetId={goal.id}
            signedIn={signedIn}
            comments={comments}
          />
        )}
      </main>
    </div>
  )
}
