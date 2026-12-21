import { ulid } from '@kylrix/protocol'
import { and, eq } from 'drizzle-orm'
import { db } from './db/client'
import { flowBindings } from './db/schema'

export type FlowSurface = 'web' | 'mcp' | 'api'
export type FlowBindingScopeType = 'user' | 'workspace' | 'object'

export type FlowBindingRow = {
  id: string
  userId: string
  flowId: string
  scopeType: FlowBindingScopeType
  scopeKey: string
  enabled: boolean
  surfaces: FlowSurface[] | null
  config: Record<string, unknown> | null
}

export type FlowBindingTarget = {
  workspaceId?: string | null
  entityKind?: string | null
  entityId?: string | null
}

export type FlowBindingLike = Pick<
  FlowBindingRow,
  'flowId' | 'scopeType' | 'scopeKey' | 'enabled' | 'surfaces' | 'config'
>

export function objectScopeKey(kind: string, id: string): string {
  return `object:${String(kind || '').trim().toLowerCase()}:${String(id || '').trim()}`
}

export function workspaceScopeKey(workspaceId: string): string {
  return `workspace:${String(workspaceId || '').trim()}`
}

/**
 * Scope precedence: object > workspace > user. The most specific row decides
 * `enabled`; surfaces/config fall back through the chain when unset.
 */
export function resolveFlowBinding(
  bindings: FlowBindingLike[],
  flowId: string,
  target?: FlowBindingTarget,
): {
  enabled: boolean
  surfaces: FlowSurface[] | null
  config: Record<string, unknown>
  matchedScope: string | null
} {
  const byScope = new Map<string, FlowBindingLike>()
  for (const binding of bindings) {
    if (binding.flowId === flowId) {
      byScope.set(`${binding.scopeType}:${binding.scopeKey}`, binding)
    }
  }

  const chain: Array<[FlowBindingScopeType, string]> = [['user', 'user']]
  if (target?.workspaceId) chain.push(['workspace', workspaceScopeKey(target.workspaceId)])
  if (target?.entityKind && target.entityId) {
    chain.push(['object', objectScopeKey(target.entityKind, target.entityId)])
  }

  let enabled = true
  let surfaces: FlowSurface[] | null = null
  let config: Record<string, unknown> = {}
  let matchedScope: string | null = null

  for (const [type, key] of chain) {
    const row = byScope.get(`${type}:${key}`)
    if (!row) continue
    enabled = row.enabled
    matchedScope = key
    if (row.surfaces && !surfaces) surfaces = row.surfaces
    if (row.config) config = { ...config, ...row.config }
  }

  return { enabled, surfaces, config, matchedScope }
}

function parseJson(raw: string | null): Record<string, unknown> | null {
  if (!raw) return null
  try {
    const parsed: unknown = JSON.parse(raw)
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null
  } catch {
    return null
  }
}

function parseSurfaces(raw: string | null): FlowSurface[] | null {
  if (!raw) return null
  try {
    const list: unknown = JSON.parse(raw)
    if (!Array.isArray(list)) return null
    const out = list.filter(
      (value): value is FlowSurface => value === 'web' || value === 'mcp' || value === 'api',
    )
    return out.length > 0 ? out : null
  } catch {
    return null
  }
}

function mapRow(row: typeof flowBindings.$inferSelect): FlowBindingRow {
  return {
    id: row.id,
    userId: row.userId,
    flowId: row.flowId,
    scopeType: row.scopeType as FlowBindingScopeType,
    scopeKey: row.scopeKey,
    enabled: Boolean(row.enabled),
    surfaces: parseSurfaces(row.surfaces),
    config: parseJson(row.config),
  }
}

export const FlowBindingService = {
  async listForUser(userId: string): Promise<FlowBindingRow[]> {
    const rows = await db.select().from(flowBindings).where(eq(flowBindings.userId, userId))
    return rows.map(mapRow)
  },

  async upsert(params: {
    userId: string
    flowId: string
    scopeType: FlowBindingScopeType
    scopeKey: string
    enabled?: boolean
    surfaces?: FlowSurface[] | null
    config?: Record<string, unknown> | null
  }): Promise<FlowBindingRow> {
    const now = new Date().toISOString()
    const surfacesJson =
      params.surfaces === undefined ? null : params.surfaces ? JSON.stringify(params.surfaces) : null
    const configJson =
      params.config === undefined ? null : params.config ? JSON.stringify(params.config) : null

    const existingRows = await db
      .select()
      .from(flowBindings)
      .where(
        and(
          eq(flowBindings.userId, params.userId),
          eq(flowBindings.flowId, params.flowId),
          eq(flowBindings.scopeType, params.scopeType),
          eq(flowBindings.scopeKey, params.scopeKey),
        ),
      )
      .limit(1)
    const existing = existingRows.at(0)

    if (existing) {
      const update: Partial<typeof flowBindings.$inferInsert> = { updatedAt: now }
      if (typeof params.enabled === 'boolean') update.enabled = params.enabled
      if (params.surfaces !== undefined) update.surfaces = surfacesJson
      if (params.config !== undefined) update.config = configJson
      await db.update(flowBindings).set(update).where(eq(flowBindings.id, existing.id))
      const next: typeof flowBindings.$inferSelect = {
        ...existing,
        enabled: typeof params.enabled === 'boolean' ? params.enabled : existing.enabled,
        surfaces: params.surfaces !== undefined ? surfacesJson : existing.surfaces,
        config: params.config !== undefined ? configJson : existing.config,
        updatedAt: now,
      }
      return mapRow(next)
    }

    const created: typeof flowBindings.$inferSelect = {
      id: ulid(),
      userId: params.userId,
      flowId: params.flowId,
      scopeType: params.scopeType,
      scopeKey: params.scopeKey,
      enabled: params.enabled === undefined ? true : params.enabled,
      surfaces: surfacesJson,
      config: configJson,
      createdAt: now,
      updatedAt: now,
    }
    await db.insert(flowBindings).values(created)
    return mapRow(created)
  },

  async remove(params: {
    userId: string
    flowId: string
    scopeType: FlowBindingScopeType
    scopeKey: string
  }): Promise<void> {
    await db
      .delete(flowBindings)
      .where(
        and(
          eq(flowBindings.userId, params.userId),
          eq(flowBindings.flowId, params.flowId),
          eq(flowBindings.scopeType, params.scopeType),
          eq(flowBindings.scopeKey, params.scopeKey),
        ),
      )
  },

  resolve: resolveFlowBinding,
}
