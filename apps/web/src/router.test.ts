import { describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  createRouter: vi.fn(() => ({ router: true })),
}))

vi.mock('@tanstack/react-router', () => ({
  createRouter: mocks.createRouter,
}))

vi.mock('./components/shell/RoutePending', () => ({
  RoutePending: () => null,
}))

vi.mock('./routeTree.gen', () => ({
  routeTree: { tree: true },
}))

import { getRouter } from './router'

describe('getRouter', () => {
  it('builds the router with app defaults', () => {
    const router = getRouter()
    expect(router).toEqual({ router: true })
    expect(mocks.createRouter).toHaveBeenCalledWith({
      routeTree: { tree: true },
      scrollRestoration: true,
      defaultPreload: 'intent',
      defaultPreloadStaleTime: 30_000,
      defaultPendingMs: 250,
      defaultPendingMinMs: 200,
      defaultPendingComponent: expect.any(Function),
    })
  })
})
