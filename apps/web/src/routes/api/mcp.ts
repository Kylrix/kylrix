import { createFileRoute } from '@tanstack/react-router'
import { mcpGet, mcpHead, mcpPreflight, mcpRpc } from '../../server/mcp-endpoint'

// Legacy alias so MCP clients configured with /api/mcp also work.
export const Route = createFileRoute('/api/mcp')({
  server: {
    handlers: {
      GET: ({ request }) => mcpGet(request),
      HEAD: ({ request }) => mcpHead(request),
      OPTIONS: () => mcpPreflight(),
      POST: ({ request }) => mcpRpc(request),
    },
  },
})
