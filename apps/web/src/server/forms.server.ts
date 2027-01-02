import { createHmac } from 'node:crypto'
import { ulid } from '@kylrix/protocol'
import { createServerFn } from '@tanstack/react-start'
import { getRequestHeaders } from '@tanstack/react-start/server'
import { and, count, desc, eq, inArray, isNull, or, sql } from 'drizzle-orm'
import type { SQL } from 'drizzle-orm'
import { auth } from './auth'
import { db } from './db/client'
import { decryptAtRestValue } from './at-rest'
import { formResponses, forms, workspaceObjects } from './db/schema'
import { ensureFormResponseMetaSchema } from './db/migrate-form-response-meta'
import {
  canAccessPersonalWorkspaceEntity,
  canWriteToWorkspace,
  getPersonalWorkspaceGrants,
  myWorkspaceIds,
} from './workspaces.server'
import { emitFlowEvent } from './flow-runtime'
import { syncPublishedObjectToFeed } from './feed.server'
import { broadcastRealtimeEvent } from './realtime'
import { userHasResourceAccess } from './access.server'
import { conflictResult, isStaleExpected, parseExpectedUpdatedAt } from './sync-guard'
import type { SyncMutationResult } from './sync-guard'
import { isFormEffectivelyClosed, normalizeFormClosesAt } from '../lib/form-closure'

export type Form = {
  id: string
  userId?: string
  title: string
  description: string
  isPublic: boolean
  isGuest: boolean
  isPublished: boolean
  isClosed: boolean
  isPoll: boolean
  pollPublicVotes: boolean
  pollPublicIdentity: boolean
  allowResponseEdit: boolean
  allowMultipleSubmissions: boolean
  closesAt: string | null
  status: string | null
  workspaceId: string | null
  fieldCount: number
  responseCount: number
  createdAt: string
  updatedAt: string
}

const LIST_LIMIT = 200
const POLL_FIELD_TYPES = new Set(['radio', 'select'])
const SUBMIT_WINDOW_MS = 10 * 60_000
const SUBMIT_MAX = 20
const submitAttempts = new Map<string, { count: number; resetAt: number }>()

function normalizeAllowResponseEdit(value: unknown): boolean {
  return !(value === false || value === 0 || value === '0')
}

function normalizeAllowMultipleSubmissions(value: unknown): boolean {
  return value === true || value === 1 || value === '1'
}

function formResponseFlags(row: {
  allowResponseEdit?: unknown
  allowMultipleSubmissions?: unknown
}): { allowResponseEdit: boolean; allowMultipleSubmissions: boolean } {
  return {
    allowResponseEdit: normalizeAllowResponseEdit(row.allowResponseEdit),
    allowMultipleSubmissions: normalizeAllowMultipleSubmissions(row.allowMultipleSubmissions),
  }
}

function submitClientIp(headers: Headers): string {
  const direct =
    headers.get('cf-connecting-ip') || headers.get('x-real-ip') || headers.get('true-client-ip')
  if (direct?.trim()) return direct.trim().slice(0, 64)
  const forwarded = headers.get('x-forwarded-for')
  if (forwarded) {
    const last = forwarded
      .split(',')
      .map((part) => part.trim())
      .filter(Boolean)
      .pop()
    if (last) return last.slice(0, 64)
  }
  return 'unknown'
}

function formGuardHash(scope: string, value: string): string {
  const secret =
    process.env.BETTER_AUTH_SECRET || 'kylrix-form-guard-fallback-secret'
  return createHmac('sha256', secret).update(`${scope}:${value}`).digest('hex')
}

function formResponseGuardKeys(input: {
  formId: string
  visitorId: string
  headers: Headers
}): { deviceKey: string | null; clientKey: string | null } {
  const visitorId = input.visitorId.trim()
  const deviceKey =
    visitorId.length >= 8
      ? formGuardHash('device', `${input.formId}:${visitorId}`)
      : null
  const ip = submitClientIp(input.headers)
  const userAgent = (input.headers.get('user-agent') ?? '').trim().slice(0, 256)
  const acceptLanguage = (input.headers.get('accept-language') ?? '').trim().slice(0, 120)
  const clientKey =
    ip !== 'unknown' && (userAgent || acceptLanguage)
      ? formGuardHash('client', `${input.formId}:${ip}:${userAgent}:${acceptLanguage}`)
      : null
  return { deviceKey, clientKey }
}

function responseIdentityConditions(
  userId: string | null,
  deviceKey: string | null,
  clientKey: string | null,
): SQL[] {
  const conditions: SQL[] = []
  if (userId) conditions.push(eq(formResponses.respondentId, userId))
  if (deviceKey) conditions.push(eq(formResponses.deviceKey, deviceKey))
  if (clientKey) conditions.push(eq(formResponses.clientKey, clientKey))
  return conditions
}

function throttleFormSubmit(formId: string, ip: string): void {
  const now = Date.now()
  if (submitAttempts.size > 5000) submitAttempts.clear()
  const key = `${formId}:${ip}`
  const entry = submitAttempts.get(key)
  if (!entry || entry.resetAt <= now) {
    submitAttempts.set(key, { count: 1, resetAt: now + SUBMIT_WINDOW_MS })
    return
  }
  if (entry.count >= SUBMIT_MAX) {
    throw new Error('Too many responses submitted. Please wait a few minutes and try again.')
  }
  entry.count += 1
}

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

async function canEditForm(userId: string, formId: string): Promise<boolean> {
  const rows = await db
    .select({ userId: forms.userId, workspaceId: forms.workspaceId })
    .from(forms)
    .where(eq(forms.id, formId))
    .limit(1)
  const form = rows.at(0)
  if (!form) return false
  if (form.workspaceId) return canWriteToWorkspace(userId, form.workspaceId)
  if (await canAccessPersonalWorkspaceEntity(userId, form.userId, 'write')) return true
  return userHasResourceAccess(userId, 'form', formId, 'write')
}

async function formReadScope(userId: string) {
  const [wsIds, personal] = await Promise.all([
    myWorkspaceIds(userId),
    getPersonalWorkspaceGrants(userId),
  ])
  const personalOwners = personal.readOwnerIds.filter((id) => id !== userId)
  const parts = [eq(forms.userId, userId)]
  if (wsIds.length > 0) parts.push(inArray(forms.workspaceId, wsIds))
  if (personalOwners.length > 0) {
    parts.push(and(isNull(forms.workspaceId), inArray(forms.userId, personalOwners))!)
  }
  return parts.length > 1 ? or(...parts) : parts[0]
}

async function formRowReadable(
  userId: string,
  row: { userId: string; workspaceId: string | null },
): Promise<boolean> {
  if (row.workspaceId) {
    return (await myWorkspaceIds(userId)).includes(row.workspaceId)
  }
  if (row.userId === userId) return true
  return (await getPersonalWorkspaceGrants(userId)).readOwnerIds.includes(row.userId)
}

export const __serverFn_listForms_handler = async (): Promise<Form[]> => {
  const userId = await currentUserId()
  if (!userId) return []
  await ensureFormResponseMetaSchema()

  const scope = await formReadScope(userId)

  const rows = await db
    .select({
      id: forms.id,
      userId: forms.userId,
      title: forms.title,
      description: forms.description,
      fields: forms.fields,
      schemaJson: forms.schemaJson,
      isPublic: forms.isPublic,
      isGuest: forms.isGuest,
      isPublished: forms.isPublished,
      isClosed: forms.isClosed,
      isPoll: forms.isPoll,
      pollPublicVotes: forms.pollPublicVotes,
      pollPublicIdentity: forms.pollPublicIdentity,
      allowResponseEdit: forms.allowResponseEdit,
      allowMultipleSubmissions: forms.allowMultipleSubmissions,
      closesAt: forms.closesAt,
      status: forms.status,
      workspaceId: forms.workspaceId,
      createdAt: forms.createdAt,
      updatedAt: forms.updatedAt,
    })
    .from(forms)
    .where(and(scope, eq(forms.isTrash, false)))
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

  const [wsIds, personal] = await Promise.all([
    myWorkspaceIds(userId),
    getPersonalWorkspaceGrants(userId),
  ])
  const readableRows = rows.filter((row) =>
    row.workspaceId
      ? wsIds.includes(row.workspaceId)
      : row.userId === userId || personal.readOwnerIds.includes(row.userId),
  )
  return readableRows.map((row) => ({
    id: row.id,
    userId: row.userId,
    title: row.title,
    description: row.description ?? '',
    isPublic: Boolean(row.isPublic),
    isGuest: Boolean(row.isGuest),
    isPublished: Boolean(row.isPublished),
    isClosed: Boolean(row.isClosed),
    isPoll: Boolean(row.isPoll),
    pollPublicVotes: Boolean(row.pollPublicVotes),
    pollPublicIdentity: Boolean(row.pollPublicIdentity),
    ...formResponseFlags(row),
    closesAt: normalizeFormClosesAt(row.closesAt),
    status: row.status,
    workspaceId: row.workspaceId,
    fieldCount: countFields(row.fields, row.schemaJson),
    responseCount: counts.get(row.id) ?? 0,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }))
}
export const listForms = createServerFn({ method: 'GET' }).handler(__serverFn_listForms_handler)

export const __serverFn_createForm_validator = (input: {
      id?: string
      title?: string
      description?: string
      fields?: Array<string | { id?: string; label?: string; title?: string; type?: string; required?: boolean; options?: string[] }>
      workspaceId?: string | null
      isPoll?: boolean
      pollPublicVotes?: boolean
      pollPublicIdentity?: boolean
      allowResponseEdit?: boolean | null
      allowMultipleSubmissions?: boolean | null
      closesAt?: string | null
      isPublic?: boolean
      isClosed?: boolean
    }) => ({
      id: input.id ? String(input.id).slice(0, 64) : undefined,
      title: String(input.title ?? '').trim().slice(0, 200),
      description: String(input.description ?? '').trim().slice(0, 2_000),
      fields: Array.isArray(input.fields)
        ? input.fields
            .map((field) => {
              if (typeof field === 'string') {
                const label = field.trim().slice(0, 200)
                return label ? { id: undefined, label, type: 'text', required: false, options: [] as string[] } : null
              }
              if (typeof field !== 'object') return null
              const label = String(field.label ?? field.title ?? '').trim().slice(0, 200)
              if (!label) return null
              const options = Array.isArray(field.options)
                ? field.options.map((option) => String(option).trim().slice(0, 200)).filter(Boolean).slice(0, 20)
                : []
              return {
                id: field.id ? String(field.id).trim().slice(0, 64) || undefined : undefined,
                label,
                type: String(field.type ?? 'text').slice(0, 40) || 'text',
                required: Boolean(field.required),
                options,
              }
            })
            .filter((field): field is { id: string | undefined; label: string; type: string; required: boolean; options: string[] } => Boolean(field))
            .slice(0, 50)
        : [],
      workspaceId: input.workspaceId ? String(input.workspaceId) : null,
      isPoll: Boolean(input.isPoll),
      pollPublicVotes: Boolean(input.isPoll) && Boolean(input.pollPublicVotes),
      pollPublicIdentity: Boolean(input.isPoll) && Boolean(input.pollPublicIdentity),
      allowResponseEdit:
        input.allowResponseEdit === undefined
          ? undefined
          : normalizeAllowResponseEdit(input.allowResponseEdit),
      allowMultipleSubmissions:
        input.allowMultipleSubmissions === undefined
          ? undefined
          : normalizeAllowMultipleSubmissions(input.allowMultipleSubmissions),
      closesAt:
        input.closesAt === undefined ? undefined : normalizeFormClosesAt(input.closesAt),
      isPublic: input.isPublic === undefined ? undefined : Boolean(input.isPublic),
      isClosed: input.isClosed === undefined ? undefined : Boolean(input.isClosed),
    })
export const __serverFn_createForm_handler = async ({ data }: { data: ReturnType<typeof __serverFn_createForm_validator> }): Promise<Form | SyncMutationResult> => {
    const userId = await currentUserId()
    if (!userId) throw new Error('Sign in to create a form')
    await ensureFormResponseMetaSchema()
    if (!data.title) throw new Error('Give the form a title')
    if (data.fields.length === 0) throw new Error('Add at least one question')

    if (data.workspaceId) {
      if (!(await canWriteToWorkspace(userId, data.workspaceId))) {
        throw new Error('You do not have access to that workspace')
      }
    }

    const now = new Date().toISOString()
    const existingRows = data.id
      ? await db
          .select({
            userId: forms.userId,
            workspaceId: forms.workspaceId,
            isPublic: forms.isPublic,
            isGuest: forms.isGuest,
            isPublished: forms.isPublished,
            isClosed: forms.isClosed,
            status: forms.status,
            createdAt: forms.createdAt,
            updatedAt: forms.updatedAt,
            isTrash: forms.isTrash,
            deletedAt: forms.deletedAt,
            fields: forms.fields,
            schemaJson: forms.schemaJson,
            isPoll: forms.isPoll,
            pollPublicVotes: forms.pollPublicVotes,
            pollPublicIdentity: forms.pollPublicIdentity,
            allowResponseEdit: forms.allowResponseEdit,
            allowMultipleSubmissions: forms.allowMultipleSubmissions,
            closesAt: forms.closesAt,
          })
          .from(forms)
          .where(eq(forms.id, data.id))
          .limit(1)
      : []
    const existing = existingRows.at(0)
    if (existing && existing.userId !== userId) {
      if (!(await userHasResourceAccess(userId, 'form', data.id!, 'write'))) {
        throw new Error('Form not found')
      }
    }
    if (
      existing?.workspaceId &&
      !(await canWriteToWorkspace(userId, existing.workspaceId))
    ) {
      throw new Error('You do not have access to this form')
    }
    if (existing && (existing.isTrash || existing.deletedAt)) {
      return conflictResult(
        data.id!,
        'trashed',
        existing.updatedAt,
      )
    }

    const id = data.id ?? ulid()
    const allowResponseEdit =
      data.allowResponseEdit ??
      (existing ? normalizeAllowResponseEdit(existing.allowResponseEdit) : true)
    const allowMultipleSubmissions =
      data.allowMultipleSubmissions ??
      (existing ? normalizeAllowMultipleSubmissions(existing.allowMultipleSubmissions) : false)
    const closesAt =
      data.closesAt !== undefined
        ? data.closesAt
        : normalizeFormClosesAt(existing?.closesAt)
    const fields = data.fields.map((field) => ({
      id: field.id ?? ulid(),
      label: field.label,
      type: data.isPoll && !POLL_FIELD_TYPES.has(field.type) ? 'radio' : field.type,
      required: field.required,
      ...(field.options.length > 0 ? { options: field.options } : {}),
    }))
    const pollFieldsJson = JSON.stringify(fields)
    const isPublic = data.isPublic ?? Boolean(existing?.isPublic)
    const isClosed = data.isClosed ?? Boolean(existing?.isClosed)
    const closureStatus = isFormEffectivelyClosed(isClosed, closesAt)
      ? 'closed'
      : isPublic
        ? 'published'
        : 'draft'

    if (existing) {
      await db
        .update(forms)
        .set({
          title: data.title,
          description: data.description,
          fields: pollFieldsJson,
          schemaJson: JSON.stringify({ fields }),
          isWorkspace: Boolean(data.workspaceId),
          workspaceId: data.workspaceId,
          isPublic,
          isGuest: isPublic,
          isClosed,
          isPoll: data.isPoll,
          pollPublicVotes: data.pollPublicVotes,
          pollPublicIdentity: data.pollPublicIdentity,
          allowResponseEdit,
          allowMultipleSubmissions,
          closesAt,
          status: closureStatus,
          updatedAt: now,
        })
        .where(eq(forms.id, id))
    } else {
      await db.insert(forms).values({
        id,
        userId,
        title: data.title,
        description: data.description,
        fields: pollFieldsJson,
        schemaJson: JSON.stringify({ fields }),
        isPublic,
        isGuest: isPublic,
        isPublished: false,
        isClosed,
        isPoll: data.isPoll,
        pollPublicVotes: data.pollPublicVotes,
        pollPublicIdentity: data.pollPublicIdentity,
        allowResponseEdit,
        allowMultipleSubmissions,
        closesAt,
        isWorkspace: Boolean(data.workspaceId),
        workspaceId: data.workspaceId,
        status: closureStatus,
        isTrash: false,
        createdAt: now,
        updatedAt: now,
      })
    }

    if (data.workspaceId) {
      const joins = await db
        .select({ id: workspaceObjects.id })
        .from(workspaceObjects)
        .where(
          and(
            eq(workspaceObjects.workspaceId, data.workspaceId),
            eq(workspaceObjects.entityKind, 'form'),
            eq(workspaceObjects.entityId, id),
          ),
        )
        .limit(1)
      if (!joins.at(0)) {
        await db.insert(workspaceObjects).values({
          id: ulid(),
          workspaceId: data.workspaceId,
          entityKind: 'form',
          entityId: id,
          userId,
          createdAt: now,
        })
      }
    }

    const responseCount = existing
      ? Number(
          (
            await db
              .select({ total: count() })
              .from(formResponses)
              .where(eq(formResponses.formId, id))
          ).at(0)?.total ?? 0,
        )
      : 0
    const form: Form = {
      id,
      title: data.title,
      description: data.description,
      isPublic,
      isGuest: isPublic,
      isPublished: Boolean(existing?.isPublished),
      isClosed,
      isPoll: data.isPoll,
      pollPublicVotes: data.pollPublicVotes,
      pollPublicIdentity: data.pollPublicIdentity,
      allowResponseEdit,
      allowMultipleSubmissions,
      closesAt,
      status: closureStatus,
      workspaceId: data.workspaceId,
      fieldCount: fields.length,
      responseCount,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    }
    emitFlowEvent('web', userId, 'form', existing ? 'updated' : 'created', id, form, data.workspaceId)
    await broadcastRealtimeEvent({
      userId,
      kind: 'form',
      rowId: id,
      action: existing ? 'update' : 'create',
      workspaceId: data.workspaceId,
      tableId: 'forms',
      payload: {
        id: form.id,
        title: form.title,
        description: form.description,
        isPublic: form.isPublic,
        isGuest: form.isGuest,
        isPublished: form.isPublished,
        isClosed: form.isClosed,
        isPoll: form.isPoll,
        pollPublicVotes: form.pollPublicVotes,
        pollPublicIdentity: form.pollPublicIdentity,
        allowResponseEdit: form.allowResponseEdit,
        allowMultipleSubmissions: form.allowMultipleSubmissions,
        closesAt: form.closesAt,
        status: form.status,
        workspaceId: form.workspaceId,
        fieldCount: form.fieldCount,
        responseCount: form.responseCount,
        createdAt: form.createdAt,
        updatedAt: form.updatedAt,
      },
    })
    return form
  }
export const createForm = createServerFn({ method: 'POST' }).validator(__serverFn_createForm_validator).handler(__serverFn_createForm_handler)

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

export function parseFields(fields: string | null, schemaJson: string | null): FormField[] {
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

export const __serverFn_getFormDetail_validator = (input: { id: string }) => ({ id: String(input.id) })
export const __serverFn_getFormDetail_handler = async ({ data }: { data: ReturnType<typeof __serverFn_getFormDetail_validator> }): Promise<FormDetail | null> => {
    const userId = await currentUserId()
    if (!userId) return null
    await ensureFormResponseMetaSchema()

    const scope = await formReadScope(userId)

    const rows = await db
      .select()
      .from(forms)
      .where(and(eq(forms.id, data.id), scope, eq(forms.isTrash, false)))
      .limit(1)
    let row = rows.at(0)
    if (row) {
      if (!(await formRowReadable(userId, row))) return null
    } else {
      if (!(await userHasResourceAccess(userId, 'form', data.id))) return null
      const sharedRows = await db
        .select()
        .from(forms)
        .where(and(eq(forms.id, data.id), eq(forms.isTrash, false)))
        .limit(1)
      row = sharedRows.at(0)
      if (!row) return null
    }

    const [{ total }] = await db
      .select({ total: count() })
      .from(formResponses)
      .where(eq(formResponses.formId, row.id))

    return {
      id: row.id,
      title: row.title,
      description: row.description ?? '',
      isPublic: Boolean(row.isPublic),
      isGuest: Boolean(row.isGuest),
      isPublished: Boolean(row.isPublished),
      isClosed: Boolean(row.isClosed),
      isPoll: Boolean(row.isPoll),
      pollPublicVotes: Boolean(row.pollPublicVotes),
      pollPublicIdentity: Boolean(row.pollPublicIdentity),
      ...formResponseFlags(row),
      closesAt: normalizeFormClosesAt(row.closesAt),
      status: row.status,
      workspaceId: row.workspaceId,
      fieldCount: countFields(row.fields, row.schemaJson),
      responseCount: Number(total),
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      fields: parseFields(row.fields, row.schemaJson),
    }
  }
export const getFormDetail = createServerFn({ method: 'GET' }).validator(__serverFn_getFormDetail_validator).handler(__serverFn_getFormDetail_handler)

export const __serverFn_getFormResponse_validator = (input: { formId: string; responseId: string }) => ({
    formId: String(input.formId),
    responseId: String(input.responseId),
  })
export const __serverFn_getFormResponse_handler = async ({ data }: { data: ReturnType<typeof __serverFn_getFormResponse_validator> }): Promise<FormResponse | null> => {
    const userId = await currentUserId()
    if (!userId) return null

    const scope = await formReadScope(userId)

    const owned = await db
      .select({ id: forms.id, userId: forms.userId, workspaceId: forms.workspaceId })
      .from(forms)
      .where(and(eq(forms.id, data.formId), scope))
      .limit(1)
    if (owned.length === 0) return null
    if (!(await formRowReadable(userId, owned[0]))) return null

    const rows = await db
      .select({
        id: formResponses.id,
        rawDataJson: sql<string | null>`${formResponses.dataJson}`,
        createdAt: formResponses.createdAt,
      })
      .from(formResponses)
      .where(and(eq(formResponses.formId, data.formId), eq(formResponses.id, data.responseId)))
      .limit(1)
    const row = rows.at(0)
    if (!row) return null
    return {
      id: row.id,
      createdAt: row.createdAt,
      answers: parseStoredAnswers(row.rawDataJson),
    }
  }
export const getFormResponse = createServerFn({ method: 'GET' }).validator(__serverFn_getFormResponse_validator).handler(__serverFn_getFormResponse_handler)

export const __serverFn_listFormResponses_validator = (input: { formId: string }) => ({ formId: String(input.formId) })
export const __serverFn_listFormResponses_handler = async ({ data }: { data: ReturnType<typeof __serverFn_listFormResponses_validator> }): Promise<FormResponse[]> => {
    const userId = await currentUserId()
    if (!userId) return []

    const scope = await formReadScope(userId)

    const owned = await db
      .select({ id: forms.id, userId: forms.userId, workspaceId: forms.workspaceId })
      .from(forms)
      .where(and(eq(forms.id, data.formId), scope))
      .limit(1)
    if (owned.length === 0) return []
    if (!(await formRowReadable(userId, owned[0]))) return []

    const rows = await db
      .select({
        id: formResponses.id,
        rawDataJson: sql<string | null>`${formResponses.dataJson}`,
        createdAt: formResponses.createdAt,
      })
      .from(formResponses)
      .where(eq(formResponses.formId, data.formId))
      .orderBy(desc(formResponses.createdAt))
      .limit(200)

    return rows.map((row) => ({
      id: row.id,
      createdAt: row.createdAt,
      answers: parseStoredAnswers(row.rawDataJson),
    }))
  }
export const listFormResponses = createServerFn({ method: 'GET' }).validator(__serverFn_listFormResponses_validator).handler(__serverFn_listFormResponses_handler)

export function parseAnswers(raw: string | null): Record<string, string> {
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

function parseStoredAnswers(raw: unknown): Record<string, string> {
  if (raw == null) return {}
  try {
    const value = typeof raw === 'string' ? decryptAtRestValue(raw) : String(raw)
    return parseAnswers(value)
  } catch {
    return {}
  }
}

export const __serverFn_deleteForm_validator = (input: { id: string; expectedUpdatedAt?: string | null }) => ({
    id: String(input.id),
    expectedUpdatedAt: parseExpectedUpdatedAt(input.expectedUpdatedAt),
  })
export const __serverFn_deleteForm_handler = async ({ data }: { data: ReturnType<typeof __serverFn_deleteForm_validator> }) => {
    const userId = await currentUserId()
    if (!userId) throw new Error('Sign in to delete a form')

    const rows = await db
      .select({
        userId: forms.userId,
        workspaceId: forms.workspaceId,
        title: forms.title,
        isTrash: forms.isTrash,
        deletedAt: forms.deletedAt,
        updatedAt: forms.updatedAt,
      })
      .from(forms)
      .where(eq(forms.id, data.id))
      .limit(1)
    if (rows.length === 0) throw new Error('Form not found')
    if (!(await canEditForm(userId, data.id))) {
      throw new Error('You do not have access to this form')
    }
    if (rows[0].isTrash || rows[0].deletedAt) {
      return { id: data.id, updatedAt: rows[0].updatedAt }
    }
    if (isStaleExpected(data.expectedUpdatedAt, rows[0].updatedAt)) {
      return conflictResult(data.id, 'stale', rows[0].updatedAt)
    }

    const now = new Date().toISOString()
    await db
      .update(forms)
      .set({ isTrash: true, deletedAt: now, updatedAt: now })
      .where(eq(forms.id, data.id))

    emitFlowEvent(
      'web',
      userId,
      'form',
      'deleted',
      data.id,
      { id: data.id, isTrash: true },
      rows[0].workspaceId,
    )

    await broadcastRealtimeEvent({
      userId,
      kind: 'form',
      rowId: data.id,
      action: 'delete',
      workspaceId: rows[0].workspaceId,
      tableId: 'forms',
      payload: {
        id: data.id,
        title: rows[0].title,
        isTrash: true,
        updatedAt: now,
        deletedAt: now,
      },
    })
    await syncPublishedObjectToFeed({
      ownerId: rows[0].userId,
      sourceKind: 'form',
      sourceId: data.id,
      published: false,
    }).catch(() => undefined)

    return { id: data.id, updatedAt: now }
  }
export const deleteForm = createServerFn({ method: 'POST' }).validator(__serverFn_deleteForm_validator).handler(__serverFn_deleteForm_handler)

export const __serverFn_setFormPublished_validator = (input: { id: string; published: boolean; expectedUpdatedAt?: string | null }) => ({
    id: String(input.id),
    published: Boolean(input.published),
    expectedUpdatedAt: parseExpectedUpdatedAt(input.expectedUpdatedAt),
  })
export const __serverFn_setFormPublished_handler = async ({ data }: { data: ReturnType<typeof __serverFn_setFormPublished_validator> }) => {
    const userId = await currentUserId()
    if (!userId) throw new Error('Sign in to publish a form')

    const rows = await db
      .select({
        userId: forms.userId,
        workspaceId: forms.workspaceId,
        isTrash: forms.isTrash,
        deletedAt: forms.deletedAt,
        updatedAt: forms.updatedAt,
      })
      .from(forms)
      .where(eq(forms.id, data.id))
      .limit(1)
    if (rows.length === 0) throw new Error('Form not found')
    if (!(await canEditForm(userId, data.id))) {
      throw new Error('You do not have access to this form')
    }
    if (rows[0].isTrash || rows[0].deletedAt) {
      return conflictResult(data.id, 'trashed', rows[0].updatedAt)
    }
    if (isStaleExpected(data.expectedUpdatedAt, rows[0].updatedAt)) {
      return conflictResult(data.id, 'stale', rows[0].updatedAt)
    }

    const now = new Date().toISOString()
    await db
      .update(forms)
      .set({
        isPublished: data.published,
        updatedAt: now,
      })
      .where(eq(forms.id, data.id))

    await broadcastRealtimeEvent({
      userId,
      kind: 'form',
      rowId: data.id,
      action: 'update',
      workspaceId: rows[0].workspaceId,
      tableId: 'forms',
      payload: {
        id: data.id,
        published: data.published,
        isPublished: data.published,
        updatedAt: now,
      },
    })
    return { id: data.id, published: data.published, updatedAt: now }
  }
export const setFormPublished = createServerFn({ method: 'POST' }).validator(__serverFn_setFormPublished_validator).handler(__serverFn_setFormPublished_handler)

export const __serverFn_setFormPublic_validator = (input: { id: string; isPublic: boolean; expectedUpdatedAt?: string | null }) => ({
    id: String(input.id),
    isPublic: Boolean(input.isPublic),
    expectedUpdatedAt: parseExpectedUpdatedAt(input.expectedUpdatedAt),
  })
export const __serverFn_setFormPublic_handler = async ({ data }: { data: ReturnType<typeof __serverFn_setFormPublic_validator> }) => {
    const userId = await currentUserId()
    if (!userId) throw new Error('Sign in to share a form')
    await ensureFormResponseMetaSchema()

    const rows = await db
      .select({
        userId: forms.userId,
        workspaceId: forms.workspaceId,
        isTrash: forms.isTrash,
        isClosed: forms.isClosed,
        closesAt: forms.closesAt,
        isGuest: forms.isGuest,
        deletedAt: forms.deletedAt,
        updatedAt: forms.updatedAt,
      })
      .from(forms)
      .where(eq(forms.id, data.id))
      .limit(1)
    if (rows.length === 0) throw new Error('Form not found')
    if (!(await canEditForm(userId, data.id))) {
      throw new Error('You do not have access to this form')
    }
    if (rows[0].isTrash || rows[0].deletedAt) {
      return conflictResult(data.id, 'trashed', rows[0].updatedAt)
    }
    if (isStaleExpected(data.expectedUpdatedAt, rows[0].updatedAt)) {
      return conflictResult(data.id, 'stale', rows[0].updatedAt)
    }

    const now = new Date().toISOString()
    const status = isFormEffectivelyClosed(Boolean(rows[0].isClosed), rows[0].closesAt)
      ? 'closed'
      : data.isPublic
        ? 'published'
        : 'draft'
    await db
      .update(forms)
      .set({
        isPublic: data.isPublic,
        isGuest: data.isPublic,
        status,
        updatedAt: now,
      })
      .where(eq(forms.id, data.id))

    await broadcastRealtimeEvent({
      userId,
      kind: 'form',
      rowId: data.id,
      action: 'update',
      workspaceId: rows[0].workspaceId,
      tableId: 'forms',
      payload: {
        id: data.id,
        isPublic: data.isPublic,
        isGuest: data.isPublic,
        status,
        updatedAt: now,
      },
    })
    return { id: data.id, isPublic: data.isPublic, isGuest: data.isPublic, updatedAt: now }
  }
export const setFormPublic = createServerFn({ method: 'POST' }).validator(__serverFn_setFormPublic_validator).handler(__serverFn_setFormPublic_handler)

const FIELD_TYPES = new Set([
  'text',
  'textarea',
  'long_text',
  'email',
  'number',
  'date',
  'url',
  'select',
  'radio',
  'checkbox',
])

export type FormFieldInput = {
  id?: string
  label: string
  type?: string
  required?: boolean
  options?: string[]
}

export const __serverFn_updateForm_validator = (input: {
      id: string
      title?: string
      description?: string
      fields?: FormFieldInput[]
      expectedUpdatedAt?: string | null
      isPoll?: boolean
      pollPublicVotes?: boolean
      pollPublicIdentity?: boolean
      allowResponseEdit?: boolean | null
      allowMultipleSubmissions?: boolean | null
      closesAt?: string | null
      isPublic?: boolean
      isClosed?: boolean
    }) => ({
      id: String(input.id),
      expectedUpdatedAt: parseExpectedUpdatedAt(input.expectedUpdatedAt),
      isPoll: input.isPoll === undefined ? undefined : Boolean(input.isPoll),
      pollPublicVotes:
        input.pollPublicVotes === undefined ? undefined : Boolean(input.pollPublicVotes),
      pollPublicIdentity:
        input.pollPublicIdentity === undefined ? undefined : Boolean(input.pollPublicIdentity),
      allowResponseEdit:
        input.allowResponseEdit === undefined
          ? undefined
          : normalizeAllowResponseEdit(input.allowResponseEdit),
      allowMultipleSubmissions:
        input.allowMultipleSubmissions === undefined
          ? undefined
          : normalizeAllowMultipleSubmissions(input.allowMultipleSubmissions),
      closesAt:
        input.closesAt === undefined ? undefined : normalizeFormClosesAt(input.closesAt),
      isPublic: input.isPublic === undefined ? undefined : Boolean(input.isPublic),
      isClosed: input.isClosed === undefined ? undefined : Boolean(input.isClosed),
      title: input.title === undefined ? undefined : String(input.title).trim().slice(0, 200),
      description:
        input.description === undefined
          ? undefined
          : String(input.description).trim().slice(0, 2_000),
      fields:
        input.fields === undefined
          ? undefined
          : Array.isArray(input.fields)
            ? input.fields
                .map((field) => ({
                  id: field.id ? String(field.id) : '',
                  label: String(field.label).trim().slice(0, 200),
                  type: FIELD_TYPES.has(String(field.type)) ? String(field.type) : 'text',
                  required: Boolean(field.required),
                  options: Array.isArray(field.options)
                    ? field.options
                        .map((option) => String(option).trim().slice(0, 200))
                        .filter(Boolean)
                        .slice(0, 20)
                    : [],
                }))
                .filter((field) => field.label)
                .slice(0, 50)
            : [],
    })
export const __serverFn_updateForm_handler = async ({ data }: { data: ReturnType<typeof __serverFn_updateForm_validator> }) => {
    const userId = await currentUserId()
    if (!userId) throw new Error('Sign in to edit a form')
    await ensureFormResponseMetaSchema()

    const rows = await db
      .select({
        userId: forms.userId,
        workspaceId: forms.workspaceId,
        isTrash: forms.isTrash,
        deletedAt: forms.deletedAt,
        updatedAt: forms.updatedAt,
        fields: forms.fields,
        schemaJson: forms.schemaJson,
        isPoll: forms.isPoll,
        pollPublicVotes: forms.pollPublicVotes,
        pollPublicIdentity: forms.pollPublicIdentity,
        allowResponseEdit: forms.allowResponseEdit,
        allowMultipleSubmissions: forms.allowMultipleSubmissions,
        isClosed: forms.isClosed,
        isPublic: forms.isPublic,
        closesAt: forms.closesAt,
      })
      .from(forms)
      .where(eq(forms.id, data.id))
      .limit(1)
    if (rows.length === 0) throw new Error('Form not found')
    if (!(await canEditForm(userId, data.id))) {
      throw new Error('You do not have access to this form')
    }
    if (rows[0].isTrash || rows[0].deletedAt) {
      return conflictResult(data.id, 'trashed', rows[0].updatedAt)
    }
    if (isStaleExpected(data.expectedUpdatedAt, rows[0].updatedAt)) {
      return conflictResult(data.id, 'stale', rows[0].updatedAt)
    }
    if (data.title !== undefined && !data.title) throw new Error('Give the form a title')
    if (data.fields !== undefined && data.fields.length === 0) {
      throw new Error('Add at least one question')
    }

    const effectivePoll = data.isPoll ?? Boolean(rows[0].isPoll)
    let fields = data.fields?.map((field) => ({
      ...field,
      id: field.id || ulid(),
      type: effectivePoll && !POLL_FIELD_TYPES.has(field.type) ? 'radio' : field.type,
    }))
    if (fields === undefined && effectivePoll && data.isPoll === true) {
      const currentFields = parseFields(rows[0].fields, rows[0].schemaJson)
      if (currentFields.some((field) => !POLL_FIELD_TYPES.has(field.type))) {
        fields = currentFields.map((field) => ({
          ...field,
          id: field.id || ulid(),
          type: POLL_FIELD_TYPES.has(field.type) ? field.type : 'radio',
        }))
      }
    }

    const now = new Date().toISOString()
    const patch: Partial<typeof forms.$inferInsert> = { updatedAt: now }
    if (data.title !== undefined) patch.title = data.title
    if (data.description !== undefined) patch.description = data.description
    if (fields !== undefined) {
      patch.fields = JSON.stringify(fields)
      patch.schemaJson = JSON.stringify({ fields })
    }
    if (data.isPoll !== undefined) {
      patch.isPoll = data.isPoll
      if (!data.isPoll) {
        patch.pollPublicVotes = false
        patch.pollPublicIdentity = false
      }
    }
    if (data.pollPublicVotes !== undefined) {
      patch.pollPublicVotes = effectivePoll && data.pollPublicVotes
    }
    if (data.pollPublicIdentity !== undefined) {
      patch.pollPublicIdentity = effectivePoll && data.pollPublicIdentity
    }
    if (data.allowResponseEdit !== undefined) {
      patch.allowResponseEdit = data.allowResponseEdit
    }
    if (data.allowMultipleSubmissions !== undefined) {
      patch.allowMultipleSubmissions = data.allowMultipleSubmissions
    }
    if (data.isPublic !== undefined) {
      patch.isPublic = data.isPublic
      patch.isGuest = data.isPublic
    }
    if (data.isClosed !== undefined) {
      patch.isClosed = data.isClosed
    }
    if (data.closesAt !== undefined || data.isClosed !== undefined || data.isPublic !== undefined) {
      if (data.closesAt !== undefined) patch.closesAt = data.closesAt
      const nextIsPublic = data.isPublic ?? Boolean(rows[0].isPublic)
      const nextIsClosed = data.isClosed ?? Boolean(rows[0].isClosed)
      const nextClosesAt =
        data.closesAt !== undefined
          ? data.closesAt
          : normalizeFormClosesAt(rows[0].closesAt)
      patch.status = isFormEffectivelyClosed(nextIsClosed, nextClosesAt)
        ? 'closed'
        : nextIsPublic
          ? 'published'
          : 'draft'
    }
    await db
      .update(forms)
      .set(patch)
      .where(eq(forms.id, data.id))

    emitFlowEvent(
      'web',
      userId,
      'form',
      'updated',
      data.id,
      { id: data.id, ...(data.title !== undefined ? { title: data.title } : {}) },
      rows[0].workspaceId,
    )

    await broadcastRealtimeEvent({
      userId,
      kind: 'form',
      rowId: data.id,
      action: 'update',
      workspaceId: rows[0].workspaceId,
      tableId: 'forms',
      payload: {
        id: data.id,
        ...(data.title !== undefined ? { title: data.title } : {}),
        ...(data.description !== undefined ? { description: data.description } : {}),
        ...(fields !== undefined ? { fieldCount: fields.length } : {}),
        ...(data.isPoll !== undefined ? { isPoll: data.isPoll } : {}),
        ...(data.isPoll === false
          ? { pollPublicVotes: false, pollPublicIdentity: false }
          : {}),
        ...(data.pollPublicVotes !== undefined
          ? { pollPublicVotes: effectivePoll && data.pollPublicVotes }
          : {}),
        ...(data.pollPublicIdentity !== undefined
          ? { pollPublicIdentity: effectivePoll && data.pollPublicIdentity }
          : {}),
        ...(data.allowResponseEdit !== undefined
          ? { allowResponseEdit: data.allowResponseEdit }
          : {}),
        ...(data.allowMultipleSubmissions !== undefined
          ? { allowMultipleSubmissions: data.allowMultipleSubmissions }
          : {}),
        ...(data.isPublic !== undefined
          ? { isPublic: data.isPublic, isGuest: data.isPublic }
          : {}),
        ...(data.isClosed !== undefined
          ? { isClosed: data.isClosed, closed: data.isClosed }
          : {}),
        ...(data.closesAt !== undefined ? { closesAt: data.closesAt } : {}),
        ...(patch.status !== undefined ? { status: patch.status } : {}),
        updatedAt: now,
      },
    })

    return { id: data.id, updatedAt: now }
  }
export const updateForm = createServerFn({ method: 'POST' }).validator(__serverFn_updateForm_validator).handler(__serverFn_updateForm_handler)

export const __serverFn_setFormClosed_validator = (input: { id: string; closed: boolean; expectedUpdatedAt?: string | null }) => ({
    id: String(input.id),
    closed: Boolean(input.closed),
    expectedUpdatedAt: parseExpectedUpdatedAt(input.expectedUpdatedAt),
  })
export const __serverFn_setFormClosed_handler = async ({ data }: { data: ReturnType<typeof __serverFn_setFormClosed_validator> }) => {
    const userId = await currentUserId()
    if (!userId) throw new Error('Sign in to change this form')
    await ensureFormResponseMetaSchema()

    const rows = await db
      .select({
        userId: forms.userId,
        workspaceId: forms.workspaceId,
        isPublic: forms.isPublic,
        isGuest: forms.isGuest,
        isPublished: forms.isPublished,
        closesAt: forms.closesAt,
        isTrash: forms.isTrash,
        deletedAt: forms.deletedAt,
        updatedAt: forms.updatedAt,
      })
      .from(forms)
      .where(eq(forms.id, data.id))
      .limit(1)
    if (rows.length === 0) throw new Error('Form not found')
    if (!(await canEditForm(userId, data.id))) {
      throw new Error('You do not have access to this form')
    }
    if (rows[0].isTrash || rows[0].deletedAt) {
      return conflictResult(data.id, 'trashed', rows[0].updatedAt)
    }
    if (isStaleExpected(data.expectedUpdatedAt, rows[0].updatedAt)) {
      return conflictResult(data.id, 'stale', rows[0].updatedAt)
    }

    const now = new Date().toISOString()
    const status = isFormEffectivelyClosed(data.closed, rows[0].closesAt)
      ? 'closed'
      : rows[0].isPublic
        ? 'published'
        : 'draft'
    await db
      .update(forms)
      .set({
        isClosed: data.closed,
        status,
        updatedAt: now,
      })
      .where(eq(forms.id, data.id))

    await broadcastRealtimeEvent({
      userId,
      kind: 'form',
      rowId: data.id,
      action: 'update',
      workspaceId: rows[0].workspaceId,
      tableId: 'forms',
      payload: { id: data.id, isClosed: data.closed, closed: data.closed, status, updatedAt: now },
    })

    return { id: data.id, closed: data.closed, updatedAt: now }
  }
export const setFormClosed = createServerFn({ method: 'POST' }).validator(__serverFn_setFormClosed_validator).handler(__serverFn_setFormClosed_handler)

export type PollResults = Record<string, Record<string, number>>

export type PublicForm = {
  id: string
  title: string
  updatedAt: string
  description: string
  isClosed: boolean
  isPoll: boolean
  pollPublicVotes: boolean
  pollPublicIdentity: boolean
  allowResponseEdit: boolean
  allowMultipleSubmissions: boolean
  closesAt: string | null
  fields: FormField[]
  results?: PollResults
}

async function computePollResults(
  fields: FormField[],
  formId: string,
): Promise<PollResults> {
  const rows = await db
    .select({ rawDataJson: sql<string | null>`${formResponses.dataJson}` })
    .from(formResponses)
    .where(eq(formResponses.formId, formId))
    .limit(5_000)
  const pollFields = fields.filter((field) => POLL_FIELD_TYPES.has(field.type))
  const results: PollResults = {}
  for (const field of pollFields) {
    const counts: Record<string, number> = {}
    for (const option of field.options) counts[option] = 0
    results[field.id] = counts
  }
  for (const row of rows) {
    const answers = parseStoredAnswers(row.rawDataJson)
    for (const field of pollFields) {
      const value = answers[field.id]
      if (!value) continue
      const counts = results[field.id]
      counts[value] = (counts[value] ?? 0) + 1
    }
  }
  return results
}

export const __serverFn_getPublicForm_validator = (input: { id: string }) => ({ id: String(input.id) })
export async function getPublicFormForId(id: string): Promise<PublicForm | null> {
    await ensureFormResponseMetaSchema()
    const rows = await db
      .select()
      .from(forms)
      .where(and(eq(forms.id, id), eq(forms.isTrash, false)))
      .limit(1)
    const row = rows.at(0)
    if (!row || (!row.isPublic && !row.isGuest)) return null

    const fields = parseFields(row.fields, row.schemaJson)
    const isPoll = Boolean(row.isPoll)
    const pollPublicVotes = isPoll && Boolean(row.pollPublicVotes)
    return {
      id: row.id,
      title: row.title || 'Untitled form',
      updatedAt: row.updatedAt,
      description: row.description ?? '',
      isClosed: isFormEffectivelyClosed(Boolean(row.isClosed), row.closesAt),
      closesAt: normalizeFormClosesAt(row.closesAt),
      isPoll,
      pollPublicVotes,
      pollPublicIdentity: isPoll && Boolean(row.pollPublicIdentity),
      ...formResponseFlags(row),
      fields,
      ...(pollPublicVotes ? { results: await computePollResults(fields, row.id) } : {}),
    }
}
export const __serverFn_getPublicForm_handler = async ({ data }: { data: ReturnType<typeof __serverFn_getPublicForm_validator> }): Promise<PublicForm | null> =>
  getPublicFormForId(data.id)
export const getPublicForm = createServerFn({ method: 'GET' }).validator(__serverFn_getPublicForm_validator).handler(__serverFn_getPublicForm_handler)

export type PublicFormSubmission = {
  id: string
  createdAt: string
  answers: Record<string, string>
  canEdit: boolean
}

export const __serverFn_getPublicFormSubmission_validator = (input: {
  formId: string
  visitorId?: string
}) => ({
  formId: String(input.formId),
  visitorId: typeof input.visitorId === 'string' ? input.visitorId.trim().slice(0, 128) : '',
})
export const __serverFn_getPublicFormSubmission_handler = async ({
  data,
}: {
  data: ReturnType<typeof __serverFn_getPublicFormSubmission_validator>
}): Promise<PublicFormSubmission | null> => {
  return getPublicFormSubmissionForUser({
    formId: data.formId,
    visitorId: data.visitorId,
    userId: await currentUserId(),
    headers: getRequestHeaders(),
  })
}
export async function getPublicFormSubmissionForUser(input: {
  formId: string
  visitorId?: string
  userId: string | null
  headers: Headers
}): Promise<PublicFormSubmission | null> {
  const data = __serverFn_getPublicFormSubmission_validator(input)
  await ensureFormResponseMetaSchema()
  const rows = await db
    .select({
      id: forms.id,
      isPublic: forms.isPublic,
      isGuest: forms.isGuest,
      isPublished: forms.isPublished,
      isClosed: forms.isClosed,
      closesAt: forms.closesAt,
      isTrash: forms.isTrash,
      allowResponseEdit: forms.allowResponseEdit,
    })
    .from(forms)
    .where(eq(forms.id, data.formId))
    .limit(1)
  const form = rows.at(0)
  if (!form || form.isTrash || (!form.isPublic && !form.isGuest)) return null

  const headers = input.headers
  const userId = input.userId
  const { deviceKey, clientKey } = formResponseGuardKeys({
    formId: data.formId,
    visitorId: data.visitorId,
    headers,
  })
  const conditions = responseIdentityConditions(userId, deviceKey, clientKey)
  if (conditions.length === 0) return null
  const found = await db
    .select({
      id: formResponses.id,
      rawDataJson: sql<string | null>`${formResponses.dataJson}`,
      createdAt: formResponses.createdAt,
    })
    .from(formResponses)
    .where(
      and(
        eq(formResponses.formId, data.formId),
        conditions.length === 1 ? conditions[0] : or(...conditions)!,
      ),
    )
    .orderBy(desc(formResponses.createdAt))
    .limit(1)
  const row = found.at(0)
  if (!row) return null
  return {
    id: row.id,
    createdAt: row.createdAt,
    answers: parseStoredAnswers(row.rawDataJson),
    canEdit:
      normalizeAllowResponseEdit(form.allowResponseEdit) &&
      !isFormEffectivelyClosed(Boolean(form.isClosed), form.closesAt),
  }
}
export const getPublicFormSubmission = createServerFn({ method: 'POST' })
  .validator(__serverFn_getPublicFormSubmission_validator)
  .handler(__serverFn_getPublicFormSubmission_handler)

export function normalizeFormSubmissionInput(input: {
  formId: string
  answers?: Record<string, string>
  visitorId?: string
  responseId?: string
}) {
  return {
  formId: String(input.formId),
  visitorId: typeof input.visitorId === 'string' ? input.visitorId.trim().slice(0, 128) : '',
  responseId: typeof input.responseId === 'string' ? input.responseId.trim().slice(0, 64) : '',
  answers:
    input.answers && typeof input.answers === 'object'
      ? Object.fromEntries(
          Object.entries(input.answers)
            .slice(0, 200)
            .map(([key, value]) => [String(key).slice(0, 100), String(value).slice(0, 5_000)] as const)
            .filter(([, value]) => value.trim().length > 0),
        )
      : {},
  }
}
export const __serverFn_submitFormResponse_validator = normalizeFormSubmissionInput
export const __serverFn_submitFormResponse_handler = async ({
  data,
}: {
  data: ReturnType<typeof __serverFn_submitFormResponse_validator>
}) => {
  return submitFormResponseForUser({
    ...data,
    userId: await currentUserId(),
    headers: getRequestHeaders(),
  })
}
export async function submitFormResponseForUser(input: {
  formId: string
  answers?: Record<string, string>
  visitorId?: string
  responseId?: string
  userId?: string | null
  headers: Headers
}) {
  const data = normalizeFormSubmissionInput(input)
  const headers = input.headers
  throttleFormSubmit(data.formId, submitClientIp(headers))
  await ensureFormResponseMetaSchema()
  const rows = await db
    .select({
      userId: forms.userId,
      workspaceId: forms.workspaceId,
      fields: forms.fields,
      schemaJson: forms.schemaJson,
      isPublic: forms.isPublic,
      isGuest: forms.isGuest,
      isPublished: forms.isPublished,
      isClosed: forms.isClosed,
      isPoll: forms.isPoll,
      pollPublicVotes: forms.pollPublicVotes,
      allowResponseEdit: forms.allowResponseEdit,
      allowMultipleSubmissions: forms.allowMultipleSubmissions,
      closesAt: forms.closesAt,
      isTrash: forms.isTrash,
    })
    .from(forms)
    .where(eq(forms.id, data.formId))
    .limit(1)
  const form = rows.at(0)
  if (!form || form.isTrash) throw new Error('Form not found')
  if (!form.isPublic && !form.isGuest) throw new Error('This form is not open')
  if (isFormEffectivelyClosed(Boolean(form.isClosed), form.closesAt)) {
    throw new Error('This form is closed')
  }

  const fields = parseFields(form.fields, form.schemaJson)
  const isPoll = Boolean(form.isPoll)
  if (isPoll) {
    for (const field of fields) {
      if (!POLL_FIELD_TYPES.has(field.type)) continue
      const value = data.answers[field.id]
      if (value && field.options.length > 0 && !field.options.includes(value)) {
        throw new Error(`Choose a valid option for "${field.label}"`)
      }
    }
  }
  const missing = fields.filter((field) => field.required && !data.answers[field.id])
  if (missing.length > 0) {
    throw new Error(`Please answer: ${missing.map((field) => field.label).join(', ')}`)
  }

  const allowResponseEdit = normalizeAllowResponseEdit(form.allowResponseEdit)
  const allowMultipleSubmissions = normalizeAllowMultipleSubmissions(
    form.allowMultipleSubmissions,
  )
  const userId = input.userId ?? null
  const { deviceKey, clientKey } = formResponseGuardKeys({
    formId: data.formId,
    visitorId: data.visitorId,
    headers,
  })
  const identityConditions = responseIdentityConditions(userId, deviceKey, clientKey)
  const pollPublicVotes = isPoll && Boolean(form.pollPublicVotes)
  const pollResults = async () =>
    pollPublicVotes ? { results: await computePollResults(fields, data.formId) } : {}

  let targetId: string | null = null
  if (data.responseId) {
    const existing = await db
      .select({
        id: formResponses.id,
        respondentId: formResponses.respondentId,
        deviceKey: formResponses.deviceKey,
        clientKey: formResponses.clientKey,
      })
      .from(formResponses)
      .where(
        and(
          eq(formResponses.formId, data.formId),
          eq(formResponses.id, data.responseId),
        ),
      )
      .limit(1)
    const row = existing.at(0)
    if (!row) throw new Error('Response not found')
    const ownsResponse = Boolean(
      (userId && row.respondentId === userId) ||
        (deviceKey && row.deviceKey === deviceKey) ||
        (clientKey && row.clientKey === clientKey),
    )
    if (!ownsResponse) throw new Error('You can only edit your own response')
    if (!allowResponseEdit) throw new Error('This form does not allow editing responses')
    targetId = row.id
  } else if (identityConditions.length > 0) {
    const duplicate = await db
      .select({ id: formResponses.id })
      .from(formResponses)
      .where(
        and(
          eq(formResponses.formId, data.formId),
          identityConditions.length === 1
            ? identityConditions[0]
            : or(...identityConditions)!,
        ),
      )
      .limit(1)
    const existing = duplicate.at(0)
    if (existing) {
      if (!allowMultipleSubmissions) {
        if (allowResponseEdit) {
          targetId = existing.id
        } else {
          return {
            ok: true,
            alreadySubmitted: true,
            ...(await pollResults()),
          }
        }
      }
    }
  }

  const now = new Date().toISOString()
  const metadata = JSON.stringify({
    v: 1,
    mode: userId ? 'account' : 'anonymous',
    guard: {
      device: Boolean(deviceKey),
      client: Boolean(clientKey),
    },
    updatedAt: now,
  })

  if (targetId) {
    const targetRows = await db
      .select({
        respondentId: formResponses.respondentId,
        deviceKey: formResponses.deviceKey,
        clientKey: formResponses.clientKey,
      })
      .from(formResponses)
      .where(
        and(eq(formResponses.formId, data.formId), eq(formResponses.id, targetId)),
      )
      .limit(1)
    const target = targetRows.at(0)
    await db
      .update(formResponses)
      .set({
        respondentId: userId ?? target?.respondentId ?? null,
        dataJson: JSON.stringify(data.answers),
        deviceKey: deviceKey ?? target?.deviceKey ?? null,
        clientKey: clientKey ?? target?.clientKey ?? null,
        metadata,
      })
      .where(
        and(eq(formResponses.formId, data.formId), eq(formResponses.id, targetId)),
      )
    const [{ total }] = await db
      .select({ total: count() })
      .from(formResponses)
      .where(eq(formResponses.formId, data.formId))
    await broadcastRealtimeEvent({
      userId: form.userId,
      kind: 'form',
      rowId: data.formId,
      action: 'update',
      workspaceId: form.workspaceId,
      tableId: 'forms',
      payload: {
        id: data.formId,
        responseCount: Number(total),
        responseUpdated: true,
      },
    })
    return {
      ok: true,
      responseId: targetId,
      updated: true,
      answers: data.answers,
      ...(await pollResults()),
    }
  }

  const responseId = ulid()
  await db.insert(formResponses).values({
    id: responseId,
    formId: data.formId,
    respondentId: userId,
    dataJson: JSON.stringify(data.answers),
    deviceKey,
    clientKey,
    metadata,
    createdAt: now,
  })

  const [{ total }] = await db
    .select({ total: count() })
    .from(formResponses)
    .where(eq(formResponses.formId, data.formId))

  await broadcastRealtimeEvent({
    userId: form.userId,
    kind: 'form',
    rowId: data.formId,
    action: 'update',
    workspaceId: form.workspaceId,
    tableId: 'forms',
    payload: {
      id: data.formId,
      responseCount: Number(total),
      responseAdded: true,
    },
  })

  return {
    ok: true,
    responseId,
    updated: false,
    answers: data.answers,
    ...(await pollResults()),
  }
}
export const submitFormResponse = createServerFn({ method: 'POST' }).validator(__serverFn_submitFormResponse_validator).handler(__serverFn_submitFormResponse_handler)
