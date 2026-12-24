import { beforeEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({
  caches: new Map<string, unknown[]>(),
  entries: new Map<string, { items: unknown[]; savedAt?: string | null }>(),
  failReads: false,
  failEntryKeys: new Set<string>(),
  failGetLocal: false,
  failInvalidate: false,
  cacheByKind: {
    goal: 'goals',
    idea: 'ideas',
    event: 'events',
    form: 'forms',
    flow: 'flows',
    vault: 'vault:secrets',
    totp: 'vault:totp',
    agent: 'agent-sessions',
  } as Record<string, string>,
  localRow: null as Record<string, unknown> | null,
  getCalls: [] as Array<{ kind: string; id: string }>,
  savedRows: [] as Array<{ kind: string; row: Record<string, unknown> }>,
  invalidated: [] as string[],
}))

vi.mock('../offline/store', () => ({
  readCache: async (key: string) => {
    if (state.failReads) throw new Error('read failed')
    return state.caches.get(key) ?? []
  },
  writeCache: async (key: string, rows: unknown[]) => {
    state.caches.set(key, rows)
    const existing = state.entries.get(key)
    if (existing) state.entries.set(key, { ...existing, items: rows })
  },
  readCacheEntry: async (key: string) => {
    if (state.failReads || state.failEntryKeys.has(key)) throw new Error('entry failed')
    const entry = state.entries.get(key)
    if (entry) return entry
    const rows = state.caches.get(key)
    return rows ? { items: rows, savedAt: null } : null
  },
  invalidateCacheFreshness: async (key: string) => {
    state.invalidated.push(key)
    if (state.failInvalidate) throw new Error('invalidate failed')
  },
}))

vi.mock('./registry', () => ({
  CACHE_BY_KIND: state.cacheByKind,
  getLocalRow: async (kind: string, id: string) => {
    state.getCalls.push({ kind, id })
    if (state.failGetLocal) throw new Error('local read failed')
    return state.localRow
  },
  saveLocalRow: async (kind: string, row: Record<string, unknown>) => {
    state.savedRows.push({ kind, row })
  },
  isPendingRow: (row: Record<string, unknown>) =>
    Boolean(
      row.pendingAction ||
        row.pendingDelete ||
        row.pendingKind ||
        row.pendingSend ||
        row.pendingMove,
    ),
  isDeletedRow: (row: Record<string, unknown>) =>
    Boolean(row.pendingDelete || row.pendingKind === 'delete'),
}))

vi.mock('./merge', () => ({
  rowVersion: (row: { updatedAt?: string | null; createdAt?: string | null }) =>
    String(row.updatedAt ?? row.createdAt ?? ''),
}))

import { applyRemoteObjectChange as applyRemoteObjectChangeRaw } from './remote-cache'

const applyRemoteObjectChange = (detail: any) => applyRemoteObjectChangeRaw(detail)

beforeEach(() => {
  state.caches.clear()
  state.entries.clear()
  state.failReads = false
  state.failEntryKeys.clear()
  state.failGetLocal = false
  state.failInvalidate = false
  state.localRow = null
  state.getCalls = []
  state.savedRows = []
  state.invalidated = []
  state.cacheByKind.goal = 'goals'
  state.cacheByKind.idea = 'ideas'
  state.cacheByKind.event = 'events'
  state.cacheByKind.form = 'forms'
  state.cacheByKind.flow = 'flows'
  state.cacheByKind.vault = 'vault:secrets'
  state.cacheByKind.totp = 'vault:totp'
  state.cacheByKind.agent = 'agent-sessions'
})

describe('remote object cache updates', () => {
  it('ignores unsupported kinds and missing ids', async () => {
    await applyRemoteObjectChange({ kind: 'vault', id: 'v1', action: 'update', payload: {} })
    await applyRemoteObjectChange({ kind: 'idea', id: null, action: 'update', payload: {} })
    expect(state.caches.size).toBe(0)
  })

  it('ignores missing cache mapping', async () => {
    delete state.cacheByKind.idea
    await applyRemoteObjectChange({
      kind: 'idea',
      id: 'i1',
      action: 'update',
      payload: {},
    })
    expect(state.caches.size).toBe(0)
  })

  it('creates default rows for each supported kind and sorts results', async () => {
    const cases: Array<[string, string, string, Record<string, unknown>, Record<string, unknown>]> = [
      [
        'idea',
        'ideas',
        'i1',
        {
          title: '',
          content: '',
          summary: null,
          tags: [],
          isPinned: false,
          isLocked: false,
          isEncrypted: false,
          isPublic: false,
          workspaceId: null,
        },
        {},
      ],
      [
        'goal',
        'goals',
        'g1',
        {
          title: '',
          description: '',
          status: 'todo',
          priority: 'medium',
          dueDate: null,
          completedAt: null,
          tags: [],
          isPublic: false,
          isEncrypted: false,
          reminderEnabled: true,
          workspaceId: null,
        },
        {},
      ],
      [
        'event',
        'events',
        'e1',
        {
          title: '',
          description: '',
          location: null,
          meetingUrl: null,
          isAllDay: false,
          isPublic: false,
          reminderEnabled: true,
          workspaceId: null,
        },
        {},
      ],
      [
        'form',
        'forms',
        'f1',
        {
          title: '',
          description: '',
          isPublished: false,
          isClosed: false,
          status: 'draft',
          fieldCount: 0,
          responseCount: 0,
          workspaceId: null,
        },
        {},
      ],
      [
        'flow',
        'flows',
        'fl1',
        {
          workflowId: 'remote-fl1',
          name: '',
          description: '',
          kind: 'custom',
          isPublic: false,
          reviewStatus: null,
          stepCount: 0,
          triggerCount: 0,
          installCount: 0,
          version: 1,
        },
        {},
      ],
      [
        'agent',
        'agent-sessions',
        'a1',
        {
          title: '',
          harness: 'kylrix',
          status: 'active',
          isPinned: false,
          isPublic: false,
          workspaceId: null,
        },
        {},
      ],
    ]

    for (const [kind, cacheName, id, expected, payload] of cases) {
      await applyRemoteObjectChange({ kind, id, action: 'update', payload })
      const rows = state.caches.get(cacheName) as Array<Record<string, unknown>>
      expect(rows).toEqual([expect.objectContaining({ id, ...expected, updatedAt: expect.any(String) })])
    }
  })

  it('sorts non-event rows by updatedAt, then createdAt, then id', async () => {
    state.caches.set('ideas', [
      { id: 'b', updatedAt: '2026-01-02T00:00:00.000Z' },
      { id: 'a', updatedAt: '2026-01-02T00:00:00.000Z' },
      { id: 'c', createdAt: '2026-01-03T00:00:00.000Z' },
    ])
    await applyRemoteObjectChange({
      kind: 'idea',
      id: 'd',
      action: 'update',
      payload: { updatedAt: '2026-01-01T00:00:00.000Z', title: 'D' },
    })
    const rows = state.caches.get('ideas') as Array<{ id: string }>
    expect(rows.map((row) => row.id)).toEqual(['c', 'a', 'b', 'd'])
  })

  it('sorts event rows by startTime, then id', async () => {
    state.caches.set('events', [
      { id: 'z', startTime: '2026-01-02', updatedAt: '2026-01-01' },
      { id: 'a', startTime: '2026-01-02', updatedAt: '2026-01-01' },
    ])
    await applyRemoteObjectChange({
      kind: 'event',
      id: 'b',
      action: 'update',
      payload: { startTime: '2026-01-01' },
    })
    const rows = state.caches.get('events') as Array<{ id: string }>
    expect(rows.map((row) => row.id)).toEqual(['b', 'a', 'z'])

    state.caches.set('events', [{ id: 'm2' }, { id: 'm1' }, { id: 'm3', startTime: '2026-01-01' }])
    await applyRemoteObjectChange({
      kind: 'event',
      id: 'm1',
      action: 'update',
      payload: {},
    })
    expect((state.caches.get('events') as Array<{ id: string }>).map((row) => row.id)).toEqual([
      'm1',
      'm2',
      'm3',
    ])
  })

  it('sorts non-event rows that lack timestamps by id', async () => {
    state.caches.set('ideas', [{ id: 'z' }, { id: 'y' }, { id: 'x' }])
    await applyRemoteObjectChange({
      kind: 'idea',
      id: 'w',
      action: 'update',
      payload: {},
    })
    expect((state.caches.get('ideas') as Array<{ id: string }>).map((row) => row.id).slice(-3)).toEqual([
      'x',
      'y',
      'z',
    ])
  })

  it('drops malformed cache rows that lack ids', async () => {
    state.caches.set('ideas', [{ title: 'bad' }, { id: '', title: 'blank' }])
    await applyRemoteObjectChange({
      kind: 'idea',
      id: 'good',
      action: 'update',
      payload: { title: 'Good' },
    })
    expect((state.caches.get('ideas') as Array<{ id: string }>).map((row) => row.id)).toEqual(['good'])
  })

  it('merges payload over existing rows and records timestamps', async () => {
    state.caches.set('ideas', [
      { id: 'i1', title: 'Old', updatedAt: '2026-01-01T00:00:00.000Z' },
    ])
    await applyRemoteObjectChange({
      kind: 'idea',
      id: 'i1',
      action: 'update',
      payload: {
        title: 'New',
        updatedAt: '2026-01-02T00:00:00.000Z',
        responseAdded: true,
      },
    })
    const row = (state.caches.get('ideas') as Array<Record<string, unknown>>)[0]
    expect(row).toEqual({
      id: 'i1',
      title: 'New',
      updatedAt: '2026-01-02T00:00:00.000Z',
    })
    expect(row.responseAdded).toBeUndefined()
  })

  it('keeps existing updatedAt when payload omits timestamps', async () => {
    state.caches.set('goals', [{ id: 'g1', title: 'Old', updatedAt: '2026-01-01T00:00:00.000Z' }])
    await applyRemoteObjectChange({ kind: 'goal', id: 'g1', action: 'update', payload: { title: 'New' } })
    expect((state.caches.get('goals') as Array<Record<string, unknown>>)[0]).toMatchObject({
      id: 'g1',
      title: 'New',
      updatedAt: '2026-01-01T00:00:00.000Z',
    })
  })

  it('ignores stale payloads older than the cached row', async () => {
    state.caches.set('ideas', [
      { id: 'i1', title: 'Fresh', updatedAt: '2026-03-01T00:00:00.000Z' },
    ])
    await applyRemoteObjectChange({
      kind: 'idea',
      id: 'i1',
      action: 'update',
      payload: { title: 'Stale', updatedAt: '2026-01-01T00:00:00.000Z' },
    })
    expect((state.caches.get('ideas') as Array<Record<string, unknown>>)[0].title).toBe('Fresh')
  })

  it('handles non-record payloads as empty updates', async () => {
    for (const payload of [null, [], 'text', 42]) {
      await applyRemoteObjectChange({
        kind: 'idea',
        id: 'i1',
        action: 'update',
        payload: payload as never,
      })
      expect((state.caches.get('ideas') as Array<Record<string, unknown>>)[0]).toMatchObject({
        id: 'i1',
        title: '',
      })
    }
  })
})

describe('remote deletes and trash flags', () => {
  it('deletes cached rows and detail caches', async () => {
    state.caches.set('forms', [
      { id: 'f1', title: 'One' },
      { id: 'f2', title: 'Two' },
    ])
    state.entries.set('form:f1', { items: [{ id: 'f1', title: 'One' }] })
    await applyRemoteObjectChange({ kind: 'form', id: 'f1', action: 'delete', payload: {} })
    expect(state.caches.get('forms')).toEqual([{ id: 'f2', title: 'Two' }])
    expect(state.entries.get('form:f1')?.items).toEqual([])
  })

  it('skips writes when deleting a missing row and handles delete variants', async () => {
    state.caches.set('ideas', [{ id: 'i1' }])
    await applyRemoteObjectChange({ kind: 'idea', id: 'missing', action: 'delete', payload: {} })
    expect(state.caches.get('ideas')).toEqual([{ id: 'i1' }])

    await applyRemoteObjectChange({
      kind: 'idea',
      id: 'i1',
      action: 'update',
      payload: { isTrash: true },
    })
    expect(state.caches.get('ideas')).toEqual([])
  })

  it('uses deletedAt when updatedAt is absent and respects newer local versions', async () => {
    state.caches.set('ideas', [
      { id: 'i1', updatedAt: '2026-03-01T00:00:00.000Z' },
      { id: 'i2', updatedAt: '2026-01-01T00:00:00.000Z' },
    ])
    await applyRemoteObjectChange({
      kind: 'idea',
      id: 'i1',
      action: 'delete',
      payload: { deletedAt: '2026-02-01T00:00:00.000Z' },
    })
    expect((state.caches.get('ideas') as Array<{ id: string }>).some((row) => row.id === 'i1')).toBe(
      true,
    )
    await applyRemoteObjectChange({
      kind: 'idea',
      id: 'i2',
      action: 'delete',
      payload: { deletedAt: '2026-02-01T00:00:00.000Z' },
    })
    expect(state.caches.get('ideas')).toEqual([{ id: 'i1', updatedAt: '2026-03-01T00:00:00.000Z' }])
  })

  it('ignores delete versions when payload has no version', async () => {
    state.caches.set('ideas', [{ id: 'i1', updatedAt: '2026-03-01T00:00:00.000Z' }])
    await applyRemoteObjectChange({ kind: 'idea', id: 'i1', action: 'delete', payload: null })
    expect(state.caches.get('ideas')).toEqual([])
    state.caches.set('ideas', [{ id: 'i2', updatedAt: '2026-03-01T00:00:00.000Z' }])
    await applyRemoteObjectChange({
      kind: 'idea',
      id: 'i2',
      action: 'delete',
      payload: { updatedAt: '2026-02-01T00:00:00.000Z' },
    })
    expect((state.caches.get('ideas') as Array<{ id: string }>).map((row) => row.id)).toEqual(['i2'])
    await applyRemoteObjectChange({
      kind: 'idea',
      id: 'i2',
      action: 'delete',
      payload: { updatedAt: '2026-04-01T00:00:00.000Z' },
    })
    expect(state.caches.get('ideas')).toEqual([])
  })

  it('handles detail cache lookup failures and missing entries', async () => {
    state.caches.set('flows', [{ id: 'fl1' }])
    state.entries.set('flow:fl1', { items: [] })
    state.failEntryKeys.add('flow:fl1')
    await applyRemoteObjectChange({ kind: 'flow', id: 'fl1', action: 'delete', payload: {} })
    expect(state.entries.get('flow:fl1')?.items).toEqual([])
    state.failEntryKeys.clear()

    state.caches.set('agent-sessions', [{ id: 'a1' }])
    state.entries.set('agent:session:a1', { items: [{ id: 'a1' }] })
    await applyRemoteObjectChange({ kind: 'agent', id: 'a1', action: 'delete', payload: {} })
    expect(state.entries.get('agent:session:a1')?.items).toEqual([])
  })

  it('falls back safely when cache reads fail', async () => {
    state.failReads = true
    await expect(
      applyRemoteObjectChange({ kind: 'idea', id: 'i1', action: 'delete', payload: {} }),
    ).resolves.toBeUndefined()
    await expect(
      applyRemoteObjectChange({ kind: 'idea', id: 'i1', action: 'update', payload: {} }),
    ).resolves.toBeUndefined()
    expect(state.caches.get('ideas')?.[0]).toMatchObject({ id: 'i1' })
  })

  it('invalidates freshness for restored rows missing locally', async () => {
    await applyRemoteObjectChange({
      kind: 'idea',
      id: 'restored',
      action: 'update',
      payload: { restored: true },
    })
    expect(state.invalidated).toEqual(['ideas'])
    expect(state.caches.size).toBe(0)

    state.failInvalidate = true
    await expect(
      applyRemoteObjectChange({
        kind: 'idea',
        id: 'restored-2',
        action: 'update',
        payload: { restored: true },
      }),
    ).resolves.toBeUndefined()
  })

  it('merges restored rows when existing entries already exist', async () => {
    state.caches.set('ideas', [{ id: 'i1', title: 'Old' }])
    await applyRemoteObjectChange({
      kind: 'idea',
      id: 'i1',
      action: 'update',
      payload: { restored: true, title: 'Back' },
    })
    expect((state.caches.get('ideas') as Array<Record<string, unknown>>)[0].title).toBe('Back')
  })
})

describe('detail caches', () => {
  it('updates existing form, flow, and agent detail entries', async () => {
    state.entries.set('form:f1', { items: [{ id: 'f1', title: 'Old' }] })
    await applyRemoteObjectChange({
      kind: 'form',
      id: 'f1',
      action: 'update',
      payload: { title: 'New', fieldCount: 2 },
    })
    expect(state.entries.get('form:f1')?.items).toEqual([
      expect.objectContaining({ id: 'f1', title: 'New', fieldCount: 2 }),
    ])

    state.entries.set('flow:fl1', { items: [{ id: 'other', title: 'Other' }] })
    await applyRemoteObjectChange({
      kind: 'flow',
      id: 'fl1',
      action: 'update',
      payload: { name: 'Flow' },
    })
    expect(state.entries.get('flow:fl1')?.items).toEqual([
      expect.objectContaining({ id: 'fl1', name: 'Flow' }),
    ])

    state.entries.delete('agent:session:a1')
    await applyRemoteObjectChange({
      kind: 'agent',
      id: 'a1',
      action: 'update',
      payload: { title: 'Agent' },
    })
    expect(state.entries.has('agent:session:a1')).toBe(false)
  })

  it('tolerates detail cache lookup failures on updates', async () => {
    state.caches.set('forms', [])
    state.failEntryKeys.add('form:f9')
    await applyRemoteObjectChange({
      kind: 'form',
      id: 'f9',
      action: 'update',
      payload: { title: 'Still saved' },
    })
    expect((state.caches.get('forms') as Array<Record<string, unknown>>)[0]).toMatchObject({
      id: 'f9',
      title: 'Still saved',
    })
  })

  it('keeps detail merges over current detail state', async () => {
    state.caches.set('ideas', [{ id: 'i1', title: 'List', updatedAt: '2026-02-01' }])
    state.entries.set('form:f1', { items: [{ id: 'f1', title: 'Old', extra: 'keep' }] })
    await applyRemoteObjectChange({
      kind: 'form',
      id: 'f1',
      action: 'update',
      payload: { title: 'New', updatedAt: '2026-02-01' },
    })
    expect(state.entries.get('form:f1')?.items).toEqual([
      expect.objectContaining({ id: 'f1', title: 'New', extra: 'keep' }),
    ])
  })
})

describe('pending local merge', () => {
  it('ignores missing, non-pending, deleted, and create-pending local rows', async () => {
    await applyRemoteObjectChange({ kind: 'idea', id: 'i1', action: 'update', payload: { title: 'New' } })
    expect(state.getCalls).toEqual([{ kind: 'idea', id: 'i1' }])
    expect(state.savedRows).toEqual([])

    state.localRow = { id: 'i1', title: 'Local' }
    await applyRemoteObjectChange({ kind: 'idea', id: 'i1', action: 'update', payload: { title: 'New' } })
    expect(state.savedRows).toEqual([])

    state.localRow = { id: 'i1', pendingAction: 'update', pendingDelete: true }
    await applyRemoteObjectChange({ kind: 'idea', id: 'i1', action: 'update', payload: { title: 'New' } })
    expect(state.savedRows).toEqual([])

    state.localRow = { id: 'i1', pendingAction: 'create' }
    await applyRemoteObjectChange({ kind: 'idea', id: 'i1', action: 'update', payload: { title: 'New' } })
    expect(state.savedRows).toEqual([])

    state.localRow = { id: 'i1', pendingKind: 'create' }
    await applyRemoteObjectChange({ kind: 'idea', id: 'i1', action: 'update', payload: { title: 'New' } })
    expect(state.savedRows).toEqual([])
  })

  it('handles local row lookup rejection', async () => {
    state.failGetLocal = true
    await expect(
      applyRemoteObjectChange({ kind: 'idea', id: 'i1', action: 'update', payload: { title: 'New' } }),
    ).resolves.toBeUndefined()
    expect(state.savedRows).toEqual([])
  })

  it('replays pending patches while dropping unchanged fields', async () => {
    state.caches.set('ideas', [
      { id: 'i1', title: 'Server', content: 'Base', priority: 1, updatedAt: '2026-01-01' },
    ])
    state.localRow = {
      id: 'i1',
      title: 'Server',
      content: 'Local',
      priority: 2,
      pendingAction: 'update',
      pendingPatch: { title: 'Stale patch', content: 'Local', priority: 2, localOnlyField: 'x' },
    }
    await applyRemoteObjectChange({
      kind: 'idea',
      id: 'i1',
      action: 'update',
      payload: { title: 'Server', content: 'Base', updatedAt: '2026-01-02' },
    })
    expect(state.savedRows).toEqual([
      {
        kind: 'idea',
        row: {
          id: 'i1',
          title: 'Server',
          content: 'Local',
          priority: 2,
          pendingAction: 'update',
          pendingPatch: { content: 'Local', priority: 2, localOnlyField: 'x' },
          pendingBaseUpdatedAt: '2026-01-02',
          updatedAt: '2026-01-02',
          localOnlyField: 'x',
        },
      },
    ])
  })

  it('keeps local patch fields when no server baseline or patch is invalid', async () => {
    state.localRow = {
      id: 'i1',
      pendingAction: 'update',
      pendingPatch: ['not', 'a', 'record'],
    }
    await applyRemoteObjectChange({
      kind: 'idea',
      id: 'i1',
      action: 'update',
      payload: { title: 'Remote', updatedAt: '2026-02-01' },
    })
    expect(state.savedRows[0].row).toEqual({
      id: 'i1',
      title: 'Remote',
      pendingAction: 'update',
      pendingPatch: ['not', 'a', 'record'],
      pendingBaseUpdatedAt: '2026-02-01',
      updatedAt: '2026-02-01',
    })

    state.savedRows = []
    state.localRow = {
      id: 'i1',
      pendingAction: 'update',
      pendingPatch: { title: 'Patched' },
    }
    await applyRemoteObjectChange({
      kind: 'idea',
      id: 'i1',
      action: 'update',
      payload: { title: 'Remote2', updatedAt: '2026-02-02' },
    })
    expect(state.savedRows[0].row).toMatchObject({
      id: 'i1',
      title: 'Patched',
      pendingPatch: { title: 'Patched' },
      pendingBaseUpdatedAt: '2026-02-02',
      updatedAt: '2026-02-02',
    })
  })

  it('drops nullish pending values when compared with existing server fields', async () => {
    state.caches.set('ideas', [{ id: 'i1', title: 'Server', note: 'Server note' }])
    state.localRow = {
      id: 'i1',
      title: null,
      note: 'Local note',
      pendingAction: 'update',
      pendingPatch: { title: null, note: 'Local note' },
    }
    await applyRemoteObjectChange({
      kind: 'idea',
      id: 'i1',
      action: 'update',
      payload: { title: 'Server', note: 'Server note' },
    })
    expect(state.savedRows[0].row).toMatchObject({
      id: 'i1',
      title: null,
      note: 'Local note',
    })
    expect(state.savedRows[0].row.pendingPatch).toEqual({ title: null, note: 'Local note' })

    state.savedRows = []
    state.localRow = {
      id: 'i1',
      title: 'Local title',
      note: null,
      pendingAction: 'update',
      pendingPatch: { title: 'Local title', note: null },
    }
    state.caches.set('ideas', [{ id: 'i1', title: 'Server', note: 'Server note' }])
    await applyRemoteObjectChange({
      kind: 'idea',
      id: 'i1',
      action: 'update',
      payload: { title: 'Server', note: 'Server note' },
    })
    expect(state.savedRows[0].row.pendingPatch).toEqual({ title: 'Local title', note: null })
  })

  it('handles object comparisons and unserializable values in patches', async () => {
    const localCircular: Record<string, unknown> = {}
    localCircular.self = localCircular
    const remoteCircular: Record<string, unknown> = {}
    remoteCircular.self = remoteCircular
    state.localRow = {
      id: 'i1',
      pendingAction: 'update',
      pendingPatch: { tags: ['a'], meta: { a: 1 }, broken: localCircular, same: 1 },
      tags: ['a'],
      meta: { a: 1 },
      broken: localCircular,
      same: 1,
    }
    state.caches.set('ideas', [
      { id: 'i1', tags: ['a'], meta: { a: 1 }, broken: remoteCircular, same: 1 },
    ])
    await applyRemoteObjectChange({
      kind: 'idea',
      id: 'i1',
      action: 'update',
      payload: { tags: ['a'], meta: { a: 1 }, same: 2 },
    })
    expect(state.savedRows).toHaveLength(1)
    expect(state.savedRows[0].row.broken).toBe(localCircular)
  })

  it('uses payload updatedAt and leaves empty remote stamps untouched', async () => {
    state.localRow = { id: 'i1', pendingAction: 'update', pendingPatch: { title: 'Local' }, title: 'Local' }
    state.caches.set('ideas', [{ id: 'i1', title: 'Server' }])
    await applyRemoteObjectChange({
      kind: 'idea',
      id: 'i1',
      action: 'update',
      payload: { title: 'Server' },
    })
    expect(state.savedRows[0].row.pendingBaseUpdatedAt).toBeUndefined()
    expect(state.savedRows[0].row.updatedAt).toBeUndefined()
  })
})
