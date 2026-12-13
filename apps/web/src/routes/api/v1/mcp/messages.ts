import { createFileRoute } from '@tanstack/react-router'

const corsHeaders = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': 'POST, OPTIONS',
}

const unsupported = () =>
  new Response(
    JSON.stringify({
      jsonrpc: '2.0',
      id: null,
      error: {
        code: -32000,
        message: 'The legacy SSE transport is retired. POST JSON-RPC directly to /api/v1/mcp.',
      },
    }),
    { status: 410, headers: { ...corsHeaders, 'content-type': 'application/json' } },
  )

export const Route = createFileRoute('/api/v1/mcp/messages')({
  server: {
    handlers: {
      OPTIONS: () => new Response(null, { status: 204, headers: corsHeaders }),
      POST: unsupported,
      GET: unsupported,
      DELETE: unsupported,
    },
  },
})
