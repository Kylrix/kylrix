import { cancelScheduledJob, createScheduledJob, listScheduledJobs } from './service';

const MIN_LEAD_MS = 60_000;

export type ReminderJobInput = {
  userId: string;
  reminderKey: string;
  title: string;
  body: string;
  type: string;
  runAt: Date | number | string;
  ctaUrl?: string | null;
};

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
    },
    runAt,
  });
  return { jobId: job.id, runAt };
}

export async function cancelReminderJob(userId: string, reminderKey: string): Promise<number> {
  return cancelExisting(userId, reminderKey);
}
