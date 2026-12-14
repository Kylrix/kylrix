import { useEffect, useMemo, useState } from 'react'
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router'
import {
  Bot,
  CalendarDays,
  FileSpreadsheet,
  FileText,
  Search,
  Target,
  Workflow,
} from 'lucide-react'
import { EmptyState, PageHeader } from '../components/shell/PageHeader'
import { SignInButton } from '../components/auth/SignInButton'
import { formatRelativeTime } from '../lib/format'
import { listLocalEvents } from '../lib/offline/event-store'
import { listLocalFlows } from '../lib/offline/flow-store'
import { listLocalForms } from '../lib/offline/form-store'
import { listLocalGoals } from '../lib/offline/goal-store'
import { listLocalIdeas } from '../lib/offline/idea-store'
import { readCache } from '../lib/offline/store'
import type { AgentSession } from '../server/agents'
import type { Flow } from '../server/flows'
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
} as const

export const Route = createFileRoute('/_app/search')({
  head: () => ({ meta: [{ title: 'Search · Kylrix' }] }),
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

type LocalHit = {
  kind: 'agent_session'
  id: string
  title: string
  snippet: string
  updatedAt: string
}

type HitView = (SearchHit | LocalHit) & { localOnly?: boolean; cachedOnly?: boolean }

type SearchSource = {
  id: string
  title: string
  description?: string
  content?: string
  location?: string
  updatedAt: string
}

function snippetOf(text: string | null | undefined, query: string): string {
  if (!text) return ''
  const normalized = text.replace(/\s+/g, ' ').trim()
  if (!normalized) return ''
  const at = normalized.toLowerCase().indexOf(query.toLowerCase())
  if (at <= 0) return normalized.slice(0, 120)
  return `…${normalized.slice(Math.max(0, at - 40), at + 80)}`
}

function matches(query: string, ...fields: (string | null | undefined)[]): boolean {
  const needle = query.toLowerCase()
  return fields.some((field) => Boolean(field && field.toLowerCase().includes(needle)))
}

function SearchPage() {
  const loaderData = Route.useLoaderData()
  const shell = useShellSession()
  const signedIn = Boolean(shell.user)
  const query = loaderData.query
  const offline = loaderData.offline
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
  const [localHits, setLocalHits] = useState<HitView[]>([])

  useEffect(() => {
    setTerm(query)
  }, [query])

  const submit = (event: React.FormEvent) => {
    event.preventDefault()
    const q = term.trim()
    void navigate({ to: '/search', search: { q: q.length >= 2 ? q : '' } })
  }

  useEffect(() => {
    if (query.length < 2) {
      setLocalHits([])
      return
    }
    const state = { cancelled: false }
    void (async () => {
      const [
        ideas,
        goals,
        events,
        forms,
        flows,
        cachedIdeas,
        cachedGoals,
        cachedEvents,
        cachedForms,
        cachedFlows,
        cachedSessions,
      ] = await Promise.all([
        listLocalIdeas(),
        listLocalGoals(),
        listLocalEvents(),
        listLocalForms(),
        listLocalFlows(),
        signedIn && !offline ? Promise.resolve([]) : readCache<SearchSource>('ideas'),
        signedIn && !offline ? Promise.resolve([]) : readCache<SearchSource>('goals'),
        signedIn && !offline ? Promise.resolve([]) : readCache<SearchSource>('events'),
        signedIn && !offline ? Promise.resolve([]) : readCache<SearchSource>('forms'),
        signedIn && !offline ? Promise.resolve([]) : readCache<Flow>('flows'),
        signedIn && !offline ? Promise.resolve([]) : readCache<AgentSession>('agent-sessions'),
      ])
      if (state.cancelled) return
      const found: HitView[] = []
      for (const idea of ideas) {
        if (matches(query, idea.title, idea.content)) {
          found.push({
            kind: 'idea',
            id: idea.id,
            title: idea.title || 'Untitled idea',
            snippet: snippetOf(idea.content, query),
            updatedAt: idea.updatedAt,
            localOnly: true,
          })
        }
      }
      for (const goal of goals) {
        if (matches(query, goal.title, goal.description)) {
          found.push({
            kind: 'goal',
            id: goal.id,
            title: goal.title || 'Untitled goal',
            snippet: snippetOf(goal.description, query),
            updatedAt: goal.updatedAt,
            localOnly: true,
          })
        }
      }
      for (const event of events) {
        if (matches(query, event.title, event.description, event.location)) {
          found.push({
            kind: 'event',
            id: event.id,
            title: event.title || 'Untitled event',
            snippet: snippetOf(event.description, query),
            updatedAt: event.updatedAt,
            localOnly: true,
          })
        }
      }
      for (const form of forms) {
        if (matches(query, form.title, form.description)) {
          found.push({
            kind: 'form',
            id: form.id,
            title: form.title || 'Untitled form',
            snippet: snippetOf(form.description, query),
            updatedAt: form.updatedAt,
            localOnly: true,
          })
        }
      }
      for (const flow of flows) {
        if (matches(query, flow.name, flow.description)) {
          found.push({
            kind: 'flow',
            id: flow.id,
            title: flow.name || 'Untitled flow',
            snippet: snippetOf(flow.description, query),
            updatedAt: flow.updatedAt ?? '',
            localOnly: true,
          })
        }
      }
      for (const idea of cachedIdeas) {
        if (matches(query, idea.title, idea.content)) {
          found.push({
            kind: 'idea',
            id: idea.id,
            title: idea.title || 'Untitled idea',
            snippet: snippetOf(idea.content, query),
            updatedAt: idea.updatedAt,
            cachedOnly: true,
          })
        }
      }
      for (const goal of cachedGoals) {
        if (matches(query, goal.title, goal.description)) {
          found.push({
            kind: 'goal',
            id: goal.id,
            title: goal.title || 'Untitled goal',
            snippet: snippetOf(goal.description, query),
            updatedAt: goal.updatedAt,
            cachedOnly: true,
          })
        }
      }
      for (const event of cachedEvents) {
        if (matches(query, event.title, event.description, event.location)) {
          found.push({
            kind: 'event',
            id: event.id,
            title: event.title || 'Untitled event',
            snippet: snippetOf(event.description, query),
            updatedAt: event.updatedAt,
            cachedOnly: true,
          })
        }
      }
      for (const form of cachedForms) {
        if (matches(query, form.title, form.description)) {
          found.push({
            kind: 'form',
            id: form.id,
            title: form.title || 'Untitled form',
            snippet: snippetOf(form.description, query),
            updatedAt: form.updatedAt,
            cachedOnly: true,
          })
        }
      }
      for (const flow of cachedFlows) {
        if (matches(query, flow.name, flow.description)) {
          found.push({
            kind: 'flow',
            id: flow.id,
            title: flow.name || 'Untitled flow',
            snippet: snippetOf(flow.description, query),
            updatedAt: flow.updatedAt ?? '',
            cachedOnly: true,
          })
        }
      }
      for (const session of cachedSessions) {
        if (matches(query, session.title, session.harness)) {
          found.push({
            kind: 'agent_session',
            id: session.id,
            title: session.title || 'Untitled session',
            snippet: snippetOf(session.harness, query),
            updatedAt: session.updatedAt ?? '',
            cachedOnly: true,
          })
        }
      }
      setLocalHits(found)
    })()
    return () => {
      state.cancelled = true
    }
  }, [query, offline, signedIn])

  const results = useMemo<HitView[]>(() => {
    const seen = new Set(hits.map((hit) => `${hit.kind}-${hit.id}`))
    return [...hits, ...localHits.filter((hit) => !seen.has(`${hit.kind}-${hit.id}`))]
  }, [hits, localHits])

  return (
    <>
      <PageHeader
        title={query ? `Results for “${query}”` : 'Search'}
        description="Find ideas, goals, events, forms, flows, and sessions on this device or in your account."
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

      {!signedIn && (
        <div className="mb-5 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-4 py-3 text-sm text-[var(--ob-text-muted)]">
          <span>Searching items saved on this device.</span>
          <SignInButton label="Sign in to search everything" />
        </div>
      )}

      {query.length < 2 ? (
        <EmptyState
          icon={<Search size={22} />}
          title="Type at least two characters"
          description="Use the search box in the top bar to look across your workspace."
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
                    {hit.localOnly
                      ? 'On this device'
                      : hit.cachedOnly
                        ? 'Saved copy'
                        : formatRelativeTime(hit.updatedAt)}
                  </span>
                </div>
              </>
            )
            const cardClass =
              'flex items-center gap-3 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-4 py-3'
            return (
              <li key={`${hit.kind}-${hit.id}`}>
                {hit.localOnly ? (
                  <div className={cardClass}>{body}</div>
                ) : (
                  <Link
                    to={meta.to}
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
