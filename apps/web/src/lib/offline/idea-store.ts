import type { Idea } from '../../server/ideas'
import { createLocalStore } from './store'

export type LocalIdea = Idea & { localOnly: true }

const store = createLocalStore<LocalIdea>('ideas')

export async function listLocalIdeas(): Promise<LocalIdea[]> {
  const rows = await store.list()
  return rows.sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1))
}

export async function saveLocalIdea(idea: LocalIdea): Promise<void> {
  await store.save(idea)
}

export async function deleteLocalIdea(id: string): Promise<void> {
  await store.remove(id)
}

export function buildLocalIdea(input: { title?: string; content?: string; workspaceId?: string | null }): LocalIdea {
  const content = String(input.content ?? '')
  const now = new Date().toISOString()
  const title =
    String(input.title ?? '').trim() ||
    content.trim().split('\n')[0]?.slice(0, 206) ||
    'Untitled'
  return {
    id: crypto.randomUUID(),
    title,
    content,
    summary: null,
    tags: [],
    isPinned: false,
    isLocked: false,
    isEncrypted: false,
    isPublic: false,
    workspaceId: input.workspaceId ?? null,
    createdAt: now,
    updatedAt: now,
    localOnly: true,
  }
}
