import { createFileRoute, redirect } from '@tanstack/react-router'
import { ogImageUrl, pageHead, plainExcerpt } from '../lib/site-meta'
import { CalendarClock, Globe, Target } from 'lucide-react'
import { ObjectComments } from '../components/comments/ObjectComments'
import { SharedPageShell, SharedUnavailable } from '../components/share/SharedPageShell'
import { SharedWorkspaceBar } from '../components/share/SharedWorkspaceBar'
import { formatDateLabel } from '../lib/format'
import { listObjectComments } from '../server/comments'
import { getGoal, getPublicGoal } from '../server/goals'
import { getCurrentSession } from '../server/session'
import { MarkdownContent } from '../components/markdown/MarkdownContent'

export const Route = createFileRoute('/goal/$id')({
  loader: async ({ params }) => {
    const user = await getCurrentSession().catch(() => null)
    if (user) {
      const ownGoal = await getGoal({ data: { id: params.id } }).catch(() => null)
      if (ownGoal) throw redirect({ to: '/goals/$id', params: { id: params.id } })
    }
    const goal = await getPublicGoal({ data: { id: params.id } }).catch(() => null)
    const comments = goal
      ? await listObjectComments({ data: { targetType: 'goal', targetId: goal.id } }).catch(() => [])
      : []
    return { signedIn: Boolean(user), goal, comments }
  },
  head: ({ loaderData, params }) => {
    const goal = loaderData?.goal ?? null
    const title = goal?.title || 'Shared goal'
    return pageHead({
      title: `${title} · Kylrix`,
      description: plainExcerpt(goal?.description, 'A shared goal on Kylrix.', 160),
      path: `/goal/${params.id}`,
      image: ogImageUrl({ kind: 'goal', id: params.id }),
      imageAlt: title,
      type: 'article',
    })
  },
  component: SharedGoalPage,
})

const STATUS_LABEL: Partial<Record<string, string>> = {
  todo: 'To do',
  in_progress: 'In progress',
  done: 'Done',
  blocked: 'Blocked',
  cancelled: 'Cancelled',
}

const STATUS_STYLE: Partial<Record<string, string>> = {
  todo: 'border-[var(--ob-border)] bg-[var(--ob-canvas)] text-white',
  in_progress: 'border-[#6366F1]/40 bg-[#6366F1]/10 text-white',
  done: 'border-emerald-500/40 bg-emerald-500/10 text-white',
  blocked: 'border-red-500/40 bg-red-500/10 text-white',
  cancelled: 'border-[var(--ob-border)] bg-[var(--ob-canvas)] text-white',
}

const PRIORITY_COLOR: Partial<Record<string, string>> = {
  low: 'var(--ob-text-muted)',
  medium: 'var(--ob-tone-teal)',
  high: 'var(--ob-tone-amber)',
  urgent: 'var(--ob-tone-red)',
}

function SharedGoalPage() {
  const { signedIn, goal, comments } = Route.useLoaderData()

  if (!goal) {
    return (
      <SharedPageShell signedIn={signedIn}>
        <SharedUnavailable
          icon={<Target size={22} />}
          title="This goal is not available"
          description="The link may be expired, or the owner turned sharing off."
        />
      </SharedPageShell>
    )
  }

  const priorityColor = PRIORITY_COLOR[goal.priority] ?? 'var(--ob-text-muted)'

  return (
    <SharedPageShell signedIn={signedIn}>
      <div className="mx-auto w-full max-w-3xl px-4 pb-12 pt-4 sm:px-6">
        <SharedWorkspaceBar
          objectType="goal"
          signedIn={signedIn}
          itemData={{
            id: goal.id,
            title: goal.title,
            description: goal.description,
            status: STATUS_LABEL[goal.status] ?? goal.status,
            priority: goal.priority,
            dueDate: goal.dueDate ? formatDateLabel(goal.dueDate) : undefined,
            fields: goal.tags.map((tag) => ({ label: 'Tag', value: tag })),
          }}
        />

        <article className="rounded-[22px] border border-[var(--ob-border)] bg-[var(--ob-surface)] p-5 sm:p-8">
          <p className="flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-white">
            <Globe size={11} />
            Shared goal
          </p>
          <h1 className="mt-2 break-words text-3xl font-extrabold leading-tight tracking-tight text-white [font-family:var(--font-display)] sm:text-4xl">
            {goal.title}
          </h1>

          <div className="mt-4 flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center rounded-full border px-2.5 py-1 text-[11px] font-semibold ${
                STATUS_STYLE[goal.status] ?? STATUS_STYLE.todo
              }`}
            >
              {STATUS_LABEL[goal.status] ?? goal.status}
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-2.5 py-1 text-[11px] font-semibold text-white">
              <span
                className="h-1.5 w-1.5 rounded-full"
                style={{ backgroundColor: priorityColor }}
              />
              {goal.priority.charAt(0).toUpperCase() + goal.priority.slice(1)} priority
            </span>
            {goal.dueDate && (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-2.5 py-1 text-[11px] font-semibold text-white">
                <CalendarClock size={11} />
                Due {formatDateLabel(goal.dueDate)}
              </span>
            )}
          </div>

          {goal.description ? (
            <MarkdownContent
              content={goal.description}
              className="mt-6 break-words rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] p-5 text-[15px] leading-7 text-white"
            />
          ) : (
            <p className="mt-6 text-sm text-white">No description was added to this goal.</p>
          )}

          {goal.tags.length > 0 && (
            <div className="mt-5 flex flex-wrap gap-1.5">
              {goal.tags.map((tag) => (
                <span
                  key={tag}
                  className="rounded-full border border-[#6366F1]/25 bg-[#6366F1]/10 px-2.5 py-1 text-[11px] font-semibold text-white"
                >
                  #{tag}
                </span>
              ))}
            </div>
          )}

          <div className="mt-6 flex items-center justify-between gap-3 border-t border-[var(--ob-border)] pt-4">
            <p className="text-[11px] font-medium text-white">
              Read-only shared view · Only the owner can edit this goal.
            </p>
          </div>
        </article>

        <ObjectComments
          targetType="goal"
          targetId={goal.id}
          signedIn={signedIn}
          comments={comments}
        />
      </div>
    </SharedPageShell>
  )
}
