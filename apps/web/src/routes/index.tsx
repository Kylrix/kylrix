import { useEffect, useState } from 'react'
import { createFileRoute } from '@tanstack/react-router'
import { LandingShell } from '../components/landing/LandingShell'
import { getCurrentSession } from '../server/session'
import { siteMetaImagePath, siteOrigin } from '../lib/site-meta'

export const Route = createFileRoute('/')({
  loader: async () => {
    const mcpUri = `${siteOrigin()}/mcp`
    try {
      return { user: await getCurrentSession(), mcpUri }
    } catch {
      return { user: null, mcpUri }
    }
  },
  head: () => ({
    meta: [
      {
        title: 'Kylrix — Encrypted Secrets & Persistent Memory for Agents',
      },
      {
        name: 'description',
        content:
          'A sovereign, local-first workspace for notes, workflows, and client-encrypted vault items. Personal keychains stay zero-exposure; give Claude Code, Cursor, and VS Code persistent memory without pasting raw keys into prompts.',
      },
      {
        property: 'og:title',
        content: 'Kylrix — Encrypted Secrets & Persistent Memory for Agents',
      },
      {
        property: 'og:description',
        content:
          'Client-encrypted secrets and persistent memory for AI coding agents. Personal keychains stay zero-exposure; local-first SQLite workspace, native MCP bridge, and single-container self-hosting.',
      },
      {
        property: 'og:url',
        content: `${siteOrigin()}/`,
      },
      {
        property: 'og:image',
        content: siteMetaImagePath(),
      },
      {
        property: 'og:image:type',
        content: 'image/png',
      },
      {
        property: 'og:image:width',
        content: '1200',
      },
      {
        property: 'og:image:height',
        content: '630',
      },
      {
        property: 'og:image:alt',
        content: 'Kylrix — encrypted secrets and persistent memory for agents',
      },
      {
        name: 'twitter:card',
        content: 'summary_large_image',
      },
      {
        name: 'twitter:title',
        content: 'Kylrix — Encrypted Secrets & Persistent Memory for Agents',
      },
      {
        name: 'twitter:description',
        content:
          'Client-encrypted secrets and persistent memory for AI coding agents. Personal keychains stay zero-exposure; local-first SQLite workspace, native MCP bridge, and single-container self-hosting.',
      },
      {
        name: 'twitter:image',
        content: siteMetaImagePath(),
      },
    ],
  }),
  component: LandingPage,
})

function LandingPage() {
  const { user: loaderUser, mcpUri } = Route.useLoaderData()
  const [user, setUser] = useState(loaderUser)

  useEffect(() => {
    setUser(loaderUser)
  }, [loaderUser])

  useEffect(() => {
    let active = true
    const sync = () => {
      void getCurrentSession()
        .then((next) => {
          if (active) setUser(next)
        })
        .catch(() => undefined)
    }
    sync()
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) sync()
    }
    const onAuthChange = () => sync()
    window.addEventListener('pageshow', onPageShow)
    window.addEventListener('kylrix:auth:login', onAuthChange)
    window.addEventListener('kylrix:auth:logout', onAuthChange)
    return () => {
      active = false
      window.removeEventListener('pageshow', onPageShow)
      window.removeEventListener('kylrix:auth:login', onAuthChange)
      window.removeEventListener('kylrix:auth:logout', onAuthChange)
    }
  }, [])

  return <LandingShell user={user} mcpUri={mcpUri} />
}
