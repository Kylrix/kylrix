import { createFileRoute } from '@tanstack/react-router'
import { oauthProviderOpenIdConfigMetadata } from '@better-auth/oauth-provider'
import { auth } from '../../../server/auth'

const handler = oauthProviderOpenIdConfigMetadata(auth)

export const Route = createFileRoute('/.well-known/openid-configuration')({
  server: {
    handlers: {
      GET: ({ request }) => handler(request),
    },
  },
})
