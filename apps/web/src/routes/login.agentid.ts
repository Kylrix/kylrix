import { createFileRoute } from '@tanstack/react-router'
import { initiateAgentIdSignIn } from '../server/agentid-signin'

// Alias of /agentid so links shared from the Next app keep working.
export const Route = createFileRoute('/login/agentid')({
  server: {
    handlers: {
      GET: ({ request }) => initiateAgentIdSignIn(request),
    },
  },
})
