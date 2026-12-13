export type LocalRecord = { id: string }

const DB_NAME = 'kylrix-local'
const DB_VERSION = 3
const STORES: Record<string, string> = {
  ideas: 'id',
  goals: 'id',
  events: 'id',
  forms: 'id',
  cache: 'name',
}

let dbPromise: Promise<IDBDatabase | null> | null = null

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
        tx.oncomplete = () => resolve()
        tx.onerror = () => resolve()
      })
    },
    async remove(id: string): Promise<void> {
      const db = await openDb()
      if (!db) return
      await new Promise<void>((resolve) => {
        const tx = db.transaction(storeName, 'readwrite')
        tx.objectStore(storeName).delete(id)
        tx.oncomplete = () => resolve()
        tx.onerror = () => resolve()
      })
    },
  }
}

type CacheEntry<T> = { name: string; items: T[]; savedAt: string }

export async function writeCache<T>(name: string, items: T[]): Promise<void> {
  const db = await openDb()
  if (!db) return
  await new Promise<void>((resolve) => {
    const tx = db.transaction('cache', 'readwrite')
    tx.objectStore('cache').put({ name, items, savedAt: new Date().toISOString() })
    tx.oncomplete = () => resolve()
    tx.onerror = () => resolve()
  })
}

export async function readCache<T>(name: string): Promise<T[]> {
  const db = await openDb()
  if (!db) return []
  return new Promise((resolve) => {
    const tx = db.transaction('cache', 'readonly')
    const request = tx.objectStore('cache').get(name)
    request.onsuccess = () => {
      const entry = request.result as CacheEntry<T> | undefined
      resolve(entry?.items ?? [])
    }
    request.onerror = () => resolve([])
  })
}
