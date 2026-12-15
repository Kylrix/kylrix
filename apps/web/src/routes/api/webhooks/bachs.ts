import { createFileRoute } from '@tanstack/react-router'
import { handleBachsWebhook } from '../../../server/billing/webhooks'

export const Route = createFileRoute('/api/webhooks/bachs')({
  server: {
    handlers: {
      GET: () => new Response('Bachs webhook endpoint active', { status: 200 }),
      POST: ({ request }) => handleBachsWebhook(request),
    },
  },
})
