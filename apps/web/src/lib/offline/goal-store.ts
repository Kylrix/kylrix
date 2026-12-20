import type { Goal } from '../../server/goals'
import { createLocalStore } from './store'
import { capturePendingPatch, pendingBaseOf } from './pending-patch'

export type LocalGoal = Goal & {
  localOnly: true
  pendingAction?: 'create' | 'update'
  pendingDelete?: boolean
  shareChanged?: boolean
  reminderChanged?: boolean
  pendingBaseUpdatedAt?: string | null
  pendingPatch?: Record<string, unknown> | null
}

const store = createLocalStore<LocalGoal>('goals')

export async function listLocalGoals(): Promise<LocalGoal[]> {
  const rows = await store.list()
  return rows.sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1))
}

export async function getLocalGoal(id: string): Promise<LocalGoal | null> {
  const rows = await store.list()
  return rows.find((row) => row.id === id) ?? null
}

export async function saveLocalGoal(goal: LocalGoal): Promise<void> {
  await store.save(goal)
}

export async function deleteLocalGoal(id: string): Promise<void> {
  await store.remove(id)
}

export async function restoreLocalGoal(id: string): Promise<void> {
  const row = await getLocalGoal(id)
  if (!row?.pendingDelete) return
  if (row.pendingAction) {
    await store.save({ ...row, pendingDelete: undefined })
  } else {
    await store.remove(id)
  }
}

export function buildLocalGoal(input: {
  title: string
  description?: string
  priority?: string
  status?: Goal['status']
  dueDate?: string | null
  workspaceId?: string | null
  tags?: string[]
}): LocalGoal {
  const now = new Date().toISOString()
  return {
    id: crypto.randomUUID(),
    title: input.title.trim().slice(0, 206),
    description: String(input.description ?? '').slice(0, 20_000),
    status: input.status ?? 'todo',
    priority: input.priority ?? 'medium',
    dueDate: input.dueDate ?? null,
    completedAt: null,
    workspaceId: input.workspaceId ?? null,
    tags: input.tags ?? [],
    isPublic: false,
    reminderEnabled: true,
    createdAt: now,
    updatedAt: now,
    localOnly: true,
    pendingAction: 'create',
  }
}

export function buildPendingGoalUpdate(
  goal: Goal & { localOnly?: boolean; pendingAction?: 'create' | 'update'; reminderChanged?: boolean },
  patch: Partial<
    Pick<
      Goal,
      'title' | 'description' | 'status' | 'priority' | 'dueDate' | 'tags' | 'isPublic' | 'reminderEnabled'
    >
  >,
  shareChanged = false,
): LocalGoal {
  const reminderChanged =
    patch.reminderEnabled !== undefined
      ? patch.reminderEnabled !== goal.reminderEnabled
      : Boolean(goal.reminderChanged)
  return {
    ...goal,
    ...patch,
    ...capturePendingPatch(goal as unknown as Record<string, unknown>, patch),
    updatedAt: new Date().toISOString(),
    localOnly: true,
    pendingAction: goal.localOnly && goal.pendingAction === 'create' ? 'create' : 'update',
    shareChanged: shareChanged || Boolean(goal.shareChanged),
    reminderChanged: reminderChanged || Boolean(goal.reminderChanged),
  }
}

export function buildPendingGoalDelete(goal: Goal): LocalGoal {
  return {
    ...goal,
    pendingBaseUpdatedAt: pendingBaseOf(goal as unknown as Record<string, unknown>),
    updatedAt: new Date().toISOString(),
    localOnly: true,
    pendingDelete: true,
  }
}
