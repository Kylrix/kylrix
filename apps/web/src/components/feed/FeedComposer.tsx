import { ulid } from '@kylrix/protocol'
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowUp,
  ChevronDown,
  Loader2,
  Newspaper,
  Paperclip,
  Rss,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react'
import { ObjectHistoryControls } from '../sidebar/ObjectHistoryControls'
import type { SidebarLayerApi } from '../sidebar/NativeSidebar'
import { useSidebarPanel } from '../sidebar/NativeSidebar'
import {
  SidebarClearButton,
  SidebarFrame,
  SidebarLabel,
  SidebarTitleField,
} from '../sidebar/SidebarChrome'
import { MarkdownEditor } from '../markdown/MarkdownEditor'
import { MarkdownContent } from '../markdown/MarkdownContent'
import { SettingsSwitch } from '../settings/SidebarChoiceField'
import { UpgradeSidebar } from '../settings/UpgradeSidebar'
import type { FeedAttachmentInput } from '../../lib/feed'
import {
  buildLocalFeedItem,
  buildPendingFeedItemUpdate,
  deleteLocalFeedItem,
  saveLocalFeedItem,
} from '../../lib/offline/feed-store'
import type { LocalFeedItem } from '../../lib/offline/feed-store'
import {
  buildLocalIdea,
  buildPendingIdeaUpdate,
  deleteLocalIdea,
  saveLocalIdea,
} from '../../lib/offline/idea-store'
import type { LocalIdea } from '../../lib/offline/idea-store'
import { readCacheSync } from '../../lib/offline/store'
import { cancelPending, enqueuePending } from '../../lib/local-first/queue'
import { nudgeSync } from '../../lib/local-first/sync'
import {
  readLocalCrudChatSync,
  writeLocalCrudChat,
} from '../../lib/local-first/crud-chat'
import { useCachedRows } from '../../lib/local-first/hooks'
import { useShellSession } from '../shell/ShellSessionProvider'
import { ObjectSessionActions } from '../sidebar/ObjectSessionActions'
import { getBillingStatus } from '../../server/billing'
import { draftFeedFromPrompt } from '../../server/feed-draft'
import { discardObjectAgentSessions } from '../../server/object-agent-sessions'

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

function derivePostTitle(body: string): string {
  return body.replace(/\s+/g, ' ').trim().slice(0, 120)
}

function feedDraftSignature(input: {
  isArticle: boolean
  title: string
  body: string
  category: string
  coverColor: string
  selected: Record<string, FeedAttachmentInput>
}): string {
  if (input.isArticle) {
    return JSON.stringify({
      title: input.title.trim().slice(0, 206),
      body: String(input.body),
    })
  }
  return JSON.stringify({
    title: input.title.trim().slice(0, 206),
    body: String(input.body),
    category: input.category,
    coverColor: input.coverColor,
    objects: Object.values(input.selected)
      .map((entry) => `${entry.entityKind}:${entry.entityId}`)
      .sort(),
  })
}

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
  const isArticle = mode === 'article'
  const accent = isArticle ? '#F59E0B' : '#6366F1'
  const Icon = isArticle ? Newspaper : Rss
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [category, setCategory] = useState('update')
  const [coverColor, setCoverColor] = useState<string>('#6366F1')
  const [selected, setSelected] = useState<Record<string, FeedAttachmentInput>>({})
  const [filter, setFilter] = useState('')
  const [panel, setPanel] = useState<'attach' | 'options' | null>(null)
  const [aiAllowed, setAiAllowed] = useState<boolean | null>(null)
  const [aiMode, setAiMode] = useState(true)
  const [upgradeOpen, setUpgradeOpen] = useState(false)
  const [aiPrompt, setAiPrompt] = useState('')
  const [aiBusy, setAiBusy] = useState(false)
  const [aiError, setAiError] = useState<string | null>(null)
  const [aiNote, setAiNote] = useState<string | null>(null)
  const [aiIssues, setAiIssues] = useState<string[]>([])
  const [aiReply, setAiReply] = useState<string | null>(null)
  const [aiMessages, setAiMessages] = useState<Array<{ role: 'user' | 'assistant'; text: string }>>([])
  const draftRef = useRef<LocalFeedItem | null>(null)
  const feedIdRef = useRef(ulid())
  const articleIdRef = useRef(ulid())
  const articleDraftRef = useRef<LocalIdea | null>(null)
  const aiUsedRef = useRef(false)
  const createdRef = useRef(false)
  const timerRef = useRef<number | null>(null)
  const dirtyRef = useRef(false)
  const lastSavedSignatureRef = useRef<string | null>(null)
  const valuesRef = useRef({
    title,
    body,
    category,
    coverColor,
    selected,
    mode,
    workspaceId,
  })
  valuesRef.current = {
    title,
    body,
    category,
    coverColor,
    selected,
    mode,
    workspaceId,
  }

  const ideaRows = useCachedRows<SourceRow>('ideas')
  const goalRows = useCachedRows<SourceRow>('goals')
  const eventRows = useCachedRows<SourceRow>('events')
  const formRows = useCachedRows<SourceRow>('forms')
  const flowRows = useCachedRows<SourceRow>('flows')
  const sessionRows = useCachedRows<SourceRow>('agent-sessions')

  useEffect(() => {
    let cancelled = false
    void getBillingStatus()
      .then((status) => {
        if (cancelled) return
        const paid = Boolean(status && (status.isPro || status.tier !== 'FREE'))
        setAiAllowed(paid)
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [])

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

  const resetFields = () => {
    setTitle('')
    setBody('')
    setCategory('update')
    setCoverColor('#6366F1')
    setSelected({})
    setFilter('')
    setPanel(null)
    setAiPrompt('')
    setAiError(null)
    setAiNote(null)
    setAiIssues([])
    setAiReply(null)
    setAiMessages([])
    setUpgradeOpen(false)
  }

  const restoreDraft = (row: Record<string, unknown>) => {
    if (timerRef.current) {
      window.clearTimeout(timerRef.current)
      timerRef.current = null
    }
    dirtyRef.current = false
    if (isArticle) {
      const local = row as unknown as LocalIdea
      const restoredTitle = local.title === 'Untitled article' ? '' : local.title ?? ''
      const restoredBody = local.content ?? ''
      articleDraftRef.current = local
      articleIdRef.current = local.id
      lastSavedSignatureRef.current = feedDraftSignature({
        isArticle: true,
        title: restoredTitle,
        body: restoredBody,
        category,
        coverColor,
        selected,
      })
      setTitle(restoredTitle)
      setBody(restoredBody)
      return
    }
    const local = row as unknown as LocalFeedItem
    const restoredBody = local.body ?? ''
    const derivedTitle = derivePostTitle(restoredBody)
    const autoTitle = !local.title.trim() || local.title === derivedTitle
    const restoredTitle = autoTitle ? '' : local.title
    const restoredSelected: Record<string, FeedAttachmentInput> = {}
    for (const entry of local.objects ?? []) {
      const key = `${entry.entityKind}:${entry.entityId}`
      restoredSelected[key] = {
        entityKind: entry.entityKind,
        entityId: entry.entityId,
        title: entry.title,
        summary: entry.summary ?? null,
        href: entry.href ?? null,
      }
    }
    const restoredCategory = local.category || 'update'
    const restoredColor = local.coverColor || '#6366F1'
    draftRef.current = local
    feedIdRef.current = local.id
    lastSavedSignatureRef.current = feedDraftSignature({
      isArticle: false,
      title: restoredTitle,
      body: restoredBody,
      category: restoredCategory,
      coverColor: restoredColor,
      selected: restoredSelected,
    })
    setTitle(restoredTitle)
    setBody(restoredBody)
    setCategory(restoredCategory)
    setCoverColor(restoredColor)
    setSelected(restoredSelected)
  }

  const discardDraft = () => {
    const activeArticle = mode === 'article'
    const draft = activeArticle ? articleDraftRef.current : draftRef.current
    const objectId = activeArticle ? articleIdRef.current : feedIdRef.current
    const aiUsed = aiUsedRef.current
    draftRef.current = null
    articleDraftRef.current = null
    if (timerRef.current) {
      window.clearTimeout(timerRef.current)
      timerRef.current = null
    }
    dirtyRef.current = false
    lastSavedSignatureRef.current = null
    createdRef.current = false
    if (draft) {
      void (async () => {
        if (activeArticle) {
          const synced = Boolean(
            readCacheSync<{ id: string }>('ideas')?.items.some((row) => row.id === draft.id),
          )
          await deleteLocalIdea(draft.id).catch(() => {})
          await cancelPending('idea', draft.id)
          if (synced) {
            await enqueuePending('idea', draft.id, 'delete')
            nudgeSync()
          }
        } else {
          const synced = Boolean(
            readCacheSync<{ id: string }>('feed')?.items.some((row) => row.id === draft.id),
          )
          await deleteLocalFeedItem(draft.id).catch(() => {})
          await cancelPending('feed', draft.id)
          if (synced) {
            await enqueuePending('feed', draft.id, 'delete')
            nudgeSync()
          }
        }
      })()
    }
    if (aiUsed) {
      void discardObjectAgentSessions({
        data: {
          targetType: activeArticle ? 'idea' : 'feed',
          targetId: objectId,
        },
      }).catch(() => undefined)
    }
    aiUsedRef.current = false
  }

  const clearAll = () => {
    discardDraft()
    resetFields()
    if (isArticle) articleIdRef.current = ulid()
    else feedIdRef.current = ulid()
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
    const saveSignature = feedDraftSignature({
      isArticle: article,
      title: v.title,
      body: v.body,
      category: v.category,
      coverColor: v.coverColor,
      selected: v.selected,
    })
    if (article) {
      const base =
        articleDraftRef.current ??
        buildLocalIdea({
          id: articleIdRef.current,
          title: v.title.trim() || 'Untitled article',
          content: v.body,
          workspaceId: v.workspaceId,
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
      const postTitle =
        v.title.trim().slice(0, 206) || derivePostTitle(v.body) || 'Untitled update'
      const base =
        draftRef.current ??
        buildLocalFeedItem({
          id: feedIdRef.current,
          body: v.body,
          title: postTitle,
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
              title: postTitle,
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
    if (
      feedDraftSignature({
        isArticle: valuesRef.current.mode === 'article',
        title: valuesRef.current.title,
        body: valuesRef.current.body,
        category: valuesRef.current.category,
        coverColor: valuesRef.current.coverColor,
        selected: valuesRef.current.selected,
      }) === saveSignature
    ) {
      lastSavedSignatureRef.current = saveSignature
      dirtyRef.current = false
    }
  }
  const persistRef = useRef(persistDraft)
  persistRef.current = persistDraft

  useEffect(() => {
    const article = mode === 'article'
    const hasContent = article ? Boolean(title.trim() || body.trim()) : Boolean(body.trim())
    if (!hasContent && !draftRef.current && !articleDraftRef.current) return
    const signature = feedDraftSignature({
      isArticle: article,
      title,
      body,
      category,
      coverColor,
      selected,
    })
    if (signature === lastSavedSignatureRef.current) return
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

  const toggleAiMode = (next: boolean) => {
    setAiMode(next)
    setAiError(null)
  }

  const sendAiPrompt = async () => {
    if (aiBusy) return
    const prompt = aiPrompt.trim()
    if (!prompt) return
    if (aiAllowed === false) {
      setAiError(null)
      setUpgradeOpen(true)
      return
    }
    setAiBusy(true)
    setAiError(null)
    const articleMode = mode === 'article'
    const objectId = articleMode ? articleIdRef.current : feedIdRef.current
    const chatKind = articleMode ? 'idea' : 'feed'
    const previousChat = readLocalCrudChatSync(chatKind, objectId)
    const fallbackTitle = articleMode
      ? valuesRef.current.title.trim() || 'Untitled article'
      : valuesRef.current.title.trim() ||
        derivePostTitle(valuesRef.current.body) ||
        'Untitled update'
    let optimisticStarted = false
    const restoreChatCache = async () => {
      if (!optimisticStarted) return
      await writeLocalCrudChat(chatKind, objectId, {
        title: previousChat?.title || fallbackTitle,
        messages: previousChat?.messages ?? [],
        updatedAt: previousChat?.updatedAt ?? new Date().toISOString(),
      }).catch(() => undefined)
    }
    try {
      let paid: boolean | null = aiAllowed
      if (paid === null) {
        const status = await getBillingStatus().catch(() => null)
        if (status) {
          paid = Boolean(status.isPro || status.tier !== 'FREE')
          setAiAllowed(paid)
        }
        if (paid === false) {
          setUpgradeOpen(true)
          return
        }
      }
      const current = valuesRef.current
      aiUsedRef.current = true
      optimisticStarted = true
      void writeLocalCrudChat(chatKind, objectId, {
        title: fallbackTitle,
        messages: [
          ...(previousChat?.messages ?? []),
          { role: 'user', content: prompt },
        ],
        updatedAt: new Date().toISOString(),
      }).catch(() => undefined)
      const result = await draftFeedFromPrompt({
        data: {
          prompt,
          mode: articleMode ? 'article' : 'post',
          workspaceId: articleMode ? current.workspaceId : null,
          objectId,
          currentDraft: {
            title: current.title,
            body: current.body,
            category: current.category,
            coverColor: current.coverColor,
          },
        },
      })
      if (result.provider !== 'ai') {
        const message =
          result.note ||
          result.assistantContent ||
          'AI drafting is unavailable right now. Your draft was kept unchanged; try again or edit manually.'
        setAiError(message)
        setAiNote(result.note || null)
        setAiIssues(result.issues)
        setAiReply(result.reply || null)
        setAiMessages((messages) =>
          [
            ...messages,
            { role: 'user' as const, text: prompt },
            { role: 'assistant' as const, text: message },
          ].slice(-6),
        )
        void writeLocalCrudChat(chatKind, objectId, {
          title: result.draft.title.trim() || fallbackTitle,
          messages: [
            ...(previousChat?.messages ?? []),
            { role: 'user', content: prompt },
            { role: 'assistant', content: result.assistantContent || message },
          ],
          updatedAt: new Date().toISOString(),
        }).catch(() => undefined)
        return
      }
      const nextTitle = result.draft.title.trim() || current.title.trim()
      setTitle(nextTitle)
      setBody(result.draft.body)
      if (!articleMode) {
        if (result.draft.category) setCategory(result.draft.category)
        if (result.draft.coverColor) setCoverColor(result.draft.coverColor)
      }
      setAiReply(result.reply)
      setAiNote(result.note)
      setAiIssues(result.issues)
      setAiMessages((messages) =>
        [
          ...messages,
          { role: 'user' as const, text: prompt },
          {
            role: 'assistant' as const,
            text: result.reply || result.note || (articleMode ? 'Updated the article.' : 'Updated the post.'),
          },
        ].slice(-6),
      )
      setAiPrompt('')
      const assistantLog =
        result.assistantContent ||
        result.reply ||
        result.note ||
        (articleMode ? 'Updated the article.' : 'Updated the post.')
      void writeLocalCrudChat(chatKind, objectId, {
        title: result.draft.title.trim() || fallbackTitle,
        messages: [
          ...(previousChat?.messages ?? []),
          { role: 'user', content: prompt },
          { role: 'assistant', content: assistantLog },
        ],
        updatedAt: new Date().toISOString(),
      }).catch(() => undefined)
    } catch (caught) {
      const message =
        caught instanceof Error
          ? caught.message
          : articleMode
            ? 'Could not update the article right now.'
            : 'Could not update the post right now.'
      if (
        /pro and teams|pro_plan_required|AI (?:post|article|feed) creation is available/i.test(
          message,
        )
      ) {
        await restoreChatCache()
        setAiAllowed(false)
        setUpgradeOpen(true)
        return
      }
      const errorText = message || 'AI drafting failed. Please try again.'
      setAiError(errorText)
      setAiNote(null)
      setAiIssues([])
      setAiReply(null)
      setAiMessages((messages) =>
        [
          ...messages,
          { role: 'user' as const, text: prompt },
          { role: 'assistant' as const, text: errorText },
        ].slice(-6),
      )
      void writeLocalCrudChat(chatKind, objectId, {
        title: fallbackTitle,
        messages: [
          ...(previousChat?.messages ?? []),
          { role: 'user', content: prompt },
          { role: 'assistant', content: errorText },
        ],
        updatedAt: new Date().toISOString(),
      }).catch(() => undefined)
    } finally {
      setAiBusy(false)
    }
  }

  const cancel = () => {
    api.close()
  }

  const selectedCount = Object.keys(selected).length
  const hasContent = isArticle
    ? Boolean(title.trim() || body.trim())
    : Boolean(body.trim())
  const hasPreviewContent = Boolean(title.trim() || body.trim())
  const previewTitle = isArticle
    ? title.trim() || 'Untitled article'
    : title.trim() || derivePostTitle(body) || 'Untitled update'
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
        <div className="flex items-center gap-1.5">
          <ObjectHistoryControls
            kind={isArticle ? 'idea' : 'feed'}
            id={isArticle ? articleIdRef.current : feedIdRef.current}
            current={isArticle ? articleDraftRef.current : draftRef.current}
            disabled={aiBusy}
            onRestored={restoreDraft}
          />
          <ObjectSessionActions
            kind={isArticle ? 'idea' : 'feed'}
            id={isArticle ? articleIdRef.current : feedIdRef.current}
            title={
              isArticle
                ? title.trim() || 'Untitled article'
                : title.trim() || derivePostTitle(body) || 'Untitled update'
            }
            workspaceId={workspaceId}
          />
          <SidebarClearButton onClick={clearAll} disabled={aiBusy} />
        </div>
      }
      footer={
        aiMode ? (
          <div className="flex flex-col gap-2.5">
            <div
              className={`flex items-end gap-2 rounded-2xl border bg-[var(--ob-canvas)] p-2 transition-colors ${
                aiError ? 'border-red-500/40' : 'border-[var(--ob-border)]'
              }`}
            >
              <textarea
                value={aiPrompt}
                onChange={(event) => setAiPrompt(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' && !event.shiftKey) {
                    event.preventDefault()
                    void sendAiPrompt()
                  }
                }}
                rows={1}
                maxLength={1_500}
                disabled={aiBusy}
                placeholder={
                  isArticle
                    ? 'Describe your article or ask for a change…'
                    : 'Describe your post or ask for a change…'
                }
                aria-label={isArticle ? 'AI article prompt' : 'AI post prompt'}
                className="max-h-24 min-h-[38px] flex-1 resize-none bg-transparent px-1.5 py-2 text-xs leading-5 text-white outline-none placeholder:text-white disabled:opacity-60"
              />
              <button
                type="button"
                onClick={() => void sendAiPrompt()}
                disabled={aiBusy || !aiPrompt.trim()}
                aria-label={isArticle ? 'Draft article with AI' : 'Draft post with AI'}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border text-white transition-all hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40"
                style={{ borderColor: accent, backgroundColor: accent }}
              >
                {aiBusy ? <Loader2 size={14} className="animate-spin" /> : <ArrowUp size={15} />}
              </button>
            </div>
            {aiError && <p className="text-[11px] leading-4 text-white">{aiError}</p>}
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <span className="font-mono text-[10px] text-white">
                {aiBusy
                  ? isArticle
                    ? 'Drafting article…'
                    : 'Drafting post…'
                  : isArticle
                    ? hasContent
                      ? 'Ready to publish'
                      : 'Describe it in a sentence'
                    : body.trim()
                      ? 'Ready to post'
                      : 'Describe it in a sentence'}
              </span>
              <span className="font-mono text-[10px] text-white">
                {hasContent ? 'Saved automatically' : 'Changes save automatically'}
              </span>
            </div>
          </div>
        ) : (
          <span className="font-mono text-[10px] text-white">
            {isArticle
              ? hasContent
                ? 'Saved automatically'
                : 'Changes save automatically'
              : body.trim()
                ? 'Saved automatically'
                : 'Write something to post'}
          </span>
        )
      }
    >
      <UpgradeSidebar
        open={upgradeOpen}
        onClose={() => setUpgradeOpen(false)}
        feature="feed"
      />
      <form
        onSubmit={(event) => {
          event.preventDefault()
        }}
        className="flex flex-col gap-4"
      >
        <div
          className={`flex items-center justify-between gap-3 rounded-2xl border p-3 ${
            isArticle
              ? 'border-[#F59E0B]/35 bg-[#F59E0B]/10'
              : 'border-[#6366F1]/35 bg-[#6366F1]/10'
          }`}
        >
          <div className="flex min-w-0 items-center gap-2.5">
            <span
              className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border text-white ${
                isArticle
                  ? 'border-[#F59E0B]/35 bg-[#F59E0B]/15'
                  : 'border-[#6366F1]/35 bg-[#6366F1]/15'
              }`}
            >
              <Sparkles size={14} />
            </span>
            <div className="min-w-0">
              <p className="text-xs font-bold text-white">Create with AI</p>
              <p className="mt-0.5 text-[11px] leading-5 text-white">
                {aiMode
                  ? `Describe the ${isArticle ? 'article' : 'post'}, then refine it with follow-up prompts.`
                  : 'Use the manual editor below.'}
              </p>
            </div>
          </div>
          <SettingsSwitch
            checked={aiMode}
            onChange={toggleAiMode}
            label="Create with AI"
          />
        </div>

        {aiMode ? (
          <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <SidebarLabel>Live preview</SidebarLabel>
              <span className="inline-flex items-center gap-1.5 font-mono text-[10px] text-white">
                {aiBusy && <Loader2 size={11} className="animate-spin" />}
                {aiBusy
                  ? 'Updating…'
                  : !isArticle && selectedCount > 0
                    ? `${selectedCount} attached`
                    : 'Draft preview'}
              </span>
            </div>

            <div className="rounded-[24px] border border-[var(--ob-border)] bg-[var(--ob-canvas)] p-3">
              {hasPreviewContent ? (
                <div className="ob-depth-card rounded-[20px] border border-[var(--ob-border)] bg-[var(--ob-surface)] p-4">
                  <div className="mb-2 flex flex-wrap items-center gap-1.5">
                    <span className="ob-depth-chip inline-flex items-center rounded-lg border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-2 py-0.5 font-mono text-[9px] font-bold tracking-wider text-white uppercase">
                      {isArticle ? 'Article' : 'Post'}
                    </span>
                    {!isArticle && (
                      <span
                        className="ob-depth-chip inline-flex items-center rounded-lg border px-2 py-0.5 font-mono text-[9px] font-bold tracking-wider text-white uppercase"
                        style={{
                          borderColor: `${coverColor}66`,
                          backgroundColor: `${coverColor}1a`,
                        }}
                      >
                        {category}
                      </span>
                    )}
                    {!isArticle && selectedCount > 0 && (
                      <span className="font-mono text-[9px] font-bold text-white">
                        {selectedCount} attached
                      </span>
                    )}
                  </div>
                  <h3 className="text-lg leading-tight font-black text-white [font-family:var(--font-display)]">
                    {previewTitle}
                  </h3>
                  {body.trim() ? (
                    <MarkdownContent content={body} className="mt-2 text-xs" />
                  ) : (
                    <p className="mt-1.5 text-xs leading-5 text-white">
                      Add details in the prompt bar and they will appear here.
                    </p>
                  )}
                  <p className="mt-4 flex items-center justify-center gap-1 border-t border-[var(--ob-border)] pt-3 font-mono text-[10px] text-white">
                    <Sparkles size={10} /> Live draft preview
                  </p>
                </div>
              ) : (
                <div className="flex flex-col items-center gap-2 px-4 py-10 text-center">
                  <span
                    className={`flex h-10 w-10 items-center justify-center rounded-2xl border text-white ${
                      isArticle
                        ? 'border-[#F59E0B]/35 bg-[#F59E0B]/15'
                        : 'border-[#6366F1]/35 bg-[#6366F1]/15'
                    }`}
                  >
                    <Sparkles size={18} />
                  </span>
                  <p className="text-sm font-bold text-white">
                    Your {isArticle ? 'article' : 'post'} will appear here
                  </p>
                  <p className="max-w-xs text-xs leading-5 text-white">
                    Describe the {isArticle ? 'article' : 'post'} you have in mind in the prompt
                    bar below. Every prompt updates this preview.
                  </p>
                </div>
              )}
            </div>

            {(aiMessages.length > 0 || aiNote || aiIssues.length > 0) && (
              <div className="flex flex-col gap-2 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] p-3">
                {aiMessages.slice(-4).map((message, index) => (
                  <p key={`${message.role}-${index}`} className="text-[11px] leading-5 text-white">
                    <span className="mr-1.5 font-mono text-[9px] font-bold tracking-wider text-white uppercase">
                      {message.role === 'user' ? 'You' : 'AI'}
                    </span>
                    {message.text}
                  </p>
                ))}
                {aiReply && aiMessages.length === 0 && (
                  <p className="text-[11px] leading-5 text-white">{aiReply}</p>
                )}
                {aiNote && (
                  <p className="border-t border-[var(--ob-border)] pt-2 text-[11px] leading-5 text-white">
                    {aiNote}
                  </p>
                )}
                {aiIssues.length > 0 && (
                  <ul className="flex flex-col gap-1 border-t border-[var(--ob-border)] pt-2">
                    {aiIssues.slice(0, 5).map((issue) => (
                      <li key={issue} className="text-[11px] leading-4 text-white">
                        • {issue}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            {aiError && (
              <p className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-white">
                {aiError}
              </p>
            )}
          </div>
        ) : (
          <>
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
          </>
        )}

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
    presentation: 'fullscreen',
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
