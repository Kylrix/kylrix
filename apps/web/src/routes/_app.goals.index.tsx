import { useMemo, useState } from 'react'
import { createFileRoute, Link, useRouter } from '@tanstack/react-router'
import { Plus, Target, Trash2 } from 'lucide-react'
import { EmptyState, PageHeader } from '../components/shell/PageHeader'
import { GoalComposer } from '../components/goals/GoalComposer'
import { useWorkspace } from '../components/workspace/WorkspaceProvider'
import { formatDateLabel } from '../lib/format'
import type { Goal, GoalStatus } from '../server/goals'
import { deleteGoal, listGoals, updateGoalStatus } from '../server/goals'
import { getCurrentSession } from '../server/session'

export const Route = createFileRoute('/_app/goals/')({
  loader: async () => {
    const user = await getCurrentSession()
    const goals = user ? await listGoals() : []
    return { signedIn: Boolean(user), goals }
  },
  component: GoalsPage,
})

const STATUS_META: Record<GoalStatus, { label: string; className: string }> = {
  todo: { label: 'To do', className: 'text-[var(--ob-text-muted)]' },
  in_progress: { label: 'In progress', className: 'text-[var(--ob-warning)]' },
  done: { label: 'Done', className: 'text-[var(--ob-success)]' },
  blocked: { label: 'Blocked', className: 'text-[var(--ob-danger)]' },
}

const FILTERS: { value: GoalStatus | 'all'; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'todo', label: 'To do' },
  { value: 'in_progress', label: 'In progress' },
  { value: 'done', label: 'Done' },
  { value: 'blocked', label: 'Blocked' },
]

function GoalsPage() {
  const { signedIn, goals } = Route.useLoaderData()
  const { active } = useWorkspace()
  const router = useRouter()
  const [composerOpen, setComposerOpen] = useState(false)
  const [filter, setFilter] = useState<GoalStatus | 'all'>('all')
  const [busyId, setBusyId] = useState<string | null>(null)

  const scoped = useMemo(
    () => goals.filter((goal) => (active ? goal.workspaceId === active.id : !goal.workspaceId)),
    [goals, active],
  )

  const visible = useMemo(
    () => (filter === 'all' ? scoped : scoped.filter((goal) => goal.status === filter)),
    [scoped, filter],
  )

  const changeStatus = async (goal: Goal, status: GoalStatus) => {
    setBusyId(goal.id)
    try {
      await updateGoalStatus({ data: { id: goal.id, status } })
      await router.invalidate()
    } finally {
      setBusyId(null)
    }
  }

  const remove = async (goal: Goal) => {
    setBusyId(goal.id)
    try {
      await deleteGoal({ data: { id: goal.id } })
      await router.invalidate()
    } finally {
      setBusyId(null)
    }
  }

  return (
    <>
      <PageHeader
        title="Goals"
        description={
          active
            ? `Track what matters in ${active.name}.`
            : 'Turn intentions into tracked work with clear status and owners.'
        }
        action={
          signedIn ? (
            <button
              type="button"
              onClick={() => setComposerOpen(true)}
              className="inline-flex items-center gap-2 rounded-xl bg-[var(--ob-primary)] px-4 py-2 text-sm font-semibold text-[var(--ob-on-primary)] transition-opacity hover:opacity-90"
            >
              <Plus size={16} strokeWidth={2.5} />
              New goal
            </button>
          ) : undefined
        }
      />

      {!signedIn ? (
        <EmptyState
          icon={<Target size={22} />}
          title="Sign in to see your goals"
          description="Goals are tied to your account so progress follows you across devices."
          action={
            <Link
              to="/sign-in"
              className="rounded-xl bg-[var(--ob-primary)] px-4 py-2 text-sm font-semibold text-[var(--ob-on-primary)]"
            >
              Sign in
            </Link>
          }
        />
      ) : (
        <>
          <div className="mb-5 flex flex-wrap gap-1.5">
            {FILTERS.map((option) => {
              const count =
                option.value === 'all'
                  ? scoped.length
                  : scoped.filter((goal) => goal.status === option.value).length
              const isActive = filter === option.value
              return (
                <button
                  key={option.value}
                  type="button"
                  aria-pressed={isActive}
                  onClick={() => setFilter(option.value)}
                  className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                    isActive
                      ? 'border-[var(--ob-primary)] bg-[var(--ob-chip)] text-[var(--ob-text-strong)]'
                      : 'border-[var(--ob-border)] text-[var(--ob-text-muted)] hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)]'
                  }`}
                >
                  {option.label}
                  <span className="ml-1.5 text-[var(--ob-text-subtle)]">{count}</span>
                </button>
              )
            })}
          </div>

          {visible.length === 0 ? (
            <EmptyState
              icon={<Target size={22} />}
              title={filter === 'all' ? 'No goals yet' : 'Nothing here yet'}
              description={
                filter === 'all'
                  ? 'Goals you create will appear here with their progress and status.'
                  : 'Try another filter or add a goal in this state.'
              }
              action={
                filter === 'all' ? (
                  <button
                    type="button"
                    onClick={() => setComposerOpen(true)}
                    className="rounded-xl bg-[var(--ob-primary)] px-4 py-2 text-sm font-semibold text-[var(--ob-on-primary)]"
                  >
                    Create your first goal
                  </button>
                ) : undefined
              }
            />
          ) : (
            <ul className="flex flex-col gap-2">
              {visible.map((goal) => {
                const meta = STATUS_META[goal.status]
                const due = formatDateLabel(goal.dueDate)
                return (
                  <li
                    key={goal.id}
                    className="group flex flex-wrap items-center gap-3 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-4 py-3"
                  >
                    <select
                      value={goal.status}
                      disabled={busyId === goal.id}
                      onChange={(event) => changeStatus(goal, event.target.value as GoalStatus)}
                      aria-label="Goal status"
                      className={`rounded-lg border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-2 py-1 text-xs font-medium outline-none ${meta.className}`}
                    >
                      {(Object.keys(STATUS_META) as GoalStatus[]).map((status) => (
                        <option key={status} value={status} className="text-[var(--ob-text)]">
                          {STATUS_META[status].label}
                        </option>
                      ))}
                    </select>

                    <div className="min-w-0 flex-1">
                      <p
                        className={`truncate text-sm font-semibold ${
                          goal.status === 'done'
                            ? 'text-[var(--ob-text-subtle)] line-through'
                            : 'text-[var(--ob-text-strong)]'
                        }`}
                      >
                        <Link to="/goals/$id" params={{ id: goal.id }} className="hover:underline">
                          {goal.title}
                        </Link>
                      </p>
                      {goal.description && (
                        <p className="truncate text-xs text-[var(--ob-text-muted)]">
                          {goal.description}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center gap-2">
                      {goal.priority !== 'medium' && (
                        <span className="rounded-full border border-[var(--ob-border)] px-2 py-0.5 text-[10px] font-medium uppercase text-[var(--ob-text-subtle)]">
                          {goal.priority}
                        </span>
                      )}
                      {due && (
                        <span className="text-[11px] text-[var(--ob-text-subtle)]">{due}</span>
                      )}
                      <button
                        type="button"
                        aria-label="Move goal to trash"
                        disabled={busyId === goal.id}
                        onClick={() => remove(goal)}
                        className="flex h-7 w-7 items-center justify-center rounded-lg text-[var(--ob-text-subtle)] opacity-0 transition-all hover:bg-[var(--ob-hover)] hover:text-[var(--ob-danger)] focus-visible:opacity-100 group-hover:opacity-100 disabled:opacity-40"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
        </>
      )}

      <GoalComposer
        open={composerOpen}
        onClose={() => setComposerOpen(false)}
        workspaceId={active?.id ?? null}
      />
    </>
  )
}
