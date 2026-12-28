import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/api/og')({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const url = new URL(request.url)
        const kind = url.searchParams.get('kind') ?? 'brand'
        if (kind === 'form') {
          return Response.redirect(new URL('/og-image-form.png', url).toString(), 302)
        }
        const id = url.searchParams.get('id') ?? ''
        const slug = url.searchParams.get('slug') ?? ''
        try {
          const [{ resolveOgCard }, { renderOgCard }] = await Promise.all([
            import('../../server/og-data'),
            import('../../server/og-render'),
          ])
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
            const [{ brandCard }, { renderOgCard }] = await Promise.all([
              import('../../server/og-data'),
              import('../../server/og-render'),
            ])
            return await renderOgCard(brandCard())
          } catch {
            return Response.redirect(new URL('/og-image-card.png', url).toString(), 302)
          }
        }
      },
    },
  },
})
