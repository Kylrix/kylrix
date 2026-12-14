import { createFileRoute } from '@tanstack/react-router'
import { handleKelviqWebhook } from '../../../server/billing/webhooks'

// Canonical webhook URL shared with the Next deployment.
export const Route = createFileRoute('/api/webhooks/kelviq')({
  server: {
    handlers: {
      GET: () => new Response('Kelviq webhook endpoint active', { status: 200 }),
      POST: ({ request }) => handleKelviqWebhook(request),
    },
  },
})
