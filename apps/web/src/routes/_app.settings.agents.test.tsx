// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  redirect: vi.fn((options: unknown) => ({ __redirect: options })),
}))

vi.mock('@tanstack/react-router', () => ({
  createFileRoute: (path: string) => (config: Record<string, unknown>) => ({
    path,
    ...config,
  }),
  redirect: mocks.redirect,
}))

import { Route } from './_app.settings.agents'

describe('settings agents route', () => {
  it('redirects to the settings agents tab before loading', () => {
    expect(Route.path).toBe('/_app/settings/agents')
    expect(() => (Route as any).beforeLoad()).toThrow()
    expect(mocks.redirect).toHaveBeenCalledWith({
      to: '/settings',
      search: { tab: 'agents' },
    })
  })
})
