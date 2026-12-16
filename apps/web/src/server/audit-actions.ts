import { createServerFn } from '@tanstack/react-start'
import { getRequestHeaders } from '@tanstack/react-start/server'
import { auth } from './auth'
import { userHasTeamsAccess } from './billing/entitlements'
import { auditWorkspaceIdsForUser, queryAuditLogs } from './audit'
import type { AuditQueryResult } from './audit'

type MyAuditInput = {
  action?: string | null
  actionPrefix?: string | null
  workspaceId?: string | null
  actorUserId?: string | null
  onBehalfOfUserId?: string | null
  resourceType?: string | null
  resourceId?: string | null
  status?: string | null
  source?: string | null
  before?: string | null
  beforeId?: string | null
  limit?: number
}

function optionalText(value: unknown, max = 200): string | null {
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  return trimmed ? trimmed.slice(0, max) : null
}

function validateMyAuditInput(input: unknown): MyAuditInput {
  const record =
    typeof input === 'object' && input !== null ? (input as Record<string, unknown>) : {}
  return {
    action: optionalText(record.action),
    actionPrefix: optionalText(record.actionPrefix, 120),
    workspaceId: optionalText(record.workspaceId, 100),
    actorUserId: optionalText(record.actorUserId, 120),
    onBehalfOfUserId: optionalText(record.onBehalfOfUserId, 120),
    resourceType: optionalText(record.resourceType, 80),
    resourceId: optionalText(record.resourceId, 200),
    status: optionalText(record.status, 32),
    source: optionalText(record.source, 32),
    before: optionalText(record.before, 64),
    beforeId: optionalText(record.beforeId, 128),
    limit: Number(record.limit) || 50,
  }
}

export const getMyAuditLogs = createServerFn({ method: 'POST' })
  .validator(validateMyAuditInput)
  .handler(async ({ data }): Promise<AuditQueryResult> => {
    const session = (await auth.api.getSession({
      headers: getRequestHeaders(),
    })) as unknown as { user?: { id?: string | null } } | null
    const userId = session?.user?.id
    if (!userId) throw new Error('Sign in to view audit logs')
    if (!(await userHasTeamsAccess(userId))) {
      throw new Error('Forbidden: audit logs require a Teams plan')
    }
    const workspaceIds = await auditWorkspaceIdsForUser(userId)
    if (data.workspaceId && !workspaceIds.includes(data.workspaceId)) {
      throw new Error('Forbidden: workspace is outside your account')
    }
    return queryAuditLogs({
      visibility: { accountUserId: userId, workspaceIds },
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
  })
