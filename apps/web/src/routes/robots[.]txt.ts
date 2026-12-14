import { createFileRoute } from '@tanstack/react-router'
import { robotsTxt } from '../server/seo'

export const Route = createFileRoute('/robots.txt')({
  server: {
    handlers: {
      GET: ({ request }) => robotsTxt(request),
    },
  },
})
