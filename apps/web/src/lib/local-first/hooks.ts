import { useCallback, useEffect, useRef, useState } from 'react'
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

function cacheItems<T>(entry: { items?: unknown } | null | undefined): T[] {
  return Array.isArray(entry?.items) ? (entry.items as T[]) : []
}

export function useCachedRows<T>(name: string, fallbackName?: string) {
  const readMemoryRows = useCallback((): T[] => {
    const primary = readCacheSync<T>(name)
    if (primary) return cacheItems<T>(primary)
    const fallback = fallbackName ? readCacheSync<T>(fallbackName) : null
    return cacheItems<T>(fallback)
  }, [name, fallbackName])
  const [rows, setRows] = useState<T[]>(readMemoryRows)
  const lookupKey = `${name}\u0000${fallbackName ?? ''}`
  const lookupRef = useRef(lookupKey)
  if (lookupRef.current !== lookupKey) {
    lookupRef.current = lookupKey
    setRows(readMemoryRows())
  }

  const applyMemory = useCallback(() => {
    const primary = readCacheSync<T>(name)
    const primaryItems = cacheItems<T>(primary)
    if (primary && (primaryItems.length > 0 || !fallbackName)) {
      setRows(primaryItems)
      return true
    }
    if (fallbackName) {
      const fallback = readCacheSync<T>(fallbackName)
      if (fallback) {
        setRows(cacheItems<T>(fallback))
        return true
      }
    }
    if (primary) {
      setRows(primaryItems)
      return true
    }
    return false
  }, [name, fallbackName])

  const reload = useCallback(() => {
    void readCacheEntry<T>(name)
      .catch(() => null)
      .then(async (entry) => {
        const entryItems = cacheItems<T>(entry)
        if (entry && (entryItems.length > 0 || !fallbackName)) return entryItems
        if (!fallbackName) return entryItems
        const fallback = await readCacheEntry<T>(fallbackName).catch(() => null)
        const fallbackItems = cacheItems<T>(fallback)
        if (fallbackItems.length > 0) return fallbackItems
        return fallbackItems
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
  const [rows, setRows] = useState<T[]>(() => {
    const local = listLocalRowsSync(kind)
    return (Array.isArray(local) ? local : []) as unknown as T[]
  })
  const [ready, setReady] = useState(false)

  const reload = useCallback(() => {
    void listLocalRows(kind)
      .then((next) => {
        setRows((Array.isArray(next) ? next : []) as T[])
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
      if (change.batch) {
        setRows(listLocalRowsSync(kind) as unknown as T[])
        setReady(true)
        scheduleReload()
        return
      }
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
  const items = cacheItems<T>(entry)
  return items.find((row) => row.id === id) ?? null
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
      if (change.store === STORE_BY_KIND[kind] && (change.id === id || change.batch)) {
        if (change.batch) {
          const changed = Array.isArray(change.records)
            ? change.records.some((record) => record.id === id)
            : change.id === id
          if (changed) setRow(readSync())
          return
        }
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
