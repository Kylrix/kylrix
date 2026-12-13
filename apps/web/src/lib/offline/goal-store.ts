import type { Goal } from '../../server/goals'
import { createLocalStore } from './store'

export type LocalGoal = Goal & { localOnly: true }

const store = createLocalStore<LocalGoal>('goals')

export async function listLocalGoals(): Promise<LocalGoal[]> {
  const rows = await store.list()
  return rows.sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1))
}

export async function saveLocalGoal(goal: LocalGoal): Promise<void> {
  await store.save(goal)
}

export async function deleteLocalGoal(id: string): Promise<void> {
  await store.remove(id)
}

export function buildLocalGoal(input: {
  title: string
  description?: string
  priority?: string
  dueDate?: string | null
  workspaceId?: string | null
}): LocalGoal {
  const now = new Date().toISOString()
  return {
    id: crypto.randomUUID(),
    title: input.title.trim().slice(0, 206),
    description: String(input.description ?? '').slice(0, 20_000),
    status: 'todo',
    priority: input.priority ?? 'medium',
    dueDate: input.dueDate ?? null,
    completedAt: null,
    workspaceId: input.workspaceId ?? null,
    tags: [],
    isPublic: false,
    createdAt: now,
    updatedAt: now,
    localOnly: true,
  }
}
