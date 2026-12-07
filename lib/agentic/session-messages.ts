import { and, asc, eq, gt } from 'drizzle-orm';

import { db } from '@/lib/db';
import * as schema from '@/lib/db/schema';
import { broadcastRealtimeEvent } from '@/lib/realtime/partykit';
import { ensureAgentSessionSchema } from '@/lib/services/internal/agent-session-schema';
import { ulid } from '@/lib/utils/ulid';

export const AGENT_SESSION_HISTORY_LIMIT = 200;

export type AgentSessionMessageRole = 'user' | 'assistant' | 'system' | 'tool' | 'agent';

export interface AgentSessionMessageRow {
  $id: string;
  id: string;
  sessionId: string;
  userId: string;
  role: AgentSessionMessageRole;
  content: string;
  source: string | null;
  author: string | null;
  metadata: string | null;
  blocks: string | null;
  createdAt: string | null;
  updatedAt: string | null;
}

export interface RecordSessionMessageInput {
  id?: string;
  sessionId: string;
  userId: string;
  role: AgentSessionMessageRole;
  content: string;
  source?: string | null;
  author?: string | null;
  metadata?: string | null;
  blocks?: string | null;
}

function normalizeRole(value: unknown): AgentSessionMessageRole {
  const role = String(value || '').toLowerCase();
  if (role === 'assistant' || role === 'system' || role === 'tool' || role === 'agent') return role;
  return 'user';
}

export function parseSessionHistory(raw: unknown): Array<{ id?: string; role: AgentSessionMessageRole; content: string; at?: string; source?: string }> {
  if (!raw) return [];
  try {
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((entry) => entry && typeof entry === 'object')
      .map((entry: any) => ({
        id: typeof entry.id === 'string' ? entry.id : undefined,
        role: normalizeRole(entry.role),
        content: String(entry.content ?? ''),
        at: typeof entry.at === 'string' ? entry.at : undefined,
        source: typeof entry.source === 'string' ? entry.source : undefined,
      }))
      .filter((entry) => entry.content.length > 0);
  } catch {
    return [];
  }
}

export function shapeAgentSessionMessage(row: any): AgentSessionMessageRow {
  const id = String(row?.id || row?.$id || '');
  return {
    $id: id,
    id,
    sessionId: String(row?.sessionId || row?.session_id || ''),
    userId: String(row?.userId || row?.user_id || ''),
    role: normalizeRole(row?.role),
    content: String(row?.content ?? ''),
    source: row?.source ?? null,
    author: row?.author ?? null,
    metadata: row?.metadata ?? null,
    blocks: row?.blocks ?? null,
    createdAt: row?.createdAt ?? row?.created_at ?? null,
    updatedAt: row?.updatedAt ?? row?.updated_at ?? null,
  };
}

export function shapeAgentSessionSummary(row: any) {
  const history = parseSessionHistory(row?.chatHistory ?? row?.chat_history);
  const lastMessage = history[history.length - 1];
  const firstUser = history.find((entry) => entry.role === 'user');
  const id = String(row?.id || row?.$id || '');
  const title =
    row?.sessionTitle ||
    row?.session_title ||
    row?.context ||
    firstUser?.content?.replace(/\s+/g, ' ').slice(0, 80) ||
    'Untitled session';
  return {
    id,
    $id: id,
    title: String(title).slice(0, 120),
    preview: (lastMessage?.content || '').replace(/\s+/g, ' ').slice(0, 160),
    harness: row?.harness ?? null,
    status: row?.status || 'active',
    isPinned: row?.isPinned === true || row?.is_pinned === true || String(row?.isPinned ?? row?.is_pinned) === 'true',
    isWorkspace: row?.isWorkspace === true || row?.is_workspace === true || String(row?.isWorkspace ?? row?.is_workspace) === 'true',
    workspaceId: row?.workspaceId ?? row?.workspace_id ?? row?.projectId ?? row?.project_id ?? null,
    projectId: row?.projectId ?? row?.project_id ?? null,
    targetType: row?.targetType ?? row?.target_type ?? null,
    targetId: row?.targetId ?? row?.target_id ?? null,
    source: row?.harness ? 'harness' : 'kylrix',
    messageCount: history.length,
    createdAt: row?.createdAt ?? row?.created_at ?? null,
    updatedAt: row?.updatedAt ?? row?.updated_at ?? null,
  };
}

export type AgentSessionSummary = ReturnType<typeof shapeAgentSessionSummary>;

function clampLimit(value: unknown, fallback = 200): number {
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed <= 0) return fallback;
  return Math.min(Math.max(Math.floor(parsed), 1), 500);
}

/**
 * Session conversation reads are dual-source: the messages table is authoritative,
 * but sessions created before it existed only carry `chat_history` JSON. Never
 * return an empty thread when legacy history exists.
 */
export async function listSessionMessagesForSession(
  session: any,
  opts: { since?: string | null; limit?: number } = {}
): Promise<AgentSessionMessageRow[]> {
  const sessionId = String(session?.id || session?.$id || '');
  if (!sessionId) return [];
  const limit = clampLimit(opts.limit);
  const userId = String(session?.userId || session?.user_id || '');
  try {
    await ensureAgentSessionSchema();
    const conditions = [eq(schema.agenticSessionMessages.sessionId, sessionId)];
    if (opts.since) conditions.push(gt(schema.agenticSessionMessages.createdAt, opts.since));
    const rows = await db
      .select()
      .from(schema.agenticSessionMessages)
      .where(and(...conditions))
      .orderBy(asc(schema.agenticSessionMessages.createdAt))
      .limit(limit);
    if (rows.length > 0) return rows.map(shapeAgentSessionMessage);
  } catch {
    /* fall through to legacy history */
  }

  return parseSessionHistory(session?.chatHistory ?? session?.chat_history)
    .slice(-limit)
    .map((entry, index) =>
      shapeAgentSessionMessage({
        id: entry.id || `hist_${index}`,
        sessionId,
        userId,
        role: entry.role,
        content: entry.content,
        source: entry.source || 'history',
        createdAt: entry.at || null,
      })
    );
}

/**
 * Inserts a message row and broadcasts it, without touching the legacy
 * `chat_history` mirror. Use this when the caller already persists history.
 */
export async function insertSessionMessageRow(input: RecordSessionMessageInput): Promise<AgentSessionMessageRow> {
  await ensureAgentSessionSchema();
  const id = input.id || ulid();
  const now = new Date().toISOString();
  const row = {
    id,
    sessionId: input.sessionId,
    userId: input.userId,
    role: input.role,
    content: input.content,
    source: input.source ?? null,
    author: input.author ?? null,
    metadata: input.metadata ?? null,
    blocks: input.blocks ?? null,
    createdAt: now,
    updatedAt: now,
  };
  await db.insert(schema.agenticSessionMessages).values(row);
  const shaped = shapeAgentSessionMessage(row);
  await broadcastRealtimeEvent({
    tableId: 'agentic_session_messages',
    rowId: id,
    action: 'create',
    payload: shaped,
    userId: input.userId,
  }).catch(() => {});
  return shaped;
}

/**
 * Appends a message to the authoritative messages table, mirrors it into the
 * legacy `chat_history` column for backward compatibility, bumps the session,
 * and broadcasts to the user's realtime room.
 */
export async function recordSessionMessage(input: RecordSessionMessageInput): Promise<AgentSessionMessageRow> {
  await ensureAgentSessionSchema();
  const id = input.id || ulid();
  const now = new Date().toISOString();
  const row = {
    id,
    sessionId: input.sessionId,
    userId: input.userId,
    role: input.role,
    content: input.content,
    source: input.source ?? null,
    author: input.author ?? null,
    metadata: input.metadata ?? null,
    blocks: input.blocks ?? null,
    createdAt: now,
    updatedAt: now,
  };

  await db.insert(schema.agenticSessionMessages).values(row);
  const shaped = shapeAgentSessionMessage(row);

  try {
    const [session] = await db
      .select()
      .from(schema.agenticSessions)
      .where(eq(schema.agenticSessions.id, input.sessionId))
      .limit(1);
    if (session) {
      const history = parseSessionHistory(session.chatHistory);
      history.push({
        role: input.role,
        content: input.content,
        at: now,
        source: input.source || undefined,
      });
      const trimmed = history.slice(-AGENT_SESSION_HISTORY_LIMIT);
      const patch: {
        chatHistory: string;
        updatedAt: string;
        status: string;
        sessionTitle?: string;
      } = {
        chatHistory: JSON.stringify(trimmed),
        updatedAt: now,
        status: session.status || 'active',
      };
      if (!session.sessionTitle && input.role === 'user') {
        patch.sessionTitle = input.content.replace(/\s+/g, ' ').slice(0, 80);
      }
      await db
        .update(schema.agenticSessions)
        .set(patch)
        .where(eq(schema.agenticSessions.id, input.sessionId));
    }
  } catch (error) {
    console.error('agent session history mirror failed', error);
  }

  await broadcastRealtimeEvent({
    tableId: 'agentic_session_messages',
    rowId: id,
    action: 'create',
    payload: shaped,
    userId: input.userId,
  }).catch(() => {});

  return shaped;
}
