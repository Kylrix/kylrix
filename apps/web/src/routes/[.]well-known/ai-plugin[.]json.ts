import { createFileRoute } from '@tanstack/react-router'
import { agentManifest, agentManifestOptions } from '../../server/agent-manifest'

// Legacy alias for the agent manifest.
export const Route = createFileRoute('/.well-known/ai-plugin.json')({
  server: {
    handlers: {
      GET: ({ request }) => agentManifest(request),
      OPTIONS: () => agentManifestOptions(),
    },
  },
})
