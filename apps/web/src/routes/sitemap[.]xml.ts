import { createFileRoute } from '@tanstack/react-router'
import { sitemapXml } from '../server/seo'

export const Route = createFileRoute('/sitemap.xml')({
  server: {
    handlers: {
      GET: ({ request }) => sitemapXml(request),
    },
  },
})
