import { useEffect, useMemo, useRef, useState } from 'react'
import { createFileRoute } from '@tanstack/react-router'
import { BookOpen, ChevronLeft, ChevronRight, Edit3, Globe, UserRound } from 'lucide-react'
import { ogImageUrl, pageHead, plainExcerpt } from '../lib/site-meta'
import { SharedPageShell, SharedUnavailable } from '../components/share/SharedPageShell'
import { MarkdownContent } from '../components/markdown/MarkdownContent'
import { ArticleEditorSidebar } from '../components/feed/ArticleEditorSidebar'
import { useNativeSidebar } from '../components/sidebar/NativeSidebar'
import { IdentityAvatar } from '../components/common/IdentityAvatar'
import { formatDateLabel } from '../lib/format'
import type { ArticleChapter, PublicArticle } from '../lib/feed'
import { getIdea } from '../server/ideas'
import { listArticleChapters } from '../server/feed'
import { getPublicArticle } from '../server/public'
import { getCurrentSession } from '../server/session'
import { getShellState } from '../lib/local-first/shell-store'
import { getLocalIdea } from '../lib/offline/idea-store'
import { readCacheSync, writeCache } from '../lib/offline/store'

type LocalDraft = {
  id: string
  userId: string
  title: string
  content: string
  summary: string | null
  updatedAt: string
}

type ArticleLoaderData = {
  signedIn: boolean
  viewerId: string | null
  viewerName: string | null
  viewerHandle: string | null
  article: PublicArticle | null
  localDraft: LocalDraft | null
  fromServer: boolean
}

export const Route = createFileRoute('/article/$id')({
  loader: async ({ params }): Promise<ArticleLoaderData> => {
    if (typeof window !== 'undefined') {
      const snapshot = getShellState()
      const cached = readCacheSync<PublicArticle>(`article:${params.id}`)?.items[0] ?? null
      const local = await getLocalIdea(params.id).catch(() => null)
      return {
        signedIn: Boolean(snapshot?.user),
        viewerId: snapshot?.user?.id ?? null,
        viewerName: snapshot?.user?.name ?? null,
        viewerHandle: snapshot?.user?.username ?? null,
        article: cached,
        localDraft: local
          ? {
              id: local.id,
              userId: snapshot?.user?.id ?? '',
              title: local.title,
              content: local.content,
              summary: local.summary,
              updatedAt: local.updatedAt,
            }
          : null,
        fromServer: false,
      }
    }
    let user: Awaited<ReturnType<typeof getCurrentSession>> = null
    try {
      user = await getCurrentSession()
    } catch {
      user = null
    }
    const publicArticle = await getPublicArticle({ data: { id: params.id } }).catch(() => null)
    let ownedArticle: PublicArticle | null = null
    if (user) {
      const owned = await getIdea({ data: { id: params.id } }).catch(() => null)
      if (owned && owned.userId === user.id) {
        const chapters = await listArticleChapters({ data: { articleId: params.id } }).catch(
          () => [] as ArticleChapter[],
        )
        ownedArticle = publicArticle ?? {
          id: owned.id,
          userId: user.id,
          title: owned.title,
          summary: owned.summary ?? plainExcerpt(owned.content, '', 280),
          content: owned.content,
          tags: owned.tags,
          authorName: user.name,
          authorHandle: user.username ?? null,
          updatedAt: owned.updatedAt,
          chapters,
        }
      }
    }
    return {
      signedIn: Boolean(user),
      viewerId: user?.id ?? null,
      viewerName: user?.name ?? null,
      viewerHandle: user?.username ?? null,
      article: ownedArticle ?? publicArticle,
      localDraft: null,
      fromServer: true,
    }
  },
  head: ({ loaderData, params }) => {
    const article = loaderData?.article ?? null
    const title = article?.title || loaderData?.localDraft?.title || 'Article'
    const content = article?.content ?? loaderData?.localDraft?.content ?? ''
    return pageHead({
      title: `${title} · Kylrix`,
      description: plainExcerpt(content, 'Read this article on Kylrix.', 170),
      path: `/article/${params.id}`,
      image: ogImageUrl({
        kind: 'article',
        id: params.id,
        version: article?.updatedAt ?? loaderData?.localDraft?.updatedAt,
      }),
      imageAlt: title,
      type: 'article',
      noindex: !article,
    })
  },
  component: ArticlePage,
})

function draftToArticle(draft: LocalDraft, fallback: PublicArticle | null, chapters: ArticleChapter[], viewer: { id: string | null; name: string | null; handle: string | null }): PublicArticle | null {
  if (fallback && fallback.id === draft.id) {
    return {
      ...fallback,
      title: draft.title,
      content: draft.content,
      summary: draft.summary,
      updatedAt: draft.updatedAt,
      chapters,
    }
  }
  return {
    id: draft.id,
    userId: draft.userId || viewer.id || '',
    title: draft.title,
    summary: draft.summary,
    content: draft.content,
    tags: [],
    authorName: viewer.name,
    authorHandle: viewer.handle,
    updatedAt: draft.updatedAt,
    chapters,
  }
}

function ArticlePage() {
  const loader = Route.useLoaderData()
  const { id } = Route.useParams()
  const sidebar = useNativeSidebar()
  const [article, setArticle] = useState<PublicArticle | null>(loader.article)
  const [localDraft, setLocalDraft] = useState<LocalDraft | null>(loader.localDraft)
  const [chapters, setChapters] = useState<ArticleChapter[]>(loader.article?.chapters ?? [])
  const [activeChapter, setActiveChapter] = useState<string | null>(
    loader.article?.chapters[0]?.chapterId ?? null,
  )
  const [loaded, setLoaded] = useState(loader.fromServer || Boolean(loader.article) || Boolean(loader.localDraft))
  const viewer = useMemo(
    () => ({ id: loader.viewerId, name: loader.viewerName, handle: loader.viewerHandle }),
    [loader.viewerId, loader.viewerName, loader.viewerHandle],
  )
  const refreshRef = useRef<() => void>(() => {})
  const chaptersRef = useRef(chapters)
  chaptersRef.current = chapters

  const refresh = async () => {
    const local = await getLocalIdea(id).catch(() => null)
    if (local) {
      setLocalDraft({
        id: local.id,
        userId: local.userId ?? viewer.id ?? '',
        title: local.title,
        content: local.content,
        summary: local.summary,
        updatedAt: local.updatedAt,
      })
    } else {
      setLocalDraft((current) => (current ? null : current))
    }
    const fresh = await getPublicArticle({ data: { id } }).catch(() => null)
    if (fresh) {
      setArticle(fresh)
      setChapters(fresh.chapters)
      void writeCache(`article:${id}`, [fresh]).catch(() => undefined)
    } else if (local) {
      const owned = await getIdea({ data: { id } }).catch(() => null)
      if (owned && owned.userId === viewer.id) {
        const fallback: PublicArticle = {
          id: owned.id,
          userId: owned.userId || viewer.id || '',
          title: owned.title,
          content: owned.content,
          summary: owned.summary,
          tags: owned.tags,
          authorName: viewer.name,
          authorHandle: viewer.handle,
          updatedAt: owned.updatedAt,
          chapters: chaptersRef.current,
        }
        setArticle(fallback)
      }
      const nextChapters = await listArticleChapters({ data: { articleId: id } }).catch(() => [])
      setChapters(nextChapters)
    } else {
      const nextChapters = await listArticleChapters({ data: { articleId: id } }).catch(() => [])
      if (nextChapters.length > 0) setChapters(nextChapters)
    }
    setLoaded(true)
  }
  refreshRef.current = () => {
    void refresh()
  }

  useEffect(() => {
    void (async () => {
      await refreshRef.current()
    })()
  }, [id])

  useEffect(() => {
    const onSynced = (event: Event) => {
      const detail = (event as CustomEvent<{ kind?: string; id?: string } | null>).detail
      if (detail?.kind === 'idea' && detail.id === id) {
        void refresh()
      }
    }
    window.addEventListener('kylrix-local-synced', onSynced)
    return () => window.removeEventListener('kylrix-local-synced', onSynced)
  }, [id])

  const view = localDraft ? draftToArticle(localDraft, article, chapters, viewer) : article
  const effectiveChapters = chapters.length > 0 ? chapters : (article?.chapters ?? [])
  const ownerId = view?.userId ?? ''
  const isOwner = Boolean(viewer.id && (viewer.id === ownerId || localDraft?.userId === viewer.id))

  useEffect(() => {
    if (effectiveChapters.length === 0) {
      setActiveChapter(null)
      return
    }
    setActiveChapter((current) =>
      current && effectiveChapters.some((entry) => entry.chapterId === current)
        ? current
        : effectiveChapters[0]?.chapterId ?? null,
    )
    if (typeof IntersectionObserver === 'undefined') return
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)
        const chapterKey = visible[0]?.target.getAttribute('data-chapter-id')
        if (chapterKey) setActiveChapter(chapterKey)
      },
      { rootMargin: '-120px 0px -55% 0px', threshold: 0 },
    )
    for (const chapter of effectiveChapters) {
      const element = document.getElementById(`chapter-${chapter.chapterId}`)
      if (element) observer.observe(element)
    }
    return () => observer.disconnect()
  }, [effectiveChapters])

  const jumpToChapter = (chapterId: string) => {
    setActiveChapter(chapterId)
    const element = document.getElementById(`chapter-${chapterId}`)
    element?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  const openEditor = () => {
    sidebar.open({
      key: `article-editor-${id}`,
      width: 640,
      presentation: 'bottom',
      mobileHeight: 94,
      render: (api) => (
        <ArticleEditorSidebar
          api={api}
          articleId={id}
          onChanged={(next) => setChapters(next)}
          onArticleChanged={() => void refresh()}
        />
      ),
    })
  }

  if (!loaded && !view) {
    return (
      <SharedPageShell signedIn={loader.signedIn}>
        <div className="min-h-[70vh]" />
      </SharedPageShell>
    )
  }

  if (!view) {
    return (
      <SharedPageShell signedIn={loader.signedIn}>
        <SharedUnavailable
          title="Article not available"
          description="This article may be private, unpublished, or removed."
          icon={<BookOpen size={22} />}
        />
      </SharedPageShell>
    )
  }

  return (
    <SharedPageShell signedIn={loader.signedIn}>
      <div className="mx-auto w-full max-w-[1280px] px-4 pb-16 pt-4 sm:px-6">
        {isOwner && (
          <div className="mb-4 flex items-center justify-end">
            <button
              type="button"
              onClick={openEditor}
              className="inline-flex items-center gap-1.5 rounded-xl border border-amber-400/40 bg-amber-400/15 px-3.5 py-2 text-xs font-extrabold text-white transition-all hover:scale-[1.02]"
            >
              <Edit3 size={14} />
              Edit article
            </button>
          </div>
        )}

        <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_300px]">
          <main className="min-w-0">
            <article className="overflow-hidden rounded-[26px] border border-[var(--ob-border)] bg-[var(--ob-surface)]">
              <div className="h-2 w-full bg-gradient-to-r from-amber-400 via-[#6366F1] to-[#EC4899]" />
              <div className="p-5 sm:p-8">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-lg border border-amber-400/40 bg-amber-400/15 px-2.5 py-1 font-mono text-[10px] font-black uppercase tracking-wider text-white">
                    Article
                  </span>
                  <span className="inline-flex items-center gap-1.5 font-mono text-[10px] text-white">
                    <Globe size={11} />
                    Public
                  </span>
                  <span className="font-mono text-[10px] text-white">
                    Updated {formatDateLabel(view.updatedAt)}
                  </span>
                </div>
                <h1 className="mt-3 break-words text-3xl font-black leading-tight tracking-tight text-white [font-family:var(--font-display)] sm:text-5xl">
                  {view.title || 'Untitled article'}
                </h1>
                <div className="mt-5 flex items-center gap-3">
                  <IdentityAvatar
                    userId={view.userId}
                    displayName={view.authorName || 'Kylrix user'}
                    username={view.authorHandle}
                    size={38}
                    borderRadius={12}
                  />
                  <div>
                    <p className="text-sm font-bold text-white">{view.authorName || 'Kylrix user'}</p>
                    {view.authorHandle && (
                      <p className="font-mono text-[10px] text-white">@{view.authorHandle}</p>
                    )}
                  </div>
                </div>
                {view.content ? (
                  <div className="mt-7 border-t border-[var(--ob-border)] pt-7">
                    <MarkdownContent
                      content={view.content}
                      className="break-words text-[16px] leading-8 text-white"
                    />
                  </div>
                ) : (
                  <p className="mt-7 border-t border-[var(--ob-border)] pt-7 text-sm leading-7 text-white">
                    This article has no opening content yet.
                  </p>
                )}
                {view.tags.length > 0 && (
                  <div className="mt-7 flex flex-wrap gap-1.5 border-t border-[var(--ob-border)] pt-5">
                    {view.tags.map((tag) => (
                      <span
                        key={tag}
                        className="rounded-full border border-[#6366F1]/30 bg-[#6366F1]/15 px-2.5 py-0.5 text-[11px] font-semibold text-white"
                      >
                        {tag}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </article>

            {effectiveChapters.length > 0 && (
              <div className="mt-6 flex gap-2 overflow-x-auto pb-2 lg:hidden [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                {effectiveChapters.map((chapter, index) => (
                  <button
                    key={chapter.chapterId}
                    type="button"
                    onClick={() => jumpToChapter(chapter.chapterId)}
                    className={`shrink-0 rounded-xl border px-3 py-2 text-xs font-bold ${
                      activeChapter === chapter.chapterId
                        ? 'border-amber-400/60 bg-amber-400/15 text-white'
                        : 'border-[var(--ob-border)] bg-[var(--ob-surface)] text-white'
                    }`}
                  >
                    {index + 1}. {chapter.label || chapter.title}
                  </button>
                ))}
              </div>
            )}

            {effectiveChapters.map((chapter, index) => (
              <section
                key={chapter.id}
                id={`chapter-${chapter.chapterId}`}
                data-chapter-id={chapter.chapterId}
                className="mt-6 scroll-mt-[112px] overflow-hidden rounded-[24px] border border-[var(--ob-border)] bg-[var(--ob-surface)]"
              >
                <div className="p-5 sm:p-7">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-lg border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-2.5 py-1 font-mono text-[10px] font-black uppercase tracking-wider text-white">
                      Chapter {index + 1}
                    </span>
                    {chapter.label && (
                      <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-white">
                        {chapter.label}
                      </span>
                    )}
                  </div>
                  <h2 className="mt-3 break-words text-2xl font-black leading-tight tracking-tight text-white [font-family:var(--font-display)] sm:text-3xl">
                    {chapter.title}
                  </h2>
                  {chapter.content ? (
                    <MarkdownContent
                      content={chapter.content}
                      className="mt-5 break-words text-[15px] leading-8 text-white"
                    />
                  ) : chapter.summary ? (
                    <p className="mt-4 text-sm leading-7 text-white">{chapter.summary}</p>
                  ) : null}
                </div>
              </section>
            ))}

            {effectiveChapters.length > 1 && (
              <div className="mt-6 flex items-center justify-between gap-3">
                <ChapterNavButton
                  chapters={effectiveChapters}
                  activeChapter={activeChapter}
                  direction={-1}
                  onJump={jumpToChapter}
                />
                <ChapterNavButton
                  chapters={effectiveChapters}
                  activeChapter={activeChapter}
                  direction={1}
                  onJump={jumpToChapter}
                />
              </div>
            )}
          </main>

          <aside className="hidden min-w-0 lg:block">
            <div className="sticky top-[112px] flex flex-col gap-4">
              {effectiveChapters.length > 0 && (
                <div className="rounded-[22px] border border-[var(--ob-border)] bg-[var(--ob-surface)] p-4">
                  <div className="flex items-center gap-2">
                    <BookOpen size={14} className="text-white" />
                    <h2 className="font-mono text-[10px] font-black uppercase tracking-[0.14em] text-white">
                      Chapters
                    </h2>
                  </div>
                  <nav className="mt-3 flex flex-col gap-1" aria-label="Article chapters">
                    {effectiveChapters.map((chapter, index) => {
                      const active = activeChapter === chapter.chapterId
                      return (
                        <button
                          key={chapter.chapterId}
                          type="button"
                          onClick={() => jumpToChapter(chapter.chapterId)}
                          aria-current={active ? 'location' : undefined}
                          className={`flex items-start gap-2.5 rounded-xl border px-3 py-2.5 text-left transition-colors ${
                            active
                              ? 'border-[var(--ob-primary)] bg-[var(--ob-surface-alt)]'
                              : 'border-[var(--ob-border)] bg-[var(--ob-canvas)] hover:border-[var(--ob-border-strong)]'
                          }`}
                        >
                          <span className="mt-0.5 font-mono text-[10px] font-black text-white">
                            {String(index + 1).padStart(2, '0')}
                          </span>
                          <span className="min-w-0">
                            <span className="block truncate text-xs font-bold text-white">
                              {chapter.label || chapter.title}
                            </span>
                            {chapter.summary && (
                              <span className="mt-0.5 line-clamp-2 block text-[10px] leading-snug text-white">
                                {chapter.summary}
                              </span>
                            )}
                          </span>
                        </button>
                      )
                    })}
                  </nav>
                </div>
              )}

              <div className="rounded-[22px] border border-[var(--ob-border)] bg-[var(--ob-surface)] p-4">
                <div className="flex items-center gap-2">
                  <UserRound size={14} className="text-white" />
                  <h2 className="font-mono text-[10px] font-black uppercase tracking-[0.14em] text-white">
                    Author
                  </h2>
                </div>
                <p className="mt-3 text-sm font-bold text-white">{view.authorName || 'Kylrix user'}</p>
                {view.authorHandle && (
                  <a
                    href={`/u/${view.authorHandle}`}
                    className="mt-1 inline-block font-mono text-[10px] text-white underline"
                  >
                    @{view.authorHandle}
                  </a>
                )}
              </div>
            </div>
          </aside>
        </div>
      </div>
    </SharedPageShell>
  )
}

function ChapterNavButton({
  chapters,
  activeChapter,
  direction,
  onJump,
}: {
  chapters: ArticleChapter[]
  activeChapter: string | null
  direction: -1 | 1
  onJump: (chapterId: string) => void
}) {
  const index = Math.max(
    0,
    chapters.findIndex((entry) => entry.chapterId === activeChapter),
  )
  const targetIndex = index + direction
  const target = chapters.at(targetIndex)
  if (!target) return <span />
  return (
    <button
      type="button"
      onClick={() => onJump(target.chapterId)}
      className="inline-flex max-w-[48%] items-center gap-2 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-3 py-2 text-left text-xs font-bold text-white transition-colors hover:border-[var(--ob-border-strong)]"
    >
      {direction === -1 && <ChevronLeft size={14} className="shrink-0" />}
      <span className="truncate">{target.label || target.title}</span>
      {direction === 1 && <ChevronRight size={14} className="shrink-0" />}
    </button>
  )
}
