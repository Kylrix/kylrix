import { applyRemoteTrashChange } from './local-first/trash-cache'
import { applyRemoteObjectChange } from './local-first/remote-cache'
import { configuredRealtimeHost } from './deployment-mode'
import { pollRealtimeEvents } from '../server/realtime-feed'

export type RemoteRealtimeAction = 'create' | 'update' | 'delete'

export type RemoteRealtimeDetail = {
  kind: string
  action: RemoteRealtimeAction
  id: string | null
  workspaceId: string | null
  payload: Record<string, unknown> | null
}

const DEAD_HOSTS = new Set(['kylrix-party.kylrix.workers.dev'])
const RECONNECT_MIN_MS = 1_000
const RECONNECT_MAX_MS = 15_000
const POLL_INTERVAL_MS = 1_500
const POLL_FAILURE_MAX_MS = 5_000
const SEEN_LIMIT = 400

const KIND_ALIASES: Record<string, string> = {
  note: 'idea',
  notes: 'idea',
  idea: 'idea',
  ideas: 'idea',
  goal: 'goal',
  goals: 'goal',
  task: 'goal',
  tasks: 'goal',
  event: 'event',
  events: 'event',
  form: 'form',
  forms: 'form',
  flow: 'flow',
  flows: 'flow',
  workflow: 'flow',
  workflows: 'flow',
  vault: 'vault',
  vault_item: 'vault',
  vault_items: 'vault',
  credential: 'vault',
  credentials: 'vault',
  secret: 'vault',
  secrets: 'vault',
  totp: 'totp',
  totp_secret: 'totp',
  totp_secrets: 'totp',
  totpsecrets: 'totp',
  agent: 'agent',
  agent_session: 'agent',
  agent_sessions: 'agent',
  agentic_session: 'agent',
  agentic_sessions: 'agent',
  agentsession: 'agent',
  agentsessions: 'agent',
  workspace: 'workspace',
  workspaces: 'workspace',
  project: 'workspace',
  projects: 'workspace',
  tag: 'tag',
  tags: 'tag',
  preferences: 'preferences',
  preference: 'preferences',
  user_preferences: 'preferences',
  user_preference: 'preferences',
  user_prefs: 'preferences',
  user_settings: 'preferences',
  settings: 'preferences',
}

export function normalizeRealtimeKind(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const key = value.trim().toLowerCase()
  if (!key) return null
  return KIND_ALIASES[key] ?? key
}

export function realtimeHost(): string {
  const host = configuredRealtimeHost()
  if (!host || DEAD_HOSTS.has(host)) return ''
  return host
}

function realtimeSocketUrl(userId: string): string {
  const host = realtimeHost()
  if (!host) return ''
  const local = host.startsWith('localhost') || host.startsWith('127.0.0.1')
  const protocol = local ? 'ws' : 'wss'
  return `${protocol}://${host}/room/${encodeURIComponent(`user-${userId}`)}`
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  return value as Record<string, unknown>
}

function stringValue(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value : null
}

function parseDetail(raw: unknown): RemoteRealtimeDetail | null {
  const message = asRecord(raw)
  if (!message) return null
  const payload =
    asRecord(message.payload) ?? asRecord(message.data) ?? asRecord(message)
  const nestedPayload = asRecord(message.payload) ?? asRecord(message.data)
  const kind = normalizeRealtimeKind(
    message.kind ??
      message.channel ??
      nestedPayload?.kind ??
      payload?.kind ??
      message.entityKind,
  )
  if (!kind) return null
  const id =
    stringValue(message.id) ??
    stringValue(message.rowId) ??
    stringValue(nestedPayload?.id) ??
    stringValue(payload?.id) ??
    stringValue(payload?.$id)
  const actionValue = stringValue(message.action) ?? stringValue(nestedPayload?.action)
  const action: RemoteRealtimeAction =
    message.type === 'delete' || actionValue === 'delete'
      ? 'delete'
      : actionValue === 'create'
        ? 'create'
        : 'update'
  const workspaceId =
    stringValue(message.workspaceId) ??
    stringValue(message.projectId) ??
    stringValue(nestedPayload?.workspaceId) ??
    stringValue(nestedPayload?.projectId) ??
    stringValue(payload?.workspaceId) ??
    stringValue(payload?.projectId)
  return { kind, action, id, workspaceId, payload: nestedPayload ?? payload }
}

function dispatchRemote(detail: RemoteRealtimeDetail): void {
  if (typeof window === 'undefined') return
  window.dispatchEvent(new CustomEvent<RemoteRealtimeDetail>('kylrix-remote-change', { detail }))
  void applyRemoteTrashChange(detail).catch(() => undefined)
  void applyRemoteObjectChange(detail).catch(() => undefined)
}

export function connectRealtime(userId: string | null): () => void {
  if (typeof window === 'undefined' || !userId) return () => {}

  let closed = false
  const isClosed = () => closed
  let socket: WebSocket | null = null
  let reconnectTimer: number | null = null
  let pollTimer: number | null = null
  let attempts = 0
  let pollAttempts = 0
  let pollInFlight = false
  let cursor: number | null = null
  let announced = false
  const seen = new Map<string, number>()

  const clearReconnect = () => {
    if (reconnectTimer !== null) {
      window.clearTimeout(reconnectTimer)
      reconnectTimer = null
    }
  }
  const clearPoll = () => {
    if (pollTimer !== null) {
      window.clearTimeout(pollTimer)
      pollTimer = null
    }
  }

  const roomId = `user-${userId}`

  const announceConnected = () => {
    if (announced) return
    announced = true
    window.dispatchEvent(
      new CustomEvent('kylrix:realtime:connected', {
        detail: { userId, roomId },
      }),
    )
  }
  const resetAnnounced = () => {
    announced = false
  }

  const seenBefore = (parsed: unknown, detail: RemoteRealtimeDetail): boolean => {
    const message = asRecord(parsed)
    const timestamp = typeof message?.timestamp === 'number' ? message.timestamp : null
    if (timestamp === null) return false
    const key = `${detail.kind}:${detail.id ?? ''}:${detail.action}:${timestamp}`
    if (seen.has(key)) return true
    seen.set(key, Date.now())
    if (seen.size > SEEN_LIMIT) {
      const oldest = seen.keys().next().value
      if (oldest !== undefined) seen.delete(oldest)
    }
    return false
  }

  const emitParsed = (parsed: unknown) => {
    const detail = parseDetail(parsed)
    if (!detail) return
    if (seenBefore(parsed, detail)) return
    window.dispatchEvent(
      new CustomEvent('kylrix:realtime:message', {
        detail: { roomId, message: parsed },
      }),
    )
    dispatchRemote(detail)
  }

  const isOffline = () => typeof navigator !== 'undefined' && navigator.onLine === false

  const schedulePoll = (delay: number) => {
    if (closed || pollTimer !== null || isOffline()) return
    pollTimer = window.setTimeout(() => {
      pollTimer = null
      void poll()
    }, delay)
  }

  const poll = async () => {
    if (closed || pollInFlight || isOffline()) return
    pollInFlight = true
    try {
      const result = await pollRealtimeEvents({ data: { cursor } })
      if (isClosed()) return
      if (typeof result?.cursor === 'number') cursor = result.cursor
      const events = Array.isArray(result?.events) ? result.events : []
      for (const event of events) emitParsed(event)
      pollAttempts = 0
      announceConnected()
      schedulePoll(POLL_INTERVAL_MS)
    } catch {
      if (isClosed()) return
      pollAttempts += 1
      resetAnnounced()
      schedulePoll(Math.min(POLL_FAILURE_MAX_MS, POLL_INTERVAL_MS * 2 ** Math.min(pollAttempts, 2)))
    } finally {
      pollInFlight = false
    }
  }

  const scheduleReconnect = () => {
    if (closed || reconnectTimer !== null) return
    if (isOffline()) return
    if (typeof WebSocket === 'undefined' || !realtimeHost()) return
    const delay = Math.min(RECONNECT_MAX_MS, RECONNECT_MIN_MS * 2 ** Math.min(attempts, 4))
    attempts += 1
    reconnectTimer = window.setTimeout(() => {
      reconnectTimer = null
      open()
    }, delay)
  }

  const open = () => {
    if (closed) return
    if (isOffline()) return
    if (typeof WebSocket === 'undefined') return
    try {
      const socketUrl = realtimeSocketUrl(userId)
      if (!socketUrl) return
      const next = new WebSocket(socketUrl)
      socket = next
      next.onopen = () => {
        attempts = 0
        announceConnected()
      }
      next.onmessage = (event) => {
        if (typeof event.data !== 'string') return
        let parsed: unknown
        try {
          parsed = JSON.parse(event.data)
        } catch {
          return
        }
        emitParsed(parsed)
      }
      next.onerror = () => {
        try {
          next.close()
        } catch {
          /* ignore */
        }
      }
      next.onclose = () => {
        if (socket === next) socket = null
        scheduleReconnect()
      }
    } catch {
      scheduleReconnect()
    }
  }

  const onOnline = () => {
    clearReconnect()
    clearPoll()
    attempts = 0
    pollAttempts = 0
    resetAnnounced()
    if (!socket || socket.readyState === WebSocket.CLOSED || socket.readyState === WebSocket.CLOSING) {
      open()
    }
    void poll()
  }
  const onOffline = () => {
    clearReconnect()
    clearPoll()
    resetAnnounced()
    if (socket) {
      try {
        socket.close()
      } catch {
        /* ignore */
      }
      socket = null
    }
  }

  window.addEventListener('online', onOnline)
  window.addEventListener('offline', onOffline)
  open()
  void poll()

  return () => {
    closed = true
    clearReconnect()
    clearPoll()
    window.removeEventListener('online', onOnline)
    window.removeEventListener('offline', onOffline)
    if (socket) {
      try {
        socket.close()
      } catch {
        /* ignore */
      }
      socket = null
    }
  }
}
