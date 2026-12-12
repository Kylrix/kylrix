import { client, db } from '@/lib/db';
import * as schema from '@/lib/db/schema';
import { and, desc, eq, inArray, isNull, lt, or, sql } from 'drizzle-orm';
import { ulid } from '@/lib/utils/ulid';
import { isSelfHostedDeployment } from '@/lib/deployment/surface';

let schemaReady: Promise<void> | null = null;

/**
 * Idempotent guard for instances created before team audit logs existed.
 * Runs once per server process; failures stay silent so audit reads still
 * degrade to an empty list instead of breaking the caller.
 */
export async function ensureTeamAuditSchema(): Promise<void> {
  if (!schemaReady) {
    schemaReady = (async () => {
      await client
        .execute(`CREATE TABLE IF NOT EXISTS team_audit_logs (
          id TEXT PRIMARY KEY,
          workspace_id TEXT,
          user_id TEXT NOT NULL,
          actor_email TEXT,
          action TEXT NOT NULL,
          resource_type TEXT,
          resource_id TEXT,
          status TEXT DEFAULT 'success',
          ip TEXT,
          user_agent TEXT,
          metadata TEXT,
          created_at TEXT NOT NULL
        )`)
        .catch(() => {});
      await client
        .execute('CREATE INDEX IF NOT EXISTS idx_team_audit_workspace ON team_audit_logs (workspace_id, created_at DESC)')
        .catch(() => {});
      await client
        .execute('CREATE INDEX IF NOT EXISTS idx_team_audit_user ON team_audit_logs (user_id, created_at DESC)')
        .catch(() => {});
      await client
        .execute('CREATE INDEX IF NOT EXISTS idx_team_audit_action ON team_audit_logs (action, created_at DESC)')
        .catch(() => {});
    })().catch(() => {});
  }
  return schemaReady ?? Promise.resolve();
}

/** Actions recorded in the team audit trail. Free-form strings are accepted too. */
export type TeamAuditAction =
  | 'workspace.created'
  | 'workspace.updated'
  | 'workspace.deleted'
  | 'collaborator.invited'
  | 'collaborator.resend'
  | 'collaborator.removed'
  | 'collaborator.joined'
  | 'collaborator.declined'
  | 'pat.created'
  | 'pat.revoked'
  | 'vault.unlocked'
  | 'masterpass.rotated'
  | 'plan.changed'
  | 'rate_limit.hit';

const SENSITIVE_KEY = /(password|passphrase|secret|token|key|dek|cipher|ciphertext|iv|nonce|otp|pat)/i;

function safeMetadata(metadata: unknown): string | null {
  if (!metadata || typeof metadata !== 'object') return null;
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(metadata as Record<string, unknown>)) {
    if (SENSITIVE_KEY.test(key)) continue;
    if (value === undefined) continue;
    if (typeof value === 'string' && value.length > 500) {
      out[key] = `${value.slice(0, 500)}…`;
    } else if (value === null || ['string', 'number', 'boolean'].includes(typeof value)) {
      out[key] = value;
    } else if (typeof value === 'object') {
      try {
        out[key] = JSON.parse(JSON.stringify(value));
      } catch {
        out[key] = '[unserializable]';
      }
    }
  }
  const json = JSON.stringify(out);
  return json === '{}' ? null : json.slice(0, 4_096);
}

async function requestContext(): Promise<{ ip?: string; userAgent?: string }> {
  try {
    const { headers } = await import('next/headers');
    const h = await headers();
    const forwarded = h.get('x-forwarded-for') || '';
    const ip = forwarded.split(',')[0]?.trim() || h.get('x-real-ip') || undefined;
    return { ip, userAgent: h.get('user-agent')?.slice(0, 300) || undefined };
  } catch {
    return {};
  }
}

const emailCache = new Map<string, { email: string; expiresAt: number }>();

async function actorEmailFor(userId: string): Promise<string | null> {
  const cached = emailCache.get(userId);
  if (cached && cached.expiresAt > Date.now()) return cached.email || null;
  try {
    const rows = await db
      .select({ email: schema.user.email })
      .from(schema.user)
      .where(eq(schema.user.id, userId))
      .limit(1);
    const email = rows[0]?.email || '';
    emailCache.set(userId, { email, expiresAt: Date.now() + 10 * 60_000 });
    return email || null;
  } catch {
    return null;
  }
}

/**
 * Record one team audit event. Always best-effort: auditing must never fail the
 * mutation it observes, and must never persist secrets.
 */
export async function recordTeamAuditEvent(input: {
  userId: string;
  action: TeamAuditAction | string;
  workspaceId?: string | null;
  actorEmail?: string | null;
  resourceType?: string | null;
  resourceId?: string | null;
  status?: 'success' | 'failure' | 'denied';
  metadata?: Record<string, unknown> | null;
  ip?: string | null;
  userAgent?: string | null;
}): Promise<void> {
  try {
    if (!input.userId || !input.action) return;
    await ensureTeamAuditSchema();
    const ctx = input.ip || input.userAgent ? {} : await requestContext();
    const email = input.actorEmail || (await actorEmailFor(input.userId));
    await db.insert(schema.teamAuditLogs).values({
      id: ulid(),
      workspaceId: input.workspaceId || null,
      userId: input.userId,
      actorEmail: email,
      action: String(input.action).slice(0, 120),
      resourceType: input.resourceType ? String(input.resourceType).slice(0, 60) : null,
      resourceId: input.resourceId ? String(input.resourceId).slice(0, 120) : null,
      status: input.status || 'success',
      ip: input.ip || ctx.ip || null,
      userAgent: input.userAgent || ctx.userAgent || null,
      metadata: safeMetadata(input.metadata),
      createdAt: new Date().toISOString(),
    });
  } catch (err) {
    console.warn('[team-audit] record failed:', (err as Error)?.message || err);
  }
}

export type TeamAuditEntry = {
  id: string;
  workspaceId: string | null;
  userId: string;
  actorEmail: string | null;
  action: string;
  resourceType: string | null;
  resourceId: string | null;
  status: string;
  ip: string | null;
  metadata: string | null;
  createdAt: string;
};

/** Workspaces a user may read audit logs for: owned + explicit collaboration. */
async function accessibleWorkspaceIds(userId: string): Promise<string[]> {
  const { resolveAllUserIds } = await import('@/lib/actions/turso-ops');
  const ids = await resolveAllUserIds(userId).catch(() => [userId]);
  const allIds = Array.from(new Set([userId, ...ids]));
  const owned = await db
    .select({ id: schema.projects.id })
    .from(schema.projects)
    .where(or(inArray(schema.projects.creatorId, allIds), inArray(schema.projects.ownerId, allIds)))
    .limit(2_000)
    .catch(() => [] as Array<{ id: string }>);
  const collab = await db
    .select({ id: schema.collaborators.resourceId })
    .from(schema.collaborators)
    .where(and(inArray(schema.collaborators.userId, allIds), inArray(schema.collaborators.resourceType, ['project', 'workspace'])))
    .limit(2_000)
    .catch(() => [] as Array<{ id: string }>);
  return Array.from(new Set([...owned.map((r) => r.id), ...collab.map((r) => r.id)])).filter(Boolean);
}

/**
 * Read audit events. Admins see everything. Non-admins must be on a Teams/Org
 * plan (LIFETIME is Pro-equivalent and excluded; self-hosted has no tiers) and
 * only see events for their own workspaces plus their own account-level events.
 */
export async function listTeamAuditEvents(input: {
  userId: string;
  isAdmin?: boolean;
  workspaceId?: string | null;
  action?: string | null;
  limit?: number;
  before?: string | null;
}): Promise<{ allowed: boolean; reason?: string; entries: TeamAuditEntry[]; nextCursor: string | null }> {
  const limit = Math.min(Math.max(Number(input.limit || 50), 1), 200);
  const empty = { allowed: false, entries: [] as TeamAuditEntry[], nextCursor: null };

  try {
    await ensureTeamAuditSchema();

    let scopeIds: string[] | null = null;
    if (!input.isAdmin) {
      if (!isSelfHostedDeployment()) {
        const { getVerifiedProEntitlementForUser } = await import('@/lib/services/internal/subscription-entitlement');
        const ent = await getVerifiedProEntitlementForUser(input.userId).catch(() => null);
        const allowedTier = ['TEAMS', 'ORG'].includes(String(ent?.uiTier || '').toUpperCase());
        if (!ent?.active || !allowedTier) {
          return { ...empty, reason: 'upgrade_required' };
        }
      }
      scopeIds = await accessibleWorkspaceIds(input.userId);
      if (input.workspaceId && !scopeIds.includes(input.workspaceId)) {
        return { ...empty, reason: 'forbidden' };
      }
    }

    const conditions = [] as any[];
    if (input.action) conditions.push(eq(schema.teamAuditLogs.action, String(input.action)));
    if (input.before) conditions.push(lt(schema.teamAuditLogs.createdAt, input.before));
    if (input.workspaceId) {
      conditions.push(eq(schema.teamAuditLogs.workspaceId, input.workspaceId));
    } else if (scopeIds) {
      const ownAccountEvents = and(isNull(schema.teamAuditLogs.workspaceId), eq(schema.teamAuditLogs.userId, input.userId));
      if (scopeIds.length > 0) {
        conditions.push(or(inArray(schema.teamAuditLogs.workspaceId, scopeIds), ownAccountEvents));
      } else {
        conditions.push(ownAccountEvents);
      }
    }

    const rows = await db
      .select()
      .from(schema.teamAuditLogs)
      .where(conditions.length ? and(...conditions) : sql`1=1`)
      .orderBy(desc(schema.teamAuditLogs.createdAt), desc(schema.teamAuditLogs.id))
      .limit(limit + 1);

    const page = rows.slice(0, limit) as TeamAuditEntry[];
    return {
      allowed: true,
      entries: page,
      nextCursor: rows.length > limit ? page[page.length - 1]?.createdAt || null : null,
    };
  } catch (err) {
    console.warn('[team-audit] list failed:', (err as Error)?.message || err);
    return empty;
  }
}
