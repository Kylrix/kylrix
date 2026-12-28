import { useEffect, useRef, useState } from 'react'
import { ArrowDown, ArrowUp, Link2, Newspaper, Plus, Trash2 } from 'lucide-react'
import type { SidebarLayerApi } from '../sidebar/NativeSidebar'
import {
  SidebarCard,
  SidebarFrame,
  SidebarLabel,
  SidebarTitleField,
} from '../sidebar/SidebarChrome'
import { MarkdownEditor } from '../markdown/MarkdownEditor'
import type { ArticleChapter } from '../../lib/feed'
import type { Idea } from '../../server/ideas'
import { getIdea } from '../../server/ideas'
import {
  addArticleChapter,
  listArticleChapters,
  removeArticleChapter,
  reorderArticleChapters,
} from '../../server/feed'
import {
  buildPendingIdeaUpdate,
  getLocalIdea,
  saveLocalIdea,
} from '../../lib/offline/idea-store'
import { enqueuePending } from '../../lib/local-first/queue'
import { nudgeSync } from '../../lib/local-first/sync'
import { useCachedRows } from '../../lib/local-first/hooks'
import { readCacheSync } from '../../lib/offline/store'
import { ObjectHistoryControls } from '../sidebar/ObjectHistoryControls'

type IdeaView = Idea & { localOnly?: boolean; pendingAction?: 'create' | 'update' }

export function ArticleEditorSidebar({
  api,
  articleId,
  onChanged,
  onArticleChanged,
}: {
  api: SidebarLayerApi
  articleId: string
  onChanged?: (chapters: ArticleChapter[]) => void
  onArticleChanged?: () => void
}) {
  const cachedIdea = readCacheSync<Idea>('ideas')?.items.find((row) => row.id === articleId) ?? null
  const [idea, setIdea] = useState<IdeaView | null>(cachedIdea)
  const [title, setTitle] = useState(cachedIdea?.title ?? '')
  const [content, setContent] = useState(cachedIdea?.content ?? '')
  const [chapters, setChapters] = useState<ArticleChapter[]>([])
  const [chapterTitle, setChapterTitle] = useState('')
  const [chapterContent, setChapterContent] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [saved, setSaved] = useState(true)
  const ideaRef = useRef<IdeaView | null>(idea)
  ideaRef.current = idea
  const timerRef = useRef<number | null>(null)
  const dirtyRef = useRef(false)
  const draftValuesRef = useRef({ title, content })
  draftValuesRef.current = { title, content }
  const cachedIdeas = useCachedRows<Idea>('ideas')

  useEffect(() => {
    let cancelled = false
    const isCancelled = () => cancelled
    void (async () => {
      const local = await getLocalIdea(articleId).catch(() => null)
      if (isCancelled()) return
      if (local) {
        setIdea(local)
        setTitle(local.title)
        setContent(local.content)
        ideaRef.current = local
        return
      }
      if (!cachedIdea) {
        const remote = await getIdea({ data: { id: articleId } }).catch(() => null)
        if (isCancelled()) return
        if (remote) {
          setIdea(remote)
          setTitle(remote.title)
          setContent(remote.content)
          ideaRef.current = remote
        }
      }
    })()
    void listArticleChapters({ data: { articleId } })
      .then((rows) => {
        if (cancelled) return
        setChapters(rows)
        onChanged?.(rows)
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [articleId])

  const persistIdeaPatch = async (
    patch: Partial<Pick<Idea, 'title' | 'content' | 'isArticle' | 'isPublished'>>,
    typing?: boolean,
  ) => {
    const base = ideaRef.current
    if (!base) return
    const local = buildPendingIdeaUpdate(base, patch)
    ideaRef.current = local
    setIdea(local)
    await saveLocalIdea(local)
    if (typing === undefined) {
      await enqueuePending('idea', local.id, 'upsert')
      nudgeSync()
    } else {
      await enqueuePending('idea', local.id, 'upsert', { typing })
      nudgeSync({ typing })
    }
    onArticleChanged?.()
  }
  const persistRef = useRef(persistIdeaPatch)
  persistRef.current = persistIdeaPatch

  const restoreArticle = (row: Record<string, unknown>) => {
    if (timerRef.current) {
      window.clearTimeout(timerRef.current)
      timerRef.current = null
    }
    dirtyRef.current = false
    const next = row as unknown as IdeaView
    ideaRef.current = next
    setIdea(next)
    setTitle(next.title)
    setContent(next.content)
    setSaved(true)
    setError(null)
    onArticleChanged?.()
  }

  useEffect(() => {
    if (!idea) return
    const base = ideaRef.current
    if (!base) return
    if (title === base.title && content === base.content) {
      dirtyRef.current = false
      setSaved(true)
      return
    }
    dirtyRef.current = true
    setSaved(false)
    if (timerRef.current) window.clearTimeout(timerRef.current)
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null
      void persistRef
        .current({ title: title.trim() || 'Untitled article', content }, true)
        .then(() => {
          dirtyRef.current = false
          setSaved(true)
        })
        .catch(() => undefined)
    }, 600)
    return () => {
      if (timerRef.current) {
        window.clearTimeout(timerRef.current)
        timerRef.current = null
      }
    }
  }, [title, content, idea?.id])

  useEffect(() => {
    return () => {
      if (timerRef.current) {
        window.clearTimeout(timerRef.current)
        timerRef.current = null
      }
      if (dirtyRef.current && ideaRef.current) {
        const values = draftValuesRef.current
        void persistRef
          .current({ title: values.title.trim() || 'Untitled article', content: values.content }, false)
          .then(() => {
            dirtyRef.current = false
            setSaved(true)
          })
          .catch(() => undefined)
      }
    }
  }, [])

  const runChapterAction = async (action: () => Promise<ArticleChapter[]>) => {
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      const next = await action()
      setChapters(next)
      onChanged?.(next)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not update chapters')
    } finally {
      setBusy(false)
    }
  }

  const createChapter = () =>
    runChapterAction(async () => {
      if (!chapterTitle.trim() && !chapterContent.trim()) {
        throw new Error('Add a chapter title or content first')
      }
      const next = await addArticleChapter({
        data: {
          articleId,
          title: chapterTitle.trim(),
          content: chapterContent,
        },
      })
      setChapterTitle('')
      setChapterContent('')
      return next
    })

  const attachIdea = (chapterId: string, label: string) =>
    runChapterAction(() =>
      addArticleChapter({ data: { articleId, chapterId, label } }),
    )

  const removeChapter = (chapterId: string) =>
    runChapterAction(() => removeArticleChapter({ data: { articleId, chapterId } }))

  const moveChapter = (chapterId: string, direction: -1 | 1) => {
    const index = chapters.findIndex((entry) => entry.chapterId === chapterId)
    if (index < 0) return
    const target = index + direction
    if (target < 0 || target >= chapters.length) return
    const ids = chapters.map((entry) => entry.chapterId)
    const [moved] = ids.splice(index, 1)
    ids.splice(target, 0, moved)
    return runChapterAction(() => reorderArticleChapters({ data: { articleId, chapterIds: ids } }))
  }

  const chapterIds = new Set(chapters.map((entry) => entry.chapterId))
  const attachableIdeas = cachedIdeas
    .filter((row) => row.id !== articleId && !chapterIds.has(row.id) && !row.isEncrypted)
    .slice(0, 20)

  return (
    <SidebarFrame
      icon={<Newspaper size={15} />}
      accent="#F59E0B"
      title="Edit Article"
      subtitle={saved ? 'Saved locally and synced' : 'Unsaved changes'}
      onClose={() => api.close()}
      headerActions={
        idea ? (
          <ObjectHistoryControls
            kind="idea"
            id={articleId}
            current={idea}
            onRestored={restoreArticle}
          />
        ) : null
      }
      footer={
        <span className="font-mono text-[10px] text-white">
          {saved ? 'Saved automatically' : 'Saving…'}
        </span>
      }
    >
      <div className="flex flex-col gap-4">
        <SidebarTitleField
          value={title}
          onChange={(next) => {
            setTitle(next)
            setSaved(false)
          }}
          maxLength={206}
          placeholder="Article title"
          label="Article Title"
        />

        <div className="flex flex-col gap-2">
          <SidebarLabel>Article content</SidebarLabel>
          <div className="rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-4 py-2 transition-colors focus-within:border-amber-400/50">
            <MarkdownEditor
              value={content}
              onChange={(next) => {
                setContent(next)
                setSaved(false)
              }}
              minHeight={240}
              placeholder="Write the article body…"
            />
          </div>
        </div>

        <div className="flex flex-col gap-3 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] p-4">
          <div className="flex items-center justify-between">
            <SidebarLabel>Chapters</SidebarLabel>
            <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-white">
              {chapters.length} {chapters.length === 1 ? 'chapter' : 'chapters'}
            </span>
          </div>
          {chapters.length === 0 ? (
            <p className="text-xs leading-5 text-white">
              Chapters are distinct ideas that appear in the reader rail. Add a new chapter idea below
              or link an existing idea.
            </p>
          ) : (
            <div className="flex flex-col gap-2">
              {chapters.map((chapter, index) => (
                <div
                  key={chapter.id}
                  className="flex items-start justify-between gap-2 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-3"
                >
                  <div className="min-w-0">
                    <p className="font-mono text-[9px] font-bold uppercase tracking-wider text-white">
                      Chapter {index + 1}
                    </p>
                    <p className="truncate text-xs font-bold text-white">{chapter.title}</p>
                    {chapter.summary && (
                      <p className="mt-1 line-clamp-2 text-[11px] leading-snug text-white">
                        {chapter.summary}
                      </p>
                    )}
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      disabled={busy || index === 0}
                      onClick={() => void moveChapter(chapter.chapterId, -1)}
                      title="Move chapter up"
                      className="flex h-7 w-7 items-center justify-center rounded-lg border border-[var(--ob-border)] bg-[var(--ob-canvas)] text-white disabled:opacity-30"
                    >
                      <ArrowUp size={12} />
                    </button>
                    <button
                      type="button"
                      disabled={busy || index === chapters.length - 1}
                      onClick={() => void moveChapter(chapter.chapterId, 1)}
                      title="Move chapter down"
                      className="flex h-7 w-7 items-center justify-center rounded-lg border border-[var(--ob-border)] bg-[var(--ob-canvas)] text-white disabled:opacity-30"
                    >
                      <ArrowDown size={12} />
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void removeChapter(chapter.chapterId)}
                      title="Remove chapter from article"
                      className="flex h-7 w-7 items-center justify-center rounded-lg border border-red-500/30 bg-red-500/10 text-white disabled:opacity-30"
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="flex flex-col gap-2 border-t border-[var(--ob-border)] pt-3">
            <SidebarLabel>New chapter</SidebarLabel>
            <input
              value={chapterTitle}
              onChange={(event) => setChapterTitle(event.target.value)}
              placeholder="Chapter title"
              maxLength={206}
              className="w-full rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-3 py-2 text-sm font-bold text-white outline-none focus:border-[var(--ob-border-strong)]"
            />
            <textarea
              value={chapterContent}
              onChange={(event) => setChapterContent(event.target.value)}
              placeholder="Chapter content (markdown)…"
              rows={4}
              className="w-full resize-y rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-3 py-2 text-xs leading-6 text-white outline-none focus:border-[var(--ob-border-strong)]"
            />
            <button
              type="button"
              disabled={busy}
              onClick={() => void createChapter()}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-amber-400/40 bg-amber-400/15 px-3 py-2 text-xs font-bold text-white disabled:opacity-40"
            >
              <Plus size={13} />
              Add chapter
            </button>
          </div>
        </div>

        {attachableIdeas.length > 0 && (
          <SidebarCard>
            <SidebarLabel>Link an existing idea</SidebarLabel>
            <div className="mt-3 flex max-h-[200px] flex-col gap-1 overflow-y-auto">
              {attachableIdeas.map((entry) => (
                <button
                  key={entry.id}
                  type="button"
                  disabled={busy}
                  onClick={() => void attachIdea(entry.id, entry.title || 'Untitled idea')}
                  className="flex items-center justify-between gap-2 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-3 py-2 text-left text-xs font-bold text-white transition-colors hover:border-[var(--ob-border-strong)] disabled:opacity-40"
                >
                  <span className="truncate">{entry.title || 'Untitled idea'}</span>
                  <Link2 size={12} className="shrink-0" />
                </button>
              ))}
            </div>
          </SidebarCard>
        )}

        {error && (
          <p className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-white">
            {error}
          </p>
        )}
      </div>
    </SidebarFrame>
  )
}
