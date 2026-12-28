import { ulid } from '@kylrix/protocol'
import { useEffect, useRef, useState } from 'react'
import {
  ArrowUp,
  FileText,
  Globe,
  Loader2,
  Lock,
  Plus,
  Sparkles,
  Tag as TagIcon,
  X,
} from 'lucide-react'
import { ObjectHistoryControls } from '../sidebar/ObjectHistoryControls'
import type { SidebarLayerApi } from '../sidebar/NativeSidebar'
import { useSidebarPanel } from '../sidebar/NativeSidebar'
import { ObjectSessionActions } from '../sidebar/ObjectSessionActions'
import {
  SidebarClearButton,
  SidebarFrame,
  SidebarLabel,
  SidebarTitleField,
} from '../sidebar/SidebarChrome'
import { TITLE_LIMITS, deriveAutoTitle, useAutoTitle } from '../sidebar/useAutoTitle'
import { MarkdownEditor } from '../markdown/MarkdownEditor'
import { MarkdownContent } from '../markdown/MarkdownContent'
import { SettingsSwitch } from '../settings/SidebarChoiceField'
import { UpgradeSidebar } from '../settings/UpgradeSidebar'
import { useTagDrawer } from '../sidebar/TagDrawer'
import type { Idea } from '../../server/ideas'
import { getBillingStatus } from '../../server/billing'
import { draftIdeaFromPrompt } from '../../server/idea-draft'
import { discardObjectAgentSessions } from '../../server/object-agent-sessions'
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

function ideaDraftSignature(input: {
  title: string
  content: string
  tags: string[]
  isPublic: boolean
}): string {
  return JSON.stringify({
    title: input.title.trim().slice(0, TITLE_LIMITS.idea),
    content: String(input.content),
    tags: input.tags,
    isPublic: Boolean(input.isPublic),
  })
}

function wordCount(text: string): number {
  const trimmed = text.trim()
  return trimmed ? trimmed.split(/\s+/).length : 0
}

function IdeaComposerContent({
  api,
  workspaceId,
}: {
  api: SidebarLayerApi
  workspaceId: string | null
}) {
  const [content, setContent] = useState('')
  const { title, isManual, setTitle, resetTitle } = useAutoTitle(
    content,
    TITLE_LIMITS.idea,
  )
  const [tags, setTags] = useState<string[]>([])
  const [isPublic, setIsPublic] = useState(false)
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
  const openTagPicker = useTagDrawer({
    value: tags,
    onChange: setTags,
    accent: '#EC4899',
  })

  const draftRef = useRef<LocalIdea | null>(null)
  const draftObjectIdRef = useRef(ulid())
  const aiUsedRef = useRef(false)
  const timerRef = useRef<number | null>(null)
  const dirtyRef = useRef(false)
  const lastSavedSignatureRef = useRef<string | null>(null)
  const valuesRef = useRef({ title, content, tags, isPublic, workspaceId })
  valuesRef.current = { title, content, tags, isPublic, workspaceId }

  useEffect(() => {
    try {
      const prefill = window.localStorage.getItem('kylrix:draft:prefill')
      if (!prefill) return
      window.localStorage.removeItem('kylrix:draft:prefill')
      setContent(prefill)
    } catch {
      /* storage unavailable */
    }
  }, [])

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

  const resetFields = () => {
    resetTitle()
    setContent('')
    setTags([])
    setIsPublic(false)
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
    const local = row as unknown as LocalIdea
    const restoredTags = Array.isArray(local.tags) ? local.tags : []
    const derivedTitle = deriveAutoTitle(local.content, TITLE_LIMITS.idea)
    const blankDraft =
      !local.content.trim() && (!local.title.trim() || local.title === 'Untitled')
    const autoTitle =
      blankDraft || !local.title.trim() || local.title === derivedTitle
    const restoredTitle = autoTitle ? derivedTitle : local.title
    draftRef.current = local
    draftObjectIdRef.current = local.id
    lastSavedSignatureRef.current = ideaDraftSignature({
      title: restoredTitle,
      content: local.content,
      tags: restoredTags,
      isPublic: Boolean(local.isPublic),
    })
    if (autoTitle) {
      resetTitle()
    } else {
      setTitle(local.title)
    }
    setContent(local.content)
    setTags(restoredTags)
    setIsPublic(Boolean(local.isPublic))
  }

  const discardDraft = () => {
    const draft = draftRef.current
    const objectId = draftObjectIdRef.current
    const aiUsed = aiUsedRef.current
    draftRef.current = null
    if (timerRef.current) {
      window.clearTimeout(timerRef.current)
      timerRef.current = null
    }
    if (draft) {
      void (async () => {
        const synced = Boolean(
          readCacheSync<Idea>('ideas')?.items.some((row) => row.id === draft.id),
        )
        await deleteLocalIdea(draft.id).catch(() => {})
        await cancelPending('idea', draft.id)
        if (synced) {
          await enqueuePending('idea', draft.id, 'delete')
          nudgeSync()
        }
      })()
    }
    if (aiUsed) {
      void discardObjectAgentSessions({
        data: { targetType: 'idea', targetId: objectId },
      }).catch(() => undefined)
    }
    aiUsedRef.current = false
    dirtyRef.current = false
    lastSavedSignatureRef.current = null
  }

  const clearAll = () => {
    discardDraft()
    resetFields()
    draftObjectIdRef.current = ulid()
  }

  const persistDraft = async (typing = true): Promise<LocalIdea | null> => {
    const v = valuesRef.current
    const existing = draftRef.current
    const hasContent = Boolean(v.title.trim() || v.content.trim())
    if (!hasContent && !existing) {
      dirtyRef.current = false
      return null
    }
    const saveSignature = ideaDraftSignature(v)
    const base =
      existing ??
      buildLocalIdea({
        id: draftObjectIdRef.current,
        title: '',
        content: '',
        tags: [],
        isPublic: false,
        workspaceId: v.workspaceId,
      })
    const draft = buildPendingIdeaUpdate(base, {
      title: v.title.trim().slice(0, TITLE_LIMITS.idea) || 'Untitled',
      content: String(v.content),
      tags: v.tags,
      isPublic: v.isPublic,
    })
    draft.workspaceId = v.workspaceId
    draftRef.current = draft
    await saveLocalIdea(draft)
    if (hasContent) {
      await enqueuePending('idea', draft.id, 'upsert', { typing })
      nudgeSync({ typing })
    } else {
      await cancelPending('idea', draft.id)
    }
    if (ideaDraftSignature(valuesRef.current) === saveSignature) {
      lastSavedSignatureRef.current = saveSignature
      dirtyRef.current = false
    }
    return draft
  }
  const persistRef = useRef(persistDraft)
  persistRef.current = persistDraft

  useEffect(() => {
    const v = valuesRef.current
    const hasContent = Boolean(v.title.trim() || v.content.trim())
    if (!hasContent && !draftRef.current) return
    const signature = ideaDraftSignature(v)
    if (signature === lastSavedSignatureRef.current) return
    dirtyRef.current = true
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null
      void persistRef.current()
    }, 180)
    return () => {
      if (timerRef.current) {
        window.clearTimeout(timerRef.current)
        timerRef.current = null
      }
    }
  }, [title, content, tags, isPublic])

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
    const objectId = draftObjectIdRef.current
    const previousChat = readLocalCrudChatSync('idea', objectId)
    const fallbackTitle = valuesRef.current.title.trim() || 'Untitled idea'
    let optimisticStarted = false
    const restoreChatCache = async () => {
      if (!optimisticStarted) return
      await writeLocalCrudChat('idea', objectId, {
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
      void writeLocalCrudChat('idea', objectId, {
        title: fallbackTitle,
        messages: [
          ...(previousChat?.messages ?? []),
          { role: 'user', content: prompt },
        ],
        updatedAt: new Date().toISOString(),
      }).catch(() => undefined)
      const result = await draftIdeaFromPrompt({
        data: {
          prompt,
          workspaceId: current.workspaceId,
          objectId,
          currentDraft: {
            title: current.title,
            content: current.content,
            tags: current.tags,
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
        void writeLocalCrudChat('idea', objectId, {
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
      if (nextTitle) setTitle(nextTitle)
      else resetTitle()
      setContent(result.draft.content)
      setTags(Array.isArray(result.draft.tags) ? result.draft.tags : [])
      setAiReply(result.reply)
      setAiNote(result.note)
      setAiIssues(result.issues)
      setAiMessages((messages) =>
        [
          ...messages,
          { role: 'user' as const, text: prompt },
          {
            role: 'assistant' as const,
            text: result.reply || result.note || 'Updated the idea.',
          },
        ].slice(-6),
      )
      setAiPrompt('')
      const assistantLog =
        result.assistantContent || result.reply || result.note || 'Updated the idea.'
      void writeLocalCrudChat('idea', objectId, {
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
        caught instanceof Error ? caught.message : 'Could not update the idea right now.'
      if (/pro and teams|pro_plan_required|AI idea creation is available/i.test(message)) {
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
      void writeLocalCrudChat('idea', objectId, {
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

  const hasContent = Boolean(title.trim() || content.trim())
  const words = wordCount(content)
  const removeTag = (tag: string) =>
    setTags((current) => current.filter((entry) => entry !== tag))

  return (
    <SidebarFrame
      icon={<FileText size={15} />}
      accent="#EC4899"
      title="New Idea"
      subtitle="Capture the thought before it fades"
      onClose={() => api.close()}
      headerActions={
        <div className="flex items-center gap-1.5">
          <ObjectHistoryControls
            kind="idea"
            id={draftObjectIdRef.current}
            current={draftRef.current}
            disabled={aiBusy}
            onRestored={restoreDraft}
          />
          <ObjectSessionActions
            kind="idea"
            id={draftObjectIdRef.current}
            title={title.trim() || 'Untitled idea'}
            workspaceId={valuesRef.current.workspaceId}
          />
          <SidebarClearButton onClick={clearAll} disabled={aiBusy} />
        </div>
      }
      footer={
        aiMode ? (
          <div className="flex flex-col gap-2.5">
            <div
              className={`flex items-end gap-2 rounded-2xl border bg-[var(--ob-canvas)] p-2 transition-colors ${
                aiError
                  ? 'border-red-500/40'
                  : 'border-[var(--ob-border)] focus-within:border-[#EC4899]/60'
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
                placeholder="Describe your idea or ask for a change…"
                aria-label="AI idea prompt"
                className="max-h-24 min-h-[38px] flex-1 resize-none bg-transparent px-1.5 py-2 text-xs leading-5 text-white outline-none placeholder:text-white disabled:opacity-60"
              />
              <button
                type="button"
                onClick={() => void sendAiPrompt()}
                disabled={aiBusy || !aiPrompt.trim()}
                aria-label="Draft idea with AI"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#EC4899] bg-[#EC4899] text-white transition-all hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40"
              >
                {aiBusy ? <Loader2 size={14} className="animate-spin" /> : <ArrowUp size={15} />}
              </button>
            </div>
            {aiError && <p className="text-[11px] leading-4 text-white">{aiError}</p>}
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <span className="font-mono text-[10px] text-white">
                {aiBusy
                  ? 'Drafting idea…'
                  : words > 0
                    ? `${words} ${words === 1 ? 'word' : 'words'}`
                    : 'Describe it in a sentence'}
              </span>
              <span className="font-mono text-[10px] text-white">
                {hasContent ? 'Saved automatically' : 'Changes save automatically'}
              </span>
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <span className="font-mono text-[10px] text-white">
              {words > 0 ? `${words} ${words === 1 ? 'word' : 'words'}` : 'Start writing'}
            </span>
            <span className="font-mono text-[10px] text-white">
              {hasContent ? 'Saved automatically' : 'Changes save automatically'}
            </span>
          </div>
        )
      }
    >
      <UpgradeSidebar
        open={upgradeOpen}
        onClose={() => setUpgradeOpen(false)}
        feature="idea"
      />
      <form
        onSubmit={(event) => {
          event.preventDefault()
        }}
        className="flex flex-col gap-4"
      >
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-[#EC4899]/35 bg-[#EC4899]/10 p-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-[#EC4899]/35 bg-[#EC4899]/15 text-white">
              <Sparkles size={14} />
            </span>
            <div className="min-w-0">
              <p className="text-xs font-bold text-white">Create with AI</p>
              <p className="mt-0.5 text-[11px] leading-5 text-white">
                {aiMode
                  ? 'Describe the idea, then refine it with follow-up prompts.'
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
                  : tags.length > 0
                    ? `${tags.length} ${tags.length === 1 ? 'tag' : 'tags'}`
                    : 'Draft preview'}
              </span>
            </div>

            <div className="rounded-[24px] border border-[var(--ob-border)] bg-[var(--ob-canvas)] p-3">
              {title.trim() || content.trim() || tags.length > 0 ? (
                <div className="ob-depth-card rounded-[20px] border border-[var(--ob-border)] bg-[var(--ob-surface)] p-4">
                  <div className="mb-2 flex flex-wrap items-center gap-1.5">
                    <span className="ob-depth-chip inline-flex items-center rounded-lg border border-white/15 bg-[var(--ob-canvas)] px-2 py-0.5 font-mono text-[9px] font-bold tracking-wider text-white uppercase">
                      Idea
                    </span>
                    {tags.slice(0, 3).map((tag) => (
                      <span
                        key={tag}
                        className="ob-depth-chip inline-flex items-center rounded-lg border border-[#EC4899]/35 bg-[#EC4899]/10 px-2 py-0.5 font-mono text-[9px] font-bold tracking-wider text-white uppercase"
                      >
                        {tag}
                      </span>
                    ))}
                    {tags.length > 3 && (
                      <span className="font-mono text-[9px] font-bold text-white">
                        +{tags.length - 3}
                      </span>
                    )}
                  </div>
                  <h3 className="text-lg leading-tight font-black text-white [font-family:var(--font-display)]">
                    {title.trim() || 'Untitled idea'}
                  </h3>
                  {content.trim() ? (
                    <MarkdownContent content={content} className="mt-2 text-xs" />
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
                  <span className="flex h-10 w-10 items-center justify-center rounded-2xl border border-[#EC4899]/35 bg-[#EC4899]/15 text-white">
                    <Sparkles size={18} />
                  </span>
                  <p className="text-sm font-bold text-white">Your idea will appear here</p>
                  <p className="max-w-xs text-xs leading-5 text-white">
                    Describe the idea you have in mind in the prompt bar below. Every prompt
                    updates this preview and adds useful tags.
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
            <SidebarTitleField
              value={title}
              onChange={setTitle}
              maxLength={TITLE_LIMITS.idea}
              placeholder="Give it a short, clear title…"
              label="Title"
              auto={!isManual}
            />

            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2">
                <SidebarLabel>Content</SidebarLabel>
                <span className="font-mono text-[10px] text-white">
                  {words > 0 ? `${words} ${words === 1 ? 'word' : 'words'}` : 'Markdown'}
                </span>
              </div>
              <div className="rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-4 py-2 transition-colors focus-within:border-[#EC4899]/50">
                <MarkdownEditor
                  value={content}
                  onChange={setContent}
                  placeholder="Write it down before it disappears…"
                  minHeight={240}
                  autoFocus
                />
              </div>
            </div>
          </>
        )}

        <div className="flex flex-col gap-3 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] p-4">
          <div className="flex items-center justify-between gap-2">
            <SidebarLabel>Tags</SidebarLabel>
            <button
              type="button"
              onClick={openTagPicker}
              className="flex items-center gap-1 rounded-lg border border-[var(--ob-border)] bg-[var(--ob-surface)] px-2.5 py-1.5 font-mono text-[10px] font-bold tracking-wider text-white uppercase transition-colors hover:border-[#EC4899]/50"
            >
              <Plus size={12} />
              <span>{tags.length > 0 ? 'Edit tags' : 'Add tag'}</span>
            </button>
          </div>
          {tags.length > 0 ? (
            <div className="flex flex-wrap items-center gap-1.5">
              {tags.map((tag) => (
                <button
                  key={tag}
                  type="button"
                  onClick={() => removeTag(tag)}
                  title={`Remove ${tag}`}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#EC4899]/40 bg-[#EC4899]/10 px-2.5 py-1.5 font-mono text-[10px] font-extrabold text-white uppercase transition-all hover:brightness-110"
                >
                  {tag}
                  <X size={10} />
                </button>
              ))}
            </div>
          ) : (
            <p className="flex items-center gap-2 text-[11px] leading-5 text-white">
              <TagIcon size={13} className="shrink-0" />
              No tags yet. Open the tag drawer to pick or create tags instantly.
            </p>
          )}

          <div className="flex items-center justify-between gap-2 border-t border-[var(--ob-border)] pt-3">
            <SidebarLabel>Visibility</SidebarLabel>
            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={() => setIsPublic(false)}
                aria-pressed={!isPublic}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 font-mono text-[10px] font-black tracking-wider uppercase transition-colors ${
                  !isPublic
                    ? 'border-[#EC4899]/50 bg-[#EC4899]/15 text-white'
                    : 'border-[var(--ob-border)] bg-[var(--ob-surface)] text-white hover:border-[var(--ob-border-strong)]'
                }`}
              >
                <Lock size={11} />
                Private
              </button>
              <button
                type="button"
                onClick={() => setIsPublic(true)}
                aria-pressed={isPublic}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 font-mono text-[10px] font-black tracking-wider uppercase transition-colors ${
                  isPublic
                    ? 'border-[#EC4899]/50 bg-[#EC4899]/15 text-white'
                    : 'border-[var(--ob-border)] bg-[var(--ob-surface)] text-white hover:border-[var(--ob-border-strong)]'
                }`}
              >
                <Globe size={11} />
                Public
              </button>
            </div>
          </div>
        </div>
      </form>
    </SidebarFrame>
  )
}

export function IdeaComposer({
  open,
  onClose,
  workspaceId,
}: {
  open: boolean
  onClose: () => void
  workspaceId: string | null
}) {
  useSidebarPanel(open, {
    key: 'idea-composer',
    width: 500,
    presentation: 'bottom',
    mobileHeight: 92,
    onClose,
    render: (api) => (
      <IdeaComposerContent api={api} workspaceId={workspaceId} />
    ),
  })
  return null
}
