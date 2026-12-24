// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => {
  const caches = new Map<string, unknown[]>()
  const failReadNames = new Set<string>()
  const failEntryNames = new Set<string>()
  const failWriteNames = new Set<string>()
  return {
    caches,
    failReadNames,
    failEntryNames,
    failWriteNames,
    getLocalRow: vi.fn(async (_kind: string, _id: string): Promise<unknown> => null),
    listLocalRowsSync: vi.fn((_kind: string): unknown[] => []),
    removeLocalRow: vi.fn(async (_kind: string, _id: string) => {}),
    saveLocalRow: vi.fn(async (_kind: string, _row: unknown) => {}),
    stripLocalMarkers: vi.fn((row: Record<string, unknown>) => {
      const copy = { ...row }
      for (const key of [
        'localOnly',
        'pendingAction',
        'pendingDelete',
        'pendingKind',
        'pendingType',
        'pendingMetadata',
        'pendingAccount',
        'pendingBaseUpdatedAt',
        'pendingPatch',
        'pendingSend',
        'shareChanged',
        'pendingMove',
        'pendingMoveSource',
        'pendingMoveTarget',
      ]) {
        delete copy[key]
      }
      return copy
    }),
    cancelPendingUpsert: vi.fn(async (_kind: string, _id: string) => {}),
    enqueuePending: vi.fn(async (_kind: string, _id: string, _op: string) => {}),
    enqueuePendingMove: vi.fn(
      async (_kind: string, _id: string, _workspace: unknown) => {},
    ),
    putVaultCacheRow: vi.fn(async (_row: unknown, _userId?: string | null) => {}),
    putVaultTotpCacheRow: vi.fn(async (_row: unknown, _userId?: string | null) => {}),
    readCache: vi.fn(async (name: string): Promise<unknown[]> => {
      if (failReadNames.has(name)) throw new Error(`read failed: ${name}`)
      return [...(caches.get(name) ?? [])]
    }),
    readCacheEntry: vi.fn(async (name: string) => {
      if (failEntryNames.has(name)) throw new Error(`entry failed: ${name}`)
      const items = caches.get(name)
      return items ? { items: [...items], savedAt: null } : null
    }),
    readCacheSync: vi.fn((name: string) => {
      const items = caches.get(name)
      return items ? { items: [...items], savedAt: null } : null
    }),
    listCacheSync: vi.fn((prefix = '') =>
      [...caches.entries()]
        .filter(([name]) => name.startsWith(prefix))
        .map(([name, items]) => ({ name, items: [...items] })),
    ),
    writeCache: vi.fn(async (name: string, rows: unknown[]) => {
      if (failWriteNames.has(name)) throw new Error(`write failed: ${name}`)
      caches.set(name, rows)
    }),
  }
})

vi.mock('./registry', () => ({
  getLocalRow: mocks.getLocalRow,
  listLocalRowsSync: mocks.listLocalRowsSync,
  removeLocalRow: mocks.removeLocalRow,
  saveLocalRow: mocks.saveLocalRow,
  stripLocalMarkers: mocks.stripLocalMarkers,
}))
vi.mock('./queue', () => ({
  cancelPendingUpsert: mocks.cancelPendingUpsert,
  enqueuePending: mocks.enqueuePending,
  enqueuePendingMove: mocks.enqueuePendingMove,
}))
vi.mock('../offline/store', () => ({
  listCacheSync: mocks.listCacheSync,
  readCache: mocks.readCache,
  readCacheEntry: mocks.readCacheEntry,
  readCacheSync: mocks.readCacheSync,
  writeCache: mocks.writeCache,
}))
vi.mock('./vault-cache', () => ({
  putVaultCacheRow: mocks.putVaultCacheRow,
  putVaultTotpCacheRow: mocks.putVaultTotpCacheRow,
}))

import {
  applyWorkspaceMoveFields,
  dispatchObjectMoved,
  finalizeWorkspaceMoveLocally,
  hasNonMovePending,
  isUnsyncedLocalCreate,
  moveObjectLocalFirst,
  writeMovedRowToCaches,
} from './move'

function setCache(name: string, rows: unknown[]) {
  mocks.caches.set(name, rows)
}

function parseMeta(row: Record<string, unknown>) {
  return JSON.parse(String(row.metadata)) as Record<string, unknown>
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.caches.clear()
  mocks.failReadNames.clear()
  mocks.failEntryNames.clear()
  mocks.failWriteNames.clear()
  mocks.getLocalRow.mockResolvedValue(null)
  mocks.listLocalRowsSync.mockReturnValue([])
  mocks.saveLocalRow.mockResolvedValue(undefined)
  mocks.removeLocalRow.mockResolvedValue(undefined)
  mocks.enqueuePending.mockResolvedValue(undefined)
  mocks.enqueuePendingMove.mockResolvedValue(undefined)
  mocks.cancelPendingUpsert.mockResolvedValue(undefined)
  mocks.putVaultCacheRow.mockResolvedValue(undefined)
  mocks.putVaultTotpCacheRow.mockResolvedValue(undefined)
  mocks.readCache.mockImplementation(async (name: string) => {
    if (mocks.failReadNames.has(name)) throw new Error(`read failed: ${name}`)
    return [...(mocks.caches.get(name) ?? [])]
  })
  mocks.readCacheEntry.mockImplementation(async (name: string) => {
    if (mocks.failEntryNames.has(name)) throw new Error(`entry failed: ${name}`)
    const items = mocks.caches.get(name)
    return items ? { items: [...items], savedAt: null } : null
  })
  mocks.writeCache.mockImplementation(async (name: string, rows: unknown[]) => {
    if (mocks.failWriteNames.has(name)) throw new Error(`write failed: ${name}`)
    mocks.caches.set(name, rows)
  })
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('pending classification helpers', () => {
  it('detects non-move pending flags for standard objects', () => {
    expect(hasNonMovePending('idea', {})).toBe(false)
    expect(hasNonMovePending('idea', { pendingDelete: true })).toBe(true)
    expect(hasNonMovePending('idea', { shareChanged: true })).toBe(true)
    expect(hasNonMovePending('idea', { reminderChanged: true })).toBe(true)
    expect(hasNonMovePending('idea', { pendingAction: 'create' })).toBe(true)
    expect(hasNonMovePending('idea', { pendingAction: 'update' })).toBe(true)
    expect(hasNonMovePending('idea', { pendingSend: true })).toBe(true)
    expect(hasNonMovePending('idea', { pendingAction: 'move' })).toBe(false)
  })

  it('detects vault and totp specific pending flags', () => {
    for (const kind of ['vault', 'totp'] as const) {
      expect(hasNonMovePending(kind, {})).toBe(false)
      expect(hasNonMovePending(kind, { pendingDelete: true })).toBe(true)
      expect(hasNonMovePending(kind, { shareChanged: true })).toBe(true)
      expect(hasNonMovePending(kind, { reminderChanged: true })).toBe(true)
      expect(hasNonMovePending(kind, { pendingKind: 'create' })).toBe(true)
      expect(hasNonMovePending(kind, { pendingKind: 'update' })).toBe(true)
      expect(hasNonMovePending(kind, { pendingKind: 'delete' })).toBe(true)
      expect(hasNonMovePending(kind, { pendingType: 'login' })).toBe(true)
      expect(hasNonMovePending(kind, { pendingAccount: 'alice' })).toBe(true)
      expect(hasNonMovePending(kind, { pendingSend: true })).toBe(true)
      expect(hasNonMovePending(kind, { pendingAction: 'create' })).toBe(false)
      expect(hasNonMovePending(kind, { pendingKind: 'move' })).toBe(false)
    }
  })

  it('identifies unsynced local creates by object kind', () => {
    expect(isUnsyncedLocalCreate('vault', { pendingKind: 'create' })).toBe(true)
    expect(isUnsyncedLocalCreate('totp', { pendingKind: 'create' })).toBe(true)
    expect(isUnsyncedLocalCreate('vault', { pendingAction: 'create' })).toBe(false)
    expect(isUnsyncedLocalCreate('idea', { pendingAction: 'create' })).toBe(true)
    expect(isUnsyncedLocalCreate('idea', { pendingKind: 'create' })).toBe(false)
  })
})

describe('applyWorkspaceMoveFields', () => {
  const updatedAt = '2026-02-03T04:05:06.000Z'

  it('normalizes target workspace ids and rejects non-workspace scopes', () => {
    for (const value of [null, undefined, '', '   ', 'personal', 'INBOX', 'Default', 'guest']) {
      const moved: any = applyWorkspaceMoveFields('idea', { id: 'i1' }, value as never, updatedAt)
      expect(moved.workspaceId).toBeNull()
      expect(moved.isWorkspace).toBe(false)
      expect(moved.updatedAt).toBe(updatedAt)
    }
    const moved: any = applyWorkspaceMoveFields('idea', { id: 'i1' }, '  ws-1  ', updatedAt)
    expect(moved.workspaceId).toBe('ws-1')
    expect(moved.isWorkspace).toBe(true)
  })

  it('updates goal and agent project ids and tags/metadata appropriately', () => {
    const goal = applyWorkspaceMoveFields(
      'goal',
      {
        id: 'g1',
        tags: [' project:old ', 'Workspace:old', 'ws:old', '', '  focus ', 'focus', 7],
        metadata: '{"keep":true}',
      } as never,
      'ws-1',
      updatedAt,
    ) as unknown as Record<string, unknown>
    expect(goal.projectId).toBe('ws-1')
    expect(goal.tags).toEqual(['focus', '7', 'project:ws-1'])
    expect(parseMeta(goal)).toEqual({
      keep: true,
      isWorkspace: true,
      workspaceId: 'ws-1',
      projectId: 'ws-1',
      updatedAt,
    })

    const agent = applyWorkspaceMoveFields(
      'agent',
      { id: 'a1', tags: ['keep'], metadata: { old: 1 } } as never,
      'ws-2',
      updatedAt,
    ) as unknown as Record<string, unknown>
    expect(agent.projectId).toBe('ws-2')
    expect(agent.tags).toEqual(['keep'])
    expect(parseMeta(agent)).toEqual({
      old: 1,
      isWorkspace: true,
      workspaceId: 'ws-2',
      projectId: 'ws-2',
      updatedAt,
    })
  })

  it('updates idea tags and metadata, removes project tags on personal moves', () => {
    const idea = applyWorkspaceMoveFields(
      'idea',
      { id: 'i1', tags: ['project:old', 'keep'], metadata: '[1,2]' } as never,
      'ws-1',
      updatedAt,
    ) as unknown as Record<string, unknown>
    expect(idea.projectId).toBeUndefined()
    expect(idea.tags).toEqual(['keep', 'project:ws-1'])
    expect(parseMeta(idea)).toEqual({
      isWorkspace: true,
      workspaceId: 'ws-1',
      projectId: 'ws-1',
      updatedAt,
    })

    const personal = applyWorkspaceMoveFields(
      'idea',
      { id: 'i1', tags: 'not-array', metadata: 'not json' } as never,
      null,
      updatedAt,
    ) as unknown as Record<string, unknown>
    expect(personal.tags).toEqual([])
    expect(parseMeta(personal)).toEqual({
      isWorkspace: false,
      workspaceId: null,
      projectId: null,
      updatedAt,
    })
  })

  it('updates metadata for events and forms but leaves flows metadata untouched', () => {
    for (const kind of ['event', 'form'] as const) {
      const event = applyWorkspaceMoveFields(
        kind,
        { id: 'x1', metadata: { a: 1 } } as never,
        'ws-1',
        updatedAt,
      ) as unknown as Record<string, unknown>
      expect(parseMeta(event)).toEqual({
        a: 1,
        isWorkspace: true,
        workspaceId: 'ws-1',
        projectId: 'ws-1',
        updatedAt,
      })
    }
    const flow = applyWorkspaceMoveFields(
      'flow',
      { id: 'f1', metadata: '{"a":1}', tags: ['t'] } as never,
      'ws-1',
      updatedAt,
    ) as unknown as Record<string, unknown>
    expect(flow.metadata).toBe('{"a":1}')
    expect(flow.tags).toEqual(['t'])
    expect(flow.workspaceId).toBe('ws-1')
  })

  it('updates vault and totp workspace ids and metadata, including pending metadata strings', () => {
    const vault = applyWorkspaceMoveFields(
      'vault',
      {
        id: 'v1',
        workspaceIds: ['old'],
        metadata: '{"keep":1}',
        pendingMetadata: '{"pending":2}',
      } as never,
      'ws-1',
      updatedAt,
    ) as unknown as Record<string, unknown>
    expect(vault.workspaceIds).toEqual(['ws-1'])
    expect(parseMeta(vault)).toEqual({
      keep: 1,
      isWorkspace: true,
      workspaceId: 'ws-1',
      projectId: 'ws-1',
      updatedAt,
    })
    expect(JSON.parse(String(vault.pendingMetadata))).toEqual({
      pending: 2,
      isWorkspace: true,
      workspaceId: 'ws-1',
      projectId: 'ws-1',
      updatedAt,
    })

    const totp = applyWorkspaceMoveFields(
      'totp',
      { id: 't1', workspaceIds: ['old'], metadata: { a: 1 }, pendingMetadata: 42 } as never,
      null,
      updatedAt,
    ) as unknown as Record<string, unknown>
    expect(totp.workspaceIds).toEqual([])
    expect(totp.pendingMetadata).toBe(42)
    expect(parseMeta(totp)).toEqual({
      a: 1,
      isWorkspace: false,
      workspaceId: null,
      projectId: null,
      updatedAt,
    })
  })
})

describe('writeMovedRowToCaches', () => {
  it('delegates vault and totp rows to vault caches after stripping local markers', async () => {
    await writeMovedRowToCaches(
      'vault',
      { id: 'v1', localOnly: true, pendingMove: true, title: 'Secret' },
      'user-1',
    )
    expect(mocks.putVaultCacheRow).toHaveBeenCalledWith(
      { id: 'v1', title: 'Secret' },
      'user-1',
    )
    await writeMovedRowToCaches(
      'totp',
      { id: 't1', localOnly: true, title: 'Code' },
      'user-2',
    )
    expect(mocks.putVaultTotpCacheRow).toHaveBeenCalledWith(
      { id: 't1', title: 'Code' },
      'user-2',
    )
    expect(mocks.readCache).not.toHaveBeenCalled()
  })

  it('prepends or replaces rows in the right object cache for every kind', async () => {
    const cases = [
      ['goal', 'goals'],
      ['idea', 'ideas'],
      ['event', 'events'],
      ['form', 'forms'],
      ['flow', 'flows'],
      ['agent', 'agent-sessions'],
    ] as const
    for (const [kind, cacheName] of cases) {
      mocks.caches.clear()
      await writeMovedRowToCaches(kind, { id: 'x1', localOnly: true, name: `new-${kind}` })
      expect(mocks.caches.get(cacheName)).toEqual([{ id: 'x1', name: `new-${kind}` }])

      setCache(cacheName, [
        { id: 'other', name: 'keep' },
        { id: 'x1', name: 'old' },
      ])
      await writeMovedRowToCaches(kind, { id: 'x1', name: 'moved' })
      expect(mocks.caches.get(cacheName)).toEqual([
        { id: 'other', name: 'keep' },
        { id: 'x1', name: 'moved' },
      ])
    }
  })

  it('continues with an empty cache when reading the list cache fails', async () => {
    mocks.failReadNames.add('ideas')
    await writeMovedRowToCaches('idea', { id: 'i1' })
    expect(mocks.caches.get('ideas')).toEqual([{ id: 'i1' }])
  })

  it('updates matching detail cache rows for forms, flows, and agents', async () => {
    for (const [kind, key] of [
      ['form', 'form:f1'],
      ['flow', 'flow:f1'],
      ['agent', 'agent:session:f1'],
    ] as const) {
      mocks.caches.clear()
      setCache(key, [
        { id: 'other', name: 'keep' },
        { id: 'f1', name: 'old', extra: true },
      ])
      mocks.failReadNames.add('forms')
      await writeMovedRowToCaches(kind, { id: 'f1', name: 'new', pendingMove: true })
      expect(mocks.caches.get(key)).toEqual([
        { id: 'other', name: 'keep' },
        { id: 'f1', name: 'new', extra: true },
      ])
      mocks.failReadNames.clear()
    }
  })

  it('skips detail writes when the detail cache is empty or unreadable', async () => {
    mocks.failReadNames.add('forms')
    await writeMovedRowToCaches('form', { id: 'f1' })
    expect(mocks.writeCache).toHaveBeenCalledTimes(1)

    mocks.failReadNames.clear()
    setCache('form:f2', [])
    await writeMovedRowToCaches('form', { id: 'f2' })
    expect(mocks.writeCache).toHaveBeenCalledTimes(2)

    mocks.failEntryNames.add('form:f3')
    await writeMovedRowToCaches('form', { id: 'f3' })
    expect(mocks.writeCache).toHaveBeenCalledTimes(3)
  })
})

describe('dispatchObjectMoved', () => {
  it('does nothing when window is unavailable', () => {
    vi.stubGlobal('window', undefined)
    expect(() =>
      dispatchObjectMoved({
        kind: 'idea',
        id: 'i1',
        workspaceId: 'ws-1',
        previousWorkspaceId: null,
      }),
    ).not.toThrow()
  })

  it('dispatches object-moved and vault or totp specific events', () => {
    const events: Array<{ type: string; detail: unknown }> = []
    const listener = (event: Event) => {
      events.push({ type: event.type, detail: (event as CustomEvent).detail })
    }
    for (const type of ['kylrix-object-moved', 'kylrix:vault-changed', 'kylrix:totp-changed']) {
      window.addEventListener(type, listener)
    }
    try {
      const detail = {
        kind: 'idea' as const,
        id: 'i1',
        workspaceId: 'ws-1',
        previousWorkspaceId: null,
      }
      dispatchObjectMoved(detail)
      dispatchObjectMoved({ ...detail, kind: 'vault' })
      dispatchObjectMoved({ ...detail, kind: 'totp' })
    } finally {
      for (const type of [
        'kylrix-object-moved',
        'kylrix:vault-changed',
        'kylrix:totp-changed',
      ]) {
        window.removeEventListener(type, listener)
      }
    }
    expect(events).toEqual([
      { type: 'kylrix-object-moved', detail: expect.objectContaining({ kind: 'idea' }) },
      { type: 'kylrix-object-moved', detail: expect.objectContaining({ kind: 'vault' }) },
      { type: 'kylrix:vault-changed', detail: expect.objectContaining({ kind: 'vault' }) },
      { type: 'kylrix-object-moved', detail: expect.objectContaining({ kind: 'totp' }) },
      { type: 'kylrix:totp-changed', detail: expect.objectContaining({ kind: 'totp' }) },
    ])
  })
})

describe('moveObjectLocalFirst', () => {
  it('returns rows that are pending deletion without moving them', async () => {
    const base = { id: 'i1', pendingDelete: true, workspaceId: 'ws-old' }
    mocks.getLocalRow.mockResolvedValue(base)
    await expect(
      moveObjectLocalFirst({
        kind: 'idea',
        id: 'i1',
        targetWorkspaceId: 'ws-new',
      }),
    ).resolves.toBe(base)
    expect(mocks.saveLocalRow).not.toHaveBeenCalled()

    const base2 = { id: 'i2', pendingKind: 'delete' }
    mocks.getLocalRow.mockResolvedValue(base2)
    await expect(
      moveObjectLocalFirst({
        kind: 'vault',
        id: 'i2',
        targetWorkspaceId: 'ws-new',
      }),
    ).resolves.toBe(base2)
    expect(mocks.enqueuePendingMove).not.toHaveBeenCalled()
  })

  it('resolves base rows from local storage, input rows, cache, or a minimal id shell', async () => {
    mocks.getLocalRow.mockResolvedValue({ id: 'i1', title: 'local', workspaceId: 'ws-old' })
    await moveObjectLocalFirst({
      kind: 'idea',
      id: 'i1',
      targetWorkspaceId: 'ws-new',
      row: { id: 'i1', title: 'input' },
    })
    expect(mocks.saveLocalRow).toHaveBeenCalledWith(
      'idea',
      expect.objectContaining({ id: 'i1', title: 'local' }),
    )

    mocks.saveLocalRow.mockClear()
    mocks.getLocalRow.mockResolvedValue(null)
    await moveObjectLocalFirst({
      kind: 'idea',
      id: 'i2',
      targetWorkspaceId: 'ws-new',
      row: { id: 'i2', title: 'input' },
    })
    expect(mocks.saveLocalRow).toHaveBeenCalledWith(
      'idea',
      expect.objectContaining({ id: 'i2', title: 'input' }),
    )

    mocks.saveLocalRow.mockClear()
    setCache('ideas', [{ id: 'i3', title: 'cached' }])
    await moveObjectLocalFirst({
      kind: 'idea',
      id: 'i3',
      targetWorkspaceId: 'ws-new',
      row: null,
    })
    expect(mocks.saveLocalRow).toHaveBeenCalledWith(
      'idea',
      expect.objectContaining({ id: 'i3', title: 'cached' }),
    )

    mocks.saveLocalRow.mockClear()
    await moveObjectLocalFirst({
      kind: 'idea',
      id: 'i4',
      targetWorkspaceId: 'ws-new',
    })
    expect(mocks.saveLocalRow).toHaveBeenCalledWith(
      'idea',
      expect.objectContaining({ id: 'i4' }),
    )
  })

  it('falls back to cached detail, scoped, and local rows when no primary cache row exists', async () => {
    mocks.getLocalRow.mockResolvedValue(null)

    setCache('agent:session:a1', [{ id: 'a1', title: 'detail-agent' }])
    await moveObjectLocalFirst({ kind: 'agent', id: 'a1', targetWorkspaceId: 'ws-1' })
    expect(mocks.saveLocalRow).toHaveBeenLastCalledWith(
      'agent',
      expect.objectContaining({ title: 'detail-agent' }),
    )

    setCache('form:f1', [{ id: 'f1', title: 'detail-form' }])
    await moveObjectLocalFirst({ kind: 'form', id: 'f1', targetWorkspaceId: 'ws-1' })
    expect(mocks.saveLocalRow).toHaveBeenLastCalledWith(
      'form',
      expect.objectContaining({ title: 'detail-form' }),
    )

    setCache('flow:fl1', [{ id: 'fl1', title: 'detail-flow' }])
    await moveObjectLocalFirst({ kind: 'flow', id: 'fl1', targetWorkspaceId: 'ws-1' })
    expect(mocks.saveLocalRow).toHaveBeenLastCalledWith(
      'flow',
      expect.objectContaining({ title: 'detail-flow' }),
    )

    setCache('goals', [{ id: 'g1', title: 'goal' }])
    await moveObjectLocalFirst({ kind: 'goal', id: 'g1', targetWorkspaceId: 'ws-1' })
    expect(mocks.saveLocalRow).toHaveBeenLastCalledWith(
      'goal',
      expect.objectContaining({ title: 'goal' }),
    )

    setCache('events', [{ id: 'e1', title: 'event' }])
    await moveObjectLocalFirst({ kind: 'event', id: 'e1', targetWorkspaceId: 'ws-1' })
    expect(mocks.saveLocalRow).toHaveBeenLastCalledWith(
      'event',
      expect.objectContaining({ title: 'event' }),
    )

    setCache('vault:secrets', [{ id: 'v1', title: 'vault' }])
    await moveObjectLocalFirst({ kind: 'vault', id: 'v1', targetWorkspaceId: 'ws-1' })
    expect(mocks.saveLocalRow).toHaveBeenLastCalledWith(
      'vault',
      expect.objectContaining({ title: 'vault' }),
    )

    setCache('vault_totp_u1', [{ id: 't1', title: 'totp' }])
    await moveObjectLocalFirst({ kind: 'totp', id: 't1', targetWorkspaceId: 'ws-1' })
    expect(mocks.saveLocalRow).toHaveBeenLastCalledWith(
      'totp',
      expect.objectContaining({ title: 'totp' }),
    )

    mocks.caches.clear()
    setCache('vault_credentials_u1', [{ id: 'v2', title: 'vault-scoped' }])
    await moveObjectLocalFirst({ kind: 'vault', id: 'v2', targetWorkspaceId: 'ws-1' })
    expect(mocks.saveLocalRow).toHaveBeenLastCalledWith(
      'vault',
      expect.objectContaining({ title: 'vault-scoped' }),
    )

    setCache('vault_totp_u1', [{ id: 't2', title: 'totp-scoped' }])
    await moveObjectLocalFirst({ kind: 'totp', id: 't2', targetWorkspaceId: 'ws-1' })
    expect(mocks.saveLocalRow).toHaveBeenLastCalledWith(
      'totp',
      expect.objectContaining({ title: 'totp-scoped' }),
    )

    mocks.listLocalRowsSync.mockReturnValue([{ id: 'i9', title: 'local-list' }])
    await moveObjectLocalFirst({ kind: 'idea', id: 'i9', targetWorkspaceId: 'ws-1' })
    expect(mocks.saveLocalRow).toHaveBeenLastCalledWith(
      'idea',
      expect.objectContaining({ title: 'local-list' }),
    )
  })

  it('tolerates local and cache read failures when resolving the base row', async () => {
    mocks.getLocalRow.mockRejectedValue(new Error('idb failed'))
    await expect(
      moveObjectLocalFirst({
        kind: 'idea',
        id: 'i1',
        targetWorkspaceId: 'ws-1',
        row: { id: 'i1', title: 'from input' },
      }),
    ).resolves.toMatchObject({ id: 'i1', title: 'from input' })
  })

  it('returns early when moving to the same workspace and the local row exists', async () => {
    const base = { id: 'i1', workspaceId: 'ws-old', title: 'same' }
    mocks.getLocalRow.mockResolvedValue(base)
    await expect(
      moveObjectLocalFirst({
        kind: 'idea',
        id: 'i1',
        targetWorkspaceId: ' ws-old ',
        sourceWorkspaceId: 'ws-old',
      }),
    ).resolves.toBe(base)
    expect(mocks.saveLocalRow).not.toHaveBeenCalled()
    expect(mocks.enqueuePendingMove).not.toHaveBeenCalled()
  })

  it('derives the source workspace from row fields or input and proceeds if no local row exists', async () => {
    mocks.getLocalRow.mockResolvedValue(null)
    const result = await moveObjectLocalFirst({
      kind: 'idea',
      id: 'i1',
      targetWorkspaceId: 'ws-new',
      sourceWorkspaceId: 'ws-input',
      row: { id: 'i1', workspaceId: '  ws-row  ' },
    })
    expect(result.pendingMoveSource).toBe('ws-row')
    expect(mocks.enqueuePendingMove).toHaveBeenCalledWith('idea', 'i1', {
      sourceWorkspaceId: 'ws-row',
      targetWorkspaceId: 'ws-new',
    })

    mocks.enqueuePendingMove.mockClear()
    await moveObjectLocalFirst({
      kind: 'idea',
      id: 'i2',
      targetWorkspaceId: 'ws-new',
      sourceWorkspaceId: ' ws-input ',
      row: { id: 'i2', workspaceId: 99 },
    })
    expect(mocks.enqueuePendingMove).toHaveBeenCalledWith('idea', 'i2', {
      sourceWorkspaceId: 'ws-input',
      targetWorkspaceId: 'ws-new',
    })
  })

  it('applies prepared row patches and sets pending move fields for queued moves', async () => {
    mocks.getLocalRow.mockResolvedValue({
      id: 'i1',
      title: 'before',
      workspaceId: 'ws-old',
      updatedAt: 'old',
    })
    const prepareRow = vi.fn(async (base: Record<string, unknown>, context: unknown) => ({
      title: `${String(base.title)}-prepared`,
      context,
    }))
    const moved = await moveObjectLocalFirst({
      kind: 'idea',
      id: 'i1',
      targetWorkspaceId: 'ws-new',
      prepareRow,
    })
    expect(prepareRow).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'i1', title: 'before' }),
      { sourceWorkspaceId: 'ws-old', targetWorkspaceId: 'ws-new' },
    )
    expect(moved).toMatchObject({
      id: 'i1',
      title: 'before-prepared',
      workspaceId: 'ws-new',
      isWorkspace: true,
      pendingMove: true,
      pendingMoveSource: 'ws-old',
      pendingMoveTarget: 'ws-new',
      localOnly: true,
      context: { sourceWorkspaceId: 'ws-old', targetWorkspaceId: 'ws-new' },
    })
    expect(mocks.saveLocalRow).toHaveBeenCalledWith('idea', moved)
    expect(mocks.enqueuePendingMove).toHaveBeenCalledWith('idea', 'i1', {
      sourceWorkspaceId: 'ws-old',
      targetWorkspaceId: 'ws-new',
    })
    expect(mocks.enqueuePending).not.toHaveBeenCalled()
    expect(mocks.caches.get('ideas')).toEqual([
      expect.not.objectContaining({ localOnly: true }),
    ])
    expect(mocks.caches.get('ideas')?.[0]).not.toHaveProperty('pendingMove')
  })

  it('queues unsynced local creates as upserts and swallows cache write failures', async () => {
    mocks.getLocalRow.mockResolvedValue({
      id: 'i1',
      pendingAction: 'create',
      workspaceId: 'ws-old',
    })
    mocks.failWriteNames.add('ideas')
    const moved = await moveObjectLocalFirst({
      kind: 'idea',
      id: 'i1',
      targetWorkspaceId: 'ws-new',
    })
    expect(moved).toMatchObject({
      id: 'i1',
      workspaceId: 'ws-new',
      pendingAction: 'create',
      localOnly: true,
    })
    expect(moved.pendingMove).toBeUndefined()
    expect(mocks.saveLocalRow).toHaveBeenCalledWith('idea', moved)
    expect(mocks.enqueuePending).toHaveBeenCalledWith('idea', 'i1', 'upsert')
    expect(mocks.enqueuePendingMove).not.toHaveBeenCalled()

    mocks.getLocalRow.mockResolvedValue({
      id: 'v1',
      pendingKind: 'create',
      workspaceId: 'ws-old',
    })
    mocks.failWriteNames.clear()
    mocks.putVaultCacheRow.mockRejectedValueOnce(new Error('cache fail'))
    const vault = await moveObjectLocalFirst({
      kind: 'vault',
      id: 'v1',
      targetWorkspaceId: null,
    })
    expect(vault.workspaceId).toBeNull()
    expect(mocks.enqueuePending).toHaveBeenCalledWith('vault', 'v1', 'upsert')
  })


  it('still completes queued moves when cache writes fail and prefix scans miss', async () => {
    mocks.getLocalRow.mockResolvedValue({
      id: 'i1',
      workspaceId: 'ws-old',
    })
    mocks.failWriteNames.add('ideas')
    const moved = await moveObjectLocalFirst({
      kind: 'idea',
      id: 'i1',
      targetWorkspaceId: 'ws-new',
    })
    expect(moved).toMatchObject({ id: 'i1', pendingMove: true })

    mocks.failWriteNames.clear()
    mocks.getLocalRow.mockResolvedValue(null)
    setCache('vault_credentials_u1', [{ id: 'other' }])
    mocks.listLocalRowsSync.mockReturnValue([{ id: 'v1', title: 'local fallback' }])
    const fallback = await moveObjectLocalFirst({
      kind: 'vault',
      id: 'v1',
      targetWorkspaceId: 'ws-new',
    })
    expect(fallback).toMatchObject({ id: 'v1', title: 'local fallback' })
  })

  it('cancels pending upserts for vault and totp rows when preparing a move', async () => {
    mocks.getLocalRow.mockResolvedValue({
      id: 'v1',
      pendingKind: 'update',
      pendingType: 'login',
      pendingAccount: 'alice',
      pendingPatch: { title: 'x' },
      pendingBaseUpdatedAt: 'old',
      shareChanged: true,
      pendingSend: true,
      pendingMetadata: '{"a":1}',
      workspaceId: 'ws-old',
    })
    const moved = await moveObjectLocalFirst({
      kind: 'vault',
      id: 'v1',
      targetWorkspaceId: 'ws-new',
      prepareRow: async () => ({ title: 'prepared' }),
    })
    expect(mocks.cancelPendingUpsert).toHaveBeenCalledWith('vault', 'v1')
    expect(moved).toMatchObject({
      id: 'v1',
      title: 'prepared',
      workspaceId: 'ws-new',
      workspaceIds: ['ws-new'],
      pendingMove: true,
      pendingMoveSource: 'ws-old',
      pendingMoveTarget: 'ws-new',
    })
    expect(moved.pendingKind).toBeUndefined()
    expect(moved.pendingType).toBeUndefined()
    expect(moved.pendingAccount).toBeUndefined()
    expect(moved.pendingPatch).toBeUndefined()
    expect(moved.pendingBaseUpdatedAt).toBeUndefined()
    expect(moved.shareChanged).toBeUndefined()
    expect(moved.pendingSend).toBe(true)
    expect(moved.pendingMetadata).toBeDefined()

    mocks.cancelPendingUpsert.mockClear()
    mocks.getLocalRow.mockResolvedValue({
      id: 't1',
      pendingKind: 'update',
      workspaceId: 'ws-old',
    })
    const totp = await moveObjectLocalFirst({
      kind: 'totp',
      id: 't1',
      targetWorkspaceId: 'ws-new',
      prepareRow: async () => ({ title: 'prepared' }),
    })
    expect(mocks.cancelPendingUpsert).toHaveBeenCalledWith('totp', 't1')
    expect(totp.pendingKind).toBeUndefined()
  })

  it('keeps vault pending fields when no prepareRow patch is provided', async () => {
    mocks.getLocalRow.mockResolvedValue({
      id: 'v1',
      pendingKind: 'update',
      pendingType: 'login',
      workspaceId: 'ws-old',
    })
    const moved = await moveObjectLocalFirst({
      kind: 'vault',
      id: 'v1',
      targetWorkspaceId: 'ws-new',
    })
    expect(mocks.cancelPendingUpsert).not.toHaveBeenCalled()
    expect(moved.pendingKind).toBe('update')
    expect(moved.pendingType).toBe('login')
    expect(moved.pendingMove).toBe(true)
  })
})

describe('finalizeWorkspaceMoveLocally', () => {
  it('keeps local rows with other pending changes and clears move markers', async () => {
    mocks.getLocalRow.mockResolvedValue({
      id: 'i1',
      title: 'local',
      workspaceId: 'ws-old',
      tags: ['project:ws-old', 'keep'],
      pendingAction: 'update',
      pendingMove: true,
      pendingMoveSource: 'ws-old',
      pendingMoveTarget: 'ws-new',
    })
    const serverRow = {
      id: 'i1',
      title: 'server',
      workspaceId: 'ws-new',
      updatedAt: '2026-04-05T00:00:00.000Z',
    }
    await finalizeWorkspaceMoveLocally('idea', 'i1', serverRow, 'ws-old')
    const saved = mocks.saveLocalRow.mock.calls[0][1] as Record<string, unknown>
    expect(mocks.removeLocalRow).not.toHaveBeenCalled()
    expect(saved).toMatchObject({
      id: 'i1',
      title: 'local',
      workspaceId: 'ws-new',
      pendingAction: 'update',
      updatedAt: '2026-04-05T00:00:00.000Z',
    })
    expect(saved.pendingMove).toBeUndefined()
    expect(saved.pendingMoveSource).toBeUndefined()
    expect(saved.pendingMoveTarget).toBeUndefined()
    expect(saved.tags).toEqual(['keep', 'project:ws-new'])
    expect(mocks.caches.get('ideas')).toEqual([
      { ...serverRow, id: 'i1', title: 'server', workspaceId: 'ws-new' },
    ])
  })

  it('removes local rows without other pending changes and tolerates lookup failures', async () => {
    mocks.getLocalRow.mockResolvedValue({
      id: 'i1',
      pendingMove: true,
      pendingMoveSource: 'ws-old',
      pendingMoveTarget: 'ws-new',
    })
    await finalizeWorkspaceMoveLocally(
      'idea',
      'i1',
      { id: 'i1', workspaceId: 'ws-new' },
      'ws-old',
    )
    expect(mocks.removeLocalRow).toHaveBeenCalledWith('idea', 'i1')
    expect(mocks.saveLocalRow).not.toHaveBeenCalled()
    const cacheRow = mocks.caches.get('ideas')?.[0] as Record<string, unknown>
    expect(cacheRow).toEqual({ id: 'i1', workspaceId: 'ws-new' })

    mocks.removeLocalRow.mockClear()
    mocks.getLocalRow.mockRejectedValue(new Error('idb failed'))
    await finalizeWorkspaceMoveLocally('goal', 'g1', { id: 'g1', workspaceId: null }, null)
    expect(mocks.removeLocalRow).toHaveBeenCalledWith('goal', 'g1')
    expect(mocks.caches.get('goals')).toEqual([{ id: 'g1', workspaceId: null }])

    mocks.removeLocalRow.mockRejectedValueOnce(new Error('remove failed'))
    await expect(
      finalizeWorkspaceMoveLocally('event', 'e1', { id: 'e1' }, 'ws-old'),
    ).resolves.toBeUndefined()
  })

  it('swallows cache write failures after finalizing a move', async () => {
    mocks.getLocalRow.mockResolvedValue(null)
    mocks.failWriteNames.add('ideas')
    await expect(
      finalizeWorkspaceMoveLocally(
        'idea',
        'i1',
        { id: 'i1', workspaceId: 'ws-new' },
        null,
      ),
    ).resolves.toBeUndefined()
    expect(mocks.removeLocalRow).toHaveBeenCalledWith('idea', 'i1')
  })
})
