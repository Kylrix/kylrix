import { and, asc, desc, eq, inArray, isNull, lt, lte, or, sql } from 'drizzle-orm'
import { db } from './db/client'
import { notifications, scheduledJobs, user as userTable } from './db/schema'
import { runServerFlow } from './flow-runtime'
import { isUserLocked } from './account-lock-store'
import { assertProFeature, resolveUserPlanContext } from './billing/entitlements'

export type ScheduledJobStatus = 'pending' | 'running' | 'succeeded' | 'failed' | 'cancelled'

export type ScheduledJob = {
  id: string
  userId: string
  toolId: string
  params: Record<string, unknown>
  status: ScheduledJobStatus
  nextRunAt: number
  intervalSeconds: number | null
  attempts: number
  maxAttempts: number
  leaseUntil: number | null
  lastError: string | null
  result: unknown
  createdAt: number
  updatedAt: number
  completedAt: number | null
}

export type CreateScheduledJobInput = {
  userId: string
  toolId: string
  params?: Record<string, unknown>
  runAt: string | number | Date
  intervalSeconds?: number | null
  maxAttempts?: number
}

const SCHEDULABLE_TOOLS = new Set([
  'agent.run',
  'notify.email',
  'notify.telegram',
  'notify.user',
  'flow.run',
])
const MAX_PARAMS_BYTES = 16_384
const MAX_RESULT_BYTES = 8_192
const MAX_ERROR_BYTES = 2_048
const MAX_HORIZON_MS = 366 * 24 * 60 * 60 * 1000
const MIN_INTERVAL_SECONDS = 60
const MAX_INTERVAL_SECONDS = 366 * 24 * 60 * 60
const LEASE_MS = 120_000
const RETENTION_MS = 30 * 24 * 60 * 60 * 1000

async function withRetry<T>(fn: () => Promise<T>, attempts = 3): Promise<T> {
  let lastError: unknown
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      return await fn()
    } catch (error) {
      lastError = error
      if (attempt < attempts) {
        await new Promise((resolve) => setTimeout(resolve, 200 * attempt))
      }
    }
  }
  throw lastError
}

function trimJson(value: unknown, maxBytes: number): string {
  let text = ''
  try {
    text = JSON.stringify(value ?? null)
  } catch {
    text = JSON.stringify(String(value))
  }
  return text.length > maxBytes ? text.slice(0, maxBytes) : text
}

function parseJsonObject(raw: string): Record<string, unknown> {
  try {
    const parsed: unknown = JSON.parse(raw || '{}')
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {}
  } catch {
    return {}
  }
}

function parseJsonValue(raw: string | null): unknown {
  if (!raw) return null
  try {
    return JSON.parse(raw) as unknown
  } catch {
    return raw
  }
}

function mapRow(row: typeof scheduledJobs.$inferSelect): ScheduledJob {
  return {
    id: row.id,
    userId: row.userId,
    toolId: row.toolId,
    params: parseJsonObject(row.params),
    status: row.status as ScheduledJobStatus,
    nextRunAt: row.nextRunAt,
    intervalSeconds: row.intervalSeconds ?? null,
    attempts: row.attempts,
    maxAttempts: row.maxAttempts,
    leaseUntil: row.leaseUntil ?? null,
    lastError: row.lastError ?? null,
    result: parseJsonValue(row.result),
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    completedAt: row.completedAt ?? null,
  }
}

function parseRunAt(value: CreateScheduledJobInput['runAt']): number {
  const parsed =
    value instanceof Date
      ? value.getTime()
      : typeof value === 'number'
        ? value
        : new Date(String(value)).getTime()
  if (!Number.isFinite(parsed)) throw new Error('Invalid runAt date.')
  const now = Date.now()
  if (parsed < now - 60_000) throw new Error('runAt must not be in the past.')
  if (parsed > now + MAX_HORIZON_MS) throw new Error('runAt is too far in the future (max 1 year).')
  return parsed
}

function normalizeInterval(value: number | null | undefined): number | null {
  if (value == null) return null
  const seconds = Math.floor(Number(value))
  if (!Number.isFinite(seconds) || seconds <= 0) return null
  return Math.min(Math.max(seconds, MIN_INTERVAL_SECONDS), MAX_INTERVAL_SECONDS)
}

function assertSchedulableTool(toolId: string): void {
  if (!toolId) throw new Error('toolId is required.')
  if (SCHEDULABLE_TOOLS.has(toolId)) return
  if (toolId.startsWith('scheduler.')) throw new Error('Scheduler tools cannot schedule themselves.')
  throw new Error(`Unknown tool: ${toolId}`)
}

export async function createScheduledJob(input: CreateScheduledJobInput): Promise<ScheduledJob> {
  const userId = String(input.userId || '').trim()
  if (!userId) throw new Error('Unauthorized')
  const toolId = String(input.toolId || '').trim()
  assertSchedulableTool(toolId)
  if (toolId === 'agent.run' || toolId === 'flow.run') {
    assertProFeature(
      await resolveUserPlanContext(userId),
      toolId === 'agent.run' ? 'Scheduled AI tasks' : 'Scheduled flows',
    )
  }

  const params = input.params && typeof input.params === 'object' ? input.params : {}
  let rawParams = ''
  try {
    rawParams = JSON.stringify(params)
  } catch {
    throw new Error('Job params must be JSON serializable.')
  }
  if (rawParams.length > MAX_PARAMS_BYTES) throw new Error('Job params are too large.')

  const runAt = parseRunAt(input.runAt)
  const intervalSeconds = normalizeInterval(input.intervalSeconds)
  const maxAttempts = Math.min(Math.max(Math.floor(Number(input.maxAttempts) || 5), 1), 10)
  const now = Date.now()

  const job: ScheduledJob = {
    id: crypto.randomUUID(),
    userId,
    toolId,
    params,
    status: 'pending',
    nextRunAt: runAt,
    intervalSeconds,
    attempts: 0,
    maxAttempts,
    leaseUntil: null,
    lastError: null,
    result: null,
    createdAt: now,
    updatedAt: now,
    completedAt: null,
  }

  await withRetry(() =>
    db.insert(scheduledJobs).values({
      id: job.id,
      userId,
      toolId,
      params: rawParams,
      status: 'pending',
      nextRunAt: runAt,
      intervalSeconds,
      attempts: 0,
      maxAttempts,
      createdAt: now,
      updatedAt: now,
    }),
  )
  return job
}

export async function listScheduledJobs(userId: string, limit = 50): Promise<ScheduledJob[]> {
  const rows = await withRetry(() =>
    db
      .select()
      .from(scheduledJobs)
      .where(eq(scheduledJobs.userId, String(userId)))
      .orderBy(desc(scheduledJobs.nextRunAt))
      .limit(Math.min(Math.max(limit, 1), 100)),
  )
  return rows.map(mapRow)
}

export async function getScheduledJob(
  userId: string,
  jobId: string,
): Promise<ScheduledJob | null> {
  const rows = await withRetry(() =>
    db
      .select()
      .from(scheduledJobs)
      .where(and(eq(scheduledJobs.id, String(jobId)), eq(scheduledJobs.userId, String(userId))))
      .limit(1),
  )
  const row = rows.at(0)
  return row ? mapRow(row) : null
}

export async function cancelScheduledJob(userId: string, jobId: string): Promise<boolean> {
  const now = Date.now()
  const rows = await withRetry(() =>
    db
      .update(scheduledJobs)
      .set({ status: 'cancelled', leaseUntil: null, updatedAt: now, completedAt: now })
      .where(
        and(
          eq(scheduledJobs.id, String(jobId)),
          eq(scheduledJobs.userId, String(userId)),
          inArray(scheduledJobs.status, ['pending', 'failed', 'running']),
        ),
      )
      .returning({ id: scheduledJobs.id }),
  )
  return rows.length > 0
}

export async function rescheduleJob(
  userId: string,
  jobId: string,
  runAt: CreateScheduledJobInput['runAt'],
): Promise<boolean> {
  const nextRunAt = parseRunAt(runAt)
  const now = Date.now()
  const rows = await withRetry(() =>
    db
      .update(scheduledJobs)
      .set({
        nextRunAt,
        status: 'pending',
        attempts: 0,
        leaseUntil: null,
        lastError: null,
        updatedAt: now,
      })
      .where(
        and(
          eq(scheduledJobs.id, String(jobId)),
          eq(scheduledJobs.userId, String(userId)),
          inArray(scheduledJobs.status, ['pending', 'failed', 'cancelled']),
        ),
      )
      .returning({ id: scheduledJobs.id }),
  )
  return rows.length > 0
}

async function deliverUserNotification(
  userId: string,
  title: string,
  body: string,
  type: string,
  ctaUrl: string | null,
): Promise<void> {
  await db.insert(notifications).values({
    id: crypto.randomUUID(),
    originatorId: userId,
    targets: JSON.stringify([userId]),
    targetPointer: ctaUrl,
    type,
    metadata: JSON.stringify({ title, body }),
    isRead: false,
    createdAt: new Date().toISOString(),
  })
  if (body) {
    void import('./telegram')
      .then(({ dispatchTelegramNotification }) =>
        dispatchTelegramNotification(userId, `<b>${title}</b>\n${body}`, {
          title,
          ctaUrl,
          ctaText: 'Open',
        }),
      )
      .catch(() => undefined)
  }
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

async function executeScheduledJob(job: ScheduledJob): Promise<unknown> {
  const params = job.params

  if (job.toolId === 'agent.run') {
    const prompt = String(params.prompt || '').trim()
    if (!prompt) throw new Error('agent.run requires a prompt.')
    const { runAgentTask } = await import('./agent-runner')
    const result = await runAgentTask({
      userId: job.userId,
      prompt,
      workspaceId: params.workspaceId ? String(params.workspaceId) : null,
      workspaceName: params.workspaceName ? String(params.workspaceName) : null,
      context: params.context ? String(params.context) : undefined,
      model: params.model ? String(params.model) : undefined,
      createIdeaOnComplete: params.createIdeaOnComplete === true,
    })
    if (!result.success) throw new Error(result.error || 'Agent task failed.')
    return {
      output: result.output,
      summary: result.summary,
      provider: result.provider,
      ...(result.createdItems?.ideaId ? { ideaId: result.createdItems.ideaId } : {}),
    }
  }

  if (job.toolId === 'notify.email') {
    const subject = String(params.subject || 'Scheduled update from Kylrix').slice(0, 180)
    const body = String(params.body || params.message || '').slice(0, 20_000)
    if (!body) throw new Error('notify.email requires a body.')
    const rows = await withRetry(() =>
      db
        .select({ email: userTable.email, name: userTable.name })
        .from(userTable)
        .where(eq(userTable.id, job.userId))
        .limit(1),
    )
    const recipient = rows.at(0)
    if (!recipient?.email) throw new Error('No email address on file for this account.')
    const html =
      `<div style="font-family:-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#111;line-height:1.6;max-width:560px">` +
      `<h2 style="margin:0 0 12px">${escapeHtml(subject)}</h2>` +
      `<p style="margin:0;white-space:pre-wrap">${escapeHtml(body)}</p>` +
      `</div>`
    const { sendLoopsEmail } = await import('./email')
    const result = await sendLoopsEmail({
      to: recipient.email,
      subject,
      html,
      text: body,
      recipientName: recipient.name || recipient.email.split('@')[0],
      ...(params.from ? { from: String(params.from) } : {}),
    })
    if (!result.success) throw new Error(result.error || 'Email delivery failed.')
    return { delivered: true, to: recipient.email }
  }

  if (job.toolId === 'notify.user') {
    const title = String(params.title || 'Kylrix update').slice(0, 180)
    const body = String(params.body || params.message || '').slice(0, 8_000)
    if (!body) throw new Error('notify.user requires a body.')
    await deliverUserNotification(
      job.userId,
      title,
      body,
      String(params.type || 'scheduled').slice(0, 64),
      params.ctaUrl ? String(params.ctaUrl) : null,
    )
    return { delivered: true }
  }

  if (job.toolId === 'notify.telegram') {
    const text = String(params.text || params.body || params.message || '')
    if (!text) throw new Error('notify.telegram requires text.')
    const { dispatchTelegramNotification } = await import('./telegram')
    const delivered = await dispatchTelegramNotification(job.userId, text)
    if (!delivered) throw new Error('Telegram is not connected or delivery failed.')
    return { delivered: true }
  }

  if (job.toolId === 'flow.run') {
    const flowId = String(params.flowId || '').trim()
    if (!flowId) throw new Error('flow.run requires a flowId.')
    const result = await runServerFlow({
      userId: job.userId,
      surface: 'api',
      flowId,
      trigger: 'schedule',
      workspaceId: params.workspaceId ? String(params.workspaceId) : null,
    })
    if (!result.ran) throw new Error(result.reason || `Flow ${flowId} did not run.`)
    return { flowId, ran: true }
  }

  throw new Error(`Unknown tool: ${job.toolId}`)
}

async function completeJob(job: ScheduledJob, data: unknown): Promise<void> {
  const now = Date.now()
  if (job.intervalSeconds) {
    const nextRunAt = Math.max(
      now + job.intervalSeconds * 1000,
      job.nextRunAt + job.intervalSeconds * 1000,
    )
    await db
      .update(scheduledJobs)
      .set({
        status: 'pending',
        result: trimJson(data, MAX_RESULT_BYTES),
        lastError: null,
        attempts: 0,
        leaseUntil: null,
        nextRunAt,
        updatedAt: now,
        completedAt: now,
      })
      .where(eq(scheduledJobs.id, job.id))
    return
  }
  await db
    .update(scheduledJobs)
    .set({
      status: 'succeeded',
      result: trimJson(data, MAX_RESULT_BYTES),
      lastError: null,
      leaseUntil: null,
      updatedAt: now,
      completedAt: now,
    })
    .where(eq(scheduledJobs.id, job.id))
}

async function failJob(job: ScheduledJob, error: unknown): Promise<void> {
  const now = Date.now()
  const message = error instanceof Error ? error.message : String(error)
  if (job.attempts >= job.maxAttempts) {
    await db
      .update(scheduledJobs)
      .set({
        status: 'failed',
        lastError: message.slice(0, MAX_ERROR_BYTES),
        leaseUntil: null,
        updatedAt: now,
        completedAt: now,
      })
      .where(eq(scheduledJobs.id, job.id))
    return
  }
  const backoffMs = Math.min(60_000 * Math.pow(2, Math.max(job.attempts - 1, 0)), 3_600_000)
  await db
    .update(scheduledJobs)
    .set({
      status: 'pending',
      lastError: message.slice(0, MAX_ERROR_BYTES),
      leaseUntil: null,
      nextRunAt: now + backoffMs,
      updatedAt: now,
    })
    .where(eq(scheduledJobs.id, job.id))
}

export async function runDueScheduledJobs(
  options: { limit?: number; budgetMs?: number } = {},
): Promise<{ leased: number; executed: number; failed: number; released: number }> {
  const limit = Math.min(Math.max(Math.floor(options.limit || 8), 1), 25)
  const budgetMs = Math.min(Math.max(Math.floor(options.budgetMs || 40_000), 1_000), 55_000)
  const now = Date.now()

  const candidates = await withRetry(() =>
    db
      .select({ id: scheduledJobs.id })
      .from(scheduledJobs)
      .where(
        and(
          eq(scheduledJobs.status, 'pending'),
          lte(scheduledJobs.nextRunAt, now),
          or(isNull(scheduledJobs.leaseUntil), lt(scheduledJobs.leaseUntil, now)),
        ),
      )
      .orderBy(asc(scheduledJobs.nextRunAt))
      .limit(limit),
  )
  if (candidates.length === 0) return { leased: 0, executed: 0, failed: 0, released: 0 }

  const leasedRows = await withRetry(() =>
    db
      .update(scheduledJobs)
      .set({
        status: 'running',
        leaseUntil: now + LEASE_MS,
        attempts: sql`${scheduledJobs.attempts} + 1`,
        updatedAt: now,
      })
      .where(
        and(
          inArray(
            scheduledJobs.id,
            candidates.map((row) => row.id),
          ),
          eq(scheduledJobs.status, 'pending'),
        ),
      )
      .returning(),
  )

  const leased = leasedRows.map(mapRow)
  const started = Date.now()
  let executed = 0
  let failed = 0
  const pendingIds: string[] = []

  for (let i = 0; i < leased.length; i += 1) {
    if (Date.now() - started > budgetMs) {
      pendingIds.push(...leased.slice(i).map((row) => row.id))
      break
    }
    const job = leased[i]
    try {
      if (await isUserLocked(job.userId)) {
        await failJob(job, new Error('Account is locked'))
        failed += 1
        continue
      }
      const data = await executeScheduledJob(job)
      await completeJob(job, data)
      executed += 1
    } catch (error) {
      console.warn(`[scheduler] job ${job.id} (${job.toolId}) failed:`, error)
      await failJob(job, error)
      failed += 1
    }
  }

  let released = 0
  if (pendingIds.length > 0) {
    const rows = await db
      .update(scheduledJobs)
      .set({ status: 'pending', leaseUntil: null, updatedAt: Date.now() })
      .where(and(inArray(scheduledJobs.id, pendingIds), eq(scheduledJobs.status, 'running')))
      .returning({ id: scheduledJobs.id })
    released = rows.length
  }

  try {
    const stale = await db
      .select({ id: scheduledJobs.id })
      .from(scheduledJobs)
      .where(
        and(
          inArray(scheduledJobs.status, ['succeeded', 'cancelled', 'failed']),
          lt(scheduledJobs.updatedAt, now - RETENTION_MS),
        ),
      )
      .limit(100)
    if (stale.length > 0) {
      await db.delete(scheduledJobs).where(
        inArray(
          scheduledJobs.id,
          stale.map((row) => row.id),
        ),
      )
    }
  } catch {
    // retention cleanup is best-effort
  }

  return { leased: leased.length, executed, failed, released }
}
