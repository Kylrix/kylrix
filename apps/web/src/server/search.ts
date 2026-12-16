import { createServerFn } from '@tanstack/react-start'
import { getRequestHeaders } from '@tanstack/react-start/server'
import { and, desc, eq, like, or } from 'drizzle-orm'
import { auth } from './auth'
import { db } from './db/client'
import { events, forms, goals, ideas, workflows } from './db/schema'

export type SearchHit = {
  kind: 'idea' | 'goal' | 'event' | 'form' | 'flow'
  id: string
  title: string
  snippet: string
  updatedAt: string
  workspaceId?: string | null
}

const PER_KIND_LIMIT = 10

async function currentUserId(): Promise<string | null> {
  const session = await auth.api.getSession({ headers: getRequestHeaders() })
  return session?.user.id ?? null
}

function snippetOf(text: string | null, query: string): string {
  if (!text) return ''
  const normalized = text.replace(/\s+/g, ' ').trim()
  if (!normalized) return ''
  const at = normalized.toLowerCase().indexOf(query.toLowerCase())
  if (at <= 0) return normalized.slice(0, 120)
  return `…${normalized.slice(Math.max(0, at - 40), at + 80)}`
}

export const searchAll = createServerFn({ method: 'GET' })
  .validator((input: { query?: string }) => ({
    query: String(input.query ?? '').trim().slice(0, 80),
  }))
  .handler(async ({ data }): Promise<SearchHit[]> => {
    if (data.query.length < 2) return []
    const userId = await currentUserId()
    if (!userId) return []

    const pattern = `%${data.query}%`
    const hits: SearchHit[] = []

    const ideaRows = await db
      .select({
        id: ideas.id,
        title: ideas.title,
        content: ideas.content,
        isEncrypted: ideas.isEncrypted,
        updatedAt: ideas.updatedAt,
        workspaceId: ideas.workspaceId,
      })
      .from(ideas)
      .where(
        and(
          eq(ideas.userId, userId),
          eq(ideas.isTrashed, false),
          or(like(ideas.title, pattern), like(ideas.content, pattern)),
        ),
      )
      .orderBy(desc(ideas.updatedAt))
      .limit(PER_KIND_LIMIT)

    for (const row of ideaRows) {
      hits.push({
        kind: 'idea',
        id: row.id,
        title: row.isEncrypted ? 'Encrypted idea' : row.title || 'Untitled idea',
        snippet: row.isEncrypted ? 'Unlock in a Kylrix app to read this idea.' : snippetOf(row.content, data.query),
        updatedAt: row.updatedAt,
        workspaceId: row.workspaceId,
      })
    }

    const goalRows = await db
      .select({
        id: goals.id,
        title: goals.title,
        description: goals.description,
        status: goals.status,
        updatedAt: goals.updatedAt,
        workspaceId: goals.workspaceId,
      })
      .from(goals)
      .where(
        and(
          eq(goals.userId, userId),
          eq(goals.isTrashed, false),
          or(like(goals.title, pattern), like(goals.description, pattern)),
        ),
      )
      .orderBy(desc(goals.updatedAt))
      .limit(PER_KIND_LIMIT)

    for (const row of goalRows) {
      hits.push({
        kind: 'goal',
        id: row.id,
        title: row.title || 'Untitled goal',
        snippet: row.status ? `Status: ${row.status.replace('_', ' ')}` : snippetOf(row.description, data.query),
        updatedAt: row.updatedAt,
        workspaceId: row.workspaceId,
      })
    }

    const eventRows = await db
      .select({
        id: events.id,
        title: events.title,
        description: events.description,
        startTime: events.startTime,
        updatedAt: events.updatedAt,
        workspaceId: events.workspaceId,
      })
      .from(events)
      .where(
        and(
          eq(events.creatorId, userId),
          eq(events.isDeleted, false),
          eq(events.isTrash, false),
          or(like(events.title, pattern), like(events.description, pattern)),
        ),
      )
      .orderBy(desc(events.startTime))
      .limit(PER_KIND_LIMIT)

    for (const row of eventRows) {
      hits.push({
        kind: 'event',
        id: row.id,
        title: row.title || 'Untitled event',
        snippet: snippetOf(row.description, data.query) || `Starts ${row.startTime}`,
        updatedAt: row.updatedAt,
        workspaceId: row.workspaceId,
      })
    }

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
          eq(forms.userId, userId),
          eq(forms.isTrash, false),
          or(like(forms.title, pattern), like(forms.description, pattern)),
        ),
      )
      .orderBy(desc(forms.updatedAt))
      .limit(PER_KIND_LIMIT)

    for (const row of formRows) {
      hits.push({
        kind: 'form',
        id: row.id,
        title: row.title || 'Untitled form',
        snippet: snippetOf(row.description, data.query),
        updatedAt: row.updatedAt,
        workspaceId: row.workspaceId,
      })
    }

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
          or(like(workflows.name, pattern), like(workflows.description, pattern)),
        ),
      )
      .orderBy(desc(workflows.updatedAt))
      .limit(PER_KIND_LIMIT)

    for (const row of flowRows) {
      hits.push({
        kind: 'flow',
        id: row.id,
        title: row.name || 'Untitled flow',
        snippet: snippetOf(row.description, data.query),
        updatedAt: row.updatedAt ?? row.createdAt ?? '',
      })
    }

    return hits.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 40)
  })
