import { createFileRoute } from '@tanstack/react-router'
import { runDueScheduledJobs } from '../../../server/scheduler'
import { purgeExpiredTrash } from '../../../server/trash.server'
import { purgeInactiveUnverifiedAccounts } from '../../../server/unverified-cleanup'

function timingSafeEqual(a: string, b: string): boolean {
  const encoder = new TextEncoder()
  const left = encoder.encode(a)
  const right = encoder.encode(b)
  if (left.length !== right.length) return false
  let diff = 0
  for (let i = 0; i < left.length; i += 1) diff |= left[i] ^ right[i]
  return diff === 0
}

export const Route = createFileRoute('/api/internal/runtime-functions')({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const secret = (process.env.KYLRIX_INTERNAL_JOBS_SECRET || '').trim()
        if (secret.length < 32) {
          return Response.json({ error: 'Scheduler secret is not configured' }, { status: 503 })
        }
        const provided = (request.headers.get('x-kylrix-jobs-secret') || '').trim()
        if (!provided || !timingSafeEqual(provided, secret)) {
          return Response.json({ error: 'Unauthorized' }, { status: 401 })
        }

        let payload: { job?: unknown; payload?: { batchSize?: unknown; budgetMs?: unknown } } = {}
        try {
          payload = (await request.json()) as typeof payload
        } catch {
          return Response.json({ error: 'Invalid JSON body' }, { status: 400 })
        }
        if (
          payload.job !== 'run_scheduled_jobs' &&
          payload.job !== 'purge_trash' &&
          payload.job !== 'purge_unverified'
        ) {
          return Response.json({ error: 'Unsupported system job' }, { status: 400 })
        }

        const batchSize =
          typeof payload.payload?.batchSize === 'number' ? payload.payload.batchSize : undefined
        const budgetMs =
          typeof payload.payload?.budgetMs === 'number' ? payload.payload.budgetMs : undefined
        if (payload.job === 'purge_trash') {
          const result = await purgeExpiredTrash({ limit: batchSize, budgetMs })
          return Response.json(result)
        }
        if (payload.job === 'purge_unverified') {
          const result = await purgeInactiveUnverifiedAccounts({ limit: batchSize, budgetMs })
          return Response.json(result)
        }
        const result = await runDueScheduledJobs({ limit: batchSize, budgetMs })
        return Response.json(result)
      },
    },
  },
})
