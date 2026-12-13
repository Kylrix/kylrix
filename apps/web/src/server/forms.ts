import { createServerFn } from '@tanstack/react-start'
import { getRequestHeaders } from '@tanstack/react-start/server'
import { and, count, desc, eq, inArray } from 'drizzle-orm'
import { auth } from './auth'
import { db } from './db/client'
import { formResponses, forms } from './db/schema'

export type Form = {
  id: string
  title: string
  description: string
  isPublished: boolean
  isClosed: boolean
  status: string | null
  workspaceId: string | null
  fieldCount: number
  responseCount: number
  createdAt: string
  updatedAt: string
}

const LIST_LIMIT = 200

function countFields(fields: string | null, schemaJson: string | null): number {
  for (const raw of [fields, schemaJson]) {
    if (!raw) continue
    try {
      const parsed: unknown = JSON.parse(raw)
      if (Array.isArray(parsed)) return parsed.length
      if (parsed && typeof parsed === 'object' && 'fields' in parsed) {
        const inner: unknown = parsed.fields
        if (Array.isArray(inner)) return inner.length
      }
    } catch {
      continue
    }
  }
  return 0
}

async function currentUserId(): Promise<string | null> {
  const session = await auth.api.getSession({ headers: getRequestHeaders() })
  return session?.user.id ?? null
}

export const listForms = createServerFn({ method: 'GET' }).handler(async (): Promise<Form[]> => {
  const userId = await currentUserId()
  if (!userId) return []

  const rows = await db
    .select({
      id: forms.id,
      title: forms.title,
      description: forms.description,
      fields: forms.fields,
      schemaJson: forms.schemaJson,
      isPublished: forms.isPublished,
      isClosed: forms.isClosed,
      status: forms.status,
      workspaceId: forms.workspaceId,
      createdAt: forms.createdAt,
      updatedAt: forms.updatedAt,
    })
    .from(forms)
    .where(and(eq(forms.userId, userId), eq(forms.isTrash, false)))
    .orderBy(desc(forms.updatedAt))
    .limit(LIST_LIMIT)

  const ids = rows.map((row) => row.id)
  const counts = new Map<string, number>()
  if (ids.length > 0) {
    const grouped = await db
      .select({ formId: formResponses.formId, total: count() })
      .from(formResponses)
      .where(inArray(formResponses.formId, ids))
      .groupBy(formResponses.formId)
    for (const entry of grouped) counts.set(entry.formId, Number(entry.total))
  }

  return rows.map((row) => ({
    id: row.id,
    title: row.title,
    description: row.description ?? '',
    isPublished: Boolean(row.isPublished),
    isClosed: Boolean(row.isClosed),
    status: row.status,
    workspaceId: row.workspaceId,
    fieldCount: countFields(row.fields, row.schemaJson),
    responseCount: counts.get(row.id) ?? 0,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }))
})

export const deleteForm = createServerFn({ method: 'POST' })
  .validator((input: { id: string }) => ({ id: String(input.id) }))
  .handler(async ({ data }) => {
    const userId = await currentUserId()
    if (!userId) throw new Error('Sign in to delete a form')

    await db
      .update(forms)
      .set({ isTrash: true, updatedAt: new Date().toISOString() })
      .where(and(eq(forms.id, data.id), eq(forms.userId, userId)))

    return { id: data.id }
  })
