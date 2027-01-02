import { createServerFn } from '@tanstack/react-start'
import { getRequestHeaders } from '@tanstack/react-start/server'
import { and, eq, inArray, or } from 'drizzle-orm'
import { auth } from './auth'
import { db } from './db/client'
import {
  agenticSessions,
  collaborators,
  events,
  forms,
  goals,
  ideas,
  totpSecrets,
  vaultItems,
  workflows,
  workspaceMembers,
  workspaceObjects,
  workspaces,
} from './db/schema'
import { ensureWorkspaceInviteSchema } from './db/migrate-workspaces'
import {
  getOwnedToken,
  isGrantActive,
  listTokensForUser,
  mintScopedTokenForUser,
  revokeTokenForUser,
  updateCollaboratorGrantForUser,
} from './pats.server'
import type {
  BearerAuth,
  CreatedToken,
  PatScope,
  TokenGrantPermission,
  TokenGrantResource,
  TokenGrantView,
  TokenView,
} from './pats'
import { recordAuditEvent } from './audit'
import { assertProFeature, resolveUserPlanContext } from './billing/entitlements'
import { getWorkspaceAccess } from './workspaces.server'
import { oauthActorWorkspaceRestricted, oauthGrantAllowsResource } from './oauth-workspace-grants.server'
import { resolveObjectWorkspaceContext } from './workspace-object-keys'

export class AccessError extends Error {
  status: number
  code?: string
  constructor(status: number, message: string, code?: string) {
    super(message)
    this.status = status
    this.code = code
  }
}

export type CollaboratorPermission = 'viewer' | 'editor' | 'admin'
export type ResourcePermission = CollaboratorPermission

const COLLAB_TYPE_ALIASES: Record<string, string> = {
  idea: 'note',
  task: 'goal',
  secret: 'vault',
  credential: 'vault',
  project: 'workspace',
  workflow: 'flow',
  agentsession: 'agent_session',
  session: 'agent_session',
}

export function canonicalCollaboratorType(raw: string): string {
  const key = String(raw || '').trim().toLowerCase()
  return COLLAB_TYPE_ALIASES[key] ?? key
}

export function normalizeCollaboratorPermission(value: unknown): CollaboratorPermission {
  const v = String(value ?? '').trim().toLowerCase()
  if (v === 'read' || v === 'viewer' || v === 'view' || v === 'readonly') return 'viewer'
  if (v === 'admin' || v === 'manage' || v === 'owner') return 'admin'
  return 'editor'
}

export function normalizeTokenPermission(value: unknown): ResourcePermission {
  const v = String(value ?? 'viewer').trim().toLowerCase()
  if (v === 'admin' || v === 'manage' || v === 'owner') return 'admin'
  if (v === 'editor' || v === 'write' || v === 'edit' || v === 'readwrite') return 'editor'
  if (!v || v === 'viewer' || v === 'read' || v === 'view' || v === 'readonly') return 'viewer'
  throw new AccessError(400, 'Access must be read, write, or admin')
}

export type CollabResource = {
  type: string
  ownerId: string
  title: string
  canonicalId?: string
  workspaceIds?: string[]
}

export async function loadCollabResource(
  resourceType: string,
  resourceId: string,
): Promise<CollabResource | null> {
  const type = canonicalCollaboratorType(resourceType)
  if (!resourceId) return null
  try {
    switch (type) {
      case 'note': {
        const row = (
          await db
            .select({ ownerId: ideas.userId, title: ideas.title, workspaceId: ideas.workspaceId })
            .from(ideas)
            .where(eq(ideas.id, resourceId))
            .limit(1)
        ).at(0)
        return row
          ? {
              type,
              ownerId: row.ownerId,
              title: row.title,
              workspaceIds: row.workspaceId ? [row.workspaceId] : undefined,
            }
          : null
      }
      case 'goal': {
        const row = (
          await db
            .select({ ownerId: goals.userId, title: goals.title, workspaceId: goals.workspaceId })
            .from(goals)
            .where(eq(goals.id, resourceId))
            .limit(1)
        ).at(0)
        return row
          ? {
              type,
              ownerId: row.ownerId,
              title: row.title,
              workspaceIds: row.workspaceId ? [row.workspaceId] : undefined,
            }
          : null
      }
      case 'event': {
        const row = (
          await db
            .select({ ownerId: events.creatorId, title: events.title, workspaceId: events.workspaceId })
            .from(events)
            .where(eq(events.id, resourceId))
            .limit(1)
        ).at(0)
        return row
          ? {
              type,
              ownerId: row.ownerId,
              title: row.title,
              workspaceIds: row.workspaceId ? [row.workspaceId] : undefined,
            }
          : null
      }
      case 'form': {
        const row = (
          await db
            .select({ ownerId: forms.userId, title: forms.title, workspaceId: forms.workspaceId })
            .from(forms)
            .where(eq(forms.id, resourceId))
            .limit(1)
        ).at(0)
        return row
          ? {
              type,
              ownerId: row.ownerId,
              title: row.title,
              workspaceIds: row.workspaceId ? [row.workspaceId] : undefined,
            }
          : null
      }
      case 'vault': {
        const row = (
          await db
            .select({
              ownerId: vaultItems.userId,
              title: vaultItems.title,
              workspaceId: vaultItems.workspaceId,
              metadata: vaultItems.metadata,
            })
            .from(vaultItems)
            .where(eq(vaultItems.id, resourceId))
            .limit(1)
        ).at(0)
        if (!row) return null
        const context = await resolveObjectWorkspaceContext('vault', {
          id: resourceId,
          workspaceId: row.workspaceId,
          metadata: row.metadata,
        })
        return {
          type,
          ownerId: row.ownerId,
          title: row.title,
          workspaceIds: context.ids.length > 0 ? context.ids : undefined,
        }
      }
      case 'totp': {
        const row = (
          await db
            .select({
              ownerId: totpSecrets.userId,
              title: totpSecrets.account,
              metadata: totpSecrets.metadata,
            })
            .from(totpSecrets)
            .where(eq(totpSecrets.id, resourceId))
            .limit(1)
        ).at(0)
        if (!row) return null
        const context = await resolveObjectWorkspaceContext('totp', {
          id: resourceId,
          workspaceId: null,
          metadata: row.metadata,
        })
        return {
          type,
          ownerId: row.ownerId,
          title: row.title,
          workspaceIds: context.ids.length > 0 ? context.ids : undefined,
        }
      }
      case 'workspace': {
        const row = (
          await db
            .select({
              ownerId: workspaces.ownerId,
              creatorId: workspaces.creatorId,
              title: workspaces.name,
            })
            .from(workspaces)
            .where(eq(workspaces.id, resourceId))
            .limit(1)
        ).at(0)
        return row
          ? {
              type,
              ownerId: row.ownerId ?? row.creatorId,
              title: row.title,
              workspaceIds: [resourceId],
            }
          : null
      }
      case 'flow': {
        const row = (
          await db
            .select({
              id: workflows.id,
              ownerId: workflows.ownerId,
              title: workflows.name,
              workflowId: workflows.workflowId,
              metadata: workflows.metadata,
            })
            .from(workflows)
            .where(or(eq(workflows.workflowId, resourceId), eq(workflows.id, resourceId)))
            .limit(1)
        ).at(0)
        if (!row) return null
        const workspaceIds = new Set<string>()
        try {
          const meta = JSON.parse(row.metadata ?? '{}') as Record<string, unknown>
          const direct = meta.workspaceId ?? meta.projectId
          if (typeof direct === 'string' && direct.trim()) workspaceIds.add(direct.trim())
        } catch {
          /* ignore malformed metadata */
        }
        const links = await db
          .select({ workspaceId: workspaceObjects.workspaceId })
          .from(workspaceObjects)
          .where(
            and(
              inArray(workspaceObjects.entityKind, ['flow', 'flows', 'workflow', 'workflows']),
              inArray(workspaceObjects.entityId, [row.id, row.workflowId].filter(Boolean)),
            ),
          )
          .limit(20)
        for (const link of links) workspaceIds.add(link.workspaceId)
        return {
          type,
          ownerId: row.ownerId ?? '',
          title: row.title,
          canonicalId: row.workflowId,
          workspaceIds: workspaceIds.size > 0 ? Array.from(workspaceIds) : undefined,
        }
      }
      case 'agent_session': {
        const row = (
          await db
            .select({
              ownerId: agenticSessions.userId,
              title: agenticSessions.sessionTitle,
              workspaceId: agenticSessions.workspaceId,
            })
            .from(agenticSessions)
            .where(eq(agenticSessions.id, resourceId))
            .limit(1)
        ).at(0)
        return row
          ? {
              type,
              ownerId: row.ownerId,
              title: row.title ?? '',
              workspaceIds: row.workspaceId ? [row.workspaceId] : undefined,
            }
          : null
      }
      default:
        return null
    }
  } catch {
    return null
  }
}

function collaboratorRowActive(row: typeof collaborators.$inferSelect): boolean {
  if (row.expiresAt && Date.parse(row.expiresAt) <= Date.now()) return false
  const status = String(row.status ?? '').trim().toLowerCase()
  if (status === 'declined' || status === 'revoked' || status === 'removed') return false
  if (status === 'pending' && !row.accepted) return false
  return Boolean(row.accepted) || status === 'accepted' || status === 'active' || status === ''
}

function workspaceRolePermission(role: string, accessScope: string | null | undefined): CollaboratorPermission {
  if (role === 'owner' || role === 'admin' || accessScope === 'admin') return 'admin'
  if (accessScope === 'read') return 'viewer'
  if (accessScope === 'write') return 'editor'
  return 'editor'
}

async function workspaceMembershipPermission(
  userId: string,
  workspaceIds: readonly string[],
): Promise<CollaboratorPermission | null> {
  const ids = Array.from(new Set(workspaceIds))
  await ensureWorkspaceInviteSchema()
  const [rows, owned] = await Promise.all([
    db
      .select({ role: workspaceMembers.role, accessScope: workspaceMembers.accessScope })
      .from(workspaceMembers)
      .where(and(eq(workspaceMembers.userId, userId), inArray(workspaceMembers.workspaceId, ids)))
      .limit(ids.length),
    db
      .select({ id: workspaces.id })
      .from(workspaces)
      .where(
        and(
          inArray(workspaces.id, ids),
          or(eq(workspaces.creatorId, userId), eq(workspaces.ownerId, userId)),
        ),
      )
      .limit(ids.length),
  ])
  let best: CollaboratorPermission | null = owned.length > 0 ? 'admin' : null
  for (const row of rows) {
    const next = workspaceRolePermission(row.role, row.accessScope)
    if (!best || PERMISSION_RANK[next] > PERMISSION_RANK[best]) best = next
  }
  return best
}

export async function userResourcePermission(
  userId: string,
  resource: CollabResource,
  resourceId: string,
): Promise<CollaboratorPermission | null> {
  if (!userId) return null
  if (resource.type === 'workspace') {
    if (resource.ownerId === userId) return 'admin'
    await ensureWorkspaceInviteSchema()
    const member = (
      await db
        .select({ role: workspaceMembers.role, accessScope: workspaceMembers.accessScope })
        .from(workspaceMembers)
        .where(
          and(eq(workspaceMembers.workspaceId, resourceId), eq(workspaceMembers.userId, userId)),
        )
        .limit(1)
    ).at(0)
    if (member) {
      return workspaceRolePermission(member.role, member.accessScope)
    }
  }
  if (resource.type === 'agent_session') {
    // Agent sessions are siloed to their owner account. Workspace membership alone
    // never grants instruction/read access; access requires an explicit session
    // collaborator grant or an owner-registered instructor record.
    if (resource.ownerId === userId) return 'admin'
  } else if (resource.type !== 'workspace') {
    const linked = (resource.workspaceIds ?? []).filter(Boolean)
    if (linked.length > 0) {
      const workspacePermission = await workspaceMembershipPermission(userId, linked)
      if (workspacePermission) return workspacePermission
      return null
    }
    if (resource.ownerId === userId) return 'admin'
    if (resource.ownerId) {
      const personalAccess = await getWorkspaceAccess(userId, resource.ownerId)
      if (personalAccess) {
        return workspaceRolePermission(personalAccess.role, personalAccess.scope)
      }
    }
  }
  const selfRows = await db
    .select()
    .from(collaborators)
    .where(and(eq(collaborators.resourceId, resourceId), eq(collaborators.userId, userId)))
  const selfRow = selfRows.find(
    (row) => canonicalCollaboratorType(row.resourceType) === resource.type,
  )
  if (!selfRow || !collaboratorRowActive(selfRow)) return null
  return normalizeCollaboratorPermission(selfRow.permission)
}

export async function collaboratorAccess(
  userId: string,
  resource: CollabResource,
  resourceId: string,
): Promise<{ canManage: boolean; isMember: boolean; permission: CollaboratorPermission | null }> {
  const permission = await userResourcePermission(userId, resource, resourceId)
  return {
    canManage: permission === 'admin',
    isMember: Boolean(permission),
    permission,
  }
}

const PERMISSION_RANK: Record<CollaboratorPermission, number> = {
  viewer: 1,
  editor: 2,
  admin: 3,
}

export type AccessDecision = {
  permission: CollaboratorPermission | null
  bound: boolean
  allowed: boolean
  canRead: boolean
  canWrite: boolean
  canManage: boolean
  workspaceRestricted?: boolean
  resource: CollabResource | null
}

function makeDecision(
  permission: CollaboratorPermission | null,
  bound: boolean,
  resource: CollabResource | null,
): AccessDecision {
  const rank = permission ? PERMISSION_RANK[permission] : 0
  return {
    permission,
    bound,
    allowed: rank >= 1,
    canRead: rank >= 1,
    canWrite: rank >= 2,
    canManage: rank >= 3,
    resource,
  }
}

export function isBoundCollaboratorToken(actor?: BearerAuth | null): boolean {
  return Boolean(actor && (actor.category === 'collaborator_token' || actor.grant))
}

export async function resolveUserResourceAccess(
  userId: string,
  resourceType: string,
  resourceId: string,
  resource?: CollabResource | null,
): Promise<AccessDecision> {
  const type = canonicalCollaboratorType(resourceType)
  const loaded = resource === undefined ? await loadCollabResource(type, resourceId) : resource
  if (!loaded) return makeDecision(null, false, null)
  const permission = await userResourcePermission(userId, loaded, resourceId)
  return makeDecision(permission, false, loaded)
}

/**
 * Check whether a signed-in human can read or write a resource as its owner,
 * a workspace collaborator, or an object-level collaborator.
 */
export async function userHasResourceAccess(
  userId: string | null | undefined,
  resourceType: string,
  resourceId: string,
  need: 'read' | 'write' = 'read',
): Promise<boolean> {
  if (!userId || !resourceId) return false
  try {
    const decision = await resolveUserResourceAccess(userId, resourceType, resourceId)
    return need === 'write' ? decision.canWrite : decision.canRead
  } catch {
    return false
  }
}

function grantResources(grant: TokenGrantView): TokenGrantResource[] {
  if (grant.resources.length) return grant.resources
  return [{ resourceType: grant.resourceType, resourceId: grant.resourceId }]
}

function grantPrimary(grant: TokenGrantView): TokenGrantResource {
  return grantResources(grant)[0]
}

async function actorAllowsGrant(
  actor: BearerAuth | null | undefined,
  grant: TokenGrantView,
): Promise<boolean> {
  if (!oauthActorWorkspaceRestricted(actor)) return true
  for (const target of grantResources(grant)) {
    const type = canonicalCollaboratorType(target.resourceType)
    const loaded = await loadCollabResource(type, target.resourceId)
    if (!loaded) return false
    if (!oauthGrantAllowsResource(actor?.workspaceGrant, loaded, target.resourceId)) return false
  }
  return true
}

function grantHasResource(grant: TokenGrantView, resourceType: string, resourceId: string): boolean {
  const type = canonicalCollaboratorType(resourceType)
  return grantResources(grant).some(
    (resource) =>
      canonicalCollaboratorType(resource.resourceType) === type && resource.resourceId === resourceId,
  )
}

function restrictDecisionForWorkspaceGrant(
  actor: BearerAuth,
  decision: AccessDecision,
  resourceId: string,
): AccessDecision {
  if (!oauthActorWorkspaceRestricted(actor) || !decision.resource) return decision
  if (oauthGrantAllowsResource(actor.workspaceGrant, decision.resource, resourceId)) return decision
  return {
    ...decision,
    allowed: false,
    canRead: false,
    canWrite: false,
    canManage: false,
    workspaceRestricted: true,
  }
}

export async function resolveResourceAccess(
  actor: BearerAuth | null | undefined,
  resourceType: string,
  resourceId: string,
  resource?: CollabResource | null,
): Promise<AccessDecision> {
  if (!actor) return makeDecision(null, false, null)
  const type = canonicalCollaboratorType(resourceType)
  if (isBoundCollaboratorToken(actor)) {
    const grant = actor.grant
    if (!grant || !isGrantActive(grant)) return makeDecision(null, true, null)
    const matches =
      type === 'flow'
        ? await flowMatchesGrant(grant, resourceId)
        : grantHasResource(grant, type, resourceId)
    if (!matches) return makeDecision(null, true, null)
    const loaded = resource === undefined ? await loadCollabResource(type, resourceId) : resource
    let effective = grant.permission
    if (loaded) {
      if (type === 'workspace') {
        const access = await getWorkspaceAccess(actor.userId, resourceId)
        if (!access) return makeDecision(null, true, loaded)
        const current = workspaceRolePermission(access.role, access.scope)
        if (PERMISSION_RANK[current] < PERMISSION_RANK[effective]) effective = current
      } else if (type !== 'agent_session') {
        const linked = (loaded.workspaceIds ?? []).filter(Boolean)
        if (linked.length > 0) {
          const membership = await workspaceMembershipPermission(actor.userId, linked)
          if (!membership) return makeDecision(null, true, loaded)
          if (PERMISSION_RANK[membership] < PERMISSION_RANK[effective]) effective = membership
        }
      }
    }
    return restrictDecisionForWorkspaceGrant(
      actor,
      makeDecision(effective, true, loaded ?? null),
      resourceId,
    )
  }
  const decision = await resolveUserResourceAccess(actor.userId, type, resourceId, resource)
  return restrictDecisionForWorkspaceGrant(actor, decision, resourceId)
}

export async function assertResourceAccess(
  actor: BearerAuth | null | undefined,
  resourceType: string,
  resourceId: string,
  need: 'read' | 'write' | 'manage',
  resource?: CollabResource | null,
): Promise<AccessDecision> {
  const decision = await resolveResourceAccess(actor, resourceType, resourceId, resource)
  const ok =
    need === 'read'
      ? decision.canRead
      : need === 'write'
        ? decision.canWrite
        : decision.canManage
  if (!ok) {
    if (decision.workspaceRestricted) {
      throw new AccessError(
        403,
        'This OAuth client is not allowed to access that workspace',
        'workspace_not_allowed',
      )
    }
    if (decision.bound) {
      throw new AccessError(
        403,
        decision.permission
          ? 'This scoped key does not have write access to this object'
          : 'This scoped key can only access its assigned objects',
        'forbidden',
      )
    }
    throw new AccessError(404, 'Object not found', 'not_found')
  }
  return decision
}

const RESOURCE_SCOPE: Record<string, string> = {
  note: 'notes',
  goal: 'goals',
  event: 'events',
  form: 'forms',
  vault: 'vault',
  totp: 'vault',
  workspace: 'workspaces',
  flow: 'flows',
  agent_session: 'agents',
}

function scopesForGrant(resourceType: string, permission: ResourcePermission): PatScope[] {
  const resource = RESOURCE_SCOPE[canonicalCollaboratorType(resourceType)]
  const scopes: string[] = [`${resource}:read`]
  if (permission !== 'viewer') scopes.push(`${resource}:write`)
  return scopes as PatScope[]
}

function scopesForGrants(
  resources: readonly TokenGrantResource[],
  permission: ResourcePermission,
): PatScope[] {
  const scopes = new Set<PatScope>()
  for (const resource of resources) {
    for (const scope of scopesForGrant(resource.resourceType, permission)) scopes.add(scope)
  }
  return [...scopes]
}

const GRANT_RESOURCE_TYPES = Object.keys(RESOURCE_SCOPE)

type CollaboratorAuditOptions = { source?: string; actor?: BearerAuth | null }

async function auditCollaboratorAction(
  userId: string,
  action: string,
  resourceType: string,
  resourceId: string,
  metadata: Record<string, unknown>,
  opts?: CollaboratorAuditOptions,
): Promise<void> {
  await recordAuditEvent({
    accountUserId: userId,
    actorUserId: userId,
    actorEmail: null,
    actorType: 'user',
    actorId: null,
    onBehalfOfUserId: userId,
    workspaceId: null,
    action,
    resourceType,
    resourceId,
    status: 'success',
    source: opts?.source ?? 'web',
    metadata,
  })
}

type RequestedScope = { resourceType: string; resourceId: string }

function requestedScopesFromBody(body: Record<string, unknown>): RequestedScope[] {
  const raw: unknown[] = []
  if (Array.isArray(body.resources)) raw.push(...body.resources)
  else if (Array.isArray(body.targets)) raw.push(...body.targets)
  if (raw.length === 0 && body.resourceId != null) {
    raw.push({ resourceType: body.resourceType, resourceId: body.resourceId })
  }
  if (raw.length > 50) {
    throw new AccessError(400, 'A scoped key can include up to 50 objects')
  }
  const scopes: RequestedScope[] = []
  for (const item of raw) {
    let resourceType = ''
    let resourceId = ''
    if (typeof item === 'string') {
      resourceId = item.trim()
    } else if (item && typeof item === 'object') {
      const record = item as Record<string, unknown>
      resourceType = canonicalCollaboratorType(String(record.resourceType ?? record.type ?? ''))
      resourceId = String(record.resourceId ?? record.id ?? '').trim().slice(0, 200)
    }
    if (!resourceId) continue
    if (resourceType && !RESOURCE_SCOPE[resourceType]) {
      throw new AccessError(400, `Unsupported object type for a scoped key: ${resourceType}`)
    }
    if (
      scopes.some(
        (existing) =>
          existing.resourceType === resourceType && existing.resourceId === resourceId,
      )
    ) {
      continue
    }
    scopes.push({ resourceType, resourceId })
  }
  if (scopes.length === 0) {
    throw new AccessError(400, 'Provide resources (at least one object) for this scoped key')
  }
  return scopes
}

export async function apiCreateCollaboratorToken(
  userId: string,
  body: Record<string, unknown>,
  opts: CollaboratorAuditOptions = {},
): Promise<CreatedToken> {
  const requests = requestedScopesFromBody(body)
  assertProFeature(await resolveUserPlanContext(userId), 'Scoped keys')

  const selectedTargets: Array<{ resourceType: string; resourceId: string; title: string }> = []
  for (const request of requests) {
    const typesToScan = request.resourceType ? [request.resourceType] : GRANT_RESOURCE_TYPES
    const loaded = await Promise.all(
      typesToScan.map(async (type) => ({
        type,
        resource: await loadCollabResource(type, request.resourceId),
      })),
    )
    const matches = loaded.filter(
      (entry): entry is { type: string; resource: CollabResource } => entry.resource !== null,
    )
    if (matches.length === 0) throw new AccessError(404, `Object not found: ${request.resourceId}`)

    let selected: { type: string; resource: CollabResource } | null = null
    for (const match of matches) {
      if (
        oauthActorWorkspaceRestricted(opts.actor) &&
        !oauthGrantAllowsResource(opts.actor?.workspaceGrant, match.resource, request.resourceId)
      ) {
        continue
      }
      const access = await resolveUserResourceAccess(
        userId,
        match.type,
        request.resourceId,
        match.resource,
      )
      if (access.canManage) {
        selected = match
        break
      }
    }
    if (!selected) {
      throw new AccessError(
        403,
        'Only the owner or an admin collaborator can create scoped keys for these objects',
      )
    }
    const canonicalId = selected.resource.canonicalId ?? request.resourceId
    if (
      selectedTargets.some(
        (existing) =>
          existing.resourceType === selected.type && existing.resourceId === canonicalId,
      )
    ) {
      continue
    }
    selectedTargets.push({
      resourceType: selected.type,
      resourceId: canonicalId,
      title: selected.resource.title || canonicalId,
    })
  }
  const primary = selectedTargets[0]
  const permission = normalizeTokenPermission(body.permission)
  const name =
    String(body.name ?? '').trim().slice(0, 160) ||
    (selectedTargets.length === 1
      ? `Scoped key for ${primary.title}`.slice(0, 160)
      : `Scoped key for ${primary.title} + ${selectedTargets.length - 1} more`.slice(0, 160))
  const resources = selectedTargets.map(({ resourceType, resourceId }) => ({
    resourceType,
    resourceId,
  }))
  const scopes = scopesForGrants(resources, permission)
  const created = await mintScopedTokenForUser(
    userId,
    {
      name,
      keyCategory: 'collaborator_token',
      scopes,
      expiresInDays: body.expiresInDays,
      expiresAt: body.expiresAt,
    },
    {
      resourceType: primary.resourceType,
      resourceId: primary.resourceId,
      permission,
      resources,
    },
  )
  await auditCollaboratorAction(
    userId,
    'collaborator.key.create',
    primary.resourceType,
    primary.resourceId,
    {
      tokenId: created.view.id,
      name,
      permission,
      expiresAt: created.view.expiresAt,
      objectCount: resources.length,
      resources,
    },
    opts,
  )
  return created
}

export type CollaboratorObjectOption = {
  resourceType: string
  resourceId: string
  title: string
  subtitle: string
}

export async function apiListCollaboratorObjects(
  userId: string,
): Promise<CollaboratorObjectOption[]> {
  const safe = async <T>(run: () => Promise<T[]>): Promise<T[]> => run().catch(() => [])
  const [ideaRows, goalRows, eventRows, formRows, flowRows, vaultRows, totpRows, workspaceRows, sessionRows] =
    await Promise.all([
      safe(() =>
        db
          .select({ id: ideas.id, title: ideas.title, updatedAt: ideas.updatedAt })
          .from(ideas)
          .where(and(eq(ideas.userId, userId), eq(ideas.isTrashed, false)))
          .limit(60),
      ),
      safe(() =>
        db
          .select({ id: goals.id, title: goals.title, status: goals.status })
          .from(goals)
          .where(and(eq(goals.userId, userId), eq(goals.isTrashed, false)))
          .limit(60),
      ),
      safe(() =>
        db
          .select({ id: events.id, title: events.title, startTime: events.startTime })
          .from(events)
          .where(eq(events.creatorId, userId))
          .limit(60),
      ),
      safe(() =>
        db
          .select({ id: forms.id, title: forms.title, status: forms.status })
          .from(forms)
          .where(eq(forms.userId, userId))
          .limit(60),
      ),
      safe(() =>
        db
          .select({ id: workflows.workflowId, title: workflows.name })
          .from(workflows)
          .where(eq(workflows.ownerId, userId))
          .limit(60),
      ),
      safe(() =>
        db
          .select({ id: vaultItems.id, title: vaultItems.title, type: vaultItems.type })
          .from(vaultItems)
          .where(eq(vaultItems.userId, userId))
          .limit(60),
      ),
      safe(() =>
        db
          .select({ id: totpSecrets.id, title: totpSecrets.account })
          .from(totpSecrets)
          .where(eq(totpSecrets.userId, userId))
          .limit(60),
      ),
      safe(() =>
        db
          .select({ id: workspaces.id, title: workspaces.name })
          .from(workspaces)
          .where(or(eq(workspaces.ownerId, userId), eq(workspaces.creatorId, userId)))
          .limit(60),
      ),
      safe(() =>
        db
          .select({
            id: agenticSessions.id,
            title: agenticSessions.sessionTitle,
            harness: agenticSessions.harness,
          })
          .from(agenticSessions)
          .where(eq(agenticSessions.userId, userId))
          .limit(60),
      ),
    ])

  const options: CollaboratorObjectOption[] = []
  for (const row of ideaRows) {
    options.push({ resourceType: 'note', resourceId: row.id, title: row.title || 'Untitled idea', subtitle: 'Idea / note' })
  }
  for (const row of goalRows) {
    options.push({ resourceType: 'goal', resourceId: row.id, title: row.title || 'Untitled goal', subtitle: `Goal · ${row.status || 'todo'}` })
  }
  for (const row of eventRows) {
    options.push({ resourceType: 'event', resourceId: row.id, title: row.title || 'Untitled event', subtitle: `Event · ${row.startTime || ''}` })
  }
  for (const row of formRows) {
    options.push({ resourceType: 'form', resourceId: row.id, title: row.title || 'Untitled form', subtitle: `Form · ${row.status || 'draft'}` })
  }
  for (const row of flowRows) {
    options.push({ resourceType: 'flow', resourceId: row.id, title: row.title || 'Untitled flow', subtitle: 'Flow' })
  }
  for (const row of vaultRows) {
    options.push({ resourceType: 'vault', resourceId: row.id, title: row.title || 'Untitled vault item', subtitle: `Vault · ${row.type || 'item'}` })
  }
  for (const row of totpRows) {
    options.push({ resourceType: 'totp', resourceId: row.id, title: row.title || 'Authenticator code', subtitle: 'Auth code' })
  }
  for (const row of workspaceRows) {
    options.push({ resourceType: 'workspace', resourceId: row.id, title: row.title || 'Untitled workspace', subtitle: 'Workspace' })
  }
  for (const row of sessionRows) {
    options.push({
      resourceType: 'agent_session',
      resourceId: row.id,
      title: row.title || 'Untitled session',
      subtitle: `Agent session · ${row.harness || 'kylrix'}`,
    })
  }
  return options
}

async function grantIncludesFilter(
  grant: TokenGrantView,
  resourceType: string | null,
  resourceId: string | null,
): Promise<boolean> {
  for (const resource of grantResources(grant)) {
    const type = canonicalCollaboratorType(resource.resourceType)
    if (resourceType && type !== resourceType) continue
    if (resourceId) {
      if (type === 'flow') {
        if (await flowMatchesGrant(grant, resourceId)) return true
        continue
      }
      if (resource.resourceId !== resourceId) continue
    }
    return true
  }
  return false
}

export async function apiListCollaboratorTokens(
  userId: string,
  opts: { resourceType?: string | null; resourceId?: string | null; actor?: BearerAuth | null } = {},
) {
  const resourceType = opts.resourceType ? canonicalCollaboratorType(opts.resourceType) : null
  const resourceId = opts.resourceId?.trim() || null
  const all = await listTokensForUser(userId)
  const tokens: TokenView[] = []
  for (const token of all) {
    if (token.category !== 'collaborator_token' || !token.grant) continue
    if (!(await grantIncludesFilter(token.grant, resourceType, resourceId))) continue
    if (!(await actorAllowsGrant(opts.actor, token.grant))) continue
    tokens.push(token)
  }
  return { tokens, items: tokens, count: tokens.length }
}

export async function apiGetCollaboratorToken(
  userId: string,
  tokenId: string,
  opts: CollaboratorAuditOptions = {},
): Promise<TokenView> {
  const token = await getOwnedToken(userId, tokenId)
  if (!token || token.category !== 'collaborator_token' || !token.grant) {
    throw new AccessError(404, 'Scoped key not found')
  }
  if (!(await actorAllowsGrant(opts.actor, token.grant))) {
    throw new AccessError(403, 'This OAuth client is not allowed to access that workspace', 'workspace_not_allowed')
  }
  return token
}

export async function apiRevokeCollaboratorToken(
  userId: string,
  tokenId: string,
  opts: CollaboratorAuditOptions = {},
) {
  const token = await getOwnedToken(userId, tokenId)
  if (!token || token.category !== 'collaborator_token' || !token.grant) {
    throw new AccessError(404, 'Scoped key not found')
  }
  if (!(await actorAllowsGrant(opts.actor, token.grant))) {
    throw new AccessError(403, 'This OAuth client is not allowed to access that workspace', 'workspace_not_allowed')
  }
  const primary = grantPrimary(token.grant)
  const result = await revokeTokenForUser(userId, tokenId)
  await auditCollaboratorAction(
    userId,
    'collaborator.key.revoke',
    canonicalCollaboratorType(primary.resourceType),
    primary.resourceId,
    {
      tokenId,
      name: token.name,
      permission: token.grant.permission,
      objectCount: grantResources(token.grant).length,
      resources: grantResources(token.grant),
    },
    opts,
  )
  return result
}

export async function apiUpdateCollaboratorToken(
  userId: string,
  tokenId: string,
  body: Record<string, unknown>,
  opts: CollaboratorAuditOptions = {},
): Promise<TokenView> {
  const token = await getOwnedToken(userId, tokenId)
  if (!token || token.category !== 'collaborator_token' || !token.grant) {
    throw new AccessError(404, 'Scoped key not found')
  }
  if (!(await actorAllowsGrant(opts.actor, token.grant))) {
    throw new AccessError(403, 'This OAuth client is not allowed to access that workspace', 'workspace_not_allowed')
  }
  if (token.status === 'revoked') {
    throw new AccessError(400, 'This scoped key is revoked')
  }
  if (!isGrantActive(token.grant)) {
    throw new AccessError(400, 'This scoped key is no longer active')
  }
  // A key can never be raised above its creator's own current permission on
  // every object it covers. This stops an admin collaborator from keeping an
  // elevated key after being downgraded.
  let ceiling: CollaboratorPermission | null = null
  for (const target of grantResources(token.grant)) {
    const type = canonicalCollaboratorType(target.resourceType)
    const loaded = await loadCollabResource(type, target.resourceId)
    if (!loaded) throw new AccessError(404, 'One of this key\'s objects is no longer available')
    const current = await userResourcePermission(userId, loaded, target.resourceId)
    if (!current) {
      throw new AccessError(403, 'You no longer have access to every object this key covers')
    }
    if (!ceiling || PERMISSION_RANK[current] < PERMISSION_RANK[ceiling]) ceiling = current
  }
  const requested = normalizeTokenPermission(
    body.permission ?? body.access ?? body.role,
  )
  const permission: TokenGrantPermission =
    ceiling && PERMISSION_RANK[requested] > PERMISSION_RANK[ceiling] ? ceiling : requested
  const scopes = scopesForGrants(grantResources(token.grant), permission)
  const updated = await updateCollaboratorGrantForUser(userId, tokenId, permission, scopes)
  const primary = grantPrimary(token.grant)
  await auditCollaboratorAction(
    userId,
    'collaborator.key.update',
    canonicalCollaboratorType(primary.resourceType),
    primary.resourceId,
    {
      tokenId,
      name: updated.name,
      previousPermission: token.grant.permission,
      permission,
    },
    opts,
  )
  return updated
}

type RouteTarget = { resourceType: string; resourceId: string; operation: 'read' | 'write' }

const DIRECT_TYPES: Record<string, string> = {
  ideas: 'note',
  notes: 'note',
  goals: 'goal',
  events: 'event',
  forms: 'form',
  totp: 'totp',
}

function mapRequestTarget(
  method: string,
  segments: string[],
): RouteTarget | null {
  const [resource, id, sub, leaf] = segments
  const isRead = method === 'GET'
  if (!resource || !id) return null
  if (DIRECT_TYPES[resource]) {
    if (sub) {
      if (resource === 'forms' && sub === 'responses' && !leaf && method === 'GET') {
        return { resourceType: 'form', resourceId: id, operation: 'read' }
      }
      return null
    }
    if (!['GET', 'PATCH', 'DELETE'].includes(method)) return null
    return { resourceType: DIRECT_TYPES[resource], resourceId: id, operation: isRead ? 'read' : 'write' }
  }
  if (resource === 'vault') {
    if (sub === 'prune' && !leaf && method === 'POST') {
      return { resourceType: 'vault', resourceId: id, operation: 'write' }
    }
    if (sub || ['unlock', 'mek', 'keychain', 'public'].includes(id)) return null
    if (!['GET', 'PATCH', 'PUT', 'DELETE'].includes(method)) return null
    return { resourceType: 'vault', resourceId: id, operation: isRead ? 'read' : 'write' }
  }
  if (resource === 'flows') {
    if (sub) return null
    if (!['GET', 'PATCH', 'DELETE'].includes(method)) return null
    return { resourceType: 'flow', resourceId: id, operation: isRead ? 'read' : 'write' }
  }
  if (resource === 'workspaces' || resource === 'projects') {
    if (sub) return null
    if (!['GET', 'PATCH'].includes(method)) return null
    return { resourceType: 'workspace', resourceId: id, operation: isRead ? 'read' : 'write' }
  }
  if (resource === 'agents') {
    if (id !== 'sessions' || !sub) return null
    if (!leaf) {
      if (!['GET', 'PATCH', 'DELETE'].includes(method)) return null
      return {
        resourceType: 'agent_session',
        resourceId: sub,
        operation: isRead ? 'read' : 'write',
      }
    }
    if (leaf === 'messages') {
      if (method === 'GET') {
        return { resourceType: 'agent_session', resourceId: sub, operation: 'read' }
      }
      if (method === 'POST') {
        return { resourceType: 'agent_session', resourceId: sub, operation: 'write' }
      }
    }
    return null
  }
  return null
}

async function flowMatchesGrant(grant: TokenGrantView, requestedId: string): Promise<boolean> {
  const flowTargets = grantResources(grant).filter(
    (resource) => canonicalCollaboratorType(resource.resourceType) === 'flow',
  )
  if (flowTargets.length === 0) return false
  if (flowTargets.some((target) => target.resourceId === requestedId)) return true
  try {
    const row = (
      await db
        .select({ id: workflows.id, workflowId: workflows.workflowId })
        .from(workflows)
        .where(or(eq(workflows.id, requestedId), eq(workflows.workflowId, requestedId)))
        .limit(1)
    ).at(0)
    if (!row) return false
    return flowTargets.some(
      (target) =>
        target.resourceId === row.id ||
        target.resourceId === row.workflowId ||
        target.resourceId === requestedId,
    )
  } catch {
    return false
  }
}

export async function assertBoundTokenRequest(
  actor: BearerAuth,
  method: string,
  segments: string[],
): Promise<void> {
  if (!isBoundCollaboratorToken(actor)) return
  const grant = actor.grant
  if (!grant || !isGrantActive(grant)) {
    throw new AccessError(403, 'This scoped key no longer has an active object scope')
  }
  if (segments[0] === 'token') {
    if (!segments[1] && (method === 'GET' || method === 'DELETE')) return
    throw new AccessError(403, 'Scoped keys cannot manage token settings')
  }
  const target = mapRequestTarget(method, segments)
  if (!target) {
    throw new AccessError(403, 'This scoped key can only access its assigned objects')
  }
  if (target.resourceType === 'flow') {
    if (!(await flowMatchesGrant(grant, target.resourceId))) {
      throw new AccessError(403, 'This scoped key can only access its assigned objects')
    }
  } else if (!grantHasResource(grant, target.resourceType, target.resourceId)) {
    throw new AccessError(403, 'This scoped key can only access its assigned objects')
  }
  if (target.operation === 'write' && grant.permission === 'viewer') {
    throw new AccessError(403, 'This scoped key has read-only access')
  }
}

type McpToolTarget = { resourceType: string; idArg: string; operation: 'read' | 'write' }

const MCP_TOOL_TARGETS: Record<string, McpToolTarget> = {
  get_idea: { resourceType: 'note', idArg: 'id', operation: 'read' },
  update_idea: { resourceType: 'note', idArg: 'id', operation: 'write' },
  delete_idea: { resourceType: 'note', idArg: 'id', operation: 'write' },
  get_goal: { resourceType: 'goal', idArg: 'id', operation: 'read' },
  update_goal: { resourceType: 'goal', idArg: 'id', operation: 'write' },
  delete_goal: { resourceType: 'goal', idArg: 'id', operation: 'write' },
  get_event: { resourceType: 'event', idArg: 'id', operation: 'read' },
  update_event: { resourceType: 'event', idArg: 'id', operation: 'write' },
  delete_event: { resourceType: 'event', idArg: 'id', operation: 'write' },
  get_form: { resourceType: 'form', idArg: 'id', operation: 'read' },
  update_form: { resourceType: 'form', idArg: 'id', operation: 'write' },
  list_form_responses: { resourceType: 'form', idArg: 'formId', operation: 'read' },
  get_flow: { resourceType: 'flow', idArg: 'id', operation: 'read' },
  update_flow: { resourceType: 'flow', idArg: 'id', operation: 'write' },
  delete_flow: { resourceType: 'flow', idArg: 'id', operation: 'write' },
  get_agent_session: { resourceType: 'agent_session', idArg: 'sessionId', operation: 'read' },
  update_agent_session: { resourceType: 'agent_session', idArg: 'id', operation: 'write' },
  delete_agent_session: { resourceType: 'agent_session', idArg: 'id', operation: 'write' },
  list_agent_session_messages: {
    resourceType: 'agent_session',
    idArg: 'sessionId',
    operation: 'read',
  },
  post_agent_session_message: {
    resourceType: 'agent_session',
    idArg: 'sessionId',
    operation: 'write',
  },
  get_vault_item: { resourceType: 'vault', idArg: 'id', operation: 'read' },
  update_vault_item: { resourceType: 'vault', idArg: 'id', operation: 'write' },
  prune_vault_env: { resourceType: 'vault', idArg: 'id', operation: 'write' },
  delete_vault_item: { resourceType: 'vault', idArg: 'id', operation: 'write' },
  get_workspace: { resourceType: 'workspace', idArg: 'id', operation: 'read' },
  update_workspace: { resourceType: 'workspace', idArg: 'id', operation: 'write' },
}

export async function assertBoundMcpTool(
  actor: BearerAuth,
  toolName: string,
  args: Record<string, unknown>,
): Promise<void> {
  if (!isBoundCollaboratorToken(actor)) return
  const grant = actor.grant
  if (!grant || !isGrantActive(grant)) {
    throw new AccessError(403, 'This scoped key no longer has an active object scope')
  }
  // API guide is static onboarding content, safe for any active scoped key.
  if (toolName === 'get_agent_guide') return
  if (!Object.hasOwn(MCP_TOOL_TARGETS, toolName)) {
    throw new AccessError(403, 'This scoped key can only access its assigned objects')
  }
  const target = MCP_TOOL_TARGETS[toolName]
  const resourceId = String(args[target.idArg] ?? '').trim()
  if (target.resourceType === 'flow') {
    if (!(await flowMatchesGrant(grant, resourceId))) {
      throw new AccessError(403, 'This scoped key can only access its assigned objects')
    }
  } else if (!grantHasResource(grant, target.resourceType, resourceId)) {
    throw new AccessError(403, 'This scoped key can only access its assigned objects')
  }
  if (target.operation === 'write' && grant.permission === 'viewer') {
    throw new AccessError(403, 'This scoped key has read-only access')
  }
}

async function currentUserId(): Promise<string | null> {
  const session = await auth.api.getSession({ headers: getRequestHeaders() })
  return session?.user.id ?? null
}

export const __serverFn_listCollaboratorObjects_handler = async (): Promise<CollaboratorObjectOption[]> => {
    const userId = await currentUserId()
    if (!userId) return []
    return apiListCollaboratorObjects(userId)
  }
export const listCollaboratorObjects = createServerFn({ method: 'GET' }).handler(__serverFn_listCollaboratorObjects_handler)

export const __serverFn_listCollaboratorTokens_handler = async (): Promise<TokenView[]> => {
    const userId = await currentUserId()
    if (!userId) return []
    return (await apiListCollaboratorTokens(userId)).tokens
  }
export const listCollaboratorTokens = createServerFn({ method: 'GET' }).handler(__serverFn_listCollaboratorTokens_handler)

export const __serverFn_createCollaboratorToken_validator = (input: {
      name?: string
      resourceType?: string
      resourceId?: string
      resources?: Array<{ resourceType?: string; resourceId?: string }>
      permission?: string
      expiresInDays?: number
    }) => ({
      name: String(input.name ?? '').trim().slice(0, 160),
      resourceType: String(input.resourceType ?? ''),
      resourceId: String(input.resourceId ?? '').trim().slice(0, 200),
      resources: Array.isArray(input.resources)
        ? input.resources
            .map((item) => ({
              resourceType: String(item.resourceType ?? ''),
              resourceId: String(item.resourceId ?? '').trim().slice(0, 200),
            }))
            .filter((item) => item.resourceId)
            .slice(0, 50)
        : [],
      permission: String(input.permission ?? 'viewer'),
      expiresInDays: Number(input.expiresInDays) || 0,
    })
export const __serverFn_createCollaboratorToken_handler = async ({ data }: { data: ReturnType<typeof __serverFn_createCollaboratorToken_validator> }): Promise<CreatedToken> => {
    const userId = await currentUserId()
    if (!userId) throw new AccessError(401, 'Sign in to create a scoped key')
    return apiCreateCollaboratorToken(userId, data)
  }
export const createCollaboratorToken = createServerFn({ method: 'POST' }).validator(__serverFn_createCollaboratorToken_validator).handler(__serverFn_createCollaboratorToken_handler)

export const __serverFn_revokeCollaboratorToken_validator = (input: { id: string }) => ({ id: String(input.id) })
export const __serverFn_revokeCollaboratorToken_handler = async ({ data }: { data: ReturnType<typeof __serverFn_revokeCollaboratorToken_validator> }) => {
    const userId = await currentUserId()
    if (!userId) throw new AccessError(401, 'Sign in to revoke scoped keys')
    return apiRevokeCollaboratorToken(userId, data.id, { source: 'web' })
  }
export const revokeCollaboratorToken = createServerFn({ method: 'POST' }).validator(__serverFn_revokeCollaboratorToken_validator).handler(__serverFn_revokeCollaboratorToken_handler)

export const __serverFn_updateCollaboratorToken_validator = (input: { id: string; permission: string }) => ({
    id: String(input.id),
    permission: String(input.permission),
  })
export const __serverFn_updateCollaboratorToken_handler = async ({ data }: { data: ReturnType<typeof __serverFn_updateCollaboratorToken_validator> }): Promise<TokenView> => {
    const userId = await currentUserId()
    if (!userId) throw new AccessError(401, 'Sign in to update scoped keys')
    return apiUpdateCollaboratorToken(
      userId,
      data.id,
      { permission: data.permission },
      { source: 'web' },
    )
  }
export const updateCollaboratorToken = createServerFn({ method: 'POST' }).validator(__serverFn_updateCollaboratorToken_validator).handler(__serverFn_updateCollaboratorToken_handler)

export const __serverFn_listCollaboratorTokensForObject_validator = (input: { resourceType: string; resourceId: string }) => ({
    resourceType: String(input.resourceType),
    resourceId: String(input.resourceId).trim().slice(0, 200),
  })
export const __serverFn_listCollaboratorTokensForObject_handler = async ({ data }: { data: ReturnType<typeof __serverFn_listCollaboratorTokensForObject_validator> }): Promise<TokenView[]> => {
    const userId = await currentUserId()
    if (!userId) return []
    return (await apiListCollaboratorTokens(userId, data)).tokens
  }
export const listCollaboratorTokensForObject = createServerFn({ method: 'GET' }).validator(__serverFn_listCollaboratorTokensForObject_validator).handler(__serverFn_listCollaboratorTokensForObject_handler)

export const __serverFn_recordVaultPruneAudit_validator = (input: {
      id: string
      name?: string
      keptCount: number
      removedCount: number
      removed?: string[]
      dryRun?: boolean
    }) => ({
      id: String(input.id).trim().slice(0, 200),
      name: String(input.name ?? '').trim().slice(0, 160),
      keptCount: Math.max(0, Number(input.keptCount) || 0),
      removedCount: Math.max(0, Number(input.removedCount) || 0),
      removed: Array.isArray(input.removed)
        ? input.removed.map((key) => String(key).slice(0, 160)).slice(0, 200)
        : [],
      dryRun: input.dryRun === true,
    })
export const __serverFn_recordVaultPruneAudit_handler = async ({ data }: { data: ReturnType<typeof __serverFn_recordVaultPruneAudit_validator> }) => {
    const userId = await currentUserId()
    if (!userId || !data.id) return { ok: false }
    await auditCollaboratorAction(
      userId,
      'vault.prune',
      'vault',
      data.id,
      {
        name: data.name,
        keptCount: data.keptCount,
        removedCount: data.removedCount,
        removed: data.removed,
        dryRun: data.dryRun,
      },
      { source: 'web' },
    )
    return { ok: true }
  }
export const recordVaultPruneAudit = createServerFn({ method: 'POST' }).validator(__serverFn_recordVaultPruneAudit_validator).handler(__serverFn_recordVaultPruneAudit_handler)
