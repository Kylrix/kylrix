// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { ReactNode } from 'react'

vi.mock('@tanstack/react-router', () => ({
  Link: ({ to, children }: { to: string; children: ReactNode }) => (
    <a href={to}>{children}</a>
  ),
}))

import { LandingFooter } from './LandingFooter'

describe('LandingFooter', () => {
  it('renders CTA, navigation, and handles get-started clicks', () => {
    const onGetStarted = vi.fn()
    render(<LandingFooter onGetStarted={onGetStarted} />)
    expect(screen.getByText('Kylrix')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Architecture' })).toHaveAttribute('href', '#architecture')
    expect(screen.getByRole('link', { name: 'Privacy Policy' })).toHaveAttribute(
      'href',
      '/privacy-policy',
    )
    fireEvent.click(screen.getByRole('button', { name: 'Start Free Workspace' }))
    expect(onGetStarted).toHaveBeenCalledTimes(1)
  })
})
