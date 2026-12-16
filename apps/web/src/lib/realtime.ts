import { applyRemoteTrashChange } from './local-first/trash-cache'
import { applyRemoteObjectChange } from './local-first/remote-cache'

export type RemoteRealtimeAction = 'create' | 'update' | 'delete'

export type RemoteRealtimeDetail = {
  kind: string
  action: RemoteRealtimeAction
  id: string | null
  workspaceId: string | null
  payload: Record<string, unknown> | null
}

const DEFAULT_REALTIME_HOST = 'realtime.kylrix.space'
const DEAD_HOSTS = new Set(['kylrix-party.kylrix.workers.dev'])
const RECONNECT_MIN_MS = 1_000
const RECONNECT_MAX_MS = 15_000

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
  let host = DEFAULT_REALTIME_HOST
  try {
    const env = import.meta.env as Record<string, string | undefined>
    host =
      env.VITE_REALTIME_HOST ||
      env.VITE_PARTYKIT_HOST ||
      env.VITE_PARTY_HOST ||
      DEFAULT_REALTIME_HOST
  } catch {
    host = DEFAULT_REALTIME_HOST
  }
  host = host
    .trim()
    .replace(/^https?:\/\//, '')
    .replace(/^wss?:\/\//, '')
    .replace(/\/.*$/, '')
    .replace(/:80$|:443$/, '')
  if (!host || DEAD_HOSTS.has(host)) return DEFAULT_REALTIME_HOST
  return host
}

function realtimeSocketUrl(userId: string): string {
  const host = realtimeHost()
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
  if (typeof window === 'undefined' || typeof WebSocket === 'undefined') return () => {}
  if (!userId) return () => {}

  let closed = false
  let socket: WebSocket | null = null
  let reconnectTimer: number | null = null
  let attempts = 0

  const clearReconnect = () => {
    if (reconnectTimer !== null) {
      window.clearTimeout(reconnectTimer)
      reconnectTimer = null
    }
  }

  const scheduleReconnect = () => {
    if (closed || reconnectTimer !== null) return
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return
    const delay = Math.min(RECONNECT_MAX_MS, RECONNECT_MIN_MS * 2 ** Math.min(attempts, 4))
    attempts += 1
    reconnectTimer = window.setTimeout(() => {
      reconnectTimer = null
      open()
    }, delay)
  }

  const open = () => {
    if (closed) return
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return
    try {
      const next = new WebSocket(realtimeSocketUrl(userId))
      socket = next
      next.onopen = () => {
        attempts = 0
        if (typeof window !== 'undefined') {
          window.dispatchEvent(
            new CustomEvent('kylrix:realtime:connected', {
              detail: { userId, roomId: `user-${userId}` },
            }),
          )
        }
      }
      next.onmessage = (event) => {
        if (typeof event.data !== 'string') return
        let parsed: unknown
        try {
          parsed = JSON.parse(event.data)
        } catch {
          return
        }
        const detail = parseDetail(parsed)
        if (!detail) return
        if (typeof window !== 'undefined') {
          window.dispatchEvent(
            new CustomEvent('kylrix:realtime:message', {
              detail: { roomId: `user-${userId}`, message: parsed },
            }),
          )
        }
        dispatchRemote(detail)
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
    if (!socket || socket.readyState === WebSocket.CLOSED || socket.readyState === WebSocket.CLOSING) {
      attempts = 0
      open()
    }
  }
  const onOffline = () => {
    clearReconnect()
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

  return () => {
    closed = true
    clearReconnect()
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
