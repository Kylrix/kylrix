import { ulid } from '@kylrix/protocol'
import type { Goal } from '../../server/goals'
import { createLocalStore } from './store'
import { capturePendingPatch, pendingBaseOf } from './pending-patch'
import { recordObjectHistory } from './object-history'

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
  await store.save({ ...row, pendingDelete: undefined })
}

export function buildLocalGoal(input: {
  id?: string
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
    id: input.id?.trim() || ulid(),
    title: input.title.trim().slice(0, 206),
    description: String(input.description ?? '').slice(0, 20_000),
    status: input.status ?? 'todo',
    priority: input.priority ?? 'medium',
    dueDate: input.dueDate ?? null,
    completedAt: null,
    workspaceId: input.workspaceId ?? null,
    tags: input.tags ?? [],
    isPublic: false,
    isGuest: false,
    isPublished: false,
    isEncrypted: false,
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
      'title' | 'description' | 'status' | 'priority' | 'dueDate' | 'tags' | 'isPublic' | 'isGuest' | 'reminderEnabled'
    >
  >,
  shareChanged = false,
): LocalGoal {
  const reminderChanged =
    patch.reminderEnabled !== undefined
      ? patch.reminderEnabled !== goal.reminderEnabled
      : Boolean(goal.reminderChanged)
  const shared = patch.isPublic !== undefined ? patch.isPublic : patch.isGuest
  const nextPatch = shared !== undefined ? { ...patch, isPublic: shared, isGuest: shared } : patch
  const now = new Date().toISOString()
  const next: LocalGoal = {
    ...goal,
    ...nextPatch,
    ...(nextPatch.status !== undefined
      ? { completedAt: nextPatch.status === 'done' ? (goal.completedAt ?? now) : null }
      : {}),
    ...capturePendingPatch(goal, nextPatch),
    updatedAt: now,
    localOnly: true,
    pendingAction: goal.localOnly && goal.pendingAction === 'create' ? 'create' : 'update',
    shareChanged: shareChanged || Boolean((goal as LocalGoal).shareChanged),
    reminderChanged: reminderChanged || Boolean(goal.reminderChanged),
  }
  recordObjectHistory('goal', goal.id, goal, next)
  return next
}

export function buildPendingGoalDelete(goal: Goal): LocalGoal {
  return {
    ...goal,
    pendingBaseUpdatedAt: pendingBaseOf(goal),
    updatedAt: new Date().toISOString(),
    localOnly: true,
    pendingDelete: true,
  }
}
