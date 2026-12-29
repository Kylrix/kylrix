import { useCallback, useEffect, useRef, useState } from 'react'
import {
  BookOpen,
  Clock,
  ExternalLink,
  Link2,
  MessageCircle,
  MessageSquareQuote,
  Pencil,
  Pin,
  Repeat2,
  Rss,
  Send,
  Trash2,
} from 'lucide-react'
import type { SidebarLayerApi } from '../sidebar/NativeSidebar'
import { SidebarFrame, SidebarLabel } from '../sidebar/SidebarChrome'
import { ObjectHistoryControls } from '../sidebar/ObjectHistoryControls'
import { ObjectSessionActions } from '../sidebar/ObjectSessionActions'
import { ObjectOverflowButton } from '../context-menu/ObjectOverflowButton'
import { ObjectMetadataCard } from '../common/ObjectMetadataCard'
import { MarkdownContent } from '../markdown/MarkdownContent'
import { MarkdownEditor } from '../markdown/MarkdownEditor'
import { IdentityAvatar } from '../common/IdentityAvatar'
import { SyncStatusDot } from '../common/SyncStatusDot'
import { useShellSession } from '../shell/ShellSessionProvider'
import { useLoginDrawer } from '../auth/LoginDrawerProvider'
import { FeedInteractionBar } from './FeedInteractions'
import type { FeedComment, FeedItem, FeedRepostInfo } from '../../lib/feed'
import { feedRepostInfoFor } from '../../lib/feed'
import {
  addFeedComment,
  deleteFeedComment,
  getFeedItem,
  listFeedComments,
} from '../../server/feed'
import { formatRelativeTime } from '../../lib/format'
import {
  buildPendingFeedItemDelete,
  buildPendingFeedItemUpdate,
  deleteLocalFeedItem,
  getLocalFeedItem,
  saveLocalFeedItem,
} from '../../lib/offline/feed-store'
import { cancelPending, enqueuePending } from '../../lib/local-first/queue'
import { nudgeSync } from '../../lib/local-first/sync'
import { useLiveObjectRow } from '../../lib/local-first/hooks'
import { readCacheSync } from '../../lib/offline/store'

type FeedView = FeedItem & { localOnly?: boolean; pendingAction?: 'create' | 'update' }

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
  if (!category) return 'Update'
  return category.charAt(0).toUpperCase() + category.slice(1)
}

function EmbeddedOriginal({
  repostInfo,
  accent,
}: {
  repostInfo: FeedRepostInfo
  accent: string
}) {
  const href =
    repostInfo.href?.startsWith('/article/')
      ? repostInfo.href
      : `/feed/${repostInfo.repostOf}`
  const author = repostInfo.author || 'Kylrix user'
  return (
    <a
      href={href}
      className="group flex flex-col gap-2.5 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-3.5 transition-colors hover:border-[var(--ob-border-strong)]"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <IdentityAvatar
            src={null}
            userId={repostInfo.repostOf}
            displayName={author}
            username={repostInfo.handle}
            size={26}
            borderRadius={8}
          />
          <div className="min-w-0">
            <p className="m-0 truncate text-xs font-bold text-white">{author}</p>
            <p className="m-0 truncate font-mono text-[9px] text-white">
              {repostInfo.handle ? `@${repostInfo.handle}` : repostInfo.category || 'Original post'}
            </p>
          </div>
        </div>
        <span
          className="shrink-0 rounded-md border px-1.5 py-0.5 font-mono text-[9px] font-black uppercase tracking-wider"
          style={{
            color: accent,
            borderColor: `color-mix(in srgb, ${accent} 45%, transparent)`,
            backgroundColor: `color-mix(in srgb, ${accent} 12%, transparent)`,
          }}
        >
          {categoryLabel(repostInfo.category || 'update')}
        </span>
      </div>
      {repostInfo.title ? (
        <p className="m-0 line-clamp-2 break-words text-sm font-extrabold leading-snug text-white">
          {repostInfo.title}
        </p>
      ) : null}
      {repostInfo.summary ? (
        <p className="m-0 line-clamp-3 break-words text-xs leading-5 text-white">
          {repostInfo.summary}
        </p>
      ) : null}
      <span className="inline-flex items-center gap-1 font-mono text-[9px] font-bold uppercase tracking-wider text-white">
        View original post
        <ExternalLink size={10} />
      </span>
    </a>
  )
}

export function FeedDetailSidebar({
  api,
  id,
  initialFocusComments = false,
}: {
  api: SidebarLayerApi
  id: string
  initialFocusComments?: boolean
}) {
  const initialCached = readCacheSync<FeedItem>('feed')?.items.find((row) => row.id === id) ?? null
  const [item, setItem] = useState<FeedView | null>(initialCached)
  const [editing, setEditing] = useState(false)
  const [editTitle, setEditTitle] = useState(initialCached?.title ?? '')
  const [editBody, setEditBody] = useState(initialCached?.body ?? '')
  const [busy, setBusy] = useState(false)
  const shell = useShellSession()
  const signedIn = Boolean(shell.user)
  const isOwner = Boolean(shell.user?.id && item?.userId && shell.user.id === item.userId)
  const repostInfo = item ? feedRepostInfoFor(item) : null
  const isArticleItem = Boolean(
    item &&
      !repostInfo &&
      (item.category === 'article' || item.href?.startsWith('/article/')),
  )
  const { open: openLogin } = useLoginDrawer()
  const [editSaved, setEditSaved] = useState(true)
  const [comments, setComments] = useState<FeedComment[]>([])
  const [commentsLoading, setCommentsLoading] = useState(true)
  const [commentsError, setCommentsError] = useState<string | null>(null)
  const [commentText, setCommentText] = useState('')
  const [commentBusy, setCommentBusy] = useState(false)
  const [deletingCommentId, setDeletingCommentId] = useState<string | null>(null)
  const itemRef = useRef<FeedView | null>(item)
  itemRef.current = item
  const editingRef = useRef(editing)
  editingRef.current = editing
  const editValuesRef = useRef({ title: editTitle, body: editBody })
  editValuesRef.current = { title: editTitle, body: editBody }
  const editTimerRef = useRef<number | null>(null)
  const editDirtyRef = useRef(false)
  const editInitialSnapshotRef = useRef('')
  const commentsRef = useRef<HTMLDivElement | null>(null)
  const commentInputRef = useRef<HTMLTextAreaElement | null>(null)

  const live = useLiveObjectRow<FeedView>('feed', id)

  const focusComments = () => {
    commentsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    if (signedIn) {
      window.setTimeout(() => commentInputRef.current?.focus({ preventScroll: true }), 250)
    }
  }

  useEffect(() => {
    if (!initialFocusComments) return
    const timer = window.setTimeout(() => {
      commentsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
      if (signedIn) commentInputRef.current?.focus({ preventScroll: true })
    }, 200)
    return () => window.clearTimeout(timer)
  }, [initialFocusComments, signedIn, id])

  const refreshDetail = useCallback(async () => {
    const [nextItem, nextComments] = await Promise.all([
      getFeedItem({ data: { id } }).catch(() => undefined),
      listFeedComments({ data: { feedItemId: id } }).catch(() => undefined),
    ])
    if (nextItem !== undefined) {
      if (nextItem) {
        itemRef.current = nextItem
        setItem(nextItem)
        if (!editingRef.current) {
          setEditTitle(nextItem.title)
          setEditBody(nextItem.body)
        }
      } else if (!itemRef.current?.localOnly) {
        setItem(null)
      }
    }
    if (nextComments) {
      setComments(nextComments)
      setCommentsError(null)
    }
  }, [id])

  useEffect(() => {
    let cancelled = false
    setCommentsLoading(true)
    setCommentsError(null)
    void getFeedItem({ data: { id } })
      .then((nextItem) => {
        if (cancelled || !nextItem) return
        itemRef.current = nextItem
        setItem(nextItem)
        if (!editingRef.current) {
          setEditTitle(nextItem.title)
          setEditBody(nextItem.body)
        }
      })
      .catch(() => undefined)
    void listFeedComments({ data: { feedItemId: id } })
      .then((rows) => {
        if (!cancelled) setComments(rows)
      })
      .catch(() => {
        if (!cancelled) setCommentsError('Could not load comments')
      })
      .finally(() => {
        if (!cancelled) setCommentsLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [id])

  useEffect(() => {
    let cancelled = false
    const onRemote = (event: Event) => {
      if (cancelled) return
      const detail = (
        event as CustomEvent<{
          kind?: string
          id?: string | null
          payload?: Record<string, unknown> | null
        } | null>
      ).detail
      if (!detail || detail.kind !== 'feed') return
      const payloadFeedId =
        typeof detail.payload?.feedItemId === 'string' ? detail.payload.feedItemId : null
      if (detail.id !== id && payloadFeedId !== id) return
      void refreshDetail()
    }
    window.addEventListener('kylrix-remote-change', onRemote)
    return () => {
      cancelled = true
      window.removeEventListener('kylrix-remote-change', onRemote)
    }
  }, [id, refreshDetail])

  const submitComment = async () => {
    const body = commentText.trim()
    if (!body || commentBusy) return
    if (!signedIn) {
      openLogin()
      return
    }
    setCommentBusy(true)
    setCommentsError(null)
    try {
      const created = await addFeedComment({ data: { feedItemId: id, body } })
      setComments((current) =>
        current.some((comment) => comment.id === created.id) ? current : [...current, created],
      )
      setCommentText('')
      void refreshDetail()
    } catch {
      setCommentsError('Could not post comment')
    } finally {
      setCommentBusy(false)
    }
  }

  const removeComment = async (commentId: string) => {
    if (deletingCommentId) return
    setDeletingCommentId(commentId)
    setCommentsError(null)
    try {
      await deleteFeedComment({ data: { id: commentId } })
      setComments((current) => current.filter((comment) => comment.id !== commentId))
      void refreshDetail()
    } catch {
      setCommentsError('Could not delete comment')
    } finally {
      setDeletingCommentId(null)
    }
  }

  useEffect(() => {
    let cancelled = false
    const isCancelled = () => cancelled
    void (async () => {
      const local = await getLocalFeedItem(id).catch(() => null)
      if (isCancelled()) return
      if (local) {
        if (local.pendingDelete) {
          setItem(null)
          return
        }
        setItem(local)
        setEditTitle(local.title)
        setEditBody(local.body)
      } else if (!initialCached) {
        setItem(null)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [id])

  useEffect(() => {
    if (!live) return
    if (live.pendingAction === 'create') return
    const current = itemRef.current
    if (current && current.updatedAt === live.updatedAt) return
    itemRef.current = live
    setItem(live)
    if (!editingRef.current) {
      setEditTitle(live.title)
      setEditBody(live.body)
    }
  }, [live])

  const persist = async (
    patch: Partial<Pick<FeedItem, 'title' | 'body' | 'isPinned'>>,
    typing?: boolean,
  ) => {
    const base = itemRef.current
    if (!base) return
    const local = buildPendingFeedItemUpdate(base, patch)
    itemRef.current = local
    setItem(local)
    await saveLocalFeedItem(local)
    if (typing === undefined) {
      await enqueuePending('feed', local.id, 'upsert')
      nudgeSync()
    } else {
      await enqueuePending('feed', local.id, 'upsert', { typing })
      nudgeSync({ typing })
    }
  }

  const restoreItem = (row: Record<string, unknown>) => {
    if (editTimerRef.current) {
      window.clearTimeout(editTimerRef.current)
      editTimerRef.current = null
    }
    editDirtyRef.current = false
    const next = row as unknown as FeedView
    itemRef.current = next
    setItem(next)
    if (editingRef.current) {
      setEditTitle(next.title)
      setEditBody(next.body)
      editInitialSnapshotRef.current = JSON.stringify({ title: next.title, body: next.body })
      setEditSaved(true)
    }
  }

  const startEdit = () => {
    if (!item) return
    editInitialSnapshotRef.current = JSON.stringify({ title: item.title, body: item.body })
    editDirtyRef.current = false
    setEditSaved(true)
    setEditTitle(item.title)
    setEditBody(item.body)
    setEditing(true)
  }

  const persistEdit = async (typing = true) => {
    const base = itemRef.current
    if (!base) return
    const values = editValuesRef.current
    const title = isArticleItem
      ? values.title.trim() || 'Untitled article'
      : values.body.replace(/\s+/g, ' ').trim().slice(0, 120) || 'Untitled update'
    await persist({ title, body: values.body }, typing)
    editDirtyRef.current = false
    setEditSaved(true)
  }
  const persistEditRef = useRef(persistEdit)
  persistEditRef.current = persistEdit

  useEffect(() => {
    if (!editing) return
    const snapshot = JSON.stringify({ title: editTitle, body: editBody })
    if (snapshot === editInitialSnapshotRef.current) return
    editDirtyRef.current = true
    setEditSaved(false)
    if (editTimerRef.current) window.clearTimeout(editTimerRef.current)
    editTimerRef.current = window.setTimeout(() => {
      editTimerRef.current = null
      void persistEditRef.current()
    }, 200)
    return () => {
      if (editTimerRef.current) {
        window.clearTimeout(editTimerRef.current)
        editTimerRef.current = null
      }
    }
  }, [editing, editTitle, editBody])

  useEffect(() => {
    return () => {
      if (editTimerRef.current) {
        window.clearTimeout(editTimerRef.current)
        editTimerRef.current = null
      }
      if (editDirtyRef.current && itemRef.current) {
        void persistEditRef.current(false)
      }
    }
  }, [])

  const remove = async () => {
    const current = itemRef.current
    if (!current || busy) return
    setBusy(true)
    try {
      if (current.localOnly && current.pendingAction === 'create') {
        await deleteLocalFeedItem(id).catch(() => {})
        await cancelPending('feed', id)
      } else {
        await saveLocalFeedItem(buildPendingFeedItemDelete(current))
        await enqueuePending('feed', id, 'delete')
        nudgeSync()
      }
      api.close()
    } finally {
      setBusy(false)
    }
  }

  const articleHref = isArticleItem ? item?.href || `/article/${item?.sourceId}` : null
  const accent = item?.coverColor || (item ? CATEGORY_ACCENTS[item.category] || '#6366F1' : '#6366F1')

  return (
    <SidebarFrame
      dataSearchHit={`feed:${id}`}
      icon={<Rss size={15} />}
      accent={accent}
      title={editing ? 'Edit post' : repostInfo?.kind === 'quote' ? 'Quote' : repostInfo ? 'Repost' : item?.category === 'article' ? 'Article' : 'Post'}
      titleAccessory={item ? <SyncStatusDot kind="feed" id={item.id} /> : undefined}
      subtitle={
        item
          ? `${item.isPublished ? 'Public' : 'Private'} · ${formatRelativeTime(item.updatedAt)}`
          : 'Loading...'
      }
      onClose={() => api.close()}
      headerActions={
        item ? (
          <>
            <ObjectHistoryControls
              kind="feed"
              id={item.id}
              current={item}
              disabled={busy}
              onRestored={restoreItem}
            />
            <ObjectSessionActions
              kind="feed"
              id={item.id}
              title={item.title || 'Untitled post'}
              workspaceId={(item as { workspaceId?: string | null }).workspaceId ?? null}
            />
            {articleHref && !editing && (
              <button
                type="button"
                onClick={() => {
                  window.location.assign(articleHref)
                }}
                title="Read article"
                className="flex h-8 items-center gap-1.5 rounded-xl border border-amber-400/40 bg-amber-400/10 px-2.5 text-[11px] font-bold text-white"
              >
                <BookOpen size={14} />
                Read
              </button>
            )}
            {isOwner && !editing && (
              <>
                {!repostInfo && (
                  <button
                    type="button"
                    onClick={startEdit}
                    title="Edit post"
                    className="flex h-8 items-center gap-1.5 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-2.5 text-[11px] font-bold text-white transition-colors hover:border-[var(--ob-border-strong)]"
                  >
                    <Pencil size={13} />
                    Edit
                  </button>
                )}
                {!repostInfo && (
                  <button
                    type="button"
                    onClick={() => void persist({ isPinned: !item.isPinned })}
                    disabled={busy}
                    title={item.isPinned ? 'Unpin post' : 'Pin post'}
                    className={`flex h-8 w-8 items-center justify-center rounded-xl border transition-all disabled:opacity-40 ${
                      item.isPinned
                        ? 'border-[#6366F1]/40 bg-[#6366F1]/15 text-white'
                        : 'border-[var(--ob-border)] bg-[var(--ob-surface)] text-white hover:border-[var(--ob-border-strong)]'
                    }`}
                  >
                    <Pin size={14} />
                  </button>
                )}
                <ObjectOverflowButton
                  kind="feed"
                  id={item.id}
                  title={item.title || 'Untitled post'}
                  workspaceId={null}
                  row={item}
                  onDelete={() => void remove()}
                  disabled={busy}
                />
              </>
            )}
          </>
        ) : undefined
      }
      footer={
        editing ? (
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-white">
              {editSaved ? 'Saved automatically' : 'Saving…'}
            </span>
            <span className="font-mono text-[10px] text-white">Draft syncs locally first</span>
          </div>
        ) : undefined
      }
    >
      {!item ? (
        <div className="flex flex-col items-center gap-2 rounded-3xl border border-dashed border-[var(--ob-border-strong)] bg-[var(--ob-canvas)] px-4 py-12 text-center">
          <Rss size={22} className="text-white" />
          <p className="m-0 text-sm font-bold text-white">This feed post could not be found.</p>
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          <div className="flex items-center gap-3 rounded-3xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] p-4">
            <IdentityAvatar
              src={item.actorAvatarUrl}
              userId={item.actorId || item.userId}
              displayName={item.actorName || 'Kylrix user'}
              username={item.actorHandle}
              size={44}
              borderRadius={14}
            />
            <div className="min-w-0 flex-1">
              <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                <p className="m-0 truncate text-sm font-extrabold text-white">
                  {item.actorName || 'Kylrix user'}
                </p>
                {item.actorKind && item.actorKind !== 'user' ? (
                  <span className="rounded-md border border-[var(--ob-border)] bg-[var(--ob-surface)] px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase tracking-wider text-white">
                    {item.actorKind}
                  </span>
                ) : null}
              </div>
              <p className="m-0 mt-1 truncate font-mono text-[10px] text-white">
                {item.actorHandle ? `@${item.actorHandle} · ` : ''}
                {item.publishedAt
                  ? formatRelativeTime(item.publishedAt)
                  : formatRelativeTime(item.createdAt)}
              </p>
            </div>
            <div className="flex shrink-0 flex-col items-end gap-1.5">
              <span
                className="inline-flex items-center rounded-lg border px-2 py-0.5 font-mono text-[9px] font-black uppercase tracking-wider"
                style={{
                  color: accent,
                  backgroundColor: `color-mix(in srgb, ${accent} 14%, transparent)`,
                  borderColor: `color-mix(in srgb, ${accent} 50%, transparent)`,
                }}
              >
                {categoryLabel(item.category)}
              </span>
              {item.isPinned ? (
                <span className="inline-flex items-center gap-1 font-mono text-[9px] font-bold uppercase tracking-wider text-white">
                  <Pin size={10} />
                  Pinned
                </span>
              ) : null}
            </div>
          </div>

          {editing ? (
            <div className="flex flex-col gap-4">
              {isArticleItem && (
                <div className="rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] p-3.5">
                  <SidebarLabel>Title</SidebarLabel>
                  <input
                    value={editTitle}
                    onChange={(event) => setEditTitle(event.target.value)}
                    maxLength={206}
                    className="mt-2 w-full rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-3 py-2.5 text-[16px] font-black text-white outline-none focus:border-[var(--ob-border-strong)] [font-family:var(--font-display)]"
                  />
                </div>
              )}
              <div className="flex flex-col gap-2">
                <SidebarLabel>{isArticleItem ? 'Article content' : 'Post'}</SidebarLabel>
                <div className="rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-4 py-2 transition-colors focus-within:border-[#6366F1]/50">
                  <MarkdownEditor
                    value={editBody}
                    onChange={setEditBody}
                    minHeight={260}
                    placeholder="Write something…"
                  />
                </div>
              </div>
            </div>
          ) : (
            <article className="overflow-hidden rounded-3xl border border-[var(--ob-border)] bg-[var(--ob-canvas)]">
              <div className="flex flex-col gap-4 p-4 sm:p-5">
                {repostInfo?.kind === 'quote' ? (
                  <>
                    <div className="flex items-center gap-2">
                      <span className="flex h-7 w-7 items-center justify-center rounded-lg border border-[#6366F1]/40 bg-[#6366F1]/15 text-white">
                        <MessageSquareQuote size={14} />
                      </span>
                      <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-white">
                        Quoted post
                      </span>
                    </div>
                    {item.body.trim() ? (
                      <MarkdownContent
                        content={item.body}
                        className="text-[15px] leading-7 text-white"
                      />
                    ) : (
                      <p className="m-0 text-sm leading-6 text-white">{item.title}</p>
                    )}
                    <EmbeddedOriginal repostInfo={repostInfo} accent={accent} />
                  </>
                ) : repostInfo ? (
                  <>
                    <div className="flex items-center gap-2">
                      <span className="flex h-7 w-7 items-center justify-center rounded-lg border border-emerald-400/40 bg-emerald-500/10 text-white">
                        <Repeat2 size={14} />
                      </span>
                      <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-white">
                        Reposted from{' '}
                        {repostInfo.author || repostInfo.handle || 'Kylrix'}
                      </span>
                    </div>
                    <EmbeddedOriginal repostInfo={repostInfo} accent={accent} />
                  </>
                ) : isArticleItem ? (
                  <>
                    <h1 className="m-0 break-words font-display text-2xl font-black leading-tight tracking-tight text-white">
                      {item.title || 'Untitled article'}
                    </h1>
                    {item.body.trim() ? (
                      <MarkdownContent
                        content={item.body}
                        className="text-[15px] leading-7 text-white"
                      />
                    ) : (
                      <p className="m-0 text-sm leading-6 text-white">
                        No content for this article yet.
                      </p>
                    )}
                  </>
                ) : item.body.trim() ? (
                  <MarkdownContent
                    content={item.body}
                    className="text-[15px] leading-7 text-white"
                  />
                ) : (
                  <p className="m-0 text-[15px] leading-7 font-bold text-white">
                    {item.title || 'No content for this post.'}
                  </p>
                )}
              </div>
              <div className="border-t border-[var(--ob-border)] bg-[var(--ob-panel)] p-3 sm:p-4">
                <FeedInteractionBar
                  item={item}
                  signedIn={signedIn}
                  onRequireAuth={openLogin}
                  onComment={focusComments}
                  onChanged={() => {
                    void refreshDetail()
                    window.dispatchEvent(new Event('kylrix:feed-interacted'))
                  }}
                  large
                />
                <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 px-1 font-mono text-[10px] font-bold uppercase tracking-wider text-white">
                  <span className="inline-flex items-center gap-1.5">
                    <Clock size={11} />
                    {item.publishedAt
                      ? formatRelativeTime(item.publishedAt)
                      : formatRelativeTime(item.createdAt)}
                  </span>
                  <span>{item.likeCount ?? 0} likes</span>
                  <span>{item.commentCount ?? 0} comments</span>
                  <span>{item.repostCount ?? 0} reposts</span>
                </div>
              </div>
            </article>
          )}

          {item.objects.length > 0 && (
            <div className="flex flex-col gap-2.5">
              <div className="flex items-center gap-2 px-1">
                <Link2 size={13} className="text-white" />
                <SidebarLabel>Attached objects</SidebarLabel>
                <span className="rounded-md border border-[var(--ob-border)] bg-[var(--ob-surface)] px-1.5 py-0.5 font-mono text-[9px] font-bold text-white">
                  {item.objects.length}
                </span>
              </div>
              <div className="flex flex-col gap-2">
                {item.objects.map((object) => (
                  <a
                    key={object.id}
                    href={object.href || '#'}
                    className="group flex items-center justify-between gap-3 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3.5 py-3 transition-colors hover:border-[var(--ob-border-strong)]"
                  >
                    <span className="flex min-w-0 items-center gap-2.5">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] text-white">
                        <Link2 size={13} />
                      </span>
                      <span className="min-w-0">
                        <span className="block truncate text-xs font-extrabold text-white">
                          {object.title}
                        </span>
                        <span className="mt-0.5 block truncate font-mono text-[9px] font-bold uppercase tracking-wider text-white">
                          {object.entityKind.replace('_', ' ')}
                          {object.summary ? ` · ${object.summary}` : ''}
                        </span>
                      </span>
                    </span>
                    <ExternalLink
                      size={13}
                      className="shrink-0 text-white transition-transform group-hover:translate-x-0.5"
                    />
                  </a>
                ))}
              </div>
            </div>
          )}

          <section
            id="feed-comments"
            ref={commentsRef}
            className="flex flex-col gap-4 rounded-3xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] p-4 sm:p-5"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span
                  className="flex h-9 w-9 items-center justify-center rounded-xl border"
                  style={{
                    color: accent,
                    backgroundColor: `color-mix(in srgb, ${accent} 12%, transparent)`,
                    borderColor: `color-mix(in srgb, ${accent} 40%, transparent)`,
                  }}
                >
                  <MessageCircle size={16} />
                </span>
                <div>
                  <h3 className="m-0 text-sm font-black tracking-tight text-white [font-family:var(--font-display)]">
                    Comments
                  </h3>
                  <p className="m-0 mt-0.5 font-mono text-[9px] font-bold uppercase tracking-wider text-white">
                    {comments.length} {comments.length === 1 ? 'comment' : 'comments'}
                  </p>
                </div>
              </div>
            </div>

            {signedIn ? (
              <div className="rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-3 transition-colors focus-within:border-[var(--ob-border-strong)]">
                <div className="flex items-start gap-3">
                  <IdentityAvatar
                    src={shell.user?.image ?? null}
                    userId={shell.user?.id ?? 'viewer'}
                    displayName={shell.user?.name || 'You'}
                    username={shell.user?.username ?? null}
                    size={32}
                    borderRadius={10}
                  />
                  <textarea
                    ref={commentInputRef}
                    value={commentText}
                    onChange={(event) => setCommentText(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
                        event.preventDefault()
                        void submitComment()
                      }
                    }}
                    rows={3}
                    maxLength={4000}
                    placeholder="Add to the conversation…"
                    className="min-h-[72px] min-w-0 flex-1 resize-none bg-transparent text-sm leading-6 text-white outline-none placeholder:text-white"
                  />
                </div>
                <div className="mt-2 flex items-center justify-between gap-2 border-t border-[var(--ob-border)] pt-2.5">
                  <span className="font-mono text-[9px] font-bold uppercase tracking-wider text-white">
                    {commentText.length}/4000 · Ctrl+Enter
                  </span>
                  <button
                    type="button"
                    onClick={() => void submitComment()}
                    disabled={!commentText.trim() || commentBusy}
                    className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-[var(--ob-primary)] bg-[var(--ob-primary)] px-3.5 text-xs font-extrabold text-white transition-colors hover:bg-[var(--ob-primary-dark)] disabled:opacity-40"
                  >
                    <Send size={12} />
                    {commentBusy ? 'Posting…' : 'Comment'}
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => openLogin()}
                className="flex w-full items-center justify-between gap-3 rounded-2xl border border-dashed border-[var(--ob-border-strong)] bg-[var(--ob-surface)] px-4 py-3 text-left transition-colors hover:border-[var(--ob-border-strong)]"
              >
                <span className="flex items-center gap-2.5">
                  <MessageCircle size={15} className="text-white" />
                  <span className="text-xs font-bold text-white">Sign in to join the conversation</span>
                </span>
                <ExternalLink size={13} className="text-white" />
              </button>
            )}

            {commentsError ? (
              <p
                role="alert"
                className="m-0 rounded-xl border border-red-400/30 bg-red-500/10 px-3 py-2 text-xs font-bold text-white"
              >
                {commentsError}
              </p>
            ) : null}

            {commentsLoading ? (
              <div className="flex flex-col gap-2">
                {[0, 1].map((key) => (
                  <div
                    key={key}
                    className="flex animate-pulse items-center gap-3 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-3.5"
                  >
                    <div className="h-8 w-8 shrink-0 rounded-xl bg-white/10" />
                    <div className="flex flex-1 flex-col gap-2">
                      <div className="h-2.5 w-24 rounded-full bg-white/10" />
                      <div className="h-2.5 w-3/4 rounded-full bg-white/10" />
                    </div>
                  </div>
                ))}
              </div>
            ) : comments.length === 0 ? (
              <div className="flex flex-col items-center gap-2 rounded-2xl border border-dashed border-[var(--ob-border-strong)] bg-[var(--ob-surface)] px-4 py-8 text-center">
                <span className="flex h-10 w-10 items-center justify-center rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] text-white">
                  <MessageCircle size={17} />
                </span>
                <p className="m-0 text-sm font-extrabold text-white">No comments yet</p>
                <p className="m-0 text-xs leading-5 text-white">
                  Be the first to share a thought on this post.
                </p>
              </div>
            ) : (
              <div className="flex flex-col gap-2.5">
                {comments.map((comment) => {
                  const canDelete =
                    signedIn &&
                    (shell.user?.id === comment.userId || shell.user?.id === item.userId)
                  return (
                    <div
                      key={comment.id}
                      className="rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-3.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2.5">
                          <IdentityAvatar
                            src={comment.authorAvatarUrl}
                            userId={comment.userId}
                            displayName={comment.authorName || 'Kylrix user'}
                            username={comment.authorHandle}
                            size={30}
                            borderRadius={9}
                          />
                          <div className="min-w-0">
                            <p className="m-0 truncate text-xs font-extrabold text-white">
                              {comment.authorName || 'Kylrix user'}
                            </p>
                            <p className="m-0 mt-0.5 truncate font-mono text-[9px] font-bold uppercase tracking-wider text-white">
                              {comment.authorHandle ? `@${comment.authorHandle} · ` : ''}
                              {formatRelativeTime(comment.createdAt)}
                            </p>
                          </div>
                        </div>
                        {canDelete && (
                          <button
                            type="button"
                            onClick={() => void removeComment(comment.id)}
                            disabled={deletingCommentId === comment.id}
                            title="Delete comment"
                            aria-label="Delete comment"
                            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-red-400/30 bg-red-500/10 text-white transition-colors hover:border-red-400/60 disabled:opacity-40"
                          >
                            <Trash2 size={12} />
                          </button>
                        )}
                      </div>
                      <p className="mt-2.5 mb-0 whitespace-pre-wrap break-words text-sm leading-6 text-white">
                        {comment.body}
                      </p>
                    </div>
                  )
                })}
              </div>
            )}
          </section>

          <ObjectMetadataCard
            id={item.id}
            workspaceId={null}
            createdAt={item.createdAt}
            updatedAt={item.updatedAt}
          />
        </div>
      )}
    </SidebarFrame>
  )
}
