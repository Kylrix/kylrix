import { useEffect, useRef, useState } from 'react'
import { BookOpen, ExternalLink, Pin, Rss, Trash2 } from 'lucide-react'
import type { SidebarLayerApi } from '../sidebar/NativeSidebar'
import {
  SidebarCard,
  SidebarDoneButton,
  SidebarFrame,
  SidebarLabel,
} from '../sidebar/SidebarChrome'
import { MarkdownContent } from '../markdown/MarkdownContent'
import { MarkdownEditor } from '../markdown/MarkdownEditor'
import { IdentityAvatar } from '../common/IdentityAvatar'
import { SyncStatusDot } from '../common/SyncStatusDot'
import { useShellSession } from '../shell/ShellSessionProvider'
import { useLoginDrawer } from '../auth/LoginDrawerProvider'
import { FeedInteractionBar } from './FeedInteractions'
import type { FeedComment, FeedItem } from '../../lib/feed'
import { addFeedComment, deleteFeedComment, listFeedComments } from '../../server/feed'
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

export function FeedDetailSidebar({ api, id }: { api: SidebarLayerApi; id: string }) {
  const initialCached = readCacheSync<FeedItem>('feed')?.items.find((row) => row.id === id) ?? null
  const [item, setItem] = useState<FeedView | null>(initialCached)
  const [title, setTitle] = useState(initialCached?.title ?? '')
  const [body, setBody] = useState(initialCached?.body ?? '')
  const [saved, setSaved] = useState(true)
  const [busy, setBusy] = useState(false)
  const shell = useShellSession()
  const signedIn = Boolean(shell.user)
  const { open: openLogin } = useLoginDrawer()
  const [comments, setComments] = useState<FeedComment[]>([])
  const [commentsLoading, setCommentsLoading] = useState(true)
  const [commentsError, setCommentsError] = useState<string | null>(null)
  const [commentText, setCommentText] = useState('')
  const [commentBusy, setCommentBusy] = useState(false)
  const [deletingCommentId, setDeletingCommentId] = useState<string | null>(null)
  const itemRef = useRef<FeedView | null>(item)
  itemRef.current = item
  const timerRef = useRef<number | null>(null)

  const live = useLiveObjectRow<FeedView>('feed', id)

  useEffect(() => {
    let cancelled = false
    setCommentsLoading(true)
    setCommentsError(null)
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
      setComments((current) => [...current, created])
      setCommentText('')
    } catch (caught) {
      setCommentsError(caught instanceof Error ? caught.message : 'Could not post comment')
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
    } catch (caught) {
      setCommentsError(caught instanceof Error ? caught.message : 'Could not delete comment')
    } finally {
      setDeletingCommentId(null)
    }
  }

  const applyItem = (next: FeedView | null) => {
    setItem(next)
    if (!next) return
    setTitle((current) => (current === '' ? next.title : current))
    setBody((current) => (current === '' ? next.body : current))
  }

  useEffect(() => {
    let cancelled = false
    const isCancelled = () => cancelled
    void (async () => {
      const local = await getLocalFeedItem(id).catch(() => null)
      if (isCancelled()) return
      if (local) {
        if (local.pendingDelete) {
          applyItem(null)
          return
        }
        applyItem(local)
        setTitle(local.title)
        setBody(local.body)
        setSaved(true)
      } else if (!initialCached) {
        applyItem(null)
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
    setTitle(live.title)
    setBody(live.body)
  }, [live])

  const persist = async (patch: Partial<Pick<FeedItem, 'title' | 'body' | 'isPinned'>>) => {
    const base = itemRef.current
    if (!base) return
    const local = buildPendingFeedItemUpdate(base, patch)
    itemRef.current = local
    setItem(local)
    await saveLocalFeedItem(local)
    await enqueuePending('feed', local.id, 'upsert')
    nudgeSync()
  }

  const saveEdit = async () => {
    const base = itemRef.current
    if (!base) return
    if (timerRef.current) {
      window.clearTimeout(timerRef.current)
      timerRef.current = null
    }
    setBusy(true)
    try {
      await persist({ title: title.trim() || 'Untitled update', body })
      setSaved(true)
    } finally {
      setBusy(false)
    }
  }

  useEffect(() => {
    if (!item || item.pendingAction === 'create') return
    const base = itemRef.current
    if (!base) return
    if (title === base.title && body === base.body) {
      setSaved(true)
      return
    }
    setSaved(false)
    if (timerRef.current) window.clearTimeout(timerRef.current)
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null
      void persist({ title: title.trim() || 'Untitled update', body }).then(() => setSaved(true))
    }, 500)
    return () => {
      if (timerRef.current) {
        window.clearTimeout(timerRef.current)
        timerRef.current = null
      }
    }
  }, [title, body, item?.id])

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

  const articleHref =
    item && (item.category === 'article' || item.href?.startsWith('/article/'))
      ? item.href || `/article/${item.sourceId}`
      : null

  return (
    <SidebarFrame
      dataSearchHit={`feed:${id}`}
      icon={<Rss size={15} />}
      accent={item?.coverColor || '#6366F1'}
      title="Feed post"
      titleAccessory={item ? <SyncStatusDot kind="feed" id={item.id} /> : undefined}
      subtitle={item ? `Updated ${formatRelativeTime(item.updatedAt)}` : 'Loading...'}
      onClose={() => api.close()}
      headerActions={
        item ? (
          <>
            {articleHref && (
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
          </>
        ) : undefined
      }
      footer={
        item ? (
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-[10px] text-white">{saved ? 'Saved' : 'Unsaved changes'}</span>
            <div className="flex items-center gap-2">
              {!item.localOnly && (
                <button
                  type="button"
                  onClick={() => void remove()}
                  disabled={busy}
                  title="Move post to trash"
                  className="flex h-8 w-8 items-center justify-center rounded-xl border border-red-500/30 bg-red-500/10 text-white disabled:opacity-40"
                >
                  <Trash2 size={14} />
                </button>
              )}
              <SidebarDoneButton onClick={() => void saveEdit()} busy={busy} label="Save" accent="#6366F1" />
            </div>
          </div>
        ) : undefined
      }
    >
      {!item ? (
        <p className="py-12 text-center text-xs text-white">This feed post could not be found.</p>
      ) : (
        <div className="flex flex-col gap-4">
          <div className="flex items-center gap-2.5 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] p-3">
            <IdentityAvatar
              src={item.actorAvatarUrl}
              userId={item.actorId || item.userId}
              displayName={item.actorName || 'Kylrix user'}
              username={item.actorHandle}
              size={36}
              borderRadius={12}
            />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-bold text-white">{item.actorName || 'Kylrix user'}</p>
              <p className="truncate font-mono text-[10px] text-white">
                {item.actorHandle ? `@${item.actorHandle}` : item.actorKind}
                {' · '}
                {item.category}
              </p>
            </div>
          </div>

          <div className="rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] p-3">
            <FeedInteractionBar
              item={item}
              signedIn={signedIn}
              onRequireAuth={openLogin}
              onComment={() => {
                document.getElementById('feed-comments')?.scrollIntoView({ behavior: 'smooth' })
              }}
            />
          </div>

          <SidebarCard>
            <SidebarLabel>Title</SidebarLabel>
            <input
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              maxLength={206}
              className="mt-2 w-full rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-3 py-2.5 text-[16px] font-black text-white outline-none focus:border-[var(--ob-border-strong)] [font-family:var(--font-display)]"
            />
          </SidebarCard>

          <div className="flex flex-col gap-2">
            <SidebarLabel>Body</SidebarLabel>
            <div className="rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-4 py-2 transition-colors focus-within:border-[#6366F1]/50">
              <MarkdownEditor value={body} onChange={setBody} minHeight={260} placeholder="Write something…" />
            </div>
          </div>

          {item.objects.length > 0 && (
            <div className="flex flex-col gap-2">
              <SidebarLabel>Attached objects</SidebarLabel>
              <div className="flex flex-col gap-2">
                {item.objects.map((object) => (
                  <a
                    key={object.id}
                    href={object.href || '#'}
                    className="flex items-center justify-between gap-2 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 py-2.5 transition-colors hover:border-[var(--ob-border-strong)]"
                  >
                    <span className="min-w-0">
                      <span className="block truncate text-xs font-bold text-white">{object.title}</span>
                      <span className="block font-mono text-[9px] uppercase tracking-wider text-white">
                        {object.entityKind.replace('_', ' ')}
                      </span>
                    </span>
                    <ExternalLink size={13} className="shrink-0 text-white" />
                  </a>
                ))}
              </div>
            </div>
          )}

          {body.trim() && (
            <div className="rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] p-4">
              <SidebarLabel>Preview</SidebarLabel>
              <MarkdownContent content={body} className="mt-3 text-sm leading-7 text-white" />
            </div>
          )}

          <div
            id="feed-comments"
            className="flex flex-col gap-3 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] p-4"
          >
            <div className="flex items-center justify-between gap-2">
              <SidebarLabel>Comments</SidebarLabel>
              <span className="font-mono text-[10px] font-bold text-white">{comments.length}</span>
            </div>

            {commentsLoading ? (
              <p className="text-xs text-white">Loading comments…</p>
            ) : comments.length === 0 ? (
              <p className="text-xs text-white">No comments yet. Start the conversation.</p>
            ) : (
              <div className="flex flex-col gap-2">
                {comments.map((comment) => {
                  const canDelete =
                    signedIn &&
                    (shell.user?.id === comment.userId || shell.user?.id === item.userId)
                  return (
                    <div
                      key={comment.id}
                      className="rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-3"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2">
                          <IdentityAvatar
                            src={comment.authorAvatarUrl}
                            userId={comment.userId}
                            displayName={comment.authorName || 'Kylrix user'}
                            username={comment.authorHandle}
                            size={26}
                            borderRadius={8}
                          />
                          <div className="min-w-0">
                            <p className="truncate text-xs font-bold text-white">
                              {comment.authorName || 'Kylrix user'}
                            </p>
                            <p className="truncate font-mono text-[9px] text-white">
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
                            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-red-500/30 bg-red-500/10 text-white disabled:opacity-40"
                          >
                            <Trash2 size={12} />
                          </button>
                        )}
                      </div>
                      <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-6 text-white">
                        {comment.body}
                      </p>
                    </div>
                  )
                })}
              </div>
            )}

            {signedIn ? (
              <div className="flex flex-col gap-2">
                <textarea
                  value={commentText}
                  onChange={(event) => setCommentText(event.target.value)}
                  rows={2}
                  maxLength={4000}
                  placeholder="Write a comment…"
                  className="w-full resize-none rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-3 py-2 text-sm text-white outline-none placeholder:text-white focus:border-[var(--ob-border-strong)]"
                />
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => void submitComment()}
                    disabled={!commentText.trim() || commentBusy}
                    className="rounded-xl border border-[#6366F1] bg-[#6366F1] px-4 py-2 text-xs font-extrabold text-white disabled:opacity-40"
                  >
                    {commentBusy ? 'Posting…' : 'Comment'}
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={openLogin}
                className="rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-4 py-2 text-xs font-bold text-white hover:border-[var(--ob-border-strong)]"
              >
                Sign in to comment
              </button>
            )}

            {commentsError && (
              <p role="alert" className="text-xs font-bold text-white">
                {commentsError}
              </p>
            )}
          </div>
        </div>
      )}
    </SidebarFrame>
  )
}
