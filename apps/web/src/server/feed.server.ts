import { ulid } from '@kylrix/protocol'
import { getRequestHeaders } from '@tanstack/react-start/server'
import { and, desc, eq, inArray, sql } from 'drizzle-orm'
import { auth } from './auth'
import { db } from './db/client'
import {
  agents,
  agenticSessions,
  articleChapters,
  events,
  feedComments,
  feedItemObjects,
  feedItems,
  feedLikes,
  feedReposts,
  feedSaves,
  forms,
  goals,
  ideas,
  profiles,
  user,
  workflows,
  workspaceObjects,
} from './db/schema'
import { ensureFeedSchema } from './db/migrate-feed'
import { broadcastRealtimeEvent } from './realtime'
import { conflictResult, isStaleExpected, parseExpectedUpdatedAt } from './sync-guard'
import { canWriteToWorkspace } from './workspaces.server'
import type { SyncMutationResult } from './sync-guard'
import type { JsonObject } from '../lib/json-value'
import type {
  ArticleChapter,
  ArticleChapterInput,
  CreateFeedItemInput,
  FeedActorInput,
  FeedAttachmentInput,
  FeedComment,
  FeedInteractionState,
  FeedItem,
  FeedObjectSnapshot,
  FeedRepostMode,
  PublishableObject,
  PublishableObjectKind,
  PublishObjectInput,
  PublicArticle,
  UpdateFeedItemInput,
} from '../lib/feed'
import { EXCLUDED_PUBLISH_KINDS } from '../lib/feed'
import { loadCollabResource } from './access.server'
import { oauthActorAllowsWorkspace, oauthActorWorkspaceRestricted, oauthGrantAllowsResource } from './oauth-workspace-grants.server'
import type { BearerAuth } from './pats'

const FEED_LIMIT = 60
const OBJECT_LIMIT = 120
const FEED_BODY_LIMIT = 200_000
const FEED_TITLE_LIMIT = 206

function parseJsonRecord(raw: string | null | undefined): Record<string, unknown> {
  if (!raw) return {}
  try {
    const parsed: unknown = JSON.parse(raw)
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>
    }
  } catch {
    /* malformed metadata */
  }
  return {}
}


function parseTags(raw: string | null | undefined): string[] {
  if (!raw) return []
  try {
    const parsed: unknown = JSON.parse(raw)
    return Array.isArray(parsed)
      ? parsed.filter((tag): tag is string => typeof tag === 'string')
      : []
  } catch {
    return raw
      .split(',')
      .map((tag) => tag.trim())
      .filter(Boolean)
  }
}

function asMetadata(raw: string | null | undefined): JsonObject | null {
  const record = parseJsonRecord(raw)
  return Object.keys(record).length > 0 ? (record as JsonObject) : null
}

function snippet(raw: string | null | undefined, max = 320): string | null {
  if (!raw) return null
  const text = raw
    .replace(/[#>*_`~\-[\]()!]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  if (!text) return null
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text
}

function clampTitle(raw: unknown, fallback = 'Untitled update'): string {
  const text = typeof raw === 'string' ? raw.trim() : ''
  return (text || fallback).slice(0, FEED_TITLE_LIMIT)
}

function clampBody(raw: unknown): string {
  return typeof raw === 'string' ? raw.slice(0, FEED_BODY_LIMIT) : ''
}

function normalizeHandle(raw: unknown): string | null {
  const text = typeof raw === 'string' ? raw.trim().replace(/^@/, '').toLowerCase() : ''
  return text ? text.slice(0, 64) : null
}

function normalizePublishKind(raw: unknown): PublishableObjectKind | null {
  const value = String(raw ?? '').trim().toLowerCase()
  if (!value) return null
  if (EXCLUDED_PUBLISH_KINDS.has(value)) {
    throw new Error('Vault items and auth codes cannot be published to the feed')
  }
  if (value === 'note' || value === 'notes' || value === 'article') return 'idea'
  if (value === 'task' || value === 'tasks') return 'goal'
  if (value === 'workflow' || value === 'workflows') return 'flow'
  if (
    value === 'agent_session' ||
    value === 'agentic_session' ||
    value === 'agentic_sessions' ||
    value === 'session' ||
    value === 'sessions'
  ) {
    return 'agent_session'
  }
  if (value === 'feed_item' || value === 'post') return null
  if (value === 'idea' || value === 'goal' || value === 'event' || value === 'form' || value === 'flow' || value === 'agent') {
    return value
  }
  return null
}

function normalizeAttachKind(raw: unknown): string {
  const value = String(raw ?? '').trim().toLowerCase()
  if (!value) throw new Error('Choose an object to attach')
  if (EXCLUDED_PUBLISH_KINDS.has(value)) {
    throw new Error('Vault items and auth codes cannot be attached to the feed')
  }
  if (value === 'article') return 'idea'
  if (value === 'note' || value === 'notes') return 'idea'
  if (value === 'task' || value === 'tasks') return 'goal'
  if (value === 'workflow' || value === 'workflows') return 'flow'
  if (value === 'session' || value === 'sessions' || value === 'agentic_session' || value === 'agentic_sessions') {
    return 'agent_session'
  }
  if (value === 'feed_item' || value === 'post') return 'feed'
  if (
    value === 'idea' ||
    value === 'goal' ||
    value === 'event' ||
    value === 'form' ||
    value === 'flow' ||
    value === 'agent_session' ||
    value === 'agent' ||
    value === 'feed'
  ) {
    return value
  }
  throw new Error('That object type cannot be added to the feed')
}

function actorFromInput(input: FeedActorInput | null | undefined, fallback: {
  actorKind: string
  actorId: string | null
  actorName: string | null
  actorHandle: string | null
  actorAvatarUrl: string | null
}) {
  const pickString = (value: unknown, max = 160): string | null => {
    const text = typeof value === 'string' ? value.trim() : ''
    return text ? text.slice(0, max) : null
  }
  const actorKind = pickString(input?.actorKind, 32)
  const actorId = pickString(input?.actorId, 120)
  const actorName = pickString(input?.actorName, 160)
  const actorHandle = normalizeHandle(input?.actorHandle)
  const actorAvatarUrl = pickString(input?.actorAvatarUrl, 600)
  return {
    actorKind: actorKind || fallback.actorKind,
    actorId: actorId ?? fallback.actorId,
    actorName: actorName ?? fallback.actorName,
    actorHandle: actorHandle ?? fallback.actorHandle,
    actorAvatarUrl: actorAvatarUrl ?? fallback.actorAvatarUrl,
  }
}

async function resolveUserActor(userId: string, input?: FeedActorInput | null) {
  const [profileRow, userRow] = await Promise.all([
    db
      .select({
        username: profiles.username,
        displayName: profiles.displayName,
        avatarUrl: profiles.avatarUrl,
      })
      .from(profiles)
      .where(eq(profiles.userId, userId))
      .limit(1)
      .then((rows) => rows.at(0) ?? null)
      .catch(() => null),
    db
      .select({ name: user.name, username: user.username, image: user.image })
      .from(user)
      .where(eq(user.id, userId))
      .limit(1)
      .then((rows) => rows.at(0) ?? null)
      .catch(() => null),
  ])
  const fallback = {
    actorKind: 'user',
    actorId: userId,
    actorName: profileRow?.displayName || userRow?.name || 'Kylrix user',
    actorHandle: normalizeHandle(profileRow?.username || userRow?.username),
    actorAvatarUrl: profileRow?.avatarUrl || userRow?.image || null,
  }
  return actorFromInput(input, fallback)
}

async function currentUserId(): Promise<string | null> {
  const session = await auth.api.getSession({ headers: getRequestHeaders() })
  return session?.user.id ?? null
}

function mapObjectRow(row: typeof feedItemObjects.$inferSelect): FeedObjectSnapshot {
  return {
    id: row.id,
    entityKind: row.entityKind,
    entityId: row.entityId,
    title: row.title,
    summary: row.summary,
    href: row.href,
    imageUrl: row.imageUrl,
    position: Number(row.position) || 0,
    metadata: asMetadata(row.metadata),
    createdAt: row.createdAt,
  }
}

function mapFeedRow(
  row: typeof feedItems.$inferSelect,
  objects: FeedObjectSnapshot[] = [],
): FeedItem {
  return {
    id: row.id,
    userId: row.userId,
    actorKind: row.actorKind || 'user',
    actorId: row.actorId,
    actorName: row.actorName,
    actorHandle: row.actorHandle,
    actorAvatarUrl: row.actorAvatarUrl,
    title: row.title,
    body: row.body,
    summary: row.summary,
    category: row.category || 'update',
    sourceKind: row.sourceKind,
    sourceId: row.sourceId,
    href: row.href,
    coverColor: row.coverColor,
    format: row.format || 'markdown',
    metadata: asMetadata(row.metadata),
    status: row.status || 'published',
    isPublished: Boolean(row.isPublished),
    isPinned: Boolean(row.isPinned),
    isFeatured: Boolean(row.isFeatured),
    isDeleted: Boolean(row.isDeleted),
    publishedAt: row.publishedAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    objects: objects.sort((a, b) => a.position - b.position || a.id.localeCompare(b.id)),
  }
}

async function attachObjectsToFeedItems(
  rows: Array<typeof feedItems.$inferSelect>,
  viewerId?: string | null,
): Promise<FeedItem[]> {
  if (rows.length === 0) return []
  const ids = rows.map((row) => row.id)
  const [objectRows, likeRows, commentRows, repostRows, likedRows, repostedRows, savedRows] =
    await Promise.all([
      db
        .select()
        .from(feedItemObjects)
        .where(inArray(feedItemObjects.feedItemId, ids))
        .orderBy(feedItemObjects.position),
      db
        .select({ feedItemId: feedLikes.feedItemId, total: sql<number>`count(*)` })
        .from(feedLikes)
        .where(inArray(feedLikes.feedItemId, ids))
        .groupBy(feedLikes.feedItemId),
      db
        .select({ feedItemId: feedComments.feedItemId, total: sql<number>`count(*)` })
        .from(feedComments)
        .where(and(inArray(feedComments.feedItemId, ids), eq(feedComments.isDeleted, false)))
        .groupBy(feedComments.feedItemId),
      db
        .select({ feedItemId: feedReposts.feedItemId, total: sql<number>`count(*)` })
        .from(feedReposts)
        .where(inArray(feedReposts.feedItemId, ids))
        .groupBy(feedReposts.feedItemId),
      viewerId
        ? db
            .select({ feedItemId: feedLikes.feedItemId })
            .from(feedLikes)
            .where(and(eq(feedLikes.userId, viewerId), inArray(feedLikes.feedItemId, ids)))
        : Promise.resolve([]),
      viewerId
        ? db
            .select({ feedItemId: feedReposts.feedItemId, repostKind: feedReposts.repostKind })
            .from(feedReposts)
            .where(and(eq(feedReposts.userId, viewerId), inArray(feedReposts.feedItemId, ids)))
        : Promise.resolve([]),
      viewerId
        ? db
            .select({ feedItemId: feedSaves.feedItemId })
            .from(feedSaves)
            .where(and(eq(feedSaves.userId, viewerId), inArray(feedSaves.feedItemId, ids)))
        : Promise.resolve([]),
    ])
  const byFeed = new Map<string, FeedObjectSnapshot[]>()
  for (const objectRow of objectRows) {
    const list = byFeed.get(objectRow.feedItemId) ?? []
    list.push(mapObjectRow(objectRow))
    byFeed.set(objectRow.feedItemId, list)
  }
  const toCountMap = (list: Array<{ feedItemId: string; total: number | string }>) => {
    const map = new Map<string, number>()
    for (const row of list) map.set(row.feedItemId, Number(row.total) || 0)
    return map
  }
  const likeCounts = toCountMap(likeRows)
  const commentCounts = toCountMap(commentRows)
  const repostCounts = toCountMap(repostRows)

  const viewerLiked = new Set(likedRows.map((row) => row.feedItemId))
  const viewerRepostModes = new Map<string, FeedRepostMode>()
  for (const row of repostedRows) {
    viewerRepostModes.set(row.feedItemId, row.repostKind === 'quote' ? 'quote' : 'repost')
  }
  const viewerSaved = new Set(savedRows.map((row) => row.feedItemId))

  return rows.map((row) => ({
    ...mapFeedRow(row, byFeed.get(row.id) ?? []),
    likeCount: likeCounts.get(row.id) ?? 0,
    commentCount: commentCounts.get(row.id) ?? 0,
    repostCount: repostCounts.get(row.id) ?? 0,
    likedByViewer: viewerLiked.has(row.id),
    repostedByViewer: viewerRepostModes.has(row.id),
    repostModeByViewer: viewerRepostModes.get(row.id) ?? null,
    savedByViewer: viewerSaved.has(row.id),
  }))
}

export type ReadFeedOptions = {
  limit?: number
  category?: string | null
  sourceKind?: string | null
  userId?: string | null
  authorHandle?: string | null
  includeUnpublished?: boolean
  viewerId?: string | null
}

export async function readFeed(options: ReadFeedOptions = {}): Promise<FeedItem[]> {
  await ensureFeedSchema()
  const limit = Math.max(1, Math.min(options.limit ?? 40, FEED_LIMIT))
  const parts = [eq(feedItems.isDeleted, false)]
  if (!options.includeUnpublished) parts.push(eq(feedItems.isPublished, true))
  if (options.category) parts.push(eq(feedItems.category, options.category))
  if (options.sourceKind) parts.push(eq(feedItems.sourceKind, options.sourceKind))
  if (options.userId) parts.push(eq(feedItems.userId, options.userId))
  if (options.authorHandle) {
    const handle = normalizeHandle(options.authorHandle)
    if (handle) {
      const profileRows = await db
        .select({ userId: profiles.userId })
        .from(profiles)
        .where(eq(profiles.username, handle))
        .limit(1)
      const profileUserId = profileRows.at(0)?.userId ?? null
      if (profileUserId) parts.push(eq(feedItems.userId, profileUserId))
      else parts.push(sql`lower(${feedItems.actorHandle}) = ${handle}`)
    }
  }
  const rows = await db
    .select()
    .from(feedItems)
    .where(and(...parts))
    .orderBy(desc(feedItems.isPinned), desc(feedItems.publishedAt), desc(feedItems.createdAt))
    .limit(limit)
  return attachObjectsToFeedItems(rows, options.viewerId)
}

export async function readFeedItem(
  id: string,
  viewerId?: string | null,
): Promise<FeedItem | null> {
  await ensureFeedSchema()
  const rows = await db
    .select()
    .from(feedItems)
    .where(and(eq(feedItems.id, id), eq(feedItems.isDeleted, false)))
    .limit(1)
  const row = rows.at(0)
  if (!row) return null
  const items = await attachObjectsToFeedItems([row], viewerId)
  return items[0] ?? null
}

async function writeFeedObjects(feedItemId: string, inputs: FeedAttachmentInput[] | undefined, now: string) {
  if (!inputs) return
  const normalized = inputs
    .map((input) => ({
      entityKind: normalizeAttachKind(input.entityKind),
      entityId: input.entityId.trim().slice(0, 120),
      title: typeof input.title === 'string' ? input.title.trim().slice(0, 206) : '',
      summary: typeof input.summary === 'string' ? input.summary.trim().slice(0, 500) : null,
      href: typeof input.href === 'string' && input.href.trim() ? input.href.trim().slice(0, 500) : null,
    }))
    .filter((entry) => entry.entityId)
    .slice(0, 24)
  const deduped = new Map<string, (typeof normalized)[number]>()
  for (const entry of normalized) deduped.set(`${entry.entityKind}:${entry.entityId}`, entry)
  await db.delete(feedItemObjects).where(eq(feedItemObjects.feedItemId, feedItemId))
  let position = 0
  for (const entry of deduped.values()) {
    await db.insert(feedItemObjects).values({
      id: ulid(),
      feedItemId,
      entityKind: entry.entityKind,
      entityId: entry.entityId,
      title: entry.title || entry.entityId,
      summary: entry.summary,
      href: entry.href,
      imageUrl: null,
      position,
      createdAt: now,
    })
    position += 1
  }
}

async function snapshotAttachment(
  userId: string,
  input: FeedAttachmentInput,
  position: number,
): Promise<FeedObjectSnapshot | null> {
  const kind = normalizeAttachKind(input.entityKind)
  const entityId = input.entityId.trim()
  if (!entityId) return null
  if (kind === 'feed') {
    const rows = await db
      .select()
      .from(feedItems)
      .where(
        and(
          eq(feedItems.id, entityId),
          eq(feedItems.userId, userId),
          eq(feedItems.isDeleted, false),
        ),
      )
      .limit(1)
    const row = rows.at(0)
    if (!row) throw new Error('Feed item not found')
    return {
      id: ulid(),
      entityKind: 'feed',
      entityId: row.id,
      title: input.title?.trim() || row.title || 'Feed item',
      summary: input.summary ?? row.summary ?? snippet(row.body),
      href: input.href || `/feed/${row.id}`,
      imageUrl: null,
      position,
      metadata: null,
    }
  }
  const snapshot = await resolvePublishableSnapshot(userId, kind as PublishableObjectKind, entityId)
  return {
    id: ulid(),
    entityKind: snapshot.kind,
    entityId,
    title: input.title?.trim() || snapshot.title,
    summary: input.summary ?? snapshot.summary,
    href: input.href || snapshot.href,
    imageUrl: null,
    position,
    metadata: null,
  }
}

export async function createFeedItemForUser(
  userId: string,
  input: CreateFeedItemInput,
): Promise<FeedItem> {
  await ensureFeedSchema()
  const actor = await resolveUserActor(userId, input)
  const title = clampTitle(input.title, snippet(input.body, 120) || 'Untitled update')
  const body = clampBody(input.body)
  if (!title && !body.trim()) throw new Error('Add a title or some content first')
  const now = new Date().toISOString()
  const id = typeof input.id === 'string' && input.id.trim() ? input.id.trim().slice(0, 64) : ulid()
  const category = (input.category || 'update').toString().trim().slice(0, 40) || 'update'
  const format = (input.format || 'markdown').toString().trim().slice(0, 32) || 'markdown'
  const summary =
    typeof input.summary === 'string' && input.summary.trim()
      ? input.summary.trim().slice(0, 500)
      : snippet(body, 280)
  const existingRows = await db
    .select({ id: feedItems.id, userId: feedItems.userId, createdAt: feedItems.createdAt })
    .from(feedItems)
    .where(eq(feedItems.id, id))
    .limit(1)
  const existing = existingRows.at(0)
  if (existing && existing.userId !== userId) throw new Error('Feed item not found')
  if (existing) {
    await db
      .update(feedItems)
      .set({
        actorKind: actor.actorKind,
        actorId: actor.actorId,
        actorName: actor.actorName,
        actorHandle: actor.actorHandle,
        actorAvatarUrl: actor.actorAvatarUrl,
        title,
        body,
        summary,
        category,
        coverColor: typeof input.coverColor === 'string' ? input.coverColor.slice(0, 40) : null,
        href: typeof input.href === 'string' ? input.href.slice(0, 500) : null,
        format,
        isPublished: true,
        status: 'published',
        publishedAt: now,
        updatedAt: now,
      })
      .where(eq(feedItems.id, id))
  } else {
    await db.insert(feedItems).values({
      id,
      userId,
      actorKind: actor.actorKind,
      actorId: actor.actorId,
      actorName: actor.actorName,
      actorHandle: actor.actorHandle,
      actorAvatarUrl: actor.actorAvatarUrl,
      title,
      body,
      summary,
      category,
      sourceKind: 'feed',
      sourceId: null,
      href: typeof input.href === 'string' ? input.href.slice(0, 500) : null,
      coverColor: typeof input.coverColor === 'string' ? input.coverColor.slice(0, 40) : null,
      format,
      status: 'published',
      isPublished: true,
      isPinned: false,
      isFeatured: false,
      isDeleted: false,
      publishedAt: now,
      createdAt: now,
      updatedAt: now,
    })
  }
  const attachments: FeedObjectSnapshot[] = []
  const inputs = Array.isArray(input.objects) ? input.objects.slice(0, 24) : []
  let position = 0
  for (const entry of inputs) {
    const snapshot = await snapshotAttachment(userId, entry, position).catch(() => null)
    if (snapshot) {
      attachments.push(snapshot)
      position += 1
    }
  }
  await db.delete(feedItemObjects).where(eq(feedItemObjects.feedItemId, id))
  if (attachments.length > 0) {
    await db.insert(feedItemObjects).values(
      attachments.map((entry) => ({
        id: entry.id,
        feedItemId: id,
        entityKind: entry.entityKind,
        entityId: entry.entityId,
        title: entry.title,
        summary: entry.summary,
        href: entry.href,
        imageUrl: entry.imageUrl,
        position: entry.position,
        metadata: null,
        createdAt: now,
      })),
    )
  }
  const created = await readFeedItem(id)
  if (!created) throw new Error('Could not create feed item')
  await broadcastRealtimeEvent({
    userId,
    kind: 'feed',
    rowId: id,
    action: existing ? 'update' : 'create',
    tableId: 'feed_items',
    payload: created,
  })
  return created
}

export const __serverFn_createFeedItem_validator = (input: CreateFeedItemInput) => ({
  id: input.id ? String(input.id).slice(0, 64) : undefined,
  title: typeof input.title === 'string' ? input.title.slice(0, FEED_TITLE_LIMIT) : undefined,
  body: clampBody(input.body),
  summary: typeof input.summary === 'string' ? input.summary.slice(0, 500) : undefined,
  category: typeof input.category === 'string' ? input.category.slice(0, 40) : undefined,
  coverColor: typeof input.coverColor === 'string' ? input.coverColor.slice(0, 40) : undefined,
  format: typeof input.format === 'string' ? input.format.slice(0, 32) : undefined,
  href: typeof input.href === 'string' ? input.href.slice(0, 500) : undefined,
  actorKind: input.actorKind ? String(input.actorKind).slice(0, 32) : undefined,
  actorId: input.actorId ? String(input.actorId).slice(0, 120) : undefined,
  actorName: input.actorName ? String(input.actorName).slice(0, 160) : undefined,
  actorHandle: input.actorHandle ? normalizeHandle(input.actorHandle) ?? undefined : undefined,
  actorAvatarUrl: input.actorAvatarUrl ? String(input.actorAvatarUrl).slice(0, 600) : undefined,
  objects: Array.isArray(input.objects)
    ? input.objects.slice(0, 24).map((entry) => ({
        entityKind: String(entry.entityKind),
        entityId: String(entry.entityId),
        title: entry.title ? String(entry.title).slice(0, 206) : undefined,
        summary: typeof entry.summary === 'string' ? entry.summary.slice(0, 500) : null,
        href: typeof entry.href === 'string' ? entry.href.slice(0, 500) : null,
      }))
    : [],
})
export const __serverFn_createFeedItem_handler = async ({
  data,
}: {
  data: ReturnType<typeof __serverFn_createFeedItem_validator>
}): Promise<FeedItem> => {
  const userId = await currentUserId()
  if (!userId) throw new Error('Sign in to post to the feed')
  return createFeedItemForUser(userId, data)
}

export const __serverFn_updateFeedItem_validator = (input: UpdateFeedItemInput) => ({
  id: String(input.id),
  expectedUpdatedAt: parseExpectedUpdatedAt(input.expectedUpdatedAt),
  title: input.title === undefined ? undefined : String(input.title).slice(0, FEED_TITLE_LIMIT),
  body: input.body === undefined ? undefined : clampBody(input.body),
  summary:
    input.summary === undefined
      ? undefined
      : input.summary === null
        ? null
        : String(input.summary).slice(0, 500),
  category: input.category === undefined ? undefined : String(input.category).slice(0, 40),
  coverColor:
    input.coverColor === undefined
      ? undefined
      : input.coverColor === null
        ? null
        : String(input.coverColor).slice(0, 40),
  format: input.format === undefined ? undefined : String(input.format).slice(0, 32),
  isPinned: input.isPinned === undefined ? undefined : Boolean(input.isPinned),
  isPublished: input.isPublished === undefined ? undefined : Boolean(input.isPublished),
  href:
    input.href === undefined ? undefined : input.href === null ? null : String(input.href).slice(0, 500),
  objects: Array.isArray(input.objects)
    ? input.objects.slice(0, 24).map((entry) => ({
        entityKind: String(entry.entityKind),
        entityId: String(entry.entityId),
        title: entry.title ? String(entry.title).slice(0, 206) : undefined,
        summary: typeof entry.summary === 'string' ? entry.summary.slice(0, 500) : null,
        href: typeof entry.href === 'string' ? entry.href.slice(0, 500) : null,
      }))
    : undefined,
})
export async function updateFeedItemForUser(
  userId: string,
  data: UpdateFeedItemInput & { expectedUpdatedAt?: string | null },
): Promise<SyncMutationResult & { item?: FeedItem }> {
  await ensureFeedSchema()
  const rows = await db
    .select({
      id: feedItems.id,
      userId: feedItems.userId,
      isDeleted: feedItems.isDeleted,
      updatedAt: feedItems.updatedAt,
    })
    .from(feedItems)
    .where(eq(feedItems.id, data.id))
    .limit(1)
  const row = rows.at(0)
  if (!row) throw new Error('Feed item not found')
  if (row.userId !== userId) throw new Error('You do not have access to this feed item')
  if (row.isDeleted) return conflictResult(data.id, 'trashed', row.updatedAt)
  if (isStaleExpected(data.expectedUpdatedAt, row.updatedAt)) {
    return conflictResult(data.id, 'stale', row.updatedAt)
  }
  const now = new Date().toISOString()
  const patch: Partial<typeof feedItems.$inferInsert> = { updatedAt: now }
  if (data.title !== undefined) patch.title = clampTitle(data.title, 'Untitled update')
  if (data.body !== undefined) patch.body = clampBody(data.body)
  if (data.summary !== undefined) patch.summary = data.summary
  if (data.category !== undefined) patch.category = data.category.trim() || 'update'
  if (data.coverColor !== undefined) patch.coverColor = data.coverColor
  if (data.format !== undefined) patch.format = data.format.trim() || 'markdown'
  if (data.isPinned !== undefined) patch.isPinned = data.isPinned
  if (data.isPublished !== undefined) {
    patch.isPublished = data.isPublished
    patch.status = data.isPublished ? 'published' : 'draft'
  }
  if (data.href !== undefined) patch.href = data.href
  if (data.summary === undefined && data.body !== undefined) {
    patch.summary = snippet(data.body, 280)
  }
  await db.update(feedItems).set(patch).where(eq(feedItems.id, data.id))
  if (data.objects !== undefined) {
    await writeFeedObjects(data.id, data.objects, now)
  }
  const item = await readFeedItem(data.id)
  if (item) {
    await broadcastRealtimeEvent({
      userId,
      kind: 'feed',
      rowId: data.id,
      action: 'update',
      tableId: 'feed_items',
      payload: item,
    })
  }
  return { id: data.id, updatedAt: now, ...(item ? { item } : {}) }
}

export const __serverFn_updateFeedItem_handler = async ({
  data,
}: {
  data: ReturnType<typeof __serverFn_updateFeedItem_validator>
}): Promise<SyncMutationResult & { item?: FeedItem }> => {
  const userId = await currentUserId()
  if (!userId) throw new Error('Sign in to update this feed item')
  return updateFeedItemForUser(userId, data)
}

export const __serverFn_deleteFeedItem_validator = (input: {
  id: string
  expectedUpdatedAt?: string | null
}) => ({
  id: String(input.id),
  expectedUpdatedAt: parseExpectedUpdatedAt(input.expectedUpdatedAt),
})
export async function deleteFeedItemForUser(
  userId: string,
  data: { id: string; expectedUpdatedAt?: string | null },
): Promise<SyncMutationResult> {
  await ensureFeedSchema()
  const rows = await db
    .select({
      id: feedItems.id,
      userId: feedItems.userId,
      isDeleted: feedItems.isDeleted,
      updatedAt: feedItems.updatedAt,
    })
    .from(feedItems)
    .where(eq(feedItems.id, data.id))
    .limit(1)
  const row = rows.at(0)
  if (!row) throw new Error('Feed item not found')
  if (row.userId !== userId) throw new Error('You do not have access to this feed item')
  if (row.isDeleted) return { id: data.id, updatedAt: row.updatedAt }
  if (isStaleExpected(data.expectedUpdatedAt, row.updatedAt)) {
    return conflictResult(data.id, 'stale', row.updatedAt)
  }
  const now = new Date().toISOString()
  await db
    .update(feedItems)
    .set({ isDeleted: true, isPublished: false, status: 'deleted', updatedAt: now })
    .where(eq(feedItems.id, data.id))
  await broadcastRealtimeEvent({
    userId,
    kind: 'feed',
    rowId: data.id,
    action: 'delete',
    tableId: 'feed_items',
    payload: { id: data.id, isDeleted: true, updatedAt: now },
  })
  return { id: data.id, updatedAt: now }
}

export const __serverFn_deleteFeedItem_handler = async ({
  data,
}: {
  data: ReturnType<typeof __serverFn_deleteFeedItem_validator>
}): Promise<SyncMutationResult> => {
  const userId = await currentUserId()
  if (!userId) throw new Error('Sign in to delete this feed item')
  return deleteFeedItemForUser(userId, data)
}

export async function getFeedItemForViewer(userId: string, id: string): Promise<FeedItem | null> {
  const item = await readFeedItem(id, userId)
  if (!item) return null
  if (item.isPublished || item.userId === userId) return item
  return null
}

async function assertInteractionTarget(
  feedItemId: string,
  viewerId?: string | null,
): Promise<{ ownerId: string }> {
  const rows = await db
    .select({ userId: feedItems.userId, isPublished: feedItems.isPublished })
    .from(feedItems)
    .where(and(eq(feedItems.id, feedItemId), eq(feedItems.isDeleted, false)))
    .limit(1)
  const row = rows.at(0)
  if (!row || (!row.isPublished && row.userId !== viewerId)) {
    throw new Error('Feed item not found')
  }
  return { ownerId: row.userId }
}

function feedRealtimeRecipients(actorId: string, ownerId?: string | null): string[] {
  return Array.from(new Set([actorId, ...(ownerId ? [ownerId] : [])]))
}

async function broadcastFeedInteractionUpdate(input: {
  actorId: string
  ownerId?: string | null
  feedItemId: string
  state: FeedInteractionState
  commentEvent?: boolean
  repostEvent?: boolean
}): Promise<void> {
  await broadcastRealtimeEvent({
    recipientIds: feedRealtimeRecipients(input.actorId, input.ownerId),
    kind: 'feed',
    rowId: input.feedItemId,
    action: 'update',
    tableId: 'feed_interactions',
    payload: {
      interactionEvent: true,
      feedItemId: input.feedItemId,
      likeCount: input.state.likeCount,
      commentCount: input.state.commentCount,
      repostCount: input.state.repostCount,
      ...(input.commentEvent ? { commentEvent: true } : {}),
      ...(input.repostEvent ? { repostEvent: true } : {}),
    },
  })
}

async function resolveInteractionTarget(
  feedItemId: string,
  viewerId?: string | null,
): Promise<FeedItem> {
  const rows = await db
    .select()
    .from(feedItems)
    .where(and(eq(feedItems.id, feedItemId), eq(feedItems.isDeleted, false)))
    .limit(1)
  const row = rows.at(0)
  if (!row || (!row.isPublished && row.userId !== viewerId)) {
    throw new Error('Feed item not found')
  }
  return mapFeedRow(row)
}

async function interactionStateFor(
  feedItemId: string,
  userId: string,
): Promise<FeedInteractionState> {
  const [likeCountRows, commentCountRows, repostCountRows, likedRows, repostedRows, savedRows] =
    await Promise.all([
      db
        .select({ total: sql<number>`count(*)` })
        .from(feedLikes)
        .where(eq(feedLikes.feedItemId, feedItemId)),
      db
        .select({ total: sql<number>`count(*)` })
        .from(feedComments)
        .where(and(eq(feedComments.feedItemId, feedItemId), eq(feedComments.isDeleted, false))),
      db
        .select({ total: sql<number>`count(*)` })
        .from(feedReposts)
        .where(eq(feedReposts.feedItemId, feedItemId)),
      db
        .select({ id: feedLikes.id })
        .from(feedLikes)
        .where(and(eq(feedLikes.feedItemId, feedItemId), eq(feedLikes.userId, userId)))
        .limit(1),
      db
        .select({ id: feedReposts.id, repostKind: feedReposts.repostKind })
        .from(feedReposts)
        .where(and(eq(feedReposts.feedItemId, feedItemId), eq(feedReposts.userId, userId)))
        .limit(1),
      db
        .select({ id: feedSaves.id })
        .from(feedSaves)
        .where(and(eq(feedSaves.feedItemId, feedItemId), eq(feedSaves.userId, userId)))
        .limit(1),
    ])
  const repostRow = repostedRows.at(0)
  return {
    feedItemId,
    likeCount: Number(likeCountRows.at(0)?.total ?? 0) || 0,
    commentCount: Number(commentCountRows.at(0)?.total ?? 0) || 0,
    repostCount: Number(repostCountRows.at(0)?.total ?? 0) || 0,
    liked: likedRows.length > 0,
    reposted: Boolean(repostRow),
    repostMode: repostRow ? (repostRow.repostKind === 'quote' ? 'quote' : 'repost') : null,
    saved: savedRows.length > 0,
  }
}

export async function toggleFeedLikeForUser(
  userId: string,
  feedItemId: string,
): Promise<FeedInteractionState> {
  await ensureFeedSchema()
  const [target, existingRows] = await Promise.all([
    assertInteractionTarget(feedItemId, userId),
    db
      .select({ id: feedLikes.id })
      .from(feedLikes)
      .where(and(eq(feedLikes.feedItemId, feedItemId), eq(feedLikes.userId, userId)))
      .limit(1),
  ])
  const existing = existingRows.at(0)
  if (existing) {
    await db.delete(feedLikes).where(eq(feedLikes.id, existing.id))
  } else {
    await db.insert(feedLikes).values({
      id: ulid(),
      feedItemId,
      userId,
      createdAt: new Date().toISOString(),
    })
  }
  const state = await interactionStateFor(feedItemId, userId)
  await broadcastFeedInteractionUpdate({
    actorId: userId,
    ownerId: target.ownerId,
    feedItemId,
    state,
  })
  return state
}

export async function toggleFeedSaveForUser(
  userId: string,
  feedItemId: string,
): Promise<FeedInteractionState> {
  await ensureFeedSchema()
  const [target, existingRows] = await Promise.all([
    assertInteractionTarget(feedItemId, userId),
    db
      .select({ id: feedSaves.id })
      .from(feedSaves)
      .where(and(eq(feedSaves.feedItemId, feedItemId), eq(feedSaves.userId, userId)))
      .limit(1),
  ])
  const existing = existingRows.at(0)
  if (existing) {
    await db.delete(feedSaves).where(eq(feedSaves.id, existing.id))
  } else {
    await db.insert(feedSaves).values({
      id: ulid(),
      feedItemId,
      userId,
      createdAt: new Date().toISOString(),
    })
  }
  const state = await interactionStateFor(feedItemId, userId)
  await broadcastFeedInteractionUpdate({
    actorId: userId,
    ownerId: target.ownerId,
    feedItemId,
    state,
  })
  return state
}

export async function listFeedComments(
  feedItemId: string,
  viewerId?: string | null,
): Promise<FeedComment[]> {
  await ensureFeedSchema()
  const [, rows] = await Promise.all([
    assertInteractionTarget(feedItemId, viewerId),
    db
      .select()
      .from(feedComments)
      .where(and(eq(feedComments.feedItemId, feedItemId), eq(feedComments.isDeleted, false)))
      .orderBy(feedComments.createdAt),
  ])
  if (rows.length === 0) return []
  const userIds = Array.from(new Set(rows.map((row) => row.userId)))
  const [profileRows, userRows] = await Promise.all([
    db
      .select({
        userId: profiles.userId,
        username: profiles.username,
        displayName: profiles.displayName,
        avatarUrl: profiles.avatarUrl,
      })
      .from(profiles)
      .where(inArray(profiles.userId, userIds)),
    db
      .select({
        id: user.id,
        name: user.name,
        username: user.username,
        image: user.image,
      })
      .from(user)
      .where(inArray(user.id, userIds)),
  ])
  const profileMap = new Map(profileRows.map((row) => [row.userId, row]))
  const userMap = new Map(userRows.map((row) => [row.id, row]))
  return rows.map((row) => {
    const profile = profileMap.get(row.userId)
    const account = userMap.get(row.userId)
    return {
      id: row.id,
      feedItemId: row.feedItemId,
      userId: row.userId,
      authorName: profile?.displayName || account?.name || 'Kylrix user',
      authorHandle: profile?.username || account?.username || null,
      authorAvatarUrl: profile?.avatarUrl || account?.image || null,
      body: row.body,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    }
  })
}

export async function addFeedCommentForUser(
  userId: string,
  feedItemId: string,
  rawBody: unknown,
): Promise<FeedComment> {
  await ensureFeedSchema()
  const body = typeof rawBody === 'string' ? rawBody.trim().slice(0, 4000) : ''
  if (!body) throw new Error('Write a comment first')
  const [target, profileRows, userRows] = await Promise.all([
    assertInteractionTarget(feedItemId, userId),
    db
      .select({
        username: profiles.username,
        displayName: profiles.displayName,
        avatarUrl: profiles.avatarUrl,
      })
      .from(profiles)
      .where(eq(profiles.userId, userId))
      .limit(1),
    db
      .select({ name: user.name, username: user.username, image: user.image })
      .from(user)
      .where(eq(user.id, userId))
      .limit(1),
  ])
  const now = new Date().toISOString()
  const id = ulid()
  await db.insert(feedComments).values({
    id,
    feedItemId,
    userId,
    body,
    isDeleted: false,
    createdAt: now,
    updatedAt: now,
  })
  const profile = profileRows.at(0)
  const account = userRows.at(0)
  const comment: FeedComment = {
    id,
    feedItemId,
    userId,
    authorName: profile?.displayName || account?.name || 'Kylrix user',
    authorHandle: profile?.username || account?.username || null,
    authorAvatarUrl: profile?.avatarUrl || account?.image || null,
    body,
    createdAt: now,
    updatedAt: now,
  }
  const state = await interactionStateFor(feedItemId, userId)
  await broadcastFeedInteractionUpdate({
    actorId: userId,
    ownerId: target.ownerId,
    feedItemId,
    state,
    commentEvent: true,
  })
  return comment
}

export async function deleteFeedCommentForUser(
  userId: string,
  commentId: string,
): Promise<{ id: string; deleted: true }> {
  await ensureFeedSchema()
  const rows = await db
    .select({ id: feedComments.id, feedItemId: feedComments.feedItemId, userId: feedComments.userId })
    .from(feedComments)
    .where(eq(feedComments.id, commentId))
    .limit(1)
  const row = rows.at(0)
  if (!row) throw new Error('Comment not found')
  const itemRows = await db
    .select({ userId: feedItems.userId })
    .from(feedItems)
    .where(eq(feedItems.id, row.feedItemId))
    .limit(1)
  const ownerId = itemRows.at(0)?.userId ?? null
  if (row.userId !== userId && ownerId !== userId) {
    throw new Error('You do not have access to this comment')
  }
  await db
    .update(feedComments)
    .set({ isDeleted: true, updatedAt: new Date().toISOString() })
    .where(eq(feedComments.id, commentId))
  const state = await interactionStateFor(row.feedItemId, userId)
  await broadcastFeedInteractionUpdate({
    actorId: userId,
    ownerId,
    feedItemId: row.feedItemId,
    state,
    commentEvent: true,
  })
  return { id: commentId, deleted: true }
}

export async function setFeedRepostForUser(
  userId: string,
  feedItemId: string,
  input: { mode: FeedRepostMode | 'remove'; body?: string | null },
): Promise<FeedInteractionState> {
  await ensureFeedSchema()
  const [item, existingRows] = await Promise.all([
    resolveInteractionTarget(feedItemId, userId),
    db
      .select({
        id: feedReposts.id,
        repostItemId: feedReposts.repostItemId,
        repostKind: feedReposts.repostKind,
      })
      .from(feedReposts)
      .where(and(eq(feedReposts.feedItemId, feedItemId), eq(feedReposts.userId, userId)))
      .limit(1),
  ])
  const existing = existingRows.at(0)
  const now = new Date().toISOString()
  const mode = input.mode
  const quoteBody = typeof input.body === 'string' ? input.body.trim().slice(0, 4000) : ''
  if (mode === 'quote' && !quoteBody) throw new Error('Write something to quote')
  const recipients = feedRealtimeRecipients(userId, item.userId)

  if (mode === 'remove') {
    if (existing) {
      await db.delete(feedReposts).where(eq(feedReposts.id, existing.id))
      if (existing.repostItemId) {
        await db
          .update(feedItems)
          .set({ isDeleted: true, isPublished: false, status: 'deleted', updatedAt: now })
          .where(
            and(eq(feedItems.id, existing.repostItemId), eq(feedItems.userId, userId)),
          )
        await broadcastRealtimeEvent({
          recipientIds: recipients,
          kind: 'feed',
          rowId: existing.repostItemId,
          action: 'delete',
          tableId: 'feed_items',
          payload: { id: existing.repostItemId, isDeleted: true, updatedAt: now },
        })
      }
    }
  } else {
    const actor = await resolveUserActor(userId)
    const isQuote = mode === 'quote'
    const repostTitle = isQuote
      ? snippet(quoteBody, 120) || item.title || 'Quote'
      : item.title || 'Repost'
    const repostBody = isQuote ? quoteBody : ''
    const repostSummary = isQuote
      ? snippet(quoteBody, 280)
      : item.summary || snippet(item.body, 280)
    const repostCategory = item.category === 'article' ? 'update' : item.category
    const metadata = JSON.stringify({
      repostOf: item.id,
      repostKind: mode,
      repostOfTitle: item.title,
      repostOfSummary: item.summary || snippet(item.body, 240),
      repostOfAuthor: item.actorName,
      repostOfHandle: item.actorHandle,
      repostOfCategory: item.category,
      repostOfHref: item.href,
    })

    let repostItemId = existing?.repostItemId ?? null
    let repostItemExists = false
    if (repostItemId) {
      const foundRows = await db
        .select({ id: feedItems.id, userId: feedItems.userId })
        .from(feedItems)
        .where(eq(feedItems.id, repostItemId))
        .limit(1)
      const found = foundRows.at(0)
      if (found && found.userId === userId) repostItemExists = true
      else repostItemId = null
    }
    if (!repostItemId) {
      const sourceRows = await db
        .select({ id: feedItems.id, userId: feedItems.userId })
        .from(feedItems)
        .where(
          and(
            eq(feedItems.sourceKind, 'feed_repost'),
            eq(feedItems.sourceId, `${item.id}:${userId}`),
          ),
        )
        .limit(1)
      const found = sourceRows.at(0)
      if (found && found.userId === userId) {
        repostItemId = found.id
        repostItemExists = true
      } else {
        repostItemId = ulid()
      }
    }

    const repostFields = {
      actorKind: actor.actorKind,
      actorId: actor.actorId,
      actorName: actor.actorName,
      actorHandle: actor.actorHandle,
      actorAvatarUrl: actor.actorAvatarUrl,
      title: repostTitle,
      body: repostBody,
      summary: repostSummary,
      category: repostCategory,
      href: item.href || `/feed/${item.id}`,
      coverColor: item.coverColor,
      format: 'markdown',
      metadata,
      status: 'published',
      isPublished: true,
      isDeleted: false,
      updatedAt: now,
    }
    if (repostItemExists) {
      await db.update(feedItems).set(repostFields).where(eq(feedItems.id, repostItemId))
    } else {
      await db.insert(feedItems).values({
        id: repostItemId,
        userId,
        ...repostFields,
        sourceKind: 'feed_repost',
        sourceId: `${item.id}:${userId}`,
        isPinned: false,
        isFeatured: false,
        publishedAt: now,
        createdAt: now,
      })
    }
    if (existing) {
      await db
        .update(feedReposts)
        .set({ repostItemId, repostKind: mode })
        .where(eq(feedReposts.id, existing.id))
    } else {
      await db.insert(feedReposts).values({
        id: ulid(),
        feedItemId,
        userId,
        repostItemId,
        repostKind: mode,
        createdAt: now,
      })
    }
    const repostRows = await db
      .select()
      .from(feedItems)
      .where(eq(feedItems.id, repostItemId))
      .limit(1)
    const repostRow = repostRows.at(0)
    if (repostRow) {
      const repostItem: FeedItem = {
        ...mapFeedRow(repostRow),
        likeCount: 0,
        commentCount: 0,
        repostCount: 0,
        likedByViewer: false,
        repostedByViewer: false,
        repostModeByViewer: null,
        savedByViewer: false,
      }
      await broadcastRealtimeEvent({
        recipientIds: recipients,
        kind: 'feed',
        rowId: repostItemId,
        action: repostItemExists ? 'update' : 'create',
        tableId: 'feed_items',
        payload: repostItem,
      })
    }
  }

  const state = await interactionStateFor(feedItemId, userId)
  await broadcastFeedInteractionUpdate({
    actorId: userId,
    ownerId: item.userId,
    feedItemId,
    state,
    repostEvent: true,
  })
  return state
}

export async function toggleFeedRepostForUser(
  userId: string,
  feedItemId: string,
): Promise<FeedInteractionState> {
  await ensureFeedSchema()
  const existingRows = await db
    .select({ id: feedReposts.id })
    .from(feedReposts)
    .where(and(eq(feedReposts.feedItemId, feedItemId), eq(feedReposts.userId, userId)))
    .limit(1)
  if (existingRows.at(0)) {
    return setFeedRepostForUser(userId, feedItemId, { mode: 'remove' })
  }
  return setFeedRepostForUser(userId, feedItemId, { mode: 'repost' })
}

export async function attachObjectToFeedForUser(
  userId: string,
  feedItemId: string,
  input: FeedAttachmentInput,
): Promise<FeedItem> {
  await ensureFeedSchema()
  const rows = await db
    .select({ id: feedItems.id, userId: feedItems.userId, isDeleted: feedItems.isDeleted })
    .from(feedItems)
    .where(eq(feedItems.id, feedItemId))
    .limit(1)
  const row = rows.at(0)
  if (!row || row.userId !== userId || row.isDeleted) throw new Error('Feed item not found')
  const kind = normalizeAttachKind(input.entityKind)
  const entityId = input.entityId.trim()
  if (!entityId) throw new Error('Choose an object to attach')
  const existing = await db
    .select({ id: feedItemObjects.id, position: feedItemObjects.position })
    .from(feedItemObjects)
    .where(
      and(
        eq(feedItemObjects.feedItemId, feedItemId),
        eq(feedItemObjects.entityKind, kind),
        eq(feedItemObjects.entityId, entityId),
      ),
    )
    .limit(1)
  const now = new Date().toISOString()
  if (!existing.at(0)) {
    const positions = await db
      .select({ position: feedItemObjects.position })
      .from(feedItemObjects)
      .where(eq(feedItemObjects.feedItemId, feedItemId))
      .orderBy(desc(feedItemObjects.position))
      .limit(1)
    const position = (Number(positions.at(0)?.position) || 0) + 1
    const snapshot = await snapshotAttachment(userId, input, position)
    if (!snapshot) throw new Error('Could not attach object')
    await db.insert(feedItemObjects).values({
      id: snapshot.id,
      feedItemId,
      entityKind: snapshot.entityKind,
      entityId: snapshot.entityId,
      title: snapshot.title,
      summary: snapshot.summary,
      href: snapshot.href,
      imageUrl: snapshot.imageUrl,
      position: snapshot.position,
      metadata: null,
      createdAt: now,
    })
    await db.update(feedItems).set({ updatedAt: now }).where(eq(feedItems.id, feedItemId))
  }
  const item = await readFeedItem(feedItemId)
  if (!item) throw new Error('Feed item not found')
  await broadcastRealtimeEvent({
    userId,
    kind: 'feed',
    rowId: feedItemId,
    action: 'update',
    tableId: 'feed_items',
    payload: item,
  })
  return item
}

export async function detachObjectFromFeedForUser(
  userId: string,
  feedItemId: string,
  input: { entityId: string; entityKind?: string | null },
): Promise<FeedItem> {
  await ensureFeedSchema()
  const rows = await db
    .select({ id: feedItems.id, userId: feedItems.userId, isDeleted: feedItems.isDeleted })
    .from(feedItems)
    .where(eq(feedItems.id, feedItemId))
    .limit(1)
  const row = rows.at(0)
  if (!row || row.userId !== userId || row.isDeleted) throw new Error('Feed item not found')
  const entityId = input.entityId.trim()
  if (!entityId) throw new Error('Missing attached object id')
  const kind = input.entityKind ? normalizeAttachKind(input.entityKind) : null
  const now = new Date().toISOString()
  await db
    .delete(feedItemObjects)
    .where(
      and(
        eq(feedItemObjects.feedItemId, feedItemId),
        eq(feedItemObjects.entityId, entityId),
        ...(kind ? [eq(feedItemObjects.entityKind, kind)] : []),
      ),
    )
  await db.update(feedItems).set({ updatedAt: now }).where(eq(feedItems.id, feedItemId))
  const item = await readFeedItem(feedItemId)
  if (!item) throw new Error('Feed item not found')
  await broadcastRealtimeEvent({
    userId,
    kind: 'feed',
    rowId: feedItemId,
    action: 'update',
    tableId: 'feed_items',
    payload: item,
  })
  return item
}

export async function createArticleForUser(
  userId: string,
  input: {
    id?: string
    title?: string
    content?: string
    summary?: string | null
    tags?: string[]
    workspaceId?: string | null
    isPublished?: boolean
    actor?: FeedActorInput | null
  },
): Promise<FeedItem> {
  await ensureFeedSchema()
  const title = clampTitle(input.title, 'Untitled article')
  const content = clampBody(input.content)
  if (!title && !content.trim()) throw new Error('Add a title or some content first')
  const workspaceId = input.workspaceId?.trim() || null
  if (workspaceId && !(await canWriteToWorkspace(userId, workspaceId))) {
    throw new Error('You do not have access to that workspace')
  }
  const now = new Date().toISOString()
  const id = input.id?.trim() ? input.id.trim().slice(0, 64) : ulid()
  const existing = await db
    .select({
      userId: ideas.userId,
      isTrashed: ideas.isTrashed,
      updatedAt: ideas.updatedAt,
      isPublished: ideas.isPublished,
      isPublic: ideas.isPublic,
      isGuest: ideas.isGuest,
    })
    .from(ideas)
    .where(eq(ideas.id, id))
    .limit(1)
  if (existing.at(0) && existing.at(0)!.userId !== userId) throw new Error('Idea not found')
  if (existing.at(0)?.isTrashed) throw new Error('This idea is in the trash')
  // Article creation is a draft action. Feed publication is an explicit
  // follow-up publish call, never an implicit side effect of saving.
  const published = Boolean(existing.at(0)?.isPublished)
  const shared = Boolean(existing.at(0)?.isPublic)
  const tags = Array.isArray(input.tags)
    ? input.tags.filter((tag): tag is string => typeof tag === 'string').map((tag) => tag.trim()).filter(Boolean).slice(0, 30)
    : []
  if (existing.at(0)) {
    await db
      .update(ideas)
      .set({
        title,
        content,
        summary: input.summary ?? snippet(content, 280),
        tags: tags.length > 0 ? JSON.stringify(tags) : null,
        isArticle: true,
        isPublished: published,
        isPublic: shared,
        isGuest: Boolean(existing.at(0)?.isGuest),
        workspaceId,
        isWorkspace: Boolean(workspaceId),
        updatedAt: now,
      })
      .where(eq(ideas.id, id))
  } else {
    await db.insert(ideas).values({
      id,
      userId,
      title,
      content,
      summary: input.summary ?? snippet(content, 280),
      tags: tags.length > 0 ? JSON.stringify(tags) : null,
      isPinned: false,
      isLocked: false,
      isPublished: false,
      isPublic: false,
      isGuest: false,
      isArticle: true,
      isTrashed: false,
      isWorkspace: Boolean(workspaceId),
      workspaceId,
      createdAt: now,
      updatedAt: now,
    })
    if (workspaceId) {
      const joins = await db
        .select({ id: workspaceObjects.id })
        .from(workspaceObjects)
        .where(
          and(
            eq(workspaceObjects.workspaceId, workspaceId),
            eq(workspaceObjects.entityKind, 'note'),
            eq(workspaceObjects.entityId, id),
          ),
        )
        .limit(1)
      if (!joins.at(0)) {
        await db.insert(workspaceObjects).values({
          id: ulid(),
          workspaceId,
          entityKind: 'note',
          entityId: id,
          userId,
          createdAt: now,
        })
      }
    }
  }
  await broadcastRealtimeEvent({
    userId,
    kind: 'idea',
    rowId: id,
    action: existing.at(0) ? 'update' : 'create',
    workspaceId,
    tableId: 'ideas',
    payload: { id, title, content, isArticle: true, isPublished: published, updatedAt: now },
  })
  const item = await syncPublishedObjectToFeed({
    ownerId: userId,
    sourceKind: 'idea',
    sourceId: id,
    published,
    actor: input.actor ?? null,
    category: 'article',
  })
  if (published && !item) throw new Error('Could not publish article')
  return (
    item ?? {
      id,
      userId,
      actorKind: input.actor?.actorKind ?? 'user',
      actorId: input.actor?.actorId ?? userId,
      actorName: input.actor?.actorName ?? null,
      actorHandle: normalizeHandle(input.actor?.actorHandle),
      actorAvatarUrl: input.actor?.actorAvatarUrl ?? null,
      title,
      body: content,
      summary: input.summary ?? snippet(content, 280),
      category: 'article',
      sourceKind: 'idea',
      sourceId: id,
      href: `/article/${id}`,
      coverColor: null,
      format: 'markdown',
      metadata: null,
      status: published ? 'published' : 'draft',
      isPublished: published,
      isPinned: false,
      isFeatured: false,
      isDeleted: false,
      publishedAt: published ? now : null,
      createdAt: now,
      updatedAt: now,
      objects: [],
    }
  )
}

async function resolvePublishableSnapshot(
  userId: string,
  kind: PublishableObjectKind,
  id: string,
): Promise<{
  kind: PublishableObjectKind
  title: string
  summary: string | null
  body: string
  href: string
  category: string
  isPublished: boolean
  updatedAt: string | null
  coverColor: string | null
}> {
  if (kind === 'idea') {
    const rows = await db
      .select({
        id: ideas.id,
        userId: ideas.userId,
        title: ideas.title,
        content: ideas.content,
        summary: ideas.summary,
        isPublished: ideas.isPublished,
        isPublic: ideas.isPublic,
        isArticle: ideas.isArticle,
        isEncrypted: ideas.isEncrypted,
        isTrashed: ideas.isTrashed,
        updatedAt: ideas.updatedAt,
      })
      .from(ideas)
      .where(eq(ideas.id, id))
      .limit(1)
    const row = rows.at(0)
    if (!row || row.userId !== userId || row.isTrashed) throw new Error('Idea not found')
    if (row.isEncrypted) throw new Error('Encrypted ideas cannot be published to the feed')
    const isArticle = Boolean(row.isArticle)
    return {
      kind: 'idea',
      title: row.title || 'Untitled idea',
      summary: snippet(row.summary || row.content, 320),
      body: row.content || '',
      href: isArticle ? `/article/${row.id}` : `/idea/${row.id}`,
      category: isArticle ? 'article' : 'idea',
      isPublished: Boolean(row.isPublished),
      updatedAt: row.updatedAt,
      coverColor: null,
    }
  }
  if (kind === 'goal') {
    const rows = await db
      .select({
        id: goals.id,
        userId: goals.userId,
        title: goals.title,
        description: goals.description,
        status: goals.status,
        priority: goals.priority,
        dueDate: goals.dueDate,
        metadata: goals.metadata,
        isPublished: goals.isPublished,
        isTrashed: goals.isTrashed,
        updatedAt: goals.updatedAt,
      })
      .from(goals)
      .where(eq(goals.id, id))
      .limit(1)
    const row = rows.at(0)
    if (!row || row.userId !== userId || row.isTrashed) throw new Error('Goal not found')
    return {
      kind: 'goal',
      title: row.title || 'Untitled goal',
      summary: snippet(row.description, 320) || `Goal · ${row.status || 'todo'}`,
      body: row.description || '',
      href: `/goal/${row.id}`,
      category: 'goal',
      isPublished: Boolean(row.isPublished),
      updatedAt: row.updatedAt,
      coverColor: null,
    }
  }
  if (kind === 'event') {
    const rows = await db
      .select({
        id: events.id,
        creatorId: events.creatorId,
        title: events.title,
        description: events.description,
        startTime: events.startTime,
        isPublic: events.isPublic,
        isPublished: events.isPublished,
        isDeleted: events.isDeleted,
        isTrash: events.isTrash,
        updatedAt: events.updatedAt,
      })
      .from(events)
      .where(eq(events.id, id))
      .limit(1)
    const row = rows.at(0)
    if (!row || row.creatorId !== userId || row.isTrash || row.isDeleted) {
      throw new Error('Event not found')
    }
    return {
      kind: 'event',
      title: row.title || 'Untitled event',
      summary: snippet(row.description, 320) || `Event · ${row.startTime || ''}`,
      body: row.description || '',
      href: `/events/${row.id}`,
      category: 'event',
      isPublished: Boolean(row.isPublished),
      updatedAt: row.updatedAt,
      coverColor: null,
    }
  }
  if (kind === 'form') {
    const rows = await db
      .select({
        id: forms.id,
        userId: forms.userId,
        title: forms.title,
        description: forms.description,
        isPublished: forms.isPublished,
        isPublic: forms.isPublic,
        isTrash: forms.isTrash,
        deletedAt: forms.deletedAt,
        updatedAt: forms.updatedAt,
      })
      .from(forms)
      .where(eq(forms.id, id))
      .limit(1)
    const row = rows.at(0)
    if (!row || row.userId !== userId || row.isTrash || row.deletedAt) {
      throw new Error('Form not found')
    }
    return {
      kind: 'form',
      title: row.title || 'Untitled form',
      summary: snippet(row.description, 320) || 'Form · Open for responses',
      body: row.description || '',
      href: `/form/${row.id}`,
      category: 'form',
      isPublished: Boolean(row.isPublished),
      updatedAt: row.updatedAt,
      coverColor: null,
    }
  }
  if (kind === 'flow') {
    const rows = await db
      .select({
        id: workflows.id,
        ownerId: workflows.ownerId,
        name: workflows.name,
        description: workflows.description,
        isPublic: workflows.isPublic,
        isPublished: workflows.isPublished,
        isTrash: workflows.isTrash,
        deletedAt: workflows.deletedAt,
        updatedAt: workflows.updatedAt,
      })
      .from(workflows)
      .where(eq(workflows.id, id))
      .limit(1)
    const row = rows.at(0)
    if (!row || row.ownerId !== userId || row.isTrash || row.deletedAt) {
      throw new Error('Flow not found')
    }
    return {
      kind: 'flow',
      title: row.name || 'Untitled flow',
      summary: snippet(row.description, 320) || 'Flow',
      body: row.description || '',
      href: `/flow/${row.id}`,
      category: 'flow',
      isPublished: Boolean(row.isPublished),
      updatedAt: row.updatedAt,
      coverColor: null,
    }
  }
  if (kind === 'agent_session') {
    const rows = await db
      .select({
        id: agenticSessions.id,
        userId: agenticSessions.userId,
        title: agenticSessions.sessionTitle,
        harness: agenticSessions.harness,
        status: agenticSessions.status,
        isPublic: agenticSessions.isPublic,
        isPublished: agenticSessions.isPublished,
        isTrash: agenticSessions.isTrash,
        deletedAt: agenticSessions.deletedAt,
        updatedAt: agenticSessions.updatedAt,
      })
      .from(agenticSessions)
      .where(eq(agenticSessions.id, id))
      .limit(1)
    const row = rows.at(0)
    if (!row || row.userId !== userId || row.isTrash || row.deletedAt) {
      throw new Error('Agent session not found')
    }
    return {
      kind: 'agent_session',
      title: row.title || 'Agent session',
      summary: `Agent progress · ${row.status || 'active'}${row.harness ? ` · ${row.harness}` : ''}`,
      body: '',
      href: `/agents/${row.id}`,
      category: 'progress',
      isPublished: Boolean(row.isPublished),
      updatedAt: row.updatedAt,
      coverColor: null,
    }
  }
  const rows = await db
    .select({
      id: agents.id,
      ownerId: agents.ownerId,
      displayName: agents.displayName,
      username: agents.username,
      bio: agents.bio,
      avatarUrl: agents.avatarUrl,
      isPublic: agents.isPublic,
      isPublished: agents.isPublished,
      updatedAt: agents.updatedAt,
    })
    .from(agents)
    .where(eq(agents.id, id))
    .limit(1)
  const row = rows.at(0)
  if (!row || row.ownerId !== userId) throw new Error('Agent not found')
  return {
    kind: 'agent',
    title: row.displayName || (row.username ? `@${row.username}` : 'Agent'),
    summary: snippet(row.bio, 320) || 'Agent on Kylrix',
    body: row.bio || '',
    href: `/agents/${row.id}`,
    category: 'agent',
    isPublished: Boolean(row.isPublished),
    updatedAt: row.updatedAt,
    coverColor: null,
  }
}

async function setObjectPublicationState(
  userId: string,
  kind: PublishableObjectKind,
  id: string,
  published: boolean,
  now: string,
): Promise<void> {
  // Feed publication is independent from public share links. Only flip the
  // source object's feed flag; never mutate isPublic/isGuest or form status.
  if (kind === 'form') return
  if (kind === 'idea') {
    await db
      .update(ideas)
      .set({ isPublished: published, updatedAt: now })
      .where(and(eq(ideas.id, id), eq(ideas.userId, userId)))
    return
  }
  if (kind === 'goal') {
    await db
      .update(goals)
      .set({ isPublished: published, updatedAt: now })
      .where(and(eq(goals.id, id), eq(goals.userId, userId)))
    return
  }
  if (kind === 'event') {
    await db
      .update(events)
      .set({ isPublished: published, updatedAt: now })
      .where(and(eq(events.id, id), eq(events.creatorId, userId)))
    return
  }
  if (kind === 'flow') {
    await db
      .update(workflows)
      .set({ isPublished: published, updatedAt: now })
      .where(and(eq(workflows.id, id), eq(workflows.ownerId, userId)))
    return
  }
  if (kind === 'agent_session') {
    await db
      .update(agenticSessions)
      .set({ isPublished: published, updatedAt: now })
      .where(and(eq(agenticSessions.id, id), eq(agenticSessions.userId, userId)))
    return
  }
  await db
    .update(agents)
    .set({ isPublished: published, updatedAt: now })
    .where(and(eq(agents.id, id), eq(agents.ownerId, userId)))
}

export type SyncPublicationInput = {
  ownerId?: string | null
  sourceKind: string
  sourceId: string
  published: boolean
  actor?: FeedActorInput | null
  category?: string
  title?: string
  body?: string
  summary?: string | null
  href?: string | null
  coverColor?: string | null
}

/**
 * Keeps a source object's feed row in lockstep with its manual feed
 * publication state. Never called from share/public visibility toggles.
 */
export async function syncPublishedObjectToFeed(input: SyncPublicationInput): Promise<FeedItem | null> {
  await ensureFeedSchema()
  const kind = normalizePublishKind(input.sourceKind)
  if (!kind) return null
  let ownerId = input.ownerId ?? null
  if (!ownerId) {
    const sourceRows = await db
      .select({ userId: feedItems.userId })
      .from(feedItems)
      .where(
        and(
          eq(feedItems.sourceKind, kind),
          eq(feedItems.sourceId, input.sourceId),
        ),
      )
      .limit(1)
    ownerId = sourceRows.at(0)?.userId ?? null
  }
  if (!ownerId) return null
  const now = new Date().toISOString()
  const existingRows = await db
    .select({ id: feedItems.id })
    .from(feedItems)
    .where(
      and(
        eq(feedItems.userId, ownerId),
        eq(feedItems.sourceKind, kind),
        eq(feedItems.sourceId, input.sourceId),
      ),
    )
    .limit(1)
  const existing = existingRows.at(0)
  if (!input.published) {
    if (!existing) return null
    await db
      .update(feedItems)
      .set({ isPublished: false, status: 'draft', updatedAt: now })
      .where(eq(feedItems.id, existing.id))
    const item = await readFeedItem(existing.id)
    if (item) {
      await broadcastRealtimeEvent({
        userId: ownerId,
        kind: 'feed',
        rowId: item.id,
        action: 'update',
        tableId: 'feed_items',
        payload: { id: item.id, isPublished: false, updatedAt: now },
      })
    }
    return item
  }
  const snapshot = await resolvePublishableSnapshot(ownerId, kind, input.sourceId)
  const actor = await resolveUserActor(ownerId, input.actor ?? null)
  const title = clampTitle(input.title ?? snapshot.title)
  const body = clampBody(input.body ?? snapshot.body)
  const summary =
    input.summary !== undefined
      ? input.summary
      : input.title || input.body
        ? snippet(input.body ?? snapshot.body, 280)
        : snapshot.summary
  const category = (input.category || snapshot.category || 'update').slice(0, 40)
  const href = input.href ?? snapshot.href
  if (existing) {
    await db
      .update(feedItems)
      .set({
        actorKind: actor.actorKind,
        actorId: actor.actorId,
        actorName: actor.actorName,
        actorHandle: actor.actorHandle,
        actorAvatarUrl: actor.actorAvatarUrl,
        title,
        body,
        summary,
        category,
        href,
        coverColor: input.coverColor ?? snapshot.coverColor,
        isPublished: true,
        isDeleted: false,
        status: 'published',
        publishedAt: now,
        updatedAt: now,
      })
      .where(eq(feedItems.id, existing.id))
    const item = await readFeedItem(existing.id)
    if (item) {
      await broadcastRealtimeEvent({
        userId: ownerId,
        kind: 'feed',
        rowId: item.id,
        action: 'update',
        tableId: 'feed_items',
        payload: item,
      })
    }
    return item
  }
  const id = ulid()
  await db.insert(feedItems).values({
    id,
    userId: ownerId,
    actorKind: actor.actorKind,
    actorId: actor.actorId,
    actorName: actor.actorName,
    actorHandle: actor.actorHandle,
    actorAvatarUrl: actor.actorAvatarUrl,
    title,
    body,
    summary,
    category,
    sourceKind: kind,
    sourceId: input.sourceId,
    href,
    coverColor: input.coverColor ?? snapshot.coverColor,
    format: 'markdown',
    status: 'published',
    isPublished: true,
    isPinned: false,
    isFeatured: false,
    isDeleted: false,
    publishedAt: now,
    createdAt: now,
    updatedAt: now,
  })
  const item = await readFeedItem(id)
  if (item) {
    await broadcastRealtimeEvent({
      userId: ownerId,
      kind: 'feed',
      rowId: item.id,
      action: 'create',
      tableId: 'feed_items',
      payload: item,
    })
  }
  return item
}

export async function publishObjectForUser(
  userId: string,
  input: PublishObjectInput,
): Promise<FeedItem> {
  await ensureFeedSchema()
  const kind = normalizePublishKind(input.sourceKind)
  if (!kind) throw new Error('This object type cannot be published to the feed')
  const now = new Date().toISOString()
  const snapshot = await resolvePublishableSnapshot(userId, kind, input.sourceId.trim())
  await setObjectPublicationState(userId, kind, String(input.sourceId).trim(), true, now)
  const item = await syncPublishedObjectToFeed({
    ownerId: userId,
    sourceKind: kind,
    sourceId: String(input.sourceId).trim(),
    published: true,
    actor: input,
    category: input.category,
    title: input.title,
    body: input.body,
    summary: input.summary,
    href: input.href,
    coverColor: input.coverColor,
  })
  if (!item) {
    throw new Error(`Could not publish ${snapshot.kind === 'agent_session' ? 'agent session' : snapshot.kind}`)
  }
  return item
}

export async function unpublishObjectForUser(
  userId: string,
  sourceKind: string,
  sourceId: string,
): Promise<{ id: string; published: false }> {
  await ensureFeedSchema()
  const kind = normalizePublishKind(sourceKind)
  if (!kind) throw new Error('This object type cannot be unpublished')
  await resolvePublishableSnapshot(userId, kind, sourceId)
  const now = new Date().toISOString()
  await setObjectPublicationState(userId, kind, sourceId, false, now)
  await syncPublishedObjectToFeed({
    ownerId: userId,
    sourceKind: kind,
    sourceId,
    published: false,
  })
  return { id: sourceId, published: false }
}

export const __serverFn_publishObject_validator = (input: PublishObjectInput) => ({
  sourceKind: String(input.sourceKind),
  sourceId: String(input.sourceId),
  category: input.category ? String(input.category).slice(0, 40) : undefined,
  title: input.title ? String(input.title).slice(0, FEED_TITLE_LIMIT) : undefined,
  body: input.body !== undefined ? clampBody(input.body) : undefined,
  summary:
    input.summary === undefined ? undefined : input.summary === null ? null : String(input.summary).slice(0, 500),
  href: typeof input.href === 'string' ? input.href.slice(0, 500) : undefined,
  coverColor: typeof input.coverColor === 'string' ? input.coverColor.slice(0, 40) : undefined,
  actorKind: input.actorKind ? String(input.actorKind).slice(0, 32) : undefined,
  actorId: input.actorId ? String(input.actorId).slice(0, 120) : undefined,
  actorName: input.actorName ? String(input.actorName).slice(0, 160) : undefined,
  actorHandle: input.actorHandle ? normalizeHandle(input.actorHandle) ?? undefined : undefined,
  actorAvatarUrl: input.actorAvatarUrl ? String(input.actorAvatarUrl).slice(0, 600) : undefined,
})
export const __serverFn_publishObject_handler = async ({
  data,
}: {
  data: ReturnType<typeof __serverFn_publishObject_validator>
}): Promise<FeedItem> => {
  const userId = await currentUserId()
  if (!userId) throw new Error('Sign in to publish to the feed')
  return publishObjectForUser(userId, data)
}

export const __serverFn_unpublishObject_validator = (input: {
  sourceKind: string
  sourceId: string
}) => ({
  sourceKind: String(input.sourceKind),
  sourceId: String(input.sourceId),
})
export const __serverFn_unpublishObject_handler = async ({
  data,
}: {
  data: ReturnType<typeof __serverFn_unpublishObject_validator>
}) => {
  const userId = await currentUserId()
  if (!userId) throw new Error('Sign in to update the feed')
  return unpublishObjectForUser(userId, data.sourceKind, data.sourceId)
}

export async function listPublishableObjectsForUser(
  userId: string,
  actor?: BearerAuth | null,
): Promise<PublishableObject[]> {
  await ensureFeedSchema()
  const publishedFeedRows = await db
    .select({ sourceKind: feedItems.sourceKind, sourceId: feedItems.sourceId })
    .from(feedItems)
    .where(
      and(
        eq(feedItems.userId, userId),
        eq(feedItems.isPublished, true),
        eq(feedItems.isDeleted, false),
      ),
    )
    .catch(() => [])
  const publishedKeys = new Set(
    publishedFeedRows
      .filter((row) => row.sourceKind && row.sourceId)
      .map((row) => `${row.sourceKind}:${row.sourceId}`),
  )
  const isPublishedInFeed = (kind: string, id: string) => publishedKeys.has(`${kind}:${id}`)
  const [ideaRows, goalRows, eventRows, formRows, flowRows, sessionRows, agentRows] =
    await Promise.all([
      db
        .select({
          id: ideas.id,
          title: ideas.title,
          content: ideas.content,
          summary: ideas.summary,
          isArticle: ideas.isArticle,
          isPublished: ideas.isPublished,
          isPublic: ideas.isPublic,
          isEncrypted: ideas.isEncrypted,
          updatedAt: ideas.updatedAt,
        })
        .from(ideas)
        .where(and(eq(ideas.userId, userId), eq(ideas.isTrashed, false)))
        .orderBy(desc(ideas.updatedAt))
        .limit(40)
        .catch(() => []),
      db
        .select({
          id: goals.id,
          title: goals.title,
          description: goals.description,
          metadata: goals.metadata,
          isPublished: goals.isPublished,
          updatedAt: goals.updatedAt,
        })
        .from(goals)
        .where(and(eq(goals.userId, userId), eq(goals.isTrashed, false)))
        .orderBy(desc(goals.updatedAt))
        .limit(30)
        .catch(() => []),
      db
        .select({
          id: events.id,
          title: events.title,
          description: events.description,
          isPublished: events.isPublished,
          isPublic: events.isPublic,
          updatedAt: events.updatedAt,
        })
        .from(events)
        .where(
          and(
            eq(events.creatorId, userId),
            eq(events.isTrash, false),
            eq(events.isDeleted, false),
          ),
        )
        .orderBy(desc(events.updatedAt))
        .limit(30)
        .catch(() => []),
      db
        .select({
          id: forms.id,
          title: forms.title,
          description: forms.description,
          isPublished: forms.isPublished,
          isPublic: forms.isPublic,
          updatedAt: forms.updatedAt,
        })
        .from(forms)
        .where(and(eq(forms.userId, userId), eq(forms.isTrash, false)))
        .orderBy(desc(forms.updatedAt))
        .limit(30)
        .catch(() => []),
      db
        .select({
          id: workflows.id,
          name: workflows.name,
          description: workflows.description,
          isPublished: workflows.isPublished,
          isPublic: workflows.isPublic,
          updatedAt: workflows.updatedAt,
        })
        .from(workflows)
        .where(
          and(
            eq(workflows.ownerId, userId),
            eq(workflows.isTrash, false),
          ),
        )
        .orderBy(desc(workflows.updatedAt))
        .limit(25)
        .catch(() => []),
      db
        .select({
          id: agenticSessions.id,
          title: agenticSessions.sessionTitle,
          isPublished: agenticSessions.isPublished,
          isPublic: agenticSessions.isPublic,
          updatedAt: agenticSessions.updatedAt,
        })
        .from(agenticSessions)
        .where(and(eq(agenticSessions.userId, userId), eq(agenticSessions.isTrash, false)))
        .orderBy(desc(agenticSessions.updatedAt))
        .limit(25)
        .catch(() => []),
      db
        .select({
          id: agents.id,
          displayName: agents.displayName,
          username: agents.username,
          bio: agents.bio,
          isPublished: agents.isPublished,
          isPublic: agents.isPublic,
          updatedAt: agents.updatedAt,
        })
        .from(agents)
        .where(eq(agents.ownerId, userId))
        .orderBy(desc(agents.updatedAt))
        .limit(25)
        .catch(() => []),
    ])
  const items: PublishableObject[] = []
  for (const row of ideaRows) {
    if (row.isEncrypted) continue
    items.push({
      id: row.id,
      kind: 'idea',
      title: row.title || 'Untitled idea',
      summary: snippet(row.summary || row.content, 180),
      href: row.isArticle ? `/article/${row.id}` : `/idea/${row.id}`,
      isPublished: isPublishedInFeed('idea', row.id),
      updatedAt: row.updatedAt,
    })
  }
  for (const row of goalRows) {
    items.push({
      id: row.id,
      kind: 'goal',
      title: row.title || 'Untitled goal',
      summary: snippet(row.description, 180),
      href: `/goal/${row.id}`,
      isPublished: isPublishedInFeed('goal', row.id),
      updatedAt: row.updatedAt,
    })
  }
  for (const row of eventRows) {
    items.push({
      id: row.id,
      kind: 'event',
      title: row.title || 'Untitled event',
      summary: snippet(row.description, 180),
      href: `/events/${row.id}`,
      isPublished: isPublishedInFeed('event', row.id),
      updatedAt: row.updatedAt,
    })
  }
  for (const row of formRows) {
    items.push({
      id: row.id,
      kind: 'form',
      title: row.title || 'Untitled form',
      summary: snippet(row.description, 180),
      href: `/form/${row.id}`,
      isPublished: isPublishedInFeed('form', row.id),
      updatedAt: row.updatedAt,
    })
  }
  for (const row of flowRows) {
    items.push({
      id: row.id,
      kind: 'flow',
      title: row.name || 'Untitled flow',
      summary: snippet(row.description, 180),
      href: `/flow/${row.id}`,
      isPublished: isPublishedInFeed('flow', row.id),
      updatedAt: row.updatedAt,
    })
  }
  for (const row of sessionRows) {
    items.push({
      id: row.id,
      kind: 'agent_session',
      title: row.title || 'Agent session',
      summary: null,
      href: `/agents/${row.id}`,
      isPublished: isPublishedInFeed('agent_session', row.id),
      updatedAt: row.updatedAt,
    })
  }
  for (const row of agentRows) {
    items.push({
      id: row.id,
      kind: 'agent',
      title: row.displayName || (row.username ? `@${row.username}` : 'Agent'),
      summary: snippet(row.bio, 180),
      href: `/agents/${row.id}`,
      isPublished: isPublishedInFeed('agent', row.id),
      updatedAt: row.updatedAt,
    })
  }
  const sorted = items.sort((a, b) =>
    String(b.updatedAt ?? '').localeCompare(String(a.updatedAt ?? '')),
  )
  if (!oauthActorWorkspaceRestricted(actor)) return sorted.slice(0, OBJECT_LIMIT)
  const typeMap: Record<string, string> = {
    idea: 'note',
    goal: 'goal',
    event: 'event',
    form: 'form',
    flow: 'flow',
    agent_session: 'agent_session',
  }
  const visible: PublishableObject[] = []
  for (const item of sorted) {
    if (visible.length >= OBJECT_LIMIT) break
    if (item.kind === 'agent') {
      if (oauthActorAllowsWorkspace(actor, userId)) visible.push(item)
      continue
    }
    const type = typeMap[item.kind]
    if (!type) continue
    const resource = await loadCollabResource(type, item.id)
    if (
      resource &&
      oauthGrantAllowsResource(actor?.workspaceGrant, resource, item.id)
    ) {
      visible.push(item)
    }
  }
  return visible
}

export async function getObjectFeedPublicationForUser(
  userId: string,
  sourceKind: string,
  sourceId: string,
): Promise<{ published: boolean }> {
  await ensureFeedSchema()
  const kind = normalizePublishKind(sourceKind)
  if (!kind || !sourceId) return { published: false }
  const rows = await db
    .select({ id: feedItems.id })
    .from(feedItems)
    .where(
      and(
        eq(feedItems.userId, userId),
        eq(feedItems.sourceKind, kind),
        eq(feedItems.sourceId, sourceId),
        eq(feedItems.isPublished, true),
        eq(feedItems.isDeleted, false),
      ),
    )
    .limit(1)
    .catch(() => [])
  return { published: rows.length > 0 }
}

export const __serverFn_getObjectFeedPublication_validator = (input: {
  sourceKind: string
  sourceId: string
}) => ({
  sourceKind: String(input.sourceKind),
  sourceId: String(input.sourceId),
})
export const __serverFn_getObjectFeedPublication_handler = async ({
  data,
}: {
  data: ReturnType<typeof __serverFn_getObjectFeedPublication_validator>
}): Promise<{ published: boolean }> => {
  const userId = await currentUserId()
  if (!userId) return { published: false }
  return getObjectFeedPublicationForUser(userId, data.sourceKind, data.sourceId)
}

export const __serverFn_listPublishableObjects_handler = async (): Promise<PublishableObject[]> => {
  const userId = await currentUserId()
  if (!userId) return []
  return listPublishableObjectsForUser(userId)
}

export const __serverFn_readFeed_validator = (input?: {
  limit?: number
  category?: string
  sourceKind?: string
  authorHandle?: string
  userId?: string
  includeUnpublished?: boolean
}) => ({
  limit: Number.isFinite(Number(input?.limit)) ? Math.max(1, Math.min(Number(input?.limit), FEED_LIMIT)) : undefined,
  category: input?.category ? String(input.category).slice(0, 40) : undefined,
  sourceKind: input?.sourceKind ? String(input.sourceKind).slice(0, 40) : undefined,
  authorHandle: input?.authorHandle ? String(input.authorHandle).slice(0, 64) : undefined,
  userId: input?.userId ? String(input.userId).slice(0, 120) : undefined,
  includeUnpublished: Boolean(input?.includeUnpublished),
})
export const __serverFn_readFeed_handler = async ({
  data,
}: {
  data: ReturnType<typeof __serverFn_readFeed_validator>
}): Promise<FeedItem[]> => {
  const viewerId = await currentUserId().catch(() => null)
  if (data.includeUnpublished) {
    if (!viewerId) return []
    return readFeed({ ...data, userId: viewerId, includeUnpublished: true, viewerId })
  }
  return readFeed({ ...data, viewerId })
}

export const __serverFn_getFeedItem_validator = (input: { id: string }) => ({
  id: String(input.id),
})
export const __serverFn_getFeedItem_handler = async ({
  data,
}: {
  data: ReturnType<typeof __serverFn_getFeedItem_validator>
}): Promise<FeedItem | null> => {
  const viewerId = await currentUserId().catch(() => null)
  const item = await readFeedItem(data.id, viewerId)
  if (item?.isPublished) return item
  if (!viewerId || item?.userId !== viewerId) return null
  return item
}

export const __serverFn_toggleFeedLike_validator = (input: { feedItemId: string }) => ({
  feedItemId: String(input.feedItemId).slice(0, 120),
})
export const __serverFn_toggleFeedLike_handler = async ({
  data,
}: {
  data: ReturnType<typeof __serverFn_toggleFeedLike_validator>
}): Promise<FeedInteractionState> => {
  const userId = await currentUserId()
  if (!userId) throw new Error('Sign in to like feed posts')
  return toggleFeedLikeForUser(userId, data.feedItemId)
}

export const __serverFn_toggleFeedSave_validator = (input: { feedItemId: string }) => ({
  feedItemId: String(input.feedItemId).slice(0, 120),
})
export const __serverFn_toggleFeedSave_handler = async ({
  data,
}: {
  data: ReturnType<typeof __serverFn_toggleFeedSave_validator>
}): Promise<FeedInteractionState> => {
  const userId = await currentUserId()
  if (!userId) throw new Error('Sign in to save feed posts')
  return toggleFeedSaveForUser(userId, data.feedItemId)
}

export const __serverFn_listFeedComments_validator = (input: { feedItemId: string }) => ({
  feedItemId: String(input.feedItemId).slice(0, 120),
})
export const __serverFn_listFeedComments_handler = async ({
  data,
}: {
  data: ReturnType<typeof __serverFn_listFeedComments_validator>
}): Promise<FeedComment[]> => {
  const viewerId = await currentUserId().catch(() => null)
  return listFeedComments(data.feedItemId, viewerId)
}

export const __serverFn_addFeedComment_validator = (input: {
  feedItemId: string
  body: string
}) => ({
  feedItemId: String(input.feedItemId).slice(0, 120),
  body: String(input.body).slice(0, 4000),
})
export const __serverFn_addFeedComment_handler = async ({
  data,
}: {
  data: ReturnType<typeof __serverFn_addFeedComment_validator>
}): Promise<FeedComment> => {
  const userId = await currentUserId()
  if (!userId) throw new Error('Sign in to comment on feed posts')
  return addFeedCommentForUser(userId, data.feedItemId, data.body)
}

export const __serverFn_deleteFeedComment_validator = (input: { id: string }) => ({
  id: String(input.id).slice(0, 120),
})
export const __serverFn_deleteFeedComment_handler = async ({
  data,
}: {
  data: ReturnType<typeof __serverFn_deleteFeedComment_validator>
}): Promise<{ id: string; deleted: true }> => {
  const userId = await currentUserId()
  if (!userId) throw new Error('Sign in to delete comments')
  return deleteFeedCommentForUser(userId, data.id)
}

export const __serverFn_toggleFeedRepost_validator = (input: { feedItemId: string }) => ({
  feedItemId: String(input.feedItemId).slice(0, 120),
})
export const __serverFn_toggleFeedRepost_handler = async ({
  data,
}: {
  data: ReturnType<typeof __serverFn_toggleFeedRepost_validator>
}): Promise<FeedInteractionState> => {
  const userId = await currentUserId()
  if (!userId) throw new Error('Sign in to repost feed posts')
  return toggleFeedRepostForUser(userId, data.feedItemId)
}

export const __serverFn_setFeedRepost_validator = (input: {
  feedItemId: string
  mode: FeedRepostMode | 'remove'
  body?: string | null
}) => ({
  feedItemId: String(input.feedItemId).slice(0, 120),
  mode: input.mode === 'quote' ? ('quote' as const) : input.mode === 'remove' ? ('remove' as const) : ('repost' as const),
  body: typeof input.body === 'string' ? input.body.slice(0, 4000) : undefined,
})
export const __serverFn_setFeedRepost_handler = async ({
  data,
}: {
  data: ReturnType<typeof __serverFn_setFeedRepost_validator>
}): Promise<FeedInteractionState> => {
  const userId = await currentUserId()
  if (!userId) throw new Error('Sign in to repost feed posts')
  return setFeedRepostForUser(userId, data.feedItemId, {
    mode: data.mode,
    body: data.body,
  })
}

export async function listArticleChaptersForArticle(
  articleId: string,
  viewerId?: string | null,
): Promise<ArticleChapter[]> {
  await ensureFeedSchema()
  const articleRows = await db
    .select({
      id: ideas.id,
      userId: ideas.userId,
      isPublished: ideas.isPublished,
      isPublic: ideas.isPublic,
    })
    .from(ideas)
    .where(and(eq(ideas.id, articleId), eq(ideas.isTrashed, false)))
    .limit(1)
  const article = articleRows.at(0)
  if (!article) return []
  const canRead = Boolean(
    article.isPublished || article.isPublic || (viewerId && article.userId === viewerId),
  )
  if (!canRead) return []
  const rows = await db
    .select({
      id: articleChapters.id,
      chapterId: articleChapters.chapterId,
      label: articleChapters.label,
      position: articleChapters.position,
      title: ideas.title,
      summary: ideas.summary,
      content: ideas.content,
      isEncrypted: ideas.isEncrypted,
      isTrashed: ideas.isTrashed,
      updatedAt: ideas.updatedAt,
    })
    .from(articleChapters)
    .innerJoin(ideas, eq(ideas.id, articleChapters.chapterId))
    .where(
      and(
        eq(articleChapters.articleId, articleId),
        eq(ideas.isTrashed, false),
      ),
    )
    .orderBy(articleChapters.position)
  return rows
    .filter((row) => !row.isEncrypted || (viewerId && article.userId === viewerId))
    .map((row) => ({
      id: row.id,
      chapterId: row.chapterId,
      label: row.label,
      position: Number(row.position) || 0,
      title: row.title || row.label || 'Untitled chapter',
      summary: snippet(row.summary || row.content, 240),
      content: row.content || '',
      updatedAt: row.updatedAt,
      href: `/article/${articleId}?chapter=${row.chapterId}`,
    }))
}

export const __serverFn_listArticleChapters_validator = (input: { articleId: string }) => ({
  articleId: String(input.articleId),
})
export const __serverFn_listArticleChapters_handler = async ({
  data,
}: {
  data: ReturnType<typeof __serverFn_listArticleChapters_validator>
}): Promise<ArticleChapter[]> => {
  const userId = await currentUserId()
  return listArticleChaptersForArticle(data.articleId, userId)
}

async function requireOwnedArticle(userId: string, articleId: string) {
  await ensureFeedSchema()
  const rows = await db
    .select({
      id: ideas.id,
      userId: ideas.userId,
      title: ideas.title,
      workspaceId: ideas.workspaceId,
      isArticle: ideas.isArticle,
      isTrashed: ideas.isTrashed,
    })
    .from(ideas)
    .where(eq(ideas.id, articleId))
    .limit(1)
  const article = rows.at(0)
  if (!article || article.userId !== userId || article.isTrashed) {
    throw new Error('Article not found')
  }
  return article
}

export async function addArticleChapterForUser(
  userId: string,
  articleId: string,
  input: ArticleChapterInput,
): Promise<ArticleChapter[]> {
  const article = await requireOwnedArticle(userId, articleId)
  const now = new Date().toISOString()
  let chapterId = typeof input.chapterId === 'string' ? input.chapterId.trim() : ''
  if (chapterId) {
    const chapterRows = await db
      .select({ id: ideas.id, userId: ideas.userId, isTrashed: ideas.isTrashed })
      .from(ideas)
      .where(eq(ideas.id, chapterId))
      .limit(1)
    const chapter = chapterRows.at(0)
    if (!chapter || chapter.userId !== userId || chapter.isTrashed) {
      throw new Error('Chapter idea not found')
    }
    if (chapterId === articleId) throw new Error('An article cannot be its own chapter')
  } else {
    const title = clampTitle(input.title, 'Untitled chapter')
    const content = clampBody(input.content)
    if (!title && !content.trim()) throw new Error('Add a chapter title or content')
    chapterId = ulid()
    await db.insert(ideas).values({
      id: chapterId,
      userId,
      title,
      content,
      summary:
        typeof input.summary === 'string' && input.summary.trim()
          ? input.summary.trim().slice(0, 500)
          : snippet(content, 280),
      isPinned: false,
      isLocked: false,
      isPublished: false,
      isPublic: false,
      isArticle: false,
      isWorkspace: Boolean(article.workspaceId),
      workspaceId: article.workspaceId ?? null,
      isTrashed: false,
      createdAt: now,
      updatedAt: now,
    })
    await db
      .update(ideas)
      .set({ isArticle: true, updatedAt: now })
      .where(eq(ideas.id, articleId))
      .catch(() => undefined)
    if (article.workspaceId) {
      const joins = await db
        .select({ id: workspaceObjects.id })
        .from(workspaceObjects)
        .where(
          and(
            eq(workspaceObjects.workspaceId, article.workspaceId),
            eq(workspaceObjects.entityKind, 'note'),
            eq(workspaceObjects.entityId, chapterId),
          ),
        )
        .limit(1)
      if (!joins.at(0)) {
        await db.insert(workspaceObjects).values({
          id: ulid(),
          workspaceId: article.workspaceId,
          entityKind: 'note',
          entityId: chapterId,
          userId,
          createdAt: now,
        })
      }
    }
    await broadcastRealtimeEvent({
      userId,
      kind: 'idea',
      rowId: chapterId,
      action: 'create',
      workspaceId: article.workspaceId ?? null,
      tableId: 'ideas',
      payload: { id: chapterId, title, content },
    })
  }
  const existing = await db
    .select({ id: articleChapters.id, position: articleChapters.position })
    .from(articleChapters)
    .where(
      and(
        eq(articleChapters.articleId, articleId),
        eq(articleChapters.chapterId, chapterId),
      ),
    )
    .limit(1)
  if (!existing.at(0)) {
    const positions = await db
      .select({ position: articleChapters.position })
      .from(articleChapters)
      .where(eq(articleChapters.articleId, articleId))
      .orderBy(desc(articleChapters.position))
      .limit(1)
    const nextPosition = (Number(positions.at(0)?.position) || 0) + 1
    await db.insert(articleChapters).values({
      id: ulid(),
      articleId,
      chapterId,
      userId,
      position: nextPosition,
      label:
        typeof input.label === 'string' && input.label.trim()
          ? input.label.trim().slice(0, 120)
          : null,
      createdAt: now,
      updatedAt: now,
    })
  }
  return listArticleChaptersForArticle(articleId, userId)
}

export const __serverFn_addArticleChapter_validator = (input: {
  articleId: string
  chapterId?: string
  title?: string
  content?: string
  summary?: string | null
  label?: string | null
}) => ({
  articleId: String(input.articleId),
  chapterId: input.chapterId ? String(input.chapterId).slice(0, 64) : undefined,
  title: input.title ? String(input.title).slice(0, FEED_TITLE_LIMIT) : undefined,
  content: input.content !== undefined ? clampBody(input.content) : undefined,
  summary: typeof input.summary === 'string' ? input.summary.slice(0, 500) : undefined,
  label: typeof input.label === 'string' ? input.label.slice(0, 120) : undefined,
})
export const __serverFn_addArticleChapter_handler = async ({
  data,
}: {
  data: ReturnType<typeof __serverFn_addArticleChapter_validator>
}): Promise<ArticleChapter[]> => {
  const userId = await currentUserId()
  if (!userId) throw new Error('Sign in to edit this article')
  return addArticleChapterForUser(userId, data.articleId, data)
}

export async function removeArticleChapterForUser(
  userId: string,
  articleId: string,
  chapterId: string,
): Promise<ArticleChapter[]> {
  await requireOwnedArticle(userId, articleId)
  await db
    .delete(articleChapters)
    .where(
      and(
        eq(articleChapters.articleId, articleId),
        eq(articleChapters.chapterId, chapterId),
        eq(articleChapters.userId, userId),
      ),
    )
  return listArticleChaptersForArticle(articleId, userId)
}

export const __serverFn_removeArticleChapter_validator = (input: {
  articleId: string
  chapterId: string
}) => ({
  articleId: String(input.articleId),
  chapterId: String(input.chapterId),
})
export const __serverFn_removeArticleChapter_handler = async ({
  data,
}: {
  data: ReturnType<typeof __serverFn_removeArticleChapter_validator>
}): Promise<ArticleChapter[]> => {
  const userId = await currentUserId()
  if (!userId) throw new Error('Sign in to edit this article')
  return removeArticleChapterForUser(userId, data.articleId, data.chapterId)
}

export async function reorderArticleChaptersForUser(
  userId: string,
  articleId: string,
  chapterIds: string[],
): Promise<ArticleChapter[]> {
  await requireOwnedArticle(userId, articleId)
  const now = new Date().toISOString()
  let position = 0
  for (const chapterId of chapterIds.filter(Boolean)) {
    await db
      .update(articleChapters)
      .set({ position, updatedAt: now })
      .where(
        and(
          eq(articleChapters.articleId, articleId),
          eq(articleChapters.chapterId, chapterId),
          eq(articleChapters.userId, userId),
        ),
      )
    position += 1
  }
  return listArticleChaptersForArticle(articleId, userId)
}

export const __serverFn_reorderArticleChapters_validator = (input: {
  articleId: string
  chapterIds?: string[]
}) => ({
  articleId: String(input.articleId),
  chapterIds: Array.isArray(input.chapterIds)
    ? input.chapterIds.map((id) => String(id)).slice(0, 100)
    : [],
})
export const __serverFn_reorderArticleChapters_handler = async ({
  data,
}: {
  data: ReturnType<typeof __serverFn_reorderArticleChapters_validator>
}): Promise<ArticleChapter[]> => {
  const userId = await currentUserId()
  if (!userId) throw new Error('Sign in to edit this article')
  return reorderArticleChaptersForUser(userId, data.articleId, data.chapterIds)
}

export async function readPublicArticle(id: string): Promise<PublicArticle | null> {
  await ensureFeedSchema()
  const rows = await db
    .select({
      id: ideas.id,
      userId: ideas.userId,
      title: ideas.title,
      content: ideas.content,
      summary: ideas.summary,
      tags: ideas.tags,
      isPublished: ideas.isPublished,
      isPublic: ideas.isPublic,
      isEncrypted: ideas.isEncrypted,
      isTrashed: ideas.isTrashed,
      updatedAt: ideas.updatedAt,
      profileUsername: profiles.username,
      profileDisplayName: profiles.displayName,
      accountName: user.name,
      accountUsername: user.username,
    })
    .from(ideas)
    .leftJoin(profiles, eq(profiles.userId, ideas.userId))
    .leftJoin(user, eq(user.id, ideas.userId))
    .where(and(eq(ideas.id, id), eq(ideas.isTrashed, false)))
    .limit(1)
  const row = rows.at(0)
  if (!row || row.isEncrypted) return null
  if (!row.isPublished && !row.isPublic) return null
  const chapters = await listArticleChaptersForArticle(id, null)
  return {
    id: row.id,
    userId: row.userId,
    title: row.title || 'Untitled article',
    summary: snippet(row.summary || row.content, 320),
    content: row.content || '',
    tags: parseTags(row.tags),
    authorName: row.profileDisplayName || row.accountName || row.profileUsername || row.accountUsername || null,
    authorHandle: row.profileUsername || row.accountUsername || null,
    updatedAt: row.updatedAt,
    chapters,
  }
}

export async function listPublishedFeedForUser(userId: string, limit = 60): Promise<FeedItem[]> {
  return readFeed({ userId, limit: Math.min(limit, FEED_LIMIT) })
}
