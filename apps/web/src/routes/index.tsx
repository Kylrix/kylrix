import { createFileRoute } from '@tanstack/react-router'
import { LandingShell } from '../components/landing/LandingShell'
import { getCurrentSession } from '../server/session'

export const Route = createFileRoute('/')({
  loader: async () => {
    try {
      return await getCurrentSession()
    } catch {
      return null
    }
  },
  head: () => ({
    meta: [
      {
        title: 'Kylrix — Zero-Knowledge Secrets & Persistent Memory for Agents',
      },
      {
        name: 'description',
        content:
          'A sovereign, local-first workspace for notes, workflows, and zero-knowledge vault items. Give Claude Code, Cursor, and VS Code persistent memory without exposing raw keys.',
      },
      {
        property: 'og:title',
        content: 'Kylrix — Zero-Knowledge Secrets & Persistent Memory for Agents',
      },
      {
        property: 'og:description',
        content:
          'Zero-knowledge secrets and persistent memory for AI coding agents. Local-first SQLite workspace, native MCP bridge, and single-container self-hosting.',
      },
      {
        property: 'og:image',
        content: '/logo.svg',
      },
    ],
    links: [
      {
        rel: 'stylesheet',
        href: 'https://api.fontshare.com/v2/css?f[]=clash-display@500,600,700&f[]=satoshi@400,500,700&display=swap',
      },
      {
        rel: 'stylesheet',
        href: 'https://fonts.googleapis.com/css2?family=Manrope:wght@400;500;600;700;800&family=JetBrains+Mono:wght@400;500;600&display=swap',
      },
    ],
  }),
  component: LandingPage,
})

function LandingPage() {
  const user = Route.useLoaderData()
  return <LandingShell user={user} />
}
