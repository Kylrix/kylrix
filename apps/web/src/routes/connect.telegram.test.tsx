// @vitest-environment jsdom
import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  loaderData: { user: null as null | { name?: string | null; email?: string | null } },
  getCurrentSession: vi.fn(),
  staticPageHead: vi.fn((page: string) => ({ page })),
}))

vi.mock('@tanstack/react-router', () => ({
  createFileRoute: (path: string) => (config: Record<string, unknown>) => ({
    path,
    ...config,
    useLoaderData: () => mocks.loaderData,
  }),
  Link: ({ to, children }: { to: string; children: React.ReactNode }) => (
    <a href={to}>{children}</a>
  ),
}))

vi.mock('../lib/site-meta', () => ({
  staticPageHead: mocks.staticPageHead,
}))

vi.mock('../components/auth/SignInButton', () => ({
  SignInButton: ({ label, className }: { label: string; className?: string }) => (
    <button className={className}>{label}</button>
  ),
}))

vi.mock('../server/session', () => ({
  getCurrentSession: mocks.getCurrentSession,
}))

import { Route } from './connect.telegram'

beforeEach(() => {
  vi.clearAllMocks()
  mocks.loaderData = { user: null }
  mocks.getCurrentSession.mockResolvedValue(null)
})

describe('Telegram connect page', () => {
  it('builds head metadata and loads the current session', async () => {
    expect((Route as any).head()).toEqual({ page: 'connectTelegram' })
    await expect((Route as any).loader()).resolves.toEqual({ user: null })
    expect(mocks.getCurrentSession).toHaveBeenCalledTimes(1)
  })

  it('shows the signed-in setup link with user name or email fallback', () => {
    const Page = (Route as any).component
    mocks.loaderData = { user: { name: 'Ada', email: 'ada@example.com' } }
    const first = render(<Page />)
    expect(screen.getByText('Signed in as Ada')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Open Telegram setup/ })).toHaveAttribute(
      'href',
      '/settings',
    )
    expect(screen.getByText('Idea search & quick capture')).toBeInTheDocument()
    first.unmount()

    mocks.loaderData = { user: { name: null, email: 'ada@example.com' } }
    render(<Page />)
    expect(screen.getByText('Signed in as ada@example.com')).toBeInTheDocument()
  })

  it('shows sign-in prompt for signed-out visitors', () => {
    const Page = (Route as any).component
    render(<Page />)
    expect(screen.getByRole('button', { name: 'Sign in to link Telegram' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /Open Telegram setup/ })).not.toBeInTheDocument()
    expect(screen.getByText('Milestone & goal tracking')).toBeInTheDocument()
  })
})
