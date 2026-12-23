// @vitest-environment jsdom
import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { CopyPublicLinkButton } from './CopyPublicLinkButton'

let writeText: ReturnType<typeof vi.fn>

beforeEach(() => {
  vi.useFakeTimers()
  writeText = vi.fn().mockResolvedValue(undefined)
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText },
  })
})

afterEach(() => {
  vi.useRealTimers()
})

describe('CopyPublicLinkButton', () => {
  it('copies the public link and resets after the timeout', async () => {
    render(<CopyPublicLinkButton path="/p/abc" />)
    const button = screen.getByRole('button', { name: 'Copy public link' })
    expect(button.className).toContain('inline-flex')
    expect(button).toHaveAttribute('title', 'Copy public link')
    expect(button.textContent).toBe('Copy link')

    await act(async () => {
      fireEvent.click(button)
      await Promise.resolve()
    })
    expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/p/abc`)
    expect(button).toHaveAttribute('title', 'Link copied')
    expect(button.textContent).toBe('Copied')

    // Clicking while a reset timer is pending clears the old timer.
    await act(async () => {
      fireEvent.click(button)
      await Promise.resolve()
    })
    expect(writeText).toHaveBeenCalledTimes(2)
    act(() => {
      vi.advanceTimersByTime(1600)
    })
    expect(button.textContent).toBe('Copy link')
  })

  it('keeps the default state when clipboard writes fail and clears timers on unmount', async () => {
    writeText.mockRejectedValueOnce(new Error('denied'))
    const { unmount } = render(<CopyPublicLinkButton path="/p/fail" className="custom" />)
    const button = screen.getByRole('button', { name: 'Copy public link' })
    expect(button.className).toBe('custom')
    await act(async () => {
      fireEvent.click(button)
      await Promise.resolve()
    })
    expect(button.textContent).toBe('Copy link')

    // Unmount with an active timer clears it in cleanup.
    writeText.mockResolvedValueOnce(undefined)
    await act(async () => {
      fireEvent.click(button)
      await Promise.resolve()
    })
    unmount()

    // Unmount without a timer exercises the no-timer cleanup branch.
    const second = render(<CopyPublicLinkButton path="/p/none" />)
    second.unmount()
  })
})
