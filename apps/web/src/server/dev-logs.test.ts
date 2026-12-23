import { afterEach, describe, expect, it, vi } from 'vitest'

const originalNodeEnv = process.env.NODE_ENV

afterEach(() => {
  if (originalNodeEnv === undefined) delete process.env.NODE_ENV
  else process.env.NODE_ENV = originalNodeEnv
  vi.restoreAllMocks()
})

function entry(overrides: Partial<import('./dev-logs').DevLogEntry> = {}) {
  return {
    id: 'id',
    timestamp: '2026-01-01T00:00:00.000Z',
    level: 'error' as const,
    message: 'message',
    source: 'server' as const,
    ...overrides,
  }
}

describe('DevLogStreamer', () => {
  it('records, filters, bounds, clears, and notifies subscribers', async () => {
    process.env.NODE_ENV = 'test'
    vi.resetModules()
    const { devLogStreamer } = await import('./dev-logs')

    const received: string[] = []
    const unsubscribe = devLogStreamer.subscribe((item) => received.push(item.id))
    devLogStreamer.subscribe(() => {
      throw new Error('broken listener')
    })

    for (let i = 1; i <= 501; i += 1) {
      devLogStreamer.addEntry(entry({ id: `entry-${i}`, level: i % 2 === 0 ? 'warn' : 'error' }))
    }
    expect(received).toHaveLength(501)
    const all = devLogStreamer.getRecentLogs(1000)
    expect(all).toHaveLength(500)
    expect(all[0].id).toBe('entry-2')
    expect(devLogStreamer.getRecentLogs(2).map((item) => item.id)).toEqual([
      'entry-500',
      'entry-501',
    ])
    expect(devLogStreamer.getRecentLogs(10, 'warn').every((item) => item.level === 'warn')).toBe(
      true,
    )
    expect(devLogStreamer.getRecentLogs()).toHaveLength(100)

    unsubscribe()
    devLogStreamer.addEntry(entry({ id: 'after-unsub' }))
    expect(received).toHaveLength(501)

    devLogStreamer.clear()
    expect(devLogStreamer.getRecentLogs()).toEqual([])
  })

  it('does not hook console outside development', async () => {
    process.env.NODE_ENV = 'test'
    const originalError = console.error
    const originalWarn = console.warn
    process.env.NODE_ENV = 'production'
    vi.resetModules()
    await import('./dev-logs')
    expect(console.error).toBe(originalError)
    expect(console.warn).toBe(originalWarn)
  })

  it('handles missing process.env and process listeners', async () => {
    const originalError = console.error
    const originalWarn = console.warn
    try {
      vi.stubGlobal('process', {})
      vi.resetModules()
      await import('./dev-logs')
      expect(console.error).toBe(originalError)

      vi.stubGlobal('process', { env: { NODE_ENV: 'development' } })
      vi.resetModules()
      await import('./dev-logs')
      expect(console.error).not.toBe(originalError)
    } finally {
      console.error = originalError
      console.warn = originalWarn
      vi.unstubAllGlobals()
    }
  })

  it('hooks console and process events in development', async () => {
    process.env.NODE_ENV = 'development'
    const originalError = console.error
    const originalWarn = console.warn
    const errorSpy = vi.fn()
    const warnSpy = vi.fn()
    console.error = errorSpy
    console.warn = warnSpy
    const handlers = new Map<string, (payload: unknown) => void>()
    const originalOn = process.on
    const onSpy = vi.fn((event: string, listener: (payload: unknown) => void) => {
      handlers.set(event, listener)
      return process
    })
    process.on = onSpy as never
    try {
      vi.resetModules()
      const { devLogStreamer } = await import('./dev-logs')
      expect(onSpy).toHaveBeenCalledWith('unhandledRejection', expect.any(Function))
      expect(onSpy).toHaveBeenCalledWith('uncaughtException', expect.any(Function))

      console.error('boom', new Error('failure'), { code: 1 })
      expect(errorSpy).toHaveBeenCalledWith('boom', expect.any(Error), { code: 1 })
      console.warn('careful')

      const circular: { self?: unknown } = {}
      circular.self = circular
      console.error(circular)
      console.error('')

      handlers.get('unhandledRejection')?.(new Error('rejected'))
      handlers.get('unhandledRejection')?.('plain reason')
      handlers.get('uncaughtException')?.(new Error('uncaught'))
      handlers.get('uncaughtException')?.('plain exception')
      const stackless = new Error('stackless')
      stackless.stack = undefined
      console.error(stackless)

      const logs = devLogStreamer.getRecentLogs(20)
      expect(logs).toHaveLength(8)
      expect(logs[0]).toMatchObject({
        level: 'error',
        source: 'server',
        message: expect.stringContaining('boom failure'),
        stack: expect.stringContaining('failure'),
      })
      expect(logs[1]).toMatchObject({ level: 'warn', message: 'careful' })
      expect(logs[2]).toMatchObject({ level: 'error', message: '[object Object]' })
      expect(logs[3]).toMatchObject({
        source: 'unhandledRejection',
        message: 'UnhandledRejection: rejected',
        stack: expect.stringContaining('rejected'),
      })
      expect(logs[4]).toMatchObject({
        source: 'unhandledRejection',
        message: 'UnhandledRejection: plain reason',
      })
      expect(logs[5]).toMatchObject({
        source: 'uncaughtException',
        message: 'UncaughtException: uncaught',
      })
      expect(logs[6]).toMatchObject({
        source: 'uncaughtException',
        message: 'UncaughtException: plain exception',
      })
      expect(logs[7]).toMatchObject({ message: 'stackless\n', stack: undefined })
      expect(console.warn).not.toBe(originalWarn)
      expect(console.error).not.toBe(originalError)
    } finally {
      console.error = originalError
      console.warn = originalWarn
      process.on = originalOn
    }
  })
})
