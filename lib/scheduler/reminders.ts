import { cancelScheduledJob, createScheduledJob, listScheduledJobs } from './service';
import { notificationAppBaseUrl } from '@/lib/notifications/urls';

const MIN_LEAD_MS = 60_000;
const GOAL_LEAD_MS = 10 * 60 * 1000;
const DONE_STATUSES = new Set(['done', 'completed', 'cancelled', 'canceled', 'archived', 'trash']);

export type ReminderJobInput = {
  userId: string;
  reminderKey: string;
  title: string;
  body: string;
  type: string;
  runAt: Date | number | string;
  ctaUrl?: string | null;
  ctaText?: string | null;
};

/** Human-readable UTC deadline used in reminder copy. */
export function formatReminderDeadline(value: Date | number | string | null | undefined): string {
  if (value == null) return '';
  const ms = value instanceof Date ? value.getTime() : new Date(value).getTime();
  if (!Number.isFinite(ms)) return '';
  return `${new Date(ms).toLocaleString('en-GB', {
    timeZone: 'UTC',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })} UTC`;
}

function normalizeRunAt(value: ReminderJobInput['runAt']): string {
  const parsed = value instanceof Date ? value.getTime() : new Date(value).getTime();
  const safe = Number.isFinite(parsed) ? parsed : Date.now() + 60 * 60 * 1000;
  return new Date(Math.max(safe, Date.now() + MIN_LEAD_MS)).toISOString();
}

async function cancelExisting(userId: string, reminderKey: string): Promise<number> {
  const jobs = await listScheduledJobs(userId, 200);
  const matches = jobs.filter(
    (job) =>
      job.toolId === 'notify.user' &&
      String(job.params?.reminderKey || '') === reminderKey &&
      (job.status === 'pending' || job.status === 'running'),
  );
  for (const job of matches) {
    await cancelScheduledJob(userId, job.id);
  }
  return matches.length;
}

/** One reminder per logical item; re-enabling replaces the previous pending job. */
export async function scheduleReminderJob(input: ReminderJobInput): Promise<{ jobId: string; runAt: string }> {
  await cancelExisting(input.userId, input.reminderKey);
  const runAt = normalizeRunAt(input.runAt);
  const job = await createScheduledJob({
    userId: input.userId,
    toolId: 'notify.user',
    params: {
      reminderKey: input.reminderKey,
      title: input.title,
      body: input.body,
      type: input.type,
      ctaUrl: input.ctaUrl || null,
      ctaText: input.ctaText || null,
    },
    runAt,
  });
  return { jobId: job.id, runAt };
}

export async function cancelReminderJob(userId: string, reminderKey: string): Promise<number> {
  return cancelExisting(userId, reminderKey);
}

export type GoalReminderSyncInput = {
  userId: string;
  goalId: string;
  title?: string | null;
  dueDate?: string | Date | number | null;
  status?: string | null;
  metadata?: string | Record<string, unknown> | null;
};

export type GoalReminderSyncResult = {
  jobId: string | null;
  runAt: string | null;
  /** Present only when the stored metadata tracking fields changed. */
  metadata?: string;
};

function parseMetadata(value: GoalReminderSyncInput['metadata']): Record<string, unknown> {
  if (!value) return {};
  if (typeof value === 'object') return { ...value };
  try {
    const parsed = JSON.parse(String(value));
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function withoutGoalReminderTracking(meta: Record<string, unknown>): Record<string, unknown> {
  const next: Record<string, unknown> = { ...meta, scheduled: false };
  delete next.reminderJobId;
  delete next.reminderDueMs;
  delete next.reminderTitle;
  delete next.reminderRunAt;
  delete next.reminderSource;
  return next;
}

/**
 * Keeps one automatic `notify.user` job in sync with a goal's deadline.
 * Safe to call on every goal write: unchanged deadlines are a no-op, and
 * manual bell reminders on goals without a due date are left untouched.
 */
export async function syncGoalReminder(input: GoalReminderSyncInput): Promise<GoalReminderSyncResult> {
  const userId = String(input.userId || '').trim();
  const goalId = String(input.goalId || '').trim();
  if (!userId || !goalId) return { jobId: null, runAt: null };

  const reminderKey = `goal:${goalId}`;
  const meta = parseMetadata(input.metadata);
  const title = String(input.title || 'Your goal');
  const dueMs = input.dueDate ? new Date(input.dueDate as any).getTime() : NaN;
  const hasDue = Number.isFinite(dueMs);
  const isDone = DONE_STATUSES.has(String(input.status || '').toLowerCase());
  const optedOut = meta.scheduled === false || meta.scheduled === 'false';
  const autoTracked = meta.reminderSource === 'auto';
  const trackedJobId = meta.reminderJobId ? String(meta.reminderJobId) : null;

  const cancelTracked = async (): Promise<GoalReminderSyncResult> => {
    if (trackedJobId || meta.scheduled === true || meta.scheduled === 'true') {
      await cancelReminderJob(userId, reminderKey);
      return { jobId: null, runAt: null, metadata: JSON.stringify(withoutGoalReminderTracking(meta)) };
    }
    return { jobId: null, runAt: null };
  };

  // Completed/trashed goals never need a pending reminder.
  if (isDone) return cancelTracked();

  // No deadline: only clear reminders this module created; preserve manual ones.
  if (!hasDue) return autoTracked ? cancelTracked() : { jobId: null, runAt: null };

  // Explicit "reminder off" from the bell toggle.
  if (optedOut) return cancelTracked();

  // Past deadlines must not hot-loop a reminder on every save.
  if (dueMs <= Date.now()) return autoTracked ? cancelTracked() : { jobId: null, runAt: null };

  const trackedSame =
    Boolean(trackedJobId) &&
    Number(meta.reminderDueMs) === dueMs &&
    String(meta.reminderTitle || '') === title;
  if (trackedSame) {
    return {
      jobId: trackedJobId,
      runAt: typeof meta.reminderRunAt === 'string' ? meta.reminderRunAt : null,
    };
  }

  const appBase = notificationAppBaseUrl();
  const deadline = formatReminderDeadline(dueMs);
  const scheduled = await scheduleReminderJob({
    userId,
    reminderKey,
    title: 'Goal due soon',
    body: `${title} is due ${deadline}.`,
    type: 'goal_reminder',
    ctaUrl: `${appBase}/goal/${goalId}`,
    ctaText: 'Open goal',
    runAt: Math.max(dueMs - GOAL_LEAD_MS, Date.now() + MIN_LEAD_MS),
  });
  const next = {
    ...meta,
    scheduled: true,
    reminderJobId: scheduled.jobId,
    reminderDueMs: dueMs,
    reminderTitle: title,
    reminderRunAt: scheduled.runAt,
    reminderSource: 'auto',
  };
  return { jobId: scheduled.jobId, runAt: scheduled.runAt, metadata: JSON.stringify(next) };
}
