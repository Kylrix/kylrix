import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/api/sync-beacon')({
  server: {
    handlers: {
      // No-op sink for pagehide beacons so the sync engine does not log 404s.
      POST: () => new Response(null, { status: 204 }),
    },
  },
})
