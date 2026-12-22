// Namespace import avoids Vite's browser-external top-level property access
// when this server module is reachable from a client module graph.
import { ulid } from '@kylrix/protocol'
import * as nodeCrypto from 'node:crypto'
import { and, count, eq } from 'drizzle-orm'
import { db } from './db/client'
import { publicVaultReports, vaultItems } from './db/schema'
import { recordAuditEvent } from './audit'
import { broadcastRealtimeEvent } from './realtime'
import { trustedClientIp } from './client-ip'

export const PUBLIC_VAULT_SUSPENSION_THRESHOLD = 3

const REPORT_REASON_MAX_LENGTH = 500

let schemaPromise: Promise<void> | null = null

const VAULT_COLUMN_MIGRATIONS: Record<string, string> = {
  public_suspended: 'INTEGER NOT NULL DEFAULT 0',
  public_suspended_at: 'TEXT',
  public_suspension_report_count: 'INTEGER NOT NULL DEFAULT 0',
  public_suspension_reason: 'TEXT',
}

async function migrateSchema(): Promise<void> {
  await db.$client.execute(`CREATE TABLE IF NOT EXISTS public_vault_reports (
    id TEXT PRIMARY KEY,
    item_id TEXT NOT NULL REFERENCES vault_items(id) ON DELETE CASCADE,
    reporter_key TEXT NOT NULL,
    reason TEXT,
    created_at TEXT NOT NULL
  )`)
  await db.$client.execute(
    `CREATE UNIQUE INDEX IF NOT EXISTS public_vault_reports_item_reporter_idx ON public_vault_reports(item_id, reporter_key)`,
  )
  await db.$client.execute(
    `CREATE INDEX IF NOT EXISTS public_vault_reports_item_idx ON public_vault_reports(item_id)`,
  )
  const info = await db.$client.execute(`PRAGMA table_info(vault_items)`)
  const existing = new Set(
    (info.rows as unknown as Array<Record<string, unknown>>).map((row) => String(row.name ?? '')),
  )
  for (const [column, type] of Object.entries(VAULT_COLUMN_MIGRATIONS)) {
    if (!existing.has(column)) {
      try {
        await db.$client.execute(`ALTER TABLE vault_items ADD COLUMN ${column} ${type}`)
      } catch {
        /* column may have been added concurrently */
      }
    }
  }
}

export function ensurePublicVaultSchema(): Promise<void> {
  if (typeof window !== 'undefined') return Promise.resolve()
  if (!schemaPromise) {
    schemaPromise = migrateSchema().catch(() => {
      schemaPromise = null
    })
  }
  return schemaPromise
}

export type PublicVaultSuspensionState = {
  suspended: boolean
  suspendedAt: string | null
  reportCount: number
}

export async function getPublicVaultSuspensionState(
  itemId: string,
): Promise<PublicVaultSuspensionState> {
  await ensurePublicVaultSchema()
  try {
    const result = await db.$client.execute({
      sql: `SELECT public_suspended, public_suspended_at, public_suspension_report_count
            FROM vault_items WHERE id = ? LIMIT 1`,
      args: [itemId],
    })
    const row = result.rows[0] as unknown as Record<string, unknown> | undefined
    if (!row) return { suspended: false, suspendedAt: null, reportCount: 0 }
    return {
      suspended: Number(row.public_suspended) === 1 || row.public_suspended === true,
      suspendedAt:
        typeof row.public_suspended_at === 'string' && row.public_suspended_at
          ? row.public_suspended_at
          : null,
      reportCount: Number(row.public_suspension_report_count) || 0,
    }
  } catch {
    return { suspended: false, suspendedAt: null, reportCount: 0 }
  }
}

function parseMetadata(raw: string | null): Record<string, unknown> {
  if (!raw) return {}
  try {
    const parsed: unknown = JSON.parse(raw)
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>
    }
  } catch {
    /* not JSON */
  }
  return {}
}

function metadataIsShared(raw: string | null): boolean {
  const meta = parseMetadata(raw)
  return meta.isPublic === true || meta.isGuest === true || meta.isShared === true
}

export function publicVaultReporterKeyFromRequest(
  request: Request,
  reporterUserId?: string | null,
): string {
  // A signed-in reporter is keyed by account so changing browsers or UA cannot
  // multiply their report weight. Anonymous reports use the proxy-verified IP
  // only; UA/language headers are attacker-controlled and must not vary the key.
  const identity = reporterUserId ? `user:${reporterUserId}` : `ip:${trustedClientIp(request)}`
  return nodeCrypto.createHash('sha256').update(identity).digest('hex')
}

function sanitizeReason(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  const clean = raw.trim().replace(/\s+/g, ' ').slice(0, REPORT_REASON_MAX_LENGTH)
  return clean || null
}

export type PublicVaultReportOutcome = {
  status: 'not_found' | 'owner' | 'already_reported' | 'recorded' | 'suspended' | 'already_suspended'
  reportCount: number
  threshold: number
  suspended: boolean
  suspendedAt: string | null
}

export async function reportPublicVaultItem(input: {
  itemId: string
  reporterKey: string
  reason?: unknown
  reporterUserId?: string | null
}): Promise<PublicVaultReportOutcome> {
  await ensurePublicVaultSchema()
  const itemId = String(input.itemId || '').trim()
  const reporterKey = String(input.reporterKey || '').trim()
  const threshold = PUBLIC_VAULT_SUSPENSION_THRESHOLD
  const empty: PublicVaultReportOutcome = {
    status: 'not_found',
    reportCount: 0,
    threshold,
    suspended: false,
    suspendedAt: null,
  }
  if (!itemId || !reporterKey) return empty

  const rows = await db
    .select({
      id: vaultItems.id,
      userId: vaultItems.userId,
      metadata: vaultItems.metadata,
      workspaceId: vaultItems.workspaceId,
    })
    .from(vaultItems)
    .where(and(eq(vaultItems.id, itemId), eq(vaultItems.isTrashed, false)))
    .limit(1)
  const row = rows.at(0)
  if (!row || !metadataIsShared(row.metadata)) return empty
  const suspension = await getPublicVaultSuspensionState(itemId)
  if (input.reporterUserId && row.userId === input.reporterUserId) {
    return {
      status: 'owner',
      reportCount: suspension.reportCount,
      threshold,
      suspended: suspension.suspended,
      suspendedAt: suspension.suspendedAt,
    }
  }
  if (suspension.suspended) {
    return {
      status: 'already_suspended',
      reportCount: suspension.reportCount,
      threshold,
      suspended: true,
      suspendedAt: suspension.suspendedAt,
    }
  }

  const reason = sanitizeReason(input.reason)
  const inserted = await db
    .insert(publicVaultReports)
    .values({
      id: ulid(),
      itemId,
      reporterKey,
      reason,
      createdAt: new Date().toISOString(),
    })
    .onConflictDoNothing()
    .returning({ id: publicVaultReports.id })

  const countRows = await db
    .select({ value: count() })
    .from(publicVaultReports)
    .where(eq(publicVaultReports.itemId, itemId))
  const reportCount = Number(countRows.at(0)?.value ?? 0)

  await recordAuditEvent({
    accountUserId: row.userId,
    actorUserId: null,
    actorEmail: null,
    actorType: 'public',
    actorId: null,
    onBehalfOfUserId: null,
    workspaceId: row.workspaceId ?? null,
    action: 'vault.public.report',
    resourceType: 'vault_item',
    resourceId: itemId,
    status: 'success',
    source: 'public',
    metadata: {
      reason: reason ?? null,
      reportCount,
      alreadyReported: inserted.length === 0,
    },
  }).catch(() => undefined)

  if (inserted.length === 0) {
    return {
      status: 'already_reported',
      reportCount,
      threshold,
      suspended: false,
      suspendedAt: null,
    }
  }

  if (reportCount >= threshold) {
    const suspendedAt = new Date().toISOString()
    await db.$client.execute({
      sql: `UPDATE vault_items
            SET public_suspended = 1, public_suspended_at = ?,
                public_suspension_report_count = ?, public_suspension_reason = ?
            WHERE id = ?`,
      args: [suspendedAt, reportCount, reason, itemId],
    })
    await recordAuditEvent({
      accountUserId: row.userId,
      actorUserId: null,
      actorEmail: null,
      actorType: 'public',
      actorId: null,
      onBehalfOfUserId: null,
      workspaceId: row.workspaceId ?? null,
      action: 'vault.public.suspend',
      resourceType: 'vault_item',
      resourceId: itemId,
      status: 'success',
      source: 'public',
      metadata: { reportCount, threshold, reason: reason ?? null },
    }).catch(() => undefined)
    await broadcastRealtimeEvent({
      userId: row.userId,
      kind: 'vault',
      rowId: itemId,
      action: 'update',
      workspaceId: row.workspaceId ?? null,
      tableId: 'vault_items',
      payload: {
        id: itemId,
        publicSuspended: true,
        publicSuspendedAt: suspendedAt,
        publicSuspensionReportCount: reportCount,
      },
    }).catch(() => undefined)
    return {
      status: 'suspended',
      reportCount,
      threshold,
      suspended: true,
      suspendedAt,
    }
  }

  await db
    .$client.execute({
      sql: 'UPDATE vault_items SET public_suspension_report_count = ? WHERE id = ?',
      args: [reportCount, itemId],
    })
    .catch(() => undefined)
  return {
    status: 'recorded',
    reportCount,
    threshold,
    suspended: false,
    suspendedAt: null,
  }
}

export async function clearPublicVaultSuspension(itemId: string): Promise<void> {
  if (!itemId) return
  await ensurePublicVaultSchema()
  await db
    .$client.execute({
      sql: `UPDATE vault_items
            SET public_suspended = 0, public_suspended_at = NULL,
                public_suspension_report_count = 0, public_suspension_reason = NULL
            WHERE id = ?`,
      args: [itemId],
    })
    .catch(() => undefined)
  await db
    .delete(publicVaultReports)
    .where(eq(publicVaultReports.itemId, itemId))
    .catch(() => undefined)
}
