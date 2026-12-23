// @vitest-environment jsdom
import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ReactNode } from 'react'

const mocks = vi.hoisted(() => ({
  width: 420,
}))

vi.mock('@tanstack/react-router', () => ({
  Link: ({ to, children, ...rest }: { to: string; children: ReactNode; [key: string]: unknown }) => (
    <a href={to} {...rest}>
      {children}
    </a>
  ),
}))

vi.mock('../auth/SignInButton', () => ({
  SignInButton: ({ className }: { className?: string }) => (
    <button className={className}>Sign in</button>
  ),
}))

vi.mock('../brand/Logo', () => ({
  LogoMark: ({ size }: { size: number }) => <span data-testid="logo" data-size={size} />,
}))

vi.mock('../sidebar/NativeSidebar', () => ({
  useNativeSidebar: () => ({ width: mocks.width }),
}))

import { SharedPageShell, SharedUnavailable } from './SharedPageShell'

beforeEach(() => {
  mocks.width = 420
})

describe('SharedPageShell', () => {
  it('renders signed-out shell with sign-in button and rail width', () => {
    const { container } = render(
      <SharedPageShell signedIn={false}>
        <main>Shared content</main>
      </SharedPageShell>,
    )
    expect(screen.getByTestId('logo')).toHaveAttribute('data-size', '32')
    expect(screen.getByRole('button', { name: 'Sign in' })).toBeInTheDocument()
    expect(screen.getByText('Shared content')).toBeInTheDocument()
    const rail = container.querySelector('.pt-\\[88px\\]') as HTMLElement
    expect(rail.getAttribute('style')).toContain('--rail-w: 420px')
  })

  it('renders signed-in shell with workspace link', () => {
    render(
      <SharedPageShell signedIn={true}>
        <main>Body</main>
      </SharedPageShell>,
    )
    expect(screen.getByRole('link', { name: 'Open workspace' })).toHaveAttribute('href', '/app')
    expect(screen.queryByRole('button', { name: 'Sign in' })).not.toBeInTheDocument()
  })
})

describe('SharedUnavailable', () => {
  it('renders icon, title, description, and home link', () => {
    render(
      <SharedUnavailable
        title="Not found"
        description="This link is unavailable"
        icon={<span data-testid="unavailable-icon" />}
      />,
    )
    expect(screen.getByTestId('unavailable-icon')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Not found' })).toBeInTheDocument()
    expect(screen.getByText('This link is unavailable')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Open Kylrix' })).toHaveAttribute('href', '/')
  })
})
