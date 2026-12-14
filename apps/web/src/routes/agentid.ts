import { createFileRoute } from '@tanstack/react-router'
import { initiateAgentIdSignIn } from '../server/agentid-signin'

export const Route = createFileRoute('/agentid')({
  server: {
    handlers: {
      GET: ({ request }) => initiateAgentIdSignIn(request),
    },
  },
})
