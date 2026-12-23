// @vitest-environment jsdom
import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  ADMIN_BTN_DANGER,
  ADMIN_BTN_GHOST,
  ADMIN_BTN_GHOST_NESTED,
  ADMIN_BTN_PRIMARY,
  ADMIN_CARD,
  ADMIN_CARD_TIGHT,
  ADMIN_INPUT,
  ADMIN_INPUT_NESTED,
  ADMIN_LABEL,
  ADMIN_MONO,
  ADMIN_STAT_CARD,
  CopyButton,
  ErrorNotice,
  StatusPill,
  downloadTextFile,
  errorMessage,
  formatDate,
  formatMoney,
  formatNumber,
} from './AdminUi'

const originalCreateObjectURL = URL.createObjectURL
const originalRevokeObjectURL = URL.revokeObjectURL
const originalClipboard = navigator.clipboard

beforeEach(() => {
  vi.useFakeTimers()
  URL.createObjectURL = vi.fn(() => 'blob:file')
  URL.revokeObjectURL = vi.fn()
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText: vi.fn().mockResolvedValue(undefined) },
  })
})

afterEach(() => {
  vi.useRealTimers()
  URL.createObjectURL = originalCreateObjectURL
  URL.revokeObjectURL = originalRevokeObjectURL
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: originalClipboard,
  })
})

describe('admin UI constants', () => {
  it('exposes nested variants derived from base styles', () => {
    expect(ADMIN_CARD).toContain('rounded-2xl')
    expect(ADMIN_CARD_TIGHT).toContain('rounded-xl')
    expect(ADMIN_STAT_CARD).toContain('p-4')
    expect(ADMIN_LABEL).toContain('uppercase')
    expect(ADMIN_BTN_PRIMARY).toContain('bg-[var(--ob-primary)]')
    expect(ADMIN_BTN_GHOST).toContain('bg-[var(--ob-canvas)]')
    expect(ADMIN_BTN_GHOST_NESTED).toContain('bg-[var(--ob-surface)]')
    expect(ADMIN_BTN_DANGER).toContain('var(--ob-danger)')
    expect(ADMIN_MONO).toContain('font-mono')
    expect(ADMIN_INPUT).toContain('bg-[var(--ob-canvas)]')
    expect(ADMIN_INPUT_NESTED).toContain('bg-[var(--ob-surface)]')
  })
})

describe('admin formatting helpers', () => {
  it('formats dates for seconds, milliseconds, strings, and invalid values', () => {
    expect(formatDate(null)).toBe('—')
    expect(formatDate(undefined)).toBe('—')
    expect(formatDate('')).toBe('—')
    const expectedSeconds = new Date(1_700_000_000 * 1000).toLocaleString(undefined, {
      dateStyle: 'medium',
      timeStyle: 'short',
    })
    expect(formatDate('1700000000')).toBe(expectedSeconds)
    const expectedMs = new Date(1_700_000_000_000).toLocaleString(undefined, {
      dateStyle: 'medium',
      timeStyle: 'short',
    })
    expect(formatDate('1700000000000')).toBe(expectedMs)
    expect(formatDate('2024-01-02T03:04:05Z')).toBe(
      new Date('2024-01-02T03:04:05Z').toLocaleString(undefined, {
        dateStyle: 'medium',
        timeStyle: 'short',
      }),
    )
    expect(formatDate('not-a-date')).toBe('not-a-date')
  })

  it('formats numbers and currencies with fallbacks', () => {
    expect(formatNumber(12.6)).toBe('13')
    expect(formatNumber(Number.NaN)).toBe('0')
    expect(formatNumber(Number.POSITIVE_INFINITY)).toBe('0')

    expect(formatMoney(12.345)).toBe('$12.35')
    expect(formatMoney(Number.NaN)).toBe('$0.00')
    expect(formatMoney(Number.POSITIVE_INFINITY, 'EUR')).toBe('€0.00')
    expect(formatMoney(12.345, 'NOT-A-CURRENCY')).toBe('$12.35')
    expect(formatMoney(0, 'US')).toBe('$0.00')
    expect(formatMoney(Number.NaN, 'US')).toBe('$0.00')
  })

  it('maps errors to readable messages', () => {
    expect(errorMessage(new Error('Forbidden: no'), 'fallback')).toBe('Admin access required.')
    expect(errorMessage(new Error('Unauthorized'), 'fallback')).toBe(
      'Sign in as an admin to continue.',
    )
    expect(errorMessage(new Error('Boom'), 'fallback')).toBe('Boom')
    expect(errorMessage(new Error(''), 'fallback')).toBe('fallback')
    expect(errorMessage('bad', 'fallback')).toBe('fallback')
    expect(errorMessage(null, 'fallback')).toBe('fallback')
  })
})

describe('downloadTextFile', () => {
  it('creates a downloadable blob link and revokes it later', () => {
    const clicks: HTMLAnchorElement[] = []
    const clickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(function (this: HTMLAnchorElement) {
        clicks.push(this)
      })
    downloadTextFile('report.txt', 'hello', 'text/plain')
    expect(URL.createObjectURL).toHaveBeenCalledWith(expect.any(Blob))
    expect(clicks).toHaveLength(1)
    expect(clicks[0].download).toBe('report.txt')
    expect(clicks[0].href).toBe('blob:file')
    expect(clicks[0].parentElement).toBeNull()
    expect(URL.revokeObjectURL).not.toHaveBeenCalled()
    act(() => {
      vi.advanceTimersByTime(1000)
    })
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:file')
    clickSpy.mockRestore()
  })
})

describe('admin UI components', () => {
  it('renders status pill tones and classes', () => {
    const { rerender } = render(<StatusPill>neutral</StatusPill>)
    expect(screen.getByText('neutral')).toHaveClass('border-[var(--ob-border)]')
    rerender(<StatusPill tone="success">ok</StatusPill>)
    expect(screen.getByText('ok')).toHaveClass('border-[var(--ob-success)]')
    rerender(<StatusPill tone="danger">fail</StatusPill>)
    expect(screen.getByText('fail')).toHaveClass('border-[var(--ob-danger)]')
    rerender(<StatusPill tone="warning">warn</StatusPill>)
    expect(screen.getByText('warn')).toHaveClass('border-[var(--ob-warning)]')
    rerender(<StatusPill tone="info" className="extra">info</StatusPill>)
    expect(screen.getByText('info')).toHaveClass('border-[var(--ob-primary)]', 'extra')
  })

  it('copies values and resets the copied state', async () => {
    render(<CopyButton value="abcdefghijklmnop" />)
    const button = screen.getByRole('button')
    expect(button).toHaveTextContent('abcdefghij')
    expect(button).toHaveAttribute('title', 'abcdefghijklmnop')
    await act(async () => {
      fireEvent.click(button)
      await Promise.resolve()
    })
    expect(navigator.clipboard.writeText).toHaveBeenCalledWith('abcdefghijklmnop')
    expect(button.querySelector('.lucide-check')).toBeInTheDocument()
    act(() => {
      vi.advanceTimersByTime(1400)
    })
    expect(button.querySelector('.lucide-copy')).toBeInTheDocument()
  })

  it('supports custom labels and handles clipboard failures', async () => {
    const writeText = vi.fn().mockRejectedValueOnce(new Error('denied'))
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    })
    render(<CopyButton value="secret-token" label="Copy token" className="custom" />)
    const button = screen.getByRole('button')
    expect(button).toHaveTextContent('Copy token')
    expect(button).toHaveClass('custom')
    await act(async () => {
      fireEvent.click(button)
      await Promise.resolve()
    })
    expect(writeText).toHaveBeenCalledWith('secret-token')
    expect(button.querySelector('.lucide-copy')).toBeInTheDocument()
  })

  it('renders error notices only when a message is provided', () => {
    const { container, rerender } = render(<ErrorNotice message={null} />)
    expect(container.firstChild).toBeNull()
    rerender(<ErrorNotice message="Something failed" className="extra" />)
    expect(screen.getByText('Something failed')).toHaveClass('extra')
  })
})
