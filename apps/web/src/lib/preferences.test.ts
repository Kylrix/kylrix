import { describe, expect, it } from 'vitest'
import {
  activeWorkspaceIdFromPreferences,
  isThemePreference,
  mergeSyncedPreferences,
  normalizeSyncedPreferences,
  preferencesFromRealtimePayload,
  revisionFromPayload,
} from './preferences'

describe('preference helpers', () => {
  it('recognizes theme preferences', () => {
    expect(isThemePreference('system')).toBe(true)
    expect(isThemePreference('light')).toBe(true)
    expect(isThemePreference('dark')).toBe(true)
    expect(isThemePreference('blue')).toBe(false)
    expect(isThemePreference(null)).toBe(false)
  })
})

describe('normalizeSyncedPreferences', () => {
  it('returns empty for non-record input', () => {
    expect(normalizeSyncedPreferences(null)).toEqual({})
    expect(normalizeSyncedPreferences([])).toEqual({})
    expect(normalizeSyncedPreferences('x')).toEqual({})
  })

  it('sanitizes keys, strings, numbers, arrays and nested objects', () => {
    const result = normalizeSyncedPreferences({
      'valid-key_1': ` ${'a'.repeat(5000)}`,
      'bad key': 'drop',
      '': 'drop',
      count: 3,
      nan: Number.NaN,
      flag: true,
      nil: null,
      arr: [1, 'two', undefined, Number.NaN, [3]],
      obj: { nested: { deep: 1 }, 'bad key': 2 },
      fn: () => 1,
    })
    expect(Object.keys(result)).toEqual(['valid-key_1', 'count', 'flag', 'nil', 'arr', 'obj'])
    expect(result['valid-key_1']).toHaveLength(4000)
    expect(result.arr).toEqual([1, 'two', [3]])
    expect(result.obj).toEqual({ nested: { deep: 1 } })
  })

  it('drops overly deep structures', () => {
    const deep = { a: { b: { c: { d: { e: { f: { g: { h: 1 } } } } } } } }
    expect(normalizeSyncedPreferences(deep)).toEqual({
      a: { b: { c: { d: { e: { f: { g: {} } } } } } },
    })
  })

  it('validates theme and activeWorkspaceId', () => {
    expect(
      normalizeSyncedPreferences({
        theme: 'neon',
        activeWorkspaceId: 42,
      }),
    ).toEqual({})
    expect(normalizeSyncedPreferences({ theme: 'dark' })).toEqual({ theme: 'dark' })
    expect(normalizeSyncedPreferences({ activeWorkspaceId: null })).toEqual({
      activeWorkspaceId: null,
    })
    expect(normalizeSyncedPreferences({ activeWorkspaceId: '  ws-1  ' })).toEqual({
      activeWorkspaceId: 'ws-1',
    })
    expect(normalizeSyncedPreferences({ activeWorkspaceId: '   ' })).toEqual({
      activeWorkspaceId: null,
    })
  })

  it('rejects payloads over the byte limit', () => {
    const entries = Object.fromEntries(
      Array.from({ length: 10 }, (_, index) => [`k${index}`, 'x'.repeat(2000)]),
    )
    expect(normalizeSyncedPreferences(entries)).toEqual({})
  })
})

describe('activeWorkspaceIdFromPreferences', () => {
  it('reports presence and normalized id', () => {
    expect(activeWorkspaceIdFromPreferences({})).toEqual({ present: false, id: null })
    expect(activeWorkspaceIdFromPreferences({ activeWorkspaceId: 'ws' })).toEqual({
      present: true,
      id: 'ws',
    })
    expect(activeWorkspaceIdFromPreferences({ activeWorkspaceId: '   ' })).toEqual({
      present: true,
      id: null,
    })
    expect(activeWorkspaceIdFromPreferences({ activeWorkspaceId: null })).toEqual({
      present: true,
      id: null,
    })
  })
})

describe('mergeSyncedPreferences', () => {
  it('deep merges objects while replacing leaves', () => {
    const result = mergeSyncedPreferences(
      { theme: 'dark', nested: { a: 1, b: 2 }, list: [1] },
      { nested: { b: 3 }, list: [2], activeWorkspaceId: 'ws' },
    )
    expect(result).toEqual({
      theme: 'dark',
      nested: { a: 1, b: 3 },
      list: [2],
      activeWorkspaceId: 'ws',
    })
  })
})

describe('realtime payload helpers', () => {
  it('extracts preferences and revision', () => {
    expect(preferencesFromRealtimePayload(null)).toBeNull()
    expect(preferencesFromRealtimePayload({ preferences: { theme: 'light' } })).toEqual({
      theme: 'light',
    })
    expect(preferencesFromRealtimePayload({ theme: 'dark' })).toEqual({ theme: 'dark' })
    expect(revisionFromPayload(null)).toBeNull()
    expect(revisionFromPayload({ revision: 3 })).toBe(3)
    expect(revisionFromPayload({ revision: Number.NaN })).toBeNull()
    expect(revisionFromPayload({ revision: '3' })).toBeNull()
  })
})
