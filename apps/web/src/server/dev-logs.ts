import { ulid } from '@kylrix/protocol'
/**
 * In-memory log ring buffer for local development. Hooks console.error/warn and
 * unhandled rejections so the agent-facing `/api/dev/logs` endpoint can tail
 * real runtime failures without a terminal. No-op outside development.
 */
export type DevLogEntry = {
  id: string
  timestamp: string
  level: 'error' | 'warn' | 'info' | 'log'
  message: string
  stack?: string
  source: 'server' | 'unhandledRejection' | 'uncaughtException' | 'client'
}

const MAX_LOGS = 500

class DevLogStreamer {
  private logs: DevLogEntry[] = []
  private listeners = new Set<(entry: DevLogEntry) => void>()
  private hooked = false

  constructor() {
    this.initHooks()
  }

  private enabled(): boolean {
    const env =
      (globalThis as unknown as { process?: { env?: Record<string, string | undefined> } }).process
        ?.env ?? {}
    return env.NODE_ENV === 'development'
  }

  private initHooks() {
    if (this.hooked || typeof window !== 'undefined' || !this.enabled()) return
    this.hooked = true

    const originalError = console.error.bind(console)
    const originalWarn = console.warn.bind(console)

    console.error = (...args: unknown[]) => {
      originalError(...args)
      this.record('error', args, 'server')
    }

    console.warn = (...args: unknown[]) => {
      originalWarn(...args)
      this.record('warn', args, 'server')
    }

    const proc = (globalThis as unknown as {
      process?: {
        on?: (event: string, listener: (payload: unknown) => void) => void
      }
    }).process
    if (proc && typeof proc.on === 'function') {
      proc.on('unhandledRejection', (reason: unknown) => {
        const message = reason instanceof Error ? reason.message : String(reason)
        const stack = reason instanceof Error ? reason.stack : undefined
        this.addEntry({
          id: ulid(),
          timestamp: new Date().toISOString(),
          level: 'error',
          message: `UnhandledRejection: ${message}`,
          stack,
          source: 'unhandledRejection',
        })
      })

      proc.on('uncaughtException', (payload: unknown) => {
        const error = payload instanceof Error ? payload : new Error(String(payload))
        this.addEntry({
          id: ulid(),
          timestamp: new Date().toISOString(),
          level: 'error',
          message: `UncaughtException: ${error.message}`,
          stack: error.stack,
          source: 'uncaughtException',
        })
      })
    }
  }

  private record(level: DevLogEntry['level'], args: unknown[], source: DevLogEntry['source']) {
    try {
      const parts = args.map((arg) => {
        if (arg instanceof Error) return `${arg.message}\n${arg.stack ?? ''}`
        if (typeof arg === 'object') {
          try {
            return JSON.stringify(arg, null, 2)
          } catch {
            return String(arg)
          }
        }
        return String(arg)
      })

      const message = parts.join(' ')
      if (!message.trim()) return

      const firstError = args.find((arg): arg is Error => arg instanceof Error)

      this.addEntry({
        id: ulid(),
        timestamp: new Date().toISOString(),
        level,
        message,
        stack: firstError?.stack,
        source,
      })
    } catch {
      // logging must never throw
    }
  }

  addEntry(entry: DevLogEntry) {
    this.logs.push(entry)
    if (this.logs.length > MAX_LOGS) this.logs.shift()
    for (const listener of this.listeners) {
      try {
        listener(entry)
      } catch {
        // ignore broken subscribers
      }
    }
  }

  getRecentLogs(limit = 100, level?: string): DevLogEntry[] {
    const filtered = level ? this.logs.filter((entry) => entry.level === level) : this.logs
    return filtered.slice(-limit)
  }

  clear() {
    this.logs = []
  }

  subscribe(listener: (entry: DevLogEntry) => void): () => void {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }
}

export const devLogStreamer = new DevLogStreamer()
