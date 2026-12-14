import { eq } from 'drizzle-orm'
import { db } from './db/client'
import { events, goals } from './db/schema'
import { cancelScheduledJob, createScheduledJob } from './scheduler'

const REMINDER_LEAD_MS = 10 * 60 * 1000
const MIN_LEAD_MS = 60 * 1000

function parseMetadata(raw: string | null): Record<string, unknown> {
  if (!raw) return {}
  try {
    const parsed: unknown = JSON.parse(raw)
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {}
  } catch {
    return {}
  }
}

function withoutReminder(metadata: Record<string, unknown>): Record<string, unknown> {
  const next = { ...metadata }
  delete next.reminderJobId
  delete next.reminderDueMs
  delete next.reminderTitle
  delete next.reminderRunAt
  delete next.reminderSource
  delete next.scheduled
  return next
}

/** Automatic reminders are on unless the user explicitly turned them off. */
export function isReminderEnabled(raw: string | null): boolean {
  return parseMetadata(raw).scheduled !== false
}

/**
 * One auto reminder per goal at `dueDate - 10m`. Completed, trashed, and
 * overdue goals keep no pending job (overdue must not hot-loop). Routine
 * autosaves are no-ops when the deadline and title are unchanged.
 */
export async function syncGoalReminder(userId: string, goalId: string): Promise<void> {
  try {
    const rows = await db
      .select({
        title: goals.title,
        status: goals.status,
        dueDate: goals.dueDate,
        isTrashed: goals.isTrashed,
        metadata: goals.metadata,
      })
      .from(goals)
      .where(eq(goals.id, goalId))
      .limit(1)
    const goal = rows.at(0)
    if (!goal) return

    const metadata = parseMetadata(goal.metadata)
    const existingJobId =
      typeof metadata.reminderJobId === 'string' ? metadata.reminderJobId : null
    const dueMs = goal.dueDate ? Date.parse(goal.dueDate) : Number.NaN
    const now = Date.now()
    const optedOut = metadata.scheduled === false
    const active =
      !optedOut &&
      Number.isFinite(dueMs) &&
      goal.status !== 'done' &&
      !goal.isTrashed &&
      dueMs > now

    if (!active) {
      if (existingJobId) await cancelScheduledJob(userId, existingJobId)
      const cleaned = withoutReminder(metadata)
      const next = optedOut ? { ...cleaned, scheduled: false } : cleaned
      if (JSON.stringify(next) !== JSON.stringify(metadata)) {
        await db
          .update(goals)
          .set({ metadata: JSON.stringify(next) })
          .where(eq(goals.id, goalId))
      }
      return
    }

    if (
      existingJobId &&
      metadata.reminderDueMs === dueMs &&
      metadata.reminderTitle === goal.title
    ) {
      return
    }
    if (existingJobId) await cancelScheduledJob(userId, existingJobId)

    const runAt = Math.max(dueMs - REMINDER_LEAD_MS, now + MIN_LEAD_MS)
    const job = await createScheduledJob({
      userId,
      toolId: 'notify.user',
      params: {
        title: 'Goal due soon',
        body: `${goal.title} is due ${new Date(dueMs).toISOString()}`,
        type: 'reminder',
        ctaUrl: `/goal/${goalId}`,
        ctaText: 'Open goal',
      },
      runAt,
    })

    await db
      .update(goals)
      .set({
        metadata: JSON.stringify({
          ...withoutReminder(metadata),
          scheduled: true,
          reminderJobId: job.id,
          reminderDueMs: dueMs,
          reminderTitle: goal.title,
          reminderRunAt: runAt,
          reminderSource: 'auto',
        }),
      })
      .where(eq(goals.id, goalId))
  } catch (error) {
    console.warn('[reminders] goal reminder sync skipped:', error)
  }
}

const INACTIVE_EVENT_STATUSES = new Set(['done', 'completed', 'cancelled', 'canceled'])

/**
 * One auto reminder per event at `startTime - 10m`. Deleted, trashed,
 * finished, and already-started events keep no pending job so overdue
 * items never hot-loop.
 */
export async function syncEventReminder(userId: string, eventId: string): Promise<void> {
  try {
    const rows = await db
      .select({
        title: events.title,
        startTime: events.startTime,
        status: events.status,
        isTrash: events.isTrash,
        isDeleted: events.isDeleted,
        metadata: events.metadata,
      })
      .from(events)
      .where(eq(events.id, eventId))
      .limit(1)
    const event = rows.at(0)
    if (!event) return

    const metadata = parseMetadata(event.metadata)
    const existingJobId =
      typeof metadata.reminderJobId === 'string' ? metadata.reminderJobId : null
    const startMs = Date.parse(event.startTime)
    const now = Date.now()
    const optedOut = metadata.scheduled === false
    const active =
      !optedOut &&
      Number.isFinite(startMs) &&
      !event.isTrash &&
      !event.isDeleted &&
      !INACTIVE_EVENT_STATUSES.has(String(event.status ?? '').toLowerCase()) &&
      startMs > now

    if (!active) {
      if (existingJobId) await cancelScheduledJob(userId, existingJobId)
      const cleaned = withoutReminder(metadata)
      const next = optedOut ? { ...cleaned, scheduled: false } : cleaned
      if (JSON.stringify(next) !== JSON.stringify(metadata)) {
        await db
          .update(events)
          .set({ metadata: JSON.stringify(next) })
          .where(eq(events.id, eventId))
      }
      return
    }

    if (
      existingJobId &&
      metadata.reminderDueMs === startMs &&
      metadata.reminderTitle === event.title
    ) {
      return
    }
    if (existingJobId) await cancelScheduledJob(userId, existingJobId)

    const runAt = Math.max(startMs - REMINDER_LEAD_MS, now + MIN_LEAD_MS)
    const job = await createScheduledJob({
      userId,
      toolId: 'notify.user',
      params: {
        title: 'Event starting soon',
        body: `${event.title} starts ${new Date(startMs).toISOString()}`,
        type: 'reminder',
        ctaUrl: `/event/${eventId}`,
        ctaText: 'Open event',
      },
      runAt,
    })

    await db
      .update(events)
      .set({
        metadata: JSON.stringify({
          ...withoutReminder(metadata),
          scheduled: true,
          reminderJobId: job.id,
          reminderDueMs: startMs,
          reminderTitle: event.title,
          reminderRunAt: runAt,
          reminderSource: 'auto',
        }),
      })
      .where(eq(events.id, eventId))
  } catch (error) {
    console.warn('[reminders] event reminder sync skipped:', error)
  }
}

/** Turn the automatic deadline reminder on or off for a goal. */
export async function setGoalReminderEnabled(
  userId: string,
  goalId: string,
  enabled: boolean,
): Promise<void> {
  const rows = await db
    .select({ metadata: goals.metadata })
    .from(goals)
    .where(eq(goals.id, goalId))
    .limit(1)
  const row = rows.at(0)
  if (!row) return
  const metadata = parseMetadata(row.metadata)
  const existingJobId = typeof metadata.reminderJobId === 'string' ? metadata.reminderJobId : null
  if (existingJobId) await cancelScheduledJob(userId, existingJobId)
  const cleaned = withoutReminder(metadata)
  const next = enabled ? cleaned : { ...cleaned, scheduled: false }
  await db.update(goals).set({ metadata: JSON.stringify(next) }).where(eq(goals.id, goalId))
  if (enabled) await syncGoalReminder(userId, goalId)
}

/** Turn the automatic start reminder on or off for an event. */
export async function setEventReminderEnabled(
  userId: string,
  eventId: string,
  enabled: boolean,
): Promise<void> {
  const rows = await db
    .select({ metadata: events.metadata })
    .from(events)
    .where(eq(events.id, eventId))
    .limit(1)
  const row = rows.at(0)
  if (!row) return
  const metadata = parseMetadata(row.metadata)
  const existingJobId = typeof metadata.reminderJobId === 'string' ? metadata.reminderJobId : null
  if (existingJobId) await cancelScheduledJob(userId, existingJobId)
  const cleaned = withoutReminder(metadata)
  const next = enabled ? cleaned : { ...cleaned, scheduled: false }
  await db.update(events).set({ metadata: JSON.stringify(next) }).where(eq(events.id, eventId))
  if (enabled) await syncEventReminder(userId, eventId)
}
