import { staticPageHead } from '../lib/site-meta'
import { useEffect, useMemo, useState } from 'react'
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router'
import {
  Bot,
  CalendarDays,
  FileSpreadsheet,
  FileText,
  Lock,
  Search,
  ShieldCheck,
  Target,
  Workflow,
} from 'lucide-react'
import { EmptyState, PageHeader } from '../components/shell/PageHeader'
import { useObjectSidebar } from '../components/sidebar/ObjectSidebarProvider'
import { formatRelativeTime } from '../lib/format'
import type { QuickHitKind } from '../lib/offline/quick-search'
import { searchLocalEverythingSync } from '../lib/offline/quick-search'
import { hydrateOfflineMemory, subscribeLocalChanges } from '../lib/offline/store'
import { searchAll } from '../server/search'
import type { SearchHit } from '../server/search'
import { getCurrentSession } from '../server/session'
import { useLocalFirstCollection } from '../lib/local-first/collection'
import { useShellSession } from '../components/shell/ShellSessionProvider'
import { getShellState } from '../lib/local-first/shell-store'

const KIND_META = {
  idea: { label: 'Idea', icon: FileText, to: '/idea/$id' },
  goal: { label: 'Goal', icon: Target, to: '/goals/$id' },
  event: { label: 'Event', icon: CalendarDays, to: '/events/$id' },
  form: { label: 'Form', icon: FileSpreadsheet, to: '/forms/$id' },
  flow: { label: 'Flow', icon: Workflow, to: '/flows/$id' },
  agent_session: { label: 'Session', icon: Bot, to: '/agents/$id' },
  vault: { label: 'Vault', icon: Lock, to: null },
  totp: { label: 'Code', icon: ShieldCheck, to: null },
} as const

export const Route = createFileRoute('/_app/search')({
  head: () => staticPageHead('search'),
  validateSearch: (search: Record<string, unknown>) => ({
    q: typeof search.q === 'string' ? search.q : '',
  }),
  loaderDeps: ({ search }) => ({ q: search.q }),
  loader: async ({ deps }) => {
    const query = deps.q.trim()
    if (typeof window !== 'undefined') {
      const snapshot = getShellState()
      return {
        signedIn: Boolean(snapshot?.user),
        query,
        hits: [] as SearchHit[],
        offline: false,
        fromServer: false,
      }
    }
    try {
      const user = await getCurrentSession()
      const hits = user && query.length >= 2 ? await searchAll({ data: { query } }) : []
      return { signedIn: Boolean(user), query, hits, offline: false, fromServer: true }
    } catch {
      return { signedIn: false, query, hits: [] as SearchHit[], offline: true, fromServer: false }
    }
  },
  component: SearchPage,
})

type HitView = {
  kind: QuickHitKind
  id: string
  title: string
  snippet: string
  updatedAt: string
  workspaceId?: string | null
  localOnly?: boolean
  cachedOnly?: boolean
  score?: number
}

function SearchPage() {
  const loaderData = Route.useLoaderData()
  const shell = useShellSession()
  const signedIn = Boolean(shell.user)
  const query = loaderData.query
  const offline = loaderData.offline
  const { openDetail } = useObjectSidebar()
  const { rows: hits } = useLocalFirstCollection<SearchHit>({
    cacheName: query.length >= 2 ? `search_${query.toLowerCase()}` : 'search_empty',
    initialRows: loaderData.hits,
    initialFromServer: loaderData.fromServer,
    enabled: signedIn && query.length >= 2 && !offline,
    fetchRemote: () => searchAll({ data: { query } }),
    revalidateKey: query,
  })
  const navigate = useNavigate()
  const [term, setTerm] = useState(query)
  const [localRevision, setLocalRevision] = useState(0)

  useEffect(() => {
    setTerm(query)
  }, [query])

  useEffect(() => {
    let cancelled = false
    const bump = () => {
      if (!cancelled) setLocalRevision((value) => value + 1)
    }
    const unsubscribe = subscribeLocalChanges(bump)
    window.addEventListener('kylrix-local-change', bump)
    window.addEventListener('kylrix-remote-change', bump)
    void hydrateOfflineMemory().then(bump).catch(() => undefined)
    return () => {
      cancelled = true
      unsubscribe()
      window.removeEventListener('kylrix-local-change', bump)
      window.removeEventListener('kylrix-remote-change', bump)
    }
  }, [])

  const submit = (event: React.FormEvent) => {
    event.preventDefault()
    const q = term.trim()
    void navigate({ to: '/search', search: { q: q.length >= 1 ? q : '' } })
  }

  const localHits = useMemo<HitView[]>(() => {
    if (query.trim().length < 1) return []
    return searchLocalEverythingSync(query, { limit: 80 }).map((hit) => ({
      kind: hit.kind,
      id: hit.id,
      title: hit.title,
      snippet: hit.snippet,
      updatedAt: hit.updatedAt,
      workspaceId: hit.workspaceId ?? null,
      localOnly: hit.localOnly,
      cachedOnly: hit.cachedOnly,
      score: hit.score,
    }))
  }, [query, localRevision])

  const results = useMemo<HitView[]>(() => {
    const ordered: HitView[] = [
      ...localHits.filter((hit) => hit.localOnly),
      ...hits,
      ...localHits.filter((hit) => !hit.localOnly),
    ]
    const seen = new Set<string>()
    return ordered.filter((hit) => {
      const key = `${hit.kind}:${hit.id}`
      if (seen.has(key)) return false
      seen.add(key)
      return true
    })
  }, [hits, localHits])

  return (
    <>
      <PageHeader
        title={query ? `Results for “${query}”` : 'Search'}
        description="Find ideas, goals, events, forms, flows, vault items, and sessions across your workspace."
      />

      <form onSubmit={submit} className="mb-5">
        <div className="relative">
          <Search
            size={16}
            strokeWidth={2.5}
            className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[var(--ob-text-subtle)]"
          />
          <input
            value={term}
            onChange={(event) => setTerm(event.target.value)}
            placeholder="Search everything"
            aria-label="Search your workspace"
            className="h-12 w-full rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] pl-11 pr-4 text-sm font-semibold text-[var(--ob-text)] outline-none placeholder:text-[var(--ob-text-subtle)] focus:border-[var(--ob-primary)]/40"
          />
        </div>
      </form>

      {query.trim().length < 1 ? (
        <EmptyState
          icon={<Search size={22} />}
          title="Start typing to search"
          description="Search runs locally first, then checks your workspace when you are online."
        />
      ) : results.length === 0 ? (
        <EmptyState
          icon={<Search size={22} />}
          title="Nothing matched"
          description="Try a shorter phrase or a different word."
        />
      ) : (
        <ul className="flex flex-col gap-2">
          {results.map((hit) => {
            const meta = KIND_META[hit.kind]
            const Icon = meta.icon
            const body = (
              <>
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--ob-chip)] text-[var(--ob-text-subtle)]">
                  <Icon size={15} />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-[var(--ob-text-strong)]">
                    {hit.title}
                  </p>
                  {hit.snippet && (
                    <p className="truncate text-xs text-[var(--ob-text-muted)]">{hit.snippet}</p>
                  )}
                </div>
                <div className="flex shrink-0 flex-col items-end gap-1">
                  <span className="rounded-full border border-[var(--ob-border)] px-2 py-0.5 text-[10px] font-medium uppercase text-[var(--ob-text-subtle)]">
                    {meta.label}
                  </span>
                  <span className="text-[11px] text-[var(--ob-text-subtle)]">
                    {formatRelativeTime(hit.updatedAt)}
                  </span>
                </div>
              </>
            )
            const cardClass =
              'flex w-full items-center gap-3 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-4 py-3 text-left'
            const opensSidebar =
              Boolean(hit.localOnly) || hit.kind === 'vault' || hit.kind === 'totp'
            const routeTo = meta.to
            return (
              <li key={`${hit.kind}-${hit.id}`}>
                {opensSidebar || !routeTo ? (
                  <button
                    type="button"
                    onClick={() =>
                      openDetail(hit.kind === 'agent_session' ? 'agent' : hit.kind, hit.id)
                    }
                    className={`${cardClass} transition-colors hover:border-[var(--ob-border-mid)]`}
                  >
                    {body}
                  </button>
                ) : (
                  <Link
                    to={routeTo}
                    params={{ id: hit.id }}
                    className={`${cardClass} transition-colors hover:border-[var(--ob-border-mid)]`}
                  >
                    {body}
                  </Link>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </>
  )
}
