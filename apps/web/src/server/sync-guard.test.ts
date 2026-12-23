import { describe, expect, it } from 'vitest'
import { conflictResult, isStaleExpected, parseExpectedUpdatedAt } from './sync-guard'

describe('sync guard', () => {
  it('parses expected updatedAt values', () => {
    expect(parseExpectedUpdatedAt(undefined)).toBeUndefined()
    expect(parseExpectedUpdatedAt(null)).toBeNull()
    expect(parseExpectedUpdatedAt('')).toBeNull()
    expect(parseExpectedUpdatedAt('   ')).toBeNull()
    expect(parseExpectedUpdatedAt(' 2026-01-01T00:00:00.000Z ')).toBe('2026-01-01T00:00:00.000Z')
    expect(parseExpectedUpdatedAt(12)).toBe('12')
  })

  it('detects stale expected timestamps', () => {
    expect(isStaleExpected(undefined, '2026')).toBe(false)
    expect(isStaleExpected(null, '2026')).toBe(false)
    expect(isStaleExpected('', '2026')).toBe(false)
    expect(isStaleExpected('2025', '2026')).toBe(true)
    expect(isStaleExpected('2026', '2026')).toBe(false)
    expect(isStaleExpected('2025', null)).toBe(true)
  })

  it('builds conflict results', () => {
    expect(conflictResult('id-1', 'stale', '2026')).toEqual({
      id: 'id-1',
      conflict: 'stale',
      currentUpdatedAt: '2026',
    })
    expect(conflictResult('id-2', 'trashed', undefined)).toEqual({
      id: 'id-2',
      conflict: 'trashed',
      currentUpdatedAt: null,
    })
  })
})
