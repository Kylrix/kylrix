import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/api/og')({
  server: {
    handlers: {
      GET: () =>
        new Response(null, {
          status: 302,
          headers: {
            location: '/og-image-card.png',
            'cache-control': 'public, max-age=86400',
          },
        }),
    },
  },
})
