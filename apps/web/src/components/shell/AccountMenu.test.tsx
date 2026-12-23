// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ReactNode } from 'react'

const mocks = vi.hoisted(() => ({
  openLogin: vi.fn(),
  signOutAndReset: vi.fn().mockResolvedValue(undefined),
}))

vi.mock('@tanstack/react-router', () => ({
  Link: ({
    to,
    params,
    children,
    ...rest
  }: {
    to: string
    params?: Record<string, string>
    children: ReactNode
  }) => (
    <a href={params ? to.replace('$username', params.username) : to} {...rest}>
      {children}
    </a>
  ),
}))

vi.mock('../common/IdentityAvatar', () => ({
  IdentityAvatar: ({ size, borderRadius }: { size: number; borderRadius: number }) => (
    <span data-testid="avatar" data-size={size} data-radius={borderRadius} />
  ),
}))

vi.mock('../auth/LoginDrawerProvider', () => ({
  useLoginDrawer: () => ({ open: mocks.openLogin }),
}))

vi.mock('../../lib/multi-account', () => ({
  signOutAndReset: mocks.signOutAndReset,
}))

import { AccountMenu } from './AccountMenu'

beforeEach(() => {
  vi.clearAllMocks()
})

describe('AccountMenu', () => {
  it('shows a sign-in button for signed-out users', () => {
    render(<AccountMenu user={null} />)
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))
    expect(mocks.openLogin).toHaveBeenCalledTimes(1)
  })

  it('opens the menu and closes on outside pointer, Escape, and item clicks', () => {
    render(
      <AccountMenu
        user={{
          id: 'u1',
          name: 'Ada Lovelace',
          username: 'ada',
          email: 'ada@example.com',
          image: null,
        } as never}
      />,
    )
    const trigger = screen.getByRole('button', { name: 'Account' })
    expect(trigger).toHaveAttribute('aria-expanded', 'false')
    expect(screen.getByTestId('avatar')).toHaveAttribute('data-size', '36')
    expect(screen.getByTestId('avatar')).toHaveAttribute('data-radius', '12')

    fireEvent.click(trigger)
    expect(trigger).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByText('Ada Lovelace')).toBeInTheDocument()
    expect(screen.getByText('@ada · ada@example.com')).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: 'Your profile' })).toHaveAttribute(
      'href',
      '/u/ada',
    )

    // Pointer down inside the menu does not close it.
    fireEvent.pointerDown(screen.getByRole('menu'))
    expect(screen.getByRole('menu')).toBeInTheDocument()

    fireEvent.pointerDown(document.body)
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()

    fireEvent.click(trigger)
    fireEvent.keyDown(window, { key: 'Enter' })
    expect(screen.getByRole('menu')).toBeInTheDocument()
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()

    fireEvent.click(trigger)
    fireEvent.click(screen.getByRole('menuitem', { name: 'Upgrade' }))
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()

    fireEvent.click(trigger)
    fireEvent.click(screen.getByRole('menuitem', { name: 'Settings' }))
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()

    fireEvent.click(trigger)
    fireEvent.click(screen.getByRole('menuitem', { name: 'Your profile' }))
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()

    fireEvent.click(trigger)
    fireEvent.click(screen.getByRole('menuitem', { name: 'Sign out' }))
    expect(mocks.signOutAndReset).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
  })

  it('omits username-specific UI when no username exists', () => {
    render(
      <AccountMenu
        user={{ id: 'u2', name: 'Grace', username: '', email: 'g@example.com', image: null } as never}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Account' }))
    expect(screen.getByText('g@example.com')).toBeInTheDocument()
    expect(screen.queryByRole('menuitem', { name: 'Your profile' })).not.toBeInTheDocument()
  })
})
