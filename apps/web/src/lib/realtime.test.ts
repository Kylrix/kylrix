// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  applyRemoteTrashChange: vi.fn(async () => undefined),
  applyRemoteObjectChange: vi.fn(async () => undefined),
  configuredRealtimeHost: vi.fn(() => ''),
  getRealtimeAuth: vi.fn(),
  pollRealtimeEvents: vi.fn(),
  importKey: vi.fn(),
  verify: vi.fn(),
}))

vi.mock('./local-first/trash-cache', () => ({
  applyRemoteTrashChange: mocks.applyRemoteTrashChange,
}))
vi.mock('./local-first/remote-cache', () => ({
  applyRemoteObjectChange: mocks.applyRemoteObjectChange,
}))
vi.mock('./deployment-mode', () => ({
  configuredRealtimeHost: mocks.configuredRealtimeHost,
}))
vi.mock('../server/realtime-feed', () => ({
  getRealtimeAuth: mocks.getRealtimeAuth,
  pollRealtimeEvents: mocks.pollRealtimeEvents,
}))

import { canonicalRealtimePayload } from './realtime-signature'
import { connectRealtime, normalizeRealtimeKind, realtimeHost } from './realtime'

const NOW = new Date('2026-03-01T12:00:00.000Z')
const NOW_MS = NOW.getTime()
const SIGNING_HEX = 'ab'.repeat(32)
const SIGNING_BYTES = new Uint8Array(32).fill(0xab)

let sockets: FakeWebSocket[] = []
let cleanups: Array<() => void> = []
let wsFailures = 0
let online = true

class FakeWebSocket {
  static CONNECTING = 0
  static OPEN = 1
  static CLOSING = 2
  static CLOSED = 3

  url: string
  readyState = FakeWebSocket.CONNECTING
  onopen: (() => void) | null = null
  onmessage: ((event: { data: unknown }) => void) | null = null
  onerror: (() => void) | null = null
  onclose: (() => void) | null = null
  close = vi.fn(() => {
    this.readyState = FakeWebSocket.CLOSED
  })

  constructor(url: string) {
    if (wsFailures > 0) {
      wsFailures -= 1
      throw new Error('websocket failed')
    }
    this.url = url
    sockets.push(this)
  }
}

async function flush() {
  for (let index = 0; index < 20; index += 1) await Promise.resolve()
}

function pending<T = never>(): Promise<T> {
  return new Promise<T>(() => undefined)
}

function deferred<T>() {
  let resolve: (value: T) => void = () => undefined
  let reject: (reason: unknown) => void = () => undefined
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

function capture<T = CustomEvent>(type: string): T[] {
  const events: T[] = []
  const handler = (event: Event) => events.push(event as T)
  window.addEventListener(type, handler)
  cleanups.push(() => window.removeEventListener(type, handler))
  return events
}

function connect(userId: string | null = 'user-1') {
  const stop = connectRealtime(userId)
  cleanups.push(stop)
  return stop
}

async function connectSocket(options: { room?: string; userId?: string } = {}) {
  mocks.configuredRealtimeHost.mockReturnValue('realtime.kylrix.space')
  mocks.getRealtimeAuth.mockResolvedValue({
    room: options.room ?? 'room-1',
    signingKey: SIGNING_HEX,
  })
  mocks.pollRealtimeEvents.mockReturnValue(pending())
  const stop = connect(options.userId ?? 'user-1')
  await flush()
  return { stop, socket: sockets[sockets.length - 1] }
}

function signedMessage(overrides: Record<string, unknown> = {}) {
  return {
    sigVersion: 1,
    sig: 'cd'.repeat(32),
    kind: 'ideas',
    action: 'update',
    id: 'idea-1',
    timestamp: NOW_MS,
    userId: 'user-1',
    workspaceId: 'ws-1',
    payload: { title: 'Updated' },
    ...overrides,
  }
}

beforeEach(() => {
  vi.resetAllMocks()
  vi.useFakeTimers()
  vi.setSystemTime(NOW)
  sockets = []
  cleanups = []
  wsFailures = 0
  online = true
  Object.defineProperty(navigator, 'onLine', {
    configurable: true,
    get: () => online,
  })
  vi.stubGlobal('WebSocket', FakeWebSocket)
  vi.stubGlobal('crypto', {
    subtle: {
      importKey: mocks.importKey,
      verify: mocks.verify,
    },
  })
  mocks.applyRemoteTrashChange.mockResolvedValue(undefined)
  mocks.applyRemoteObjectChange.mockResolvedValue(undefined)
  mocks.configuredRealtimeHost.mockReturnValue('')
  mocks.getRealtimeAuth.mockResolvedValue(null)
  mocks.pollRealtimeEvents.mockReturnValue(pending())
  mocks.importKey.mockResolvedValue({ key: 'signing-key' })
  mocks.verify.mockResolvedValue(true)
})

afterEach(() => {
  for (const cleanupFn of cleanups.splice(0)) cleanupFn()
  vi.clearAllTimers()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('normalizeRealtimeKind', () => {
  it('normalizes aliases and unknown kinds', () => {
    const aliases: Array<[string, string]> = [
      ['note', 'idea'],
      ['notes', 'idea'],
      ['idea', 'idea'],
      ['ideas', 'idea'],
      ['goal', 'goal'],
      ['goals', 'goal'],
      ['task', 'goal'],
      ['tasks', 'goal'],
      ['event', 'event'],
      ['events', 'event'],
      ['form', 'form'],
      ['forms', 'form'],
      ['flow', 'flow'],
      ['flows', 'flow'],
      ['workflow', 'flow'],
      ['workflows', 'flow'],
      ['vault', 'vault'],
      ['vault_item', 'vault'],
      ['vault_items', 'vault'],
      ['credential', 'vault'],
      ['credentials', 'vault'],
      ['secret', 'vault'],
      ['secrets', 'vault'],
      ['totp', 'totp'],
      ['totp_secret', 'totp'],
      ['totp_secrets', 'totp'],
      ['totpsecrets', 'totp'],
      ['agent', 'agent'],
      ['agent_session', 'agent'],
      ['agent_sessions', 'agent'],
      ['agentic_session', 'agent'],
      ['agentic_sessions', 'agent'],
      ['agentsession', 'agent'],
      ['agentsessions', 'agent'],
      ['workspace', 'workspace'],
      ['workspaces', 'workspace'],
      ['project', 'workspace'],
      ['projects', 'workspace'],
      ['tag', 'tag'],
      ['tags', 'tag'],
      ['preferences', 'preferences'],
      ['preference', 'preferences'],
      ['user_preferences', 'preferences'],
      ['user_preference', 'preferences'],
      ['user_prefs', 'preferences'],
      ['user_settings', 'preferences'],
      ['settings', 'preferences'],
    ]
    for (const [input, expected] of aliases) {
      expect(normalizeRealtimeKind(input), input).toBe(expected)
    }
    expect(normalizeRealtimeKind('  NOTES  ')).toBe('idea')
    expect(normalizeRealtimeKind('Custom_Kind')).toBe('custom_kind')
    expect(normalizeRealtimeKind('')).toBeNull()
    expect(normalizeRealtimeKind('   ')).toBeNull()
    expect(normalizeRealtimeKind(null)).toBeNull()
    expect(normalizeRealtimeKind(123)).toBeNull()
  })
})

describe('realtimeHost', () => {
  it('returns configured hosts except known dead hosts', () => {
    mocks.configuredRealtimeHost.mockReturnValueOnce('')
    expect(realtimeHost()).toBe('')

    mocks.configuredRealtimeHost.mockReturnValueOnce('kylrix-party.kylrix.workers.dev')
    expect(realtimeHost()).toBe('')

    mocks.configuredRealtimeHost.mockReturnValueOnce('realtime.kylrix.space')
    expect(realtimeHost()).toBe('realtime.kylrix.space')
  })
})

describe('connectRealtime parsing and polling', () => {
  it('is a no-op outside the browser or without a user id', () => {
    vi.stubGlobal('window', undefined)
    try {
      const stop = connectRealtime('user-1')
      expect(typeof stop).toBe('function')
      stop()
    } finally {
      vi.unstubAllGlobals()
    }
    expect(mocks.pollRealtimeEvents).not.toHaveBeenCalled()
    expect(mocks.getRealtimeAuth).not.toHaveBeenCalled()

    const stopNull = connectRealtime(null)
    const stopEmpty = connectRealtime('')
    stopNull()
    stopEmpty()
    expect(mocks.pollRealtimeEvents).not.toHaveBeenCalled()
  })

  it('parses polled events, dispatches remote updates, and advances the cursor', async () => {
    const messages = capture<CustomEvent>('kylrix:realtime:message')
    const remotes = capture<CustomEvent>('kylrix-remote-change')
    const connected = capture<CustomEvent>('kylrix:realtime:connected')

    const events = [
      {
        kind: 'notes',
        action: 'create',
        id: 'idea-1',
        workspaceId: 'ws-1',
        timestamp: NOW_MS,
        payload: { title: 'Hello', workspaceId: 'ws-payload' },
      },
      {
        channel: 'goals',
        type: 'delete',
        rowId: 'goal-1',
        projectId: 'ws-2',
        data: { id: 'ignored', action: 'update', workspaceId: 'ws-data' },
      },
      {
        entityKind: 'workflows',
        payload: { id: 'flow-1', action: 'create', projectId: 'ws-flow' },
      },
      {
        kind: 'agent',
        action: 'delete',
        id: 'agent-1',
      },
      {
        channel: 'tasks',
        data: { $id: 'goal-2', action: 'update' },
      },
      {
        kind: 'ideas',
        id: '  ',
        workspaceId: '  ',
        projectId: '  ',
        payload: { id: 'idea-2', workspaceId: 'ws-3' },
      },
      {
        kind: 'ideas',
        payload: { id: 'idea-3', workspaceId: 'ws-payload-wins' },
        data: { id: 'idea-ignored', workspaceId: 'ws-data-loses' },
      },
      { kind: 'ideas' },
      null,
      [],
      'string-event',
      { action: 'update', id: 'no-kind' },
    ]

    mocks.pollRealtimeEvents
      .mockResolvedValueOnce({ cursor: 10, events })
      .mockResolvedValueOnce({ events: [] })
      .mockResolvedValueOnce({ cursor: 25, events: [] })
      .mockResolvedValueOnce({ cursor: 25, events: [] })

    connect()
    await flush()

    expect(mocks.pollRealtimeEvents).toHaveBeenCalledTimes(1)
    expect(mocks.pollRealtimeEvents).toHaveBeenCalledWith({ data: { cursor: null } })
    expect(messages).toHaveLength(8)
    expect(messages[0].detail).toEqual({
      roomId: 'user-user-1',
      message: events[0],
    })
    expect(remotes.map((event) => event.detail)).toEqual([
      {
        kind: 'idea',
        action: 'create',
        id: 'idea-1',
        workspaceId: 'ws-1',
        payload: events[0].payload,
      },
      {
        kind: 'goal',
        action: 'delete',
        id: 'goal-1',
        workspaceId: 'ws-2',
        payload: {
          id: 'ignored',
          action: 'update',
          workspaceId: 'ws-data',
        },
      },
      {
        kind: 'flow',
        action: 'create',
        id: 'flow-1',
        workspaceId: 'ws-flow',
        payload: events[2].payload,
      },
      {
        kind: 'agent',
        action: 'delete',
        id: 'agent-1',
        workspaceId: null,
        payload: events[3],
      },
      {
        kind: 'goal',
        action: 'update',
        id: 'goal-2',
        workspaceId: null,
        payload: events[4].data,
      },
      {
        kind: 'idea',
        action: 'update',
        id: 'idea-2',
        workspaceId: 'ws-3',
        payload: events[5].payload,
      },
      {
        kind: 'idea',
        action: 'update',
        id: 'idea-3',
        workspaceId: 'ws-payload-wins',
        payload: events[6].payload,
      },
      {
        kind: 'idea',
        action: 'update',
        id: null,
        workspaceId: null,
        payload: events[7],
      },
    ])
    expect(remotes).toHaveLength(8)
    expect(mocks.applyRemoteTrashChange).toHaveBeenCalledTimes(8)
    expect(mocks.applyRemoteObjectChange).toHaveBeenCalledTimes(8)
    expect(connected).toHaveLength(1)
    expect(connected[0].detail).toEqual({ userId: 'user-1', roomId: 'user-user-1' })

    await vi.advanceTimersByTimeAsync(1500)
    await flush()
    expect(mocks.pollRealtimeEvents).toHaveBeenCalledTimes(2)
    expect(mocks.pollRealtimeEvents).toHaveBeenLastCalledWith({ data: { cursor: 10 } })
    expect(connected).toHaveLength(1)

    await vi.advanceTimersByTimeAsync(1500)
    await flush()
    expect(mocks.pollRealtimeEvents).toHaveBeenCalledTimes(3)
    expect(mocks.pollRealtimeEvents).toHaveBeenLastCalledWith({ data: { cursor: 10 } })

    await vi.advanceTimersByTimeAsync(1500)
    await flush()
    expect(mocks.pollRealtimeEvents).toHaveBeenCalledTimes(4)
    expect(mocks.pollRealtimeEvents).toHaveBeenLastCalledWith({ data: { cursor: 25 } })
    expect(mocks.pollRealtimeEvents).toHaveBeenCalledWith({ data: { cursor: 10 } })
  })

  it('deduplicates timestamped events', async () => {
    const messages = capture<CustomEvent>('kylrix:realtime:message')
    const remotes = capture<CustomEvent>('kylrix-remote-change')
    const duplicateEvents = [
      { kind: 'goals', action: 'update', id: 'g1', timestamp: 1000 },
      { kind: 'goals', action: 'update', id: 'g1', timestamp: 1000 },
      { kind: 'goals', action: 'update', id: 'g1', timestamp: 1001 },
      { kind: 'goals', action: 'update', id: 'g1' },
      { kind: 'goals', action: 'update', id: 'g1' },
      { kind: 'goals', action: 'update', timestamp: 1002 },
      { kind: 'goals', action: 'update', timestamp: 1002 },
    ]
    mocks.pollRealtimeEvents.mockResolvedValueOnce({
      cursor: 1,
      events: duplicateEvents,
    })
    connect()
    await flush()
    expect(messages).toHaveLength(5)
    expect(remotes).toHaveLength(5)
  })

  it('evicts old dedupe keys after 400 events', async () => {
    const messages = capture<CustomEvent>('kylrix:realtime:message')
    const many = Array.from({ length: 401 }, (_, index) => ({
      kind: 'goals',
      action: 'update',
      id: `g-${index}`,
      timestamp: 2000 + index,
    }))
    many.push(
      { kind: 'goals', action: 'update', id: 'g-0', timestamp: 2000 },
      { kind: 'goals', action: 'update', id: 'g-1', timestamp: 2001 },
    )
    mocks.pollRealtimeEvents.mockResolvedValueOnce({ cursor: 1, events: many })
    connect()
    await flush()
    expect(messages).toHaveLength(403)
  })

  it('handles window removal while dispatching', async () => {
    const messages = capture<CustomEvent>('kylrix:realtime:message')
    const { socket } = await connectSocket()
    const originalWindow = window
    const originalDispatch = window.dispatchEvent.bind(window)
    const dispatchSpy = vi.spyOn(window, 'dispatchEvent').mockImplementationOnce(
      function (this: Window, event: Event) {
        const result = originalDispatch(event)
        vi.stubGlobal('window', undefined)
        return result
      },
    )
    socket.onmessage?.({ data: JSON.stringify(signedMessage()) })
    await flush()
    vi.stubGlobal('window', originalWindow)
    dispatchSpy.mockRestore()
    expect(messages).toHaveLength(1)
    expect(mocks.applyRemoteTrashChange).not.toHaveBeenCalled()
    expect(mocks.applyRemoteObjectChange).not.toHaveBeenCalled()
  })

  it('swallows remote cache rejection failures', async () => {
    const messages = capture<CustomEvent>('kylrix:realtime:message')
    mocks.applyRemoteTrashChange.mockRejectedValueOnce(new Error('trash failed'))
    mocks.applyRemoteObjectChange.mockRejectedValueOnce(new Error('remote failed'))
    mocks.pollRealtimeEvents.mockResolvedValueOnce({
      cursor: 1,
      events: [{ kind: 'ideas', action: 'update', id: 'i1' }],
    })
    connect()
    await flush()
    expect(messages).toHaveLength(1)
    expect(mocks.applyRemoteTrashChange).toHaveBeenCalledTimes(1)
    expect(mocks.applyRemoteObjectChange).toHaveBeenCalledTimes(1)
  })

  it('retries polling failures with capped backoff and resets the connected announcement', async () => {
    const connected = capture<CustomEvent>('kylrix:realtime:connected')
    mocks.pollRealtimeEvents
      .mockRejectedValueOnce(new Error('first failure'))
      .mockRejectedValueOnce(new Error('second failure'))
      .mockRejectedValueOnce(new Error('third failure'))
      .mockResolvedValueOnce({ cursor: 7, events: [] })

    connect()
    await flush()
    expect(mocks.pollRealtimeEvents).toHaveBeenCalledTimes(1)

    await vi.advanceTimersByTimeAsync(2_999)
    await flush()
    expect(mocks.pollRealtimeEvents).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(1)
    await flush()
    expect(mocks.pollRealtimeEvents).toHaveBeenCalledTimes(2)

    await vi.advanceTimersByTimeAsync(4_999)
    await flush()
    expect(mocks.pollRealtimeEvents).toHaveBeenCalledTimes(2)
    await vi.advanceTimersByTimeAsync(1)
    await flush()
    expect(mocks.pollRealtimeEvents).toHaveBeenCalledTimes(3)

    await vi.advanceTimersByTimeAsync(4_999)
    await flush()
    expect(mocks.pollRealtimeEvents).toHaveBeenCalledTimes(3)
    await vi.advanceTimersByTimeAsync(1)
    await flush()
    expect(mocks.pollRealtimeEvents).toHaveBeenCalledTimes(4)
    expect(connected).toHaveLength(1)
  })

  it('announces once per successful connection and again after a failure', async () => {
    const connected = capture<CustomEvent>('kylrix:realtime:connected')
    mocks.pollRealtimeEvents
      .mockResolvedValueOnce({ cursor: 1, events: [] })
      .mockResolvedValueOnce({ cursor: 1, events: [] })
      .mockRejectedValueOnce(new Error('lost'))
      .mockResolvedValueOnce({ cursor: 2, events: [] })
    connect()
    await flush()
    expect(connected).toHaveLength(1)

    await vi.advanceTimersByTimeAsync(1500)
    await flush()
    expect(connected).toHaveLength(1)

    await vi.advanceTimersByTimeAsync(1500)
    await flush()
    expect(connected).toHaveLength(1)

    await vi.advanceTimersByTimeAsync(3000)
    await flush()
    expect(connected).toHaveLength(2)
    expect(connected[1].detail).toEqual({ userId: 'user-1', roomId: 'user-user-1' })
  })

  it('respects offline state and resumes on online events', async () => {
    const connected = capture<CustomEvent>('kylrix:realtime:connected')
    online = false
    mocks.pollRealtimeEvents.mockResolvedValue({ cursor: 3, events: [] })
    connect()
    await flush()
    expect(mocks.pollRealtimeEvents).not.toHaveBeenCalled()
    expect(mocks.getRealtimeAuth).not.toHaveBeenCalled()

    online = true
    window.dispatchEvent(new Event('online'))
    await flush()
    expect(mocks.pollRealtimeEvents).toHaveBeenCalledTimes(1)
    expect(mocks.getRealtimeAuth).toHaveBeenCalledTimes(1)
    expect(connected).toHaveLength(1)
    expect(connected[0].detail).toEqual({ userId: 'user-1', roomId: 'user-user-1' })

    await vi.advanceTimersByTimeAsync(1500)
    await flush()
    expect(mocks.pollRealtimeEvents).toHaveBeenCalledTimes(2)

    online = false
    window.dispatchEvent(new Event('offline'))
    online = true
    window.dispatchEvent(new Event('online'))
    await flush()
    expect(mocks.pollRealtimeEvents).toHaveBeenCalledTimes(3)
    expect(mocks.pollRealtimeEvents).toHaveBeenLastCalledWith({ data: { cursor: 3 } })
    expect(connected).toHaveLength(2)
  })

  it('does not start overlapping polls while one is in flight', async () => {
    const request = deferred<{ cursor: number; events: unknown[] }>()
    mocks.pollRealtimeEvents.mockReturnValue(request.promise)
    connect()
    await flush()
    expect(mocks.pollRealtimeEvents).toHaveBeenCalledTimes(1)

    window.dispatchEvent(new Event('online'))
    await flush()
    expect(mocks.pollRealtimeEvents).toHaveBeenCalledTimes(1)

    request.resolve({ cursor: 1, events: [] })
    await flush()
    expect(mocks.pollRealtimeEvents).toHaveBeenCalledTimes(1)
  })

  it('does not schedule polls when offline or cleaned up during a success', async () => {
    const connected = capture<CustomEvent>('kylrix:realtime:connected')
    const request = deferred<{ cursor: number; events: unknown[] }>()
    mocks.pollRealtimeEvents.mockReturnValueOnce(request.promise)
    connect()
    await flush()
    online = false
    request.resolve({ cursor: 1, events: [] })
    await flush()
    await vi.advanceTimersByTimeAsync(5000)
    await flush()
    expect(mocks.pollRealtimeEvents).toHaveBeenCalledTimes(1)
    expect(connected).toHaveLength(1)

    online = true
    let stop: (() => void) | null = null
    const onConnected = () => stop?.()
    window.addEventListener('kylrix:realtime:connected', onConnected)
    cleanups.push(() => window.removeEventListener('kylrix:realtime:connected', onConnected))
    mocks.pollRealtimeEvents.mockResolvedValueOnce({ cursor: 2, events: [] })
    stop = connect('user-2')
    await flush()
    await vi.advanceTimersByTimeAsync(1500)
    await flush()
    expect(mocks.pollRealtimeEvents).toHaveBeenCalledTimes(2)
  })

  it('stops polling and ignores in-flight responses after cleanup', async () => {
    const messages = capture<CustomEvent>('kylrix:realtime:message')
    const request = deferred<{ cursor: number; events: unknown[] }>()
    const rejectRequest = deferred<{ cursor: number; events: unknown[] }>()
    mocks.pollRealtimeEvents
      .mockReturnValueOnce(request.promise)
      .mockReturnValueOnce(rejectRequest.promise)
    const stop = connect()
    await flush()
    stop()
    request.resolve({
      cursor: 1,
      events: [{ kind: 'ideas', action: 'update', id: 'i1' }],
    })
    await flush()
    expect(messages).toHaveLength(0)

    const stopTwo = connect()
    await flush()
    stopTwo()
    rejectRequest.reject(new Error('late failure'))
    await flush()
    expect(mocks.pollRealtimeEvents).toHaveBeenCalledTimes(2)
  })
})

describe('connectRealtime websocket', () => {
  it('loads auth, derives ws/wss URLs, and announces socket opens once', async () => {
    const connected = capture<CustomEvent>('kylrix:realtime:connected')
    const { socket } = await connectSocket({ room: 'room/with space?', userId: 'user-9' })
    expect(mocks.getRealtimeAuth).toHaveBeenCalledTimes(1)
    expect(mocks.importKey).toHaveBeenCalledWith(
      'raw',
      SIGNING_BYTES,
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['verify'],
    )
    expect(socket.url).toBe(
      'wss://realtime.kylrix.space/room/room%2Fwith%20space%3F',
    )

    socket.onopen?.()
    socket.onopen?.()
    expect(connected).toHaveLength(1)
    expect(connected[0].detail).toEqual({ userId: 'user-9', roomId: 'room/with space?' })

    cleanups[cleanups.length - 1]()
    sockets = []
    mocks.configuredRealtimeHost.mockReturnValue('localhost:8787')
    mocks.getRealtimeAuth.mockResolvedValue({
      room: 'local room',
      signingKey: SIGNING_HEX,
    })
    connect('user-1')
    await flush()
    expect(sockets[0].url).toBe('ws://localhost:8787/room/local%20room')

    cleanups[cleanups.length - 1]()
    sockets = []
    mocks.configuredRealtimeHost.mockReturnValue('127.0.0.1:8787')
    mocks.getRealtimeAuth.mockResolvedValue({
      room: 'room-1',
      signingKey: SIGNING_HEX,
    })
    connect('user-1')
    await flush()
    expect(sockets[0].url).toBe('ws://127.0.0.1:8787/room/room-1')
  })

  it('skips sockets for empty hosts or rooms and when WebSocket is unavailable', async () => {
    mocks.configuredRealtimeHost.mockReturnValue('')
    mocks.getRealtimeAuth.mockResolvedValue({ room: 'room-1', signingKey: SIGNING_HEX })
    connect()
    await flush()
    expect(sockets).toHaveLength(0)

    mocks.configuredRealtimeHost.mockReturnValue('realtime.kylrix.space')
    mocks.getRealtimeAuth.mockResolvedValue({ room: '', signingKey: SIGNING_HEX })
    connect()
    await flush()
    expect(sockets).toHaveLength(0)

    mocks.configuredRealtimeHost.mockReturnValue('realtime.kylrix.space')
    mocks.getRealtimeAuth.mockResolvedValue({ room: 'room-1', signingKey: SIGNING_HEX })
    vi.stubGlobal('WebSocket', undefined)
    connect()
    await flush()
    expect(sockets).toHaveLength(0)
    expect(mocks.getRealtimeAuth).toHaveBeenCalledTimes(2)
  })

  it('reconnects after auth or signing-key failures with backoff', async () => {
    mocks.configuredRealtimeHost.mockReturnValue('realtime.kylrix.space')
    mocks.getRealtimeAuth
      .mockRejectedValueOnce(new Error('auth failed'))
      .mockResolvedValue({ room: 'room-1', signingKey: SIGNING_HEX })
    mocks.importKey
      .mockRejectedValueOnce(new Error('import failed'))
      .mockResolvedValueOnce({ key: 'signing-key' })
    mocks.pollRealtimeEvents.mockReturnValue(pending())

    connect()
    await flush()
    expect(sockets).toHaveLength(0)
    expect(mocks.getRealtimeAuth).toHaveBeenCalledTimes(1)

    await vi.advanceTimersByTimeAsync(999)
    await flush()
    expect(mocks.getRealtimeAuth).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(1)
    await flush()
    expect(mocks.getRealtimeAuth).toHaveBeenCalledTimes(2)
    expect(sockets).toHaveLength(0)

    await vi.advanceTimersByTimeAsync(2000)
    await flush()
    expect(mocks.getRealtimeAuth).toHaveBeenCalledTimes(3)
    expect(sockets).toHaveLength(1)
  })

  it('abandons auth loading after cleanup', async () => {
    const auth = deferred<{ room: string; signingKey: string } | null>()
    mocks.configuredRealtimeHost.mockReturnValue('realtime.kylrix.space')
    mocks.getRealtimeAuth.mockReturnValue(auth.promise)
    mocks.pollRealtimeEvents.mockReturnValue(pending())
    const stop = connect()
    await flush()
    stop()
    auth.resolve({ room: 'room-1', signingKey: SIGNING_HEX })
    await flush()
    expect(sockets).toHaveLength(0)
    expect(mocks.importKey).not.toHaveBeenCalled()
  })

  it('skips reconnect scheduling while offline, without WebSocket, or when signing returns null', async () => {
    mocks.configuredRealtimeHost.mockReturnValue('realtime.kylrix.space')
    mocks.pollRealtimeEvents.mockReturnValue(pending())

    const offlineAuth = deferred<null>()
    mocks.getRealtimeAuth.mockReturnValueOnce(offlineAuth.promise)
    connect()
    await flush()
    online = false
    offlineAuth.resolve(null)
    await flush()
    await vi.advanceTimersByTimeAsync(5000)
    await flush()
    expect(mocks.getRealtimeAuth).toHaveBeenCalledTimes(1)

    online = true
    const noSocketAuth = deferred<null>()
    mocks.getRealtimeAuth.mockReturnValueOnce(noSocketAuth.promise)
    connect()
    await flush()
    vi.stubGlobal('WebSocket', undefined)
    noSocketAuth.resolve(null)
    await flush()
    await vi.advanceTimersByTimeAsync(5000)
    await flush()
    expect(mocks.getRealtimeAuth).toHaveBeenCalledTimes(2)
    vi.stubGlobal('WebSocket', FakeWebSocket)

    mocks.getRealtimeAuth.mockResolvedValue({
      room: 'room-1',
      signingKey: SIGNING_HEX,
    })
    mocks.importKey.mockResolvedValueOnce(null as never)
    connect()
    await flush()
    expect(sockets).toHaveLength(0)
  })

  it('reconnects when WebSocket construction throws and resets attempts on open', async () => {
    wsFailures = 2
    const { socket } = await connectSocket()
    expect(sockets).toHaveLength(0)
    await vi.advanceTimersByTimeAsync(1000)
    await flush()
    expect(sockets).toHaveLength(0)
    await vi.advanceTimersByTimeAsync(2000)
    await flush()
    expect(sockets).toHaveLength(1)
    expect(sockets[0].url).toBe('wss://realtime.kylrix.space/room/room-1')
    expect(socket).toBeUndefined()

    sockets[0].onopen?.()
    sockets[0].onclose?.()
    await vi.advanceTimersByTimeAsync(1000)
    await flush()
    expect(sockets).toHaveLength(2)
  })

  it('handles socket errors and close events with reconnect', async () => {
    const { socket } = await connectSocket()
    socket.close.mockImplementationOnce(() => {
      throw new Error('close failed')
    })
    expect(() => socket.onerror?.()).not.toThrow()

    socket.onclose?.()
    await vi.advanceTimersByTimeAsync(1000)
    await flush()
    expect(sockets).toHaveLength(2)
    expect(sockets[1].url).toBe('wss://realtime.kylrix.space/room/room-1')

    socket.onclose?.()
    expect(sockets).toHaveLength(2)
  })

  it('verifies and emits signed socket messages in order', async () => {
    const messages = capture<CustomEvent>('kylrix:realtime:message')
    const remotes = capture<CustomEvent>('kylrix-remote-change')
    const { socket } = await connectSocket()

    socket.onmessage?.({ data: new ArrayBuffer(4) })
    socket.onmessage?.({ data: '{' })
    await flush()
    expect(mocks.verify).not.toHaveBeenCalled()

    const message = signedMessage()
    socket.onmessage?.({ data: JSON.stringify(message) })
    await flush()

    expect(mocks.verify).toHaveBeenCalledTimes(1)
    const verifyCall = mocks.verify.mock.calls[0]
    expect(verifyCall[0]).toBe('HMAC')
    expect(verifyCall[1]).toEqual({ key: 'signing-key' })
    expect(Array.from(verifyCall[2] as Uint8Array)).toEqual(
      Array.from(new Uint8Array(32).fill(0xcd)),
    )
    const canonical = new TextDecoder().decode(verifyCall[3] as Uint8Array)
    expect(canonical).toBe(
      canonicalRealtimePayload({
        kind: 'ideas',
        action: 'update',
        id: 'idea-1',
        timestamp: NOW_MS,
        userId: 'user-1',
        workspaceId: 'ws-1',
        payload: message.payload,
      }),
    )
    expect(messages).toHaveLength(1)
    expect(messages[0].detail).toEqual({
      roomId: 'room-1',
      message,
    })
    expect(remotes[0].detail).toEqual({
      kind: 'idea',
      action: 'update',
      id: 'idea-1',
      workspaceId: 'ws-1',
      payload: message.payload,
    })

    const rowFallback = signedMessage({
      id: undefined,
      rowId: 'goal-9',
      workspaceId: undefined,
      projectId: 'ws-9',
      userId: '',
      payload: null,
    })
    mocks.verify.mockResolvedValueOnce(true)
    socket.onmessage?.({ data: JSON.stringify(rowFallback) })
    await flush()
    const fallbackCanonical = new TextDecoder().decode(
      mocks.verify.mock.calls[1][3] as Uint8Array,
    )
    expect(fallbackCanonical).toBe(
      canonicalRealtimePayload({
        kind: 'ideas',
        action: 'update',
        id: 'goal-9',
        timestamp: NOW_MS,
        userId: null,
        workspaceId: 'ws-9',
        payload: null,
      }),
    )
    expect(remotes[1].detail).toMatchObject({ id: 'goal-9', workspaceId: 'ws-9' })

    mocks.verify.mockResolvedValueOnce(false)
    socket.onmessage?.({ data: JSON.stringify(signedMessage({ id: 'rejected' })) })
    await flush()
    expect(messages).toHaveLength(2)

    mocks.verify.mockRejectedValueOnce(new Error('verify failed'))
    socket.onmessage?.({ data: JSON.stringify(signedMessage({ id: 'thrown' })) })
    await flush()
    expect(messages).toHaveLength(2)

    mocks.verify.mockResolvedValueOnce(true)
    socket.onmessage?.({ data: JSON.stringify(signedMessage({ id: 'after-error' })) })
    await flush()
    expect(messages).toHaveLength(3)
    expect(remotes).toHaveLength(3)

    const dispatchSpy = vi
      .spyOn(window, 'dispatchEvent')
      .mockImplementationOnce(() => {
        throw new Error('dispatch failed')
      })
    socket.onmessage?.({ data: JSON.stringify(signedMessage({ id: 'dispatch-fail' })) })
    await flush()
    dispatchSpy.mockRestore()
    expect(messages).toHaveLength(3)
    expect(remotes).toHaveLength(3)
  })

  it('skips queued socket messages after cleanup', async () => {
    const messages = capture<CustomEvent>('kylrix:realtime:message')
    const { socket, stop } = await connectSocket()
    socket.onmessage?.({ data: JSON.stringify(signedMessage()) })
    stop()
    await flush()
    expect(mocks.verify).not.toHaveBeenCalled()
    expect(messages).toHaveLength(0)
  })

  it('rejects malformed and stale signed messages before verification', async () => {
    const messages = capture<CustomEvent>('kylrix:realtime:message')
    const { socket } = await connectSocket()
    const invalid = [
      signedMessage({ sigVersion: 2 }),
      signedMessage({ sig: 'not-hex' }),
      signedMessage({ sig: 'ab'.repeat(31) }),
      signedMessage({ kind: '' }),
      signedMessage({ action: '' }),
      signedMessage({ id: undefined, rowId: undefined }),
      signedMessage({ timestamp: null }),
      signedMessage({ timestamp: 1 }),
      signedMessage({ timestamp: NOW_MS + 10 * 60 * 1000 + 1 }),
    ]
    for (const message of invalid) {
      socket.onmessage?.({ data: JSON.stringify(message) })
    }
    const infiniteTimestamp = JSON.stringify(signedMessage()).replace(
      `"timestamp":${NOW_MS}`,
      '"timestamp":1e400',
    )
    socket.onmessage?.({ data: infiniteTimestamp })
    await flush()
    expect(mocks.verify).not.toHaveBeenCalled()
    expect(messages).toHaveLength(0)
  })

  it('handles online reconnects, offline closes, and cleanup closes sockets', async () => {
    const { socket } = await connectSocket()
    socket.readyState = FakeWebSocket.OPEN
    window.dispatchEvent(new Event('online'))
    await flush()
    expect(sockets).toHaveLength(1)

    socket.readyState = FakeWebSocket.CLOSING
    window.dispatchEvent(new Event('online'))
    await flush()
    expect(sockets).toHaveLength(2)

    const active = sockets[1]
    active.readyState = FakeWebSocket.OPEN
    online = false
    window.dispatchEvent(new Event('offline'))
    expect(active.close).toHaveBeenCalledTimes(1)

    online = true
    window.dispatchEvent(new Event('online'))
    await flush()
    expect(sockets).toHaveLength(3)
    expect(sockets[2].url).toBe('wss://realtime.kylrix.space/room/room-1')

    sockets[2].close.mockImplementationOnce(() => {
      throw new Error('cleanup close failed')
    })
    expect(() => cleanups[cleanups.length - 1]()).not.toThrow()

    window.dispatchEvent(new Event('online'))
    await flush()
    expect(sockets).toHaveLength(3)
  })

  it('clears pending reconnect timers when cleaned up', async () => {
    const { socket, stop } = await connectSocket()
    socket.onclose?.()
    await flush()
    stop()
    await vi.advanceTimersByTimeAsync(5000)
    await flush()
    expect(sockets).toHaveLength(1)
  })

  it('ignores reconnect timers that fire after cleanup', async () => {
    const clearTimeoutSpy = vi.spyOn(window, 'clearTimeout').mockImplementation(() => {})
    const { socket, stop } = await connectSocket()
    socket.onclose?.()
    stop()
    await vi.advanceTimersByTimeAsync(1000)
    await flush()
    clearTimeoutSpy.mockRestore()
    expect(sockets).toHaveLength(1)
    expect(mocks.getRealtimeAuth).toHaveBeenCalledTimes(1)
  })

  it('handles close throwing during offline and reconnects on restore', async () => {
    const { socket } = await connectSocket()
    socket.close.mockImplementationOnce(() => {
      throw new Error('offline close failed')
    })
    online = false
    expect(() => window.dispatchEvent(new Event('offline'))).not.toThrow()
    online = true
    window.dispatchEvent(new Event('online'))
    await flush()
    expect(sockets).toHaveLength(2)
  })
})
