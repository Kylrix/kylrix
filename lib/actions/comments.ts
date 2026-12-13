'use server';

import { randomUUID } from 'node:crypto';
import { client } from '@/lib/db';
import { getActor } from '@/lib/actions/secure-ops';
import { canAccessObject } from '@/lib/access/object-access';
import { broadcastRealtimeEvent } from '@/lib/realtime/partykit';
import { ulid } from '@/lib/utils/ulid';
import {
  canonicalCommentResourceType,
  legacyCommentResourceTypes,
  loadCommentTarget,
  writeCommentsEnabled,
  type CommentTarget,
} from '@/lib/comments/object-comments';
import { ensureCommentsSchema } from '@/lib/comments/schema';
import { REACTION_EMOJI_SET } from '@/lib/comments/reactions';

/**
 * Public-safe author identity. Never carries email or private profile data.
 * `isPrivate` is the pro private-profile provision: when a profile opts out
 * (`profiles.is_public = 0`) the username is withheld and the UI falls back
 * to a stable identicon.
 */
export type ObjectCommentAuthor = {
  username: string | null;
  displayName: string | null;
  isPrivate: boolean;
};

export type ObjectCommentRow = {
  $id: string;
  id: string;
  resourceId: string;
  resourceType: string;
  noteId?: string | null;
  userId: string;
  content: string;
  parentCommentId?: string | null;
  isGuest: boolean;
  guestName?: string | null;
  isEncrypted: boolean;
  isVoiceNote: boolean;
  metadata?: string | null;
  author: ObjectCommentAuthor | null;
  $createdAt: string;
  $updatedAt: string;
};

type RawComment = Record<string, any>;

const MAX_COMMENT_LENGTH = 4_000;
const MAX_NAME_LENGTH = 60;

function parseMetadata(value: unknown): Record<string, any> {
  if (!value) return {};
  if (typeof value === 'object') return { ...(value as Record<string, any>) };
  try {
    const parsed = JSON.parse(String(value));
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function publicMetadata(metadata: Record<string, any>): string | null {
  const { guestToken, ...rest } = metadata;
  const json = JSON.stringify(rest);
  return json === '{}' ? null : json;
}

function rowToDto(row: RawComment): ObjectCommentRow {
  const metadata = parseMetadata(row.metadata);
  return {
    $id: String(row.id),
    id: String(row.id),
    resourceId: String(row.resource_id || row.note_id || row.target_id || ''),
    resourceType: String(row.resource_type || row.target_type || ''),
    noteId: row.note_id ? String(row.note_id) : null,
    userId: String(row.user_id || ''),
    content: String(row.content || ''),
    parentCommentId: row.parent_comment_id ? String(row.parent_comment_id) : null,
    isGuest: Number(row.is_guest) === 1 || Boolean(row.is_guest),
    guestName: typeof metadata.guestName === 'string' ? metadata.guestName : null,
    isEncrypted: Number(row.is_encrypted) === 1 || Boolean(row.is_encrypted),
    isVoiceNote: Number(row.is_voice) === 1 || Boolean(row.is_voice),
    metadata: publicMetadata(metadata),
    author: null,
    $createdAt: String(row.created_at || ''),
    $updatedAt: String(row.updated_at || row.created_at || ''),
  };
}

function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

/**
 * Resolves commenter identities in one place so read DTOs and realtime
 * payloads carry the same public-safe author. Profiles are authoritative;
 * the Better Auth `user` row is a fallback for accounts without a profile.
 */
async function loadCommentAuthors(rows: RawComment[]): Promise<Map<string, ObjectCommentAuthor>> {
  const authors = new Map<string, ObjectCommentAuthor>();
  const userIds = Array.from(
    new Set(
      rows
        .filter((row) => Number(row.is_guest) !== 1)
        .map((row) => String(row.user_id || ''))
        .filter((id) => id && id !== 'guest'),
    ),
  );
  if (!userIds.length) return authors;

  const profiles = new Map<string, RawComment>();
  for (const ids of chunk(userIds, 100)) {
    const res = await client
      .execute({
        sql: `SELECT user_id, username, display_name, is_public FROM profiles
          WHERE user_id IN (${ids.map(() => '?').join(', ')})`,
        args: ids,
      })
      .catch(() => null);
    for (const row of (res?.rows as RawComment[]) || []) {
      profiles.set(String(row.user_id), row);
    }
  }

  const users = new Map<string, RawComment>();
  const missing = userIds.filter((id) => !profiles.has(id));
  for (const ids of chunk(missing, 100)) {
    const res = await client
      .execute({
        sql: `SELECT id, name, username, display_username FROM \`user\`
          WHERE id IN (${ids.map(() => '?').join(', ')})`,
        args: ids,
      })
      .catch(() => null);
    for (const row of (res?.rows as RawComment[]) || []) {
      users.set(String(row.id), row);
    }
  }

  for (const userId of userIds) {
    const profile = profiles.get(userId);
    if (profile) {
      // Missing/NULL reads as public; only an explicit opt-out hides identity.
      const profilePublic =
        profile.is_public === null || profile.is_public === undefined
          ? true
          : Number(profile.is_public) !== 0;
      if (!profilePublic) {
        authors.set(userId, { username: null, displayName: null, isPrivate: true });
        continue;
      }
      const username = profile.username ? String(profile.username) : null;
      authors.set(userId, {
        username,
        displayName: profile.display_name ? String(profile.display_name) : username,
        isPrivate: false,
      });
      continue;
    }

    const fallback = users.get(userId);
    const username = fallback?.username
      ? String(fallback.username)
      : fallback?.display_username
        ? String(fallback.display_username)
        : null;
    authors.set(userId, {
      username,
      displayName: fallback?.name ? String(fallback.name) : username,
      isPrivate: false,
    });
  }

  return authors;
}

async function attachAuthors(rows: RawComment[]): Promise<ObjectCommentRow[]> {
  const authors = await loadCommentAuthors(rows).catch(() => new Map<string, ObjectCommentAuthor>());
  return rows.map((row) => {
    const dto = rowToDto(row);
    return { ...dto, author: dto.isGuest ? null : authors.get(dto.userId) || null };
  });
}

async function attachAuthor(dto: ObjectCommentRow): Promise<ObjectCommentRow> {
  if (dto.isGuest || !dto.userId || dto.userId === 'guest') return dto;
  const authors = await loadCommentAuthors([{ user_id: dto.userId, is_guest: 0 }]).catch(
    () => new Map<string, ObjectCommentAuthor>(),
  );
  return { ...dto, author: authors.get(dto.userId) || null };
}

async function isModerator(target: CommentTarget, actorId: string | null): Promise<boolean> {
  if (!actorId) return false;
  if (target.ownerId && target.ownerId === actorId) return true;
  return canAccessObject({
    actorId,
    kind: target.kind,
    id: target.rowId,
    action: 'delete',
  });
}

async function canReadObject(target: CommentTarget, actorId: string | null): Promise<boolean> {
  if (target.isPublic) return true;
  if (!actorId) return false;
  return canAccessObject({
    actorId,
    kind: target.kind,
    id: target.rowId,
    action: 'read',
  });
}

async function loadCommentRow(commentId: string): Promise<RawComment | null> {
  const res = await client.execute({
    sql: 'SELECT * FROM comments WHERE id = ? LIMIT 1',
    args: [commentId],
  });
  return (res.rows[0] as RawComment) || null;
}

function guestTokenFor(row: RawComment): string | null {
  const token = parseMetadata(row.metadata).guestToken;
  return typeof token === 'string' && token ? token : null;
}

// ── Guest rate limiting (in-memory, per server instance) ────────────────────
// Cloudflare rules are the edge backstop; this is the application-level cap for
// anonymous commenters on guest-shared, public objects.
const guestHits = new Map<string, number[]>();
const GUEST_WINDOWS = [
  { windowMs: 60_000, max: 2 }, // burst: 2 per minute
  { windowMs: 60 * 60_000, max: 10 }, // sustained: 10 per hour
  { windowMs: 24 * 60 * 60_000, max: 40 }, // daily ceiling: 40 per day
] as const;
const GUEST_HITS_LIMIT = 5_000;

async function guestIdentity(): Promise<string> {
  try {
    const { headers } = await import('next/headers');
    const h = await headers();
    const forwarded = h.get('x-forwarded-for') || '';
    return forwarded.split(',')[0]?.trim() || h.get('x-real-ip') || 'unknown';
  } catch {
    return 'unknown';
  }
}

function takeGuestSlot(identity: string): boolean {
  const now = Date.now();
  const longestWindow = GUEST_WINDOWS[GUEST_WINDOWS.length - 1].windowMs;
  const hits = (guestHits.get(identity) || []).filter((t) => now - t < longestWindow);
  for (const { windowMs, max } of GUEST_WINDOWS) {
    if (hits.filter((t) => now - t < windowMs).length >= max) {
      guestHits.set(identity, hits);
      return false;
    }
  }
  hits.push(now);
  guestHits.set(identity, hits);
  if (guestHits.size > GUEST_HITS_LIMIT) guestHits.clear();
  return true;
}

async function broadcastComment(action: 'create' | 'update' | 'delete', comment: ObjectCommentRow): Promise<void> {
  try {
    await broadcastRealtimeEvent({
      tableId: 'comments',
      rowId: comment.id,
      action,
      payload: { ...comment, resourceId: comment.resourceId, resourceType: comment.resourceType },
    });
  } catch (err) {
    console.warn('[comments] realtime broadcast failed:', (err as Error)?.message || err);
  }
}

export async function getObjectCommentsStateAction(params: {
  resourceType: string;
  resourceId: string;
  jwt?: string;
}) {
  const target = await loadCommentTarget(params.resourceType, params.resourceId);
  if (!target) {
    return { enabled: false, isPublic: false, guestCanComment: false, canModerate: false, exists: false };
  }
  const actor = await getActor(params.jwt).catch(() => null);
  const canModerate = await isModerator(target, actor?.$id || null).catch(() => false);
  return {
    enabled: target.commentsEnabled,
    isPublic: target.isPublic,
    guestCanComment: target.isPublic && target.isGuest,
    canModerate,
    exists: true,
  };
}

export async function getObjectCommentsAction(params: {
  resourceType: string;
  resourceId: string;
  jwt?: string;
}) {
  await ensureCommentsSchema();
  const target = await loadCommentTarget(params.resourceType, params.resourceId);
  if (!target) throw new Error('Object not found');

  const actor = await getActor(params.jwt).catch(() => null);
  const canModerate = await isModerator(target, actor?.$id || null).catch(() => false);
  const readable = await canReadObject(target, actor?.$id || null).catch(() => false);
  if (!readable) throw new Error('Forbidden');

  const guestCanComment = target.isPublic && target.isGuest;
  if (!target.commentsEnabled && !canModerate) {
    return { enabled: false, guestCanComment, canModerate, rows: [] as ObjectCommentRow[] };
  }

  const resourceType = canonicalCommentResourceType(target.kind);
  const legacyTypes = legacyCommentResourceTypes(target.kind);
  const placeholders = legacyTypes.map(() => '?').join(', ');
  const legacyNoteClause = target.kind === 'note' ? ' OR note_id = ?' : '';
  const args: any[] = [target.resourceId, resourceType, target.resourceId, ...legacyTypes];
  if (target.kind === 'note') args.push(target.resourceId);

  const res = await client.execute({
    sql: `SELECT * FROM comments
      WHERE (
        (resource_id = ? AND resource_type = ?)
        OR (target_id = ? AND target_type IN (${placeholders}))${legacyNoteClause}
      )
      AND COALESCE(is_trash, 0) = 0
      ORDER BY created_at ASC
      LIMIT 500`,
    args,
  });

  const rows = await attachAuthors(res.rows as RawComment[]);
  return { enabled: target.commentsEnabled, guestCanComment, canModerate, rows };
}

export async function createObjectCommentAction(params: {
  resourceType: string;
  resourceId: string;
  content: string;
  parentCommentId?: string | null;
  metadata?: string | null;
  isEncrypted?: boolean;
  isVoiceNote?: boolean;
  guestName?: string | null;
  jwt?: string;
}): Promise<{ comment: ObjectCommentRow; guestToken?: string }> {
  await ensureCommentsSchema();
  const content = String(params.content || '').trim();
  if (!content) throw new Error('Comment cannot be empty');
  if (content.length > MAX_COMMENT_LENGTH) throw new Error('Comment is too long');

  const target = await loadCommentTarget(params.resourceType, params.resourceId);
  if (!target) throw new Error('Object not found');
  if (!target.commentsEnabled) throw new Error('Comments are disabled for this item');

  const actor = await getActor(params.jwt).catch(() => null);
  const readable = await canReadObject(target, actor?.$id || null).catch(() => false);
  if (!readable) throw new Error('Forbidden');

  const isGuest = !actor?.$id;
  // Guests may only comment when the object is both public and guest-shared.
  // Public-only objects follow "who can sign in can comment".
  if (isGuest && !(target.isPublic && target.isGuest)) {
    throw new Error('Sign in to comment on this item');
  }
  if (isGuest) {
    const identity = await guestIdentity();
    if (!takeGuestSlot(identity)) {
      throw new Error('You are commenting too quickly. Please wait a few minutes and try again.');
    }
  }

  let parentCommentId: string | null = null;
  if (params.parentCommentId) {
    const parent = await loadCommentRow(String(params.parentCommentId));
    const parentResourceId = parent ? String(parent.resource_id || parent.note_id || parent.target_id || '') : '';
    if (parent && parentResourceId === target.resourceId) {
      parentCommentId = String(parent.id);
    }
  }

  const now = new Date().toISOString();
  const id = ulid();
  const guestToken = isGuest ? randomUUID() : null;
  const metadata = {
    ...parseMetadata(params.metadata),
    ...(isGuest
      ? {
          guestName: String(params.guestName || '').trim().slice(0, MAX_NAME_LENGTH) || 'Guest',
          guestToken,
        }
      : {}),
  };

  await client.execute({
    sql: `INSERT INTO comments
      (id, resource_id, resource_type, target_id, target_type, note_id, user_id, content, metadata,
       is_public, is_guest, is_trash, parent_comment_id, is_voice, is_encrypted, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, 0, ?, ?, ?, ?, ?)`,
    args: [
      id,
      target.resourceId,
      canonicalCommentResourceType(target.kind),
      target.resourceId,
      canonicalCommentResourceType(target.kind),
      target.kind === 'note' ? target.resourceId : null,
      actor?.$id || 'guest',
      content,
      JSON.stringify(metadata),
      isGuest ? 1 : 0,
      parentCommentId,
      params.isVoiceNote ? 1 : 0,
      params.isEncrypted ? 1 : 0,
      now,
      now,
    ],
  });

  const comment: ObjectCommentRow = {
    $id: id,
    id,
    resourceId: target.resourceId,
    resourceType: canonicalCommentResourceType(target.kind),
    noteId: target.kind === 'note' ? target.resourceId : null,
    userId: actor?.$id || 'guest',
    content,
    parentCommentId,
    isGuest,
    guestName: isGuest ? metadata.guestName : null,
    isEncrypted: Boolean(params.isEncrypted),
    isVoiceNote: Boolean(params.isVoiceNote),
    metadata: publicMetadata(metadata),
    author: null,
    $createdAt: now,
    $updatedAt: now,
  };

  const withAuthor = await attachAuthor(comment);
  await broadcastComment('create', withAuthor);
  return { comment: withAuthor, guestToken: guestToken || undefined };
}

export async function updateObjectCommentAction(params: {
  commentId: string;
  content: string;
  guestToken?: string | null;
  jwt?: string;
}): Promise<{ comment: ObjectCommentRow }> {
  await ensureCommentsSchema();
  const content = String(params.content || '').trim();
  if (!content) throw new Error('Comment cannot be empty');
  if (content.length > MAX_COMMENT_LENGTH) throw new Error('Comment is too long');

  const row = await loadCommentRow(params.commentId);
  if (!row) throw new Error('Comment not found');

  const actor = await getActor(params.jwt).catch(() => null);
  const isAuthor = Boolean(actor?.$id) && actor?.$id === row.user_id;
  const isGuestAuthor = Number(row.is_guest) === 1 && Boolean(params.guestToken) && params.guestToken === guestTokenFor(row);
  if (!isAuthor && !isGuestAuthor) throw new Error('Forbidden');

  const now = new Date().toISOString();
  await client.execute({
    sql: 'UPDATE comments SET content = ?, updated_at = ? WHERE id = ?',
    args: [content, now, params.commentId],
  });

  const updated = await attachAuthor(rowToDto({ ...row, content, updated_at: now }));
  await broadcastComment('update', updated);
  return { comment: updated };
}

export async function deleteObjectCommentAction(params: {
  commentId: string;
  guestToken?: string | null;
  jwt?: string;
}): Promise<{ deleted: boolean; softDeleted: boolean }> {
  await ensureCommentsSchema();
  const row = await loadCommentRow(params.commentId);
  if (!row) return { deleted: false, softDeleted: false };

  const actor = await getActor(params.jwt).catch(() => null);
  const target = await loadCommentTarget(
    String(row.resource_type || row.target_type || ''),
    String(row.resource_id || row.note_id || row.target_id || ''),
  );
  const isAuthor = Boolean(actor?.$id) && actor?.$id === row.user_id;
  const isGuestAuthor = Number(row.is_guest) === 1 && Boolean(params.guestToken) && params.guestToken === guestTokenFor(row);
  const moderator = target ? await isModerator(target, actor?.$id || null).catch(() => false) : false;
  if (!isAuthor && !isGuestAuthor && !moderator) throw new Error('Forbidden');

  const childRes = await client.execute({
    sql: 'SELECT COUNT(*) AS count FROM comments WHERE parent_comment_id = ? AND COALESCE(is_trash, 0) = 0',
    args: [params.commentId],
  });
  const hasChildren = Number((childRes.rows[0] as any)?.count || 0) > 0;
  const now = new Date().toISOString();

  if (hasChildren) {
    const metadata = { ...parseMetadata(row.metadata), deleted: true };
    await client.execute({
      sql: 'UPDATE comments SET content = ?, metadata = ?, updated_at = ? WHERE id = ?',
      args: ['[Deleted]', JSON.stringify(metadata), now, params.commentId],
    });
  } else {
    await client.execute({ sql: 'DELETE FROM comments WHERE id = ?', args: [params.commentId] });
  }
  await client.execute({
    sql: `DELETE FROM reactions
      WHERE target_id = ?
        OR (resource_id = ? AND LOWER(COALESCE(resource_type, '')) = 'comment')`,
    args: [params.commentId, params.commentId],
  }).catch(() => {});

  const removed = await attachAuthor(
    rowToDto({ ...row, content: hasChildren ? '[Deleted]' : row.content, updated_at: now }),
  );
  await broadcastComment(hasChildren ? 'update' : 'delete', removed);
  return { deleted: true, softDeleted: hasChildren };
}

export type ObjectReactionRow = {
  $id: string;
  id: string;
  resourceId: string;
  resourceType: string;
  userId: string;
  emoji: string;
  $createdAt: string;
};

const MAX_COMMENT_REACTION_IDS = 200;

type RawReaction = Record<string, any>;

function reactionToDto(row: RawReaction): ObjectReactionRow {
  return {
    $id: String(row.id),
    id: String(row.id),
    resourceId: String(row.resource_id || row.target_id || ''),
    resourceType: String(row.resource_type || row.target_type || '').toLowerCase(),
    userId: String(row.user_id || ''),
    emoji: String(row.emoji || row.reaction || ''),
    $createdAt: String(row.created_at || ''),
  };
}

type ReactionContext = {
  /** Object that owns read/moderation rights for the reaction. */
  target: CommentTarget;
  /** Canonical resource type the reaction is stored under. */
  canonicalType: string;
  /** Legacy types that must still be read. */
  legacyTypes: string[];
  /** Canonical resource id the reaction is stored under. */
  storageId: string;
};

/**
 * Reactions attach to comments as well as to any commentable object. A comment
 * reaction is readable by whoever can read the comment's owning object.
 */
async function resolveReactionContext(
  resourceType: string,
  resourceId: string,
): Promise<ReactionContext | null> {
  const key = String(resourceType || '').trim().toLowerCase();
  if (!key || !resourceId) return null;

  if (key === 'comment') {
    const comment = await loadCommentRow(String(resourceId));
    if (!comment) return null;
    const parent = await loadCommentTarget(
      String(comment.resource_type || comment.target_type || ''),
      String(comment.resource_id || comment.note_id || comment.target_id || ''),
    );
    if (!parent) return null;
    return { target: parent, canonicalType: 'comment', legacyTypes: ['comment'], storageId: String(comment.id) };
  }

  const target = await loadCommentTarget(key, resourceId);
  if (!target) return null;
  return {
    target,
    canonicalType: canonicalCommentResourceType(target.kind),
    legacyTypes: legacyCommentResourceTypes(target.kind),
    storageId: target.resourceId,
  };
}

function reactionTypeClause(legacyTypes: string[]): { sql: string; args: string[] } {
  const legacy = Array.from(new Set(legacyTypes.map((type) => type.toLowerCase())));
  return {
    sql: `LOWER(COALESCE(target_type, '')) IN (${legacy.map(() => '?').join(', ')})`,
    args: legacy,
  };
}

async function readReactions(
  storageId: string,
  canonicalType: string,
  legacyTypes: string[],
): Promise<ObjectReactionRow[]> {
  const legacy = reactionTypeClause(legacyTypes);
  const res = await client.execute({
    sql: `SELECT * FROM reactions
      WHERE (
        (resource_id = ? AND LOWER(COALESCE(resource_type, '')) = ?)
        OR (target_id = ? AND ${legacy.sql})
      )
      ORDER BY created_at ASC
      LIMIT 1000`,
    args: [storageId, canonicalType.toLowerCase(), storageId, ...legacy.args],
  });
  return (res.rows as RawReaction[]).map(reactionToDto).filter((row) => Boolean(row.emoji));
}

async function readReactionsForIds(
  ids: string[],
  canonicalType: string,
  legacyTypes: string[],
): Promise<ObjectReactionRow[]> {
  const legacy = reactionTypeClause(legacyTypes);
  const rows: ObjectReactionRow[] = [];
  for (const part of chunk(ids, 100)) {
    const placeholders = part.map(() => '?').join(', ');
    const res = await client.execute({
      sql: `SELECT * FROM reactions
        WHERE (
          (resource_id IN (${placeholders}) AND LOWER(COALESCE(resource_type, '')) = ?)
          OR (target_id IN (${placeholders}) AND ${legacy.sql})
        )
        ORDER BY created_at ASC
        LIMIT 1000`,
      args: [...part, canonicalType.toLowerCase(), ...part, ...legacy.args],
    });
    rows.push(...(res.rows as RawReaction[]).map(reactionToDto));
  }
  return rows.filter((row) => Boolean(row.emoji));
}

export async function getObjectReactionsAction(params: {
  resourceType: string;
  resourceId: string;
  jwt?: string;
}): Promise<{ rows: ObjectReactionRow[] }> {
  await ensureCommentsSchema();
  const ctx = await resolveReactionContext(params.resourceType, params.resourceId);
  if (!ctx) throw new Error('Object not found');

  const actor = await getActor(params.jwt).catch(() => null);
  const readable = await canReadObject(ctx.target, actor?.$id || null).catch(() => false);
  if (!readable) throw new Error('Forbidden');

  const rows = await readReactions(ctx.storageId, ctx.canonicalType, ctx.legacyTypes);
  return { rows };
}

/** Batched read so a comment list does not issue one request per comment. */
export async function getObjectCommentReactionsAction(params: {
  resourceType: string;
  resourceId: string;
  commentIds: string[];
  jwt?: string;
}): Promise<{ rows: ObjectReactionRow[] }> {
  await ensureCommentsSchema();
  const target = await loadCommentTarget(params.resourceType, params.resourceId);
  if (!target) return { rows: [] };

  const actor = await getActor(params.jwt).catch(() => null);
  const readable = await canReadObject(target, actor?.$id || null).catch(() => false);
  if (!readable) throw new Error('Forbidden');

  const ids = Array.from(
    new Set((params.commentIds || []).map((value) => String(value || '').trim()).filter(Boolean)),
  ).slice(0, MAX_COMMENT_REACTION_IDS);
  if (!ids.length) return { rows: [] };

  // Only comments that belong to this object may be read, otherwise a caller
  // could fish for reactions on private comment ids from other objects.
  const canonicalType = canonicalCommentResourceType(target.kind);
  const legacyTypes = legacyCommentResourceTypes(target.kind);
  const legacyPlaceholders = legacyTypes.map(() => '?').join(', ');
  const allowed = new Set<string>();
  for (const part of chunk(ids, 100)) {
    const placeholders = part.map(() => '?').join(', ');
    const res = await client.execute({
      sql: `SELECT id FROM comments
        WHERE id IN (${placeholders})
          AND (
            (resource_id = ? AND resource_type = ?)
            OR (target_id = ? AND target_type IN (${legacyPlaceholders}))
          )`,
      args: [...part, target.resourceId, canonicalType, target.resourceId, ...legacyTypes],
    }).catch(() => null);
    for (const row of (res?.rows as RawComment[]) || []) allowed.add(String(row.id));
  }
  if (!allowed.size) return { rows: [] };

  const rows = await readReactionsForIds(Array.from(allowed), 'comment', ['comment']);
  return { rows };
}

export async function toggleObjectReactionAction(params: {
  resourceType: string;
  resourceId: string;
  emoji: string;
  jwt?: string;
}): Promise<{ rows: ObjectReactionRow[]; active: boolean }> {
  await ensureCommentsSchema();
  const emoji = String(params.emoji || '').trim();
  if (!REACTION_EMOJI_SET.has(emoji)) throw new Error('Unsupported reaction');

  const ctx = await resolveReactionContext(params.resourceType, params.resourceId);
  if (!ctx) throw new Error('Object not found');

  const actor = await getActor(params.jwt).catch(() => null);
  if (!actor?.$id) throw new Error('Sign in to react');

  const readable = await canReadObject(ctx.target, actor.$id).catch(() => false);
  if (!readable) throw new Error('Forbidden');

  const legacy = reactionTypeClause(ctx.legacyTypes);
  const existingRes = await client.execute({
    sql: `SELECT * FROM reactions
      WHERE user_id = ? AND (
        (resource_id = ? AND LOWER(COALESCE(resource_type, '')) = ?)
        OR (target_id = ? AND ${legacy.sql})
      )
      LIMIT 1`,
    args: [actor.$id, ctx.storageId, ctx.canonicalType.toLowerCase(), ctx.storageId, ...legacy.args],
  });
  const existing = (existingRes.rows[0] as RawReaction | undefined) || null;

  let action: 'create' | 'update' | 'delete';
  let rowId = '';
  if (existing) {
    rowId = String(existing.id);
    const currentEmoji = String(existing.emoji || existing.reaction || '');
    if (currentEmoji === emoji) {
      await client.execute({ sql: 'DELETE FROM reactions WHERE id = ?', args: [rowId] });
      action = 'delete';
    } else {
      await client.execute({
        sql: `UPDATE reactions
          SET emoji = ?, reaction = ?, resource_id = ?, resource_type = ?, target_id = ?, target_type = ?
          WHERE id = ?`,
        args: [
          emoji,
          emoji,
          ctx.storageId,
          ctx.canonicalType,
          ctx.storageId,
          ctx.canonicalType,
          rowId,
        ],
      });
      action = 'update';
    }
  } else {
    rowId = ulid();
    await client.execute({
      sql: `INSERT INTO reactions
        (id, resource_id, resource_type, target_id, target_type, user_id, emoji, reaction, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      args: [
        rowId,
        ctx.storageId,
        ctx.canonicalType,
        ctx.storageId,
        ctx.canonicalType,
        actor.$id,
        emoji,
        emoji,
        new Date().toISOString(),
      ],
    });
    action = 'create';
  }

  const rows = await readReactions(ctx.storageId, ctx.canonicalType, ctx.legacyTypes);
  const mine = rows.find((row) => row.userId === actor.$id) || null;

  try {
    await broadcastRealtimeEvent({
      tableId: 'reactions',
      rowId,
      action,
      payload:
        mine || {
          $id: rowId,
          id: rowId,
          resourceId: ctx.storageId,
          resourceType: ctx.canonicalType,
          userId: actor.$id,
          emoji,
        },
    });
  } catch (err) {
    console.warn('[comments] reaction broadcast failed:', (err as Error)?.message || err);
  }

  return { rows, active: Boolean(mine && mine.emoji === emoji) };
}

export async function setObjectCommentsEnabledAction(params: {
  resourceType: string;
  resourceId: string;
  enabled: boolean;
  jwt?: string;
}): Promise<{ enabled: boolean }> {
  await ensureCommentsSchema();
  const actor = await getActor(params.jwt).catch(() => null);
  if (!actor?.$id) throw new Error('Unauthorized');

  const target = await loadCommentTarget(params.resourceType, params.resourceId);
  if (!target) throw new Error('Object not found');
  const moderator = await isModerator(target, actor.$id).catch(() => false);
  if (!moderator) throw new Error('Forbidden');

  await writeCommentsEnabled(target, Boolean(params.enabled));

  try {
    const tableMap: Record<string, string> = {
      note: 'ideas',
      goal: 'goals',
      event: 'events',
      form: 'forms',
      vault: 'vault_items',
      totp: 'totp_secrets',
      flow: 'workflows',
      agent_session: 'agentic_sessions',
      workspace: 'workspaces',
    };
    await broadcastRealtimeEvent({
      tableId: tableMap[target.kind] || 'ideas',
      rowId: target.rowId,
      action: 'update',
      payload: {
        id: target.rowId,
        $id: target.rowId,
        commentsEnabled: Boolean(params.enabled),
        comments_enabled: params.enabled ? 1 : 0,
      },
    });
  } catch (err) {
    console.warn('[comments] enable-flag broadcast failed:', (err as Error)?.message || err);
  }

  return { enabled: Boolean(params.enabled) };
}
