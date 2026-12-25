import { createServerFn } from '@tanstack/react-start'
import { getRequestHeaders } from '@tanstack/react-start/server'
import { and, desc, eq, inArray, isNull, like, or, sql } from 'drizzle-orm'
import type { SQL } from 'drizzle-orm'
import { auth } from './auth'
import { resolveUserAvatars } from './avatars'
import { db } from './db/client'
import {
  agenticSessions,
  events,
  forms,
  goals,
  ideas,
  totpSecrets,
  user,
  vaultItems,
  workflows,
  workspaceMembers,
  workspaceObjects,
  workspaces,
} from './db/schema'
import { getPersonalWorkspaceGrants, getWorkspaceCapabilities } from './workspaces.server'
import { ensureGoalEncryptionSchema } from './db/migrate-workspaces'
import { normalizeUserQueryTokens, queryUserDirectory, toIsoTimestamp } from './user-search.server'
import { queryAgentDirectory } from './agent-identity.server'

export type SearchHitKind =
  | 'idea'
  | 'goal'
  | 'event'
  | 'form'
  | 'flow'
  | 'agent_session'
  | 'vault'
  | 'totp'
  | 'user'
  | 'agent'

export type SearchHit = {
  kind: SearchHitKind
  id: string
  title: string
  snippet: string
  updatedAt: string
  workspaceId?: string | null
  ownerId?: string | null
  score?: number
  workspaceIds?: string[]
  username?: string | null
  image?: string | null
  isSelf?: boolean
  isAgent?: boolean
  isStandalone?: boolean
  agentType?: string | null
}

export type SearchResponse = {
  hits: SearchHit[]
  hasMore: boolean
}

export type SearchUserCacheRow = {
  kind: 'user' | 'agent'
  id: string
  name: string
  username: string | null
  image: string | null
  workspaceIds: string[]
  workspaceNames: string[]
  updatedAt: string
  isSelf: boolean
  isAgent?: boolean
  ownerId?: string | null
  isStandalone?: boolean
  agentType?: string | null
}

type SearchUserAggregate = SearchUserCacheRow

const DEFAULT_LIMIT = 24
const MAX_LIMIT = 50
const MAX_OFFSET = 200
const MAX_FETCH_PER_KIND = 260
const USER_DIRECTORY_LIMIT = 1000
const WORKSPACE_JOIN_FETCH_LIMIT = 1500

async function currentUserId(): Promise<string | null> {
  const session = await auth.api.getSession({ headers: getRequestHeaders() })
  return session?.user.id ?? null
}

function queryTokens(raw: string): string[] {
  return raw
    .trim()
    .split(/\s+/)
    .map((token) => token.trim())
    .filter(Boolean)
    .slice(0, 6)
}

function snippetOf(text: string | null | undefined, tokens: string[]): string {
  if (!text) return ''
  const normalized = text.replace(/\s+/g, ' ').trim()
  if (!normalized) return ''
  const lower = normalized.toLowerCase()
  let at = -1
  for (const token of tokens) {
    const index = lower.indexOf(token.toLowerCase())
    if (index >= 0 && (at === -1 || index < at)) at = index
  }
  if (at <= 0) return normalized.slice(0, 140)
  return `…${normalized.slice(Math.max(0, at - 40), at + 88)}`
}

function relevanceOf(hit: Omit<SearchHit, 'score'>, query: string, tokens: string[]): number {
  const title = hit.title.toLowerCase()
  const body = `${hit.snippet} ${hit.kind}`.toLowerCase()
  const needle = query.toLowerCase()
  let score = 0
  if (title === needle) score += 120
  else if (title.startsWith(needle)) score += 70
  else if (title.includes(needle)) score += 40
  if (hit.kind === 'user' || hit.kind === 'agent') {
    const username = (hit.username ?? '').toLowerCase()
    const handle = needle.replace(/^@+/, '')
    if (username && handle) {
      if (username === handle) score += 180
      else if (username.startsWith(handle)) score += 90
      else if (username.includes(handle)) score += 50
    }
  }
  for (const token of tokens) {
    const lower = token.toLowerCase()
    if (title.includes(lower)) score += 12
    if (body.includes(lower)) score += 2
  }
  return score
}

function parseRecord(raw: string | null | undefined): Record<string, unknown> {
  if (!raw) return {}
  try {
    const parsed: unknown = JSON.parse(raw)
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>
    }
  } catch {
    /* malformed metadata */
  }
  return {}
}

function metadataString(meta: Record<string, unknown>, key: string): string | null {
  const value = meta[key]
  return typeof value === 'string' && value.trim() ? value.trim() : null
}

function flowWorkspaceFromMetadata(raw: string | null | undefined): string | null {
  const meta = parseRecord(raw)
  const direct = meta.workspaceId ?? meta.projectId
  return typeof direct === 'string' && direct.trim() ? direct.trim() : null
}

function tokensMatchValues(tokens: string[], values: Array<string | null | undefined>): boolean {
  if (tokens.length === 0) return true
  const haystack = values
    .filter((value): value is string => typeof value === 'string' && value.length > 0)
    .join(' ')
    .toLowerCase()
  return tokens.every((token) => haystack.includes(token.toLowerCase()))
}

async function loadWorkspaceJoinMap(
  kinds: string[],
  workspaceIds: string[],
): Promise<Map<string, string[]>> {
  const map = new Map<string, string[]>()
  if (workspaceIds.length === 0 || kinds.length === 0) return map
  const rows = await db
    .select({
      entityId: workspaceObjects.entityId,
      workspaceId: workspaceObjects.workspaceId,
    })
    .from(workspaceObjects)
    .where(
      and(
        inArray(workspaceObjects.workspaceId, workspaceIds),
        inArray(workspaceObjects.entityKind, kinds),
      ),
    )
    .limit(WORKSPACE_JOIN_FETCH_LIMIT)
  for (const row of rows) {
    const list = map.get(row.entityId) ?? []
    if (!list.includes(row.workspaceId)) list.push(row.workspaceId)
    map.set(row.entityId, list)
  }
  return map
}

async function loadWorkspaceJoinMapByEntity(
  kinds: string[],
  entityIds: string[],
): Promise<Map<string, string[]>> {
  const map = new Map<string, string[]>()
  const rows = await db
    .select({
      entityId: workspaceObjects.entityId,
      workspaceId: workspaceObjects.workspaceId,
    })
    .from(workspaceObjects)
    .where(
      and(
        inArray(workspaceObjects.entityId, entityIds),
        inArray(workspaceObjects.entityKind, kinds),
      ),
    )
    .limit(WORKSPACE_JOIN_FETCH_LIMIT)
  for (const row of rows) {
    const list = map.get(row.entityId) ?? []
    if (!list.includes(row.workspaceId)) list.push(row.workspaceId)
    map.set(row.entityId, list)
  }
  return map
}

async function loadSearchUsers(
  userId: string,
  options: {
    workspaceIds: string[]
    requestedWorkspaceId: string | null
    tokens: string[]
  },
): Promise<SearchUserAggregate[]> {
  const accessibleIds = Array.from(
    new Set(
      options.requestedWorkspaceId
        ? options.workspaceIds.filter((id) => id === options.requestedWorkspaceId)
        : options.workspaceIds,
    ),
  )
  const userTokens = normalizeUserQueryTokens(options.tokens.join(' '))
  if (options.tokens.length > 0 && userTokens.length === 0) return []

  const tokenConditions = userTokens.map((token) => {
    const pattern = `%${token}%`
    return or(
      like(user.name, pattern),
      like(user.username, pattern),
      like(user.displayUsername, pattern),
    )
  })

  const directoryPromise =
    options.tokens.length > 0 && !options.requestedWorkspaceId
      ? queryUserDirectory({ tokens: userTokens, fetchLimit: MAX_FETCH_PER_KIND })
      : Promise.resolve([])
  const agentPromise = !options.requestedWorkspaceId
    ? queryAgentDirectory(
        userTokens.join(' '),
        options.tokens.length > 0 ? MAX_FETCH_PER_KIND : 60,
      ).catch(() => [])
    : Promise.resolve([])

  const [workspaceRows, memberRows, selfRow, directoryRows, agentRows] = await Promise.all([
    db
      .select({ id: workspaces.id, name: workspaces.name })
      .from(workspaces)
      .where(inArray(workspaces.id, accessibleIds))
      .limit(500),
    db
      .select({
        userId: workspaceMembers.userId,
        workspaceId: workspaceMembers.workspaceId,
        name: user.name,
        username: user.username,
        image: user.image,
        updatedAt: sql<unknown>`${user.updatedAt}`,
      })
      .from(workspaceMembers)
      .innerJoin(user, eq(user.id, workspaceMembers.userId))
      .where(
        and(
          inArray(workspaceMembers.workspaceId, accessibleIds),
          ...tokenConditions,
        ),
      )
      .limit(USER_DIRECTORY_LIMIT),
    db
      .select({
        id: user.id,
        name: user.name,
        username: user.username,
        image: user.image,
        updatedAt: sql<unknown>`${user.updatedAt}`,
      })
      .from(user)
      .where(eq(user.id, userId))
      .limit(1),
    directoryPromise,
    agentPromise,
  ])

  const workspaceNameById = new Map(workspaceRows.map((row) => [row.id, row.name]))
  const usersById = new Map<string, SearchUserAggregate>()

  const upsert = (input: {
    id: string
    kind?: 'user' | 'agent'
    name: string
    username: string | null
    image: string | null
    updatedAt: string
    workspaceId?: string
    ownerId?: string | null
    isStandalone?: boolean
    agentType?: string | null
  }) => {
    let entry = usersById.get(input.id)
    if (!entry) {
      entry = {
        kind: input.kind ?? 'user',
        id: input.id,
        name: (input.name || input.username || 'Kylrix user').trim(),
        username: input.username ?? null,
        image: input.image ?? null,
        workspaceIds: [],
        workspaceNames: [],
        updatedAt: input.updatedAt,
        isSelf: input.id === userId,
        ...(input.kind === 'agent'
          ? {
              isAgent: true,
              ownerId: input.ownerId ?? null,
              isStandalone: Boolean(input.isStandalone),
              agentType: input.agentType ?? null,
            }
          : {}),
      }
      usersById.set(input.id, entry)
    } else if (input.updatedAt && input.updatedAt > entry.updatedAt) {
      entry.updatedAt = input.updatedAt
    }
    if (input.workspaceId && !entry.workspaceIds.includes(input.workspaceId)) {
      entry.workspaceIds.push(input.workspaceId)
      const name = workspaceNameById.get(input.workspaceId)
      if (name && !entry.workspaceNames.includes(name)) entry.workspaceNames.push(name)
    }
  }

  for (const row of directoryRows) {
    upsert({
      id: row.id,
      kind: 'user',
      name: row.name,
      username: row.username ?? row.profileUsername ?? row.displayUsername ?? null,
      image: row.image ?? row.profileAvatar ?? null,
      updatedAt: toIsoTimestamp(row.updatedAt),
    })
  }

  for (const row of agentRows) {
    upsert({
      id: row.id,
      kind: 'agent',
      name: row.name,
      username: row.username,
      image: row.avatarUrl,
      updatedAt: row.updatedAt,
      ownerId: row.ownerId,
      isStandalone: row.isStandalone,
      agentType: row.agentType,
    })
  }

  for (const row of memberRows) {
    upsert({
      id: row.userId,
      name: row.name,
      username: row.username ?? null,
      image: row.image ?? null,
      updatedAt: toIsoTimestamp(row.updatedAt),
      workspaceId: row.workspaceId,
    })
  }

  const self = selfRow.at(0)
  if (
    self &&
    !usersById.has(self.id) &&
    tokensMatchValues(userTokens, [self.name, self.username])
  ) {
    for (const workspaceId of accessibleIds) {
      upsert({
        id: self.id,
        name: self.name,
        username: self.username ?? null,
        image: self.image ?? null,
        updatedAt: toIsoTimestamp(self.updatedAt),
        workspaceId,
      })
    }
  }

  const humanIds = Array.from(usersById.values())
    .filter((entry) => entry.kind !== 'agent')
    .map((entry) => entry.id)
  const avatars = await resolveUserAvatars(humanIds)
  for (const entry of usersById.values()) {
    if (entry.kind !== 'agent') entry.image = avatars.get(entry.id) ?? entry.image ?? null
  }

  return Array.from(usersById.values()).sort((a, b) => {
    if (a.isSelf !== b.isSelf) return a.isSelf ? -1 : 1
    return a.name.localeCompare(b.name)
  })
}

export const __serverFn_listSearchUsers_handler = async (): Promise<SearchUserCacheRow[]> => {
    const userId = await currentUserId()
    if (!userId) return []
    const capabilities = await getWorkspaceCapabilities(userId)
    const personal = await getPersonalWorkspaceGrants(userId)
    const workspaceIds = Array.from(
      new Set([...capabilities.readIds, ...personal.readOwnerIds, userId]),
    )
    return loadSearchUsers(userId, {
      workspaceIds,
      requestedWorkspaceId: null,
      tokens: [],
    })
  }
export const listSearchUsers = createServerFn({ method: 'GET' }).handler(__serverFn_listSearchUsers_handler)

export const __serverFn_searchAll_validator = (input: {
      query?: string
      workspaceId?: string | null
      offset?: number
      limit?: number
    }) => ({
      query: String(input.query ?? '').trim().slice(0, 80),
      workspaceId:
        typeof input.workspaceId === 'string' && input.workspaceId.trim()
          ? input.workspaceId.trim().slice(0, 200)
          : null,
      offset: Math.max(
        0,
        Math.min(MAX_OFFSET, Number.isFinite(Number(input.offset)) ? Math.floor(Number(input.offset)) : 0),
      ),
      limit: Math.max(
        1,
        Math.min(
          MAX_LIMIT,
          Number.isFinite(Number(input.limit)) ? Math.floor(Number(input.limit)) : DEFAULT_LIMIT,
        ),
      ),
    })
export const __serverFn_searchAll_handler = async ({ data }: { data: ReturnType<typeof __serverFn_searchAll_validator> }): Promise<SearchResponse> => {
    if (data.query.length < 2) return { hits: [], hasMore: false }
    const userId = await currentUserId()
    if (!userId) return { hits: [], hasMore: false }

    const tokens = queryTokens(data.query)
    const patterns = tokens.map((token) => `%${token}%`)
    await ensureGoalEncryptionSchema()

    const capabilities = await getWorkspaceCapabilities(userId)
    const personal = await getPersonalWorkspaceGrants(userId)
    const personalOwners = personal.readOwnerIds.filter((id) => id !== userId)
    const workspaceIds = capabilities.readIds
    const keychainIds = new Set(capabilities.keychainIds)
    const readableWorkspaceIds = new Set([...capabilities.readIds, ...personal.readOwnerIds, userId])

    const requestedWorkspaceId = data.workspaceId
    if (requestedWorkspaceId && !readableWorkspaceIds.has(requestedWorkspaceId)) {
      return { hits: [], hasMore: false }
    }
    const personalRequested = requestedWorkspaceId
      ? personal.readOwnerIds.includes(requestedWorkspaceId) || requestedWorkspaceId === userId
      : false
    const scopedPersonalOwner = personalRequested ? requestedWorkspaceId : null
    const realRequested =
      requestedWorkspaceId && !personalRequested ? requestedWorkspaceId : null

    const { offset, limit } = data
    const fetchLimit = Math.min(MAX_FETCH_PER_KIND, offset + limit + 1)
    const hits: SearchHit[] = []

    const ideaScopeParts = []
    if (scopedPersonalOwner) {
      ideaScopeParts.push(and(isNull(ideas.workspaceId), eq(ideas.userId, scopedPersonalOwner))!)
      ideaScopeParts.push(eq(ideas.workspaceId, scopedPersonalOwner))
    } else if (realRequested) {
      ideaScopeParts.push(eq(ideas.workspaceId, realRequested))
    } else {
      ideaScopeParts.push(eq(ideas.userId, userId))
      if (workspaceIds.length > 0) ideaScopeParts.push(inArray(ideas.workspaceId, workspaceIds))
      if (personalOwners.length > 0) {
        ideaScopeParts.push(and(isNull(ideas.workspaceId), inArray(ideas.userId, personalOwners))!)
      }
    }
    const ideaScope = ideaScopeParts.length > 1 ? or(...ideaScopeParts) : ideaScopeParts[0]
    const ideaRows = (
      await db
        .select({
          id: ideas.id,
          title: ideas.title,
          content: ideas.content,
          summary: ideas.summary,
          tags: ideas.tags,
          category: ideas.category,
          format: ideas.format,
          userId: ideas.userId,
          isEncrypted: ideas.isEncrypted,
          updatedAt: ideas.updatedAt,
          workspaceId: ideas.workspaceId,
        })
        .from(ideas)
        .where(and(ideaScope, eq(ideas.isTrashed, false)))
        .orderBy(desc(ideas.updatedAt))
        .limit(MAX_FETCH_PER_KIND)
    ).filter((row) =>
      tokensMatchValues(tokens, [row.title, row.content, row.summary, row.tags, row.category, row.format]),
    )

    for (const row of ideaRows) {
      if (row.workspaceId) {
        if (!readableWorkspaceIds.has(row.workspaceId)) continue
        if (row.isEncrypted && !keychainIds.has(row.workspaceId)) continue
      } else if (row.userId !== userId) {
        if (!personalOwners.includes(row.userId) || (row.isEncrypted && !keychainIds.has(row.userId))) continue
      }
      hits.push({
        kind: 'idea',
        id: row.id,
        title: row.isEncrypted ? 'Encrypted idea' : row.title || 'Untitled idea',
        snippet: row.isEncrypted
          ? 'Unlock in a Kylrix app to read this idea.'
          : snippetOf(row.summary || row.content, tokens),
        updatedAt: row.updatedAt,
        workspaceId: row.workspaceId,
        ownerId: row.userId,
      })
    }

    const goalScopeParts = []
    if (scopedPersonalOwner) {
      goalScopeParts.push(and(isNull(goals.workspaceId), eq(goals.userId, scopedPersonalOwner))!)
      goalScopeParts.push(eq(goals.workspaceId, scopedPersonalOwner))
    } else if (realRequested) {
      goalScopeParts.push(eq(goals.workspaceId, realRequested))
    } else {
      goalScopeParts.push(eq(goals.userId, userId))
      if (workspaceIds.length > 0) goalScopeParts.push(inArray(goals.workspaceId, workspaceIds))
      if (personalOwners.length > 0) {
        goalScopeParts.push(and(isNull(goals.workspaceId), inArray(goals.userId, personalOwners))!)
      }
    }
    const goalScope = goalScopeParts.length > 1 ? or(...goalScopeParts) : goalScopeParts[0]
    const goalRows = (
      await db
        .select({
          id: goals.id,
          title: goals.title,
          description: goals.description,
          tags: goals.tags,
          status: goals.status,
          priority: goals.priority,
          userId: goals.userId,
          isEncrypted: goals.isEncrypted,
          updatedAt: goals.updatedAt,
          workspaceId: goals.workspaceId,
        })
        .from(goals)
        .where(and(goalScope, eq(goals.isTrashed, false)))
        .orderBy(desc(goals.updatedAt))
        .limit(MAX_FETCH_PER_KIND)
    ).filter((row) =>
      tokensMatchValues(tokens, [row.title, row.description, row.tags, row.status, row.priority]),
    )

    for (const row of goalRows) {
      if (row.workspaceId) {
        if (!readableWorkspaceIds.has(row.workspaceId)) continue
        if (row.isEncrypted && !keychainIds.has(row.workspaceId)) continue
      } else if (row.userId !== userId) {
        if (!personalOwners.includes(row.userId) || (row.isEncrypted && !keychainIds.has(row.userId))) continue
      }
      const snippet = snippetOf(row.description, tokens)
      hits.push({
        kind: 'goal',
        id: row.id,
        title: row.isEncrypted ? 'Encrypted goal' : row.title || 'Untitled goal',
        snippet: row.isEncrypted
          ? 'Unlock in a Kylrix app to read this goal.'
          : snippet || (row.status ? `Status: ${row.status.replace('_', ' ')}` : ''),
        updatedAt: row.updatedAt,
        workspaceId: row.workspaceId,
        ownerId: row.userId,
      })
    }

    const eventScopeParts = []
    if (scopedPersonalOwner) {
      eventScopeParts.push(and(isNull(events.workspaceId), eq(events.creatorId, scopedPersonalOwner))!)
      eventScopeParts.push(eq(events.workspaceId, scopedPersonalOwner))
    } else if (realRequested) {
      eventScopeParts.push(eq(events.workspaceId, realRequested))
    } else {
      eventScopeParts.push(eq(events.creatorId, userId))
      if (workspaceIds.length > 0) eventScopeParts.push(inArray(events.workspaceId, workspaceIds))
      if (personalOwners.length > 0) {
        eventScopeParts.push(and(isNull(events.workspaceId), inArray(events.creatorId, personalOwners))!)
      }
    }
    const eventScope = eventScopeParts.length > 1 ? or(...eventScopeParts) : eventScopeParts[0]
    const eventRows = (
      await db
        .select({
          id: events.id,
          creatorId: events.creatorId,
          title: events.title,
          description: events.description,
          location: events.location,
          meetingUrl: events.meetingUrl,
          status: events.status,
          startTime: events.startTime,
          updatedAt: events.updatedAt,
          workspaceId: events.workspaceId,
        })
        .from(events)
        .where(
          and(
            eventScope,
            eq(events.isDeleted, false),
            eq(events.isTrash, false),
          ),
        )
        .orderBy(desc(events.updatedAt))
        .limit(MAX_FETCH_PER_KIND)
    ).filter((row) =>
      tokensMatchValues(tokens, [row.title, row.description, row.location, row.meetingUrl, row.status]),
    )

    for (const row of eventRows) {
      if (row.workspaceId && !readableWorkspaceIds.has(row.workspaceId)) continue
      if (!row.workspaceId && row.creatorId !== userId && !personalOwners.includes(row.creatorId)) continue
      hits.push({
        kind: 'event',
        id: row.id,
        title: row.title || 'Untitled event',
        snippet: snippetOf(row.description, tokens) || row.location || `Starts ${row.startTime}`,
        updatedAt: row.updatedAt,
        workspaceId: row.workspaceId,
        ownerId: row.creatorId,
      })
    }

    const formScopeParts = []
    if (scopedPersonalOwner) {
      formScopeParts.push(and(isNull(forms.workspaceId), eq(forms.userId, scopedPersonalOwner))!)
      formScopeParts.push(eq(forms.workspaceId, scopedPersonalOwner))
    } else if (realRequested) {
      formScopeParts.push(eq(forms.workspaceId, realRequested))
    } else {
      formScopeParts.push(eq(forms.userId, userId))
      if (workspaceIds.length > 0) formScopeParts.push(inArray(forms.workspaceId, workspaceIds))
      if (personalOwners.length > 0) {
        formScopeParts.push(and(isNull(forms.workspaceId), inArray(forms.userId, personalOwners))!)
      }
    }
    const formScope = formScopeParts.length > 1 ? or(...formScopeParts) : formScopeParts[0]
    const formRows = (
      await db
        .select({
          id: forms.id,
          userId: forms.userId,
          title: forms.title,
          description: forms.description,
          fields: forms.fields,
          schemaJson: forms.schemaJson,
          updatedAt: forms.updatedAt,
          workspaceId: forms.workspaceId,
        })
        .from(forms)
        .where(and(formScope, eq(forms.isTrash, false)))
        .orderBy(desc(forms.updatedAt))
        .limit(MAX_FETCH_PER_KIND)
    ).filter((row) =>
      tokensMatchValues(tokens, [row.title, row.description, row.fields, row.schemaJson]),
    )

    for (const row of formRows) {
      if (row.workspaceId && !readableWorkspaceIds.has(row.workspaceId)) continue
      if (!row.workspaceId && row.userId !== userId && !personalOwners.includes(row.userId)) continue
      hits.push({
        kind: 'form',
        id: row.id,
        title: row.title || 'Untitled form',
        snippet: snippetOf(row.description, tokens),
        updatedAt: row.updatedAt,
        workspaceId: row.workspaceId,
        ownerId: row.userId,
      })
    }

    const flowJoinMap = requestedWorkspaceId
      ? await loadWorkspaceJoinMap(['flow', 'flows', 'workflow', 'workflows'], [requestedWorkspaceId])
      : new Map<string, string[]>()
    const flowRows = (
      await db
        .select({
          id: workflows.id,
          ownerId: workflows.ownerId,
          name: workflows.name,
          description: workflows.description,
          niche: workflows.niche,
          flowKind: workflows.flowKind,
          steps: workflows.steps,
          triggers: workflows.triggers,
          reviewStatus: workflows.reviewStatus,
          metadata: workflows.metadata,
          updatedAt: workflows.updatedAt,
          createdAt: workflows.createdAt,
        })
        .from(workflows)
        .where(
          and(
            eq(workflows.ownerId, userId),
            eq(workflows.isTrash, false),
          ),
        )
        .orderBy(desc(workflows.updatedAt))
        .limit(MAX_FETCH_PER_KIND)
    ).filter((row) =>
      tokensMatchValues(tokens, [
        row.name,
        row.description,
        row.niche,
        row.flowKind,
        row.steps,
        row.triggers,
      ]),
    )

    for (const row of flowRows) {
      const metaWorkspaceId = flowWorkspaceFromMetadata(row.metadata)
      const joined = requestedWorkspaceId
        ? Boolean(flowJoinMap.get(row.id)?.includes(requestedWorkspaceId))
        : false
      if (scopedPersonalOwner) {
        const matches = metaWorkspaceId
          ? metaWorkspaceId === scopedPersonalOwner
          : row.ownerId === scopedPersonalOwner
        if (!matches && !joined) continue
      } else if (realRequested) {
        if (metaWorkspaceId !== realRequested && !joined) continue
      } else {
        if (metaWorkspaceId && !readableWorkspaceIds.has(metaWorkspaceId)) continue
      }
      hits.push({
        kind: 'flow',
        id: row.id,
        title: row.name || 'Untitled flow',
        snippet: snippetOf(row.description, tokens) || row.flowKind || '',
        updatedAt: row.updatedAt ?? row.createdAt ?? '',
        workspaceId: metaWorkspaceId ?? (realRequested && joined ? realRequested : null),
        ownerId: row.ownerId,
      })
    }

    let sessionScope = eq(agenticSessions.userId, userId)
    if (scopedPersonalOwner) {
      const personalMatch = or(
        eq(agenticSessions.workspaceId, scopedPersonalOwner),
        and(isNull(agenticSessions.workspaceId), eq(agenticSessions.userId, scopedPersonalOwner)),
      )!
      sessionScope = and(eq(agenticSessions.userId, userId), personalMatch)!
    } else if (realRequested) {
      sessionScope = and(
        eq(agenticSessions.userId, userId),
        eq(agenticSessions.workspaceId, realRequested),
      )!
    }
    const sessionRows = (
      await db
        .select({
          id: agenticSessions.id,
          userId: agenticSessions.userId,
          title: agenticSessions.sessionTitle,
          harness: agenticSessions.harness,
          status: agenticSessions.status,
          targetType: agenticSessions.targetType,
          targetId: agenticSessions.targetId,
          updatedAt: agenticSessions.updatedAt,
          workspaceId: agenticSessions.workspaceId,
        })
        .from(agenticSessions)
        .where(
          and(
            sessionScope,
            eq(agenticSessions.isTrash, false),
          ),
        )
        .orderBy(desc(agenticSessions.updatedAt))
        .limit(MAX_FETCH_PER_KIND)
    ).filter((row) =>
      tokensMatchValues(tokens, [
        row.title,
        row.harness,
        row.status,
        row.targetType,
        row.targetId,
      ]),
    )

    for (const row of sessionRows) {
      if (row.workspaceId && !readableWorkspaceIds.has(row.workspaceId)) continue
      if (!row.workspaceId && row.userId !== userId) continue
      hits.push({
        kind: 'agent_session',
        id: row.id,
        title: row.title || 'Untitled session',
        snippet: row.harness ?? (row.status ? `Status: ${row.status}` : ''),
        updatedAt: row.updatedAt ?? '',
        workspaceId: row.workspaceId,
        ownerId: row.userId,
      })
    }

    const personalKeychainOwners = personal.keychainOwnerIds.filter((id) => id !== userId)
    const vaultJoinKinds = ['credential', 'secret', 'vault']
    const vaultJoinMap = await loadWorkspaceJoinMap(
      vaultJoinKinds,
      requestedWorkspaceId ? [requestedWorkspaceId] : capabilities.keychainIds,
    )
    let vaultScope: SQL | undefined
    let vaultAllowed = true
    if (realRequested) {
      vaultAllowed = keychainIds.has(realRequested)
      if (vaultAllowed) {
        const joinIds = Array.from(vaultJoinMap.entries())
          .filter(([, list]) => list.includes(realRequested))
          .map(([entityId]) => entityId)
        const parts = [eq(vaultItems.workspaceId, realRequested)]
        if (joinIds.length > 0) parts.push(inArray(vaultItems.id, joinIds))
        vaultScope = parts.length > 1 ? or(...parts) : parts[0]
      }
    } else if (scopedPersonalOwner) {
      vaultAllowed =
        scopedPersonalOwner === userId || personal.keychainOwnerIds.includes(scopedPersonalOwner)
      if (vaultAllowed) {
        const joinIds = Array.from(vaultJoinMap.entries())
          .filter(([, list]) => list.includes(scopedPersonalOwner))
          .map(([entityId]) => entityId)
        const legacy = and(
          isNull(vaultItems.workspaceId),
          eq(vaultItems.userId, scopedPersonalOwner),
        )!
        const parts = [legacy, eq(vaultItems.workspaceId, scopedPersonalOwner)]
        if (joinIds.length > 0) parts.push(inArray(vaultItems.id, joinIds))
        vaultScope = or(...parts)
      }
    } else {
      const joinIds = Array.from(vaultJoinMap.keys())
      const parts = [eq(vaultItems.userId, userId)]
      if (keychainIds.size > 0) parts.push(inArray(vaultItems.workspaceId, Array.from(keychainIds)))
      if (joinIds.length > 0) parts.push(inArray(vaultItems.id, joinIds))
      if (personalKeychainOwners.length > 0) {
        parts.push(
          and(
            isNull(vaultItems.workspaceId),
            inArray(vaultItems.userId, personalKeychainOwners),
          )!,
        )
      }
      vaultScope = parts.length > 1 ? or(...parts) : parts[0]
    }

    if (vaultAllowed && vaultScope) {
      const vaultTokenConditions = patterns.map((pattern) =>
        or(
          like(vaultItems.title, pattern),
          like(vaultItems.username, pattern),
          like(vaultItems.url, pattern),
        ),
      )
      const vaultRows = await db
        .select({
          id: vaultItems.id,
          userId: vaultItems.userId,
          title: vaultItems.title,
          username: vaultItems.username,
          url: vaultItems.url,
          updatedAt: vaultItems.updatedAt,
          workspaceId: vaultItems.workspaceId,
        })
        .from(vaultItems)
        .where(
          and(
            vaultScope,
            eq(vaultItems.isTrashed, false),
            ...vaultTokenConditions,
          ),
        )
        .orderBy(desc(vaultItems.updatedAt))
        .limit(fetchLimit)
      for (const row of vaultRows) {
        const joinWorkspaces = vaultJoinMap.get(row.id) ?? []
        if (row.workspaceId && !keychainIds.has(row.workspaceId)) continue
        if (
          !row.workspaceId &&
          joinWorkspaces.length > 0 &&
          !joinWorkspaces.some((id) => keychainIds.has(id))
        ) {
          continue
        }
        const workspaceId = row.workspaceId ?? (requestedWorkspaceId && joinWorkspaces.includes(requestedWorkspaceId) ? requestedWorkspaceId : joinWorkspaces[0] ?? null)
        const workspaceIdsList = Array.from(
          new Set(
            [row.workspaceId, ...joinWorkspaces].filter((value): value is string => Boolean(value)),
          ),
        )
        hits.push({
          kind: 'vault',
          id: row.id,
          title: row.title || 'Untitled vault item',
          snippet: [row.username, row.url].filter(Boolean).join(' · ') || 'Vault item',
          updatedAt: row.updatedAt,
          workspaceId,
          ownerId: row.userId,
          ...(workspaceIdsList.length > 0 ? { workspaceIds: workspaceIdsList } : {}),
        })
      }
    }

    const totpJoinMap = await loadWorkspaceJoinMap(['totp'], Array.from(readableWorkspaceIds))
    const totpTokenConditions = patterns.map((pattern) =>
      or(like(totpSecrets.account, pattern), like(totpSecrets.metadata, pattern)),
    )
    const totpEntityLinks = async (entityIds: string[]) =>
      loadWorkspaceJoinMapByEntity(['totp'], entityIds)
    let totpScope: SQL | undefined
    let totpAllowed = true
    let totpInheritedIds = new Set<string>()
    let totpScopedPersonalOwner: string | null = null
    if (realRequested) {
      totpAllowed = keychainIds.has(realRequested)
      if (totpAllowed) {
        const joinIds = Array.from(totpJoinMap.entries())
          .filter(([, list]) => list.includes(realRequested))
          .map(([entityId]) => entityId)
        if (joinIds.length === 0) totpAllowed = false
        else totpScope = inArray(totpSecrets.id, joinIds)
      }
    } else if (scopedPersonalOwner) {
      totpAllowed =
        scopedPersonalOwner === userId || personal.keychainOwnerIds.includes(scopedPersonalOwner)
      if (totpAllowed) {
        totpScopedPersonalOwner = scopedPersonalOwner
        const joinIds = Array.from(totpJoinMap.entries())
          .filter(([, list]) => list.includes(scopedPersonalOwner))
          .map(([entityId]) => entityId)
        const parts = [eq(totpSecrets.userId, scopedPersonalOwner)]
        if (joinIds.length > 0) parts.push(inArray(totpSecrets.id, joinIds))
        totpScope = parts.length > 1 ? or(...parts) : parts[0]
      }
    } else {
      const sharedJoinIds = Array.from(totpJoinMap.entries())
        .filter(([, list]) => list.some((ws) => keychainIds.has(ws)))
        .map(([entityId]) => entityId)
      const parts = [eq(totpSecrets.userId, userId)]
      if (sharedJoinIds.length > 0) parts.push(inArray(totpSecrets.id, sharedJoinIds))
      if (personalKeychainOwners.length > 0) {
        const candidates = await db
          .select({ id: totpSecrets.id })
          .from(totpSecrets)
          .where(
            and(
              inArray(totpSecrets.userId, personalKeychainOwners),
              eq(totpSecrets.isTrashed, false),
              ...totpTokenConditions,
            ),
          )
          .limit(MAX_FETCH_PER_KIND)
        const candidateIds = candidates.map((row) => row.id)
        if (candidateIds.length > 0) {
          const candidateLinks = await totpEntityLinks(candidateIds)
          const inherited = candidateIds.filter((id) => (candidateLinks.get(id)?.length ?? 0) === 0)
          totpInheritedIds = new Set(inherited)
          if (inherited.length > 0) parts.push(inArray(totpSecrets.id, inherited))
        }
      }
      totpScope = parts.length > 1 ? or(...parts) : parts[0]
    }

    if (totpAllowed && totpScope) {
      const totpRows = await db
        .select({
          id: totpSecrets.id,
          userId: totpSecrets.userId,
          account: totpSecrets.account,
          metadata: totpSecrets.metadata,
          createdAt: totpSecrets.createdAt,
        })
        .from(totpSecrets)
        .where(
          and(
            totpScope,
            eq(totpSecrets.isTrashed, false),
            ...totpTokenConditions,
          ),
        )
        .orderBy(desc(totpSecrets.createdAt))
        .limit(totpJoinMap.size > 0 ? MAX_FETCH_PER_KIND : fetchLimit)

      const allLinks: Map<string, string[]> =
        totpRows.length > 0
          ? await totpEntityLinks(totpRows.map((row) => row.id))
          : new Map<string, string[]>()
      for (const row of totpRows) {
        const joinedWorkspaces = totpJoinMap.get(row.id) ?? []
        const rowLinkWorkspaces = allLinks.get(row.id) ?? []
        if (
          rowLinkWorkspaces.length > 0 &&
          !rowLinkWorkspaces.some((id) => keychainIds.has(id))
        ) {
          continue
        }
        const ownMeta = parseRecord(row.metadata)
        const attachedWorkspace = metadataString(ownMeta, 'workspaceId')
        if (
          row.userId === userId &&
          rowLinkWorkspaces.length === 0 &&
          attachedWorkspace &&
          !keychainIds.has(attachedWorkspace)
        ) {
          continue
        }
        if (totpScopedPersonalOwner) {
          const owner = totpScopedPersonalOwner
          const belongsToPersonal =
            rowLinkWorkspaces.includes(owner) ||
            (row.userId === owner && rowLinkWorkspaces.length === 0)
          if (!belongsToPersonal) continue
        }
        const meta = parseRecord(row.metadata)
        const issuer = metadataString(meta, 'issuer')
        const accountName = metadataString(meta, 'accountName')
        const account = row.account || accountName || 'Authenticator'
        const title = issuer || accountName || account
        const inheritedOwner =
          totpInheritedIds.has(row.id) && personalKeychainOwners.includes(row.userId)
            ? row.userId
            : null
        const workspaceIdsList = Array.from(
          new Set(
            [
              ...joinedWorkspaces,
              ...(inheritedOwner ? [inheritedOwner] : []),
            ].filter((value): value is string => Boolean(value)),
          ),
        )
        hits.push({
          kind: 'totp',
          id: row.id,
          title,
          snippet: [accountName, account].filter(Boolean).join(' · '),
          updatedAt: metadataString(meta, 'updatedAt') ?? row.createdAt,
          workspaceId:
            requestedWorkspaceId ??
            workspaceIdsList.at(0) ??
            null,
          ownerId: row.userId,
          ...(workspaceIdsList.length > 0 ? { workspaceIds: workspaceIdsList } : {}),
        })
      }
    }

    const userWorkspaceIds = requestedWorkspaceId
      ? [requestedWorkspaceId]
      : Array.from(new Set([...capabilities.readIds, ...personal.readOwnerIds, userId]))
    const userEntries = await loadSearchUsers(userId, {
      workspaceIds: userWorkspaceIds,
      requestedWorkspaceId,
      tokens,
    })
    for (const entry of userEntries) {
      const handle = entry.username ? `@${entry.username}` : ''
      if (entry.kind === 'agent') {
        hits.push({
          kind: 'agent',
          id: entry.id,
          title: entry.name,
          snippet:
            [handle, entry.agentType || 'Agent', entry.isStandalone ? 'Standalone' : '']
              .filter(Boolean)
              .join(' · ') || 'Agent',
          updatedAt: entry.updatedAt,
          workspaceId: requestedWorkspaceId,
          ownerId: entry.ownerId ?? entry.id,
          username: entry.username,
          image: entry.image,
          isAgent: true,
          isStandalone: entry.isStandalone,
          agentType: entry.agentType ?? null,
          ...(entry.workspaceIds.length > 0 ? { workspaceIds: entry.workspaceIds } : {}),
        })
        continue
      }
      hits.push({
        kind: 'user',
        id: entry.id,
        title: entry.name,
        snippet:
          [handle, entry.isSelf ? 'You' : '', entry.workspaceNames.slice(0, 2).join(', ')]
            .filter(Boolean)
            .join(' · ') || 'Kylrix user',
        updatedAt: entry.updatedAt,
        workspaceId: requestedWorkspaceId,
        ownerId: entry.id,
        username: entry.username,
        image: entry.image,
        isSelf: entry.isSelf,
        ...(entry.workspaceIds.length > 0 ? { workspaceIds: entry.workspaceIds } : {}),
      })
    }

    const scored = hits
      .map((hit) => ({
        ...hit,
        score: relevanceOf(hit, data.query, tokens),
      }))
      .sort(
        (a, b) =>
          b.score - a.score ||
          String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')),
      )
    const page = scored.slice(offset, offset + limit)
    const hasMore = scored.length > offset + limit
    return { hits: page, hasMore }
  }
export const searchAll = createServerFn({ method: 'GET' }).validator(__serverFn_searchAll_validator).handler(__serverFn_searchAll_handler)
