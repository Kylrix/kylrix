import { createFileRoute } from '@tanstack/react-router'
import {
  metadataOptions,
  protectedResourceHead,
  protectedResourceResponse,
} from '../../../server/oauth-metadata'

export const Route = createFileRoute('/.well-known/oauth-protected-resource/mcp')({
  server: {
    handlers: {
      GET: ({ request }) => protectedResourceResponse(request, '/mcp'),
      HEAD: ({ request }) => protectedResourceHead(request, '/mcp'),
      OPTIONS: () => metadataOptions(),
    },
  },
})
