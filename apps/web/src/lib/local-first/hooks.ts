import { useCallback, useEffect, useState } from 'react'
import type { ObjectKind } from './queue'
import { STORE_BY_KIND, listLocalRows } from './registry'
import type { LocalRow } from './registry'
import { readCache, subscribeLocalChanges } from '../offline/store'

export function useCachedRows<T>(name: string, fallbackName?: string) {
  const [rows, setRows] = useState<T[]>([])

  const reload = useCallback(() => {
    void readCache<T>(name)
      .then(async (next) => {
        if (next.length > 0 || !fallbackName) return next
        return readCache<T>(fallbackName)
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
