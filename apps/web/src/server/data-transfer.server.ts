import { ulid } from '@kylrix/protocol'
import { createServerFn } from '@tanstack/react-start'
import { getRequestHeaders } from '@tanstack/react-start/server'
import { eq } from 'drizzle-orm'
import { auth } from './auth'
import { db } from './db/client'
import { normalizeFormClosesAt } from '../lib/form-closure'
import { ensureFormResponseMetaSchema } from './db/migrate-form-response-meta'
import {
  events,
  forms,
  goals,
  ideas,
  totpSecrets,
  vaultItems,
  workflows,
} from './db/schema'

const EXPORT_VERSION = 1
const ROW_LIMIT = 5000

async function currentUserId(): Promise<string | null> {
  const session = await auth.api.getSession({ headers: getRequestHeaders() })
  return session?.user.id ?? null
}

type Row = Record<string, string | number | boolean | null>

export type AccountExport = {
  version: number
  exportedAt: string
  counts: Record<string, number>
  data: {
    ideas: Row[]
    goals: Row[]
    events: Row[]
    forms: Row[]
    workflows: Row[]
    vaultItems: Row[]
    totpSecrets: Row[]
  }
}

export async function exportAccountDataForUser(userId: string): Promise<AccountExport> {
  await ensureFormResponseMetaSchema()
  const [ideaRows, goalRows, eventRows, formRows, workflowRows, vaultRows, totpRows] =
    await Promise.all([
      db.select().from(ideas).where(eq(ideas.userId, userId)).limit(ROW_LIMIT),
      db.select().from(goals).where(eq(goals.userId, userId)).limit(ROW_LIMIT),
      db.select().from(events).where(eq(events.creatorId, userId)).limit(ROW_LIMIT),
      db.select().from(forms).where(eq(forms.userId, userId)).limit(ROW_LIMIT),
      db.select().from(workflows).where(eq(workflows.ownerId, userId)).limit(ROW_LIMIT),
      db.select().from(vaultItems).where(eq(vaultItems.userId, userId)).limit(ROW_LIMIT),
      db.select().from(totpSecrets).where(eq(totpSecrets.userId, userId)).limit(ROW_LIMIT),
    ])

  const data: AccountExport['data'] = {
    ideas: ideaRows,
    goals: goalRows,
    events: eventRows,
    forms: formRows,
    workflows: workflowRows,
    vaultItems: vaultRows,
    totpSecrets: totpRows,
  }

  return {
    version: EXPORT_VERSION,
    exportedAt: new Date().toISOString(),
    counts: Object.fromEntries(Object.entries(data).map(([key, rows]) => [key, rows.length])),
    data,
  }
}

export const __serverFn_exportAccountData_handler = async (): Promise<AccountExport> => {
    const userId = await currentUserId()
    if (!userId) throw new Error('Sign in to export your data')
    return exportAccountDataForUser(userId)
  }
export const exportAccountData = createServerFn({ method: 'GET' }).handler(__serverFn_exportAccountData_handler)

export type ImportSummary = Record<string, { imported: number; skipped: number }>

const STRING_KINDS = ['ideas', 'goals', 'events', 'forms', 'workflows', 'vaultItems', 'totpSecrets'] as const
type Kind = (typeof STRING_KINDS)[number]

function asRows(value: unknown): Row[] {
  if (!Array.isArray(value)) return []
  return value
    .filter((row): row is Row => Boolean(row) && typeof row === 'object')
    .slice(0, ROW_LIMIT)
}

const MAX_FIELD_LENGTH = 200_000
const MAX_IMPORT_BODY_BYTES = 8 * 1024 * 1024
const MAX_IMPORT_TOTAL_ROWS = 10_000
const MAX_IMPORT_ROW_FIELDS = 200

function str(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value.slice(0, MAX_FIELD_LENGTH) : fallback
}

function nullableStr(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 ? value.slice(0, MAX_FIELD_LENGTH) : null
}

function bool(value: unknown): boolean {
  return value === true || value === 1
}

function metadataIsPublic(raw: string | null): boolean {
  if (!raw) return false
  try {
    const value: unknown = JSON.parse(raw)
    return Boolean(
      value && typeof value === 'object' && (value as { isPublic?: unknown }).isPublic === true,
    )
  } catch {
    return false
  }
}

function goalMetadataWithSharing(raw: string | null, isPublic: boolean): string | null {
  if (!raw) return isPublic ? JSON.stringify({ isPublic: true }) : raw
  try {
    const value: unknown = JSON.parse(raw)
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      return JSON.stringify({ ...(value as Record<string, unknown>), isPublic })
    }
  } catch {
    return raw
  }
  return raw
}

function stampDates(row: Row): { createdAt: string; updatedAt: string } {
  const now = new Date().toISOString()
  return {
    createdAt: str(row.createdAt, now) || now,
    updatedAt: str(row.updatedAt, now) || now,
  }
}

export const __serverFn_importAccountData_validator = (input: { payload: unknown }) => ({ payload: input.payload })
export const __serverFn_importAccountData_handler = async ({ data }: { data: ReturnType<typeof __serverFn_importAccountData_validator> }): Promise<ImportSummary> => {
    const userId = await currentUserId()
    if (!userId) throw new Error('Sign in to import data')
    await ensureFormResponseMetaSchema()

    const payload = data.payload as Record<string, unknown> | null
    if (!payload || typeof payload !== 'object') throw new Error('That file is not valid JSON')
    if (Number(payload.version) > EXPORT_VERSION) {
      throw new Error('This export was made by a newer Kylrix version')
    }
    const source = payload.data as Record<string, unknown> | undefined
    if (!source || typeof source !== 'object') throw new Error('This file has no data section')

    let serialized = ''
    try {
      serialized = JSON.stringify(payload)
    } catch {
      throw new Error('That file is not valid JSON')
    }
    if (serialized.length > MAX_IMPORT_BODY_BYTES) {
      throw new Error('Import is too large. Split it into smaller files.')
    }

    let totalRows = 0
    for (const kind of STRING_KINDS) {
      const rawRows = Array.isArray(source[kind]) ? (source[kind] as unknown[]) : []
      totalRows += rawRows.length
      if (rawRows.length > ROW_LIMIT) {
        throw new Error(`Import contains too many ${kind} rows (limit ${ROW_LIMIT}).`)
      }
      for (const row of rawRows) {
        if (row && typeof row === 'object' && Object.keys(row).length > MAX_IMPORT_ROW_FIELDS) {
          throw new Error(`Import contains an oversized ${kind} row.`)
        }
      }
    }
    if (totalRows > MAX_IMPORT_TOTAL_ROWS) {
      throw new Error(`Import contains too many rows (limit ${MAX_IMPORT_TOTAL_ROWS}).`)
    }

    const summary: ImportSummary = {}

    const findById = async (kindName: Kind, id: string) => {
      if (kindName === 'ideas') return db.select({ id: ideas.id }).from(ideas).where(eq(ideas.id, id)).limit(1)
      if (kindName === 'goals') return db.select({ id: goals.id }).from(goals).where(eq(goals.id, id)).limit(1)
      if (kindName === 'events') return db.select({ id: events.id }).from(events).where(eq(events.id, id)).limit(1)
      if (kindName === 'forms') return db.select({ id: forms.id }).from(forms).where(eq(forms.id, id)).limit(1)
      if (kindName === 'workflows') return db.select({ id: workflows.id }).from(workflows).where(eq(workflows.id, id)).limit(1)
      if (kindName === 'vaultItems') return db.select({ id: vaultItems.id }).from(vaultItems).where(eq(vaultItems.id, id)).limit(1)
      return db.select({ id: totpSecrets.id }).from(totpSecrets).where(eq(totpSecrets.id, id)).limit(1)
    }

    const nextId = async (kindName: Kind, original: string) => {
      if (!original) return ulid()
      const trimmed = original.slice(0, 128)
      const existing = await findById(kindName, trimmed)
      return existing.length > 0 ? ulid() : trimmed
    }

    for (const kind of STRING_KINDS) {
      const rows = asRows(source[kind])
      let imported = 0
      let skipped = 0
      for (const row of rows) {
        try {
          const dates = stampDates(row)
          if (kind === 'ideas') {
            const id = await nextId('ideas', str(row.id))
            await db.insert(ideas).values({
              id,
              userId,
              title: str(row.title),
              content: str(row.content),
              summary: nullableStr(row.summary),
              isLocked: bool(row.isLocked),
              isPublished: bool(row.isPublished),
              isPublic: bool(row.isPublic) || bool(row.isGuest),
              isGuest: bool(row.isPublic) || bool(row.isGuest),
              isPinned: bool(row.isPinned),
              isTrashed: bool(row.isTrashed),
              isWorkspace: false,
              workspaceId: null,
              category: nullableStr(row.category),
              tags: nullableStr(row.tags),
              format: nullableStr(row.format),
              metadata: nullableStr(row.metadata),
              isEncrypted: bool(row.isEncrypted),
              createdAt: dates.createdAt,
              updatedAt: dates.updatedAt,
            })
          } else if (kind === 'goals') {
            const id = await nextId('goals', str(row.id))
            const rawMetadata = nullableStr(row.metadata)
            const shared =
              bool(row.isGuest) || bool(row.isPublic) || metadataIsPublic(rawMetadata)
            await db.insert(goals).values({
              id,
              userId,
              title: str(row.title),
              description: str(row.description),
              status: str(row.status, 'todo'),
              priority: nullableStr(row.priority) ?? 'medium',
              dueDate: nullableStr(row.dueDate),
              completedAt: nullableStr(row.completedAt),
              isWorkspace: false,
              workspaceId: null,
              projectId: null,
              tags: nullableStr(row.tags),
              metadata: goalMetadataWithSharing(rawMetadata, shared),
              isGuest: shared,
              isTrashed: bool(row.isTrashed),
              createdAt: dates.createdAt,
              updatedAt: dates.updatedAt,
            })
          } else if (kind === 'events') {
            const id = await nextId('events', str(row.id))
            await db.insert(events).values({
              id,
              creatorId: userId,
              title: str(row.title),
              description: nullableStr(row.description),
              startTime: str(row.startTime, dates.createdAt),
              endTime: nullableStr(row.endTime) ?? str(row.startTime, dates.createdAt),
              location: nullableStr(row.location),
              isAllDay: bool(row.isAllDay),
              isPublic: bool(row.isPublic) || bool(row.isGuest),
              isGuest: bool(row.isPublic) || bool(row.isGuest),
              isWorkspace: false,
              workspaceId: null,
              metadata: nullableStr(row.metadata),
              status: nullableStr(row.status),
              meetingUrl: nullableStr(row.meetingUrl),
              visibility: nullableStr(row.visibility),
              recurrenceRule: nullableStr(row.recurrenceRule),
              calendarId: nullableStr(row.calendarId),
              isDeleted: false,
              isTrash: false,
              createdAt: dates.createdAt,
              updatedAt: dates.updatedAt,
            })
          } else if (kind === 'forms') {
            const id = await nextId('forms', str(row.id))
            await db.insert(forms).values({
              id,
              userId,
              title: str(row.title, 'Untitled form'),
              description: str(row.description) || '',
              schemaJson: nullableStr(row.schemaJson),
              fields: nullableStr(row.fields),
              isPublic: bool(row.isPublic) || bool(row.isGuest),
              isGuest: bool(row.isPublic) || bool(row.isGuest),
              isPublished: bool(row.isPublished),
              isClosed: bool(row.isClosed),
              isPoll: bool(row.isPoll),
              pollPublicVotes: bool(row.pollPublicVotes),
              pollPublicIdentity: bool(row.pollPublicIdentity),
              allowResponseEdit: row.allowResponseEdit !== false,
              allowMultipleSubmissions: bool(row.allowMultipleSubmissions),
              closesAt: normalizeFormClosesAt(nullableStr(row.closesAt)),
              isWorkspace: false,
              workspaceId: null,
              status: nullableStr(row.status),
              metadata: nullableStr(row.metadata),
              isTrash: bool(row.isTrash),
              createdAt: dates.createdAt,
              updatedAt: dates.updatedAt,
            })
          } else if (kind === 'workflows') {
            const id = await nextId('workflows', str(row.id))
            await db.insert(workflows).values({
              id,
              workflowId: id,
              name: str(row.name, 'Untitled flow'),
              description: str(row.description) || '',
              niche: str(row.niche, 'general'),
              steps: str(row.steps, '[]') || '[]',
              triggers: nullableStr(row.triggers) ?? '[]',
              metadata: nullableStr(row.metadata),
              flowKind: nullableStr(row.flowKind) ?? 'automation',
              reviewStatus: nullableStr(row.reviewStatus) ?? 'approved',
              isPublic: false,
              isGuest: false,
              ownerId: userId,
              installCount: 0,
              version: 1,
              createdAt: dates.createdAt,
              updatedAt: dates.updatedAt,
            })
          } else if (kind === 'vaultItems') {
            const id = await nextId('vaultItems', str(row.id))
            const restoredStorageVersion = Number(row.storageVersion) >= 2 ? 2 : 1
            await db.insert(vaultItems).values({
              id,
              userId,
              title: str(row.title, 'Untitled'),
              type: str(row.type, 'password'),
              encryptedData:
                restoredStorageVersion >= 2
                  ? ''
                  : (nullableStr(row.encryptedData) ?? ''),
              iv: nullableStr(row.iv),
              metadata: nullableStr(row.metadata),
              username: nullableStr(row.username),
              password: nullableStr(row.password),
              url: nullableStr(row.url),
              notes: nullableStr(row.notes),
              customFields: nullableStr(row.customFields),
              cardNumber: nullableStr(row.cardNumber),
              cardholderName: nullableStr(row.cardholderName),
              cardExpiry: nullableStr(row.cardExpiry),
              cardCVV: nullableStr(row.cardCVV),
              cardPIN: nullableStr(row.cardPIN),
              isTrashed: bool(row.isTrashed),
              isWorkspace: false,
              workspaceId: null,
              storageVersion: restoredStorageVersion,
              createdAt: dates.createdAt,
              updatedAt: dates.updatedAt,
            })
          } else {
            const encrypted = nullableStr(row.encryptedSecret)
            if (!encrypted) {
              skipped += 1
              continue
            }
            const id = await nextId('totpSecrets', str(row.id))
            await db.insert(totpSecrets).values({
              id,
              userId,
              account: str(row.account, 'Authenticator'),
              encryptedSecret: encrypted,
              metadata: nullableStr(row.metadata),
              createdAt: dates.createdAt,
            })
          }
          imported += 1
        } catch {
          skipped += 1
        }
      }
      summary[kind] = { imported, skipped }
    }

    return summary
  }
export const importAccountData = createServerFn({ method: 'POST' }).validator(__serverFn_importAccountData_validator).handler(__serverFn_importAccountData_handler)
