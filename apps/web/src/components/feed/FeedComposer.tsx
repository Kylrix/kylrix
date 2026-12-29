import { ulid } from '@kylrix/protocol'
import { useEffect, useMemo, useRef, useState } from 'react'
import { ChevronDown, Newspaper, Paperclip, Rss, SlidersHorizontal } from 'lucide-react'
import type { SidebarLayerApi } from '../sidebar/NativeSidebar'
import { useSidebarPanel } from '../sidebar/NativeSidebar'
import {
  SidebarFrame,
  SidebarLabel,
  SidebarTitleField,
} from '../sidebar/SidebarChrome'
import { MarkdownEditor } from '../markdown/MarkdownEditor'
import type { FeedAttachmentInput } from '../../lib/feed'
import { buildLocalFeedItem, buildPendingFeedItemUpdate, saveLocalFeedItem } from '../../lib/offline/feed-store'
import { buildLocalIdea, buildPendingIdeaUpdate, saveLocalIdea } from '../../lib/offline/idea-store'
import { enqueuePending } from '../../lib/local-first/queue'
import { nudgeSync } from '../../lib/local-first/sync'
import { useCachedRows } from '../../lib/local-first/hooks'
import { useShellSession } from '../shell/ShellSessionProvider'
import { ObjectSessionActions } from '../sidebar/ObjectSessionActions'

type FeedComposerMode = 'post' | 'article'

type SourceRow = {
  id: string
  title?: string
  name?: string
  content?: string
  description?: string
  summary?: string | null
  isEncrypted?: boolean
  isArticle?: boolean
}

type AttachmentOption = FeedAttachmentInput & { label: string; kindLabel: string }

const CATEGORY_OPTIONS = [
  { value: 'update', label: 'Update' },
  { value: 'idea', label: 'Idea' },
  { value: 'progress', label: 'Progress' },
  { value: 'release', label: 'Release' },
  { value: 'announcement', label: 'Announcement' },
]

const COVER_COLORS = ['#6366F1', '#EC4899', '#10B981', '#F59E0B', '#38BDF8', '#A855F7']

function FeedComposerContent({
  api,
  mode,
  workspaceId,
  onLocalCreated,
  onSwitchMode,
}: {
  api: SidebarLayerApi
  mode: FeedComposerMode
  workspaceId: string | null
  onLocalCreated?: (kind: 'feed' | 'article', id: string) => void
  onSwitchMode?: (mode: FeedComposerMode) => void
}) {
  const shell = useShellSession()
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [category, setCategory] = useState('update')
  const [coverColor, setCoverColor] = useState<string>('#6366F1')
  const [selected, setSelected] = useState<Record<string, FeedAttachmentInput>>({})
  const [filter, setFilter] = useState('')
  const [panel, setPanel] = useState<'attach' | 'options' | null>(null)
  const draftRef = useRef<ReturnType<typeof buildLocalFeedItem> | null>(null)
  const feedIdRef = useRef(ulid())
  const articleIdRef = useRef(ulid())
  const articleDraftRef = useRef<ReturnType<typeof buildLocalIdea> | null>(null)
  const createdRef = useRef(false)
  const timerRef = useRef<number | null>(null)
  const dirtyRef = useRef(false)
  const valuesRef = useRef({ title, body, category, coverColor, selected, mode })
  valuesRef.current = { title, body, category, coverColor, selected, mode }

  const ideaRows = useCachedRows<SourceRow>('ideas')
  const goalRows = useCachedRows<SourceRow>('goals')
  const eventRows = useCachedRows<SourceRow>('events')
  const formRows = useCachedRows<SourceRow>('forms')
  const flowRows = useCachedRows<SourceRow>('flows')
  const sessionRows = useCachedRows<SourceRow>('agent-sessions')

  const options = useMemo<AttachmentOption[]>(() => {
    const list: AttachmentOption[] = []
    for (const row of ideaRows) {
      if (row.isEncrypted || !row.id) continue
      list.push({
        label: row.title || 'Untitled idea',
        kindLabel: row.isArticle ? 'Article' : 'Idea',
        entityKind: 'idea',
        entityId: row.id,
        title: row.title || 'Untitled idea',
        summary: row.summary ?? null,
        href: row.isArticle ? `/article/${row.id}` : `/idea/${row.id}`,
      })
    }
    for (const row of goalRows) {
      if (!row.id) continue
      list.push({
        label: row.title || 'Untitled goal',
        kindLabel: 'Goal',
        entityKind: 'goal',
        entityId: row.id,
        title: row.title || 'Untitled goal',
        summary: row.description?.slice(0, 180) ?? null,
        href: `/goal/${row.id}`,
      })
    }
    for (const row of eventRows) {
      if (!row.id) continue
      list.push({
        label: row.title || 'Untitled event',
        kindLabel: 'Event',
        entityKind: 'event',
        entityId: row.id,
        title: row.title || 'Untitled event',
        summary: row.description?.slice(0, 180) ?? null,
        href: `/events/${row.id}`,
      })
    }
    for (const row of formRows) {
      if (!row.id) continue
      list.push({
        label: row.title || 'Untitled form',
        kindLabel: 'Form',
        entityKind: 'form',
        entityId: row.id,
        title: row.title || 'Untitled form',
        summary: row.description?.slice(0, 180) ?? null,
        href: `/form/${row.id}`,
      })
    }
    for (const row of flowRows) {
      if (!row.id) continue
      list.push({
        label: row.name || 'Untitled flow',
        kindLabel: 'Flow',
        entityKind: 'flow',
        entityId: row.id,
        title: row.name || 'Untitled flow',
        summary: row.description?.slice(0, 180) ?? null,
        href: `/flow/${row.id}`,
      })
    }
    for (const row of sessionRows) {
      if (!row.id) continue
      list.push({
        label: row.name || row.title || 'Agent session',
        kindLabel: 'Session',
        entityKind: 'agent_session',
        entityId: row.id,
        title: row.name || row.title || 'Agent session',
        summary: null,
        href: `/agents/${row.id}`,
      })
    }
    const query = filter.trim().toLowerCase()
    return list
      .filter((option) => {
        if (!query) return true
        return `${option.label} ${option.kindLabel}`.toLowerCase().includes(query)
      })
      .slice(0, 60)
  }, [ideaRows, goalRows, eventRows, formRows, flowRows, sessionRows, filter])

  const toggleAttachment = (option: AttachmentOption) => {
    setSelected((current) => {
      const key = `${option.entityKind}:${option.entityId}`
      if (Object.prototype.hasOwnProperty.call(current, key)) {
        const next = { ...current }
        delete next[key]
        return next
      }
      return {
        ...current,
        [key]: {
          entityKind: option.entityKind,
          entityId: option.entityId,
          title: option.title,
          summary: option.summary ?? null,
          href: option.href ?? null,
        },
      }
    })
  }

  const persistDraft = async (typing = true) => {
    const v = valuesRef.current
    const article = v.mode === 'article'
    const hasContent = article
      ? Boolean(v.title.trim() || v.body.trim())
      : Boolean(v.body.trim())
    if (!hasContent || !shell.user?.id) {
      dirtyRef.current = false
      return
    }
    if (article) {
      const base =
        articleDraftRef.current ??
        buildLocalIdea({
          id: articleIdRef.current,
          title: v.title.trim() || 'Untitled article',
          content: v.body,
          workspaceId,
          isArticle: true,
          isPublished: true,
        })
      const saved =
        base === articleDraftRef.current
          ? buildPendingIdeaUpdate(base, {
              title: v.title.trim() || 'Untitled article',
              content: v.body,
              isArticle: true,
              isPublished: true,
            })
          : base
      articleDraftRef.current = saved
      await saveLocalIdea(saved)
      await enqueuePending('idea', saved.id, 'upsert', { typing })
      nudgeSync({ typing })
      if (!createdRef.current) {
        createdRef.current = true
        onLocalCreated?.('article', saved.id)
      }
    } else {
      const base =
        draftRef.current ??
        buildLocalFeedItem({
          id: feedIdRef.current,
          body: v.body,
          title: v.body.replace(/\s+/g, ' ').trim().slice(0, 120) || 'Untitled update',
          category: v.category,
          coverColor: v.coverColor,
          objects: Object.values(v.selected),
          userId: shell.user.id,
          actorName: shell.user.name,
          actorHandle: shell.user.username ?? null,
          actorAvatarUrl: shell.user.image ?? null,
        })
      const saved =
        base === draftRef.current
          ? buildPendingFeedItemUpdate(base, {
              title: v.body.replace(/\s+/g, ' ').trim().slice(0, 120) || 'Untitled update',
              body: v.body,
              category: v.category,
              coverColor: v.coverColor,
              objects: Object.values(v.selected),
            })
          : base
      draftRef.current = saved
      await saveLocalFeedItem(saved)
      await enqueuePending('feed', saved.id, 'upsert', { typing })
      nudgeSync({ typing })
      if (!createdRef.current) {
        createdRef.current = true
        onLocalCreated?.('feed', saved.id)
      }
    }
    dirtyRef.current = false
  }
  const persistRef = useRef(persistDraft)
  persistRef.current = persistDraft

  useEffect(() => {
    const article = mode === 'article'
    const hasContent = article ? Boolean(title.trim() || body.trim()) : Boolean(body.trim())
    if (!hasContent && !draftRef.current && !articleDraftRef.current) return
    dirtyRef.current = true
    if (timerRef.current) window.clearTimeout(timerRef.current)
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null
      void persistRef.current()
    }, 200)
    return () => {
      if (timerRef.current) {
        window.clearTimeout(timerRef.current)
        timerRef.current = null
      }
    }
  }, [title, body, category, coverColor, selected, mode])

  useEffect(() => {
    return () => {
      if (timerRef.current) {
        window.clearTimeout(timerRef.current)
        timerRef.current = null
      }
      if (dirtyRef.current) void persistRef.current(false)
    }
  }, [])

  const cancel = () => {
    api.close()
  }

  const isArticle = mode === 'article'
  const accent = isArticle ? '#F59E0B' : '#6366F1'
  const Icon = isArticle ? Newspaper : Rss
  const selectedCount = Object.keys(selected).length
  const togglePanel = (next: 'attach' | 'options') => {
    setPanel((current) => (current === next ? null : next))
  }

  return (
    <SidebarFrame
      icon={<Icon size={15} />}
      accent={accent}
      title={isArticle ? 'New Article' : 'New Post'}
      subtitle={isArticle ? 'Public · A long-form idea with optional chapters' : 'Public'}
      onClose={cancel}
      headerActions={
        <ObjectSessionActions
          kind={isArticle ? 'idea' : 'feed'}
          id={isArticle ? articleIdRef.current : feedIdRef.current}
          title={
            isArticle
              ? title.trim() || 'Untitled article'
              : body.replace(/\s+/g, ' ').trim().slice(0, 120) || 'Untitled update'
          }
          workspaceId={workspaceId}
        />
      }
      footer={
        <span className="font-mono text-[10px] text-white">
          {isArticle
            ? title.trim() || body.trim()
              ? 'Saved automatically'
              : 'Changes save automatically'
            : body.trim()
              ? 'Saved automatically'
              : 'Write something to post'}
        </span>
      }
    >
      <form
        onSubmit={(event) => {
          event.preventDefault()
        }}
        className="flex flex-col gap-4"
      >
        {isArticle && (
          <SidebarTitleField
            value={title}
            onChange={setTitle}
            maxLength={206}
            placeholder="Article title…"
            label="Article Title"
          />
        )}

        <div className="flex flex-col gap-2">
          {isArticle && <SidebarLabel>Article content</SidebarLabel>}
          <div className="rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-4 py-2 transition-colors focus-within:border-[#6366F1]/50">
            <MarkdownEditor
              value={body}
              onChange={setBody}
              placeholder={
                isArticle
                  ? 'Write the opening of your article. Add chapters after publishing…'
                  : 'Write a post…'
              }
              minHeight={isArticle ? 360 : 180}
              autoFocus
            />
          </div>
        </div>

        {!isArticle && (
          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => togglePanel('attach')}
                aria-expanded={panel === 'attach'}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-[11px] font-bold text-white transition-colors ${
                  panel === 'attach'
                    ? 'border-[var(--ob-border)] bg-[var(--ob-surface)]'
                    : 'border-[var(--ob-border)] bg-[var(--ob-canvas)] hover:border-[var(--ob-border-strong)]'
                }`}
              >
                <Paperclip size={13} />
                <span>Attach</span>
                {selectedCount > 0 && (
                  <span className="rounded-md bg-[#6366F1]/25 px-1.5 py-0.5 font-mono text-[9px] font-black">
                    {selectedCount}
                  </span>
                )}
                <ChevronDown
                  size={12}
                  className={`transition-transform ${panel === 'attach' ? 'rotate-180' : ''}`}
                />
              </button>
              <button
                type="button"
                onClick={() => togglePanel('options')}
                aria-expanded={panel === 'options'}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-[11px] font-bold text-white transition-colors ${
                  panel === 'options'
                    ? 'border-[var(--ob-border)] bg-[var(--ob-surface)]'
                    : 'border-[var(--ob-border)] bg-[var(--ob-canvas)] hover:border-[var(--ob-border-strong)]'
                }`}
              >
                <SlidersHorizontal size={13} />
                <span>Options</span>
                <ChevronDown
                  size={12}
                  className={`transition-transform ${panel === 'options' ? 'rotate-180' : ''}`}
                />
              </button>
              {onSwitchMode && (
                <button
                  type="button"
                  onClick={() => onSwitchMode('article')}
                  className="ml-auto inline-flex items-center gap-1.5 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-2.5 py-2 text-[11px] font-bold text-white transition-colors hover:border-[var(--ob-border-strong)] hover:bg-[var(--ob-surface-alt)]"
                >
                  <Newspaper size={13} />
                  <span>Write article</span>
                </button>
              )}
            </div>

            {panel === 'options' && (
              <div className="grid gap-4 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] p-4 sm:grid-cols-2">
                <div>
                  <SidebarLabel>Category</SidebarLabel>
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {CATEGORY_OPTIONS.map((option) => (
                      <button
                        key={option.value}
                        type="button"
                        onClick={() => setCategory(option.value)}
                        className={`rounded-lg border px-2.5 py-1 font-mono text-[10px] font-black uppercase tracking-wider transition-colors ${
                          category === option.value
                            ? 'border-[#6366F1]/60 bg-[#6366F1]/20 text-white'
                            : 'border-[var(--ob-border)] bg-[var(--ob-surface)] text-white hover:border-[var(--ob-border-strong)]'
                        }`}
                      >
                        {option.label}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <SidebarLabel>Accent</SidebarLabel>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {COVER_COLORS.map((color) => (
                      <button
                        key={color}
                        type="button"
                        aria-label={`Use accent ${color}`}
                        onClick={() => setCoverColor(color)}
                        className={`h-7 w-7 rounded-full border-2 transition-transform active:scale-90 ${
                          coverColor === color ? 'scale-110 border-white' : 'border-transparent'
                        }`}
                        style={{ backgroundColor: color }}
                      />
                    ))}
                  </div>
                </div>
              </div>
            )}

            {panel === 'attach' && (
              <div className="flex flex-col gap-3 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] p-4">
                <div className="flex items-center justify-between gap-2">
                  <SidebarLabel>Attach an article, idea, goal…</SidebarLabel>
                  <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-white">
                    {selectedCount} selected
                  </span>
                </div>
                <input
                  value={filter}
                  onChange={(event) => setFilter(event.target.value)}
                  placeholder="Filter your ideas, goals, forms…"
                  className="w-full rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-3 py-2 text-xs text-white outline-none placeholder:text-white focus:border-[var(--ob-border-strong)]"
                />
                <div className="max-h-[260px] overflow-y-auto rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)]">
                  {options.length === 0 ? (
                    <p className="p-4 text-center text-xs text-white">
                      No cached objects available yet. Open Ideas, Goals, or Forms once and they will appear here.
                    </p>
                  ) : (
                    <div className="divide-y divide-white/10">
                      {options.map((option) => {
                        const key = `${option.entityKind}:${option.entityId}`
                        const active = Boolean(selected[key])
                        return (
                          <button
                            key={key}
                            type="button"
                            onClick={() => toggleAttachment(option)}
                            className={`flex w-full items-center gap-3 px-3 py-2.5 text-left transition-colors ${
                              active ? 'bg-[#6366F1]/15' : 'hover:bg-white/[0.04]'
                            }`}
                          >
                            <span className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                              active ? 'border-[#6366F1] bg-[#6366F1]' : 'border-[var(--ob-border)]'
                            }`}>
                              {active ? <span className="h-1.5 w-1.5 rounded-full bg-white" /> : null}
                            </span>
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-xs font-bold text-white">{option.label}</span>
                              <span className="block font-mono text-[9px] uppercase tracking-wider text-white">
                                {option.kindLabel}
                              </span>
                            </span>
                          </button>
                        )
                      })}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {isArticle && onSwitchMode && (
          <button
            type="button"
            onClick={() => onSwitchMode('post')}
            className="inline-flex w-fit items-center gap-1.5 rounded-xl px-1 py-1 text-[11px] font-bold text-white transition-colors hover:text-white"
          >
            <Rss size={13} />
            <span>Write a post instead</span>
          </button>
        )}

      </form>
    </SidebarFrame>
  )
}

export function FeedComposer({
  open,
  mode,
  onClose,
  workspaceId,
  onLocalCreated,
  onSwitchMode,
}: {
  open: boolean
  mode: FeedComposerMode
  onClose: () => void
  workspaceId: string | null
  onLocalCreated?: (kind: 'feed' | 'article', id: string) => void
  onSwitchMode?: (mode: FeedComposerMode) => void
}) {
  useSidebarPanel(open, {
    key: mode === 'article' ? 'feed-article-composer' : 'feed-post-composer',
    width: mode === 'article' ? 640 : 560,
    presentation: 'bottom',
    mobileHeight: 94,
    onClose,
    render: (api) => (
      <FeedComposerContent
        api={api}
        mode={mode}
        workspaceId={workspaceId}
        onLocalCreated={onLocalCreated}
        onSwitchMode={onSwitchMode}
      />
    ),
  })
  return null
}
