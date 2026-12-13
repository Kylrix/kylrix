import { createFileRoute } from '@tanstack/react-router'
import { KYLRIX_OAUTH_SCOPES, authBaseURL } from '../../../server/auth'

function publicOrigin(request: Request): string {
  const url = new URL(request.url)
  const forwardedProto = request.headers.get('x-forwarded-proto')?.split(',')[0]?.trim()
  const forwardedHost = request.headers.get('x-forwarded-host')?.split(',')[0]?.trim()
  const proto = forwardedProto || url.protocol.replace(':', '')
  const host = forwardedHost || request.headers.get('host') || url.host
  return host ? `${proto}://${host}` : url.origin
}

function metadata(request: Request) {
  return {
    resource: `${publicOrigin(request)}/api/v1/mcp`,
    authorization_servers: [authBaseURL],
    scopes_supported: [...KYLRIX_OAUTH_SCOPES],
    bearer_methods_supported: ['header'],
    resource_name: 'Kylrix MCP',
    resource_documentation: `${authBaseURL}/docs/mcp`,
  }
}

const corsHeaders = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'authorization, content-type, accept',
}

export const Route = createFileRoute('/.well-known/oauth-protected-resource')({
  server: {
    handlers: {
      GET: ({ request }) =>
        new Response(JSON.stringify(metadata(request)), {
          headers: {
            ...corsHeaders,
            'content-type': 'application/json',
            'cache-control': 'public, max-age=300',
          },
        }),
      OPTIONS: () =>
        new Response(null, {
          status: 204,
          headers: { ...corsHeaders, 'access-control-allow-methods': 'GET, OPTIONS' },
        }),
    },
  },
})
