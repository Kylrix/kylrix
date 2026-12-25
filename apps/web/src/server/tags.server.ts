import { createServerFn } from '@tanstack/react-start'
import { getRequestHeaders } from '@tanstack/react-start/server'
import { and, eq } from 'drizzle-orm'
import { auth } from './auth'
import { db } from './db/client'
import { goals, ideas } from './db/schema'

export type TagSummary = {
  tag: string
  ideas: number
  goals: number
  total: number
}

const LIST_LIMIT = 2000

async function currentUserId(): Promise<string | null> {
  const session = await auth.api.getSession({ headers: getRequestHeaders() })
  return session?.user.id ?? null
}

function parseTags(raw: string | null): string[] {
  if (!raw) return []
  try {
    const parsed: unknown = JSON.parse(raw)
    if (Array.isArray(parsed)) {
      return parsed
        .filter((value): value is string => typeof value === 'string')
        .map((value) => value.trim())
        .filter(Boolean)
    }
  } catch {
    // fall through to comma parsing
  }
  return raw
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean)
}

export const __serverFn_listTags_handler = async (): Promise<TagSummary[]> => {
    const userId = await currentUserId()
    if (!userId) return []

    const [ideaRows, goalRows] = await Promise.all([
      db
        .select({ tags: ideas.tags })
        .from(ideas)
        .where(and(eq(ideas.userId, userId), eq(ideas.isTrashed, false)))
        .limit(LIST_LIMIT),
      db
        .select({ tags: goals.tags })
        .from(goals)
        .where(and(eq(goals.userId, userId), eq(goals.isTrashed, false)))
        .limit(LIST_LIMIT),
    ])

    const counts = new Map<string, TagSummary>()
    const bump = (tag: string, kind: 'ideas' | 'goals') => {
      const key = tag.toLowerCase()
      const existing = counts.get(key) ?? { tag, ideas: 0, goals: 0, total: 0 }
      existing[kind] += 1
      existing.total += 1
      counts.set(key, existing)
    }

    for (const row of ideaRows) for (const tag of parseTags(row.tags)) bump(tag, 'ideas')
    for (const row of goalRows) for (const tag of parseTags(row.tags)) bump(tag, 'goals')

    return [...counts.values()].sort(
      (a, b) => b.total - a.total || a.tag.localeCompare(b.tag),
    )
  }
export const listTags = createServerFn({ method: 'GET' }).handler(__serverFn_listTags_handler)
