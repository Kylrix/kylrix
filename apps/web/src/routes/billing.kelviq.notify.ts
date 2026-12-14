import { createFileRoute } from '@tanstack/react-router'
import { handleKelviqWebhook } from '../server/billing/webhooks'

export const Route = createFileRoute('/billing/kelviq/notify')({
  server: {
    handlers: {
      GET: () => new Response('Kelviq webhook endpoint active', { status: 200 }),
      POST: ({ request }) => handleKelviqWebhook(request),
    },
  },
})
