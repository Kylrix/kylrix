import { createFileRoute } from '@tanstack/react-router'
import { mcpDiscovery, mcpPreflight, mcpRpc } from '../../../server/mcp-endpoint'

export const Route = createFileRoute('/api/v1/mcp')({
  server: {
    handlers: {
      GET: ({ request }) => mcpDiscovery(request),
      OPTIONS: () => mcpPreflight(),
      POST: ({ request }) => mcpRpc(request),
    },
  },
})
