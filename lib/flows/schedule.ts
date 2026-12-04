import { createScheduledJob, listScheduledJobs, cancelScheduledJob } from '@/lib/scheduler/service';
import { getBuiltinFlow } from '@/lib/flows/builtins';
import { normalizeManifest, type FlowManifest } from '@/lib/flows/manifest';
import { WorkflowDbService } from '@/lib/services/workflows';

/**
 * Schedule triggers are backed by the core scheduler: installing a flow with a
 * `schedule` trigger ensures one recurring `flow.run` job per trigger index.
 */

function parseEvery(every?: string): number | null {
  if (!every) return null;
  const match = /^(\d+)\s*(m|min|minute|h|hr|hour|d|day|w|week)s?$/i.exec(every.trim());
  if (!match) return null;
  const amount = Number(match[1]);
  const unit = match[2].toLowerCase();
  const seconds = unit.startsWith('m')
    ? amount * 60
    : unit.startsWith('h')
      ? amount * 3600
      : unit.startsWith('d')
        ? amount * 86400
        : amount * 7 * 86400;
  return Math.max(60, seconds);
}

async function resolveManifest(flowId: string): Promise<FlowManifest | null> {
  const builtin = getBuiltinFlow(flowId);
  if (builtin) return normalizeManifest(builtin.manifest, builtin.steps);
  const row = await WorkflowDbService.getByWorkflowId(flowId).catch(() => null);
  return row?.manifest ?? null;
}

function scheduleJobsFor(jobs: Awaited<ReturnType<typeof listScheduledJobs>>, flowId: string) {
  return jobs.filter(
    (job) => job.toolId === 'flow.run' && String(job.params?.flowId || '') === flowId,
  );
}

export async function ensureFlowSchedules(userId: string, flowId: string): Promise<void> {
  try {
    const manifest = await resolveManifest(flowId);
    if (!manifest) return;
    const schedules = manifest.triggers.filter((trigger) => trigger.type === 'schedule');
    if (!schedules.length) return;

    const existing = scheduleJobsFor(await listScheduledJobs(userId, 100), flowId).filter(
      (job) => job.status === 'pending' || job.status === 'running',
    );

    for (let index = 0; index < schedules.length; index += 1) {
      const triggerKey = `schedule:${index}`;
      if (existing.some((job) => String(job.params?.triggerKey || '') === triggerKey)) continue;
      const intervalSeconds = parseEvery(schedules[index].every) ?? 7 * 86400;
      await createScheduledJob({
        userId,
        toolId: 'flow.run',
        params: { flowId, triggerKey },
        runAt: Date.now() + intervalSeconds * 1000,
        intervalSeconds,
      });
    }
  } catch (err: any) {
    console.warn(`[flows] schedule setup failed for ${flowId}:`, err?.message || err);
  }
}

export async function removeFlowSchedules(userId: string, flowId: string): Promise<void> {
  try {
    const jobs = scheduleJobsFor(await listScheduledJobs(userId, 100), flowId);
    for (const job of jobs) {
      await cancelScheduledJob(userId, job.id);
    }
  } catch (err: any) {
    console.warn(`[flows] schedule cleanup failed for ${flowId}:`, err?.message || err);
  }
}
