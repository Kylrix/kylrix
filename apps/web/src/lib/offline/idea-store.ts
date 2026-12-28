import { ulid } from '@kylrix/protocol'
import type { Idea } from '../../server/ideas'
import { createLocalStore } from './store'
import { capturePendingPatch, pendingBaseOf } from './pending-patch'
import { recordObjectHistory } from './object-history'

export type LocalIdea = Idea & {
  localOnly: true
  pendingAction?: 'create' | 'update'
  pendingDelete?: boolean
  pendingBaseUpdatedAt?: string | null
  pendingPatch?: Record<string, unknown> | null
}

const store = createLocalStore<LocalIdea>('ideas')

export async function listLocalIdeas(): Promise<LocalIdea[]> {
  const rows = await store.list()
  return rows.sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1))
}

export async function getLocalIdea(id: string): Promise<LocalIdea | null> {
  const rows = await store.list()
  return rows.find((row) => row.id === id) ?? null
}

export async function saveLocalIdea(idea: LocalIdea): Promise<void> {
  await store.save(idea)
}

export async function deleteLocalIdea(id: string): Promise<void> {
  await store.remove(id)
}

export async function restoreLocalIdea(id: string): Promise<void> {
  const row = await getLocalIdea(id)
  if (!row?.pendingDelete) return
  await store.save({ ...row, pendingDelete: undefined })
}

export function buildLocalIdea(input: {
  id?: string
  title?: string
  content?: string
  workspaceId?: string | null
  isArticle?: boolean
  isPublic?: boolean
  isGuest?: boolean
  isPublished?: boolean
}): LocalIdea {
  const content = String(input.content ?? '')
  const now = new Date().toISOString()
  const title =
    String(input.title ?? '').trim() ||
    content.trim().split('\n')[0]?.slice(0, 206) ||
    'Untitled'
  return {
    id: input.id?.trim() || ulid(),
    title,
    content,
    summary: null,
    tags: [],
    isPinned: false,
    isLocked: false,
    isEncrypted: false,
    isPublic: Boolean(input.isPublic ?? input.isGuest),
    isGuest: Boolean(input.isGuest ?? input.isPublic),
    isPublished: Boolean(input.isPublished),
    isArticle: Boolean(input.isArticle),
    workspaceId: input.workspaceId ?? null,
    createdAt: now,
    updatedAt: now,
    localOnly: true,
    pendingAction: 'create',
  }
}

export function buildPendingIdeaUpdate(
  idea: Idea & { localOnly?: boolean; pendingAction?: 'create' | 'update' },
  patch: Partial<
    Pick<Idea, 'title' | 'content' | 'tags' | 'isPinned' | 'isPublic' | 'isGuest' | 'isPublished' | 'isArticle'>
  >,
): LocalIdea {
  const shared = patch.isPublic !== undefined ? patch.isPublic : patch.isGuest
  const nextPatch = shared !== undefined ? { ...patch, isPublic: shared, isGuest: shared } : patch
  const next: LocalIdea = {
    ...idea,
    ...nextPatch,
    ...capturePendingPatch(idea, nextPatch),
    updatedAt: new Date().toISOString(),
    localOnly: true,
    pendingAction: idea.localOnly && idea.pendingAction === 'create' ? 'create' : 'update',
  }
  recordObjectHistory('idea', idea.id, idea, next)
  return next
}

export function buildPendingIdeaDelete(idea: Idea): LocalIdea {
  return {
    ...idea,
    pendingBaseUpdatedAt: pendingBaseOf(idea),
    updatedAt: new Date().toISOString(),
    localOnly: true,
    pendingDelete: true,
  }
}
