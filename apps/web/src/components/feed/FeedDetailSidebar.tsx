import { useEffect, useRef, useState } from 'react'
import { BookOpen, ExternalLink, Pencil, Pin, Rss, Trash2 } from 'lucide-react'
import type { SidebarLayerApi } from '../sidebar/NativeSidebar'
import { SidebarFrame, SidebarLabel } from '../sidebar/SidebarChrome'
import { ObjectHistoryControls } from '../sidebar/ObjectHistoryControls'
import { ObjectSessionActions } from '../sidebar/ObjectSessionActions'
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
  const isArticleItem = Boolean(
    item && (item.category === 'article' || item.href?.startsWith('/article/')),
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
    if (!editing) {
      setEditTitle(live.title)
      setEditBody(live.body)
    }
  }, [live, editing])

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
    if (editing) {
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

  return (
    <SidebarFrame
      dataSearchHit={`feed:${id}`}
      icon={<Rss size={15} />}
      accent={item?.coverColor || '#6366F1'}
      title={editing ? 'Edit post' : 'Post'}
      titleAccessory={item ? <SyncStatusDot kind="feed" id={item.id} /> : undefined}
      subtitle={
        item
          ? `Public · ${formatRelativeTime(item.updatedAt)}`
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
            <ObjectSessionActions kind="feed" id={item.id} title={item.title || 'Untitled post'} workspaceId={(item as { workspaceId?: string | null }).workspaceId ?? null} />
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
                <button
                  type="button"
                  onClick={startEdit}
                  title="Edit post"
                  className="flex h-8 items-center gap-1.5 rounded-xl border border-white/20 bg-[var(--ob-surface)] px-2.5 text-[11px] font-bold text-white transition-colors hover:border-white/50"
                >
                  <Pencil size={13} />
                  Edit
                </button>
                <button
                  type="button"
                  onClick={() => void persist({ isPinned: !item.isPinned })}
                  disabled={busy}
                  title={item.isPinned ? 'Unpin post' : 'Pin post'}
                  className={`flex h-8 w-8 items-center justify-center rounded-xl border transition-all disabled:opacity-40 ${
                    item.isPinned
                      ? 'border-[#6366F1]/40 bg-[#6366F1]/15 text-white'
                      : 'border-white/20 bg-[var(--ob-surface)] text-white hover:border-white/50'
                  }`}
                >
                  <Pin size={14} />
                </button>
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
              </>
            )}
          </>
        ) : undefined
      }
      footer={
        editing ? (
          <span className="font-mono text-[10px] text-white">
            {editSaved ? 'Saved automatically' : 'Saving…'}
          </span>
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
              onComment={focusComments}
              onChanged={() => window.dispatchEvent(new Event('kylrix:feed-interacted'))}
            />
          </div>

          {editing ? (
            <>
              {isArticleItem && (
                <div className="rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] p-3">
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
            </>
          ) : (
            <article className="rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] p-4">
              {isArticleItem ? (
                <>
                  <h1 className="break-words text-xl font-black leading-tight tracking-tight text-white [font-family:var(--font-display)]">
                    {item.title || 'Untitled article'}
                  </h1>
                  {item.body.trim() ? (
                    <MarkdownContent content={item.body} className="mt-4 text-sm leading-7 text-white" />
                  ) : (
                    <p className="mt-3 text-sm leading-6 text-white">No content for this article yet.</p>
                  )}
                </>
              ) : item.body.trim() ? (
                <MarkdownContent content={item.body} className="text-sm leading-7 text-white" />
              ) : (
                <p className="text-sm leading-6 text-white">
                  {item.title || 'No content for this post.'}
                </p>
              )}
            </article>
          )}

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

          <div
            id="feed-comments"
            ref={commentsRef}
            className="flex flex-col gap-3 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] p-4"
          >
            <div className="flex items-center justify-between gap-2">
              <SidebarLabel>Comments</SidebarLabel>
              <span className="font-mono text-[10px] font-bold text-white">{comments.length}</span>
            </div>

            {signedIn ? (
              <div className="flex flex-col gap-2">
                <textarea
                  ref={commentInputRef}
                  value={commentText}
                  onChange={(event) => setCommentText(event.target.value)}
                  rows={2}
                  maxLength={4000}
                  placeholder="Write a comment…"
                  className="w-full resize-none rounded-xl border border-white/20 bg-[var(--ob-surface)] px-3 py-2 text-sm text-white outline-none placeholder:text-white focus:border-white/50"
                />
                <div className="flex items-center justify-between gap-2">
                  {commentsError ? (
                    <span role="alert" className="text-xs font-bold text-white">
                      {commentsError}
                    </span>
                  ) : (
                    <span />
                  )}
                  <button
                    type="button"
                    onClick={() => void submitComment()}
                    disabled={!commentText.trim() || commentBusy}
                    className="rounded-xl bg-[var(--ob-primary)] px-4 py-2 text-xs font-extrabold text-white disabled:opacity-40"
                  >
                    {commentBusy ? 'Posting…' : 'Post comment'}
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => openLogin()}
                className="rounded-xl border border-white/20 bg-[var(--ob-surface)] px-4 py-2 text-xs font-bold text-white hover:border-white/50"
              >
                Sign in to comment
              </button>
            )}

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
                      className="rounded-xl border border-white/10 bg-[var(--ob-surface)] p-3"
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

            {!signedIn && commentsError && (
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
