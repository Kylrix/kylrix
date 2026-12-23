// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({
  rows: new Map<string, Record<string, unknown>>(),
}))

vi.mock('../offline/store', () => ({
  createLocalStore: (_name: string, keyOf?: (row: Record<string, unknown>) => string) => ({
    list: async () => [...state.rows.values()],
    save: async (row: Record<string, unknown>) => {
      const key = keyOf ? keyOf(row) : String(row.id)
      state.rows.set(key, row)
    },
    remove: async (id: string) => {
      state.rows.delete(id)
    },
  }),
}))

import {
  ackPending,
  cancelPending,
  cancelPendingMove,
  cancelPendingUpsert,
  clearPendingForId,
  enqueuePending,
  enqueuePendingMove,
  getPending,
  getPendingMove,
  listPending,
  makeRevision,
  pendingKey,
  pendingMoveKey,
  updatePending,
} from './queue'

beforeEach(() => {
  state.rows.clear()
})

describe('queue keys and revisions', () => {
  it('builds stable keys and strictly increasing revisions', () => {
    expect(pendingKey('idea', 'id1')).toBe('idea:id1')
    expect(pendingMoveKey('goal', 'id2')).toBe('move:goal:id2')
    const first = makeRevision()
    const second = makeRevision()
    expect(second).toBeGreaterThan(first)
  })
})

describe('pending upserts and deletes', () => {
  it('enqueues, preserves ordering, updates attempts and emits events', async () => {
    const events: Array<{ entry: Record<string, unknown>; typing: boolean }> = []
    const onQueued = (event: Event) => {
      events.push((event as CustomEvent).detail)
    }
    window.addEventListener('kylrix-local-queued', onQueued)

    const first = await enqueuePending('idea', 'a', 'upsert', { typing: true })
    expect(first).toMatchObject({ key: 'idea:a', action: 'upsert', attempts: 0 })
    expect(events[0]?.typing).toBe(true)

    const second = await enqueuePending('goal', 'b', 'upsert')
    expect(first.queuedAt).toBeLessThanOrEqual(second.queuedAt)
    expect((await listPending()).map((entry) => entry.id)).toEqual(['a', 'b'])
    expect(await getPending('idea', 'a')).toEqual(first)
    expect(await getPending('idea', 'missing')).toBeNull()

    const existing = await getPending('idea', 'a')
    await updatePending(existing!, { attempts: 2 })
    const requeued = await enqueuePending('idea', 'a', 'upsert')
    expect(requeued.attempts).toBe(2)
    expect(requeued.queuedAt).toBe(first.queuedAt)

    const changedAction = await enqueuePending('idea', 'a', 'delete')
    expect(changedAction.attempts).toBe(0)
    expect(events.some((event) => event.entry.action === 'delete')).toBe(true)
    window.removeEventListener('kylrix-local-queued', onQueued)
  })

  it('preserves restore state and expected timestamps', async () => {
    await enqueuePendingMove('idea', 'restore-1', {
      sourceWorkspaceId: 'src',
      targetWorkspaceId: 'dst',
    })
    expect(await getPendingMove('idea', 'restore-1')).toMatchObject({
      sourceWorkspaceId: 'src',
      targetWorkspaceId: 'dst',
    })

    const firstRestore = await enqueuePending('idea', 'restore-1', 'restore', {
      expectedUpdatedAt: '2026-01-01T00:00:00.000Z',
    })
    expect(firstRestore.expectedUpdatedAt).toBe('2026-01-01T00:00:00.000Z')
    expect(await getPendingMove('idea', 'restore-1')).toBeNull()

    const upsertAfterRestore = await enqueuePending('idea', 'restore-1', 'upsert')
    expect(upsertAfterRestore.action).toBe('restore')
    expect(upsertAfterRestore.expectedUpdatedAt).toBe('2026-01-01T00:00:00.000Z')
    expect(upsertAfterRestore.attempts).toBe(firstRestore.attempts)

    const fallbackRestore = await enqueuePending('idea', 'restore-2', 'restore')
    expect(fallbackRestore.expectedUpdatedAt).toBeNull()
    const keptRestore = await enqueuePending('idea', 'restore-2', 'restore')
    expect(keptRestore.expectedUpdatedAt).toBeNull()
  })

  it('queues entries without touching window when unavailable', async () => {
    vi.stubGlobal('window', undefined)
    try {
      const entry = await enqueuePending('idea', 'no-window', 'upsert')
      const move = await enqueuePendingMove('idea', 'no-window')
      expect(entry.id).toBe('no-window')
      expect(move.action).toBe('move')
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('handles move queue mutations and acknowledgements', async () => {
    const move = await enqueuePendingMove('event', 'e1')
    expect(move).toMatchObject({ key: 'move:event:e1', action: 'move', attempts: 0 })
    const again = await enqueuePendingMove('event', 'e1', { targetWorkspaceId: 'target' })
    expect(again.targetWorkspaceId).toBe('target')

    const upsert = await enqueuePending('event', 'e1', 'upsert')
    expect(await ackPending('event:e1', upsert.revision - 1)).toBe(false)
    expect(await ackPending('event:missing', upsert.revision)).toBe(false)
    expect(await ackPending('event:e1', upsert.revision)).toBe(true)
    expect(await getPending('event', 'e1')).toBeNull()
  })

  it('ignores stale updates and cancels queued entries', async () => {
    const entry = await enqueuePending('goal', 'g1', 'upsert')
    await updatePending({ ...entry, revision: entry.revision - 1 }, { attempts: 99 })
    expect(await getPending('goal', 'g1')).toEqual(entry)
    await updatePending({ ...entry, key: 'missing' }, { attempts: 99 })
    await updatePending(entry, { attempts: 1, nextAttemptAt: 500 })
    expect(await getPending('goal', 'g1')).toMatchObject({ attempts: 1, nextAttemptAt: 500 })

    await enqueuePendingMove('goal', 'g1')
    await cancelPendingMove('goal', 'g1')
    expect(await getPendingMove('goal', 'g1')).toBeNull()
    await cancelPendingUpsert('goal', 'g1')
    expect(await getPending('goal', 'g1')).toBeNull()

    await enqueuePending('goal', 'g2', 'upsert')
    await enqueuePendingMove('goal', 'g2')
    await cancelPending('goal', 'g2')
    expect(await getPending('goal', 'g2')).toBeNull()
    expect(await getPendingMove('goal', 'g2')).toBeNull()

    await enqueuePending('goal', 'g3', 'upsert')
    await clearPendingForId('goal', 'g3')
    expect(await getPending('goal', 'g3')).toBeNull()
  })
})
