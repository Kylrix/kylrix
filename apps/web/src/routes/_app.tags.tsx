import { staticPageHead } from '../lib/site-meta'
import { useMemo } from 'react'
import { createFileRoute } from '@tanstack/react-router'
import { Copy, Search, Tag } from 'lucide-react'
import { EmptyState, PageHeader } from '../components/shell/PageHeader'
import { SignInButton } from '../components/auth/SignInButton'
import { ContextMenuTarget } from '../components/context-menu/ContextMenuTarget'
import { useContextMenu } from '../components/context-menu/ContextMenuProvider'
import { colorForTag } from '../components/objects/ObjectCardMeta'
import type { Goal } from '../server/goals'
import type { Idea } from '../server/ideas'
import type { LocalGoal } from '../lib/offline/goal-store'
import type { LocalIdea } from '../lib/offline/idea-store'
import { getCurrentSession } from '../server/session'
import { useLocalFirstCollection } from '../lib/local-first/collection'
import { useCachedRows, useLocalRows } from '../lib/local-first/hooks'
import { useShellSession } from '../components/shell/ShellSessionProvider'
import { getShellState } from '../lib/local-first/shell-store'
import { listTags } from '../server/tags'
import type { TagSummary } from '../server/tags'
import { openSearch } from '../lib/search/open-search'

export const Route = createFileRoute('/_app/tags')({
  head: () => staticPageHead('tags'),
  loader: async () => {
    if (typeof window !== 'undefined') {
      const snapshot = getShellState()
      return {
        signedIn: Boolean(snapshot?.user),
        tags: [] as TagSummary[],
        offline: false,
        fromServer: false,
      }
    }
    try {
      const [user, tags] = await Promise.all([getCurrentSession(), listTags()])
      return { signedIn: Boolean(user), tags, offline: false, fromServer: true }
    } catch {
      return { signedIn: false, tags: [] as TagSummary[], offline: true, fromServer: false }
    }
  },
  component: TagsPage,
})

function TagsPage() {
  const loaderData = Route.useLoaderData()
  const shell = useShellSession()
  const signedIn = Boolean(shell.user)
  const { rows: tags, offline } = useLocalFirstCollection<TagSummary>({
    cacheName: 'tags',
    initialRows: loaderData.tags,
    initialFromServer: loaderData.fromServer,
    initialOffline: loaderData.offline,
    enabled: signedIn,
    fetchRemote: () => listTags(),
  })
  const { openMenu } = useContextMenu()
  const { rows: localIdeas } = useLocalRows<LocalIdea>('idea')
  const { rows: localGoals } = useLocalRows<LocalGoal>('goal')
  const cachedIdeas = useCachedRows<Idea>('ideas')
  const cachedGoals = useCachedRows<Goal>('goals')

  const localTags = useMemo<TagSummary[]>(() => {
    const counts = new Map<string, { tag: string; ideas: number; goals: number }>()
    const add = (raw: string, kind: 'ideas' | 'goals') => {
      const tag = raw.trim()
      if (!tag) return
      const key = tag.toLowerCase()
      const entry = counts.get(key) ?? { tag, ideas: 0, goals: 0 }
      entry[kind] += 1
      counts.set(key, entry)
    }
    if (signedIn && !offline) {
      for (const idea of localIdeas) for (const tag of idea.tags) add(tag, 'ideas')
      for (const goal of localGoals) for (const tag of goal.tags) add(tag, 'goals')
    } else {
      const ideasById = new Map<string, Idea>()
      for (const idea of cachedIdeas) ideasById.set(idea.id, idea)
      for (const idea of localIdeas) ideasById.set(idea.id, idea)
      const goalsById = new Map<string, Goal>()
      for (const goal of cachedGoals) goalsById.set(goal.id, goal)
      for (const goal of localGoals) goalsById.set(goal.id, goal)
      for (const idea of ideasById.values()) {
        for (const tag of idea.tags) add(tag, 'ideas')
      }
      for (const goal of goalsById.values()) {
        for (const tag of goal.tags) add(tag, 'goals')
      }
    }
    return Array.from(counts.values())
      .map((entry) => ({
        tag: entry.tag,
        ideas: entry.ideas,
        goals: entry.goals,
        total: entry.ideas + entry.goals,
      }))
      .sort((a, b) => b.total - a.total || a.tag.localeCompare(b.tag))
  }, [signedIn, offline, localIdeas, localGoals, cachedIdeas, cachedGoals])

  const source = useMemo(() => {
    if (signedIn && !offline) {
      const merged = new Map<string, TagSummary>()
      for (const row of tags) merged.set(row.tag.toLowerCase(), { ...row })
      for (const row of localTags) {
        const key = row.tag.toLowerCase()
        const existing = merged.get(key)
        if (!existing) {
          merged.set(key, row)
          continue
        }
        const ideas = existing.ideas + row.ideas
        const goals = existing.goals + row.goals
        merged.set(key, { tag: existing.tag, ideas, goals, total: ideas + goals })
      }
      return Array.from(merged.values()).sort((a, b) => b.total - a.total)
    }
    return localTags
  }, [signedIn, offline, tags, localTags])

  return (
    <>
      <PageHeader
        title="Tags"
        description="Everything you have tagged across ideas and goals."
      />

      {source.length === 0 ? (
        <EmptyState
          icon={<Tag size={22} />}
          title="No tags yet"
          description="Add tags to an idea or goal and they will collect here."
          action={!signedIn ? <SignInButton /> : undefined}
        />
      ) : (
        <div className={`flex flex-wrap gap-4 ${source.length === 1 ? 'justify-center' : 'justify-start'}`}>
          {source.map((tag) => {
            const color = colorForTag(tag.tag)
            const openTag = () => openSearch(tag.tag)
            const showMenu = () =>
              openMenu({
                title: `Tag: #${tag.tag}`,
                items: [
                  {
                    label: 'Search tagged items',
                    icon: <Search size={16} />,
                    onClick: openTag,
                  },
                  {
                    label: 'Copy tag name',
                    icon: <Copy size={16} />,
                    onClick: () => navigator.clipboard.writeText(tag.tag),
                  },
                ],
              })
            return (
              <div
                key={tag.tag}
                className="w-full sm:w-[calc((100%-1rem)/2)] xl:w-[calc((100%-2rem)/3)]"
              >
                <ContextMenuTarget
                  role="button"
                tabIndex={0}
                onMenu={showMenu}
                onClick={openTag}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault()
                    openTag()
                  }
                }}
                className="ob-depth-card group flex h-full cursor-pointer items-center gap-4 rounded-[24px] border-2 border-[var(--ob-border)] bg-[var(--ob-surface)] p-5 text-left transition-all duration-200 hover:-translate-y-0.5 hover:border-[var(--ob-border-strong)]"
              >
                <div
                  className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border-2 transition-transform duration-200 group-hover:scale-105"
                  style={{
                    backgroundColor: `${color}1f`,
                    borderColor: `${color}55`,
                    color,
                  }}
                >
                  <Tag size={20} />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex min-w-0 items-center justify-between gap-2">
                    <span className="truncate text-base font-black tracking-tight text-white [font-family:var(--font-display)]">
                      #{tag.tag}
                    </span>
                    <span
                      className="ob-depth-chip shrink-0 rounded-full border px-2 py-0.5 font-mono text-[10px] font-black uppercase tracking-wider"
                      style={{
                        backgroundColor: `${color}1f`,
                        borderColor: `${color}55`,
                        color,
                      }}
                    >
                      {tag.total} {tag.total === 1 ? 'item' : 'items'}
                    </span>
                  </div>
                  <div className="mt-1 flex items-center gap-2 text-[11px] font-semibold text-white">
                    <span>{tag.ideas} {tag.ideas === 1 ? 'idea' : 'ideas'}</span>
                    <span className="text-white">•</span>
                    <span>{tag.goals} {tag.goals === 1 ? 'goal' : 'goals'}</span>
                  </div>
                </div>
                </ContextMenuTarget>
              </div>
            )
          })}
        </div>
      )}
    </>
  )
}
