import {
  ACCOUNT_TRANSITION_MARKER_KEY,
  PRESERVED_DEVICE_LOCAL_KEYS,
} from '../account-storage-keys'

export type LocalRecord = { id: string }

export type LocalChangeDetail = {
  store: string
  id: string
  record?: LocalRecord
  removed?: boolean
  cacheEntry?: CacheEntry<unknown>
}

type LocalStoreTarget = {
  records: Map<string, LocalRecord>
  removed: Set<string>
  keyOf: (record: LocalRecord) => string
}

type LocalChangeRuntime = {
  storeMemories: Map<string, Map<string, LocalRecord>>
  memoryCache: Map<string, CacheEntry<unknown>>
  targets: Map<string, LocalStoreTarget>
  channel: BroadcastChannel | null
  onMessage: ((event: MessageEvent<LocalChangeDetail>) => void) | null
}

const LOCAL_CHANGE_RUNTIME_KEY = Symbol.for('kylrix.local-change-runtime')

function getLocalChangeRuntime(): LocalChangeRuntime {
  const scope = globalThis as unknown as Record<PropertyKey, LocalChangeRuntime | undefined>
  let runtime = scope[LOCAL_CHANGE_RUNTIME_KEY]
  if (!runtime) {
    runtime = {
      storeMemories: new Map(),
      memoryCache: new Map(),
      targets: new Map(),
      channel: null,
      onMessage: null,
    }
    scope[LOCAL_CHANGE_RUNTIME_KEY] = runtime
  }
  return runtime
}

const runtime = getLocalChangeRuntime()
const storeMemories = runtime.storeMemories
const memoryCache = runtime.memoryCache

const DB_NAME = 'kylrix-local'
const DB_VERSION = 6
const STORES: Record<string, string> = {
  ideas: 'id',
  goals: 'id',
  events: 'id',
  forms: 'id',
  vault: 'id',
  totp: 'id',
  flows: 'id',
  agentSessions: 'id',
  agentMessages: 'id',
  agentCheckpoints: 'id',
  cache: 'name',
  pending: 'key',
}

let dbPromise: Promise<IDBDatabase | null> | null = null
let dbHandle: IDBDatabase | null = null
let hydrationPromise: Promise<void> | null = null

function clearAccountScopedLocalStorage(): void {
  if (typeof window === 'undefined') return
  try {
    for (let i = window.localStorage.length - 1; i >= 0; i -= 1) {
      const key = window.localStorage.key(i)
      if (
        key &&
        !PRESERVED_DEVICE_LOCAL_KEYS.has(key) &&
        key !== ACCOUNT_TRANSITION_MARKER_KEY
      ) {
        window.localStorage.removeItem(key)
      }
    }
  } catch {
    /* storage unavailable */
  }
  try {
    window.sessionStorage.clear()
  } catch {
    /* storage unavailable */
  }
}

function writeTransitionMarker(): void {
  if (typeof window === 'undefined') return
  try {
    if (!window.localStorage.getItem(ACCOUNT_TRANSITION_MARKER_KEY)) {
      window.localStorage.setItem(ACCOUNT_TRANSITION_MARKER_KEY, 'pending')
    }
  } catch {
    /* storage unavailable */
  }
}

function deleteLocalDatabase(timeoutMs = 1000): Promise<boolean> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(true)
  return new Promise((resolve) => {
    let settled = false
    const finish = (deleted: boolean) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      resolve(deleted)
    }
    const timer = setTimeout(() => finish(false), timeoutMs)
    try {
      const request = indexedDB.deleteDatabase(DB_NAME)
      request.onsuccess = () => finish(true)
      request.onerror = () => finish(false)
      request.onblocked = () => finish(false)
    } catch {
      finish(false)
    }
  })
}

function closeDbHandle(): void {
  const handle = dbHandle
  dbHandle = null
  if (!handle) return
  try {
    handle.close()
  } catch {
    /* already closed */
  }
}

function resetDbConnection(): void {
  const handle = dbHandle
  const pending = dbPromise
  dbHandle = null
  dbPromise = null
  if (handle) {
    try {
      handle.close()
    } catch {
      /* already closed */
    }
  }
  if (pending) {
    void pending
      .then((db) => {
        if (db && db !== handle) {
          try {
            db.close()
          } catch {
            /* already closed */
          }
        }
      })
      .catch(() => undefined)
  }
}

let transitionPurgePending = false
if (typeof window !== 'undefined') {
  try {
    transitionPurgePending = Boolean(window.localStorage.getItem(ACCOUNT_TRANSITION_MARKER_KEY))
  } catch {
    transitionPurgePending = false
  }
  if (transitionPurgePending) clearAccountScopedLocalStorage()
}

let transitionPurgeInFlight: Promise<boolean> | null = null

async function runTransitionPurgeIfNeeded(): Promise<boolean> {
  if (!transitionPurgePending || typeof window === 'undefined') return true
  if (transitionPurgeInFlight) return transitionPurgeInFlight
  transitionPurgeInFlight = (async () => {
    writeTransitionMarker()
    clearAccountScopedLocalStorage()
    memoryCache.clear()
    for (const records of storeMemories.values()) records.clear()
    for (const target of runtime.targets.values()) target.removed.clear()
    hydrationPromise = null
    closeDbHandle()
    const deleted = await deleteLocalDatabase(1000)
    if (!deleted) return false
    transitionPurgePending = false
    try {
      window.localStorage.removeItem(ACCOUNT_TRANSITION_MARKER_KEY)
    } catch {
      /* storage unavailable */
    }
    return true
  })().finally(() => {
    transitionPurgeInFlight = null
  })
  return transitionPurgeInFlight
}

export async function ensureAccountTransitionPurge(): Promise<void> {
  if (typeof window === 'undefined') return
  await runTransitionPurgeIfNeeded()
}

export async function purgeLocalAccountData(): Promise<void> {
  if (typeof window === 'undefined') return
  writeTransitionMarker()
  transitionPurgePending = true
  clearAccountScopedLocalStorage()
  memoryCache.clear()
  for (const records of storeMemories.values()) records.clear()
  for (const target of runtime.targets.values()) target.removed.clear()
  hydrationPromise = null
  resetDbConnection()
  const deleted = await deleteLocalDatabase(400)
  if (!deleted) return
  transitionPurgePending = false
  try {
    window.localStorage.removeItem(ACCOUNT_TRANSITION_MARKER_KEY)
  } catch {
    /* storage unavailable */
  }
}

function applyCrossTabChange(detail: LocalChangeDetail | null | undefined): void {
  if (!detail || typeof detail.store !== 'string' || !detail.store) return
  if (detail.store === 'cache' && detail.cacheEntry) {
    const entry = normalizeCacheEntry(detail.cacheEntry)
    if (entry) runtime.memoryCache.set(entry.name, entry)
  }
  const target = runtime.targets.get(detail.store)
  if (target) {
    if (detail.removed) {
      target.records.delete(detail.id)
      target.removed.add(detail.id)
    } else if (detail.record && typeof detail.record === 'object' && detail.record.id) {
      const key = target.keyOf(detail.record)
      target.records.set(key, detail.record)
      target.removed.delete(key)
    } else {
      target.records.delete(detail.id)
    }
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent<LocalChangeDetail>('kylrix-local-change', { detail }))
  }
}

function ensureLocalChangeChannel(): void {
  if (typeof window === 'undefined' || typeof BroadcastChannel === 'undefined') return
  if (runtime.channel && runtime.onMessage) return
  const channel = new BroadcastChannel('kylrix-local-change')
  const onMessage = (event: MessageEvent<LocalChangeDetail>) => {
    applyCrossTabChange(event.data)
  }
  channel.addEventListener('message', onMessage)
  runtime.channel = channel
  runtime.onMessage = onMessage
}

ensureLocalChangeChannel()

const activeChannel = runtime.channel
const activeOnMessage = runtime.onMessage
if (import.meta.hot) {
  import.meta.hot.dispose(() => {
    if (runtime.channel !== activeChannel || runtime.onMessage !== activeOnMessage) return
    if (activeChannel && activeOnMessage) {
      activeChannel.removeEventListener('message', activeOnMessage)
    }
    try {
      activeChannel?.close()
    } catch {
      /* channel already closed */
    }
    runtime.channel = null
    runtime.onMessage = null
  })
}

function notifyChange(
  storeName: string,
  id: string,
  extra: Pick<LocalChangeDetail, 'record' | 'removed' | 'cacheEntry'> = {},
): void {
  const detail: LocalChangeDetail = { store: storeName, id, ...extra }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent<LocalChangeDetail>('kylrix-local-change', { detail }))
  }
  try {
    runtime.channel?.postMessage(detail)
  } catch {
    /* channel closed */
  }
}

export function subscribeLocalChanges(listener: (change: LocalChangeDetail) => void): () => void {
  if (typeof window === 'undefined') return () => {}
  const onEvent = (event: Event) => {
    const detail = (event as CustomEvent<LocalChangeDetail>).detail
    if (detail?.store) listener(detail)
  }
  window.addEventListener('kylrix-local-change', onEvent)
  return () => {
    window.removeEventListener('kylrix-local-change', onEvent)
  }
}

function openDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null)
  if (!dbPromise) {
    const next = (async () => {
      const purged = await runTransitionPurgeIfNeeded()
      if (!purged) return null
      return new Promise<IDBDatabase | null>((resolve) => {
        const request = indexedDB.open(DB_NAME, DB_VERSION)
        request.onupgradeneeded = () => {
          const db = request.result
          for (const [name, keyPath] of Object.entries(STORES)) {
            if (!db.objectStoreNames.contains(name)) {
              db.createObjectStore(name, { keyPath })
            }
          }
        }
        request.onsuccess = () => {
          const db = request.result
          db.onversionchange = () => {
            try {
              db.close()
            } catch {
              /* already closed */
            }
            if (dbHandle === db) dbHandle = null
          }
          dbHandle = db
          resolve(db)
        }
        request.onerror = () => resolve(null)
      })
    })()
    dbPromise = next
    void next.then(
      (db) => {
        if (db === null && dbPromise === next) dbPromise = null
      },
      () => {
        if (dbPromise === next) dbPromise = null
      },
    )
  }
  return dbPromise
}

export function listLocalStoreSync<T extends LocalRecord>(storeName: string): T[] {
  const records = storeMemories.get(storeName)
  return records ? (Array.from(records.values()) as T[]) : []
}

export function getLocalStoreRecordSync<T extends LocalRecord>(
  storeName: string,
  id: string,
): T | null {
  const records = storeMemories.get(storeName)
  return ((records?.get(id) as T | undefined) ?? null)
}

export function createLocalStore<T extends LocalRecord>(
  storeName: string,
  keyOf: (record: T) => string = (record) => record.id,
) {
  const records = (storeMemories.get(storeName) as Map<string, T> | undefined) ?? new Map<string, T>()
  storeMemories.set(storeName, records)
  const removed = new Set<string>()
  let loaded = false
  let loading: Promise<void> | null = null

  const load = async (): Promise<void> => {
    if (loaded) return
    if (!loading) {
      loading = (async () => {
        const db = await openDb()
        if (db) {
          const stored = await new Promise<T[]>((resolve) => {
            const tx = db.transaction(storeName, 'readonly')
            const request = tx.objectStore(storeName).getAll()
            request.onsuccess = () => resolve(request.result as T[])
            request.onerror = () => resolve([])
          })
          for (const record of stored) {
            const key = keyOf(record)
            if (!records.has(key) && !removed.has(key)) records.set(key, record)
          }
        }
        removed.clear()
        loaded = true
        loading = null
      })()
    }
    await loading
  }

  runtime.targets.set(storeName, {
    records: records as unknown as Map<string, LocalRecord>,
    removed,
    keyOf: (record) => keyOf(record as unknown as T),
  })

  return {
    async list(): Promise<T[]> {
      await load()
      return Array.from(records.values())
    },
    async save(record: T): Promise<void> {
      const key = keyOf(record)
      records.set(key, record)
      removed.delete(key)
      notifyChange(storeName, key, { record })
      const db = await openDb()
      if (!db) return
      await new Promise<void>((resolve) => {
        const tx = db.transaction(storeName, 'readwrite')
        tx.objectStore(storeName).put(record)
        tx.oncomplete = () => resolve()
        tx.onerror = () => resolve()
        tx.onabort = () => resolve()
      })
    },
    async remove(key: string): Promise<void> {
      records.delete(key)
      removed.add(key)
      notifyChange(storeName, key, { removed: true })
      const db = await openDb()
      if (!db) return
      await new Promise<void>((resolve) => {
        const tx = db.transaction(storeName, 'readwrite')
        tx.objectStore(storeName).delete(key)
        tx.oncomplete = () => resolve()
        tx.onerror = () => resolve()
        tx.onabort = () => resolve()
      })
    },
  }
}

export type CacheEntry<T> = { name: string; items: T[]; savedAt: string }

export function normalizeCacheEntry<T>(value: unknown): CacheEntry<T> | null {
  if (!value || typeof value !== 'object') return null
  const candidate = value as { name?: unknown; items?: unknown; savedAt?: unknown }
  if (typeof candidate.name !== 'string' || !candidate.name) return null
  const items = Array.isArray(candidate.items) ? (candidate.items as T[]) : []
  const savedAt =
    typeof candidate.savedAt === 'string' && candidate.savedAt
      ? candidate.savedAt
      : new Date(0).toISOString()
  return { name: candidate.name, items, savedAt }
}

export function listCacheSync<T = unknown>(namePrefix?: string): CacheEntry<T>[] {
  const entries = Array.from(memoryCache.values()) as CacheEntry<T>[]
  if (!namePrefix) return entries
  return entries.filter((entry) => entry.name.startsWith(namePrefix))
}

export function readCacheSync<T>(name: string): CacheEntry<T> | null {
  const entry = memoryCache.get(name)
  return normalizeCacheEntry<T>(entry)
}

function rememberCacheEntry<T>(entry: CacheEntry<T>): void {
  if (typeof window === 'undefined') return
  const normalized = normalizeCacheEntry<T>(entry)
  if (normalized) memoryCache.set(normalized.name, normalized)
}

function fingerprint(items: unknown[]): string {
  if (!Array.isArray(items)) return '[]'
  if (
    items.every(
      (item) =>
        typeof item === 'object' &&
        item !== null &&
        'id' in item &&
        !('name' in item),
    )
  ) {
    return items
      .map((item) => {
        const row = item as {
          id: string
          kind?: string | null
          updatedAt?: string | null
          deletedAt?: string | null
        }
        return `${row.kind ?? ''}:${row.id}:${row.updatedAt ?? row.deletedAt ?? ''}`
      })
      .join('|')
  }
  return JSON.stringify(items)
}

export async function writeCache<T>(name: string, items: T[]): Promise<void> {
  const safeItems = Array.isArray(items) ? items : []
  if (typeof window !== 'undefined') {
    const previous = memoryCache.get(name) as CacheEntry<T> | undefined
    const changed = !previous || fingerprint(previous.items) !== fingerprint(safeItems)
    const entry: CacheEntry<T> = {
      name,
      items: changed ? safeItems : previous.items,
      savedAt: new Date().toISOString(),
    }
    rememberCacheEntry(entry)
    if (changed) notifyChange('cache', name, { cacheEntry: entry })
  }
  const db = await openDb()
  if (!db) return
  await new Promise<void>((resolve) => {
    const tx = db.transaction('cache', 'readwrite')
    tx.objectStore('cache').put({ name, items: safeItems, savedAt: new Date().toISOString() })
    tx.oncomplete = () => resolve()
    tx.onerror = () => resolve()
    tx.onabort = () => resolve()
  })
}

export async function readCache<T>(name: string): Promise<T[]> {
  const entry = await readCacheEntry<T>(name)
  return entry?.items ?? []
}

export async function readCacheEntry<T>(name: string): Promise<CacheEntry<T> | null> {
  const memory = readCacheSync<T>(name)
  if (memory) return memory
  const db = await openDb()
  if (!db) return null
  return new Promise((resolve) => {
    const tx = db.transaction('cache', 'readonly')
    const request = tx.objectStore('cache').get(name)
    request.onsuccess = () => {
      const entry = normalizeCacheEntry<T>(request.result)
      if (entry) rememberCacheEntry(entry)
      resolve(entry)
    }
    request.onerror = () => resolve(null)
  })
}

export async function invalidateCacheFreshness(name: string): Promise<void> {
  if (typeof window === 'undefined') return
  const current = readCacheSync<unknown>(name) ?? (await readCacheEntry<unknown>(name))
  if (!current) return
  const stale: CacheEntry<unknown> = { ...current, savedAt: new Date(0).toISOString() }
  memoryCache.set(name, stale)
  notifyChange('cache', name, { cacheEntry: stale })
  const db = await openDb()
  if (!db) return
  await new Promise<void>((resolve) => {
    const tx = db.transaction('cache', 'readwrite')
    tx.objectStore('cache').put(stale)
    tx.oncomplete = () => resolve()
    tx.onerror = () => resolve()
    tx.onabort = () => resolve()
  })
}

export async function listCacheKeys(prefix: string): Promise<string[]> {
  const db = await openDb()
  if (!db) return []
  return new Promise((resolve) => {
    const tx = db.transaction('cache', 'readonly')
    const request = tx.objectStore('cache').getAllKeys()
    request.onsuccess = () => {
      const keys = (request.result)
        .filter((key): key is string => typeof key === 'string' && key.startsWith(prefix))
      resolve(keys)
    }
    request.onerror = () => resolve([])
  })
}

const HYDRATED_LOCAL_STORES = [
  'ideas',
  'goals',
  'events',
  'forms',
  'flows',
  'vault',
  'totp',
  'agentSessions',
] as const

function readStoreRows<T>(db: IDBDatabase, storeName: string): Promise<T[]> {
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(storeName, 'readonly')
      const request = tx.objectStore(storeName).getAll()
      request.onsuccess = () => resolve(request.result as T[])
      request.onerror = () => resolve([])
    } catch {
      resolve([])
    }
  })
}

// Load Disk-backed rows into RAM once at app boot so route components can read
// their first render synchronously without waiting on IndexedDB per page.
export function hydrateOfflineMemory(): Promise<void> {
  if (typeof window === 'undefined') return Promise.resolve()
  if (hydrationPromise) return hydrationPromise
  hydrationPromise = (async () => {
    const db = await openDb()
    if (!db) return
    const [cacheEntries, ...storeRows] = await Promise.all([
      readStoreRows<CacheEntry<unknown>>(db, 'cache'),
      ...HYDRATED_LOCAL_STORES.map((storeName) =>
        readStoreRows<LocalRecord>(db, storeName),
      ),
    ])
    for (const rawEntry of cacheEntries) {
      const entry = normalizeCacheEntry<unknown>(rawEntry)
      if (!entry) continue
      if (!memoryCache.has(entry.name)) memoryCache.set(entry.name, entry)
    }
    HYDRATED_LOCAL_STORES.forEach((storeName, index) => {
      const rows = Array.isArray(storeRows[index]) ? storeRows[index] : []
      const records = storeMemories.get(storeName) ?? new Map<string, LocalRecord>()
      storeMemories.set(storeName, records)
      for (const record of rows) {
        if (
          typeof record === 'object' &&
          typeof record.id === 'string' &&
          record.id &&
          !records.has(record.id)
        ) {
          records.set(record.id, record)
        }
      }
    })
  })().catch(() => {
    hydrationPromise = null
  })
  return hydrationPromise
}
