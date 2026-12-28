import { useCallback, useEffect, useRef, useState } from 'react'
import {
  readCacheEntry,
  readCacheSync,
  subscribeLocalChanges,
  writeCache,
} from '../offline/store'
import { LOCAL_FIRST_RETRY_MS, LOCAL_FIRST_TTL_MS } from './freshness'
import { chooseMergeRow, isTrashedRow } from './merge'
import { isDeletedRow, isPendingRow } from './registry'
import type { LocalRow } from './registry'

export type LocalFirstCollectionOptions<T> = {
  cacheName: string
  fallbackName?: string
  initialRows?: T[]
  initialFromServer?: boolean
  initialOffline?: boolean
  enabled?: boolean
  fetchRemote?: () => Promise<T[]>
  writeRemote?: (rows: T[]) => Promise<unknown> | unknown
  revalidateKey?: string
  alwaysRevalidate?: boolean
  hasScopedRows?: (rows: T[]) => boolean
  onFetched?: (rows: T[]) => void
}

export type LocalFirstCollectionResult<T> = {
  rows: T[]
  setRows: (rows: T[]) => void
  offline: boolean
  error: Error | null
  loaded: boolean
  refresh: (force?: boolean) => void
}

function isFreshEntry(entry: { savedAt?: string | null } | null): boolean {
  if (!entry?.savedAt) return false
  const savedAt = Date.parse(entry.savedAt)
  return Number.isFinite(savedAt) && Date.now() - savedAt < LOCAL_FIRST_TTL_MS
}

const CACHE_KIND_MAP: Record<string, string[]> = {
  ideas: ['idea'],
  goals: ['goal'],
  events: ['event'],
  forms: ['form'],
  flows: ['flow'],
  'flow-installed-ids': ['flow'],
  'discover-flows': ['flow'],
  'agent-sessions': ['agent'],
  feed: ['feed'],
  trash: ['idea', 'goal', 'event', 'form', 'flow', 'vault', 'totp', 'agent', 'inbox'],
  tags: ['idea', 'goal', 'event', 'form', 'flow', 'vault'],
  vault: ['vault'],
  'vault:secrets': ['vault'],
  totp: ['totp'],
  'vault:totp': ['totp'],
  inbox: ['inbox'],
  inboxMessages: ['inbox_message'],
  inboxChannels: ['inbox_channel'],
  inboxThreads: ['inbox_thread'],
  inboxThreadMessages: ['inbox_thread_message'],
  inboxDrafts: ['inbox_draft'],
}

function kindsForCache(cacheName: string): string[] {
  if (cacheName.startsWith('search_')) return ['*']
  return CACHE_KIND_MAP[cacheName] ?? []
}

const lastRefreshFailures = new Map<string, number>()

export function useLocalFirstCollection<T>(options: LocalFirstCollectionOptions<T>): LocalFirstCollectionResult<T> {
  const {
    cacheName,
    fallbackName,
    initialRows,
    initialFromServer = false,
    initialOffline = false,
    enabled = true,
    revalidateKey = '',
  } = options
  const optionsRef = useRef(options)
  optionsRef.current = options
  const seededKeyRef = useRef<string | null>(null)
  const previousCacheKeyRef = useRef(cacheName)
  const previousRevalidateKeyRef = useRef(revalidateKey)
  const requestSeqRef = useRef(0)

  const [rows, setRowsState] = useState<T[]>(() => {
    const memory =
      readCacheSync<T>(cacheName) ?? (fallbackName ? readCacheSync<T>(fallbackName) : null)
    if (initialFromServer && initialRows && initialRows.length > 0) return initialRows
    if (memory && memory.items.length > 0) return memory.items
    return initialRows ?? []
  })
  const rowsRef = useRef(rows)
  const setRows = useCallback((next: T[]) => {
    rowsRef.current = next
    setRowsState(next)
  }, [])

  const [offline, setOffline] = useState(initialOffline)
  const [error, setError] = useState<Error | null>(null)
  const [loaded, setLoaded] = useState(() => {
    if (initialFromServer) return true
    return Boolean(readCacheSync<T>(cacheName) ?? (fallbackName ? readCacheSync<T>(fallbackName) : null))
  })
  const [retry, setRetry] = useState({ tick: 0, force: false })
  const refresh = useCallback((force = true) => {
    setRetry((previous) => ({ tick: previous.tick + 1, force }))
  }, [])

  const persist = useCallback(async (items: T[], key: string) => {
    const writer = optionsRef.current.writeRemote
    if (writer) {
      await writer(items)
      return
    }
    await writeCache(key, items)
  }, [])

  useEffect(() => {
    if (previousCacheKeyRef.current === cacheName) return
    previousCacheKeyRef.current = cacheName
    const memory =
      readCacheSync<T>(cacheName) ?? (fallbackName ? readCacheSync<T>(fallbackName) : null)
    setRows(memory?.items ?? (initialFromServer && initialRows ? initialRows : []))
    setError(null)
    setOffline(initialOffline)
    setLoaded(Boolean(memory) || initialFromServer)
  }, [cacheName, fallbackName, initialFromServer, initialOffline, initialRows, setRows])

  useEffect(() => {
    if (!initialFromServer || !initialRows) return
    if (seededKeyRef.current === cacheName) return
    seededKeyRef.current = cacheName
    const existing =
      readCacheSync<T>(cacheName) ??
      (fallbackName ? readCacheSync<T>(fallbackName) : null)
    if (initialRows.length === 0 && existing && existing.items.length > 0) return
    setRows(initialRows)
    void persist(initialRows, cacheName).catch(() => undefined)
  }, [cacheName, fallbackName, initialFromServer, initialRows, persist, setRows])

  useEffect(() => {
    let cancelled = false
    const applyEntry = (entry: { items: T[] } | null, forceApply: boolean) => {
      if (!entry) return
      if (!forceApply && rowsRef.current.length > 0) return
      if (rowsRef.current === entry.items) return
      setRows(entry.items)
      setLoaded(true)
    }
    const read = async (fromNotification: boolean) => {
      const scoped = await readCacheEntry<T>(cacheName).catch(() => null)
      let chosen = scoped
      if ((!chosen || chosen.items.length === 0) && fallbackName) {
        const fallback = await readCacheEntry<T>(fallbackName).catch(() => null)
        if (fallback && fallback.items.length > 0) chosen = fallback
      }
      if (cancelled) return
      if (fromNotification) {
        if (chosen) applyEntry(chosen, true)
      } else if (!initialFromServer || rowsRef.current.length === 0) {
        applyEntry(chosen, rowsRef.current.length === 0)
      }
      setLoaded(true)
    }
    void read(false)
    const unsubscribe = subscribeLocalChanges((change) => {
      if (change.store !== 'cache') return
      if (change.id !== cacheName && change.id !== fallbackName) return
      void read(true)
    })
    return () => {
      cancelled = true
      unsubscribe()
    }
  }, [cacheName, fallbackName, initialFromServer, setRows])

  useEffect(() => {
    const kinds = kindsForCache(cacheName)
    if (kinds.length === 0) return
    const onRemote = (event: Event) => {
      const detail = (
        event as CustomEvent<{ kind?: string; payload?: { restored?: boolean } | null } | null>
      ).detail
      const kind = detail?.kind
      if (!kind) return
      if (!kinds.includes('*') && !kinds.includes(kind)) return
      if (detail.payload?.restored === true) {
        refresh(true)
        return
      }
      const memory =
        readCacheSync<T>(cacheName) ?? (fallbackName ? readCacheSync<T>(fallbackName) : null)
      if (memory) setRows(memory.items)
      refresh(true)
    }
    window.addEventListener('kylrix-remote-change', onRemote)
    return () => window.removeEventListener('kylrix-remote-change', onRemote)
  }, [cacheName, fallbackName, refresh, setRows])

  useEffect(() => {
    const kinds = kindsForCache(cacheName)
    if (kinds.length === 0) return
    const onRestored = (event: Event) => {
      const detail = (event as CustomEvent<{ kind?: string } | null>).detail
      const kind = detail?.kind
      if (!kind) return
      if (!kinds.includes('*') && !kinds.includes(kind)) return
      refresh(true)
    }
    window.addEventListener('kylrix-local-restored', onRestored)
    return () => window.removeEventListener('kylrix-local-restored', onRestored)
  }, [cacheName, refresh])

  useEffect(() => {
    const current = optionsRef.current
    if (!enabled || !current.fetchRemote) return
    let cancelled = false
    const isCancelled = () => cancelled
    const seq = ++requestSeqRef.current
    const revalidateChanged = previousRevalidateKeyRef.current !== revalidateKey
    previousRevalidateKeyRef.current = revalidateKey
    const run = async () => {
      const forceRevalidate = retry.force || Boolean(optionsRef.current.alwaysRevalidate)
      const scopeMatcher = optionsRef.current.hasScopedRows
      const seededRows = initialRows ?? []
      const seededFresh =
        initialFromServer &&
        seededKeyRef.current === cacheName &&
        seededRows.length > 0 &&
        (!scopeMatcher || scopeMatcher(seededRows))
      if (!forceRevalidate && !revalidateChanged && seededFresh) {
        setOffline(false)
        setError(null)
        setLoaded(true)
        return
      }
      const cachedEntry = await readCacheEntry<T>(cacheName).catch(() => null)
      if (isCancelled() || seq !== requestSeqRef.current) return
      const cachedHasScope = !cachedEntry || !scopeMatcher || scopeMatcher(cachedEntry.items)
      if (
        !forceRevalidate &&
        !revalidateChanged &&
        cachedEntry &&
        cachedHasScope &&
        isFreshEntry(cachedEntry)
      ) {
        setRows(cachedEntry.items)
        setOffline(false)
        setError(null)
        setLoaded(true)
        return
      }
      const failedAt = lastRefreshFailures.get(cacheName)
      if (
        !forceRevalidate &&
        !revalidateChanged &&
        cachedEntry &&
        cachedHasScope &&
        failedAt &&
        Date.now() - failedAt < LOCAL_FIRST_RETRY_MS
      ) {
        setRows(cachedEntry.items)
        setOffline(true)
        setLoaded(true)
        return
      }
      const startedAt = Date.now()
      const allowTrashedRows = cacheName === 'trash'
      const hiddenRow = (row: LocalRow) =>
        isDeletedRow(row) || (!allowTrashedRows && isTrashedRow(row))
      const startEntry = await readCacheEntry<T>(cacheName).catch(() => null)
      const startIds = new Set<string>(
        (startEntry?.items ?? [])
          .map((row) => (row as { id?: unknown } | null)?.id)
          .filter((id): id is string => typeof id === 'string'),
      )
      try {
        const remote = await current.fetchRemote!()
        if (isCancelled() || seq !== requestSeqRef.current) return
        const existingEntry = await readCacheEntry<T>(cacheName).catch(() => null)
        if (isCancelled() || seq !== requestSeqRef.current) return
        const existing = existingEntry?.items ?? []
        if (remote.length === 0 && existing.length > 0) {
          setRows(existing)
          await persist(existing, cacheName)
          lastRefreshFailures.delete(cacheName)
          setOffline(false)
          setError(null)
          setLoaded(true)
          optionsRef.current.onFetched?.(existing)
          return
        }
        const existingById = new Map(
          existing
            .filter((row): row is T & { id: string } =>
              Boolean(row && typeof row === 'object' && 'id' in row),
            )
            .map((row) => [row.id, row]),
        )
        const remoteIds = new Set<string>()
        const merged: T[] = []
        for (const row of remote) {
          const record = row as T & { id?: string; updatedAt?: string | null }
          if (!record.id) {
            merged.push(row)
            continue
          }
          remoteIds.add(record.id)
          const remoteRow = record as unknown as LocalRow
          const cached = existingById.get(record.id)
          if (cached) {
            const cachedRow = cached as unknown as LocalRow
            if (hiddenRow(cachedRow) || hiddenRow(remoteRow)) continue
            const picked = chooseMergeRow<LocalRow>(cachedRow, remoteRow) as unknown as T | null
            merged.push(picked ?? row)
            continue
          }
          if (hiddenRow(remoteRow)) continue
          merged.push(row)
        }
        for (const row of existing) {
          const record = row as T & { id?: string; updatedAt?: string | null }
          if (!record.id || remoteIds.has(record.id)) continue
          const localRecord = row as unknown as LocalRow
          if (hiddenRow(localRecord)) continue
          const updatedAt = record.updatedAt ? Date.parse(record.updatedAt) : Number.NaN
          const pendingLocal = isPendingRow(localRecord)
          const appearedDuringFetch = !startIds.has(record.id)
          if (
            pendingLocal ||
            appearedDuringFetch ||
            (Number.isFinite(updatedAt) && updatedAt >= startedAt - 1000)
          ) {
            merged.push(row)
          }
        }
        const latestEntry = await readCacheEntry<T>(cacheName).catch(() => null)
        if (isCancelled() || seq !== requestSeqRef.current) return
        if (latestEntry) {
          const removedIds = new Set<string>()
          const mergedIndex = new Map<string, number>()
          merged.forEach((row, index) => {
            const id = (row as { id?: unknown } | null)?.id
            if (typeof id === 'string') mergedIndex.set(id, index)
          })
          for (const row of latestEntry.items) {
            const record = row as T & { id?: string; updatedAt?: string | null }
            if (!record.id) continue
            const localRecord = row as unknown as LocalRow
            if (isDeletedRow(localRecord)) {
              removedIds.add(record.id)
              continue
            }
            if (!allowTrashedRows && isTrashedRow(localRecord)) continue
            const index = mergedIndex.get(record.id)
            if (index === undefined) {
              if (startIds.has(record.id)) continue
              merged.push(row)
              mergedIndex.set(record.id, merged.length - 1)
              continue
            }
            const mergedRow = merged[index] as unknown as LocalRow
            merged[index] = chooseMergeRow<LocalRow>(mergedRow, localRecord) as unknown as T
          }
          if (removedIds.size > 0) {
            for (let index = merged.length - 1; index >= 0; index -= 1) {
              const id = (merged[index] as { id?: unknown } | null)?.id
              if (typeof id === 'string' && removedIds.has(id)) merged.splice(index, 1)
            }
          }
        }
        setRows(merged)
        await persist(merged, cacheName)
        lastRefreshFailures.delete(cacheName)
        setOffline(false)
        setError(null)
        setLoaded(true)
        optionsRef.current.onFetched?.(merged)
      } catch (caught) {
        if (isCancelled() || seq !== requestSeqRef.current) return
        lastRefreshFailures.set(cacheName, Date.now())
        const fallbackEntry = await readCacheEntry<T>(cacheName).catch(() => null)
        const fallbackItems =
          fallbackEntry?.items && fallbackEntry.items.length > 0
            ? fallbackEntry.items
            : (readCacheSync<T>(cacheName)?.items ??
              (fallbackName ? readCacheSync<T>(fallbackName)?.items : null))
        if (fallbackItems && fallbackItems.length > 0 && rowsRef.current.length === 0) {
          setRows(fallbackItems)
        }
        setOffline(true)
        setError(caught instanceof Error ? caught : new Error('Could not refresh'))
        setLoaded(true)
      }
    }
    void run()
    return () => {
      cancelled = true
    }
  }, [cacheName, fallbackName, enabled, revalidateKey, retry.tick, retry.force, initialFromServer, initialRows, persist, setRows])

  useEffect(() => {
    if (!enabled || !optionsRef.current.fetchRemote) return
    const onVisible = () => {
      if (document.visibilityState !== 'visible') return
      refresh(false)
    }
    const onOnline = () => {
      lastRefreshFailures.delete(cacheName)
      refresh(false)
    }
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('online', onOnline)
    return () => {
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('online', onOnline)
    }
  }, [cacheName, enabled, refresh])

  return { rows, setRows, offline, error, loaded, refresh }
}

export async function readFreshCollection<T>(
  cacheName: string,
  fallbackName?: string,
): Promise<{ items: T[]; fresh: boolean; savedAt: string | null }> {
  const entry =
    (await readCacheEntry<T>(cacheName).catch(() => null)) ??
    (fallbackName ? await readCacheEntry<T>(fallbackName).catch(() => null) : null)
  return {
    items: entry?.items ?? [],
    fresh: isFreshEntry(entry),
    savedAt: entry?.savedAt ?? null,
  }
}
