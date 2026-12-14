import { createServerFn } from '@tanstack/react-start'
import { getRequestHeaders } from '@tanstack/react-start/server'
import { desc, eq, inArray } from 'drizzle-orm'
import { auth } from './auth'
import { db, schema } from './db/client'
import { sendMailerooEmail } from './email'

type AdminSession = {
  id: string
  name: string
  email: string
  isAdmin: boolean
}

function isEmailInAdminList(email?: string | null): boolean {
  const normalized = String(email || '').trim().toLowerCase()
  if (!normalized) return false
  const adminList = String(process.env.ADMINS || '')
    .split(',')
    .map((entry) => entry.trim().toLowerCase())
    .filter(Boolean)
  return adminList.includes(normalized)
}

async function resolveAdminSession(): Promise<AdminSession | null> {
  const session = await auth.api.getSession({ headers: getRequestHeaders() })
  if (!session?.user?.id) return null
  const account = session.user as typeof session.user & {
    isAdmin?: boolean
    labels?: unknown
  }
  const labels = Array.isArray(account.labels) ? account.labels : []
  const isAdmin =
    Boolean(account.isAdmin) ||
    labels.includes('admin') ||
    isEmailInAdminList(session.user.email)
  return {
    id: session.user.id,
    name: session.user.name || session.user.email || 'Admin',
    email: session.user.email || '',
    isAdmin,
  }
}

async function requireAdmin(): Promise<AdminSession> {
  const session = await resolveAdminSession()
  if (!session) throw new Error('Unauthorized')
  if (!session.isAdmin) throw new Error('Forbidden: admin privileges required')
  return session
}

async function scalar(query: string): Promise<number> {
  try {
    const result = await db.$client.execute(query)
    const row = result.rows[0] as Record<string, unknown> | undefined
    if (!row) return 0
    return Number(Object.values(row)[0]) || 0
  } catch {
    return 0
  }
}

const CREATED_SECONDS_SQL = `CAST(CASE
  WHEN typeof(created_at) IN ('integer', 'real') OR created_at GLOB '[0-9]*'
    THEN CASE WHEN CAST(created_at AS INTEGER) > 100000000000 THEN CAST(created_at AS INTEGER) / 1000 ELSE CAST(created_at AS INTEGER) END
  ELSE strftime('%s', created_at)
END AS INTEGER)`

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
  if (/^\d+$/.test(text)) {
    const value = Number(text)
    const ms = value > 100_000_000_000 ? value : value * 1000
    const date = new Date(ms)
    if (Number.isFinite(date.getTime())) return date.toISOString()
  }
  const parsed = new Date(text)
  if (Number.isFinite(parsed.getTime())) return parsed.toISOString()
  const asNumber = Number(text)
  if (Number.isFinite(asNumber)) {
    return new Date(asNumber > 100_000_000_000 ? asNumber : asNumber * 1000).toISOString()
  }
  return new Date().toISOString()
}

export type AdminAnalyticsDay = {
  name: string
  users: number
}

export type AdminStats = {
  totalUsers: number
  newUsers7d: number
  newUsers30d: number
  activeSessions: number
  workspaces: number
  workspaceObjects: number
  notes: number
  goals: number
  events: number
  forms: number
  vaultItems: number
  apiRequestsToday: number
  auditEvents24h: number
  proUsers: number
  teamsUsers: number
  paidUsers: number
  recentUsers: Array<{ name: string; email: string; date: string }>
  analytics: AdminAnalyticsDay[]
  generatedAt: string
}

export const isCurrentUserAdmin = createServerFn({ method: 'GET' }).handler(
  async (): Promise<boolean> => {
    try {
      const session = await resolveAdminSession()
      return Boolean(session?.isAdmin)
    } catch {
      return false
    }
  },
)

export const getAdminStats = createServerFn({ method: 'GET' }).handler(
  async (): Promise<AdminStats> => {
    await requireAdmin()
    const nowSec = Math.floor(Date.now() / 1000)
    const since7d = nowSec - 7 * 86_400
    const since30d = nowSec - 30 * 86_400

    const [
      totalUsers,
      newUsers7d,
      newUsers30d,
      activeSessions,
      workspaces,
      workspaceObjects,
      notes,
      goals,
      events,
      forms,
      vaultItems,
      apiRequestsToday,
      auditEvents24h,
      proUsers,
      teamsUsers,
      paidUsers,
      recentRows,
      analyticsRows,
    ] = await Promise.all([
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
      scalar('SELECT COUNT(*) FROM ideas'),
      scalar('SELECT COUNT(*) FROM goals'),
      scalar('SELECT COUNT(*) FROM events'),
      scalar('SELECT COUNT(*) FROM forms'),
      scalar('SELECT COUNT(*) FROM vault_items'),
      scalar(
        `SELECT COALESCE(SUM(hour_count), 0) FROM api_user_rate_state WHERE hour_key = strftime('%Y%m%d', 'now')`,
      ),
      scalar(
        `SELECT COUNT(*) FROM team_audit_logs WHERE datetime(created_at) >= datetime('now', '-1 day')`,
      ),
      scalar(
        `SELECT COUNT(DISTINCT user_id) FROM subscriptions WHERE UPPER(COALESCE(NULLIF(plan, ''), tier)) = 'PRO' AND status = 'active' AND COALESCE(metadata, '') NOT LIKE '%contributorGrant%'`,
      ),
      scalar(
        `SELECT COUNT(DISTINCT user_id) FROM subscriptions WHERE UPPER(COALESCE(NULLIF(plan, ''), tier)) IN ('TEAMS', 'ORG') AND status = 'active'`,
      ),
      scalar(
        `SELECT COUNT(DISTINCT user_id) FROM subscriptions WHERE UPPER(COALESCE(NULLIF(plan, ''), tier)) IN ('PRO', 'TEAMS', 'ORG', 'LIFETIME') AND status = 'active' AND COALESCE(metadata, '') NOT LIKE '%contributorGrant%'`,
      ),
      (async () => {
        try {
          const result = await db.$client.execute(
            `SELECT id, name, email, ${CREATED_SECONDS_SQL} AS created_s FROM user ORDER BY created_s DESC LIMIT 8`,
          )
          return result.rows as unknown as Array<Record<string, unknown>>
        } catch {
          return [] as Array<Record<string, unknown>>
        }
      })(),
      (async () => {
        try {
          const result = await db.$client.execute(
            `SELECT date(created_s, 'unixepoch') AS day, COUNT(*) AS count FROM (
               SELECT ${CREATED_SECONDS_SQL} AS created_s FROM user
             ) WHERE created_s >= ${nowSec - 6 * 86_400} GROUP BY day ORDER BY day ASC`,
          )
          return result.rows as unknown as Array<Record<string, unknown>>
        } catch {
          return [] as Array<Record<string, unknown>>
        }
      })(),
    ])

    const recentUsers = recentRows.map((row) => ({
      name: String(row.name || 'User'),
      email: String(row.email || ''),
      date: formatRecentDate(row.created_s),
    }))

    const byDay = new Map<string, number>()
    for (const row of analyticsRows) {
      byDay.set(String(row.day), Number(row.count) || 0)
    }
    const analytics = Array.from({ length: 7 }, (_, index) => {
      const day = isoDayUtc(index - 6)
      return {
        name: new Date(`${day}T00:00:00Z`).toLocaleDateString('en-US', {
          weekday: 'short',
          timeZone: 'UTC',
        }),
        users: byDay.get(day) || 0,
      }
    })

    return {
      totalUsers,
      newUsers7d,
      newUsers30d,
      activeSessions,
      workspaces,
      workspaceObjects,
      notes,
      goals,
      events,
      forms,
      vaultItems,
      apiRequestsToday,
      auditEvents24h,
      proUsers,
      teamsUsers,
      paidUsers,
      recentUsers,
      analytics,
      generatedAt: new Date().toISOString(),
    }
  },
)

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
    search: typeof record.search === 'string' ? record.search : '',
    verifiedOnly: record.verifiedOnly === true,
    limit: Number(record.limit) || 100,
  }
}

export const listAdminUsers = createServerFn({ method: 'POST' })
  .validator(validateAdminUsersInput)
  .handler(async ({ data }): Promise<AdminUserListResult> => {
    await requireAdmin()
    const search = String(data.search || '').trim().toLowerCase()
    const verifiedOnly = Boolean(data.verifiedOnly)
    const limit = Math.min(Math.max(Number(data.limit || 100), 1), 200)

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
        db.$client.execute({ sql: `SELECT COUNT(*) AS total FROM user ${whereSql}`, args }),
        db.$client.execute({
          sql: `SELECT id, name, email, username, email_verified, ${CREATED_SECONDS_SQL} AS created_s FROM user ${whereSql} ORDER BY created_s DESC LIMIT ${limit}`,
          args,
        }),
      ])

      const rawTotal = Number((countResult.rows[0] as Record<string, unknown>)?.total) || 0
      const users = (rowsResult.rows as unknown as Array<Record<string, unknown>>).map((row) => ({
        id: String(row.id || ''),
        name: String(row.name || 'Anonymous'),
        email: String(row.email || ''),
        username: row.username ? String(row.username) : null,
        status: 'active',
        role: isEmailInAdminList(String(row.email || '')) ? 'admin' : 'user',
        joinDate: new Date(formatRecentDate(row.created_s)).toLocaleDateString('en-US', {
          month: 'short',
          day: '2-digit',
          year: 'numeric',
        }),
        emailVerification:
          Boolean(Number(row.email_verified)) || row.email_verified === 'true',
        labels: isEmailInAdminList(String(row.email || '')) ? ['admin'] : [],
      }))

      return {
        users,
        total: users.length,
        rawTotal,
        hasMore: rawTotal > users.length,
      }
    } catch {
      return { users: [], total: 0, rawTotal: 0, hasMore: false }
    }
  })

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
  if (!raw) return {}
  try {
    const parsed: unknown = JSON.parse(raw)
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {}
  } catch {
    return {}
  }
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

export const listAdminCoupons = createServerFn({ method: 'GET' }).handler(
  async (): Promise<AdminCouponRow[]> => {
    await requireAdmin()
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
  },
)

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
      ? record.userIds.map((entry) => String(entry || '').trim()).filter(Boolean)
      : [],
    discountPercent: Number(record.discountPercent) || 0,
    status: typeof record.status === 'string' ? record.status : 'active',
    expiresAt: typeof record.expiresAt === 'string' ? record.expiresAt : undefined,
    title: typeof record.title === 'string' ? record.title : undefined,
    note: typeof record.note === 'string' ? record.note : undefined,
    redemptionLimit: Number(record.redemptionLimit) || 1,
    months: Number(record.months) || 1,
    planId: typeof record.planId === 'string' ? record.planId : 'PRO_MONTH',
  }
}

export const createAdminCoupon = createServerFn({ method: 'POST' })
  .validator(validateCreateCouponInput)
  .handler(async ({ data }): Promise<{ count: number; coupons: AdminCouponRow[] }> => {
    const admin = await requireAdmin()
    const targets = data.userIds && data.userIds.length > 0 ? data.userIds : [null]
    const scope = data.userIds && data.userIds.length > 0 ? 'targeted' : 'open'
    const now = new Date().toISOString()
    const isLifetime = String(data.planId || '').toUpperCase().includes('LIFETIME')
    const created: AdminCouponRow[] = []

    for (const targetUserId of targets) {
      const id = crypto.randomUUID()
      const discount = Math.min(Math.max(Number(data.discountPercent) || 0, 0), 100)
      const redemptionLimit = targetUserId
        ? 1
        : Math.max(1, Number(data.redemptionLimit) || 1)
      const metadata = JSON.stringify({
        scope,
        source: 'admin.coupons',
        months: isLifetime ? null : Number(data.months) || 1,
        planId: String(data.planId || 'PRO_MONTH').toUpperCase(),
        isLifetime,
      })
      const row: typeof schema.coupons.$inferInsert = {
        id,
        createdBy: admin.id,
        title: data.title?.trim() || null,
        note: data.note?.trim() || null,
        targetUserId: targetUserId || null,
        status: String(data.status || 'active').toLowerCase(),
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
        status: row.status ?? 'active',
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

    return { count: created.length, coupons: created }
  })

export const revokeAdminCoupon = createServerFn({ method: 'POST' })
  .validator((input: unknown) => ({
    couponId:
      typeof input === 'object' && input !== null
        ? String((input as Record<string, unknown>).couponId ?? '')
        : '',
  }))
  .handler(async ({ data }): Promise<{ ok: true }> => {
    await requireAdmin()
    if (!data.couponId) throw new Error('Coupon ID is required')
    await db
      .update(schema.coupons)
      .set({ status: 'revoked', isActive: 0, updatedAt: new Date().toISOString() })
      .where(eq(schema.coupons.id, data.couponId))
    return { ok: true }
  })

export const deleteAdminCoupon = createServerFn({ method: 'POST' })
  .validator((input: unknown) => ({
    couponId:
      typeof input === 'object' && input !== null
        ? String((input as Record<string, unknown>).couponId ?? '')
        : '',
  }))
  .handler(async ({ data }): Promise<{ ok: true }> => {
    await requireAdmin()
    if (!data.couponId) throw new Error('Coupon ID is required')
    await db.delete(schema.coupons).where(eq(schema.coupons.id, data.couponId))
    return { ok: true }
  })

export type AdminAuditEntry = {
  id: string
  workspaceId: string | null
  userId: string
  actorEmail: string | null
  action: string
  resourceType: string | null
  resourceId: string | null
  status: string
  ip: string | null
  metadata: string | null
  createdAt: string
}

type AdminAuditInput = {
  action?: string | null
  limit?: number
  before?: string | null
}

function validateAdminAuditInput(input: unknown): AdminAuditInput {
  const record =
    typeof input === 'object' && input !== null ? (input as Record<string, unknown>) : {}
  return {
    action: typeof record.action === 'string' ? record.action : null,
    limit: Number(record.limit) || 50,
    before: typeof record.before === 'string' ? record.before : null,
  }
}

export const getAdminAuditLogs = createServerFn({ method: 'POST' })
  .validator(validateAdminAuditInput)
  .handler(
    async ({
      data,
    }): Promise<{ entries: AdminAuditEntry[]; nextCursor: string | null }> => {
      await requireAdmin()
      const limit = Math.min(Math.max(Number(data.limit || 50), 1), 200)
      const conditions: string[] = []
      const args: Array<string | number> = []
      if (data.action) {
        conditions.push('action = ?')
        args.push(data.action)
      }
      if (data.before) {
        conditions.push('created_at < ?')
        args.push(data.before)
      }
      const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : ''
      try {
        args.push(limit)
        const result = await db.$client.execute({
          sql: `SELECT id, workspace_id, user_id, actor_email, action, resource_type, resource_id, status, ip, metadata, created_at FROM team_audit_logs ${where} ORDER BY created_at DESC LIMIT ?`,
          args,
        })
        const entries = (result.rows as unknown as Array<Record<string, unknown>>).map((row) => ({
          id: String(row.id || ''),
          workspaceId: row.workspace_id ? String(row.workspace_id) : null,
          userId: String(row.user_id || ''),
          actorEmail: row.actor_email ? String(row.actor_email) : null,
          action: String(row.action || ''),
          resourceType: row.resource_type ? String(row.resource_type) : null,
          resourceId: row.resource_id ? String(row.resource_id) : null,
          status: String(row.status || 'success'),
          ip: row.ip ? String(row.ip) : null,
          metadata: row.metadata ? String(row.metadata) : null,
          createdAt: String(row.created_at || ''),
        }))
        const nextCursor =
          entries.length >= limit ? entries[entries.length - 1]?.createdAt ?? null : null
        return { entries, nextCursor }
      } catch {
        return { entries: [], nextCursor: null }
      }
    },
  )

const TEMPLATE_SUBJECTS: Record<string, string> = {
  welcome: 'Welcome to Kylrix',
  'ecosystem-update': 'Kylrix ecosystem update',
  'security-alert': 'Important security update for your account',
  maintenance: 'Scheduled maintenance',
  'subscription-update': 'Your Kylrix subscription is active',
  'gift-coupon': 'A Kylrix gift is waiting for you',
}

const TEMPLATE_BODIES: Record<string, string> = {
  welcome: 'Your Kylrix account is ready. Start private ideas, goals, secure secrets, and shared workspaces from one place.',
  'ecosystem-update': 'Here is what is new across Kylrix: faster sync, cleaner workspaces, and smarter notifications.',
  'security-alert':
    'We detected an important security event on your account. If this was you, no action is needed. If not, review your sessions and update your password.',
  maintenance:
    'Kylrix will undergo brief scheduled maintenance. Nothing will be lost — your data stays safe and synced.',
  'subscription-update':
    'Your Kylrix subscription is active. Everything unlocked is available on your account right now.',
  'gift-coupon': 'A Kylrix gift is waiting for you. Open your account to claim it before it expires.',
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function buildAdminEmailHtml(input: {
  recipientName: string
  body: string
  ctaUrl: string
}): string {
  return `<!doctype html><html><body style="margin:0;padding:24px;background:#f6f3ef;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#161412">
  <div style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:16px;padding:28px;border:1px solid #e5e0d8">
    <p style="margin:0 0 14px;font-size:13px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#6366F1">Kylrix</p>
    <p style="margin:0 0 12px;font-size:15px">Hi ${escapeHtml(input.recipientName || 'there')},</p>
    <p style="margin:0 0 20px;font-size:15px;line-height:1.6">${escapeHtml(input.body)}</p>
    <a href="${escapeHtml(input.ctaUrl)}" style="display:inline-block;background:#6366F1;color:#ffffff;text-decoration:none;font-weight:700;font-size:13px;padding:10px 18px;border-radius:10px">Open Kylrix</a>
  </div>
</body></html>`
}

type SendAdminEmailsInput = {
  recipientIds: string[]
  templateId: string
  subject?: string
  html?: string
  ctaUrl?: string
}

function validateSendAdminEmailsInput(input: unknown): SendAdminEmailsInput {
  const record =
    typeof input === 'object' && input !== null ? (input as Record<string, unknown>) : {}
  return {
    recipientIds: Array.isArray(record.recipientIds)
      ? record.recipientIds.map((entry) => String(entry || '')).filter(Boolean)
      : [],
    templateId: typeof record.templateId === 'string' ? record.templateId : 'welcome',
    subject: typeof record.subject === 'string' ? record.subject : undefined,
    html: typeof record.html === 'string' ? record.html : undefined,
    ctaUrl: typeof record.ctaUrl === 'string' ? record.ctaUrl : undefined,
  }
}

export const sendAdminEmails = createServerFn({ method: 'POST' })
  .validator(validateSendAdminEmailsInput)
  .handler(
    async ({
      data,
    }): Promise<{ ok: true; sent: number; results: Array<{ email: string; status: string }> }> => {
      await requireAdmin()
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

      const subject =
        data.subject?.trim() || TEMPLATE_SUBJECTS[data.templateId] || 'Kylrix update'
      const body =
        data.html?.trim() || TEMPLATE_BODIES[data.templateId] || 'You have a new update on Kylrix.'
      const results: Array<{ email: string; status: string }> = []

      for (const recipient of recipients) {
        const html =
          data.html?.trim() ||
          buildAdminEmailHtml({
            recipientName: recipient.name || recipient.email.split('@')[0],
            body,
            ctaUrl: data.ctaUrl || 'https://www.kylrix.space',
          })
        const result = await sendMailerooEmail({ to: recipient.email, subject, html })
        results.push({
          email: recipient.email,
          status: result.success ? 'sent' : result.error || 'failed',
        })
      }

      return { ok: true, sent: results.length, results }
    },
  )

export type SealKeyStatus = {
  version: number | null
  status: string | null
  origin: string | null
  rotatedAt: string | null
  supersededRoots: number
  managedUsers: number
  sealKeyUsers: number
}

export const getSealKeyStatus = createServerFn({ method: 'GET' }).handler(
  async (): Promise<SealKeyStatus> => {
    await requireAdmin()
    let active: Record<string, unknown> | undefined
    try {
      const result = await db.$client.execute(
        `SELECT version, status, origin, rotated_at FROM seal_roots WHERE status = 'active' ORDER BY version DESC LIMIT 1`,
      )
      active = result.rows[0] as Record<string, unknown> | undefined
    } catch {
      active = undefined
    }
    const [supersededRoots, sealKeyUsers, managedUsers] = await Promise.all([
      scalar(`SELECT COUNT(*) FROM seal_roots WHERE status != 'active'`),
      scalar(`SELECT COUNT(*) FROM user_seal_keys`),
      scalar(`SELECT COUNT(*) FROM managed_seal_keys`),
    ])
    return {
      version: active ? Number(active.version) || null : null,
      status: active ? String(active.status || 'active') : null,
      origin: active?.origin ? String(active.origin) : null,
      rotatedAt: active?.rotated_at ? String(active.rotated_at) : null,
      supersededRoots,
      managedUsers,
      sealKeyUsers,
    }
  },
)

export function couponMetadataScope(raw: string | null): string {
  return String(parseCouponMetadata(raw).scope || 'open')
}
