// @vitest-environment jsdom
import { act, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  loaderData: { user: null as { id: string } | null, mcpUri: 'https://kylrix.tech/mcp' },
  getCurrentSession: vi.fn(),
  siteOrigin: vi.fn(() => 'https://kylrix.tech'),
  siteMetaImagePath: vi.fn(() => '/og.png'),
}))

vi.mock('@tanstack/react-router', () => ({
  createFileRoute: (path: string) => (options: Record<string, unknown>) => ({
    path,
    ...options,
    useLoaderData: () => mocks.loaderData,
  }),
}))

vi.mock('../server/session', () => ({
  getCurrentSession: mocks.getCurrentSession,
}))

vi.mock('../lib/site-meta', () => ({
  siteOrigin: mocks.siteOrigin,
  siteMetaImagePath: mocks.siteMetaImagePath,
}))

vi.mock('../components/landing/LandingShell', () => ({
  LandingShell: ({ user, mcpUri }: { user: unknown; mcpUri: string }) => (
    <div data-testid="landing-shell">
      <span data-testid="user">{user ? (user as { id: string }).id : 'none'}</span>
      <span data-testid="mcp-uri">{mcpUri}</span>
    </div>
  ),
}))

import { Route } from './index'

const getCurrentSession = mocks.getCurrentSession

beforeEach(() => {
  vi.clearAllMocks()
  mocks.loaderData = { user: null, mcpUri: 'https://kylrix.tech/mcp' }
  mocks.siteOrigin.mockReturnValue('https://kylrix.tech')
  mocks.siteMetaImagePath.mockReturnValue('/og.png')
  getCurrentSession.mockResolvedValue(null)
})

describe('landing route', () => {
  it('builds head metadata', () => {
    const head = (Route as any).head()
    expect(head.meta).toContainEqual({ title: 'Kylrix — Zero-Exposure to Agents & Persistent Memory' })
    expect(head.meta).toContainEqual({ property: 'og:url', content: 'https://kylrix.tech/' })
    expect(head.meta).toContainEqual({ property: 'og:image', content: '/og.png' })
    expect(head.meta).toContainEqual({ name: 'twitter:image', content: '/og.png' })
  })

  it('loads the session or falls back on error', async () => {
    getCurrentSession.mockResolvedValueOnce({ id: 'u1' })
    await expect((Route as any).loader()).resolves.toEqual({
      user: { id: 'u1' },
      mcpUri: 'https://kylrix.tech/mcp',
    })

    getCurrentSession.mockRejectedValueOnce(new Error('down'))
    await expect((Route as any).loader()).resolves.toEqual({
      user: null,
      mcpUri: 'https://kylrix.tech/mcp',
    })
  })

  it('syncs session on mount, visibility events, and ignores stale updates', async () => {
    mocks.loaderData = { user: { id: 'loader-user' }, mcpUri: 'https://kylrix.tech/mcp' }
    getCurrentSession.mockResolvedValueOnce({ id: 'synced-user' })
    const Page = (Route as any).component as () => React.ReactNode
    const { rerender, unmount } = render(<Page />)
    expect(screen.getByTestId('mcp-uri')).toHaveTextContent('https://kylrix.tech/mcp')

    await waitFor(() => expect(screen.getByTestId('user')).toHaveTextContent('synced-user'))

    getCurrentSession.mockResolvedValueOnce({ id: 'pageshow-user' })
    await act(async () => {
      const event = new Event('pageshow')
      Object.defineProperty(event, 'persisted', { value: true })
      window.dispatchEvent(event)
      await Promise.resolve()
    })
    await waitFor(() => expect(screen.getByTestId('user')).toHaveTextContent('pageshow-user'))

    expect(getCurrentSession).toHaveBeenCalledTimes(2)
    await act(async () => {
      const event = new Event('pageshow')
      Object.defineProperty(event, 'persisted', { value: false })
      window.dispatchEvent(event)
      await Promise.resolve()
    })
    expect(getCurrentSession).toHaveBeenCalledTimes(2)

    getCurrentSession.mockResolvedValueOnce({ id: 'login-user' })
    await act(async () => {
      window.dispatchEvent(new Event('kylrix:auth:login'))
      await Promise.resolve()
    })
    expect(getCurrentSession).toHaveBeenCalledTimes(3)
    await waitFor(() => expect(screen.getByTestId('user')).toHaveTextContent('login-user'))

    getCurrentSession.mockRejectedValueOnce(new Error('offline'))
    await act(async () => {
      window.dispatchEvent(new Event('kylrix:auth:logout'))
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(screen.getByTestId('user')).toHaveTextContent('login-user')

    mocks.loaderData = { user: { id: 'new-loader' }, mcpUri: 'https://kylrix.tech/mcp' }
    await act(async () => {
      rerender(<Page />)
      await Promise.resolve()
    })
    await waitFor(() => expect(screen.getByTestId('user')).toHaveTextContent('new-loader'))

    getCurrentSession.mockResolvedValueOnce(null)
    await act(async () => {
      window.dispatchEvent(new Event('kylrix:auth:logout'))
      await Promise.resolve()
    })
    await waitFor(() => expect(screen.getByTestId('user')).toHaveTextContent('none'))

    let resolvePending!: (value: unknown) => void
    getCurrentSession.mockReturnValueOnce(
      new Promise((resolve) => {
        resolvePending = resolve
      }),
    )
    const pending = render(<Page />)
    await act(async () => {
      await Promise.resolve()
    })
    pending.unmount()
    await act(async () => {
      resolvePending({ id: 'too-late' })
      await Promise.resolve()
    })

    unmount()
  })
})
