import { useEffect, useMemo, useRef, useState } from 'react'
import { createFileRoute, useRouter } from '@tanstack/react-router'
import { Plus, Target, Trash2, WifiOff } from 'lucide-react'
import { EmptyState, PageHeader } from '../components/shell/PageHeader'
import { GoalComposer } from '../components/goals/GoalComposer'
import { useObjectSidebar } from '../components/sidebar/ObjectSidebarProvider'
import { useLoginDrawer } from '../components/auth/LoginDrawerProvider'
import { useWorkspace } from '../components/workspace/WorkspaceProvider'
import { formatDateLabel } from '../lib/format'
import {
  buildPendingGoalDelete,
  buildPendingGoalUpdate,
  deleteLocalGoal,
  listLocalGoals,
  saveLocalGoal,
} from '../lib/offline/goal-store'
import { useOnlineTick } from '../lib/offline/online'
import { readCache, writeCache } from '../lib/offline/store'
import type { LocalGoal } from '../lib/offline/goal-store'
import type { Goal, GoalStatus } from '../server/goals'
import { createGoal, deleteGoal, listGoals, setGoalPublic, updateGoal, updateGoalStatus } from '../server/goals'
import { getCurrentSession } from '../server/session'

export const Route = createFileRoute('/_app/goals/')({
  head: () => ({ meta: [{ title: 'Goals · Kylrix' }] }),
  validateSearch: (search: Record<string, unknown>): { new?: boolean } => ({
    new:
      search.new === true || search.new === '1' || search.new === 'true' ? true : undefined,
  }),
  loader: async () => {
    try {
      const user = await getCurrentSession()
      const goals = user ? await listGoals() : []
      return { signedIn: Boolean(user), goals, offline: false }
    } catch {
      return { signedIn: false, goals: [], offline: true }
    }
  },
  component: GoalsPage,
})

type GoalView = Goal & {
  localOnly?: boolean
  cachedOnly?: boolean
  pendingAction?: 'create' | 'update'
}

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
  const { signedIn, goals, offline } = Route.useLoaderData()
  const search = Route.useSearch()
  const { active } = useWorkspace()
  const { open: openLogin } = useLoginDrawer()
  const router = useRouter()
  const { openDetail } = useObjectSidebar()
  const [localGoals, setLocalGoals] = useState<LocalGoal[]>([])
  const [cachedGoals, setCachedGoals] = useState<Goal[]>([])
  const [composerOpen, setComposerOpen] = useState(search.new === true)
  const [filter, setFilter] = useState<GoalStatus | 'all'>('all')
  const [busyId, setBusyId] = useState<string | null>(null)
  const syncing = useRef(false)
  const onlineTick = useOnlineTick()

  useEffect(() => {
    if (search.new === true) setComposerOpen(true)
  }, [search.new])

  const closeComposer = () => {
    setComposerOpen(false)
    if (search.new) void router.navigate({ to: '/goals', search: {}, replace: true })
  }

  useEffect(() => {
    let cancelled = false
    void listLocalGoals().then((rows) => {
      if (!cancelled) setLocalGoals(rows)
    })
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    if (signedIn) void writeCache('goals', goals)
  }, [signedIn, goals])

  useEffect(() => {
    if (signedIn && !offline) return
    let cancelled = false
    void readCache<Goal>('goals').then((rows) => {
      if (!cancelled) setCachedGoals(rows)
    })
    return () => {
      cancelled = true
    }
  }, [offline, signedIn])

  useEffect(() => {
    if (!signedIn || localGoals.length === 0 || syncing.current) return
    syncing.current = true
    void (async () => {
      const pushed: string[] = []
      try {
        for (const goal of localGoals) {
          if (goal.pendingDelete) {
            if (goal.pendingAction !== 'create') {
              await deleteGoal({ data: { id: goal.id } })
            }
          } else if (goal.pendingAction === 'update') {
            await updateGoal({
              data: {
                id: goal.id,
                title: goal.title,
                description: goal.description,
                status: goal.status,
                priority: goal.priority,
                dueDate: goal.dueDate,
                tags: goal.tags,
              },
            })
            if (goal.shareChanged) {
              await setGoalPublic({ data: { id: goal.id, isPublic: goal.isPublic } })
            }
          } else {
            await createGoal({
              data: {
                id: goal.id,
                title: goal.title,
                description: goal.description,
                status: goal.status,
                priority: goal.priority,
                dueDate: goal.dueDate,
                tags: goal.tags,
                workspaceId: goal.workspaceId ?? active?.id ?? null,
              },
            })
            if (goal.shareChanged) {
              await setGoalPublic({ data: { id: goal.id, isPublic: goal.isPublic } })
            }
          }
          await deleteLocalGoal(goal.id)
          pushed.push(goal.id)
        }
        setLocalGoals((rows) => rows.filter((row) => !pushed.includes(row.id)))
        await router.invalidate()
      } catch {
        if (pushed.length > 0) {
          setLocalGoals((rows) => rows.filter((row) => !pushed.includes(row.id)))
        }
      } finally {
        syncing.current = false
      }
    })()
  }, [signedIn, localGoals, active, router, onlineTick])

  const allGoals = useMemo<GoalView[]>(() => {
    const localById = new Map(localGoals.map((row) => [row.id, row]))
    const deletedIds = new Set(localGoals.filter((row) => row.pendingDelete).map((row) => row.id))
    const seen = new Set<string>()
    const merged: GoalView[] = []
    for (const goal of goals) {
      if (deletedIds.has(goal.id)) continue
      seen.add(goal.id)
      merged.push(localById.get(goal.id) ?? goal)
    }
    for (const goal of cachedGoals) {
      if (seen.has(goal.id) || deletedIds.has(goal.id)) continue
      seen.add(goal.id)
      merged.push(localById.get(goal.id) ?? { ...goal, cachedOnly: true })
    }
    for (const goal of localGoals) {
      if (seen.has(goal.id) || goal.pendingDelete) continue
      seen.add(goal.id)
      merged.push(goal)
    }
    return merged
  }, [goals, cachedGoals, localGoals])

  const scoped = useMemo(
    () =>
      offline || !signedIn
        ? allGoals
        : allGoals.filter((goal) => (active ? goal.workspaceId === active.id : !goal.workspaceId)),
    [allGoals, active, offline, signedIn],
  )

  const visible = useMemo(
    () => (filter === 'all' ? scoped : scoped.filter((goal) => goal.status === filter)),
    [scoped, filter],
  )

  const changeStatus = async (goal: GoalView, status: GoalStatus) => {
    setBusyId(goal.id)
    try {
      if (goal.localOnly && goal.pendingAction !== 'update') {
        const updated: LocalGoal = {
          ...goal,
          localOnly: true,
          status,
          updatedAt: new Date().toISOString(),
        }
        await saveLocalGoal(updated)
        setLocalGoals((rows) => rows.map((row) => (row.id === goal.id ? updated : row)))
      } else if (goal.localOnly || goal.cachedOnly) {
        const updated = buildPendingGoalUpdate(goal, { status })
        await saveLocalGoal(updated)
        setLocalGoals((rows) =>
          rows.some((row) => row.id === goal.id)
            ? rows.map((row) => (row.id === goal.id ? updated : row))
            : [updated, ...rows],
        )
      } else {
        try {
          await updateGoalStatus({ data: { id: goal.id, status } })
          await router.invalidate()
        } catch {
          const updated = buildPendingGoalUpdate(goal, { status })
          await saveLocalGoal(updated)
          setLocalGoals((rows) =>
            rows.some((row) => row.id === goal.id)
              ? rows.map((row) => (row.id === goal.id ? updated : row))
              : [updated, ...rows],
          )
        }
      }
    } finally {
      setBusyId(null)
    }
  }

  const remove = async (goal: GoalView) => {
    setBusyId(goal.id)
    try {
      if (goal.localOnly && goal.pendingAction !== 'update') {
        await deleteLocalGoal(goal.id)
        setLocalGoals((rows) => rows.filter((row) => row.id !== goal.id))
      } else {
        try {
          await deleteGoal({ data: { id: goal.id } })
          await router.invalidate()
        } catch {
          const pending = buildPendingGoalDelete(goal)
          await saveLocalGoal(pending)
          setLocalGoals((rows) =>
            rows.some((row) => row.id === goal.id)
              ? rows.map((row) => (row.id === goal.id ? pending : row))
              : [pending, ...rows],
          )
        }
      }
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
          <button
            type="button"
            onClick={() => setComposerOpen(true)}
            className="inline-flex items-center gap-2 rounded-xl bg-[var(--ob-primary)] px-4 py-2 text-sm font-semibold text-[var(--ob-on-primary)] transition-opacity hover:opacity-90"
          >
            <Plus size={16} strokeWidth={2.5} />
            New goal
          </button>
        }
      />

      {offline ? (
        <div className="mb-5 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-4 py-3 text-sm text-[var(--ob-text-muted)]">
          <WifiOff size={15} className="shrink-0 text-[var(--ob-text-subtle)]" />
          <span>You are offline. Showing goals saved on this device.</span>
        </div>
      ) : (
        !signedIn && (
          <div className="mb-5 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-4 py-3 text-sm text-[var(--ob-text-muted)]">
            <WifiOff size={15} className="shrink-0 text-[var(--ob-text-subtle)]" />
            <span>Goals save on this device first. Nothing is lost when the network drops.</span>
            <button
              type="button"
              onClick={openLogin}
              className="font-semibold text-[var(--ob-primary)] hover:underline"
            >
              Sign in to sync
            </button>
          </div>
        )
      )}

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
              ? 'Start with one goal. It is kept on this device and syncs when you sign in.'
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
                    <button
                      type="button"
                      onClick={() => openDetail('goal', goal.id)}
                      className="max-w-full truncate text-left hover:underline"
                    >
                      {goal.title}
                    </button>
                  </p>
                  {goal.description && (
                    <p className="truncate text-xs text-[var(--ob-text-muted)]">
                      {goal.description}
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  {goal.localOnly && (
                    <span className="rounded-full border border-[var(--ob-border)] px-2 py-0.5 text-[10px] font-medium text-[var(--ob-text-subtle)]">
                      {goal.pendingAction === 'update' ? 'Waiting to sync' : 'On this device'}
                    </span>
                  )}
                  {goal.cachedOnly && (
                    <span className="rounded-full border border-[var(--ob-border)] px-2 py-0.5 text-[10px] font-medium text-[var(--ob-text-subtle)]">
                      Saved copy
                    </span>
                  )}
                  {goal.priority !== 'medium' && (
                    <span className="rounded-full border border-[var(--ob-border)] px-2 py-0.5 text-[10px] font-medium uppercase text-[var(--ob-text-subtle)]">
                      {goal.priority}
                    </span>
                  )}
                  {due && <span className="text-[11px] text-[var(--ob-text-subtle)]">{due}</span>}
                  {(
                    <button
                      type="button"
                      aria-label="Move goal to trash"
                      disabled={busyId === goal.id}
                      onClick={() => remove(goal)}
                      className="flex h-7 w-7 items-center justify-center rounded-lg text-[var(--ob-text-subtle)] opacity-0 transition-all hover:bg-[var(--ob-hover)] hover:text-[var(--ob-danger)] focus-visible:opacity-100 group-hover:opacity-100 disabled:opacity-40"
                    >
                      <Trash2 size={14} />
                    </button>
                  )}
                </div>
              </li>
            )
          })}
        </ul>
      )}

      <GoalComposer
        open={composerOpen}
        onClose={closeComposer}
        workspaceId={active?.id ?? null}
        signedIn={signedIn}
        onLocalSaved={(goal) =>
          setLocalGoals((rows) => [{ ...goal, localOnly: true }, ...rows])
        }
      />
    </>
  )
}
