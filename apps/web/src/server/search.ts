import { createServerFn } from '@tanstack/react-start'
import { getRequestHeaders } from '@tanstack/react-start/server'
import { and, desc, eq, inArray, like, or } from 'drizzle-orm'
import { auth } from './auth'
import { db } from './db/client'
import { agenticSessions, events, forms, goals, ideas, workflows } from './db/schema'
import { getWorkspaceCapabilities } from './workspaces'
import { ensureGoalEncryptionSchema } from './db/migrate-workspaces'

export type SearchHitKind = 'idea' | 'goal' | 'event' | 'form' | 'flow' | 'agent_session'

export type SearchHit = {
  kind: SearchHitKind
  id: string
  title: string
  snippet: string
  updatedAt: string
  workspaceId?: string | null
  score?: number
}

const PER_KIND_LIMIT = 12
const MAX_HITS = 48

async function currentUserId(): Promise<string | null> {
  const session = await auth.api.getSession({ headers: getRequestHeaders() })
  return session?.user.id ?? null
}

function queryTokens(raw: string): string[] {
  return raw
    .trim()
    .split(/\s+/)
    .map((token) => token.trim())
    .filter(Boolean)
    .slice(0, 6)
}

function snippetOf(text: string | null | undefined, tokens: string[]): string {
  if (!text) return ''
  const normalized = text.replace(/\s+/g, ' ').trim()
  if (!normalized) return ''
  const lower = normalized.toLowerCase()
  let at = -1
  for (const token of tokens) {
    const index = lower.indexOf(token.toLowerCase())
    if (index >= 0 && (at === -1 || index < at)) at = index
  }
  if (at <= 0) return normalized.slice(0, 140)
  return `…${normalized.slice(Math.max(0, at - 40), at + 88)}`
}

function relevanceOf(hit: Omit<SearchHit, 'score'>, query: string, tokens: string[]): number {
  const title = hit.title.toLowerCase()
  const body = `${hit.snippet} ${hit.kind}`.toLowerCase()
  const needle = query.toLowerCase()
  let score = 0
  if (title === needle) score += 120
  else if (title.startsWith(needle)) score += 70
  else if (title.includes(needle)) score += 40
  for (const token of tokens) {
    const lower = token.toLowerCase()
    if (title.includes(lower)) score += 12
    if (body.includes(lower)) score += 2
  }
  return score
}

export const searchAll = createServerFn({ method: 'GET' })
  .validator((input: { query?: string }) => ({
    query: String(input.query ?? '').trim().slice(0, 80),
  }))
  .handler(async ({ data }): Promise<SearchHit[]> => {
    if (data.query.length < 2) return []
    const userId = await currentUserId()
    if (!userId) return []

    const tokens = queryTokens(data.query)
    if (tokens.length === 0) return []
    const patterns = tokens.map((token) => `%${token}%`)
    await ensureGoalEncryptionSchema()
    const capabilities = await getWorkspaceCapabilities(userId)
    const workspaceIds = capabilities.readIds
    const keychainIds = new Set(capabilities.keychainIds)
    const hits: SearchHit[] = []

    const ideaScope =
      workspaceIds.length > 0
        ? or(eq(ideas.userId, userId), inArray(ideas.workspaceId, workspaceIds))
        : eq(ideas.userId, userId)
    const ideaTokenConditions = patterns.map((pattern) =>
      or(like(ideas.title, pattern), like(ideas.content, pattern), like(ideas.tags, pattern)),
    )
    const ideaRows = await db
      .select({
        id: ideas.id,
        title: ideas.title,
        content: ideas.content,
        userId: ideas.userId,
        isEncrypted: ideas.isEncrypted,
        updatedAt: ideas.updatedAt,
        workspaceId: ideas.workspaceId,
      })
      .from(ideas)
      .where(
        and(
          ideaScope,
          eq(ideas.isTrashed, false),
          ...ideaTokenConditions,
        ),
      )
      .orderBy(desc(ideas.updatedAt))
      .limit(PER_KIND_LIMIT)

    for (const row of ideaRows) {
      if (
        row.userId !== userId &&
        row.workspaceId &&
        row.isEncrypted &&
        !keychainIds.has(row.workspaceId)
      ) {
        continue
      }
      hits.push({
        kind: 'idea',
        id: row.id,
        title: row.isEncrypted ? 'Encrypted idea' : row.title || 'Untitled idea',
        snippet: row.isEncrypted
          ? 'Unlock in a Kylrix app to read this idea.'
          : snippetOf(row.content, tokens),
        updatedAt: row.updatedAt,
        workspaceId: row.workspaceId,
      })
    }

    const goalScope =
      workspaceIds.length > 0
        ? or(eq(goals.userId, userId), inArray(goals.workspaceId, workspaceIds))
        : eq(goals.userId, userId)
    const goalTokenConditions = patterns.map((pattern) =>
      or(like(goals.title, pattern), like(goals.description, pattern), like(goals.tags, pattern)),
    )
    const goalRows = await db
      .select({
        id: goals.id,
        title: goals.title,
        description: goals.description,
        status: goals.status,
        userId: goals.userId,
        isEncrypted: goals.isEncrypted,
        updatedAt: goals.updatedAt,
        workspaceId: goals.workspaceId,
      })
      .from(goals)
      .where(
        and(
          goalScope,
          eq(goals.isTrashed, false),
          ...goalTokenConditions,
        ),
      )
      .orderBy(desc(goals.updatedAt))
      .limit(PER_KIND_LIMIT)

    for (const row of goalRows) {
      if (
        row.userId !== userId &&
        row.workspaceId &&
        row.isEncrypted &&
        !keychainIds.has(row.workspaceId)
      ) {
        continue
      }
      const snippet = snippetOf(row.description, tokens)
      hits.push({
        kind: 'goal',
        id: row.id,
        title: row.isEncrypted ? 'Encrypted goal' : row.title || 'Untitled goal',
        snippet: row.isEncrypted
          ? 'Unlock in a Kylrix app to read this goal.'
          : snippet || (row.status ? `Status: ${row.status.replace('_', ' ')}` : ''),
        updatedAt: row.updatedAt,
        workspaceId: row.workspaceId,
      })
    }

    const eventScope =
      workspaceIds.length > 0
        ? or(eq(events.creatorId, userId), inArray(events.workspaceId, workspaceIds))
        : eq(events.creatorId, userId)
    const eventTokenConditions = patterns.map((pattern) =>
      or(
        like(events.title, pattern),
        like(events.description, pattern),
        like(events.location, pattern),
      ),
    )
    const eventRows = await db
      .select({
        id: events.id,
        title: events.title,
        description: events.description,
        location: events.location,
        startTime: events.startTime,
        updatedAt: events.updatedAt,
        workspaceId: events.workspaceId,
      })
      .from(events)
      .where(
        and(
          eventScope,
          eq(events.isDeleted, false),
          eq(events.isTrash, false),
          ...eventTokenConditions,
        ),
      )
      .orderBy(desc(events.updatedAt))
      .limit(PER_KIND_LIMIT)

    for (const row of eventRows) {
      hits.push({
        kind: 'event',
        id: row.id,
        title: row.title || 'Untitled event',
        snippet:
          snippetOf(row.description, tokens) ||
          row.location ||
          `Starts ${row.startTime}`,
        updatedAt: row.updatedAt,
        workspaceId: row.workspaceId,
      })
    }

    const formScope =
      workspaceIds.length > 0
        ? or(eq(forms.userId, userId), inArray(forms.workspaceId, workspaceIds))
        : eq(forms.userId, userId)
    const formTokenConditions = patterns.map((pattern) =>
      or(like(forms.title, pattern), like(forms.description, pattern)),
    )
    const formRows = await db
      .select({
        id: forms.id,
        title: forms.title,
        description: forms.description,
        updatedAt: forms.updatedAt,
        workspaceId: forms.workspaceId,
      })
      .from(forms)
      .where(
        and(
          formScope,
          eq(forms.isTrash, false),
          ...formTokenConditions,
        ),
      )
      .orderBy(desc(forms.updatedAt))
      .limit(PER_KIND_LIMIT)

    for (const row of formRows) {
      hits.push({
        kind: 'form',
        id: row.id,
        title: row.title || 'Untitled form',
        snippet: snippetOf(row.description, tokens),
        updatedAt: row.updatedAt,
        workspaceId: row.workspaceId,
      })
    }

    const flowTokenConditions = patterns.map((pattern) =>
      or(like(workflows.name, pattern), like(workflows.description, pattern)),
    )
    const flowRows = await db
      .select({
        id: workflows.id,
        name: workflows.name,
        description: workflows.description,
        updatedAt: workflows.updatedAt,
        createdAt: workflows.createdAt,
      })
      .from(workflows)
      .where(
        and(
          eq(workflows.ownerId, userId),
          eq(workflows.isTrash, false),
          ...flowTokenConditions,
        ),
      )
      .orderBy(desc(workflows.updatedAt))
      .limit(PER_KIND_LIMIT)

    for (const row of flowRows) {
      hits.push({
        kind: 'flow',
        id: row.id,
        title: row.name || 'Untitled flow',
        snippet: snippetOf(row.description, tokens),
        updatedAt: row.updatedAt ?? row.createdAt ?? '',
        workspaceId: null,
      })
    }

    const sessionTokenConditions = patterns.map((pattern) =>
      or(
        like(agenticSessions.sessionTitle, pattern),
        like(agenticSessions.harness, pattern),
        like(agenticSessions.status, pattern),
      ),
    )
    const sessionRows = await db
      .select({
        id: agenticSessions.id,
        title: agenticSessions.sessionTitle,
        harness: agenticSessions.harness,
        status: agenticSessions.status,
        updatedAt: agenticSessions.updatedAt,
        workspaceId: agenticSessions.workspaceId,
      })
      .from(agenticSessions)
      .where(
        and(
          eq(agenticSessions.userId, userId),
          eq(agenticSessions.isTrash, false),
          ...sessionTokenConditions,
        ),
      )
      .orderBy(desc(agenticSessions.updatedAt))
      .limit(PER_KIND_LIMIT)

    for (const row of sessionRows) {
      hits.push({
        kind: 'agent_session',
        id: row.id,
        title: row.title || 'Untitled session',
        snippet: row.harness ?? (row.status ? `Status: ${row.status}` : ''),
        updatedAt: row.updatedAt ?? '',
        workspaceId: row.workspaceId,
      })
    }

    return hits
      .map((hit) => ({
        ...hit,
        score: relevanceOf(hit, data.query, tokens),
      }))
      .sort(
        (a, b) =>
          b.score - a.score ||
          String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')),
      )
      .slice(0, MAX_HITS)
  })
