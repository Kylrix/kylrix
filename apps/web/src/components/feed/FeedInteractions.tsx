import { useEffect, useState } from 'react'
import { Bookmark, BookmarkCheck, Heart, MessageCircle, Repeat2, Share2 } from 'lucide-react'
import type { FeedItem } from '../../lib/feed'
import { toggleFeedLike, toggleFeedRepost, toggleFeedSave } from '../../server/feed'

export function FeedInteractionBar({
  item,
  signedIn,
  onRequireAuth,
  onComment,
  onChanged,
}: {
  item: FeedItem
  signedIn: boolean
  onRequireAuth: () => void
  onComment: () => void
  onChanged?: () => void
}) {
  const [liked, setLiked] = useState(Boolean(item.likedByViewer))
  const [reposted, setReposted] = useState(Boolean(item.repostedByViewer))
  const [saved, setSavedState] = useState(Boolean(item.savedByViewer))
  const [likeCount, setLikeCount] = useState(item.likeCount ?? 0)
  const [commentCount, setCommentCount] = useState(item.commentCount ?? 0)
  const [repostCount, setRepostCount] = useState(item.repostCount ?? 0)
  const [busyLike, setBusyLike] = useState(false)
  const [busyRepost, setBusyRepost] = useState(false)
  const [busySave, setBusySave] = useState(false)
  const [shared, setShared] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    setLiked(Boolean(item.likedByViewer))
    setReposted(Boolean(item.repostedByViewer))
    setSavedState(Boolean(item.savedByViewer))
    setLikeCount(item.likeCount ?? 0)
    setCommentCount(item.commentCount ?? 0)
    setRepostCount(item.repostCount ?? 0)
  }, [
    item.id,
    item.likedByViewer,
    item.repostedByViewer,
    item.savedByViewer,
    item.likeCount,
    item.commentCount,
    item.repostCount,
  ])

  const applyState = (state: {
    liked: boolean
    reposted: boolean
    saved: boolean
    likeCount: number
    commentCount: number
    repostCount: number
  }) => {
    setLiked(state.liked)
    setReposted(state.reposted)
    setSavedState(state.saved)
    setLikeCount(state.likeCount)
    setCommentCount(state.commentCount)
    setRepostCount(state.repostCount)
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
      onChanged?.()
    } catch {
      setLiked(previous.liked)
      setLikeCount(previous.likeCount)
      setError('Could not update like')
    } finally {
      setBusyLike(false)
    }
  }

  const repost = async () => {
    if (!signedIn) {
      onRequireAuth()
      return
    }
    if (busyRepost) return
    const previous = { reposted, repostCount }
    const nextReposted = !reposted
    setError(null)
    setReposted(nextReposted)
    setRepostCount((count) => Math.max(0, count + (nextReposted ? 1 : -1)))
    setBusyRepost(true)
    try {
      const state = await toggleFeedRepost({ data: { feedItemId: item.id } })
      applyState(state)
      onChanged?.()
    } catch {
      setReposted(previous.reposted)
      setRepostCount(previous.repostCount)
      setError('Could not repost')
    } finally {
      setBusyRepost(false)
    }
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
      onChanged?.()
    } catch {
      setSavedState(previous)
      setError('Could not update saved state')
    } finally {
      setBusySave(false)
    }
  }

  const share = async () => {
    const isArticle = item.category === 'article' || item.href?.startsWith('/article/')
    const repostOf = typeof item.metadata?.repostOf === 'string' ? item.metadata.repostOf : null
    const path = isArticle && item.href ? item.href : repostOf ? `/feed/${repostOf}` : `/feed/${item.id}`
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

  const base =
    'inline-flex h-8 items-center justify-center gap-1.5 rounded-lg border px-2.5 font-mono text-[10px] font-bold uppercase tracking-wider transition-colors disabled:opacity-50'
  const idle = 'border-white/15 bg-transparent text-white hover:border-white/50 hover:bg-white/5'

  return (
    <div
      className="flex flex-wrap items-center gap-1.5"
      onClick={(event) => event.stopPropagation()}
      onKeyDown={(event) => event.stopPropagation()}
    >
      <button
        type="button"
        onClick={() => void like()}
        disabled={busyLike}
        aria-pressed={liked}
        aria-label={liked ? 'Unlike post' : 'Like post'}
        className={`${base} ${
          liked ? 'border-rose-400/60 bg-rose-500/15 text-white' : idle
        }`}
      >
        <Heart size={14} fill={liked ? 'currentColor' : 'none'} />
        <span>{likeCount}</span>
      </button>
      <button
        type="button"
        onClick={onComment}
        aria-label="Comment on post"
        className={`${base} ${idle}`}
      >
        <MessageCircle size={14} />
        <span>{commentCount}</span>
      </button>
      <button
        type="button"
        onClick={() => void repost()}
        disabled={busyRepost}
        aria-pressed={reposted}
        aria-label={reposted ? 'Undo repost' : 'Repost'}
        className={`${base} ${
          reposted ? 'border-emerald-400/60 bg-emerald-500/15 text-white' : idle
        }`}
      >
        <Repeat2 size={14} />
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
        {saved ? <BookmarkCheck size={14} /> : <Bookmark size={14} />}
        <span>{saved ? 'Saved' : 'Save'}</span>
      </button>
      <button
        type="button"
        onClick={() => void share()}
        aria-label="Share post"
        className={`${base} ${idle}`}
      >
        <Share2 size={14} />
        <span>{shared ? 'Copied' : 'Share'}</span>
      </button>
      {error && (
        <span role="alert" className="font-mono text-[9px] font-bold text-white">
          {error}
        </span>
      )}
    </div>
  )
}
