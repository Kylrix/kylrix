import { ulid } from '@kylrix/protocol'
import { useEffect, useRef, useState } from 'react'
import { ArrowUp, Calendar, Loader2, Plus, Sparkles, Tag as TagIcon, Target, X } from 'lucide-react'
import { ObjectHistoryControls } from '../sidebar/ObjectHistoryControls'
import type { SidebarLayerApi } from '../sidebar/NativeSidebar'
import { useNativeSidebar, useSidebarPanel } from '../sidebar/NativeSidebar'
import {
  SidebarClearButton,
  SidebarFrame,
  SidebarLabel,
  SidebarTitleField,
} from '../sidebar/SidebarChrome'
import { TITLE_LIMITS, deriveAutoTitle, useAutoTitle } from '../sidebar/useAutoTitle'
import { MarkdownEditor } from '../markdown/MarkdownEditor'
import { MarkdownContent } from '../markdown/MarkdownContent'
import { DatePickerLayer } from '../sidebar/SidebarPickers'
import type { DatePickerMessage } from '../sidebar/SidebarPickers'
import { useTagDrawer } from '../sidebar/TagDrawer'
import { ObjectSessionActions } from '../sidebar/ObjectSessionActions'
import { SettingsSwitch } from '../settings/SidebarChoiceField'
import { UpgradeSidebar } from '../settings/UpgradeSidebar'
import type { Goal } from '../../server/goals'
import { getBillingStatus } from '../../server/billing'
import { draftGoalFromPrompt } from '../../server/goal-draft'
import { discardObjectAgentSessions } from '../../server/object-agent-sessions'
import {
  buildLocalGoal,
  buildPendingGoalUpdate,
  deleteLocalGoal,
  saveLocalGoal,
} from '../../lib/offline/goal-store'
import type { LocalGoal } from '../../lib/offline/goal-store'
import { readCacheSync } from '../../lib/offline/store'
import { cancelPending, enqueuePending } from '../../lib/local-first/queue'
import { nudgeSync } from '../../lib/local-first/sync'
import {
  readLocalCrudChatSync,
  writeLocalCrudChat,
} from '../../lib/local-first/crud-chat'

const PRIORITY_COLORS: Record<string, string> = {
  low: 'var(--ob-tone-green)',
  medium: 'var(--ob-tone-indigo)',
  high: 'var(--ob-tone-amber)',
}

function goalDraftSignature(input: {
  title: string
  description: string
  priority: string
  dueDate: string
  tags: string[]
}): string {
  return JSON.stringify({
    title: input.title.trim().slice(0, TITLE_LIMITS.goal),
    description: String(input.description),
    priority: input.priority,
    dueDate: input.dueDate || null,
    tags: input.tags,
  })
}

function formatDue(dueDate: string): string {
  if (!dueDate) return ''
  const parsed = new Date(dueDate)
  if (Number.isNaN(parsed.getTime())) return ''
  return parsed.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })
}

function GoalComposerContent({
  api,
  workspaceId,
}: {
  api: SidebarLayerApi
  workspaceId: string | null
}) {
  const sidebar = useNativeSidebar()
  const [description, setDescription] = useState('')
  const [priority, setPriority] = useState('medium')
  const [dueDate, setDueDate] = useState('')
  const [tags, setTags] = useState<string[]>([])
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
  const autoSource = description.trim() ? description : tags.join(' ')
  const { title, visible: titleVisible, isManual, setTitle, resetTitle } = useAutoTitle(
    autoSource,
    TITLE_LIMITS.goal,
  )
  const draftRef = useRef<LocalGoal | null>(null)
  const draftIdRef = useRef(ulid())
  const aiUsedRef = useRef(false)
  const timerRef = useRef<number | null>(null)
  const dirtyRef = useRef(false)
  const lastSavedSignatureRef = useRef<string | null>(null)
  const valuesRef = useRef({ title, description, priority, dueDate, tags, workspaceId })
  valuesRef.current = { title, description, priority, dueDate, tags, workspaceId }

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

  useEffect(
    () =>
      api.subscribe((payload) => {
        if (!payload || typeof payload !== 'object') return
        const message = payload as Partial<DatePickerMessage>
        if (message.type === 'date-picked') {
          const value = message.value
          setDueDate(value ? new Date(`${value}T12:00:00`).toISOString() : '')
        }
      }),
    [api],
  )

  const resetFields = () => {
    resetTitle()
    setDescription('')
    setPriority('medium')
    setDueDate('')
    setTags([])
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
    const local = row as unknown as LocalGoal
    const restoredTags = Array.isArray(local.tags) ? local.tags : []
    const restoredDescription = local.description ?? ''
    const derivedTitle = deriveAutoTitle(
      restoredDescription.trim() ? restoredDescription : restoredTags.join(' '),
      TITLE_LIMITS.goal,
    )
    const autoTitle = !local.title.trim() || local.title === derivedTitle
    const restoredTitle = autoTitle ? derivedTitle : local.title
    draftRef.current = local
    draftIdRef.current = local.id
    lastSavedSignatureRef.current = goalDraftSignature({
      title: restoredTitle,
      description: restoredDescription,
      priority: local.priority || 'medium',
      dueDate: local.dueDate ?? '',
      tags: restoredTags,
    })
    if (autoTitle) resetTitle()
    else setTitle(local.title)
    setDescription(restoredDescription)
    setPriority(local.priority || 'medium')
    setDueDate(local.dueDate ?? '')
    setTags(restoredTags)
  }

  const discardDraft = () => {
    const draft = draftRef.current
    const objectId = draftIdRef.current
    const aiUsed = aiUsedRef.current
    draftRef.current = null
    if (timerRef.current) {
      window.clearTimeout(timerRef.current)
      timerRef.current = null
    }
    if (draft) {
      void (async () => {
        const synced = Boolean(
          readCacheSync<Goal>('goals')?.items.some((row) => row.id === draft.id),
        )
        await deleteLocalGoal(draft.id).catch(() => {})
        await cancelPending('goal', draft.id)
        if (synced) {
          await enqueuePending('goal', draft.id, 'delete')
          nudgeSync()
        }
      })()
    }
    if (aiUsed) {
      void discardObjectAgentSessions({
        data: { targetType: 'goal', targetId: objectId },
      }).catch(() => undefined)
    }
    aiUsedRef.current = false
    dirtyRef.current = false
    lastSavedSignatureRef.current = null
  }

  const clearAll = () => {
    discardDraft()
    resetFields()
    draftIdRef.current = ulid()
  }

  const persistDraft = async (typing = true): Promise<LocalGoal | null> => {
    const v = valuesRef.current
    const existing = draftRef.current
    const hasContent = Boolean(v.title.trim() || v.description.trim() || v.tags.length > 0)
    if (!hasContent && !existing) {
      dirtyRef.current = false
      return null
    }
    const saveSignature = goalDraftSignature(v)
    const titleValue = v.title.trim().slice(0, TITLE_LIMITS.goal)
    const base =
      existing ??
      buildLocalGoal({
        id: draftIdRef.current,
        title: titleValue,
        description: v.description,
        priority: v.priority,
        dueDate: v.dueDate || null,
        workspaceId: v.workspaceId,
        tags: v.tags,
      })
    const draft = buildPendingGoalUpdate(base, {
      title: titleValue,
      description: String(v.description).slice(0, 20_000),
      priority: v.priority,
      dueDate: v.dueDate || null,
      tags: v.tags,
    })
    draftRef.current = draft
    await saveLocalGoal(draft)
    if (titleValue) {
      await enqueuePending('goal', draft.id, 'upsert', { typing })
      nudgeSync({ typing })
    } else {
      await cancelPending('goal', draft.id)
    }
    if (goalDraftSignature(valuesRef.current) === saveSignature) {
      lastSavedSignatureRef.current = saveSignature
      dirtyRef.current = false
    }
    return draft
  }
  const persistRef = useRef(persistDraft)
  persistRef.current = persistDraft

  useEffect(() => {
    const v = valuesRef.current
    const hasContent = Boolean(v.title.trim() || v.description.trim() || v.tags.length > 0)
    if (!hasContent && !draftRef.current) return
    const signature = goalDraftSignature(v)
    if (signature === lastSavedSignatureRef.current) return
    dirtyRef.current = true
    if (timerRef.current) window.clearTimeout(timerRef.current)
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
  }, [title, description, priority, dueDate, tags])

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
    const objectId = draftIdRef.current
    const previousChat = readLocalCrudChatSync('goal', objectId)
    const fallbackTitle = valuesRef.current.title.trim() || 'Untitled goal'
    let optimisticStarted = false
    const restoreChatCache = async () => {
      if (!optimisticStarted) return
      await writeLocalCrudChat('goal', objectId, {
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
      void writeLocalCrudChat('goal', objectId, {
        title: fallbackTitle,
        messages: [
          ...(previousChat?.messages ?? []),
          { role: 'user', content: prompt },
        ],
        updatedAt: new Date().toISOString(),
      }).catch(() => undefined)
      const result = await draftGoalFromPrompt({
        data: {
          prompt,
          workspaceId: current.workspaceId,
          objectId,
          currentDraft: {
            title: current.title,
            description: current.description,
            priority: current.priority,
            dueDate: current.dueDate || null,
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
        void writeLocalCrudChat('goal', objectId, {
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
      setDescription(result.draft.description)
      setPriority(
        result.draft.priority === 'low' ||
          result.draft.priority === 'medium' ||
          result.draft.priority === 'high'
          ? result.draft.priority
          : 'medium',
      )
      setDueDate(result.draft.dueDate ?? '')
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
            text: result.reply || result.note || 'Updated the goal.',
          },
        ].slice(-6),
      )
      setAiPrompt('')
      const assistantLog =
        result.assistantContent || result.reply || result.note || 'Updated the goal.'
      void writeLocalCrudChat('goal', objectId, {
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
        caught instanceof Error ? caught.message : 'Could not update the goal right now.'
      if (/pro and teams|pro_plan_required|AI goal creation is available/i.test(message)) {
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
      void writeLocalCrudChat('goal', objectId, {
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

  const openDatePicker = () => {
    sidebar.push({
      key: 'date-picker',
      width: 460,
      presentation: 'bottom',
      mobileHeight: 60,
      render: (pickerApi) => (
        <DatePickerLayer
          api={pickerApi}
          parentKey={api.key}
          value={dueDate || null}
          title="Target due date"
          accent="#A855F7"
        />
      ),
    })
  }

  const openTagPicker = useTagDrawer({
    value: tags,
    onChange: setTags,
    accent: '#A855F7',
  })

  const hasContent = Boolean(title.trim() || description.trim() || tags.length > 0)
  const dueLabel = formatDue(dueDate)

  return (
    <SidebarFrame
      icon={<Target size={15} />}
      accent="#A855F7"
      title="Create Goal"
      subtitle="Track something you want to finish"
      onClose={() => api.close()}
      headerActions={
        <div className="flex items-center gap-1.5">
          <ObjectHistoryControls
            kind="goal"
            id={draftIdRef.current}
            current={draftRef.current}
            disabled={aiBusy}
            onRestored={restoreDraft}
          />
          <ObjectSessionActions
            kind="goal"
            id={draftIdRef.current}
            title={title.trim() || 'Untitled goal'}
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
                  : 'border-[var(--ob-border)] focus-within:border-[#A855F7]/60'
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
                placeholder="Describe your goal or ask for a change…"
                aria-label="AI goal prompt"
                className="max-h-24 min-h-[38px] flex-1 resize-none bg-transparent px-1.5 py-2 text-xs leading-5 text-white outline-none placeholder:text-white disabled:opacity-60"
              />
              <button
                type="button"
                onClick={() => void sendAiPrompt()}
                disabled={aiBusy || !aiPrompt.trim()}
                aria-label="Draft goal with AI"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#A855F7] bg-[#A855F7] text-white transition-all hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40"
              >
                {aiBusy ? <Loader2 size={14} className="animate-spin" /> : <ArrowUp size={15} />}
              </button>
            </div>
            {aiError && <p className="text-[11px] leading-4 text-white">{aiError}</p>}
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <span className="font-mono text-[10px] text-white">
                {aiBusy
                  ? 'Drafting goal…'
                  : dueLabel
                    ? `Due ${dueLabel}`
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
              {dueLabel ? `Due ${dueLabel}` : 'Changes save automatically'}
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
        feature="goal"
      />
      <form
        onSubmit={(event) => {
          event.preventDefault()
        }}
        className="flex flex-col gap-4"
      >
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-[#A855F7]/35 bg-[#A855F7]/10 p-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-[#A855F7]/35 bg-[#A855F7]/15 text-white">
              <Sparkles size={14} />
            </span>
            <div className="min-w-0">
              <p className="text-xs font-bold text-white">Create with AI</p>
              <p className="mt-0.5 text-[11px] leading-5 text-white">
                {aiMode
                  ? 'Describe the goal, then refine it with follow-up prompts.'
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
              {title.trim() || description.trim() || tags.length > 0 ? (
                <div className="ob-depth-card rounded-[20px] border border-[var(--ob-border)] bg-[var(--ob-surface)] p-4">
                  <div className="mb-2 flex flex-wrap items-center gap-1.5">
                    <span className="ob-depth-chip inline-flex items-center rounded-lg border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-2 py-0.5 font-mono text-[9px] font-bold tracking-wider text-white uppercase">
                      Goal
                    </span>
                    <span
                      className="ob-depth-chip inline-flex items-center rounded-lg border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-2 py-0.5 font-mono text-[9px] font-bold tracking-wider text-white uppercase"
                      style={{ color: PRIORITY_COLORS[priority] ?? undefined }}
                    >
                      {priority}
                    </span>
                    {tags.slice(0, 2).map((tag) => (
                      <span
                        key={tag}
                        className="ob-depth-chip inline-flex items-center rounded-lg border border-[#A855F7]/35 bg-[#A855F7]/10 px-2 py-0.5 font-mono text-[9px] font-bold tracking-wider text-white uppercase"
                      >
                        {tag}
                      </span>
                    ))}
                    {tags.length > 2 && (
                      <span className="font-mono text-[9px] font-bold text-white">
                        +{tags.length - 2}
                      </span>
                    )}
                  </div>
                  <h3 className="text-lg leading-tight font-black text-white [font-family:var(--font-display)]">
                    {title.trim() || 'Untitled goal'}
                  </h3>
                  {description.trim() ? (
                    <MarkdownContent content={description} className="mt-2 text-xs" />
                  ) : (
                    <p className="mt-1.5 text-xs leading-5 text-white">
                      Add details in the prompt bar and they will appear here.
                    </p>
                  )}
                  {dueLabel && (
                    <p className="mt-3 flex items-center gap-1.5 border-t border-[var(--ob-border)] pt-2.5 font-mono text-[10px] text-white">
                      <Calendar size={11} /> Due {dueLabel}
                    </p>
                  )}
                  <p className="mt-3 flex items-center justify-center gap-1 border-t border-[var(--ob-border)] pt-3 font-mono text-[10px] text-white">
                    <Sparkles size={10} /> Live draft preview
                  </p>
                </div>
              ) : (
                <div className="flex flex-col items-center gap-2 px-4 py-10 text-center">
                  <span className="flex h-10 w-10 items-center justify-center rounded-2xl border border-[#A855F7]/35 bg-[#A855F7]/15 text-white">
                    <Sparkles size={18} />
                  </span>
                  <p className="text-sm font-bold text-white">Your goal will appear here</p>
                  <p className="max-w-xs text-xs leading-5 text-white">
                    Describe what you want to accomplish in the prompt bar below. Every prompt
                    updates this preview with plans, dates, and tags.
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
            {titleVisible && (
              <SidebarTitleField
                value={title}
                onChange={setTitle}
                maxLength={TITLE_LIMITS.goal}
                placeholder="What do you want to accomplish?"
                auto={!isManual}
              />
            )}

            <div className="flex flex-col gap-2">
              <SidebarLabel>Description &amp; Milestones</SidebarLabel>
              <div className="rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-4 py-2 transition-colors focus-within:border-[#A855F7]/50">
                <MarkdownEditor
                  value={description}
                  onChange={setDescription}
                  placeholder="Break down your goal, steps, or notes..."
                  minHeight={140}
                  autoFocus
                />
              </div>
            </div>
          </>
        )}

        <div className="flex flex-col gap-4 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] p-4">
          <div className="flex flex-col gap-2">
            <SidebarLabel>Priority Level</SidebarLabel>
            <div className="grid grid-cols-3 gap-1.5">
              {(['low', 'medium', 'high'] as const).map((value) => {
                const color = PRIORITY_COLORS[value]
                const active = priority === value
                return (
                  <button
                    key={value}
                    type="button"
                    onClick={() => setPriority(value)}
                    className={`rounded-xl border px-1 py-2.5 text-center font-mono text-[10px] font-extrabold tracking-wider uppercase transition-colors ${
                      active
                        ? 'text-[var(--ob-on-tone-fill)]'
                        : 'border-[var(--ob-border)] bg-[var(--ob-surface)] text-white hover:border-[var(--ob-border-strong)]'
                    }`}
                    style={active ? { backgroundColor: color, borderColor: color } : undefined}
                  >
                    {value}
                  </button>
                )
              })}
            </div>
          </div>

          <div className="flex flex-col gap-2 border-t border-[var(--ob-border)] pt-3">
            <div className="flex items-center justify-between">
              <SidebarLabel>Target Due Date</SidebarLabel>
              {dueDate ? (
                <button
                  type="button"
                  onClick={() => setDueDate('')}
                  className="font-mono text-[10px] font-bold tracking-wider text-white uppercase underline-offset-2 transition-colors hover:underline"
                >
                  Clear
                </button>
              ) : null}
            </div>
            <button
              type="button"
              onClick={openDatePicker}
              className="flex w-full items-center justify-between gap-3 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-3 py-2.5 text-left text-xs font-bold text-white transition-colors hover:border-[#A855F7]/50"
            >
              <span className="flex min-w-0 items-center gap-2.5">
                <Calendar size={15} className="shrink-0 text-white" />
                <span className="truncate">{dueLabel || 'Select a due date'}</span>
              </span>
              <span className="shrink-0 font-mono text-[10px] font-bold tracking-wider text-white uppercase">
                Change
              </span>
            </button>
          </div>

          <div className="flex flex-col gap-3 border-t border-[var(--ob-border)] pt-3">
            <div className="flex items-center justify-between">
              <SidebarLabel>Tags &amp; Categories</SidebarLabel>
              <button
                type="button"
                onClick={openTagPicker}
                className="flex items-center gap-1 rounded-lg border border-[var(--ob-border)] bg-[var(--ob-surface)] px-2 py-1 font-mono text-[10px] font-bold tracking-wider text-white uppercase transition-colors hover:border-[var(--ob-border-strong)]"
              >
                <Plus size={12} />
                <span>Add Tag</span>
              </button>
            </div>
            {tags.length > 0 ? (
              <div className="flex flex-wrap items-center gap-1.5">
                {tags.map((tag) => (
                  <button
                    key={tag}
                    type="button"
                    onClick={() =>
                      setTags((current) => current.filter((entry) => entry !== tag))
                    }
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#A855F7]/45 bg-[#A855F7]/10 px-2.5 py-1.5 font-mono text-[10px] font-extrabold text-white uppercase transition-colors"
                  >
                    {tag}
                    <X size={10} />
                  </button>
                ))}
              </div>
            ) : (
              <button
                type="button"
                onClick={openTagPicker}
                className="flex w-full items-center gap-2 rounded-xl border border-dashed border-[var(--ob-border)] bg-[var(--ob-surface)] px-3 py-2.5 text-left text-xs text-white transition-colors hover:border-[#A855F7]/50"
              >
                <TagIcon size={13} className="text-white" />
                <span>No tags selected. Tap to add tags...</span>
              </button>
            )}
          </div>
        </div>
      </form>
    </SidebarFrame>
  )
}

export function GoalComposer({
  open,
  onClose,
  workspaceId,
}: {
  open: boolean
  onClose: () => void
  workspaceId: string | null
}) {
  useSidebarPanel(open, {
    key: 'goal-composer',
    width: 480,
    presentation: 'fullscreen',
    onClose,
    render: (api) => (
      <GoalComposerContent api={api} workspaceId={workspaceId} />
    ),
  })
  return null
}
