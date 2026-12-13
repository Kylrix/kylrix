import { createFileRoute, Link } from '@tanstack/react-router'
import { CalendarDays, FileSpreadsheet, FileText, Search, Target } from 'lucide-react'
import { EmptyState, PageHeader } from '../components/shell/PageHeader'
import { formatRelativeTime } from '../lib/format'
import { searchAll } from '../server/search'
import { getCurrentSession } from '../server/session'

const KIND_META = {
  idea: { label: 'Idea', icon: FileText, to: '/idea/$id' },
  goal: { label: 'Goal', icon: Target, to: '/goals' },
  event: { label: 'Event', icon: CalendarDays, to: '/events' },
  form: { label: 'Form', icon: FileSpreadsheet, to: '/forms/$id' },
} as const

export const Route = createFileRoute('/_app/search')({
  validateSearch: (search: Record<string, unknown>) => ({
    q: typeof search.q === 'string' ? search.q : '',
  }),
  loaderDeps: ({ search }) => ({ q: search.q }),
  loader: async ({ deps }) => {
    const user = await getCurrentSession()
    const query = deps.q.trim()
    const hits = user && query.length >= 2 ? await searchAll({ data: { query } }) : []
    return { signedIn: Boolean(user), query, hits }
  },
  component: SearchPage,
})

function SearchPage() {
  const { signedIn, query, hits } = Route.useLoaderData()

  return (
    <>
      <PageHeader
        title={query ? `Results for “${query}”` : 'Search'}
        description="Find ideas, goals, events, and forms in one place."
      />

      {!signedIn ? (
        <EmptyState
          icon={<Search size={22} />}
          title="Sign in to search"
          description="Search runs across the items in your account."
          action={
            <Link
              to="/sign-in"
              className="rounded-xl bg-[var(--ob-primary)] px-4 py-2 text-sm font-semibold text-[var(--ob-on-primary)]"
            >
              Sign in
            </Link>
          }
        />
      ) : query.length < 2 ? (
        <EmptyState
          icon={<Search size={22} />}
          title="Type at least two characters"
          description="Use the search box in the top bar to look across your workspace."
        />
      ) : hits.length === 0 ? (
        <EmptyState
          icon={<Search size={22} />}
          title="Nothing matched"
          description="Try a shorter phrase or a different word."
        />
      ) : (
        <ul className="flex flex-col gap-2">
          {hits.map((hit) => {
            const meta = KIND_META[hit.kind]
            const Icon = meta.icon
            const isForm = hit.kind === 'form'
            return (
              <li key={`${hit.kind}-${hit.id}`}>
                <Link
                  to={isForm ? '/forms/$id' : hit.kind === 'idea' ? '/idea/$id' : meta.to}
                  params={isForm || hit.kind === 'idea' ? { id: hit.id } : undefined}
                  className="flex items-center gap-3 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-4 py-3 transition-colors hover:border-[var(--ob-border-mid)]"
                >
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
                </Link>
              </li>
            )
          })}
        </ul>
      )}
    </>
  )
}
