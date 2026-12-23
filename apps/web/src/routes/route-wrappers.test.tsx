// @vitest-environment jsdom
import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  redirect: vi.fn((options: unknown) => ({ __redirect: options })),
  staticPageHead: vi.fn((page: string, path: string) => ({ page, path })),
}))

vi.mock('@tanstack/react-router', () => ({
  createFileRoute: (path: string) => (config: Record<string, unknown>) => ({
    path,
    ...config,
  }),
  redirect: mocks.redirect,
  Outlet: () => <div data-testid="outlet">Outlet content</div>,
}))
vi.mock('../lib/site-meta', () => ({
  staticPageHead: mocks.staticPageHead,
}))

import { Route as AppIndexRoute } from './_app.app.index'
import { Route as EventsRoute } from './_app.events'
import { Route as FormsRoute } from './_app.forms'
import { Route as GoalsRoute } from './_app.goals'
import { Route as SettingsAgentsRoute } from './_app.settings.agents'
import { Route as TotpRoute } from './_app.totp'
import { Route as VaultRoute } from './_app.vault'
import { Route as WorkspaceProjectRoute } from './_app.workspaces.$projectId'
import { Route as WorkspacesIndexRoute } from './_app.workspaces.index'
import { Route as EventShortRoute } from './e.$id'
import { Route as FormShortRoute } from './f.$id'
import { Route as GoalShortRoute } from './g.$id'
import { Route as LoginCodeRoute } from './login.$code'
import { Route as PairCodeRoute } from './pair.$code'
import { Route as VaultTotpRoute } from './vault.totp'

type RedirectRoute = {
  beforeLoad: (context: {
    params: { id?: string; code?: string; projectId?: string }
  }) => unknown
  head?: (context: { params: { code: string } }) => unknown
  component?: () => React.ReactNode
}

const thrownRedirect = (
  route: unknown,
  params: { id?: string; code?: string; projectId?: string } = {},
) => {
  try {
    ;(route as RedirectRoute).beforeLoad({ params })
  } catch (error) {
    return error
  }
  throw new Error('Expected beforeLoad to redirect')
}

describe('redirect route wrappers', () => {
  it.each([
    [AppIndexRoute, {}, { to: '/ideas' }],
    [SettingsAgentsRoute, {}, { to: '/settings', search: { tab: 'agents' } }],
    [TotpRoute, {}, { to: '/codes' }],
    [VaultTotpRoute, {}, { to: '/codes' }],
    [WorkspacesIndexRoute, {}, { to: '/app' }],
    [WorkspaceProjectRoute, { projectId: 'p1' }, { to: '/workspace/$id', params: { id: 'p1' } }],
    [EventShortRoute, { id: 'e1' }, { to: '/events/$id', params: { id: 'e1' } }],
    [FormShortRoute, { id: 'f1' }, { to: '/form/$id', params: { id: 'f1' } }],
    [GoalShortRoute, { id: 'g1' }, { to: '/goal/$id', params: { id: 'g1' } }],
    [LoginCodeRoute, { code: 'c1' }, { to: '/pair', search: { code: 'c1' } }],
  ])('redirects %j using expected target', (route, params, expected) => {
    expect(thrownRedirect(route, params)).toEqual({ __redirect: expected })
  })

  it('builds head metadata and redirects pair codes', () => {
    expect((PairCodeRoute as unknown as RedirectRoute).head?.({ params: { code: 'abc' } })).toEqual({
      page: 'pair',
      path: '/pair/abc',
    })
    expect(mocks.staticPageHead).toHaveBeenCalledWith('pair', '/pair/abc')
    expect(thrownRedirect(PairCodeRoute, { code: 'abc' })).toEqual({
      __redirect: { to: '/pair', search: { code: 'abc' } },
    })
  })
})

describe('layout route wrappers', () => {
  it.each([EventsRoute, FormsRoute, GoalsRoute, VaultRoute])(
    'renders the outlet',
    (route) => {
      const Component = (route as unknown as RedirectRoute).component!
      const view = render(<Component />)
      expect(screen.getByTestId('outlet')).toHaveTextContent('Outlet content')
      view.unmount()
    },
  )
})
