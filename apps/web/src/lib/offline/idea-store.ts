import type { Idea } from '../../server/ideas'

export type LocalIdea = Idea & { localOnly: true }

const DB_NAME = 'kylrix-local'
const DB_VERSION = 1
const STORE = 'ideas'

let dbPromise: Promise<IDBDatabase | null> | null = null

function openDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null)
  if (!dbPromise) {
    dbPromise = new Promise((resolve) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION)
      request.onupgradeneeded = () => {
        const db = request.result
        if (!db.objectStoreNames.contains(STORE)) {
          db.createObjectStore(STORE, { keyPath: 'id' })
        }
      }
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => resolve(null)
    })
  }
  return dbPromise
}

export async function listLocalIdeas(): Promise<LocalIdea[]> {
  const db = await openDb()
  if (!db) return []
  return new Promise((resolve) => {
    const tx = db.transaction(STORE, 'readonly')
    const request = tx.objectStore(STORE).getAll()
    request.onsuccess = () => {
      const rows = request.result as LocalIdea[]
      resolve(rows.sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1)))
    }
    request.onerror = () => resolve([])
  })
}

export async function saveLocalIdea(idea: LocalIdea): Promise<void> {
  const db = await openDb()
  if (!db) return
  await new Promise<void>((resolve) => {
    const tx = db.transaction(STORE, 'readwrite')
    tx.objectStore(STORE).put(idea)
    tx.oncomplete = () => resolve()
    tx.onerror = () => resolve()
  })
}

export async function deleteLocalIdea(id: string): Promise<void> {
  const db = await openDb()
  if (!db) return
  await new Promise<void>((resolve) => {
    const tx = db.transaction(STORE, 'readwrite')
    tx.objectStore(STORE).delete(id)
    tx.oncomplete = () => resolve()
    tx.onerror = () => resolve()
  })
}

export function buildLocalIdea(input: { title?: string; content?: string; workspaceId?: string | null }): LocalIdea {
  const content = String(input.content ?? '')
  const now = new Date().toISOString()
  const title =
    String(input.title ?? '').trim() ||
    content.trim().split('\n')[0]?.slice(0, 206) ||
    'Untitled'
  return {
    id: crypto.randomUUID(),
    title,
    content,
    summary: null,
    tags: [],
    isPinned: false,
    isLocked: false,
    isEncrypted: false,
    isPublic: false,
    workspaceId: input.workspaceId ?? null,
    createdAt: now,
    updatedAt: now,
    localOnly: true,
  }
}
