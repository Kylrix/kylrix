import { createServerFn } from '@tanstack/react-start'
import { getRequestHeaders } from '@tanstack/react-start/server'
import { and, eq, or } from 'drizzle-orm'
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
  workspaces,
} from './db/schema'
import {
  getOwnedToken,
  isGrantActive,
  listTokensForUser,
  mintScopedTokenForUser,
  revokeTokenForUser,
  updateCollaboratorGrantForUser,
} from './pats'
import type { BearerAuth, CreatedToken, PatScope, TokenGrantPermission, TokenView } from './pats'
import { recordAuditEvent } from './audit'
import { assertProFeature, resolveUserPlanContext } from './billing/entitlements'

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
            .select({ ownerId: ideas.userId, title: ideas.title })
            .from(ideas)
            .where(eq(ideas.id, resourceId))
            .limit(1)
        ).at(0)
        return row ? { type, ownerId: row.ownerId, title: row.title } : null
      }
      case 'goal': {
        const row = (
          await db
            .select({ ownerId: goals.userId, title: goals.title })
            .from(goals)
            .where(eq(goals.id, resourceId))
            .limit(1)
        ).at(0)
        return row ? { type, ownerId: row.ownerId, title: row.title } : null
      }
      case 'event': {
        const row = (
          await db
            .select({ ownerId: events.creatorId, title: events.title })
            .from(events)
            .where(eq(events.id, resourceId))
            .limit(1)
        ).at(0)
        return row ? { type, ownerId: row.ownerId, title: row.title } : null
      }
      case 'form': {
        const row = (
          await db
            .select({ ownerId: forms.userId, title: forms.title })
            .from(forms)
            .where(eq(forms.id, resourceId))
            .limit(1)
        ).at(0)
        return row ? { type, ownerId: row.ownerId, title: row.title } : null
      }
      case 'vault': {
        const row = (
          await db
            .select({ ownerId: vaultItems.userId, title: vaultItems.title })
            .from(vaultItems)
            .where(eq(vaultItems.id, resourceId))
            .limit(1)
        ).at(0)
        return row ? { type, ownerId: row.ownerId, title: row.title } : null
      }
      case 'totp': {
        const row = (
          await db
            .select({ ownerId: totpSecrets.userId, title: totpSecrets.account })
            .from(totpSecrets)
            .where(eq(totpSecrets.id, resourceId))
            .limit(1)
        ).at(0)
        return row ? { type, ownerId: row.ownerId, title: row.title } : null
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
          ? { type, ownerId: row.ownerId ?? row.creatorId, title: row.title }
          : null
      }
      case 'flow': {
        const row = (
          await db
            .select({
              ownerId: workflows.ownerId,
              title: workflows.name,
              workflowId: workflows.workflowId,
            })
            .from(workflows)
            .where(or(eq(workflows.workflowId, resourceId), eq(workflows.id, resourceId)))
            .limit(1)
        ).at(0)
        return row
          ? {
              type,
              ownerId: row.ownerId ?? '',
              title: row.title,
              canonicalId: row.workflowId,
            }
          : null
      }
      case 'agent_session': {
        const row = (
          await db
            .select({ ownerId: agenticSessions.userId, title: agenticSessions.sessionTitle })
            .from(agenticSessions)
            .where(eq(agenticSessions.id, resourceId))
            .limit(1)
        ).at(0)
        return row ? { type, ownerId: row.ownerId, title: row.title ?? '' } : null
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

export async function userResourcePermission(
  userId: string,
  resource: CollabResource,
  resourceId: string,
): Promise<CollaboratorPermission | null> {
  if (!userId) return null
  if (resource.ownerId === userId) return 'admin'
  if (resource.type === 'workspace') {
    const member = (
      await db
        .select({ role: workspaceMembers.role })
        .from(workspaceMembers)
        .where(
          and(eq(workspaceMembers.workspaceId, resourceId), eq(workspaceMembers.userId, userId)),
        )
        .limit(1)
    ).at(0)
    if (member) {
      return member.role === 'owner' || member.role === 'admin' ? 'admin' : 'editor'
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
    if (!isGrantActive(grant)) return makeDecision(null, true, null)
    if (
      canonicalCollaboratorType(grant!.resourceType) !== type ||
      grant!.resourceId !== resourceId
    ) {
      return makeDecision(null, true, null)
    }
    return makeDecision(grant!.permission, true, resource ?? null)
  }
  if (actor.category === 'collaborator_token') return makeDecision(null, true, null)
  return resolveUserResourceAccess(actor.userId, type, resourceId, resource)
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
    if (decision.bound) {
      throw new AccessError(
        403,
        decision.permission
          ? 'This collaborator token does not have write access to its object'
          : 'This collaborator token can only access its assigned object',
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
  if (!resource) return []
  const scopes: string[] = [`${resource}:read`]
  if (permission !== 'viewer') scopes.push(`${resource}:write`)
  return scopes as PatScope[]
}

const GRANT_RESOURCE_TYPES = Object.keys(RESOURCE_SCOPE)

type CollaboratorAuditOptions = { source?: string }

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

export async function apiCreateCollaboratorToken(
  userId: string,
  body: Record<string, unknown>,
  opts: CollaboratorAuditOptions = {},
): Promise<CreatedToken> {
  const requestedType = canonicalCollaboratorType(String(body.resourceType ?? ''))
  const resourceId = String(body.resourceId ?? '').trim().slice(0, 200)
  if (!resourceId) {
    throw new AccessError(400, 'resourceId is required')
  }
  if (requestedType && !RESOURCE_SCOPE[requestedType]) {
    throw new AccessError(400, 'Unsupported object type for a collaborator token')
  }
  assertProFeature(await resolveUserPlanContext(userId), 'Granular collaborator keys')

  const typesToScan = requestedType ? [requestedType] : GRANT_RESOURCE_TYPES
  const loaded = await Promise.all(
    typesToScan.map(async (type) => ({
      type,
      resource: await loadCollabResource(type, resourceId),
    })),
  )
  const matches = loaded.filter(
    (entry): entry is { type: string; resource: CollabResource } => entry.resource !== null,
  )
  if (matches.length === 0) throw new AccessError(404, 'Object not found')

  let selected: { type: string; resource: CollabResource } | null = null
  for (const match of matches) {
    const access = await resolveUserResourceAccess(userId, match.type, resourceId, match.resource)
    if (access.canManage) {
      selected = match
      break
    }
  }
  if (!selected) {
    throw new AccessError(
      403,
      'Only the owner or an admin collaborator can create collaborator tokens',
    )
  }

  const resourceType = selected.type
  const resource = selected.resource
  const permission = normalizeTokenPermission(body.permission)
  const name =
    String(body.name ?? '').trim().slice(0, 160) ||
    `Collaborator key for ${resource.title || resourceId}`.slice(0, 160)
  const scopes = scopesForGrant(resourceType, permission)
  const created = await mintScopedTokenForUser(
    userId,
    {
      name,
      keyCategory: 'collaborator_token',
      scopes,
      expiresInDays: body.expiresInDays,
      expiresAt: body.expiresAt,
    },
    { resourceType, resourceId: resource.canonicalId ?? resourceId, permission },
  )
  await auditCollaboratorAction(
    userId,
    'collaborator.key.create',
    resourceType,
    resource.canonicalId ?? resourceId,
    {
      tokenId: created.view.id,
      name,
      permission,
      expiresAt: created.view.expiresAt,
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

export async function apiListCollaboratorTokens(
  userId: string,
  opts: { resourceType?: string | null; resourceId?: string | null } = {},
) {
  const resourceType = opts.resourceType ? canonicalCollaboratorType(opts.resourceType) : null
  const resourceId = opts.resourceId?.trim() || null
  const all = await listTokensForUser(userId)
  const tokens = all.filter((token) => {
    if (token.category !== 'collaborator_token' || !token.grant) return false
    if (resourceType && canonicalCollaboratorType(token.grant.resourceType) !== resourceType) {
      return false
    }
    if (resourceId && token.grant.resourceId !== resourceId) return false
    return true
  })
  return { tokens, items: tokens, count: tokens.length }
}

export async function apiGetCollaboratorToken(
  userId: string,
  tokenId: string,
): Promise<TokenView> {
  const token = await getOwnedToken(userId, tokenId)
  if (!token || token.category !== 'collaborator_token' || !token.grant) {
    throw new AccessError(404, 'Collaborator token not found')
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
    throw new AccessError(404, 'Collaborator token not found')
  }
  const result = await revokeTokenForUser(userId, tokenId)
  await auditCollaboratorAction(
    userId,
    'collaborator.key.revoke',
    canonicalCollaboratorType(token.grant.resourceType),
    token.grant.resourceId,
    { tokenId, name: token.name, permission: token.grant.permission },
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
    throw new AccessError(404, 'Collaborator token not found')
  }
  if (token.status === 'revoked') {
    throw new AccessError(400, 'This collaborator key is revoked')
  }
  if (!isGrantActive(token.grant)) {
    throw new AccessError(400, 'This collaborator key is no longer active')
  }
  const permission = normalizeTokenPermission(
    body.permission ?? body.access ?? body.role,
  )
  const scopes = scopesForGrant(token.grant.resourceType, permission)
  const updated = await updateCollaboratorGrantForUser(userId, tokenId, permission, scopes)
  await auditCollaboratorAction(
    userId,
    'collaborator.key.update',
    canonicalCollaboratorType(token.grant.resourceType),
    token.grant.resourceId,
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

async function flowMatchesGrant(grantResourceId: string, requestedId: string): Promise<boolean> {
  if (grantResourceId === requestedId) return true
  try {
    const row = (
      await db
        .select({ id: workflows.id, workflowId: workflows.workflowId })
        .from(workflows)
        .where(or(eq(workflows.id, requestedId), eq(workflows.workflowId, requestedId)))
        .limit(1)
    ).at(0)
    return Boolean(row && (row.id === grantResourceId || row.workflowId === grantResourceId))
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
  if (!isGrantActive(grant)) {
    throw new AccessError(403, 'This collaborator token no longer has an active object grant')
  }
  if (segments[0] === 'token') {
    if (!segments[1] && (method === 'GET' || method === 'DELETE')) return
    throw new AccessError(403, 'Collaborator tokens cannot manage token settings')
  }
  const target = mapRequestTarget(method, segments)
  if (!target) {
    throw new AccessError(403, 'This collaborator token can only access its assigned object')
  }
  if (canonicalCollaboratorType(grant!.resourceType) !== target.resourceType) {
    throw new AccessError(403, 'This collaborator token can only access its assigned object')
  }
  if (target.resourceType === 'flow') {
    if (!(await flowMatchesGrant(grant!.resourceId, target.resourceId))) {
      throw new AccessError(403, 'This collaborator token can only access its assigned object')
    }
  } else if (grant!.resourceId !== target.resourceId) {
    throw new AccessError(403, 'This collaborator token can only access its assigned object')
  }
  if (target.operation === 'write' && grant!.permission === 'viewer') {
    throw new AccessError(403, 'This collaborator token has read-only access')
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
  if (!isGrantActive(grant)) {
    throw new AccessError(403, 'This collaborator token no longer has an active object grant')
  }
  if (!Object.hasOwn(MCP_TOOL_TARGETS, toolName)) {
    throw new AccessError(403, 'This collaborator token can only access its assigned object')
  }
  const target = MCP_TOOL_TARGETS[toolName]
  const resourceId = String(args[target.idArg] ?? '').trim()
  if (canonicalCollaboratorType(grant!.resourceType) !== target.resourceType) {
    throw new AccessError(403, 'This collaborator token can only access its assigned object')
  }
  if (target.resourceType === 'flow') {
    if (!(await flowMatchesGrant(grant!.resourceId, resourceId))) {
      throw new AccessError(403, 'This collaborator token can only access its assigned object')
    }
  } else if (grant!.resourceId !== resourceId) {
    throw new AccessError(403, 'This collaborator token can only access its assigned object')
  }
  if (target.operation === 'write' && grant!.permission === 'viewer') {
    throw new AccessError(403, 'This collaborator token has read-only access')
  }
}

async function currentUserId(): Promise<string | null> {
  const session = await auth.api.getSession({ headers: getRequestHeaders() })
  return session?.user.id ?? null
}

export const listCollaboratorObjects = createServerFn({ method: 'GET' }).handler(
  async (): Promise<CollaboratorObjectOption[]> => {
    const userId = await currentUserId()
    if (!userId) return []
    return apiListCollaboratorObjects(userId)
  },
)

export const listCollaboratorTokens = createServerFn({ method: 'GET' }).handler(
  async (): Promise<TokenView[]> => {
    const userId = await currentUserId()
    if (!userId) return []
    return (await apiListCollaboratorTokens(userId)).tokens
  },
)

export const createCollaboratorToken = createServerFn({ method: 'POST' })
  .validator(
    (input: {
      name?: string
      resourceType?: string
      resourceId?: string
      permission?: string
      expiresInDays?: number
    }) => ({
      name: String(input.name ?? '').trim().slice(0, 160),
      resourceType: String(input.resourceType ?? ''),
      resourceId: String(input.resourceId ?? '').trim().slice(0, 200),
      permission: String(input.permission ?? 'viewer'),
      expiresInDays: Number(input.expiresInDays) || 0,
    }),
  )
  .handler(async ({ data }): Promise<CreatedToken> => {
    const userId = await currentUserId()
    if (!userId) throw new AccessError(401, 'Sign in to create a collaborator token')
    return apiCreateCollaboratorToken(userId, data)
  })

export const revokeCollaboratorToken = createServerFn({ method: 'POST' })
  .validator((input: { id: string }) => ({ id: String(input.id) }))
  .handler(async ({ data }) => {
    const userId = await currentUserId()
    if (!userId) throw new AccessError(401, 'Sign in to revoke collaborator tokens')
    return apiRevokeCollaboratorToken(userId, data.id, { source: 'web' })
  })

export const updateCollaboratorToken = createServerFn({ method: 'POST' })
  .validator((input: { id: string; permission: string }) => ({
    id: String(input.id),
    permission: String(input.permission),
  }))
  .handler(async ({ data }): Promise<TokenView> => {
    const userId = await currentUserId()
    if (!userId) throw new AccessError(401, 'Sign in to update collaborator tokens')
    return apiUpdateCollaboratorToken(
      userId,
      data.id,
      { permission: data.permission },
      { source: 'web' },
    )
  })

export const listCollaboratorTokensForObject = createServerFn({ method: 'GET' })
  .validator((input: { resourceType: string; resourceId: string }) => ({
    resourceType: String(input.resourceType),
    resourceId: String(input.resourceId).trim().slice(0, 200),
  }))
  .handler(async ({ data }): Promise<TokenView[]> => {
    const userId = await currentUserId()
    if (!userId) return []
    return (await apiListCollaboratorTokens(userId, data)).tokens
  })

export const recordVaultPruneAudit = createServerFn({ method: 'POST' })
  .validator(
    (input: {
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
    }),
  )
  .handler(async ({ data }) => {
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
  })
