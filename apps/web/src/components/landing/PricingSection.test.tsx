// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { PricingSection } from './PricingSection'

describe('PricingSection', () => {
  it('renders plans and selects each plan', () => {
    const onSelectPlan = vi.fn()
    render(<PricingSection onSelectPlan={onSelectPlan} />)

    expect(screen.getByText('Free / Sync')).toBeInTheDocument()
    expect(screen.getByText('Best for Teams')).toBeInTheDocument()
    expect(screen.queryByText('Most Popular')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /Start Free/ }))
    fireEvent.click(screen.getByRole('button', { name: /Choose Pro/ }))
    fireEvent.click(screen.getByRole('button', { name: /Choose Teams/ }))
    fireEvent.click(screen.getByRole('button', { name: 'View Self-Host Guide' }))

    expect(onSelectPlan.mock.calls.map((call) => call[0])).toEqual([
      'free',
      'pro',
      'teams',
      'selfhost',
    ])
  })
})
