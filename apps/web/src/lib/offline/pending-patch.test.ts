import { describe, expect, it } from 'vitest'
import { capturePendingPatch, pendingBaseOf } from './pending-patch'

describe('capturePendingPatch', () => {
  it('captures creation bases and drops undefined patch values', () => {
    expect(
      capturePendingPatch(
        { pendingAction: 'create', updatedAt: '2026-01-01T00:00:00.000Z' },
        { title: 'Created', ignored: undefined },
      ),
    ).toEqual({ pendingBaseUpdatedAt: null, pendingPatch: { title: 'Created' } })
    expect(capturePendingPatch({ pendingKind: 'create' }, {})).toEqual({
      pendingBaseUpdatedAt: null,
      pendingPatch: undefined,
    })
  })

  it('preserves existing base timestamps and merges prior patches', () => {
    expect(
      capturePendingPatch(
        {
          pendingBaseUpdatedAt: null,
          pendingPatch: { title: 'Old', content: 'Original' },
          updatedAt: '2026-02-01T00:00:00.000Z',
        },
        { title: 'New', extra: 1 },
      ),
    ).toEqual({
      pendingBaseUpdatedAt: null,
      pendingPatch: { title: 'New', content: 'Original', extra: 1 },
    })

    expect(
      capturePendingPatch(
        {
          pendingBaseUpdatedAt: '2026-01-15T00:00:00.000Z',
          pendingPatch: ['not', 'a', 'record'],
          updatedAt: '2026-02-01T00:00:00.000Z',
        },
        { title: 'Updated' },
      ),
    ).toEqual({
      pendingBaseUpdatedAt: '2026-01-15T00:00:00.000Z',
      pendingPatch: { title: 'Updated' },
    })
  })

  it('falls back to row timestamps for the base', () => {
    expect(
      capturePendingPatch({ updatedAt: '2026-02-01T00:00:00.000Z' }, { title: 'T' })
        .pendingBaseUpdatedAt,
    ).toBe('2026-02-01T00:00:00.000Z')
    expect(
      capturePendingPatch({ createdAt: '2026-01-01T00:00:00.000Z' }, { title: 'T' })
        .pendingBaseUpdatedAt,
    ).toBe('2026-01-01T00:00:00.000Z')
    expect(capturePendingPatch({}, { title: 'T' }).pendingBaseUpdatedAt).toBeNull()
  })
})

describe('pendingBaseOf', () => {
  it('returns explicit, null and fallback base timestamps', () => {
    expect(pendingBaseOf({ pendingBaseUpdatedAt: '2026-01-01T00:00:00.000Z' })).toBe(
      '2026-01-01T00:00:00.000Z',
    )
    expect(pendingBaseOf({ pendingBaseUpdatedAt: null, updatedAt: '2026-01-01' })).toBeNull()
    expect(pendingBaseOf({ updatedAt: '2026-01-02T00:00:00.000Z' })).toBe(
      '2026-01-02T00:00:00.000Z',
    )
    expect(pendingBaseOf({ updatedAt: '' })).toBeNull()
    expect(pendingBaseOf({})).toBeNull()
  })
})
