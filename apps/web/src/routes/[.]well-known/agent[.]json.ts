import { createFileRoute } from '@tanstack/react-router'
import { agentManifest, agentManifestOptions } from '../../server/agent-manifest'

export const Route = createFileRoute('/.well-known/agent.json')({
  server: {
    handlers: {
      GET: ({ request }) => agentManifest(request),
      OPTIONS: () => agentManifestOptions(),
    },
  },
})
