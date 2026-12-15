import { createFileRoute } from '@tanstack/react-router'
import { oauthProviderAuthServerMetadata } from '@better-auth/oauth-provider'
import { auth } from '../../../../../server/auth'
import {
  metadataOptions,
  wellKnownMetadataGet,
  wellKnownMetadataHead,
} from '../../../../../server/oauth-metadata'

const handler = oauthProviderAuthServerMetadata(auth)

export const Route = createFileRoute('/.well-known/oauth-authorization-server/api/v1/mcp')({
  server: {
    handlers: {
      GET: ({ request }) => wellKnownMetadataGet(request, handler),
      HEAD: ({ request }) => wellKnownMetadataHead(request, handler),
      OPTIONS: () => metadataOptions(),
    },
  },
})
