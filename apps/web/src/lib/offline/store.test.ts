// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

type Rows = Map<string, unknown>
type FakeStore = { keyPath: string; rows: Rows }

type FakeRequest = {
  result?: unknown
  onsuccess?: (() => void) | null
  onerror?: (() => void) | null
  onblocked?: (() => void) | null
}

type TxEvent = 'complete' | 'error' | 'abort'

const idbState = vi.hoisted(() => ({
  dbs: new Map<string, FakeDb>(),
  preexistingStores: new Set<string>(),
  openError: false,
  throwOpen: false,
  deleteMode: 'success' as 'success' | 'error' | 'blocked' | 'throw' | 'hang' | 'double',
  closeThrows: false,
  throwTransaction: false,
  nextTxEvent: null as { store?: string; mode?: string; event: 'error' | 'abort' } | null,
  throwTxForStore: null as { store?: string; mode?: string } | null,
  nextRequestError: null as { store?: string; method?: string } | null,
  nextRequestThrow: null as { store?: string; method?: string } | null,
  getAllOverrides: new Map<string, unknown>(),
  getAllKeysOverrides: new Map<string, unknown[]>(),
  createdDbs: [] as FakeDb[],
}))

type FakeDb = {
  stores: Map<string, FakeStore>
  closed: boolean
  onversionchange: (() => void) | null
  objectStoreNames: { contains: (name: string) => boolean }
  createObjectStore: (name: string, options: { keyPath: string }) => FakeStore
  transaction: (storeName: string, mode: string) => unknown
  close: () => void
  triggerVersionChange: () => void
}

function createFakeDb(): FakeDb {
  const db: FakeDb = {
    stores: new Map(),
    closed: false,
    onversionchange: null,
    objectStoreNames: {
      contains: (name: string) => db.stores.has(name),
    },
    createObjectStore: (name: string, options: { keyPath: string }) => {
      const store: FakeStore = { keyPath: options.keyPath, rows: new Map() }
      db.stores.set(name, store)
      return store
    },
    transaction: (storeName: string, mode: string) => {
      const throwRule = idbState.throwTxForStore
      if (
        idbState.throwTransaction ||
        (throwRule &&
          (!throwRule.store || throwRule.store === storeName) &&
          (!throwRule.mode || throwRule.mode === mode))
      ) {
        if (throwRule) idbState.throwTxForStore = null
        throw new Error('transaction failed')
      }
      const store = db.stores.get(storeName)
      if (!store) throw new Error(`missing store ${storeName}`)
      let pending = 0
      let finished = false
      const tx: Record<string, unknown> = {
        oncomplete: null,
        onerror: null,
        onabort: null,
      }
      const finish = () => {
        if (finished) return
        finished = true
        const event = idbState.nextTxEvent
        if (
          event &&
          (!event.store || event.store === storeName) &&
          (!event.mode || event.mode === mode)
        ) {
          idbState.nextTxEvent = null
          if (event.event === 'error') (tx.onerror as (() => void) | null)?.()
          else (tx.onabort as (() => void) | null)?.()
        } else {
          ;(tx.oncomplete as (() => void) | null)?.()
        }
      }
      const run = (method: string, request: FakeRequest, execute: () => void) => {
        pending += 1
        queueMicrotask(() => {
          if (idbState.nextRequestError && (!idbState.nextRequestError.store || idbState.nextRequestError.store === storeName) && (!idbState.nextRequestError.method || idbState.nextRequestError.method === method)) {
            idbState.nextRequestError = null
            request.onerror?.()
          } else {
            execute()
            request.onsuccess?.()
          }
          pending -= 1
          if (pending === 0) queueMicrotask(finish)
        })
      }
      const maybeThrowRequest = (method: string) => {
        const cfg = idbState.nextRequestThrow
        if (cfg && (!cfg.store || cfg.store === storeName) && (!cfg.method || cfg.method === method)) {
          idbState.nextRequestThrow = null
          throw new Error('request failed')
        }
      }
      tx.objectStore = () => ({
        put: (value: Record<string, unknown>) => {
          maybeThrowRequest('put')
          const request: FakeRequest = {}
          run('put', request, () => {
            store.rows.set(String(value[store.keyPath]), value)
            request.result = String(value[store.keyPath])
          })
          return request
        },
        delete: (key: string) => {
          maybeThrowRequest('delete')
          const request: FakeRequest = {}
          run('delete', request, () => {
            store.rows.delete(key)
          })
          return request
        },
        get: (key: string) => {
          maybeThrowRequest('get')
          const request: FakeRequest = {}
          run('get', request, () => {
            request.result = store.rows.get(key)
          })
          return request
        },
        getAll: () => {
          maybeThrowRequest('getAll')
          const request: FakeRequest = {}
          run('getAll', request, () => {
            if (idbState.getAllOverrides.has(storeName)) {
              request.result = idbState.getAllOverrides.get(storeName)
              idbState.getAllOverrides.delete(storeName)
            } else {
              request.result = [...store.rows.values()]
            }
          })
          return request
        },
        getAllKeys: () => {
          maybeThrowRequest('getAllKeys')
          const request: FakeRequest = {}
          run('getAllKeys', request, () => {
            if (idbState.getAllKeysOverrides.has(storeName)) {
              request.result = idbState.getAllKeysOverrides.get(storeName)
              idbState.getAllKeysOverrides.delete(storeName)
            } else {
              request.result = [...store.rows.keys()]
            }
          })
          return request
        },
      })
      return tx
    },
    close: () => {
      if (idbState.closeThrows) throw new Error('close failed')
      db.closed = true
    },
    triggerVersionChange: () => {
      ;(db.onversionchange as (() => void) | null)?.()
    },
  }
  idbState.createdDbs.push(db)
  return db
}

const fakeIndexedDB = {
  open: (_name: string, _version?: number) => {
    if (idbState.throwOpen) throw new Error('open failed')
    const request: FakeRequest = {}
    queueMicrotask(() => {
      if (idbState.openError) {
        request.onerror?.()
        return
      }
      let db = idbState.dbs.get(_name)
      const isNew = !db
      if (!db) {
        db = createFakeDb()
        for (const name of idbState.preexistingStores) {
          db.createObjectStore(name, { keyPath: 'id' })
        }
        idbState.dbs.set(_name, db)
      }
      request.result = db
      if (isNew) {
        ;(request as { onupgradeneeded?: (() => void) | null }).onupgradeneeded?.()
      }
      request.onsuccess?.()
    })
    return request
  },
  deleteDatabase: (name: string) => {
    if (idbState.deleteMode === 'throw') throw new Error('delete failed')
    const request: FakeRequest = {}
    queueMicrotask(() => {
      if (idbState.deleteMode === 'error') {
        request.onerror?.()
      } else if (idbState.deleteMode === 'blocked') {
        request.onblocked?.()
      } else if (idbState.deleteMode === 'double') {
        idbState.dbs.delete(name)
        request.onsuccess?.()
        request.onerror?.()
      } else if (idbState.deleteMode === 'success') {
        idbState.dbs.delete(name)
        request.onsuccess?.()
      }
    })
    return request
  },
}

class FakeBroadcastChannel {
  static instances: FakeBroadcastChannel[] = []
  name: string
  listeners = new Set<(event: MessageEvent) => void>()
  posted: unknown[] = []
  postMessageThrows = false
  closeThrows = false
  closed = false
  constructor(name: string) {
    this.name = name
    FakeBroadcastChannel.instances.push(this)
  }
  addEventListener(type: string, listener: (event: MessageEvent) => void) {
    if (type === 'message') this.listeners.add(listener)
  }
  removeEventListener(type: string, listener: (event: MessageEvent) => void) {
    if (type === 'message') this.listeners.delete(listener)
  }
  postMessage(detail: unknown) {
    if (this.postMessageThrows) throw new Error('post failed')
    this.posted.push(detail)
  }
  close() {
    if (this.closeThrows) throw new Error('close failed')
    this.closed = true
  }
  emit(data: unknown) {
    const event = { data } as MessageEvent
    for (const listener of [...this.listeners]) listener(event)
  }
}

const RUNTIME_KEY = Symbol.for('kylrix.local-change-runtime')

function resetIdb() {
  idbState.dbs.clear()
  idbState.preexistingStores.clear()
  idbState.openError = false
  idbState.throwOpen = false
  idbState.deleteMode = 'success'
  idbState.closeThrows = false
  idbState.throwTransaction = false
  idbState.nextTxEvent = null
  idbState.throwTxForStore = null
  idbState.nextRequestError = null
  idbState.nextRequestThrow = null
  idbState.getAllOverrides.clear()
  idbState.getAllKeysOverrides.clear()
  idbState.createdDbs = []
}

function clearRuntime() {
  delete (globalThis as Record<PropertyKey, unknown>)[RUNTIME_KEY]
}

function getRuntime() {
  return (globalThis as Record<PropertyKey, { storeMemories: Map<string, Map<string, Record<string, unknown>>>; memoryCache: Map<string, unknown>; targets: Map<string, { records: Map<string, unknown>; removed: Set<string>; keyOf: (record: unknown) => string }>; channel: FakeBroadcastChannel | null; onMessage: unknown }>)[RUNTIME_KEY]
}

function seedDisk(storeName: string, rows: Array<Record<string, unknown>>, keyPath = 'id') {
  let db = idbState.dbs.get('kylrix-local')
  if (!db) {
    db = createFakeDb()
    idbState.dbs.set('kylrix-local', db)
  }
  let store = db.stores.get(storeName)
  if (!store) {
    store = { keyPath, rows: new Map() }
    db.stores.set(storeName, store)
  }
  for (const row of rows) store.rows.set(String(row[keyPath]), row)
}

function seedStoreRows(storeName: string, pairs: Array<[string, unknown]>, keyPath = 'id') {
  let db = idbState.dbs.get('kylrix-local')
  if (!db) {
    db = createFakeDb()
    idbState.dbs.set('kylrix-local', db)
  }
  let store = db.stores.get(storeName)
  if (!store) {
    store = { keyPath, rows: new Map() }
    db.stores.set(storeName, store)
  }
  for (const [key, value] of pairs) store.rows.set(key, value)
}

let mod: typeof import('./store')

async function loadStore() {
  vi.resetModules()
  clearRuntime()
  FakeBroadcastChannel.instances = []
  mod = await import('./store')
  return mod
}

beforeEach(() => {
  vi.restoreAllMocks()
  window.localStorage.clear()
  window.sessionStorage.clear()
  resetIdb()
  clearRuntime()
  FakeBroadcastChannel.instances = []
  vi.stubGlobal('indexedDB', fakeIndexedDB)
  vi.stubGlobal('BroadcastChannel', FakeBroadcastChannel)
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  window.localStorage.clear()
  window.sessionStorage.clear()
  clearRuntime()
  FakeBroadcastChannel.instances = []
})

describe('local change runtime and subscriptions', () => {
  it('initializes runtime, broadcasts changes, applies cross-tab updates, and cleans up', async () => {
    const moduleA = await loadStore()
    // Reloading reuses the global runtime instead of recreating it.
    vi.resetModules()
    const moduleB = await import('./store')
    expect(moduleB.listLocalStoreSync('ideas')).toEqual([])
    expect(moduleB.getLocalStoreRecordSync('ideas', 'missing')).toBeNull()

    const store = moduleA.createLocalStore<{ id: string; title?: string }>('ideas')
    const listener = vi.fn()
    const unsubscribe = moduleA.subscribeLocalChanges(listener)
    const channel = FakeBroadcastChannel.instances.at(-1)!
    // A second import while a channel exists keeps it.
    expect(channel.name).toBe('kylrix-local-change')

    await store.save({ id: 'i1', title: 'First' })
    expect(listener).toHaveBeenCalledWith({
      store: 'ideas',
      id: 'i1',
      record: { id: 'i1', title: 'First' },
    })
    expect(channel.posted.at(-1)).toEqual({
      store: 'ideas',
      id: 'i1',
      record: { id: 'i1', title: 'First' },
    })
    expect(moduleA.listLocalStoreSync<{ id: string }>('ideas')).toEqual([{ id: 'i1', title: 'First' }])
    expect(moduleA.getLocalStoreRecordSync('ideas', 'i1')).toEqual({ id: 'i1', title: 'First' })

    // Events without a detail store are ignored by subscribers.
    window.dispatchEvent(new CustomEvent('kylrix-local-change', { detail: {} }))
    expect(listener).toHaveBeenCalledTimes(1)

    // Cross-tab cache upsert, record upsert, removal and deletion.
    const cache = moduleA.normalizeCacheEntry<{ id: string }>({ name: 'ideas', items: [{ id: 'c1' }] })
    channel.emit({ store: 'cache', id: 'ideas', cacheEntry: cache })
    expect(moduleA.readCacheSync('ideas')).toEqual(cache)
    channel.emit(null)
    channel.emit({ store: '' })
    channel.emit({ store: 'cache', id: 'bad', cacheEntry: { name: '' } })
    channel.emit({ store: 'ideas', id: 'i2', record: { id: 'i2', title: 'Remote' } })
    expect(moduleA.getLocalStoreRecordSync('ideas', 'i2')).toEqual({ id: 'i2', title: 'Remote' })
    channel.emit({ store: 'ideas', id: 'i2', removed: true })
    expect(moduleA.getLocalStoreRecordSync('ideas', 'i2')).toBeNull()
    channel.emit({ store: 'ideas', id: 'i1' })
    expect(moduleA.getLocalStoreRecordSync('ideas', 'i1')).toBeNull()
    channel.emit({ store: 'unknown', id: 'x' })

    // Record with missing id deletes by id, non-object record deletes too.
    channel.emit({ store: 'ideas', id: 'i3', record: null })
    channel.emit({ store: 'ideas', id: 'i4', record: {} })

    await store.remove('i1')
    expect(listener).toHaveBeenCalledWith({ store: 'ideas', id: 'i1', removed: true })
    const callsBeforeUnsubscribe = listener.mock.calls.length
    unsubscribe()
    await store.save({ id: 'i9' })
    expect(listener).toHaveBeenCalledTimes(callsBeforeUnsubscribe)
  })

  it('handles missing window and BroadcastChannel APIs', async () => {
    vi.stubGlobal('BroadcastChannel', undefined)
    await loadStore()
    expect(FakeBroadcastChannel.instances).toHaveLength(0)
    expect(mod.subscribeLocalChanges(() => {})()).toBeUndefined()
    const store = mod.createLocalStore<{ id: string }>('ideas')
    await store.save({ id: 'i1' })
    expect(mod.listLocalStoreSync('ideas')).toEqual([{ id: 'i1' }])

    const runtime = getRuntime()
    runtime.channel = {
      postMessage: () => {
        throw new Error('post failed')
      },
    } as unknown as FakeBroadcastChannel
    await store.save({ id: 'i2' })
    expect(mod.listLocalStoreSync('ideas')).toHaveLength(2)

    vi.stubGlobal('window', undefined)
    expect(await mod.ensureAccountTransitionPurge()).toBeUndefined()
    await mod.purgeLocalAccountData()
    expect(mod.subscribeLocalChanges(() => {})()).toBeUndefined()
    await store.save({ id: 'i3' })
    await mod.writeCache('ideas', [{ id: 'c1' }])
    expect(mod.readCacheSync('ideas')).toBeNull()
    await mod.invalidateCacheFreshness('ideas')
    vi.unstubAllGlobals()
    vi.stubGlobal('indexedDB', fakeIndexedDB)
    vi.stubGlobal('BroadcastChannel', FakeBroadcastChannel)
  })

  it('dispatches cross-tab changes without a window', async () => {
    await loadStore()
    const channel = FakeBroadcastChannel.instances[0]
    const store = mod.createLocalStore<{ id: string }>('goals')
    await store.save({ id: 'g1' })
    vi.stubGlobal('window', undefined)
    channel.emit({ store: 'goals', id: 'g2', record: { id: 'g2' } })
    expect(mod.getLocalStoreRecordSync('goals', 'g2')).toEqual({ id: 'g2' })
  })

describe('account transition purge', () => {
  it('clears account-scoped storage when the transition marker exists on import', async () => {
    window.localStorage.setItem('kylrix_account_transition_marker', 'pending')
    window.localStorage.setItem('kylrix_theme_pref', 'dark')
    window.localStorage.setItem('kylrix_active_account_id', 'u1')
    window.localStorage.setItem('other_key', 'drop me')
    window.sessionStorage.setItem('session_key', 'drop too')

    await loadStore()

    expect(window.localStorage.getItem('kylrix_account_transition_marker')).toBe('pending')
    expect(window.localStorage.getItem('kylrix_theme_pref')).toBe('dark')
    expect(window.localStorage.getItem('kylrix_active_account_id')).toBe('u1')
    expect(window.localStorage.getItem('other_key')).toBeNull()
    expect(window.sessionStorage.getItem('session_key')).toBeNull()

    const runtime = getRuntime()
    runtime.memoryCache.set('cached', { name: 'cached', items: [], savedAt: 'x' })
    const ideas = mod.createLocalStore<{ id: string; workspaceId?: string }>('ideas')
    runtime.storeMemories.get('ideas')!.set('i1', { id: 'i1', workspaceId: 'ws1' })
    runtime.targets.get('ideas')!.removed.add('i1')
    void ideas

    await mod.ensureAccountTransitionPurge()

    expect(runtime.memoryCache.size).toBe(0)
    expect(runtime.storeMemories.get('ideas')!.size).toBe(0)
    expect(runtime.targets.get('ideas')!.removed.size).toBe(0)
    expect(window.localStorage.getItem('kylrix_account_transition_marker')).toBeNull()
  })

  it('writes a missing marker during purge and tolerates storage and delete failures', async () => {
    window.localStorage.setItem('kylrix_account_transition_marker', 'pending')
    await loadStore()
    window.localStorage.removeItem('kylrix_account_transition_marker')

    idbState.deleteMode = 'error'
    await expect(mod.ensureAccountTransitionPurge()).resolves.toBeUndefined()
    expect(window.localStorage.getItem('kylrix_account_transition_marker')).toBe('pending')

    idbState.deleteMode = 'blocked'
    await mod.ensureAccountTransitionPurge()
    expect(window.localStorage.getItem('kylrix_account_transition_marker')).toBe('pending')

    idbState.deleteMode = 'throw'
    await mod.ensureAccountTransitionPurge()
    expect(window.localStorage.getItem('kylrix_account_transition_marker')).toBe('pending')

    // A duplicate success/error from a malformed delete request only settles once.
    idbState.deleteMode = 'double'
    await mod.ensureAccountTransitionPurge()
    expect(window.localStorage.getItem('kylrix_account_transition_marker')).toBeNull()
  })

  it('deduplicates concurrent transition purges and times out hung deletes', async () => {
    window.localStorage.setItem('kylrix_account_transition_marker', 'pending')
    await loadStore()
    idbState.deleteMode = 'hang'
    vi.useFakeTimers()

    const first = mod.ensureAccountTransitionPurge()
    const second = mod.ensureAccountTransitionPurge()
    await vi.advanceTimersByTimeAsync(1000)
    await expect(first).resolves.toBeUndefined()
    await expect(second).resolves.toBeUndefined()
    expect(window.localStorage.getItem('kylrix_account_transition_marker')).toBe('pending')

    idbState.deleteMode = 'success'
    await mod.ensureAccountTransitionPurge()
    expect(window.localStorage.getItem('kylrix_account_transition_marker')).toBeNull()
  })

  it('ignores transition purge outside a browser and when no purge is pending', async () => {
    vi.stubGlobal('window', undefined)
    await loadStore()
    await expect(mod.ensureAccountTransitionPurge()).resolves.toBeUndefined()
    await expect(mod.purgeLocalAccountData()).resolves.toBeUndefined()

    vi.unstubAllGlobals()
    vi.stubGlobal('indexedDB', fakeIndexedDB)
    vi.stubGlobal('BroadcastChannel', FakeBroadcastChannel)
    await loadStore()
    await expect(mod.ensureAccountTransitionPurge()).resolves.toBeUndefined()
  })

  it('covers import-time storage failures and marker write failures', async () => {
    window.localStorage.setItem('pending_key', 'x')
    const keySpy = vi.spyOn(Storage.prototype, 'key').mockImplementation(() => {
      throw new Error('key failed')
    })
    const clearSpy = vi.spyOn(Storage.prototype, 'clear').mockImplementation(() => {
      throw new Error('clear failed')
    })
    await loadStore()
    keySpy.mockRestore()
    clearSpy.mockRestore()

    const getItemSpy = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('get failed')
    })
    await loadStore()
    expect(transitionStoredMarker()).toBeNull()
    getItemSpy.mockRestore()

    // Marker read failure falls back to no purge.
    const moduleWithMarker = await loadStoreWithItemThrow()
    expect(moduleWithMarker.listLocalStoreSync('ideas')).toEqual([])
  })

  it('covers marker storage failures during purgeLocalAccountData', async () => {
    await loadStore()
    const getItemSpy = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('get failed')
    })
    const setItemSpy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('set failed')
    })
    await mod.purgeLocalAccountData()
    getItemSpy.mockRestore()
    setItemSpy.mockRestore()
    expect(window.localStorage.getItem('kylrix_account_transition_marker')).toBeNull()

    idbState.deleteMode = 'error'
    await mod.purgeLocalAccountData()
    expect(window.localStorage.getItem('kylrix_account_transition_marker')).toBe('pending')

    const removeSpy = vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
      throw new Error('remove failed')
    })
    idbState.deleteMode = 'success'
    await expect(mod.purgeLocalAccountData()).resolves.toBeUndefined()
    removeSpy.mockRestore()
  })

  it('clears memory records and targets during purgeLocalAccountData', async () => {
    await loadStore()
    const runtime = getRuntime()
    mod.createLocalStore<{ id: string }>('ideas')
    runtime.storeMemories.get('ideas')!.set('i1', { id: 'i1' })
    runtime.targets.get('ideas')!.removed.add('i2')
    runtime.memoryCache.set('cache', { name: 'cache', items: [], savedAt: 's' })

    await mod.purgeLocalAccountData()

    expect(runtime.storeMemories.get('ideas')!.size).toBe(0)
    expect(runtime.targets.get('ideas')!.removed.size).toBe(0)
    expect(runtime.memoryCache.size).toBe(0)
  })

  it('completes account purges when IndexedDB is unavailable', async () => {
    window.localStorage.setItem('kylrix_account_transition_marker', 'pending')
    vi.stubGlobal('indexedDB', undefined)
    await loadStore()
    await mod.ensureAccountTransitionPurge()
    expect(window.localStorage.getItem('kylrix_account_transition_marker')).toBeNull()

    await mod.purgeLocalAccountData()
    expect(window.localStorage.getItem('kylrix_account_transition_marker')).toBeNull()
  })

  it('closes an open database handle during transition purge and swallows close failures', async () => {
    await loadStore()
    for (const closeThrows of [false, true]) {
      idbState.deleteMode = 'error'
      const pendingRead = mod.readCacheEntry('race')
      assertPromiseHandled(pendingRead)
      await mod.purgeLocalAccountData()
      await pendingRead.catch(() => null)

      idbState.deleteMode = 'success'
      idbState.closeThrows = closeThrows
      await mod.ensureAccountTransitionPurge()
      idbState.closeThrows = false
      expect(window.localStorage.getItem('kylrix_account_transition_marker')).toBeNull()
    }
  })

  it('closes open handles and pending connections during account purge', async () => {
    await loadStore()
    const db = idbState.dbs.get('kylrix-local') ?? createFakeDb()
    if (!idbState.dbs.has('kylrix-local')) idbState.dbs.set('kylrix-local', db)
    for (const name of ['ideas', 'cache']) {
      if (!db.stores.has(name)) db.createObjectStore(name, { keyPath: name === 'cache' ? 'name' : 'id' })
    }

    await mod.writeCache('x', [])
    await mod.purgeLocalAccountData()
    expect(db.closed).toBe(true)

    // Close failures on the open handle are swallowed.
    resetIdb()
    await loadStore()
    seedDisk('cache', [], 'name')
    await mod.writeCache('y', [])
    const db2 = idbState.dbs.get('kylrix-local')!
    idbState.closeThrows = true
    idbState.deleteMode = 'success'
    await mod.purgeLocalAccountData()
    expect(db2.closed).toBe(false)

    // Pending connection resolving to a different database with a throwing close.
    resetIdb()
    idbState.closeThrows = true
    await loadStore()
    const pendingRead = mod.readCacheEntry('missing')
    assertPromiseHandled(pendingRead)
    await mod.purgeLocalAccountData()
    await pendingRead.catch(() => null)
    idbState.closeThrows = false

    resetIdb()
    await loadStore()
    const pendingReadClosed = mod.readCacheEntry('missing')
    assertPromiseHandled(pendingReadClosed)
    await mod.purgeLocalAccountData()
    await pendingReadClosed.catch(() => null)
    expect(idbState.createdDbs.some((created) => created.closed)).toBe(true)

    // Pending connection that resolves to null.
    resetIdb()
    idbState.openError = true
    await loadStore()
    const pendingNull = mod.readCacheEntry('missing')
    assertPromiseHandled(pendingNull)
    await mod.purgeLocalAccountData()
    await expect(pendingNull).resolves.toBeNull()

    // Pending connection rejection is swallowed by resetDbConnection.
    resetIdb()
    idbState.throwOpen = true
    await loadStore()
    const pendingReject = mod.readCacheEntry('missing')
    const rejectOutcome = pendingReject.then(
      () => 'resolved',
      () => 'rejected',
    )
    await mod.purgeLocalAccountData()
    await expect(rejectOutcome).resolves.toBe('rejected')
  })
})

function transitionStoredMarker(): string | null {
  try {
    return window.localStorage.getItem('kylrix_account_transition_marker')
  } catch {
    return null
  }
}

function assertPromiseHandled(promise: Promise<unknown>) {
  void promise.catch(() => undefined)
}

async function loadStoreWithItemThrow() {
  window.localStorage.setItem('kylrix_account_transition_marker', 'pending')
  const spy = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
    throw new Error('get failed')
  })
  try {
    return await loadStore()
  } finally {
    spy.mockRestore()
  }
}

describe('local stores', () => {
  it('loads disk rows, preserves memory rows, skips tombstones, and reports request errors', async () => {
    await loadStore()
    seedDisk('ideas', [
      { id: 'd1', title: 'disk' },
      { id: 'existing', title: 'disk' },
    ])
    const store = mod.createLocalStore<{ id: string; title?: string }>('ideas')
    await store.save({ id: 'existing', title: 'memory' })
    seedDisk('ideas', [
      { id: 'existing', title: 'disk-new' },
      { id: 'd1', title: 'disk' },
    ])

    const [first, second] = await Promise.all([store.list(), store.list()])
    expect(first).toEqual([
      { id: 'existing', title: 'memory' },
      { id: 'd1', title: 'disk' },
    ])
    expect(second).toEqual(first)
    expect(await store.list()).toEqual(first)

    // Tombstoned rows are not resurrected while loading.
    seedDisk('goals', [{ id: 'gone' }, { id: 'ok' }])
    const goals = mod.createLocalStore<{ id: string }>('goals')
    await goals.remove('gone')
    seedDisk('goals', [{ id: 'gone' }, { id: 'ok' }])
    idbState.nextRequestError = { store: 'goals', method: 'getAll' }
    expect(await goals.list()).toEqual([])

    // Request failure resolves to an empty disk page.
    seedDisk('events', [{ id: 'e1' }])
    const events = mod.createLocalStore<{ id: string }>('events')
    idbState.nextRequestError = { store: 'events', method: 'getAll' }
    expect(await events.list()).toEqual([])
  })

  it('supports custom keyOf functions and cross-tab updates keyed by it', async () => {
    await loadStore()
    const pending = mod.createLocalStore<{ id: string; key: string }>('pending', (record) => record.key)
    await pending.save({ id: 'id1', key: 'k1' })
    expect(mod.listLocalStoreSync('pending')).toEqual([{ id: 'id1', key: 'k1' }])

    const channel = FakeBroadcastChannel.instances[0]
    channel.emit({ store: 'pending', id: 'id2', record: { id: 'id2', key: 'k2' } })
    expect(mod.listLocalStoreSync('pending')).toEqual([
      { id: 'id1', key: 'k1' },
      { id: 'id2', key: 'k2' },
    ])
    const runtime = getRuntime()
    runtime.targets.get('pending')?.keyOf({ id: 'id3', key: 'k3' })
  })

  it('continues without IndexedDB for local stores', async () => {
    await loadStore()
    vi.stubGlobal('indexedDB', undefined)
    const store = mod.createLocalStore<{ id: string }>('ideas')
    await store.save({ id: 'i1' })
    expect(await store.list()).toEqual([{ id: 'i1' }])
    await store.remove('i1')
    expect(await store.list()).toEqual([])
  })

  it('resolves store writes on transaction complete, error, and abort', async () => {
    await loadStore()
    seedDisk('ideas', [])
    const store = mod.createLocalStore<{ id: string }>('ideas')
    await store.save({ id: 's1' })
    idbState.nextTxEvent = { store: 'ideas', mode: 'readwrite', event: 'error' }
    await store.save({ id: 's2' })
    idbState.nextTxEvent = { store: 'ideas', mode: 'readwrite', event: 'abort' }
    await store.save({ id: 's3' })
    idbState.nextTxEvent = { store: 'ideas', mode: 'readwrite', event: 'error' }
    await store.remove('s1')
    idbState.nextTxEvent = { store: 'ideas', mode: 'readwrite', event: 'abort' }
    await store.remove('s2')
    await store.remove('s3')
    expect(await store.list()).toEqual([])
  })

  it('opens and upgrades the database, handles version changes, and reuses connections', async () => {
    await loadStore()
    idbState.preexistingStores.add('ideas')
    const firstHydration = mod.hydrateOfflineMemory()
    const secondHydration = mod.hydrateOfflineMemory()
    expect(secondHydration).toBe(firstHydration)
    await firstHydration

    const db = idbState.dbs.get('kylrix-local')!
    expect(db.stores.has('ideas')).toBe(true)
    expect(db.stores.has('cache')).toBe(true)

    // Reuse cached dbPromise on a second open.
    await mod.readCacheEntry('missing')

    idbState.closeThrows = true
    db.triggerVersionChange()
    expect(db.closed).toBe(false)
    idbState.closeThrows = false
    db.triggerVersionChange()
    expect(db.closed).toBe(true)
    // A later versionchange for a stale db does not clear a new handle.
    db.triggerVersionChange()
  })

  it('resets failed open attempts and returns null when open fails', async () => {
    await loadStore()
    idbState.openError = true
    await expect(mod.readCacheEntry('missing')).resolves.toBeNull()
    expect(idbState.dbs.has('kylrix-local')).toBe(false)

    idbState.openError = false
    await expect(mod.readCacheEntry('missing')).resolves.toBeNull()
    expect(idbState.dbs.has('kylrix-local')).toBe(true)

    resetIdb()
    await loadStore()
    idbState.throwOpen = true
    await expect(mod.hydrateOfflineMemory()).resolves.toBeUndefined()
    idbState.throwOpen = false
    await mod.hydrateOfflineMemory()
    expect(idbState.dbs.has('kylrix-local')).toBe(true)
  })

  it('returns null from openDb when the transition purge fails', async () => {
    window.localStorage.setItem('kylrix_account_transition_marker', 'pending')
    idbState.deleteMode = 'error'
    await loadStore()
    await mod.hydrateOfflineMemory()
    expect(idbState.dbs.has('kylrix-local')).toBe(false)

    idbState.deleteMode = 'success'
    await mod.writeCache('ideas', [{ id: 'c1' }])
    expect(idbState.dbs.has('kylrix-local')).toBe(true)
    expect(window.localStorage.getItem('kylrix_account_transition_marker')).toBeNull()
  })

  it('returns empty caches and no db outside IndexedDB', async () => {
    await loadStore()
    vi.stubGlobal('indexedDB', undefined)
    expect(await mod.readCache('missing')).toEqual([])
    expect(await mod.readCacheEntry('missing')).toBeNull()
    expect(await mod.listCacheKeys('')).toEqual([])
  })
})

describe('cache storage', () => {
  it('normalizes cache entries and lists caches with optional prefixes', async () => {
    await loadStore()
    expect(mod.normalizeCacheEntry(null)).toBeNull()
    expect(mod.normalizeCacheEntry('x')).toBeNull()
    expect(mod.normalizeCacheEntry({})).toBeNull()
    expect(mod.normalizeCacheEntry({ name: '' })).toBeNull()
    expect(mod.normalizeCacheEntry({ name: 'a', items: 'bad', savedAt: '' })).toEqual({
      name: 'a',
      items: [],
      savedAt: new Date(0).toISOString(),
    })
    expect(mod.normalizeCacheEntry({ name: 'a', items: [1], savedAt: 'now' })).toEqual({
      name: 'a',
      items: [1],
      savedAt: 'now',
    })
    expect(mod.readCacheSync('missing')).toBeNull()
    expect(mod.listCacheSync()).toEqual([])

    vi.stubGlobal('indexedDB', undefined)
    const listener = vi.fn()
    const unsubscribe = mod.subscribeLocalChanges(listener)
    await mod.writeCache('alpha', [{ id: '1' }])
    await mod.writeCache('beta', [{ id: '2' }])
    expect(mod.listCacheSync().map((entry) => entry.name)).toEqual(['alpha', 'beta'])
    expect(mod.listCacheSync('al').map((entry) => entry.name)).toEqual(['alpha'])
    expect(mod.listCacheSync('zz')).toEqual([])
    expect(mod.readCacheSync<{ id: string }>('alpha')?.items).toEqual([{ id: '1' }])
    await expect(mod.readCacheEntry<{ id: string }>('alpha')).resolves.toMatchObject({
      name: 'alpha',
      items: [{ id: '1' }],
    })
    await mod.invalidateCacheFreshness('alpha')
    expect(mod.readCacheSync('alpha')?.savedAt).toBe(new Date(0).toISOString())
    expect(listener).toHaveBeenCalled()
    unsubscribe()
  })

  it('fingerprints rows, avoids redundant writes, and covers malformed previous entries', async () => {
    await loadStore()
    vi.stubGlobal('indexedDB', undefined)
    const listener = vi.fn()
    mod.subscribeLocalChanges(listener)

    await mod.writeCache('rows', [{ id: '1', kind: 'idea', updatedAt: 'u' }])
    const callsAfterFirst = listener.mock.calls.length
    await mod.writeCache('rows', [{ id: '1', kind: 'idea', updatedAt: 'u' }])
    expect(listener).toHaveBeenCalledTimes(callsAfterFirst)

    await mod.writeCache('rows', [{ id: '2', updatedAt: null, deletedAt: 'd' }])
    await mod.writeCache('rows', [{ id: '3' }])
    await mod.writeCache('rows', [{ id: '4', name: 'named' }])
    await mod.writeCache('strings', ['x'])
    await mod.writeCache('nulls', [null])
    await mod.writeCache('nameds', [{ name: 'only' }])
    await mod.writeCache('nonarray', null as never)
    await mod.writeCache('', [])

    const runtime = getRuntime()
    runtime.memoryCache.set('broken', { name: 'broken', items: 'not-array', savedAt: 'x' } as never)
    await mod.writeCache('broken', [])
    expect(mod.readCacheSync('broken')?.items).toEqual([])
  })

  it('persists and invalidates caches through IndexedDB', async () => {
    await loadStore()
    seedDisk('cache', [], 'name')
    await mod.writeCache('c1', [{ id: '1' }])

    idbState.nextTxEvent = { store: 'cache', mode: 'readwrite', event: 'error' }
    await mod.writeCache('c2', [{ id: '2' }])
    idbState.nextTxEvent = { store: 'cache', mode: 'readwrite', event: 'abort' }
    await mod.writeCache('c3', [{ id: '3' }])

    await mod.invalidateCacheFreshness('c1')
    idbState.nextTxEvent = { store: 'cache', mode: 'readwrite', event: 'error' }
    await mod.invalidateCacheFreshness('c2')
    idbState.nextTxEvent = { store: 'cache', mode: 'readwrite', event: 'abort' }
    await mod.invalidateCacheFreshness('c3')

    // Invalidation of a missing cache is a no-op.
    await mod.invalidateCacheFreshness('absent')

    // Disk fallback loads an entry into memory and invalidates it.
    resetIdb()
    await loadStore()
    seedDisk('cache', [
      { name: 'disk', items: [{ id: 'd' }], savedAt: 'old' },
      { name: '', items: [] },
    ], 'name')
    expect(await mod.readCache<{ id: string }>('disk')).toEqual([{ id: 'd' }])
    expect(await mod.readCache('missing')).toEqual([])
    expect(await mod.readCacheEntry('missing')).toBeNull()
    await mod.invalidateCacheFreshness('disk')
    expect(mod.readCacheSync('disk')?.savedAt).toBe(new Date(0).toISOString())

    idbState.nextRequestError = { store: 'cache', method: 'get' }
    expect(await mod.readCacheEntry('other')).toBeNull()

    seedDisk('cache', [
      { name: 'pref-a', items: [], savedAt: 'x' },
      { name: 'pref-b', items: [], savedAt: 'x' },
    ], 'name')
    expect(await mod.listCacheKeys('pref-')).toEqual(['pref-a', 'pref-b'])
    idbState.getAllKeysOverrides.set('cache', ['pref-a', 42, 'other', null])
    expect(await mod.listCacheKeys('pref-')).toEqual(['pref-a'])
    idbState.nextRequestError = { store: 'cache', method: 'getAllKeys' }
    expect(await mod.listCacheKeys('pref-')).toEqual([])
  })

  it('reads disk entries outside a browser window without remembering them', async () => {
    seedDisk('cache', [{ name: 'disk', items: [{ id: 'd' }], savedAt: 'old' }], 'name')
    vi.stubGlobal('window', undefined)
    await loadStore()
    await expect(mod.readCacheEntry('disk')).resolves.toEqual({
      name: 'disk',
      items: [{ id: 'd' }],
      savedAt: 'old',
    })
  })

  it('hydrates memory from disk with defensive filtering and retries after failures', async () => {
    await loadStore()
    const ideas = mod.createLocalStore<{ id: string }>('ideas')
    void ideas
    const runtime = getRuntime()
    runtime.memoryCache.set('existing', { name: 'existing', items: [], savedAt: 'keep' })

    seedDisk('cache', [
      { name: 'disk', items: [{ id: 'c1' }], savedAt: 's' },
      { name: 'existing', items: [{ id: 'old' }], savedAt: 's' },
      { name: '' },
    ], 'name')
    seedDisk('ideas', [])
    seedDisk('goals', [{ id: 'g1' }])
    idbState.getAllOverrides.set('goals', 'not-an-array')
    idbState.getAllOverrides.set('ideas', [
      'bad',
      {},
      { id: '' },
      { id: 123 },
      { id: 'i1' },
      { id: 'i1', title: 'duplicate' },
      { id: 'i2' },
    ])

    await mod.hydrateOfflineMemory()
    expect(runtime.memoryCache.get('disk')).toEqual({
      name: 'disk',
      items: [{ id: 'c1' }],
      savedAt: 's',
    })
    expect(runtime.memoryCache.get('existing')).toEqual({
      name: 'existing',
      items: [],
      savedAt: 'keep',
    })
    expect(mod.listLocalStoreSync('ideas')).toEqual([{ id: 'i1' }, { id: 'i2' }])
    expect(mod.listLocalStoreSync('goals')).toEqual([])

    // Request errors and throwing transactions yield empty pages.
    resetIdb()
    await loadStore()
    seedDisk('ideas', [{ id: 'i9' }])
    seedDisk('cache', [], 'name')
    idbState.nextRequestError = { store: 'cache', method: 'getAll' }
    idbState.throwTxForStore = { store: 'ideas', mode: 'readonly' }
    await mod.hydrateOfflineMemory()
    expect(mod.listLocalStoreSync('ideas')).toEqual([])

    // Hydration failure resets the cached promise so the next call retries.
    resetIdb()
    await loadStore()
    idbState.getAllOverrides.set('ideas', [null])
    await mod.hydrateOfflineMemory()
    expect(mod.listLocalStoreSync('ideas')).toEqual([])
    seedDisk('ideas', [{ id: 'after-retry' }])
    await mod.hydrateOfflineMemory()
    expect(mod.listLocalStoreSync('ideas')).toEqual([{ id: 'after-retry' }])

    // Outside a browser hydration resolves immediately.
    vi.stubGlobal('window', undefined)
    await loadStore()
    await expect(mod.hydrateOfflineMemory()).resolves.toBeUndefined()
  })
})

describe('workspace purge', () => {
  it('purges matching object rows and pending entries across stores', async () => {
    await loadStore()
    const runtime = getRuntime()
    window.localStorage.setItem('kylrix_active_workspace', 'ws1')

    const ideas = mod.createLocalStore<{ id: string; workspaceId?: string }>('ideas')
    void ideas
    runtime.storeMemories.get('ideas')!.set('ideas-mem', { id: 'ideas-mem', workspaceId: 'ws1' })
    runtime.storeMemories.get('ideas')!.set('ideas-mem-keep', { id: 'ideas-mem-keep', workspaceId: 'ws2' })
    const pending = mod.createLocalStore<{ id?: string; key: string }>('pending', (record) =>
      String(record.key),
    )
    void pending
    const goals = mod.createLocalStore<{ id?: string; slug?: string; workspaceId?: string }>(
      'goals',
      (record) => String(record.id ?? record.slug ?? ''),
    )
    void goals
    runtime.storeMemories.get('goals')!.set('goal-map', {
      slug: 'goal-slug',
      workspaceId: 'ws1',
    })
    const eventsMap = runtime.storeMemories.get('events') ?? new Map()
    runtime.storeMemories.set('events', eventsMap)
    eventsMap.set('null-row', null as never)
    eventsMap.set('primitive-row', 'oops' as never)

    seedStoreRows('ideas', [
      ['bad-row', 'oops'],
      ['null-row', null],
      ['no-id-row', { title: 'no id' }],
    ])
    seedDisk(
      'ideas',
      [
        { id: 'ideas-mem', workspaceId: 'ws2' },
        { id: 'ws-camel', workspaceId: 'ws1' },
        { id: 'ws-keep-camel', workspaceId: 'ws2' },
        { id: 'ws-snake', workspace_id: 'ws1' },
        { id: 'proj-camel', projectId: 'ws1' },
        { id: 'proj-keep', project_id: 'ws2' },
        { id: 'ids-match', workspaceIds: ['x', 'ws1'] },
        { id: 'ids-keep', workspaceIds: ['x'] },
        { id: 'ids-snake-match', workspace_ids: ['ws1'] },
        { id: 'ids-snake-keep', workspace_ids: ['ws2'] },
        { id: 'ids-not-array', workspace_ids: 'ws1' },
        { id: 'tags-array-nonstring', tags: [1, 'other'] },
        { id: 'tags-project', tags: ['project:ws1'] },
        { id: 'tags-workspace', tags: [' workspace:ws1 '] },
        { id: 'tags-ws', tags: ['ws:ws1'] },
        { id: 'tags-str-json-match', tags: '["ws:ws1"]' },
        { id: 'tags-str-json-nomatch', tags: '["other"]' },
        { id: 'tags-str-json-object', tags: '{"a":1}' },
        { id: 'tags-str-split', tags: 'other, project:ws1' },
        { id: 'tags-str-blank', tags: '   ' },
        { id: 'tags-object', tags: { x: 1 } },
        { id: 'meta-str-ws', metadata: '{"workspaceId":"ws1"}' },
        { id: 'meta-str-proj', metadata: '{"projectId":"ws1"}' },
        { id: 'meta-str-ids', metadata: '{"workspaceIds":["ws1"]}' },
        { id: 'meta-str-nomatch', metadata: '{"workspaceId":"ws2"}' },
        { id: 'meta-str-array', metadata: '[]' },
        { id: 'meta-str-invalid', metadata: '{bad' },
        { id: 'meta-str-blank', metadata: '  ' },
        { id: 'meta-obj-ws', metadata: { workspaceId: 'ws1' } },
        { id: 'meta-obj-proj', metadata: { projectId: 'ws1' } },
        { id: 'meta-obj-ids', metadata: { workspaceIds: ['ws1'] } },
        { id: 'meta-obj-nomatch', metadata: { workspaceId: 'ws2' } },
        { id: 'meta-obj-array', metadata: [] },
        { id: 'meta-obj-empty', metadata: {} },
        { id: 'meta-snake-ws', meta: '{"workspaceId":"ws1"}' },
        { id: 'meta-snake-obj', meta: { projectId: 'ws1' } },
        { id: 'meta-snake-ids', meta: { workspaceIds: ['ws1'] } },
        { id: 'keep-plain', title: 'no refs' },
      ],
      'id',
    )
    seedDisk('goals', [
      { id: 'goal-ws', workspaceId: 'ws1' },
      { id: 'goal-keep', workspaceId: 'ws2' },
    ])
    seedDisk('events', [{ id: 'event-ws', workspaceId: 'ws1' }])
    seedDisk('forms', [{ id: 'form-ws', projectId: 'ws1' }])
    seedDisk('flows', [{ id: 'flow-ws', workspaceId: 'ws1' }])
    seedDisk('vault', [{ id: 'vault-ws', workspace_id: 'ws1' }])
    seedDisk('totp', [{ id: 'totp-ws', workspaceId: 'ws2' }])
    seedDisk('agentSessions', [
      { id: 'sess1', workspaceId: 'ws1' },
      { id: 123, workspaceId: 'ws1' },
      { id: 'sess-keep', workspaceId: 'ws2' },
    ])
    seedDisk('agentMessages', [
      { id: 'msg-sess-camel', sessionId: 'sess1' },
      { id: 'msg-sess-snake', session_id: 'sess1' },
      { id: 'msg-sess-nonstring', sessionId: 5, session_id: 'sess1' },
      { id: 'msg-sess-other', sessionId: 'other' },
      { id: 'msg-wsref', workspaceId: 'ws1' },
      { id: 'msg-keep', sessionId: 'other', workspaceId: 'ws2' },
    ])
    seedDisk('agentCheckpoints', [
      { id: 'cp-sess', sessionId: 'sess1' },
      { id: 'cp-ws', workspaceId: 'ws1' },
      { id: 'cp-keep', sessionId: 'other' },
    ])
    seedStoreRows(
      'pending',
      [
        [
          'p-wsref',
          { key: 'p-wsref', id: 'p1', workspaceId: 'ws1' },
        ],
        ['p-source', { key: 'p-source', id: 'p2', sourceWorkspaceId: 'ws1' }],
        ['p-target', { key: 'p-target', id: 'p3', targetWorkspaceId: 'ws1' }],
        [
          'p-removed-id',
          { key: 'p-removed-id', id: 'ws-camel', sourceWorkspaceId: 'ws2', targetWorkspaceId: 'ws2' },
        ],
        ['p-keep', { key: 'p-keep', id: 'keep-id' }],
        ['p-no-id', { key: 'p-no-id', sourceWorkspaceId: 'ws1' }],
        ['', { key: '', id: 'skip', workspaceId: 'ws1' }],
        ['p-id-nonstring', { key: 'p-id-nonstring', id: 77, workspaceId: 'ws1' }],
        [
          'p-nonstring-keep',
          { key: 'p-nonstring-keep', id: 999, sourceWorkspaceId: 'ws2', targetWorkspaceId: 'ws2' },
        ],
        ['missing-key', { id: 'x', workspaceId: 'ws1' }],
      ],
      'key',
    )

    let activeChanged = false
    const onActiveChanged = () => {
      activeChanged = true
    }
    window.addEventListener('kylrix:active-workspace-changed', onActiveChanged)
    try {
      await mod.purgeLocalWorkspaceData('ws1')
    } finally {
      window.removeEventListener('kylrix:active-workspace-changed', onActiveChanged)
    }

    const ideaIds = mod.listLocalStoreSync<{ id: string }>('ideas').map((row) => row.id)
    expect(ideaIds).toEqual(['ideas-mem-keep'])

    const db = idbState.dbs.get('kylrix-local')!
    const diskIds = (storeName: string, keyPath = 'id') =>
      [...db.stores.get(storeName)!.rows.values()].map((row) =>
        String((row as Record<string, unknown> | null)?.[keyPath]),
      )
    expect(diskIds('ideas')).toContain('ws-keep-camel')
    expect(diskIds('ideas')).toContain('keep-plain')
    expect(diskIds('ideas')).toContain('meta-obj-nomatch')
    expect(diskIds('ideas')).not.toContain('ideas-mem')
    expect(diskIds('ideas')).not.toContain('ws-camel')
    expect(diskIds('ideas')).not.toContain('tags-project')
    expect(diskIds('ideas')).not.toContain('meta-str-ws')
    expect(diskIds('ideas')).not.toContain('meta-snake-ids')
    expect(diskIds('goals')).toEqual(['goal-keep'])
    expect(runtime.targets.get('goals')!.removed.has('goal-slug')).toBe(true)
    expect(diskIds('events')).toEqual([])
    expect(diskIds('forms')).toEqual([])
    expect(diskIds('flows')).toEqual([])
    expect(diskIds('vault')).toEqual([])
    expect(diskIds('totp')).toEqual(['totp-ws'])
    expect(diskIds('agentSessions')).toEqual(['sess-keep'])
    expect(diskIds('agentMessages')).toEqual(['msg-sess-other', 'msg-keep'])
    expect(diskIds('agentCheckpoints')).toEqual(['cp-keep'])
    expect([...diskIds('pending', 'key')].sort()).toEqual(
      ['p-keep', 'p-nonstring-keep', '', 'undefined'].sort(),
    )

    expect(runtime.targets.get('ideas')!.removed.has('ideas-mem')).toBe(true)
    expect(runtime.targets.get('ideas')!.removed.has('ws-camel')).toBe(true)
    expect(runtime.targets.get('ideas')!.records.has('ideas-mem')).toBe(false)
    expect(runtime.targets.get('pending')!.removed.has('p-wsref')).toBe(true)
    expect(activeChanged).toBe(true)
    expect(window.localStorage.getItem('kylrix_active_workspace')).toBeNull()
  })

  it('purges workspace cache entries across filters and detail caches', async () => {
    await loadStore()
    const runtime = getRuntime()
    const memoryEntry = (name: string, items: unknown[]) => {
      runtime.memoryCache.set(name, { name, items, savedAt: 'old' })
    }

    memoryEntry('shell', [{ id: 'ws-camel' }])
    memoryEntry('notifications', [{ id: 'ws-camel' }])
    memoryEntry('search_results', [{ id: 'ws-camel' }])
    memoryEntry('workspace:invite-default:ws1', [{ id: 'keep-id' }])
    memoryEntry('workspace:invite-default:ws2', [{ id: 'keep-id' }])
    memoryEntry('workspace:invites:ws1', [{ id: 'keep-id' }])
    memoryEntry('workspace:invites:ws2', [{ id: 'keep-id' }])
    memoryEntry('cache_ws1', [{ id: 'keep-id' }])
    memoryEntry('cache_ws2', [{ id: 'keep-id' }])
    memoryEntry('form:removed', [null, 'x', { id: 'ws-camel' }])
    memoryEntry('flow:session-removed', [{ sessionId: 'sess1' }])
    memoryEntry('agent:session:removed', [{ workspaceId: 'ws1' }])
    memoryEntry('agent:messages:keep', [
      { id: 'keep-id' },
      { sessionId: 'other' },
      { workspaceId: 'ws2' },
    ])
    memoryEntry('agent:handoff:removed', [{ id: 'ws-camel' }])
    memoryEntry('form-responses:keep', [{ sessionId: 'other' }])
    memoryEntry('default-changed', [
      null,
      'string',
      { id: 'ws-camel' },
      { sessionId: 'sess1' },
      { workspaceId: 'ws1' },
      { workspaceId: 'ws2', payload: { workspaceId: 'ws1' } },
      { workspaceId: 'ws2', payload: 'not-an-object' },
      { workspaceId: 'ws2', payload: { workspaceId: 'ws2' } },
      { id: 'keep-id', workspaceId: 'ws2' },
    ])
    memoryEntry('default-unchanged', [{ id: 'keep-id' }, 'plain'])
    memoryEntry('dup',
      [{ id: 'keep-id' }],
    )

    seedDisk('ideas', [{ id: 'ws-camel', workspaceId: 'ws1' }])
    seedDisk('agentSessions', [{ id: 'sess1', workspaceId: 'ws1' }])
    seedStoreRows(
      'cache',
      [
        ['bad-cache', { name: '' }],
        ['dup', { name: 'dup', items: [{ workspaceId: 'ws1' }], savedAt: 'disk' }],
        [
          'disk-cache',
          { name: 'disk-cache', items: [{ workspaceId: 'ws1' }], savedAt: 'disk' },
        ],
        [
          'disk-unchanged',
          { name: 'disk-unchanged', items: [{ id: 'keep-id' }], savedAt: 'disk' },
        ],
      ],
      'name',
    )

    await mod.purgeLocalWorkspaceData('ws1')

    expect(runtime.memoryCache.get('shell')!.items).toEqual([{ id: 'ws-camel' }])
    expect(runtime.memoryCache.get('notifications')!.items).toEqual([{ id: 'ws-camel' }])
    expect(runtime.memoryCache.get('search_results')!.items).toEqual([])
    expect(runtime.memoryCache.get('workspace:invite-default:ws1')!.items).toEqual([])
    expect(runtime.memoryCache.get('workspace:invite-default:ws2')!.items).toEqual([
      { id: 'keep-id' },
    ])
    expect(runtime.memoryCache.get('workspace:invites:ws1')!.items).toEqual([])
    expect(runtime.memoryCache.get('cache_ws1')!.items).toEqual([])
    expect(runtime.memoryCache.get('cache_ws2')!.items).toEqual([{ id: 'keep-id' }])
    expect(runtime.memoryCache.get('form:removed')!.items).toEqual([])
    expect(runtime.memoryCache.get('flow:session-removed')!.items).toEqual([])
    expect(runtime.memoryCache.get('agent:session:removed')!.items).toEqual([])
    expect(runtime.memoryCache.get('agent:messages:keep')!.items).toHaveLength(3)
    expect(runtime.memoryCache.get('agent:handoff:removed')!.items).toEqual([])
    expect(runtime.memoryCache.get('form-responses:keep')!.items).toEqual([
      { sessionId: 'other' },
    ])
    expect(runtime.memoryCache.get('default-changed')!.items).toEqual([
      null,
      'string',
      { workspaceId: 'ws2', payload: 'not-an-object' },
      { workspaceId: 'ws2', payload: { workspaceId: 'ws2' } },
      { id: 'keep-id', workspaceId: 'ws2' },
    ])
    expect(runtime.memoryCache.get('default-unchanged')!.items).toEqual([
      { id: 'keep-id' },
      'plain',
    ])
    expect(runtime.memoryCache.get('disk-cache')!.items).toEqual([])
    expect(runtime.memoryCache.get('disk-unchanged')).toBeUndefined()
    expect(runtime.memoryCache.get('dup')!.items).toEqual([{ id: 'keep-id' }])

    const cacheRows = idbState.dbs.get('kylrix-local')!.stores.get('cache')!.rows
    expect((cacheRows.get('disk-cache') as { items: unknown[] }).items).toEqual([])
    expect(cacheRows.has('bad-cache')).toBe(true)
  })

  it('tolerates workspace purge db failures and missing browser state', async () => {
    await loadStore()
    await mod.purgeLocalWorkspaceData('')

    // No IndexedDB still purges memory caches and stores.
    vi.stubGlobal('indexedDB', undefined)
    const runtime = getRuntime()
    mod.createLocalStore<{ id: string; workspaceId?: string }>('ideas')
    runtime.storeMemories.get('ideas')!.set('mem-ws', { id: 'mem-ws', workspaceId: 'ws1' })
    runtime.storeMemories.get('ideas')!.set('mem-keep', { id: 'mem-keep', workspaceId: 'ws2' })
    runtime.memoryCache.set('search_x', { name: 'search_x', items: [{ id: '1' }], savedAt: 'x' })
    await mod.purgeLocalWorkspaceData('ws1')
    expect(runtime.memoryCache.get('search_x')!.items).toEqual([])
    expect(runtime.storeMemories.get('ideas')!.has('mem-ws')).toBe(false)
    expect(runtime.storeMemories.get('ideas')!.has('mem-keep')).toBe(true)
    vi.unstubAllGlobals()
    vi.stubGlobal('indexedDB', fakeIndexedDB)
    vi.stubGlobal('BroadcastChannel', FakeBroadcastChannel)
  })

  it('swallows deleteStoreKeys and putCacheEntry transaction failures', async () => {
    await loadStore()
    seedDisk('agentMessages', [{ id: 'msg', workspaceId: 'ws2' }])
    seedDisk('agentCheckpoints', [{ id: 'cp', workspaceId: 'ws2' }])
    seedDisk('goals', [{ id: 'goal-ws', workspaceId: 'ws1' }])
    idbState.nextTxEvent = { store: 'goals', mode: 'readwrite', event: 'error' }
    await mod.purgeLocalWorkspaceData('ws1')

    seedDisk('goals', [{ id: 'goal-ws', workspaceId: 'ws1' }])
    idbState.nextTxEvent = { store: 'goals', mode: 'readwrite', event: 'abort' }
    await mod.purgeLocalWorkspaceData('ws1')

    seedDisk('goals', [{ id: 'goal-ws', workspaceId: 'ws1' }])
    idbState.throwTxForStore = { store: 'goals', mode: 'readwrite' }
    await mod.purgeLocalWorkspaceData('ws1')

    const runtime = getRuntime()
    runtime.memoryCache.set('cache_ws1', { name: 'cache_ws1', items: [{ id: 'x' }], savedAt: 's' })
    seedDisk('cache', [], 'name')
    idbState.nextTxEvent = { store: 'cache', mode: 'readwrite', event: 'error' }
    await mod.purgeLocalWorkspaceData('ws1')

    runtime.memoryCache.set('cache_ws1', { name: 'cache_ws1', items: [{ id: 'x' }], savedAt: 's' })
    idbState.nextTxEvent = { store: 'cache', mode: 'readwrite', event: 'abort' }
    await mod.purgeLocalWorkspaceData('ws1')

    runtime.memoryCache.set('cache_ws1', { name: 'cache_ws1', items: [{ id: 'x' }], savedAt: 's' })
    idbState.throwTxForStore = { store: 'cache', mode: 'readwrite' }
    await mod.purgeLocalWorkspaceData('ws1')
  })

  it('handles active workspace storage failures during purge', async () => {
    await loadStore()
    window.localStorage.setItem('kylrix_active_workspace', 'ws1')
    const getItemSpy = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('storage denied')
    })
    await expect(mod.purgeLocalWorkspaceData('ws1')).resolves.toBeUndefined()
    getItemSpy.mockRestore()
    expect(window.localStorage.getItem('kylrix_active_workspace')).toBe('ws1')
  })

  it('ignores purge data when no records match and covers read errors', async () => {
    await loadStore()
    seedStoreRows('ideas', [['bad-row', 'oops'], ['null-row', null]])
    seedDisk('goals', [])
    idbState.nextRequestError = { store: 'ideas', method: 'getAll' }
    idbState.throwTxForStore = { store: 'goals', mode: 'readonly' }
    await mod.purgeLocalWorkspaceData('ws1')

    // Request and transaction errors in cache disk reads are tolerated.
    seedDisk('cache', [], 'name')
    idbState.nextRequestError = { store: 'cache', method: 'getAll' }
    await mod.purgeLocalWorkspaceData('ws1')
    idbState.throwTxForStore = { store: 'cache', mode: 'readonly' }
    await mod.purgeLocalWorkspaceData('ws1')
  })
})

})
