import { createFileRoute } from '@tanstack/react-router'
import { mcpGet, mcpHead, mcpPreflight, mcpRpc } from '../server/mcp-endpoint'

// Canonical short MCP endpoint advertised in the agent manifest; mirrors
// /api/v1/mcp so MCP clients configured with either URL work.
export const Route = createFileRoute('/mcp')({
  server: {
    handlers: {
      GET: ({ request }) => mcpGet(request),
      HEAD: ({ request }) => mcpHead(request),
      OPTIONS: () => mcpPreflight(),
      POST: ({ request }) => mcpRpc(request),
    },
  },
})
