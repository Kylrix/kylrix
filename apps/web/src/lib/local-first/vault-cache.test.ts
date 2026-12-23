import { beforeEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({
  caches: new Map<string, unknown[]>(),
  entries: new Map<string, { items: unknown[]; savedAt?: string | null }>(),
  keys: new Set<string>(),
  failCacheKeys: new Set<string>(),
  failEntryKeys: new Set<string>(),
  writes: [] as Array<{ key: string; rows: unknown[] }>,
}))

vi.mock('../offline/store', () => ({
  readCache: async (key: string) => {
    if (state.failCacheKeys.has(key)) throw new Error(`cache read failed: ${key}`)
    return state.caches.get(key) ?? []
  },
  readCacheEntry: async (key: string) => {
    if (state.failEntryKeys.has(key)) throw new Error(`entry read failed: ${key}`)
    return state.entries.get(key) ?? null
  },
  writeCache: async (key: string, rows: unknown[]) => {
    state.caches.set(key, rows)
    state.entries.set(key, { items: rows, savedAt: '2026-01-01T00:00:00.000Z' })
    state.keys.add(key)
    state.writes.push({ key, rows })
  },
  listCacheKeys: async (prefix: string) =>
    [...state.keys].filter((key) => key.startsWith(prefix)),
}))

vi.mock('./registry', () => ({
  isDeletedRow: (row: Record<string, unknown>) =>
    Boolean(row?.pendingDelete || row?.pendingKind === 'delete'),
  isPendingRow: (row: Record<string, unknown>) =>
    Boolean(row?.pendingAction || row?.pendingDelete || row?.pendingKind),
}))

import {
  findCachedTotpSecret,
  findCachedVaultSecret,
  isScopedVaultCacheKey,
  putVaultCacheRow,
  putVaultTotpCacheRow,
  readVaultSecretsCache,
  readVaultTotpCache,
  removeVaultCacheRow,
  removeVaultTotpCacheRow,
  resolveCachedShelfUserId,
  vaultItemMatchesScope,
  vaultScopeName,
  vaultSecretsCacheKey,
  vaultSecretsFallbackKey,
  vaultTotpCacheKey,
  vaultTotpFallbackKey,
  writeVaultSecretsCache,
  writeVaultTotpCache,
} from './vault-cache'

function seedCache(key: string, rows: unknown[], savedAt?: string | null) {
  state.caches.set(key, rows)
  state.entries.set(key, { items: rows, savedAt })
  state.keys.add(key)
}

function setEntry(key: string, rows: unknown[], savedAt?: string | null) {
  state.entries.set(key, { items: rows, savedAt })
  state.keys.add(key)
}

function vaultRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'v1',
    userId: 'u1',
    title: 'Secret',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  } as never
}

beforeEach(() => {
  state.caches.clear()
  state.entries.clear()
  state.keys.clear()
  state.failCacheKeys.clear()
  state.failEntryKeys.clear()
  state.writes = []
})

describe('vault cache keys and scopes', () => {
  it('normalizes scopes and builds cache keys', () => {
    expect(vaultScopeName()).toBe('personal')
    expect(vaultScopeName(null)).toBe('personal')
    expect(vaultScopeName('personal')).toBe('personal')
    expect(vaultScopeName('team-1')).toBe('team-1')
    expect(vaultSecretsCacheKey('u1')).toBe('vault_credentials_u1_personal')
    expect(vaultSecretsCacheKey('u1', 'team-1')).toBe('vault_credentials_u1_team-1')
    expect(vaultSecretsFallbackKey('u1')).toBe('vault_credentials_u1')
    expect(vaultTotpCacheKey('u1', 'team-1')).toBe('vault_totp_u1_team-1')
    expect(vaultTotpCacheKey('u1')).toBe('vault_totp_u1_personal')
    expect(vaultTotpFallbackKey('u1')).toBe('vault_totp_u1')
    expect(isScopedVaultCacheKey('vault_credentials_u1_team')).toBe(true)
    expect(isScopedVaultCacheKey('vault_totp_u1_team')).toBe(true)
    expect(isScopedVaultCacheKey('vault:secrets')).toBe(false)
  })

  it('matches rows to personal and workspace scopes', () => {
    expect(vaultItemMatchesScope(null)).toBe(false)
    expect(vaultItemMatchesScope(undefined)).toBe(false)
    expect(vaultItemMatchesScope('bad' as never)).toBe(false)
    expect(vaultItemMatchesScope({})).toBe(true)
    expect(vaultItemMatchesScope({ workspaceIds: ['', 42] as never })).toBe(true)
    expect(vaultItemMatchesScope({ workspaceId: 'w1' })).toBe(false)
    expect(vaultItemMatchesScope({ workspaceIds: ['w1'] })).toBe(false)
    expect(vaultItemMatchesScope({ isWorkspace: true })).toBe(false)
    expect(vaultItemMatchesScope({ isWorkspace: false, workspaceId: null }, 'personal')).toBe(true)
    expect(vaultItemMatchesScope({ workspaceId: 'w1' }, 'personal')).toBe(false)
    expect(vaultItemMatchesScope({ workspaceId: 'w1' }, null)).toBe(false)
    expect(vaultItemMatchesScope({ workspaceId: 'w1' }, 'w1')).toBe(true)
    expect(vaultItemMatchesScope({ workspaceIds: ['w1', 'w2'] }, 'w2')).toBe(true)
    expect(vaultItemMatchesScope({ workspaceIds: ['w1'] }, 'w3')).toBe(false)
    expect(vaultItemMatchesScope({ workspaceIds: 'not-array' as never }, 'w1')).toBe(false)
  })
})

describe('vault cache read and write', () => {
  it('returns empty reads for missing users', async () => {
    await expect(readVaultSecretsCache('')).resolves.toEqual({
      items: [],
      savedAt: null,
      fromFallback: false,
    })
    await expect(readVaultTotpCache('')).resolves.toEqual({
      items: [],
      savedAt: null,
      fromFallback: false,
    })
    await expect(writeVaultSecretsCache('', null, [vaultRow()])).resolves.toEqual([])
    await expect(writeVaultTotpCache('', null, [vaultRow()])).resolves.toEqual([])
  })

  it('reads scoped cache entries directly and filters invalid rows', async () => {
    const key = vaultSecretsCacheKey('u1', 'team')
    seedCache(
      key,
      [null, 'bad', { id: '' }, { id: 'v1', workspaceId: 'team' }, { id: 'v2' }],
      '2026-02-01',
    )
    await expect(readVaultSecretsCache('u1', 'team')).resolves.toEqual({
      items: [{ id: 'v1', workspaceId: 'team' }, { id: 'v2' }],
      savedAt: '2026-02-01',
      fromFallback: false,
    })

    setEntry(vaultTotpCacheKey('u1', 'team'), [{ id: 't1' }], null)
    await expect(readVaultTotpCache('u1', 'team')).resolves.toEqual({
      items: [{ id: 't1' }],
      savedAt: null,
      fromFallback: false,
    })
  })

  it('falls back to user-wide caches filtered by scope', async () => {
    seedCache(vaultSecretsFallbackKey('u1'), [
      { id: 'personal', title: 'P' },
      { id: 'team', title: 'T', workspaceId: 'team' },
      { id: 'other', title: 'O', workspaceId: 'other' },
    ], '2026-01-05')
    await expect(readVaultSecretsCache('u1', 'team')).resolves.toEqual({
      items: [{ id: 'team', title: 'T', workspaceId: 'team' }],
      savedAt: '2026-01-05',
      fromFallback: true,
    })

    setEntry(vaultTotpFallbackKey('u1'), [
      { id: 'personal' },
      { id: 'team', workspaceId: 'team' },
    ], '2026-01-06')
    await expect(readVaultTotpCache('u1', 'team')).resolves.toEqual({
      items: [{ id: 'team', workspaceId: 'team' }],
      savedAt: '2026-01-06',
      fromFallback: true,
    })
  })

  it('returns empty scoped results when neither cache has valid rows', async () => {
    setEntry(vaultSecretsCacheKey('u1', 'team'), [null], '2026-01-01')
    setEntry(vaultSecretsFallbackKey('u1'), [], '2026-01-02')
    await expect(readVaultSecretsCache('u1', 'team')).resolves.toEqual({
      items: [],
      savedAt: '2026-01-01',
      fromFallback: false,
    })

    state.entries.clear()
    setEntry(vaultTotpFallbackKey('u1'), [], '2026-01-03')
    await expect(readVaultTotpCache('u1')).resolves.toEqual({
      items: [],
      savedAt: '2026-01-03',
      fromFallback: false,
    })

    setEntry(vaultTotpFallbackKey('u2'), [{ id: 't-undated' }])
    await expect(readVaultTotpCache('u2')).resolves.toEqual({
      items: [{ id: 't-undated' }],
      savedAt: null,
      fromFallback: true,
    })
    await expect(readVaultSecretsCache('u3')).resolves.toEqual({
      items: [],
      savedAt: null,
      fromFallback: false,
    })
  })

  it('writes scoped and fallback caches with dedupe and sorting', async () => {
    const rows = [
      null,
      { id: '' },
      vaultRow({ id: 'p1', title: 'Personal' }),
      vaultRow({ id: 'p1', title: 'Personal newer', updatedAt: '2026-02-01T00:00:00.000Z' }),
      vaultRow({ id: 't1', title: 'Team', workspaceId: 'team', updatedAt: '2026-01-01T00:00:00.000Z' }),
      vaultRow({ id: 'o1', title: 'Other', workspaceId: 'other' }),
    ] as never
    const scoped = await writeVaultSecretsCache('u1', 'team', rows)
    expect(scoped.map((row) => row.id)).toEqual(['t1'])
    expect(state.caches.get(vaultSecretsCacheKey('u1', 'team'))).toEqual([
      expect.objectContaining({ id: 't1' }),
    ])
    const all = state.caches.get(vaultSecretsFallbackKey('u1')) as Array<{ id: string; title?: string }>
    expect(all.map((row) => row.id)).toEqual(['p1', 'o1', 't1'])
    expect(all[0]).toMatchObject({ title: 'Personal newer' })

    const totpScoped = await writeVaultTotpCache('u1', 'team', [
      { id: 't2', workspaceIds: ['team'], updatedAt: '2026-01-01' },
      { id: 'p2', updatedAt: '2026-01-02' },
    ] as never)
    expect(totpScoped).toEqual([{ id: 't2', workspaceIds: ['team'], updatedAt: '2026-01-01' }])
    expect(state.caches.get(vaultTotpFallbackKey('u1'))).toHaveLength(2)
  })

  it('keeps the first duplicate when an older row follows', async () => {
    const result = await writeVaultSecretsCache('u1', null, [
      vaultRow({ id: 'p1', title: 'Newer', updatedAt: '2026-02-01T00:00:00.000Z' }),
      vaultRow({ id: 'p1', title: 'Older', updatedAt: '2026-01-01T00:00:00.000Z' }),
    ])
    expect(result).toEqual([expect.objectContaining({ id: 'p1', title: 'Newer' })])
  })

  it('writes empty caches for non-array inputs', async () => {
    await expect(writeVaultSecretsCache('u1', null, 'bad' as never)).resolves.toEqual([])
    await expect(writeVaultTotpCache('u1', null, null as never)).resolves.toEqual([])
  })
})

describe('cached shelf user resolution', () => {
  it('prefers shell cache, then session user cache, then null', async () => {
    seedCache('shell', [{ user: null }, { user: { id: 'shell-user' } }])
    await expect(resolveCachedShelfUserId()).resolves.toBe('shell-user')

    state.caches.delete('shell')
    seedCache('vault:session-user', [
      { name: 'other', userId: 'other-user' },
      { name: 'session-user', userId: 'session-user-id' },
    ])
    await expect(resolveCachedShelfUserId()).resolves.toBe('session-user-id')

    seedCache('vault:session-user', [{ name: 'other', userId: 'fallback-user' }])
    await expect(resolveCachedShelfUserId()).resolves.toBe('fallback-user')

    seedCache('vault:session-user', [])
    await expect(resolveCachedShelfUserId()).resolves.toBeNull()
  })

  it('survives cache read failures', async () => {
    state.failCacheKeys.add('shell')
    seedCache('vault:session-user', [{ name: 'session-user', userId: 'session-user-id' }])
    await expect(resolveCachedShelfUserId()).resolves.toBe('session-user-id')

    state.failCacheKeys.add('vault:session-user')
    await expect(resolveCachedShelfUserId()).resolves.toBeNull()
  })
})

describe('vault secret cache mutations', () => {
  it('ignores rows without a resolvable user id', async () => {
    await putVaultCacheRow(vaultRow({ userId: '' }))
    await removeVaultCacheRow('v1')
    expect(state.writes).toEqual([])
  })

  it('upserts a row into the fallback cache and every scoped key', async () => {
    const fallbackKey = vaultSecretsFallbackKey('u1')
    const personalKey = vaultSecretsCacheKey('u1', 'personal')
    const teamKey = vaultSecretsCacheKey('u1', 'team')
    state.keys.add(personalKey)
    state.keys.add(teamKey)
    state.keys.add('vault_credentials_u1_malformed_extra') // still valid scope extra
    seedCache(fallbackKey, [
      vaultRow({ id: 'old', title: 'Old' }),
      vaultRow({ id: 'v1', title: 'Existing older', updatedAt: '2026-01-01T00:00:00.000Z' }),
    ])
    seedCache(personalKey, [vaultRow({ id: 'old', title: 'Old' })])
    seedCache(teamKey, [vaultRow({ id: 'team-old', workspaceId: 'team' })])

    await putVaultCacheRow(
      vaultRow({ id: 'v1', title: 'Newer', updatedAt: '2026-03-01T00:00:00.000Z', workspaceId: 'team' }),
    )

    const fallback = state.caches.get(fallbackKey) as Array<{ id: string; title?: string }>
    expect(fallback.find((row) => row.id === 'v1')?.title).toBe('Newer')
    expect((state.caches.get(personalKey) as Array<{ id: string }>).some((row) => row.id === 'v1')).toBe(
      false,
    )
    expect((state.caches.get(teamKey) as Array<{ id: string }>).some((row) => row.id === 'v1')).toBe(
      true,
    )
  })

  it('prefers a newer existing cached row and keeps new rows when absent', async () => {
    const fallbackKey = vaultSecretsFallbackKey('u1')
    seedCache(fallbackKey, [
      vaultRow({ id: 'v1', title: 'Newer cached', updatedAt: '2026-05-01T00:00:00.000Z' }),
    ])
    await putVaultCacheRow(
      vaultRow({ id: 'v1', title: 'Older incoming', updatedAt: '2026-01-01T00:00:00.000Z' }),
      'u1',
    )
    const fallback = state.caches.get(fallbackKey) as Array<{ id: string; title?: string }>
    expect(fallback).toEqual([expect.objectContaining({ id: 'v1', title: 'Newer cached' })])
  })

  it('handles fallback and scoped read failures during upsert', async () => {
    const fallbackKey = vaultSecretsFallbackKey('u1')
    const personalKey = vaultSecretsCacheKey('u1', 'personal')
    state.keys.add(personalKey)
    state.keys.add('unrelated-key')
    state.failCacheKeys.add(fallbackKey)
    state.failCacheKeys.add(personalKey)
    await putVaultCacheRow(vaultRow(), 'u1')
    expect((state.caches.get(fallbackKey) as Array<{ id: string }>).map((row) => row.id)).toEqual([
      'v1',
    ])
    expect((state.caches.get(personalKey) as Array<{ id: string }>).map((row) => row.id)).toEqual([
      'v1',
    ])
  })

  it('handles invalid row ids when merging fallback and scoped caches', async () => {
    const personalKey = vaultSecretsCacheKey('u1', 'personal')
    const totpKey = vaultTotpCacheKey('u1', 'personal')
    state.keys.add(personalKey)
    state.keys.add(totpKey)
    seedCache(personalKey, [vaultRow({ id: 'keep' })])
    seedCache(totpKey, [{ id: 'keep-t' }])

    await putVaultCacheRow(vaultRow({ id: '', workspaceId: 'team' }), 'u1')
    await putVaultTotpCacheRow(
      { id: '', userId: 'u1', workspaceId: 'team' } as never,
      'u1',
    )
    expect((state.caches.get(personalKey) as Array<{ id: string }>).map((row) => row.id)).toEqual([
      'keep',
    ])
    expect((state.caches.get(totpKey) as Array<{ id: string }>).map((row) => row.id)).toEqual([
      'keep-t',
    ])
  })

  it('removes rows using a shelf-resolved user', async () => {
    seedCache('shell', [{ user: { id: 'shelf-remove' } }])
    seedCache(vaultSecretsFallbackKey('shelf-remove'), [vaultRow({ id: 'r1' })])
    seedCache(vaultTotpFallbackKey('shelf-remove'), [{ id: 'r1' }])
    await removeVaultCacheRow('r1')
    await removeVaultTotpCacheRow('r1')
    expect(state.caches.get(vaultSecretsFallbackKey('shelf-remove'))).toEqual([])
    expect(state.caches.get(vaultTotpFallbackKey('shelf-remove'))).toEqual([])
  })

  it('resolves the shelf user when no hint is provided', async () => {
    seedCache('shell', [{ user: { id: 'shelf-user' } }])
    await putVaultCacheRow(vaultRow({ userId: '' }))
    expect(state.caches.has(vaultSecretsFallbackKey('shelf-user'))).toBe(true)
  })

  it('removes rows from the fallback and scoped caches', async () => {
    const fallbackKey = vaultSecretsFallbackKey('u1')
    const personalKey = vaultSecretsCacheKey('u1', 'personal')
    const teamKey = vaultSecretsCacheKey('u1', 'team')
    state.keys.add(personalKey)
    state.keys.add(teamKey)
    seedCache(fallbackKey, [vaultRow({ id: 'v1' }), vaultRow({ id: 'v2' })])
    seedCache(personalKey, [vaultRow({ id: 'v1' })])
    seedCache(teamKey, [vaultRow({ id: 'v2' })])
    await removeVaultCacheRow('v1', 'u1')
    expect((state.caches.get(fallbackKey) as Array<{ id: string }>).map((row) => row.id)).toEqual([
      'v2',
    ])
    expect(state.caches.get(personalKey)).toEqual([])
    expect((state.caches.get(teamKey) as Array<{ id: string }>).map((row) => row.id)).toEqual([
      'v2',
    ])
  })

  it('skips cache writes when removing missing rows and tolerates read failures', async () => {
    const fallbackKey = vaultSecretsFallbackKey('u1')
    const personalKey = vaultSecretsCacheKey('u1', 'personal')
    state.keys.add(personalKey)
    seedCache(fallbackKey, [vaultRow({ id: 'other' })])
    seedCache(personalKey, [vaultRow({ id: 'other' })])
    await removeVaultCacheRow('missing', 'u1')
    expect(state.writes).toEqual([])

    state.writes = []
    state.failCacheKeys.add(fallbackKey)
    state.failCacheKeys.add(personalKey)
    await removeVaultCacheRow('v1', 'u1')
    expect(state.caches.get(fallbackKey)).toHaveLength(1)
    expect(state.writes).toEqual([])
  })
})

describe('vault totp cache mutations', () => {
  it('upserts and removes totp rows with fallback and scoped caches', async () => {
    const fallbackKey = vaultTotpFallbackKey('u1')
    const teamKey = vaultTotpCacheKey('u1', 'team')
    state.keys.add(teamKey)
    seedCache(fallbackKey, [{ id: 'old', title: 'Old', updatedAt: '2026-01-01' }])
    seedCache(teamKey, [{ id: 'old', workspaceId: 'team', updatedAt: '2026-01-01' }])

    await putVaultTotpCacheRow(
      { id: 't1', title: 'TOTP', workspaceId: 'team', updatedAt: '2026-02-01' } as never,
      'u1',
    )
    expect((state.caches.get(fallbackKey) as Array<{ id: string }>).map((row) => row.id)).toEqual(
      expect.arrayContaining(['old', 't1']),
    )
    expect((state.caches.get(teamKey) as Array<{ id: string }>).map((row) => row.id)).toEqual(
      expect.arrayContaining(['old', 't1']),
    )

    await removeVaultTotpCacheRow('t1', 'u1')
    expect((state.caches.get(fallbackKey) as Array<{ id: string }>).some((row) => row.id === 't1')).toBe(
      false,
    )
    expect((state.caches.get(teamKey) as Array<{ id: string }>).some((row) => row.id === 't1')).toBe(
      false,
    )
  })

  it('handles missing users, missing rows, and read failures for totp', async () => {
    await putVaultTotpCacheRow({ id: 't1' } as never)
    await removeVaultTotpCacheRow('t1')
    expect(state.writes).toEqual([])

    const fallbackKey = vaultTotpFallbackKey('u1')
    const personalKey = vaultTotpCacheKey('u1', 'personal')
    state.keys.add(personalKey)
    seedCache(fallbackKey, [{ id: 'other' }])
    seedCache(personalKey, [{ id: 'other' }])
    await removeVaultTotpCacheRow('missing', 'u1')
    expect(state.writes).toEqual([])

    state.failCacheKeys.add(fallbackKey)
    state.failCacheKeys.add(personalKey)
    await removeVaultTotpCacheRow('anything', 'u1')
    expect(state.caches.get(fallbackKey)).toEqual([{ id: 'other' }])

    state.failCacheKeys.clear()
    state.keys.add('vault_totp_u1_')
    seedCache('vault_totp_u1_', [])
    state.failCacheKeys.add('vault_totp_u1_')
    await putVaultTotpCacheRow({ id: 'new-t' } as never, 'u1')
    expect((state.caches.get(fallbackKey) as Array<{ id: string }>).some((row) => row.id === 'new-t')).toBe(
      true,
    )
  })

  it('falls back to empty totp fallback storage when reads fail', async () => {
    const fallbackKey = vaultTotpFallbackKey('u1')
    state.failCacheKeys.add(fallbackKey)
    await putVaultTotpCacheRow({ id: 'recovered', userId: 'u1' } as never, 'u1')
    expect(
      (state.caches.get(fallbackKey) as Array<{ id: string }>).some(
        (row) => row.id === 'recovered',
      ),
    ).toBe(true)
  })

  it('resolves shelf users for totp mutation helpers', async () => {
    seedCache('shell', [{ user: { id: 'shelf-user' } }])
    await putVaultTotpCacheRow({ id: 't-shelf', userId: '' } as never)
    expect(state.caches.has(vaultTotpFallbackKey('shelf-user'))).toBe(true)
  })
})

describe('finding cached vault rows', () => {
  it('searches scoped keys, fallback caches, and tolerates read errors', async () => {
    const scopedKey = vaultSecretsCacheKey('u1', 'personal')
    state.keys.add(scopedKey)
    setEntry(scopedKey, [{ id: 'v1', title: 'Secret' }], '2026-01-01')
    state.failEntryKeys.add(vaultSecretsCacheKey('u2', 'personal'))
    await expect(findCachedVaultSecret('v1')).resolves.toEqual({
      row: { id: 'v1', title: 'Secret' },
      savedAt: '2026-01-01',
    })

    state.keys.clear()
    state.entries.clear()
    state.failEntryKeys.clear()
    setEntry('vault:secrets', [{ id: 'fallback-secret' }], '2026-01-01')
    await expect(findCachedVaultSecret('fallback-secret')).resolves.toEqual({
      row: { id: 'fallback-secret' },
      savedAt: null,
    })
    await expect(findCachedVaultSecret('missing')).resolves.toBeNull()

    state.keys.clear()
    state.entries.clear()
    state.failEntryKeys.clear()
    state.keys.add(vaultTotpCacheKey('u1', 'team'))
    state.failEntryKeys.add(vaultTotpCacheKey('u1', 'team'))
    setEntry('vault:totp', [{ id: 't-entry' }], '2026-02-01')
    await expect(findCachedTotpSecret('t-entry')).resolves.toEqual({
      row: { id: 't-entry' },
      savedAt: null,
    })

    state.keys.clear()
    state.entries.clear()
    state.failEntryKeys.clear()
    const totpKey = vaultTotpCacheKey('u1', 'team')
    state.keys.add(totpKey)
    setEntry(totpKey, [{ id: 't1' }, { id: 't2' }], '2026-03-01')
    await expect(findCachedTotpSecret('t2')).resolves.toEqual({
      row: { id: 't2' },
      savedAt: '2026-03-01',
    })
    await expect(findCachedTotpSecret('missing')).resolves.toBeNull()

    state.keys.clear()
    state.entries.clear()
    state.failEntryKeys.clear()
    const failingKey = vaultSecretsCacheKey('u3', 'personal')
    state.keys.add(failingKey)
    state.failEntryKeys.add(failingKey)
    await expect(findCachedVaultSecret('missing')).resolves.toBeNull()

    state.keys.clear()
    state.entries.clear()
    state.failEntryKeys.clear()
    const undatedSecretKey = vaultSecretsCacheKey('u4', 'personal')
    const undatedTotpKey = vaultTotpCacheKey('u4', 'personal')
    state.keys.add(undatedSecretKey)
    state.keys.add(undatedTotpKey)
    setEntry(undatedSecretKey, [{ id: 'v-undated' }])
    setEntry(undatedTotpKey, [{ id: 't-undated' }])
    await expect(findCachedVaultSecret('v-undated')).resolves.toEqual({
      row: { id: 'v-undated' },
      savedAt: null,
    })
    await expect(findCachedTotpSecret('t-undated')).resolves.toEqual({
      row: { id: 't-undated' },
      savedAt: null,
    })
  })
})
