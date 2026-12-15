import { createFileRoute } from '@tanstack/react-router'
import {
  metadataOptions,
  protectedResourceHead,
  protectedResourceResponse,
} from '../../../../../server/oauth-metadata'

export const Route = createFileRoute('/.well-known/oauth-protected-resource/api/v1/mcp')({
  server: {
    handlers: {
      GET: ({ request }) => protectedResourceResponse(request, '/api/v1/mcp'),
      HEAD: ({ request }) => protectedResourceHead(request, '/api/v1/mcp'),
      OPTIONS: () => metadataOptions(),
    },
  },
})
