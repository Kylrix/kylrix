import { and, asc, desc, eq, gt, sql } from 'drizzle-orm';

import { db } from '@/lib/db';
import * as schema from '@/lib/db/schema';
import { broadcastRealtimeEvent } from '@/lib/realtime/partykit';
import { ensureAgentSessionSchema } from '@/lib/services/internal/agent-session-schema';
import { ulid } from '@/lib/utils/ulid';

export const CHECKPOINT_SUMMARY_MAX = 8_000;
export const CHECKPOINT_STATE_MAX = 24_000;

export type CheckpointKind = 'progress' | 'decision' | 'handoff' | 'milestone' | 'blocker' | 'note';

const CHECKPOINT_KINDS: CheckpointKind[] = ['progress', 'decision', 'handoff', 'milestone', 'blocker', 'note'];

export interface CheckpointState {
  status?: string;
  next?: string;
  decisions?: string[];
  open?: string[];
  blockers?: string[];
  files?: string[];
  commands?: string[];
  tests?: string;
  repo?: string;
  branch?: string;
  commit?: string;
}

export interface CheckpointRow {
  id: string;
  sessionId: string;
  userId: string;
  workspaceId: string | null;
  seq: number;
  kind: CheckpointKind;
  title: string | null;
  summary: string;
  state: CheckpointState | null;
  refs: Record<string, unknown> | null;
  repo: string | null;
  branch: string | null;
  commit: string | null;
  harness: string | null;
  author: string | null;
  createdAt: string | null;
}

export interface SessionBrief {
  version: number;
  throughSeq: number;
  updatedAt: string;
  summary: string;
  status: string | null;
  next: string | null;
  decisions: string[];
  open: string[];
  blockers: string[];
  files: string[];
  repo: string | null;
  branch: string | null;
  commit: string | null;
  harnesses: string[];
  checkpointCount: number;
}

export interface CreateCheckpointInput {
  sessionId: string;
  userId: string;
  workspaceId?: string | null;
  kind?: CheckpointKind;
  title?: string | null;
  summary: string;
  state?: CheckpointState | null;
  refs?: Record<string, unknown> | null;
  repo?: string | null;
  branch?: string | null;
  commit?: string | null;
  harness?: string | null;
  author?: string | null;
  dedupeKey?: string | null;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

function oneLine(value: unknown, max = 400): string {
  return String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
}

function parseObject<T>(raw: unknown): T | null {
  if (!raw) return null;
  if (typeof raw === 'object') return raw as T;
  try {
    const parsed = JSON.parse(String(raw));
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as T) : null;
  } catch {
    return null;
  }
}

function stringList(value: unknown, cap = 40): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((entry) => oneLine(entry, 300))
    .filter(Boolean)
    .slice(-cap);
}

function mergeTail(previous: string[] | undefined, incoming: unknown, cap: number): string[] {
  const merged: string[] = [];
  const seen = new Set<string>();
  for (const entry of [...(previous || []), ...stringList(incoming, cap)]) {
    const key = entry.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    merged.push(entry);
  }
  return merged.slice(-cap);
}

export function shapeCheckpoint(row: any): CheckpointRow {
  const id = String(row?.id ?? '');
  return {
    id,
    sessionId: String(row?.sessionId ?? row?.session_id ?? ''),
    userId: String(row?.userId ?? row?.user_id ?? ''),
    workspaceId: row?.workspaceId ?? row?.workspace_id ?? null,
    seq: Number(row?.seq ?? 0),
    kind: (CHECKPOINT_KINDS.includes(row?.kind) ? row.kind : 'progress') as CheckpointKind,
    title: row?.title ?? null,
    summary: String(row?.summary ?? ''),
    state: parseObject<CheckpointState>(row?.state),
    refs: parseObject<Record<string, unknown>>(row?.refs),
    repo: row?.repo ?? null,
    branch: row?.branch ?? null,
    commit: row?.commitRef ?? row?.commit_ref ?? null,
    harness: row?.harness ?? null,
    author: row?.author ?? null,
    createdAt: row?.createdAt ?? row?.created_at ?? null,
  };
}

export function normalizeCheckpointKind(value: unknown): CheckpointKind {
  const kind = String(value || '').toLowerCase() as CheckpointKind;
  return CHECKPOINT_KINDS.includes(kind) ? kind : 'progress';
}

export async function getAgentSessionRow(sessionId: string) {
  await ensureAgentSessionSchema();
  const [row] = await db
    .select()
    .from(schema.agenticSessions)
    .where(eq(schema.agenticSessions.id, sessionId))
    .limit(1);
  return row ?? null;
}

export async function listSessionCheckpoints(
  sessionId: string,
  opts: { sinceSeq?: number | null; limit?: number } = {}
): Promise<CheckpointRow[]> {
  await ensureAgentSessionSchema();
  const limit = clamp(Number(opts.limit) || 100, 1, 500);
  const conditions = [eq(schema.agenticSessionCheckpoints.sessionId, sessionId)];
  const sinceSeq = Number(opts.sinceSeq);
  if (Number.isFinite(sinceSeq) && sinceSeq > 0) {
    conditions.push(gt(schema.agenticSessionCheckpoints.seq, sinceSeq));
  }
  const rows = await db
    .select()
    .from(schema.agenticSessionCheckpoints)
    .where(and(...conditions))
    .orderBy(asc(schema.agenticSessionCheckpoints.seq))
    .limit(limit);
  return rows.map(shapeCheckpoint);
}

export async function listRecentSessionCheckpoints(
  sessionId: string,
  limit = 10
): Promise<CheckpointRow[]> {
  await ensureAgentSessionSchema();
  const take = clamp(Number(limit) || 10, 1, 100);
  const rows = await db
    .select()
    .from(schema.agenticSessionCheckpoints)
    .where(eq(schema.agenticSessionCheckpoints.sessionId, sessionId))
    .orderBy(desc(schema.agenticSessionCheckpoints.seq))
    .limit(take);
  return rows.map(shapeCheckpoint).reverse();
}

function isUniqueViolation(error: unknown): boolean {
  return /unique constraint/i.test(String((error as any)?.message || error));
}

export async function createSessionCheckpoint(
  input: CreateCheckpointInput
): Promise<{ checkpoint: CheckpointRow; deduped: boolean }> {
  await ensureAgentSessionSchema();
  const summary = String(input.summary || '').trim().slice(0, CHECKPOINT_SUMMARY_MAX);
  if (!summary) throw new Error('checkpoint summary required');
  const dedupeKey = input.dedupeKey ? String(input.dedupeKey).slice(0, 200) : null;

  if (dedupeKey) {
    const [existing] = await db
      .select()
      .from(schema.agenticSessionCheckpoints)
      .where(
        and(
          eq(schema.agenticSessionCheckpoints.sessionId, input.sessionId),
          eq(schema.agenticSessionCheckpoints.dedupeKey, dedupeKey)
        )
      )
      .limit(1);
    if (existing) return { checkpoint: shapeCheckpoint(existing), deduped: true };
  }

  const state = input.state ? JSON.stringify(input.state) : null;
  const refs = input.refs ? JSON.stringify(input.refs) : null;
  if (state && state.length > CHECKPOINT_STATE_MAX) throw new Error('checkpoint state too large');
  if (refs && refs.length > CHECKPOINT_STATE_MAX) throw new Error('checkpoint refs too large');

  let inserted: CheckpointRow | null = null;
  let lastError: unknown = null;

  for (let attempt = 0; attempt < 3 && !inserted; attempt += 1) {
    const [{ next }] = await db
      .select({
        next: sql<number>`COALESCE(MAX(${schema.agenticSessionCheckpoints.seq}), 0) + 1`,
      })
      .from(schema.agenticSessionCheckpoints)
      .where(eq(schema.agenticSessionCheckpoints.sessionId, input.sessionId));

    const now = new Date().toISOString();
    const row = {
      id: ulid(),
      sessionId: input.sessionId,
      userId: input.userId,
      workspaceId: input.workspaceId || null,
      seq: Number(next) || 1,
      kind: normalizeCheckpointKind(input.kind),
      title: input.title ? String(input.title).slice(0, 200) : null,
      summary,
      state,
      refs,
      repo: input.repo ? String(input.repo).slice(0, 300) : null,
      branch: input.branch ? String(input.branch).slice(0, 200) : null,
      commitRef: input.commit ? String(input.commit).slice(0, 100) : null,
      harness: input.harness ? String(input.harness).slice(0, 64) : null,
      author: input.author ? String(input.author).slice(0, 120) : null,
      dedupeKey,
      createdAt: now,
      updatedAt: now,
    };

    try {
      await db.insert(schema.agenticSessionCheckpoints).values(row);
      inserted = shapeCheckpoint(row);
    } catch (error) {
      lastError = error;
      if (!isUniqueViolation(error)) throw error;
      if (dedupeKey) {
        const [existing] = await db
          .select()
          .from(schema.agenticSessionCheckpoints)
          .where(
            and(
              eq(schema.agenticSessionCheckpoints.sessionId, input.sessionId),
              eq(schema.agenticSessionCheckpoints.dedupeKey, dedupeKey)
            )
          )
          .limit(1);
        if (existing) return { checkpoint: shapeCheckpoint(existing), deduped: true };
      }
    }
  }

  if (!inserted) throw lastError || new Error('could not allocate checkpoint sequence');

  await db
    .update(schema.agenticSessions)
    .set({ updatedAt: inserted.createdAt || new Date().toISOString() })
    .where(eq(schema.agenticSessions.id, input.sessionId))
    .catch(() => {});

  await broadcastRealtimeEvent({
    tableId: 'agentic_session_checkpoints',
    rowId: inserted.id,
    action: 'create',
    payload: inserted,
    userId: input.userId,
  }).catch(() => {});

  return { checkpoint: inserted, deduped: false };
}

export function getSessionBrief(session: any): SessionBrief | null {
  const metadata = parseObject<Record<string, unknown>>(session?.metadata);
  const brief = parseObject<Record<string, unknown>>(metadata?.agentBrief);
  if (!brief) return null;
  return {
    version: Number(brief.version) || 0,
    throughSeq: Number(brief.throughSeq) || 0,
    updatedAt: String(brief.updatedAt || ''),
    summary: String(brief.summary || ''),
    status: (brief.status as string) || null,
    next: (brief.next as string) || null,
    decisions: stringList(brief.decisions, 40),
    open: stringList(brief.open, 40),
    blockers: stringList(brief.blockers, 20),
    files: stringList(brief.files, 80),
    repo: (brief.repo as string) || null,
    branch: (brief.branch as string) || null,
    commit: (brief.commit as string) || null,
    harnesses: stringList(brief.harnesses, 12),
    checkpointCount: Number(brief.checkpointCount) || 0,
  };
}

interface SummarizeResult {
  brief: SessionBrief | null;
  summarized: CheckpointRow[];
  created: boolean;
}

/**
 * Folds every checkpoint after the brief's `throughSeq` watermark into a new
 * brief version. `throughSeq` — not a timestamp — is the watermark, so a
 * checkpoint can never be summarized twice, even across harnesses or clocks.
 */
export async function summarizeSessionCheckpoints(session: any): Promise<SummarizeResult> {
  const previous = getSessionBrief(session);
  const throughSeq = previous?.throughSeq ?? 0;
  const rows = await db
    .select()
    .from(schema.agenticSessionCheckpoints)
    .where(
      and(
        eq(schema.agenticSessionCheckpoints.sessionId, String(session.id)),
        gt(schema.agenticSessionCheckpoints.seq, throughSeq)
      )
    )
    .orderBy(asc(schema.agenticSessionCheckpoints.seq))
    .limit(500)
    .catch(() => []);

  if (!rows.length) return { brief: previous, summarized: [], created: false };

  const checkpoints = rows.map(shapeCheckpoint);
  const latest = checkpoints[checkpoints.length - 1];
  const latestState = latest.state || {};

  const files = latestState.files?.length
    ? mergeTail(previous?.files, latestState.files, 80)
    : latestState.files !== undefined
      ? stringList(latestState.files, 80)
      : mergeTail(previous?.files, checkpoints.flatMap((c) => c.state?.files || []), 80);

  const decisions = mergeTail(
    previous?.decisions,
    checkpoints.flatMap((c) => (c.kind === 'decision' ? [c.summary] : c.state?.decisions || [])),
    40
  );
  const open = latestState.open !== undefined ? stringList(latestState.open, 40) : previous?.open || [];
  const blockers =
    latestState.blockers !== undefined ? stringList(latestState.blockers, 20) : previous?.blockers || [];

  const lastRepo = [...checkpoints].reverse().find((c) => c.repo)?.repo || previous?.repo || null;
  const lastBranch = [...checkpoints].reverse().find((c) => c.branch)?.branch || previous?.branch || null;
  const lastCommit = [...checkpoints].reverse().find((c) => c.commit)?.commit || previous?.commit || null;

  const next = latestState.next || previous?.next || null;
  const status = latestState.status || previous?.status || null;

  const digest = checkpoints
    .slice(-6)
    .map((c) => `- ${c.title ? `${oneLine(c.title, 80)}: ` : ''}${oneLine(c.summary, 240)}`)
    .join('\n');
  const summary = [digest, next ? `Next: ${oneLine(next, 300)}` : ''].filter(Boolean).join('\n').slice(0, 6_000);

  const harnesses = mergeTail(
    previous?.harnesses,
    checkpoints.map((c) => c.harness).filter(Boolean) as string[],
    12
  );

  const version = (previous?.version || 0) + 1;
  const brief: SessionBrief = {
    version,
    throughSeq: latest.seq,
    updatedAt: new Date().toISOString(),
    summary,
    status,
    next,
    decisions,
    open,
    blockers,
    files,
    repo: lastRepo,
    branch: lastBranch,
    commit: lastCommit,
    harnesses,
    checkpointCount: (previous?.checkpointCount || 0) + checkpoints.length,
  };

  const metadata = parseObject<Record<string, unknown>>(session.metadata) || {};
  let briefContextId: string | null = null;
  try {
    briefContextId = ulid();
    const now = brief.updatedAt;
    await db.insert(schema.contexts).values({
      id: briefContextId,
      userId: String(session.userId),
      workspaceId: (session.workspaceId as string) || (session.projectId as string) || null,
      projectId: (session.projectId as string) || (session.workspaceId as string) || null,
      title: `Session brief · ${oneLine(session.sessionTitle || session.context || session.id, 160)} · v${version}`,
      content: JSON.stringify(brief),
      type: 'agent_session_brief',
      metadata: JSON.stringify({ sessionId: String(session.id), version, throughSeq: brief.throughSeq }),
      isPublic: false,
      createdAt: now,
      updatedAt: now,
    });
  } catch (error) {
    console.error('session brief version write failed', error);
  }

  await db
    .update(schema.agenticSessions)
    .set({
      metadata: JSON.stringify({
        ...metadata,
        agentBrief: brief,
        agentBriefContextId: briefContextId,
        agentBriefVersion: version,
      }),
      updatedAt: brief.updatedAt,
    })
    .where(eq(schema.agenticSessions.id, String(session.id)))
    .catch((error) => console.error('session brief cache write failed', error));

  return { brief, summarized: checkpoints, created: true };
}

export async function findLatestSessionIdForRepo(userId: string, repo: string): Promise<string | null> {
  await ensureAgentSessionSchema();
  const [row] = await db
    .select({ sessionId: schema.agenticSessionCheckpoints.sessionId })
    .from(schema.agenticSessionCheckpoints)
    .where(
      and(
        eq(schema.agenticSessionCheckpoints.userId, userId),
        eq(schema.agenticSessionCheckpoints.repo, repo)
      )
    )
    .orderBy(desc(schema.agenticSessionCheckpoints.createdAt))
    .limit(1);
  return row?.sessionId || null;
}

export function buildHandoffMarkdown(params: {
  session: any;
  brief: SessionBrief | null;
  checkpoints: CheckpointRow[];
  workspaceTitle?: string | null;
}): string {
  const { session, brief, checkpoints, workspaceTitle } = params;
  const title = oneLine(session.sessionTitle || session.context || session.id, 160) || 'Untitled session';
  const lines: string[] = [];
  lines.push(`# Session handoff — ${title}`);
  lines.push('');
  lines.push(`- Session: ${session.id}`);
  lines.push(`- Workspace: ${workspaceTitle || session.workspaceId || session.projectId || 'personal'}`);
  if (brief?.repo) lines.push(`- Repo: ${brief.repo}`);
  if (brief?.branch) lines.push(`- Branch: ${brief.branch}`);
  if (brief?.commit) lines.push(`- Commit: ${brief.commit}`);
  if (brief) lines.push(`- Brief: v${brief.version}, through checkpoint #${brief.throughSeq}`);
  lines.push('');

  lines.push('## Start here');
  lines.push(brief?.next || checkpoints[checkpoints.length - 1]?.state?.next || 'Continue from the latest checkpoint below.');
  lines.push('');

  if (brief?.summary) {
    lines.push('## Brief');
    lines.push(brief.summary);
    lines.push('');
  }

  if (brief?.open?.length) {
    lines.push('## Open threads');
    lines.push(...brief.open.map((entry) => `- ${entry}`));
    lines.push('');
  }

  if (brief?.blockers?.length) {
    lines.push('## Blockers');
    lines.push(...brief.blockers.map((entry) => `- ${entry}`));
    lines.push('');
  }

  if (brief?.decisions?.length) {
    lines.push('## Decisions (do not re-litigate)');
    lines.push(...brief.decisions.slice(-12).map((entry) => `- ${entry}`));
    lines.push('');
  }

  if (checkpoints.length) {
    lines.push('## Recent checkpoints');
    for (const checkpoint of checkpoints.slice(-10)) {
      const head = `#${checkpoint.seq} [${checkpoint.kind}]${checkpoint.title ? ` ${checkpoint.title}` : ''}`;
      lines.push(`- ${head}: ${oneLine(checkpoint.summary, 320)}`);
    }
    lines.push('');
  }

  lines.push('## Resume protocol (agents)');
  lines.push('1. Treat this handoff plus the brief as the source of truth; do not replay old transcripts.');
  lines.push('2. Post a checkpoint after each meaningful milestone, not every message:');
  lines.push(`   \`kylrix agents checkpoint ${session.id} "<what changed>" --kind progress --next "<next step>"\``);
  lines.push('3. Keep notes, ideas, and goals in Kylrix separately; put their ids in the checkpoint `refs`.');
  lines.push(`4. When 8+ checkpoints accumulate, run \`kylrix agents summarize ${session.id}\` to roll them into a new brief version.`);
  lines.push('');
  return lines.join('\n');
}
