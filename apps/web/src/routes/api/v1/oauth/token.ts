import { createFileRoute } from '@tanstack/react-router'
import { auth } from '../../../../server/auth'

const corsHeaders = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'authorization, content-type',
  'access-control-allow-methods': 'POST, OPTIONS',
}

// Documented token endpoint. Better Auth serves the real implementation at
// /api/auth/oauth2/token; this alias keeps the public OAuth 2.1 contract stable.
export const Route = createFileRoute('/api/v1/oauth/token')({
  server: {
    handlers: {
      OPTIONS: () => new Response(null, { status: 204, headers: corsHeaders }),
      POST: async ({ request }) => {
        const url = new URL(request.url)
        url.pathname = '/api/auth/oauth2/token'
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
