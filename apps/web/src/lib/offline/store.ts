export type LocalRecord = { id: string }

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
const changeChannel =
  typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('kylrix-local-change') : null

export type LocalChangeDetail = { store: string; id: string }

function notifyChange(storeName: string, id: string): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent<LocalChangeDetail>('kylrix-local-change', {
        detail: { store: storeName, id },
      }),
    )
  }
  try {
    changeChannel?.postMessage({ store: storeName, id })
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
  const onMessage = (event: MessageEvent<LocalChangeDetail>) => {
    if (event.data.store) listener(event.data)
  }
  window.addEventListener('kylrix-local-change', onEvent)
  changeChannel?.addEventListener('message', onMessage)
  return () => {
    window.removeEventListener('kylrix-local-change', onEvent)
    changeChannel?.removeEventListener('message', onMessage)
  }
}

function openDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null)
  if (!dbPromise) {
    dbPromise = new Promise((resolve) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION)
      request.onupgradeneeded = () => {
        const db = request.result
        for (const [name, keyPath] of Object.entries(STORES)) {
          if (!db.objectStoreNames.contains(name)) {
            db.createObjectStore(name, { keyPath })
          }
        }
      }
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => resolve(null)
    })
  }
  return dbPromise
}

export function createLocalStore<T extends LocalRecord>(storeName: string) {
  return {
    async list(): Promise<T[]> {
      const db = await openDb()
      if (!db) return []
      return new Promise((resolve) => {
        const tx = db.transaction(storeName, 'readonly')
        const request = tx.objectStore(storeName).getAll()
        request.onsuccess = () => resolve(request.result as T[])
        request.onerror = () => resolve([])
      })
    },
    async save(record: T): Promise<void> {
      const db = await openDb()
      if (!db) return
      await new Promise<void>((resolve) => {
        const tx = db.transaction(storeName, 'readwrite')
        tx.objectStore(storeName).put(record)
        tx.oncomplete = () => {
          notifyChange(storeName, record.id)
          resolve()
        }
        tx.onerror = () => resolve()
      })
    },
    async remove(id: string): Promise<void> {
      const db = await openDb()
      if (!db) return
      await new Promise<void>((resolve) => {
        const tx = db.transaction(storeName, 'readwrite')
        tx.objectStore(storeName).delete(id)
        tx.oncomplete = () => {
          notifyChange(storeName, id)
          resolve()
        }
        tx.onerror = () => resolve()
      })
    },
  }
}

export type CacheEntry<T> = { name: string; items: T[]; savedAt: string }

const memoryCache = new Map<string, CacheEntry<unknown>>()

export function listCacheSync<T = unknown>(namePrefix?: string): CacheEntry<T>[] {
  const entries = Array.from(memoryCache.values()) as CacheEntry<T>[]
  if (!namePrefix) return entries
  return entries.filter((entry) => entry.name.startsWith(namePrefix))
}

export function readCacheSync<T>(name: string): CacheEntry<T> | null {
  const entry = memoryCache.get(name)
  return (entry as CacheEntry<T> | undefined) ?? null
}

function rememberCacheEntry<T>(entry: CacheEntry<T>): void {
  if (typeof window === 'undefined') return
  memoryCache.set(entry.name, entry)
}

function fingerprint(items: unknown[]): string {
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
  if (typeof window !== 'undefined') {
    const previous = memoryCache.get(name) as CacheEntry<T> | undefined
    const changed = !previous || fingerprint(previous.items) !== fingerprint(items)
    rememberCacheEntry({
      name,
      items: changed ? items : previous.items,
      savedAt: new Date().toISOString(),
    })
    if (changed) notifyChange('cache', name)
  }
  const db = await openDb()
  if (!db) return
  await new Promise<void>((resolve) => {
    const tx = db.transaction('cache', 'readwrite')
    const store = tx.objectStore('cache')
    const existing = store.get(name)
    existing.onsuccess = () => {
      const previous = existing.result as CacheEntry<T> | undefined
      if (previous && fingerprint(previous.items) === fingerprint(items)) {
        store.put({ name, items: previous.items, savedAt: new Date().toISOString() })
        return
      }
      store.put({ name, items, savedAt: new Date().toISOString() })
      notifyChange('cache', name)
    }
    tx.oncomplete = () => resolve()
    tx.onerror = () => resolve()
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
      const entry = request.result as CacheEntry<T> | undefined
      if (entry) rememberCacheEntry(entry)
      resolve(entry ?? null)
    }
    request.onerror = () => resolve(null)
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
