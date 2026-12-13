import { createFileRoute } from '@tanstack/react-router'
import { handleBlockBeeWebhook } from '../server/billing/webhooks'

export const Route = createFileRoute('/billing/notify')({
  server: {
    handlers: {
      GET: () => new Response('*ok*', { status: 200 }),
      POST: ({ request }) => handleBlockBeeWebhook(request),
    },
  },
})
