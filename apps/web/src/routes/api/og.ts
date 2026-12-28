import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/api/og')({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const url = new URL(request.url)
        const kind = url.searchParams.get('kind') ?? 'brand'
        const id = url.searchParams.get('id') ?? ''
        const slug = url.searchParams.get('slug') ?? ''
        try {
          const [{ resolveOgCard }, { renderOgCardPng }] = await Promise.all([
            import('../../server/og-data'),
            import('../../server/og-card-render'),
          ])
          const card = await resolveOgCard({ kind, id, slug })
          return await renderOgCardPng(card)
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
            const { renderOgCardPng } = await import('../../server/og-card-render')
            const fallback = {
              kind,
              eyebrow: 'KYLRIX · PREVIEW',
              title: 'Preview unavailable',
              description: 'This preview could not be generated. Open the link on Kylrix to view it.',
              chips: ['Kylrix', 'Open on Kylrix'],
              accent: ['#6366F1', '#22D3EE'] as [string, string],
              visual: 'vault' as const,
              data: { counts: ['Open on Kylrix', 'Local-first workspace'] },
            }
            return await renderOgCardPng(fallback)
          } catch {
            return new Response('Preview unavailable', { status: 500 })
          }
        }
      },
    },
  },
})
