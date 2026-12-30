import { applyRemoteTrashChange } from './local-first/trash-cache'
import { applyRemoteObjectChange } from './local-first/remote-cache'
import { applyRemoteInboxChange } from './local-first/inbox-remote'
import { configuredRealtimeHost } from './deployment-mode'
import { canonicalRealtimePayload } from './realtime-signature'
import { getRealtimeAuth, pollRealtimeEvents } from '../server/realtime-feed'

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
const POLL_INTERVAL_MS = 60_000
const POLL_FAILURE_MAX_MS = 30_000
const SEEN_LIMIT = 400
const SIGNATURE_MAX_AGE_MS = 10 * 60 * 1000
const SIGNATURE_HEX = /^[0-9a-f]{64}$/i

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
  feed: 'feed',
  feeds: 'feed',
  feed_item: 'feed',
  feed_items: 'feed',
  post: 'feed',
  posts: 'feed',
  publication: 'feed',
  agent: 'agent',
  agent_session: 'agent',
  agent_sessions: 'agent',
  agentic_session: 'agent',
  agentic_sessions: 'agent',
  agentsession: 'agent',
  agentsessions: 'agent',
  agent_message: 'agent_message',
  agent_messages: 'agent_message',
  agent_session_message: 'agent_message',
  agent_session_messages: 'agent_message',
  agentic_session_message: 'agent_message',
  agentic_session_messages: 'agent_message',
  inbox: 'inbox',
  inboxes: 'inbox',
  conversation: 'inbox',
  conversations: 'inbox',
  inbox_conversation: 'inbox',
  inbox_conversations: 'inbox',
  inbox_message: 'inbox_message',
  inbox_messages: 'inbox_message',
  inbox_channel: 'inbox_channel',
  inbox_channels: 'inbox_channel',
  inbox_thread: 'inbox_thread',
  inbox_threads: 'inbox_thread',
  inbox_thread_message: 'inbox_thread_message',
  inbox_thread_messages: 'inbox_thread_message',
  inbox_draft: 'inbox_draft',
  inbox_drafts: 'inbox_draft',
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

function realtimeSocketUrl(room: string): string {
  const host = realtimeHost()
  if (!host || !room) return ''
  const local = host.startsWith('localhost') || host.startsWith('127.0.0.1')
  const protocol = local ? 'ws' : 'wss'
  return `${protocol}://${host}/room/${encodeURIComponent(room)}`
}

function hexToBytes(value: string): Uint8Array<ArrayBuffer> {
  const buffer = new ArrayBuffer(value.length / 2)
  const bytes = new Uint8Array(buffer)
  for (let index = 0; index < bytes.length; index += 1) {
    bytes[index] = Number.parseInt(value.slice(index * 2, index * 2 + 2), 16)
  }
  return bytes
}

async function importSigningKey(hex: string): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    'raw',
    hexToBytes(hex),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['verify'],
  )
}

async function verifySocketEvent(parsed: unknown, key: CryptoKey): Promise<boolean> {
  const message = asRecord(parsed)
  if (!message || message.sigVersion !== 1 || typeof message.sig !== 'string') return false
  if (!SIGNATURE_HEX.test(message.sig)) return false
  const kind = stringValue(message.kind)
  const action = stringValue(message.action)
  const id = stringValue(message.id) ?? stringValue(message.rowId)
  const timestamp = typeof message.timestamp === 'number' ? message.timestamp : null
  if (!kind || !action || !id || timestamp === null) return false
  if (!Number.isFinite(timestamp) || Math.abs(Date.now() - timestamp) > SIGNATURE_MAX_AGE_MS) {
    return false
  }
  const payload = asRecord(message.payload)
  const userId = stringValue(message.userId)
  const workspaceId = stringValue(message.workspaceId) ?? stringValue(message.projectId)
  const canonical = canonicalRealtimePayload({
    kind,
    action,
    id,
    timestamp,
    userId,
    workspaceId,
    payload,
  })
  try {
    return await crypto.subtle.verify(
      'HMAC',
      key,
      hexToBytes(message.sig),
      new TextEncoder().encode(canonical),
    )
  } catch {
    return false
  }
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

function dispatchRemote(detail: RemoteRealtimeDetail, viewerId: string | null): void {
  if (typeof window === 'undefined') return
  window.dispatchEvent(new CustomEvent<RemoteRealtimeDetail>('kylrix-remote-change', { detail }))
  void applyRemoteTrashChange(detail).catch(() => undefined)
  void applyRemoteObjectChange(detail).catch(() => undefined)
  void applyRemoteInboxChange(detail, viewerId).catch(() => undefined)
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
  let catchupRequested = false
  let cursor: number | null = null
  let announced = false
  let roomId = `user-${userId}`
  let verifyKey: CryptoKey | null = null
  let socketVerifyChain = Promise.resolve()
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
      seen.delete(seen.keys().next().value as string)
    }
    return false
  }

  const emitParsed = (parsed: unknown, viewerId: string | null) => {
    const detail = parseDetail(parsed)
    if (!detail) return
    if (seenBefore(parsed, detail)) return
    window.dispatchEvent(
      new CustomEvent('kylrix:realtime:message', {
        detail: { roomId, message: parsed },
      }),
    )
    dispatchRemote(detail, viewerId)
  }

  const isOffline = () => typeof navigator !== 'undefined' && navigator.onLine === false
  const isHidden = () => typeof document !== 'undefined' && document.hidden
  const isFocused = () =>
    typeof document === 'undefined' ||
    typeof document.hasFocus !== 'function' ||
    document.hasFocus()
  const isActiveTab = () => !isHidden() && isFocused()
  const socketIsOpen = () =>
    Boolean(socket && typeof WebSocket !== 'undefined' && socket.readyState === WebSocket.OPEN)

  const schedulePoll = (delay: number) => {
    if (
      closed ||
      pollTimer !== null ||
      isOffline() ||
      !isActiveTab() ||
      socketIsOpen()
    ) {
      return
    }
    pollTimer = window.setTimeout(() => {
      pollTimer = null
      void poll()
    }, delay)
  }

  const poll = async () => {
    if (closed || pollInFlight || isOffline() || !isActiveTab()) return
    pollInFlight = true
    try {
      const result = await pollRealtimeEvents({ data: { cursor } })
      if (isClosed()) return
      if (typeof result.cursor === 'number') cursor = result.cursor
      const events = result.events
      for (const event of events) emitParsed(event, userId)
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
      if (catchupRequested) {
        catchupRequested = false
        if (!isOffline() && isActiveTab()) void poll()
      }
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
      void open()
    }, delay)
  }

  const loadSocketAuth = async (): Promise<boolean> => {
    try {
      const auth = await getRealtimeAuth()
      if (closed || !auth) return false
      verifyKey = await importSigningKey(auth.signingKey)
      roomId = auth.room
      return true
    } catch {
      return false
    }
  }

  const open = async () => {
    if (closed) return
    if (isOffline()) return
    if (typeof WebSocket === 'undefined') return
    if (!verifyKey && !(await loadSocketAuth())) {
      scheduleReconnect()
      return
    }
    if (!verifyKey) return
    const signingKey = verifyKey
    try {
      const socketUrl = realtimeSocketUrl(roomId)
      if (!socketUrl) return
      const next = new WebSocket(socketUrl)
      socket = next
      next.onopen = () => {
        attempts = 0
        clearPoll()
        announceConnected()
        // One catch-up poll closes the gap between the initial REST poll and
        // the socket subscription. After that the live socket is authoritative.
        if (pollInFlight) catchupRequested = true
        else if (isActiveTab()) void poll()
      }
      next.onmessage = (event) => {
        if (typeof event.data !== 'string') return
        let parsed: unknown
        try {
          parsed = JSON.parse(event.data)
        } catch {
          return
        }
        // Preserve arrival order while WebCrypto verifies asynchronously.
        socketVerifyChain = socketVerifyChain
          .then(async () => {
            if (closed || !(await verifySocketEvent(parsed, signingKey))) return
            emitParsed(parsed, userId)
          })
          .catch(() => undefined)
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
        schedulePoll(POLL_INTERVAL_MS)
      }
    } catch {
      scheduleReconnect()
    }
  }

  const resume = () => {
    if (!isActiveTab()) return
    attempts = 0
    pollAttempts = 0
    resetAnnounced()
    clearPoll()
    if (!socket || socket.readyState === WebSocket.CLOSED || socket.readyState === WebSocket.CLOSING) {
      void open()
    }
    if (!socketIsOpen()) void poll()
  }
  const onOnline = () => {
    clearReconnect()
    clearPoll()
    attempts = 0
    pollAttempts = 0
    resetAnnounced()
    resume()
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
  const onVisible = () => {
    if (typeof document === 'undefined' || document.visibilityState !== 'visible') return
    resume()
  }
  const onFocus = () => {
    resume()
  }

  window.addEventListener('online', onOnline)
  window.addEventListener('offline', onOffline)
  window.addEventListener('focus', onFocus)
  document.addEventListener('visibilitychange', onVisible)
  if (isActiveTab()) {
    void open()
    void poll()
  }

  return () => {
    closed = true
    clearReconnect()
    clearPoll()
    window.removeEventListener('online', onOnline)
    window.removeEventListener('offline', onOffline)
    window.removeEventListener('focus', onFocus)
    document.removeEventListener('visibilitychange', onVisible)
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
