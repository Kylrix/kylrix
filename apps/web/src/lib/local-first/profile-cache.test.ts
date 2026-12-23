// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => {
  const caches = new Map<string, unknown[]>()
  const read = (key: string) => {
    const items = caches.get(key)
    return items ? { items, savedAt: null } : null
  }
  return {
    caches,
    readCacheSync: vi.fn(read),
    readCacheEntry: vi.fn(async (key: string) => read(key)),
    writeCache: vi.fn(async (key: string, rows: unknown[]) => {
      caches.set(key, rows)
    }),
    listCacheSync: vi.fn(() =>
      [...caches.entries()].map(([name, items]) => ({ name, items })),
    ),
    updateProfileDetails: vi.fn(),
    sanitizeProfileBanner: vi.fn((banner: unknown) => banner ?? null),
  }
})

vi.mock('../offline/store', () => ({
  listCacheSync: mocks.listCacheSync,
  readCacheEntry: mocks.readCacheEntry,
  readCacheSync: mocks.readCacheSync,
  writeCache: mocks.writeCache,
}))
vi.mock('../../server/profiles', () => ({
  updateProfileDetails: mocks.updateProfileDetails,
}))
vi.mock('../profile-banner', () => ({
  sanitizeProfileBanner: mocks.sanitizeProfileBanner,
}))

type ProfileModule = typeof import('./profile-cache')
let mod: ProfileModule

const EMPTY_DETAILS = {
  displayName: null,
  bio: null,
  website: null,
  banner: null,
}

function publicProfile(overrides: Record<string, unknown> = {}) {
  return {
    userId: 'u1',
    username: 'Alice',
    displayName: 'Alice',
    bio: 'Bio',
    website: 'https://alice.example',
    banner: null,
    avatarUrl: 'https://avatar/1.png',
    createdAt: '2026-01-01',
    ...overrides,
  }
}

function ownCacheRow(overrides: Record<string, unknown> = {}) {
  return {
    userId: 'u1',
    username: 'Alice',
    displayName: 'Alice',
    bio: 'Bio',
    website: 'https://alice.example',
    banner: null,
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  }
}

function setCache(key: string, rows: unknown[]) {
  mocks.caches.set(key, rows)
}

function seedPending(userId: string, patch: Record<string, unknown>, at: number) {
  setCache(`profile:pending:${userId}`, [{ id: userId, patch, at }])
}

let online = true
let visibility: DocumentVisibilityState = 'visible'
const windowListeners = new Map<string, Set<EventListenerOrEventListenerObject>>()
const documentListeners = new Map<string, Set<EventListenerOrEventListenerObject>>()
const nativeWindowAdd = window.addEventListener.bind(window)
const nativeWindowRemove = window.removeEventListener.bind(window)
const nativeDocumentAdd = document.addEventListener.bind(document)
const nativeDocumentRemove = document.removeEventListener.bind(document)

function addTracked(
  map: Map<string, Set<EventListenerOrEventListenerObject>>,
  type: string,
  listener: EventListenerOrEventListenerObject,
) {
  const set = map.get(type) ?? new Set()
  set.add(listener)
  map.set(type, set)
}

function removeTracked(
  map: Map<string, Set<EventListenerOrEventListenerObject>>,
  type: string,
  listener: EventListenerOrEventListenerObject,
) {
  map.get(type)?.delete(listener)
}

function dispatchWindow(type: string, detail?: unknown) {
  const event =
    detail === undefined
      ? new Event(type)
      : new CustomEvent(type, { detail })
  for (const listener of [...(windowListeners.get(type) ?? [])]) {
    if (typeof listener === 'function') listener(event)
    else listener.handleEvent(event)
  }
}

function dispatchDocument(type: string) {
  const event = new Event(type)
  for (const listener of [...(documentListeners.get(type) ?? [])]) {
    if (typeof listener === 'function') listener(event)
    else listener.handleEvent(event)
  }
}

beforeEach(async () => {
  windowListeners.clear()
  documentListeners.clear()
  window.addEventListener = ((type: string, listener: EventListenerOrEventListenerObject, options?: boolean | AddEventListenerOptions) => {
    if (type === 'online') {
      addTracked(windowListeners, type, listener)
      return
    }
    nativeWindowAdd(type, listener, options)
  }) as typeof window.addEventListener
  window.removeEventListener = ((type: string, listener: EventListenerOrEventListenerObject, options?: boolean | EventListenerOptions) => {
    if (type === 'online') {
      removeTracked(windowListeners, type, listener)
      return
    }
    nativeWindowRemove(type, listener, options)
  }) as typeof window.removeEventListener
  document.addEventListener = ((type: string, listener: EventListenerOrEventListenerObject, options?: boolean | AddEventListenerOptions) => {
    if (type === 'visibilitychange') {
      addTracked(documentListeners, type, listener)
      return
    }
    nativeDocumentAdd(type, listener, options)
  }) as typeof document.addEventListener
  document.removeEventListener = ((type: string, listener: EventListenerOrEventListenerObject, options?: boolean | EventListenerOptions) => {
    if (type === 'visibilitychange') {
      removeTracked(documentListeners, type, listener)
      return
    }
    nativeDocumentRemove(type, listener, options)
  }) as typeof document.removeEventListener
  vi.useRealTimers()
  vi.resetModules()
  vi.clearAllMocks()
  mocks.caches.clear()
  mocks.updateProfileDetails.mockResolvedValue(undefined)
  online = true
  visibility = 'visible'
  Object.defineProperty(navigator, 'onLine', {
    configurable: true,
    get: () => online,
  })
  Object.defineProperty(document, 'visibilityState', {
    configurable: true,
    get: () => visibility,
  })
  mod = await import('./profile-cache')
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  window.addEventListener = nativeWindowAdd as typeof window.addEventListener
  window.removeEventListener = nativeWindowRemove as typeof window.removeEventListener
  document.addEventListener = nativeDocumentAdd as typeof document.addEventListener
  document.removeEventListener = nativeDocumentRemove as typeof document.removeEventListener
})

describe('profile cache keys and patch application', () => {
  it('normalizes handles for public and contributor keys', () => {
    expect(mod.profilePublicCacheKey('  @Alice  ')).toBe('profile:public:alice')
    expect(mod.profileContributorCacheKey(' @Bob')).toBe('profile:contributor:bob')
    expect(mod.profileOwnCacheKey('u1')).toBe('profile:own:u1')
    expect(mod.profilePendingCacheKey('u1')).toBe('profile:pending:u1')
    expect(mod.profileOwnContributorCacheKey('u1')).toBe('profile:contributor:own:u1')
  })

  it('applies own profile patches with trim, clamping, empty-to-null, and banner sanitization', () => {
    const base = {
      displayName: 'Base',
      bio: 'Base bio',
      website: 'https://base',
      banner: 'base' as const,
    }
    expect(mod.applyProfilePatchToDetails(base, {})).toEqual(base)
    mocks.caches.clear()
    const long = 'x'.repeat(200)
    expect(
      mod.applyProfilePatchToDetails(base, {
        displayName: `  ${long}  `,
        bio: '  bio  ',
        website: '  https://site  ',
        banner: 'amber' as never,
      }),
    ).toEqual({
      displayName: long.slice(0, 120),
      bio: 'bio',
      website: 'https://site',
      banner: 'amber',
    })
    expect(mocks.sanitizeProfileBanner).toHaveBeenCalledWith('amber')
    expect(
      mod.applyProfilePatchToDetails(base, {
        displayName: '   ',
        bio: '',
        website: '   ',
        banner: null,
      }),
    ).toEqual({ displayName: null, bio: null, website: null, banner: null })
    expect(mocks.sanitizeProfileBanner).toHaveBeenCalledWith(null)
  })

  it('applies public profile patches and falls back to username for blank display names', () => {
    const base = publicProfile()
    expect(mod.applyProfilePatchToPublic(base, {})).toEqual(base)
    const clamped = 'y'.repeat(150)
    expect(
      mod.applyProfilePatchToPublic(base, {
        displayName: `  ${clamped}  `,
        bio: '  new bio  ',
        website: '  https://new  ',
        banner: 'plum' as never,
      }),
    ).toEqual({
      ...base,
      displayName: clamped.slice(0, 120),
      bio: 'new bio',
      website: 'https://new',
      banner: 'plum',
    })
    expect(
      mod.applyProfilePatchToPublic(base, {
        displayName: '   ',
        bio: '   ',
        website: '',
        banner: null,
      }),
    ).toEqual({
      ...base,
      displayName: 'Alice',
      bio: null,
      website: null,
      banner: null,
    })
  })
})

describe('sync cache reads', () => {
  it('reads cached public profiles with pending patches', () => {
    expect(mod.readCachedPublicProfileSync('Alice')).toBeNull()
    setCache('profile:public:alice', [publicProfile()])
    expect(mod.readCachedPublicProfileSync('@alice')).toEqual(publicProfile())

    seedPending('u1', { displayName: 'Local Name' }, 1)
    expect(mod.readCachedPublicProfileSync('alice')).toEqual({
      ...publicProfile(),
      displayName: 'Local Name',
    })
  })

  it('reads cached own profiles with only detail fields and pending patches', () => {
    expect(mod.readCachedOwnProfileSync('u1')).toBeNull()
    setCache('profile:own:u1', [ownCacheRow()])
    expect(mod.readCachedOwnProfileSync('u1')).toEqual({
      displayName: 'Alice',
      bio: 'Bio',
      website: 'https://alice.example',
      banner: null,
    })

    seedPending('u1', { bio: 'Local bio' }, 1)
    expect(mod.readCachedOwnProfileSync('u1')).toEqual({
      displayName: 'Alice',
      bio: 'Local bio',
      website: 'https://alice.example',
      banner: null,
    })
  })

  it('reads cached contributor overviews', () => {
    expect(mod.readCachedContributorSync('Alice')).toBeNull()
    const overview = { username: 'alice', mergedPrs: 2 }
    setCache('profile:contributor:alice', [overview])
    expect(mod.readCachedContributorSync(' @ALICE ')).toBe(overview)
  })
})

describe('cache writes', () => {
  it('writes public profiles directly or with a pending local patch', async () => {
    const profile = publicProfile()
    await expect(mod.writeCachedPublicProfile(profile as never)).resolves.toEqual(profile)
    expect(mocks.caches.get('profile:public:alice')).toEqual([profile])

    seedPending('u1', { displayName: 'Patched' }, 1)
    await expect(mod.writeCachedPublicProfile(profile as never)).resolves.toEqual({
      ...profile,
      displayName: 'Patched',
    })
    expect(mocks.caches.get('profile:public:alice')).toEqual([
      { ...profile, displayName: 'Patched' },
    ])
  })

  it('writes own profiles using options, existing cache metadata, and pending patches', async () => {
    const details = {
      displayName: 'Alice',
      bio: 'Bio',
      website: 'https://alice.example',
      banner: null,
    }
    await mod.writeCachedOwnProfile('u1', details)
    let row = mocks.caches.get('profile:own:u1')?.[0] as Record<string, unknown>
    expect(row).toMatchObject({
      userId: 'u1',
      username: null,
      ...details,
    })
    expect(typeof row.updatedAt).toBe('string')

    await mod.writeCachedOwnProfile('u1', details, { username: 'Alice' })
    row = mocks.caches.get('profile:own:u1')?.[0] as Record<string, unknown>
    expect(row.username).toBe('Alice')

    await mod.writeCachedOwnProfile('u1', details)
    row = mocks.caches.get('profile:own:u1')?.[0] as Record<string, unknown>
    expect(row.username).toBe('Alice')

    seedPending('u2', { bio: 'Pending bio' }, 1)
    await expect(
      mod.writeCachedOwnProfile('u2', details, { username: 'Bob' }),
    ).resolves.toEqual({ ...details, bio: 'Pending bio' })
    expect(mocks.caches.get('profile:own:u2')?.[0]).toMatchObject({
      username: 'Bob',
      bio: 'Pending bio',
    })
  })

  it('updates cached profile avatars across public cache entries', async () => {
    await mod.updateCachedProfileAvatar('', 'https://new')
    expect(mocks.writeCache).not.toHaveBeenCalled()

    setCache('profile:public:alice', [publicProfile()])
    setCache('profile:public:other', [
      publicProfile({ username: 'other', userId: 'u2', avatarUrl: 'https://old' }),
    ])
    setCache('profile:public:alias', [
      publicProfile({ username: 'alias', avatarUrl: 'https://old-alias' }),
    ])
    setCache('profile:public:same', [publicProfile({ avatarUrl: 'https://new' })])
    setCache('profile:public:wrong', [
      publicProfile({ username: 'wrong', userId: 'u9', avatarUrl: 'https://old' }),
    ])
    setCache('profile:public:empty', [])
    setCache('profile:own:u1', [ownCacheRow()])

    await mod.updateCachedProfileAvatar('u1', 'https://new', { username: ' @Alice ' })
    expect(mocks.caches.get('profile:public:alice')).toEqual([
      { ...publicProfile(), avatarUrl: 'https://new' },
    ])
    expect(mocks.caches.get('profile:public:alias')).toEqual([
      { ...publicProfile({ username: 'alias' }), avatarUrl: 'https://new' },
    ])
    expect(mocks.caches.get('profile:public:other')).toEqual([
      publicProfile({ username: 'other', userId: 'u2', avatarUrl: 'https://old' }),
    ])
    expect(mocks.caches.get('profile:public:wrong')).toEqual([
      publicProfile({ username: 'wrong', userId: 'u9', avatarUrl: 'https://old' }),
    ])
    expect(mocks.caches.get('profile:own:u1')).toEqual([ownCacheRow()])
  })

  it('handles avatar updates without a username or primary match and updates other rows', async () => {
    setCache('profile:public:alias', [
      { ...publicProfile({ username: 'alias' }), avatarUrl: undefined },
    ])
    await mod.updateCachedProfileAvatar('u1', null)
    expect(mocks.caches.get('profile:public:alias')).toEqual([
      { ...publicProfile({ username: 'alias' }), avatarUrl: undefined },
    ])

    setCache('profile:public:alice', [publicProfile({ userId: 'other', avatarUrl: 'x' })])
    mocks.writeCache.mockClear()
    await mod.updateCachedProfileAvatar('u1', null, { username: 'alice' })
    expect(mocks.writeCache).not.toHaveBeenCalled()
  })

  it('writes contributor overviews to own and username caches', async () => {
    const overview = { username: 'alice', mergedPrs: 3 }
    await mod.writeCachedContributor(' @Alice ', overview as never)
    expect(mocks.caches.get('profile:contributor:alice')).toEqual([overview])

    await mod.writeCachedOwnContributor('', overview as never)
    expect(mocks.caches.has('profile:contributor:own:')).toBe(false)

    await mod.writeCachedOwnContributor('u1', overview as never, { username: 'alice' })
    expect(mocks.caches.get('profile:contributor:own:u1')).toEqual([overview])
    expect(mocks.caches.get('profile:contributor:alice')).toEqual([overview])

    mocks.writeCache.mockClear()
    await mod.writeCachedOwnContributor('u2', overview as never)
    expect(mocks.writeCache).toHaveBeenCalledTimes(1)
  })
})

describe('local profile patches', () => {
  it('saves pending patches, updates own and public caches, and merges earlier pending data', async () => {
    await expect(mod.saveProfilePatchLocally('', { bio: 'x' })).resolves.toBeNull()

    const result = await mod.saveProfilePatchLocally('u1', {
      displayName: '  New Name  ',
      bio: '  New bio  ',
    })
    expect(result).toEqual({
      ...EMPTY_DETAILS,
      displayName: 'New Name',
      bio: 'New bio',
    })
    expect(mocks.caches.get('profile:own:u1')?.[0]).toMatchObject({
      userId: 'u1',
      username: null,
      displayName: 'New Name',
      bio: 'New bio',
      website: null,
      banner: null,
    })
    const pending = mocks.caches.get('profile:pending:u1')?.[0] as {
      id: string
      patch: Record<string, unknown>
      at: number
    }
    expect(pending.id).toBe('u1')
    expect(pending.patch).toEqual({
      displayName: '  New Name  ',
      bio: '  New bio  ',
    })

    const firstAt = pending.at
    setCache('profile:pending:u1', [{ ...pending, at: 9999999999999 }])
    const merged = await mod.saveProfilePatchLocally(
      'u1',
      { website: 'https://new.example' },
      { username: 'Alice' },
    )
    expect(merged).toEqual({
      displayName: 'New Name',
      bio: 'New bio',
      website: 'https://new.example',
      banner: null,
    })
    expect((mocks.caches.get('profile:own:u1')?.[0] as Record<string, unknown>).username).toBe(
      'Alice',
    )
    const second = mocks.caches.get('profile:pending:u1')?.[0] as {
      patch: Record<string, unknown>
      at: number
    }
    expect(second.patch).toEqual({
      displayName: '  New Name  ',
      bio: '  New bio  ',
      website: 'https://new.example',
    })
    expect(second.at).toBe(10000000000000)
    expect(second.at).toBeGreaterThan(firstAt)
  })

  it('patches existing public caches for the user without clobbering unrelated entries', async () => {
    setCache('profile:own:u1', [ownCacheRow()])
    setCache('profile:public:alice', [publicProfile()])
    setCache('profile:public:alias', [publicProfile({ username: 'alias' })])
    setCache('profile:public:other', [
      publicProfile({ username: 'other', userId: 'u2' }),
    ])
    setCache('profile:public:empty', [])
    setCache('profile:own:u9', [ownCacheRow({ userId: 'u9' })])

    const next = await mod.saveProfilePatchLocally(
      'u1',
      { bio: 'Updated bio' },
      { username: 'alice' },
    )
    expect(next).toEqual({
      displayName: 'Alice',
      bio: 'Updated bio',
      website: 'https://alice.example',
      banner: null,
    })
    expect(mocks.caches.get('profile:public:alice')?.[0]).toMatchObject({
      bio: 'Updated bio',
    })
    expect(mocks.caches.get('profile:public:alias')?.[0]).toMatchObject({
      bio: 'Updated bio',
    })
    expect(mocks.caches.get('profile:public:other')?.[0]).toMatchObject({
      bio: 'Bio',
    })
    expect(mocks.caches.get('profile:public:empty')).toEqual([])
  })

  it('does not patch a primary public cache owned by another user or absent', async () => {
    setCache('profile:public:alice', [publicProfile({ userId: 'u2' })])
    await mod.saveProfilePatchLocally(
      'u1',
      { bio: 'Updated' },
      { username: 'alice' },
    )
    expect(mocks.caches.get('profile:public:alice')?.[0]).toEqual(
      publicProfile({ userId: 'u2' }),
    )
  })
})

describe('pending state and flushing', () => {
  it('reports pending patches only when the patch has fields', () => {
    expect(mod.hasPendingProfilePatchSync('u1')).toBe(false)
    seedPending('u1', {}, 1)
    expect(mod.hasPendingProfilePatchSync('u1')).toBe(false)
    seedPending('u1', { bio: 'x' }, 1)
    expect(mod.hasPendingProfilePatchSync('u1')).toBe(true)
  })

  it('returns early in non-browser environments or for empty user ids', async () => {
    vi.stubGlobal('window', undefined)
    await expect(mod.flushPendingProfilePatch('u1')).resolves.toBeUndefined()
    vi.unstubAllGlobals()
    Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => online })
    await expect(mod.flushPendingProfilePatch('')).resolves.toBeUndefined()
  })

  it('clears known pending state when nothing is queued', async () => {
    await mod.flushPendingProfilePatch('u1')
    expect(mocks.updateProfileDetails).not.toHaveBeenCalled()

    seedPending('u2', {}, 1)
    await mod.flushPendingProfilePatch('u2')
    expect(mocks.updateProfileDetails).not.toHaveBeenCalled()
  })

  it('flushes a pending patch, clears the pending entry, and emits a sync event', async () => {
    seedPending('u1', { displayName: 'Synced' }, 1)
    const events: unknown[] = []
    const listener = (event: Event) => events.push((event as CustomEvent).detail)
    window.addEventListener('kylrix-profile-synced', listener)
    try {
      await mod.flushPendingProfilePatch('u1')
    } finally {
      window.removeEventListener('kylrix-profile-synced', listener)
    }
    expect(mocks.updateProfileDetails).toHaveBeenCalledWith({
      data: { displayName: 'Synced' },
    })
    expect(mocks.caches.get('profile:pending:u1')).toEqual([])
    expect(events).toEqual([{ userId: 'u1' }])
    expect(mod.hasPendingProfilePatchSync('u1')).toBe(false)
  })

  it('dedupes concurrent flushes for the same user', async () => {
    seedPending('u1', { bio: 'x' }, 1)
    let resolveUpdate: (() => void) | null = null
    mocks.updateProfileDetails.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          resolveUpdate = resolve
        }),
    )
    const first = mod.flushPendingProfilePatch('u1')
    const second = mod.flushPendingProfilePatch('u1')
    await vi.waitFor(() => expect(mocks.updateProfileDetails).toHaveBeenCalledTimes(1))
    resolveUpdate?.()
    await Promise.all([first, second])
    expect(mocks.updateProfileDetails).toHaveBeenCalledTimes(1)
  })

  it('loops when a newer patch arrives while a flush is in flight', async () => {
    seedPending('u1', { bio: 'first' }, 1)
    let calls = 0
    mocks.updateProfileDetails.mockImplementation(async () => {
      calls += 1
      if (calls === 1) {
        seedPending('u1', { bio: 'second' }, 2)
      }
    })
    await mod.flushPendingProfilePatch('u1')
    expect(mocks.updateProfileDetails).toHaveBeenCalledTimes(2)
    expect(mocks.updateProfileDetails).toHaveBeenNthCalledWith(1, {
      data: { bio: 'first' },
    })
    expect(mocks.updateProfileDetails).toHaveBeenNthCalledWith(2, {
      data: { bio: 'second' },
    })
    expect(mocks.caches.get('profile:pending:u1')).toEqual([])
  })

  it('stops retrying when every attempt leaves a newer pending patch', async () => {
    seedPending('u1', { bio: 'start' }, 1)
    let calls = 0
    mocks.updateProfileDetails.mockImplementation(async () => {
      calls += 1
      seedPending('u1', { bio: `attempt-${calls}` }, calls + 1)
    })
    await mod.flushPendingProfilePatch('u1')
    expect(mocks.updateProfileDetails).toHaveBeenCalledTimes(4)
    expect(mocks.caches.get('profile:pending:u1')?.[0]).toMatchObject({ at: 5 })
  })

  it('returns without updating while offline', async () => {
    online = false
    seedPending('u1', { bio: 'x' }, 1)
    await mod.flushPendingProfilePatch('u1')
    expect(mocks.updateProfileDetails).not.toHaveBeenCalled()
  })

  it('schedules retries with backoff and flushes again when the timer fires', async () => {
    vi.useFakeTimers()
    seedPending('u1', { bio: 'x' }, 1)
    mocks.updateProfileDetails
      .mockRejectedValueOnce(new Error('fail'))
      .mockResolvedValueOnce(undefined)
    await mod.flushPendingProfilePatch('u1')
    expect(mocks.updateProfileDetails).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(500)
    expect(mocks.updateProfileDetails).toHaveBeenCalledTimes(2)
    expect(mocks.caches.get('profile:pending:u1')).toEqual([])
  })

  it('does not schedule a retry when a flush fails offline', async () => {
    online = false
    seedPending('u1', { bio: 'x' }, 1)
    await mod.flushPendingProfilePatch('u1')
    expect(mocks.updateProfileDetails).not.toHaveBeenCalled()

    online = true
    mocks.updateProfileDetails.mockRejectedValueOnce(new Error('fail'))
    await mod.flushPendingProfilePatch('u1')
    expect(mocks.updateProfileDetails).toHaveBeenCalledTimes(1)
  })

  it('skips scheduled retries that fire while offline and resumes on online events', async () => {
    vi.useFakeTimers()
    seedPending('u1', { bio: 'x' }, 1)
    mocks.updateProfileDetails
      .mockRejectedValueOnce(new Error('fail'))
      .mockResolvedValueOnce(undefined)
    await mod.flushPendingProfilePatch('u1')
    online = false
    await vi.advanceTimersByTimeAsync(500)
    expect(mocks.updateProfileDetails).toHaveBeenCalledTimes(1)
    online = true
    dispatchWindow('online')
    await vi.advanceTimersByTimeAsync(0)
    expect(mocks.updateProfileDetails).toHaveBeenCalledTimes(2)
  })

  it('installs sync listeners once and flushes known users on online and visible events', async () => {
    vi.useFakeTimers()
    seedPending('u1', { bio: 'x' }, 1)
    mocks.updateProfileDetails.mockRejectedValueOnce(new Error('fail'))
    await mod.flushPendingProfilePatch('u1')
    expect(mocks.updateProfileDetails).toHaveBeenCalledTimes(1)

    // Installing again must not duplicate listeners.
    mod.installProfileSyncListeners()
    mod.installProfileSyncListeners()

    visibility = 'hidden'
    dispatchDocument('visibilitychange')
    expect(mocks.updateProfileDetails).toHaveBeenCalledTimes(1)

    visibility = 'visible'
    mocks.updateProfileDetails.mockResolvedValueOnce(undefined)
    dispatchDocument('visibilitychange')
    await vi.advanceTimersByTimeAsync(0)
    expect(mocks.updateProfileDetails).toHaveBeenCalledTimes(2)

    seedPending('u2', { bio: 'y' }, 1)
    mocks.updateProfileDetails.mockRejectedValueOnce(new Error('fail'))
    await mod.flushPendingProfilePatch('u2')
    mocks.updateProfileDetails.mockResolvedValueOnce(undefined)
    dispatchWindow('online')
    await vi.advanceTimersByTimeAsync(0)
    expect(mocks.updateProfileDetails).toHaveBeenCalledTimes(4)
  })

  it('handles non-browser scheduling safely', async () => {
    vi.useFakeTimers()
    seedPending('u1', { bio: 'x' }, 1)
    mocks.updateProfileDetails.mockRejectedValueOnce(new Error('fail'))
    await mod.flushPendingProfilePatch('u1')
    vi.stubGlobal('navigator', undefined)
    await vi.advanceTimersByTimeAsync(500)
    expect(mocks.updateProfileDetails).toHaveBeenCalledTimes(2)
  })
})

describe('retry guards and avatar fallbacks', () => {
  it('handles primary public cache rows with missing avatar fields', async () => {
    setCache('profile:public:alice', [{ ...publicProfile(), avatarUrl: undefined }])
    await mod.updateCachedProfileAvatar('u1', null, { username: 'alice' })
    expect(mocks.writeCache).not.toHaveBeenCalled()
  })

  it('handles window removal while clearing pending state', async () => {
    let resolveRead: ((value: unknown) => void) | undefined
    mocks.readCacheEntry.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveRead = resolve
        }),
    )
    const flush = mod.flushPendingProfilePatch('u-windowless')
    await vi.waitFor(() => expect(resolveRead).toBeDefined())
    vi.stubGlobal('window', undefined)
    resolveRead?.(null)
    await flush
    vi.unstubAllGlobals()
  })

  it('handles window removal while scheduling a retry', async () => {
    seedPending('u-win-retry', { bio: 'x' }, 1)
    let rejectUpdate: ((error: unknown) => void) | undefined
    mocks.updateProfileDetails.mockImplementationOnce(
      () =>
        new Promise((_resolve, reject) => {
          rejectUpdate = reject
        }),
    )
    const flush = mod.flushPendingProfilePatch('u-win-retry')
    await vi.waitFor(() => expect(rejectUpdate).toBeDefined())
    vi.stubGlobal('window', undefined)
    rejectUpdate?.(new Error('fail'))
    await flush
    vi.unstubAllGlobals()
  })

  it('does not schedule a retry when failure happens while offline', async () => {
    seedPending('u-offline-fail', { bio: 'x' }, 1)
    let rejectUpdate: ((error: unknown) => void) | undefined
    mocks.updateProfileDetails.mockImplementationOnce(
      () =>
        new Promise((_resolve, reject) => {
          rejectUpdate = reject
        }),
    )
    const flush = mod.flushPendingProfilePatch('u-offline-fail')
    await vi.waitFor(() => expect(rejectUpdate).toBeDefined())
    online = false
    rejectUpdate?.(new Error('fail'))
    await flush
    online = true
  })

  it('keeps one retry timer per user when failures repeat', async () => {
    vi.useFakeTimers()
    seedPending('u-dup-retry', { bio: 'x' }, 1)
    mocks.updateProfileDetails.mockRejectedValue(new Error('fail'))
    await mod.flushPendingProfilePatch('u-dup-retry')
    await mod.flushPendingProfilePatch('u-dup-retry')
    expect(mocks.updateProfileDetails).toHaveBeenCalledTimes(2)
  })
})
