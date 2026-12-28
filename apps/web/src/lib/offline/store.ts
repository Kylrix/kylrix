import {
  ACCOUNT_TRANSITION_MARKER_KEY,
  PRESERVED_DEVICE_LOCAL_KEYS,
} from '../account-storage-keys'

export type LocalRecord = { id: string }

export type LocalChangeDetail = {
  store: string
  id: string
  record?: LocalRecord
  records?: LocalRecord[]
  removed?: boolean
  batch?: boolean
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
const DB_VERSION = 10
const STORES: Record<string, string> = {
  ideas: 'id',
  goals: 'id',
  events: 'id',
  forms: 'id',
  vault: 'id',
  totp: 'id',
  flows: 'id',
  agentSessions: 'id',
  feed: 'id',
  objectHistory: 'id',
  agentMessages: 'id',
  agentCheckpoints: 'id',
  inboxConversations: 'id',
  inboxMessages: 'id',
  inboxChannels: 'id',
  inboxThreads: 'id',
  inboxThreadMessages: 'id',
  inboxDrafts: 'id',
  cache: 'name',
  pending: 'key',
}

let dbPromise: Promise<IDBDatabase | null> | null = null
let dbHandle: IDBDatabase | null = null
let hydrationPromise: Promise<void> | null = null
let hydrationRetryTimer: number | null = null
let hydrationRetryAttempt = 0

function clearAccountScopedLocalStorage(): void {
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
    if (Array.isArray(detail.records)) {
      for (const record of detail.records as unknown[]) {
        if (!record || typeof record !== 'object' || !('id' in record)) continue
        const localRecord = record as LocalRecord
        if (!localRecord.id) continue
        const key = target.keyOf(localRecord)
        target.records.set(key, localRecord)
        target.removed.delete(key)
      }
    } else if (detail.removed) {
      target.records.delete(detail.id)
      target.removed.add(detail.id)
    } else if (detail.record && typeof detail.record === 'object' && detail.record.id) {
      const key = target.keyOf(detail.record)
      target.records.set(key, detail.record)
      target.removed.delete(key)
    } else if (!detail.batch) {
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
/* v8 ignore start -- HMR dispose callback only runs under the Vite dev server */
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
/* v8 ignore stop */

function notifyChange(
  storeName: string,
  id: string,
  extra: Omit<LocalChangeDetail, 'store' | 'id'> = {},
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
    if (detail.store) listener(detail)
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
        let settled = false
        const finish = (db: IDBDatabase | null) => {
          if (settled) return
          settled = true
          resolve(db)
        }
        let request: IDBOpenDBRequest
        try {
          request = indexedDB.open(DB_NAME, DB_VERSION)
        } catch {
          finish(null)
          return
        }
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
          if (settled) {
            try {
              db.close()
            } catch {
              /* already closed */
            }
            return
          }
          db.onversionchange = () => {
            try {
              db.close()
            } catch {
              /* already closed */
            }
            if (dbHandle === db) dbHandle = null
          }
          dbHandle = db
          finish(db)
        }
        request.onerror = () => finish(null)
        request.onblocked = () => finish(null)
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
        try {
          const db = await openDb()
          if (!db) return
          const stored = await new Promise<T[]>((resolve) => {
            try {
              const tx = db.transaction(storeName, 'readonly')
              const request = tx.objectStore(storeName).getAll()
              request.onsuccess = () => resolve(request.result as T[])
              request.onerror = () => resolve([])
            } catch {
              resolve([])
            }
          })
          for (const record of stored as unknown[]) {
            if (!record || typeof record !== 'object' || !('id' in record)) continue
            const localRecord = record as T
            const key = keyOf(localRecord)
            if (key && !records.has(key) && !removed.has(key)) records.set(key, localRecord)
          }
          removed.clear()
          loaded = true
        } catch {
          /* keep unloaded so the next read retries */
        } finally {
          loading = null
        }
      })()
    }
    await loading
  }

  runtime.targets.set(storeName, {
    records,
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
    async saveMany(items: T[]): Promise<void> {
      if (items.length === 0) return
      const unique = new Map<string, T>()
      for (const item of items) unique.set(keyOf(item), item)
      const list = Array.from(unique.values())
      const first = list.at(0)
      if (!first) return
      for (const item of list) {
        const key = keyOf(item)
        records.set(key, item)
        removed.delete(key)
      }
      notifyChange(storeName, keyOf(first), { records: list, batch: true })
      const db = await openDb()
      if (!db) return
      await new Promise<void>((resolve) => {
        const tx = db.transaction(storeName, 'readwrite')
        const store = tx.objectStore(storeName)
        for (const item of list) store.put(item)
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
          responseCount?: unknown
        }
        const responseCount =
          typeof row.responseCount === 'number' ? `:${row.responseCount}` : ''
        return `${row.kind ?? ''}:${row.id}:${row.updatedAt ?? row.deletedAt ?? ''}${responseCount}`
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
  let current = readCacheSync<unknown>(name)
  if (!current) current = await readCacheEntry<unknown>(name)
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
  'feed',
  'inboxConversations',
  'inboxMessages',
  'inboxChannels',
  'inboxThreads',
  'inboxThreadMessages',
  'inboxDrafts',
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

function scheduleHydrationRetry(): void {
  if (typeof window === 'undefined' || typeof indexedDB === 'undefined') return
  if (hydrationRetryTimer !== null) return
  const owner = runtime
  const delay = Math.min(500 * 2 ** Math.min(hydrationRetryAttempt, 4), 5_000)
  hydrationRetryAttempt += 1
  hydrationRetryTimer = window.setTimeout(() => {
    hydrationRetryTimer = null
    if (getLocalChangeRuntime() !== owner) return
    void hydrateOfflineMemory()
  }, delay)
}

function notifyHydratedChanges(
  cacheEntries: CacheEntry<unknown>[],
  storeRows: Array<LocalRecord[]>,
): void {
  for (const entry of cacheEntries) {
    const current = normalizeCacheEntry<unknown>(memoryCache.get(entry.name)) ?? entry
    notifyChange('cache', entry.name, { cacheEntry: current })
  }
  HYDRATED_LOCAL_STORES.forEach((storeName, index) => {
    const rows = storeRows[index] ?? []
    if (rows.length > 0) {
      notifyChange(storeName, '', { batch: true, records: rows })
    }
  })
}

// Load Disk-backed rows into RAM once at app boot so route components can read
// their first render synchronously without waiting on IndexedDB per page.
export function hydrateOfflineMemory(): Promise<void> {
  if (typeof window === 'undefined') return Promise.resolve()
  if (hydrationPromise) return hydrationPromise
  const recovering = hydrationRetryAttempt > 0
  const pending = (async (): Promise<boolean> => {
    const db = await openDb()
    if (!db) {
      scheduleHydrationRetry()
      return false
    }
    const [rawCacheEntries, ...rawStoreRows] = await Promise.all([
      readStoreRows<CacheEntry<unknown>>(db, 'cache'),
      ...HYDRATED_LOCAL_STORES.map((storeName) =>
        readStoreRows<LocalRecord>(db, storeName),
      ),
    ])
    const cacheEntries: CacheEntry<unknown>[] = []
    for (const rawEntry of rawCacheEntries) {
      const entry = normalizeCacheEntry<unknown>(rawEntry)
      if (!entry) continue
      cacheEntries.push(entry)
      if (!memoryCache.has(entry.name)) memoryCache.set(entry.name, entry)
    }
    const storeRows: Array<LocalRecord[]> = []
    HYDRATED_LOCAL_STORES.forEach((storeName, index) => {
      const rows: LocalRecord[] = Array.isArray(rawStoreRows[index]) ? rawStoreRows[index] : []
      storeRows.push(rows)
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
    if (recovering) notifyHydratedChanges(cacheEntries, storeRows)
    return true
  })()
    .then((hydrated) => {
      if (!hydrated) {
        hydrationPromise = null
        return
      }
      hydrationRetryAttempt = 0
      if (hydrationRetryTimer !== null) {
        window.clearTimeout(hydrationRetryTimer)
        hydrationRetryTimer = null
      }
    })
    .catch(() => {
      hydrationPromise = null
      scheduleHydrationRetry()
    })
  hydrationPromise = pending
  return pending
}


function workspaceRefsFromValue(value: unknown, workspaceId: string): boolean {
  if (!value || typeof value !== 'object') return false
  const record = value as Record<string, unknown>
  for (const key of ['workspaceId', 'workspace_id', 'projectId', 'project_id']) {
    if (record[key] === workspaceId) return true
  }
  for (const key of ['workspaceIds', 'workspace_ids']) {
    const ids = record[key]
    if (Array.isArray(ids) && ids.some((id) => id === workspaceId)) return true
  }
  const tagsRaw = record.tags
  let tags: unknown[] = []
  if (Array.isArray(tagsRaw)) tags = tagsRaw
  else if (typeof tagsRaw === 'string' && tagsRaw.trim()) {
    try {
      const parsed: unknown = JSON.parse(tagsRaw)
      if (Array.isArray(parsed)) tags = parsed
    } catch {
      tags = tagsRaw.split(',')
    }
  }
  if (
    tags.some((tag) => {
      if (typeof tag !== 'string') return false
      const normalized = tag.trim()
      return (
        normalized === `project:${workspaceId}` ||
        normalized === `workspace:${workspaceId}` ||
        normalized === `ws:${workspaceId}`
      )
    })
  ) {
    return true
  }
  for (const key of ['metadata', 'meta']) {
    const raw = record[key]
    if (typeof raw === 'string' && raw.trim()) {
      try {
        const parsed: unknown = JSON.parse(raw)
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          const meta = parsed as Record<string, unknown>
          if (meta.workspaceId === workspaceId || meta.projectId === workspaceId) return true
          if (
            Array.isArray(meta.workspaceIds) &&
            meta.workspaceIds.some((id) => id === workspaceId)
          ) {
            return true
          }
        }
      } catch {
        /* ignore malformed metadata */
      }
    } else if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
      const meta = raw as Record<string, unknown>
      if (meta.workspaceId === workspaceId || meta.projectId === workspaceId) return true
      if (
        Array.isArray(meta.workspaceIds) &&
        meta.workspaceIds.some((id) => id === workspaceId)
      ) {
        return true
      }
    }
  }
  return false
}

function readAllStoreRows<T>(db: IDBDatabase, storeName: string): Promise<T[]> {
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

function deleteStoreKeys(db: IDBDatabase, storeName: string, keys: string[]): Promise<void> {
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(storeName, 'readwrite')
      const store = tx.objectStore(storeName)
      for (const key of keys) store.delete(key)
      tx.oncomplete = () => resolve()
      tx.onerror = () => resolve()
      tx.onabort = () => resolve()
    } catch {
      resolve()
    }
  })
}

function putCacheEntry(db: IDBDatabase | null, entry: CacheEntry<unknown>): Promise<void> {
  if (!db) return Promise.resolve()
  return new Promise((resolve) => {
    try {
      const tx = db.transaction('cache', 'readwrite')
      tx.objectStore('cache').put(entry)
      tx.oncomplete = () => resolve()
      tx.onerror = () => resolve()
      tx.onabort = () => resolve()
    } catch {
      resolve()
    }
  })
}

export async function purgeLocalWorkspaceData(workspaceId: string): Promise<void> {
  if (typeof window === 'undefined' || !workspaceId) return
  const db = await openDb()
  const removedByStore = new Map<string, Set<string>>()
  const removedAllIds = new Set<string>()
  const removedSessionIds = new Set<string>()
  const removedInboxIds = new Set<string>()

  const registerRemoved = (storeName: string, key: string, id?: string) => {
    const set = removedByStore.get(storeName) ?? new Set<string>()
    set.add(key)
    removedByStore.set(storeName, set)
    if (id) removedAllIds.add(id)
    else removedAllIds.add(key)
  }

  const purgeStore = async (
    storeName: string,
    predicate: (record: Record<string, unknown>) => boolean,
  ) => {
    const memory = storeMemories.get(storeName)
    const merged = new Map<string, LocalRecord>()
    if (memory) {
      for (const [key, record] of memory) merged.set(key, record)
    }
    if (db) {
      const diskRows = await readAllStoreRows<unknown>(db, storeName)
      for (const rawRecord of diskRows) {
        if (!rawRecord || typeof rawRecord !== 'object') continue
        const record = rawRecord as LocalRecord
        const key =
          storeName === 'pending'
            ? String((record as { key?: unknown }).key ?? '')
            : String((record as { id?: unknown }).id ?? '')
        if (!key) continue
        const existing = merged.get(key)
        if (!existing) merged.set(key, record)
        // If memory has the row, prefer memory (it may contain newer optimistic data).
      }
    }
    const target = runtime.targets.get(storeName)
    const toRemove: Array<{ key: string; id?: string }> = []
    for (const [key, record] of merged) {
      if (!predicate(record)) continue
      const resolvedKey = target ? target.keyOf(record) : key
      const id =
        storeName === 'pending'
          ? String((record as { id?: unknown }).id ?? '')
          : String((record as { id?: unknown }).id ?? resolvedKey)
      toRemove.push({ key: resolvedKey, id })
    }
    if (toRemove.length === 0) return
    for (const { key, id } of toRemove) {
      memory?.delete(key)
      if (target) {
        target.records.delete(key)
        target.removed.add(key)
      }
      registerRemoved(storeName, key, id)
      notifyChange(storeName, key, { removed: true })
    }
    if (db) {
      await deleteStoreKeys(
        db,
        storeName,
        toRemove.map((entry) => entry.key),
      )
    }
  }

  const objectStores: Array<[string, (record: Record<string, unknown>) => boolean]> = [
    ['ideas', (record) => workspaceRefsFromValue(record, workspaceId)],
    ['goals', (record) => workspaceRefsFromValue(record, workspaceId)],
    ['events', (record) => workspaceRefsFromValue(record, workspaceId)],
    ['forms', (record) => workspaceRefsFromValue(record, workspaceId)],
    ['flows', (record) => workspaceRefsFromValue(record, workspaceId)],
    ['vault', (record) => workspaceRefsFromValue(record, workspaceId)],
    ['totp', (record) => workspaceRefsFromValue(record, workspaceId)],
    [
      'inboxConversations',
      (record) => {
        const matched = workspaceRefsFromValue(record, workspaceId)
        if (matched && typeof record.id === 'string' && record.id) removedInboxIds.add(record.id)
        return matched
      },
    ],
    [
      'agentSessions',
      (record) => {
        const matched = workspaceRefsFromValue(record, workspaceId)
        if (matched && typeof record.id === 'string' && record.id) removedSessionIds.add(record.id)
        return matched
      },
    ],
  ]

  for (const [storeName, predicate] of objectStores) {
    await purgeStore(storeName, predicate)
  }

  if (removedSessionIds.size > 0) {
    const sessionPredicate = (record: Record<string, unknown>) =>
      (typeof record.sessionId === 'string' && removedSessionIds.has(record.sessionId)) ||
      (typeof record.session_id === 'string' && removedSessionIds.has(record.session_id)) ||
      workspaceRefsFromValue(record, workspaceId)
    await purgeStore('agentMessages', sessionPredicate)
    await purgeStore('agentCheckpoints', sessionPredicate)
  } else {
    await purgeStore('agentMessages', (record) =>
      workspaceRefsFromValue(record, workspaceId),
    )
    await purgeStore('agentCheckpoints', (record) =>
      workspaceRefsFromValue(record, workspaceId),
    )
  }

  if (removedInboxIds.size > 0) {
    const inboxPredicate = (record: Record<string, unknown>) =>
      (typeof record.conversationId === 'string' && removedInboxIds.has(record.conversationId)) ||
      workspaceRefsFromValue(record, workspaceId)
    await purgeStore('inboxMessages', inboxPredicate)
    await purgeStore('inboxChannels', inboxPredicate)
    await purgeStore('inboxThreads', inboxPredicate)
    await purgeStore('inboxThreadMessages', inboxPredicate)
    await purgeStore('inboxDrafts', inboxPredicate)
  }

  const pendingPredicate = (record: Record<string, unknown>) => {
    if (workspaceRefsFromValue(record, workspaceId)) return true
    const source = (record as { sourceWorkspaceId?: unknown }).sourceWorkspaceId
    const target = (record as { targetWorkspaceId?: unknown }).targetWorkspaceId
    if (source === workspaceId || target === workspaceId) return true
    const id = typeof record.id === 'string' ? record.id : ''
    return Boolean(id && removedAllIds.has(id))
  }
  await purgeStore('pending', pendingPredicate)

  const memoryEntries = Array.from(memoryCache.entries())
  const mergedCache = new Map<string, CacheEntry<unknown>>()
  for (const [name, entry] of memoryEntries) mergedCache.set(name, entry)
  if (db) {
    const diskEntries = await readAllStoreRows<CacheEntry<unknown>>(db, 'cache')
    for (const rawEntry of diskEntries) {
      const entry = normalizeCacheEntry<unknown>(rawEntry)
      if (entry && !mergedCache.has(entry.name)) mergedCache.set(entry.name, entry)
    }
  }

  const detailKeys = ['form:', 'flow:', 'agent:session:', 'agent:messages:', 'agent:handoff:', 'form-responses:']
  for (const [name, entry] of mergedCache) {
    let nextItems: unknown[] | null = null
    if (name === 'shell' || name === 'notifications') continue
    if (
      name.startsWith('search_') ||
      (name.startsWith('workspace:invite-default:') && name.endsWith(`:${workspaceId}`)) ||
      (name.startsWith('workspace:invites:') && name.endsWith(`:${workspaceId}`)) ||
      name.endsWith(`_${workspaceId}`)
    ) {
      nextItems = []
    } else if (detailKeys.some((prefix) => name.startsWith(prefix))) {
      const removed = entry.items.some((item) => {
        if (!item || typeof item !== 'object') return false
        const record = item as Record<string, unknown>
        const id = typeof record.id === 'string' ? record.id : ''
        const sessionId = typeof record.sessionId === 'string' ? record.sessionId : ''
        return (
          (id && removedAllIds.has(id)) ||
          (sessionId && removedSessionIds.has(sessionId)) ||
          workspaceRefsFromValue(record, workspaceId)
        )
      })
      if (removed) nextItems = []
    } else {
      const filtered = entry.items.filter((item) => {
        if (!item || typeof item !== 'object') return true
        const record = item as Record<string, unknown>
        const id = typeof record.id === 'string' ? record.id : ''
        const sessionId = typeof record.sessionId === 'string' ? record.sessionId : ''
        if (id && removedAllIds.has(id)) return false
        if (sessionId && removedSessionIds.has(sessionId)) return false
        if (workspaceRefsFromValue(record, workspaceId)) return false
        const payload = record.payload
        if (payload && typeof payload === 'object' && workspaceRefsFromValue(payload, workspaceId)) {
          return false
        }
        return true
      })
      if (filtered.length !== entry.items.length) nextItems = filtered
    }
    if (!nextItems) continue
    const nextEntry: CacheEntry<unknown> = {
      name,
      items: nextItems,
      savedAt: new Date().toISOString(),
    }
    memoryCache.set(name, nextEntry)
    notifyChange('cache', name, { cacheEntry: nextEntry })
    await putCacheEntry(db, nextEntry)
  }

  try {
    const storageKey = 'kylrix_active_workspace'
    if (window.localStorage.getItem(storageKey) === workspaceId) {
      window.localStorage.removeItem(storageKey)
      window.dispatchEvent(new CustomEvent('kylrix:active-workspace-changed'))
    }
  } catch {
    /* storage unavailable */
  }
}
