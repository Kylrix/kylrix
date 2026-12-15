import { createFileRoute } from '@tanstack/react-router'
import { mcpGet, mcpHead, mcpPreflight, mcpRpc } from '../../../server/mcp-endpoint'

export const Route = createFileRoute('/api/v1/mcp')({
  server: {
    handlers: {
      GET: ({ request }) => mcpGet(request),
      HEAD: ({ request }) => mcpHead(request),
      OPTIONS: () => mcpPreflight(),
      POST: ({ request }) => mcpRpc(request),
    },
  },
})
