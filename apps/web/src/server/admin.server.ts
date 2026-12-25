import { ulid } from '@kylrix/protocol'
import { createServerFn, createServerOnlyFn } from '@tanstack/react-start'
import { getRequestHeaders } from '@tanstack/react-start/server'
import { desc, eq, inArray } from 'drizzle-orm'
import type { JsonObject } from '../lib/json-value'
import { auth } from './auth'
import { db, ensureDatabaseReady, schema } from './db/client'
import { appBaseUrl, appUrl, isLoopsConfigured, sendLoopsEmail } from './email'
import {
  DEFAULT_EMAIL_TEMPLATE,
  DEFAULT_EMAIL_TEMPLATE_ID,
  buildAdminEmailLmx,
  normalizeAdminEmailUsername,
  resolveAdminEmailFromLocalPart,
} from '../lib/admin-email'
import type {
  AdminEmailCampaignPreviewResult,
  AdminEmailCampaignRenderResult,
  AdminEmailCampaignSyncResult,
  AdminEmailContactProperty,
  AdminEmailContactSyncEntry,
  AdminEmailContactSyncResult,
  AdminEmailLoopsStatus,
  AdminEmailMailingList,
  AdminEmailRecipient,
  AdminEmailRecipientList,
  AdminEmailSendEntry,
  AdminEmailSendResult,
  AdminEmailTemplate,
  AdminEmailTemplateDeleteResult,
} from '../lib/admin-email'
import {
  createLoopsCampaign,
  createLoopsMailingList,
  createLoopsTransactionalEmail,
  deleteLoopsCampaign,
  ensureLoopsContactProperty,
  ensureLoopsTransactionalDraft,
  getLoopsCampaign,
  getLoopsEmailMessage,
  listLoopsContactProperties,
  listLoopsMailingLists,
  previewLoopsEmailMessage,
  publishLoopsTransactionalEmail,
  renderLoopsEmailMessage,
  sendLoopsTransactionalEmail,
  updateLoopsCampaign,
  updateLoopsEmailMessage,
  upsertLoopsContact,
} from './loops-content.server'
import { auditRequestMetaFromHeaders, queryAuditLogs, recordAuditEvent } from './audit'
import type { AuditLogEntry, AuditQueryResult } from './audit'
import {
  assertPersonalAdminActor,
  isAdminAccount,
  isEmailInAdminList,
  requireAdminUser,
  validateAdminAuditInput,
} from './admin-audit'
import type { AdminAuditActor } from './admin-audit'
import { runAgentCompletion } from './agent-runner'
import { normalizePlanMonths } from './billing/period'
import { decryptAtRestValue } from './at-rest'

export type AdminSession = {
  id: string
  name: string
  email: string
  emailVerified: boolean
}

async function loadSessionUser(): Promise<AdminSession | null> {
  try {
    const session = await auth.api.getSession({ headers: getRequestHeaders() })
    if (!session?.user.id) return null
    return {
      id: session.user.id,
      name: session.user.name || session.user.email || 'Admin',
      email: session.user.email || '',
      emailVerified: Boolean(session.user.emailVerified),
    }
  } catch {
    return null
  }
}

function assertSameOriginAdminRequest(): void {
  const headers = getRequestHeaders()
  if (headers.get('sec-fetch-site') === 'cross-site') {
    throw new Error('Forbidden: cross-site admin request')
  }
  const origin = headers.get('origin')
  if (!origin) return
  if (origin === 'null') throw new Error('Forbidden: invalid admin request origin')
  let originHost = ''
  try {
    originHost = new URL(origin).host.toLowerCase()
  } catch {
    throw new Error('Forbidden: invalid admin request origin')
  }
  const hostHeader = headers.get('x-forwarded-host') || headers.get('host') || ''
  const expectedHost = hostHeader.split(',')[0]?.trim().toLowerCase() || ''
  if (expectedHost && originHost !== expectedHost) {
    throw new Error('Forbidden: cross-origin admin request')
  }
}

const adminRateBuckets = new Map<string, { count: number; resetAt: number }>()

function enforceAdminRateLimit(
  adminId: string,
  bucket: string,
  limit: number,
  windowMs = 60_000,
): void {
  const key = `${adminId}:${bucket}`
  const now = Date.now()
  const existing = adminRateBuckets.get(key)
  if (!existing || existing.resetAt <= now) {
    adminRateBuckets.set(key, { count: 1, resetAt: now + windowMs })
    if (adminRateBuckets.size > 500) {
      for (const [entryKey, entry] of adminRateBuckets) {
        if (entry.resetAt <= now) adminRateBuckets.delete(entryKey)
      }
    }
    return
  }
  if (existing.count >= limit) {
    throw new Error('Too many admin requests. Please wait a moment and try again.')
  }
  existing.count += 1
}

async function recordAdminAudit(
  admin: AdminSession,
  action: string,
  options: {
    status?: string
    resourceType?: string
    resourceId?: string | null
    metadata?: JsonObject | null
    source?: string
    path?: string
    method?: string
  } = {},
): Promise<void> {
  const requestMeta = auditRequestMetaFromHeaders(getRequestHeaders(), null, options.path ?? '/admin')
  await recordAuditEvent({
    accountUserId: admin.id,
    actorUserId: admin.id,
    actorEmail: admin.email,
    actorType: 'admin',
    actorId: admin.id,
    onBehalfOfUserId: null,
    action,
    resourceType: options.resourceType ?? 'admin',
    resourceId: options.resourceId ?? null,
    status: options.status ?? 'success',
    source: options.source ?? 'web',
    method: options.method ?? requestMeta.method,
    path: options.path ?? requestMeta.path,
    ip: requestMeta.ip,
    userAgent: requestMeta.userAgent,
    metadata: options.metadata ?? null,
  })
}

type AdminOperationContext = {
  source: 'web' | 'api' | 'mcp'
  path?: string
  method?: string
}

function auditContextOptions(context: AdminOperationContext) {
  return { source: context.source, path: context.path, method: context.method }
}

async function requirePersonalAdmin(
  actor: AdminAuditActor,
  source: 'api' | 'mcp',
): Promise<AdminSession> {
  await assertPersonalAdminActor(actor, source)
  const user = await requireAdminUser(actor.userId, source)
  return { id: user.id, name: user.email, email: user.email, emailVerified: Boolean(user.emailVerified) }
}

export type AdminGateResult =
  | { state: 'unauthenticated' }
  | { state: 'forbidden' }
  | { state: 'admin'; admin: { id: string; name: string; email: string } }

/**
 * Session is resolved before the ADMINS allowlist is ever read. Unauthenticated
 * requests never touch the admin environment variable.
 */
export const __serverFn_getAdminGate_handler = async (): Promise<AdminGateResult> => {
    const user = await loadSessionUser()
    if (!user) return { state: 'unauthenticated' }
    if (
      !isAdminAccount({
        userId: user.id,
        email: user.email,
        emailVerified: user.emailVerified,
      })
    ) {
      await recordAdminAudit(user, 'admin.access.denied', {
        status: 'denied',
        metadata: {
          reason: isEmailInAdminList(user.email)
            ? 'admin_email_not_verified'
            : 'email_not_in_admins_allowlist',
        },
      })
      return { state: 'forbidden' }
    }
    await recordAdminAudit(user, 'admin.access', {
      metadata: { surface: '/admin' },
    })
    return { state: 'admin', admin: user }
  }
export const getAdminGate = createServerFn({ method: 'GET' }).handler(__serverFn_getAdminGate_handler)

async function requireAdmin(): Promise<AdminSession> {
  assertSameOriginAdminRequest()
  const user = await loadSessionUser()
  if (!user) throw new Error('Unauthorized')
  if (
    !isAdminAccount({
      userId: user.id,
      email: user.email,
      emailVerified: user.emailVerified,
    })
  ) {
    await recordAdminAudit(user, 'admin.access.denied', {
      status: 'denied',
      metadata: {
        reason: isEmailInAdminList(user.email)
          ? 'admin_email_not_verified'
          : 'email_not_in_admins_allowlist',
      },
    })
    throw new Error('Forbidden: admin privileges required')
  }
  return user
}

async function queryRows(
  sql: string,
  args: Array<string | number | null> = [],
): Promise<Array<Record<string, unknown>>> {
  try {
    const result =
      args.length > 0
        ? await db.$client.execute({ sql, args })
        : await db.$client.execute(sql)
    return result.rows
  } catch {
    return []
  }
}

async function scalar(
  sql: string,
  args: Array<string | number | null> = [],
): Promise<number> {
  const rows = await queryRows(sql, args)
  if (rows.length === 0) return 0
  return Number(Object.values(rows[0])[0]) || 0
}

const CREATED_SECONDS_SQL = `CAST(CASE
  WHEN typeof(created_at) IN ('integer', 'real') OR created_at GLOB '[0-9]*'
    THEN CASE WHEN CAST(created_at AS INTEGER) > 100000000000 THEN CAST(created_at AS INTEGER) / 1000 ELSE CAST(created_at AS INTEGER) END
  ELSE strftime('%s', created_at)
END AS INTEGER)`

const AMOUNT_SQL = `COALESCE(amount, CAST(NULLIF(REPLACE(COALESCE(amount_usd, ''), '$', '') AS REAL), 0))`
const COMPLETED_STATUS_SQL = `LOWER(COALESCE(status, '')) IN ('completed', 'paid', 'succeeded', 'success')`
const PENDING_STATUS_SQL = `LOWER(COALESCE(status, '')) IN ('pending', 'processing')`
const FAILED_STATUS_SQL = `LOWER(COALESCE(status, '')) IN ('failed', 'error', 'cancelled', 'canceled', 'expired')`
const REFUNDED_STATUS_SQL = `LOWER(COALESCE(status, '')) IN ('refunded', 'disputed', 'chargeback')`
const CARD_PROVIDER_SQL = `(LOWER(COALESCE(provider, '')) LIKE '%bachs%' OR LOWER(COALESCE(provider, '')) LIKE '%card%')`
const CRYPTO_PROVIDER_SQL = `(LOWER(COALESCE(provider, '')) LIKE '%blockbee%' OR LOWER(COALESCE(provider, '')) LIKE '%kelviq%' OR LOWER(COALESCE(provider, '')) = 'crypto')`
const WEBHOOK_FAILED_SQL = `LOWER(COALESCE(status, '')) IN ('failed', 'signature_failed', 'error')`

function pad(value: number): string {
  return String(value).padStart(2, '0')
}

function isoDayUtc(offsetDays: number): string {
  const date = new Date()
  date.setUTCDate(date.getUTCDate() + offsetDays)
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`
}

function formatRecentDate(raw: unknown): string {
  if (raw === null || raw === undefined || raw === '') return new Date().toISOString()
  const text = String(raw)
  if (/^\d+(\.\d+)?$/.test(text)) {
    const value = Number(text)
    const ms = value > 100_000_000_000 ? value : value * 1000
    const date = new Date(ms)
    if (Number.isFinite(date.getTime())) return date.toISOString()
  }
  const parsed = new Date(text)
  if (Number.isFinite(parsed.getTime())) return parsed.toISOString()
  const asNumber = Number(text)
  if (Number.isFinite(asNumber)) {
    const date = new Date(asNumber > 100_000_000_000 ? asNumber : asNumber * 1000)
    if (Number.isFinite(date.getTime())) return date.toISOString()
  }
  return new Date().toISOString()
}

function parseRecord(raw: string | null | undefined): JsonObject {
  if (typeof raw !== 'string' || !raw.trim()) return {}
  try {
    const parsed: unknown = JSON.parse(raw)
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as JsonObject)
      : {}
  } catch {
    return {}
  }
}

function decryptRawText(value: unknown): string | null {
  if (value == null) return null
  const raw = String(value)
  if (!raw) return null
  return decryptAtRestValue(raw)
}

function decryptRawRecord(value: unknown): JsonObject {
  const decrypted = decryptRawText(value)
  return decrypted ? parseRecord(decrypted) : {}
}

function asString(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null
}

function parseAmount(amount: unknown, amountUsd: unknown): number {
  const direct = Number(amount)
  if (Number.isFinite(direct) && direct > 0) return direct
  const cleaned = String(amountUsd || '').replace(/[^0-9.-]/g, '')
  const parsed = Number(cleaned)
  return Number.isFinite(parsed) ? parsed : 0
}

function roundUsd(value: number): number {
  return Math.round((Number.isFinite(value) ? value : 0) * 100) / 100
}

export type AdminAnalyticsDay = {
  date: string
  name: string
  users: number
  transactions: number
  revenueUsd: number
}

export type AdminStats = {
  totalUsers: number
  newUsers7d: number
  newUsers30d: number
  activeSessions: number
  workspaces: number
  workspaceObjects: number
  workspaceMembers: number
  notes: number
  ideas: number
  goals: number
  events: number
  forms: number
  vaultItems: number
  totpSecrets: number
  workflows: number
  threads: number
  threadMessages: number
  comments: number
  tags: number
  apiRequestsToday: number
  apiKeysActive: number
  auditEvents24h: number
  securityEvents24h: number
  tokenSecurityEvents24h: number
  lockedAccounts: number
  proUsers: number
  teamsUsers: number
  paidUsers: number
  contributorUsers: number
  transactionsTotal: number
  transactionsCompleted: number
  transactionsPending: number
  transactionsFailed: number
  transactionsRefunded: number
  cardTransactions: number
  cryptoTransactions: number
  otherProviderTransactions: number
  revenueUsd: number
  revenue7dUsd: number
  revenue30dUsd: number
  activeSubscriptions: number
  webhooksTotal: number
  webhooks24h: number
  webhookFailures24h: number
  webhookFailures7d: number
  lastWebhookAt: string | null
  couponsActive: number
  couponsRedeemed: number
  sponsorshipsTotal: number
  sponsorshipsUsd: number
  publicVaultReports: number
  recentUsers: Array<{ id: string; name: string; email: string; date: string }>
  recentTransactions: Array<{
    id: string
    paymentId: string
    userEmail: string
    plan: string
    amountUsd: number
    status: string
    provider: string
    date: string
  }>
  analytics: AdminAnalyticsDay[]
  generatedAt: string
}

async function collectAdminStats(): Promise<AdminStats> {
  const nowSec = Math.floor(Date.now() / 1000)
  const since7d = nowSec - 7 * 86_400
  const since30d = nowSec - 30 * 86_400
  const activeSubscriptionRows = await db
    .select({
      userId: schema.subscriptions.userId,
      plan: schema.subscriptions.plan,
      tier: schema.subscriptions.tier,
      status: schema.subscriptions.status,
      metadata: schema.subscriptions.metadata,
    })
    .from(schema.subscriptions)
    .where(eq(schema.subscriptions.status, 'active'))
    .limit(20_000)
  const nonContributorSubscriptionRows = activeSubscriptionRows.filter(
    (row) => !String(row.metadata || '').includes('contributorGrant'),
  )
  const planLabel = (row: (typeof activeSubscriptionRows)[number]) =>
    String(row.plan || row.tier || '').toUpperCase()
  const proUsersCount = new Set(
    nonContributorSubscriptionRows
      .filter((row) => planLabel(row) === 'PRO')
      .map((row) => row.userId),
  ).size
  const paidUsersCount = new Set(
    nonContributorSubscriptionRows
      .filter((row) => ['PRO', 'TEAMS', 'ORG', 'LIFETIME'].includes(planLabel(row)))
      .map((row) => row.userId),
  ).size

  const counts = await Promise.all([
    scalar('SELECT COUNT(*) FROM user'),
    scalar(
      `SELECT COUNT(*) FROM (SELECT ${CREATED_SECONDS_SQL} AS created_s FROM user) WHERE created_s >= ${since7d}`,
    ),
    scalar(
      `SELECT COUNT(*) FROM (SELECT ${CREATED_SECONDS_SQL} AS created_s FROM user) WHERE created_s >= ${since30d}`,
    ),
    scalar(`SELECT COUNT(*) FROM session WHERE expires_at > ${nowSec}`),
    scalar('SELECT COUNT(*) FROM workspaces'),
    scalar('SELECT COUNT(*) FROM workspace_objects'),
    scalar('SELECT COUNT(*) FROM workspace_members'),
    scalar('SELECT COUNT(*) FROM ideas'),
    scalar('SELECT COUNT(*) FROM goals'),
    scalar('SELECT COUNT(*) FROM events'),
    scalar('SELECT COUNT(*) FROM forms'),
    scalar('SELECT COUNT(*) FROM vault_items'),
    scalar('SELECT COUNT(*) FROM totp_secrets'),
    scalar('SELECT COUNT(*) FROM workflows'),
    scalar('SELECT COUNT(*) FROM threads'),
    scalar('SELECT COUNT(*) FROM thread_messages'),
    scalar('SELECT COUNT(*) FROM comments'),
    scalar('SELECT COUNT(*) FROM tags'),
    scalar(
      `SELECT COALESCE(SUM(hour_count), 0) FROM api_user_rate_state WHERE hour_key = strftime('%Y%m%d', 'now')`,
    ),
    scalar(`SELECT COUNT(*) FROM api_keys WHERE COALESCE(enabled, 1) = 1`),
    scalar(
      `SELECT COUNT(*) FROM team_audit_logs WHERE datetime(created_at) >= datetime('now', '-1 day')`,
    ),
    scalar(
      `SELECT COUNT(*) FROM security_logs WHERE datetime(created_at) >= datetime('now', '-1 day')`,
    ),
    scalar(
      `SELECT COUNT(*) FROM token_security_events WHERE datetime(created_at) >= datetime('now', '-1 day')`,
    ),
    scalar(`SELECT COUNT(*) FROM account_lockdowns`),
    Promise.resolve(proUsersCount),
    scalar(
      `SELECT COUNT(DISTINCT user_id) FROM subscriptions WHERE UPPER(COALESCE(NULLIF(plan, ''), tier)) IN ('TEAMS', 'ORG') AND status = 'active'`,
    ),
    Promise.resolve(paidUsersCount),
    scalar(`SELECT COUNT(*) FROM user WHERE COALESCE(is_contributor, 0) = 1`),
    scalar('SELECT COUNT(*) FROM billing_transactions'),
    scalar(
      `SELECT COUNT(*) FROM billing_transactions WHERE ${COMPLETED_STATUS_SQL}`,
    ),
    scalar(
      `SELECT COUNT(*) FROM billing_transactions WHERE ${PENDING_STATUS_SQL}`,
    ),
    scalar(
      `SELECT COUNT(*) FROM billing_transactions WHERE ${FAILED_STATUS_SQL}`,
    ),
    scalar(
      `SELECT COUNT(*) FROM billing_transactions WHERE ${REFUNDED_STATUS_SQL}`,
    ),
    scalar(
      `SELECT COUNT(*) FROM billing_transactions WHERE ${CARD_PROVIDER_SQL}`,
    ),
    scalar(
      `SELECT COUNT(*) FROM billing_transactions WHERE ${CRYPTO_PROVIDER_SQL}`,
    ),
    scalar(
      `SELECT COUNT(*) FROM billing_transactions WHERE NOT ${CARD_PROVIDER_SQL} AND NOT ${CRYPTO_PROVIDER_SQL}`,
    ),
    scalar(
      `SELECT COALESCE(SUM(${AMOUNT_SQL}), 0) FROM billing_transactions WHERE ${COMPLETED_STATUS_SQL}`,
    ),
    scalar(
      `SELECT COALESCE(SUM(rev), 0) FROM (SELECT (${AMOUNT_SQL}) AS rev, status, ${CREATED_SECONDS_SQL} AS created_s FROM billing_transactions) WHERE ${COMPLETED_STATUS_SQL} AND created_s >= ${since7d}`,
    ),
    scalar(
      `SELECT COALESCE(SUM(rev), 0) FROM (SELECT (${AMOUNT_SQL}) AS rev, status, ${CREATED_SECONDS_SQL} AS created_s FROM billing_transactions) WHERE ${COMPLETED_STATUS_SQL} AND created_s >= ${since30d}`,
    ),
    scalar(
      `SELECT COUNT(*) FROM subscriptions WHERE LOWER(COALESCE(status, '')) = 'active'`,
    ),
    scalar('SELECT COUNT(*) FROM billing_webhook_logs'),
    scalar(
      `SELECT COUNT(*) FROM billing_webhook_logs WHERE datetime(created_at) >= datetime('now', '-1 day')`,
    ),
    scalar(
      `SELECT COUNT(*) FROM billing_webhook_logs WHERE ${WEBHOOK_FAILED_SQL} AND datetime(created_at) >= datetime('now', '-1 day')`,
    ),
    scalar(
      `SELECT COUNT(*) FROM billing_webhook_logs WHERE ${WEBHOOK_FAILED_SQL} AND datetime(created_at) >= datetime('now', '-7 day')`,
    ),
    scalar(
      `SELECT COUNT(*) FROM coupons WHERE LOWER(COALESCE(status, 'active')) = 'active'`,
    ),
    scalar(
      `SELECT COALESCE(SUM(COALESCE(redemption_count, used_count, 0)), 0) FROM coupons`,
    ),
    scalar('SELECT COUNT(*) FROM sponsorships'),
    scalar(`SELECT COALESCE(SUM(CAST(NULLIF(amount, '') AS REAL)), 0) FROM sponsorships`),
    scalar(
      `SELECT COUNT(*) FROM public_vault_reports WHERE datetime(created_at) >= datetime('now', '-7 day')`,
    ),
  ])

  const [
    recentRows,
    recentTransactionRows,
    analyticsRows,
    transactionAnalyticsRows,
    lastWebhookRows,
  ] = await Promise.all([
    queryRows(
      `SELECT id, name, email, ${CREATED_SECONDS_SQL} AS created_s FROM user ORDER BY created_s DESC LIMIT 8`,
    ),
    queryRows(
      `SELECT t.id, t.payment_id, t.plan, t.amount, t.amount_usd, t.status, t.provider, t.created_at, u.email AS user_email
       FROM billing_transactions t LEFT JOIN user u ON u.id = t.user_id
       ORDER BY t.created_at DESC LIMIT 8`,
    ),
    queryRows(
      `SELECT date(created_s, 'unixepoch') AS day, COUNT(*) AS count FROM (
         SELECT ${CREATED_SECONDS_SQL} AS created_s FROM user
       ) WHERE created_s >= ${nowSec - 13 * 86_400} GROUP BY day ORDER BY day ASC`,
    ),
    queryRows(
      `SELECT date(created_s, 'unixepoch') AS day, COUNT(*) AS count, SUM(revenue) AS revenue FROM (
         SELECT ${CREATED_SECONDS_SQL} AS created_s, ${AMOUNT_SQL} AS revenue, status FROM billing_transactions
       ) WHERE ${COMPLETED_STATUS_SQL} AND created_s >= ${nowSec - 13 * 86_400} GROUP BY day ORDER BY day ASC`,
    ),
    queryRows(
      `SELECT MAX(created_at) AS latest FROM billing_webhook_logs`,
    ),
  ])

  const recentUsers = recentRows.map((row) => ({
    id: String(row.id || ''),
    name: String(row.name || 'User'),
    email: String(row.email || ''),
    date: formatRecentDate(row.created_s),
  }))

  const recentTransactions = recentTransactionRows.map((row) => ({
    id: String(row.id || ''),
    paymentId: String(row.payment_id || ''),
    userEmail: String(row.user_email || ''),
    plan: String(row.plan || ''),
    amountUsd: roundUsd(parseAmount(row.amount, row.amount_usd)),
    status: String(row.status || 'unknown'),
    provider: String(row.provider || ''),
    date: formatRecentDate(row.created_at),
  }))

  const usersByDay = new Map<string, number>()
  for (const row of analyticsRows) {
    usersByDay.set(String(row.day), Number(row.count) || 0)
  }
  const txCountByDay = new Map<string, number>()
  const txRevenueByDay = new Map<string, number>()
  for (const row of transactionAnalyticsRows) {
    const day = String(row.day)
    txCountByDay.set(day, Number(row.count) || 0)
    txRevenueByDay.set(day, Number(row.revenue) || 0)
  }
  const analytics = Array.from({ length: 14 }, (_, index) => {
    const day = isoDayUtc(index - 13)
    return {
      date: day,
      name: new Date(`${day}T00:00:00Z`).toLocaleDateString('en-US', {
        weekday: 'short',
        timeZone: 'UTC',
      }),
      users: usersByDay.get(day) || 0,
      transactions: txCountByDay.get(day) || 0,
      revenueUsd: roundUsd(txRevenueByDay.get(day) || 0),
    }
  })

  const [
    totalUsers,
    newUsers7d,
    newUsers30d,
    activeSessions,
    workspaces,
    workspaceObjects,
    workspaceMembers,
    ideas,
    goals,
    events,
    forms,
    vaultItems,
    totpSecrets,
    workflows,
    threads,
    threadMessages,
    comments,
    tags,
    apiRequestsToday,
    apiKeysActive,
    auditEvents24h,
    securityEvents24h,
    tokenSecurityEvents24h,
    lockedAccounts,
    proUsers,
    teamsUsers,
    paidUsers,
    contributorUsers,
    transactionsTotal,
    transactionsCompleted,
    transactionsPending,
    transactionsFailed,
    transactionsRefunded,
    cardTransactions,
    cryptoTransactions,
    otherProviderTransactions,
    revenueUsd,
    revenue7dUsd,
    revenue30dUsd,
    activeSubscriptions,
    webhooksTotal,
    webhooks24h,
    webhookFailures24h,
    webhookFailures7d,
    couponsActive,
    couponsRedeemed,
    sponsorshipsTotal,
    sponsorshipsUsd,
    publicVaultReports,
  ] = counts

  return {
    totalUsers,
    newUsers7d,
    newUsers30d,
    activeSessions,
    workspaces,
    workspaceObjects,
    workspaceMembers,
    notes: ideas,
    ideas,
    goals,
    events,
    forms,
    vaultItems,
    totpSecrets,
    workflows,
    threads,
    threadMessages,
    comments,
    tags,
    apiRequestsToday,
    apiKeysActive,
    auditEvents24h,
    securityEvents24h,
    tokenSecurityEvents24h,
    lockedAccounts,
    proUsers,
    teamsUsers,
    paidUsers,
    contributorUsers,
    transactionsTotal,
    transactionsCompleted,
    transactionsPending,
    transactionsFailed,
    transactionsRefunded,
    cardTransactions,
    cryptoTransactions,
    otherProviderTransactions,
    revenueUsd: roundUsd(revenueUsd),
    revenue7dUsd: roundUsd(revenue7dUsd),
    revenue30dUsd: roundUsd(revenue30dUsd),
    activeSubscriptions,
    webhooksTotal,
    webhooks24h,
    webhookFailures24h,
    webhookFailures7d,
    lastWebhookAt: lastWebhookRows[0]?.latest
      ? formatRecentDate(lastWebhookRows[0].latest)
      : null,
    couponsActive,
    couponsRedeemed,
    sponsorshipsTotal,
    sponsorshipsUsd: roundUsd(sponsorshipsUsd),
    publicVaultReports,
    recentUsers,
    recentTransactions,
    analytics,
    generatedAt: new Date().toISOString(),
  }
}

export const __serverFn_getAdminStats_handler = async (): Promise<AdminStats> => {
    await requireAdmin()
    return collectAdminStats()
  }
export const getAdminStats = createServerFn({ method: 'GET' }).handler(__serverFn_getAdminStats_handler)

export type AdminUserRow = {
  id: string
  name: string
  email: string
  username: string | null
  status: string
  role: string
  joinDate: string
  emailVerification: boolean
  labels: string[]
}

export type AdminUserListResult = {
  users: AdminUserRow[]
  total: number
  rawTotal: number
  hasMore: boolean
}

type AdminUsersInput = {
  search?: string
  verifiedOnly?: boolean
  limit?: number
}

function validateAdminUsersInput(input: unknown): AdminUsersInput {
  const record =
    typeof input === 'object' && input !== null ? (input as Record<string, unknown>) : {}
  return {
    search: typeof record.search === 'string' ? record.search.slice(0, 200) : '',
    verifiedOnly: record.verifiedOnly === true,
    limit: Number(record.limit) || 100,
  }
}

export const __serverFn_listAdminUsers_validator = validateAdminUsersInput
export const __serverFn_listAdminUsers_handler = async ({ data }: { data: ReturnType<typeof __serverFn_listAdminUsers_validator> }): Promise<AdminUserListResult> => {
    const admin = await requireAdmin()
    return listAdminUsersCore(admin, data, { source: 'web' })
  }
export const listAdminUsers = createServerFn({ method: 'POST' }).validator(__serverFn_listAdminUsers_validator).handler(__serverFn_listAdminUsers_handler)

async function listAdminUsersCore(
  admin: AdminSession,
  data: AdminUsersInput,
  context: AdminOperationContext,
): Promise<AdminUserListResult> {
    const search = String(data.search || '').trim().toLowerCase()
    const verifiedOnly = Boolean(data.verifiedOnly)
    const limit = Math.min(Math.max(Number(data.limit), 1), 200)

    try {
      const where: string[] = []
      const args: Array<string | number> = []
      if (search) {
        const pattern = `%${search}%`
        where.push(
          `(LOWER(COALESCE(id, '')) LIKE ? OR LOWER(COALESCE(name, '')) LIKE ? OR LOWER(COALESCE(email, '')) LIKE ? OR LOWER(COALESCE(username, '')) LIKE ?)`,
        )
        args.push(pattern, pattern, pattern, pattern)
      }
      if (verifiedOnly) {
        where.push(`(COALESCE(email_verified, 0) = 1 OR LOWER(COALESCE(email_verified, '')) = 'true')`)
      }
      const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : ''

      const [countResult, rowsResult] = await Promise.all([
        queryRows(`SELECT COUNT(*) AS total FROM user ${whereSql}`, args),
        queryRows(
          `SELECT id, name, email, username, email_verified, ${CREATED_SECONDS_SQL} AS created_s FROM user ${whereSql} ORDER BY created_s DESC LIMIT ${limit}`,
          args,
        ),
      ])

      const rawTotal = Number(countResult[0]?.total) || 0
      const users = rowsResult.map((row) => ({
        id: String(row.id || ''),
        name: String(row.name || 'Anonymous'),
        email: String(row.email || ''),
        username: row.username ? String(row.username) : null,
        status: 'active',
        role: isAdminAccount({
          userId: String(row.id || ''),
          email: String(row.email || ''),
          emailVerified:
            Boolean(Number(row.email_verified)) || row.email_verified === 'true',
        })
          ? 'admin'
          : 'user',
        joinDate: new Date(formatRecentDate(row.created_s)).toLocaleDateString('en-US', {
          month: 'short',
          day: '2-digit',
          year: 'numeric',
        }),
        emailVerification:
          Boolean(Number(row.email_verified)) || row.email_verified === 'true',
        labels: isAdminAccount({
          userId: String(row.id || ''),
          email: String(row.email || ''),
          emailVerified:
            Boolean(Number(row.email_verified)) || row.email_verified === 'true',
        })
          ? ['admin']
          : [],
      }))

      await recordAdminAudit(admin, 'admin.users.view', {
        ...auditContextOptions(context),
        resourceType: 'admin_users',
        metadata: { search: search || null, verifiedOnly, limit, returned: users.length },
      })

      return {
        users,
        total: users.length,
        rawTotal,
        hasMore: rawTotal > users.length,
      }
    } catch {
      return { users: [], total: 0, rawTotal: 0, hasMore: false }
    }
}

export type AdminCouponRow = {
  id: string
  title: string | null
  note: string | null
  status: string
  discountPercent: number
  redemptionLimit: number
  redemptionCount: number
  targetUserId: string | null
  expiresAt: string | null
  metadata: string | null
  createdAt: string
  createdBy: string
}

function parseCouponMetadata(raw: string | null): Record<string, unknown> {
  return parseRecord(raw)
}

function mapCouponRow(row: typeof schema.coupons.$inferSelect): AdminCouponRow {
  return {
    id: row.id,
    title: row.title,
    note: row.note,
    status: row.status ?? 'active',
    discountPercent: Number(row.discountPercent ?? row.discountPercentage ?? 0),
    redemptionLimit: Number(row.redemptionLimit ?? 1),
    redemptionCount: Number(row.redemptionCount ?? row.usedCount ?? 0),
    targetUserId: row.targetUserId,
    expiresAt: row.expiresAt,
    metadata: row.metadata,
    createdAt: row.createdAt ?? '',
    createdBy: row.createdBy,
  }
}

export const __serverFn_listAdminCoupons_handler = async (): Promise<AdminCouponRow[]> => {
    await requireAdmin()
    return listAdminCouponsCore()
  }
export const listAdminCoupons = createServerFn({ method: 'GET' }).handler(__serverFn_listAdminCoupons_handler)

async function listAdminCouponsCore(): Promise<AdminCouponRow[]> {
  try {
    const rows = await db
      .select()
      .from(schema.coupons)
      .orderBy(desc(schema.coupons.createdAt))
      .limit(500)
    return rows.map(mapCouponRow)
  } catch {
    return []
  }
}

type CreateAdminCouponInput = {
  userIds?: string[]
  discountPercent: number
  status?: string
  expiresAt?: string
  title?: string
  note?: string
  redemptionLimit?: number
  months?: number
  planId?: string
}

function validateCreateCouponInput(input: unknown): CreateAdminCouponInput {
  const record =
    typeof input === 'object' && input !== null ? (input as Record<string, unknown>) : {}
  return {
    userIds: Array.isArray(record.userIds)
      ? record.userIds.map((entry) => String(entry || '').trim()).filter(Boolean).slice(0, 100)
      : [],
    discountPercent: Number(record.discountPercent) || 0,
    status: typeof record.status === 'string' ? record.status.slice(0, 32) : 'active',
    expiresAt: typeof record.expiresAt === 'string' ? record.expiresAt.slice(0, 64) : undefined,
    title: typeof record.title === 'string' ? record.title.slice(0, 200) : undefined,
    note: typeof record.note === 'string' ? record.note.slice(0, 500) : undefined,
    redemptionLimit: Number(record.redemptionLimit) || 1,
    months: Number(record.months) || 1,
    planId: typeof record.planId === 'string' ? record.planId.slice(0, 40) : 'PRO_MONTH',
  }
}

export const __serverFn_createAdminCoupon_validator = validateCreateCouponInput
export const __serverFn_createAdminCoupon_handler = async ({ data }: { data: ReturnType<typeof __serverFn_createAdminCoupon_validator> }): Promise<{ count: number; coupons: AdminCouponRow[] }> => {
    const admin = await requireAdmin()
    return createAdminCouponCore(admin, data, { source: 'web' })
  }
export const createAdminCoupon = createServerFn({ method: 'POST' }).validator(__serverFn_createAdminCoupon_validator).handler(__serverFn_createAdminCoupon_handler)

async function createAdminCouponCore(
  admin: AdminSession,
  data: CreateAdminCouponInput,
  context: AdminOperationContext,
): Promise<{ count: number; coupons: AdminCouponRow[] }> {
    enforceAdminRateLimit(admin.id, 'coupons', 30)
    const targets = data.userIds && data.userIds.length > 0 ? data.userIds : [null]
    const scope = data.userIds && data.userIds.length > 0 ? 'targeted' : 'open'
    const now = new Date().toISOString()
    const planId = String(data.planId || 'PRO_MONTH').trim().toUpperCase()
    const isLifetime = planId.includes('LIFETIME')
    const effectiveMonths = isLifetime
      ? null
      : normalizePlanMonths(planId, Number(data.months))
    const created: AdminCouponRow[] = []
    const status = String(data.status || 'active').toLowerCase()

    for (const targetUserId of targets) {
      const id = ulid()
      const discount = Math.min(Math.max(Number(data.discountPercent) || 0, 0), 100)
      const redemptionLimit = targetUserId ? 1 : Math.max(1, Number(data.redemptionLimit))
      const metadata = JSON.stringify({
        scope,
        source: 'admin.coupons',
        months: effectiveMonths,
        planId,
        isLifetime,
      })
      const row: typeof schema.coupons.$inferInsert = {
        id,
        createdBy: admin.id,
        title: data.title?.trim() || null,
        note: data.note?.trim() || null,
        targetUserId: targetUserId || null,
        status,
        discountPercent: discount,
        discountPercentage: discount,
        redemptionLimit,
        redemptionCount: 0,
        seats: 1,
        expiresAt: isLifetime ? null : data.expiresAt || null,
        metadata,
        createdAt: now,
        updatedAt: now,
        code: id,
        maxUses: redemptionLimit,
        usedCount: 0,
        isActive: 1,
      }
      await db.insert(schema.coupons).values(row)
      created.push({
        id,
        title: row.title ?? null,
        note: row.note ?? null,
        status,
        discountPercent: discount,
        redemptionLimit,
        redemptionCount: 0,
        targetUserId: row.targetUserId ?? null,
        expiresAt: row.expiresAt ?? null,
        metadata,
        createdAt: now,
        createdBy: admin.id,
      })
    }

    await recordAdminAudit(admin, 'admin.coupon.create', {
      ...auditContextOptions(context),
      resourceType: 'coupon',
      metadata: {
        count: created.length,
        scope,
        discountPercent: data.discountPercent,
        planId,
        months: effectiveMonths,
      },
    })

    return { count: created.length, coupons: created }
}

export const __serverFn_revokeAdminCoupon_validator = (input: unknown) => ({
    couponId:
      typeof input === 'object' && input !== null
        ? String((input as Record<string, unknown>).couponId ?? '').slice(0, 120)
        : '',
  })
export const __serverFn_revokeAdminCoupon_handler = async ({ data }: { data: ReturnType<typeof __serverFn_revokeAdminCoupon_validator> }): Promise<{ ok: true }> => {
    const admin = await requireAdmin()
    return revokeAdminCouponCore(admin, data, { source: 'web' })
  }
export const revokeAdminCoupon = createServerFn({ method: 'POST' }).validator(__serverFn_revokeAdminCoupon_validator).handler(__serverFn_revokeAdminCoupon_handler)

async function revokeAdminCouponCore(
  admin: AdminSession,
  data: { couponId: string },
  context: AdminOperationContext,
): Promise<{ ok: true }> {
    enforceAdminRateLimit(admin.id, 'coupons', 60)
    if (!data.couponId) throw new Error('Coupon ID is required')
    await db
      .update(schema.coupons)
      .set({ status: 'revoked', isActive: 0, updatedAt: new Date().toISOString() })
      .where(eq(schema.coupons.id, data.couponId))
    await recordAdminAudit(admin, 'admin.coupon.revoke', {
      ...auditContextOptions(context),
      resourceType: 'coupon',
      resourceId: data.couponId,
    })
    return { ok: true }
}

export const __serverFn_deleteAdminCoupon_validator = (input: unknown) => ({
    couponId:
      typeof input === 'object' && input !== null
        ? String((input as Record<string, unknown>).couponId ?? '').slice(0, 120)
        : '',
  })
export const __serverFn_deleteAdminCoupon_handler = async ({ data }: { data: ReturnType<typeof __serverFn_deleteAdminCoupon_validator> }): Promise<{ ok: true }> => {
    const admin = await requireAdmin()
    return deleteAdminCouponCore(admin, data, { source: 'web' })
  }
export const deleteAdminCoupon = createServerFn({ method: 'POST' }).validator(__serverFn_deleteAdminCoupon_validator).handler(__serverFn_deleteAdminCoupon_handler)

async function deleteAdminCouponCore(
  admin: AdminSession,
  data: { couponId: string },
  context: AdminOperationContext,
): Promise<{ ok: true }> {
    enforceAdminRateLimit(admin.id, 'coupons', 60)
    if (!data.couponId) throw new Error('Coupon ID is required')
    await db.delete(schema.coupons).where(eq(schema.coupons.id, data.couponId))
    await recordAdminAudit(admin, 'admin.coupon.delete', {
      ...auditContextOptions(context),
      resourceType: 'coupon',
      resourceId: data.couponId,
    })
    return { ok: true }
}

export type AdminAuditEntry = AuditLogEntry

export const __serverFn_getAdminAuditLogs_validator = validateAdminAuditInput
export const __serverFn_getAdminAuditLogs_handler = async ({ data }: { data: ReturnType<typeof __serverFn_getAdminAuditLogs_validator> }): Promise<AuditQueryResult> => {
    await requireAdmin()
    try {
      return await queryAuditLogs({
        visibility: { admin: true },
        action: data.action,
        actionPrefix: data.actionPrefix,
        workspaceId: data.workspaceId,
        actorUserId: data.actorUserId,
        onBehalfOfUserId: data.onBehalfOfUserId,
        resourceType: data.resourceType,
        resourceId: data.resourceId,
        status: data.status,
        source: data.source,
        before: data.before,
        beforeId: data.beforeId,
        limit: data.limit,
      })
    } catch {
      return { entries: [], nextCursor: null, nextCursorId: null, hasMore: false }
    }
  }
export const getAdminAuditLogs = createServerFn({ method: 'POST' }).validator(__serverFn_getAdminAuditLogs_validator).handler(__serverFn_getAdminAuditLogs_handler)

const TEMPLATE_SUBJECTS = {
  welcome: 'Your Kylrix account is ready',
  'security-alert': 'Important security update for your account',
  maintenance: 'Scheduled Kylrix maintenance',
  'subscription-update': 'Your Kylrix subscription is active',
} as const

type AdminEmailTemplateId = keyof typeof TEMPLATE_SUBJECTS

const TEMPLATE_BODIES: Record<AdminEmailTemplateId, string> = {
  welcome: 'Your Kylrix account is ready. You can open your workspace and review your account settings at any time.',
  'security-alert':
    'A security event was recorded on your Kylrix account. If this was you, no action is needed. If not, review your active sessions and security settings.',
  maintenance:
    'Kylrix will undergo brief scheduled maintenance. Your data stays safe and synced.',
  'subscription-update':
    'Your Kylrix subscription is active. You can review your plan and billing details in your account settings.',
}

const TEMPLATE_CTAS: Record<AdminEmailTemplateId, { text: string; path: string }> = {
  welcome: { text: 'Open Kylrix', path: '/app' },
  'security-alert': { text: 'Review security settings', path: '/settings?tab=security' },
  maintenance: { text: 'Open Kylrix', path: '/app' },
  'subscription-update': { text: 'Manage billing', path: '/settings?tab=billing' },
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

type SendAdminEmailsInput = {
  recipientIds: string[]
  templateId: AdminEmailTemplateId
}

function resolveAdminEmailTemplateId(value: unknown): AdminEmailTemplateId {
  if (typeof value === 'string' && value in TEMPLATE_SUBJECTS) {
    return value as AdminEmailTemplateId
  }
  return 'welcome'
}

function validateSendAdminEmailsInput(input: unknown): SendAdminEmailsInput {
  const record =
    typeof input === 'object' && input !== null ? (input as Record<string, unknown>) : {}
  return {
    recipientIds: Array.isArray(record.recipientIds)
      ? record.recipientIds
          .map((entry) => String(entry || '').trim())
          .filter(Boolean)
          .slice(0, 100)
      : [],
    templateId: resolveAdminEmailTemplateId(record.templateId),
  }
}

export const __serverFn_sendAdminEmails_validator = validateSendAdminEmailsInput
export const __serverFn_sendAdminEmails_handler = async ({ data }: { data: ReturnType<typeof __serverFn_sendAdminEmails_validator> }): Promise<{ ok: true; sent: number; results: Array<{ email: string; status: string }> }> => {
      const admin = await requireAdmin()
      return sendAdminEmailsCore(admin, data, { source: 'web' })
    }
export const sendAdminEmails = createServerFn({ method: 'POST' }).validator(__serverFn_sendAdminEmails_validator).handler(__serverFn_sendAdminEmails_handler)

async function sendAdminEmailsCore(
  admin: AdminSession,
  data: SendAdminEmailsInput,
  context: AdminOperationContext,
): Promise<{ ok: true; sent: number; results: Array<{ email: string; status: string }> }> {
      enforceAdminRateLimit(admin.id, 'emails', 5)
      if (data.recipientIds.length === 0) throw new Error('Select at least one recipient.')
      const rows = await db
        .select({
          id: schema.user.id,
          name: schema.user.name,
          email: schema.user.email,
          emailVerified: schema.user.emailVerified,
        })
        .from(schema.user)
        .where(inArray(schema.user.id, data.recipientIds))

      const byId = new Map(rows.map((row) => [row.id, row]))
      const recipients = data.recipientIds
        .map((id) => byId.get(id))
        .filter((row): row is (typeof rows)[number] => Boolean(row))
      if (recipients.length === 0) throw new Error('No valid recipients found.')
      const unverified = recipients.find((row) => !row.emailVerified)
      if (unverified) {
        throw new Error(`Email is not verified for ${unverified.email || unverified.id}`)
      }

      const subject = TEMPLATE_SUBJECTS[data.templateId]
      const templateBody = TEMPLATE_BODIES[data.templateId]
      const cta = TEMPLATE_CTAS[data.templateId]
      const ctaUrl = appUrl(cta.path)
      const results: Array<{ email: string; status: string }> = []

      for (const recipient of recipients) {
        const recipientName = recipient.name || recipient.email.split('@')[0]
        const result = await sendLoopsEmail({
          to: recipient.email,
          template: 'notification',
          subject,
          title: subject,
          previewText: templateBody,
          paragraphs: [templateBody],
          ctaText: cta.text,
          ctaUrl,
          recipientName,
        })
        results.push({
          email: recipient.email,
          status: result.success ? 'sent' : result.error || 'failed',
        })
      }

      const sent = results.filter((entry) => entry.status === 'sent').length
      await recordAdminAudit(admin, 'admin.email.send', {
        ...auditContextOptions(context),
        resourceType: 'admin_email',
        metadata: {
          templateId: data.templateId,
          recipientCount: recipients.length,
          sent,
        },
      })

      return { ok: true, sent, results }
}


const ADMIN_EMAIL_TABLES_SQL = [
  `CREATE TABLE IF NOT EXISTS admin_email_templates (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    subject TEXT NOT NULL,
    preview_text TEXT NOT NULL DEFAULT '',
    from_name TEXT NOT NULL DEFAULT '',
    from_email TEXT NOT NULL DEFAULT '',
    reply_to_email TEXT NOT NULL DEFAULT '',
    body TEXT NOT NULL,
    category TEXT NOT NULL DEFAULT 'announcement',
    is_seeded INTEGER NOT NULL DEFAULT 0,
    loops_campaign_id TEXT,
    loops_email_message_id TEXT,
    loops_campaign_url TEXT,
    loops_revision_id TEXT,
    loops_synced_at TEXT,
    created_by TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_admin_email_templates_updated ON admin_email_templates(updated_at)`,
  `CREATE INDEX IF NOT EXISTS idx_admin_email_templates_campaign ON admin_email_templates(loops_campaign_id)`,
  `CREATE TABLE IF NOT EXISTS admin_email_settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
]

let adminEmailTablesPromise: Promise<void> | null = null

async function ensureAdminEmailTables(): Promise<void> {
  if (!adminEmailTablesPromise) {
    adminEmailTablesPromise = (async () => {
      await ensureDatabaseReady()
      for (const statement of ADMIN_EMAIL_TABLES_SQL) {
        await db.$client.execute(statement)
      }
    })().catch((caught) => {
      adminEmailTablesPromise = null
      throw caught
    })
  }
  await adminEmailTablesPromise
}

function mapAdminEmailTemplate(
  row: typeof schema.adminEmailTemplates.$inferSelect,
): AdminEmailTemplate {
  return {
    id: row.id,
    name: row.name,
    description: row.description ?? '',
    subject: row.subject,
    previewText: row.previewText ?? '',
    fromName: row.fromName ?? '',
    fromEmail: row.fromEmail ?? '',
    replyToEmail: row.replyToEmail ?? '',
    body: row.body,
    category: row.category ?? '',
    isSeeded: Boolean(row.isSeeded),
    loopsCampaignId: row.loopsCampaignId ?? null,
    loopsEmailMessageId: row.loopsEmailMessageId ?? null,
    loopsCampaignUrl: row.loopsCampaignUrl ?? null,
    loopsRevisionId: row.loopsRevisionId ?? null,
    loopsSyncedAt: row.loopsSyncedAt ?? null,
    createdBy: row.createdBy ?? null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }
}

async function ensureAdminEmailReady(): Promise<void> {
  await ensureAdminEmailTables()
  const seedKey = 'email_template_seeded'
  const legacySeedKey = 'founder_template_seeded'
  const refreshKey = 'email_template_brand_refresh_v1'
  const copyRefreshKey = 'email_template_copy_refresh_v2'
  const senderRefreshKey = 'email_template_sender_refresh_v3'
  const subjectRefreshKey = 'email_template_subject_refresh_v4'
  const copyRefreshKeyV5 = 'email_template_copy_refresh_v5'
  const copyRefreshKeyV6 = 'email_template_copy_refresh_v6'
  const legacyId = 'tpl_founder_christmas'
  const markers = await db
    .select({ key: schema.adminEmailSettings.key })
    .from(schema.adminEmailSettings)
    .where(
      inArray(schema.adminEmailSettings.key, [
        seedKey,
        legacySeedKey,
        refreshKey,
        copyRefreshKey,
        senderRefreshKey,
        subjectRefreshKey,
        copyRefreshKeyV5,
        copyRefreshKeyV6,
      ]),
    )
  const markerKeys = new Set(markers.map((marker) => marker.key))
  const hasSeed = markerKeys.has(seedKey) || markerKeys.has(legacySeedKey)
  const now = new Date().toISOString()

  if (hasSeed) {
    if (!markerKeys.has(refreshKey)) {
      const legacyRows = await db
        .select()
        .from(schema.adminEmailTemplates)
        .where(eq(schema.adminEmailTemplates.id, legacyId))
        .limit(1)
      const legacy = legacyRows.at(0)
      if (legacy) {
        const targetRows = await db
          .select({ id: schema.adminEmailTemplates.id })
          .from(schema.adminEmailTemplates)
          .where(eq(schema.adminEmailTemplates.id, DEFAULT_EMAIL_TEMPLATE_ID))
          .limit(1)
        const targetId = targetRows.length > 0 ? legacy.id : DEFAULT_EMAIL_TEMPLATE_ID
        const patch: Record<string, unknown> = { updatedAt: now }
        if (legacy.name === 'nath from Kylrix (founder note)') {
          patch.name = DEFAULT_EMAIL_TEMPLATE.name
        }
        if (
          legacy.description ===
          'Founder Christmas note for every Kylrix user. Loops adds the address and unsubscribe footer automatically for campaigns.'
        ) {
          patch.description = DEFAULT_EMAIL_TEMPLATE.description
        }
        if (
          legacy.previewText ===
          'A quick hello from the founder — and the one URL you actually need.'
        ) {
          patch.previewText = DEFAULT_EMAIL_TEMPLATE.previewText
        }
        if (legacy.category === 'founder') patch.category = ''
        if (targetId !== legacy.id) patch.id = targetId
        await db
          .update(schema.adminEmailTemplates)
          .set(patch)
          .where(eq(schema.adminEmailTemplates.id, legacyId))
      }
      await db
        .insert(schema.adminEmailSettings)
        .values([
          { key: refreshKey, value: now, updatedAt: now },
          { key: seedKey, value: now, updatedAt: now },
        ])
        .onConflictDoNothing()
    }
    if (!markerKeys.has(copyRefreshKey)) {
      const seededRows = await db
        .select()
        .from(schema.adminEmailTemplates)
        .where(eq(schema.adminEmailTemplates.id, DEFAULT_EMAIL_TEMPLATE_ID))
        .limit(1)
      const seeded = seededRows.at(0)
      if (seeded) {
        const patch: Record<string, unknown> = {}
        if (seeded.subject === 'nath from Kylrix (yes, an actual email)') {
          patch.subject = DEFAULT_EMAIL_TEMPLATE.subject
        }
        if (
          seeded.previewText ===
          'A quick hello from nath — and the one URL you actually need.'
        ) {
          patch.previewText = DEFAULT_EMAIL_TEMPLATE.previewText
        }
        if (
          seeded.description ===
          'Welcome note for Kylrix users. Sent through Loops transactional email with automatic contact upsert.'
        ) {
          patch.description = DEFAULT_EMAIL_TEMPLATE.description
        }
        if (Object.keys(patch).length > 0) {
          patch.updatedAt = now
          await db
            .update(schema.adminEmailTemplates)
            .set(patch)
            .where(eq(schema.adminEmailTemplates.id, DEFAULT_EMAIL_TEMPLATE_ID))
        }
      }
      await db
        .insert(schema.adminEmailSettings)
        .values({ key: copyRefreshKey, value: now, updatedAt: now })
        .onConflictDoNothing()
    }
    if (!markerKeys.has(senderRefreshKey)) {
      const seededRows = await db
        .select()
        .from(schema.adminEmailTemplates)
        .where(eq(schema.adminEmailTemplates.id, DEFAULT_EMAIL_TEMPLATE_ID))
        .limit(1)
      const seeded = seededRows.at(0)
      if (seeded) {
        const patch: Record<string, unknown> = {}
        if (seeded.name === 'nath from Kylrix') {
          patch.name = DEFAULT_EMAIL_TEMPLATE.name
        }
        if (seeded.fromName === 'nath from Kylrix') {
          patch.fromName = DEFAULT_EMAIL_TEMPLATE.fromName
        }
        if (Object.keys(patch).length > 0) {
          patch.updatedAt = now
          await db
            .update(schema.adminEmailTemplates)
            .set(patch)
            .where(eq(schema.adminEmailTemplates.id, DEFAULT_EMAIL_TEMPLATE_ID))
        }
      }
      await db
        .insert(schema.adminEmailSettings)
        .values({ key: senderRefreshKey, value: now, updatedAt: now })
        .onConflictDoNothing()
    }
    if (!markerKeys.has(subjectRefreshKey)) {
      const seededRows = await db
        .select()
        .from(schema.adminEmailTemplates)
        .where(eq(schema.adminEmailTemplates.id, DEFAULT_EMAIL_TEMPLATE_ID))
        .limit(1)
      const seeded = seededRows.at(0)
      if (seeded && seeded.subject === 'okay, an actual email this time') {
        await db
          .update(schema.adminEmailTemplates)
          .set({ subject: DEFAULT_EMAIL_TEMPLATE.subject, updatedAt: now })
          .where(eq(schema.adminEmailTemplates.id, DEFAULT_EMAIL_TEMPLATE_ID))
      }
      await db
        .insert(schema.adminEmailSettings)
        .values({ key: subjectRefreshKey, value: now, updatedAt: now })
        .onConflictDoNothing()
    }
    if (!markerKeys.has(copyRefreshKeyV5)) {
      const seededRows = await db
        .select()
        .from(schema.adminEmailTemplates)
        .where(eq(schema.adminEmailTemplates.id, DEFAULT_EMAIL_TEMPLATE_ID))
        .limit(1)
      const seeded = seededRows.at(0)
      if (seeded) {
        const patch: Record<string, unknown> = {}
        if (
          seeded.subject === 'my mom thinks I’m a founder now lol' ||
          seeded.subject === 'mom thinks I’m a founder now'
        ) {
          patch.subject = DEFAULT_EMAIL_TEMPLATE.subject
        }
        if (
          seeded.previewText ===
          'A quick hello, the one URL you actually need, and a promise not to make this a habit.'
        ) {
          patch.previewText = DEFAULT_EMAIL_TEMPLATE.previewText
        }
        if (seeded.body.includes('she sounded happy at least')) {
          patch.body = seeded.body.replace(
            'she sounded happy at least',
            'she seemed happy at least',
          )
        }
        if (Object.keys(patch).length > 0) {
          patch.updatedAt = now
          await db
            .update(schema.adminEmailTemplates)
            .set(patch)
            .where(eq(schema.adminEmailTemplates.id, DEFAULT_EMAIL_TEMPLATE_ID))
        }
      }
      await db
        .insert(schema.adminEmailSettings)
        .values({ key: copyRefreshKeyV5, value: now, updatedAt: now })
        .onConflictDoNothing()
    }
    if (!markerKeys.has(copyRefreshKeyV6)) {
      const seededRows = await db
        .select()
        .from(schema.adminEmailTemplates)
        .where(eq(schema.adminEmailTemplates.id, DEFAULT_EMAIL_TEMPLATE_ID))
        .limit(1)
      const seeded = seededRows.at(0)
      if (seeded && /https:\/\/x\.com\/nathfavour(?![\w_])/.test(seeded.body)) {
        await db
          .update(schema.adminEmailTemplates)
          .set({
            body: seeded.body.replace(
              /https:\/\/x\.com\/nathfavour(?![\w_])/g,
              'https://x.com/nathfavour_',
            ),
            updatedAt: now,
          })
          .where(eq(schema.adminEmailTemplates.id, DEFAULT_EMAIL_TEMPLATE_ID))
      }
      await db
        .insert(schema.adminEmailSettings)
        .values({ key: copyRefreshKeyV6, value: now, updatedAt: now })
        .onConflictDoNothing()
    }
    return
  }

  await db
    .insert(schema.adminEmailTemplates)
    .values({
      id: DEFAULT_EMAIL_TEMPLATE_ID,
      name: DEFAULT_EMAIL_TEMPLATE.name,
      description: DEFAULT_EMAIL_TEMPLATE.description,
      subject: DEFAULT_EMAIL_TEMPLATE.subject,
      previewText: DEFAULT_EMAIL_TEMPLATE.previewText,
      fromName: DEFAULT_EMAIL_TEMPLATE.fromName,
      fromEmail: DEFAULT_EMAIL_TEMPLATE.fromEmail,
      replyToEmail: DEFAULT_EMAIL_TEMPLATE.replyToEmail,
      body: DEFAULT_EMAIL_TEMPLATE.body,
      category: DEFAULT_EMAIL_TEMPLATE.category,
      isSeeded: true,
      loopsCampaignId: null,
      loopsEmailMessageId: null,
      loopsCampaignUrl: null,
      loopsRevisionId: null,
      loopsSyncedAt: null,
      createdBy: 'system:seed',
      createdAt: now,
      updatedAt: now,
    })
    .onConflictDoNothing()
  await db
    .insert(schema.adminEmailSettings)
    .values({ key: seedKey, value: now, updatedAt: now })
    .onConflictDoNothing()
}

function emailRecord(input: unknown): Record<string, unknown> {
  return input && typeof input === 'object' && !Array.isArray(input)
    ? (input as Record<string, unknown>)
    : {}
}

function emailText(value: unknown, max: number): string {
  const text =
    typeof value === 'string'
      ? value.trim()
      : value === null || value === undefined
        ? ''
        : String(value).trim()
  return text.slice(0, max)
}

function emailBody(value: unknown): string {
  const body = typeof value === 'string' ? value.trim() : ''
  if (body.length > 50_000) {
    throw new Error('Email body is too long (max 50,000 characters).')
  }
  return body
}

type CreateAdminEmailTemplateInput = {
  name: string
  description: string
  subject: string
  previewText: string
  fromName: string
  fromEmail: string
  replyToEmail: string
  body: string
  category: string
}

function validateCreateAdminEmailTemplateInput(input: unknown): CreateAdminEmailTemplateInput {
  const record = emailRecord(input)
  const name = emailText(record.name, 120)
  if (!name) throw new Error('Template name is required.')
  const subject = emailText(record.subject, 240)
  if (!subject) throw new Error('Email subject is required.')
  const body = emailBody(record.body)
  if (!body) throw new Error('Email body is required.')
  return {
    name,
    description: emailText(record.description, 500),
    subject,
    previewText: emailText(record.previewText, 300),
    fromName: emailText(record.fromName, 120) || 'Kylrix',
    fromEmail: emailText(record.fromEmail, 200) || DEFAULT_EMAIL_TEMPLATE.fromEmail,
    replyToEmail: emailText(record.replyToEmail, 200),
    body,
    category: emailText(record.category, 60),
  }
}

type AdminEmailTemplatePatch = Partial<
  Pick<
    AdminEmailTemplate,
    | 'name'
    | 'description'
    | 'subject'
    | 'previewText'
    | 'fromName'
    | 'fromEmail'
    | 'replyToEmail'
    | 'body'
    | 'category'
  >
>

type UpdateAdminEmailTemplateInput = {
  id: string
  patch: AdminEmailTemplatePatch
}

function templateIdFrom(record: Record<string, unknown>): string {
  return emailText(record.templateId ?? record.id, 120)
}

function validateUpdateAdminEmailTemplateInput(input: unknown): UpdateAdminEmailTemplateInput {
  const record = emailRecord(input)
  const id = templateIdFrom(record)
  if (!id) throw new Error('Template id is required.')
  const patch: AdminEmailTemplatePatch = {}
  if ('name' in record) {
    const name = emailText(record.name, 120)
    if (!name) throw new Error('Template name is required.')
    patch.name = name
  }
  if ('description' in record) patch.description = emailText(record.description, 500)
  if ('subject' in record) {
    const subject = emailText(record.subject, 240)
    if (!subject) throw new Error('Email subject is required.')
    patch.subject = subject
  }
  if ('previewText' in record) patch.previewText = emailText(record.previewText, 300)
  if ('fromName' in record) patch.fromName = emailText(record.fromName, 120)
  if ('fromEmail' in record) patch.fromEmail = emailText(record.fromEmail, 200)
  if ('replyToEmail' in record) patch.replyToEmail = emailText(record.replyToEmail, 200)
  if ('category' in record) {
    patch.category = emailText(record.category, 60)
  }
  if ('body' in record) {
    const body = emailBody(record.body)
    if (!body) throw new Error('Email body is required.')
    patch.body = body
  }
  if (Object.keys(patch).length === 0) {
    throw new Error('No template fields to update.')
  }
  return { id, patch }
}

type DeleteAdminEmailTemplateInput = { id: string }

function validateDeleteAdminEmailTemplateInput(input: unknown): DeleteAdminEmailTemplateInput {
  const id = templateIdFrom(emailRecord(input))
  if (!id) throw new Error('Template id is required.')
  return { id }
}

type ListAdminEmailRecipientsInput = {
  search: string
  verifiedOnly: boolean
  limit: number
  offset: number
}

function validateListAdminEmailRecipientsInput(input: unknown): ListAdminEmailRecipientsInput {
  const record = emailRecord(input)
  const verifiedValue = record.verifiedOnly
  const verifiedOnly =
    verifiedValue === undefined
      ? true
      : !(
          verifiedValue === false ||
          verifiedValue === 'false' ||
          verifiedValue === 0 ||
          verifiedValue === '0'
        )
  return {
    search: emailText(record.search, 200),
    verifiedOnly,
    limit: Math.min(Math.max(Number(record.limit) || 100, 1), 200),
    offset: Math.min(Math.max(Math.floor(Number(record.offset) || 0), 0), 100_000),
  }
}

type SyncAdminEmailContactsInput = {
  recipientIds: string[]
  selectAllMatching: boolean
  excludedRecipientIds: string[]
  mailingListId: string | null
  search: string
  verifiedOnly: boolean
  limit: number
}

function validateSyncAdminEmailContactsInput(input: unknown): SyncAdminEmailContactsInput {
  const record = emailRecord(input)
  const recipients = validateListAdminEmailRecipientsInput(record)
  const recipientIds = Array.isArray(record.recipientIds)
    ? Array.from(
        new Set(
          record.recipientIds
            .map((entry) => emailText(entry, 120))
            .filter(Boolean),
        ),
      ).slice(0, 1000)
    : []
  const excludedRecipientIds = Array.isArray(record.excludedRecipientIds)
    ? Array.from(
        new Set(
          record.excludedRecipientIds
            .map((entry) => emailText(entry, 120))
            .filter(Boolean),
        ),
      ).slice(0, 1000)
    : []
  const selectAllMatching =
    record.selectAllMatching === true || record.selectAllMatching === 'true'
  return {
    recipientIds: selectAllMatching ? [] : recipientIds,
    selectAllMatching,
    excludedRecipientIds: selectAllMatching ? excludedRecipientIds : [],
    mailingListId: emailText(record.mailingListId, 120) || null,
    search: recipients.search,
    verifiedOnly: recipients.verifiedOnly,
    limit: recipients.limit,
  }
}

type SendAdminEmailTemplateInput = SyncAdminEmailContactsInput & {
  templateId: string
}

function validateSendAdminEmailTemplateInput(input: unknown): SendAdminEmailTemplateInput {
  const record = emailRecord(input)
  const templateId = templateIdFrom(record)
  if (!templateId) throw new Error('Template id is required.')
  const selection = validateSyncAdminEmailContactsInput(record)
  if (!selection.selectAllMatching && selection.recipientIds.length === 0) {
    throw new Error('Select at least one recipient to send to.')
  }
  return { ...selection, templateId }
}

type SyncAdminEmailCampaignInput = {
  templateId: string
  mailingListId?: string | null
  campaignName?: string
}

type RenderAdminEmailCampaignInput = {
  templateId: string
  username: string
}

type PreviewAdminEmailCampaignInput = {
  templateId: string
  emails: string[]
  username: string
}

function validateSyncAdminEmailCampaignInput(input: unknown): SyncAdminEmailCampaignInput {
  const record = emailRecord(input)
  const templateId = templateIdFrom(record)
  if (!templateId) throw new Error('Template id is required.')
  const result: SyncAdminEmailCampaignInput = { templateId }
  if ('mailingListId' in record) {
    result.mailingListId = emailText(record.mailingListId, 120) || null
  }
  if ('campaignName' in record) {
    result.campaignName = emailText(record.campaignName, 200) || undefined
  }
  return result
}

type CreateAdminEmailListInput = {
  name: string
  description: string
  isPublic: boolean
}

function validateRenderAdminEmailCampaignInput(
  input: unknown,
): RenderAdminEmailCampaignInput {
  const record = emailRecord(input)
  const templateId = templateIdFrom(record)
  if (!templateId) throw new Error('Template id is required.')
  return {
    templateId,
    username: emailText(record.username, 60) || 'there',
  }
}

function validatePreviewAdminEmailCampaignInput(
  input: unknown,
): PreviewAdminEmailCampaignInput {
  const record = emailRecord(input)
  const templateId = templateIdFrom(record)
  if (!templateId) throw new Error('Template id is required.')
  const rawEmails = Array.isArray(record.emails)
    ? record.emails
    : typeof record.emails === 'string'
      ? record.emails.split(/[\s,;]+/)
      : []
  const emails = Array.from(
    new Set(
      rawEmails
        .map((entry) => emailText(entry, 254).toLowerCase())
        .filter(Boolean),
    ),
  )
  if (emails.length === 0) throw new Error('At least one preview recipient email is required.')
  if (emails.length > 5) throw new Error('Send previews to at most 5 addresses at a time.')
  for (const email of emails) {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new Error(`Invalid preview email address: ${email}`)
    }
  }
  return {
    templateId,
    emails,
    username: emailText(record.username, 60) || 'there',
  }
}

function validateCreateAdminEmailListInput(input: unknown): CreateAdminEmailListInput {
  const record = emailRecord(input)
  const name = emailText(record.name, 255)
  if (!name) throw new Error('Mailing list name is required.')
  return {
    name,
    description: emailText(record.description, 1000),
    isPublic: record.isPublic === true || record.isPublic === 'true',
  }
}

function mapAdminEmailRecipient(row: {
  id: string
  name: string | null
  email: string | null
  username: string | null
  displayUsername: string | null
  emailVerified: boolean | number | string | null
}): AdminEmailRecipient {
  const email = String(row.email ?? '').trim()
  const name = String(row.name ?? '').trim() || 'Anonymous'
  const resolved = normalizeAdminEmailUsername({
    username: row.username,
    displayUsername: row.displayUsername,
    name: row.name,
    email,
  })
  const verified =
    Boolean(Number(row.emailVerified)) ||
    String(row.emailVerified ?? '').toLowerCase() === 'true'
  return {
    id: String(row.id ?? ''),
    name,
    email,
    username: resolved.username,
    usernameSource: resolved.source,
    emailVerified: verified,
  }
}

async function queryAdminEmailRows(
  sql: string,
  args: Array<string | number> = [],
): Promise<Array<Record<string, unknown>>> {
  const result =
    args.length > 0
      ? await db.$client.execute({ sql, args })
      : await db.$client.execute(sql)
  return result.rows
}

async function queryAdminEmailRecipients(
  input: ListAdminEmailRecipientsInput,
): Promise<AdminEmailRecipientList> {
  const search = input.search.trim().toLowerCase()
  const conditions = [`TRIM(COALESCE(email, '')) <> ''`]
  const args: Array<string | number> = []
  if (search) {
    const pattern = `%${search}%`
    conditions.push(
      `(LOWER(COALESCE(id, '')) LIKE ? OR LOWER(COALESCE(name, '')) LIKE ? OR LOWER(COALESCE(email, '')) LIKE ? OR LOWER(COALESCE(username, '')) LIKE ? OR LOWER(COALESCE(display_username, '')) LIKE ?)`,
    )
    args.push(pattern, pattern, pattern, pattern, pattern)
  }
  if (input.verifiedOnly) {
    conditions.push(
      `(COALESCE(email_verified, 0) = 1 OR LOWER(COALESCE(email_verified, '')) = 'true')`,
    )
  }
  const whereSql = `WHERE ${conditions.join(' AND ')}`
  const searchConditions = [`TRIM(COALESCE(email, '')) <> ''`]
  if (search) {
    const pattern = `%${search}%`
    searchConditions.push(
      `(LOWER(COALESCE(id, '')) LIKE ? OR LOWER(COALESCE(name, '')) LIKE ? OR LOWER(COALESCE(email, '')) LIKE ? OR LOWER(COALESCE(username, '')) LIKE ? OR LOWER(COALESCE(display_username, '')) LIKE ?)`,
    )
  }
  const verifiedWhereSql = `WHERE ${searchConditions.join(' AND ')} AND (COALESCE(email_verified, 0) = 1 OR LOWER(COALESCE(email_verified, '')) = 'true')`
  const searchArgs = search ? Array(5).fill(`%${search}%`) : []

  const [countResult, verifiedResult, rowsResult] = await Promise.all([
    queryAdminEmailRows(`SELECT COUNT(*) AS total FROM user ${whereSql}`, args),
    queryAdminEmailRows(`SELECT COUNT(*) AS total FROM user ${verifiedWhereSql}`, searchArgs),
    queryAdminEmailRows(
      `SELECT id, name, email, username, display_username, email_verified FROM user ${whereSql} ORDER BY ${CREATED_SECONDS_SQL} DESC, id DESC LIMIT ${input.limit} OFFSET ${input.offset}`,
      args,
    ),
  ])
  const recipients = rowsResult.map((row) =>
    mapAdminEmailRecipient({
      id: String(row.id || ''),
      name: row.name === null || row.name === undefined ? null : String(row.name),
      email: row.email === null || row.email === undefined ? null : String(row.email),
      username:
        row.username === null || row.username === undefined ? null : String(row.username),
      displayUsername:
        row.display_username === null || row.display_username === undefined
          ? null
          : String(row.display_username),
      emailVerified:
        row.email_verified === null || row.email_verified === undefined
          ? false
          : String(row.email_verified),
    }),
  )
  const rawTotal = Number(countResult[0]?.total) || 0
  return {
    recipients,
    total: recipients.length,
    rawTotal,
    hasMore: rawTotal > input.offset + recipients.length,
    verifiedCount: Number(verifiedResult[0]?.total) || 0,
    offset: input.offset,
  }
}

async function listAdminEmailTemplatesCore(
  admin: AdminSession,
  context: AdminOperationContext,
): Promise<AdminEmailTemplate[]> {
  enforceAdminRateLimit(admin.id, 'email-templates-read', 60)
  await ensureAdminEmailReady()
  const rows = await db
    .select()
    .from(schema.adminEmailTemplates)
    .orderBy(desc(schema.adminEmailTemplates.updatedAt))
    .limit(100)
  await recordAdminAudit(admin, 'admin.email.templates.view', {
    ...auditContextOptions(context),
    resourceType: 'admin_email_template',
    metadata: { returned: rows.length },
  })
  return rows.map(mapAdminEmailTemplate)
}

async function createAdminEmailTemplateCore(
  admin: AdminSession,
  data: CreateAdminEmailTemplateInput,
  context: AdminOperationContext,
): Promise<AdminEmailTemplate> {
  enforceAdminRateLimit(admin.id, 'email-templates-write', 30)
  await ensureAdminEmailReady()
  const now = new Date().toISOString()
  const id = `tpl_${ulid()}`
  await db.insert(schema.adminEmailTemplates).values({
    id,
    name: data.name,
    description: data.description,
    subject: data.subject,
    previewText: data.previewText,
    fromName: data.fromName,
    fromEmail: data.fromEmail,
    replyToEmail: data.replyToEmail,
    body: data.body,
    category: data.category,
    isSeeded: false,
    loopsCampaignId: null,
    loopsEmailMessageId: null,
    loopsCampaignUrl: null,
    loopsRevisionId: null,
    loopsSyncedAt: null,
    createdBy: admin.email || admin.id,
    createdAt: now,
    updatedAt: now,
  })
  const row = (
    await db
      .select()
      .from(schema.adminEmailTemplates)
      .where(eq(schema.adminEmailTemplates.id, id))
      .limit(1)
  ).at(0)
  if (!row) throw new Error('Could not create the email template.')
  await recordAdminAudit(admin, 'admin.email.template.create', {
    ...auditContextOptions(context),
    resourceType: 'admin_email_template',
    resourceId: id,
    metadata: {
      name: data.name,
      subject: data.subject,
      category: data.category,
    },
  })
  return mapAdminEmailTemplate(row)
}

async function updateAdminEmailTemplateCore(
  admin: AdminSession,
  data: UpdateAdminEmailTemplateInput,
  context: AdminOperationContext,
): Promise<AdminEmailTemplate> {
  enforceAdminRateLimit(admin.id, 'email-templates-write', 30)
  await ensureAdminEmailReady()
  const existing = (
    await db
      .select({ id: schema.adminEmailTemplates.id })
      .from(schema.adminEmailTemplates)
      .where(eq(schema.adminEmailTemplates.id, data.id))
      .limit(1)
  ).at(0)
  if (!existing) throw new Error('Email template not found.')
  const now = new Date().toISOString()
  await db
    .update(schema.adminEmailTemplates)
    .set({ ...data.patch, updatedAt: now })
    .where(eq(schema.adminEmailTemplates.id, data.id))
  const row = (
    await db
      .select()
      .from(schema.adminEmailTemplates)
      .where(eq(schema.adminEmailTemplates.id, data.id))
      .limit(1)
  ).at(0)
  if (!row) throw new Error('Email template not found after update.')
  await recordAdminAudit(admin, 'admin.email.template.update', {
    ...auditContextOptions(context),
    resourceType: 'admin_email_template',
    resourceId: data.id,
    metadata: {
      fields: Object.keys(data.patch),
      name: row.name,
      subject: row.subject,
    },
  })
  return mapAdminEmailTemplate(row)
}

async function deleteAdminEmailTemplateCore(
  admin: AdminSession,
  data: DeleteAdminEmailTemplateInput,
  context: AdminOperationContext,
): Promise<AdminEmailTemplateDeleteResult> {
  enforceAdminRateLimit(admin.id, 'email-templates-write', 30)
  await ensureAdminEmailReady()
  const row = (
    await db
      .select()
      .from(schema.adminEmailTemplates)
      .where(eq(schema.adminEmailTemplates.id, data.id))
      .limit(1)
  ).at(0)
  if (!row) throw new Error('Email template not found.')
  await db
    .delete(schema.adminEmailTemplates)
    .where(eq(schema.adminEmailTemplates.id, data.id))
  await db
    .delete(schema.adminEmailSettings)
    .where(eq(schema.adminEmailSettings.key, adminEmailTransactionalSettingKey(data.id)))

  let loopsDraftDeleted = false
  let warning: string | null = null
  if (row.loopsCampaignId) {
    if (!isLoopsConfigured()) {
      warning =
        'Loops is not configured; the template was deleted locally but its Loops draft campaign was left untouched.'
    } else {
      try {
        await deleteLoopsCampaign(row.loopsCampaignId)
        loopsDraftDeleted = true
      } catch (caught) {
        warning =
          caught instanceof Error
            ? `Template deleted locally, but deleting the Loops draft failed: ${caught.message}`
            : 'Template deleted locally, but deleting the Loops draft failed.'
      }
    }
  }
  await recordAdminAudit(admin, 'admin.email.template.delete', {
    ...auditContextOptions(context),
    resourceType: 'admin_email_template',
    resourceId: data.id,
    metadata: {
      name: row.name,
      loopsCampaignId: row.loopsCampaignId ?? null,
      loopsDraftDeleted,
      warning,
    },
  })
  return { ok: true, deletedId: data.id, loopsDraftDeleted, warning }
}

async function listAdminEmailRecipientsCore(
  admin: AdminSession,
  data: ListAdminEmailRecipientsInput,
  context: AdminOperationContext,
): Promise<AdminEmailRecipientList> {
  enforceAdminRateLimit(admin.id, 'email-recipients-read', 60)
  const result = await queryAdminEmailRecipients(data)
  await recordAdminAudit(admin, 'admin.email.recipients.view', {
    ...auditContextOptions(context),
    resourceType: 'admin_email_recipient',
    metadata: {
      search: data.search || null,
      verifiedOnly: data.verifiedOnly,
      limit: data.limit,
      offset: data.offset,
      returned: result.recipients.length,
    },
  })
  return result
}

function adminEmailTransactionalSettingKey(templateId: string): string {
  return `email_transactional:${templateId}`
}

type AdminEmailTransactionalMapping = {
  transactionalId: string
  url: string
  name: string
  publishedEmailMessageId: string | null
  draftEmailMessageId: string | null
  draftEmailMessageContentRevisionId: string | null
  templateUpdatedAt: string | null
  updatedAt: string
}

async function loadAdminEmailSetting(key: string): Promise<string | null> {
  const rows = await db
    .select({ value: schema.adminEmailSettings.value })
    .from(schema.adminEmailSettings)
    .where(eq(schema.adminEmailSettings.key, key))
    .limit(1)
  return rows.at(0)?.value ?? null
}

async function saveAdminEmailSetting(key: string, value: string): Promise<void> {
  const now = new Date().toISOString()
  await db
    .insert(schema.adminEmailSettings)
    .values({ key, value, updatedAt: now })
    .onConflictDoUpdate({
      target: schema.adminEmailSettings.key,
      set: { value, updatedAt: now },
    })
}

function parseTransactionalMapping(raw: string | null): AdminEmailTransactionalMapping | null {
  if (!raw) return null
  try {
    const parsed = JSON.parse(raw) as Partial<AdminEmailTransactionalMapping>
    if (!parsed || typeof parsed !== 'object') return null
    const transactionalId = String(parsed.transactionalId ?? '').trim()
    if (!transactionalId) return null
    return {
      transactionalId,
      url: String(parsed.url ?? ''),
      name: String(parsed.name ?? ''),
      publishedEmailMessageId: parsed.publishedEmailMessageId
        ? String(parsed.publishedEmailMessageId)
        : null,
      draftEmailMessageId: parsed.draftEmailMessageId
        ? String(parsed.draftEmailMessageId)
        : null,
      draftEmailMessageContentRevisionId: parsed.draftEmailMessageContentRevisionId
        ? String(parsed.draftEmailMessageContentRevisionId)
        : null,
      templateUpdatedAt: parsed.templateUpdatedAt
        ? String(parsed.templateUpdatedAt)
        : null,
      updatedAt: String(parsed.updatedAt ?? ''),
    }
  } catch {
    return null
  }
}

async function loadAdminEmailRecipientsForSync(
  data: SyncAdminEmailContactsInput,
): Promise<AdminEmailRecipient[]> {
  if (data.selectAllMatching) {
    const excluded = new Set(data.excludedRecipientIds)
    const recipients: AdminEmailRecipient[] = []
    const maxRecipients = 10_000
    let offset = 0
    while (offset < maxRecipients) {
      const page = await queryAdminEmailRecipients({
        search: data.search,
        verifiedOnly: data.verifiedOnly,
        limit: 200,
        offset,
      })
      if (page.rawTotal > maxRecipients) {
        throw new Error(
          `Too many recipients match (${page.rawTotal}); narrow the filter to at most ${maxRecipients}.`,
        )
      }
      for (const recipient of page.recipients) {
        if (!recipient.email || excluded.has(recipient.id)) continue
        recipients.push(recipient)
      }
      offset += page.recipients.length
      if (!page.hasMore || page.recipients.length === 0) break
    }
    return recipients
  }
  if (data.recipientIds.length > 0) {
    const rows: Array<{
      id: string
      name: string | null
      email: string | null
      username: string | null
      displayUsername: string | null
      emailVerified: boolean | number | string | null
    }> = []
    for (let index = 0; index < data.recipientIds.length; index += 200) {
      const chunk = data.recipientIds.slice(index, index + 200)
      const chunkRows = await db
        .select({
          id: schema.user.id,
          name: schema.user.name,
          email: schema.user.email,
          username: schema.user.username,
          displayUsername: schema.user.displayUsername,
          emailVerified: schema.user.emailVerified,
        })
        .from(schema.user)
        .where(inArray(schema.user.id, chunk))
      rows.push(...chunkRows)
    }
    const byId = new Map(
      rows.map((row) => [row.id, mapAdminEmailRecipient(row)]),
    )
    return data.recipientIds
      .map((id) => byId.get(id))
      .filter((recipient): recipient is AdminEmailRecipient =>
        Boolean(recipient?.email),
      )
  }
  const result = await queryAdminEmailRecipients({
    search: data.search,
    verifiedOnly: data.verifiedOnly,
    limit: data.limit,
    offset: 0,
  })
  return result.recipients.filter((recipient) => recipient.email)
}

async function syncAdminEmailContactsCore(
  admin: AdminSession,
  data: SyncAdminEmailContactsInput,
  context: AdminOperationContext,
): Promise<AdminEmailContactSyncResult> {
  enforceAdminRateLimit(admin.id, 'email-contacts-sync', 10)
  if (!isLoopsConfigured()) {
    throw new Error('Loops is not configured on the server (LOOPS_API).')
  }
  const recipients = await loadAdminEmailRecipientsForSync(data)
  if (recipients.length === 0) throw new Error('No recipients matched for contact sync.')
  await ensureLoopsContactProperty('username', 'string')

  const results: AdminEmailContactSyncEntry[] = []
  for (let index = 0; index < recipients.length; index++) {
    const recipient = recipients[index]
    if (index > 0) {
      await new Promise((resolve) => setTimeout(resolve, 120))
    }
    try {
      await upsertLoopsContact({
        email: recipient.email,
        userId: recipient.id,
        username: recipient.username,
        firstName: recipient.username,
        source: 'kylrix-admin',
        ...(data.mailingListId
          ? { mailingLists: { [data.mailingListId]: true } }
          : {}),
      })
      results.push({
        id: recipient.id,
        email: recipient.email,
        username: recipient.username,
        usernameSource: recipient.usernameSource,
        status: 'synced',
      })
    } catch (caught) {
      results.push({
        id: recipient.id,
        email: recipient.email,
        username: recipient.username,
        usernameSource: recipient.usernameSource,
        status: 'failed',
        error: caught instanceof Error ? caught.message : 'Contact sync failed',
      })
    }
  }
  const synced = results.filter((entry) => entry.status === 'synced').length
  const failed = results.length - synced
  await recordAdminAudit(admin, 'admin.email.contacts.sync', {
    ...auditContextOptions(context),
    status: synced === 0 && failed > 0 ? 'error' : 'success',
    resourceType: 'admin_email_recipient',
    metadata: {
      total: results.length,
      synced,
      failed,
      mailingListId: data.mailingListId,
      selectAllMatching: data.selectAllMatching,
      excludedCount: data.excludedRecipientIds.length,
    },
  })
  return {
    ok: true,
    total: results.length,
    synced,
    failed,
    mailingListId: data.mailingListId,
    results,
  }
}

async function getAdminEmailLoopsStatusCore(
  admin: AdminSession,
  context: AdminOperationContext,
): Promise<AdminEmailLoopsStatus> {
  enforceAdminRateLimit(admin.id, 'email-loops-status', 30)
  const configured = isLoopsConfigured()
  let lists: AdminEmailMailingList[] = []
  let contactProperties: AdminEmailContactProperty[] = []
  const errors: string[] = []
  if (configured) {
    const [listsResult, propertiesResult] = await Promise.allSettled([
      listLoopsMailingLists(),
      listLoopsContactProperties(),
    ])
    if (listsResult.status === 'fulfilled') lists = listsResult.value
    else {
      errors.push(
        listsResult.reason instanceof Error
          ? listsResult.reason.message
          : 'Could not load Loops mailing lists',
      )
    }
    if (propertiesResult.status === 'fulfilled') {
      contactProperties = propertiesResult.value.map((property) => ({
        name: property.name,
        label: property.label,
        type: property.type,
      }))
    } else {
      errors.push(
        propertiesResult.reason instanceof Error
          ? propertiesResult.reason.message
          : 'Could not load Loops contact properties',
      )
    }
  }
  const status: AdminEmailLoopsStatus = {
    configured,
    lists,
    contactProperties,
    error: errors.length > 0 ? errors.join(' · ') : null,
  }
  await recordAdminAudit(admin, 'admin.email.loops.status', {
    ...auditContextOptions(context),
    resourceType: 'admin_email_loops',
    metadata: {
      configured,
      listCount: lists.length,
      propertyCount: contactProperties.length,
      hasError: Boolean(status.error),
    },
  })
  return status
}

async function createAdminEmailListCore(
  admin: AdminSession,
  data: CreateAdminEmailListInput,
  context: AdminOperationContext,
): Promise<AdminEmailMailingList> {
  enforceAdminRateLimit(admin.id, 'email-lists-write', 20)
  if (!isLoopsConfigured()) {
    throw new Error('Loops is not configured on the server (LOOPS_API).')
  }
  const created = await createLoopsMailingList(data)
  await recordAdminAudit(admin, 'admin.email.list.create', {
    ...auditContextOptions(context),
    resourceType: 'admin_email_list',
    resourceId: created.id,
    metadata: { name: created.name, isPublic: created.isPublic },
  })
  return created
}

async function syncAdminEmailCampaignCore(
  admin: AdminSession,
  data: SyncAdminEmailCampaignInput,
  context: AdminOperationContext,
): Promise<AdminEmailCampaignSyncResult> {
  enforceAdminRateLimit(admin.id, 'email-campaign-sync', 20)
  await ensureAdminEmailReady()
  if (!isLoopsConfigured()) {
    throw new Error('Loops is not configured on the server (LOOPS_API).')
  }
  const row = (
    await db
      .select()
      .from(schema.adminEmailTemplates)
      .where(eq(schema.adminEmailTemplates.id, data.templateId))
      .limit(1)
  ).at(0)
  if (!row) throw new Error('Email template not found.')
  const template = mapAdminEmailTemplate(row)
  const lmx = buildAdminEmailLmx(template.body, { mode: 'campaign' })
  if (lmx.length > 100_000) {
    throw new Error('Generated LMX exceeds the Loops 100KB limit.')
  }
  await ensureLoopsContactProperty('username', 'string')

  const fromLocal =
    resolveAdminEmailFromLocalPart(template.fromEmail) || 'nathfavour'
  const messageInput = {
    subject: template.subject,
    previewText: template.previewText || template.subject,
    fromName: template.fromName || 'Kylrix',
    fromEmail: fromLocal,
    replyToEmail: template.replyToEmail || template.fromEmail,
    emailFormat: 'styled' as const,
    lmx,
    contactPropertiesFallbacks: { username: 'there', firstName: 'there' },
  }

  let campaignId = template.loopsCampaignId
  let emailMessageId = template.loopsEmailMessageId
  let campaignUrl = template.loopsCampaignUrl ?? ''
  let campaignStatus = 'Draft'
  let revisionId = template.loopsRevisionId ?? ''
  let mailingListId = data.mailingListId ?? null

  if (campaignId && emailMessageId) {
    const currentCampaign = await getLoopsCampaign(campaignId)
    campaignStatus = String(currentCampaign.status || 'Draft')
    if (campaignStatus.toLowerCase() !== 'draft') {
      throw new Error(
        `Loops campaign is ${campaignStatus}; only Draft campaigns can be synced. Duplicate the template to create a new draft.`,
      )
    }
    const campaignPatch: { name?: string; mailingListId?: string | null } = {}
    if (data.campaignName) campaignPatch.name = data.campaignName
    if (data.mailingListId !== undefined) campaignPatch.mailingListId = data.mailingListId
    const updatedCampaign = await updateLoopsCampaign(campaignId, campaignPatch)
    campaignStatus = String(updatedCampaign.status || 'Draft')
    campaignUrl = updatedCampaign.url || campaignUrl
    emailMessageId = updatedCampaign.emailMessageId || emailMessageId
    if (data.mailingListId !== undefined) {
      mailingListId = data.mailingListId
    } else if (updatedCampaign.mailingListId) {
      mailingListId = updatedCampaign.mailingListId
    }
    const currentMessage = await getLoopsEmailMessage(emailMessageId)
    if (!currentMessage.contentRevisionId) {
      throw new Error('Loops did not return a revision id for the draft email.')
    }
    const updatedMessage = await updateLoopsEmailMessage(emailMessageId, {
      expectedRevisionId: currentMessage.contentRevisionId,
      ...messageInput,
    })
    revisionId = updatedMessage.contentRevisionId ?? currentMessage.contentRevisionId
  } else {
    const created = await createLoopsCampaign({
      name: data.campaignName || `${template.name} (draft)`,
      mailingListId: data.mailingListId ?? null,
    })
    campaignId = created.id
    campaignUrl = created.url
    campaignStatus = created.status || 'Draft'
    mailingListId = data.mailingListId ?? created.mailingListId ?? null
    if (!created.emailMessageId) {
      throw new Error('Loops did not return the draft email message id.')
    }
    emailMessageId = created.emailMessageId
    let revision = created.emailMessageContentRevisionId ?? ''
    if (!revision) {
      const currentMessage = await getLoopsEmailMessage(emailMessageId)
      revision = currentMessage.contentRevisionId ?? ''
    }
    if (!revision) {
      throw new Error('Loops did not return a revision id for the draft email.')
    }
    const updatedMessage = await updateLoopsEmailMessage(emailMessageId, {
      expectedRevisionId: revision,
      ...messageInput,
    })
    revisionId = updatedMessage.contentRevisionId ?? revision
  }

  const syncedAt = new Date().toISOString()
  await db
    .update(schema.adminEmailTemplates)
    .set({
      loopsCampaignId: campaignId,
      loopsEmailMessageId: emailMessageId,
      loopsCampaignUrl: campaignUrl || null,
      loopsRevisionId: revisionId || null,
      loopsSyncedAt: syncedAt,
    })
    .where(eq(schema.adminEmailTemplates.id, template.id))
  const updatedRow = (
    await db
      .select()
      .from(schema.adminEmailTemplates)
      .where(eq(schema.adminEmailTemplates.id, template.id))
      .limit(1)
  ).at(0)
  if (!updatedRow) throw new Error('Email template missing after Loops sync.')
  await recordAdminAudit(admin, 'admin.email.campaign.sync', {
    ...auditContextOptions(context),
    resourceType: 'admin_email_template',
    resourceId: template.id,
    metadata: {
      campaignId,
      emailMessageId,
      mailingListId,
      status: campaignStatus,
    },
  })
  return {
    ok: true,
    template: mapAdminEmailTemplate(updatedRow),
    campaign: {
      id: campaignId,
      url: campaignUrl,
      status: campaignStatus,
      emailMessageId,
      contentRevisionId: revisionId || null,
      mailingListId,
    },
    syncedAt,
  }
}

async function loadAdminEmailTemplateForLoops(
  admin: AdminSession,
  data: { templateId: string },
  bucket: string,
  limit: number,
): Promise<AdminEmailTemplate> {
  enforceAdminRateLimit(admin.id, bucket, limit)
  await ensureAdminEmailReady()
  if (!isLoopsConfigured()) {
    throw new Error('Loops is not configured on the server (LOOPS_API).')
  }
  const row = (
    await db
      .select()
      .from(schema.adminEmailTemplates)
      .where(eq(schema.adminEmailTemplates.id, data.templateId))
      .limit(1)
  ).at(0)
  if (!row) throw new Error('Email template not found.')
  const template = mapAdminEmailTemplate(row)
  if (!template.loopsEmailMessageId) {
    throw new Error('Sync this template to a Loops draft before previewing it in Loops.')
  }
  return template
}

async function renderAdminEmailCampaignCore(
  admin: AdminSession,
  data: RenderAdminEmailCampaignInput,
  context: AdminOperationContext,
): Promise<AdminEmailCampaignRenderResult> {
  const template = await loadAdminEmailTemplateForLoops(
    admin,
    data,
    'email-campaign-render',
    30,
  )
  const rendered = await renderLoopsEmailMessage(template.loopsEmailMessageId!, {
    contactProperties: { username: data.username, firstName: data.username },
  })
  const renderedAt = new Date().toISOString()
  await recordAdminAudit(admin, 'admin.email.campaign.render', {
    ...auditContextOptions(context),
    resourceType: 'admin_email_template',
    resourceId: template.id,
    metadata: {
      emailMessageId: template.loopsEmailMessageId,
      username: data.username,
    },
  })
  return {
    ok: true,
    templateId: template.id,
    emailMessageId: template.loopsEmailMessageId!,
    username: data.username,
    html: rendered.html,
    renderedAt,
  }
}

async function previewAdminEmailCampaignCore(
  admin: AdminSession,
  data: PreviewAdminEmailCampaignInput,
  context: AdminOperationContext,
): Promise<AdminEmailCampaignPreviewResult> {
  const template = await loadAdminEmailTemplateForLoops(
    admin,
    data,
    'email-campaign-preview',
    5,
  )
  await previewLoopsEmailMessage(template.loopsEmailMessageId!, {
    emails: data.emails,
    contactProperties: { username: data.username, firstName: data.username },
  })
  const sentAt = new Date().toISOString()
  await recordAdminAudit(admin, 'admin.email.campaign.preview', {
    ...auditContextOptions(context),
    resourceType: 'admin_email_template',
    resourceId: template.id,
    metadata: {
      emailMessageId: template.loopsEmailMessageId,
      username: data.username,
      recipientCount: data.emails.length,
    },
  })
  return {
    ok: true,
    templateId: template.id,
    emailMessageId: template.loopsEmailMessageId!,
    emails: data.emails,
    sentAt,
  }
}

const TRANSACTIONAL_SEND_DELAY_MS = 120
const TRANSACTIONAL_SEND_MAX_RECIPIENTS = 500

async function sendAdminEmailTemplateCore(
  admin: AdminSession,
  data: SendAdminEmailTemplateInput,
  context: AdminOperationContext,
): Promise<AdminEmailSendResult> {
  enforceAdminRateLimit(admin.id, 'email-send', 10)
  await ensureAdminEmailReady()
  if (!isLoopsConfigured()) {
    throw new Error('Loops is not configured on the server (LOOPS_API).')
  }
  const row = (
    await db
      .select()
      .from(schema.adminEmailTemplates)
      .where(eq(schema.adminEmailTemplates.id, data.templateId))
      .limit(1)
  ).at(0)
  if (!row) throw new Error('Email template not found.')
  const template = mapAdminEmailTemplate(row)
  const lmx = buildAdminEmailLmx(template.body, { mode: 'transactional' })
  if (lmx.length > 100_000) {
    throw new Error('Generated LMX exceeds the Loops 100KB limit.')
  }
  const recipients = await loadAdminEmailRecipientsForSync(data)
  if (recipients.length === 0) throw new Error('No recipients matched for sending.')
  if (recipients.length > TRANSACTIONAL_SEND_MAX_RECIPIENTS) {
    throw new Error(
      `Too many recipients selected (${recipients.length}); send to at most ${TRANSACTIONAL_SEND_MAX_RECIPIENTS} at a time.`,
    )
  }

  if (data.mailingListId) {
    try {
      await ensureLoopsContactProperty('username', 'string')
    } catch {
      // Contact metadata is best-effort; transactional delivery still works with data variables.
    }
  }

  const settingKey = adminEmailTransactionalSettingKey(template.id)
  const now = new Date().toISOString()
  let mapping = parseTransactionalMapping(await loadAdminEmailSetting(settingKey))
  if (!mapping) {
    const created = await createLoopsTransactionalEmail({ name: template.name })
    mapping = {
      transactionalId: created.id,
      url: created.url,
      name: created.name || template.name,
      publishedEmailMessageId: created.publishedEmailMessageId,
      draftEmailMessageId: created.draftEmailMessageId,
      draftEmailMessageContentRevisionId: created.draftEmailMessageContentRevisionId,
      templateUpdatedAt: null,
      updatedAt: now,
    }
    await saveAdminEmailSetting(settingKey, JSON.stringify(mapping))
  }

  const unsubscribeUrl = appUrl('/settings')
  const usesUsername = /\{username\}/i.test(template.body)
  const usesUnsubscribeLink = /\{unsubscribe_link\}/i.test(template.body)
  const dataVariablesFallbacks: Record<string, string> = {
    ...(usesUsername ? { username: 'there' } : {}),
    ...(usesUnsubscribeLink ? { unsubscribe_link: unsubscribeUrl } : {}),
  }
  const hasDataVariablesFallbacks = Object.keys(dataVariablesFallbacks).length > 0
  const upToDate =
    Boolean(mapping.publishedEmailMessageId) &&
    mapping.templateUpdatedAt === template.updatedAt
  if (!upToDate) {
    const draft = await ensureLoopsTransactionalDraft(mapping.transactionalId)
    const messageId = draft.draftEmailMessageId ?? mapping.draftEmailMessageId
    const revision =
      draft.draftEmailMessageContentRevisionId ??
      mapping.draftEmailMessageContentRevisionId
    if (!messageId || !revision) {
      throw new Error('Loops did not return a draft revision for the transactional email.')
    }
    const fromLocal =
      resolveAdminEmailFromLocalPart(template.fromEmail) || 'nathfavour'
    await updateLoopsEmailMessage(messageId, {
      expectedRevisionId: revision,
      subject: template.subject,
      previewText: template.previewText || template.subject,
      fromName: template.fromName || 'Kylrix',
      fromEmail: fromLocal,
      replyToEmail: template.replyToEmail || template.fromEmail,
      emailFormat: 'styled',
      lmx,
      ...(hasDataVariablesFallbacks ? { dataVariablesFallbacks } : {}),
    })
    const published = await publishLoopsTransactionalEmail(mapping.transactionalId)
    mapping = {
      ...mapping,
      url: published.url || mapping.url,
      name: published.name || mapping.name,
      publishedEmailMessageId:
        published.publishedEmailMessageId ?? messageId,
      draftEmailMessageId: published.draftEmailMessageId,
      draftEmailMessageContentRevisionId:
        published.draftEmailMessageContentRevisionId,
      templateUpdatedAt: template.updatedAt,
      updatedAt: new Date().toISOString(),
    }
    await saveAdminEmailSetting(settingKey, JSON.stringify(mapping))
  }

  const results: AdminEmailSendEntry[] = []
  for (let index = 0; index < recipients.length; index++) {
    const recipient = recipients[index]
    if (index > 0) {
      await new Promise((resolve) => setTimeout(resolve, TRANSACTIONAL_SEND_DELAY_MS))
    }
    let contactStatus: AdminEmailSendEntry['contactStatus'] = 'loops'
    let contactError: string | undefined
    if (data.mailingListId) {
      try {
        await upsertLoopsContact({
          email: recipient.email,
          userId: recipient.id,
          username: recipient.username,
          firstName: recipient.username,
          source: 'kylrix-admin',
          mailingLists: { [data.mailingListId]: true },
        })
        contactStatus = 'synced'
      } catch (caught) {
        contactStatus = 'failed'
        contactError = caught instanceof Error ? caught.message : 'Contact upsert failed'
      }
    }
    try {
      const dataVariables: Record<string, string> = {
        ...(usesUsername ? { username: recipient.username } : {}),
        ...(usesUnsubscribeLink ? { unsubscribe_link: unsubscribeUrl } : {}),
      }
      const sent = await sendLoopsTransactionalEmail({
        email: recipient.email,
        transactionalId: mapping.transactionalId,
        addToAudience: true,
        ...(Object.keys(dataVariables).length > 0 ? { dataVariables } : {}),
        idempotencyKey: `kylrix-send-${crypto.randomUUID()}`,
      })
      results.push({
        id: recipient.id,
        email: recipient.email,
        username: recipient.username,
        usernameSource: recipient.usernameSource,
        status: 'sent',
        emailId: sent.emailId,
        contactStatus,
        ...(contactError ? { contactError } : {}),
      })
    } catch (caught) {
      results.push({
        id: recipient.id,
        email: recipient.email,
        username: recipient.username,
        usernameSource: recipient.usernameSource,
        status: 'failed',
        contactStatus,
        ...(contactError ? { contactError } : {}),
        error: caught instanceof Error ? caught.message : 'Send failed',
      })
    }
  }

  const sentCount = results.filter((entry) => entry.status === 'sent').length
  const failedCount = results.length - sentCount
  const contactsSynced = results.filter((entry) => entry.contactStatus === 'synced').length
  const contactsHandledByLoops = results.filter(
    (entry) => entry.contactStatus === 'loops',
  ).length
  const contactsFailed = results.filter(
    (entry) => entry.contactStatus === 'failed',
  ).length
  const sentAt = new Date().toISOString()
  await recordAdminAudit(admin, 'admin.email.transactional.send', {
    ...auditContextOptions(context),
    status: sentCount === 0 && failedCount > 0 ? 'error' : 'success',
    resourceType: 'admin_email_template',
    resourceId: template.id,
    metadata: {
      transactionalId: mapping.transactionalId,
      templateName: template.name,
      total: results.length,
      sent: sentCount,
      failed: failedCount,
      contactsSynced,
      contactsHandledByLoops,
      contactsFailed,
      selectAllMatching: data.selectAllMatching,
      excludedCount: data.excludedRecipientIds.length,
    },
  })
  return {
    ok: true,
    templateId: template.id,
    templateName: template.name,
    transactionalId: mapping.transactionalId,
    transactionalUrl: mapping.url || null,
    total: results.length,
    sent: sentCount,
    failed: failedCount,
    contactsSynced,
    contactsHandledByLoops,
    contactsFailed,
    results,
    sentAt,
  }
}

export const __serverFn_listAdminEmailTemplates_handler = async (): Promise<AdminEmailTemplate[]> => {
  const admin = await requireAdmin()
  return listAdminEmailTemplatesCore(admin, { source: 'web' })
}
export const listAdminEmailTemplates = createServerFn({ method: 'GET' }).handler(
  __serverFn_listAdminEmailTemplates_handler,
)

export const __serverFn_createAdminEmailTemplate_validator = validateCreateAdminEmailTemplateInput
export const __serverFn_createAdminEmailTemplate_handler = async ({
  data,
}: {
  data: ReturnType<typeof __serverFn_createAdminEmailTemplate_validator>
}): Promise<AdminEmailTemplate> => {
  const admin = await requireAdmin()
  return createAdminEmailTemplateCore(admin, data, { source: 'web' })
}
export const createAdminEmailTemplate = createServerFn({ method: 'POST' })
  .validator(__serverFn_createAdminEmailTemplate_validator)
  .handler(__serverFn_createAdminEmailTemplate_handler)

export const __serverFn_updateAdminEmailTemplate_validator = validateUpdateAdminEmailTemplateInput
export const __serverFn_updateAdminEmailTemplate_handler = async ({
  data,
}: {
  data: ReturnType<typeof __serverFn_updateAdminEmailTemplate_validator>
}): Promise<AdminEmailTemplate> => {
  const admin = await requireAdmin()
  return updateAdminEmailTemplateCore(admin, data, { source: 'web' })
}
export const updateAdminEmailTemplate = createServerFn({ method: 'POST' })
  .validator(__serverFn_updateAdminEmailTemplate_validator)
  .handler(__serverFn_updateAdminEmailTemplate_handler)

export const __serverFn_deleteAdminEmailTemplate_validator = validateDeleteAdminEmailTemplateInput
export const __serverFn_deleteAdminEmailTemplate_handler = async ({
  data,
}: {
  data: ReturnType<typeof __serverFn_deleteAdminEmailTemplate_validator>
}): Promise<AdminEmailTemplateDeleteResult> => {
  const admin = await requireAdmin()
  return deleteAdminEmailTemplateCore(admin, data, { source: 'web' })
}
export const deleteAdminEmailTemplate = createServerFn({ method: 'POST' })
  .validator(__serverFn_deleteAdminEmailTemplate_validator)
  .handler(__serverFn_deleteAdminEmailTemplate_handler)

export const __serverFn_listAdminEmailRecipients_validator = validateListAdminEmailRecipientsInput
export const __serverFn_listAdminEmailRecipients_handler = async ({
  data,
}: {
  data: ReturnType<typeof __serverFn_listAdminEmailRecipients_validator>
}): Promise<AdminEmailRecipientList> => {
  const admin = await requireAdmin()
  return listAdminEmailRecipientsCore(admin, data, { source: 'web' })
}
export const listAdminEmailRecipients = createServerFn({ method: 'POST' })
  .validator(__serverFn_listAdminEmailRecipients_validator)
  .handler(__serverFn_listAdminEmailRecipients_handler)

export const __serverFn_getAdminEmailLoopsStatus_handler = async (): Promise<AdminEmailLoopsStatus> => {
  const admin = await requireAdmin()
  return getAdminEmailLoopsStatusCore(admin, { source: 'web' })
}
export const getAdminEmailLoopsStatus = createServerFn({ method: 'GET' }).handler(
  __serverFn_getAdminEmailLoopsStatus_handler,
)

export const __serverFn_createAdminEmailList_validator = validateCreateAdminEmailListInput
export const __serverFn_createAdminEmailList_handler = async ({
  data,
}: {
  data: ReturnType<typeof __serverFn_createAdminEmailList_validator>
}): Promise<AdminEmailMailingList> => {
  const admin = await requireAdmin()
  return createAdminEmailListCore(admin, data, { source: 'web' })
}
export const createAdminEmailList = createServerFn({ method: 'POST' })
  .validator(__serverFn_createAdminEmailList_validator)
  .handler(__serverFn_createAdminEmailList_handler)

export const __serverFn_syncAdminEmailContacts_validator = validateSyncAdminEmailContactsInput
export const __serverFn_syncAdminEmailContacts_handler = async ({
  data,
}: {
  data: ReturnType<typeof __serverFn_syncAdminEmailContacts_validator>
}): Promise<AdminEmailContactSyncResult> => {
  const admin = await requireAdmin()
  return syncAdminEmailContactsCore(admin, data, { source: 'web' })
}
export const syncAdminEmailContacts = createServerFn({ method: 'POST' })
  .validator(__serverFn_syncAdminEmailContacts_validator)
  .handler(__serverFn_syncAdminEmailContacts_handler)

export const __serverFn_syncAdminEmailCampaign_validator = validateSyncAdminEmailCampaignInput
export const __serverFn_syncAdminEmailCampaign_handler = async ({
  data,
}: {
  data: ReturnType<typeof __serverFn_syncAdminEmailCampaign_validator>
}): Promise<AdminEmailCampaignSyncResult> => {
  const admin = await requireAdmin()
  return syncAdminEmailCampaignCore(admin, data, { source: 'web' })
}
export const syncAdminEmailCampaign = createServerFn({ method: 'POST' })
  .validator(__serverFn_syncAdminEmailCampaign_validator)
  .handler(__serverFn_syncAdminEmailCampaign_handler)

export const __serverFn_renderAdminEmailCampaign_validator = validateRenderAdminEmailCampaignInput
export const __serverFn_renderAdminEmailCampaign_handler = async ({
  data,
}: {
  data: ReturnType<typeof __serverFn_renderAdminEmailCampaign_validator>
}): Promise<AdminEmailCampaignRenderResult> => {
  const admin = await requireAdmin()
  return renderAdminEmailCampaignCore(admin, data, { source: 'web' })
}
export const renderAdminEmailCampaign = createServerFn({ method: 'POST' })
  .validator(__serverFn_renderAdminEmailCampaign_validator)
  .handler(__serverFn_renderAdminEmailCampaign_handler)

export const __serverFn_previewAdminEmailCampaign_validator = validatePreviewAdminEmailCampaignInput
export const __serverFn_previewAdminEmailCampaign_handler = async ({
  data,
}: {
  data: ReturnType<typeof __serverFn_previewAdminEmailCampaign_validator>
}): Promise<AdminEmailCampaignPreviewResult> => {
  const admin = await requireAdmin()
  return previewAdminEmailCampaignCore(admin, data, { source: 'web' })
}
export const previewAdminEmailCampaign = createServerFn({ method: 'POST' })
  .validator(__serverFn_previewAdminEmailCampaign_validator)
  .handler(__serverFn_previewAdminEmailCampaign_handler)

export const __serverFn_sendAdminEmailTemplate_validator = validateSendAdminEmailTemplateInput
export const __serverFn_sendAdminEmailTemplate_handler = async ({
  data,
}: {
  data: ReturnType<typeof __serverFn_sendAdminEmailTemplate_validator>
}): Promise<AdminEmailSendResult> => {
  const admin = await requireAdmin()
  return sendAdminEmailTemplateCore(admin, data, { source: 'web' })
}
export const sendAdminEmailTemplate = createServerFn({ method: 'POST' })
  .validator(__serverFn_sendAdminEmailTemplate_validator)
  .handler(__serverFn_sendAdminEmailTemplate_handler)

export type SealKeyStatus = {
  version: number | null
  status: string | null
  origin: string | null
  rotatedAt: string | null
  supersededRoots: number
  managedUsers: number
  sealKeyUsers: number
}

export const __serverFn_getSealKeyStatus_handler = async (): Promise<SealKeyStatus> => {
    const admin = await requireAdmin()
    return getSealKeyStatusCore(admin, { source: 'web' })
  }
export const getSealKeyStatus = createServerFn({ method: 'GET' }).handler(__serverFn_getSealKeyStatus_handler)

async function getSealKeyStatusCore(
  admin: AdminSession,
  context: AdminOperationContext,
): Promise<SealKeyStatus> {
    let active: Record<string, unknown> | undefined
    try {
      const result = await db.$client.execute(
        `SELECT version, status, origin, rotated_at FROM seal_roots WHERE status = 'active' ORDER BY version DESC LIMIT 1`,
      )
      active = result.rows[0]
    } catch {
      active = undefined
    }
    const [supersededRoots, sealKeyUsers, managedUsers] = await Promise.all([
      scalar(`SELECT COUNT(*) FROM seal_roots WHERE status != 'active'`),
      scalar(`SELECT COUNT(*) FROM user_seal_keys`),
      scalar(`SELECT COUNT(*) FROM managed_key_seals`),
    ])
    await recordAdminAudit(admin, 'admin.seal.view', {
      ...auditContextOptions(context),
      resourceType: 'seal_keys',
    })
    return {
      version: active ? Number(active.version) || null : null,
      status: active ? String(active.status || 'active') : null,
      origin: active?.origin ? String(active.origin) : null,
      rotatedAt: active?.rotated_at ? String(active.rotated_at) : null,
      supersededRoots,
      managedUsers,
      sealKeyUsers,
    }
}

export function couponMetadataScope(raw: string | null): string {
  return String(parseCouponMetadata(raw).scope || 'open')
}

export type AdminBillingTransaction = {
  id: string
  paymentId: string
  userId: string
  userName: string | null
  userEmail: string | null
  plan: string
  amountUsd: number
  currency: string
  status: string
  provider: string
  couponId: string | null
  subscriptionId: string | null
  metadata: JsonObject
  createdAt: string
  updatedAt: string | null
}

export type AdminWebhookRow = {
  id: string
  paymentId: string | null
  provider: string
  status: string
  errorMessage: string | null
  metadata: JsonObject
  payloadPreview: string
  createdAt: string
}

export type AdminBillingSummary = {
  totalTransactions: number
  completedTransactions: number
  pendingTransactions: number
  failedTransactions: number
  refundedTransactions: number
  revenueUsd: number
  revenue7dUsd: number
  revenue30dUsd: number
  cardTransactions: number
  cryptoTransactions: number
  activeSubscriptions: number
  webhooksTotal: number
  webhooks24h: number
  webhookFailures24h: number
  webhookFailures7d: number
}

export type AdminBillingOverview = {
  summary: AdminBillingSummary
  transactions: AdminBillingTransaction[]
  webhooks: AdminWebhookRow[]
  filteredTotal: number
  hasMore: boolean
  generatedAt: string
}

type AdminBillingInput = {
  search?: string
  provider?: string
  status?: string
  limit?: number
}

function validateAdminBillingInput(input: unknown): AdminBillingInput {
  const record =
    typeof input === 'object' && input !== null ? (input as Record<string, unknown>) : {}
  return {
    search: typeof record.search === 'string' ? record.search.slice(0, 200) : '',
    provider: typeof record.provider === 'string' ? record.provider.slice(0, 40) : '',
    status: typeof record.status === 'string' ? record.status.slice(0, 32) : '',
    limit: Number(record.limit) || 100,
  }
}

function billingStatusClause(status: string): { sql: string; args: Array<string | number> } | null {
  const normalized = status.trim().toLowerCase()
  if (!normalized || normalized === 'all') return null
  if (normalized === 'completed') return { sql: `(${COMPLETED_STATUS_SQL})`, args: [] }
  if (normalized === 'pending') return { sql: `(${PENDING_STATUS_SQL})`, args: [] }
  if (normalized === 'failed') return { sql: `(${FAILED_STATUS_SQL})`, args: [] }
  if (normalized === 'refunded') return { sql: `(${REFUNDED_STATUS_SQL})`, args: [] }
  return { sql: `LOWER(COALESCE(status, '')) = ?`, args: [normalized] }
}

function mapTransactionRow(row: Record<string, unknown>): AdminBillingTransaction {
  const metadata = decryptRawRecord(row.metadata)
  const subscriptionId =
    asString(metadata.subscriptionId) || asString(metadata.subscription_id) || null
  return {
    id: String(row.id || ''),
    paymentId: String(row.payment_id || ''),
    userId: String(row.user_id || ''),
    userName: row.user_name ? String(row.user_name) : null,
    userEmail: row.user_email ? String(row.user_email) : null,
    plan: String(row.plan || ''),
    amountUsd: roundUsd(parseAmount(row.amount, row.amount_usd)),
    currency: String(row.currency || 'USD'),
    status: String(row.status || 'unknown'),
    provider: String(row.provider || ''),
    couponId: row.coupon_id ? String(row.coupon_id) : null,
    subscriptionId,
    metadata,
    createdAt: formatRecentDate(row.created_at),
    updatedAt: row.updated_at ? formatRecentDate(row.updated_at) : null,
  }
}

function mapWebhookRow(row: Record<string, unknown>): AdminWebhookRow {
  const payload = decryptRawText(row.payload) || ''
  return {
    id: String(row.id || ''),
    paymentId: row.payment_id ? String(row.payment_id) : null,
    provider: String(row.provider || 'unknown'),
    status: String(row.status || 'unknown'),
    errorMessage: decryptRawText(row.error_message),
    metadata: decryptRawRecord(row.metadata),
    payloadPreview: payload.slice(0, 600),
    createdAt: formatRecentDate(row.created_at),
  }
}

async function queryBillingSummary(): Promise<AdminBillingSummary> {
  const nowSec = Math.floor(Date.now() / 1000)
  const since7d = nowSec - 7 * 86_400
  const since30d = nowSec - 30 * 86_400
  const values = await Promise.all([
    scalar('SELECT COUNT(*) FROM billing_transactions'),
    scalar(`SELECT COUNT(*) FROM billing_transactions WHERE ${COMPLETED_STATUS_SQL}`),
    scalar(`SELECT COUNT(*) FROM billing_transactions WHERE ${PENDING_STATUS_SQL}`),
    scalar(`SELECT COUNT(*) FROM billing_transactions WHERE ${FAILED_STATUS_SQL}`),
    scalar(`SELECT COUNT(*) FROM billing_transactions WHERE ${REFUNDED_STATUS_SQL}`),
    scalar(
      `SELECT COALESCE(SUM(${AMOUNT_SQL}), 0) FROM billing_transactions WHERE ${COMPLETED_STATUS_SQL}`,
    ),
    scalar(
      `SELECT COALESCE(SUM(rev), 0) FROM (SELECT (${AMOUNT_SQL}) AS rev, status, ${CREATED_SECONDS_SQL} AS created_s FROM billing_transactions) WHERE ${COMPLETED_STATUS_SQL} AND created_s >= ${since7d}`,
    ),
    scalar(
      `SELECT COALESCE(SUM(rev), 0) FROM (SELECT (${AMOUNT_SQL}) AS rev, status, ${CREATED_SECONDS_SQL} AS created_s FROM billing_transactions) WHERE ${COMPLETED_STATUS_SQL} AND created_s >= ${since30d}`,
    ),
    scalar(`SELECT COUNT(*) FROM billing_transactions WHERE ${CARD_PROVIDER_SQL}`),
    scalar(`SELECT COUNT(*) FROM billing_transactions WHERE ${CRYPTO_PROVIDER_SQL}`),
    scalar(`SELECT COUNT(*) FROM subscriptions WHERE LOWER(COALESCE(status, '')) = 'active'`),
    scalar('SELECT COUNT(*) FROM billing_webhook_logs'),
    scalar(
      `SELECT COUNT(*) FROM billing_webhook_logs WHERE datetime(created_at) >= datetime('now', '-1 day')`,
    ),
    scalar(
      `SELECT COUNT(*) FROM billing_webhook_logs WHERE ${WEBHOOK_FAILED_SQL} AND datetime(created_at) >= datetime('now', '-1 day')`,
    ),
    scalar(
      `SELECT COUNT(*) FROM billing_webhook_logs WHERE ${WEBHOOK_FAILED_SQL} AND datetime(created_at) >= datetime('now', '-7 day')`,
    ),
  ])
  return {
    totalTransactions: values[0],
    completedTransactions: values[1],
    pendingTransactions: values[2],
    failedTransactions: values[3],
    refundedTransactions: values[4],
    revenueUsd: roundUsd(values[5]),
    revenue7dUsd: roundUsd(values[6]),
    revenue30dUsd: roundUsd(values[7]),
    cardTransactions: values[8],
    cryptoTransactions: values[9],
    activeSubscriptions: values[10],
    webhooksTotal: values[11],
    webhooks24h: values[12],
    webhookFailures24h: values[13],
    webhookFailures7d: values[14],
  }
}

async function queryBillingOverview(data: AdminBillingInput): Promise<AdminBillingOverview> {
  const limit = Math.min(Math.max(Number(data.limit), 1), 200)
  const search = String(data.search || '').trim().toLowerCase()
  const provider = String(data.provider || '').trim().toLowerCase()
  const where: string[] = []
  const args: Array<string | number | null> = []

  if (search) {
    const pattern = `%${search}%`
    where.push(
      `(LOWER(COALESCE(t.id, '')) LIKE ? OR LOWER(COALESCE(t.payment_id, '')) LIKE ? OR LOWER(COALESCE(t.user_id, '')) LIKE ? OR LOWER(COALESCE(t.plan, '')) LIKE ? OR LOWER(COALESCE(t.provider, '')) LIKE ? OR LOWER(COALESCE(u.email, '')) LIKE ? OR LOWER(COALESCE(u.name, '')) LIKE ?)`,
    )
    args.push(pattern, pattern, pattern, pattern, pattern, pattern, pattern)
  }
  if (provider && provider !== 'all') {
    where.push(`LOWER(COALESCE(t.provider, '')) = ?`)
    args.push(provider)
  }
  const statusClause = billingStatusClause(String(data.status || ''))
  if (statusClause) {
    where.push(statusClause.sql.replace(/\bstatus\b/g, 't.status'))
    args.push(...statusClause.args)
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : ''

  const [summary, countRows, rows, webhookRows] = await Promise.all([
    queryBillingSummary(),
    queryRows(
      `SELECT COUNT(*) AS total FROM billing_transactions t LEFT JOIN user u ON u.id = t.user_id ${whereSql}`,
      args,
    ),
    queryRows(
      `SELECT t.id, t.payment_id, t.user_id, t.plan, t.amount_usd, t.amount, t.currency, t.status, t.provider, t.coupon_id, t.metadata, t.created_at, t.updated_at, u.name AS user_name, u.email AS user_email
       FROM billing_transactions t LEFT JOIN user u ON u.id = t.user_id ${whereSql}
       ORDER BY t.created_at DESC LIMIT ${limit + 1}`,
      args,
    ),
    queryRows(
      `SELECT id, payment_id, provider, status, error_message, metadata, payload, created_at
       FROM billing_webhook_logs ORDER BY created_at DESC LIMIT 60`,
    ),
  ])

  const hasMore = rows.length > limit
  const page = hasMore ? rows.slice(0, limit) : rows
  return {
    summary,
    transactions: page.map(mapTransactionRow),
    webhooks: webhookRows.map(mapWebhookRow),
    filteredTotal: Number(countRows[0]?.total) || 0,
    hasMore,
    generatedAt: new Date().toISOString(),
  }
}

export const __serverFn_getAdminBillingOverview_validator = validateAdminBillingInput
export const __serverFn_getAdminBillingOverview_handler = async ({ data }: { data: ReturnType<typeof __serverFn_getAdminBillingOverview_validator> }): Promise<AdminBillingOverview> => {
    const admin = await requireAdmin()
    return getAdminBillingOverviewCore(admin, data, { source: 'web' })
  }
export const getAdminBillingOverview = createServerFn({ method: 'POST' }).validator(__serverFn_getAdminBillingOverview_validator).handler(__serverFn_getAdminBillingOverview_handler)

async function getAdminBillingOverviewCore(
  admin: AdminSession,
  data: AdminBillingInput,
  context: AdminOperationContext,
): Promise<AdminBillingOverview> {
    const overview = await queryBillingOverview(data)
    await recordAdminAudit(admin, 'admin.billing.view', {
      ...auditContextOptions(context),
      resourceType: 'billing',
      metadata: {
        search: data.search?.trim() || null,
        provider: data.provider?.trim() || null,
        status: data.status?.trim() || null,
        returned: overview.transactions.length,
      },
    })
    return overview
}

export type AdminExportKind =
  | 'platform'
  | 'users'
  | 'transactions'
  | 'webhooks'
  | 'coupons'
  | 'audit'
  | 'subscriptions'
  | 'sponsorships'

export type AdminExportFormat = 'csv' | 'json'

export type AdminExportResult = {
  ok: true
  kind: AdminExportKind
  format: AdminExportFormat
  filename: string
  mimeType: string
  content: string
  recordCount: number
  generatedAt: string
}

type AdminExportInput = {
  kind: AdminExportKind
  format: AdminExportFormat
}

const EXPORT_KINDS: AdminExportKind[] = [
  'platform',
  'users',
  'transactions',
  'webhooks',
  'coupons',
  'audit',
  'subscriptions',
  'sponsorships',
]

function validateAdminExportInput(input: unknown): AdminExportInput {
  const record =
    typeof input === 'object' && input !== null ? (input as Record<string, unknown>) : {}
  const kind = String(record.kind || 'platform') as AdminExportKind
  const format = record.format === 'json' ? 'json' : 'csv'
  return {
    kind: EXPORT_KINDS.includes(kind) ? kind : 'platform',
    format,
  }
}

function csvCell(value: unknown): string {
  let text =
    value === null || value === undefined
      ? ''
      : typeof value === 'object'
        ? JSON.stringify(value)
        : String(value)
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`
  if (/[",\n\r]/.test(text)) return `"${text.replace(/"/g, '""')}"`
  return text
}

function buildCsv(columns: string[], rows: Array<Record<string, unknown>>): string {
  const lines = [columns.map(csvCell).join(',')]
  for (const row of rows) {
    lines.push(columns.map((column) => csvCell(row[column])).join(','))
  }
  return `${lines.join('\r\n')}\r\n`
}

function dateStamp(): string {
  const now = new Date()
  return `${now.getUTCFullYear()}${pad(now.getUTCMonth() + 1)}${pad(now.getUTCDate())}-${pad(now.getUTCHours())}${pad(now.getUTCMinutes())}${pad(now.getUTCSeconds())}`
}

const EXPORT_COLUMNS: Record<Exclude<AdminExportKind, 'platform'>, string[]> = {
  users: [
    'id',
    'name',
    'email',
    'username',
    'emailVerified',
    'twoFactorEnabled',
    'isContributor',
    'isAdmin',
    'createdAt',
    'updatedAt',
  ],
  transactions: [
    'id',
    'paymentId',
    'userId',
    'userName',
    'userEmail',
    'plan',
    'amountUsd',
    'currency',
    'status',
    'provider',
    'couponId',
    'subscriptionId',
    'createdAt',
    'updatedAt',
    'metadata',
  ],
  webhooks: [
    'id',
    'paymentId',
    'provider',
    'status',
    'errorMessage',
    'createdAt',
    'metadata',
    'payload',
  ],
  coupons: [
    'id',
    'code',
    'title',
    'note',
    'status',
    'discountPercent',
    'redemptionLimit',
    'redemptionCount',
    'targetUserId',
    'scope',
    'expiresAt',
    'createdBy',
    'createdAt',
    'metadata',
  ],
  audit: [
    'id',
    'createdAt',
    'action',
    'status',
    'source',
    'method',
    'path',
    'ip',
    'userAgent',
    'userId',
    'actorEmail',
    'actorUserId',
    'actorType',
    'actorId',
    'onBehalfOfUserId',
    'workspaceId',
    'resourceType',
    'resourceId',
    'metadata',
  ],
  subscriptions: [
    'id',
    'userId',
    'userName',
    'userEmail',
    'tier',
    'plan',
    'status',
    'seats',
    'currentPeriodStart',
    'currentPeriodEnd',
    'createdAt',
    'updatedAt',
    'metadata',
  ],
  sponsorships: [
    'id',
    'userId',
    'sponsorName',
    'sponsorEmail',
    'amount',
    'currency',
    'provider',
    'tier',
    'status',
    'txHash',
    'createdAt',
    'metadata',
  ],
}

async function collectExportRows(
  kind: Exclude<AdminExportKind, 'platform'>,
): Promise<Array<Record<string, unknown>>> {
  if (kind === 'users') {
    const rows = await queryRows(
      `SELECT id, name, email, username, email_verified, two_factor_enabled, is_contributor, created_at, updated_at FROM user ORDER BY created_at DESC LIMIT 5000`,
    )
    return rows.map((row) => ({
      id: String(row.id || ''),
      name: String(row.name || ''),
      email: String(row.email || ''),
      username: row.username ? String(row.username) : null,
      emailVerified: Boolean(Number(row.email_verified)) || row.email_verified === 'true',
      twoFactorEnabled: Boolean(Number(row.two_factor_enabled)),
      isContributor: Boolean(Number(row.is_contributor)),
      isAdmin: isAdminAccount({
        userId: String(row.id || ''),
        email: String(row.email || ''),
        emailVerified:
          Boolean(Number(row.email_verified)) || row.email_verified === 'true',
      }),
      createdAt: formatRecentDate(row.created_at),
      updatedAt: row.updated_at ? formatRecentDate(row.updated_at) : null,
    }))
  }
  if (kind === 'transactions') {
    const rows = await queryRows(
      `SELECT t.id, t.payment_id, t.user_id, t.plan, t.amount_usd, t.amount, t.currency, t.status, t.provider, t.coupon_id, t.metadata, t.created_at, t.updated_at, u.name AS user_name, u.email AS user_email
       FROM billing_transactions t LEFT JOIN user u ON u.id = t.user_id
       ORDER BY t.created_at DESC LIMIT 5000`,
    )
    return rows.map((row) => {
      const mapped = mapTransactionRow(row)
      return {
        id: mapped.id,
        paymentId: mapped.paymentId,
        userId: mapped.userId,
        userName: mapped.userName,
        userEmail: mapped.userEmail,
        plan: mapped.plan,
        amountUsd: mapped.amountUsd,
        currency: mapped.currency,
        status: mapped.status,
        provider: mapped.provider,
        couponId: mapped.couponId,
        subscriptionId: mapped.subscriptionId,
        createdAt: mapped.createdAt,
        updatedAt: mapped.updatedAt,
        metadata: mapped.metadata,
      }
    })
  }
  if (kind === 'webhooks') {
    const rows = await queryRows(
      `SELECT id, payment_id, provider, status, error_message, metadata, payload, created_at FROM billing_webhook_logs ORDER BY created_at DESC LIMIT 2000`,
    )
    return rows.map((row) => ({
      id: String(row.id || ''),
      paymentId: row.payment_id ? String(row.payment_id) : null,
      provider: String(row.provider || ''),
      status: String(row.status || ''),
      errorMessage: decryptRawText(row.error_message),
      createdAt: formatRecentDate(row.created_at),
      metadata: decryptRawRecord(row.metadata),
      payload: decryptRawText(row.payload) || '',
    }))
  }
  if (kind === 'coupons') {
    const rows = await queryRows(
      `SELECT id, code, title, note, status, discount_percent, discount_percentage, redemption_limit, redemption_count, target_user_id, expires_at, created_by, metadata, created_at, used_count FROM coupons ORDER BY created_at DESC LIMIT 5000`,
    )
    return rows.map((row) => {
      const metadata = decryptRawRecord(row.metadata)
      return {
        id: String(row.id || ''),
        code: String(row.code || row.id || ''),
        title: decryptRawText(row.title),
        note: decryptRawText(row.note),
        status: String(row.status || 'active'),
        discountPercent: Number(row.discount_percent ?? row.discount_percentage ?? 0) || 0,
        redemptionLimit: Number(row.redemption_limit ?? 1) || 0,
        redemptionCount: Number(row.redemption_count ?? row.used_count ?? 0) || 0,
        targetUserId: row.target_user_id ? String(row.target_user_id) : null,
        scope: String(metadata.scope || 'open'),
        expiresAt: row.expires_at ? String(row.expires_at) : null,
        createdBy: String(row.created_by || ''),
        createdAt: row.created_at ? formatRecentDate(row.created_at) : null,
        metadata,
      }
    })
  }
  if (kind === 'audit') {
    const rows = await queryRows(
      `SELECT id, workspace_id, user_id, actor_email, actor_user_id, actor_type, actor_id, on_behalf_of_user_id, action, resource_type, resource_id, status, source, method, path, ip, user_agent, metadata, created_at
       FROM team_audit_logs ORDER BY created_at DESC LIMIT 5000`,
    )
    return rows.map((row) => ({
      id: String(row.id || ''),
      createdAt: formatRecentDate(row.created_at),
      action: String(row.action || ''),
      status: String(row.status || ''),
      source: row.source ? String(row.source) : null,
      method: row.method ? String(row.method) : null,
      path: decryptRawText(row.path),
      ip: decryptRawText(row.ip),
      userAgent: decryptRawText(row.user_agent),
      userId: String(row.user_id || ''),
      actorEmail: decryptRawText(row.actor_email),
      actorUserId: row.actor_user_id ? String(row.actor_user_id) : null,
      actorType: row.actor_type ? String(row.actor_type) : null,
      actorId: row.actor_id ? String(row.actor_id) : null,
      onBehalfOfUserId: row.on_behalf_of_user_id ? String(row.on_behalf_of_user_id) : null,
      workspaceId: row.workspace_id ? String(row.workspace_id) : null,
      resourceType: row.resource_type ? String(row.resource_type) : null,
      resourceId: row.resource_id ? String(row.resource_id) : null,
      metadata: decryptRawRecord(row.metadata),
    }))
  }
  if (kind === 'subscriptions') {
    const rows = await queryRows(
      `SELECT s.id, s.user_id, s.tier, s.plan, s.status, s.seats, s.current_period_start, s.current_period_end, s.created_at, s.updated_at, s.metadata, u.name AS user_name, u.email AS user_email
       FROM subscriptions s LEFT JOIN user u ON u.id = s.user_id
       ORDER BY s.created_at DESC LIMIT 5000`,
    )
    return rows.map((row) => ({
      id: String(row.id || ''),
      userId: String(row.user_id || ''),
      userName: row.user_name ? String(row.user_name) : null,
      userEmail: row.user_email ? String(row.user_email) : null,
      tier: String(row.tier || ''),
      plan: row.plan ? String(row.plan) : null,
      status: String(row.status || ''),
      seats: Number(row.seats) || 1,
      currentPeriodStart: row.current_period_start ? formatRecentDate(row.current_period_start) : null,
      currentPeriodEnd: row.current_period_end ? formatRecentDate(row.current_period_end) : null,
      createdAt: formatRecentDate(row.created_at),
      updatedAt: row.updated_at ? formatRecentDate(row.updated_at) : null,
      metadata: decryptRawRecord(row.metadata),
    }))
  }
  const rows = await queryRows(
    `SELECT id, user_id, sponsor_name, sponsor_email, amount, currency, provider, tier, status, tx_hash, created_at, metadata FROM sponsorships ORDER BY created_at DESC LIMIT 5000`,
  )
  return rows.map((row) => ({
    id: String(row.id || ''),
    userId: row.user_id ? String(row.user_id) : null,
    sponsorName: decryptRawText(row.sponsor_name),
    sponsorEmail: decryptRawText(row.sponsor_email),
    amount: Number(row.amount) || 0,
    currency: String(row.currency || 'USD'),
    provider: String(row.provider || ''),
    tier: String(row.tier || ''),
    status: String(row.status || ''),
    txHash: decryptRawText(row.tx_hash),
    createdAt: formatRecentDate(row.created_at),
    metadata: decryptRawRecord(row.metadata),
  }))
}

function publicBaseUrl(): string {
  return appBaseUrl()
}

export const __serverFn_generateAdminExport_validator = validateAdminExportInput
export const __serverFn_generateAdminExport_handler = async ({ data }: { data: ReturnType<typeof __serverFn_generateAdminExport_validator> }): Promise<AdminExportResult> => {
    const admin = await requireAdmin()
    return generateAdminExportCore(admin, data, { source: 'web' })
  }
export const generateAdminExport = createServerFn({ method: 'POST' }).validator(__serverFn_generateAdminExport_validator).handler(__serverFn_generateAdminExport_handler)

async function generateAdminExportCore(
  admin: AdminSession,
  data: AdminExportInput,
  context: AdminOperationContext,
): Promise<AdminExportResult> {
    enforceAdminRateLimit(admin.id, 'exports', 30)
    const generatedAt = new Date().toISOString()

    if (data.kind === 'platform') {
      const stats = await collectAdminStats()
      const payload = {
        version: 1,
        kind: 'platform',
        generatedAt,
        generatedBy: { id: admin.id, email: admin.email },
        policyReferences: {
          pricing: `${publicBaseUrl()}/pricing`,
          terms: `${publicBaseUrl()}/terms-of-service`,
          privacy: `${publicBaseUrl()}/privacy-policy`,
          refunds: `${publicBaseUrl()}/refund-policy`,
          feedbackForm: `${publicBaseUrl()}/form/6aae3dab003a7247b90a`,
          paymentMerchantOfRecord: 'Bachs (card payments)',
          cryptoProcessor: 'BlockBee',
        },
        stats,
      }
      const content = JSON.stringify(payload, null, 2)
      const filename = `kylrix-platform-${dateStamp()}.json`
      await recordAdminAudit(admin, 'admin.export', {
        ...auditContextOptions(context),
        resourceType: 'admin_export',
        metadata: { kind: data.kind, format: 'json', filename, recordCount: 1 },
      })
      return {
        ok: true,
        kind: data.kind,
        format: 'json',
        filename,
        mimeType: 'application/json; charset=utf-8',
        content,
        recordCount: 1,
        generatedAt,
      }
    }

    const rows = await collectExportRows(data.kind)
    const columns = EXPORT_COLUMNS[data.kind]
    const filename = `kylrix-${data.kind}-${dateStamp()}.${data.format}`
    let content = ''
    if (data.format === 'json') {
      content = JSON.stringify(
        {
          version: 1,
          kind: data.kind,
          generatedAt,
          generatedBy: { id: admin.id, email: admin.email },
          recordCount: rows.length,
          data: rows,
        },
        null,
        2,
      )
    } else {
      content = buildCsv(columns, rows)
    }
    await recordAdminAudit(admin, 'admin.export', {
      ...auditContextOptions(context),
      resourceType: 'admin_export',
      metadata: {
        kind: data.kind,
        format: data.format,
        filename,
        recordCount: rows.length,
      },
    })
    return {
      ok: true,
      kind: data.kind,
      format: data.format,
      filename,
      mimeType:
        data.format === 'json'
          ? 'application/json; charset=utf-8'
          : 'text/csv; charset=utf-8',
      content,
      recordCount: rows.length,
      generatedAt,
    }
}

export type AdminDocumentKind = 'transaction' | 'platform'

export type AdminDocumentResult = {
  ok: true
  kind: AdminDocumentKind
  filename: string
  mimeType: string
  content: string
  generatedAt: string
}

type AdminDocumentInput = {
  kind: AdminDocumentKind
  transactionId?: string
}

function validateAdminDocumentInput(input: unknown): AdminDocumentInput {
  const record =
    typeof input === 'object' && input !== null ? (input as Record<string, unknown>) : {}
  return {
    kind: record.kind === 'platform' ? 'platform' : 'transaction',
    transactionId:
      typeof record.transactionId === 'string'
        ? record.transactionId.trim().slice(0, 200)
        : undefined,
  }
}

function formatDisplayDate(value: string | null | undefined): string {
  if (!value) return '—'
  const date = new Date(value)
  return (
    date.toLocaleString('en-US', {
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZone: 'UTC',
    }) + ' UTC'
  )
}

function formatMoney(value: number, currency = 'USD'): string {
  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency,
      maximumFractionDigits: 2,
    }).format(value)
  } catch {
    return `${value.toFixed(2)} ${currency}`
  }
}

function renderTable(headers: string[], rows: string[][]): string {
  if (rows.length === 0) {
    return '<p class="muted">No rows recorded.</p>'
  }
  return `<div class="table-wrap"><table><thead><tr>${headers
    .map((header) => `<th>${escapeHtml(header)}</th>`)
    .join('')}</tr></thead><tbody>${rows
    .map((row) => `<tr>${row.map((cell) => `<td>${cell}</td>`).join('')}</tr>`)
    .join('')}</tbody></table></div>`
}

function buildAdminDocumentHtml(input: {
  title: string
  subtitle: string
  generatedBy: AdminSession
  generatedAt: string
  sections: string
}): string {
  const base = publicBaseUrl()
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="robots" content="noindex,nofollow">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(input.title)}</title>
<link rel="stylesheet" href="https://api.fontshare.com/v2/css?f[]=clash-display@400,500,600,700&f[]=satoshi@400,500,700,900&display=swap">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;500;600&display=swap">
<style>
  :root { color-scheme: light; }
  * { box-sizing: border-box; }
  body { margin: 0; background: #ffffff; color: #000000; font-family: 'Satoshi', sans-serif; line-height: 1.5; }
  h1, h2, h3 { font-family: 'Clash Display', 'Satoshi', sans-serif; }
  pre, code { font-family: 'JetBrains Mono', monospace; }
  .page { max-width: 980px; margin: 0 auto; padding: 32px 20px 64px; }
  .toolbar { display: flex; justify-content: flex-end; margin-bottom: 16px; }
  button { border: 1px solid #b7aea1; background: #f6f3ef; color: #000000; border-radius: 10px; padding: 9px 14px; font-size: 12px; font-weight: 700; cursor: pointer; }
  header { border: 1px solid #b7aea1; background: #f6f3ef; border-radius: 18px; padding: 24px; margin-bottom: 18px; }
  .eyebrow { font-size: 10px; letter-spacing: 0.18em; text-transform: uppercase; font-weight: 800; color: #000000; margin: 0 0 8px; }
  h1 { margin: 0; font-size: 26px; line-height: 1.15; }
  .subtitle { margin: 8px 0 0; color: #000000; font-size: 13px; }
  .meta { display: flex; flex-wrap: wrap; gap: 8px 24px; margin-top: 16px; padding-top: 16px; border-top: 1px solid #c9c0b3; font-size: 11px; color: #000000; }
  section { border: 1px solid #b7aea1; background: #f6f3ef; border-radius: 16px; padding: 20px; margin-bottom: 16px; }
  h2 { margin: 0 0 12px; font-size: 15px; }
  h3 { margin: 16px 0 8px; font-size: 12px; text-transform: uppercase; letter-spacing: 0.08em; color: #000000; }
  dl { display: grid; grid-template-columns: minmax(140px, 220px) minmax(0, 1fr); gap: 8px 16px; margin: 0; font-size: 12px; }
  dt { color: #000000; }
  dd { margin: 0; font-weight: 600; word-break: break-word; }
  .table-wrap { overflow-x: auto; border: 1px solid #c9c0b3; border-radius: 12px; background: #ffffff; }
  table { width: 100%; border-collapse: collapse; font-size: 11px; }
  th { background: #f6f3ef; text-align: left; padding: 8px 10px; font-size: 10px; text-transform: uppercase; letter-spacing: 0.06em; color: #000000; white-space: nowrap; }
  td { padding: 8px 10px; border-top: 1px solid #c9c0b3; vertical-align: top; word-break: break-word; }
  pre { margin: 0; padding: 12px; border-radius: 12px; background: #ffffff; border: 1px solid #c9c0b3; font-size: 10.5px; white-space: pre-wrap; word-break: break-word; }
  .muted { color: #000000; font-size: 12px; }
  .notice { border-left: 3px solid #6366f1; padding: 10px 12px; background: #ffffff; border-radius: 8px; font-size: 12px; color: #000000; margin: 12px 0 0; }
  .pill { display: inline-block; border: 1px solid #b7aea1; border-radius: 999px; padding: 2px 8px; font-size: 10px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.04em; background: #ffffff; color: #000000; }
  .ok { color: #ffffff; border-color: #047857; background: #047857; }
  .warn { color: #ffffff; border-color: #b45309; background: #b45309; }
  .bad { color: #ffffff; border-color: #b91c1c; background: #b91c1c; }
  .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(160px, 1fr)); gap: 10px; }
  .metric { border: 1px solid #c9c0b3; border-radius: 12px; padding: 12px; background: #ffffff; }
  .metric strong { display: block; font-size: 19px; margin-top: 2px; }
  .metric span { font-size: 10px; text-transform: uppercase; letter-spacing: 0.06em; color: #000000; }
  a { color: #000000; text-decoration: underline; }
  footer { font-size: 10.5px; color: #000000; margin-top: 18px; text-align: center; }
  @media print { body { background: #ffffff; } .page { max-width: none; padding: 0; } .toolbar { display: none; } section, header { break-inside: avoid; } }
</style>
</head>
<body>
<div class="page">
  <div class="toolbar"><button type="button" onclick="window.print()">Print / Save as PDF</button></div>
  <header>
    <p class="eyebrow">Kylrix · Confidential compliance record</p>
    <h1>${escapeHtml(input.title)}</h1>
    <p class="subtitle">${escapeHtml(input.subtitle)}</p>
    <div class="meta">
      <span>Generated: ${escapeHtml(formatDisplayDate(input.generatedAt))}</span>
      <span>Generated by: ${escapeHtml(input.generatedBy.email)}</span>
      <span>Record generated server-side from Kylrix ledgers</span>
    </div>
  </header>
  ${input.sections}
  <footer>
    Internal compliance evidence · Policies: <a href="${escapeHtml(base)}/terms-of-service">Terms</a> · <a href="${escapeHtml(base)}/privacy-policy">Privacy</a> · <a href="${escapeHtml(base)}/refund-policy">Refunds</a> · <a href="${escapeHtml(base)}/pricing">Pricing</a> · Feedback: <a href="${escapeHtml(base)}/form/6aae3dab003a7247b90a">${escapeHtml(base)}/form/6aae3dab003a7247b90a</a>
  </footer>
</div>
</body>
</html>`
}

async function buildTransactionDocument(
  admin: AdminSession,
  transactionId: string,
  generatedAt: string,
): Promise<AdminDocumentResult> {
  const id = transactionId.trim()
  if (!id) throw new Error('Transaction ID or payment ID is required')
  const candidates = await queryRows(
    `SELECT t.id, t.payment_id, t.user_id, t.plan, t.amount_usd, t.amount, t.currency, t.status, t.provider, t.coupon_id, t.metadata, t.created_at, t.updated_at, u.name AS user_name, u.email AS user_email, u.username AS user_username
     FROM billing_transactions t LEFT JOIN user u ON u.id = t.user_id
     WHERE t.id = ? OR t.payment_id = ? LIMIT 10`,
    [id, id],
  )
  if (candidates.length === 0) throw new Error('Transaction not found')
  const chosen =
    candidates.find(
      (row) =>
        !String(row.id || '').startsWith('bbp_') &&
        ['completed', 'paid', 'succeeded', 'success'].includes(
          String(row.status || '').toLowerCase(),
        ),
    ) ??
    candidates.find((row) => !String(row.id || '').startsWith('bbp_')) ??
    candidates[0]
  const tx = mapTransactionRow(chosen)
  const paymentId = tx.paymentId
  const metadata = tx.metadata

  const targetUserId =
    asString(metadata.giftRecipientId) || asString(metadata.targetUserId) || tx.userId
  const subscriptionRows = tx.subscriptionId
    ? await queryRows(`SELECT * FROM subscriptions WHERE id = ? LIMIT 1`, [tx.subscriptionId])
    : await queryRows(
        `SELECT * FROM subscriptions WHERE user_id = ? ORDER BY created_at DESC LIMIT 1`,
        [targetUserId],
      )
  const subscription = subscriptionRows.at(0)
  const webhooks = await queryRows(
    `SELECT id, provider, status, error_message, metadata, created_at FROM billing_webhook_logs WHERE payment_id = ? ORDER BY created_at ASC LIMIT 100`,
    [paymentId],
  )
  const [resourceAuditRows, recentAuditRows] = await Promise.all([
    queryRows(
      `SELECT id, action, status, source, actor_email, path, ip, metadata, created_at FROM team_audit_logs
       WHERE resource_id = ? ORDER BY created_at ASC LIMIT 50`,
      [paymentId],
    ),
    queryRows(
      `SELECT id, action, status, source, actor_email, path, ip, metadata, created_at FROM team_audit_logs
       WHERE resource_id <> ? OR resource_id IS NULL ORDER BY created_at DESC LIMIT 1000`,
      [paymentId],
    ),
  ])
  const resourceAuditIds = new Set(resourceAuditRows.map((row) => String(row.id || '')))
  const seenAuditIds = new Set<string>()
  const auditEvents = [...resourceAuditRows, ...recentAuditRows]
    .filter((row) => {
      const auditRowId = String(row.id || '')
      if (!auditRowId || seenAuditIds.has(auditRowId)) return false
      seenAuditIds.add(auditRowId)
      if (resourceAuditIds.has(auditRowId)) return true
      return (decryptRawText(row.metadata) || '').includes(paymentId)
    })
    .sort((left, right) => String(left.created_at || '').localeCompare(String(right.created_at || '')))
    .slice(0, 50)

  const statusClass = (status: string) => {
    const normalized = status.toLowerCase()
    if (['success', 'completed', 'paid', 'succeeded', 'active'].includes(normalized)) return 'ok'
    if (['failed', 'signature_failed', 'error', 'refunded', 'disputed'].includes(normalized)) return 'bad'
    return 'warn'
  }

  const txDetails = `
    <section>
      <h2>1. Payment &amp; order record</h2>
      <dl>
        <dt>Transaction ID</dt><dd>${escapeHtml(tx.id)}</dd>
        <dt>Payment / order ID</dt><dd>${escapeHtml(tx.paymentId)}</dd>
        <dt>Provider</dt><dd>${escapeHtml(tx.provider || '—')}</dd>
        <dt>Status</dt><dd><span class="pill ${statusClass(tx.status)}">${escapeHtml(tx.status)}</span></dd>
        <dt>Plan</dt><dd>${escapeHtml(tx.plan || '—')}</dd>
        <dt>Amount</dt><dd>${escapeHtml(formatMoney(tx.amountUsd, tx.currency))}</dd>
        <dt>Payer account</dt><dd>${escapeHtml(tx.userName || '—')} · ${escapeHtml(tx.userEmail || tx.userId)}</dd>
        <dt>Payer user ID</dt><dd>${escapeHtml(tx.userId)}</dd>
        <dt>Coupon ID</dt><dd>${escapeHtml(tx.couponId || '—')}</dd>
        <dt>Created</dt><dd>${escapeHtml(formatDisplayDate(tx.createdAt))}</dd>
        <dt>Updated</dt><dd>${escapeHtml(formatDisplayDate(tx.updatedAt))}</dd>
        <dt>Fulfillment target user</dt><dd>${escapeHtml(targetUserId)}</dd>
        <dt>Subscription ID</dt><dd>${escapeHtml(tx.subscriptionId || (subscription ? String(subscription.id || '') : '—'))}</dd>
      </dl>
      <h3>Provider metadata</h3>
      <pre>${escapeHtml(JSON.stringify(metadata, null, 2))}</pre>
    </section>`

  const entitlement = subscription
    ? `
    <section>
      <h2>2. Entitlement delivered</h2>
      <dl>
        <dt>Subscription ID</dt><dd>${escapeHtml(String(subscription.id || ''))}</dd>
        <dt>Entitled user ID</dt><dd>${escapeHtml(String(subscription.user_id || ''))}</dd>
        <dt>Tier / plan</dt><dd>${escapeHtml(String(subscription.plan || subscription.tier || '—'))}</dd>
        <dt>Status</dt><dd><span class="pill ${statusClass(String(subscription.status || ''))}">${escapeHtml(String(subscription.status || 'unknown'))}</span></dd>
        <dt>Seats</dt><dd>${escapeHtml(String(subscription.seats ?? 1))}</dd>
        <dt>Period start</dt><dd>${escapeHtml(formatDisplayDate(subscription.current_period_start ? formatRecentDate(subscription.current_period_start) : null))}</dd>
        <dt>Period end</dt><dd>${escapeHtml(formatDisplayDate(subscription.current_period_end ? formatRecentDate(subscription.current_period_end) : null))}</dd>
        <dt>Created</dt><dd>${escapeHtml(formatDisplayDate(subscription.created_at ? formatRecentDate(subscription.created_at) : null))}</dd>
      </dl>
    </section>`
    : `
    <section>
      <h2>2. Entitlement delivered</h2>
      <p class="notice">No linked subscription row was found for this transaction. Review whether this was a sponsorship, a gift awaiting claim, or a failed fulfillment before responding to a payment inquiry.</p>
    </section>`

  const webhookTable = renderTable(
    ['Time', 'Provider', 'Status', 'Error', 'Metadata'],
    webhooks.map((row) => [
      escapeHtml(formatDisplayDate(row.created_at ? formatRecentDate(row.created_at) : null)),
      escapeHtml(String(row.provider || '—')),
      `<span class="pill ${statusClass(String(row.status || ''))}">${escapeHtml(String(row.status || 'unknown'))}</span>`,
      escapeHtml(decryptRawText(row.error_message) || '—'),
      `<code>${escapeHtml(JSON.stringify(decryptRawRecord(row.metadata)))}</code>`,
    ]),
  )

  const auditTable = renderTable(
    ['Time', 'Action', 'Status', 'Actor', 'Source', 'Path'],
    auditEvents.map((row) => [
      escapeHtml(formatDisplayDate(row.created_at ? formatRecentDate(row.created_at) : null)),
      escapeHtml(String(row.action || '')),
      escapeHtml(String(row.status || '')),
      escapeHtml(decryptRawText(row.actor_email) || '—'),
      escapeHtml(String(row.source || '')),
      escapeHtml(decryptRawText(row.path) || ''),
    ]),
  )

  const sections = `
    ${txDetails}
    ${entitlement}
    <section>
      <h2>3. Payment verification &amp; webhook timeline</h2>
      <p class="muted">${webhooks.length} webhook event${webhooks.length === 1 ? '' : 's'} recorded for payment ID ${escapeHtml(paymentId)}. Webhook signatures are verified by the payment adapter before fulfillment runs.</p>
      ${webhookTable}
    </section>
    <section>
      <h2>4. Related audit trail</h2>
      ${auditTable}
    </section>
    <section>
      <h2>5. Customer policy &amp; support references</h2>
      <dl>
        <dt>Refund policy</dt><dd><a href="${escapeHtml(publicBaseUrl())}/refund-policy">${escapeHtml(publicBaseUrl())}/refund-policy</a></dd>
        <dt>Terms of service</dt><dd><a href="${escapeHtml(publicBaseUrl())}/terms-of-service">${escapeHtml(publicBaseUrl())}/terms-of-service</a></dd>
        <dt>Pricing</dt><dd><a href="${escapeHtml(publicBaseUrl())}/pricing">${escapeHtml(publicBaseUrl())}/pricing</a></dd>
        <dt>Feedback form</dt><dd><a href="${escapeHtml(publicBaseUrl())}/form/6aae3dab003a7247b90a">${escapeHtml(publicBaseUrl())}/form/6aae3dab003a7247b90a</a></dd>
        <dt>Card merchant of record</dt><dd>Bachs</dd>
        <dt>Crypto processor</dt><dd>BlockBee</dd>
      </dl>
      <p class="notice">Card payments are processed by Bachs as merchant of record. Crypto payments are processed by BlockBee and are generally irreversible. This dossier is generated from Kylrix transaction, subscription, webhook, and audit ledgers and excludes vault secrets, authentication tokens, and encrypted user content.</p>
    </section>`

  const filename = `kylrix-fulfillment-${tx.paymentId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 48) || 'transaction'}.html`
  return {
    ok: true,
    kind: 'transaction',
    filename,
    mimeType: 'text/html; charset=utf-8',
    content: buildAdminDocumentHtml({
      title: 'Payment Fulfillment & Chargeback Evidence Dossier',
      subtitle: `Transaction ${tx.id} · Payment ${tx.paymentId}`,
      generatedBy: admin,
      generatedAt,
      sections,
    }),
    generatedAt,
  }
}

async function buildPlatformDocument(
  admin: AdminSession,
  generatedAt: string,
): Promise<AdminDocumentResult> {
  const [stats, overview] = await Promise.all([
    collectAdminStats(),
    queryBillingOverview({ limit: 25 }),
  ])
  const failedWebhookCount = stats.webhookFailures24h
  const pendingCount = stats.transactionsPending
  const checks: Array<{ label: string; status: 'pass' | 'attention'; detail: string }> = [
    {
      label: 'Admin access control',
      status: 'pass',
      detail: 'Authenticated session is required first; access then requires a verified email match or provisioned user id in the server-only admin allowlist on every admin server function.',
    },
    {
      label: 'Admin action auditing',
      status: 'pass',
      detail: `${stats.auditEvents24h} audit events recorded in the last 24 hours. Admin access, exports, document generation, email sends, coupon changes, and AI analyses are audited.`,
    },
    {
      label: 'Webhook verification & failures',
      status: failedWebhookCount === 0 ? 'pass' : 'attention',
      detail:
        failedWebhookCount === 0
          ? 'No failed or signature-rejected webhooks in the last 24 hours.'
          : `${failedWebhookCount} failed or signature-rejected webhook event(s) in the last 24 hours require reconciliation review.`,
    },
    {
      label: 'Pending fulfillment reconciliation',
      status: pendingCount === 0 ? 'pass' : 'attention',
      detail:
        pendingCount === 0
          ? 'No pending payment transactions awaiting fulfillment.'
          : `${pendingCount} transaction(s) are pending/processing. Confirm each has a successful webhook and linked entitlement.`,
    },
    {
      label: 'Transaction-to-entitlement linkage',
      status: 'pass',
      detail: `${stats.transactionsCompleted} completed transaction(s); ${stats.activeSubscriptions} active subscription row(s) present. Use per-transaction dossiers to verify individual fulfillment chains.`,
    },
    {
      label: 'Public policies & feedback surface',
      status: 'pass',
      detail: 'Terms of service, privacy policy, refund policy, pricing, and the Kylrix Feedback Form are published for customer and processor review.',
    },
    {
      label: 'Data minimization',
      status: 'pass',
      detail: 'Admin exports and documents exclude vault plaintext, encrypted vault payloads, password hashes, session tokens, and payment provider secrets.',
    },
  ]

  const checksTable = renderTable(
    ['Control', 'Result', 'Evidence'],
    checks.map((check) => [
      escapeHtml(check.label),
      `<span class="pill ${check.status === 'pass' ? 'ok' : 'warn'}">${check.status === 'pass' ? 'ready' : 'attention'}</span>`,
      escapeHtml(check.detail),
    ]),
  )

  const metrics = `
    <section>
      <h2>1. Platform snapshot</h2>
      <div class="grid">
        <div class="metric"><span>Users</span><strong>${stats.totalUsers}</strong></div>
        <div class="metric"><span>Paid users</span><strong>${stats.paidUsers}</strong></div>
        <div class="metric"><span>Workspaces</span><strong>${stats.workspaces}</strong></div>
        <div class="metric"><span>Completed transactions</span><strong>${stats.transactionsCompleted}</strong></div>
        <div class="metric"><span>Revenue recognized</span><strong>${escapeHtml(formatMoney(stats.revenueUsd))}</strong></div>
        <div class="metric"><span>Active subscriptions</span><strong>${stats.activeSubscriptions}</strong></div>
        <div class="metric"><span>Webhook failures (24h)</span><strong>${stats.webhookFailures24h}</strong></div>
        <div class="metric"><span>Pending transactions</span><strong>${stats.transactionsPending}</strong></div>
        <div class="metric"><span>Audit events (24h)</span><strong>${stats.auditEvents24h}</strong></div>
      </div>
    </section>`

  const controls = `
    <section>
      <h2>2. Compliance controls &amp; evidence readiness</h2>
      ${checksTable}
    </section>`

  const txTable = renderTable(
    ['Created', 'Transaction', 'Payment', 'User', 'Plan', 'Amount', 'Provider', 'Status'],
    overview.transactions.map((tx) => [
      escapeHtml(formatDisplayDate(tx.createdAt)),
      escapeHtml(tx.id),
      escapeHtml(tx.paymentId),
      escapeHtml(tx.userEmail || tx.userId),
      escapeHtml(tx.plan),
      escapeHtml(formatMoney(tx.amountUsd, tx.currency)),
      escapeHtml(tx.provider),
      `<span class="pill ${['completed', 'paid', 'succeeded', 'success'].includes(tx.status.toLowerCase()) ? 'ok' : tx.status.toLowerCase() === 'failed' ? 'bad' : 'warn'}">${escapeHtml(tx.status)}</span>`,
    ]),
  )

  const ledger = `
    <section>
      <h2>3. Recent transaction ledger (latest 25)</h2>
      ${txTable}
    </section>`

  const webhookTable = renderTable(
    ['Created', 'Payment', 'Provider', 'Status', 'Error'],
    overview.webhooks.slice(0, 25).map((hook) => [
      escapeHtml(formatDisplayDate(hook.createdAt)),
      escapeHtml(hook.paymentId || '—'),
      escapeHtml(hook.provider),
      `<span class="pill ${['success', 'processed', 'ok'].includes(hook.status.toLowerCase()) ? 'ok' : 'warn'}">${escapeHtml(hook.status)}</span>`,
      escapeHtml(hook.errorMessage || '—'),
    ]),
  )

  const webhookSection = `
    <section>
      <h2>4. Recent webhook activity (latest 25)</h2>
      <p class="muted">${stats.webhooksTotal} total webhook log row(s); ${stats.webhooks24h} in the last 24 hours; ${stats.webhookFailures7d} failed or signature-rejected in the last 7 days.</p>
      ${webhookTable}
    </section>`

  const policySection = `
    <section>
      <h2>5. Policy &amp; evidence references</h2>
      <dl>
        <dt>Terms of Service</dt><dd><a href="${escapeHtml(publicBaseUrl())}/terms-of-service">${escapeHtml(publicBaseUrl())}/terms-of-service</a></dd>
        <dt>Privacy Policy</dt><dd><a href="${escapeHtml(publicBaseUrl())}/privacy-policy">${escapeHtml(publicBaseUrl())}/privacy-policy</a></dd>
        <dt>Refund Policy</dt><dd><a href="${escapeHtml(publicBaseUrl())}/refund-policy">${escapeHtml(publicBaseUrl())}/refund-policy</a></dd>
        <dt>Pricing</dt><dd><a href="${escapeHtml(publicBaseUrl())}/pricing">${escapeHtml(publicBaseUrl())}/pricing</a></dd>
        <dt>Feedback</dt><dd><a href="${escapeHtml(publicBaseUrl())}/form/6aae3dab003a7247b90a">Kylrix Feedback Form</a></dd>
        <dt>Data stores</dt><dd>Turso/libSQL: user, billing_transactions, billing_webhook_logs, subscriptions, coupons, team_audit_logs</dd>
      </dl>
    </section>`

  const filename = `kylrix-compliance-report-${dateStamp()}.html`
  return {
    ok: true,
    kind: 'platform',
    filename,
    mimeType: 'text/html; charset=utf-8',
    content: buildAdminDocumentHtml({
      title: 'Platform Compliance & Fulfillment Readiness Report',
      subtitle: 'Deployment-wide snapshot of access controls, payment verification, fulfillment linkage, and audit evidence',
      generatedBy: admin,
      generatedAt,
      sections: `${metrics}${controls}${ledger}${webhookSection}${policySection}`,
    }),
    generatedAt,
  }
}

export const __serverFn_generateAdminDocument_validator = validateAdminDocumentInput
export const __serverFn_generateAdminDocument_handler = async ({ data }: { data: ReturnType<typeof __serverFn_generateAdminDocument_validator> }): Promise<AdminDocumentResult> => {
    const admin = await requireAdmin()
    return generateAdminDocumentCore(admin, data, { source: 'web' })
  }
export const generateAdminDocument = createServerFn({ method: 'POST' }).validator(__serverFn_generateAdminDocument_validator).handler(__serverFn_generateAdminDocument_handler)

async function generateAdminDocumentCore(
  admin: AdminSession,
  data: AdminDocumentInput,
  context: AdminOperationContext,
): Promise<AdminDocumentResult> {
    enforceAdminRateLimit(admin.id, 'documents', 30)
    const generatedAt = new Date().toISOString()
    const result =
      data.kind === 'platform'
        ? await buildPlatformDocument(admin, generatedAt)
        : await buildTransactionDocument(admin, data.transactionId || '', generatedAt)
    await recordAdminAudit(admin, 'admin.compliance.document', {
      ...auditContextOptions(context),
      resourceType: 'compliance_document',
      resourceId: data.kind === 'transaction' ? (data.transactionId) : null,
      metadata: {
        kind: result.kind,
        filename: result.filename,
      },
    })
    return result
}

export type AdminAiResult = {
  ok: true
  provider: 'workers-ai' | 'google-ai' | 'openai' | 'rules'
  configured: boolean
  analysis: string
  generatedAt: string
  note: string
}

type AdminAiInput = {
  question?: string
}

function validateAdminAiInput(input: unknown): AdminAiInput {
  const record =
    typeof input === 'object' && input !== null ? (input as Record<string, unknown>) : {}
  return {
    question: typeof record.question === 'string' ? record.question.trim().slice(0, 1500) : '',
  }
}

function sanitizeStatsForAi(stats: AdminStats) {
  return {
    generatedAt: stats.generatedAt,
    totals: {
      users: stats.totalUsers,
      newUsers7d: stats.newUsers7d,
      newUsers30d: stats.newUsers30d,
      activeSessions: stats.activeSessions,
      proUsers: stats.proUsers,
      teamsUsers: stats.teamsUsers,
      paidUsers: stats.paidUsers,
      contributorUsers: stats.contributorUsers,
      lockedAccounts: stats.lockedAccounts,
      workspaces: stats.workspaces,
      workspaceObjects: stats.workspaceObjects,
      workspaceMembers: stats.workspaceMembers,
    },
    content: {
      ideas: stats.ideas,
      goals: stats.goals,
      events: stats.events,
      forms: stats.forms,
      vaultItems: stats.vaultItems,
      totpSecrets: stats.totpSecrets,
      workflows: stats.workflows,
      threads: stats.threads,
      threadMessages: stats.threadMessages,
      comments: stats.comments,
      tags: stats.tags,
    },
    usage: {
      apiRequestsToday: stats.apiRequestsToday,
      apiKeysActive: stats.apiKeysActive,
      auditEvents24h: stats.auditEvents24h,
      securityEvents24h: stats.securityEvents24h,
      tokenSecurityEvents24h: stats.tokenSecurityEvents24h,
      publicVaultReports7d: stats.publicVaultReports,
    },
    billing: {
      transactionsTotal: stats.transactionsTotal,
      transactionsCompleted: stats.transactionsCompleted,
      transactionsPending: stats.transactionsPending,
      transactionsFailed: stats.transactionsFailed,
      transactionsRefunded: stats.transactionsRefunded,
      cardTransactions: stats.cardTransactions,
      cryptoTransactions: stats.cryptoTransactions,
      otherProviderTransactions: stats.otherProviderTransactions,
      revenueUsd: stats.revenueUsd,
      revenue7dUsd: stats.revenue7dUsd,
      revenue30dUsd: stats.revenue30dUsd,
      activeSubscriptions: stats.activeSubscriptions,
      webhooksTotal: stats.webhooksTotal,
      webhooks24h: stats.webhooks24h,
      webhookFailures24h: stats.webhookFailures24h,
      webhookFailures7d: stats.webhookFailures7d,
      couponsActive: stats.couponsActive,
      couponsRedeemed: stats.couponsRedeemed,
      sponsorshipsTotal: stats.sponsorshipsTotal,
      sponsorshipsUsd: stats.sponsorshipsUsd,
    },
    dailyLast14Days: stats.analytics.map((day) => ({
      date: day.date,
      signups: day.users,
      completedTransactions: day.transactions,
      revenueUsd: day.revenueUsd,
    })),
  }
}

function rulesBriefing(stats: AdminStats, question: string): string {
  const lines = [
    'Computed operations briefing (no external AI provider configured):',
    `- Users: ${stats.totalUsers} total, ${stats.newUsers7d} new in 7 days, ${stats.newUsers30d} new in 30 days; ${stats.activeSessions} active sessions.`,
    `- Revenue: $${stats.revenueUsd.toFixed(2)} recognized across ${stats.transactionsCompleted} completed transactions; $${stats.revenue30dUsd.toFixed(2)} in the last 30 days.`,
    `- Fulfillment health: ${stats.activeSubscriptions} active subscriptions; ${stats.transactionsPending} pending transaction(s); ${stats.webhookFailures24h} webhook failure(s) in 24h.`,
    `- Content footprint: ${stats.ideas} ideas, ${stats.goals} goals, ${stats.events} events, ${stats.forms} forms, ${stats.vaultItems} vault items, ${stats.workspaces} workspaces.`,
  ]
  if (stats.transactionsPending > 0) {
    lines.push('- Action: reconcile pending transactions against webhook logs and subscription rows.')
  }
  if (stats.webhookFailures24h > 0) {
    lines.push('- Action: review failed or signature-rejected webhooks in Billing & Compliance.')
  }
  if (question) {
    lines.push(`- Question received: "${question.slice(0, 200)}". Configure an AI provider on the server for narrative analysis.`)
  }
  return lines.join('\n')
}

export const __serverFn_runAdminAiAnalysis_validator = validateAdminAiInput
export const __serverFn_runAdminAiAnalysis_handler = async ({ data }: { data: ReturnType<typeof __serverFn_runAdminAiAnalysis_validator> }): Promise<AdminAiResult> => {
    const admin = await requireAdmin()
    return runAdminAiAnalysisCore(admin, data, { source: 'web' })
  }
export const runAdminAiAnalysis = createServerFn({ method: 'POST' }).validator(__serverFn_runAdminAiAnalysis_validator).handler(__serverFn_runAdminAiAnalysis_handler)

async function runAdminAiAnalysisCore(
  admin: AdminSession,
  data: AdminAiInput,
  context: AdminOperationContext,
): Promise<AdminAiResult> {
    enforceAdminRateLimit(admin.id, 'ai', 5)
    const stats = await collectAdminStats()
    const aggregate = sanitizeStatsForAi(stats)
    const generatedAt = new Date().toISOString()
    const question = data.question || ''
    const systemPrompt =
      'You are a cautious operations and compliance analyst for Kylrix. ' +
      'You receive only aggregate, de-identified platform metrics. Never invent user identities or personal data. ' +
      'Do not request secrets, vault plaintext, or user content. Give a concise executive briefing with: (1) key observations, ' +
      '(2) revenue and fulfillment risks, (3) operational or compliance follow-ups. Use plain language and quantify anything you claim.'
    const userPrompt = `Aggregate platform metrics (JSON):\n${JSON.stringify(aggregate)}\n\nAdmin question (optional): ${question || 'Summarize platform health, revenue, fulfillment integrity, and compliance readiness.'}`

    const completion = await runAgentCompletion({
      system: systemPrompt,
      prompt: userPrompt,
    })

    const analysis = completion?.text || rulesBriefing(stats, question)
    const provider = completion?.provider || 'rules'
    await recordAdminAudit(admin, 'admin.ai.analyze', {
      ...auditContextOptions(context),
      resourceType: 'admin_ai',
      metadata: {
        provider,
        configured: Boolean(completion),
        questionLength: question.length,
      },
    })

    return {
      ok: true,
      provider,
      configured: Boolean(completion),
      analysis,
      generatedAt,
      note: completion
        ? 'Only aggregate platform counts and revenue totals were sent to the configured AI provider. No user content, vault data, or personal identifiers were included.'
        : 'No server AI provider is configured, so a deterministic briefing was computed from aggregate metrics. Configure CLOUDFLARE_ACCOUNT_ID/CLOUDFLARE_API_TOKEN, GOOGLE_API_KEY, or OPENAI_API_KEY/OPENROUTER_API_KEY to enable narrative analysis.',
    }
}

export type AdminOperation =
  | 'stats'
  | 'users.list'
  | 'coupons.list'
  | 'coupons.create'
  | 'coupons.revoke'
  | 'coupons.delete'
  | 'emails.send'
  | 'emails.sendTemplate'
  | 'emails.templates.list'
  | 'emails.templates.create'
  | 'emails.templates.update'
  | 'emails.templates.delete'
  | 'emails.recipients.list'
  | 'emails.loops.status'
  | 'emails.lists.create'
  | 'emails.contacts.sync'
  | 'emails.campaign.sync'
  | 'emails.campaign.render'
  | 'emails.campaign.preview'
  | 'seal.status'
  | 'billing.overview'
  | 'exports.generate'
  | 'documents.generate'
  | 'ai.analyze'

export const ADMIN_OPERATIONS: readonly AdminOperation[] = [
  'stats',
  'users.list',
  'coupons.list',
  'coupons.create',
  'coupons.revoke',
  'coupons.delete',
  'emails.send',
  'emails.sendTemplate',
  'emails.templates.list',
  'emails.templates.create',
  'emails.templates.update',
  'emails.templates.delete',
  'emails.recipients.list',
  'emails.loops.status',
  'emails.lists.create',
  'emails.contacts.sync',
  'emails.campaign.sync',
  'emails.campaign.render',
  'emails.campaign.preview',
  'seal.status',
  'billing.overview',
  'exports.generate',
  'documents.generate',
  'ai.analyze',
]

export function isAdminOperation(value: string): value is AdminOperation {
  return (ADMIN_OPERATIONS as readonly string[]).includes(value)
}

function couponIdFrom(input: unknown): { couponId: string } {
  return {
    couponId:
      typeof input === 'object' && input !== null
        ? String((input as Record<string, unknown>).couponId ?? '').slice(0, 120)
        : '',
  }
}

/**
 * Sessionless admin entrypoint for the API/MCP surfaces. The caller must hold a
 * personal PAT or OAuth token (not workspace-scoped or delegated), belong to the
 * ADMINS allowlist, and have passed the security:write scope check.
 */
async function runAdminOperationInternal(
  actor: AdminAuditActor,
  operation: AdminOperation,
  input: unknown,
  options: { source?: 'api' | 'mcp'; path?: string; method?: string } = {},
): Promise<unknown> {
  const source = options.source === 'mcp' ? 'mcp' : 'api'
  const admin = await requirePersonalAdmin(actor, source)
  enforceAdminRateLimit(admin.id, 'operations', 120)
  await recordAdminAudit(admin, 'admin.api.access', {
    source,
    path: options.path ?? (source === 'mcp' ? `mcp:${operation}` : `/api/v1/admin/${operation}`),
    method: options.method ?? 'POST',
    resourceType: 'admin',
    metadata: { operation },
  })
  const context: AdminOperationContext = {
    source,
    path: options.path,
    method: options.method,
  }
  switch (operation) {
    case 'stats':
      return collectAdminStats()
    case 'users.list':
      return listAdminUsersCore(admin, validateAdminUsersInput(input), context)
    case 'coupons.list':
      return listAdminCouponsCore()
    case 'coupons.create':
      return createAdminCouponCore(admin, validateCreateCouponInput(input), context)
    case 'coupons.revoke':
      return revokeAdminCouponCore(admin, couponIdFrom(input), context)
    case 'coupons.delete':
      return deleteAdminCouponCore(admin, couponIdFrom(input), context)
    case 'emails.send':
      return sendAdminEmailsCore(admin, validateSendAdminEmailsInput(input), context)
    case 'emails.sendTemplate':
      return sendAdminEmailTemplateCore(
        admin,
        validateSendAdminEmailTemplateInput(input),
        context,
      )
    case 'emails.templates.list':
      return listAdminEmailTemplatesCore(admin, context)
    case 'emails.templates.create':
      return createAdminEmailTemplateCore(
        admin,
        validateCreateAdminEmailTemplateInput(input),
        context,
      )
    case 'emails.templates.update':
      return updateAdminEmailTemplateCore(
        admin,
        validateUpdateAdminEmailTemplateInput(input),
        context,
      )
    case 'emails.templates.delete':
      return deleteAdminEmailTemplateCore(
        admin,
        validateDeleteAdminEmailTemplateInput(input),
        context,
      )
    case 'emails.recipients.list':
      return listAdminEmailRecipientsCore(
        admin,
        validateListAdminEmailRecipientsInput(input),
        context,
      )
    case 'emails.loops.status':
      return getAdminEmailLoopsStatusCore(admin, context)
    case 'emails.lists.create':
      return createAdminEmailListCore(
        admin,
        validateCreateAdminEmailListInput(input),
        context,
      )
    case 'emails.contacts.sync':
      return syncAdminEmailContactsCore(
        admin,
        validateSyncAdminEmailContactsInput(input),
        context,
      )
    case 'emails.campaign.sync':
      return syncAdminEmailCampaignCore(
        admin,
        validateSyncAdminEmailCampaignInput(input),
        context,
      )
    case 'emails.campaign.render':
      return renderAdminEmailCampaignCore(
        admin,
        validateRenderAdminEmailCampaignInput(input),
        context,
      )
    case 'emails.campaign.preview':
      return previewAdminEmailCampaignCore(
        admin,
        validatePreviewAdminEmailCampaignInput(input),
        context,
      )
    case 'seal.status':
      return getSealKeyStatusCore(admin, context)
    case 'billing.overview':
      return getAdminBillingOverviewCore(admin, validateAdminBillingInput(input), context)
    case 'exports.generate':
      return generateAdminExportCore(admin, validateAdminExportInput(input), context)
    case 'documents.generate':
      return generateAdminDocumentCore(admin, validateAdminDocumentInput(input), context)
    case 'ai.analyze':
      return runAdminAiAnalysisCore(admin, validateAdminAiInput(input), context)
  }
}

export const runAdminOperation = createServerOnlyFn(runAdminOperationInternal)
