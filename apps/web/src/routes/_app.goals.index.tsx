import { staticPageHead } from '../lib/site-meta'
import { useEffect, useMemo, useState } from 'react'
import { createFileRoute, useRouter } from '@tanstack/react-router'
import { Check, ChevronRight, Plus, Target } from 'lucide-react'
import { EmptyState } from '../components/shell/PageHeader'
import { EntitySwitchHeader } from '../components/shell/EntitySwitchHeader'
import { ObjectCrudSidebar } from '../components/sidebar/ObjectCrudSidebar'
import { ObjectCard } from '../components/objects/ObjectCard'
import { ObjectCardMeta, priorityColor } from '../components/objects/ObjectCardMeta'
import { useContextMenu } from '../components/context-menu/ContextMenuProvider'
import { buildObjectMenuItems } from '../components/context-menu/ObjectMenu'
import { useWorkspaceMove } from '../components/context-menu/WorkspaceMoveMenu'
import { ShareStatusButton } from '../components/share/ShareStatusButton'
import { useShareSidebar } from '../components/share/ShareSidebarProvider'
import { useObjectSidebar } from '../components/sidebar/object-sidebar-context'
import { useLoginDrawer } from '../components/auth/LoginDrawerProvider'
import {
  useWorkspace,
  getStoredActiveWorkspaceId,
  itemMatchesWorkspaceScope,
  workspaceScopeId,
} from '../components/workspace/WorkspaceProvider'
import { formatDateLabel, formatRelativeTime } from '../lib/format'
import {
  buildPendingGoalDelete,
  buildPendingGoalUpdate,
  deleteLocalGoal,
  saveLocalGoal,
} from '../lib/offline/goal-store'
import type { LocalGoal } from '../lib/offline/goal-store'
import type { Goal, GoalStatus } from '../server/goals'
import { listGoals } from '../server/goals'
import { cancelPending, enqueuePending } from '../lib/local-first/queue'
import { useCachedRows, useLocalRows } from '../lib/local-first/hooks'
import { useLocalFirstCollection } from '../lib/local-first/collection'
import { useShellSession } from '../components/shell/ShellSessionProvider'
import { getShellState } from '../lib/local-first/shell-store'
import { mergeLocalRows } from '../lib/local-first/merge'
import { nudgeSync } from '../lib/local-first/sync'
import { getCurrentSession } from '../server/session'
import { GOALS_DONE_COLLAPSED_PREFERENCE_KEY } from '../lib/preferences'
import { useSyncedBooleanPreference } from '../lib/use-synced-preference'

export const Route = createFileRoute('/_app/goals/')({
  head: () => staticPageHead('goals'),
  validateSearch: (search: Record<string, unknown>): { new?: boolean } => ({
    new:
      search.new === true || search.new === '1' || search.new === 'true' ? true : undefined,
  }),
  loader: async () => {
    if (typeof window !== 'undefined') {
      const snapshot = getShellState()
      return {
        signedIn: Boolean(snapshot?.user),
        goals: [] as Goal[],
        offline: false,
        fromServer: false,
      }
    }
    try {
      const [user, goals] = await Promise.all([getCurrentSession(), listGoals()])
      return { signedIn: Boolean(user), goals, offline: false, fromServer: true }
    } catch {
      return { signedIn: false, goals: [] as Goal[], offline: true, fromServer: false }
    }
  },
  component: GoalsPage,
})

type GoalView = Goal & {
  localOnly?: boolean
  cachedOnly?: boolean
  pendingAction?: 'create' | 'update'
}

const FILTERS: { value: GoalStatus | 'all'; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'todo', label: 'To do' },
  { value: 'in_progress', label: 'In progress' },
  { value: 'done', label: 'Done' },
  { value: 'blocked', label: 'Blocked' },
]

function GoalsPage() {
  const loaderData = Route.useLoaderData()
  const shell = useShellSession()
  const signedIn = Boolean(shell.user)
  const search = Route.useSearch()
  const { active } = useWorkspace()
  const storedWorkspaceId = getStoredActiveWorkspaceId()
  const activeWorkspaceId = active ? workspaceScopeId(active) : storedWorkspaceId
  const { rows: goals } = useLocalFirstCollection<Goal>({
    cacheName: 'goals',
    initialRows: loaderData.goals,
    initialFromServer: loaderData.fromServer,
    initialOffline: loaderData.offline,
    enabled: signedIn,
    fetchRemote: () => listGoals(),
    revalidateKey: activeWorkspaceId ?? 'personal',
    hasScopedRows: (rows) =>
      rows.some((goal) =>
        itemMatchesWorkspaceScope(active, storedWorkspaceId, goal.workspaceId, goal.userId),
      ),
  })
  const { open: openLogin } = useLoginDrawer()
  const { openShare } = useShareSidebar()
  const router = useRouter()
  const { openDetail, openCollaboratorKeys, confirmDelete } = useObjectSidebar()
  const { openMenu } = useContextMenu()
  const getMoveItems = useWorkspaceMove()
  const { rows: localGoals } = useLocalRows<LocalGoal>('goal')
  const cachedGoals = useCachedRows<Goal>('goals')
  const [composerOpen, setComposerOpen] = useState(search.new === true)
  const [filter, setFilter] = useState<GoalStatus | 'all'>('all')
  const [doneCollapsed, setDoneCollapsed] = useSyncedBooleanPreference(
    GOALS_DONE_COLLAPSED_PREFERENCE_KEY,
    true,
  )
  const [, setBusyId] = useState<string | null>(null)

  useEffect(() => {
    if (search.new === true) setComposerOpen(true)
  }, [search.new])

  const closeComposer = () => {
    setComposerOpen(false)
    if (search.new) void router.navigate({ to: '/goals', search: {}, replace: true })
  }

  const allGoals = useMemo<GoalView[]>(
    () => mergeLocalRows<Goal>(goals, cachedGoals, localGoals),
    [goals, cachedGoals, localGoals],
  )

  const viewerId = shell.user?.id ?? null
  const scoped = useMemo(
    () =>
      allGoals
        .filter((goal) => {
          if (!itemMatchesWorkspaceScope(active, storedWorkspaceId, goal.workspaceId, goal.userId)) {
            return false
          }
          if (
            active?.keychainScope === false &&
            goal.isEncrypted &&
            goal.userId !== viewerId
          ) {
            return false
          }
          return true
        })
        .sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt))),
    [allGoals, active, storedWorkspaceId, viewerId],
  )

  const visible = useMemo(
    () => (filter === 'all' ? scoped : scoped.filter((goal) => goal.status === filter)),
    [scoped, filter],
  )
  const activeVisible = useMemo(
    () => visible.filter((goal) => goal.status !== 'done'),
    [visible],
  )
  const doneVisible = useMemo(
    () => visible.filter((goal) => goal.status === 'done'),
    [visible],
  )

  const goalShareUrl = (id: string) => `${window.location.origin}/goal/${id}`

  const markDone = async (goal: GoalView) => {
    setDoneCollapsed(false)
    const updated = buildPendingGoalUpdate(goal, { status: 'done' })
    await saveLocalGoal(updated)
    await enqueuePending('goal', goal.id, 'upsert')
    nudgeSync()
  }

  const setGoalPublic = async (goal: GoalView, next: boolean): Promise<string | null> => {
    const updated = buildPendingGoalUpdate(goal, { isPublic: next }, true)
    await saveLocalGoal(updated)
    await enqueuePending('goal', goal.id, 'upsert')
    nudgeSync()
    return next ? goalShareUrl(goal.id) : null
  }

  const shareGoal = (goal: GoalView) => {
    if (!signedIn) {
      openLogin()
      return
    }
    const title = goal.title || 'Untitled'
    openShare({
      resourceType: 'goal',
      resourceId: goal.id,
      title,
      isPublic: goal.isPublic,
      accentColor: '#A855F7',
      description: 'Share this goal with a public link. Stop sharing anytime from this panel.',
      getShareUrl: async () => (goal.isPublic ? goalShareUrl(goal.id) : setGoalPublic(goal, true)),
      enableShare: () => setGoalPublic(goal, true),
      disableShare: async () => {
        await setGoalPublic(goal, false)
      },
    })
  }

  const showGoalMenu = (goal: GoalView) => {
    openMenu({
      title: `Goal: ${goal.title || 'Untitled'}`,
      items: buildObjectMenuItems({
        kind: 'goal',
        title: goal.title || 'Untitled',
        moveItems: getMoveItems({
          kind: 'goal',
          id: goal.id,
          title: goal.title || 'Untitled',
          row: goal,
          sourceWorkspaceId: goal.workspaceId ?? null,
        }),
        isPublic: goal.isPublic,
        onOpen: () => openDetail('goal', goal.id),
        onCollaboratorKeys: () =>
          openCollaboratorKeys('goal', goal.id, goal.title || 'Untitled'),
        onCopyText: () =>
          navigator.clipboard.writeText(
            goal.description ? `${goal.title}\n\n${goal.description}` : goal.title,
          ),
        onToggleShare: () => shareGoal(goal),
        onDelete: () => confirmDelete({ kind: 'goal', id: goal.id, title: goal.title || 'Untitled', onConfirm: () => remove(goal) }),
      }),
    })
  }

  const renderGoalCard = (goal: GoalView, dull = false) => {
    const due = formatDateLabel(goal.dueDate)
    const updated = formatRelativeTime(goal.updatedAt)
    const description = goal.description
      ? goal.description.replace(/\s+/g, ' ').trim().slice(0, 160)
      : ''
    return (
      <div
        key={goal.id}
        className={dull ? 'opacity-60 saturate-50 transition-opacity hover:opacity-85' : undefined}
      >
        <ObjectCard
          variant="task"
          uniform
          railColor={
            goal.status === 'done' ? 'var(--ob-border-strong)' : priorityColor(goal.priority)
          }
          onClick={() => openDetail('goal', goal.id)}
          onContextMenu={(event) => {
            event.preventDefault()
            event.stopPropagation()
            showGoalMenu(goal)
          }}
          onLongPress={() => showGoalMenu(goal)}
          leading={
            goal.status !== 'done' ? (
              <button
                type="button"
                aria-label={`Mark ${goal.title || 'goal'} as done`}
                title="Mark done"
                onClick={(event) => {
                  event.stopPropagation()
                  void markDone(goal)
                }}
                onPointerDown={(event) => event.stopPropagation()}
                className="flex h-7 w-7 items-center justify-center rounded-lg border border-[var(--ob-border)] bg-[var(--ob-canvas)] text-white transition-colors hover:border-[#10B981] hover:bg-[#10B981]/15 hover:text-[#10B981]"
              >
                <Check size={14} strokeWidth={2.5} />
              </button>
            ) : undefined
          }
          title={goal.title || 'Untitled goal'}
          titleClassName={
            goal.status === 'done'
              ? 'line-clamp-2 min-w-0 flex-1 font-display text-[0.9375rem] font-semibold tracking-[-0.01em] text-white line-through'
              : undefined
          }
          syncKind="goal"
          syncId={goal.id}
          dataSearchHit={`goal:${goal.id}`}
          subtitle={description || undefined}
          trailing={
            <ShareStatusButton
              isPublic={goal.isPublic}
              accentColor="#A855F7"
              onClick={() => shareGoal(goal)}
              label={goal.isPublic ? 'Manage sharing' : 'Share goal'}
            />
          }
          footer={
            <div className="flex items-center justify-between gap-2">
              <ObjectCardMeta
                tags={goal.tags}
                priority={goal.priority}
                dueLabel={due || null}
              />
              <div className="flex shrink-0 items-center gap-1.5 pb-0.5">
                {updated && (
                  <span className="shrink-0 text-[10px] font-semibold text-white">
                    {updated}
                  </span>
                )}
              </div>
            </div>
          }
        />
      </div>
    )
  }

  const remove = async (goal: GoalView) => {
    setBusyId(goal.id)
    try {
      if (!goal.cachedOnly && goal.localOnly && goal.pendingAction === 'create') {
        await deleteLocalGoal(goal.id)
        await cancelPending('goal', goal.id)
      } else {
        const pending = buildPendingGoalDelete(goal)
        await saveLocalGoal(pending)
        await enqueuePending('goal', goal.id, 'delete')
        nudgeSync()
      }
    } finally {
      setBusyId(null)
    }
  }

  return (
    <>
      <EntitySwitchHeader
        group="goals"
        active="goals"
        title="Goals"
        action={
          <button
            type="button"
            onClick={() => setComposerOpen(true)}
            className="hidden items-center gap-2 rounded-xl border border-[#6366F1] bg-[#6366F1] px-4 py-2.5 text-xs font-extrabold text-white shadow-[0_4px_12px_rgba(99,102,241,0.25)] transition-all hover:bg-[#5254E8] md:inline-flex"
          >
            <Plus size={15} strokeWidth={2.5} />
            New Goal
          </button>
        }
      />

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
                  ? 'border-[var(--ob-primary)] bg-[var(--ob-primary)] text-[var(--ob-on-primary)]'
                  : 'border-[var(--ob-border)] bg-[var(--ob-surface)] text-white hover:border-[var(--ob-border-strong)]'
              }`}
            >
              {option.label}
              <span className="ml-1.5 text-white">{count}</span>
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
              ? 'Start with one goal and track your progress.'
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
        <div className="flex flex-col gap-8">
          {activeVisible.length > 0 && (
            <div className="grid items-stretch gap-4 [grid-template-columns:repeat(auto-fill,minmax(min(100%,260px),1fr))] sm:[grid-template-columns:repeat(auto-fill,minmax(280px,1fr))] xl:[grid-template-columns:repeat(auto-fill,minmax(300px,1fr))]">
              {activeVisible.map((goal) => renderGoalCard(goal))}
            </div>
          )}
          {doneVisible.length > 0 && (
            <section aria-label="Done goals">
              {filter === 'done' ? (
                <div className="mb-3 flex items-center gap-2.5">
                  <span className="font-mono text-[10px] font-bold tracking-[0.14em] text-white uppercase">
                    Done
                  </span>
                  <span className="font-mono text-[10px] font-bold text-white">
                    {doneVisible.length}
                  </span>
                  <div className="h-px flex-1 bg-[var(--ob-border)]" />
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setDoneCollapsed(!doneCollapsed)}
                  aria-expanded={!doneCollapsed}
                  aria-controls="done-goals-grid"
                  className="mb-3 flex w-full cursor-pointer items-center gap-2.5 p-0 text-left"
                >
                  <ChevronRight
                    size={14}
                    strokeWidth={2.5}
                    className={`shrink-0 text-white transition-transform duration-150 ${
                      doneCollapsed ? '' : 'rotate-90'
                    }`}
                  />
                  <span className="font-mono text-[10px] font-bold tracking-[0.14em] text-white uppercase">
                    Done
                  </span>
                  <span className="font-mono text-[10px] font-bold text-white">
                    {doneVisible.length}
                  </span>
                  <div className="h-px flex-1 bg-[var(--ob-border)]" />
                </button>
              )}
              {(filter === 'done' || !doneCollapsed) && (
                <div
                  id="done-goals-grid"
                  className="grid items-stretch gap-4 [grid-template-columns:repeat(auto-fill,minmax(min(100%,260px),1fr))] sm:[grid-template-columns:repeat(auto-fill,minmax(280px,1fr))] xl:[grid-template-columns:repeat(auto-fill,minmax(300px,1fr))]"
                >
                  {doneVisible.map((goal) => renderGoalCard(goal, true))}
                </div>
              )}
            </section>
          )}
        </div>
      )}

      <ObjectCrudSidebar
        mode="create"
        kind="goal"
        open={composerOpen}
        onClose={closeComposer}
        workspaceId={activeWorkspaceId}
      />
    </>
  )
}
