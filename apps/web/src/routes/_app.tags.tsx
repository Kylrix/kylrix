import { useEffect, useState } from 'react'
import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { CloudOff, Copy, Search, Tag } from 'lucide-react'
import { EmptyState, PageHeader } from '../components/shell/PageHeader'
import { SignInButton } from '../components/auth/SignInButton'
import { ContextMenuTarget } from '../components/context-menu/ContextMenuTarget'
import { useContextMenu } from '../components/context-menu/ContextMenuProvider'
import { colorForTag } from '../components/objects/ObjectCardMeta'
import { listLocalGoals } from '../lib/offline/goal-store'
import { listLocalIdeas } from '../lib/offline/idea-store'
import { getCurrentSession } from '../server/session'
import { useLocalFirstCollection } from '../lib/local-first/collection'
import { useShellSession } from '../components/shell/ShellSessionProvider'
import { getShellState } from '../lib/local-first/shell-store'
import { listTags } from '../server/tags'
import type { TagSummary } from '../server/tags'

export const Route = createFileRoute('/_app/tags')({
  head: () => ({ meta: [{ title: 'Tags · Kylrix' }] }),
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
  const navigate = useNavigate()
  const { openMenu } = useContextMenu()
  const [localTags, setLocalTags] = useState<TagSummary[]>([])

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

  const source = (() => {
    if (signedIn && !offline) return tags
    const merged = new Map<string, TagSummary>()
    for (const row of tags) merged.set(row.tag, { ...row })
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
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {source.map((tag) => {
            const color = colorForTag(tag.tag)
            const openTag = () => void navigate({ to: '/search', search: { q: tag.tag } })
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
              <ContextMenuTarget
                key={tag.tag}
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
                className="ob-depth-card group flex h-full cursor-pointer items-center gap-4 rounded-[24px] border-2 border-white/20 bg-[#000000] p-5 text-left transition-all duration-200 hover:-translate-y-0.5 hover:border-white/40"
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
                    <span className="text-white/30">•</span>
                    <span>{tag.goals} {tag.goals === 1 ? 'goal' : 'goals'}</span>
                  </div>
                </div>
              </ContextMenuTarget>
            )
          })}
        </div>
      )}
    </>
  )
}
