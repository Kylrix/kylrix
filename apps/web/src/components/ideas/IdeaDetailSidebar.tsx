import { useEffect, useRef, useState } from 'react'
import { ObjectOverflowButton } from '../context-menu/ObjectOverflowButton'
import { FileText, Globe, Pin, Tag as TagIcon, X } from 'lucide-react'
import type { SidebarLayerApi } from '../sidebar/NativeSidebar'
import { useNativeSidebar } from '../sidebar/NativeSidebar'
import {
  SidebarCard,
  SidebarDoneButton,
  SidebarFrame,
  SidebarLabel,
  SidebarTitleField,
} from '../sidebar/SidebarChrome'
import { TagPickerLayer } from '../sidebar/SidebarPickers'
import type { TagPickerMessage } from '../sidebar/SidebarPickers'
import { formatRelativeTime } from '../../lib/format'
import { getIdea } from '../../server/ideas'
import type { Idea } from '../../server/ideas'
import { readCacheEntry, readCacheSync } from '../../lib/offline/store'
import { LOCAL_FIRST_TTL_MS } from '../../lib/local-first/freshness'
import {
  buildPendingIdeaDelete,
  buildPendingIdeaUpdate,
  deleteLocalIdea,
  getLocalIdea,
  saveLocalIdea,
} from '../../lib/offline/idea-store'
import { cancelPending, enqueuePending } from '../../lib/local-first/queue'
import { MarkdownEditor } from '../markdown/MarkdownEditor'
import { SyncStatusDot } from '../common/SyncStatusDot'
import { ObjectMetadataCard } from '../common/ObjectMetadataCard'
import { nudgeSync } from '../../lib/local-first/sync'
import { useLiveObjectRow } from '../../lib/local-first/hooks'
import { useShareSidebar } from '../share/ShareSidebarProvider'
import type { RemoteRealtimeDetail } from '../../lib/realtime'

type IdeaView = Idea & { localOnly?: boolean; pendingAction?: 'create' | 'update' }

type IdeaPatch = Partial<Pick<Idea, 'title' | 'content' | 'tags' | 'isPinned' | 'isPublic'>>

export function IdeaDetailSidebar({ api, id }: { api: SidebarLayerApi; id: string }) {
  const sidebar = useNativeSidebar()
  const { openShare } = useShareSidebar()
  const initialCached = readCacheSync<Idea>('ideas')?.items.find((row) => row.id === id) ?? null
  const [idea, setIdea] = useState<IdeaView | null>(initialCached)
  const [title, setTitle] = useState(initialCached?.title ?? '')
  const [content, setContent] = useState(initialCached?.content ?? '')
  const [loading, setLoading] = useState(!initialCached)
  const [busy, setBusy] = useState(false)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const ideaRef = useRef<IdeaView | null>(idea)
  ideaRef.current = idea
  const titleRef = useRef(title)
  titleRef.current = title
  const contentRef = useRef(content)
  contentRef.current = content
  const timerRef = useRef<number | null>(null)
  const pendingPatchRef = useRef<IdeaPatch | null>(null)
  const dirtyRef = useRef(false)
  const persistRef = useRef<(patch: IdeaPatch, typing?: boolean) => Promise<void>>(
    async () => {},
  )

  const applyIdea = (next: IdeaView | null) => {
    setIdea(next)
    setTitle(next?.title ?? '')
    setContent(next?.content ?? '')
  }

  useEffect(() => {
    const state = { cancelled: false }
    const isCancelled = () => state.cancelled
    void (async () => {
      let local: (IdeaView & { pendingDelete?: boolean }) | null = null
      try {
        local = await getLocalIdea(id)
      } catch {
        local = null
      }
      if (isCancelled()) return
      if (local?.pendingDelete) {
        applyIdea(null)
        setLoading(false)
        return
      }
      if (local) {
        applyIdea(local)
        setLoading(false)
      }
      const cacheEntry = await readCacheEntry<Idea>('ideas').catch(() => null)
      if (isCancelled()) return
      const cached = cacheEntry?.items.find((row) => row.id === id) ?? null
      if (!local && cached) {
        applyIdea(cached)
        setLoading(false)
      }
      if (!local && !cached) setLoading(false)
      if (local?.localOnly) return
      const savedAt = cacheEntry?.savedAt ? Date.parse(cacheEntry.savedAt) : 0
      const fresh =
        Boolean(cacheEntry?.savedAt) &&
        Number.isFinite(savedAt) &&
        Date.now() - savedAt < LOCAL_FIRST_TTL_MS
      if (fresh && (cached || local)) return
      let remote: Idea | null = null
      try {
        remote = await getIdea({ data: { id } }).catch(() => null)
      } catch {
        remote = null
      }
      if (isCancelled()) return
      if (remote && !local && !dirtyRef.current) applyIdea(remote)
      setLoading(false)
    })()
    return () => {
      state.cancelled = true
    }
  }, [id])

  const liveIdea = useLiveObjectRow<IdeaView>('idea', id)
  useEffect(() => {
    if (!liveIdea) return
    const current = ideaRef.current
    const dirty =
      dirtyRef.current ||
      Boolean(timerRef.current) ||
      Boolean(pendingPatchRef.current)
    if (dirty) {
      ideaRef.current = liveIdea
      setIdea(liveIdea)
      const pending = pendingPatchRef.current
      const titleDirty = pending
        ? 'title' in pending
        : titleRef.current !== (current?.title ?? '')
      const contentDirty = pending
        ? 'content' in pending
        : contentRef.current !== (current?.content ?? '')
      if (!titleDirty) setTitle(liveIdea.title)
      if (!contentDirty) setContent(liveIdea.content)
      return
    }
    if (
      current &&
      current.title === liveIdea.title &&
      current.content === liveIdea.content &&
      current.updatedAt === liveIdea.updatedAt
    ) {
      return
    }
    applyIdea(liveIdea)
    setLoading(false)
  }, [liveIdea])

  useEffect(() => {
    const onRemote = (event: Event) => {
      const detail = (event as CustomEvent<RemoteRealtimeDetail | null>).detail
      if (!detail || detail.kind !== 'idea' || detail.id !== id || detail.action === 'delete') return
      const payload = detail.payload
      if (!payload) return
      const current = ideaRef.current
      const payloadStamp = typeof payload.updatedAt === 'string' ? payload.updatedAt : ''
      if (current && payloadStamp && String(current.updatedAt || '') > payloadStamp) return
      if (!current && typeof payload.content !== 'string') return
      const next = { ...(current ?? {}), ...(payload as Partial<Idea>), id } as IdeaView
      const dirty =
        dirtyRef.current || Boolean(timerRef.current) || Boolean(pendingPatchRef.current)
      if (!dirty) {
        applyIdea(next)
        setLoading(false)
        return
      }
      const pending = pendingPatchRef.current
      const titleDirty = pending
        ? 'title' in pending
        : titleRef.current !== (current?.title ?? '')
      const contentDirty = pending
        ? 'content' in pending
        : contentRef.current !== (current?.content ?? '')
      if (titleDirty) next.title = titleRef.current
      if (contentDirty) next.content = contentRef.current
      ideaRef.current = next
      setIdea(next)
      if (!titleDirty && typeof payload.title === 'string') setTitle(payload.title)
      if (!contentDirty && typeof payload.content === 'string') setContent(payload.content)
    }
    window.addEventListener('kylrix-remote-change', onRemote)
    return () => window.removeEventListener('kylrix-remote-change', onRemote)
  }, [id])

  const persistIdea = async (patch: IdeaPatch, typing = false) => {
    const base = ideaRef.current
    if (!base) return
    const local = buildPendingIdeaUpdate(base, patch)
    ideaRef.current = local
    setIdea(local)
    await saveLocalIdea(local)
    await enqueuePending('idea', local.id, 'upsert', typing ? { typing: true } : {})
    nudgeSync(typing ? { typing: true } : {})
    setSaved(true)
  }
  persistRef.current = persistIdea

  useEffect(() => {
    if (!idea || loading) return
    if (idea.isEncrypted || idea.isLocked) return
    if (!title.trim()) {
      dirtyRef.current = true
      return
    }
    if (title === idea.title && content === idea.content) {
      dirtyRef.current = false
      pendingPatchRef.current = null
      if (timerRef.current) {
        window.clearTimeout(timerRef.current)
        timerRef.current = null
      }
      return
    }
    const patch: IdeaPatch = {}
    if (title !== idea.title) patch.title = title
    if (content !== idea.content) patch.content = content
    dirtyRef.current = true
    pendingPatchRef.current = patch
    if (timerRef.current) window.clearTimeout(timerRef.current)
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null
      const latest = pendingPatchRef.current
      if (!latest) return
      pendingPatchRef.current = null
      void persistRef.current(latest, true).finally(() => {
        if (!pendingPatchRef.current) dirtyRef.current = false
      })
    }, 200)
    return () => {
      if (timerRef.current) {
        window.clearTimeout(timerRef.current)
        timerRef.current = null
      }
    }
  }, [title, content, idea, loading])

  useEffect(() => {
    return () => {
      if (timerRef.current) {
        window.clearTimeout(timerRef.current)
        timerRef.current = null
      }
      const pending = pendingPatchRef.current
      pendingPatchRef.current = null
      if (pending) {
        dirtyRef.current = false
        void persistRef.current(pending, true)
      }
    }
  }, [])

  useEffect(
    () =>
      api.subscribe((payload) => {
        const message = payload as TagPickerMessage
        void mutate({ tags: message.tags })
      }),
    [api, idea],
  )

  const mutate = async (patch: IdeaPatch) => {
    if (!ideaRef.current || busy) return
    setBusy(true)
    setError(null)
    try {
      await persistIdea(patch)
    } finally {
      setBusy(false)
    }
  }

  const saveContent = async () => {
    if (!idea) return
    const patch: IdeaPatch = {}
    if (title !== idea.title) patch.title = title
    if (content !== idea.content) patch.content = content
    if (Object.keys(patch).length === 0) {
      setSaved(true)
      return
    }
    if (timerRef.current) {
      window.clearTimeout(timerRef.current)
      timerRef.current = null
    }
    pendingPatchRef.current = null
    dirtyRef.current = false
    await persistIdea(patch)
  }

  const openTagPicker = () => {
    if (!idea) return
    sidebar.push({
      key: 'tag-picker',
      width: 440,
      presentation: 'bottom',
      mobileHeight: 78,
      render: (pickerApi) => (
        <TagPickerLayer
          api={pickerApi}
          parentKey={api.key}
          value={idea.tags}
          accent="#6366F1"
        />
      ),
    })
  }

  const remove = async () => {
    if (!idea || busy) return
    setBusy(true)
    try {
      if (timerRef.current) {
        window.clearTimeout(timerRef.current)
        timerRef.current = null
      }
      pendingPatchRef.current = null
      dirtyRef.current = false
      if (idea.localOnly && idea.pendingAction === 'create') {
        await deleteLocalIdea(id).catch(() => {})
        await cancelPending('idea', id)
      } else {
        await saveLocalIdea(buildPendingIdeaDelete(idea))
        await enqueuePending('idea', id, 'delete')
        nudgeSync()
      }
      api.close()
    } finally {
      setBusy(false)
    }
  }

  const locked = idea?.isEncrypted || idea?.isLocked

  const shareUrl = (targetId: string) => `${window.location.origin}/idea/${targetId}`

  const setShared = async (next: boolean): Promise<string | null> => {
    if (!idea) return null
    await persistIdea({ isPublic: next })
    return next ? shareUrl(idea.id) : null
  }

  const openSharePanel = () => {
    if (!idea || locked) return
    openShare({
      resourceType: 'idea',
      resourceId: idea.id,
      title: idea.title || 'Untitled',
      isPublic: idea.isPublic,
      accentColor: '#EC4899',
      description: 'Share this idea with a public link. Stop sharing anytime from this panel.',
      getShareUrl: async () => (idea.isPublic ? shareUrl(idea.id) : setShared(true)),
      enableShare: () => setShared(true),
      disableShare: async () => {
        await setShared(false)
      },
    })
  }

  return (
    <SidebarFrame
      dataSearchHit={`idea:${id}`}
      icon={<FileText size={15} />}
      accent="#EC4899"
      title="Idea"
      titleAccessory={idea ? <SyncStatusDot kind="idea" id={idea.id} /> : undefined}
      subtitle={idea ? `Updated ${formatRelativeTime(idea.updatedAt)}` : loading ? 'Loading...' : 'Not found'}
      onClose={() => api.close()}
      headerActions={
        idea ? (
          <>
            <button
              type="button"
              onClick={openSharePanel}
              disabled={busy || locked}
              title={idea.isPublic ? 'Manage sharing' : 'Share publicly'}
              className={`flex h-8 w-8 items-center justify-center rounded-xl border transition-all disabled:opacity-40 ${
                idea.isPublic
                  ? 'border-[#EC4899]/40 bg-[#EC4899]/15 text-white'
                  : 'border-[var(--ob-border)] bg-[var(--ob-surface)] text-white hover:border-[var(--ob-border-strong)] hover:text-white'
              }`}
            >
              <Globe size={14} />
            </button>
            <button
              type="button"
              onClick={() => void mutate({ isPinned: !idea.isPinned })}
              disabled={busy}
              title={idea.isPinned ? 'Unpin idea' : 'Pin idea'}
              className={`flex h-8 w-8 items-center justify-center rounded-xl border transition-all disabled:opacity-40 ${
                idea.isPinned
                  ? 'border-[#EC4899]/40 bg-[#EC4899]/15 text-white'
                  : 'border-[var(--ob-border)] bg-[var(--ob-surface)] text-white hover:border-[var(--ob-border-strong)] hover:text-white'
              }`}
            >
              <Pin size={14} />
            </button>
            <ObjectOverflowButton
  kind="idea"
  id={idea.id}
  title={idea.title || 'Untitled'}
  workspaceId={idea.workspaceId ?? null}
  row={idea}
  onDelete={remove}
  disabled={busy}
/>
          </>
        ) : undefined
      }
      footer={
        idea ? (
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-[10px] text-white">
              {saved ? 'Saved' : 'Unsaved changes'}
            </span>
            <div className="flex items-center gap-2">
              <SidebarDoneButton
                onClick={() => void saveContent()}
                busy={busy}
                label="Save"
                accent="#EC4899"
              />
            </div>
          </div>
        ) : undefined
      }
    >
      {loading ? (
        <p className="py-12 text-center text-xs text-white">Loading idea...</p>
      ) : !idea ? (
        <p className="py-12 text-center text-xs text-white">This idea could not be found.</p>
      ) : locked ? (
        <SidebarCard className="text-center">
          <p className="text-sm font-bold text-white">Encrypted idea</p>
          <p className="mt-1 text-xs text-white">
            Unlock it in a Kylrix app to read or edit this idea.
          </p>
        </SidebarCard>
      ) : (
        <div className="flex flex-col gap-4">
          <SidebarTitleField
            value={title}
            onChange={(next) => {
              setTitle(next)
              setSaved(false)
            }}
            placeholder="Untitled idea"
            maxLength={206}
            label="Idea Title"
          />

          <div className="flex flex-col gap-2">
            <SidebarLabel>Content</SidebarLabel>
            <div className="rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-4 py-2 transition-colors focus-within:border-[#EC4899]/50">
              <MarkdownEditor
                value={content}
                onChange={(next) => {
                  setContent(next)
                  setSaved(false)
                }}
                placeholder="Write here..."
                minHeight={300}
              />
            </div>
          </div>

          <div className="flex flex-col gap-2 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] p-4">
            <div className="flex items-center justify-between">
              <SidebarLabel>Tags</SidebarLabel>
              <button
                type="button"
                onClick={openTagPicker}
                className="text-[10px] font-mono font-bold tracking-wider text-white uppercase transition-colors hover:text-white"
              >
                + Add tag
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {idea.tags.map((tag) => (
                <button
                  key={tag}
                  type="button"
                  onClick={() =>
                    void mutate({ tags: idea.tags.filter((entry) => entry !== tag) })
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#6366F1]/40 bg-[var(--ob-surface)] px-2.5 py-1 font-mono text-[10px] font-extrabold text-white uppercase transition-colors"
                >
                  {tag}
                  <X size={10} />
                </button>
              ))}
              {idea.tags.length === 0 && (
                <button
                  type="button"
                  onClick={openTagPicker}
                  className="flex w-full items-center gap-2 rounded-xl border border-dashed border-[var(--ob-border)] px-3 py-2 text-xs text-white transition-all hover:border-[#6366F1]/30 hover:text-white"
                >
                  <TagIcon size={13} className="text-white" />
                  <span>No tags yet. Tap to add tags...</span>
                </button>
              )}
            </div>
          </div>

          {idea.isPublic && (
            <div className="flex items-center gap-2 rounded-xl border border-[#EC4899]/25 bg-[#EC4899]/10 px-3 py-2 text-[11px] text-white">
              <Globe size={13} className="text-white" />
              <span>Anyone with the public link can read this idea.</span>
            </div>
          )}

          <ObjectMetadataCard
            id={idea.id}
            workspaceId={idea.workspaceId}
            createdAt={idea.createdAt}
            updatedAt={idea.updatedAt}
          />

          {error && (
            <p className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-white">
              {error}
            </p>
          )}
        </div>
      )}
    </SidebarFrame>
  )
}
