import type { JsonObject } from '../lib/json-value'
import { and, desc, eq, inArray, isNotNull, isNull, lt, or } from 'drizzle-orm'
import type { RestoreTrashResult, TrashItem, TrashKind } from './trash'
import { db } from './db/client'
import {
  agenticSessionCheckpoints,
  agenticSessionMessages,
  agenticSessions,
  events,
  formResponses,
  forms,
  goals,
  ideas,
  totpSecrets,
  vaultItems,
  workflows,
  workspaceObjects,
} from './db/schema'
import { ensureTrashSchema } from './db/migrate-trash'
import { ensureGoalEncryptionSchema } from './db/migrate-workspaces'
import {
  canAccessPersonalWorkspaceEntity,
  canUseWorkspaceKeychain,
  canWriteToWorkspace,
  getPersonalWorkspaceGrants,
  getWorkspaceCapabilities,
} from './workspaces.server'
import { flowWorkspaceIdFromMetadata } from './flows.server'
import { broadcastRealtimeEvent } from './realtime'
import { conflictResult, isStaleExpected } from './sync-guard'
import type { BearerAuth } from './pats'
import {
  oauthActorAllowsWorkspace,
  oauthActorAllowedWorkspaceIds,
  oauthActorWorkspaceRestricted,
} from './oauth-workspace-grants.server'

const TRASH_RETENTION_MS = 30 * 24 * 60 * 60 * 1000

export function isTrashKind(value: unknown): value is TrashKind {
  return (
    value === 'idea' ||
    value === 'goal' ||
    value === 'event' ||
    value === 'form' ||
    value === 'flow' ||
    value === 'vault' ||
    value === 'totp' ||
    value === 'agent'
  )
}

const TABLE_ID_BY_KIND: Record<TrashKind, string> = {
  idea: 'ideas',
  goal: 'goals',
  event: 'events',
  form: 'forms',
  flow: 'workflows',
  vault: 'vault_items',
  totp: 'totp_secrets',
  agent: 'agentic_sessions',
}

const WORKSPACE_KINDS_BY_KIND: Record<TrashKind, string[]> = {
  idea: ['note', 'idea'],
  goal: ['goal'],
  event: ['event'],
  form: ['form'],
  flow: ['flow', 'workflow'],
  vault: ['credential', 'secret', 'vault'],
  totp: ['totp'],
  agent: ['agent_session', 'agent'],
}

const OBJECT_SESSION_TARGET_KINDS: Record<TrashKind, string[]> = {
  idea: ['idea', 'note'],
  goal: ['goal'],
  event: ['event'],
  form: ['form'],
  flow: ['flow', 'workflow'],
  vault: ['vault', 'credential', 'secret'],
  totp: ['totp', 'authenticator'],
  agent: [],
}

function currentTimestamp(): string {
  return new Date().toISOString()
}

async function canManageEntity(
  userId: string,
  ownerId: string,
  workspaceId: string | null,
  encrypted = false,
  actor?: BearerAuth | null,
): Promise<boolean> {
  if (!oauthActorAllowsWorkspace(actor, workspaceId ?? (ownerId || userId))) return false
  if (workspaceId) {
    if (encrypted && !(await canUseWorkspaceKeychain(userId, workspaceId))) return false
    return canWriteToWorkspace(userId, workspaceId)
  }
  if (ownerId === userId) return true
  return canAccessPersonalWorkspaceEntity(userId, ownerId, 'write', encrypted)
}

async function canManageTotpEntity(
  userId: string,
  ownerId: string,
  id: string,
  actor?: BearerAuth | null,
): Promise<boolean> {
  const links = await db
    .select({ workspaceId: workspaceObjects.workspaceId })
    .from(workspaceObjects)
    .where(and(eq(workspaceObjects.entityKind, 'totp'), eq(workspaceObjects.entityId, id)))
    .limit(20)
  if (links.length === 0) {
    if (oauthActorWorkspaceRestricted(actor)) {
      const row = (
        await db
          .select({ metadata: totpSecrets.metadata })
          .from(totpSecrets)
          .where(eq(totpSecrets.id, id))
          .limit(1)
      ).at(0)
      const meta = parseTotpMetadata(row?.metadata ?? null)
      const scopeId =
        typeof meta.workspaceId === 'string' && meta.workspaceId
          ? meta.workspaceId
          : ownerId || userId
      if (!oauthActorAllowsWorkspace(actor, scopeId)) return false
    }
    if (ownerId === userId) return true
    return canAccessPersonalWorkspaceEntity(userId, ownerId, 'write', true)
  }
  for (const link of links) {
    if (!oauthActorAllowsWorkspace(actor, link.workspaceId)) continue
    if (!(await canUseWorkspaceKeychain(userId, link.workspaceId))) continue
    if (await canWriteToWorkspace(userId, link.workspaceId)) return true
  }
  return false
}

const FLOW_LINK_KINDS = ['flow', 'flows', 'workflow', 'workflows']
const AGENT_LINK_KINDS = [
  'agent_session',
  'agentic_session',
  'agentic_sessions',
  'agentsession',
  'agent-session',
  'agent_sessions',
]

async function entityLinkedWorkspaceIds(
  entityId: string,
  kinds: readonly string[],
): Promise<string[]> {
  const rows = await db
    .select({ workspaceId: workspaceObjects.workspaceId })
    .from(workspaceObjects)
    .where(
      and(
        eq(workspaceObjects.entityId, entityId),
        inArray(workspaceObjects.entityKind, [...kinds]),
      ),
    )
    .limit(20)
  return Array.from(new Set(rows.map((row) => row.workspaceId).filter(Boolean)))
}

async function canManageEntityInAnyWorkspace(
  userId: string,
  ownerId: string,
  workspaceIds: readonly string[],
  encrypted = false,
  actor?: BearerAuth | null,
): Promise<boolean> {
  if (workspaceIds.length === 0) {
    return canManageEntity(userId, ownerId, null, encrypted, actor)
  }
  for (const workspaceId of workspaceIds) {
    if (await canManageEntity(userId, ownerId, workspaceId, encrypted, actor)) return true
  }
  return false
}


function effectiveDeletedAt(deletedAt: string | null | undefined, fallback: string | null | undefined) {
  if (deletedAt && deletedAt.trim()) return deletedAt
  if (fallback && fallback.trim()) return fallback
  return currentTimestamp()
}

function vaultPayload(row: typeof vaultItems.$inferSelect): JsonObject {
  return {
    id: row.id,
    title: row.title,
    type: row.type,
    encryptedData: row.encryptedData,
    iv: row.iv,
    metadata: row.metadata,
    username: row.username,
    password: row.password,
    url: row.url,
    notes: row.notes,
    customFields: row.customFields,
    cardNumber: row.cardNumber,
    cardholderName: row.cardholderName,
    cardExpiry: row.cardExpiry,
    cardCVV: row.cardCVV,
    cardPIN: row.cardPIN,
    storageVersion: row.storageVersion,
    isWorkspace: row.isWorkspace,
    workspaceId: row.workspaceId,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    isTrashed: true,
  }
}

function parseTotpMetadata(raw: string | null): JsonObject {
  if (!raw) return {}
  try {
    const parsed: unknown = JSON.parse(raw)
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as JsonObject)
      : {}
  } catch {
    return {}
  }
}

function totpVersion(row: { metadata: string | null; createdAt: string | null }): string | null {
  const meta = parseTotpMetadata(row.metadata)
  return typeof meta.updatedAt === 'string' && meta.updatedAt
    ? meta.updatedAt
    : row.createdAt
}

function totpPayload(row: typeof totpSecrets.$inferSelect): JsonObject {
  return {
    id: row.id,
    account: row.account,
    encryptedSecret: row.encryptedSecret,
    metadata: row.metadata,
    createdAt: row.createdAt,
    updatedAt: totpVersion(row),
    isTrashed: true,
  }
}

export async function listTrashForUser(
  userId: string,
  limit = 200,
  actor?: BearerAuth | null,
): Promise<TrashItem[]> {
  await ensureTrashSchema().catch(() => undefined)
  const perKind = Math.min(200, Math.max(1, limit))
  await ensureGoalEncryptionSchema()
  const capabilities = await getWorkspaceCapabilities(userId)
  const personal = await getPersonalWorkspaceGrants(userId)
  const restricted = oauthActorAllowedWorkspaceIds(actor)
  const personalAllowed = !restricted || restricted.has(userId)
  const allowId = (id: string) => !restricted || restricted.has(id)
  const personalOwners = personal.readOwnerIds.filter((id) => id !== userId && allowId(id))
  const personalKeychainOwners = personal.keychainOwnerIds.filter(
    (id) => id !== userId && allowId(id),
  )
  const wsIds = restricted
    ? capabilities.readIds.filter((id) => restricted.has(id))
    : capabilities.readIds
  const keychainIds = new Set(
    restricted
      ? capabilities.keychainIds.filter((id) => restricted.has(id))
      : capabilities.keychainIds,
  )
  const items: TrashItem[] = []

  const push = (item: TrashItem) => items.push(item)

  try {
    const ideaScopeParts = []
    if (personalAllowed) ideaScopeParts.push(eq(ideas.userId, userId))
    if (wsIds.length > 0) ideaScopeParts.push(inArray(ideas.workspaceId, wsIds))
    if (personalOwners.length > 0) {
      const personalScope = and(isNull(ideas.workspaceId), inArray(ideas.userId, personalOwners))
      if (personalScope) ideaScopeParts.push(personalScope)
    }
    const scope = ideaScopeParts.length > 1 ? or(...ideaScopeParts) : ideaScopeParts[0]
    const rows = scope
      ? await db
          .select({
            id: ideas.id,
            userId: ideas.userId,
            workspaceId: ideas.workspaceId,
            title: ideas.title,
            isEncrypted: ideas.isEncrypted,
            updatedAt: ideas.updatedAt,
            deletedAt: ideas.deletedAt,
          })
          .from(ideas)
          .where(and(scope, eq(ideas.isTrashed, true)))
          .orderBy(desc(ideas.updatedAt))
          .limit(perKind)
      : []
    for (const row of rows) {
      if (row.workspaceId) {
        if (!wsIds.includes(row.workspaceId)) continue
        if (row.isEncrypted && !keychainIds.has(row.workspaceId)) continue
      } else if (row.userId !== userId) {
        if (!personalOwners.includes(row.userId)) continue
        if (row.isEncrypted && !keychainIds.has(row.userId)) continue
      }
      push({
        kind: 'idea',
        id: row.id,
        title: row.title || 'Untitled idea',
        deletedAt: effectiveDeletedAt(row.deletedAt, row.updatedAt),
      })
    }
  } catch {
    // Skip a kind whose table/column is unavailable instead of failing the whole list.
  }

  try {
    const goalScopeParts = []
    if (personalAllowed) goalScopeParts.push(eq(goals.userId, userId))
    if (wsIds.length > 0) goalScopeParts.push(inArray(goals.workspaceId, wsIds))
    if (personalOwners.length > 0) {
      const personalScope = and(isNull(goals.workspaceId), inArray(goals.userId, personalOwners))
      if (personalScope) goalScopeParts.push(personalScope)
    }
    const scope = goalScopeParts.length > 1 ? or(...goalScopeParts) : goalScopeParts[0]
    const rows = scope
      ? await db
          .select({
            id: goals.id,
            userId: goals.userId,
            workspaceId: goals.workspaceId,
            title: goals.title,
            isEncrypted: goals.isEncrypted,
            updatedAt: goals.updatedAt,
            deletedAt: goals.deletedAt,
          })
          .from(goals)
          .where(and(scope, eq(goals.isTrashed, true)))
          .orderBy(desc(goals.updatedAt))
          .limit(perKind)
      : []
    for (const row of rows) {
      if (row.workspaceId) {
        if (!wsIds.includes(row.workspaceId)) continue
        if (row.isEncrypted && !keychainIds.has(row.workspaceId)) continue
      } else if (row.userId !== userId) {
        if (!personalOwners.includes(row.userId)) continue
        if (row.isEncrypted && !keychainIds.has(row.userId)) continue
      }
      push({
        kind: 'goal',
        id: row.id,
        title: row.title || 'Untitled goal',
        deletedAt: effectiveDeletedAt(row.deletedAt, row.updatedAt),
      })
    }
  } catch {
    // Skip unavailable kind.
  }

  try {
    const eventScopeParts = []
    if (personalAllowed) eventScopeParts.push(eq(events.creatorId, userId))
    if (wsIds.length > 0) eventScopeParts.push(inArray(events.workspaceId, wsIds))
    if (personalOwners.length > 0) {
      const personalScope = and(isNull(events.workspaceId), inArray(events.creatorId, personalOwners))
      if (personalScope) eventScopeParts.push(personalScope)
    }
    const scope = eventScopeParts.length > 1 ? or(...eventScopeParts) : eventScopeParts[0]
    const rows = scope
      ? await db
          .select({
            id: events.id,
            workspaceId: events.workspaceId,
            title: events.title,
            updatedAt: events.updatedAt,
            deletedAt: events.deletedAt,
          })
          .from(events)
          .where(and(scope, or(eq(events.isTrash, true), eq(events.isDeleted, true))))
          .orderBy(desc(events.updatedAt))
          .limit(perKind)
      : []
    for (const row of rows) {
      if (row.workspaceId && !wsIds.includes(row.workspaceId)) continue
      push({
        kind: 'event',
        id: row.id,
        title: row.title || 'Untitled event',
        deletedAt: effectiveDeletedAt(row.deletedAt, row.updatedAt),
      })
    }
  } catch {
    // Skip unavailable kind.
  }

  try {
    const formScopeParts = []
    if (personalAllowed) formScopeParts.push(eq(forms.userId, userId))
    if (wsIds.length > 0) formScopeParts.push(inArray(forms.workspaceId, wsIds))
    if (personalOwners.length > 0) {
      const personalScope = and(isNull(forms.workspaceId), inArray(forms.userId, personalOwners))
      if (personalScope) formScopeParts.push(personalScope)
    }
    const scope = formScopeParts.length > 1 ? or(...formScopeParts) : formScopeParts[0]
    const rows = scope
      ? await db
          .select({
            id: forms.id,
            workspaceId: forms.workspaceId,
            title: forms.title,
            updatedAt: forms.updatedAt,
            deletedAt: forms.deletedAt,
          })
          .from(forms)
          .where(and(scope, eq(forms.isTrash, true)))
          .orderBy(desc(forms.updatedAt))
          .limit(perKind)
      : []
    for (const row of rows) {
      if (row.workspaceId && !wsIds.includes(row.workspaceId)) continue
      push({
        kind: 'form',
        id: row.id,
        title: row.title || 'Untitled form',
        deletedAt: effectiveDeletedAt(row.deletedAt, row.updatedAt),
      })
    }
  } catch {
    // Skip unavailable kind.
  }

  try {
    const rows = await db
      .select({
        id: workflows.id,
        ownerId: workflows.ownerId,
        name: workflows.name,
        metadata: workflows.metadata,
        updatedAt: workflows.updatedAt,
        createdAt: workflows.createdAt,
        deletedAt: workflows.deletedAt,
      })
      .from(workflows)
      .where(and(eq(workflows.ownerId, userId), eq(workflows.isTrash, true)))
      .orderBy(desc(workflows.updatedAt))
      .limit(perKind)
    const flowIds = rows.map((row) => row.id)
    const flowLinkRows =
      flowIds.length > 0
        ? await db
            .select({ entityId: workspaceObjects.entityId, workspaceId: workspaceObjects.workspaceId })
            .from(workspaceObjects)
            .where(
              and(
                inArray(workspaceObjects.entityId, flowIds),
                inArray(workspaceObjects.entityKind, FLOW_LINK_KINDS),
              ),
            )
            .limit(perKind * 4)
        : []
    const flowLinksById = new Map<string, string[]>()
    for (const link of flowLinkRows) {
      const list = flowLinksById.get(link.entityId) ?? []
      list.push(link.workspaceId)
      flowLinksById.set(link.entityId, list)
    }
    for (const row of rows) {
      const flowWorkspaceId = flowWorkspaceIdFromMetadata(row.metadata)
      if (flowWorkspaceId && !wsIds.includes(flowWorkspaceId)) continue
      const linked = flowLinksById.get(row.id) ?? []
      if (linked.length > 0 && !linked.some((id) => wsIds.includes(id))) continue
      if (restricted) {
        const scopeId =
          flowWorkspaceId ??
          (linked.length > 0 ? linked.find((id) => restricted.has(id)) : undefined) ??
          row.ownerId ??
          userId
        if (!restricted.has(scopeId)) continue
        if (!flowWorkspaceId && linked.length === 0 && !allowId(row.ownerId ?? userId)) continue
      }
      push({
        kind: 'flow',
        id: row.id,
        title: row.name || 'Untitled flow',
        deletedAt: effectiveDeletedAt(row.deletedAt, row.updatedAt ?? row.createdAt),
      })
    }
  } catch {
    // Skip unavailable kind.
  }

  try {
    const vaultScopeParts = []
    if (personalAllowed) vaultScopeParts.push(eq(vaultItems.userId, userId))
    if (wsIds.length > 0) vaultScopeParts.push(inArray(vaultItems.workspaceId, wsIds))
    if (personalKeychainOwners.length > 0) {
      const personalScope = and(
        isNull(vaultItems.workspaceId),
        inArray(vaultItems.userId, personalKeychainOwners),
      )
      if (personalScope) vaultScopeParts.push(personalScope)
    }
    const scope = vaultScopeParts.length > 1 ? or(...vaultScopeParts) : vaultScopeParts[0]
    const rows = scope
      ? await db
          .select()
          .from(vaultItems)
          .where(and(scope, eq(vaultItems.isTrashed, true)))
          .orderBy(desc(vaultItems.updatedAt))
          .limit(perKind)
      : []
    for (const row of rows) {
      if (restricted && !restricted.has(row.workspaceId ?? row.userId)) continue
      if (row.workspaceId) {
        if (!keychainIds.has(row.workspaceId)) continue
      } else if (row.userId !== userId) {
        if (!personalKeychainOwners.includes(row.userId) || !keychainIds.has(row.userId)) continue
      }
      push({
        kind: 'vault',
        id: row.id,
        title: row.title || `Protected ${row.type || 'item'}`,
        deletedAt: effectiveDeletedAt(row.deletedAt, row.updatedAt),
        payload: vaultPayload(row),
      })
    }
  } catch {
    // Skip unavailable kind.
  }

  try {
    const keychainWsIds = Array.from(keychainIds)
    const joinedTotp =
      keychainWsIds.length > 0
        ? await db
            .select({ entityId: workspaceObjects.entityId })
            .from(workspaceObjects)
            .where(
              and(
                inArray(workspaceObjects.workspaceId, keychainWsIds),
                eq(workspaceObjects.entityKind, 'totp'),
              ),
            )
            .limit(perKind * 4)
        : []
    const linkedIds = Array.from(new Set(joinedTotp.map((link) => link.entityId)))
    const totpScopeParts = []
    if (personalAllowed) totpScopeParts.push(eq(totpSecrets.userId, userId))
    if (linkedIds.length > 0) totpScopeParts.push(inArray(totpSecrets.id, linkedIds))
    const rawTotpRows =
      totpScopeParts.length > 0
        ? await db
            .select()
            .from(totpSecrets)
            .where(and(or(...totpScopeParts), eq(totpSecrets.isTrashed, true)))
            .orderBy(desc(totpSecrets.createdAt))
            .limit(perKind)
        : []
    const rawTotpIds = rawTotpRows.map((row) => row.id)
    const allTotpLinks =
      rawTotpIds.length > 0
        ? await db
            .select({ entityId: workspaceObjects.entityId, workspaceId: workspaceObjects.workspaceId })
            .from(workspaceObjects)
            .where(
              and(
                eq(workspaceObjects.entityKind, 'totp'),
                inArray(workspaceObjects.entityId, rawTotpIds),
              ),
            )
            .limit(perKind * 4)
        : []
    const totpLinksById = new Map<string, string[]>()
    for (const link of allTotpLinks) {
      const list = totpLinksById.get(link.entityId) ?? []
      list.push(link.workspaceId)
      totpLinksById.set(link.entityId, list)
    }
    const rows = rawTotpRows.filter((row) => {
      const links = totpLinksById.get(row.id) ?? []
      if (links.length > 0 && !links.some((id) => keychainIds.has(id))) return false
      if (row.userId === userId && links.length === 0) {
        const meta = parseTotpMetadata(row.metadata)
        const attached = typeof meta.workspaceId === 'string' ? meta.workspaceId : null
        if (attached && !keychainIds.has(attached)) return false
        if (restricted && !attached && !restricted.has(userId)) return false
      }
      if (restricted && links.length === 0) {
        const meta = parseTotpMetadata(row.metadata)
        const attached = typeof meta.workspaceId === 'string' ? meta.workspaceId : null
        if (!restricted.has(attached ?? row.userId)) return false
      }
      return true
    })
    const seen = new Set(rows.map((row) => row.id))
    if (personalKeychainOwners.length > 0) {
      const candidates = await db
        .select()
        .from(totpSecrets)
        .where(
          and(
            inArray(totpSecrets.userId, personalKeychainOwners),
            eq(totpSecrets.isTrashed, true),
          ),
        )
        .orderBy(desc(totpSecrets.createdAt))
        .limit(perKind)
      if (candidates.length > 0) {
        const candidateIds = candidates.map((row) => row.id)
        const links = await db
          .select({ entityId: workspaceObjects.entityId })
          .from(workspaceObjects)
          .where(
            and(
              eq(workspaceObjects.entityKind, 'totp'),
              inArray(workspaceObjects.entityId, candidateIds),
            ),
          )
          .limit(perKind * 4)
        const linkedSet = new Set(links.map((link) => link.entityId))
        for (const row of candidates) {
          if (linkedSet.has(row.id) || seen.has(row.id)) continue
          if (restricted && !restricted.has(row.userId)) continue
          seen.add(row.id)
          rows.push(row)
        }
      }
    }
    for (const row of rows) {
      push({
        kind: 'totp',
        id: row.id,
        title: row.account || 'Untitled authenticator',
        deletedAt: effectiveDeletedAt(row.deletedAt, row.createdAt),
        payload: totpPayload(row),
      })
    }
  } catch {
    // Skip unavailable kind.
  }

  try {
    const rows = await db
      .select({
        id: agenticSessions.id,
        workspaceId: agenticSessions.workspaceId,
        projectId: agenticSessions.projectId,
        title: agenticSessions.sessionTitle,
        updatedAt: agenticSessions.updatedAt,
        createdAt: agenticSessions.createdAt,
        deletedAt: agenticSessions.deletedAt,
      })
      .from(agenticSessions)
      .where(and(eq(agenticSessions.userId, userId), eq(agenticSessions.isTrash, true)))
      .orderBy(desc(agenticSessions.updatedAt))
      .limit(perKind)
    const agentIds = rows.map((row) => row.id)
    const agentLinkRows =
      agentIds.length > 0
        ? await db
            .select({ entityId: workspaceObjects.entityId, workspaceId: workspaceObjects.workspaceId })
            .from(workspaceObjects)
            .where(
              and(
                inArray(workspaceObjects.entityId, agentIds),
                inArray(workspaceObjects.entityKind, AGENT_LINK_KINDS),
              ),
            )
            .limit(perKind * 4)
        : []
    const agentLinksById = new Map<string, string[]>()
    for (const link of agentLinkRows) {
      const list = agentLinksById.get(link.entityId) ?? []
      list.push(link.workspaceId)
      agentLinksById.set(link.entityId, list)
    }
    for (const row of rows) {
      const sessionWorkspaceId = row.workspaceId ?? row.projectId ?? null
      if (sessionWorkspaceId && !wsIds.includes(sessionWorkspaceId)) continue
      const linked = agentLinksById.get(row.id) ?? []
      if (linked.length > 0 && !linked.some((id) => wsIds.includes(id))) continue
      if (restricted && !sessionWorkspaceId && linked.length === 0 && !restricted.has(userId)) continue
      push({
        kind: 'agent',
        id: row.id,
        title: row.title || 'Untitled session',
        deletedAt: effectiveDeletedAt(row.deletedAt, row.updatedAt ?? row.createdAt),
      })
    }
  } catch {
    // Skip unavailable kind.
  }

  return items
    .sort((a, b) => b.deletedAt.localeCompare(a.deletedAt))
    .slice(0, perKind)
}

async function broadcastTrashRestore(
  userId: string,
  kind: TrashKind,
  id: string,
  workspaceId: string | null,
  updatedAt: string,
) {
  await broadcastRealtimeEvent({
    userId,
    kind,
    rowId: id,
    action: 'update',
    workspaceId,
    tableId: TABLE_ID_BY_KIND[kind],
    payload: {
      id,
      restored: true,
      isTrashed: false,
      isTrash: false,
      isDeleted: false,
      deletedAt: null,
      updatedAt,
    },
  })
}

async function broadcastTrashPurge(
  userId: string,
  kind: TrashKind,
  id: string,
  workspaceId: string | null,
) {
  await broadcastRealtimeEvent({
    userId,
    kind,
    rowId: id,
    action: 'delete',
    workspaceId,
    tableId: TABLE_ID_BY_KIND[kind],
    payload: { id, purged: true, deleted: true },
  })
}

export async function restoreTrashItemForUser(
  userId: string,
  kind: TrashKind,
  id: string,
  expectedUpdatedAt?: string | null,
  actor?: BearerAuth | null,
): Promise<RestoreTrashResult> {
  await ensureTrashSchema().catch(() => undefined)
  const now = currentTimestamp()
  let workspaceId: string | null = null

  const conflict = (currentUpdatedAt: string | null): RestoreTrashResult => ({
    ...conflictResult(id, 'stale', currentUpdatedAt),
    kind,
    restored: true,
  })

  switch (kind) {
    case 'idea': {
      const rows = await db
        .select({
          userId: ideas.userId,
          workspaceId: ideas.workspaceId,
          isEncrypted: ideas.isEncrypted,
          isTrashed: ideas.isTrashed,
          updatedAt: ideas.updatedAt,
        })
        .from(ideas)
        .where(eq(ideas.id, id))
        .limit(1)
      const row = rows.at(0)
      if (!row) throw new Error('Item not found')
      if (!(await canManageEntity(userId, row.userId, row.workspaceId, Boolean(row.isEncrypted), actor))) {
        throw new Error('You do not have access to this item')
      }
      workspaceId = row.workspaceId
      if (!row.isTrashed) return { kind, id, restored: true, updatedAt: row.updatedAt }
      if (isStaleExpected(expectedUpdatedAt, row.updatedAt)) return conflict(row.updatedAt)
      await db
        .update(ideas)
        .set({ isTrashed: false, deletedAt: null, updatedAt: now })
        .where(eq(ideas.id, id))
      break
    }
    case 'goal': {
      const rows = await db
        .select({
          userId: goals.userId,
          workspaceId: goals.workspaceId,
          isEncrypted: goals.isEncrypted,
          isTrashed: goals.isTrashed,
          updatedAt: goals.updatedAt,
        })
        .from(goals)
        .where(eq(goals.id, id))
        .limit(1)
      const row = rows.at(0)
      if (!row) throw new Error('Item not found')
      if (!(await canManageEntity(userId, row.userId, row.workspaceId, Boolean(row.isEncrypted), actor))) {
        throw new Error('You do not have access to this item')
      }
      workspaceId = row.workspaceId
      if (!row.isTrashed) return { kind, id, restored: true, updatedAt: row.updatedAt }
      if (isStaleExpected(expectedUpdatedAt, row.updatedAt)) return conflict(row.updatedAt)
      await db
        .update(goals)
        .set({ isTrashed: false, deletedAt: null, updatedAt: now })
        .where(eq(goals.id, id))
      break
    }
    case 'event': {
      const rows = await db
        .select({
          creatorId: events.creatorId,
          workspaceId: events.workspaceId,
          isTrash: events.isTrash,
          isDeleted: events.isDeleted,
          updatedAt: events.updatedAt,
        })
        .from(events)
        .where(eq(events.id, id))
        .limit(1)
      const row = rows.at(0)
      if (!row) throw new Error('Item not found')
      if (!(await canManageEntity(userId, row.creatorId, row.workspaceId, false, actor))) {
        throw new Error('You do not have access to this item')
      }
      workspaceId = row.workspaceId
      if (!row.isTrash && !row.isDeleted) {
        return { kind, id, restored: true, updatedAt: row.updatedAt }
      }
      if (isStaleExpected(expectedUpdatedAt, row.updatedAt)) return conflict(row.updatedAt)
      await db
        .update(events)
        .set({ isTrash: false, isDeleted: false, deletedAt: null, updatedAt: now })
        .where(eq(events.id, id))
      break
    }
    case 'form': {
      const rows = await db
        .select({
          userId: forms.userId,
          workspaceId: forms.workspaceId,
          isTrash: forms.isTrash,
          updatedAt: forms.updatedAt,
        })
        .from(forms)
        .where(eq(forms.id, id))
        .limit(1)
      const row = rows.at(0)
      if (!row) throw new Error('Item not found')
      if (!(await canManageEntity(userId, row.userId, row.workspaceId, false, actor))) {
        throw new Error('You do not have access to this item')
      }
      workspaceId = row.workspaceId
      if (!row.isTrash) return { kind, id, restored: true, updatedAt: row.updatedAt }
      if (isStaleExpected(expectedUpdatedAt, row.updatedAt)) return conflict(row.updatedAt)
      await db
        .update(forms)
        .set({ isTrash: false, deletedAt: null, updatedAt: now })
        .where(eq(forms.id, id))
      break
    }
    case 'flow': {
      const rows = await db
        .select({
          ownerId: workflows.ownerId,
          metadata: workflows.metadata,
          isTrash: workflows.isTrash,
          updatedAt: workflows.updatedAt,
          createdAt: workflows.createdAt,
        })
        .from(workflows)
        .where(eq(workflows.id, id))
        .limit(1)
      const row = rows.at(0)
      if (!row) throw new Error('Item not found')
      const flowMetaWorkspaceId = flowWorkspaceIdFromMetadata(row.metadata)
      const flowLinkedIds = await entityLinkedWorkspaceIds(id, FLOW_LINK_KINDS)
      const flowWorkspaceIds = Array.from(
        new Set([flowMetaWorkspaceId, ...flowLinkedIds].filter((value): value is string => Boolean(value))),
      )
      if (!(await canManageEntityInAnyWorkspace(userId, row.ownerId ?? '', flowWorkspaceIds, false, actor))) {
        throw new Error('You do not have access to this item')
      }
      workspaceId = flowMetaWorkspaceId ?? flowWorkspaceIds.at(0) ?? null
      if (!row.isTrash) {
        return { kind, id, restored: true, updatedAt: row.updatedAt ?? row.createdAt ?? now }
      }
      if (isStaleExpected(expectedUpdatedAt, row.updatedAt)) {
        return conflict(row.updatedAt ?? row.createdAt)
      }
      await db
        .update(workflows)
        .set({ isTrash: false, deletedAt: null, updatedAt: now })
        .where(eq(workflows.id, id))
      break
    }
    case 'vault': {
      const rows = await db
        .select({
          userId: vaultItems.userId,
          workspaceId: vaultItems.workspaceId,
          isTrashed: vaultItems.isTrashed,
          updatedAt: vaultItems.updatedAt,
        })
        .from(vaultItems)
        .where(eq(vaultItems.id, id))
        .limit(1)
      const row = rows.at(0)
      if (!row) throw new Error('Item not found')
      if (!(await canManageEntity(userId, row.userId, row.workspaceId, true, actor))) {
        throw new Error('You do not have access to this item')
      }
      workspaceId = row.workspaceId
      if (!row.isTrashed) return { kind, id, restored: true, updatedAt: row.updatedAt }
      if (isStaleExpected(expectedUpdatedAt, row.updatedAt)) return conflict(row.updatedAt)
      await db
        .update(vaultItems)
        .set({ isTrashed: false, deletedAt: null, updatedAt: now })
        .where(eq(vaultItems.id, id))
      break
    }
    case 'totp': {
      const rows = await db
        .select({
          userId: totpSecrets.userId,
          isTrashed: totpSecrets.isTrashed,
          metadata: totpSecrets.metadata,
          createdAt: totpSecrets.createdAt,
        })
        .from(totpSecrets)
        .where(eq(totpSecrets.id, id))
        .limit(1)
      const row = rows.at(0)
      if (!row) throw new Error('Item not found')
      if (!(await canManageTotpEntity(userId, row.userId, id, actor))) {
        throw new Error('You do not have access to this item')
      }
      const currentVersion = totpVersion(row)
      if (!row.isTrashed) return { kind, id, restored: true, updatedAt: currentVersion ?? now }
      if (isStaleExpected(expectedUpdatedAt, currentVersion)) return conflict(currentVersion)
      const metadata = JSON.stringify({ ...parseTotpMetadata(row.metadata), updatedAt: now })
      await db
        .update(totpSecrets)
        .set({ isTrashed: false, deletedAt: null, metadata })
        .where(eq(totpSecrets.id, id))
      break
    }
    case 'agent': {
      const rows = await db
        .select({
          userId: agenticSessions.userId,
          workspaceId: agenticSessions.workspaceId,
          projectId: agenticSessions.projectId,
          isTrash: agenticSessions.isTrash,
          updatedAt: agenticSessions.updatedAt,
        })
        .from(agenticSessions)
        .where(eq(agenticSessions.id, id))
        .limit(1)
      const row = rows.at(0)
      if (!row) throw new Error('Item not found')
      const agentLinkedIds = await entityLinkedWorkspaceIds(id, AGENT_LINK_KINDS)
      const agentWorkspaceIds = Array.from(
        new Set(
          [row.workspaceId, row.projectId, ...agentLinkedIds].filter(
            (value): value is string => Boolean(value),
          ),
        ),
      )
      if (!(await canManageEntityInAnyWorkspace(userId, row.userId, agentWorkspaceIds, false, actor))) {
        throw new Error('You do not have access to this item')
      }
      workspaceId = row.workspaceId ?? row.projectId ?? agentWorkspaceIds.at(0) ?? null
      if (!row.isTrash) return { kind, id, restored: true, updatedAt: row.updatedAt }
      if (isStaleExpected(expectedUpdatedAt, row.updatedAt)) return conflict(row.updatedAt)
      await db
        .update(agenticSessions)
        .set({ isTrash: false, deletedAt: null, updatedAt: now })
        .where(eq(agenticSessions.id, id))
      break
    }
  }

  await broadcastTrashRestore(userId, kind, id, workspaceId, now)
  return { kind, id, restored: true, updatedAt: now }
}

async function cleanupRelatedRows(kind: TrashKind, id: string) {
  const kinds = WORKSPACE_KINDS_BY_KIND[kind]
  try {
    await db
      .delete(workspaceObjects)
      .where(and(eq(workspaceObjects.entityId, id), inArray(workspaceObjects.entityKind, kinds)))
  } catch {
    // Related workspace links can be cleaned on a later pass.
  }
  if (kind === 'form') {
    try {
      await db.delete(formResponses).where(eq(formResponses.formId, id))
    } catch {
      // ignore
    }
  }
  if (kind === 'agent') {
    try {
      await db
        .delete(agenticSessionMessages)
        .where(eq(agenticSessionMessages.sessionId, id))
      await db
        .delete(agenticSessionCheckpoints)
        .where(eq(agenticSessionCheckpoints.sessionId, id))
    } catch {
      // ignore
    }
  }
  const targetKinds = OBJECT_SESSION_TARGET_KINDS[kind]
  if (targetKinds.length > 0) {
    const boundSessions = await db
      .select({ id: agenticSessions.id })
      .from(agenticSessions)
      .where(
        and(
          eq(agenticSessions.targetId, id),
          inArray(agenticSessions.targetType, targetKinds),
        ),
      )
      .limit(200)
    for (const session of boundSessions) {
      await db
        .delete(agenticSessionMessages)
        .where(eq(agenticSessionMessages.sessionId, session.id))
      await db
        .delete(agenticSessionCheckpoints)
        .where(eq(agenticSessionCheckpoints.sessionId, session.id))
      await db
        .delete(workspaceObjects)
        .where(
          and(
            eq(workspaceObjects.entityId, session.id),
            inArray(workspaceObjects.entityKind, AGENT_LINK_KINDS),
          ),
        )
      await db
        .delete(agenticSessions)
        .where(eq(agenticSessions.id, session.id))
    }
  }
}

export async function purgeTrashItemForUser(
  userId: string,
  kind: TrashKind,
  id: string,
  actor?: BearerAuth | null,
) {
  await ensureTrashSchema().catch(() => undefined)
  let workspaceId: string | null = null

  switch (kind) {
    case 'idea': {
      const rows = await db
        .select({ userId: ideas.userId, workspaceId: ideas.workspaceId, isEncrypted: ideas.isEncrypted })
        .from(ideas)
        .where(eq(ideas.id, id))
        .limit(1)
      const row = rows.at(0)
      if (!row) throw new Error('Item not found')
      if (!(await canManageEntity(userId, row.userId, row.workspaceId, Boolean(row.isEncrypted), actor))) {
        throw new Error('You do not have access to this item')
      }
      workspaceId = row.workspaceId
      await db.delete(ideas).where(eq(ideas.id, id))
      break
    }
    case 'goal': {
      const rows = await db
        .select({ userId: goals.userId, workspaceId: goals.workspaceId, isEncrypted: goals.isEncrypted })
        .from(goals)
        .where(eq(goals.id, id))
        .limit(1)
      const row = rows.at(0)
      if (!row) throw new Error('Item not found')
      if (!(await canManageEntity(userId, row.userId, row.workspaceId, Boolean(row.isEncrypted), actor))) {
        throw new Error('You do not have access to this item')
      }
      workspaceId = row.workspaceId
      await db.delete(goals).where(eq(goals.id, id))
      break
    }
    case 'event': {
      const rows = await db
        .select({ creatorId: events.creatorId, workspaceId: events.workspaceId })
        .from(events)
        .where(eq(events.id, id))
        .limit(1)
      const row = rows.at(0)
      if (!row) throw new Error('Item not found')
      if (!(await canManageEntity(userId, row.creatorId, row.workspaceId, false, actor))) {
        throw new Error('You do not have access to this item')
      }
      workspaceId = row.workspaceId
      await db.delete(events).where(eq(events.id, id))
      break
    }
    case 'form': {
      const rows = await db
        .select({ userId: forms.userId, workspaceId: forms.workspaceId })
        .from(forms)
        .where(eq(forms.id, id))
        .limit(1)
      const row = rows.at(0)
      if (!row) throw new Error('Item not found')
      if (!(await canManageEntity(userId, row.userId, row.workspaceId, false, actor))) {
        throw new Error('You do not have access to this item')
      }
      workspaceId = row.workspaceId
      await db.delete(forms).where(eq(forms.id, id))
      break
    }
    case 'flow': {
      const rows = await db
        .select({ ownerId: workflows.ownerId, metadata: workflows.metadata })
        .from(workflows)
        .where(eq(workflows.id, id))
        .limit(1)
      const row = rows.at(0)
      if (!row) throw new Error('Item not found')
      const flowMetaWorkspaceId = flowWorkspaceIdFromMetadata(row.metadata)
      const flowLinkedIds = await entityLinkedWorkspaceIds(id, FLOW_LINK_KINDS)
      const flowWorkspaceIds = Array.from(
        new Set([flowMetaWorkspaceId, ...flowLinkedIds].filter((value): value is string => Boolean(value))),
      )
      if (!(await canManageEntityInAnyWorkspace(userId, row.ownerId ?? '', flowWorkspaceIds, false, actor))) {
        throw new Error('You do not have access to this item')
      }
      workspaceId = flowMetaWorkspaceId ?? flowWorkspaceIds.at(0) ?? null
      await db.delete(workflows).where(eq(workflows.id, id))
      break
    }
    case 'vault': {
      const rows = await db
        .select({ userId: vaultItems.userId, workspaceId: vaultItems.workspaceId })
        .from(vaultItems)
        .where(eq(vaultItems.id, id))
        .limit(1)
      const row = rows.at(0)
      if (!row) throw new Error('Item not found')
      if (!(await canManageEntity(userId, row.userId, row.workspaceId, true, actor))) {
        throw new Error('You do not have access to this item')
      }
      workspaceId = row.workspaceId
      await db.delete(vaultItems).where(eq(vaultItems.id, id))
      break
    }
    case 'totp': {
      const rows = await db
        .select({ userId: totpSecrets.userId })
        .from(totpSecrets)
        .where(eq(totpSecrets.id, id))
        .limit(1)
      const row = rows.at(0)
      if (!row) throw new Error('Item not found')
      if (!(await canManageTotpEntity(userId, row.userId, id, actor))) {
        throw new Error('You do not have access to this item')
      }
      await db.delete(totpSecrets).where(eq(totpSecrets.id, id))
      break
    }
    case 'agent': {
      const rows = await db
        .select({
          userId: agenticSessions.userId,
          workspaceId: agenticSessions.workspaceId,
          projectId: agenticSessions.projectId,
        })
        .from(agenticSessions)
        .where(eq(agenticSessions.id, id))
        .limit(1)
      const row = rows.at(0)
      if (!row) throw new Error('Item not found')
      const agentLinkedIds = await entityLinkedWorkspaceIds(id, AGENT_LINK_KINDS)
      const agentWorkspaceIds = Array.from(
        new Set(
          [row.workspaceId, row.projectId, ...agentLinkedIds].filter(
            (value): value is string => Boolean(value),
          ),
        ),
      )
      if (!(await canManageEntityInAnyWorkspace(userId, row.userId, agentWorkspaceIds, false, actor))) {
        throw new Error('You do not have access to this item')
      }
      workspaceId = row.workspaceId ?? row.projectId ?? agentWorkspaceIds.at(0) ?? null
      await db.delete(agenticSessions).where(eq(agenticSessions.id, id))
      break
    }
  }

  await cleanupRelatedRows(kind, id)
  await broadcastTrashPurge(userId, kind, id, workspaceId)
  return { kind, id, purged: true }
}

/**
 * Hard-delete trash rows older than 30 days. Bounded per run so it fits inside a
 * Cloudflare Worker invocation; safe to call from cron, queue, or internal jobs.
 */
export async function purgeExpiredTrash(
  options: { limit?: number; budgetMs?: number; now?: number } = {},
): Promise<Record<TrashKind, number> & { total: number; done: boolean }> {
  await ensureTrashSchema().catch(() => undefined)
  const limit = Math.min(500, Math.max(1, options.limit ?? 100))
  const budgetMs = Math.min(60_000, Math.max(1_000, options.budgetMs ?? 20_000))
  const now = options.now ?? Date.now()
  const cutoff = new Date(now - TRASH_RETENTION_MS).toISOString()
  const started = Date.now()
  const counts: Record<TrashKind, number> = {
    idea: 0,
    goal: 0,
    event: 0,
    form: 0,
    flow: 0,
    vault: 0,
    totp: 0,
    agent: 0,
  }
  let done = true

  const timeLeft = () => Date.now() - started < budgetMs

  const processBatch = async (
    kind: TrashKind,
    rows: Array<{ id: string; userId: string; workspaceId: string | null }>,
  ) => {
    for (const row of rows) {
      if (!timeLeft()) {
        done = false
        return
      }
      try {
        switch (kind) {
          case 'idea':
            await db.delete(ideas).where(eq(ideas.id, row.id))
            break
          case 'goal':
            await db.delete(goals).where(eq(goals.id, row.id))
            break
          case 'event':
            await db.delete(events).where(eq(events.id, row.id))
            break
          case 'form':
            await db.delete(forms).where(eq(forms.id, row.id))
            break
          case 'flow':
            await db.delete(workflows).where(eq(workflows.id, row.id))
            break
          case 'vault':
            await db.delete(vaultItems).where(eq(vaultItems.id, row.id))
            break
          case 'totp':
            await db.delete(totpSecrets).where(eq(totpSecrets.id, row.id))
            break
          case 'agent':
            await db.delete(agenticSessions).where(eq(agenticSessions.id, row.id))
            break
        }
        await cleanupRelatedRows(kind, row.id)
        await broadcastTrashPurge(row.userId, kind, row.id, row.workspaceId)
        counts[kind] += 1
      } catch {
        // Leave the row for the next retention pass.
        done = false
      }
    }
  }

  try {
    const rows = await db
      .select({ id: ideas.id, userId: ideas.userId, workspaceId: ideas.workspaceId })
      .from(ideas)
      .where(
        and(
          eq(ideas.isTrashed, true),
          isNotNull(ideas.deletedAt),
          lt(ideas.deletedAt, cutoff),
        ),
      )
      .limit(limit)
    await processBatch('idea', rows)
  } catch {
    done = false
  }

  try {
    const rows = await db
      .select({ id: goals.id, userId: goals.userId, workspaceId: goals.workspaceId })
      .from(goals)
      .where(
        and(
          eq(goals.isTrashed, true),
          isNotNull(goals.deletedAt),
          lt(goals.deletedAt, cutoff),
        ),
      )
      .limit(limit)
    await processBatch('goal', rows)
  } catch {
    done = false
  }

  try {
    const rows = await db
      .select({ id: events.id, userId: events.creatorId, workspaceId: events.workspaceId })
      .from(events)
      .where(
        and(
          or(eq(events.isTrash, true), eq(events.isDeleted, true)),
          isNotNull(events.deletedAt),
          lt(events.deletedAt, cutoff),
        ),
      )
      .limit(limit)
    await processBatch('event', rows)
  } catch {
    done = false
  }

  try {
    const rows = await db
      .select({ id: forms.id, userId: forms.userId, workspaceId: forms.workspaceId })
      .from(forms)
      .where(
        and(
          eq(forms.isTrash, true),
          isNotNull(forms.deletedAt),
          lt(forms.deletedAt, cutoff),
        ),
      )
      .limit(limit)
    await processBatch('form', rows)
  } catch {
    done = false
  }

  try {
    const rows = await db
      .select({ id: workflows.id, userId: workflows.ownerId })
      .from(workflows)
      .where(
        and(
          eq(workflows.isTrash, true),
          isNotNull(workflows.deletedAt),
          lt(workflows.deletedAt, cutoff),
        ),
      )
      .limit(limit)
    await processBatch(
      'flow',
      rows.map((row) => ({ id: row.id, userId: row.userId ?? '', workspaceId: null })),
    )
  } catch {
    done = false
  }

  try {
    const rows = await db
      .select({ id: vaultItems.id, userId: vaultItems.userId, workspaceId: vaultItems.workspaceId })
      .from(vaultItems)
      .where(
        and(
          eq(vaultItems.isTrashed, true),
          isNotNull(vaultItems.deletedAt),
          lt(vaultItems.deletedAt, cutoff),
        ),
      )
      .limit(limit)
    await processBatch('vault', rows)
  } catch {
    done = false
  }

  try {
    const rows = await db
      .select({ id: totpSecrets.id, userId: totpSecrets.userId })
      .from(totpSecrets)
      .where(
        and(
          eq(totpSecrets.isTrashed, true),
          isNotNull(totpSecrets.deletedAt),
          lt(totpSecrets.deletedAt, cutoff),
        ),
      )
      .limit(limit)
    await processBatch(
      'totp',
      rows.map((row) => ({ id: row.id, userId: row.userId, workspaceId: null })),
    )
  } catch {
    done = false
  }

  try {
    const rows = await db
      .select({
        id: agenticSessions.id,
        userId: agenticSessions.userId,
        workspaceId: agenticSessions.workspaceId,
      })
      .from(agenticSessions)
      .where(
        and(
          eq(agenticSessions.isTrash, true),
          isNotNull(agenticSessions.deletedAt),
          lt(agenticSessions.deletedAt, cutoff),
        ),
      )
      .limit(limit)
    await processBatch('agent', rows)
  } catch {
    done = false
  }

  const total = Object.values(counts).reduce((sum, value) => sum + value, 0)
  return { ...counts, total, done }
}
