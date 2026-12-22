import { ulid } from '@kylrix/protocol'
import * as nodeCrypto from 'node:crypto'
import { and, eq, or, sql } from 'drizzle-orm'
import { db } from './db/client'
import { flowInstalls, workflows } from './db/schema'
import { ApiError } from './api-v1'

export type FlowScopeType = 'user' | 'all' | 'kind' | 'object'

export type FlowScopeInput =
  | { type: 'user' }
  | { type: 'all' }
  | { type: 'kind'; kind: string }
  | { type: 'object'; kind: string; id: string }

export function buildFlowScopeKey(scope: FlowScopeInput): string {
  switch (scope.type) {
    case 'user':
      return 'user'
    case 'all':
      return 'all'
    case 'kind':
      return `kind:${String(scope.kind || '').trim().toLowerCase()}`
    case 'object':
      return `object:${String(scope.kind || '').trim().toLowerCase()}:${String(scope.id || '').trim()}`
    default:
      return 'user'
  }
}

export function parseFlowScopeKey(scopeKey: string): FlowScopeInput {
  const key = String(scopeKey || '').trim()
  if (key === 'all') return { type: 'all' }
  if (key === 'user' || !key) return { type: 'user' }
  if (key.startsWith('kind:')) return { type: 'kind', kind: key.slice(5) }
  if (key.startsWith('object:')) {
    const rest = key.slice(7)
    const idx = rest.indexOf(':')
    if (idx === -1) return { type: 'object', kind: rest, id: '' }
    return { type: 'object', kind: rest.slice(0, idx), id: rest.slice(idx + 1) }
  }
  return { type: 'user' }
}

export function normalizeScope(raw: unknown): FlowScopeInput {
  if (!raw || typeof raw !== 'object') return { type: 'user' }
  const scope = raw as Record<string, unknown>
  if (scope.type === 'all') return { type: 'all' }
  if (scope.type === 'kind') return { type: 'kind', kind: String(scope.kind ?? '') }
  if (scope.type === 'object') {
    return { type: 'object', kind: String(scope.kind ?? ''), id: String(scope.id ?? '') }
  }
  return { type: 'user' }
}

export type FlowInstallView = {
  id: string
  flowId: string
  installerId: string
  scopeKey: string
  scopeType: FlowScopeType
  status: 'active'
  autoUpdate: boolean
  pinnedVersion: number
  installedHash: string | null
  createdAt: string | null
  updatedAt: string | null
}

function toView(row: typeof flowInstalls.$inferSelect): FlowInstallView {
  return {
    id: row.id,
    flowId: row.flowId,
    installerId: row.installerId,
    scopeKey: row.scopeKey,
    scopeType: row.scopeType as FlowScopeType,
    status: 'active',
    autoUpdate: Boolean(row.autoUpdate),
    pinnedVersion: Number(row.pinnedVersion ?? 1),
    installedHash: row.installedHash ?? null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }
}

export function hashFlowContent(input: {
  version?: number | null
  name?: string | null
  description?: string | null
  steps?: string | null
  triggers?: string | null
}): string {
  const payload = JSON.stringify([
    Number(input.version ?? 1),
    input.name ?? '',
    input.description ?? '',
    input.steps ?? '[]',
    input.triggers ?? '[]',
  ])
  return nodeCrypto.createHash('sha256').update(payload).digest('hex')
}

type FlowHeader = {
  id: string
  isPublic: boolean
  ownerId: string | null
  installCount: number | null
  version: number
  contentHash: string
}

async function loadFlowHeader(flowId: string): Promise<FlowHeader | null> {
  const rows = await db
    .select({
      id: workflows.id,
      isPublic: workflows.isPublic,
      ownerId: workflows.ownerId,
      installCount: workflows.installCount,
      version: workflows.version,
      name: workflows.name,
      description: workflows.description,
      steps: workflows.steps,
      triggers: workflows.triggers,
    })
    .from(workflows)
    .where(or(eq(workflows.id, flowId), eq(workflows.workflowId, flowId)))
    .limit(1)
  const row = rows.at(0)
  if (!row) return null
  return {
    id: row.id,
    isPublic: Boolean(row.isPublic),
    ownerId: row.ownerId,
    installCount: row.installCount,
    version: Number(row.version ?? 1),
    contentHash: hashFlowContent(row),
  }
}

export const FlowInstallService = {
  async findActive(
    flowId: string,
    installerId: string,
    scopeKey: string,
  ): Promise<FlowInstallView | null> {
    const rows = await db
      .select()
      .from(flowInstalls)
      .where(
        and(
          eq(flowInstalls.flowId, flowId),
          eq(flowInstalls.installerId, installerId),
          eq(flowInstalls.scopeKey, scopeKey),
          eq(flowInstalls.status, 'installed'),
        ),
      )
      .limit(1)
    const row = rows.at(0)
    return row ? toView(row) : null
  },

  async install(
    userId: string,
    flowId: string,
    scope: FlowScopeInput,
  ): Promise<{
    created: boolean
    installId: string
    installCount: number | null
    scopeKey: string
  }> {
    const id = String(flowId || '').trim()
    if (!id) throw new ApiError(400, 'flow id required in URL path')

    const flow = await loadFlowHeader(id)
    if (!flow) throw new ApiError(404, 'Flow not found')
    if (!flow.isPublic && flow.ownerId !== userId) {
      throw new ApiError(403, 'This flow is private')
    }

    const scopeKey = buildFlowScopeKey(scope)
    const existing = await this.findActive(flow.id, userId, scopeKey)
    if (existing) {
      return {
        created: false,
        installId: existing.id,
        installCount: flow.installCount ?? null,
        scopeKey,
      }
    }

    const now = new Date().toISOString()
    const installId = ulid()
    await db.insert(flowInstalls).values({
      id: installId,
      flowId: flow.id,
      installerId: userId,
      scopeKey,
      scopeType: scope.type,
      status: 'installed',
      pinnedVersion: flow.version,
      // Third-party public flows stay pinned to the reviewed install snapshot.
      autoUpdate: flow.ownerId === userId,
      installedHash: flow.contentHash,
      createdAt: now,
      updatedAt: now,
      userId,
      installedAt: now,
    })

    await db
      .update(workflows)
      .set({ installCount: sql`COALESCE(${workflows.installCount}, 0) + 1` })
      .where(eq(workflows.id, flow.id))

    return {
      created: true,
      installId,
      installCount: (flow.installCount ?? 0) + 1,
      scopeKey,
    }
  },

  async listForInstaller(installerId: string): Promise<FlowInstallView[]> {
    const rows = await db
      .select()
      .from(flowInstalls)
      .where(
        and(
          eq(flowInstalls.installerId, installerId),
          eq(flowInstalls.status, 'installed'),
        ),
      )
    return rows.map(toView)
  },

  async revoke(
    installId: string,
    installerId: string,
  ): Promise<{ success: true; flowId: string | null }> {
    const rows = await db
      .select({ flowId: flowInstalls.flowId })
      .from(flowInstalls)
      .where(and(eq(flowInstalls.id, installId), eq(flowInstalls.installerId, installerId)))
      .limit(1)
    const flowId = rows.at(0)?.flowId ?? null

    await db
      .update(flowInstalls)
      .set({ status: 'revoked', updatedAt: new Date().toISOString() })
      .where(and(eq(flowInstalls.id, installId), eq(flowInstalls.installerId, installerId)))

    return { success: true, flowId }
  },
}
