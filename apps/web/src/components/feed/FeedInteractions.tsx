import { useEffect, useRef, useState } from 'react'
import {
  Bookmark,
  BookmarkCheck,
  Check,
  Heart,
  MessageCircle,
  MessageSquareQuote,
  Repeat2,
  Share2,
} from 'lucide-react'
import type {
  FeedInteractionState,
  FeedItem,
  FeedRepostMode,
} from '../../lib/feed'
import { feedRepostInfoFor } from '../../lib/feed'
import { setFeedRepost, toggleFeedLike, toggleFeedSave } from '../../server/feed'
import type { SidebarLayerApi } from '../sidebar/NativeSidebar'
import { useNativeSidebar } from '../sidebar/NativeSidebar'
import { SidebarFrame, SidebarLabel } from '../sidebar/SidebarChrome'
import { IdentityAvatar } from '../common/IdentityAvatar'

function RepostDrawer({
  api,
  item,
  currentMode,
}: {
  api: SidebarLayerApi
  item: FeedItem
  currentMode: FeedRepostMode | null
}) {
  const [mode, setMode] = useState<FeedRepostMode>(currentMode === 'quote' ? 'quote' : 'repost')
  const [quoteText, setQuoteText] = useState('')
  const [busy, setBusy] = useState<'submit' | 'remove' | null>(null)
  const [error, setError] = useState<string | null>(null)
  const quoteRef = useRef<HTMLTextAreaElement | null>(null)
  const itemInfo = feedRepostInfoFor(item)
  const previewTitle = itemInfo?.title || item.title || 'Untitled post'
  const previewBody =
    itemInfo?.summary ||
    item.summary ||
    item.body.replace(/[#>*_`~\-[\]()!]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 220)
  const previewAuthor = itemInfo?.author || item.actorName || 'Kylrix user'
  const previewHandle = itemInfo?.handle || item.actorHandle || null

  useEffect(() => {
    if (mode !== 'quote') return
    const timer = window.setTimeout(() => quoteRef.current?.focus(), 80)
    return () => window.clearTimeout(timer)
  }, [mode])

  const submit = async (nextMode: FeedRepostMode | 'remove') => {
    if (busy) return
    if (nextMode === 'quote' && !quoteText.trim()) {
      setError('Write something to quote this post')
      quoteRef.current?.focus()
      return
    }
    setBusy(nextMode === 'remove' ? 'remove' : 'submit')
    setError(null)
    try {
      const state = await setFeedRepost({
        data: {
          feedItemId: item.id,
          mode: nextMode,
          body: nextMode === 'quote' ? quoteText.trim() : undefined,
        },
      })
      api.close({ state })
    } catch (caught) {
      setError(
        caught instanceof Error && caught.message
          ? caught.message
          : 'Could not update repost',
      )
    } finally {
      setBusy(null)
    }
  }

  const submitSelected = () => {
    if (mode === 'repost') {
      void submit(currentMode === 'repost' ? 'remove' : 'repost')
    } else {
      void submit('quote')
    }
  }

  const footerLabel =
    mode === 'repost'
      ? currentMode === 'repost'
        ? 'Undo repost'
        : 'Repost to feed'
      : currentMode === 'quote'
        ? 'Update quote'
        : 'Post quote'

  return (
    <SidebarFrame
      icon={<Repeat2 size={15} />}
      accent="#10B981"
      title="Repost"
      subtitle="Choose how to share this post"
      onClose={() => api.close()}
      footer={
        <div className="flex flex-col gap-2">
          {error ? (
            <p role="alert" className="m-0 text-xs font-bold text-white">
              {error}
            </p>
          ) : null}
          <div className="flex items-center gap-2">
            {currentMode && !(currentMode === 'repost' && mode === 'repost') ? (
              <button
                type="button"
                onClick={() => void submit('remove')}
                disabled={Boolean(busy)}
                className="inline-flex h-10 items-center justify-center rounded-xl border border-red-400/40 bg-red-500/10 px-3 text-xs font-bold text-white transition-colors hover:border-red-400/70 disabled:opacity-50"
              >
                {busy === 'remove' ? 'Removing…' : currentMode === 'quote' ? 'Remove quote' : 'Undo repost'}
              </button>
            ) : null}
            <button
              type="button"
              onClick={submitSelected}
              disabled={Boolean(busy)}
              className="inline-flex h-10 flex-1 items-center justify-center gap-2 rounded-xl border border-[var(--ob-primary)] bg-[var(--ob-primary)] px-4 text-xs font-extrabold text-white transition-colors hover:bg-[var(--ob-primary-dark)] disabled:opacity-50"
            >
              {mode === 'quote' ? (
                <MessageSquareQuote size={14} />
              ) : (
                <Repeat2 size={14} />
              )}
              {busy === 'submit' ? 'Saving…' : footerLabel}
            </button>
          </div>
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-2">
          <SidebarLabel>Original post</SidebarLabel>
          <div className="rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] p-3.5">
            <div className="flex items-center gap-2.5">
              <IdentityAvatar
                src={item.actorAvatarUrl}
                userId={item.actorId || item.userId}
                displayName={previewAuthor}
                username={previewHandle}
                size={32}
                borderRadius={10}
              />
              <div className="min-w-0 flex-1">
                <p className="m-0 truncate text-xs font-bold text-white">{previewAuthor}</p>
                <p className="m-0 truncate font-mono text-[10px] text-white">
                  {previewHandle ? `@${previewHandle}` : item.actorKind}
                </p>
              </div>
            </div>
            <p className="mt-3 mb-0 line-clamp-2 break-words text-sm font-bold leading-snug text-white">
              {previewTitle}
            </p>
            {previewBody && previewBody !== previewTitle ? (
              <p className="mt-1.5 mb-0 line-clamp-3 break-words text-xs leading-5 text-white">
                {previewBody}
              </p>
            ) : null}
          </div>
        </div>

        <div className="flex flex-col gap-2">
          <SidebarLabel>Share as</SidebarLabel>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <button
              type="button"
              aria-pressed={mode === 'repost'}
              onClick={() => setMode('repost')}
              className={`flex items-start gap-3 rounded-2xl border p-3.5 text-left transition-all ${
                mode === 'repost'
                  ? 'border-emerald-400/60 bg-emerald-500/10'
                  : 'border-[var(--ob-border)] bg-[var(--ob-canvas)] hover:border-[var(--ob-border-strong)]'
              }`}
            >
              <span
                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border ${
                  mode === 'repost'
                    ? 'border-emerald-400/50 bg-emerald-500/15 text-white'
                    : 'border-[var(--ob-border)] bg-[var(--ob-surface)] text-white'
                }`}
              >
                <Repeat2 size={16} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center justify-between gap-2">
                  <span className="text-sm font-extrabold text-white">Repost</span>
                  {mode === 'repost' ? (
                    <span className="flex h-5 w-5 items-center justify-center rounded-full bg-emerald-400 text-black">
                      <Check size={12} strokeWidth={3} />
                    </span>
                  ) : null}
                </span>
                <span className="mt-1 block text-[11px] leading-5 text-white">
                  Share instantly to your feed exactly as posted.
                </span>
              </span>
            </button>

            <button
              type="button"
              aria-pressed={mode === 'quote'}
              onClick={() => setMode('quote')}
              className={`flex items-start gap-3 rounded-2xl border p-3.5 text-left transition-all ${
                mode === 'quote'
                  ? 'border-[#6366F1]/60 bg-[#6366F1]/10'
                  : 'border-[var(--ob-border)] bg-[var(--ob-canvas)] hover:border-[var(--ob-border-strong)]'
              }`}
            >
              <span
                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border ${
                  mode === 'quote'
                    ? 'border-[#6366F1]/50 bg-[#6366F1]/15 text-white'
                    : 'border-[var(--ob-border)] bg-[var(--ob-surface)] text-white'
                }`}
              >
                <MessageSquareQuote size={16} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center justify-between gap-2">
                  <span className="text-sm font-extrabold text-white">Quote</span>
                  {mode === 'quote' ? (
                    <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[#6366F1] text-white">
                      <Check size={12} strokeWidth={3} />
                    </span>
                  ) : null}
                </span>
                <span className="mt-1 block text-[11px] leading-5 text-white">
                  Add your thoughts above the original post.
                </span>
              </span>
            </button>
          </div>
        </div>

        {mode === 'quote' ? (
          <div className="flex flex-col gap-2">
            <SidebarLabel>Your thoughts</SidebarLabel>
            <textarea
              ref={quoteRef}
              value={quoteText}
              onChange={(event) => {
                setQuoteText(event.target.value)
                if (error) setError(null)
              }}
              rows={5}
              maxLength={4000}
              placeholder="Add a comment to this quote…"
              className="w-full resize-y rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3.5 py-3 text-sm leading-6 text-white outline-none placeholder:text-white focus:border-[var(--ob-border-strong)]"
            />
          </div>
        ) : null}
      </div>
    </SidebarFrame>
  )
}

export function FeedInteractionBar({
  item,
  signedIn,
  onRequireAuth,
  onComment,
  onChanged,
  large = false,
}: {
  item: FeedItem
  signedIn: boolean
  onRequireAuth: () => void
  onComment: () => void
  onChanged?: () => void
  large?: boolean
}) {
  const sidebar = useNativeSidebar()
  const [liked, setLiked] = useState(Boolean(item.likedByViewer))
  const [reposted, setReposted] = useState(Boolean(item.repostedByViewer))
  const [repostMode, setRepostMode] = useState<FeedRepostMode | null>(
    item.repostModeByViewer ?? (item.repostedByViewer ? 'repost' : null),
  )
  const [saved, setSavedState] = useState(Boolean(item.savedByViewer))
  const [likeCount, setLikeCount] = useState(item.likeCount ?? 0)
  const [commentCount, setCommentCount] = useState(item.commentCount ?? 0)
  const [repostCount, setRepostCount] = useState(item.repostCount ?? 0)
  const [busyLike, setBusyLike] = useState(false)
  const [busySave, setBusySave] = useState(false)
  const [shared, setShared] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const applyStateRef = useRef<(state: FeedInteractionState) => void>(() => undefined)
  const onChangedRef = useRef(onChanged)
  onChangedRef.current = onChanged
  const repostModeRef = useRef<FeedRepostMode | null>(repostMode)
  repostModeRef.current = repostMode

  useEffect(() => {
    setLiked(Boolean(item.likedByViewer))
    setReposted(Boolean(item.repostedByViewer))
    setRepostMode(item.repostModeByViewer ?? (item.repostedByViewer ? 'repost' : null))
    setSavedState(Boolean(item.savedByViewer))
    setLikeCount(item.likeCount ?? 0)
    setCommentCount(item.commentCount ?? 0)
    setRepostCount(item.repostCount ?? 0)
  }, [
    item.id,
    item.likedByViewer,
    item.repostedByViewer,
    item.repostModeByViewer,
    item.savedByViewer,
    item.likeCount,
    item.commentCount,
    item.repostCount,
  ])

  const applyState = (state: FeedInteractionState) => {
    setLiked(state.liked)
    setReposted(state.reposted)
    setRepostMode(state.repostMode ?? (state.reposted ? 'repost' : null))
    setSavedState(state.saved)
    setLikeCount(state.likeCount)
    setCommentCount(state.commentCount)
    setRepostCount(state.repostCount)
  }
  applyStateRef.current = applyState

  const notifyChanged = () => {
    onChangedRef.current?.()
  }

  const like = async () => {
    if (!signedIn) {
      onRequireAuth()
      return
    }
    if (busyLike) return
    const previous = { liked, likeCount }
    const nextLiked = !liked
    setError(null)
    setLiked(nextLiked)
    setLikeCount((count) => Math.max(0, count + (nextLiked ? 1 : -1)))
    setBusyLike(true)
    try {
      const state = await toggleFeedLike({ data: { feedItemId: item.id } })
      applyState(state)
      notifyChanged()
    } catch {
      setLiked(previous.liked)
      setLikeCount(previous.likeCount)
      setError('Could not update like')
    } finally {
      setBusyLike(false)
    }
  }

  const openRepostDrawer = () => {
    if (!signedIn) {
      onRequireAuth()
      return
    }
    sidebar.push({
      key: `feed-repost-${item.id}`,
      width: 460,
      title: 'Repost',
      presentation: 'bottom',
      mobileHeight: 84,
      render: (layerApi) => (
        <RepostDrawer api={layerApi} item={item} currentMode={repostModeRef.current} />
      ),
      onResult: (result) => {
        const state = (result as { state?: FeedInteractionState } | null)?.state
        if (!state) return
        applyStateRef.current(state)
        notifyChanged()
      },
    })
  }

  const save = async () => {
    if (!signedIn) {
      onRequireAuth()
      return
    }
    if (busySave) return
    const previous = saved
    const nextSaved = !saved
    setError(null)
    setSavedState(nextSaved)
    setBusySave(true)
    try {
      const state = await toggleFeedSave({ data: { feedItemId: item.id } })
      applyState(state)
      notifyChanged()
    } catch {
      setSavedState(previous)
      setError('Could not update saved state')
    } finally {
      setBusySave(false)
    }
  }

  const share = async () => {
    const repostInfo = feedRepostInfoFor(item)
    const isArticle =
      !repostInfo && (item.category === 'article' || item.href?.startsWith('/article/'))
    const path =
      isArticle && item.href
        ? item.href
        : repostInfo?.kind === 'repost'
          ? `/feed/${repostInfo.repostOf}`
          : `/feed/${item.id}`
    const url = `${window.location.origin}${path}`
    setError(null)
    try {
      if (typeof navigator.share === 'function') {
        await navigator.share({
          title: item.title || 'Kylrix feed post',
          text: item.summary ?? undefined,
          url,
        })
      } else {
        await navigator.clipboard.writeText(url)
      }
      setShared(true)
      window.setTimeout(() => setShared(false), 1800)
    } catch (caught) {
      if (caught instanceof Error && caught.name === 'AbortError') return
      setError('Could not share this post')
    }
  }

  const base = `inline-flex ${
    large ? 'h-10 gap-2 px-3 text-[11px]' : 'h-9 gap-1.5 px-2.5 text-[10px]'
  } flex-1 items-center justify-center rounded-xl border font-mono font-bold uppercase tracking-wider transition-colors disabled:opacity-50`
  const idle =
    'border-[var(--ob-border)] bg-[var(--ob-surface)] text-white hover:border-[var(--ob-border-strong)] hover:bg-[var(--ob-canvas)]'

  return (
    <div
      className="flex w-full flex-col gap-1.5"
      onClick={(event) => event.stopPropagation()}
      onKeyDown={(event) => event.stopPropagation()}
    >
      <div className="flex w-full items-center gap-1.5">
        <button
          type="button"
          onClick={() => void like()}
          disabled={busyLike}
          aria-pressed={liked}
          aria-label={liked ? 'Unlike post' : 'Like post'}
          className={`${base} ${
            liked
              ? 'border-rose-400/60 bg-rose-500/15 text-white'
              : idle
          }`}
        >
          <Heart size={large ? 15 : 14} fill={liked ? 'currentColor' : 'none'} />
          <span>{likeCount}</span>
        </button>
        <button
          type="button"
          onClick={onComment}
          aria-label="Comment on post"
          className={`${base} ${idle}`}
        >
          <MessageCircle size={large ? 15 : 14} />
          <span>{commentCount}</span>
        </button>
        <button
          type="button"
          onClick={openRepostDrawer}
          aria-pressed={reposted}
          aria-label={
            reposted
              ? `Reposted as ${repostMode ?? 'repost'} · change or undo repost`
              : 'Repost or quote post'
          }
          className={`${base} ${
            reposted
              ? 'border-emerald-400/60 bg-emerald-500/15 text-white'
              : idle
          }`}
        >
          <Repeat2 size={large ? 15 : 14} />
          <span>{repostCount}</span>
        </button>
        <button
          type="button"
          onClick={() => void save()}
          disabled={busySave}
          aria-pressed={saved}
          aria-label={saved ? 'Remove from saved' : 'Save post'}
          className={`${base} ${
            saved ? 'border-amber-400/60 bg-amber-400/15 text-white' : idle
          }`}
        >
          {saved ? (
            <BookmarkCheck size={large ? 15 : 14} />
          ) : (
            <Bookmark size={large ? 15 : 14} />
          )}
          <span>{saved ? 'Saved' : 'Save'}</span>
        </button>
        <button
          type="button"
          onClick={() => void share()}
          aria-label="Share post"
          className={`${base} ${idle}`}
        >
          <Share2 size={large ? 15 : 14} />
          <span>{shared ? 'Copied' : 'Share'}</span>
        </button>
      </div>
      {error ? (
        <p role="alert" className="m-0 text-[11px] font-bold text-white">
          {error}
        </p>
      ) : null}
    </div>
  )
}
