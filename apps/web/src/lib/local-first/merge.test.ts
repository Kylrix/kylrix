import { describe, expect, it, vi } from 'vitest'

vi.mock('../offline/store', () => ({
  createLocalStore: () => ({
    list: async () => [],
    save: async () => {},
    remove: async () => {},
  }),
  getLocalStoreRecordSync: () => null,
  listLocalStoreSync: () => [],
}))

import {
  chooseMergeRow,
  compareMergePreference,
  isTrashedRow,
  mergeLocalRows,
  mergeRowSources,
  rowVersion,
  sortMergedRows,
} from './merge'

type Row = {
  id: string
  updatedAt?: string | null
  createdAt?: string | null
  title?: string
  pendingAction?: string
  pendingDelete?: boolean
  deletedAt?: string | null
  isTrashed?: boolean
  localOnly?: boolean
}

const base: Row = { id: 'a', updatedAt: '2026-01-01T00:00:00.000Z', title: 'A' }

describe('row metadata helpers', () => {
  it('computes versions and trashed state', () => {
    expect(rowVersion(base)).toBe('2026-01-01T00:00:00.000Z')
    expect(rowVersion({ id: 'a', createdAt: '2026-01-01T00:00:00.000Z' })).toBe(
      '2026-01-01T00:00:00.000Z',
    )
    expect(rowVersion({ id: 'a' })).toBe('')
    expect((isTrashedRow as any)({ id: 'a', deletedAt: '2026-01-01' })).toBe(true)
    expect((isTrashedRow as any)({ id: 'a', isTrashed: true })).toBe(true)
    expect((isTrashedRow as any)({ id: 'a', isTrash: true })).toBe(true)
    expect((isTrashedRow as any)({ id: 'a', isDeleted: true })).toBe(true)
    expect(isTrashedRow(base)).toBe(false)
  })
})

describe('merge preferences', () => {
  it('prefers pending rows over remote rows', () => {
    const remote = { ...base, updatedAt: '2026-03-01T00:00:00.000Z' }
    const pending = { ...base, updatedAt: '2026-01-01T00:00:00.000Z', pendingAction: 'update' }
    expect(compareMergePreference(pending, remote)).toBeGreaterThan(0)
    expect(compareMergePreference(remote, pending)).toBeLessThan(0)
  })

  it('prefers newer versions then deterministic ties', () => {
    expect(compareMergePreference(
      { ...base, updatedAt: '2026-02-01T00:00:00.000Z' },
      base,
    )).toBeGreaterThan(0)
    expect(compareMergePreference({ ...base, id: 'a' }, { ...base, id: 'b' })).toBeGreaterThan(0)
    expect(compareMergePreference({ ...base, id: 'b' }, { ...base, id: 'a' })).toBeLessThan(0)
    expect(compareMergePreference(
      { ...base, title: 'Same', localOnly: true },
      { ...base, title: 'Same', pendingDelete: false },
    )).toBe(0)
    expect(compareMergePreference({ ...base, title: 'A' }, { ...base, title: 'B' })).toBeLessThan(0)
    expect(compareMergePreference({ ...base, title: 'B' }, { ...base, title: 'A' })).toBeGreaterThan(0)
    expect(compareMergePreference(
      { ...base, tags: ['a', { b: 1, a: 2 }] } as never,
      { ...base, tags: ['a', { a: 2, b: 1 }] } as never,
    )).toBe(0)
    expect(compareMergePreference(
      { ...base, extra: undefined, fn: () => undefined } as never,
      { ...base, extra: 'set', fn: () => undefined } as never,
    )).toBeGreaterThan(0)
  })

  it('chooses winners ignoring invalid candidates', () => {
    expect(chooseMergeRow()).toBeNull()
    expect(chooseMergeRow(null, { id: '' })).toBeNull()
    const newer = { ...base, updatedAt: '2026-03-01T00:00:00.000Z' }
    expect(chooseMergeRow(base, null, newer)).toBe(newer)
    expect(chooseMergeRow(base, { ...base, title: 'A' })).toBe(base)
  })
})

describe('merged sources', () => {
  it('drops tombstoned and trashed rows, marks cache-only rows and sorts', () => {
    const merged = mergeRowSources<Row>([
      {
        rows: [
          null as never,
          { id: '' },
          { ...base, id: 'deleted', pendingDelete: true },
          { ...base, id: 'trashed', isTrashed: true },
          { ...base, id: 'server', title: 'Server' },
        ],
        server: true,
      },
      {
        rows: [
          { ...base, id: 'cached', title: 'Cached' },
          { ...base, id: 'server', title: 'Server' },
          { ...base, id: 'local', title: 'Local' },
        ],
        cache: true,
      },
      {
        rows: [
          { ...base, id: 'server', title: 'Server', updatedAt: '2025-01-01T00:00:00.000Z' },
          { ...base, id: 'pending', title: 'Pending', pendingAction: 'update' },
        ],
      },
    ])
    expect(merged.map((row) => row.id)).not.toContain('deleted')
    expect(merged.map((row) => row.id)).not.toContain('trashed')
    const byId = new Map(merged.map((row) => [row.id, row]))
    expect(byId.get('server')?.title).toBe('Server')
    expect(byId.get('server')?.cachedOnly).toBeUndefined()
    expect(byId.get('cached')?.cachedOnly).toBe(true)
    expect(byId.get('local')).toBeDefined()
    expect(byId.get('pending')).toBeDefined()
  })

  it('handles non-array rows and merges local/server/cache helper', () => {
    expect(mergeRowSources<Row>([{ rows: 'bad' as never }])).toEqual([])
    const rows = mergeLocalRows<Row>(
      [{ ...base, id: 'server', title: 'S' }],
      [{ ...base, id: 'cache', title: 'C' }],
      [{ ...base, id: 'local', title: 'L' }],
    )
    expect(rows.map((row) => row.id)).toEqual(['cache', 'local', 'server'])
  })

  it('sorts deterministically by version, id and signature', () => {
    const rows = [
      { ...base, id: 'b' },
      { ...base, id: 'a' },
      { ...base, id: 'c', updatedAt: '2025-01-01T00:00:00.000Z' },
      { ...base, id: 'a', title: 'Other' },
    ]
    expect(sortMergedRows(rows).map((row) => `${row.updatedAt}:${row.id}`)).toEqual([
      '2026-01-01T00:00:00.000Z:a',
      '2026-01-01T00:00:00.000Z:a',
      '2026-01-01T00:00:00.000Z:b',
      '2025-01-01T00:00:00.000Z:c',
    ])
  })
})
