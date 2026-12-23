// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ReactNode } from 'react'

const mocks = vi.hoisted(() => ({
  pathname: '/',
  openLogin: vi.fn(),
}))

vi.mock('@tanstack/react-router', () => ({
  Link: ({
    to,
    children,
    onClick,
    ...rest
  }: {
    to: string
    children: ReactNode
    onClick?: () => void
    [key: string]: unknown
  }) => (
    <a
      href={to}
      onClick={(event) => {
        event.preventDefault()
        onClick?.()
      }}
      {...rest}
    >
      {children}
    </a>
  ),
  useLocation: ({ select }: { select: (loc: { pathname: string }) => string }) =>
    select({ pathname: mocks.pathname }),
}))

vi.mock('../brand/Logo', () => ({
  LogoMark: ({ size }: { size: number }) => <span data-testid="logo-mark">{size}</span>,
}))

vi.mock('../auth/LoginDrawerProvider', () => ({
  useLoginDrawer: () => ({ open: mocks.openLogin }),
}))

import { Topbar } from './Topbar'

beforeEach(() => {
  mocks.pathname = '/'
  mocks.openLogin.mockReset()
})

describe('Topbar', () => {
  it('renders app mode signed in with labels, actions, unread indicator, and avatar', () => {
    const handlers = {
      onLogoClick: vi.fn(),
      onOpenSearch: vi.fn(),
      onOpenNotifications: vi.fn(),
      onOpenProfile: vi.fn(),
      onOpenAgent: vi.fn(),
    }
    mocks.pathname = '/flows/abc'
    const view = render(
      <Topbar
        signedIn
        mode="app"
        unreadCount={3}
        avatar={<span>AV</span>}
        {...handlers}
      />,
    )
    expect(screen.getByText('FLOW')).toBeInTheDocument()
    expect(screen.getByText('AV')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Notifications, 3 unread' })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Kylrix' }))
    fireEvent.click(screen.getByRole('button', { name: 'Search' }))
    fireEvent.click(screen.getByRole('button', { name: 'Notifications, 3 unread' }))
    fireEvent.click(screen.getByRole('button', { name: 'Workspace Copilot' }))
    fireEvent.click(screen.getByRole('button', { name: 'Account' }))
    expect(handlers.onLogoClick).toHaveBeenCalledTimes(1)
    expect(handlers.onOpenSearch).toHaveBeenCalledTimes(1)
    expect(handlers.onOpenNotifications).toHaveBeenCalledTimes(1)
    expect(handlers.onOpenAgent).toHaveBeenCalledTimes(1)
    expect(handlers.onOpenProfile).toHaveBeenCalledTimes(1)

    const expected: Array<[string, string]> = [
      ['/codes', 'CODES'],
      ['/totp/1', 'CODES'],
      ['/vault', 'VAULT'],
      ['/workspaces/w1', 'PROJECTS'],
      ['/agents/a1', 'CONNECT'],
      ['/ideas/i1', 'IDEA'],
      ['/unknown', 'KYLRIX'],
    ]
    for (const [pathname, label] of expected) {
      mocks.pathname = pathname
      view.rerender(<Topbar signedIn mode="app" unreadCount={0} {...handlers} />)
      expect(screen.getByText(label)).toBeInTheDocument()
    }
    view.rerender(<Topbar signedIn mode="app" {...handlers} />)
    expect(screen.getByRole('button', { name: 'Notifications' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Account' })).toHaveTextContent('?')
  })

  it('renders app mode signed out with sync button', () => {
    mocks.pathname = '/ideas'
    render(<Topbar signedIn={false} mode="app" />)
    fireEvent.click(screen.getByRole('button', { name: 'Sync' }))
    expect(mocks.openLogin).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('button', { name: 'Search' })).not.toBeInTheDocument()
  })

  it('renders public marketing navigation, mobile menu, escape handling, and login', () => {
    const view = render(<Topbar signedIn={false} />)
    expect(screen.getByText('KYLRIX')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Secrets' })).toHaveAttribute('href', '#vault')
    expect(screen.getByRole('link', { name: 'Memory' })).toHaveAttribute('href', '#architecture')
    expect(screen.getByRole('link', { name: 'Sponsor' })).toHaveAttribute('href', '/sponsor')
    expect(screen.getByRole('link', { name: 'Pricing' })).toHaveAttribute('href', '/pricing')

    const toggle = screen.getByRole('button', { name: 'Open navigation menu' })
    fireEvent.click(toggle)
    expect(screen.getByRole('button', { name: 'Close navigation menu' })).toHaveAttribute(
      'aria-expanded',
      'true',
    )
    expect(screen.getAllByRole('link', { name: 'Secrets' }).length).toBe(2)
    fireEvent.keyDown(window, { key: 'a' })
    expect(screen.getByRole('button', { name: 'Close navigation menu' })).toBeInTheDocument()
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(screen.getByRole('button', { name: 'Open navigation menu' })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Open navigation menu' }))
    const mobileSponsor = screen.getAllByRole('link', { name: 'Sponsor' })[1]
    expect(mobileSponsor.querySelector('svg')).toBeInTheDocument()
    fireEvent.click(mobileSponsor)
    expect(screen.getByRole('button', { name: 'Open navigation menu' })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Sync' }))
    expect(mocks.openLogin).toHaveBeenCalledTimes(1)

    view.rerender(<Topbar signedIn />)
    expect(screen.getByRole('link', { name: 'Open workspace' })).toHaveAttribute('href', '/app')
    expect(screen.queryByRole('button', { name: 'Sync' })).not.toBeInTheDocument()
  })

  it('renders public non-landing hash links and opened mobile menu backdrop', () => {
    mocks.pathname = '/pricing'
    render(<Topbar signedIn avatar={<span>ME</span>} />)
    expect(screen.getByRole('link', { name: 'Secrets' })).toHaveAttribute('href', '/#vault')
    expect(screen.getByText('ME')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Open navigation menu' }))
    const backdrop = document.querySelector('.fixed.inset-x-0.bottom-0') as HTMLElement
    fireEvent.click(backdrop)
    expect(screen.getByRole('button', { name: 'Open navigation menu' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('link', { name: 'Kylrix home' }))
  })
})
