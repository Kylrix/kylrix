import { ulid } from '@kylrix/protocol'
import type { FeedAttachmentInput, FeedItem } from '../feed'
import { createLocalStore } from './store'
import { capturePendingPatch, pendingBaseOf } from './pending-patch'
import { recordObjectHistory } from './object-history'

export type LocalFeedItem = FeedItem & {
  localOnly: true
  pendingAction?: 'create' | 'update'
  pendingDelete?: boolean
  pendingBaseUpdatedAt?: string | null
  pendingPatch?: Record<string, unknown> | null
}

const store = createLocalStore<LocalFeedItem>('feed')

export async function listLocalFeedItems(): Promise<LocalFeedItem[]> {
  const rows = await store.list()
  return rows.sort((a, b) => {
    if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1
    return String(b.publishedAt ?? b.createdAt).localeCompare(
      String(a.publishedAt ?? a.createdAt),
    )
  })
}

export async function getLocalFeedItem(id: string): Promise<LocalFeedItem | null> {
  const rows = await store.list()
  return rows.find((row) => row.id === id) ?? null
}

export async function saveLocalFeedItem(item: LocalFeedItem): Promise<void> {
  await store.save(item)
}

export async function deleteLocalFeedItem(id: string): Promise<void> {
  await store.remove(id)
}

export async function restoreLocalFeedItem(id: string): Promise<void> {
  const row = await getLocalFeedItem(id)
  if (!row?.pendingDelete) return
  await store.save({ ...row, pendingDelete: undefined })
}

export function buildLocalFeedItem(input: {
  id?: string
  title?: string
  body?: string
  summary?: string | null
  category?: string
  coverColor?: string | null
  objects?: FeedAttachmentInput[]
  userId?: string | null
  actorName?: string | null
  actorHandle?: string | null
  actorAvatarUrl?: string | null
}): LocalFeedItem {
  const now = new Date().toISOString()
  const body = String(input.body ?? '')
  const title =
    String(input.title ?? '').trim().slice(0, 206) ||
    body.trim().split('\n')[0]?.slice(0, 120) ||
    'Untitled update'
  const objects = Array.isArray(input.objects)
    ? input.objects.map((entry, index) => ({
        id: ulid(),
        entityKind: entry.entityKind,
        entityId: entry.entityId,
        title: entry.title || entry.entityId,
        summary: entry.summary ?? null,
        href: entry.href ?? null,
        imageUrl: null,
        position: index,
        metadata: null,
      }))
    : []
  return {
    id: input.id?.trim() || ulid(),
    userId: input.userId ?? '',
    actorKind: 'user',
    actorId: input.userId ?? null,
    actorName: input.actorName ?? null,
    actorHandle: input.actorHandle ?? null,
    actorAvatarUrl: input.actorAvatarUrl ?? null,
    title,
    body,
    summary: input.summary ?? null,
    category: input.category || 'update',
    sourceKind: 'feed',
    sourceId: null,
    href: null,
    coverColor: input.coverColor ?? null,
    format: 'markdown',
    metadata: null,
    status: 'published',
    isPublished: true,
    isPinned: false,
    isFeatured: false,
    isDeleted: false,
    publishedAt: now,
    createdAt: now,
    updatedAt: now,
    objects,
    localOnly: true,
    pendingAction: 'create',
  }
}

export function buildPendingFeedItemUpdate(
  item: FeedItem & { localOnly?: boolean; pendingAction?: 'create' | 'update' },
  patch: Partial<
    Pick<
      FeedItem,
      | 'title'
      | 'body'
      | 'summary'
      | 'category'
      | 'coverColor'
      | 'format'
      | 'isPinned'
      | 'isPublished'
      | 'href'
    >
  > & { objects?: FeedAttachmentInput[] },
): LocalFeedItem {
  const { objects, ...fields } = patch
  const nextObjects = objects?.map((entry, index) => {
    const existing = item.objects.find(
      (candidate) =>
        candidate.entityKind === entry.entityKind && candidate.entityId === entry.entityId,
    )
    return {
      id: existing?.id ?? ulid(),
      entityKind: entry.entityKind,
      entityId: entry.entityId,
      title: entry.title || existing?.title || entry.entityId,
      summary: entry.summary ?? existing?.summary ?? null,
      href: entry.href ?? existing?.href ?? null,
      imageUrl: existing?.imageUrl ?? null,
      position: index,
      metadata: existing?.metadata ?? null,
      ...(existing?.createdAt !== undefined ? { createdAt: existing.createdAt } : {}),
    }
  })
  const next = {
    ...item,
    ...fields,
    ...(nextObjects ? { objects: nextObjects } : {}),
    ...(fields.body !== undefined && fields.summary === undefined
      ? { summary: fields.body.replace(/\s+/g, ' ').trim().slice(0, 280) || null }
      : {}),
    ...capturePendingPatch(item, patch),
    updatedAt: new Date().toISOString(),
    localOnly: true as const,
    pendingAction: item.localOnly && item.pendingAction === 'create' ? ('create' as const) : ('update' as const),
  }
  recordObjectHistory('feed', item.id, item, next)
  return next
}

export function buildPendingFeedItemDelete(item: FeedItem): LocalFeedItem {
  return {
    ...item,
    pendingBaseUpdatedAt: pendingBaseOf(item),
    updatedAt: new Date().toISOString(),
    localOnly: true,
    pendingDelete: true,
  }
}
