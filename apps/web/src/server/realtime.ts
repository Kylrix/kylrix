import { eq } from 'drizzle-orm'
import { configuredRealtimeHost } from '../lib/deployment-mode'
import { db } from './db/client'
import { workspaceMembers, workspaces } from './db/schema'

export type RealtimeAction = 'create' | 'update' | 'delete'

export type RealtimeBroadcastInput = {
  userId?: string | null
  kind: string
  rowId: string
  action: RealtimeAction
  payload?: Record<string, unknown>
  workspaceId?: string | null
  tableId?: string
}

const DEFAULT_REALTIME_HOST = 'realtime.kylrix.space'
const DEAD_HOSTS = new Set(['kylrix-party.kylrix.workers.dev'])
const BROADCAST_TIMEOUT_MS = 1_500
const FAILURE_COOLDOWN_MS = 30_000

let lastFailureAt = 0

function resolveRealtimeHost(): string {
  // Empty means realtime is disabled (self-host default): never phone home.
  return configuredRealtimeHost()
}

function roomFor(userId?: string | null): string {
  return userId ? `user-${userId}` : 'global'
}

async function broadcastRecipients(input: RealtimeBroadcastInput): Promise<string[]> {
  const ids = new Set<string>()
  if (input.userId) ids.add(input.userId)
  if (input.workspaceId) {
    try {
      const [members, ownerRows] = await Promise.all([
        db
          .select({ userId: workspaceMembers.userId })
          .from(workspaceMembers)
          .where(eq(workspaceMembers.workspaceId, input.workspaceId))
          .limit(500),
        db
          .select({ creatorId: workspaces.creatorId, ownerId: workspaces.ownerId })
          .from(workspaces)
          .where(eq(workspaces.id, input.workspaceId))
          .limit(1),
      ])
      for (const member of members) ids.add(member.userId)
      const owner = ownerRows.at(0)
      if (owner?.creatorId) ids.add(owner.creatorId)
      if (owner?.ownerId) ids.add(owner.ownerId)
    } catch {
      /* fall back to the acting user's room */
    }
  }
  return Array.from(ids)
}

export async function broadcastRealtimeEvent(input: RealtimeBroadcastInput): Promise<void> {
  if (typeof fetch !== 'function') return
  const now = Date.now()
  if (lastFailureAt > 0 && now - lastFailureAt < FAILURE_COOLDOWN_MS) return

  let host = resolveRealtimeHost()
  if (!host) return
  if (DEAD_HOSTS.has(host)) host = DEFAULT_REALTIME_HOST

  const normalized: Record<string, unknown> = {
    ...(input.payload ?? {}),
    $id: input.rowId,
    id: input.rowId,
    kind: input.kind,
  }
  if (input.workspaceId !== undefined) {
    normalized.workspaceId = input.workspaceId
    normalized.projectId = input.workspaceId
  }

  const tableId = input.tableId ?? input.kind
  const channels = Array.from(new Set([tableId, input.kind, `${tableId}:${input.rowId}`]))
  const events = Array.from(
    new Set([
      `${tableId}.${input.action}`,
      `${tableId}:${input.rowId}:${input.action}`,
      `${input.kind}.${input.action}`,
    ]),
  )

  const body = {
    type: input.action === 'delete' ? 'delete' : 'mutation',
    action: input.action,
    channel: tableId,
    kind: input.kind,
    id: input.rowId,
    rowId: input.rowId,
    userId: input.userId ?? null,
    projectId: input.workspaceId ?? null,
    workspaceId: input.workspaceId ?? null,
    events,
    channels,
    timestamp: now,
    payload: normalized,
    data: normalized,
  }

  const recipients = await broadcastRecipients(input)
  const rooms = recipients.length > 0 ? recipients.map((id) => roomFor(id)) : [roomFor(input.userId)]

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), BROADCAST_TIMEOUT_MS)
  const protocol = host.startsWith('localhost') || host.startsWith('127.0.0.1') ? 'http' : 'https'
  try {
    const results = await Promise.allSettled(
      rooms.map((room) =>
        fetch(`${protocol}://${host}/room/${encodeURIComponent(room)}`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(body),
          signal: controller.signal,
        }).then((response) => response.ok),
      ),
    )
    if (!results.some((result) => result.status === 'fulfilled' && result.value)) {
      lastFailureAt = Date.now()
    }
  } catch {
    lastFailureAt = Date.now()
  } finally {
    clearTimeout(timer)
  }
}
