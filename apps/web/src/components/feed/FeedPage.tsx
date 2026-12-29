import { useEffect, useMemo, useState } from 'react'
import { useRouter } from '@tanstack/react-router'
import {
  BookOpen,
  FileText,
  MessageSquareQuote,
  Pin,
  Plus,
  Quote,
  Repeat2,
  Rss,
} from 'lucide-react'
import { EmptyState } from '../shell/PageHeader'
import { ObjectCrudSidebar } from '../sidebar/ObjectCrudSidebar'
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
import { feedRepostInfoFor } from '../../lib/feed'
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
    return [...allItems].sort((a, b) => {
      if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1
      return String(b.publishedAt ?? b.createdAt).localeCompare(
        String(a.publishedAt ?? a.createdAt),
      )
    })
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
    <div className="flex w-full flex-col gap-5">
      <div className="flex w-full flex-wrap items-center justify-between gap-3">
        <InboxSectionTabs active="feed" />
        <button
          type="button"
          onClick={() => openComposer('post')}
          className="inline-flex items-center gap-2 rounded-xl border border-[#6366F1] bg-[#6366F1] px-4 py-2.5 text-xs font-extrabold text-white shadow-[0_4px_12px_rgba(99,102,241,0.25)] transition-all hover:bg-[#5254E8] active:scale-95"
        >
          <Plus size={15} strokeWidth={2.5} />
          <span>Create</span>
        </button>
      </div>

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
        <div className={`flex flex-wrap gap-4 ${visible.length === 1 ? 'justify-center' : 'justify-start'}`}>
          {visible.map((item) => {
            const repostInfo = feedRepostInfoFor(item)
            return (
              <div key={item.id} className="w-full md:w-[calc((100%-1rem)/2)]">
                <FeedCard
                  item={item}
                  signedIn={signedIn}
                  onRequireAuth={openLogin}
                  onOpen={() => {
                    if (repostInfo?.kind === 'repost') {
                      if (repostInfo.href?.startsWith('/article/')) {
                        window.location.assign(repostInfo.href)
                      } else {
                        openDetail('feed', repostInfo.repostOf)
                      }
                      return
                    }
                    openDetail('feed', item.id)
                  }}
                  onComment={() =>
                    openDetail(
                      'feed',
                      repostInfo?.kind === 'repost' ? repostInfo.repostOf : item.id,
                      { focusComments: true },
                    )
                  }
                  onChanged={() => refreshFeed(true)}
                  onArticle={(href) => window.location.assign(href)}
                />
              </div>
            )
          })}
        </div>
      )}

      <ObjectCrudSidebar
        key={`post-${newPostNonce}`}
        mode="create"
        kind="feed"
        feedMode="post"
        open={composer === 'post'}
        workspaceId={workspaceId}
        onClose={() => setComposer(null)}
        onLocalCreated={() => refreshFeed(true)}
        onSwitchMode={(mode) => setComposer(mode)}
      />
      <ObjectCrudSidebar
        mode="create"
        kind="feed"
        feedMode="article"
        open={composer === 'article'}
        workspaceId={workspaceId}
        onClose={() => setComposer(null)}
        onLocalCreated={() => refreshFeed(true)}
        onSwitchMode={(mode) => setComposer(mode)}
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
  const repostInfo = feedRepostInfoFor(item)
  const isArticle = Boolean(
    !repostInfo && (item.category === 'article' || item.href?.startsWith('/article/')),
  )
  const articleHref = item.href || `/article/${item.sourceId || item.id}`
  const bodyText = item.body.replace(/[#>*_`~\-[\]()!]/g, ' ').replace(/\s+/g, ' ').trim()
  const excerpt = item.summary || bodyText
  const postText = bodyText || item.title || 'Untitled update'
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
      className="ob-depth-card group relative flex h-full w-full cursor-pointer select-none flex-col overflow-hidden rounded-[26px] border border-[var(--ob-border)] bg-[var(--ob-surface)] p-5 text-left transition-all duration-200 hover:-translate-y-[2px] hover:border-[var(--ob-border-strong)]"
    >
      <div className="flex items-start justify-between gap-2.5">
        <div className="flex min-w-0 items-center gap-2.5">
          <IdentityAvatar
            src={item.actorAvatarUrl}
            userId={item.actorId || item.userId}
            displayName={item.actorName || 'Kylrix user'}
            username={item.actorHandle}
            size={34}
            borderRadius={11}
          />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="truncate text-[0.8125rem] font-bold text-white">
                {item.actorName || 'Kylrix user'}
              </span>
              {item.actorKind && item.actorKind !== 'user' && (
                <span className="rounded-md border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase tracking-wider text-white">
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
          {item.isPinned && <Pin size={13} className="shrink-0 text-white" />}
          <span
            className="ob-depth-chip inline-flex shrink-0 items-center rounded-lg border px-2 py-0.5 font-mono text-[9px] font-black uppercase tracking-wider"
            style={{
              color: accent,
              backgroundColor: `color-mix(in srgb, ${accent} 14.5%, transparent)`,
              borderColor: `color-mix(in srgb, ${accent} 53.3%, transparent)`,
            }}
          >
            {categoryLabel(item.category)}
          </span>
        </div>
      </div>

      <div className="mt-3 flex-1">
        {repostInfo && (
          <div className="mb-3 flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase tracking-wider text-white">
            {repostInfo.kind === 'quote' ? (
              <MessageSquareQuote size={12} />
            ) : (
              <Repeat2 size={12} />
            )}
            {repostInfo.kind === 'quote'
              ? repostInfo.author || repostInfo.handle
                ? `Quoted ${repostInfo.author || ''}${repostInfo.handle ? ` @${repostInfo.handle}` : ''}`.trim()
                : 'Quoted a post'
              : repostInfo.handle
                ? `Reposted from @${repostInfo.handle}`
                : repostInfo.author
                  ? `Reposted from ${repostInfo.author}`
                  : 'Reposted'}
          </div>
        )}
        {repostInfo ? (
          <>
            {repostInfo.kind === 'quote' && bodyText ? (
              <p className="line-clamp-5 break-words text-[0.875rem] font-medium leading-relaxed text-white sm:text-[0.9375rem]">
                {bodyText}
              </p>
            ) : null}
            <div
              className={`${
                repostInfo.kind === 'quote' && bodyText ? 'mt-3' : ''
              } rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] p-3`}
            >
              <div className="flex items-center gap-1.5 font-mono text-[9px] font-bold uppercase tracking-wider text-white">
                {repostInfo.kind === 'quote' ? <Quote size={10} /> : <Repeat2 size={10} />}
                <span className="truncate">
                  {repostInfo.author || 'Original post'}
                  {repostInfo.handle ? ` · @${repostInfo.handle}` : ''}
                </span>
              </div>
              {repostInfo.title ? (
                <p className="mt-1.5 mb-0 line-clamp-2 break-words text-[0.8125rem] font-extrabold leading-snug text-white">
                  {repostInfo.title}
                </p>
              ) : null}
              {repostInfo.summary ? (
                <p className="mt-1 mb-0 line-clamp-3 break-words text-xs leading-relaxed text-white">
                  {repostInfo.summary}
                </p>
              ) : null}
            </div>
          </>
        ) : isArticle ? (
          <>
            <h2 className="line-clamp-2 break-words font-display text-[0.95rem] font-black leading-[1.25] text-white sm:text-[1rem]">
              {item.title || 'Untitled article'}
            </h2>
            {excerpt && (
              <p className="mt-1.5 line-clamp-3 break-words text-[0.8125rem] font-medium leading-relaxed text-white sm:text-sm">
                {excerpt}
              </p>
            )}
          </>
        ) : (
          <p className="line-clamp-6 break-words text-[0.875rem] font-medium leading-relaxed text-white sm:text-[0.9375rem]">
            {postText}
          </p>
        )}

        {item.objects.length > 0 && (
          <div className="mt-3 flex flex-wrap items-center gap-1.5">
            {item.objects.slice(0, 5).map((object) => (
              <a
                key={object.id}
                href={object.href || '#'}
                onClick={(event) => event.stopPropagation()}
                className="inline-flex max-w-[240px] items-center gap-1.5 rounded-lg border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-2.5 py-1 text-[11px] font-bold text-white transition-colors hover:border-[var(--ob-border-strong)]"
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

      <div className="mt-auto border-t border-[var(--ob-border)] pt-3" onClick={(event) => event.stopPropagation()}>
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
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 py-1.5 text-xs font-bold text-white transition-colors hover:border-[var(--ob-border-strong)]"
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
