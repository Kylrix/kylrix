import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  ulid: vi.fn(() => 'ulid-1'),
  getRecentLogs: vi.fn(),
  subscribe: vi.fn(),
  addEntry: vi.fn(),
  clear: vi.fn(),
  listener: null as null | ((entry: { level: string; message: string }) => void),
  unsubscribe: vi.fn(),
}))

vi.mock('@kylrix/protocol', () => ({ ulid: mocks.ulid }))

vi.mock('@tanstack/react-router', () => ({
  createFileRoute: (path: string) => (config: Record<string, unknown>) => ({ path, ...config }),
}))

vi.mock('../../../server/dev-logs', () => ({
  devLogStreamer: {
    getRecentLogs: mocks.getRecentLogs,
    subscribe: mocks.subscribe,
    addEntry: mocks.addEntry,
    clear: mocks.clear,
  },
}))

import { Route } from './logs'

const originalNodeEnv = process.env.NODE_ENV

const handlers = (Route as any).server.handlers
const get = (url: string, headers: Record<string, string> = {}) =>
  handlers.GET({ request: new Request(url, { headers }) })

beforeEach(() => {
  vi.clearAllMocks()
  process.env.NODE_ENV = 'development'
  mocks.listener = null
  mocks.getRecentLogs.mockReturnValue([{ id: 'log-1', level: 'info', message: 'hello' }])
  mocks.subscribe.mockImplementation((listener: typeof mocks.listener) => {
    mocks.listener = listener
    return mocks.unsubscribe
  })
})

afterEach(() => {
  if (originalNodeEnv === undefined) delete process.env.NODE_ENV
  else process.env.NODE_ENV = originalNodeEnv
})

describe('development logs route', () => {
  it('forbids all methods outside development', async () => {
    process.env.NODE_ENV = 'production'
    expect((await get('https://kylrix.tech/api/dev/logs')).status).toBe(403)

    const originalProcess = globalThis.process
    vi.stubGlobal('process', undefined)
    try {
      expect((await get('https://kylrix.tech/api/dev/logs')).status).toBe(403)
    } finally {
      vi.stubGlobal('process', originalProcess)
    }
    expect(
      (await handlers.POST({ request: new Request('https://kylrix.tech/api/dev/logs', { method: 'POST' }) })).status,
    ).toBe(403)
    expect(handlers.DELETE().status).toBe(403)
  })

  it('returns recent logs with clamped limits and levels', async () => {
    const response = await get('https://kylrix.tech/api/dev/logs?limit=1000&level=warn')
    expect(response.status).toBe(200)
    expect(mocks.getRecentLogs).toHaveBeenCalledWith(500, 'warn')
    expect(await response.json()).toEqual({
      ok: true,
      count: 1,
      logs: [{ id: 'log-1', level: 'info', message: 'hello' }],
    })

    await get('https://kylrix.tech/api/dev/logs?limit=0')
    expect(mocks.getRecentLogs).toHaveBeenLastCalledWith(1, undefined)

    await get('https://kylrix.tech/api/dev/logs')
    expect(mocks.getRecentLogs).toHaveBeenLastCalledWith(100, undefined)
  })

  it('streams logs over SSE and stops when filters or cancellation apply', async () => {
    const response = await get('https://kylrix.tech/api/dev/logs?stream=true&limit=5&level=warn')
    expect(response.headers.get('content-type')).toBe('text/event-stream')
    expect(response.headers.get('cache-control')).toBe('no-cache, no-transform')
    expect(response.headers.get('connection')).toBe('keep-alive')
    expect(mocks.getRecentLogs).toHaveBeenCalledWith(5, 'warn')

    const reader = response.body!.getReader()
    const decoder = new TextDecoder()
    const first = await reader.read()
    expect(decoder.decode(first.value)).toBe(
      'data: {"id":"log-1","level":"info","message":"hello"}\n\n',
    )

    mocks.listener?.({ level: 'info', message: 'ignored' })
    mocks.listener?.({ level: 'warn', message: 'streamed' })
    const second = await reader.read()
    expect(decoder.decode(second.value)).toBe(
      'data: {"level":"warn","message":"streamed"}\n\n',
    )

    await reader.cancel()
    expect(mocks.unsubscribe).toHaveBeenCalledTimes(1)
    // Enqueueing after cancel throws and unsubscribes again inside the guard.
    mocks.listener?.({ level: 'warn', message: 'after-cancel' })
    expect(mocks.unsubscribe).toHaveBeenCalledTimes(2)

    const headerResponse = await get('https://kylrix.tech/api/dev/logs', {
      accept: 'text/event-stream',
    })
    expect(headerResponse.headers.get('content-type')).toBe('text/event-stream')
    await headerResponse.body?.cancel()
  })

  it('accepts client log entries and clears the buffer', async () => {
    const invalidJson = await handlers.POST({
      request: new Request('https://kylrix.tech/api/dev/logs', {
        method: 'POST',
        body: 'not-json',
      }),
    })
    expect(invalidJson.status).toBe(400)
    expect(await invalidJson.json()).toEqual({ error: 'Message is required' })

    const empty = await handlers.POST({
      request: new Request('https://kylrix.tech/api/dev/logs', {
        method: 'POST',
        body: JSON.stringify({ message: '   ' }),
      }),
    })
    expect(empty.status).toBe(400)

    const warn = await handlers.POST({
      request: new Request('https://kylrix.tech/api/dev/logs', {
        method: 'POST',
        body: JSON.stringify({ message: '  warning  ', level: 'warn', stack: 'trace' }),
      }),
    })
    expect(warn.status).toBe(200)
    expect(mocks.addEntry).toHaveBeenLastCalledWith(
      expect.objectContaining({
        id: 'ulid-1',
        level: 'warn',
        message: 'warning',
        stack: 'trace',
        source: 'client',
      }),
    )
    expect(typeof (await warn.json()).entry.timestamp).toBe('string')

    const info = await handlers.POST({
      request: new Request('https://kylrix.tech/api/dev/logs', {
        method: 'POST',
        body: JSON.stringify({ message: 'info', level: 'info' }),
      }),
    })
    expect(mocks.addEntry).toHaveBeenLastCalledWith(expect.objectContaining({ level: 'info' }))
    expect((await info.json()).ok).toBe(true)

    const error = await handlers.POST({
      request: new Request('https://kylrix.tech/api/dev/logs', {
        method: 'POST',
        body: JSON.stringify({ message: 'boom', level: 'other' }),
      }),
    })
    expect(mocks.addEntry).toHaveBeenLastCalledWith(
      expect.objectContaining({ level: 'error', stack: undefined }),
    )
    expect((await error.json()).ok).toBe(true)

    const cleared = handlers.DELETE()
    expect(mocks.clear).toHaveBeenCalledTimes(1)
    expect(await cleared.json()).toEqual({ ok: true, cleared: true })
  })
})
