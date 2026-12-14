import { createServerFn } from '@tanstack/react-start'
import { and, eq, or } from 'drizzle-orm'
import { db } from './db/client'
import { ideas } from './db/schema'

export type PublicIdea = {
  id: string
  title: string
  content: string
  tags: string[]
  updatedAt: string
}

function parseTags(raw: string | null): string[] {
  if (!raw) return []
  try {
    const value: unknown = JSON.parse(raw)
    return Array.isArray(value) ? value.filter((tag): tag is string => typeof tag === 'string') : []
  } catch {
    return []
  }
}

export async function readPublicIdea(id: string): Promise<PublicIdea | null> {
  const rows = await db
    .select({
      id: ideas.id,
      title: ideas.title,
      content: ideas.content,
      tags: ideas.tags,
      isEncrypted: ideas.isEncrypted,
      updatedAt: ideas.updatedAt,
    })
    .from(ideas)
    .where(
      and(
        eq(ideas.id, id),
        eq(ideas.isTrashed, false),
        or(eq(ideas.isPublished, true), eq(ideas.isPublic, true)),
      ),
    )
    .limit(1)

  const row = rows.at(0)
  if (!row || row.isEncrypted) return null

  return {
    id: row.id,
    title: row.title || 'Untitled idea',
    content: row.content,
    tags: parseTags(row.tags),
    updatedAt: row.updatedAt,
  }
}

export const getPublicIdea = createServerFn({ method: 'GET' })
  .validator((input: { id: string }) => ({ id: String(input.id) }))
  .handler(async ({ data }): Promise<PublicIdea | null> => readPublicIdea(data.id))
