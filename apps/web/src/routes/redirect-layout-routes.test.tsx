// @vitest-environment jsdom
import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

vi.mock('@tanstack/react-router', () => ({
  createFileRoute: (path: string) => (config: Record<string, unknown>) => ({ path, ...config }),
  redirect: (options: unknown) => ({ __redirect: options }),
  Outlet: () => <div data-testid="outlet" />,
}))

vi.mock('../lib/site-meta', () => ({
  staticPageHead: (page: string, path: string) => ({ page, path }),
}))

vi.mock('../server/seo', () => ({
  robotsTxt: (request: Request) => new Response(`robots:${request.url}`),
  sitemapXml: (request: Request) => new Response(`sitemap:${request.url}`),
}))

import { Route as AppIndex } from './_app.app.index'
import { Route as AppTotp } from './_app.totp'
import { Route as VaultTotp } from './vault.totp'
import { Route as WorkspacesIndex } from './_app.workspaces.index'
import { Route as FormsLayout } from './_app.forms'
import { Route as GoalsLayout } from './_app.goals'
import { Route as VaultLayout } from './_app.vault'
import { Route as EventsLayout } from './_app.events'
import { Route as FormRedirect } from './f.$id'
import { Route as GoalRedirect } from './g.$id'
import { Route as EventRedirect } from './e.$id'
import { Route as SettingsAgents } from './_app.settings.agents'
import { Route as LoginCode } from './login.$code'
import { Route as WorkspaceRedirect } from './_app.workspaces.$projectId'
import { Route as PairCode } from './pair.$code'
import { Route as Robots } from './robots[.]txt'
import { Route as Sitemap } from './sitemap[.]xml'

function thrown(fn: () => unknown) {
  let caught: unknown
  try {
    fn()
  } catch (error) {
    caught = error
  }
  return caught
}

function RedirectProbe({ component }: { component: () => unknown }) {
  return <>{component() as never}</>
}

describe('redirect and layout routes', () => {
  it('redirects legacy paths to canonical locations', () => {
    expect(thrown(() => (AppIndex as any).beforeLoad())).toEqual({
      __redirect: { to: '/ideas' },
    })
    expect(thrown(() => (AppTotp as any).beforeLoad())).toEqual({
      __redirect: { to: '/codes' },
    })
    expect(thrown(() => (VaultTotp as any).beforeLoad())).toEqual({
      __redirect: { to: '/codes' },
    })
    expect(thrown(() => (WorkspacesIndex as any).beforeLoad())).toEqual({
      __redirect: { to: '/app' },
    })
    expect(thrown(() => (SettingsAgents as any).beforeLoad())).toEqual({
      __redirect: { to: '/settings', search: { tab: 'agents' } },
    })
    expect(thrown(() => (FormRedirect as any).beforeLoad({ params: { id: 'f1' } }))).toEqual({
      __redirect: { to: '/form/$id', params: { id: 'f1' } },
    })
    expect(thrown(() => (GoalRedirect as any).beforeLoad({ params: { id: 'g1' } }))).toEqual({
      __redirect: { to: '/goal/$id', params: { id: 'g1' } },
    })
    expect(thrown(() => (EventRedirect as any).beforeLoad({ params: { id: 'e1' } }))).toEqual({
      __redirect: { to: '/events/$id', params: { id: 'e1' } },
    })
    expect(thrown(() => (LoginCode as any).beforeLoad({ params: { code: 'abc' } }))).toEqual({
      __redirect: { to: '/pair', search: { code: 'abc' } },
    })
    expect(
      thrown(() => (WorkspaceRedirect as any).beforeLoad({ params: { projectId: 'p1' } })),
    ).toEqual({ __redirect: { to: '/workspace/$id', params: { id: 'p1' } } })
    expect(thrown(() => (PairCode as any).beforeLoad({ params: { code: 'xyz' } }))).toEqual({
      __redirect: { to: '/pair', search: { code: 'xyz' } },
    })
    expect((PairCode as any).head({ params: { code: 'xyz' } })).toEqual({
      page: 'pair',
      path: '/pair/xyz',
    })
  })

  it('renders layout outlets', () => {
    for (const layout of [FormsLayout, GoalsLayout, VaultLayout, EventsLayout]) {
      const { unmount } = render(<RedirectProbe component={(layout as any).component} />)
      expect(screen.getByTestId('outlet')).toBeInTheDocument()
      unmount()
    }
  })

  it('delegates robots and sitemap requests to SEO handlers', async () => {
    const robotsResponse = await (Robots as any).server.handlers.GET({
      request: new Request('https://kylrix.tech/robots.txt'),
    })
    expect(await robotsResponse.text()).toBe('robots:https://kylrix.tech/robots.txt')
    const sitemapResponse = await (Sitemap as any).server.handlers.GET({
      request: new Request('https://kylrix.tech/sitemap.xml'),
    })
    expect(await sitemapResponse.text()).toBe('sitemap:https://kylrix.tech/sitemap.xml')
  })
})
