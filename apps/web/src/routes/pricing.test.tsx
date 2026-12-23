// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react'
import type { ReactNode } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  loaderData: { user: null as any },
  getCurrentSession: vi.fn(),
  staticPageHead: vi.fn((page: string) => ({ page })),
  navigate: vi.fn(),
  openLogin: vi.fn(),
}))

vi.mock('@tanstack/react-router', () => ({
  createFileRoute: (path: string) => (options: Record<string, unknown>) => ({
    path,
    ...options,
    useLoaderData: () => mocks.loaderData,
  }),
  Link: ({ to, children, ...rest }: { to: string; children: ReactNode; [key: string]: unknown }) => (
    <a href={to} {...rest}>
      {children}
    </a>
  ),
  useNavigate: () => mocks.navigate,
}))

vi.mock('../lib/site-meta', () => ({
  staticPageHead: mocks.staticPageHead,
}))

vi.mock('../server/session', () => ({
  getCurrentSession: mocks.getCurrentSession,
}))

vi.mock('../components/auth/LoginDrawerProvider', () => ({
  useLoginDrawer: () => ({ open: mocks.openLogin }),
}))

vi.mock('../components/shell/Topbar', () => ({
  Topbar: ({ signedIn, avatar }: { signedIn: boolean; avatar?: ReactNode }) => (
    <div data-testid="topbar" data-signed-in={String(signedIn)}>
      {avatar}
    </div>
  ),
}))

vi.mock('../components/common/IdentityAvatar', () => ({
  IdentityAvatar: (props: Record<string, unknown>) => (
    <div
      data-testid="avatar"
      data-src={String(props.src)}
      data-user-id={String(props.userId)}
      data-display-name={String(props.displayName)}
      data-username={String(props.username)}
      data-email={String(props.email)}
      data-size={String(props.size)}
    >
      {String(props.fallback)}
    </div>
  ),
}))

import { Route } from './pricing'

beforeEach(() => {
  vi.clearAllMocks()
  mocks.loaderData = { user: null }
  mocks.getCurrentSession.mockResolvedValue(null)
  mocks.navigate.mockResolvedValue(undefined)
})

describe('pricing route', () => {
  it('builds head and loads the current user with fallback', async () => {
    expect((Route as any).head()).toEqual({ page: 'pricing' })
    expect(mocks.staticPageHead).toHaveBeenCalledWith('pricing')

    mocks.getCurrentSession.mockResolvedValueOnce({ id: 'u1' })
    await expect((Route as any).loader()).resolves.toEqual({ user: { id: 'u1' } })

    mocks.getCurrentSession.mockRejectedValueOnce(new Error('down'))
    await expect((Route as any).loader()).resolves.toEqual({ user: null })
  })

  it('renders plans and routes signed-out users through login or free signup', () => {
    const Page = (Route as any).component as () => ReactNode
    render(<Page />)
    expect(screen.getByTestId('topbar')).toHaveAttribute('data-signed-in', 'false')
    expect(screen.queryByTestId('avatar')).not.toBeInTheDocument()
    expect(screen.getByText('Best for teams')).toBeInTheDocument()
    expect(screen.getByText('forever')).toBeInTheDocument()
    expect(screen.getByText('Yearly: $126 (12 months for the price of 10.5).')).toBeInTheDocument()
    expect(
      screen.getByText(
        'Yearly: $630 base + $105/year per extra seat (12 months for the price of 10.5).',
      ),
    ).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Start free' }))
    expect(mocks.navigate).toHaveBeenCalledWith({ to: '/app' })

    fireEvent.click(screen.getByRole('button', { name: 'Choose Pro' }))
    fireEvent.click(screen.getByRole('button', { name: 'Choose Teams' }))
    expect(mocks.openLogin).toHaveBeenCalledTimes(2)
  })

  it('sends signed-in users to checkout and renders avatar fallbacks', () => {
    const Page = (Route as any).component as () => ReactNode

    mocks.loaderData = {
      user: {
        id: 'u1',
        name: 'Ada Lovelace',
        email: 'ada@example.com',
        username: 'ada',
        image: 'https://example.com/a.png',
      },
    }
    const first = render(<Page />)
    expect(screen.getByTestId('topbar')).toHaveAttribute('data-signed-in', 'true')
    const avatar = screen.getByTestId('avatar')
    expect(avatar).toHaveTextContent('A')
    expect(avatar).toHaveAttribute('data-src', 'https://example.com/a.png')
    expect(avatar).toHaveAttribute('data-display-name', 'Ada Lovelace')
    expect(avatar).toHaveAttribute('data-email', 'ada@example.com')

    fireEvent.click(screen.getByRole('button', { name: 'Choose Pro' }))
    expect(mocks.navigate).toHaveBeenCalledWith({
      to: '/billing/checkout',
      search: { planId: 'PRO_MONTH', months: '1', method: 'CRYPTO' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Choose Teams' }))
    expect(mocks.navigate).toHaveBeenCalledWith({
      to: '/billing/checkout',
      search: { planId: 'TEAMS_MONTH', months: '1', method: 'CRYPTO' },
    })
    first.unmount()

    mocks.loaderData = {
      user: { id: 'u2', name: null, email: 'e@example.com', username: null, image: null },
    }
    const second = render(<Page />)
    expect(screen.getByTestId('avatar')).toHaveTextContent('E')
    second.unmount()

    mocks.loaderData = {
      user: { id: 'u3', name: null, email: null, username: null, image: null },
    }
    render(<Page />)
    expect(screen.getByTestId('avatar')).toHaveTextContent('U')
  })
})
