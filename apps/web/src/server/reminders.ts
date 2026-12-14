import { eq } from 'drizzle-orm'
import { db } from './db/client'
import { goals } from './db/schema'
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
    const active =
      Number.isFinite(dueMs) &&
      goal.status !== 'done' &&
      !goal.isTrashed &&
      dueMs > now

    if (!active) {
      if (existingJobId) await cancelScheduledJob(userId, existingJobId)
      if (Object.keys(metadata).length !== Object.keys(withoutReminder(metadata)).length) {
        await db
          .update(goals)
          .set({ metadata: JSON.stringify(withoutReminder(metadata)) })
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
