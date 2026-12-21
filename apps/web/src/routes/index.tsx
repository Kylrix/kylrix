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
        title: 'Kylrix — Zero-Exposure Secrets & Persistent Memory for Agents',
      },
      {
        name: 'description',
        content:
          'Zero-exposure secrets (with a personal keychain) and persistent memory for terminal agents. One local-first workspace for Claude Code, Codex, Cursor, and VS Code—keep API keys out of prompts and project context across sessions.',
      },
      {
        property: 'og:title',
        content: 'Kylrix — Zero-Exposure Secrets & Persistent Memory for Agents',
      },
      {
        property: 'og:description',
        content:
          'Zero-exposure secrets and persistent memory for coding agents. Connect Claude Code, Codex, Cursor, and VS Code through native MCP while a personal-key vault keeps raw keys out of prompts and terminal history.',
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
        content: 'Kylrix — zero-exposure secrets and persistent memory for agents',
      },
      {
        name: 'twitter:card',
        content: 'summary_large_image',
      },
      {
        name: 'twitter:title',
        content: 'Kylrix — Zero-Exposure Secrets & Persistent Memory for Agents',
      },
      {
        name: 'twitter:description',
        content:
          'Zero-exposure secrets and persistent memory for coding agents. Connect Claude Code, Codex, Cursor, and VS Code through native MCP while a personal-key vault keeps raw keys out of prompts and terminal history.',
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
