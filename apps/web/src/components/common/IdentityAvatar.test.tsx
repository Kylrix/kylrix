// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { IdentityAvatar } from './IdentityAvatar'

describe('IdentityAvatar', () => {
  it('renders an image and falls back to an identicon on error and src changes', () => {
    const { container, rerender } = render(
      <IdentityAvatar src="https://img.test/a.png" alt="Avatar" size={40} className="extra" />,
    )
    const image = screen.getByRole('img', { name: 'Avatar' })
    expect(image).toHaveAttribute('src', 'https://img.test/a.png')
    const root = container.firstElementChild as HTMLElement
    expect(root.className).toContain('extra')
    expect(root.style.width).toBe('40px')

    fireEvent.error(image)
    expect(screen.queryByRole('img', { name: 'Avatar' })).not.toBeInTheDocument()
    expect(screen.getByRole('img', { name: 'Identicon' })).toBeInTheDocument()

    rerender(<IdentityAvatar src="https://img.test/b.png" alt="Avatar" />)
    expect(screen.getByRole('img', { name: 'Avatar' })).toBeInTheDocument()
  })

  it('applies pro and preview styling with numeric and string radii', () => {
    const { container, rerender } = render(
      <IdentityAvatar
        userId="user-1"
        verified={true}
        pro={true}
        isPreview={true}
        size={50}
        borderRadius={12}
        verifiedSize={20}
      />,
    )
    const root = container.firstElementChild as HTMLElement
    expect(root.style.borderRadius).toBe('12px')
    expect(root.style.padding).toBe('2px')
    expect(root.style.border).toBe('2px dotted var(--ob-primary)')
    expect(root.style.background).toBe('var(--ob-canvas)')
    expect(root.querySelector('svg')?.getAttribute('style') ?? '').toContain('border-radius')
    expect(root.querySelector('.lucide-circle-check')).toBeTruthy()

    rerender(<IdentityAvatar pro={true} borderRadius="18px" size={30} fallback="Z" />)
    const proRoot = container.firstElementChild as HTMLElement
    expect(proRoot.style.padding).toBe('2px')
    expect(proRoot.style.background).toBe('var(--ob-primary)')
    expect(proRoot.querySelector('svg')?.getAttribute('style') ?? '').toContain('border-radius')

    rerender(<IdentityAvatar borderRadius="18px" size={30} username="ada" />)
    const plainRoot = container.firstElementChild as HTMLElement
    expect(plainRoot.querySelector('svg')?.getAttribute('style') ?? '').toContain('border-radius')
  })

  it('uses the first available seed field and clamps inner size', () => {
    const { container } = render(
      <IdentityAvatar size={0} displayName="Display" username="user" alt="Alt" />,
    )
    const svg = container.querySelector('svg') as SVGElement
    expect(svg.getAttribute('width')).toBe('1')
    expect(svg.getAttribute('data-primary')).toBeTruthy()

    const bare = render(<IdentityAvatar />)
    expect(bare.container.querySelector('svg')).toBeInTheDocument()
  })
})
