import crypto from 'node:crypto'
import { ulid } from '@kylrix/protocol'
import { and, desc, eq, inArray, isNull, ne, or, sql } from 'drizzle-orm'
import { db } from './db/client'
import { ensureInboxSchema } from './db/migrate-inbox'
import {
  agentContexts,
  agentKeychains,
  agentMemories,
  agentOwnershipEvents,
  agentPermissions,
  agents,
  profiles,
  user,
} from './db/schema'
import { decryptAtRestValue, encryptAtRestValue } from './at-rest'
import { instructorGrantLevel } from './harnesses.server'
import { InboxError } from './inbox-errors'
import { normalizeAgentUsername } from '../lib/inbox'
import type { JsonObject } from '../lib/json-value'
import type {
  AgentIdentity,
  AgentMemoryRecord,
  AgentOwnershipEventRecord,
  AgentPermissionRecord,
} from '../lib/inbox'
import { broadcastRealtimeEvent } from './realtime'

const MAX_AGENT_LIST = 200
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const PERMISSION_RANK: Record<string, number> = { read: 1, write: 2, admin: 3 }

type AgentRow = typeof agents.$inferSelect
type KeychainRow = typeof agentKeychains.$inferSelect
type MemoryRow = typeof agentMemories.$inferSelect
type ContextRow = typeof agentContexts.$inferSelect
type PermissionRow = typeof agentPermissions.$inferSelect
type OwnershipEventRow = typeof agentOwnershipEvents.$inferSelect

export type AgentAccessPurpose = 'read' | 'write' | 'admin'

export type AgentAccessOptions = {
  permission?: AgentAccessPurpose
  authAgentId?: string | null
  harnessId?: string | null
}

export type AgentIdentityWithSecret = AgentIdentity & {
  keychainMekHex?: string
  keychainKeyId?: string
}

function formatTimestamp(value: unknown): string {
  if (value instanceof Date) return value.toISOString()
  if (typeof value === 'number') {
    return new Date(value < 1e12 ? value * 1000 : value).toISOString()
  }
  return String(value ?? '')
}

function nowIso(): string {
  return new Date().toISOString()
}

function parseConfig(raw: string | null | undefined): Record<string, unknown> {
  if (!raw) return {}
  try {
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {}
  } catch {
    return {}
  }
}

function stringValue(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null
}

function normalizeCapabilities(raw: unknown): string[] {
  if (!Array.isArray(raw)) return []
  return Array.from(
    new Set(
      raw
        .map((entry) => (typeof entry === 'string' ? entry.trim().toLowerCase() : ''))
        .filter((entry) => entry.length > 0 && entry.length <= 64),
    ),
  ).slice(0, 32)
}

function permissionRank(permission: string): number {
  return PERMISSION_RANK[permission] ?? 0
}

function keychainMeta(row: KeychainRow | undefined) {
  if (!row) return null
  return {
    keyId: row.keyId,
    publicKey: row.publicKey,
    algorithm: row.algorithm,
    mode: row.mode,
    status: row.status,
  }
}

function toAgentIdentity(row: AgentRow, keychain?: KeychainRow | undefined): AgentIdentity {
  const config = parseConfig(row.config)
  return {
    id: row.id,
    ownerId: row.ownerId,
    parentId: row.parentId ?? stringValue(config.parentId),
    name:
      row.displayName?.trim() ||
      stringValue(config.name) ||
      row.username ||
      'Agent',
    username: row.username ?? null,
    email: row.email ?? null,
    bio: row.bio ?? null,
    avatarUrl: row.avatarUrl ?? null,
    agentType: row.agentType || stringValue(config.agentType) || 'assistant',
    virtualId: row.id,
    publicKey: row.publicKey,
    status: row.status || 'active',
    isPublic: Boolean(row.isPublic),
    isStandalone: Boolean(row.isStandalone),
    ownerLinked: Boolean(row.ownerLinked),
    detachedAt: row.detachedAt ?? null,
    createdAt: row.createdAt ?? nowIso(),
    updatedAt: row.updatedAt ?? row.createdAt ?? nowIso(),
    keychain: keychainMeta(keychain),
  }
}

async function latestKeychainMap(agentIds: string[]): Promise<Map<string, KeychainRow>> {
  const map = new Map<string, KeychainRow>()
  if (agentIds.length === 0) return map
  const rows = await db
    .select()
    .from(agentKeychains)
    .where(and(inArray(agentKeychains.agentId, agentIds), eq(agentKeychains.status, 'active')))
    .orderBy(desc(agentKeychains.createdAt))
  for (const row of rows) {
    if (!map.has(row.agentId)) map.set(row.agentId, row)
  }
  return map
}

async function loadAgentRow(agentId: string): Promise<AgentRow> {
  const rows = await db.select().from(agents).where(eq(agents.id, agentId)).limit(1)
  if (!rows[0]) throw new InboxError(404, 'Agent not found', 'agent_not_found')
  return rows[0]
}

export async function assertAgentAccess(
  ownerUserId: string,
  agentId: string,
  options: AgentAccessOptions = {},
): Promise<{ agent: AgentRow; permission: AgentAccessPurpose }> {
  await ensureInboxSchema()
  const required = options.permission ?? 'read'
  const agent = await loadAgentRow(agentId)

  if (agent.id === ownerUserId) {
    return { agent, permission: 'admin' }
  }
  if (agent.ownerId === ownerUserId && agent.ownerLinked && !agent.detachedAt) {
    return { agent, permission: 'admin' }
  }
  if (options.authAgentId && options.authAgentId === agentId) {
    return { agent, permission: 'admin' }
  }

  const principals = Array.from(
    new Set([ownerUserId, options.authAgentId].filter((id): id is string => Boolean(id))),
  )
  if (principals.length > 0) {
    const permissions = await db
      .select()
      .from(agentPermissions)
      .where(
        and(
          eq(agentPermissions.agentId, agentId),
          inArray(agentPermissions.principalId, principals),
          isNull(agentPermissions.revokedAt),
        ),
      )
    let best: AgentAccessPurpose | null = null
    for (const permission of permissions) {
      const rank = permissionRank(permission.permission)
      if (rank >= 3) best = 'admin'
      else if (rank >= 2 && best !== 'admin') best = 'write'
      else if (rank >= 1 && !best) best = 'read'
    }
    if (best && permissionRank(best) >= permissionRank(required)) {
      return { agent, permission: best }
    }
  }

  const targetOwner = agent.ownerId || agent.id
  const grantLevel = await instructorGrantLevel(targetOwner, 'agent', agent.id, {
    userId: ownerUserId,
    agentId: options.authAgentId ?? null,
    harnessId: options.harnessId ?? null,
  })
  if (grantLevel) {
    const effective: AgentAccessPurpose = grantLevel === 'write' ? 'write' : 'read'
    if (permissionRank(effective) >= permissionRank(required)) {
      return { agent, permission: effective }
    }
  }

  throw new InboxError(403, 'You do not have access to this agent', 'agent_forbidden')
}

async function usernameTaken(candidate: string, excludeAgentId?: string): Promise<boolean> {
  const agentRows = await db
    .select({ id: agents.id })
    .from(agents)
    .where(
      and(
        sql`lower(${agents.username}) = ${candidate}`,
        excludeAgentId ? ne(agents.id, excludeAgentId) : undefined,
      ),
    )
    .limit(1)
  if (agentRows[0]) return true

  const userRows = await db
    .select({ id: user.id })
    .from(user)
    .where(
      or(
        sql`lower(${user.username}) = ${candidate}`,
        sql`lower(${user.displayUsername}) = ${candidate}`,
      ),
    )
    .limit(1)
  if (userRows[0]) return true

  const profileRows = await db
    .select({ id: profiles.id })
    .from(profiles)
    .where(sql`lower(${profiles.username}) = ${candidate}`)
    .limit(1)
  return Boolean(profileRows[0])
}

function usernameBase(raw: string | null | undefined, fallback: string): string {
  const fromRaw = raw ? normalizeAgentUsername(raw) : ''
  const fromFallback = normalizeAgentUsername(fallback)
  let base = fromRaw || fromFallback || 'agent'
  if (base.length < 3) base = `agent_${base}`.slice(0, 32)
  return base.slice(0, 32)
}

async function resolveUniqueUsername(
  raw: string | null | undefined,
  fallbackName: string,
  options: { explicit: boolean; excludeAgentId?: string },
): Promise<string> {
  const base = usernameBase(raw, fallbackName)
  if (!(await usernameTaken(base, options.excludeAgentId))) return base
  if (options.explicit) {
    throw new InboxError(409, `Username @${base} is already taken`, 'username_taken')
  }
  for (let suffix = 2; suffix <= 20; suffix += 1) {
    const candidate = `${base.slice(0, 32 - String(suffix).length - 1)}_${suffix}`
    if (!(await usernameTaken(candidate, options.excludeAgentId))) return candidate
  }
  const random = crypto.randomBytes(3).toString('hex')
  return `${base.slice(0, 24)}_${random}`
}

async function resolveEmail(
  raw: string | null | undefined,
  excludeAgentId?: string,
): Promise<string | null> {
  if (raw === undefined) return null
  if (raw === null) return null
  const email = raw.trim()
  if (!email) return null
  if (!EMAIL_PATTERN.test(email) || email.length > 254) {
    throw new InboxError(400, 'Enter a valid email address', 'invalid_email')
  }
  const lower = email.toLowerCase()
  const existingAgent = await db
    .select({ id: agents.id })
    .from(agents)
    .where(
      and(
        sql`lower(${agents.email}) = ${lower}`,
        excludeAgentId ? ne(agents.id, excludeAgentId) : undefined,
      ),
    )
    .limit(1)
  if (existingAgent[0]) {
    throw new InboxError(409, 'That email is already used by another agent', 'email_taken')
  }
  const existingUser = await db
    .select({ id: user.id })
    .from(user)
    .where(sql`lower(${user.email}) = ${lower}`)
    .limit(1)
  if (existingUser[0]) {
    throw new InboxError(409, 'That email is already used by an account', 'email_taken')
  }
  return email
}

function newKeyMaterial(): { publicKey: string; mekHex: string } {
  const mekHex = crypto.randomBytes(32).toString('hex')
  const publicKey = `agent_${crypto.randomBytes(24).toString('hex')}`
  return { publicKey, mekHex }
}

async function createKeychainRow(agentId: string, publicKey: string, mekHex: string): Promise<KeychainRow> {
  const now = nowIso()
  const row: KeychainRow = {
    id: ulid(),
    agentId,
    keyId: `akey_${ulid()}`,
    publicKey,
    sealedMek: encryptAtRestValue(mekHex),
    algorithm: 'X25519',
    mode: 'managed',
    status: 'active',
    createdAt: now,
    rotatedAt: null,
  }
  await db.insert(agentKeychains).values(row)
  return row
}

function agentBroadcastRecipients(agent: AgentRow): string[] {
  const recipients = new Set<string>()
  if (agent.ownerId) recipients.add(agent.ownerId)
  if (agent.isStandalone) recipients.add(agent.id)
  return Array.from(recipients)
}

async function broadcastAgentChange(
  action: 'created' | 'updated' | 'deleted',
  agent: AgentRow,
  payload: Record<string, unknown>,
): Promise<void> {
  try {
    await broadcastRealtimeEvent({
      kind: 'agent_identity',
      rowId: agent.id,
      action: action === 'created' ? 'create' : action === 'updated' ? 'update' : 'delete',
      recipientIds: agentBroadcastRecipients(agent),
      payload,
    })
  } catch {
    /* realtime is best-effort */
  }
}

export async function listAgentIdentities(
  ownerUserId: string,
  options: { includeDetached?: boolean; limit?: number; asAgentId?: string } = {},
): Promise<AgentIdentity[]> {
  await ensureInboxSchema()
  const limit = Math.min(Math.max(options.limit ?? MAX_AGENT_LIST, 1), MAX_AGENT_LIST)
  const ownership = options.asAgentId
    ? eq(agents.ownerId, ownerUserId)
    : or(eq(agents.ownerId, ownerUserId), eq(agents.id, ownerUserId))
  const where = options.includeDetached
    ? ownership
    : and(ownership, eq(agents.ownerLinked, true), isNull(agents.detachedAt))
  const rows = await db
    .select()
    .from(agents)
    .where(where)
    .orderBy(desc(agents.updatedAt), desc(agents.createdAt))
    .limit(limit)
  const keychains = await latestKeychainMap(rows.map((row) => row.id))
  return rows.map((row) => toAgentIdentity(row, keychains.get(row.id)))
}

export async function getAgentIdentity(
  ownerUserId: string,
  agentId: string,
  options: AgentAccessOptions = {},
): Promise<AgentIdentity> {
  const { agent } = await assertAgentAccess(ownerUserId, agentId, options)
  const keychain = (await latestKeychainMap([agent.id])).get(agent.id)
  return toAgentIdentity(agent, keychain)
}

export type MintAgentIdentityInput = {
  id?: string
  name?: string
  username?: string
  email?: string | null
  bio?: string | null
  avatarUrl?: string | null
  agentType?: string
  parentId?: string | null
  isPublic?: boolean
  capabilities?: string[]
  asAgentId?: string | null
  authAgentId?: string | null
  harnessId?: string | null
}

export async function mintAgentIdentity(
  ownerUserId: string,
  input: MintAgentIdentityInput = {},
): Promise<AgentIdentityWithSecret> {
  await ensureInboxSchema()
  if (!ownerUserId) throw new InboxError(401, 'Authentication required', 'unauthorized')

  const requestedId = input.id?.trim() || null
  if (requestedId) {
    const existing = await db.select().from(agents).where(eq(agents.id, requestedId)).limit(1)
    if (existing[0]) {
      if (existing[0].ownerId !== ownerUserId) {
        throw new InboxError(409, 'Agent id already exists', 'agent_id_taken')
      }
      const keychain = (await latestKeychainMap([existing[0].id])).get(existing[0].id)
      return toAgentIdentity(existing[0], keychain)
    }
  }

  const actorAgentId = input.authAgentId || input.asAgentId || null
  let parentId = input.parentId?.trim() || null
  if (!parentId && actorAgentId) {
    const actorRows = await db.select().from(agents).where(eq(agents.id, actorAgentId)).limit(1)
    if (actorRows[0]) parentId = actorRows[0].id
  }
  if (parentId) {
    const parent = await loadAgentRow(parentId)
    const parentOwned =
      parent.ownerId === ownerUserId && parent.ownerLinked && !parent.detachedAt
    if (!parentOwned && parent.id !== ownerUserId) {
      throw new InboxError(403, 'Parent agent is not accessible', 'parent_forbidden')
    }
  }

  const fallbackName = stringValue(input.name) || stringValue(input.username) || 'Agent'
  const name = fallbackName.slice(0, 128)
  const username = await resolveUniqueUsername(input.username ?? name, name, {
    explicit: Boolean(input.username && input.username.trim()),
  })
  const email = await resolveEmail(input.email)
  const agentType = stringValue(input.agentType) || 'assistant'
  const bio = stringValue(input.bio)
  const avatarUrl = stringValue(input.avatarUrl)
  const capabilities = normalizeCapabilities(input.capabilities)
  const id = requestedId ?? ulid()
  const now = nowIso()
  const { publicKey, mekHex } = newKeyMaterial()
  const config = JSON.stringify({
    name,
    agentType,
    username,
    parentId,
    ownerId: ownerUserId,
    capabilities,
    virtualId: id,
    createdAt: now,
    updatedAt: now,
  })

  await db.insert(agents).values({
    id,
    ownerId: ownerUserId,
    parentId,
    publicKey,
    config,
    status: 'active',
    isPublic: Boolean(input.isPublic),
    isGuest: false,
    username,
    displayName: name,
    email,
    bio,
    avatarUrl,
    agentType,
    isStandalone: false,
    ownerLinked: true,
    detachedAt: null,
    lastSeenAt: now,
    createdAt: now,
    updatedAt: now,
  })

  const keychain = await createKeychainRow(id, publicKey, mekHex)
  const row = await loadAgentRow(id)
  const dto = toAgentIdentity(row, keychain)
  await broadcastAgentChange('created', row, { agent: dto })

  return { ...dto, keychainMekHex: mekHex, keychainKeyId: keychain.keyId }
}

export type UpdateAgentIdentityInput = {
  name?: string
  username?: string
  email?: string | null
  bio?: string | null
  avatarUrl?: string | null
  agentType?: string
  isPublic?: boolean
  capabilities?: string[]
  authAgentId?: string | null
  harnessId?: string | null
}

export async function updateAgentIdentity(
  ownerUserId: string,
  agentId: string,
  input: UpdateAgentIdentityInput = {},
): Promise<AgentIdentity> {
  const { agent } = await assertAgentAccess(ownerUserId, agentId, {
    permission: 'admin',
    authAgentId: input.authAgentId,
    harnessId: input.harnessId,
  })
  const config = parseConfig(agent.config)
  const now = nowIso()

  let username = agent.username ?? null
  if (input.username !== undefined) {
    const raw = input.username.trim()
    if (!raw) throw new InboxError(400, 'Username is required', 'username_required')
    username = await resolveUniqueUsername(raw, input.name ?? agent.displayName ?? 'Agent', {
      explicit: true,
      excludeAgentId: agent.id,
    })
  }

  let email = agent.email ?? null
  if (input.email !== undefined) {
    if (input.email === null || !input.email.trim()) {
      email = null
    } else {
      const existingUser = await db
        .select({ id: user.id })
        .from(user)
        .where(sql`lower(${user.email}) = ${input.email.trim().toLowerCase()}`)
        .limit(1)
      if (existingUser[0] && existingUser[0].id !== agent.id) {
        throw new InboxError(409, 'That email is already used by an account', 'email_taken')
      }
      email = await resolveEmail(input.email, agent.id)
    }
  }

  const displayName =
    input.name !== undefined
      ? stringValue(input.name) ?? agent.displayName ?? username ?? 'Agent'
      : agent.displayName
  const agentType =
    input.agentType !== undefined
      ? stringValue(input.agentType) ?? agent.agentType ?? 'assistant'
      : agent.agentType
  const bio = input.bio !== undefined ? stringValue(input.bio) : agent.bio
  const avatarUrl =
    input.avatarUrl !== undefined ? stringValue(input.avatarUrl) : agent.avatarUrl
  const capabilities =
    input.capabilities !== undefined
      ? normalizeCapabilities(input.capabilities)
      : normalizeCapabilities(config.capabilities)

  const nextConfig = {
    ...config,
    name: displayName ?? config.name,
    username,
    agentType,
    capabilities,
    updatedAt: now,
  }

  await db
    .update(agents)
    .set({
      username,
      displayName,
      email,
      bio,
      avatarUrl,
      agentType,
      isPublic: input.isPublic !== undefined ? Boolean(input.isPublic) : agent.isPublic,
      config: JSON.stringify(nextConfig),
      updatedAt: now,
    })
    .where(eq(agents.id, agent.id))

  const updated = await loadAgentRow(agent.id)
  const keychain = (await latestKeychainMap([updated.id])).get(updated.id)
  const dto = toAgentIdentity(updated, keychain)
  await broadcastAgentChange('updated', updated, { agent: dto })
  return dto
}

export async function deleteAgentIdentity(
  ownerUserId: string,
  agentId: string,
  options: { authAgentId?: string | null; harnessId?: string | null } = {},
): Promise<{ deleted: true; id: string }> {
  const { agent } = await assertAgentAccess(ownerUserId, agentId, {
    permission: 'admin',
    authAgentId: options.authAgentId,
    harnessId: options.harnessId,
  })
  await db.delete(agentMemories).where(eq(agentMemories.agentId, agent.id))
  await db.delete(agentContexts).where(eq(agentContexts.agentId, agent.id))
  await db.delete(agentPermissions).where(eq(agentPermissions.agentId, agent.id))
  await db.delete(agentOwnershipEvents).where(eq(agentOwnershipEvents.agentId, agent.id))
  await db.delete(agentKeychains).where(eq(agentKeychains.agentId, agent.id))
  await db.delete(agents).where(eq(agents.id, agent.id))
  await broadcastAgentChange('deleted', agent, { id: agent.id })
  return { deleted: true, id: agent.id }
}

async function listAgentRecords(
  table: typeof agentMemories | typeof agentContexts,
  args: {
    ownerUserId: string
    agentId: string
    key?: string
    limit?: number
    authAgentId?: string | null
    harnessId?: string | null
    permission: AgentAccessPurpose
  },
): Promise<Array<MemoryRow | ContextRow>> {
  await assertAgentAccess(args.ownerUserId, args.agentId, {
    permission: args.permission,
    authAgentId: args.authAgentId,
    harnessId: args.harnessId,
  })
  const limit = Math.min(Math.max(args.limit ?? 200, 1), 500)
  const filters = [eq(table.agentId, args.agentId)]
  if (args.key) filters.push(eq(table.key, args.key))
  // Drizzle's union typing on the two identical tables collapses cleanly here.
  const rows = await (db as any)
    .select()
    .from(table)
    .where(and(...filters))
    .orderBy(desc(table.updatedAt), desc(table.createdAt))
    .limit(limit)
  return rows as Array<MemoryRow | ContextRow>
}

function toMemoryRecord(row: MemoryRow | ContextRow): AgentMemoryRecord {
  let metadata: JsonObject | null = null
  if (row.metadata) {
    try {
      const parsed = JSON.parse(row.metadata)
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        metadata = parsed as JsonObject
      }
    } catch {
      metadata = null
    }
  }
  return {
    id: row.id,
    agentId: row.agentId,
    ownerId: row.ownerId,
    key: row.key,
    content: row.content,
    metadata,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }
}

function serializeMetadata(metadata: unknown): string | null {
  if (metadata === undefined || metadata === null) return null
  if (typeof metadata !== 'object' || Array.isArray(metadata)) {
    throw new InboxError(400, 'Metadata must be a JSON object', 'invalid_metadata')
  }
  return JSON.stringify(metadata)
}

async function setAgentRecord(
  kind: 'memory' | 'context',
  ownerUserId: string,
  agentId: string,
  input: {
    key: string
    content: string
    metadata?: JsonObject | null
    authAgentId?: string | null
    harnessId?: string | null
  },
): Promise<AgentMemoryRecord> {
  await ensureInboxSchema()
  const { agent } = await assertAgentAccess(ownerUserId, agentId, {
    permission: 'write',
    authAgentId: input.authAgentId,
    harnessId: input.harnessId,
  })
  const key = input.key.trim()
  if (!key) throw new InboxError(400, 'Key is required', 'key_required')
  if (key.length > 160) throw new InboxError(400, 'Key is too long', 'key_too_long')
  const content = typeof input.content === 'string' ? input.content : ''
  const metadata = serializeMetadata(input.metadata)
  const now = nowIso()
  const table = kind === 'memory' ? agentMemories : agentContexts

  const existing = await db
    .select()
    .from(table)
    .where(and(eq(table.agentId, agent.id), eq(table.key, key)))
    .limit(1)

  if (existing[0]) {
    await db
      .update(table)
      .set({ content, metadata, ownerId: agent.ownerId, updatedAt: now })
      .where(eq(table.id, existing[0].id))
    const rows = await db.select().from(table).where(eq(table.id, existing[0].id)).limit(1)
    return toMemoryRecord(rows[0] ?? existing[0])
  }

  const id = ulid()
  await db.insert(table).values({
    id,
    agentId: agent.id,
    ownerId: agent.ownerId,
    key,
    content,
    metadata,
    createdAt: now,
    updatedAt: now,
  })
  return {
    id,
    agentId: agent.id,
    ownerId: agent.ownerId,
    key,
    content,
    metadata: input.metadata ?? null,
    createdAt: now,
    updatedAt: now,
  }
}

async function deleteAgentRecord(
  kind: 'memory' | 'context',
  ownerUserId: string,
  agentId: string,
  input: { id?: string; key?: string; authAgentId?: string | null; harnessId?: string | null },
): Promise<{ deleted: boolean; id?: string; key?: string }> {
  await ensureInboxSchema()
  await assertAgentAccess(ownerUserId, agentId, {
    permission: 'write',
    authAgentId: input.authAgentId,
    harnessId: input.harnessId,
  })
  const table = kind === 'memory' ? agentMemories : agentContexts
  if (input.id) {
    await db.delete(table).where(and(eq(table.agentId, agentId), eq(table.id, input.id)))
    return { deleted: true, id: input.id }
  }
  if (input.key) {
    await db.delete(table).where(and(eq(table.agentId, agentId), eq(table.key, input.key)))
    return { deleted: true, key: input.key }
  }
  throw new InboxError(400, 'Provide an id or key to delete', 'missing_target')
}

export type AgentKeyValueInput = {
  key: string
  content: string
  metadata?: JsonObject | null
  authAgentId?: string | null
  harnessId?: string | null
}

export async function listAgentMemories(
  ownerUserId: string,
  agentId: string,
  options: { key?: string; limit?: number; authAgentId?: string | null; harnessId?: string | null } = {},
): Promise<AgentMemoryRecord[]> {
  await ensureInboxSchema()
  const rows = await listAgentRecords(agentMemories, {
    ownerUserId,
    agentId,
    key: options.key,
    limit: options.limit,
    authAgentId: options.authAgentId,
    harnessId: options.harnessId,
    permission: 'read',
  })
  return rows.map(toMemoryRecord)
}

export async function setAgentMemory(
  ownerUserId: string,
  agentId: string,
  input: AgentKeyValueInput,
): Promise<AgentMemoryRecord> {
  return setAgentRecord('memory', ownerUserId, agentId, input)
}

export async function deleteAgentMemory(
  ownerUserId: string,
  agentId: string,
  input: { id?: string; key?: string; authAgentId?: string | null; harnessId?: string | null },
): Promise<{ deleted: boolean; id?: string; key?: string }> {
  return deleteAgentRecord('memory', ownerUserId, agentId, input)
}

export async function listAgentContexts(
  ownerUserId: string,
  agentId: string,
  options: { key?: string; limit?: number; authAgentId?: string | null; harnessId?: string | null } = {},
): Promise<AgentMemoryRecord[]> {
  await ensureInboxSchema()
  const rows = await listAgentRecords(agentContexts, {
    ownerUserId,
    agentId,
    key: options.key,
    limit: options.limit,
    authAgentId: options.authAgentId,
    harnessId: options.harnessId,
    permission: 'read',
  })
  return rows.map(toMemoryRecord)
}

export async function setAgentContext(
  ownerUserId: string,
  agentId: string,
  input: AgentKeyValueInput,
): Promise<AgentMemoryRecord> {
  return setAgentRecord('context', ownerUserId, agentId, input)
}

export async function deleteAgentContext(
  ownerUserId: string,
  agentId: string,
  input: { id?: string; key?: string; authAgentId?: string | null; harnessId?: string | null },
): Promise<{ deleted: boolean; id?: string; key?: string }> {
  return deleteAgentRecord('context', ownerUserId, agentId, input)
}

function toPermissionRecord(row: PermissionRow): AgentPermissionRecord {
  return {
    id: row.id,
    agentId: row.agentId,
    principalId: row.principalId,
    principalKind: row.principalKind,
    permission: row.permission,
    grantedBy: row.grantedBy ?? null,
    createdAt: row.createdAt,
    revokedAt: row.revokedAt ?? null,
  }
}

export async function listAgentPermissions(
  ownerUserId: string,
  agentId: string,
  options: { authAgentId?: string | null; harnessId?: string | null } = {},
): Promise<AgentPermissionRecord[]> {
  await ensureInboxSchema()
  await assertAgentAccess(ownerUserId, agentId, {
    permission: 'read',
    authAgentId: options.authAgentId,
    harnessId: options.harnessId,
  })
  const rows = await db
    .select()
    .from(agentPermissions)
    .where(and(eq(agentPermissions.agentId, agentId), isNull(agentPermissions.revokedAt)))
    .orderBy(desc(agentPermissions.createdAt))
    .limit(200)
  return rows.map(toPermissionRecord)
}

export async function grantAgentPermission(
  ownerUserId: string,
  agentId: string,
  input: {
    principalId: string
    principalKind?: 'user' | 'agent'
    permission?: 'read' | 'write' | 'admin'
    authAgentId?: string | null
    harnessId?: string | null
  },
): Promise<AgentPermissionRecord> {
  await ensureInboxSchema()
  await assertAgentAccess(ownerUserId, agentId, {
    permission: 'admin',
    authAgentId: input.authAgentId,
    harnessId: input.harnessId,
  })
  const principalId = input.principalId.trim()
  if (!principalId) throw new InboxError(400, 'Principal id is required', 'principal_required')
  const principalKind = input.principalKind === 'agent' ? 'agent' : 'user'
  const permission = input.permission ?? 'read'
  if (!PERMISSION_RANK[permission]) {
    throw new InboxError(400, 'Permission must be read, write, or admin', 'invalid_permission')
  }
  const existing = await db
    .select()
    .from(agentPermissions)
    .where(
      and(
        eq(agentPermissions.agentId, agentId),
        eq(agentPermissions.principalId, principalId),
        eq(agentPermissions.principalKind, principalKind),
      ),
    )
    .limit(1)
  const now = nowIso()
  if (existing[0]) {
    await db
      .update(agentPermissions)
      .set({
        permission,
        grantedBy: ownerUserId,
        createdAt: existing[0].revokedAt ? now : existing[0].createdAt,
        revokedAt: null,
      })
      .where(eq(agentPermissions.id, existing[0].id))
    const rows = await db
      .select()
      .from(agentPermissions)
      .where(eq(agentPermissions.id, existing[0].id))
      .limit(1)
    return toPermissionRecord(rows[0] ?? existing[0])
  }
  const row: PermissionRow = {
    id: ulid(),
    agentId,
    principalId,
    principalKind,
    permission,
    grantedBy: ownerUserId,
    createdAt: now,
    revokedAt: null,
  }
  await db.insert(agentPermissions).values(row)
  return toPermissionRecord(row)
}

export async function revokeAgentPermission(
  ownerUserId: string,
  agentId: string,
  target: {
    id?: string
    principalId?: string
    principalKind?: 'user' | 'agent'
    authAgentId?: string | null
    harnessId?: string | null
  },
): Promise<{ revoked: true; id?: string }> {
  await ensureInboxSchema()
  await assertAgentAccess(ownerUserId, agentId, {
    permission: 'admin',
    authAgentId: target.authAgentId,
    harnessId: target.harnessId,
  })
  if (target.id) {
    await db
      .update(agentPermissions)
      .set({ revokedAt: nowIso() })
      .where(and(eq(agentPermissions.agentId, agentId), eq(agentPermissions.id, target.id)))
    return { revoked: true, id: target.id }
  }
  if (target.principalId) {
    const kind = target.principalKind === 'agent' ? 'agent' : 'user'
    await db
      .update(agentPermissions)
      .set({ revokedAt: nowIso() })
      .where(
        and(
          eq(agentPermissions.agentId, agentId),
          eq(agentPermissions.principalId, target.principalId),
          eq(agentPermissions.principalKind, kind),
        ),
      )
    return { revoked: true }
  }
  throw new InboxError(400, 'Provide a permission id or principalId', 'missing_target')
}

function toOwnershipEvent(row: OwnershipEventRow): AgentOwnershipEventRecord {
  return {
    id: row.id,
    agentId: row.agentId,
    action: row.action,
    requestedBy: row.requestedBy,
    requesterKind: row.requesterKind,
    ownerConsentAt: row.ownerConsentAt ?? null,
    agentConsentAt: row.agentConsentAt ?? null,
    targetOwnerId: row.targetOwnerId ?? null,
    status: row.status,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    resolvedAt: row.resolvedAt ?? null,
  }
}

export async function listAgentOwnershipEvents(
  ownerUserId: string,
  agentId: string,
  options: { authAgentId?: string | null; harnessId?: string | null } = {},
): Promise<AgentOwnershipEventRecord[]> {
  await ensureInboxSchema()
  await assertAgentAccess(ownerUserId, agentId, {
    permission: 'read',
    authAgentId: options.authAgentId,
    harnessId: options.harnessId,
  })
  const rows = await db
    .select()
    .from(agentOwnershipEvents)
    .where(eq(agentOwnershipEvents.agentId, agentId))
    .orderBy(desc(agentOwnershipEvents.createdAt))
    .limit(50)
  return rows.map(toOwnershipEvent)
}

export async function changeAgentOwnership(
  userId: string,
  agentId: string,
  input: {
    action: 'detach' | 'attach'
    consentAs: 'owner' | 'agent'
    targetOwnerId?: string | null
    asAgentId?: string | null
    authAgentId?: string | null
    harnessId?: string | null
  },
): Promise<{ event: AgentOwnershipEventRecord; agent: AgentIdentity }> {
  await ensureInboxSchema()
  const action = input.action === 'attach' ? 'attach' : 'detach'
  const consentAs = input.consentAs === 'agent' ? 'agent' : 'owner'
  const agent = await loadAgentRow(agentId)
  const now = nowIso()

  if (consentAs === 'agent') {
    const agentCredential = input.authAgentId === agent.id || input.asAgentId === agent.id
    if (!agentCredential) {
      throw new InboxError(
        403,
        'Agent consent requires the agent credential',
        'agent_consent_required',
      )
    }
  } else {
    const isCurrentOwner = agent.ownerId === userId
    const isTargetOwner = action === 'attach' && input.targetOwnerId === userId
    if (!isCurrentOwner && !isTargetOwner) {
      throw new InboxError(403, 'Owner consent requires the owning account', 'owner_consent_required')
    }
    if (action === 'detach' && isCurrentOwner && (!agent.ownerLinked || agent.detachedAt)) {
      throw new InboxError(409, 'Agent is already detached from this owner', 'already_detached')
    }
  }

  if (action === 'attach') {
    const targetOwnerId = input.targetOwnerId?.trim() || agent.ownerId
    if (!targetOwnerId) {
      throw new InboxError(400, 'targetOwnerId is required to attach an agent', 'target_required')
    }
    const targetUser = await db
      .select({ id: user.id })
      .from(user)
      .where(eq(user.id, targetOwnerId))
      .limit(1)
    if (!targetUser[0]) throw new InboxError(404, 'Target owner not found', 'owner_not_found')
  }

  const pendingRows = await db
    .select()
    .from(agentOwnershipEvents)
    .where(
      and(
        eq(agentOwnershipEvents.agentId, agentId),
        eq(agentOwnershipEvents.action, action),
        eq(agentOwnershipEvents.status, 'pending'),
      ),
    )
    .orderBy(desc(agentOwnershipEvents.createdAt))
    .limit(1)
  let event: OwnershipEventRow | undefined = pendingRows.at(0)

  const ownerConsentAt =
    consentAs === 'owner' ? event?.ownerConsentAt ?? now : event?.ownerConsentAt ?? null
  const ownerConsentBy =
    consentAs === 'owner' ? userId : event?.ownerConsentBy ?? null
  const agentConsentAt =
    consentAs === 'agent' ? event?.agentConsentAt ?? now : event?.agentConsentAt ?? null
  const targetOwnerId =
    input.targetOwnerId?.trim() || event?.targetOwnerId || (action === 'attach' ? agent.ownerId : null)

  if (!event) {
    event = {
      id: ulid(),
      agentId,
      action,
      requestedBy: consentAs === 'agent' ? input.asAgentId || input.authAgentId || agentId : userId,
      requesterKind: consentAs,
      ownerConsentAt,
      agentConsentAt,
      ownerConsentBy,
      targetOwnerId,
      status: 'pending',
      createdAt: now,
      updatedAt: now,
      resolvedAt: null,
    }
    await db.insert(agentOwnershipEvents).values(event)
  }

  const resolved = Boolean(ownerConsentAt && agentConsentAt)
  if (resolved) {
    await db
      .update(agentOwnershipEvents)
      .set({
        ownerConsentAt,
        ownerConsentBy,
        agentConsentAt,
        targetOwnerId,
        status: 'approved',
        updatedAt: now,
        resolvedAt: now,
      })
      .where(eq(agentOwnershipEvents.id, event.id))

    if (action === 'detach') {
      const config = parseConfig(agent.config)
      await db
        .update(agents)
        .set({
          ownerLinked: false,
          detachedAt: now,
          config: JSON.stringify({ ...config, detachedAt: now, updatedAt: now }),
          updatedAt: now,
        })
        .where(eq(agents.id, agentId))
    } else {
      const config = parseConfig(agent.config)
      await db
        .update(agents)
        .set({
          ownerId: targetOwnerId ?? agent.ownerId,
          ownerLinked: true,
          detachedAt: null,
          config: JSON.stringify({
            ...config,
            ownerId: targetOwnerId ?? agent.ownerId,
            detachedAt: null,
            updatedAt: now,
          }),
          updatedAt: now,
        })
        .where(eq(agents.id, agentId))
    }
  } else {
    await db
      .update(agentOwnershipEvents)
      .set({
        ownerConsentAt,
        ownerConsentBy,
        agentConsentAt,
        targetOwnerId,
        updatedAt: now,
      })
      .where(eq(agentOwnershipEvents.id, event.id))
  }

  const updatedAgent = await loadAgentRow(agentId)
  const keychain = (await latestKeychainMap([updatedAgent.id])).get(updatedAgent.id)
  const dto = toAgentIdentity(updatedAgent, keychain)
  const eventRows = await db
    .select()
    .from(agentOwnershipEvents)
    .where(eq(agentOwnershipEvents.id, event.id))
    .limit(1)
  const finalEvent = toOwnershipEvent(eventRows[0] ?? event)
  await broadcastAgentChange('updated', updatedAgent, {
    agent: dto,
    ownershipEvent: finalEvent,
  })
  return { event: finalEvent, agent: dto }
}

export async function unlockAgentKeychain(
  ownerUserId: string,
  agentId: string,
  options: { authAgentId?: string | null; harnessId?: string | null } = {},
): Promise<{
  keyId: string
  publicKey: string
  algorithm: string
  mode: string
  mekHex: string
}> {
  await ensureInboxSchema()
  await assertAgentAccess(ownerUserId, agentId, {
    permission: 'admin',
    authAgentId: options.authAgentId,
    harnessId: options.harnessId,
  })
  const keychain = (await latestKeychainMap([agentId])).get(agentId)
  if (!keychain) throw new InboxError(404, 'Agent keychain not found', 'keychain_not_found')
  const mekHex = decryptAtRestValue(keychain.sealedMek)
  return {
    keyId: keychain.keyId,
    publicKey: keychain.publicKey,
    algorithm: keychain.algorithm,
    mode: keychain.mode,
    mekHex,
  }
}

export async function rotateAgentKeychain(
  ownerUserId: string,
  agentId: string,
  options: { authAgentId?: string | null; harnessId?: string | null } = {},
): Promise<AgentIdentityWithSecret> {
  await ensureInboxSchema()
  await assertAgentAccess(ownerUserId, agentId, {
    permission: 'admin',
    authAgentId: options.authAgentId,
    harnessId: options.harnessId,
  })
  const now = nowIso()
  await db
    .update(agentKeychains)
    .set({ status: 'rotated', rotatedAt: now })
    .where(and(eq(agentKeychains.agentId, agentId), eq(agentKeychains.status, 'active')))
  const { publicKey, mekHex } = newKeyMaterial()
  await db
    .update(agents)
    .set({ publicKey, updatedAt: now })
    .where(eq(agents.id, agentId))
  const keychain = await createKeychainRow(agentId, publicKey, mekHex)
  const updated = await loadAgentRow(agentId)
  const dto = toAgentIdentity(updated, keychain)
  await broadcastAgentChange('updated', updated, { agent: dto })
  return { ...dto, keychainMekHex: mekHex, keychainKeyId: keychain.keyId }
}

export async function upgradeAgentToStandalone(
  ownerUserId: string,
  agentId: string,
  input: {
    email?: string | null
    username?: string | null
    name?: string | null
    authAgentId?: string | null
    harnessId?: string | null
  } = {},
): Promise<AgentIdentity> {
  await ensureInboxSchema()
  const { agent } = await assertAgentAccess(ownerUserId, agentId, {
    permission: 'admin',
    authAgentId: input.authAgentId,
    harnessId: input.harnessId,
  })
  if (agent.isStandalone) {
    const keychain = (await latestKeychainMap([agent.id])).get(agent.id)
    return toAgentIdentity(agent, keychain)
  }

  const existingUser = await db.select().from(user).where(eq(user.id, agent.id)).limit(1)
  if (existingUser[0]) {
    await db.update(agents).set({ isStandalone: true, updatedAt: nowIso() }).where(eq(agents.id, agent.id))
    const updated = await loadAgentRow(agent.id)
    return toAgentIdentity(updated)
  }

  const emailRaw = input.email ?? agent.email
  if (!emailRaw || !emailRaw.trim()) {
    throw new InboxError(
      400,
      'Email is required to upgrade an agent into a standalone account',
      'email_required',
    )
  }
  const email = emailRaw.trim()
  if (!EMAIL_PATTERN.test(email) || email.length > 254) {
    throw new InboxError(400, 'Enter a valid email address', 'invalid_email')
  }
  const existingUserEmail = await db
    .select({ id: user.id })
    .from(user)
    .where(sql`lower(${user.email}) = ${email.toLowerCase()}`)
    .limit(1)
  if (existingUserEmail[0] && existingUserEmail[0].id !== agent.id) {
    throw new InboxError(409, 'That email is already used by an account', 'email_taken')
  }

  const username = input.username?.trim()
    ? await resolveUniqueUsername(input.username, agent.displayName ?? 'Agent', {
        explicit: true,
        excludeAgentId: agent.id,
      })
    : agent.username || (await resolveUniqueUsername(null, agent.displayName ?? 'Agent', { explicit: false }))
  const userUsernameConflict = await db
    .select({ id: user.id })
    .from(user)
    .where(sql`lower(${user.username}) = ${username.toLowerCase()}`)
    .limit(1)
  if (userUsernameConflict[0] && userUsernameConflict[0].id !== agent.id) {
    throw new InboxError(409, `Username @${username} is already taken`, 'username_taken')
  }

  const now = new Date()
  const name = (input.name?.trim() || agent.displayName || username || 'Agent').slice(0, 128)
  await db.insert(user).values({
    id: agent.id,
    name,
    email,
    emailVerified: false,
    username,
    displayUsername: username,
    image: agent.avatarUrl ?? null,
    createdAt: now,
    updatedAt: now,
  })
  const config = parseConfig(agent.config)
  await db
    .update(agents)
    .set({
      isStandalone: true,
      username,
      email,
      displayName: name,
      config: JSON.stringify({ ...config, name, username, email, standalone: true, updatedAt: nowIso() }),
      updatedAt: nowIso(),
    })
    .where(eq(agents.id, agent.id))

  const updated = await loadAgentRow(agent.id)
  const keychain = (await latestKeychainMap([updated.id])).get(updated.id)
  const dto = toAgentIdentity(updated, keychain)
  await broadcastAgentChange('updated', updated, { agent: dto })
  return dto
}

export type AgentDirectoryRow = {
  id: string
  name: string
  username: string | null
  email: string | null
  avatarUrl: string | null
  agentType: string
  ownerId: string
  isStandalone: boolean
  updatedAt: string
}

export async function queryAgentDirectory(
  query: string,
  limit = 10,
): Promise<AgentDirectoryRow[]> {
  await ensureInboxSchema()
  const trimmed = query.trim().toLowerCase()
  const pattern = `%${trimmed.replace(/[%_]/g, '\\$&')}%`
  const base = db
    .select({
      id: agents.id,
      name: agents.displayName,
      username: agents.username,
      email: agents.email,
      avatarUrl: agents.avatarUrl,
      agentType: agents.agentType,
      ownerId: agents.ownerId,
      isStandalone: agents.isStandalone,
      updatedAt: agents.updatedAt,
    })
    .from(agents)
  const rows = trimmed
    ? await base
        .where(
          and(
            eq(agents.ownerLinked, true),
            isNull(agents.detachedAt),
            or(
              sql`lower(${agents.username}) like ${pattern} escape '\\'`,
              sql`lower(${agents.displayName}) like ${pattern} escape '\\'`,
              sql`lower(${agents.agentType}) like ${pattern} escape '\\'`,
              sql`lower(${agents.email}) like ${pattern} escape '\\'`,
            ),
          ),
        )
        .limit(Math.min(Math.max(limit, 1), 200))
    : await base
        .where(and(eq(agents.ownerLinked, true), isNull(agents.detachedAt)))
        .orderBy(desc(agents.updatedAt))
        .limit(Math.min(Math.max(limit, 1), 200))
  return rows.map((row) => ({
    id: row.id,
    name: row.name || row.username || 'Agent',
    username: row.username ?? null,
    email: row.email ?? null,
    avatarUrl: row.avatarUrl ?? null,
    agentType: row.agentType || 'assistant',
    ownerId: row.ownerId,
    isStandalone: Boolean(row.isStandalone),
    updatedAt: formatTimestamp(row.updatedAt),
  }))
}
