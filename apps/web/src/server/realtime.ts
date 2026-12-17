import { configuredRealtimeHost } from '../lib/deployment-mode'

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

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), BROADCAST_TIMEOUT_MS)
  const protocol = host.startsWith('localhost') || host.startsWith('127.0.0.1') ? 'http' : 'https'
  try {
    const response = await fetch(
      `${protocol}://${host}/room/${encodeURIComponent(roomFor(input.userId))}`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
        signal: controller.signal,
      },
    )
    if (!response.ok) lastFailureAt = Date.now()
  } catch {
    lastFailureAt = Date.now()
  } finally {
    clearTimeout(timer)
  }
}
