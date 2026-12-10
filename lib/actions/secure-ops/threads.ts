'use server';

import { getActor } from './shared';
import { ThreadService } from '@/lib/services/threads';
import type { ThreadParentKind } from '@/lib/threads/types';
import { db } from '@/lib/db';
import * as schema from '@/lib/db/schema';
import { eq, and } from 'drizzle-orm';

/** Threads store `kind:parentId:channel` in targetId; parent access decides visibility. */
function parseScopeTarget(scopeKey: string): { kind: string; parentId: string } {
  const parts = String(scopeKey || '').split(':');
  const kind = (parts[0] || '').trim().toLowerCase();
  const parentId = (parts.length >= 3 ? parts.slice(1, -1) : parts.slice(1)).join(':');
  return { kind, parentId: parentId.trim() };
}

async function parentReadableBy(actorId: string, thread: any): Promise<boolean> {
  if (thread?.ownerId === actorId || thread?.creatorId === actorId) return true;

  const { kind, parentId } = parseScopeTarget(thread?.targetId);
  if (!kind || !parentId) return false;

  if (kind === 'note' || kind === 'idea') {
    const rows = await db
      .select({
        userId: schema.notes.userId,
        isPublic: schema.notes.isPublic,
        isPublished: schema.notes.isPublished,
        isAgentic: schema.notes.isAgentic,
      })
      .from(schema.notes)
      .where(eq(schema.notes.id, parentId))
      .limit(1);
    const row = rows[0];
    return Boolean(row && (row.isPublic || row.isPublished || row.isAgentic));
  }

  if (kind === 'workspace' || kind === 'project') {
    const rows = await db
      .select({
        creatorId: schema.projects.creatorId,
        ownerId: schema.projects.ownerId,
        isPublic: schema.projects.isPublic,
        isAgentic: schema.projects.isAgentic,
      })
      .from(schema.projects)
      .where(eq(schema.projects.id, parentId))
      .limit(1);
    const row = rows[0];
    if (!row) return false;
    if (row.ownerId === actorId || row.creatorId === actorId || row.isPublic || row.isAgentic) return true;
    // Workspace membership is granted only through an accepted collaborator
    // record. The legacy `workspace_members` table has no writer and must never
    // grant access; it used to leak other accounts' workspaces on shared devices.
    const collaborators = await db
      .select({ status: schema.collaborators.status, accepted: schema.collaborators.accepted })
      .from(schema.collaborators)
      .where(and(
        eq(schema.collaborators.resourceId, parentId),
        eq(schema.collaborators.resourceType, 'project'),
        eq(schema.collaborators.userId, actorId),
      ));
    return collaborators.some((c) => {
      const status = String(c.status || '').toLowerCase();
      if (status === 'pending' || status === 'declined' || status === 'revoked') return false;
      if (c.accepted === false || Number(c.accepted) === 0) return status === 'accepted';
      return true;
    });
  }

  if (kind === 'form') {
    const rows = await db
      .select({ userId: schema.forms.userId, creatorId: schema.forms.creatorId, isPublic: schema.forms.isPublic, isPublished: schema.forms.isPublished })
      .from(schema.forms)
      .where(eq(schema.forms.id, parentId))
      .limit(1);
    const row = rows[0];
    if (!row) return false;
    return row.userId === actorId || row.creatorId === actorId || Boolean(row.isPublic || row.isPublished);
  }

  if (kind === 'event') {
    const rows = await db
      .select({ userId: schema.events.userId, isPublic: schema.events.isPublic })
      .from(schema.events)
      .where(eq(schema.events.id, parentId))
      .limit(1);
    const row = rows[0];
    return Boolean(row && (row.userId === actorId || row.isPublic));
  }

  return false;
}

export async function getOrCreateThreadSecure(data: {
  parentKind: ThreadParentKind | string;
  parentId: string;
  channel?: string;
  title?: string;
  isPublic?: boolean;
  legacyNoteId?: string | null;
  jwt?: string;
}) {
  const actor = await getActor(data.jwt);
  if (!actor?.$id) throw new Error('Unauthorized');
  const result = await ThreadService.getOrCreate({
    parentKind: data.parentKind,
    parentId: data.parentId,
    channel: data.channel,
    ownerId: actor.$id,
    title: data.title,
    isPublic: data.isPublic,
    legacyNoteId: data.legacyNoteId,
  });
  if (!(await parentReadableBy(actor.$id, result.thread))) throw new Error('Forbidden');
  return result;
}

export async function findThreadSecure(data: {
  parentKind: string;
  parentId: string;
  channel?: string;
  jwt?: string;
}) {
  const actor = await getActor(data.jwt);
  if (!actor?.$id) throw new Error('Unauthorized');
  const scopeKey = ThreadService.buildScopeKey(
    data.parentKind,
    data.parentId,
    data.channel || ThreadService.CHANNEL_GENERAL,
  );
  const thread = await ThreadService.findByScopeKey(scopeKey);
  if (!thread) return null;
  if (!(await parentReadableBy(actor.$id, thread))) throw new Error('Forbidden');
  return thread;
}

export async function getThreadByIdSecure(threadId: string, jwt?: string) {
  const actor = await getActor(jwt);
  if (!actor?.$id) throw new Error('Unauthorized');
  const thread = await ThreadService.getById(threadId);
  if (!thread) return null;
  if (!(await parentReadableBy(actor.$id, thread))) throw new Error('Forbidden');
  return thread;
}

export async function listThreadMessagesSecure(
  threadId: string,
  opts?: { limit?: number; rootMessageId?: string; topLevelOnly?: boolean },
  jwt?: string,
) {
  const actor = await getActor(jwt);
  if (!actor?.$id) throw new Error('Unauthorized');
  const thread = await ThreadService.getById(threadId);
  if (!thread) throw new Error('Thread not found');
  if (!(await parentReadableBy(actor.$id, thread))) throw new Error('Forbidden');
  return ThreadService.listMessages(threadId, {
    limit: opts?.limit,
    rootMessageId: opts?.rootMessageId,
    topLevelOnly: opts?.topLevelOnly,
    includeLegacyComments: true,
  });
}

export async function postThreadMessageSecure(data: {
  threadId: string;
  content: string;
  parentMessageId?: string | null;
  jwt?: string;
}) {
  const actor = await getActor(data.jwt);
  if (!actor?.$id) throw new Error('Unauthorized');
  const thread = await ThreadService.getById(data.threadId);
  if (!thread) throw new Error('Thread not found');
  if (!(await parentReadableBy(actor.$id, thread))) throw new Error('Forbidden');
  if (thread.isLocked && thread.ownerId !== actor.$id && thread.creatorId !== actor.$id) {
    throw new Error('Forbidden');
  }
  return ThreadService.postMessage({
    threadId: data.threadId,
    userId: actor.$id,
    content: data.content,
    parentMessageId: data.parentMessageId,
  });
}

export async function deleteThreadSecure(threadId: string, jwt?: string): Promise<{ success: boolean; threadId?: string }> {
  const { deleteThreadSecure: delSecure } = await import('./misc');
  return delSecure(threadId, jwt);
}
