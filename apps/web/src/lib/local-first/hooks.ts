import { useCallback, useEffect, useState } from 'react'
import type { ObjectKind } from './queue'
import { STORE_BY_KIND, listLocalRows } from './registry'
import type { LocalRow } from './registry'
import { readCacheEntry, readCacheSync, subscribeLocalChanges } from '../offline/store'

export function useCachedRows<T>(name: string, fallbackName?: string) {
  const [rows, setRows] = useState<T[]>(() => {
    const primary = readCacheSync<T>(name)
    if (primary) return primary.items
    const fallback = fallbackName ? readCacheSync<T>(fallbackName) : null
    return fallback?.items ?? []
  })

  const reload = useCallback(() => {
    void readCacheEntry<T>(name)
      .catch(() => null)
      .then(async (entry) => {
        if (entry) return entry.items
        if (!fallbackName) return []
        const fallback = await readCacheEntry<T>(fallbackName).catch(() => null)
        return fallback?.items ?? []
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
        if (change.id === name || (fallbackName && change.id === fallbackName)) reload()
      }),
    [name, fallbackName, reload],
  )

  return rows
}

export function useLocalRows<T extends LocalRow>(kind: ObjectKind) {
  const [rows, setRows] = useState<T[]>([])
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
    const unsubscribe = subscribeLocalChanges((change) => {
      if (change.store !== storeName) return
      if (timer !== null) window.clearTimeout(timer)
      timer = window.setTimeout(() => {
        timer = null
        reload()
      }, 16)
    })
    return () => {
      if (timer !== null) window.clearTimeout(timer)
      unsubscribe()
    }
  }, [kind, reload])

  return { rows, ready, reload }
}
