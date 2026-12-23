// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  push: vi.fn(),
}))

vi.mock('@tanstack/react-router', () => ({
  useRouter: () => ({ history: { push: mocks.push } }),
}))

import { Logo, LogoMark } from './Logo'

beforeEach(() => {
  vi.clearAllMocks()
})

describe('Logo', () => {
  it('renders the mark with default and custom sizes', () => {
    const { container, rerender } = render(<LogoMark />)
    const svg = container.querySelector('svg') as SVGElement
    expect(svg.getAttribute('width')).toBe('32')
    expect(svg.querySelectorAll('line')).toHaveLength(9)
    expect(svg.querySelectorAll('circle')).toHaveLength(7)

    rerender(<LogoMark size={48} />)
    expect(container.querySelector('svg')).toHaveAttribute('width', '48')
  })

  it('renders full and icon variants and handles navigation clicks', () => {
    const { container, rerender } = render(<Logo className="custom" />)
    const link = screen.getByRole('link', { name: 'Kylrix' })
    expect(link).toHaveAttribute('href', '/')
    expect(link.className).toContain('custom')
    expect(screen.getByText('KYLRIX')).toBeInTheDocument()
    expect((screen.getByText('KYLRIX') as HTMLElement).style.fontSize).toBe('21px')

    fireEvent.click(link)
    expect(mocks.push).toHaveBeenCalledWith('/')

    fireEvent.click(link, { metaKey: true })
    fireEvent.click(link, { ctrlKey: true })
    fireEvent.click(link, { shiftKey: true })
    fireEvent.click(link, { altKey: true })
    fireEvent.click(link, { button: 1 })
    expect(mocks.push).toHaveBeenCalledTimes(1)

    rerender(<Logo variant="icon" to="/dashboard" size={20} />)
    expect(container.querySelector('[aria-label="Kylrix"]')).toHaveAttribute('href', '/dashboard')
    expect(screen.queryByText('KYLRIX')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('link', { name: 'Kylrix' }))
    expect(mocks.push).toHaveBeenCalledWith('/dashboard')
  })
})
