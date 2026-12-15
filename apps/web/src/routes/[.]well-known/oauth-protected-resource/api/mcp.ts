import { createFileRoute } from '@tanstack/react-router'
import {
  metadataOptions,
  protectedResourceHead,
  protectedResourceResponse,
} from '../../../../server/oauth-metadata'

export const Route = createFileRoute('/.well-known/oauth-protected-resource/api/mcp')({
  server: {
    handlers: {
      GET: ({ request }) => protectedResourceResponse(request, '/api/mcp'),
      HEAD: ({ request }) => protectedResourceHead(request, '/api/mcp'),
      OPTIONS: () => metadataOptions(),
    },
  },
})
