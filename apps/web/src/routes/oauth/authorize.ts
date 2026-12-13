import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/oauth/authorize')({
  server: {
    handlers: {
      GET: ({ request }) => {
        const url = new URL(request.url)
        url.pathname = '/api/auth/oauth2/authorize'
        return new Response(null, { status: 307, headers: { location: url.toString() } })
      },
    },
  },
})
