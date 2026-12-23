import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  formatDateLabel,
  formatDayLabel,
  formatRelativeTime,
  formatTimeLabel,
  isCiphertext,
} from './format'

afterEach(() => {
  vi.useRealTimers()
})

describe('formatRelativeTime', () => {
  it('returns empty for missing or invalid input', () => {
    expect(formatRelativeTime(null)).toBe('')
    expect(formatRelativeTime(undefined)).toBe('')
    expect(formatRelativeTime('')).toBe('')
    expect(formatRelativeTime('not-a-date')).toBe('')
  })

  it('formats each relative range', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-01-01T12:00:00Z'))
    const now = Date.now()
    expect(formatRelativeTime(new Date(now - 10_000).toISOString())).toBe('just now')
    expect(formatRelativeTime(new Date(now - 5 * 60_000).toISOString())).toMatch(/minute/)
    expect(formatRelativeTime(new Date(now - 3 * 3_600_000).toISOString())).toMatch(/hour/)
    expect(formatRelativeTime(new Date(now - 3 * 86_400_000).toISOString())).toMatch(/day/)
    expect(formatRelativeTime(new Date(now - 14 * 86_400_000).toISOString())).toMatch(/week/)
    expect(formatRelativeTime(new Date(now - 90 * 86_400_000).toISOString())).toMatch(/month/)
    expect(formatRelativeTime(new Date(now + 10_000).toISOString())).toBe('just now')
  })
})

describe('date and time labels', () => {
  it('returns empty for invalid dates', () => {
    expect(formatDayLabel('bad')).toBe('')
    expect(formatTimeLabel('bad')).toBe('')
    expect(formatDateLabel(null)).toBe('')
    expect(formatDateLabel('bad')).toBe('')
  })

  it('formats valid dates', () => {
    const iso = '2026-06-15T14:30:00Z'
    expect(formatDayLabel(iso)).toMatch(/Jun/)
    expect(formatTimeLabel(iso)).not.toBe('')
    expect(formatTimeLabel(iso, true)).toBe('All day')
    expect(formatDateLabel(iso)).toMatch(/2026/)
  })
})

describe('isCiphertext', () => {
  it('detects base64-looking ciphertext', () => {
    expect(isCiphertext(null)).toBe(false)
    expect(isCiphertext('')).toBe(false)
    expect(isCiphertext('short')).toBe(false)
    expect(isCiphertext('has whitespace inside base64 value')).toBe(false)
    expect(isCiphertext('not-base64!@#$%^&*()_+==')).toBe(false)
    expect(isCiphertext('YWJjZGVmZ2hpamtsbW5vcHFyc3R1dnd4eXo=')).toBe(true)
    expect(isCiphertext('  YWJjZGVmZ2hpamtsbW5vcHFyc3R1dnd4eXo=  ')).toBe(true)
  })
})
