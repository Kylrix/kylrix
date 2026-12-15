import { useCallback, useEffect, useState } from 'react'
import type { ObjectKind } from './queue'
import {
  CACHE_BY_KIND,
  STORE_BY_KIND,
  getLocalRow,
  getLocalRowSync,
  isDeletedRow,
  listLocalRows,
  listLocalRowsSync,
} from './registry'
import type { LocalRow } from './registry'
import { readCacheEntry, readCacheSync, subscribeLocalChanges } from '../offline/store'

export function useCachedRows<T>(name: string, fallbackName?: string) {
  const [rows, setRows] = useState<T[]>(() => {
    const primary = readCacheSync<T>(name)
    if (primary) return primary.items
    const fallback = fallbackName ? readCacheSync<T>(fallbackName) : null
    return fallback?.items ?? []
  })

  const applyMemory = useCallback(() => {
    const primary = readCacheSync<T>(name)
    if (primary && (primary.items.length > 0 || !fallbackName)) {
      setRows(primary.items)
      return true
    }
    if (fallbackName) {
      const fallback = readCacheSync<T>(fallbackName)
      if (fallback) {
        setRows(fallback.items)
        return true
      }
    }
    if (primary) {
      setRows(primary.items)
      return true
    }
    return false
  }, [name, fallbackName])

  const reload = useCallback(() => {
    void readCacheEntry<T>(name)
      .catch(() => null)
      .then(async (entry) => {
        if (entry && (entry.items.length > 0 || !fallbackName)) return entry.items
        if (!fallbackName) return entry?.items ?? []
        const fallback = await readCacheEntry<T>(fallbackName).catch(() => null)
        if (fallback && fallback.items.length > 0) return fallback.items
        return entry?.items ?? fallback?.items ?? []
      })
      .then((next) => setRows(next))
      .catch(() => {})
  }, [name, fallbackName])

  useEffect(() => {
    reload()
  }, [reload])

  useEffect(
    () =>
      subscribeLocalChanges((change) => {
        if (change.store !== 'cache') return
        if (change.id !== name && change.id !== fallbackName) return
        applyMemory()
        reload()
      }),
    [name, fallbackName, applyMemory, reload],
  )

  return rows
}

export function useLocalRows<T extends LocalRow>(kind: ObjectKind) {
  const [rows, setRows] = useState<T[]>(
    () => listLocalRowsSync(kind) as unknown as T[],
  )
  const [ready, setReady] = useState(false)

  const reload = useCallback(() => {
    void listLocalRows(kind)
      .then((next) => {
        setRows(next as T[])
        setReady(true)
      })
      .catch(() => {
        setReady(true)
      })
  }, [kind])

  useEffect(() => {
    reload()
  }, [reload])

  useEffect(() => {
    const storeName = STORE_BY_KIND[kind]
    let timer: number | null = null
    const scheduleReload = () => {
      if (timer !== null) window.clearTimeout(timer)
      timer = window.setTimeout(() => {
        timer = null
        reload()
      }, 16)
    }
    const unsubscribe = subscribeLocalChanges((change) => {
      if (change.store !== storeName) return
      if (change.removed) {
        setRows((previous) => previous.filter((row) => row.id !== change.id))
      } else if (change.record && typeof change.record === 'object' && change.record.id) {
        const record = change.record as unknown as T
        setRows((previous) => {
          const index = previous.findIndex((row) => row.id === record.id)
          if (index === -1) return [record, ...previous]
          const next = previous.slice()
          next[index] = record
          return next
        })
        setReady(true)
      }
      scheduleReload()
    })
    return () => {
      if (timer !== null) window.clearTimeout(timer)
      unsubscribe()
    }
  }, [kind, reload])

  return { rows, ready, reload }
}

function findInCache<T extends { id?: string }>(name: string, id: string): T | null {
  const entry = readCacheSync<T>(name)
  return entry?.items.find((row) => row.id === id) ?? null
}

export function useLiveObjectRow<T extends LocalRow>(
  kind: ObjectKind,
  id: string,
  detailCacheName?: string,
): T | null {
  const cacheName = CACHE_BY_KIND[kind]
  const readSync = useCallback((): T | null => {
    const local = getLocalRowSync(kind, id)
    if (local) return isDeletedRow(local) ? null : (local as T)
    if (detailCacheName) {
      const detail = findInCache<T>(detailCacheName, id)
      if (detail) return detail
    }
    return findInCache<T>(cacheName, id)
  }, [kind, id, cacheName, detailCacheName])

  const [row, setRow] = useState<T | null>(readSync)

  useEffect(() => {
    let cancelled = false
    setRow(readSync())
    const unsub = subscribeLocalChanges((change) => {
      if (change.store === STORE_BY_KIND[kind] && change.id === id) {
        if (change.removed) {
          setRow(readSync())
        } else if (change.record && typeof change.record === 'object' && change.record.id) {
          const record = change.record as T
          setRow(isDeletedRow(record) ? null : record)
        }
        return
      }
      if (change.store !== 'cache') return
      if (change.id !== cacheName && change.id !== detailCacheName) return
      const local = getLocalRowSync(kind, id)
      if (local) {
        setRow(isDeletedRow(local) ? null : (local as T))
        return
      }
      setRow(readSync())
    })
    void getLocalRow(kind, id)
      .catch(() => null)
      .then((local) => {
        if (cancelled) return
        if (local) {
          setRow(isDeletedRow(local) ? null : (local as T))
          return
        }
        const cached = readSync()
        if (cached) setRow(cached)
      })
    return () => {
      cancelled = true
      unsub()
    }
  }, [kind, id, cacheName, detailCacheName, readSync])

  return row
}
