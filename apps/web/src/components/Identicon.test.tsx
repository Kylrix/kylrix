// @vitest-environment jsdom
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { Identicon } from './Identicon'

describe('Identicon', () => {
  it('renders a deterministic svg for a seed and handles missing seeds', () => {
    const { container, rerender } = render(<Identicon seed={null} />)
    const svg = screen.getByRole('img', { name: 'Identicon' })
    expect(svg).toHaveAttribute('width', '32')
    expect(container.querySelectorAll('rect')).toHaveLength(26)
    expect(svg.getAttribute('data-primary')).toBeTruthy()
    expect(svg.getAttribute('data-secondary')).toBeTruthy()

    rerender(
      <Identicon
        seed="seed883"
        size={48}
        borderRadius={9}
        className="ident"
        style={{ border: '2px solid red' }}
      />,
    )
    const custom = screen.getByRole('img', { name: 'Identicon' })
    expect(custom).toHaveClass('ident')
    expect(custom.style.borderRadius).toBe('9px')
    expect(custom.style.border).toBe('2px solid red')
    expect(custom.getAttribute('data-primary')).toBeTruthy()
  })

  it('keeps default fill for empty cells', () => {
    const { container } = render(<Identicon seed="seed883" />)
    const fills = Array.from(container.querySelectorAll('rect')).map((rect) => rect.getAttribute('fill'))
    expect(fills).toContain('var(--ob-line-soft)')
  })
})
