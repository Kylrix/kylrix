import { createFileRoute } from '@tanstack/react-router'
import { oauthProviderOpenIdConfigMetadata } from '@better-auth/oauth-provider'
import { auth } from '../../../../../server/auth'
import {
  metadataOptions,
  wellKnownMetadataGet,
  wellKnownMetadataHead,
} from '../../../../../server/oauth-metadata'

const handler = oauthProviderOpenIdConfigMetadata(auth)

export const Route = createFileRoute('/.well-known/openid-configuration/api/v1/mcp')({
  server: {
    handlers: {
      GET: ({ request }) => wellKnownMetadataGet(request, handler),
      HEAD: ({ request }) => wellKnownMetadataHead(request, handler),
      OPTIONS: () => metadataOptions(),
    },
  },
})
