import { createFileRoute } from '@tanstack/react-router'
import { auth } from '../../../../server/auth'

const corsHeaders = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'authorization, content-type',
  'access-control-allow-methods': 'GET, POST, OPTIONS',
}

// Documented OIDC userinfo endpoint; Better Auth serves it under /api/auth.
export const Route = createFileRoute('/api/v1/oauth/userinfo')({
  server: {
    handlers: {
      OPTIONS: () => new Response(null, { status: 204, headers: corsHeaders }),
      GET: ({ request }) => {
        const url = new URL(request.url)
        url.pathname = '/api/auth/oauth2/userinfo'
        return auth.handler(new Request(url, { headers: request.headers }))
      },
      POST: async ({ request }) => {
        const url = new URL(request.url)
        url.pathname = '/api/auth/oauth2/userinfo'
        return auth.handler(
          new Request(url, {
            method: 'POST',
            headers: request.headers,
            body: await request.text(),
          }),
        )
      },
    },
  },
})
