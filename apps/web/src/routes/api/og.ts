import { createFileRoute } from '@tanstack/react-router'
import { brandCard, resolveOgCard } from '../../server/og-data'
import { renderOgCard } from '../../server/og-render'

export const Route = createFileRoute('/api/og')({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const url = new URL(request.url)
        const kind = url.searchParams.get('kind') ?? 'brand'
        const id = url.searchParams.get('id') ?? ''
        const slug = url.searchParams.get('slug') ?? ''
        try {
          const card = await resolveOgCard({ kind, id, slug })
          return await renderOgCard(card)
        } catch (error) {
          console.error(
            JSON.stringify({
              time: new Date().toISOString(),
              level: 'error',
              event: 'og.render_failed',
              kind,
              message: error instanceof Error ? error.message : String(error),
            }),
          )
          try {
            return await renderOgCard(brandCard())
          } catch {
            return new Response('Unable to render preview image', {
              status: 500,
              headers: { 'Content-Type': 'text/plain; charset=utf-8' },
            })
          }
        }
      },
    },
  },
})
