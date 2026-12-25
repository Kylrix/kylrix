import { ulid } from '@kylrix/protocol'
import { and, eq, gte, inArray, sql } from 'drizzle-orm'
import { db } from './db/client'
import { unorganicEmails } from './db/schema'

export const UNORGANIC_EMAIL_MAX_PER_WINDOW = 5
export const UNORGANIC_EMAIL_WINDOW_DAYS = 30

const globalForUnorganicSchema = globalThis as unknown as {
  __kylrixUnorganicEmailSchemaReady?: Promise<void>
}

const WINDOW_MS = 24 * 60 * 60 * 1000
const RESERVATION_TTL_MS = 24 * 60 * 60 * 1000

async function applyUnorganicEmailSchema(): Promise<void> {
  await db.$client.execute(`CREATE TABLE IF NOT EXISTS unorganic_emails (
    id TEXT PRIMARY KEY,
    event_type TEXT NOT NULL,
    source_app TEXT NOT NULL,
    actor_id TEXT,
    recipient_id TEXT,
    recipient_email TEXT,
    resource_type TEXT,
    resource_id TEXT,
    template_key TEXT NOT NULL,
    priority INTEGER DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'pending',
    dedupe_key TEXT NOT NULL UNIQUE,
    attempts INTEGER DEFAULT 0,
    sent_at TEXT,
    expires_at TEXT,
    processed_at TEXT,
    blocked_reason TEXT,
    metadata TEXT
  )`)
  await db.$client.execute(
    'CREATE INDEX IF NOT EXISTS idx_unorganic_emails_recipient ON unorganic_emails(recipient_id, status, sent_at)',
  )
  await db.$client.execute(
    'CREATE INDEX IF NOT EXISTS idx_unorganic_emails_status ON unorganic_emails(status, priority)',
  )
}

function ensureUnorganicEmailSchema(): Promise<void> {
  if (typeof window !== 'undefined') return Promise.resolve()
  if (!globalForUnorganicSchema.__kylrixUnorganicEmailSchemaReady) {
    globalForUnorganicSchema.__kylrixUnorganicEmailSchemaReady =
      applyUnorganicEmailSchema().catch((error) => {
        globalForUnorganicSchema.__kylrixUnorganicEmailSchemaReady = undefined
        throw error
      })
  }
  return globalForUnorganicSchema.__kylrixUnorganicEmailSchemaReady
}

export type ReserveUnorganicEmailInput = {
  eventType: string
  sourceApp?: string
  actorId?: string | null
  recipientId?: string | null
  recipientEmail?: string | null
  resourceType?: string | null
  resourceId?: string | null
  templateKey?: string
  dedupeKey: string
  priority?: number
  maxPerWindow?: number
  windowDays?: number
  metadata?: Record<string, unknown>
}

export type UnorganicEmailReservation =
  | { allowed: true; id: string }
  | { allowed: false; id: string | null; reason: 'duplicate' | 'quota_exhausted' }

export async function reserveUnorganicEmail(
  input: ReserveUnorganicEmailInput,
): Promise<UnorganicEmailReservation> {
  await ensureUnorganicEmailSchema()
  const dedupeKey = input.dedupeKey.trim()
  if (!dedupeKey) throw new Error('dedupeKey is required')
  const existing = await db
    .select({ id: unorganicEmails.id })
    .from(unorganicEmails)
    .where(eq(unorganicEmails.dedupeKey, dedupeKey))
    .limit(1)
  if (existing.at(0)) {
    return { allowed: false, id: existing.at(0)!.id, reason: 'duplicate' }
  }

  const nowMs = Date.now()
  const now = new Date(nowMs).toISOString()
  const maxPerWindow = Math.max(
    1,
    Math.floor(input.maxPerWindow ?? UNORGANIC_EMAIL_MAX_PER_WINDOW),
  )
  const windowDays = Math.max(1, input.windowDays ?? UNORGANIC_EMAIL_WINDOW_DAYS)
  const windowStart = new Date(nowMs - windowDays * WINDOW_MS).toISOString()
  const recipientId = input.recipientId?.trim() || null

  if (recipientId) {
    const countRows = await db
      .select({ count: sql<number>`count(*)` })
      .from(unorganicEmails)
      .where(
        and(
          eq(unorganicEmails.recipientId, recipientId),
          inArray(unorganicEmails.status, ['pending', 'sent']),
          gte(unorganicEmails.sentAt, windowStart),
        ),
      )
    const used = Number(countRows[0]?.count ?? 0)
    if (used >= maxPerWindow) {
      const blockedId = ulid()
      await db
        .insert(unorganicEmails)
        .values({
          id: blockedId,
          eventType: input.eventType,
          sourceApp: input.sourceApp ?? 'inbox',
          actorId: input.actorId ?? null,
          recipientId,
          recipientEmail: input.recipientEmail ?? null,
          resourceType: input.resourceType ?? null,
          resourceId: input.resourceId ?? null,
          templateKey: input.templateKey ?? 'notification',
          priority: input.priority ?? 0,
          status: 'blocked',
          dedupeKey,
          attempts: 0,
          sentAt: null,
          expiresAt: null,
          processedAt: now,
          blockedReason: 'quota_exhausted',
          metadata: JSON.stringify({
            ...(input.metadata ?? {}),
            maxPerWindow,
            windowDays,
            used,
          }),
        })
        .onConflictDoNothing()
      const blocked = await db
        .select({ id: unorganicEmails.id })
        .from(unorganicEmails)
        .where(eq(unorganicEmails.dedupeKey, dedupeKey))
        .limit(1)
      const row = blocked.at(0)
      if (row && row.id !== blockedId) {
        return { allowed: false, id: row.id, reason: 'duplicate' }
      }
      return { allowed: false, id: row?.id ?? null, reason: 'quota_exhausted' }
    }
  }

  const id = ulid()
  await db
    .insert(unorganicEmails)
    .values({
      id,
      eventType: input.eventType,
      sourceApp: input.sourceApp ?? 'inbox',
      actorId: input.actorId ?? null,
      recipientId,
      recipientEmail: input.recipientEmail ?? null,
      resourceType: input.resourceType ?? null,
      resourceId: input.resourceId ?? null,
      templateKey: input.templateKey ?? 'notification',
      priority: input.priority ?? 0,
      status: 'pending',
      dedupeKey,
      attempts: 0,
      sentAt: now,
      expiresAt: new Date(nowMs + RESERVATION_TTL_MS).toISOString(),
      processedAt: null,
      blockedReason: null,
      metadata: JSON.stringify({
        ...(input.metadata ?? {}),
        maxPerWindow,
        windowDays,
      }),
    })
    .onConflictDoNothing()
  const reserved = await db
    .select({ id: unorganicEmails.id })
    .from(unorganicEmails)
    .where(eq(unorganicEmails.dedupeKey, dedupeKey))
    .limit(1)
  const row = reserved.at(0)
  if (row && row.id !== id) {
    return { allowed: false, id: row.id, reason: 'duplicate' }
  }
  return { allowed: true, id }
}

export async function finalizeUnorganicEmail(
  id: string,
  success: boolean,
): Promise<void> {
  await ensureUnorganicEmailSchema()
  if (!id) return
  const now = new Date().toISOString()
  await db
    .update(unorganicEmails)
    .set(
      success
        ? {
            status: 'sent',
            attempts: sql`${unorganicEmails.attempts} + 1`,
            sentAt: now,
            processedAt: now,
            blockedReason: null,
          }
        : {
            status: 'failed',
            attempts: sql`${unorganicEmails.attempts} + 1`,
            sentAt: null,
            processedAt: now,
            blockedReason: 'email_delivery_failed',
          },
    )
    .where(eq(unorganicEmails.id, id))
}
