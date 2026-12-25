import { useEffect, useMemo, useState } from 'react'
import { Link, useRouter } from '@tanstack/react-router'
import { Bookmark, BookOpen, FileText, Newspaper, Pin, Plus, Repeat2, Rss, UserRound } from 'lucide-react'
import { EmptyState } from '../shell/PageHeader'
import { FeedComposer } from './FeedComposer'
import { FeedInteractionBar } from './FeedInteractions'
import { InboxSectionTabs } from '../shell/InboxSectionTabs'
import { IdentityAvatar } from '../common/IdentityAvatar'
import { SyncStatusDot } from '../common/SyncStatusDot'
import { useShellSession } from '../shell/ShellSessionProvider'
import { useLoginDrawer } from '../auth/LoginDrawerProvider'
import { useWorkspace, workspaceScopeId } from '../workspace/WorkspaceProvider'
import { useObjectSidebar } from '../sidebar/object-sidebar-context'
import { useLocalFirstCollection } from '../../lib/local-first/collection'
import { useCachedRows, useLocalRows } from '../../lib/local-first/hooks'
import { mergeLocalRows } from '../../lib/local-first/merge'
import { formatDateLabel, formatRelativeTime } from '../../lib/format'
import type { FeedItem } from '../../lib/feed'
import type { LocalFeedItem } from '../../lib/offline/feed-store'
import { readFeed } from '../../server/feed'

type FeedView = FeedItem & { localOnly?: boolean; cachedOnly?: boolean; pendingAction?: 'create' | 'update' }

const CATEGORY_LABELS: Record<string, string> = {
  update: 'Updates',
  article: 'Articles',
  idea: 'Ideas',
  goal: 'Goals',
  event: 'Events',
  form: 'Forms',
  flow: 'Flows',
  progress: 'Progress',
  agent: 'Agents',
  release: 'Releases',
  announcement: 'Announcements',
}

const CATEGORY_ACCENTS: Record<string, string> = {
  update: '#6366F1',
  article: '#F59E0B',
  idea: '#EC4899',
  goal: '#10B981',
  event: '#38BDF8',
  form: '#A855F7',
  flow: '#22C55E',
  progress: '#F97316',
  agent: '#818CF8',
  release: '#14B8A6',
  announcement: '#EF4444',
}

function categoryLabel(category: string): string {
  return CATEGORY_LABELS[category] ?? category.charAt(0).toUpperCase() + category.slice(1)
}

export function FeedPage({
  initialRows,
  initialFromServer,
  initialOffline,
  focusId,
}: {
  initialRows: FeedItem[]
  initialFromServer: boolean
  initialOffline: boolean
  focusId?: string
}) {
  const shell = useShellSession()
  const signedIn = Boolean(shell.user)
  const router = useRouter()
  const { active } = useWorkspace()
  const workspaceId = active && !active.isPersonal ? workspaceScopeId(active) : null
  const { open: openLogin } = useLoginDrawer()
  const { openDetail } = useObjectSidebar()
  const [composer, setComposer] = useState<'post' | 'article' | null>(null)
  const [category, setCategory] = useState<string | null>(null)
  const [savedOnly, setSavedOnly] = useState(false)
  const [newPostNonce, setNewPostNonce] = useState(0)

  const { rows: feedRows, refresh: refreshFeed } = useLocalFirstCollection<FeedItem>({
    cacheName: 'feed',
    initialRows,
    initialFromServer,
    initialOffline,
    enabled: true,
    fetchRemote: () => readFeed({ data: { limit: 50 } }),
    revalidateKey: 'feed',
  })
  const cacheRows = useCachedRows<FeedItem>('feed')
  const { rows: localRows } = useLocalRows<LocalFeedItem>('feed')
  const allItems = useMemo<FeedView[]>(
    () => mergeLocalRows<FeedItem>(feedRows, cacheRows, localRows),
    [feedRows, cacheRows, localRows],
  )

  useEffect(() => {
    const onNew = () => {
      if (!signedIn) {
        openLogin()
        return
      }
      setNewPostNonce((value) => value + 1)
      setComposer('post')
    }
    window.addEventListener('kylrix:feed-new', onNew)
    return () => window.removeEventListener('kylrix:feed-new', onNew)
  }, [signedIn, openLogin])

  useEffect(() => {
    if (!focusId) return
    const timer = window.setTimeout(() => openDetail('feed', focusId), 120)
    return () => window.clearTimeout(timer)
  }, [focusId, openDetail])

  useEffect(() => {
    const onSynced = (event: Event) => {
      const detail = (event as CustomEvent<{ kind?: string } | null>).detail
      if (!detail?.kind) return
      if (['feed', 'idea', 'goal', 'event', 'form', 'flow', 'agent'].includes(detail.kind)) {
        refreshFeed(true)
        void router.invalidate()
      }
    }
    const onInteracted = () => refreshFeed(true)
    window.addEventListener('kylrix-local-synced', onSynced)
    window.addEventListener('kylrix:feed-interacted', onInteracted)
    return () => {
      window.removeEventListener('kylrix-local-synced', onSynced)
      window.removeEventListener('kylrix:feed-interacted', onInteracted)
    }
  }, [refreshFeed, router])

  const visible = useMemo(() => {
    const sorted = [...allItems].sort((a, b) => {
      if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1
      return String(b.publishedAt ?? b.createdAt).localeCompare(
        String(a.publishedAt ?? a.createdAt),
      )
    })
    if (savedOnly) return sorted.filter((item) => item.savedByViewer)
    return category ? sorted.filter((item) => item.category === category) : sorted
  }, [allItems, category, savedOnly])

  const categories = useMemo(() => {
    const counts = new Map<string, number>()
    for (const item of allItems) counts.set(item.category, (counts.get(item.category) ?? 0) + 1)
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, 10)
  }, [allItems])

  const openComposer = (mode: 'post' | 'article') => {
    if (!signedIn) {
      openLogin()
      return
    }
    if (mode === 'post') setNewPostNonce((value) => value + 1)
    setComposer(mode)
  }

  return (
    <div className="flex h-full min-h-0 flex-col bg-[var(--ob-canvas)]">
      <div className="flex shrink-0 items-center border-b border-white/10 bg-black px-3 py-2">
        <InboxSectionTabs active="feed" />
      </div>
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-[var(--ob-border)] bg-[var(--ob-surface)] px-4 py-4 sm:px-6">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="grid h-9 w-9 place-items-center rounded-2xl border border-[#6366F1]/40 bg-[#6366F1]/15">
              <Rss size={17} className="text-white" />
            </span>
            <div>
              <h1 className="m-0 text-xl font-black tracking-tight text-white [font-family:var(--font-display)]">
                Feed
              </h1>
              <p className="text-[11px] font-medium text-white">
                Building and distribution in one place — articles, forms, progress, agents.
              </p>
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {signedIn && shell.user?.username && (
            <Link
              to="/u/$username"
              params={{ username: shell.user.username }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 py-2 text-xs font-bold text-white transition-colors hover:border-[var(--ob-border-strong)]"
            >
              <UserRound size={14} />
              Profile
            </Link>
          )}
          <button
            type="button"
            onClick={() => openComposer('article')}
            className="inline-flex items-center gap-1.5 rounded-xl border border-amber-400/40 bg-amber-400/15 px-3 py-2 text-xs font-extrabold text-white transition-all hover:scale-[1.02]"
          >
            <Newspaper size={14} />
            New Article
          </button>
          <button
            type="button"
            onClick={() => openComposer('post')}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#6366F1] bg-[#6366F1] px-3.5 py-2 text-xs font-extrabold text-white shadow-[0_4px_12px_rgba(99,102,241,0.25)] transition-all hover:bg-[#5254E8]"
          >
            <Plus size={14} strokeWidth={2.5} />
            New Post
          </button>
        </div>
      </header>

      <div className="flex min-h-0 flex-1 overflow-hidden">
        <main className="min-w-0 flex-1 overflow-y-auto px-4 py-5 sm:px-6">
          <div className="mx-auto flex w-full max-w-[760px] flex-col gap-4">
            <div className="flex w-full items-center gap-2 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              <button
                type="button"
                onClick={() => {
                  setCategory(null)
                  setSavedOnly(false)
                }}
                className={`shrink-0 rounded-xl border px-3 py-1.5 font-mono text-[10px] font-black uppercase tracking-wider transition-colors ${
                  category === null && !savedOnly
                    ? 'border-white bg-[var(--ob-primary)] text-white'
                    : 'border-white/20 bg-[var(--ob-surface)] text-white hover:border-white/50'
                }`}
              >
                All
              </button>
              {signedIn && (
                <button
                  type="button"
                  onClick={() => {
                    setCategory(null)
                    setSavedOnly((value) => !value)
                  }}
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl border px-3 py-1.5 font-mono text-[10px] font-black uppercase tracking-wider transition-colors ${
                    savedOnly
                      ? 'border-white bg-[var(--ob-primary)] text-white'
                      : 'border-white/20 bg-[var(--ob-surface)] text-white hover:border-white/50'
                  }`}
                >
                  <Bookmark size={11} fill={savedOnly ? 'currentColor' : 'none'} />
                  Saved · {allItems.filter((item) => item.savedByViewer).length}
                </button>
              )}
              {categories.map(([key, count]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => {
                    setSavedOnly(false)
                    setCategory(category === key ? null : key)
                  }}
                  className={`shrink-0 rounded-xl border px-3 py-1.5 font-mono text-[10px] font-black uppercase tracking-wider transition-colors ${
                    category === key
                      ? 'border-white bg-[var(--ob-primary)] text-white'
                      : 'border-white/20 bg-[var(--ob-surface)] text-white hover:border-white/50'
                  }`}
                >
                  {categoryLabel(key)} · {count}
                </button>
              ))}
            </div>

            {visible.length === 0 ? (
              <EmptyState
                icon={<Rss size={22} />}
                title={
                  savedOnly
                    ? 'No saved posts yet'
                    : category
                      ? `No ${categoryLabel(category).toLowerCase()} yet`
                      : 'The feed is quiet'
                }
                description={
                  savedOnly
                    ? 'Save posts with the Save button to find them here later.'
                    : category
                      ? 'Try another category or publish something new.'
                      : 'Share an article, a form, an update, or progress from your work.'
                }
                action={
                  !category && !savedOnly ? (
                    <button
                      type="button"
                      onClick={() => openComposer('post')}
                      className="rounded-xl bg-[var(--ob-primary)] px-4 py-2 text-sm font-extrabold text-white"
                    >
                      Write the first post
                    </button>
                  ) : undefined
                }
              />
            ) : (
              <div className="flex flex-col gap-4">
                {visible.map((item) => {
                  const repostOf =
                    typeof item.metadata?.repostOf === 'string' ? item.metadata.repostOf : null
                  const repostHref =
                    typeof item.metadata?.repostOfHref === 'string'
                      ? item.metadata.repostOfHref
                      : null
                  return (
                    <FeedCard
                      key={item.id}
                      item={item}
                      signedIn={signedIn}
                      onRequireAuth={openLogin}
                      onOpen={() => {
                        if (repostOf) {
                          if (repostHref?.startsWith('/article/')) {
                            window.location.assign(repostHref)
                          } else {
                            openDetail('feed', repostOf)
                          }
                          return
                        }
                        openDetail('feed', item.id)
                      }}
                      onComment={() => openDetail('feed', repostOf ?? item.id, { focusComments: true })}
                      onChanged={() => refreshFeed(true)}
                      onArticle={(href) => window.location.assign(href)}
                    />
                  )
                })}
              </div>
            )}
          </div>
        </main>

      </div>

      <FeedComposer
        key={`post-${newPostNonce}`}
        open={composer === 'post'}
        mode="post"
        workspaceId={workspaceId}
        onClose={() => setComposer(null)}
        onLocalCreated={() => refreshFeed(true)}
      />
      <FeedComposer
        open={composer === 'article'}
        mode="article"
        workspaceId={workspaceId}
        onClose={() => setComposer(null)}
        onLocalCreated={() => refreshFeed(true)}
      />
    </div>
  )
}

function FeedCard({
  item,
  signedIn,
  onRequireAuth,
  onOpen,
  onComment,
  onChanged,
  onArticle,
}: {
  item: FeedView
  signedIn: boolean
  onRequireAuth: () => void
  onOpen: () => void
  onComment: () => void
  onChanged: () => void
  onArticle: (href: string) => void
}) {
  const accent = item.coverColor || CATEGORY_ACCENTS[item.category] || '#6366F1'
  const isArticle = item.category === 'article' || item.href?.startsWith('/article/')
  const articleHref = item.href || `/article/${item.sourceId || item.id}`
  const excerpt = item.summary || item.body.replace(/[#>*_`~\-[\]()!]/g, ' ').replace(/\s+/g, ' ').trim()
  const repostOf = typeof item.metadata?.repostOf === 'string' ? item.metadata.repostOf : null
  const repostedHandle =
    typeof item.metadata?.repostOfHandle === 'string' ? item.metadata.repostOfHandle : null
  const repostedAuthor =
    typeof item.metadata?.repostOfAuthor === 'string' ? item.metadata.repostOfAuthor : null
  return (
    <article
      role="button"
      tabIndex={0}
      onClick={onOpen}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault()
          onOpen()
        }
      }}
      className="group relative cursor-pointer overflow-hidden rounded-[24px] border border-white/20 bg-[var(--ob-surface)] p-5 text-left transition-all duration-200 hover:-translate-y-[2px] hover:border-white/60 sm:p-6"
    >
      <span
        className="absolute inset-y-0 left-0 w-[4px]"
        style={{ backgroundColor: accent }}
        aria-hidden="true"
      />
      <div className="flex items-start justify-between gap-3 pl-2">
        <div className="flex min-w-0 items-center gap-2.5">
          <IdentityAvatar
            src={item.actorAvatarUrl}
            userId={item.actorId || item.userId}
            displayName={item.actorName || 'Kylrix user'}
            username={item.actorHandle}
            size={36}
            borderRadius={12}
          />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="truncate text-sm font-bold text-white">
                {item.actorName || 'Kylrix user'}
              </span>
              {item.actorKind && item.actorKind !== 'user' && (
                <span className="rounded-md border border-white/20 bg-[var(--ob-canvas)] px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase tracking-wider text-white">
                  {item.actorKind}
                </span>
              )}
            </div>
            <p className="truncate font-mono text-[10px] text-white">
              {item.actorHandle ? `@${item.actorHandle} · ` : ''}
              {formatRelativeTime(item.publishedAt || item.createdAt)}
            </p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {item.isPinned && <Pin size={13} className="text-white" />}
          <span
            className="rounded-lg border px-2 py-1 font-mono text-[9px] font-black uppercase tracking-wider text-white"
            style={{
              borderColor: `${accent}66`,
              backgroundColor: `${accent}22`,
            }}
          >
            {categoryLabel(item.category)}
          </span>
        </div>
      </div>

      <div className="mt-4 pl-2">
        {repostOf && (
          <div className="mb-3 flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase tracking-wider text-white">
            <Repeat2 size={12} />
            {repostedHandle
              ? `Reposted from @${repostedHandle}`
              : repostedAuthor
                ? `Reposted from ${repostedAuthor}`
                : 'Reposted'}
          </div>
        )}
        <h2 className="break-words text-lg font-black leading-snug tracking-tight text-white [font-family:var(--font-display)] sm:text-xl">
          {item.title || 'Untitled update'}
        </h2>
        {excerpt && (
          <p className="mt-2 line-clamp-3 break-words text-sm font-medium leading-relaxed text-white">
            {excerpt}
          </p>
        )}

        {item.objects.length > 0 && (
          <div className="mt-3 flex flex-wrap items-center gap-1.5">
            {item.objects.slice(0, 5).map((object) => (
              <a
                key={object.id}
                href={object.href || '#'}
                onClick={(event) => event.stopPropagation()}
                className="inline-flex max-w-[240px] items-center gap-1.5 rounded-lg border border-white/20 bg-[var(--ob-canvas)] px-2.5 py-1 text-[11px] font-bold text-white transition-colors hover:border-white/50"
              >
                <FileText size={11} className="shrink-0" />
                <span className="truncate">{object.title}</span>
              </a>
            ))}
            {item.objects.length > 5 && (
              <span className="font-mono text-[10px] text-white">+{item.objects.length - 5} more</span>
            )}
          </div>
        )}
      </div>

      <div className="mt-4 flex flex-col gap-3 border-t border-white/10 pl-2 pt-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <SyncStatusDot kind="feed" id={item.id} />
            <span className="font-mono text-[10px] text-white">
              {formatDateLabel(item.publishedAt || item.createdAt)}
            </span>
          </div>
          {isArticle ? (
            <button
              type="button"
              onClick={(event) => {
                event.stopPropagation()
                onArticle(articleHref)
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-amber-400/40 bg-amber-400/10 px-3 py-1.5 text-xs font-bold text-white transition-colors hover:border-amber-300"
            >
              <BookOpen size={13} />
              Read article
            </button>
          ) : (
            <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-white">
              Open post
            </span>
          )}
        </div>
        <FeedInteractionBar
          item={item}
          signedIn={signedIn}
          onRequireAuth={onRequireAuth}
          onComment={onComment}
          onChanged={onChanged}
        />
      </div>
    </article>
  )
}
