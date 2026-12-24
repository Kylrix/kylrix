import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  readCache: vi.fn(),
  writeCache: vi.fn(),
}))

vi.mock('../offline/store', () => ({
  readCache: mocks.readCache,
  writeCache: mocks.writeCache,
}))

import {
  TRASHABLE_KINDS,
  applyRemoteTrashChange,
  isTrashableKind,
  readTrashCache,
  removeTrashCacheItem,
  trashItemFromLocalRow,
  upsertTrashCacheItem,
  writeTrashCache,
} from './trash-cache'

beforeEach(() => {
  vi.clearAllMocks()
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-02-03T04:05:06.000Z'))
  mocks.readCache.mockResolvedValue([])
  mocks.writeCache.mockResolvedValue(undefined)
})

afterEach(() => {
  vi.useRealTimers()
})

describe('isTrashableKind', () => {
  it('accepts every trashable kind and rejects others', () => {
    expect(TRASHABLE_KINDS).toEqual([
      'idea',
      'goal',
      'event',
      'form',
      'flow',
      'vault',
      'totp',
      'agent',
    ])
    for (const kind of TRASHABLE_KINDS) expect(isTrashableKind(kind)).toBe(true)
    expect(isTrashableKind('comment')).toBe(false)
    expect(isTrashableKind('')).toBe(false)
  })
})

describe('readTrashCache', () => {
  it('normalizes, dedupes, fills defaults, and sorts rows', async () => {
    mocks.readCache.mockResolvedValue([
      null,
      undefined,
      { kind: 'idea', id: '', title: 'x' },
      { kind: 'comment', id: 'c1', title: 'bad kind' },
      {
        kind: 'idea',
        id: 'i2',
        title: 'Beta',
        deletedAt: '2026-01-01T00:00:00.000Z',
        payload: { note: 1 },
      },
      {
        kind: 'idea',
        id: 'i1',
        title: 'Alpha',
        deletedAt: '2026-01-01T00:00:00.000Z',
        payload: ['bad'],
      },
      {
        kind: 'goal',
        id: 'g1',
        title: '',
        deletedAt: '',
        payload: null,
      },
      {
        kind: 'idea',
        id: 'i2',
        title: 'Beta Newer',
        deletedAt: '2026-01-02T00:00:00.000Z',
      },
    ])

    await expect(readTrashCache()).resolves.toEqual([
      {
        kind: 'goal',
        id: 'g1',
        title: 'Untitled goal',
        deletedAt: '2026-02-03T04:05:06.000Z',
      },
      {
        kind: 'idea',
        id: 'i2',
        title: 'Beta Newer',
        deletedAt: '2026-01-02T00:00:00.000Z',
      },
      {
        kind: 'idea',
        id: 'i1',
        title: 'Alpha',
        deletedAt: '2026-01-01T00:00:00.000Z',
      },
    ])
    expect(mocks.readCache).toHaveBeenCalledWith('trash')
  })

  it('returns an empty array when cache reads fail', async () => {
    mocks.readCache.mockRejectedValue(new Error('offline'))
    await expect(readTrashCache()).resolves.toEqual([])
  })

  it('handles all fallback title branches', async () => {
    mocks.readCache.mockResolvedValue([
      { kind: 'idea', id: '1', title: 'Named' },
      { kind: 'idea', id: '2', title: '   ' },
      { kind: 'goal', id: '3', name: 'Goal Name' },
      { kind: 'event', id: '4' },
      { kind: 'form', id: '5' },
      { kind: 'flow', id: '6' },
      { kind: 'totp', id: '7' },
      { kind: 'agent', id: '8' },
      { kind: 'vault', id: '9', title: '  Vault title  ' },
      { kind: 'vault', id: '10', itemType: 'api_key' },
      { kind: 'vault', id: '11', type: 'password' },
      { kind: 'vault', id: '12', title: 42 },
      { kind: 'idea', id: '13', title: 42, name: 'Name fallback' },
      { kind: 'idea', id: '14', name: 'Name fallback' },
    ])

    const rows = await readTrashCache()
    const byId = Object.fromEntries(rows.map((row) => [row.id, row.title]))
    expect(byId).toEqual({
      '1': 'Named',
      '2': '   ',
      '3': 'Goal Name',
      '4': 'Untitled event',
      '5': 'Untitled form',
      '6': 'Untitled flow',
      '7': 'Untitled authenticator',
      '8': 'Untitled session',
      '9': '  Vault title  ',
      '10': 'Encrypted api_key',
      '11': 'Encrypted password',
      '12': 'Encrypted item',
      '13': 'Untitled idea',
      '14': 'Name fallback',
    })
  })
})

describe('writeTrashCache', () => {
  it('normalizes rows before writing', async () => {
    await writeTrashCache([
      { kind: 'goal', id: 'g1', title: '', deletedAt: '', payload: { a: 1 } },
    ])
    expect(mocks.writeCache).toHaveBeenCalledWith('trash', [
      {
        kind: 'goal',
        id: 'g1',
        title: 'Untitled goal',
        deletedAt: '2026-02-03T04:05:06.000Z',
        payload: { a: 1 },
      },
    ])
  })
})

describe('upsertTrashCacheItem', () => {
  it('ignores invalid kind or missing id', async () => {
    await upsertTrashCacheItem({ kind: 'comment' as never, id: 'x', title: 'x', deletedAt: '' })
    await upsertTrashCacheItem({ kind: 'idea', id: '', title: 'x', deletedAt: '' })
    expect(mocks.readCache).not.toHaveBeenCalled()
    expect(mocks.writeCache).not.toHaveBeenCalled()
  })

  it('replaces an existing item and preserves others', async () => {
    mocks.readCache.mockResolvedValue([
      { kind: 'idea', id: 'i1', title: 'Old', deletedAt: '2026-01-01T00:00:00.000Z' },
      { kind: 'idea', id: 'i2', title: 'Other', deletedAt: '2026-01-01T00:00:00.000Z' },
    ])
    await upsertTrashCacheItem({
      kind: 'idea',
      id: 'i1',
      title: 'New',
      deletedAt: '2026-02-01T00:00:00.000Z',
    })
    expect(mocks.writeCache.mock.calls[0][1]).toEqual([
      {
        kind: 'idea',
        id: 'i1',
        title: 'New',
        deletedAt: '2026-02-01T00:00:00.000Z',
      },
      {
        kind: 'idea',
        id: 'i2',
        title: 'Other',
        deletedAt: '2026-01-01T00:00:00.000Z',
      },
    ])
  })
})

describe('removeTrashCacheItem', () => {
  it('writes only when an item was removed', async () => {
    mocks.readCache.mockResolvedValue([
      { kind: 'idea', id: 'i1', title: 'One', deletedAt: '2026-01-01T00:00:00.000Z' },
    ])
    await removeTrashCacheItem('goal', 'g1')
    expect(mocks.writeCache).not.toHaveBeenCalled()

    await removeTrashCacheItem('idea', 'i1')
    expect(mocks.writeCache).toHaveBeenCalledWith('trash', [])
  })
})

describe('trashItemFromLocalRow', () => {
  it('rejects invalid kinds and missing/non-string ids', () => {
    expect(trashItemFromLocalRow('comment', { id: '1' })).toBeNull()
    expect(trashItemFromLocalRow('idea', {})).toBeNull()
    expect(trashItemFromLocalRow('idea', { id: 1 })).toBeNull()
  })

  it('prefers deletedAt, then updatedAt, then createdAt, then now and includes selected payloads', () => {
    expect(
      trashItemFromLocalRow('idea', {
        id: 'i1',
        title: '  Idea  ',
        deletedAt: '2026-01-03T00:00:00.000Z',
        updatedAt: '2026-01-02T00:00:00.000Z',
        createdAt: '2026-01-01T00:00:00.000Z',
      }),
    ).toEqual({
      kind: 'idea',
      id: 'i1',
      title: 'Idea',
      deletedAt: '2026-01-03T00:00:00.000Z',
    })
    expect(
      trashItemFromLocalRow('goal', {
        id: 'g1',
        name: 'Goal',
        deletedAt: '',
        updatedAt: '2026-01-02T00:00:00.000Z',
        createdAt: '2026-01-01T00:00:00.000Z',
      }),
    ).toEqual({
      kind: 'goal',
      id: 'g1',
      title: 'Goal',
      deletedAt: '2026-01-02T00:00:00.000Z',
    })
    expect(
      trashItemFromLocalRow('event', {
        id: 'e1',
        title: 'Event',
        createdAt: '2026-01-01T00:00:00.000Z',
      }),
    ).toEqual({
      kind: 'event',
      id: 'e1',
      title: 'Event',
      deletedAt: '2026-01-01T00:00:00.000Z',
    })
    expect(trashItemFromLocalRow('form', { id: 'f1' })).toEqual({
      kind: 'form',
      id: 'f1',
      title: 'Untitled form',
      deletedAt: '2026-02-03T04:05:06.000Z',
    })
  })

  it('covers title fallback variants for local rows', () => {
    expect(trashItemFromLocalRow('idea', { id: 'a', title: '   ' })!.title).toBe('Untitled idea')
    expect(trashItemFromLocalRow('idea', { id: 'b', title: 5, name: 'Name' })!.title).toBe(
      'Untitled idea',
    )
    expect(trashItemFromLocalRow('goal', { id: 'c', name: '  Goal  ' })!.title).toBe('Goal')
    expect(trashItemFromLocalRow('goal', { id: 'd', name: 5, account: 'acct' })!.title).toBe(
      'Untitled goal',
    )
    expect(trashItemFromLocalRow('event', { id: 'e', account: '  acct  ' })!.title).toBe('acct')
    expect(trashItemFromLocalRow('vault', { id: 'f', title: '  Vault  ', type: 'login' })!.title).toBe(
      'Vault',
    )
    expect(trashItemFromLocalRow('vault', { id: 'g', title: '   ', type: 'login' })!.title).toBe(
      'Encrypted login',
    )
    expect(trashItemFromLocalRow('vault', { id: 'h', title: 5, itemType: 'card' })!.title).toBe(
      'Encrypted card',
    )
  })

  it('includes payload records for encrypted kinds only', () => {
    const row = {
      id: 'v1',
      title: 'Vault',
      type: 'login',
      updatedAt: '2026-01-01T00:00:00.000Z',
      deletedAt: '2026-01-02T00:00:00.000Z',
    }
    for (const kind of ['vault', 'totp', 'flow', 'agent']) {
      expect(trashItemFromLocalRow(kind, row)).toMatchObject({
        kind,
        id: 'v1',
        payload: row,
      })
    }
    expect(trashItemFromLocalRow('vault', { ...row, deletedAt: undefined })).toEqual({
      kind: 'vault',
      id: 'v1',
      title: 'Vault',
      deletedAt: '2026-01-01T00:00:00.000Z',
      payload: { ...row, deletedAt: undefined },
    })
    expect(
      trashItemFromLocalRow('idea', { id: 'i1', title: 'Idea', payload: [1, 2] }),
    ).toEqual({
      kind: 'idea',
      id: 'i1',
      title: 'Idea',
      deletedAt: '2026-02-03T04:05:06.000Z',
    })
  })
})

describe('applyRemoteTrashChange', () => {
  it('ignores invalid kinds or missing ids', async () => {
    await expect(
      applyRemoteTrashChange({ kind: 'comment', action: 'delete', id: '1', payload: {} }),
    ).resolves.toBe(false)
    await expect(
      applyRemoteTrashChange({ kind: 'idea', action: 'delete', id: null, payload: {} }),
    ).resolves.toBe(false)
    expect(mocks.readCache).not.toHaveBeenCalled()
  })

  it('removes items on purge, restore, or update clearing trash flags', async () => {
    mocks.readCache.mockResolvedValue([
      { kind: 'idea', id: 'i1', title: 'One', deletedAt: '2026-01-01T00:00:00.000Z' },
    ])
    await expect(
      applyRemoteTrashChange({
        kind: 'idea',
        action: 'delete',
        id: 'i1',
        payload: { purged: true },
      }),
    ).resolves.toBe(true)
    expect(mocks.writeCache).toHaveBeenCalledWith('trash', [])

    await expect(
      applyRemoteTrashChange({
        kind: 'idea',
        action: 'delete',
        id: 'i1',
        payload: { restored: true },
      }),
    ).resolves.toBe(true)

    for (const flag of ['isTrashed', 'isTrash', 'isDeleted']) {
      mocks.writeCache.mockClear()
      await expect(
        applyRemoteTrashChange({
          kind: 'idea',
          action: 'update',
          id: 'i1',
          payload: { [flag]: false },
        }),
      ).resolves.toBe(true)
      expect(mocks.writeCache).toHaveBeenCalledWith('trash', [])
    }
  })

  it('upserts items on trash flags or delete actions', async () => {
    for (const flag of ['isTrashed', 'isTrash', 'isDeleted']) {
      await expect(
        applyRemoteTrashChange({
          kind: 'idea',
          action: 'update',
          id: 'i1',
          payload: {
            [flag]: true,
            title: 'Trash me',
            deletedAt: '2026-01-01T00:00:00.000Z',
          },
        }),
      ).resolves.toBe(true)
    }
    expect(mocks.writeCache).toHaveBeenCalled()

    mocks.writeCache.mockClear()
    await expect(
      applyRemoteTrashChange({
        kind: 'idea',
        action: 'delete',
        id: 'i2',
        payload: null,
      }),
    ).resolves.toBe(true)
    expect(mocks.writeCache).toHaveBeenCalledWith('trash', [
      {
        kind: 'idea',
        id: 'i2',
        title: 'Untitled idea',
        deletedAt: '2026-02-03T04:05:06.000Z',
      },
    ])
  })

  it('keeps payload for encrypted kinds and uses updatedAt fallback', async () => {
    const payload = {
      name: 'Vault item',
      type: 'login',
      isTrashed: true,
      updatedAt: '2026-01-05T00:00:00.000Z',
    }
    await expect(
      applyRemoteTrashChange({
        kind: 'vault',
        action: 'update',
        id: 'v1',
        payload,
      }),
    ).resolves.toBe(true)
    expect(mocks.writeCache).toHaveBeenCalledWith('trash', [
      {
        kind: 'vault',
        id: 'v1',
        title: 'Encrypted login',
        deletedAt: '2026-01-05T00:00:00.000Z',
        payload,
      },
    ])
  })

  it('does not remove on a delete that explicitly clears the trash flag', async () => {
    await expect(
      applyRemoteTrashChange({
        kind: 'idea',
        action: 'delete',
        id: 'i1',
        payload: { isTrash: false },
      }),
    ).resolves.toBe(false)
    expect(mocks.writeCache).not.toHaveBeenCalled()
  })

  it('ignores unrelated update actions', async () => {
    await expect(
      applyRemoteTrashChange({
        kind: 'idea',
        action: 'update',
        id: 'i1',
        payload: { title: 'Still active' },
      }),
    ).resolves.toBe(false)
    expect(mocks.writeCache).not.toHaveBeenCalled()
  })
})
