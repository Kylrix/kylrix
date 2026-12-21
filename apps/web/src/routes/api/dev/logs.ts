import { ulid } from '@kylrix/protocol'
import { createFileRoute } from '@tanstack/react-router'
import { devLogStreamer } from '../../../server/dev-logs'
import type { DevLogEntry } from '../../../server/dev-logs'

function isDev(): boolean {
  const env =
    (globalThis as unknown as { process?: { env?: Record<string, string | undefined> } }).process
      ?.env ?? {}
  return env.NODE_ENV === 'development'
}

function forbidden() {
  return Response.json({ error: 'Forbidden' }, { status: 403 })
}

export const Route = createFileRoute('/api/dev/logs')({
  server: {
    handlers: {
      GET: ({ request }) => {
        if (!isDev()) return forbidden()
        const url = new URL(request.url)
        const isStream =
          url.searchParams.get('stream') === 'true' ||
          request.headers.get('accept') === 'text/event-stream'
        const limit = Math.min(500, Math.max(1, Number(url.searchParams.get('limit') ?? 100)))
        const level = url.searchParams.get('level') ?? undefined

        if (!isStream) {
          const logs = devLogStreamer.getRecentLogs(limit, level)
          return Response.json({ ok: true, count: logs.length, logs })
        }

        const encoder = new TextEncoder()
        let unsubscribe: (() => void) | null = null

        const stream = new ReadableStream({
          start(controller) {
            for (const log of devLogStreamer.getRecentLogs(limit, level)) {
              controller.enqueue(encoder.encode(`data: ${JSON.stringify(log)}\n\n`))
            }
            unsubscribe = devLogStreamer.subscribe((entry) => {
              if (level && entry.level !== level) return
              try {
                controller.enqueue(encoder.encode(`data: ${JSON.stringify(entry)}\n\n`))
              } catch {
                unsubscribe?.()
              }
            })
          },
          cancel() {
            unsubscribe?.()
          },
        })

        return new Response(stream, {
          headers: {
            'content-type': 'text/event-stream',
            'cache-control': 'no-cache, no-transform',
            connection: 'keep-alive',
          },
        })
      },
      POST: async ({ request }) => {
        if (!isDev()) return forbidden()
        const body = (await request.json().catch(() => ({}))) as Record<string, unknown>
        const message = String(body.message ?? '').trim()
        if (!message) return Response.json({ error: 'Message is required' }, { status: 400 })

        const entry: DevLogEntry = {
          id: ulid(),
          timestamp: new Date().toISOString(),
          level: body.level === 'warn' ? 'warn' : body.level === 'info' ? 'info' : 'error',
          message,
          stack: body.stack ? String(body.stack) : undefined,
          source: 'client',
        }
        devLogStreamer.addEntry(entry)
        return Response.json({ ok: true, entry })
      },
      DELETE: () => {
        if (!isDev()) return forbidden()
        devLogStreamer.clear()
        return Response.json({ ok: true, cleared: true })
      },
    },
  },
})
