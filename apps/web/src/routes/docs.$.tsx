import { createFileRoute, redirect } from '@tanstack/react-router'

const DOC_MAP: Record<string, string> = {
  api: 'https://github.com/Kylrix/kylrix/blob/master/docs/api.md',
  mcp: 'https://github.com/Kylrix/kylrix/blob/master/docs/mcp.md',
  oauth2: 'https://github.com/Kylrix/kylrix/blob/master/docs/oauth2.md',
  agents: 'https://github.com/Kylrix/kylrix/blob/master/docs/agents.md',
  markdown: 'https://github.com/Kylrix/kylrix/blob/master/docs/markdown.md',
}

export const Route = createFileRoute('/docs/$')({
  beforeLoad: ({ params }) => {
    const first = params._splat?.split('/').filter(Boolean)[0]
    // A splat also matches the bare `/docs` URL; let the parent page render.
    if (!first) return
    throw redirect({
      href: DOC_MAP[first] || 'https://github.com/Kylrix/kylrix/tree/master/docs',
    })
  },
})
