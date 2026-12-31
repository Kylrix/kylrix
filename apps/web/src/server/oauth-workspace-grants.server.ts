import { ulid } from '@kylrix/protocol'
import { and, eq } from 'drizzle-orm'
import { db } from './db/client'
import { oauthWorkspaceGrant } from './db/schema'
import type { BearerAuth, OAuthWorkspaceGrant } from './pats'

const CREATE_TABLE_SQL = `CREATE TABLE IF NOT EXISTS oauth_workspace_grant (
  id TEXT PRIMARY KEY,
  client_id TEXT NOT NULL REFERENCES oauth_client(client_id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
  access_mode TEXT NOT NULL DEFAULT 'all',
  workspace_ids TEXT NOT NULL DEFAULT '[]',
  created_workspace_ids TEXT NOT NULL DEFAULT '[]',
  can_create_workspaces INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
)`

const CREATE_UNIQUE_INDEX_SQL = `CREATE UNIQUE INDEX IF NOT EXISTS oauthWorkspaceGrant_clientId_userId_uidx ON oauth_workspace_grant (client_id, user_id)`
const CREATE_USER_INDEX_SQL = `CREATE INDEX IF NOT EXISTS oauthWorkspaceGrant_userId_idx ON oauth_workspace_grant (user_id)`

const globalForGrantSchema = globalThis as unknown as {
  __kylrixOAuthWorkspaceGrantSchema?: Promise<void>
}

export function ensureOAuthWorkspaceGrantSchema(): Promise<void> {
  if (typeof window !== 'undefined') return Promise.resolve()
  if (!globalForGrantSchema.__kylrixOAuthWorkspaceGrantSchema) {
    const promise = (async () => {
      await db.$client.execute(CREATE_TABLE_SQL)
      await db.$client.execute(CREATE_UNIQUE_INDEX_SQL)
      await db.$client.execute(CREATE_USER_INDEX_SQL)
    })().catch((error) => {
      globalForGrantSchema.__kylrixOAuthWorkspaceGrantSchema = undefined
      throw error
    })
    globalForGrantSchema.__kylrixOAuthWorkspaceGrantSchema = promise
  }
  return globalForGrantSchema.__kylrixOAuthWorkspaceGrantSchema
}

export const DEFAULT_OAUTH_WORKSPACE_GRANT: OAuthWorkspaceGrant = {
  mode: 'all',
  workspaceIds: [],
  createdWorkspaceIds: [],
  canCreateWorkspaces: true,
}

function parseIds(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return Array.from(
      new Set(raw.filter((value): value is string => typeof value === 'string' && value.trim().length > 0)),
    )
  }
  if (typeof raw === 'string') {
    try {
      return parseIds(JSON.parse(raw))
    } catch {
      return []
    }
  }
  return []
}

function toGrant(row: typeof oauthWorkspaceGrant.$inferSelect): OAuthWorkspaceGrant {
  return {
    mode: row.accessMode === 'selected' ? 'selected' : 'all',
    workspaceIds: parseIds(row.workspaceIds),
    createdWorkspaceIds: parseIds(row.createdWorkspaceIds),
    canCreateWorkspaces: row.canCreateWorkspaces !== false,
  }
}

export async function loadOAuthWorkspaceGrant(
  userId: string,
  clientId: string,
): Promise<OAuthWorkspaceGrant | null> {
  if (!userId || !clientId) return null
  await ensureOAuthWorkspaceGrantSchema()
  const row = (
    await db
      .select()
      .from(oauthWorkspaceGrant)
      .where(
        and(
          eq(oauthWorkspaceGrant.userId, userId),
          eq(oauthWorkspaceGrant.clientId, clientId),
        ),
      )
      .limit(1)
  ).at(0)
  return row ? toGrant(row) : null
}

export async function saveOAuthWorkspaceGrant(input: {
  userId: string
  clientId: string
  mode: 'all' | 'selected'
  workspaceIds: readonly string[]
  canCreateWorkspaces: boolean
}): Promise<OAuthWorkspaceGrant> {
  await ensureOAuthWorkspaceGrantSchema()
  const now = new Date()
  const existing = (
    await db
      .select()
      .from(oauthWorkspaceGrant)
      .where(
        and(
          eq(oauthWorkspaceGrant.userId, input.userId),
          eq(oauthWorkspaceGrant.clientId, input.clientId),
        ),
      )
      .limit(1)
  ).at(0)
  const workspaceIds =
    input.mode === 'all' ? [] : Array.from(new Set(input.workspaceIds.filter(Boolean)))
  const createdWorkspaceIds = existing ? parseIds(existing.createdWorkspaceIds) : []
  const values = {
    userId: input.userId,
    clientId: input.clientId,
    accessMode: input.mode,
    workspaceIds: JSON.stringify(workspaceIds),
    createdWorkspaceIds: JSON.stringify(createdWorkspaceIds),
    canCreateWorkspaces: input.canCreateWorkspaces,
    updatedAt: now,
  }
  if (existing) {
    await db
      .update(oauthWorkspaceGrant)
      .set(values)
      .where(eq(oauthWorkspaceGrant.id, existing.id))
    return {
      mode: input.mode,
      workspaceIds,
      createdWorkspaceIds,
      canCreateWorkspaces: input.canCreateWorkspaces,
    }
  }
  await db.insert(oauthWorkspaceGrant).values({
    id: ulid(),
    ...values,
    createdAt: now,
  })
  return {
    mode: input.mode,
    workspaceIds,
    createdWorkspaceIds,
    canCreateWorkspaces: input.canCreateWorkspaces,
  }
}

export async function recordOAuthCreatedWorkspace(
  userId: string,
  clientId: string,
  workspaceId: string,
): Promise<void> {
  if (!userId || !clientId || !workspaceId) return
  try {
    await ensureOAuthWorkspaceGrantSchema()
    const row = (
      await db
        .select()
        .from(oauthWorkspaceGrant)
        .where(
          and(
            eq(oauthWorkspaceGrant.userId, userId),
            eq(oauthWorkspaceGrant.clientId, clientId),
          ),
        )
        .limit(1)
    ).at(0)
    if (!row || row.accessMode !== 'selected') return
    const existingIds = parseIds(row.createdWorkspaceIds)
    if (existingIds.includes(workspaceId)) return
    await db
      .update(oauthWorkspaceGrant)
      .set({
        createdWorkspaceIds: JSON.stringify([...existingIds, workspaceId]),
        updatedAt: new Date(),
      })
      .where(eq(oauthWorkspaceGrant.id, row.id))
  } catch {
    // Best effort: the workspace still belongs to the user; a failed grant
    // append must not roll back the workspace creation.
  }
}

export function oauthGrantAllowsWorkspace(
  grant: OAuthWorkspaceGrant | null | undefined,
  workspaceId: string | null | undefined,
): boolean {
  if (!grant || grant.mode === 'all') return true
  if (!workspaceId) return false
  return grant.workspaceIds.includes(workspaceId) || grant.createdWorkspaceIds.includes(workspaceId)
}

export function oauthGrantAllowedWorkspaceIds(
  grant: OAuthWorkspaceGrant | null | undefined,
): Set<string> | null {
  if (!grant || grant.mode === 'all') return null
  return new Set([...grant.workspaceIds, ...grant.createdWorkspaceIds])
}

export function oauthGrantCanAccessPersonal(
  grant: OAuthWorkspaceGrant | null | undefined,
  userId: string,
): boolean {
  return oauthGrantAllowsWorkspace(grant, userId)
}

export function oauthActorWorkspaceRestricted(
  actor: BearerAuth | null | undefined,
): boolean {
  return Boolean(actor?.kind === 'oauth' && actor.workspaceGrant?.mode === 'selected')
}

export function oauthActorAllowedWorkspaceIds(
  actor: BearerAuth | null | undefined,
): Set<string> | null {
  if (!oauthActorWorkspaceRestricted(actor)) return null
  return oauthGrantAllowedWorkspaceIds(actor?.workspaceGrant)
}

export function oauthActorAllowsWorkspace(
  actor: BearerAuth | null | undefined,
  workspaceId: string | null | undefined,
): boolean {
  if (!oauthActorWorkspaceRestricted(actor)) return true
  return oauthGrantAllowsWorkspace(actor?.workspaceGrant, workspaceId)
}

export function oauthActorCanCreateWorkspaces(
  actor: BearerAuth | null | undefined,
): boolean {
  if (actor?.kind !== 'oauth') return true
  if (!actor.workspaceGrant) return true
  return actor.workspaceGrant.canCreateWorkspaces !== false
}

export function oauthGrantAllowsResource(
  grant: OAuthWorkspaceGrant | null | undefined,
  resource: {
    type: string
    ownerId: string
    workspaceIds?: string[]
  },
  resourceId: string,
): boolean {
  if (!grant || grant.mode !== 'selected') return true
  if (resource.type === 'workspace') {
    return oauthGrantAllowsWorkspace(grant, resourceId)
  }
  const linked = (resource.workspaceIds ?? []).filter(Boolean)
  if (linked.length > 0) {
    return linked.some((workspaceId) => oauthGrantAllowsWorkspace(grant, workspaceId))
  }
  return oauthGrantAllowsWorkspace(grant, resource.ownerId)
}
