import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState
  
  
} from 'react'
import type {KeyboardEvent, UIEvent} from 'react';
import { useNavigate } from '@tanstack/react-router'
import {
  ArrowDown,
  Bot,
  CalendarDays,
  ChevronRight,
  FileSpreadsheet,
  FileText,
  GitFork,
  Keyboard,
  Loader2,
  Lock,
  Search,
  ShieldCheck,
  Sparkles,
  Tag,
  Target,
  Trash2,
  User,
  Workflow,
  X,
  Zap,
} from 'lucide-react'
import type { SidebarLayerApi } from '../sidebar/NativeSidebar'
import { useSidebarPanel } from '../sidebar/NativeSidebar'
import { useObjectSidebar } from '../sidebar/object-sidebar-context'
import { LogoMark } from '../brand/Logo'
import { IdentityAvatar } from '../common/IdentityAvatar'
import { useWorkspace } from '../workspace/WorkspaceProvider'
import {
  invalidateLocalSearchIndex,
  searchLocalEverythingSync,
} from '../../lib/offline/quick-search'
import type { QuickHit, SearchUserCacheRow } from '../../lib/offline/quick-search'
import {
  hydrateOfflineMemory,
  readCacheEntry,
  subscribeLocalChanges,
  writeCache,
} from '../../lib/offline/store'
import { useLiveUserSearch } from '../../lib/local-first/user-search'
import { listSearchUsers, searchAll } from '../../server/search'
import type { SearchHit } from '../../server/search'
import type { UserSearchResult } from '../../server/user-search'
import type { SessionUser } from '../../server/session'

const KIND_META: Record<
  QuickHit['kind'],
  { label: string; plural: string; icon: typeof FileText; accent: string }
> = {
  user: { label: 'Person', plural: 'People', icon: User, accent: 'var(--ob-tone-sky)' },
  agent: { label: 'Agent', plural: 'Agents', icon: Bot, accent: 'var(--ob-tone-purple)' },
  idea: { label: 'Idea', plural: 'Ideas', icon: FileText, accent: 'var(--ob-tone-indigo)' },
  goal: { label: 'Goal', plural: 'Goals', icon: Target, accent: 'var(--ob-tone-emerald)' },
  event: { label: 'Event', plural: 'Events', icon: CalendarDays, accent: 'var(--ob-tone-pink-soft)' },
  form: { label: 'Form', plural: 'Forms', icon: FileSpreadsheet, accent: 'var(--ob-tone-amber)' },
  flow: { label: 'Flow', plural: 'Flows', icon: Workflow, accent: 'var(--ob-tone-purple)' },
  agent_session: { label: 'Session', plural: 'Sessions', icon: Bot, accent: 'var(--ob-tone-indigo-soft)' },
  vault: { label: 'Vault', plural: 'Vault', icon: Lock, accent: 'var(--ob-tone-amber)' },
  totp: { label: 'Code', plural: 'Auth codes', icon: ShieldCheck, accent: 'var(--ob-tone-emerald)' },
}

const KIND_ORDER: QuickHit['kind'][] = [
  'user',
  'agent',
  'idea',
  'goal',
  'event',
  'form',
  'flow',
  'agent_session',
  'vault',
  'totp',
]

const SYSTEM_SHORTCUTS = [
  { key: 'Ctrl + F', desc: 'Search ecosystem' },
  { key: 'Ctrl + K', desc: 'Quick search' },
  { key: 'Ctrl + S', desc: 'Ecosystem apps directory' },
  { key: 'Ctrl + M', desc: 'Profile system panel' },
  { key: 'Ctrl + P', desc: 'Navigate to workspaces' },
  { key: 'Ctrl + N', desc: 'Navigate to ideas' },
  { key: 'Ctrl + T', desc: 'Navigate to tags' },
  { key: 'Ctrl + X', desc: 'Navigate to settings' },
  { key: 'Ctrl + Shift + V', desc: 'Navigate to vault' },
  { key: 'Ctrl + G', desc: 'Navigate to goals' },
  { key: 'Ctrl + Q', desc: 'Navigate to forms' },
  { key: 'Ctrl + E', desc: 'Navigate to events' },
  { key: 'Ctrl + H', desc: 'Navigate to calls / huddles' },
  { key: 'Ctrl + /', desc: 'Full keyboard shortcuts reference' },
] as const

type AppTarget = {
  name: string
  label: string
  color: string
  to: '/ideas' | '/goals' | '/vault' | '/tags' | '/trash' | '/flows'
  icon: typeof FileText
}

const APPS: AppTarget[] = [
  { name: 'ideas', label: 'Ideas', color: 'var(--ob-tone-indigo)', to: '/ideas', icon: FileText },
  { name: 'goals', label: 'Goals', color: 'var(--ob-tone-indigo)', to: '/goals', icon: Target },
  { name: 'vault', label: 'Vault', color: 'var(--ob-tone-indigo)', to: '/vault', icon: Lock },
  { name: 'tags', label: 'Tags', color: 'var(--ob-tone-red)', to: '/tags', icon: Tag },
  { name: 'trash', label: 'Trash', color: 'var(--ob-tone-red)', to: '/trash', icon: Trash2 },
  { name: 'rules', label: 'Rules', color: 'var(--ob-tone-purple)', to: '/flows', icon: Zap },
]

type BrowseTarget = {
  title: string
  description: string
  color: string
  icon: typeof FileText
  to: '/ideas' | '/goals' | '/vault'
}

const BROWSE_TARGETS: BrowseTarget[] = [
  {
    title: 'Ideas',
    description: 'Browse notes and ideas',
    color: 'var(--ob-tone-indigo)',
    icon: FileText,
    to: '/ideas',
  },
  {
    title: 'Goals',
    description: 'Track goals and progress',
    color: 'var(--ob-tone-emerald)',
    icon: Target,
    to: '/goals',
  },
  {
    title: 'Vault',
    description: 'Find items saved in your vault',
    color: 'var(--ob-tone-amber)',
    icon: Lock,
    to: '/vault',
  },
]

const HISTORY_KEY = 'kylrix_search_history'
const LOCAL_PAGE_SIZE = 60
const LOCAL_MAX = 200
const REMOTE_PAGE_SIZE = 24
const REMOTE_DEBOUNCE_MS = 300
const USER_CACHE_TTL_MS = 5 * 60 * 1000

type SearchScopeMode = 'account' | 'workspace'

type SearchPreset = {
  query: string
  nonce: number
}

function readHistory(): string[] {
  try {
    const raw = window.localStorage.getItem(HISTORY_KEY)
    if (!raw) return []
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed.filter((item): item is string => typeof item === 'string').slice(0, 8)
  } catch {
    return []
  }
}

function hitKey(hit: { kind: string; id: string }): string {
  return `${hit.kind}:${hit.id}`
}

function remoteToHit(hit: SearchHit): QuickHit {
  const username = hit.username ? hit.username.replace(/^@+/, '').trim() : null
  return {
    id: hit.id,
    kind: hit.kind,
    title: hit.title,
    snippet: hit.snippet,
    updatedAt: hit.updatedAt,
    workspaceId: hit.workspaceId ?? null,
    ownerId: hit.ownerId ?? null,
    score: hit.score,
    workspaceIds: hit.workspaceIds,
    username,
    image: hit.image ?? null,
    isSelf: hit.isSelf,
    isAgent: hit.isAgent,
    isStandalone: hit.isStandalone,
    agentType: hit.agentType ?? null,
  }
}

function liveUserToHit(user: UserSearchResult): QuickHit {
  const username = user.username ? user.username.replace(/^@+/, '').trim() : null
  const isAgent = user.kind === 'agent' || Boolean(user.isAgent)
  return {
    id: user.id,
    kind: isAgent ? 'agent' : 'user',
    title: user.name || (username ? `@${username}` : isAgent ? 'Agent' : 'Kylrix user'),
    snippet:
      [
        username ? `@${username}` : '',
        isAgent ? 'Agent' : '',
        user.isSelf ? 'You' : '',
      ]
        .filter(Boolean)
        .join(' · ') || (isAgent ? 'Agent' : 'Kylrix user'),
    updatedAt: user.updatedAt,
    workspaceId: null,
    ownerId: isAgent ? (user.ownerId ?? user.id) : user.id,
    username,
    image: user.image,
    isSelf: user.isSelf,
    isAgent: isAgent || undefined,
    isStandalone: user.isStandalone,
  }
}

function appendRemoteHits(prev: QuickHit[], next: QuickHit[]): QuickHit[] {
  const seen = new Set(prev.map(hitKey))
  const merged = [...prev]
  for (const hit of next) {
    const key = hitKey(hit)
    if (seen.has(key)) continue
    seen.add(key)
    merged.push(hit)
  }
  return merged
}

function mergeSearchHits(localHits: QuickHit[], remoteHits: QuickHit[]): QuickHit[] {
  const merged = [...localHits]
  const index = new Map<string, number>()
  merged.forEach((hit, position) => {
    const key = hitKey(hit)
    if (!index.has(key)) index.set(key, position)
  })
  for (const hit of remoteHits) {
    const key = hitKey(hit)
    const position = index.get(key)
    if (position === undefined) {
      index.set(key, merged.length)
      merged.push(hit)
      continue
    }
    const existing = merged[position]
    if (existing.cachedOnly && !existing.localOnly) {
      merged[position] = {
        ...hit,
        workspaceId: hit.workspaceId ?? existing.workspaceId ?? null,
        ownerId: hit.ownerId ?? existing.ownerId ?? null,
        workspaceIds: hit.workspaceIds ?? existing.workspaceIds,
        username: hit.username ?? existing.username,
        image: hit.image ?? existing.image,
        isSelf: hit.isSelf ?? existing.isSelf,
        isAgent: hit.isAgent ?? existing.isAgent,
        isStandalone: hit.isStandalone ?? existing.isStandalone,
        agentType: hit.agentType ?? existing.agentType,
      }
    }
  }
  return merged
}

function sameKeySet(a: Set<string>, b: Set<string>): boolean {
  if (a.size !== b.size) return false
  for (const key of b) {
    if (!a.has(key)) return false
  }
  return true
}

function SearchPanelContent({
  api,
  user,
  online,
  preset,
  onOpenAgent,
}: {
  api: SidebarLayerApi
  user: SessionUser | null
  online: boolean
  preset: SearchPreset | null
  onOpenAgent?: () => void
}) {
  const [query, setQuery] = useState('')
  const [scopeMode, setScopeMode] = useState<SearchScopeMode>('account')
  const [localLimit, setLocalLimit] = useState(LOCAL_PAGE_SIZE)
  const [localRevision, setLocalRevision] = useState(0)
  const [remoteHits, setRemoteHits] = useState<QuickHit[]>([])
  const [remoteHasMore, setRemoteHasMore] = useState(false)
  const [remoteLoaded, setRemoteLoaded] = useState(false)
  const [remoteLoading, setRemoteLoading] = useState(false)
  const [remoteError, setRemoteError] = useState<string | null>(null)
  const [onPageKeys, setOnPageKeys] = useState<Set<string>>(new Set())
  const [hitIndex, setHitIndex] = useState(-1)
  const [shortcutsView, setShortcutsView] = useState(false)
  const [history, setHistory] = useState<string[]>([])
  const inputRef = useRef<HTMLInputElement>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const remoteSeqRef = useRef(0)
  const remoteOffsetRef = useRef(0)
  const remoteLoadingRef = useRef(false)
  const navigate = useNavigate()
  const { openDetail } = useObjectSidebar()
  const { active } = useWorkspace()

  const trimmed = query.trim()
  const activeWorkspaceId = active?.id ?? null
  const requestedWorkspaceId = scopeMode === 'workspace' ? activeWorkspaceId : null
  const requestedWorkspace = useMemo(
    () =>
      scopeMode === 'workspace' && active
        ? { id: active.id, isPersonal: active.isPersonal, role: active.role }
        : null,
    [scopeMode, active],
  )
  const currentUser = useMemo(
    () =>
      user
        ? {
            id: user.id,
            name: user.name,
            username: user.username,
            email: user.email,
            image: user.image,
          }
        : null,
    [user?.id, user?.name, user?.username, user?.email, user?.image],
  )

  const { results: liveUserResults, loading: liveUsersLoading } = useLiveUserSearch(
    trimmed,
    {
      limit: 12,
      enabled: Boolean(user && online && !requestedWorkspaceId),
    },
  )
  const liveUserHits = useMemo(
    () => liveUserResults.map(liveUserToHit),
    [liveUserResults],
  )

  useEffect(() => {
    setHistory(readHistory())
  }, [])

  useEffect(() => {
    if (!preset) return
    setQuery(preset.query)
    setScopeMode('account')
    setShortcutsView(false)
    setHitIndex(-1)
    const id = window.setTimeout(() => {
      inputRef.current?.focus()
      inputRef.current?.select()
    }, 40)
    return () => window.clearTimeout(id)
  }, [preset])

  useEffect(() => {
    const id = window.setTimeout(() => {
      inputRef.current?.focus()
      inputRef.current?.select()
    }, 40)
    return () => window.clearTimeout(id)
  }, [])

  useEffect(() => {
    let cancelled = false
    const bump = () => setLocalRevision((value) => value + 1)
    const unsubscribe = subscribeLocalChanges(bump)
    const onRemote = () => bump()
    const onVault = () => bump()
    const onTotp = () => bump()
    window.addEventListener('kylrix-remote-change', onRemote)
    window.addEventListener('kylrix:vault-changed', onVault)
    window.addEventListener('kylrix:totp-changed', onTotp)
    void hydrateOfflineMemory()
      .then(() => {
        if (cancelled) return
        invalidateLocalSearchIndex()
        bump()
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
      unsubscribe()
      window.removeEventListener('kylrix-remote-change', onRemote)
      window.removeEventListener('kylrix:vault-changed', onVault)
      window.removeEventListener('kylrix:totp-changed', onTotp)
    }
  }, [])

  useEffect(() => {
    if (!user || !online) return
    let cancelled = false
    const isCancelled = () => cancelled
    const refreshUsers = async (force: boolean) => {
      try {
        if (!force) {
          const entry = await readCacheEntry<SearchUserCacheRow>('search_users')
          const savedAt = entry?.savedAt ? Date.parse(entry.savedAt) : 0
          if (entry && Date.now() - savedAt < USER_CACHE_TTL_MS) return
        }
        const rows = await listSearchUsers()
        if (isCancelled()) return
        await writeCache('search_users', rows)
        if (isCancelled()) return
        invalidateLocalSearchIndex()
        setLocalRevision((value) => value + 1)
      } catch {
        /* keep cached people */
      }
    }
    void refreshUsers(false)
    const interval = window.setInterval(() => {
      void refreshUsers(true)
    }, USER_CACHE_TTL_MS)
    return () => {
      cancelled = true
      window.clearInterval(interval)
    }
  }, [user?.id, online])

  const localHits = useMemo(() => {
    if (!trimmed) return []
    return searchLocalEverythingSync(trimmed, {
      limit: localLimit,
      workspace: requestedWorkspace,
      currentUser,
    })
  }, [trimmed, localLimit, requestedWorkspace, currentUser, localRevision])

  useEffect(() => {
    remoteSeqRef.current += 1
    remoteOffsetRef.current = 0
    remoteLoadingRef.current = false
    setRemoteHits([])
    setRemoteHasMore(false)
    setRemoteLoaded(false)
    setRemoteLoading(false)
    setRemoteError(null)
    setLocalLimit(LOCAL_PAGE_SIZE)
    setHitIndex(-1)
  }, [trimmed, scopeMode, activeWorkspaceId, user?.id])

  const loadRemotePage = useCallback(
    async (offset: number, append: boolean) => {
      if (remoteLoadingRef.current) return
      const requestSeq = remoteSeqRef.current
      remoteLoadingRef.current = true
      setRemoteLoading(true)
      setRemoteError(null)
      try {
        const response = await searchAll({
          data: {
            query: trimmed,
            workspaceId: requestedWorkspaceId,
            offset,
            limit: REMOTE_PAGE_SIZE,
          },
        })
        if (requestSeq !== remoteSeqRef.current) return
        const mapped = response.hits.map(remoteToHit)
        setRemoteHits((prev) => (append ? appendRemoteHits(prev, mapped) : mapped))
        remoteOffsetRef.current = offset + response.hits.length
        setRemoteHasMore(Boolean(response.hasMore && response.hits.length > 0))
        setRemoteLoaded(true)
      } catch {
        if (requestSeq !== remoteSeqRef.current) return
        setRemoteError('Server search is unavailable right now.')
        setRemoteHasMore(false)
        setRemoteLoaded(true)
      } finally {
        if (requestSeq === remoteSeqRef.current) {
          remoteLoadingRef.current = false
          setRemoteLoading(false)
        }
      }
    },
    [trimmed, requestedWorkspaceId, user, online],
  )

  const canRemoteSearch = Boolean(trimmed.length >= 2 && user && online)

  useEffect(() => {
    if (!canRemoteSearch) return
    if (localHits.length > 0 || remoteLoaded || remoteLoading) return
    const timer = window.setTimeout(() => {
      void loadRemotePage(0, false)
    }, REMOTE_DEBOUNCE_MS)
    return () => window.clearTimeout(timer)
  }, [canRemoteSearch, localHits.length, remoteLoaded, remoteLoading, loadRemotePage])

  useEffect(() => {
    setShortcutsView(false)
  }, [trimmed])

  useEffect(() => {
    if (!trimmed) {
      setOnPageKeys((prev) => (prev.size > 0 ? new Set() : prev))
      return
    }
    let frame: number | null = null
    const scan = () => {
      const next = new Set<string>()
      document.querySelectorAll<HTMLElement>('[data-search-hit]').forEach((element) => {
        const key = element.dataset.searchHit
        if (key) next.add(key)
      })
      setOnPageKeys((prev) => (sameKeySet(prev, next) ? prev : next))
    }
    const schedule = () => {
      if (frame !== null) return
      frame = window.requestAnimationFrame(() => {
        frame = null
        scan()
      })
    }
    scan()
    const timers = [window.setTimeout(scan, 140), window.setTimeout(scan, 420)]
    const observer = new MutationObserver(schedule)
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['data-search-hit'],
    })
    return () => {
      observer.disconnect()
      if (frame !== null) window.cancelAnimationFrame(frame)
      timers.forEach((timer) => window.clearTimeout(timer))
    }
  }, [trimmed, localRevision, remoteHits.length, scopeMode, activeWorkspaceId])

  const mergedHits = useMemo(
    () => mergeSearchHits(mergeSearchHits(localHits, remoteHits), liveUserHits),
    [localHits, remoteHits, liveUserHits],
  )

  const groupedHits = useMemo(
    () =>
      KIND_ORDER.map((kind) => ({
        kind,
        items: mergedHits.filter((hit) => hit.kind === kind),
      })).filter((group) => group.items.length > 0),
    [mergedHits],
  )

  const visibleHits = useMemo(
    () => groupedHits.flatMap((group) => group.items),
    [groupedHits],
  )

  const flatIndexByKey = useMemo(() => {
    const map = new Map<string, number>()
    visibleHits.forEach((hit, index) => {
      map.set(hitKey(hit), index)
    })
    return map
  }, [visibleHits])

  useEffect(() => {
    if (hitIndex >= visibleHits.length) setHitIndex(-1)
  }, [visibleHits.length, hitIndex])

  const hasMoreLocal = localHits.length >= localLimit && localLimit < LOCAL_MAX
  const canLoadMore =
    canRemoteSearch && (hasMoreLocal || remoteHasMore || !remoteLoaded)
  const waitingForRemote =
    canRemoteSearch &&
    mergedHits.length === 0 &&
    (liveUsersLoading || !remoteLoaded) &&
    !remoteError

  const recordSearchQuery = (value: string) => {
    const next = value.trim()
    if (!next) return
    setHistory((prev) => {
      const merged = [next, ...prev.filter((item) => item.toLowerCase() !== next.toLowerCase())].slice(
        0,
        8,
      )
      try {
        window.localStorage.setItem(HISTORY_KEY, JSON.stringify(merged))
      } catch {
        /* storage unavailable */
      }
      return merged
    })
  }

  const openHit = (hit: QuickHit) => {
    recordSearchQuery(trimmed)
    api.close()
    if (hit.kind === 'user') {
      if (hit.username) {
        void navigate({ to: '/u/$username', params: { username: hit.username } })
      } else if (hit.isSelf) {
        void navigate({ to: '/settings' })
      }
      return
    }
    if (hit.kind === 'agent') {
      void navigate({ to: '/inbox', search: { agent: hit.id } })
      return
    }
    openDetail(hit.kind === 'agent_session' ? 'agent' : hit.kind, hit.id)
  }

  const scrollToHit = (hit: QuickHit) => {
    recordSearchQuery(trimmed)
    const key = hitKey(hit)
    api.close()
    window.setTimeout(() => {
      const target = Array.from(
        document.querySelectorAll<HTMLElement>('[data-search-hit]'),
      ).find((element) => element.dataset.searchHit === key)
      if (!target) return
      target.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' })
      const previousOutline = target.style.outline
      const previousOutlineOffset = target.style.outlineOffset
      target.style.outline = '2px solid #6366F1'
      target.style.outlineOffset = '4px'
      target.style.boxShadow = '0 0 0 6px rgba(99,102,241,0.25)'
      try {
        target.animate(
          [
            { boxShadow: '0 0 0 0 rgba(99,102,241,0.6)' },
            { boxShadow: '0 0 0 16px rgba(99,102,241,0)' },
          ],
          { duration: 1200, easing: 'ease-out' },
        )
      } catch {
        /* animation unavailable */
      }
      window.setTimeout(() => {
        target.style.outline = previousOutline
        target.style.outlineOffset = previousOutlineOffset
        target.style.boxShadow = ''
      }, 1600)
    }, 220)
  }

  const requestMore = () => {
    if (hasMoreLocal) {
      setLocalLimit((value) => Math.min(LOCAL_MAX, value + LOCAL_PAGE_SIZE))
      return
    }
    if (remoteLoadingRef.current) return
    const offset = remoteLoaded ? remoteOffsetRef.current : 0
    void loadRemotePage(offset, true)
  }

  const retryRemote = () => {
    if (!canRemoteSearch) return
    const offset = remoteLoaded && remoteHits.length > 0 ? remoteOffsetRef.current : 0
    void loadRemotePage(offset, remoteHits.length > 0)
  }

  const handleScroll = (event: UIEvent<HTMLDivElement>) => {
    const element = event.currentTarget
    if (element.scrollHeight - element.scrollTop - element.clientHeight > 160) return
    if (canLoadMore) requestMore()
  }

  const go = (to: AppTarget['to']) => {
    api.close()
    void navigate({ to })
  }

  const openSidekick = () => {
    api.close()
    onOpenAgent!()
  }

  const handleInputKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault()
      api.close()
      return
    }
    if (event.key === 'Enter') {
      event.preventDefault()
      if (hitIndex >= 0 && hitIndex < visibleHits.length) {
        openHit(visibleHits[hitIndex])
      } else if (visibleHits.length > 0) {
        openHit(visibleHits[0])
      } else if (canRemoteSearch && (remoteHasMore || !remoteLoaded)) {
        void loadRemotePage(0, true)
      }
      return
    }
    if (event.key === 'ArrowDown' && visibleHits.length > 0) {
      event.preventDefault()
      setHitIndex((index) => (index + 1) % visibleHits.length)
      return
    }
    if (event.key === 'ArrowUp' && visibleHits.length > 0) {
      event.preventDefault()
      setHitIndex((index) => (index <= 0 ? visibleHits.length - 1 : index - 1))
    }
  }

  const labelClass =
    'px-0.5 text-[0.66rem] font-extrabold uppercase tracking-[0.12em] text-white'
  const hasQuery = trimmed.length >= 1

  return (
    <div className="flex h-full min-h-0 w-full flex-col overflow-hidden bg-[var(--ob-surface)] text-white select-none">
      <div className="shrink-0 border-b border-[var(--ob-border)] px-6 pb-[18px] pt-[22px]">
        <div className="mb-[14px] flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-[10px]">
            <LogoMark size={20} />
            <div className="min-w-0">
              <h2 className="m-0 truncate text-[1.05rem] font-black leading-[1.15] tracking-[-0.02em] text-white [font-family:var(--font-display)]">
                {hasQuery ? 'Search results' : 'Find anything'}
              </h2>
              <p className="m-0 truncate text-[0.62rem] font-extrabold uppercase leading-tight tracking-[0.14em] text-white">
                {scopeMode === 'workspace' && active ? active.name : 'Entire account'}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-[6px]">
            {onOpenAgent && user && (
              <button
                type="button"
                onClick={openSidekick}
                title="Open Search Sidekick"
                className="flex h-8 items-center gap-1.5 rounded-full border border-[#6366F1]/40 bg-[#6366F1]/[0.12] px-3 text-[0.72rem] font-extrabold text-white transition-colors hover:border-[#6366F1]/65 "
              >
                <Sparkles size={13} />
                <span>Sidekick</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => api.close()}
              aria-label="Close search"
              className="grid h-8 w-8 place-items-center rounded-[10px] border border-[var(--ob-border)] text-white transition-colors hover:border-[var(--ob-border-strong)]  hover:text-white"
            >
              <X size={14} />
            </button>
          </div>
        </div>

        <div className="flex h-[46px] items-center gap-2 rounded-[14px] border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-[14px] transition-[border-color,box-shadow] focus-within:border-[#6366F1]/80 focus-within:shadow-[0_0_0_3px_rgba(99,102,241,0.14)]">
          <Search size={17} className="shrink-0 text-white" />
          <input
            ref={inputRef}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={handleInputKeyDown}
            placeholder="Search everything — ideas, goals, people, pages..."
            aria-label="Search your workspace"
            className="min-w-0 flex-1 border-0 bg-transparent p-0 text-[0.88rem] font-semibold text-white outline-none placeholder:text-[var(--ob-text-strong)]"
          />
          {query ? (
            <button
              type="button"
              onClick={() => {
                setQuery('')
                inputRef.current?.focus()
              }}
              aria-label="Clear search"
              className="grid place-items-center rounded-md p-0.5 text-white transition-colors hover:text-white"
            >
              <X size={13} />
            </button>
          ) : (
            <span className="flex h-5 shrink-0 items-center rounded-md border border-[var(--ob-border)] px-1.5 text-[0.58rem] font-extrabold tracking-[0.08em] text-white">
              ESC
            </span>
          )}
        </div>

        {active && (
          <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setScopeMode('account')}
              className={`rounded-full border px-3 py-1.5 text-[0.68rem] font-extrabold transition-all ${
                scopeMode === 'account'
                  ? 'border-[#6366F1]/55 bg-[#6366F1]/15 text-white'
                  : 'border-[var(--ob-border)] bg-[var(--ob-canvas)] text-white hover:border-[var(--ob-border-strong)] hover:text-white'
              }`}
            >
              All workspaces
            </button>
            <button
              type="button"
              onClick={() => setScopeMode('workspace')}
              className={`max-w-full truncate rounded-full border px-3 py-1.5 text-[0.68rem] font-extrabold transition-all ${
                scopeMode === 'workspace'
                  ? 'border-[#6366F1]/55 bg-[#6366F1]/15 text-white'
                  : 'border-[var(--ob-border)] bg-[var(--ob-canvas)] text-white hover:border-[var(--ob-border-strong)] hover:text-white'
              }`}
              title={active.name}
            >
              This workspace · {active.name}
            </button>
          </div>
        )}
      </div>

      <div
        ref={scrollRef}
        onScroll={handleScroll}
        className="min-h-0 flex-1 overflow-y-auto px-6 py-5"
      >
        <div className="flex flex-col gap-[18px]">
          {shortcutsView ? (
            <div className="grid gap-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-3">
                  <Keyboard size={18} className="shrink-0 text-white" />
                  <div>
                    <p className="m-0 text-base font-black leading-[1.1] text-white [font-family:var(--font-display)]">
                      Keyboard shortcuts
                    </p>
                    <p className="m-0 text-[0.68rem] font-extrabold uppercase tracking-[0.08em] text-white">
                      Quick keys
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShortcutsView(false)}
                  className="min-w-0 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 py-1.5 text-xs font-extrabold text-white transition-colors "
                >
                  Back to search
                </button>
              </div>
              <div className="grid gap-2">
                {SYSTEM_SHORTCUTS.map((item) => (
                  <div
                    key={item.key}
                    className="flex items-center justify-between gap-3 rounded-2xl border-2 border-[var(--ob-border)] bg-[var(--ob-canvas)] px-4 py-3 transition-all hover:border-[var(--ob-border-strong)] "
                  >
                    <span className="min-w-0 text-[0.84rem] font-bold leading-[1.35] text-white">
                      {item.desc}
                    </span>
                    <span className="shrink-0 whitespace-nowrap rounded-lg border border-[var(--ob-border)] bg-[var(--ob-surface)] px-2.5 py-1 font-mono text-[0.72rem] font-extrabold text-white">
                      {item.key}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          ) : !hasQuery ? (
            <>
              {history.length > 0 && (
                <div className="grid gap-2">
                  <p className={`m-0 ${labelClass}`}>Recent searches</p>
                  <div className="flex flex-wrap gap-1.5">
                    {history.slice(0, 8).map((item) => (
                      <button
                        key={item}
                        type="button"
                        onClick={() => {
                          setQuery(item)
                          inputRef.current?.focus()
                        }}
                        className="max-w-full overflow-hidden text-ellipsis whitespace-nowrap rounded-full border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 py-1.5 text-xs font-bold text-white transition-colors hover:border-[var(--ob-border-strong)] "
                      >
                        {item}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="grid gap-2">
                <p className={`m-0 ${labelClass}`}>Keyboard shortcuts</p>
                <button
                  type="button"
                  onClick={() => setShortcutsView(true)}
                  className="flex w-full items-center gap-2.5 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-5 py-3 text-left text-white transition-all hover:translate-x-0.5 hover:border-[var(--ob-border-strong)] "
                >
                  <Keyboard size={18} className="shrink-0 text-white" />
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="font-display text-[0.86rem] font-extrabold leading-tight text-white">
                      View all shortcuts
                    </span>
                    <span className="text-[0.72rem] font-medium leading-[1.3] text-white">
                      Quick keys · Ctrl+F to search
                    </span>
                  </span>
                </button>
              </div>

              <div className="grid gap-2">
                <p className={`m-0 ${labelClass}`}>Apps</p>
                <div className="grid grid-cols-3 gap-2">
                  {APPS.map((app) => {
                    const Icon = app.icon
                    return (
                      <button
                        key={app.name}
                        type="button"
                        onClick={() => go(app.to)}
                        className="flex min-w-0 items-center gap-2.5 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 py-2.5 text-left transition-all hover:-translate-y-px "
                        style={{ borderColor: 'rgba(var(--ob-ink-rgb), 0.12)' }}
                        onMouseEnter={(event) => {
                          event.currentTarget.style.borderColor = `color-mix(in srgb, ${app.color} 40%, transparent)`
                        }}
                        onMouseLeave={(event) => {
                          event.currentTarget.style.borderColor = 'rgba(var(--ob-ink-rgb), 0.12)'
                        }}
                      >
                        <Icon size={18} strokeWidth={2} className="shrink-0" style={{ color: app.color }} />
                        <span className="min-w-0 truncate text-[0.82rem] font-extrabold text-white">
                          {app.label}
                        </span>
                      </button>
                    )
                  })}
                </div>
              </div>

              <div className="grid gap-2">
                <p className={`m-0 ${labelClass}`}>Quick Actions</p>
                <button
                  type="button"
                  onClick={() => go('/flows')}
                  className="flex w-full items-center gap-2.5 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-5 py-3 text-left text-white transition-all hover:translate-x-0.5 hover:border-[#A855F7]/40 "
                >
                  <GitFork size={18} strokeWidth={2} className="shrink-0 text-white" />
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="font-display text-[0.86rem] font-extrabold leading-tight text-white">
                      Workflows
                    </span>
                    <span className="text-[0.72rem] font-medium leading-[1.3] text-white">
                      Open flows and automations
                    </span>
                  </span>
                </button>
              </div>
            </>
          ) : (
            <div className="grid gap-5">
              {groupedHits.length > 0 && (
                <div className="grid gap-3">
                  {groupedHits.map((group) => {
                    const meta = KIND_META[group.kind]
                    return (
                      <div key={group.kind} className="grid gap-2">
                        <p className={`m-0 ${labelClass}`}>
                          {meta.plural} · {group.items.length}
                        </p>
                        <div className="grid grid-cols-1 gap-2">
                          {group.items.map((hit) => {
                            const Icon = meta.icon
                            const key = hitKey(hit)
                            const flatIndex = flatIndexByKey.get(key)!
                            const selected = flatIndex === hitIndex
                            const onPage = onPageKeys.has(key)
                            return (
                              <div
                                key={key}
                                onMouseEnter={() => setHitIndex(flatIndex)}
                                className={`flex w-full min-w-0 items-center gap-2 rounded-2xl border bg-[var(--ob-canvas)] px-3.5 py-3 text-white transition-all  ${
                                  selected
                                    ? 'border-[#6366F1]/60'
                                    : onPage
                                      ? 'border-[#10B981]/35'
                                      : 'border-[var(--ob-border)]'
                                }`}
                              >
                                <button
                                  type="button"
                                  onClick={() => openHit(hit)}
                                  className="flex min-w-0 flex-1 items-center gap-2.5 text-left text-white"
                                >
                                  {hit.kind === 'user' || hit.kind === 'agent' ? (
                                    <IdentityAvatar
                                      src={hit.image}
                                      userId={hit.id}
                                      displayName={hit.title}
                                      username={hit.username}
                                      size={34}
                                      borderRadius={10}
                                    />
                                  ) : (
                                    <span className="grid h-[34px] w-[34px] shrink-0 place-items-center rounded-[10px] border border-[var(--ob-border)] bg-[var(--ob-surface)]">
                                      <Icon size={17} strokeWidth={2} style={{ color: meta.accent }} />
                                    </span>
                                  )}
                                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                                    <span className="flex min-w-0 items-center gap-1.5">
                                      <span className="font-display truncate text-[0.84rem] font-extrabold leading-tight text-white">
                                        {hit.title}
                                      </span>
                                      {hit.isSelf && (
                                        <span className="shrink-0 rounded-md border border-[var(--ob-border)] bg-[var(--ob-surface)] px-1.5 py-0.5 text-[0.56rem] font-extrabold uppercase tracking-[0.08em] text-white">
                                          You
                                        </span>
                                      )}
                                      {hit.kind === 'agent' && (
                                        <span className="shrink-0 rounded-md border border-[var(--ob-border)] bg-[var(--ob-surface)] px-1.5 py-0.5 text-[0.56rem] font-extrabold uppercase tracking-[0.08em] text-white">
                                          Agent
                                        </span>
                                      )}
                                    </span>
                                    <span className="truncate text-[0.72rem] font-medium leading-tight text-white">
                                      {hit.snippet || meta.label}
                                    </span>
                                  </span>
                                </button>
                                {onPage ? (
                                  <div className="flex shrink-0 flex-col items-end gap-1">
                                    <span className="rounded-full border border-[#10B981]/35 bg-[#10B981]/10 px-2 py-0.5 text-[0.56rem] font-extrabold uppercase tracking-[0.08em] text-white">
                                      On page
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() => scrollToHit(hit)}
                                      className="flex items-center gap-1 rounded-lg border border-[var(--ob-border)] bg-[var(--ob-surface)] px-2 py-1 text-[0.62rem] font-extrabold text-white transition-colors hover:border-[var(--ob-border-strong)] "
                                    >
                                      <ArrowDown size={11} />
                                      Scroll to item
                                    </button>
                                  </div>
                                ) : (
                                  <ChevronRight
                                    size={15}
                                    className="shrink-0 text-white"
                                  />
                                )}
                              </div>
                            )
                          })}
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}

              {(remoteError || (mergedHits.length > 0 && (remoteLoading || canLoadMore || remoteLoaded))) && (
                <div className="grid gap-2">
                  {remoteError && (
                    <div className="flex items-center justify-between gap-3 rounded-2xl border border-[#EF4444]/30 bg-[#EF4444]/10 px-3.5 py-3">
                      <span className="min-w-0 text-[0.78rem] font-bold text-white">
                        {remoteError}
                      </span>
                      <button
                        type="button"
                        onClick={retryRemote}
                        disabled={remoteLoading}
                        className="shrink-0 rounded-lg border border-[var(--ob-border)] bg-[var(--ob-surface)] px-2.5 py-1.5 text-[0.68rem] font-extrabold text-white transition-colors hover:border-[var(--ob-border-strong)] disabled:opacity-40"
                      >
                        Retry
                      </button>
                    </div>
                  )}
                  {mergedHits.length > 0 && canLoadMore && (
                    <button
                      type="button"
                      onClick={requestMore}
                      disabled={remoteLoading}
                      className="flex w-full items-center justify-center gap-2 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-4 py-2.5 text-[0.78rem] font-extrabold text-white transition-all hover:border-[var(--ob-border-strong)]  disabled:opacity-50"
                    >
                      {remoteLoading && <Loader2 size={14} className="animate-spin" />}
                      {remoteLoading
                        ? 'Searching server…'
                        : hasMoreLocal
                          ? 'Load more local results'
                          : remoteLoaded
                            ? 'Load more from server'
                            : 'Search server for more'}
                    </button>
                  )}
                  {mergedHits.length > 0 &&
                    !canLoadMore &&
                    !remoteLoading &&
                    remoteLoaded &&
                    !remoteError && (
                      <p className="m-0 text-center text-[0.68rem] font-semibold text-white">
                        End of results
                      </p>
                    )}
                </div>
              )}

              {mergedHits.length === 0 && (
                <div className="flex items-center gap-2.5 rounded-2xl border border-dashed border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3.5 py-3">
                  <span className="grid h-[34px] w-[34px] shrink-0 place-items-center rounded-[10px] bg-[var(--ob-surface)]">
                    {waitingForRemote || remoteLoading ? (
                      <Loader2 size={17} className="animate-spin text-white" />
                    ) : (
                      <Search size={17} className="text-white" />
                    )}
                  </span>
                  <div className="min-w-0">
                    <p className="font-display m-0 text-[0.84rem] font-extrabold leading-tight text-white">
                      {waitingForRemote || remoteLoading
                        ? 'Searching server…'
                        : remoteError
                          ? 'Server search failed'
                          : 'No matches found'}
                    </p>
                    <p className="m-0 mt-0.5 text-[0.72rem] font-medium leading-[1.3] text-white">
                      {waitingForRemote || remoteLoading
                        ? 'No local matches — checking your synced account.'
                        : !user
                          ? 'Sign in to search items saved on the server.'
                          : !online
                            ? 'You are offline — only local results are available.'
                            : trimmed.length < 2
                              ? 'Keep typing to search the entire server as well.'
                              : remoteError
                                ? 'Showing local matches only. Try again when the connection recovers.'
                                : 'Try a different word or check the spelling.'}
                    </p>
                  </div>
                </div>
              )}

              {mergedHits.length === 0 && (
                <div className="grid gap-2">
                  <p className={`m-0 ${labelClass}`}>Browse</p>
                  <div className="grid gap-2">
                    {BROWSE_TARGETS.map((target) => {
                      const Icon = target.icon
                      return (
                        <button
                          key={target.title}
                          type="button"
                          onClick={() => go(target.to)}
                          className="flex w-full min-w-0 items-center gap-2.5 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3.5 py-3 text-left text-white transition-all hover:-translate-y-px "
                        >
                          <span className="grid h-[34px] w-[34px] shrink-0 place-items-center rounded-[10px] border border-[var(--ob-border)] bg-[var(--ob-surface)]">
                            <Icon size={17} strokeWidth={2} style={{ color: target.color }} />
                          </span>
                          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                            <span className="font-display truncate text-[0.86rem] font-extrabold leading-tight text-white">
                              {target.title}
                            </span>
                            <span className="truncate text-[0.72rem] font-medium leading-[1.3] text-white">
                              {target.description}
                            </span>
                          </span>
                          <ChevronRight size={15} className="shrink-0 text-white" />
                        </button>
                      )
                    })}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

export function SearchPanel({
  open,
  onClose,
  user,
  online,
  preset,
  onOpenAgent,
}: {
  open: boolean
  onClose: () => void
  user: SessionUser | null
  online: boolean
  preset?: SearchPreset | null
  onOpenAgent?: () => void
}) {
  useSidebarPanel(open, {
    key: 'search',
    width: 560,
    presentation: 'top',
    mobileHeight: 64,
    onClose,
    render: (api) => (
      <SearchPanelContent
        api={{
          ...api,
          close: (result) => {
            api.close(result)
            onClose()
          },
        }}
        user={user}
        online={online}
        preset={preset ?? null}
        onOpenAgent={onOpenAgent}
      />
    ),
  })
  return null
}
