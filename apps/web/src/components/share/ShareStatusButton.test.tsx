// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { ShareStatusButton } from './ShareStatusButton'

describe('ShareStatusButton', () => {
  it('shows public, copied, busy, and private states', () => {
    const onClick = vi.fn()
    const parentClick = vi.fn()
    const { rerender } = render(
      <div onClick={parentClick}>
        <ShareStatusButton isPublic={true} onClick={onClick} label="Share idea" />
      </div>,
    )
    let button = screen.getByRole('button', { name: 'Share idea' })
    expect(button).toHaveAttribute('title', 'Manage sharing')
    expect(button.getAttribute('style')).toContain('--ob-tone-indigo')
    fireEvent.click(button)
    expect(onClick).toHaveBeenCalledTimes(1)
    expect(parentClick).not.toHaveBeenCalled()

    rerender(
      <div onClick={parentClick}>
        <ShareStatusButton
          isPublic={false}
          copied={true}
          accentColor="#123456"
          onClick={onClick}
          label="Share idea"
        />
      </div>,
    )
    button = screen.getByRole('button', { name: 'Share idea' })
    expect(button).toHaveAttribute('title', 'Link copied')
    expect(button.textContent).toBe('')

    rerender(
      <div onClick={parentClick}>
        <ShareStatusButton isPublic={false} busy={true} onClick={onClick} label="Share idea" />
      </div>,
    )
    button = screen.getByRole('button', { name: 'Share idea' })
    expect(button).toBeDisabled()
    expect(button).toHaveAttribute('title', 'Confirming share…')

    rerender(
      <div onClick={parentClick}>
        <ShareStatusButton
          isPublic={false}
          accentColor="#123456"
          onClick={onClick}
          label="Share idea"
        />
      </div>,
    )
    button = screen.getByRole('button', { name: 'Share idea' })
    expect(button).toHaveAttribute('title', 'Share')
    expect(button.getAttribute('style')).toContain('transparent')
  })
})
