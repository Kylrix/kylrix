import { useEffect, useMemo, useRef, useState } from 'react'
import { searchUsers } from '../../server/user-search'
import type { UserSearchResult } from '../../server/user-search'
import { readCacheSync, subscribeLocalChanges } from '../offline/store'
import type { SearchUserCacheRow } from '../offline/quick-search'

const LIVE_SEARCH_DEBOUNCE_MS = 180
const DEFAULT_LIMIT = 8
const MAX_LIMIT = 20

function normalizedNeedle(raw: string): string {
  return raw.trim().replace(/^@+/, '').trim().toLowerCase()
}

function isCachedUserRow(value: unknown): value is SearchUserCacheRow {
  if (!value || typeof value !== 'object') return false
  const id = (value as { id?: unknown }).id
  return typeof id === 'string' && id.length > 0
}

function readCachedUsers(): SearchUserCacheRow[] {
  const entry = readCacheSync<unknown>('search_users')
  return Array.isArray(entry?.items) ? entry.items.filter(isCachedUserRow) : []
}

function cachedUserSearch(needle: string, limit: number): UserSearchResult[] {
  const tokens = needle.split(/\s+/).filter(Boolean)
  const scored: Array<{ row: SearchUserCacheRow; score: number }> = []
  for (const row of readCachedUsers()) {
    const username = typeof row.username === 'string'
      ? row.username.replace(/^@+/, '').trim().toLowerCase()
      : ''
    const name = typeof row.name === 'string' ? row.name.trim() : ''
    const haystack = `${name.toLowerCase()} ${username}`
    if (!tokens.every((token) => haystack.includes(token))) continue
    let score = 0
    if (username === needle) score += 1000
    else if (username.startsWith(needle)) score += 620
    else if (username.includes(needle)) score += 360
    if (name.toLowerCase() === needle) score += 520
    else if (name.toLowerCase().startsWith(needle)) score += 340
    else if (name.toLowerCase().includes(needle)) score += 180
    for (const token of tokens) {
      if (username.includes(token)) score += 20
      if (name.toLowerCase().includes(token)) score += 10
    }
    scored.push({ row, score })
  }
  return scored
    .sort(
      (a, b) =>
        b.score - a.score ||
        (a.row.name || '').localeCompare(b.row.name || '') ||
        a.row.id.localeCompare(b.row.id),
    )
    .slice(0, limit)
    .map(({ row }) => {
      const name = typeof row.name === 'string' ? row.name : ''
      const username =
        typeof row.username === 'string' ? row.username.replace(/^@+/, '').trim() : ''
      const isAgent = row.kind === 'agent' || Boolean(row.isAgent)
      return {
        id: row.id,
        kind: isAgent ? 'agent' : 'user',
        name: (name || (username ? `@${username}` : isAgent ? 'Agent' : 'Kylrix user')).trim(),
        username: username || null,
        image: typeof row.image === 'string' ? row.image : null,
        updatedAt: typeof row.updatedAt === 'string' ? row.updatedAt : '',
        isSelf: Boolean(row.isSelf),
        ...(isAgent
          ? {
              isAgent: true,
              ownerId: typeof row.ownerId === 'string' ? row.ownerId : null,
              isStandalone: Boolean(row.isStandalone),
            }
          : {}),
      }
    })
}

export function useLiveUserSearch(
  rawQuery: string,
  options: {
    limit?: number
    enabled?: boolean
    minLength?: number
  } = {},
) {
  const limit = Math.max(
    1,
    Math.min(MAX_LIMIT, Math.floor(options.limit ?? DEFAULT_LIMIT)),
  )
  const enabled = options.enabled ?? true
  const minLength = Math.max(1, Math.floor(options.minLength ?? 2))
  const trimmed = rawQuery.trim()
  const needle = normalizedNeedle(trimmed)
  const searchable = enabled && needle.length >= minLength

  const [revision, setRevision] = useState(0)
  const [remote, setRemote] = useState<{
    fingerprint: string
    results: UserSearchResult[]
  } | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const seqRef = useRef(0)

  useEffect(() => {
    if (!searchable) return
    return subscribeLocalChanges(() => setRevision((value) => value + 1))
  }, [searchable])

  const cached = useMemo(
    () => (searchable ? cachedUserSearch(needle, limit) : []),
    [searchable, needle, limit, revision],
  )

  useEffect(() => {
    const seq = ++seqRef.current
    if (!searchable) {
      setRemote(null)
      setLoading(false)
      setError(null)
      return
    }
    setLoading(true)
    setError(null)
    const timer = window.setTimeout(() => {
      void searchUsers({ data: { query: trimmed, limit } })
        .then((results: unknown) => {
          if (seq !== seqRef.current) return
          setRemote({
            fingerprint: needle,
            results: Array.isArray(results) ? (results as UserSearchResult[]) : [],
          })
          setError(null)
        })
        .catch((caught) => {
          if (seq !== seqRef.current) return
          console.error('Live account search failed', caught)
          setRemote(null)
          setError('Live account search is unavailable right now.')
        })
        .finally(() => {
          if (seq === seqRef.current) setLoading(false)
        })
    }, LIVE_SEARCH_DEBOUNCE_MS)
    return () => window.clearTimeout(timer)
  }, [searchable, trimmed, needle, limit])

  const remoteMatches = remote?.fingerprint === needle ? remote.results : null
  return {
    results: remoteMatches ?? cached,
    loading: searchable && (loading || remoteMatches === null) && !error,
    error: searchable ? error : null,
    query: needle,
    minLength,
  }
}
