import { createFileRoute } from '@tanstack/react-router'
import { auth } from '../../../server/auth'

function authPreflight(request: Request): Response {
  const origin = request.headers.get('origin') || new URL(request.url).origin
  return new Response(null, {
    status: 204,
    headers: {
      'access-control-allow-origin': origin,
      'access-control-allow-credentials': 'true',
      'access-control-allow-methods': 'GET, POST, OPTIONS',
      'access-control-allow-headers':
        request.headers.get('access-control-request-headers') ||
        'authorization, content-type, accept',
      vary: 'Origin',
    },
  })
}

export const Route = createFileRoute('/api/auth/$')({
  server: {
    handlers: {
      GET: ({ request }) => auth.handler(request),
      POST: ({ request }) => auth.handler(request),
      OPTIONS: ({ request }) => authPreflight(request),
    },
  },
})
