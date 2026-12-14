import { useEffect, useMemo, useRef, useState } from 'react'
import { createFileRoute, useRouter } from '@tanstack/react-router'
import { Check, Plus, Target, Trash2, WifiOff } from 'lucide-react'
import { EmptyState, PageHeader } from '../components/shell/PageHeader'
import { GoalComposer } from '../components/goals/GoalComposer'
import { ObjectCard } from '../components/objects/ObjectCard'
import { ObjectCardMeta, priorityColor } from '../components/objects/ObjectCardMeta'
import { useContextMenu } from '../components/context-menu/ContextMenuProvider'
import { buildObjectMenuItems } from '../components/context-menu/ObjectMenu'
import { ShareStatusButton } from '../components/share/ShareStatusButton'
import { useObjectSidebar } from '../components/sidebar/ObjectSidebarProvider'
import { useLoginDrawer } from '../components/auth/LoginDrawerProvider'
import { useWorkspace } from '../components/workspace/WorkspaceProvider'
import { formatDateLabel, formatRelativeTime } from '../lib/format'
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
      const [user, goals] = await Promise.all([getCurrentSession(), listGoals()])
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
  const { openMenu } = useContextMenu()
  const [localGoals, setLocalGoals] = useState<LocalGoal[]>([])
  const [cachedGoals, setCachedGoals] = useState<Goal[]>([])
  const [composerOpen, setComposerOpen] = useState(search.new === true)
  const [filter, setFilter] = useState<GoalStatus | 'all'>('all')
  const [busyId, setBusyId] = useState<string | null>(null)
  const [shareBusyId, setShareBusyId] = useState<string | null>(null)
  const [shareCopiedId, setShareCopiedId] = useState<string | null>(null)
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


  const goalShareUrl = (id: string) => `${window.location.origin}/g/${id}`

  const copyGoalLink = async (goal: GoalView) => {
    try {
      await navigator.clipboard.writeText(goalShareUrl(goal.id))
      setShareCopiedId(goal.id)
      window.setTimeout(() => {
        setShareCopiedId((current) => (current === goal.id ? null : current))
      }, 1600)
    } catch {
      /* clipboard unavailable */
    }
  }

  const toggleShare = async (goal: GoalView) => {
    if (!signedIn) {
      openLogin()
      return
    }
    if (shareBusyId) return
    setShareBusyId(goal.id)
    try {
      const next = !goal.isPublic
      if (goal.localOnly || goal.cachedOnly) {
        const updated = buildPendingGoalUpdate(goal, { isPublic: next }, true)
        await saveLocalGoal(updated)
        setLocalGoals((rows) =>
          rows.some((row) => row.id === goal.id)
            ? rows.map((row) => (row.id === goal.id ? updated : row))
            : [updated, ...rows],
        )
      } else {
        try {
          await setGoalPublic({ data: { id: goal.id, isPublic: next } })
          await router.invalidate()
        } catch {
          const updated = buildPendingGoalUpdate(goal, { isPublic: next }, true)
          await saveLocalGoal(updated)
          setLocalGoals((rows) =>
            rows.some((row) => row.id === goal.id)
              ? rows.map((row) => (row.id === goal.id ? updated : row))
              : [updated, ...rows],
          )
        }
      }
      if (next) await copyGoalLink(goal)
    } finally {
      setShareBusyId(null)
    }
  }

  const showGoalMenu = (goal: GoalView) => {
    openMenu({
      title: `Goal: ${goal.title || 'Untitled'}`,
      items: buildObjectMenuItems({
        kind: 'goal',
        title: goal.title || 'Untitled',
        isPublic: goal.isPublic,
        onOpen: () => openDetail('goal', goal.id),
        onCopyText: () =>
          navigator.clipboard.writeText(
            goal.description ? `${goal.title}\n\n${goal.description}` : goal.title,
          ),
        onToggleShare: () => toggleShare(goal),
        onCopyLink: () => copyGoalLink(goal),
        onToggleStatus: () => changeStatus(goal, goal.status === 'done' ? 'todo' : 'done'),
        statusLabel: goal.status === 'done' ? 'Mark as to do' : 'Mark as done',
        onDelete: () => remove(goal),
      }),
    })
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
        <div className="grid items-stretch gap-4 [grid-template-columns:repeat(auto-fill,minmax(min(100%,260px),1fr))] sm:[grid-template-columns:repeat(auto-fill,minmax(280px,1fr))] xl:[grid-template-columns:repeat(auto-fill,minmax(300px,1fr))]">
          {visible.map((goal) => {
            const due = formatDateLabel(goal.dueDate)
            const updated = formatRelativeTime(goal.updatedAt)
            const description = goal.description
              ? goal.description.replace(/\s+/g, ' ').trim().slice(0, 160)
              : ''
            return (
              <div
                key={goal.id}
                className={
                  goal.status === 'done'
                    ? 'opacity-60 grayscale transition-all hover:opacity-100 hover:grayscale-0'
                    : undefined
                }
              >
                <ObjectCard
                  variant="task"
                  uniform
                  railColor={priorityColor(goal.priority)}
                  onClick={() => openDetail('goal', goal.id)}
                  onContextMenu={(event) => {
                    event.preventDefault()
                    event.stopPropagation()
                    showGoalMenu(goal)
                  }}
                  onLongPress={() => showGoalMenu(goal)}
                  leading={
                    <button
                      type="button"
                      disabled={busyId === goal.id}
                      aria-label={
                        goal.status === 'done' ? 'Mark goal as to do' : 'Mark goal as done'
                      }
                      onClick={() =>
                        void changeStatus(goal, goal.status === 'done' ? 'todo' : 'done')
                      }
                      className={`flex h-5 w-5 items-center justify-center rounded-md border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A855F7] focus-visible:ring-offset-2 focus-visible:ring-offset-[#0A0908] disabled:opacity-50 ${
                        goal.status === 'done'
                          ? 'border-[#A855F7] bg-[#A855F7] text-[#0A0908]'
                          : 'border-[#4A4744] text-transparent hover:border-[#A855F7]'
                      }`}
                    >
                      <Check className="h-3 w-3 stroke-[3]" />
                    </button>
                  }
                  title={goal.title || 'Untitled goal'}
                  titleClassName={
                    goal.status === 'done'
                      ? 'line-clamp-2 min-w-0 flex-1 text-[0.9375rem] font-semibold tracking-[-0.01em] text-white/50 line-through'
                      : undefined
                  }
                  subtitle={description || undefined}
                  trailing={
                    <>
                      <ShareStatusButton
                        isPublic={goal.isPublic}
                        accentColor="#A855F7"
                        busy={shareBusyId === goal.id}
                        copied={shareCopiedId === goal.id}
                        onClick={() => toggleShare(goal)}
                        label={goal.isPublic ? 'Stop sharing goal' : 'Share goal'}
                      />
                      <select
                        value={goal.status}
                        disabled={busyId === goal.id}
                        onChange={(event) =>
                          void changeStatus(goal, event.target.value as GoalStatus)
                        }
                        aria-label="Goal status"
                        title="Goal status"
                        className="cursor-pointer rounded-lg border border-white/15 bg-black px-1.5 py-0.5 font-mono text-[9px] font-black uppercase tracking-wider text-white/70 outline-none transition-colors hover:border-white/35 disabled:opacity-40"
                      >
                        {(Object.keys(STATUS_META) as GoalStatus[]).map((status) => (
                          <option key={status} value={status} className="bg-black text-white">
                            {STATUS_META[status].label}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        aria-label="Move goal to trash"
                        disabled={busyId === goal.id}
                        onClick={() => void remove(goal)}
                        className="flex h-7 w-7 items-center justify-center rounded-lg text-white/40 opacity-0 transition-all hover:bg-white/[0.08] hover:text-red-400 focus-visible:opacity-100 group-hover:opacity-100 disabled:opacity-40"
                      >
                        <Trash2 size={14} />
                      </button>
                    </>
                  }
                  footer={
                    <div className="flex items-center justify-between gap-2">
                      <ObjectCardMeta
                        tags={goal.tags}
                        priority={goal.priority}
                        dueLabel={due || null}
                      />
                      <div className="flex shrink-0 items-center gap-1.5 pb-0.5">
                        {goal.localOnly && (
                          <span className="rounded-md border border-white/10 px-1.5 py-0.5 text-[9px] font-semibold text-white/45">
                            {goal.pendingAction === 'update' ? 'Waiting to sync' : 'On this device'}
                          </span>
                        )}
                        {goal.cachedOnly && (
                          <span className="rounded-md border border-white/10 px-1.5 py-0.5 text-[9px] font-semibold text-white/45">
                            Saved copy
                          </span>
                        )}
                        {updated && (
                          <span className="shrink-0 text-[10px] font-semibold text-white/35">
                            {updated}
                          </span>
                        )}
                      </div>
                    </div>
                  }
                />
              </div>
            )
          })}
        </div>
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
