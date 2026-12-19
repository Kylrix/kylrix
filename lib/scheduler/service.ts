import { db, client } from '@/lib/db';
import type { InValue, ResultSet } from '@libsql/client';
import * as schema from '@/lib/db/schema';
import { and, desc, eq } from 'drizzle-orm';
import { ulid } from '@/lib/utils/ulid';
import { getProductName } from '@/lib/config/product';

const BRAND = getProductName();

export type ScheduledJobStatus = 'pending' | 'running' | 'succeeded' | 'failed' | 'cancelled';

export type ScheduledJob = {
  id: string;
  userId: string;
  toolId: string;
  params: Record<string, unknown>;
  status: ScheduledJobStatus;
  nextRunAt: number;
  intervalSeconds: number | null;
  attempts: number;
  maxAttempts: number;
  leaseUntil: number | null;
  lastError: string | null;
  result: unknown;
  createdAt: number;
  updatedAt: number;
  completedAt: number | null;
};

export type CreateScheduledJobInput = {
  userId: string;
  toolId: string;
  params?: Record<string, unknown>;
  runAt: string | number | Date;
  intervalSeconds?: number | null;
  maxAttempts?: number;
};

const BUILTIN_TOOLS = new Set(['agent.run', 'notify.email', 'notify.telegram', 'notify.user', 'flow.run']);
const MAX_PARAMS_BYTES = 16_384;
const MAX_RESULT_BYTES = 8_192;
const MAX_ERROR_BYTES = 2_048;
const MAX_HORIZON_MS = 366 * 24 * 60 * 60 * 1000;
const MIN_INTERVAL_SECONDS = 60;
const MAX_INTERVAL_SECONDS = 366 * 24 * 60 * 60;
const LEASE_MS = 120_000;
const RETENTION_MS = 30 * 24 * 60 * 60 * 1000;

async function withRetry<T>(fn: () => Promise<T>, attempts = 3): Promise<T> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      return await fn();
    } catch (error) {
      lastError = error;
      if (attempt < attempts) {
        await new Promise((resolve) => setTimeout(resolve, 200 * attempt));
      }
    }
  }
  throw lastError;
}

async function exec(sql: string, args: InValue[] = []): Promise<ResultSet> {
  return withRetry(() => client.execute({ sql, args }));
}

function trimJson(value: unknown, maxBytes: number): string {
  let text = '';
  try {
    text = JSON.stringify(value ?? null);
  } catch {
    text = JSON.stringify(String(value));
  }
  if (text.length > maxBytes) text = text.slice(0, maxBytes);
  return text;
}

type DrizzleRow = typeof schema.scheduledJobs.$inferSelect;

function mapDrizzleRow(row: DrizzleRow): ScheduledJob {
  let params: Record<string, unknown> = {};
  try {
    const parsed = JSON.parse(row.params || '{}');
    if (parsed && typeof parsed === 'object') params = parsed as Record<string, unknown>;
  } catch {}
  let result: unknown = null;
  if (row.result) {
    try {
      result = JSON.parse(row.result);
    } catch {
      result = row.result;
    }
  }
  return {
    id: row.id,
    userId: row.userId,
    toolId: row.toolId,
    params,
    status: row.status as ScheduledJobStatus,
    nextRunAt: row.nextRunAt,
    intervalSeconds: row.intervalSeconds ?? null,
    attempts: row.attempts,
    maxAttempts: row.maxAttempts,
    leaseUntil: row.leaseUntil ?? null,
    lastError: row.lastError ?? null,
    result,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    completedAt: row.completedAt ?? null,
  };
}

function parseRow(row: Record<string, unknown>): ScheduledJob {
  let params: Record<string, unknown> = {};
  try {
    const parsed = JSON.parse(String(row.params || '{}'));
    if (parsed && typeof parsed === 'object') params = parsed as Record<string, unknown>;
  } catch {}
  let result: unknown = null;
  if (typeof row.result === 'string' && row.result) {
    try {
      result = JSON.parse(row.result);
    } catch {
      result = row.result;
    }
  }
  return {
    id: String(row.id),
    userId: String(row.user_id),
    toolId: String(row.tool_id),
    params,
    status: String(row.status) as ScheduledJobStatus,
    nextRunAt: Number(row.next_run_at || 0),
    intervalSeconds: row.interval_seconds == null ? null : Number(row.interval_seconds),
    attempts: Number(row.attempts || 0),
    maxAttempts: Number(row.max_attempts || 5),
    leaseUntil: row.lease_until == null ? null : Number(row.lease_until),
    lastError: row.last_error == null ? null : String(row.last_error),
    result,
    createdAt: Number(row.created_at || 0),
    updatedAt: Number(row.updated_at || 0),
    completedAt: row.completed_at == null ? null : Number(row.completed_at),
  };
}

function parseRunAt(value: CreateScheduledJobInput['runAt']): number {
  const parsed =
    value instanceof Date ? value.getTime() : typeof value === 'number' ? value : new Date(String(value)).getTime();
  if (!Number.isFinite(parsed)) throw new Error('Invalid runAt date.');
  const now = Date.now();
  if (parsed < now - 60_000) throw new Error('runAt must not be in the past.');
  if (parsed > now + MAX_HORIZON_MS) throw new Error('runAt is too far in the future (max 1 year).');
  return parsed;
}

function normalizeInterval(value: number | null | undefined): number | null {
  if (value == null) return null;
  const seconds = Math.floor(Number(value));
  if (!Number.isFinite(seconds) || seconds <= 0) return null;
  return Math.min(Math.max(seconds, MIN_INTERVAL_SECONDS), MAX_INTERVAL_SECONDS);
}

export async function assertSchedulableTool(toolId: string): Promise<void> {
  const id = String(toolId || '').trim();
  if (!id) throw new Error('toolId is required.');
  if (BUILTIN_TOOLS.has(id)) return;
  if (id.startsWith('scheduler.')) throw new Error('Scheduler tools cannot schedule themselves.');
  const { toolRegistry } = await import('@/lib/tools/registry');
  if (!toolRegistry.get(id)) throw new Error(`Unknown tool: ${id}`);
}

export async function createScheduledJob(input: CreateScheduledJobInput): Promise<ScheduledJob> {
  const userId = String(input.userId || '').trim();
  if (!userId) throw new Error('Unauthorized');
  const toolId = String(input.toolId || '').trim();
  await assertSchedulableTool(toolId);

  const params = input.params && typeof input.params === 'object' ? input.params : {};
  let rawParams = '';
  try {
    rawParams = JSON.stringify(params);
  } catch {
    throw new Error('Job params must be JSON serializable.');
  }
  if (rawParams.length > MAX_PARAMS_BYTES) throw new Error('Job params are too large.');
  const paramsJson = rawParams;

  const runAt = parseRunAt(input.runAt);
  const intervalSeconds = normalizeInterval(input.intervalSeconds);
  const maxAttempts = Math.min(Math.max(Math.floor(Number(input.maxAttempts) || 5), 1), 10);
  const now = Date.now();

  const job: ScheduledJob = {
    id: ulid(),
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
  };

  await exec(`INSERT INTO scheduled_jobs
      (id, user_id, tool_id, params, status, next_run_at, interval_seconds, attempts, max_attempts, created_at, updated_at)
      VALUES (?, ?, ?, ?, 'pending', ?, ?, 0, ?, ?, ?)
      ON CONFLICT(id) DO NOTHING`,
    [job.id, userId, toolId, paramsJson, runAt, intervalSeconds, maxAttempts, now, now],
  );

  return job;
}

export async function listScheduledJobs(userId: string, limit = 50): Promise<ScheduledJob[]> {
  const rows = await withRetry(() =>
    db
      .select()
      .from(schema.scheduledJobs)
      .where(eq(schema.scheduledJobs.userId, String(userId)))
      .orderBy(desc(schema.scheduledJobs.nextRunAt))
      .limit(Math.min(Math.max(limit, 1), 100)),
  );
  return rows.map((row) => mapDrizzleRow(row));
}

export async function cancelScheduledJob(userId: string, jobId: string): Promise<boolean> {
  const now = Date.now();
  const res = await exec(
    `UPDATE scheduled_jobs SET status='cancelled', lease_until=NULL, updated_at=?, completed_at=?
      WHERE id=? AND user_id=? AND status IN ('pending','failed','running')`,
    [now, now, String(jobId), String(userId)],
  );
  return Number(res.rowsAffected || 0) > 0;
}

export async function rescheduleJob(userId: string, jobId: string, runAt: CreateScheduledJobInput['runAt']): Promise<boolean> {
  const nextRunAt = parseRunAt(runAt);
  const now = Date.now();
  const res = await exec(
    `UPDATE scheduled_jobs SET next_run_at=?, status='pending', attempts=0, lease_until=NULL, last_error=NULL, updated_at=?
      WHERE id=? AND user_id=? AND status IN ('pending','failed','cancelled')`,
    [nextRunAt, now, String(jobId), String(userId)],
  );
  return Number(res.rowsAffected || 0) > 0;
}

async function completeJob(job: ScheduledJob, data: unknown): Promise<void> {
  const now = Date.now();
  if (job.intervalSeconds) {
    const nextRunAt = Math.max(now + job.intervalSeconds * 1000, job.nextRunAt + job.intervalSeconds * 1000);
    await exec(`UPDATE scheduled_jobs SET status='pending', result=?, last_error=NULL, attempts=0, lease_until=NULL,
        next_run_at=?, updated_at=?, completed_at=? WHERE id=?`,
      [trimJson(data, MAX_RESULT_BYTES), nextRunAt, now, now, job.id],
    );
    return;
  }
  await exec(`UPDATE scheduled_jobs SET status='succeeded', result=?, last_error=NULL, lease_until=NULL, updated_at=?, completed_at=?
      WHERE id=?`,
    [trimJson(data, MAX_RESULT_BYTES), now, now, job.id],
  );
}

async function failJob(job: ScheduledJob, error: unknown): Promise<void> {
  const now = Date.now();
  const message = error instanceof Error ? error.message : String(error);
  const attempts = job.attempts;
  if (attempts >= job.maxAttempts) {
    await exec(`UPDATE scheduled_jobs SET status='failed', last_error=?, lease_until=NULL, updated_at=?, completed_at=? WHERE id=?`,
      [message.slice(0, MAX_ERROR_BYTES), now, now, job.id],
    );
    return;
  }
  const backoffMs = Math.min(60_000 * Math.pow(2, Math.max(attempts - 1, 0)), 3_600_000);
  await exec(`UPDATE scheduled_jobs SET status='pending', last_error=?, lease_until=NULL, next_run_at=?, updated_at=? WHERE id=?`,
    [message.slice(0, MAX_ERROR_BYTES), now + backoffMs, now, job.id],
  );
}

async function resolveUserEmail(userId: string): Promise<{ email: string; name: string } | null> {
  const rows = await withRetry(() => db.select().from(schema.user).where(eq(schema.user.id, userId)).limit(1));
  if (rows.length === 0 || !rows[0].email) return null;
  return { email: rows[0].email, name: rows[0].name || rows[0].email.split('@')[0] };
}

async function executeScheduledJob(job: ScheduledJob): Promise<unknown> {
  const params = job.params || {};

  if (job.toolId === 'agent.run') {
    const prompt = String(params.prompt || '').trim();
    if (!prompt) throw new Error('agent.run requires a prompt.');
    const { runAgentTask } = await import('@/lib/ai/agent-scheduler');
    const result = await runAgentTask({
      actor: { userId: job.userId, kind: 'session', scopes: ['*'] },
      prompt,
      workspaceId: params.workspaceId ? String(params.workspaceId) : null,
      workspaceName: params.workspaceName ? String(params.workspaceName) : null,
      context: params.context ? String(params.context) : undefined,
      model: params.model ? String(params.model) : undefined,
      createIdeaOnComplete: params.createIdeaOnComplete === true,
      createGoalOnComplete: params.createGoalOnComplete === true,
    });
    if (!result.success) throw new Error(result.error || 'Agent task failed.');
    return { output: result.output, summary: result.summary, provider: result.provider };
  }

  if (job.toolId === 'notify.email') {
    const recipient = await resolveUserEmail(job.userId);
    if (!recipient) throw new Error('No email address on file for this account.');
    const { buildEmailHtml } = await import('@/lib/email/renderer');
    const { sendLoopsEmail } = await import('@/lib/email/loops');
    const subject = String(params.subject || `Scheduled update from ${BRAND}`).slice(0, 180);
    const body = String(params.body || params.message || '').slice(0, 20_000);
    if (!body) throw new Error('notify.email requires a body.');
    const html = buildEmailHtml({
      recipientName: recipient.name,
      sourceApp: 'accounts',
      eventType: 'feature_announcement',
      title: subject,
      body,
      ctaText: String(params.ctaText || `Open ${BRAND}`),
      ctaUrl: String(params.ctaUrl || 'https://kylrix.space/accounts'),
    });
    const sent = await sendLoopsEmail({
      to: recipient.email,
      subject,
      html,
      title: subject,
      recipientName: recipient.name,
      paragraphs: [body],
      ctaText: String(params.ctaText || `Open ${BRAND}`),
      ctaUrl: String(params.ctaUrl || 'https://kylrix.space/accounts'),
      footerLabel: 'Scheduled Update',
    });
    if (!sent.success) throw new Error(sent.error || 'Email send failed.');
    return { messageId: sent.messageId || null };
  }

  if (job.toolId === 'notify.telegram') {
    const { dispatchTelegramNotification } = await import('@/lib/services/internal/telegram-dispatch');
    const { escapeTelegramHtml } = await import('@/lib/email/renderer');
    const text = escapeTelegramHtml(String(params.text || params.body || params.message || ''));
    if (!text) throw new Error('notify.telegram requires text.');
    const delivered = await dispatchTelegramNotification(job.userId, text);
    if (!delivered) throw new Error('Telegram is not connected or delivery failed.');
    return { delivered: true };
  }

  if (job.toolId === 'notify.user') {
    const { notifyUser } = await import('@/lib/services/internal/notify-user');
    const result = await notifyUser({
      userId: job.userId,
      title: String(params.title || `${BRAND} update`).slice(0, 180),
      body: String(params.body || params.message || '').slice(0, 8000),
      type: String(params.type || 'scheduled').slice(0, 64),
      ctaUrl: params.ctaUrl ? String(params.ctaUrl) : null,
      ctaText: params.ctaText ? String(params.ctaText) : null,
    });
    if (result.delivered === 'none') {
      throw new Error(result.attempts.map((attempt) => `${attempt.channel}: ${attempt.error || 'failed'}`).join('; ') || 'Notification delivery failed.');
    }
    return result;
  }

  if (job.toolId === 'flow.run') {
    const flowId = String(params.flowId || '').trim();
    if (!flowId) throw new Error('flow.run requires a flowId.');
    const { runServerFlow } = await import('@/lib/flows/runtime-server');
    const result = await runServerFlow({
      userId: job.userId,
      surface: 'api',
      flowId,
      trigger: 'schedule',
      workspaceId: params.workspaceId ? String(params.workspaceId) : null,
    });
    if (!result.ran) throw new Error(result.reason || `Flow ${flowId} did not run.`);
    return { flowId, ran: true };
  }

  const { toolRegistry } = await import('@/lib/tools/registry');
  const result = await toolRegistry.executeTool(job.toolId, params, {
    userId: job.userId,
    actorUserId: job.userId,
  });
  if (!result.success) throw new Error(result.error || `Tool ${job.toolId} failed.`);
  return result.data ?? null;
}

export async function runDueScheduledJobs(options: { limit?: number; budgetMs?: number } = {}): Promise<{
  leased: number;
  executed: number;
  failed: number;
  released: number;
}> {
  const limit = Math.min(Math.max(Math.floor(options.limit || 8), 1), 25);
  const budgetMs = Math.min(Math.max(Math.floor(options.budgetMs || 40_000), 1_000), 55_000);
  const now = Date.now();

  const lease = await exec(`UPDATE scheduled_jobs
      SET status='running', lease_until=?, attempts=attempts+1, updated_at=?
      WHERE id IN (
        SELECT id FROM scheduled_jobs
        WHERE status='pending' AND next_run_at<=? AND (lease_until IS NULL OR lease_until<?)
        ORDER BY next_run_at ASC LIMIT ?
      )
      RETURNING *`,
    [now + LEASE_MS, now, now, now, limit],
  );

  const leasedRows = lease.rows.map((row) => parseRow(row as unknown as Record<string, unknown>));
  const started = Date.now();
  let executed = 0;
  let failed = 0;
  const pendingIds: string[] = [];

  for (let i = 0; i < leasedRows.length; i += 1) {
    if (Date.now() - started > budgetMs) {
      pendingIds.push(...leasedRows.slice(i).map((row) => row.id));
      break;
    }
    const job = leasedRows[i];
    try {
      const data = await executeScheduledJob(job);
      await completeJob(job, data);
      executed += 1;
    } catch (error) {
      console.warn(`[scheduler] job ${job.id} (${job.toolId}) failed:`, error);
      await failJob(job, error);
      failed += 1;
    }
  }

  let released = 0;
  if (pendingIds.length > 0) {
    const nowRelease = Date.now();
    const placeholders = pendingIds.map(() => '?').join(',');
    const res = await exec(
      `UPDATE scheduled_jobs SET status='pending', lease_until=NULL, updated_at=? WHERE id IN (${placeholders}) AND status='running'`,
      [nowRelease, ...pendingIds],
    );
    released = Number(res.rowsAffected || 0);
  }

  try {
    await exec(`DELETE FROM scheduled_jobs WHERE id IN (
        SELECT id FROM scheduled_jobs
        WHERE status IN ('succeeded','cancelled','failed') AND updated_at < ?
        LIMIT 100
      )`,
      [now - RETENTION_MS],
    );
  } catch {}

  return { leased: leasedRows.length, executed, failed, released };
}

export async function getScheduledJob(userId: string, jobId: string): Promise<ScheduledJob | null> {
  const rows = await withRetry(() =>
    db
      .select()
      .from(schema.scheduledJobs)
      .where(and(eq(schema.scheduledJobs.id, String(jobId)), eq(schema.scheduledJobs.userId, String(userId))))
      .limit(1),
  );
  return rows.length > 0 ? mapDrizzleRow(rows[0]) : null;
}
