import { useEffect, useState } from 'react'
import { createFileRoute, Link } from '@tanstack/react-router'
import { CloudOff, Tag } from 'lucide-react'
import { EmptyState, PageHeader } from '../components/shell/PageHeader'
import { SignInButton } from '../components/auth/SignInButton'
import { listLocalGoals } from '../lib/offline/goal-store'
import { listLocalIdeas } from '../lib/offline/idea-store'
import { readCache, writeCache } from '../lib/offline/store'
import { getCurrentSession } from '../server/session'
import { listTags } from '../server/tags'
import type { TagSummary } from '../server/tags'

export const Route = createFileRoute('/_app/tags')({
  head: () => ({ meta: [{ title: 'Tags · Kylrix' }] }),
  loader: async () => {
    try {
      const user = await getCurrentSession()
      const tags = user ? await listTags() : []
      return { signedIn: Boolean(user), tags, offline: false }
    } catch {
      return { signedIn: false, tags: [], offline: true }
    }
  },
  component: TagsPage,
})

function TagsPage() {
  const { signedIn, tags, offline } = Route.useLoaderData()
  const [cachedTags, setCachedTags] = useState<TagSummary[]>([])
  const [localTags, setLocalTags] = useState<TagSummary[]>([])

  useEffect(() => {
    if (signedIn && !offline) void writeCache('tags', tags)
  }, [signedIn, offline, tags])

  useEffect(() => {
    const state = { cancelled: false }
    void (async () => {
      const [ideas, goals] = await Promise.all([listLocalIdeas(), listLocalGoals()])
      if (state.cancelled) return
      const counts = new Map<string, { ideas: number; goals: number }>()
      for (const idea of ideas) {
        for (const tag of idea.tags) {
          const entry = counts.get(tag) ?? { ideas: 0, goals: 0 }
          entry.ideas += 1
          counts.set(tag, entry)
        }
      }
      for (const goal of goals) {
        for (const tag of goal.tags) {
          const entry = counts.get(tag) ?? { ideas: 0, goals: 0 }
          entry.goals += 1
          counts.set(tag, entry)
        }
      }
      setLocalTags(
        Array.from(counts.entries()).map(([tag, entry]) => ({
          tag,
          ideas: entry.ideas,
          goals: entry.goals,
          total: entry.ideas + entry.goals,
        })),
      )
    })()
    return () => {
      state.cancelled = true
    }
  }, [])

  useEffect(() => {
    if (signedIn && !offline) return
    const state = { cancelled: false }
    void readCache<TagSummary>('tags').then((rows) => {
      if (!state.cancelled) setCachedTags(rows)
    })
    return () => {
      state.cancelled = true
    }
  }, [offline, signedIn])

  const source = (() => {
    if (signedIn && !offline) return tags
    const merged = new Map<string, TagSummary>()
    for (const row of cachedTags) merged.set(row.tag, { ...row })
    for (const row of localTags) {
      const existing = merged.get(row.tag)
      merged.set(row.tag, {
        tag: row.tag,
        ideas: (existing?.ideas ?? 0) + row.ideas,
        goals: (existing?.goals ?? 0) + row.goals,
        total: (existing?.total ?? 0) + row.total,
      })
    }
    return Array.from(merged.values()).sort((a, b) => b.total - a.total)
  })()

  return (
    <>
      <PageHeader
        title="Tags"
        description="Everything you have tagged across ideas and goals."
      />

      {offline && (
        <div className="mb-5 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-4 py-3 text-sm text-[var(--ob-text-muted)]">
          <CloudOff size={15} className="shrink-0 text-[var(--ob-text-subtle)]" />
          <span>You are offline. Showing tags saved on this device.</span>
        </div>
      )}

      {source.length === 0 ? (
        <EmptyState
          icon={<Tag size={22} />}
          title={offline ? 'Tags not saved on this device' : 'No tags yet'}
          description={
            offline
              ? 'Open this page once while online so tags can show here next time.'
              : 'Add tags to an idea or goal and they will collect here, even before you sign in.'
          }
          action={!signedIn && !offline ? <SignInButton /> : undefined}
        />
      ) : (
        <ul className="flex flex-wrap gap-2">
          {source.map((tag) => (
            <li key={tag.tag}>
              <Link
                to="/search"
                search={{ q: tag.tag }}
                className="flex items-center gap-2 rounded-full border border-[var(--ob-border)] bg-[var(--ob-surface)] px-3.5 py-1.5 text-sm text-[var(--ob-text)] transition-colors hover:border-[var(--ob-border-mid)] hover:bg-[var(--ob-hover)]"
              >
                <Tag size={13} className="text-[var(--ob-text-subtle)]" />
                <span className="font-medium">{tag.tag}</span>
                <span className="rounded-full bg-[var(--ob-chip)] px-1.5 text-[11px] font-semibold text-[var(--ob-text-subtle)]">
                  {tag.total}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  )
}
