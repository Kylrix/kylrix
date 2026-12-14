import { createFileRoute } from '@tanstack/react-router'
import { handleDiscordGet, handleDiscordPost } from '../../../server/discord'

const corsHeaders = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'authorization, content-type',
  'access-control-allow-methods': 'GET, POST, OPTIONS',
}

// Discord points the interactions endpoint URL at either /api/discord or this
// alias, depending on how the application was configured.
export const Route = createFileRoute('/api/discord/interactions')({
  server: {
    handlers: {
      OPTIONS: () => new Response(null, { status: 204, headers: corsHeaders }),
      GET: async ({ request }) => handleDiscordGet(request),
      POST: async ({ request }) => handleDiscordPost(request),
    },
  },
})
