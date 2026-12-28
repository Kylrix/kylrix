import { createServerFn } from '@tanstack/react-start'
import type { JsonObject } from '../lib/json-value'
import { getRequestHeaders } from '@tanstack/react-start/server'
import { and, asc, desc, eq, gt, inArray, or } from 'drizzle-orm'
import { rawAuth } from './auth'
import { isUserLocked } from './account-lock-store'
import { db } from './db/client'
import { ensureRealtimeEventsSchema } from './db/migrate-realtime'
import { realtimeEvents, workspaceMembers, workspaces } from './db/schema'
import { realtimeRoomFor, realtimeSigningKey } from './realtime-secret'

const POLL_LIMIT = 250
const WORKSPACE_SCOPE_LIMIT = 1_000
const WORKSPACE_SCOPE_TTL_MS = 60_000
const WORKSPACE_SCOPE_CACHE_MAX = 2_000

const workspaceScopeCache = new Map<string, { ids: string[]; expiresAt: number }>()

async function workspaceScopeFor(userId: string): Promise<string[]> {
  const now = Date.now()
  const cached = workspaceScopeCache.get(userId)
  if (cached && cached.expiresAt > now) return cached.ids

  const [memberships, ownedWorkspaces] = await Promise.all([
    db
      .select({ workspaceId: workspaceMembers.workspaceId })
      .from(workspaceMembers)
      .where(eq(workspaceMembers.userId, userId))
      .limit(WORKSPACE_SCOPE_LIMIT),
    db
      .select({ id: workspaces.id })
      .from(workspaces)
      .where(or(eq(workspaces.creatorId, userId), eq(workspaces.ownerId, userId)))
      .limit(WORKSPACE_SCOPE_LIMIT),
  ])
  const ids = Array.from(
    new Set([
      ...memberships.map((row) => row.workspaceId).filter((id): id is string => Boolean(id)),
      ...ownedWorkspaces.map((row) => row.id).filter((id): id is string => Boolean(id)),
    ]),
  )
  if (workspaceScopeCache.size >= WORKSPACE_SCOPE_CACHE_MAX) {
    for (const [key, entry] of workspaceScopeCache) {
      if (entry.expiresAt <= now) workspaceScopeCache.delete(key)
    }
    if (workspaceScopeCache.size >= WORKSPACE_SCOPE_CACHE_MAX) workspaceScopeCache.clear()
  }
  workspaceScopeCache.set(userId, { ids, expiresAt: now + WORKSPACE_SCOPE_TTL_MS })
  return ids
}

export type PolledRealtimeEvent = {
  type: 'mutation' | 'delete'
  action: 'create' | 'update' | 'delete'
  channel: string
  kind: string
  id: string
  rowId: string
  workspaceId: string | null
  projectId: string | null
  tableId: string
  timestamp: number
  payload: JsonObject | null
  data: JsonObject | null
}

export type PollRealtimeResult = {
  cursor: number | null
  events: PolledRealtimeEvent[]
}

function parsePayload(raw: string | null): JsonObject | null {
  if (!raw) return null
  try {
    const value = JSON.parse(raw)
    if (!value || typeof value !== 'object' || Array.isArray(value)) return null
    return value as JsonObject
  } catch {
    return null
  }
}

export type RealtimeAuth = {
  room: string
  signingKey: string
}

export const __serverFn_getRealtimeAuth_handler = async (): Promise<RealtimeAuth | null> => {
    const session = await rawAuth!.api.getSession({ headers: getRequestHeaders() })
    if (!session) return null
    if (await isUserLocked(session.user.id)) return null
    return {
      room: realtimeRoomFor(session.user.id),
      signingKey: realtimeSigningKey(session.user.id),
    }
  }
export const getRealtimeAuth = createServerFn({ method: 'GET' }).handler(__serverFn_getRealtimeAuth_handler)

export const __serverFn_pollRealtimeEvents_validator = (input: { cursor?: number | null } | undefined) => {
    const raw = input?.cursor
    return {
      cursor:
        typeof raw === 'number' && Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : null,
    }
  }
export const __serverFn_pollRealtimeEvents_handler = async ({ data }: { data: ReturnType<typeof __serverFn_pollRealtimeEvents_validator> }): Promise<PollRealtimeResult> => {
    const session = await rawAuth!.api.getSession({ headers: getRequestHeaders() })
    if (!session) return { cursor: null, events: [] }
    const userId = session.user.id
    if (await isUserLocked(userId)) return { cursor: null, events: [] }

    await ensureRealtimeEventsSchema()

    // First poll establishes a cursor without replaying history.
    const cursor = data.cursor
    if (cursor === null) {
      const latest = await db
        .select({ seq: realtimeEvents.seq })
        .from(realtimeEvents)
        .orderBy(desc(realtimeEvents.seq))
        .limit(1)
      return { cursor: latest.at(0)?.seq ?? 0, events: [] }
    }

    const workspaceIds = await workspaceScopeFor(userId)
    const scope =
      workspaceIds.length > 0
        ? or(eq(realtimeEvents.userId, userId), inArray(realtimeEvents.workspaceId, workspaceIds))
        : eq(realtimeEvents.userId, userId)

    // Advance to the last delivered event only; a no-op poll stays a single
    // indexed read instead of also querying the global maximum seq.
    const rows = await db
      .select()
      .from(realtimeEvents)
      .where(and(gt(realtimeEvents.seq, cursor), scope))
      .orderBy(asc(realtimeEvents.seq))
      .limit(POLL_LIMIT)

    const lastSeq = rows.at(-1)?.seq
    const nextCursor = lastSeq ?? cursor

    const events = rows.map((row): PolledRealtimeEvent => {
      const payload = parsePayload(row.payload)
      const workspaceId =
        row.workspaceId ??
        (typeof payload?.workspaceId === 'string' ? payload.workspaceId : null) ??
        (typeof payload?.projectId === 'string' ? payload.projectId : null)
      const action: PolledRealtimeEvent['action'] =
        row.action === 'delete' ? 'delete' : row.action === 'create' ? 'create' : 'update'
      const tableId = row.tableId ?? row.kind
      return {
        type: action === 'delete' ? 'delete' : 'mutation',
        action,
        channel: tableId,
        kind: row.kind,
        id: row.rowId,
        rowId: row.rowId,
        workspaceId,
        projectId: workspaceId,
        tableId,
        timestamp: row.createdAt,
        payload,
        data: payload,
      }
    })

    return { cursor: nextCursor, events }
  }
export const pollRealtimeEvents = createServerFn({ method: 'GET' }).validator(__serverFn_pollRealtimeEvents_validator).handler(__serverFn_pollRealtimeEvents_handler)
