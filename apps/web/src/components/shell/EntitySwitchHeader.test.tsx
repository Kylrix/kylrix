// @vitest-environment jsdom
import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { ReactNode } from 'react'

vi.mock('@tanstack/react-router', () => ({
  Link: ({
    to,
    children,
    ...rest
  }: {
    to: string
    children: ReactNode
    'aria-label'?: string
    'aria-current'?: string
  }) => (
    <a href={to} {...(rest as any)}>
      {children}
    </a>
  ),
}))

import { EntitySwitchHeader } from './EntitySwitchHeader'

describe('EntitySwitchHeader', () => {
  it('renders the ideas group with the active tab and optional action', () => {
    render(
      <EntitySwitchHeader
        group="ideas"
        active="ideas"
        title="Ideas"
        action={<button>new idea</button>}
      />,
    )
    expect(screen.getByRole('heading', { name: 'Ideas' })).toBeInTheDocument()
    const ideas = screen.getByRole('link', { name: 'Ideas' })
    const forms = screen.getByRole('link', { name: 'Forms' })
    expect(ideas).toHaveAttribute('aria-current', 'page')
    expect(ideas).toHaveAttribute('href', '/ideas')
    expect(forms).not.toHaveAttribute('aria-current')
    expect(screen.getByRole('link', { name: 'Flows' })).toHaveAttribute('href', '/flows')
    expect(screen.getByRole('button', { name: 'new idea' })).toBeInTheDocument()
  })

  it('renders the goals group with events active', () => {
    render(<EntitySwitchHeader group="goals" active="events" title="Events" />)
    expect(screen.getByRole('link', { name: 'Goals' })).toHaveAttribute('href', '/goals')
    const events = screen.getByRole('link', { name: 'Events' })
    expect(events).toHaveAttribute('aria-current', 'page')
    expect(screen.getByRole('link', { name: 'Goals' })).toBeInTheDocument()
  })
})
