import { beforeEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({
  stores: new Map<string, Map<string, Record<string, unknown>>>(),
}))

vi.mock('./store', () => ({
  createLocalStore: (name: string) => {
    if (!state.stores.has(name)) state.stores.set(name, new Map())
    const rows = state.stores.get(name)!
    return {
      list: async () => [...rows.values()],
      save: async (row: Record<string, unknown>) => {
        rows.set(String(row.id), row)
      },
      remove: async (id: string) => {
        rows.delete(id)
      },
    }
  },
}))

import {
  buildLocalAgentCheckpoint,
  buildLocalAgentMessage,
  buildLocalAgentSession,
  buildPendingAgentDelete,
  buildPendingAgentUpdate,
  deleteLocalAgentCheckpoint,
  deleteLocalAgentMessage,
  deleteLocalAgentSession,
  getLocalAgentSession,
  listLocalAgentCheckpoints,
  listLocalAgentMessages,
  listLocalAgentSessions,
  listPendingAgentCheckpoints,
  listPendingAgentMessages,
  restoreLocalAgentSession,
  saveLocalAgentCheckpoint,
  saveLocalAgentMessage,
  saveLocalAgentSession,
} from './agent-store'
import type { AgentSession } from '../../server/agents'

beforeEach(() => {
  state.stores.clear()
})

function sessionBase(overrides: Partial<AgentSession> = {}): AgentSession {
  return {
    id: 's1',
    title: 'Session',
    harness: 'kylrix',
    status: 'active',
    isPinned: false,
    isPublic: false,
    workspaceId: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  }
}

describe('local agent session store', () => {
  it('lists sorted sessions and supports get/save/delete/restore', async () => {
    const older = { ...sessionBase({ id: 'older', updatedAt: '2026-01-01T00:00:00.000Z' }) }
    const newer = { ...sessionBase({ id: 'newer', updatedAt: '2026-02-01T00:00:00.000Z' }) }
    const nullDates = { ...sessionBase({ id: 'nulls', updatedAt: null, createdAt: null }) }
    await saveLocalAgentSession(newer)
    await saveLocalAgentSession(nullDates)
    await saveLocalAgentSession(older)
    expect((await listLocalAgentSessions()).map((row) => row.id)).toEqual(['newer', 'older', 'nulls'])
    expect(await getLocalAgentSession('missing')).toBeNull()
    expect((await getLocalAgentSession('older'))?.id).toBe('older')

    await saveLocalAgentSession({ ...older, pendingDelete: true })
    await restoreLocalAgentSession('older')
    expect((await getLocalAgentSession('older'))?.pendingDelete).toBeUndefined()
    await restoreLocalAgentSession('newer')
    await restoreLocalAgentSession('missing')

    await deleteLocalAgentSession('older')
    expect(await getLocalAgentSession('older')).toBeNull()
  })

  it('builds sessions and pending updates/deletes', () => {
    const local = buildLocalAgentSession({ title: `  ${'T'.repeat(200)}  `, workspaceId: 'ws-1' })
    expect(local).toMatchObject({
      title: 'T'.repeat(120),
      harness: 'kylrix',
      status: 'active',
      isPinned: false,
      isPublic: false,
      workspaceId: 'ws-1',
      localOnly: true,
      pendingAction: 'create',
      createdAt: expect.any(String),
      updatedAt: expect.any(String),
    })
    expect(buildLocalAgentSession({ title: '   ' }).title).toBe('New session')
    expect(buildLocalAgentSession({}).workspaceId).toBeNull()

    const existing = sessionBase()
    const updated = buildPendingAgentUpdate(existing, { title: 'Changed', isPinned: true, isPublic: true })
    expect(updated).toMatchObject({
      title: 'Changed',
      isPinned: true,
      isPublic: true,
      localOnly: true,
      pendingAction: 'update',
      pendingBaseUpdatedAt: existing.updatedAt,
      pendingPatch: { title: 'Changed', isPinned: true, isPublic: true },
      shareChanged: true,
    })
    expect(updated.updatedAt).toEqual(expect.any(String))

    const createUpdate = buildPendingAgentUpdate(
      { ...existing, localOnly: true, pendingAction: 'create' } as never,
      { title: 'Still creating' },
    )
    expect(createUpdate.pendingAction).toBe('create')
    expect(createUpdate.pendingBaseUpdatedAt).toBeNull()

    const existingShare = buildPendingAgentUpdate(
      { ...existing, shareChanged: true } as never,
      { isPinned: true },
    )
    expect(existingShare.shareChanged).toBe(true)

    const deleted = buildPendingAgentDelete(existing)
    expect(deleted).toMatchObject({
      pendingDelete: true,
      pendingBaseUpdatedAt: existing.updatedAt,
      localOnly: true,
      updatedAt: expect.any(String),
    })
  })
})

describe('local agent message store', () => {
  it('stores, filters, and sorts messages', async () => {
    const pending = {
      ...buildLocalAgentMessage('s1', 'hello'),
      createdAt: '2026-01-01T00:00:00.000Z',
    }
    const sent = {
      ...buildLocalAgentMessage('s1', 'world'),
      pendingSend: false,
      createdAt: '2026-01-02T00:00:00.000Z',
    }
    const other = {
      ...buildLocalAgentMessage('s2', 'other'),
      createdAt: '2026-01-03T00:00:00.000Z',
    }
    await saveLocalAgentMessage(pending)
    await saveLocalAgentMessage(sent)
    await saveLocalAgentMessage(other)

    expect((await listPendingAgentMessages()).map((row) => row.id)).toEqual([pending.id, other.id])
    const sessionOne = await listLocalAgentMessages('s1')
    expect(sessionOne.map((row) => row.content)).toEqual(['hello', 'world'])
    const sessionTwo = { ...other, createdAt: null }
    await saveLocalAgentMessage(sessionTwo)
    expect((await listLocalAgentMessages('s2')).map((row) => row.id)).toEqual([sessionTwo.id])

    const dated = { ...buildLocalAgentMessage('s3', 'dated'), createdAt: '2026-01-02T00:00:00.000Z' }
    const undated = { ...buildLocalAgentMessage('s3', 'undated'), createdAt: null }
    await saveLocalAgentMessage(dated)
    await saveLocalAgentMessage(undated)
    expect((await listLocalAgentMessages('s3')).map((row) => row.id)).toEqual([
      undated.id,
      dated.id,
    ])

    const undatedFirst = { ...buildLocalAgentMessage('s4', 'undated'), createdAt: null }
    const datedSecond = {
      ...buildLocalAgentMessage('s4', 'dated'),
      createdAt: '2026-01-02T00:00:00.000Z',
    }
    await saveLocalAgentMessage(undatedFirst)
    await saveLocalAgentMessage(datedSecond)
    expect((await listLocalAgentMessages('s4')).map((row) => row.id)).toEqual([
      undatedFirst.id,
      datedSecond.id,
    ])

    await deleteLocalAgentMessage(sent.id)
    expect((await listLocalAgentMessages('s1')).map((row) => row.id)).toEqual([pending.id])
  })

  it('builds local agent messages', () => {
    const message = buildLocalAgentMessage('session-1', 'hi there')
    expect(message).toMatchObject({
      sessionId: 'session-1',
      role: 'user',
      content: 'hi there',
      source: 'kylrix-web-offline',
      author: null,
      localOnly: true,
      pendingSend: true,
    })
    expect(message.id).toEqual(expect.any(String))
    expect(message.createdAt).toEqual(expect.any(String))
  })
})

describe('local agent checkpoint store', () => {
  it('stores, filters, and sorts checkpoints', async () => {
    const first = {
      ...buildLocalAgentCheckpoint('s1', { summary: 'First', kind: 'progress' }),
      createdAt: '2026-01-01T00:00:00.000Z',
    }
    const second = {
      ...buildLocalAgentCheckpoint('s1', { summary: 'Second', kind: 'progress' }),
      createdAt: '2026-01-02T00:00:00.000Z',
    }
    const other = buildLocalAgentCheckpoint('s2', { summary: 'Other', kind: 'done' })
    await saveLocalAgentCheckpoint(second)
    await saveLocalAgentCheckpoint(first)
    await saveLocalAgentCheckpoint(other)

    expect((await listPendingAgentCheckpoints()).map((row) => row.id)).toHaveLength(3)
    const sessionOne = await listLocalAgentCheckpoints('s1')
    expect(sessionOne.map((row) => row.summary)).toEqual(['First', 'Second'])

    const earliest = {
      ...buildLocalAgentCheckpoint('s3', { summary: 'Earliest', kind: 'progress' }),
      createdAt: '2026-01-01T00:00:00.000Z',
    }
    const latest = {
      ...buildLocalAgentCheckpoint('s3', { summary: 'Latest', kind: 'progress' }),
      createdAt: '2026-01-02T00:00:00.000Z',
    }
    await saveLocalAgentCheckpoint(earliest)
    await saveLocalAgentCheckpoint(latest)
    expect((await listLocalAgentCheckpoints('s3')).map((row) => row.summary)).toEqual([
      'Earliest',
      'Latest',
    ])
    await deleteLocalAgentCheckpoint(first.id)
    expect((await listLocalAgentCheckpoints('s1')).map((row) => row.id)).toEqual([second.id])
  })

  it('builds checkpoints with trimmed and bounded fields', () => {
    const checkpoint = buildLocalAgentCheckpoint('s1', {
      summary: `  ${'S'.repeat(9000)}  `,
      next: `  ${'N'.repeat(2500)}  `,
      kind: 'handoff',
    })
    expect(checkpoint.summary).toHaveLength(8000)
    expect(checkpoint.next).toHaveLength(2000)
    expect(checkpoint).toMatchObject({
      sessionId: 's1',
      kind: 'handoff',
      localOnly: true,
      createdAt: expect.any(String),
    })
    expect(checkpoint.id).toEqual(expect.any(String))

    const minimal = buildLocalAgentCheckpoint('s1', { summary: '  note  ', kind: 'progress' })
    expect(minimal.summary).toBe('note')
    expect(minimal.next).toBeUndefined()
  })
})
