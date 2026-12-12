'use server';

import { and, desc, eq, inArray, isNull, or } from 'drizzle-orm';

import { db } from '@/lib/db';
import * as schema from '@/lib/db/schema';
import { canAccessObject, listAccessibleForeignObjectIds, type AccessAction } from '@/lib/access/object-access';
import {
  listSessionMessagesForSession,
  recordSessionMessage,
  shapeAgentSessionSummary,
  type AgentSessionMessageRole,
} from '@/lib/agentic/session-messages';
import { ensureAgentSessionSchema } from '@/lib/services/internal/agent-session-schema';
import { workspaceDefaultSessionId } from '@/lib/agentic/session-scope';
import { ulid } from '@/lib/utils/ulid';
import { IDSchema, JWTSchema } from '@/lib/validations/schemas';

export type AgentSessionScope = 'workspace' | 'personal' | 'all';

async function requireActor(jwt?: string) {
  const { getActor } = await import('./secure-ops');
  const actor = await getActor(JWTSchema.parse(jwt ?? undefined));
  if (!actor?.$id) throw new Error('Unauthorized');
  return actor;
}

function trueFlag(column: any) {
  return or(eq(column, true), isNull(column));
}

async function fetchAccessibleSession(
  sessionId: string,
  actorId: string,
  action: AccessAction = 'read',
) {
  const [session] = await db
    .select()
    .from(schema.agenticSessions)
    .where(eq(schema.agenticSessions.id, sessionId))
    .limit(1);
  if (!session) return null;
  const allowed = await canAccessObject({
    actorId,
    kind: 'agent_session',
    id: sessionId,
    action,
    row: session as any,
  });
  return allowed ? session : null;
}

export async function listAgentSessionsSecure(opts: {
  scope?: AgentSessionScope;
  workspaceId?: string | null;
  limit?: number;
  jwt?: string;
} = {}) {
  const actor = await requireActor(opts.jwt);
  await ensureAgentSessionSchema();
  const workspaceId = opts.workspaceId ? String(opts.workspaceId) : null;
  const scope: AgentSessionScope = opts.scope || (workspaceId ? 'workspace' : 'personal');

  const conditions: any[] = [
    eq(schema.agenticSessions.userId, actor.$id),
    or(eq(schema.agenticSessions.isMemory, false), isNull(schema.agenticSessions.isMemory)),
  ];

  if (scope === 'workspace') {
    if (!workspaceId) return [];
    conditions.push(
      or(
        eq(schema.agenticSessions.projectId, workspaceId),
        eq(schema.agenticSessions.workspaceId, workspaceId)
      )
    );
  } else if (scope === 'personal') {
    conditions.push(
      or(isNull(schema.agenticSessions.projectId), eq(schema.agenticSessions.projectId, '')),
      or(isNull(schema.agenticSessions.workspaceId), eq(schema.agenticSessions.workspaceId, '')),
      trueFlag(schema.agenticSessions.isWorkspace)
    );
  }

  const rows = await db
    .select()
    .from(schema.agenticSessions)
    .where(and(...conditions))
    .orderBy(desc(schema.agenticSessions.isPinned), desc(schema.agenticSessions.updatedAt))
    .limit(Math.min(Math.max(Number(opts.limit) || 200, 1), 500));

  const limit = Math.min(Math.max(Number(opts.limit) || 200, 1), 500);
  const ownIds = new Set(rows.map((row) => String(row.id)));
  const foreignIds = (await listAccessibleForeignObjectIds({
    actorId: actor.$id,
    kind: 'agent_session',
    limit,
  })).filter((id) => !ownIds.has(String(id)));

  let foreign: typeof rows = [];
  if (foreignIds.length > 0) {
    foreign = await db
      .select()
      .from(schema.agenticSessions)
      .where(inArray(schema.agenticSessions.id, foreignIds))
      .orderBy(desc(schema.agenticSessions.isPinned), desc(schema.agenticSessions.updatedAt))
      .limit(limit);
    foreign = foreign.filter((row) => {
      if (row.isMemory) return false;
      if (scope === 'workspace') {
        return Boolean(workspaceId) && (row.projectId === workspaceId || row.workspaceId === workspaceId);
      }
      if (scope === 'personal') {
        return !row.projectId && !row.workspaceId;
      }
      return true;
    });
  }

  return [...rows, ...foreign].map(shapeAgentSessionSummary);
}

export async function createAgentSessionSecure(opts: {
  title?: string;
  workspaceId?: string | null;
  workspaceTitle?: string | null;
  harness?: string | null;
  targetType?: string | null;
  targetId?: string | null;
  jwt?: string;
} = {}) {
  const actor = await requireActor(opts.jwt);
  await ensureAgentSessionSchema();
  const workspaceId = opts.workspaceId && opts.workspaceId !== 'personal' ? String(opts.workspaceId) : null;
  const id = ulid();
  const now = new Date().toISOString();
  const title = (opts.title || 'New session').trim().slice(0, 120) || 'New session';

  const row = {
    id,
    userId: actor.$id,
    context: title,
    chatHistory: JSON.stringify([]),
    seen: false,
    isMemory: false,
    isPublic: false,
    isGuest: false,
    isPinned: false,
    isWorkspace: Boolean(workspaceId),
    projectId: workspaceId,
    workspaceId,
    harness: opts.harness || 'kylrix',
    targetType:
      opts.targetType !== undefined ? opts.targetType : workspaceId ? 'workspace' : 'personal',
    targetId: opts.targetId !== undefined ? opts.targetId : workspaceId,
    sessionTitle: title,
    status: 'active',
    createdAt: now,
    updatedAt: now,
  };

  await db.insert(schema.agenticSessions).values(row);

  if (workspaceId) {
    try {
      const { attachObjectToProject } = await import('@/lib/projects/object-attachment');
      await attachObjectToProject({
        projectId: workspaceId,
        entityKind: 'agent_session',
        entityId: id,
        metadata: { title, workspaceTitle: opts.workspaceTitle || null },
      });
    } catch {
      /* link is best-effort; column scoping still works */
    }
  }

  return shapeAgentSessionSummary(row);
}

/**
 * Exactly one default session per workspace (deterministic id). Opened only as the
 * fallback when LocalEngine has no last-activated session for the workspace.
 */
export async function ensureWorkspaceDefaultAgentSessionSecure(opts: {
  workspaceId?: string | null;
  jwt?: string;
} = {}) {
  const actor = await requireActor(opts.jwt);
  await ensureAgentSessionSchema();
  const workspaceId =
    opts.workspaceId && opts.workspaceId !== 'personal' ? String(opts.workspaceId) : null;
  const scope = workspaceId || 'personal';
  const defaultId = workspaceDefaultSessionId(actor.$id, scope);
  const now = new Date().toISOString();

  await db
    .insert(schema.agenticSessions)
    .values({
      id: defaultId,
      userId: actor.$id,
      context: workspaceId ? 'Workspace home' : 'Personal session',
      chatHistory: JSON.stringify([]),
      seen: false,
      isMemory: false,
      isPublic: false,
      isGuest: false,
      isPinned: false,
      isWorkspace: Boolean(workspaceId),
      projectId: workspaceId,
      workspaceId,
      harness: 'kylrix',
      targetType: null,
      targetId: null,
      sessionTitle: workspaceId ? 'Workspace home' : 'Personal session',
      status: 'active',
      metadata: JSON.stringify({ isWorkspaceDefault: true }),
      createdAt: now,
      updatedAt: now,
    })
    .onConflictDoNothing();

  const [stored] = await db
    .select()
    .from(schema.agenticSessions)
    .where(and(eq(schema.agenticSessions.id, defaultId), eq(schema.agenticSessions.userId, actor.$id)))
    .limit(1);
  if (!stored) throw new Error('Could not prepare workspace session');

  if (workspaceId) {
    try {
      const { attachObjectToProject } = await import('@/lib/projects/object-attachment');
      await attachObjectToProject({
        projectId: workspaceId,
        entityKind: 'agent_session',
        entityId: defaultId,
      });
    } catch {
      /* join is best-effort; the session row is already workspace-stamped */
    }
  }

  return {
    ...shapeAgentSessionSummary(stored),
    isWorkspaceDefault: true,
    chatHistory: stored.chatHistory || '[]',
  };
}

export async function updateAgentSessionSecure(
  id: string,
  patch: { title?: string; isPinned?: boolean; status?: string },
  jwt?: string
) {
  const actor = await requireActor(jwt);
  const sessionId = IDSchema.parse(id);
  const session = await fetchAccessibleSession(sessionId, actor.$id, 'update');
  if (!session) throw new Error('Session not found');

  const update: {
    updatedAt: string;
    sessionTitle?: string;
    context?: string;
    isPinned?: boolean;
    status?: string;
  } = { updatedAt: new Date().toISOString() };
  if (typeof patch.title === 'string' && patch.title.trim()) {
    const title = patch.title.trim().slice(0, 120);
    update.sessionTitle = title;
    update.context = title;
  }
  if (typeof patch.isPinned === 'boolean') update.isPinned = patch.isPinned;
  if (typeof patch.status === 'string' && patch.status.trim()) update.status = patch.status.trim();

  await db.update(schema.agenticSessions).set(update).where(eq(schema.agenticSessions.id, sessionId));
  const [updated] = await db
    .select()
    .from(schema.agenticSessions)
    .where(eq(schema.agenticSessions.id, sessionId))
    .limit(1);
  return shapeAgentSessionSummary(updated || session);
}

export async function deleteAgentSessionSecure(id: string, jwt?: string) {
  const actor = await requireActor(jwt);
  const sessionId = IDSchema.parse(id);
  const session = await fetchAccessibleSession(sessionId, actor.$id, 'delete');
  if (!session) return { success: false, error: 'Session not found' };
  await ensureAgentSessionSchema();
  await db
    .delete(schema.agenticSessionMessages)
    .where(eq(schema.agenticSessionMessages.sessionId, sessionId));
  await db.delete(schema.agenticSessions).where(eq(schema.agenticSessions.id, sessionId));
  return { success: true };
}

export async function listAgentSessionMessagesSecure(
  sessionId: string,
  opts: { since?: string | null; limit?: number; jwt?: string } = {}
) {
  const actor = await requireActor(opts.jwt);
  const id = IDSchema.parse(sessionId);
  const session = await fetchAccessibleSession(id, actor.$id);
  if (!session) return [];
  return listSessionMessagesForSession(session, { since: opts.since, limit: opts.limit });
}

export async function appendAgentSessionMessageSecure(
  input: {
    sessionId: string;
    content: string;
    role?: AgentSessionMessageRole;
    source?: string | null;
    author?: string | null;
    metadata?: string | null;
  },
  jwt?: string
) {
  const actor = await requireActor(jwt);
  const sessionId = IDSchema.parse(input.sessionId);
  const content = String(input.content || '').trim();
  if (!content) throw new Error('Message content is required');
  const session = await fetchAccessibleSession(sessionId, actor.$id, 'update');
  if (!session) throw new Error('Session not found');

  return recordSessionMessage({
    sessionId,
    userId: actor.$id,
    role: input.role || 'user',
    content: content.slice(0, 20_000),
    source: input.source || 'kylrix-web',
    author: input.author ?? null,
    metadata: input.metadata ?? null,
  });
}
