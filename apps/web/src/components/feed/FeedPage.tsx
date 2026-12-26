import { useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from '@tanstack/react-router'
import { BookOpen, ChevronDown, FileText, Newspaper, Pin, Plus, Repeat2, Rss } from 'lucide-react'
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
  const [newPostNonce, setNewPostNonce] = useState(0)
  const [createOpen, setCreateOpen] = useState(false)
  const createMenuRef = useRef<HTMLDivElement>(null)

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
    if (!createOpen) return
    const onPointerDown = (event: PointerEvent) => {
      if (!createMenuRef.current?.contains(event.target as Node)) setCreateOpen(false)
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setCreateOpen(false)
    }
    window.addEventListener('pointerdown', onPointerDown)
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('pointerdown', onPointerDown)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [createOpen])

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
    return [...allItems].sort((a, b) => {
      if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1
      return String(b.publishedAt ?? b.createdAt).localeCompare(
        String(a.publishedAt ?? a.createdAt),
      )
    })
  }, [allItems])

  const openComposer = (mode: 'post' | 'article') => {
    setCreateOpen(false)
    if (!signedIn) {
      openLogin()
      return
    }
    if (mode === 'post') setNewPostNonce((value) => value + 1)
    setComposer(mode)
  }

  return (
    <div className="flex h-full min-h-0 flex-col bg-[var(--ob-canvas)]">
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-white/10 bg-black px-3 py-2">
        <InboxSectionTabs active="feed" />
        <div ref={createMenuRef} className="relative">
          <button
            type="button"
            onClick={() => {
              if (!signedIn) {
                openLogin()
                return
              }
              setCreateOpen((value) => !value)
            }}
            aria-haspopup="menu"
            aria-expanded={createOpen}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#6366F1] bg-[#6366F1] px-3 text-xs font-extrabold text-white shadow-[0_4px_12px_rgba(99,102,241,0.25)] transition-colors hover:bg-[#5254E8] active:scale-95"
          >
            <Plus size={15} strokeWidth={2.5} />
            <span>Create</span>
            <ChevronDown
              size={13}
              className={`transition-transform ${createOpen ? 'rotate-180' : ''}`}
            />
          </button>
          {createOpen && (
            <div
              role="menu"
              className="ob-depth-card absolute top-[calc(100%+6px)] right-0 z-[1200] w-44 overflow-hidden rounded-2xl border border-white/20 bg-[var(--ob-surface)] p-1.5"
            >
              <button
                type="button"
                role="menuitem"
                onClick={() => openComposer('post')}
                className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-xs font-bold text-white transition-colors hover:bg-[var(--ob-hover)]"
              >
                <Rss size={15} />
                <span>Post</span>
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => openComposer('article')}
                className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-xs font-bold text-white transition-colors hover:bg-[var(--ob-hover)]"
              >
                <Newspaper size={15} />
                <span>Article</span>
              </button>
            </div>
          )}
        </div>
      </div>

      <main className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto flex w-full max-w-[720px] flex-col gap-4 px-4 py-5 sm:px-6 sm:py-6">
          {visible.length === 0 ? (
            <EmptyState
              icon={<Rss size={22} />}
              title="The feed is quiet"
              description="Create a post or article to share what you are building."
              action={
                <button
                  type="button"
                  onClick={() => openComposer('post')}
                  className="rounded-xl bg-[var(--ob-primary)] px-4 py-2 text-sm font-extrabold text-white transition-colors hover:bg-[var(--ob-primary-dark)]"
                >
                  Write the first post
                </button>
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
      className="ob-depth-card group cursor-pointer overflow-hidden rounded-[24px] border border-white/15 bg-[var(--ob-surface)] p-5 text-left transition-colors duration-200 hover:border-white/40 sm:p-6"
    >
      <div className="flex items-start justify-between gap-3">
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
                <span className="rounded-md border border-white/15 bg-[var(--ob-canvas)] px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase tracking-wider text-white">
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
        <div className="flex shrink-0 items-center gap-2">
          {item.isPinned && <Pin size={13} className="text-white" />}
          <span className="inline-flex items-center gap-1.5 font-mono text-[9px] font-bold uppercase tracking-[0.16em] text-white">
            <span
              className="h-1.5 w-1.5 rounded-full"
              style={{ backgroundColor: accent }}
              aria-hidden="true"
            />
            {categoryLabel(item.category)}
          </span>
        </div>
      </div>

      <div className="mt-4">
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
                className="inline-flex max-w-[240px] items-center gap-1.5 rounded-lg border border-white/15 bg-[var(--ob-canvas)] px-2.5 py-1 text-[11px] font-bold text-white transition-colors hover:border-white/40"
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

      <div className="mt-4 border-t border-white/10 pt-3">
        <div className="mb-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <SyncStatusDot kind="feed" id={item.id} />
            <span className="font-mono text-[10px] text-white">
              {formatDateLabel(item.publishedAt || item.createdAt)}
            </span>
          </div>
          {isArticle && (
            <button
              type="button"
              onClick={(event) => {
                event.stopPropagation()
                onArticle(articleHref)
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/20 bg-[var(--ob-canvas)] px-3 py-1.5 text-xs font-bold text-white transition-colors hover:border-white/45"
            >
              <BookOpen size={13} />
              Read article
            </button>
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
