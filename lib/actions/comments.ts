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
    $createdAt: String(row.created_at || ''),
    $updatedAt: String(row.updated_at || row.created_at || ''),
  };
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
const guestHits = new Map<string, number[]>();
const GUEST_WINDOW_MS = 60_000;
const GUEST_MAX_PER_WINDOW = 12;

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

function takeGuestSlot(identity: string, limit = GUEST_MAX_PER_WINDOW): boolean {
  const now = Date.now();
  const hits = (guestHits.get(identity) || []).filter((t) => now - t < GUEST_WINDOW_MS);
  if (hits.length >= limit) {
    guestHits.set(identity, hits);
    return false;
  }
  hits.push(now);
  guestHits.set(identity, hits);
  if (guestHits.size > 5_000) guestHits.clear();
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
    return { enabled: false, isPublic: false, canModerate: false, exists: false };
  }
  const actor = await getActor(params.jwt).catch(() => null);
  const canModerate = await isModerator(target, actor?.$id || null).catch(() => false);
  return {
    enabled: target.commentsEnabled,
    isPublic: target.isPublic,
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

  if (!target.commentsEnabled && !canModerate) {
    return { enabled: false, canModerate, rows: [] as ObjectCommentRow[] };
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

  const rows = (res.rows as RawComment[]).map(rowToDto);
  return { enabled: target.commentsEnabled, canModerate, rows };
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
  if (isGuest && !target.isPublic) throw new Error('Sign in to comment on this item');
  if (isGuest) {
    const identity = await guestIdentity();
    if (!takeGuestSlot(identity)) throw new Error('You are commenting too quickly. Try again shortly.');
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
    $createdAt: now,
    $updatedAt: now,
  };

  await broadcastComment('create', comment);
  return { comment, guestToken: guestToken || undefined };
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

  const updated = rowToDto({ ...row, content, updated_at: now });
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
    sql: 'DELETE FROM reactions WHERE target_id = ?',
    args: [params.commentId],
  }).catch(() => {});

  await broadcastComment(hasChildren ? 'update' : 'delete', {
    ...rowToDto({ ...row, content: hasChildren ? '[Deleted]' : row.content, updated_at: now }),
  });
  return { deleted: true, softDeleted: hasChildren };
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
