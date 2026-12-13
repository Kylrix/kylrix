import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/api/health')({
  server: {
    handlers: {
      GET: () =>
        Response.json(
          { status: 'ok', app: 'kylrix', timestamp: new Date().toISOString() },
          { status: 200 },
        ),
    },
  },
})
