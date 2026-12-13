import { createServerFn } from '@tanstack/react-start'
import { getRequestHeaders } from '@tanstack/react-start/server'
import { and, count, desc, eq, inArray } from 'drizzle-orm'
import { auth } from './auth'
import { db } from './db/client'
import { formResponses, forms, workspaceObjects } from './db/schema'
import { canWriteToWorkspace } from './workspaces'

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

export const createForm = createServerFn({ method: 'POST' })
  .validator(
    (input: {
      title?: string
      description?: string
      fields?: string[]
      workspaceId?: string | null
    }) => ({
      title: String(input.title ?? '').trim().slice(0, 200),
      description: String(input.description ?? '').trim().slice(0, 2_000),
      fields: Array.isArray(input.fields)
        ? input.fields
            .map((label) => String(label).trim().slice(0, 200))
            .filter(Boolean)
            .slice(0, 50)
        : [],
      workspaceId: input.workspaceId ? String(input.workspaceId) : null,
    }),
  )
  .handler(async ({ data }): Promise<Form> => {
    const userId = await currentUserId()
    if (!userId) throw new Error('Sign in to create a form')
    if (!data.title) throw new Error('Give the form a title')
    if (data.fields.length === 0) throw new Error('Add at least one question')

    if (data.workspaceId) {
      if (!(await canWriteToWorkspace(userId, data.workspaceId))) {
        throw new Error('You do not have access to that workspace')
      }
    }

    const now = new Date().toISOString()
    const id = crypto.randomUUID()
    const fields = data.fields.map((label) => ({
      id: crypto.randomUUID(),
      label,
      type: 'text',
      required: false,
    }))

    await db.insert(forms).values({
      id,
      userId,
      title: data.title,
      description: data.description,
      fields: JSON.stringify(fields),
      schemaJson: JSON.stringify({ fields }),
      isPublic: false,
      isPublished: false,
      isClosed: false,
      isWorkspace: Boolean(data.workspaceId),
      workspaceId: data.workspaceId,
      status: 'draft',
      isTrash: false,
      createdAt: now,
      updatedAt: now,
    })

    if (data.workspaceId) {
      await db.insert(workspaceObjects).values({
        id: crypto.randomUUID(),
        workspaceId: data.workspaceId,
        entityKind: 'form',
        entityId: id,
        userId,
        createdAt: now,
      })
    }

    return {
      id,
      title: data.title,
      description: data.description,
      isPublished: false,
      isClosed: false,
      status: 'draft',
      workspaceId: data.workspaceId,
      fieldCount: fields.length,
      responseCount: 0,
      createdAt: now,
      updatedAt: now,
    }
  })

export type FormField = {
  id: string
  label: string
  type: string
  required: boolean
  options: string[]
}

export type FormDetail = Form & {
  fields: FormField[]
}

export type FormResponse = {
  id: string
  createdAt: string
  answers: Record<string, string>
}

function parseFields(fields: string | null, schemaJson: string | null): FormField[] {
  for (const raw of [fields, schemaJson]) {
    if (!raw) continue
    try {
      const parsed: unknown = JSON.parse(raw)
      const list = Array.isArray(parsed)
        ? parsed
        : parsed && typeof parsed === 'object' && 'fields' in parsed
          ? parsed.fields
          : null
      if (!Array.isArray(list)) continue
      return list
        .filter((entry): entry is Record<string, unknown> => Boolean(entry) && typeof entry === 'object')
        .map((entry) => ({
          id: String(entry.id ?? ''),
          label: String(entry.label ?? 'Question'),
          type: String(entry.type ?? 'text'),
          required: Boolean(entry.required),
          options: Array.isArray(entry.options)
            ? entry.options.filter((option): option is string => typeof option === 'string')
            : [],
        }))
    } catch {
      continue
    }
  }
  return []
}

export const getFormDetail = createServerFn({ method: 'GET' })
  .validator((input: { id: string }) => ({ id: String(input.id) }))
  .handler(async ({ data }): Promise<FormDetail | null> => {
    const userId = await currentUserId()
    if (!userId) return null

    const rows = await db
      .select()
      .from(forms)
      .where(and(eq(forms.id, data.id), eq(forms.userId, userId), eq(forms.isTrash, false)))
      .limit(1)
    const row = rows.at(0)
    if (!row) return null

    const [{ total }] = await db
      .select({ total: count() })
      .from(formResponses)
      .where(eq(formResponses.formId, row.id))

    return {
      id: row.id,
      title: row.title,
      description: row.description ?? '',
      isPublished: Boolean(row.isPublished),
      isClosed: Boolean(row.isClosed),
      status: row.status,
      workspaceId: row.workspaceId,
      fieldCount: countFields(row.fields, row.schemaJson),
      responseCount: Number(total),
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      fields: parseFields(row.fields, row.schemaJson),
    }
  })

export const listFormResponses = createServerFn({ method: 'GET' })
  .validator((input: { formId: string }) => ({ formId: String(input.formId) }))
  .handler(async ({ data }): Promise<FormResponse[]> => {
    const userId = await currentUserId()
    if (!userId) return []

    const owned = await db
      .select({ id: forms.id })
      .from(forms)
      .where(and(eq(forms.id, data.formId), eq(forms.userId, userId)))
      .limit(1)
    if (owned.length === 0) return []

    const rows = await db
      .select({
        id: formResponses.id,
        dataJson: formResponses.dataJson,
        createdAt: formResponses.createdAt,
      })
      .from(formResponses)
      .where(eq(formResponses.formId, data.formId))
      .orderBy(desc(formResponses.createdAt))
      .limit(200)

    return rows.map((row) => ({
      id: row.id,
      createdAt: row.createdAt,
      answers: parseAnswers(row.dataJson),
    }))
  })

function parseAnswers(raw: string | null): Record<string, string> {
  if (!raw) return {}
  try {
    const parsed: unknown = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {}
    const answers: Record<string, string> = {}
    for (const [key, value] of Object.entries(parsed)) {
      if (typeof value === 'string') answers[key] = value
      else if (typeof value === 'number' || typeof value === 'boolean') answers[key] = String(value)
      else if (Array.isArray(value)) answers[key] = value.map((v) => String(v)).join(', ')
      else if (value && typeof value === 'object') answers[key] = JSON.stringify(value)
    }
    return answers
  } catch {
    return {}
  }
}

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
