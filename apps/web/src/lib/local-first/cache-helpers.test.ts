import { beforeEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({
  cache: new Map<string, unknown[]>(),
  user: null as { id: string } | null,
  readError: false,
}))

vi.mock('../offline/store', () => ({
  readCache: async (key: string) => {
    if (state.readError) throw new Error('cache failed')
    return (state.cache.get(key) ?? []) as never
  },
  writeCache: async (key: string, rows: unknown[]) => {
    state.cache.set(key, rows)
  },
}))

vi.mock('./shell-store', () => ({
  getShellUser: () => state.user,
}))

import {
  discordStatusCacheKey,
  telegramPreferencesCacheKey,
  telegramStatusCacheKey,
  workspaceDefaultInviteCacheKey,
  workspaceScopedInvitesCacheKey,
} from './connection-cache'
import {
  applyRemoteTrashChange,
  isTrashableKind,
  readTrashCache,
  removeTrashCacheItem,
  TRASHABLE_KINDS,
  trashItemFromLocalRow,
  upsertTrashCacheItem,
  writeTrashCache,
} from './trash-cache'

beforeEach(() => {
  state.cache.clear()
  state.user = null
  state.readError = false
})

describe('connection cache keys', () => {
  it('scopes keys by the signed-in shell user', () => {
    state.user = { id: 'user-1' }
    expect(telegramStatusCacheKey()).toBe('telegram:status:user-1')
    expect(telegramPreferencesCacheKey()).toBe('telegram:preferences:user-1')
    expect(discordStatusCacheKey()).toBe('discord:status:user-1')
    expect(workspaceDefaultInviteCacheKey('ws-1')).toBe('workspace:invite-default:user-1:ws-1')
    expect(workspaceScopedInvitesCacheKey('ws-1')).toBe('workspace:invites:user-1:ws-1')
    state.user = null
    expect(telegramStatusCacheKey()).toBe('telegram:status:guest')
  })
})

describe('trash cache normalization', () => {
  it('recognizes trashable kinds and builds fallback titles', () => {
    expect(TRASHABLE_KINDS).toHaveLength(8)
    expect(isTrashableKind('idea')).toBe(true)
    expect(isTrashableKind('unknown')).toBe(false)

    expect(trashItemFromLocalRow('bad', { id: 'x' })).toBeNull()
    expect(trashItemFromLocalRow('idea', {})).toBeNull()
    expect(trashItemFromLocalRow('idea', { id: 'i1', title: '  Title  ' })).toEqual({
      kind: 'idea',
      id: 'i1',
      title: 'Title',
      deletedAt: expect.any(String),
    })
    expect(trashItemFromLocalRow('idea', { id: 'i2', deletedAt: '2026-01-01' })).toMatchObject({
      title: 'Untitled idea',
      deletedAt: '2026-01-01',
    })
    expect(trashItemFromLocalRow('goal', { id: 'g', updatedAt: '2026-01-02' })).toMatchObject({
      title: 'Untitled goal',
      deletedAt: '2026-01-02',
    })
    expect(trashItemFromLocalRow('event', { id: 'e', createdAt: '2026-01-03' })!.title).toBe(
      'Untitled event',
    )
    expect(trashItemFromLocalRow('form', { id: 'f' })!.title).toBe('Untitled form')
    expect(trashItemFromLocalRow('flow', { id: 'fl', name: 'Flow Name' })).toMatchObject({
      title: 'Flow Name',
      payload: { id: 'fl', name: 'Flow Name' },
    })
    expect(trashItemFromLocalRow('vault', { id: 'v', type: 'login' })!.title).toBe(
      'Encrypted login',
    )
    expect(trashItemFromLocalRow('vault', { id: 'v2', title: '  Bank  ' })!.title).toBe('Bank')
    expect(trashItemFromLocalRow('vault', { id: 'v3' })!.title).toBe('Encrypted item')
    expect(trashItemFromLocalRow('totp', { id: 't', account: 'Acme' })).toMatchObject({
      title: 'Acme',
      payload: { id: 't', account: 'Acme' },
    })
    expect(trashItemFromLocalRow('agent', { id: 'a' })!.title).toBe('Untitled session')
    expect(trashItemFromLocalRow('flow', { id: 'flow-empty' })!.title).toBe('Untitled flow')
    expect(trashItemFromLocalRow('totp', { id: 'totp-empty' })!.title).toBe('Untitled authenticator')
  })

  it('breaks deletedAt ties by title', async () => {
    await writeTrashCache([
      { kind: 'idea', id: 'z', title: 'Zulu', deletedAt: '2026-01-01T00:00:00.000Z' },
      { kind: 'idea', id: 'a', title: 'Alpha', deletedAt: '2026-01-01T00:00:00.000Z' },
    ])
    expect((await readTrashCache()).map((row) => row.id)).toEqual(['a', 'z'])
  })

  it('reads, writes, deduplicates and removes cache rows', async () => {
    expect(await readTrashCache()).toEqual([])
    await writeTrashCache([
      { kind: 'idea', id: 'i1', title: 'Older', deletedAt: '2026-01-01' },
      { kind: 'idea', id: 'i1', title: 'Newer', deletedAt: '2026-01-01' },
      { kind: 'goal', id: 'g1', title: '', deletedAt: '' },
      { kind: 'bad' as never, id: 'x', title: 'Bad', deletedAt: '2026-01-01' },
      null as never,
    ])
    const rows = await readTrashCache()
    expect(rows).toHaveLength(2)
    expect(rows[0]).toMatchObject({ kind: 'goal', title: 'Untitled goal' })
    expect(rows[1]).toMatchObject({ kind: 'idea', title: 'Newer' })

    await upsertTrashCacheItem({ kind: 'idea', id: 'new', title: 'New', deletedAt: '2026-02-01' })
    expect((await readTrashCache()).some((row) => row.id === 'new')).toBe(true)
    await upsertTrashCacheItem({ kind: 'bad' as never, id: 'x', title: 'x', deletedAt: 'now' })
    await upsertTrashCacheItem({ kind: 'idea', id: '', title: 'x', deletedAt: 'now' })

    await removeTrashCacheItem('idea', 'missing')
    await removeTrashCacheItem('idea', 'new')
    expect((await readTrashCache()).some((row) => row.id === 'new')).toBe(false)

    state.readError = true
    expect(await readTrashCache()).toEqual([])
  })
})

describe('remote trash changes', () => {
  it('ignores invalid and unrelated changes', async () => {
    expect(await applyRemoteTrashChange({ kind: 'bad', action: 'delete', id: 'x', payload: {} })).toBe(false)
    expect(await applyRemoteTrashChange({ kind: 'idea', action: 'delete', id: null, payload: {} })).toBe(false)
    expect(await applyRemoteTrashChange({ kind: 'idea', action: 'delete', id: 'i1', payload: { isTrashed: false } })).toBe(false)
    expect(await applyRemoteTrashChange({ kind: 'idea', action: 'update', id: 'i1', payload: { title: 'x' } })).toBe(false)
  })

  it('removes purged and restored items', async () => {
    await upsertTrashCacheItem({ kind: 'idea', id: 'purged', title: 'P', deletedAt: 'now' })
    expect(await applyRemoteTrashChange({ kind: 'idea', action: 'update', id: 'purged', payload: { purged: true } })).toBe(true)
    expect((await readTrashCache()).some((row) => row.id === 'purged')).toBe(false)

    await upsertTrashCacheItem({ kind: 'idea', id: 'restored', title: 'R', deletedAt: 'now' })
    expect(await applyRemoteTrashChange({ kind: 'idea', action: 'update', id: 'restored', payload: { restored: true } })).toBe(true)
    expect((await readTrashCache()).some((row) => row.id === 'restored')).toBe(false)

    await upsertTrashCacheItem({ kind: 'idea', id: 'cleared', title: 'C', deletedAt: 'now' })
    expect(await applyRemoteTrashChange({ kind: 'idea', action: 'update', id: 'cleared', payload: { isDeleted: false } })).toBe(true)
    expect((await readTrashCache()).some((row) => row.id === 'cleared')).toBe(false)
  })

  it('upserts trashed items and stores payload only for payload kinds', async () => {
    expect(
      await applyRemoteTrashChange({
        kind: 'idea',
        action: 'delete',
        id: 'idea-1',
        payload: { title: 'Idea', updatedAt: '2026-03-01T00:00:00.000Z' },
      }),
    ).toBe(true)
    await writeTrashCache([])
    expect(
      await applyRemoteTrashChange({
        kind: 'idea',
        action: 'update',
        id: 'idea-2',
        payload: { isTrashed: true, title: 'Idea 2', updatedAt: '2026-03-02T00:00:00.000Z' },
      }),
    ).toBe(true)
    let rows = await readTrashCache()
    expect(rows.find((row) => row.id === 'idea-2')).toMatchObject({
      title: 'Idea 2',
      deletedAt: '2026-03-02T00:00:00.000Z',
    })
    expect(rows.find((row) => row.id === 'idea-2')?.payload).toBeUndefined()

    expect(
      await applyRemoteTrashChange({
        kind: 'vault',
        action: 'delete',
        id: 'vault-1',
        payload: { name: 'Secret', type: 'login', deletedAt: '2026-03-03T00:00:00.000Z' },
      }),
    ).toBe(true)
    rows = await readTrashCache()
    expect(rows.find((row) => row.id === 'vault-1')).toMatchObject({
      title: 'Encrypted login',
      payload: { name: 'Secret', type: 'login', deletedAt: '2026-03-03T00:00:00.000Z' },
    })

    await applyRemoteTrashChange({
      kind: 'goal',
      action: 'delete',
      id: 'goal-1',
      payload: null,
    })
    rows = await readTrashCache()
    expect(rows.find((row) => row.id === 'goal-1')).toMatchObject({ title: 'Untitled goal' })
  })
})
