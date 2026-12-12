import { client, db } from '@/lib/db';
import * as schema from '@/lib/db/schema';

export function isEmailInAdminList(email?: string | null): boolean {
  const normalized = String(email || '').trim().toLowerCase();
  if (!normalized) return false;
  const adminList = String(process.env.ADMINS || '')
    .split(',')
    .map((e: any) => e.trim().toLowerCase())
    .filter(Boolean);
  return adminList.includes(normalized);
}

export function requireAdmin(user: any) {
  if (user?.isAdmin) return;
  if (user?.labels && Array.isArray(user.labels) && user.labels.includes('admin')) return;
  const email = String(user?.email || '').trim().toLowerCase();
  if (email && isEmailInAdminList(email)) return;
  throw new Error('Forbidden: admin privileges required');
}

/**
 * `user.created_at` is not uniform: Better Auth writes integer epoch seconds,
 * imported/legacy rows carry ISO strings (and occasionally ms epochs). Every
 * aggregate goes through this expression so no format can hide a user from
 * the admin dashboard.
 */
const CREATED_SECONDS_SQL = `CAST(CASE
  WHEN typeof(created_at) IN ('integer', 'real') OR created_at GLOB '[0-9]*'
    THEN CASE WHEN CAST(created_at AS INTEGER) > 100000000000 THEN CAST(created_at AS INTEGER) / 1000 ELSE CAST(created_at AS INTEGER) END
  ELSE strftime('%s', created_at)
END AS INTEGER)`;

async function scalar(query: string): Promise<number> {
  try {
    const res = await client.execute(query);
    const row = res.rows[0] as any;
    if (!row) return 0;
    return Number(Object.values(row)[0]) || 0;
  } catch {
    return 0;
  }
}

function formatGrowth(current: number, previous: number): string {
  if (previous <= 0) return current > 0 ? '+100%' : '+0%';
  const pct = ((current - previous) / previous) * 100;
  const rounded = Math.round(pct * 10) / 10;
  return `${rounded >= 0 ? '+' : ''}${rounded}%`;
}

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

function isoDayUtc(offsetDays: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + offsetDays);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

function formatRecentDate(raw: unknown): string {
  if (raw === null || raw === undefined || raw === '') return new Date().toISOString();
  const text = String(raw);
  if (/^\d+$/.test(text)) {
    const n = Number(text);
    const ms = n > 100_000_000_000 ? n : n * 1000;
    const d = new Date(ms);
    if (Number.isFinite(d.getTime())) return d.toISOString();
  }
  const parsed = new Date(text);
  if (Number.isFinite(parsed.getTime())) return parsed.toISOString();
  const asNumber = Number(text);
  if (Number.isFinite(asNumber)) {
    return new Date((asNumber > 100_000_000_000 ? asNumber : asNumber * 1000)).toISOString();
  }
  return new Date().toISOString();
}

export async function getAdminStats(_actorEmail: string) {
  const nowSec = Math.floor(Date.now() / 1000);
  const since7d = nowSec - 7 * 86_400;
  const since30d = nowSec - 30 * 86_400;
  const since60d = nowSec - 60 * 86_400;

  const [
    totalUsers,
    newUsers7d,
    newUsers30d,
    newUsersPrev30d,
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
    scalar(`SELECT COUNT(*) FROM (SELECT ${CREATED_SECONDS_SQL} AS created_s FROM user) WHERE created_s >= ${since7d}`),
    scalar(`SELECT COUNT(*) FROM (SELECT ${CREATED_SECONDS_SQL} AS created_s FROM user) WHERE created_s >= ${since30d}`),
    scalar(
      `SELECT COUNT(*) FROM (SELECT ${CREATED_SECONDS_SQL} AS created_s FROM user) WHERE created_s >= ${since60d} AND created_s < ${since30d}`,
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
    scalar(`SELECT COUNT(*) FROM team_audit_logs WHERE datetime(created_at) >= datetime('now', '-1 day')`),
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
        const res = await client.execute(
          `SELECT id, name, email, ${CREATED_SECONDS_SQL} AS created_s FROM user ORDER BY created_s DESC LIMIT 8`,
        );
        return res.rows as any[];
      } catch {
        return [] as any[];
      }
    })(),
    (async () => {
      try {
        const res = await client.execute(
          `SELECT date(created_s, 'unixepoch') AS day, COUNT(*) AS count FROM (
             SELECT ${CREATED_SECONDS_SQL} AS created_s FROM user
           ) WHERE created_s >= ${nowSec - 6 * 86_400} GROUP BY day ORDER BY day ASC`,
        );
        return res.rows as any[];
      } catch {
        return [] as any[];
      }
    })(),
  ]);

  const recentUsers = recentRows.map((u: any) => ({
    name: u.name || 'User',
    email: u.email || '',
    date: formatRecentDate(u.created_s),
  }));

  const byDay = new Map<string, number>();
  for (const row of analyticsRows) {
    byDay.set(String(row.day), Number(row.count) || 0);
  }
  const analytics = Array.from({ length: 7 }, (_, i) => {
    const day = isoDayUtc(i - 6);
    return {
      name: new Date(`${day}T00:00:00Z`).toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' }),
      users: byDay.get(day) || 0,
    };
  });

  return {
    totalUsers,
    newUsers7d,
    newUsers30d,
    activeSessions,
    // "Active now" means a live, unexpired session — not a fabricated ratio.
    activeNow: activeSessions,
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
    growth: formatGrowth(newUsers30d, newUsersPrev30d),
    recentUsers,
    analytics,
    systemHealth: '100%',
    generatedAt: new Date().toISOString(),
  };
}

export async function listAdminUsers(
  params: {
    search?: string;
    verifiedOnly?: boolean;
    limit?: number;
    cursorAfter?: string | null;
  },
  _actorEmail: string
) {
  const search = (params.search || '').trim().toLowerCase();
  const verifiedOnly = Boolean(params.verifiedOnly);
  const limit = Math.min(Math.max(Number(params.limit || 100), 1), 100);

  try {
    const where: string[] = [];
    const args: (string | number)[] = [];
    if (search) {
      const like = `%${search}%`;
      where.push(
        `(LOWER(COALESCE(id, '')) LIKE ? OR LOWER(COALESCE(name, '')) LIKE ? OR LOWER(COALESCE(email, '')) LIKE ?)`,
      );
      args.push(like, like, like);
    }
    if (verifiedOnly) {
      where.push(`(COALESCE(email_verified, 0) = 1 OR LOWER(COALESCE(email_verified, '')) = 'true')`);
    }
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';

    const [countRes, rowsRes] = await Promise.all([
      client.execute({ sql: `SELECT COUNT(*) AS total FROM user ${whereSql}`, args }),
      client.execute({
        sql: `SELECT id, name, email, email_verified, ${CREATED_SECONDS_SQL} AS created_s FROM user ${whereSql} ORDER BY created_s DESC LIMIT ${limit}`,
        args,
      }),
    ]);

    const rawTotal = Number((countRes.rows[0] as any)?.total) || 0;
    const users = (rowsRes.rows as any[]).map((u) => ({
      id: u.id,
      name: u.name || 'Anonymous',
      email: u.email,
      status: 'active',
      role: isEmailInAdminList(u.email) ? 'admin' : 'user',
      joinDate: new Date(formatRecentDate(u.created_s)).toLocaleDateString('en-US', {
        month: 'short',
        day: '2-digit',
        year: 'numeric',
      }),
      emailVerification: Boolean(Number(u.email_verified) || u.email_verified === 'true'),
      labels: isEmailInAdminList(u.email) ? ['admin'] : [],
    }));

    return {
      users,
      total: users.length,
      rawTotal,
      nextCursor: users.length >= limit ? users[users.length - 1]?.id || null : null,
      hasMore: rawTotal > users.length,
    };
  } catch (err: any) {
    console.warn('[listAdminUsers] Turso users list warning:', err.message);
    // Fallback keeps the UI usable if raw SQL fails (e.g. odd legacy column).
    try {
      const allUsers = await db
        .select({
          id: schema.user.id,
          name: schema.user.name,
          email: schema.user.email,
          emailVerified: schema.user.emailVerified,
        })
        .from(schema.user)
        .limit(limit);
      return {
        users: allUsers.map((u) => ({
          id: u.id,
          name: u.name || 'Anonymous',
          email: u.email,
          status: 'active',
          role: isEmailInAdminList(u.email) ? 'admin' : 'user',
          joinDate: 'Recently',
          emailVerification: Boolean(u.emailVerified),
          labels: isEmailInAdminList(u.email) ? ['admin'] : [],
        })),
        total: allUsers.length,
        rawTotal: allUsers.length,
        nextCursor: null,
        hasMore: false,
      };
    } catch {
      return { users: [], total: 0, rawTotal: 0, nextCursor: null, hasMore: false };
    }
  }
}
