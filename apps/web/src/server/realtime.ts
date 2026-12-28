import { AsyncLocalStorage } from 'node:async_hooks'
import { eq, lt } from 'drizzle-orm'
import { configuredRealtimeHost } from '../lib/deployment-mode'
import { db } from './db/client'
import { ensureRealtimeEventsSchema } from './db/migrate-realtime'
import { realtimeEvents, workspaceMembers, workspaces } from './db/schema'
import { realtimeRoomFor, signRealtimeEvent } from './realtime-secret'

export type RealtimeAction = 'create' | 'update' | 'delete'

export type RealtimeBroadcastInput = {
  userId?: string | null
  recipientIds?: string[]
  kind: string
  rowId: string
  action: RealtimeAction
  payload?: Record<string, unknown>
  workspaceId?: string | null
  tableId?: string
}

const DEFAULT_REALTIME_HOST = 'realtime.kylrix.tech'
const DEAD_HOSTS = new Set(['kylrix-party.kylrix.workers.dev'])
const BROADCAST_TIMEOUT_MS = 1_500
const FAILURE_COOLDOWN_MS = 30_000
const EVENT_TTL_MS = 24 * 60 * 60 * 1000
const PRUNE_INTERVAL_MS = 60_000

const SENSITIVE_KINDS = new Set([
  'vault',
  'vault_item',
  'vault_items',
  'passwords',
  'password',
  'credentials',
  'credential',
  'secret',
  'secrets',
  'totp',
  'totp_secret',
  'totp_secrets',
  'totpsecrets',
  'inbox_draft',
])
const SAFE_SENSITIVE_KEYS = new Set([
  'id',
  '$id',
  'kind',
  'workspaceId',
  'projectId',
  'isTrashed',
  'isTrash',
  'isDeleted',
  'deletedAt',
  'restored',
  'purged',
  'updatedAt',
  'createdAt',
])

let lastFailureAt = 0
let lastPruneAt = 0

type BackgroundRunner = (promise: Promise<unknown>) => void
const backgroundContext = new AsyncLocalStorage<BackgroundRunner>()

export function withBackgroundContext<T>(
  waitUntil: ((promise: Promise<unknown>) => void) | undefined,
  task: () => T,
): T {
  if (!waitUntil) return task()
  const runner: BackgroundRunner = (promise) => {
    try {
      waitUntil(promise)
    } catch {
      void promise.catch(() => undefined)
    }
  }
  return backgroundContext.run(runner, task)
}

function scheduleBackground(promise: Promise<unknown>): void {
  const handled = promise.catch(() => undefined)
  const runner = backgroundContext.getStore()
  if (runner) {
    runner(handled)
    return
  }
}

export function scheduleBackgroundTask(promise: Promise<unknown>): void {
  scheduleBackground(promise)
}

function resolveRealtimeHost(): string {
  // Empty means realtime is disabled (self-host default): never phone home.
  return configuredRealtimeHost()
}

function roomForRecipient(userId?: string | null): string {
  return userId ? realtimeRoomFor(userId) : 'global'
}

function durablePayload(input: RealtimeBroadcastInput, normalized: Record<string, unknown>) {
  if (!SENSITIVE_KINDS.has(input.kind.toLowerCase())) return normalized
  const safe: Record<string, unknown> = {}
  for (const key of SAFE_SENSITIVE_KEYS) {
    if (key in normalized) safe[key] = normalized[key]
  }
  return safe
}

async function broadcastRecipients(input: RealtimeBroadcastInput): Promise<string[]> {
  const ids = new Set<string>()
  if (input.userId) ids.add(input.userId)
  if (input.recipientIds) {
    for (const id of input.recipientIds) {
      if (id) ids.add(id)
    }
  }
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

async function persistRealtimeEvent(
  input: RealtimeBroadcastInput,
  normalized: Record<string, unknown>,
  tableId: string,
  now: number,
): Promise<void> {
  const payload = durablePayload(input, normalized)
  const serialized = JSON.stringify(payload)
  const explicitRecipients = input.recipientIds
    ? Array.from(new Set(input.recipientIds.filter((id) => Boolean(id))))
    : null

  let rows: Array<{
    userId: string | null
    kind: string
    rowId: string
    action: string
    workspaceId: string | null
    tableId: string
    payload: string | null
    createdAt: number
  }> = []

  if (explicitRecipients) {
    // Direct rows target exactly these users (including members being removed).
    // Routing stays null so the removed user gets this event but no future ones.
    rows = explicitRecipients.map((userId) => ({
      userId,
      kind: input.kind,
      rowId: input.rowId,
      action: input.action,
      workspaceId: null,
      tableId,
      payload: serialized,
      createdAt: now,
    }))
  } else if (input.userId || input.workspaceId) {
    rows = [
      {
        userId: input.userId ?? null,
        kind: input.kind,
        rowId: input.rowId,
        action: input.action,
        workspaceId: input.workspaceId ?? null,
        tableId,
        payload: serialized,
        createdAt: now,
      },
    ]
  }

  if (rows.length === 0) return

  await ensureRealtimeEventsSchema()
  await db.insert(realtimeEvents).values(rows)

  if (now - lastPruneAt >= PRUNE_INTERVAL_MS) {
    lastPruneAt = now
    scheduleBackground(
      db
        .delete(realtimeEvents)
        .where(lt(realtimeEvents.createdAt, now - EVENT_TTL_MS))
        .catch(() => undefined),
    )
  }
}

async function pushRealtimeEvent(
  input: RealtimeBroadcastInput,
  normalized: Record<string, unknown>,
  tableId: string,
  now: number,
): Promise<void> {
  if (typeof fetch !== 'function') return
  if (lastFailureAt > 0 && now - lastFailureAt < FAILURE_COOLDOWN_MS) return

  let host = resolveRealtimeHost()
  if (!host) return
  if (DEAD_HOSTS.has(host)) host = DEFAULT_REALTIME_HOST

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
  const signingFields = {
    kind: input.kind,
    action: input.action,
    id: input.rowId,
    timestamp: now,
    userId: input.userId ?? null,
    workspaceId: input.workspaceId ?? null,
    payload: normalized,
  }
  const targets =
    recipients.length > 0
      ? recipients.map((id) => ({
          room: roomForRecipient(id),
          body: {
            ...body,
            sigVersion: 1,
            sig: signRealtimeEvent(id, signingFields),
          },
        }))
      : [{ room: roomForRecipient(input.userId), body }]

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), BROADCAST_TIMEOUT_MS)
  const protocol = host.startsWith('localhost') || host.startsWith('127.0.0.1') ? 'http' : 'https'
  try {
    const results = await Promise.allSettled(
      targets.map(({ room, body: signedBody }) =>
        fetch(`${protocol}://${host}/room/${encodeURIComponent(room)}`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(signedBody),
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

export async function broadcastRealtimeEvent(input: RealtimeBroadcastInput): Promise<void> {
  const now = Date.now()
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
  const persist = async () => {
    try {
      await persistRealtimeEvent(input, normalized, tableId, now)
    } catch (error) {
      console.warn(
        '[realtime] Failed to persist event:',
        error instanceof Error ? error.message : error,
      )
    }
  }

  // Keep durable fan-out and relay pushes off the mutation response path when
  // Cloudflare waitUntil is available; otherwise await persistence as before.
  const runner = backgroundContext.getStore()
  if (runner) {
    const work = (async () => {
      await persist()
      await pushRealtimeEvent(input, normalized, tableId, now)
    })().catch(() => undefined)
    runner(work)
    return
  }

  await persist()
  void pushRealtimeEvent(input, normalized, tableId, now).catch(() => undefined)
}
