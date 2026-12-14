import { createServerFn } from '@tanstack/react-start'
import { getRequestHeaders } from '@tanstack/react-start/server'
import { auth } from './auth'
import { cancelScheduledJob, listScheduledJobs } from './scheduler'

export type UpcomingJob = {
  id: string
  toolId: string
  title: string
  status: 'pending' | 'running'
  nextRunAt: number
  repeats: boolean
}

const TOOL_LABELS: Record<string, string> = {
  'agent.run': 'Agent task',
  'notify.email': 'Email message',
  'notify.user': 'Reminder',
  'notify.telegram': 'Telegram message',
  'flow.run': 'Flow run',
}

function toolLabel(toolId: string): string {
  return TOOL_LABELS[toolId] ?? toolId
}

/** Pending/running jobs for the signed-in user, soonest first. */
export const listMyScheduledJobs = createServerFn({ method: 'GET' }).handler(
  async (): Promise<UpcomingJob[]> => {
    const session = await auth.api.getSession({ headers: getRequestHeaders() })
    if (!session) return []
    const jobs = await listScheduledJobs(session.user.id, 100)
    return jobs
      .filter((job) => job.status === 'pending' || job.status === 'running')
      .sort((a, b) => a.nextRunAt - b.nextRunAt)
      .slice(0, 20)
      .map((job) => ({
        id: job.id,
        toolId: job.toolId,
        title:
          typeof job.params.title === 'string' && job.params.title
            ? job.params.title
            : toolLabel(job.toolId),
        status: job.status === 'running' ? 'running' : 'pending',
        nextRunAt: job.nextRunAt,
        repeats: job.intervalSeconds != null,
      }))
  },
)

export const cancelMyScheduledJob = createServerFn({ method: 'POST' })
  .validator((input: { id: string }) => ({ id: String(input.id) }))
  .handler(async ({ data }): Promise<{ cancelled: boolean }> => {
    const session = await auth.api.getSession({ headers: getRequestHeaders() })
    if (!session) throw new Error('Sign in to cancel reminders')
    const cancelled = await cancelScheduledJob(session.user.id, data.id)
    return { cancelled }
  })
