import { createFileRoute } from '@tanstack/react-router'
import { handleMcp } from '../../server/mcp'
import { authenticateBearerRequest } from '../../server/bearer-auth'
import { TokenRateLimitError } from '../../server/pats'

export const Route = createFileRoute('/api/mcp')({
  server: {
    handlers: {
      GET: () => new Response(JSON.stringify({ error: 'Use POST for JSON-RPC' }), { status: 405 }),
      OPTIONS: () =>
        new Response(null, {
          status: 204,
          headers: {
            'access-control-allow-origin': '*',
            'access-control-allow-headers': 'authorization, content-type',
            'access-control-allow-methods': 'POST, GET, OPTIONS',
          },
        }),
      POST: async ({ request }) => {
        let auth
        try {
          auth = await authenticateBearerRequest(request)
        } catch (error) {
          if (error instanceof TokenRateLimitError) {
            return new Response(JSON.stringify({ error: error.message, code: error.code }), {
              status: error.status,
              headers: {
                'content-type': 'application/json',
                ...(error.retryAfter !== null ? { 'retry-after': String(error.retryAfter) } : {}),
              },
            })
          }
          throw error
        }
        if (!auth) {
          return new Response(JSON.stringify({ error: 'Missing or invalid token' }), {
            status: 401,
            headers: { 'content-type': 'application/json' },
          })
        }
        return handleMcp(request, auth)
      },
    },
  },
})
