import { ulid } from '@kylrix/protocol'
import { and, eq, sql } from 'drizzle-orm'
import { db } from './db/client'
import { agents, apiKeys, profiles, workspaces } from './db/schema'
import { ApiError } from './api-v1'
import { createTokenForUser, ensureTokenSchema, normalizeScopes } from './pats.server'
import type { CreatedToken } from './pats'
import { FREE_AGENT_KEY_LIMIT, PlanLimitError, resolveUserPlanContext } from './billing/entitlements'

// Scopes an agent provisioning key may hand to an agent. Deliberately excludes
// vault, tokens, collaborators, security, billing, trash purging, workspace
// provisioning, and every other account-level authority.
export const AGENT_DEFAULT_SCOPES = [
  'workspaces:read',
  'notes:read',
  'notes:write',
  'goals:read',
  'goals:write',
  'events:read',
  'events:write',
  'chats:read',
  'chats:write',
  'tags:read',
  'tags:write',
  'forms:read',
  'flows:read',
  'agents:read',
] as const

export type AgentIdentity = {
  agentId: string
  agentUserId: string
  username: string
  name: string
  agentType: string
  workspaceId: string | null
  workspaceTitle: string
  mekHex: string
  publicKey: string
  ownerId: string
  createdAt: string
}

export type ProvisionedAgent = AgentIdentity & {
  agentToken: string
  defaultWorkspaceId: string | null
}

let schemaReady: Promise<void> | null = null

function ensureAgentsSchema(): Promise<void> {
  schemaReady ??= db
    .run(
      // Lazy additive DDL keeps provisioning working on installs that predate the agents table.
      sql`CREATE TABLE IF NOT EXISTS agents (
        id TEXT PRIMARY KEY,
        owner_id TEXT NOT NULL,
        parent_id TEXT,
        public_key TEXT NOT NULL,
        config TEXT NOT NULL,
        status TEXT DEFAULT 'idle',
        is_public INTEGER DEFAULT 0,
        is_guest INTEGER DEFAULT 0,
        created_at TEXT,
        updated_at TEXT
      )`,
    )
    .then(() => undefined)
    .catch(() => undefined)
  return schemaReady
}

async function countActiveAgentTokens(userId: string, category: string): Promise<number> {
  await ensureTokenSchema()
  const rows = await db
    .select({ metadata: apiKeys.metadata, enabled: apiKeys.enabled, expiresAt: apiKeys.expiresAt })
    .from(apiKeys)
    .where(and(eq(apiKeys.referenceId, userId), eq(apiKeys.enabled, true)))
  const now = Date.now()
  let count = 0
  for (const row of rows) {
    const meta = parseJson(row.metadata)
    if (meta.category !== category) continue
    const expiresMs = row.expiresAt instanceof Date ? row.expiresAt.getTime() : Number.NaN
    if (Number.isFinite(expiresMs) && expiresMs <= now) continue
    count += 1
  }
  return count
}

async function assertFreeAgentKeyCapacity(userId: string, category: 'agent_provisioning_key' | 'agentic_pat'): Promise<void> {
  const context = await resolveUserPlanContext(userId)
  if (context.selfHosted || context.proAccess) return
  const count = await countActiveAgentTokens(userId, category)
  if (count >= FREE_AGENT_KEY_LIMIT) {
    throw new PlanLimitError(
      category === 'agent_provisioning_key'
        ? `Free accounts can have ${FREE_AGENT_KEY_LIMIT} active agent provisioning key. Upgrade to Pro for unlimited agent keys.`
        : `Free accounts can run ${FREE_AGENT_KEY_LIMIT} active agent token. Upgrade to Pro for unlimited agent tokens.`,
      'agent_key_limit_reached',
    )
  }
}

function hex(bytes: Uint8Array): string {
  return [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('')
}

function deriveAgentIdentityKeys(): { mekHex: string; publicKey: string } {
  return {
    mekHex: hex(crypto.getRandomValues(new Uint8Array(32))),
    publicKey: `agent_${hex(crypto.getRandomValues(new Uint8Array(32)))}`,
  }
}

function parseJson(raw: string | null): Record<string, unknown> {
  if (!raw) return {}
  try {
    const parsed: unknown = JSON.parse(raw)
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {}
  } catch {
    return {}
  }
}

function hasProvisionScope(scopes: readonly string[]): boolean {
  return scopes.includes('agents:provision')
}

function requireProvisionScope(scopes: readonly string[]) {
  if (!hasProvisionScope(scopes)) {
    throw new ApiError(403, 'This token lacks the agents:provision permission')
  }
}

async function resolveWorkspace(
  userId: string,
  requestedId: unknown,
  name: string,
  fallbackTitle: string,
): Promise<{ workspaceId: string | null; workspaceTitle: string }> {
  const requested = typeof requestedId === 'string' && requestedId.trim() ? requestedId.trim() : null
  if (requested) {
    const rows = await db
      .select({
        id: workspaces.id,
        name: workspaces.name,
        creatorId: workspaces.creatorId,
        ownerId: workspaces.ownerId,
      })
      .from(workspaces)
      .where(eq(workspaces.id, requested))
      .limit(1)
    const row = rows.at(0)
    if (!row || (row.creatorId !== userId && row.ownerId !== userId)) {
      throw new ApiError(403, 'Forbidden: You do not have access to this workspace')
    }
    return { workspaceId: row.id, workspaceTitle: row.name }
  }

  const { apiCreateWorkspace } = await import('./api-v1')
  const created = await apiCreateWorkspace(userId, {
    name: fallbackTitle,
    description: `Autonomous workspace for agent ${name}`,
    isAgentic: true,
  })
  return { workspaceId: created.id, workspaceTitle: created.name }
}

export async function apiInitAgentIdentity(
  userId: string,
  actorScopes: readonly string[],
  targetAgentId: string,
  body: Record<string, unknown> = {},
): Promise<AgentIdentity> {
  requireProvisionScope(actorScopes)
  await ensureAgentsSchema()

  const agentId = String(targetAgentId).trim()
  if (!agentId) throw new ApiError(400, 'Missing required agentId')

  const existingRows = await db.select().from(agents).where(eq(agents.id, agentId)).limit(1)
  const existing = existingRows.at(0)
  const forceReset = Boolean(body.forceReset ?? body.reset)

  if (existing) {
    if (existing.ownerId !== userId) {
      throw new ApiError(403, 'Forbidden: You do not own this agent')
    }
    if (existing.publicKey && !forceReset) {
      throw new ApiError(
        409,
        'Conflict: Sovereign cryptographic identity is already sealed for this agent. Pass forceReset: true to regenerate.',
      )
    }
  }

  const name = String(body.name || 'Autonomous Agent').trim().slice(0, 128) || 'Autonomous Agent'
  const agentType = String(body.agentType || 'autonomous').trim().slice(0, 64) || 'autonomous'
  const material = deriveAgentIdentityKeys()
  const now = new Date().toISOString()

  const agentUserId = `agent_${agentId}`
  const cleanHandle = `ag_${name.toLowerCase().replace(/[^a-z0-9_]/g, '') || agentId.slice(0, 8)}`

  const fallbackTitle = String(body.initialWorkspaceTitle || `${name}'s Workspace`)
    .trim()
    .slice(0, 255)
  const { workspaceId, workspaceTitle } = await resolveWorkspace(
    userId,
    body.workspaceId,
    name,
    fallbackTitle,
  )

  const capabilities = Array.isArray(body.capabilities)
    ? body.capabilities
    : ['notes', 'goals', 'chats', 'events']
  const existingConfig = existing ? parseJson(existing.config) : {}
  const config = JSON.stringify({
    name,
    agentType,
    agentUserId,
    username: cleanHandle,
    workspaceId,
    capabilities,
    createdAt: typeof existingConfig.createdAt === 'string' ? existingConfig.createdAt : now,
    updatedAt: now,
  })

  if (existing) {
    await db
      .update(agents)
      .set({ publicKey: material.publicKey, config, status: 'active', updatedAt: now })
      .where(eq(agents.id, agentId))
  } else {
    await db.insert(agents).values({
      id: agentId,
      ownerId: userId,
      publicKey: material.publicKey,
      config,
      status: 'active',
      isPublic: true,
      isGuest: true,
      createdAt: now,
      updatedAt: now,
    })
  }

  await db
    .insert(profiles)
    .values({
      id: agentUserId,
      userId: agentUserId,
      username: cleanHandle,
      displayName: `${name} (Smart Agent)`,
      bio: String(body.bio || body.goal || `Autonomous ${agentType} smart partner`),
      publicKey: material.publicKey,
      status: 'online',
      preferences: JSON.stringify({
        isAgentic: true,
        ownerId: userId,
        agentId,
        agentType,
        role: String(body.role || name),
        goal: String(body.goal || ''),
        updatedAt: now,
      }),
      isPublic: true,
      isGuest: true,
      isAvatar: true,
      isContact: true,
      isOnlineVisible: true,
      createdAt: now,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: profiles.id,
      set: {
        username: cleanHandle,
        displayName: `${name} (Smart Agent)`,
        publicKey: material.publicKey,
        status: 'online',
        updatedAt: now,
      },
    })
    .catch(() => null)

  return {
    agentId,
    agentUserId,
    username: cleanHandle,
    name,
    agentType,
    workspaceId,
    workspaceTitle,
    mekHex: material.mekHex,
    publicKey: material.publicKey,
    ownerId: userId,
    createdAt: now,
  }
}

export async function apiProvisionAgent(
  userId: string,
  actorScopes: readonly string[],
  body: Record<string, unknown>,
): Promise<ProvisionedAgent> {
  requireProvisionScope(actorScopes)
  await assertFreeAgentKeyCapacity(userId, 'agentic_pat')
  const targetAgentId = body.agentId ? String(body.agentId).trim() : ulid()
  const identity = await apiInitAgentIdentity(userId, actorScopes, targetAgentId, body)

  const requestedScopes =
    Array.isArray(body.scopes) && body.scopes.length > 0 ? normalizeScopes(body.scopes) : []
  let scopes: ReturnType<typeof normalizeScopes>
  if (requestedScopes.length > 0) {
    const allowed = new Set<string>(AGENT_DEFAULT_SCOPES)
    const disallowed = requestedScopes.filter((scope) => !allowed.has(scope))
    if (disallowed.length > 0) {
      throw new ApiError(
        403,
        `Cannot grant permissions beyond this key's authority: ${disallowed.join(', ')}`,
      )
    }
    scopes = requestedScopes
  } else {
    scopes = [...AGENT_DEFAULT_SCOPES]
  }
  const token = await createTokenForUser(userId, {
    name: `${identity.name} (Agentic PAT)`,
    scopes,
    keyCategory: 'agentic_pat',
    agentId: identity.agentId,
  })

  return {
    ...identity,
    agentToken: token.token,
    defaultWorkspaceId: identity.workspaceId,
  }
}

export async function apiCreateAgentKey(
  userId: string,
  body: Record<string, unknown>,
): Promise<CreatedToken> {
  await assertFreeAgentKeyCapacity(userId, 'agent_provisioning_key')
  const name =
    String(body.name || 'Agent Provisioning Key').trim().slice(0, 128) ||
    'Agent Provisioning Key'
  return createTokenForUser(userId, {
    name,
    scopes: ['agents:provision'],
    keyCategory: 'agent_provisioning_key',
    expiresAt: body.expiresAt,
  })
}
