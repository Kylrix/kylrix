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
        title: 'Kylrix — Zero-Exposure to Agents & Persistent Memory',
      },
      {
        name: 'description',
        content:
          'Secrets kept out of agent prompts and persistent memory for terminal agents. One local-first workspace for Claude Code, Codex, Cursor, and VS Code; default managed accounts can be server-unwrapped until you set a master password or passkey (then zero-knowledge).',
      },
      {
        property: 'og:title',
        content: 'Kylrix — Zero-Exposure to Agents & Persistent Memory',
      },
      {
        property: 'og:description',
        content:
          'Zero-exposure agent secrets (raw keys stay out of prompts and agent context) and persistent memory for coding agents. Client-encrypted vaults; default managed accounts can be server-unwrapped until you set a master password or passkey, then zero-knowledge.',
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
        content: 'Kylrix — secrets agents never see and persistent memory',
      },
      {
        name: 'twitter:card',
        content: 'summary_large_image',
      },
      {
        name: 'twitter:title',
        content: 'Kylrix — Zero-Exposure to Agents & Persistent Memory',
      },
      {
        name: 'twitter:description',
        content:
          'Zero-exposure agent secrets (raw keys stay out of prompts and agent context) and persistent memory for coding agents. Client-encrypted vaults; default managed accounts can be server-unwrapped until you set a master password or passkey, then zero-knowledge.',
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
