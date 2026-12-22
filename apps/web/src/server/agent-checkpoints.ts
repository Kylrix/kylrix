import { ulid } from '@kylrix/protocol'
import { and, asc, desc, eq, gt, sql } from 'drizzle-orm'
import { db } from './db/client'
import { agenticSessionCheckpoints, agenticSessions, workspaceObjects, workspaces } from './db/schema'
import { getWorkspaceCapabilities } from './workspaces'

export const CHECKPOINT_SUMMARY_MAX = 8_000
export const CHECKPOINT_STATE_MAX = 24_000

const CHECKPOINT_KINDS = [
  'progress',
  'decision',
  'handoff',
  'milestone',
  'blocker',
  'note',
] as const

export type CheckpointKind = (typeof CHECKPOINT_KINDS)[number]

export interface CheckpointState {
  status?: string
  next?: string
  decisions?: string[]
  open?: string[]
  blockers?: string[]
  files?: string[]
  commands?: string[]
  tests?: string
  repo?: string
  branch?: string
  commit?: string
}

export type CheckpointRefs = Record<string, string | number | boolean | null>

export interface CheckpointRow {
  id: string
  sessionId: string
  userId: string
  workspaceId: string | null
  seq: number
  kind: CheckpointKind
  title: string | null
  summary: string
  state: CheckpointState | null
  refs: CheckpointRefs | null
  repo: string | null
  branch: string | null
  commit: string | null
  harness: string | null
  author: string | null
  createdAt: string | null
}

export interface SessionBrief {
  version: number
  throughSeq: number
  updatedAt: string
  summary: string
  status: string | null
  next: string | null
  decisions: string[]
  open: string[]
  blockers: string[]
  files: string[]
  repo: string | null
  branch: string | null
  commit: string | null
  harnesses: string[]
  checkpointCount: number
}

export interface CreateCheckpointInput {
  sessionId: string
  userId: string
  workspaceId?: string | null
  kind?: unknown
  title?: unknown
  summary: string
  state?: CheckpointState | null
  refs?: Record<string, unknown> | null
  repo?: string | null
  branch?: string | null
  commit?: string | null
  harness?: string | null
  author?: string | null
  dedupeKey?: string | null
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max)
}

function oneLine(value: unknown, max = 400): string {
  return String(value ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max)
}

function parseObject<T>(raw: unknown): T | null {
  if (!raw) return null
  if (typeof raw === 'object') return raw as T
  try {
    const parsed: unknown = JSON.parse(String(raw))
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as T) : null
  } catch {
    return null
  }
}

function stringList(value: unknown, cap = 40): string[] {
  if (!Array.isArray(value)) return []
  return value
    .map((entry) => oneLine(entry, 300))
    .filter(Boolean)
    .slice(-cap)
}

function mergeTail(previous: string[] | undefined, incoming: unknown, cap: number): string[] {
  const merged: string[] = []
  const seen = new Set<string>()
  for (const entry of [...(previous ?? []), ...stringList(incoming, cap)]) {
    const key = entry.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    merged.push(entry)
  }
  return merged.slice(-cap)
}

export function normalizeCheckpointKind(value: unknown): CheckpointKind {
  const kind = String(value ?? '').toLowerCase() as CheckpointKind
  return CHECKPOINT_KINDS.includes(kind) ? kind : 'progress'
}

export function shapeCheckpoint(row: typeof agenticSessionCheckpoints.$inferSelect): CheckpointRow {
  return {
    id: row.id,
    sessionId: row.sessionId,
    userId: row.userId,
    workspaceId: row.workspaceId,
    seq: Number(row.seq) || 0,
    kind: normalizeCheckpointKind(row.kind),
    title: row.title,
    summary: row.summary,
    state: parseObject<CheckpointState>(row.state),
    refs: parseObject<CheckpointRefs>(row.refs),
    repo: row.repo,
    branch: row.branch,
    commit: row.commitRef,
    harness: row.harness,
    author: row.author,
    createdAt: row.createdAt,
  }
}

export async function loadOwnedSession(userId: string, sessionId: string) {
  const rows = await db
    .select()
    .from(agenticSessions)
    .where(
      and(
        eq(agenticSessions.id, sessionId),
        eq(agenticSessions.userId, userId),
        eq(agenticSessions.isTrash, false),
      ),
    )
    .limit(1)
  const row = rows.at(0)
  if (!row) return null
  const workspaceId = row.workspaceId ?? row.projectId ?? null
  if (workspaceId) {
    const capabilities = await getWorkspaceCapabilities(userId)
    if (!capabilities.readIds.includes(workspaceId)) return null
  }
  const links = await db
    .select({ workspaceId: workspaceObjects.workspaceId })
    .from(workspaceObjects)
    .where(
      and(
        eq(workspaceObjects.entityId, row.id),
        eq(workspaceObjects.entityKind, 'agent_session'),
      ),
    )
    .limit(10)
  if (links.length > 0) {
    const capabilities = await getWorkspaceCapabilities(userId)
    const readable = new Set(capabilities.readIds)
    if (!links.some((link) => readable.has(link.workspaceId))) return null
  }
  return row
}

export async function listCheckpoints(
  sessionId: string,
  opts: { sinceSeq?: number | null; limit?: number } = {},
): Promise<CheckpointRow[]> {
  const limit = clamp(Number(opts.limit) || 100, 1, 500)
  const conditions = [eq(agenticSessionCheckpoints.sessionId, sessionId)]
  const sinceSeq = Number(opts.sinceSeq)
  if (Number.isFinite(sinceSeq) && sinceSeq > 0) {
    conditions.push(gt(agenticSessionCheckpoints.seq, sinceSeq))
  }
  const rows = await db
    .select()
    .from(agenticSessionCheckpoints)
    .where(and(...conditions))
    .orderBy(asc(agenticSessionCheckpoints.seq))
    .limit(limit)
  return rows.map(shapeCheckpoint)
}

export async function listRecentCheckpoints(sessionId: string, limit = 10): Promise<CheckpointRow[]> {
  const take = clamp(Number(limit) || 10, 1, 100)
  const rows = await db
    .select()
    .from(agenticSessionCheckpoints)
    .where(eq(agenticSessionCheckpoints.sessionId, sessionId))
    .orderBy(desc(agenticSessionCheckpoints.seq))
    .limit(take)
  return rows.map(shapeCheckpoint).reverse()
}

function isUniqueViolation(error: unknown): boolean {
  return /unique constraint/i.test(String(error instanceof Error ? error.message : error))
}

export async function createCheckpoint(
  input: CreateCheckpointInput,
): Promise<{ checkpoint: CheckpointRow; deduped: boolean }> {
  const summary = String(input.summary).trim().slice(0, CHECKPOINT_SUMMARY_MAX)
  if (!summary) throw new Error('summary required')
  const dedupeKey = input.dedupeKey ? String(input.dedupeKey).slice(0, 200) : null

  if (dedupeKey) {
    const existing = await db
      .select()
      .from(agenticSessionCheckpoints)
      .where(
        and(
          eq(agenticSessionCheckpoints.sessionId, input.sessionId),
          eq(agenticSessionCheckpoints.dedupeKey, dedupeKey),
        ),
      )
      .limit(1)
    if (existing.length > 0) return { checkpoint: shapeCheckpoint(existing[0]), deduped: true }
  }

  const state = input.state ? JSON.stringify(input.state) : null
  const refs = input.refs ? JSON.stringify(input.refs) : null
  if (state && state.length > CHECKPOINT_STATE_MAX) throw new Error('checkpoint state too large')
  if (refs && refs.length > CHECKPOINT_STATE_MAX) throw new Error('checkpoint refs too large')

  let inserted: CheckpointRow | null = null
  let lastError: unknown = null

  for (let attempt = 0; attempt < 3 && !inserted; attempt += 1) {
    const seqRows = await db
      .select({
        next: sql<number>`COALESCE(MAX(${agenticSessionCheckpoints.seq}), 0) + 1`,
      })
      .from(agenticSessionCheckpoints)
      .where(eq(agenticSessionCheckpoints.sessionId, input.sessionId))
    const next = Number(seqRows.at(0)?.next) || 1

    const now = new Date().toISOString()
    const row: typeof agenticSessionCheckpoints.$inferInsert = {
      id: ulid(),
      sessionId: input.sessionId,
      userId: input.userId,
      workspaceId: input.workspaceId ?? null,
      seq: next,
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
    }

    try {
      await db.insert(agenticSessionCheckpoints).values(row)
      inserted = shapeCheckpoint(row as typeof agenticSessionCheckpoints.$inferSelect)
    } catch (error) {
      lastError = error
      if (!isUniqueViolation(error)) throw error
      if (dedupeKey) {
        const existing = await db
          .select()
          .from(agenticSessionCheckpoints)
          .where(
            and(
              eq(agenticSessionCheckpoints.sessionId, input.sessionId),
              eq(agenticSessionCheckpoints.dedupeKey, dedupeKey),
            ),
          )
          .limit(1)
        if (existing.length > 0) return { checkpoint: shapeCheckpoint(existing[0]), deduped: true }
      }
    }
  }

  if (!inserted) throw lastError ?? new Error('could not allocate checkpoint sequence')

  await db
    .update(agenticSessions)
    .set({ updatedAt: inserted.createdAt ?? new Date().toISOString() })
    .where(eq(agenticSessions.id, input.sessionId))

  return { checkpoint: inserted, deduped: false }
}

export function getSessionBrief(session: typeof agenticSessions.$inferSelect): SessionBrief | null {
  const metadata = parseObject<Record<string, unknown>>(session.metadata)
  const brief = parseObject<Record<string, unknown>>(metadata?.['agentBrief'])
  if (!brief) return null
  return {
    version: Number(brief['version']) || 0,
    throughSeq: Number(brief['throughSeq']) || 0,
    updatedAt: String(brief['updatedAt'] ?? ''),
    summary: String(brief['summary'] ?? ''),
    status: (brief['status'] as string) || null,
    next: (brief['next'] as string) || null,
    decisions: stringList(brief['decisions'], 40),
    open: stringList(brief['open'], 40),
    blockers: stringList(brief['blockers'], 20),
    files: stringList(brief['files'], 80),
    repo: (brief['repo'] as string) || null,
    branch: (brief['branch'] as string) || null,
    commit: (brief['commit'] as string) || null,
    harnesses: stringList(brief['harnesses'], 12),
    checkpointCount: Number(brief['checkpointCount']) || 0,
  }
}

export async function summarizeSessionCheckpoints(
  session: typeof agenticSessions.$inferSelect,
): Promise<{ brief: SessionBrief | null; summarized: CheckpointRow[]; created: boolean }> {
  const previous = getSessionBrief(session)
  const throughSeq = previous?.throughSeq ?? 0
  const rows = await db
    .select()
    .from(agenticSessionCheckpoints)
    .where(
      and(
        eq(agenticSessionCheckpoints.sessionId, session.id),
        gt(agenticSessionCheckpoints.seq, throughSeq),
      ),
    )
    .orderBy(asc(agenticSessionCheckpoints.seq))
    .limit(500)
    .catch(() => [])

  if (rows.length === 0) return { brief: previous, summarized: [], created: false }

  const checkpoints = rows.map(shapeCheckpoint)
  const latest = checkpoints[checkpoints.length - 1]
  const latestState = latest.state ?? {}

  const files = latestState.files?.length
    ? mergeTail(previous?.files, latestState.files, 80)
    : latestState.files !== undefined
      ? stringList(latestState.files, 80)
      : mergeTail(
          previous?.files,
          checkpoints.flatMap((entry) => entry.state?.files ?? []),
          80,
        )

  const decisions = mergeTail(
    previous?.decisions,
    checkpoints.flatMap((entry) =>
      entry.kind === 'decision' ? [entry.summary] : (entry.state?.decisions ?? []),
    ),
    40,
  )
  const open =
    latestState.open !== undefined ? stringList(latestState.open, 40) : (previous?.open ?? [])
  const blockers =
    latestState.blockers !== undefined
      ? stringList(latestState.blockers, 20)
      : (previous?.blockers ?? [])

  const lastRepo = [...checkpoints].reverse().find((entry) => entry.repo)?.repo ?? previous?.repo ?? null
  const lastBranch =
    [...checkpoints].reverse().find((entry) => entry.branch)?.branch ?? previous?.branch ?? null
  const lastCommit =
    [...checkpoints].reverse().find((entry) => entry.commit)?.commit ?? previous?.commit ?? null

  const next = latestState.next ?? previous?.next ?? null
  const status = latestState.status ?? previous?.status ?? null

  const digest = checkpoints
    .slice(-6)
    .map((entry) => `- ${entry.title ? `${oneLine(entry.title, 80)}: ` : ''}${oneLine(entry.summary, 240)}`)
    .join('\n')
  const summary = [digest, next ? `Next: ${oneLine(next, 300)}` : '']
    .filter(Boolean)
    .join('\n')
    .slice(0, 6_000)

  const harnesses = mergeTail(
    previous?.harnesses,
    checkpoints.map((entry) => entry.harness).filter(Boolean),
    12,
  )

  const version = (previous?.version ?? 0) + 1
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
    checkpointCount: (previous?.checkpointCount ?? 0) + checkpoints.length,
  }

  const metadata = parseObject<Record<string, unknown>>(session.metadata) ?? {}
  await db
    .update(agenticSessions)
    .set({
      metadata: JSON.stringify({
        ...metadata,
        agentBrief: brief,
        agentBriefVersion: version,
      }),
      updatedAt: brief.updatedAt,
    })
    .where(eq(agenticSessions.id, session.id))
    .catch(() => undefined)

  return { brief, summarized: checkpoints, created: true }
}

export async function findLatestSessionIdForRepo(
  userId: string,
  repo: string,
): Promise<string | null> {
  const rows = await db
    .select({ sessionId: agenticSessionCheckpoints.sessionId })
    .from(agenticSessionCheckpoints)
    .where(
      and(
        eq(agenticSessionCheckpoints.userId, userId),
        eq(agenticSessionCheckpoints.repo, repo),
      ),
    )
    .orderBy(desc(agenticSessionCheckpoints.createdAt))
    .limit(1)
  return rows.at(0)?.sessionId ?? null
}

export async function findLatestSessionIdForWorkspace(
  userId: string,
  workspaceId: string,
): Promise<string | null> {
  const rows = await db
    .select({ id: agenticSessions.id })
    .from(agenticSessions)
    .where(
      and(
        eq(agenticSessions.userId, userId),
        eq(agenticSessions.workspaceId, workspaceId),
        eq(agenticSessions.isTrash, false),
      ),
    )
    .orderBy(desc(agenticSessions.updatedAt))
    .limit(1)
  return rows.at(0)?.id ?? null
}

export async function workspaceTitleFor(id: string | null): Promise<string | null> {
  if (!id) return null
  const rows = await db
    .select({ name: workspaces.name })
    .from(workspaces)
    .where(eq(workspaces.id, id))
    .limit(1)
  return rows.at(0)?.name ?? null
}

export function buildHandoffMarkdown(params: {
  session: typeof agenticSessions.$inferSelect
  brief: SessionBrief | null
  checkpoints: CheckpointRow[]
  workspaceTitle?: string | null
}): string {
  const { session, brief, checkpoints, workspaceTitle } = params
  const title =
    oneLine(session.sessionTitle ?? session.id, 160) || 'Untitled session'
  const lines: string[] = []
  lines.push(`# Session handoff — ${title}`)
  lines.push('')
  lines.push(`- Session: ${session.id}`)
  lines.push(
    `- Workspace: ${workspaceTitle ?? session.workspaceId ?? session.projectId ?? 'personal'}`,
  )
  if (brief?.repo) lines.push(`- Repo: ${brief.repo}`)
  if (brief?.branch) lines.push(`- Branch: ${brief.branch}`)
  if (brief?.commit) lines.push(`- Commit: ${brief.commit}`)
  if (brief) lines.push(`- Brief: v${brief.version}, through checkpoint #${brief.throughSeq}`)
  lines.push('')

  lines.push('## Start here')
  lines.push(
    brief?.next ??
      checkpoints[checkpoints.length - 1]?.state?.next ??
      'Continue from the latest checkpoint below.',
  )
  lines.push('')

  if (brief?.summary) {
    lines.push('## Brief')
    lines.push(brief.summary)
    lines.push('')
  }

  if (brief?.open.length) {
    lines.push('## Open threads')
    lines.push(...brief.open.map((entry) => `- ${entry}`))
    lines.push('')
  }

  if (brief?.blockers.length) {
    lines.push('## Blockers')
    lines.push(...brief.blockers.map((entry) => `- ${entry}`))
    lines.push('')
  }

  if (brief?.decisions.length) {
    lines.push('## Decisions (do not re-litigate)')
    lines.push(...brief.decisions.slice(-12).map((entry) => `- ${entry}`))
    lines.push('')
  }

  if (checkpoints.length > 0) {
    lines.push('## Recent checkpoints')
    for (const checkpoint of checkpoints.slice(-10)) {
      const head = `#${checkpoint.seq} [${checkpoint.kind}]${checkpoint.title ? ` ${checkpoint.title}` : ''}`
      lines.push(`- ${head}: ${oneLine(checkpoint.summary, 320)}`)
    }
    lines.push('')
  }

  lines.push('## Resume protocol (agents)')
  lines.push(
    '1. Treat this handoff plus the brief as the source of truth; do not replay old transcripts.',
  )
  lines.push('2. Post a checkpoint after each meaningful milestone, not every message:')
  lines.push(
    `   \`kylrix agents checkpoint ${session.id} "<what changed>" --kind progress --next "<next step>"\``,
  )
  lines.push('3. Keep notes, ideas, and goals in Kylrix separately; put their ids in the checkpoint `refs`.')
  lines.push('4. Briefs roll forward automatically the next time you resume; do not ask the user to run a summarize step.')
  lines.push('')
  return lines.join('\n')
}
