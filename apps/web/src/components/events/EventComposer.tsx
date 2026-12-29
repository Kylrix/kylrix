import { ulid } from '@kylrix/protocol'
import { useEffect, useRef, useState } from 'react'
import { ArrowUp, Calendar, ChevronDown, Loader2, MapPin, Sparkles, Video } from 'lucide-react'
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
import {
  DateTimePickerLayer,
  LocationPickerLayer,
} from '../sidebar/SidebarPickers'
import type {
  DateTimePickerMessage,
  LocationPickerMessage,
} from '../sidebar/SidebarPickers'
import { ObjectSessionActions } from '../sidebar/ObjectSessionActions'
import { SettingsSwitch } from '../settings/SidebarChoiceField'
import { UpgradeSidebar } from '../settings/UpgradeSidebar'
import type { EventItem } from '../../server/events'
import { getBillingStatus } from '../../server/billing'
import { draftEventFromPrompt } from '../../server/event-draft'
import { discardObjectAgentSessions } from '../../server/object-agent-sessions'
import {
  buildLocalEvent,
  buildPendingEventUpdate,
  deleteLocalEvent,
  saveLocalEvent,
} from '../../lib/offline/event-store'
import type { LocalEvent } from '../../lib/offline/event-store'
import { readCacheSync } from '../../lib/offline/store'
import { cancelPending, enqueuePending } from '../../lib/local-first/queue'
import { nudgeSync } from '../../lib/local-first/sync'
import {
  readLocalCrudChatSync,
  writeLocalCrudChat,
} from '../../lib/local-first/crud-chat'

function defaultStart(): string {
  const date = new Date()
  date.setMinutes(0, 0, 0)
  date.setHours(date.getHours() + 1)
  return date.toISOString()
}

function defaultEnd(): string {
  const date = new Date()
  date.setMinutes(0, 0, 0)
  date.setHours(date.getHours() + 2)
  return date.toISOString()
}

function toIso(value: string): string {
  const parsed = new Date(value)
  return Number.isNaN(parsed.getTime()) ? new Date().toISOString() : parsed.toISOString()
}

function eventDraftSignature(input: {
  title: string
  description: string
  startTime: string
  endTime: string
  location: string
  meetingUrl: string
  isPublic: boolean
}): string {
  return JSON.stringify({
    title: input.title.trim().slice(0, TITLE_LIMITS.event),
    description: String(input.description),
    startTime: toIso(input.startTime),
    endTime: toIso(input.endTime),
    location: input.location.trim(),
    meetingUrl: input.meetingUrl.trim(),
    isPublic: Boolean(input.isPublic),
  })
}

function formatDay(value: string): string {
  const parsed = new Date(value)
  if (Number.isNaN(parsed.getTime())) return 'Select a date'
  return parsed.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })
}

function formatClock(value: string): string {
  const parsed = new Date(value)
  if (Number.isNaN(parsed.getTime())) return '--:--'
  return parsed.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
}

function EventComposerContent({
  api,
  workspaceId,
}: {
  api: SidebarLayerApi
  workspaceId: string | null
}) {
  const sidebar = useNativeSidebar()
  const [description, setDescription] = useState('')
  const [location, setLocation] = useState('')
  const [meetingUrl, setMeetingUrl] = useState('')
  const autoSource = description.trim() ? description : location.trim() ? location : meetingUrl
  const { title, visible: titleVisible, isManual, setTitle, resetTitle } = useAutoTitle(
    autoSource,
    TITLE_LIMITS.event,
  )
  const [startTime, setStartTime] = useState(defaultStart)
  const [endTime, setEndTime] = useState(defaultEnd)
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
  const draftRef = useRef<LocalEvent | null>(null)
  const draftIdRef = useRef(ulid())
  const aiUsedRef = useRef(false)
  const timerRef = useRef<number | null>(null)
  const dirtyRef = useRef(false)
  const lastSavedSignatureRef = useRef<string | null>(null)
  const valuesRef = useRef({
    title,
    description,
    location,
    meetingUrl,
    startTime,
    endTime,
    isPublic,
    workspaceId,
  })
  valuesRef.current = {
    title,
    description,
    location,
    meetingUrl,
    startTime,
    endTime,
    isPublic,
    workspaceId,
  }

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
        const message = payload as Partial<DateTimePickerMessage | LocationPickerMessage>
        if (message.type === 'datetime-picked') {
          if (message.start) setStartTime(message.start)
          if (message.end) setEndTime(message.end)
          return
        }
        if (message.type === 'location-picked') {
          setLocation(message.location ?? '')
          setMeetingUrl(message.meetingUrl ?? '')
        }
      }),
    [api],
  )

  const resetFields = () => {
    resetTitle()
    setDescription('')
    setLocation('')
    setMeetingUrl('')
    setStartTime(defaultStart())
    setEndTime(defaultEnd())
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
    const local = row as unknown as LocalEvent
    const restoredLocation = local.location ?? ''
    const restoredMeetingUrl = local.meetingUrl ?? ''
    const restoredDescription = local.description ?? ''
    const restoredStart = local.startTime || defaultStart()
    const restoredEnd = local.endTime || restoredStart
    const source = restoredDescription.trim()
      ? restoredDescription
      : restoredLocation.trim()
        ? restoredLocation
        : restoredMeetingUrl
    const derivedTitle = deriveAutoTitle(source, TITLE_LIMITS.event)
    const autoTitle = !local.title.trim() || local.title === derivedTitle
    const restoredTitle = autoTitle ? derivedTitle : local.title
    draftRef.current = local
    draftIdRef.current = local.id
    lastSavedSignatureRef.current = eventDraftSignature({
      title: restoredTitle,
      description: restoredDescription,
      startTime: restoredStart,
      endTime: restoredEnd,
      location: restoredLocation,
      meetingUrl: restoredMeetingUrl,
      isPublic: Boolean(local.isPublic),
    })
    if (autoTitle) resetTitle()
    else setTitle(local.title)
    setDescription(restoredDescription)
    setLocation(restoredLocation)
    setMeetingUrl(restoredMeetingUrl)
    setStartTime(restoredStart)
    setEndTime(restoredEnd)
    setIsPublic(Boolean(local.isPublic))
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
          readCacheSync<EventItem>('events')?.items.some((row) => row.id === draft.id),
        )
        await deleteLocalEvent(draft.id).catch(() => {})
        await cancelPending('event', draft.id)
        if (synced) {
          await enqueuePending('event', draft.id, 'delete')
          nudgeSync()
        }
      })()
    }
    if (aiUsed) {
      void discardObjectAgentSessions({
        data: { targetType: 'event', targetId: objectId },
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

  const persistDraft = async (typing = true): Promise<LocalEvent | null> => {
    const v = valuesRef.current
    const existing = draftRef.current
    const hasContent = Boolean(
      v.title.trim() ||
        v.description.trim() ||
        v.location.trim() ||
        v.meetingUrl.trim(),
    )
    if (!hasContent && !existing) {
      dirtyRef.current = false
      return null
    }
    const saveSignature = eventDraftSignature(v)
    const start = toIso(v.startTime)
    const end = toIso(v.endTime)
    const titleValue = v.title.trim().slice(0, TITLE_LIMITS.event)
    const base =
      existing ??
      buildLocalEvent({
        id: draftIdRef.current,
        title: titleValue,
        description: v.description,
        location: v.location,
        meetingUrl: v.meetingUrl,
        startTime: start,
        endTime: end,
        workspaceId: v.workspaceId,
      })
    const draft = buildPendingEventUpdate(base, {
      title: titleValue,
      description: String(v.description).slice(0, 20_000),
      location: v.location.trim() || null,
      meetingUrl: v.meetingUrl.trim() || null,
      startTime: start,
      endTime: end,
      isPublic: v.isPublic,
    })
    draft.workspaceId = v.workspaceId
    draftRef.current = draft
    await saveLocalEvent(draft)
    if (titleValue) {
      await enqueuePending('event', draft.id, 'upsert', { typing })
      nudgeSync({ typing })
    } else {
      await cancelPending('event', draft.id)
    }
    if (eventDraftSignature(valuesRef.current) === saveSignature) {
      lastSavedSignatureRef.current = saveSignature
      dirtyRef.current = false
    }
    return draft
  }
  const persistRef = useRef(persistDraft)
  persistRef.current = persistDraft

  useEffect(() => {
    const v = valuesRef.current
    const hasContent = Boolean(
      v.title.trim() ||
        v.description.trim() ||
        v.location.trim() ||
        v.meetingUrl.trim(),
    )
    if (!hasContent && !draftRef.current) return
    const signature = eventDraftSignature(v)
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
  }, [title, description, location, meetingUrl, startTime, endTime, isPublic])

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
    const previousChat = readLocalCrudChatSync('event', objectId)
    const fallbackTitle = valuesRef.current.title.trim() || 'Untitled event'
    let optimisticStarted = false
    const restoreChatCache = async () => {
      if (!optimisticStarted) return
      await writeLocalCrudChat('event', objectId, {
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
      void writeLocalCrudChat('event', objectId, {
        title: fallbackTitle,
        messages: [
          ...(previousChat?.messages ?? []),
          { role: 'user', content: prompt },
        ],
        updatedAt: new Date().toISOString(),
      }).catch(() => undefined)
      const result = await draftEventFromPrompt({
        data: {
          prompt,
          workspaceId: current.workspaceId,
          objectId,
          currentDraft: {
            title: current.title,
            description: current.description,
            startTime: toIso(current.startTime),
            endTime: toIso(current.endTime),
            location: current.location,
            meetingUrl: current.meetingUrl,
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
        void writeLocalCrudChat('event', objectId, {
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
      if (result.draft.startTime) setStartTime(result.draft.startTime)
      if (result.draft.endTime) setEndTime(result.draft.endTime)
      setLocation(result.draft.location)
      setMeetingUrl(result.draft.meetingUrl)
      setAiReply(result.reply)
      setAiNote(result.note)
      setAiIssues(result.issues)
      setAiMessages((messages) =>
        [
          ...messages,
          { role: 'user' as const, text: prompt },
          {
            role: 'assistant' as const,
            text: result.reply || result.note || 'Updated the event.',
          },
        ].slice(-6),
      )
      setAiPrompt('')
      const assistantLog =
        result.assistantContent || result.reply || result.note || 'Updated the event.'
      void writeLocalCrudChat('event', objectId, {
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
        caught instanceof Error ? caught.message : 'Could not update the event right now.'
      if (/pro and teams|pro_plan_required|AI event creation is available/i.test(message)) {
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
      void writeLocalCrudChat('event', objectId, {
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

  const openDateTimePicker = () => {
    sidebar.push({
      key: 'datetime-picker',
      width: 460,
      presentation: 'bottom',
      mobileHeight: 60,
      render: (pickerApi) => (
        <DateTimePickerLayer
          api={pickerApi}
          parentKey={api.key}
          start={startTime}
          end={endTime}
          title="Event schedule"
          accent="#22C55E"
        />
      ),
    })
  }

  const openLocationPicker = () => {
    sidebar.push({
      key: 'location-picker',
      width: 460,
      presentation: 'bottom',
      mobileHeight: 60,
      render: (pickerApi) => (
        <LocationPickerLayer
          api={pickerApi}
          parentKey={api.key}
          location={location}
          meetingUrl={meetingUrl}
          accent="#22C55E"
        />
      ),
    })
  }

  const startDate = new Date(startTime)
  const endDate = new Date(endTime)
  const hasDraftContent = Boolean(
    title.trim() || description.trim() || location.trim() || meetingUrl.trim(),
  )

  return (
    <SidebarFrame
      icon={<Calendar size={15} />}
      accent="#22C55E"
      title="New Event"
      subtitle="Plan something on a date"
      onClose={() => api.close()}
      headerActions={
        <div className="flex items-center gap-1.5">
          <ObjectHistoryControls
            kind="event"
            id={draftIdRef.current}
            current={draftRef.current}
            disabled={aiBusy}
            onRestored={restoreDraft}
          />
          <ObjectSessionActions
            kind="event"
            id={draftIdRef.current}
            title={title.trim() || 'Untitled event'}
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
                  : 'border-[var(--ob-border)] focus-within:border-[#22C55E]/60'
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
                placeholder="Describe your event or ask for a change…"
                aria-label="AI event prompt"
                className="max-h-24 min-h-[38px] flex-1 resize-none bg-transparent px-1.5 py-2 text-xs leading-5 text-white outline-none placeholder:text-white disabled:opacity-60"
              />
              <button
                type="button"
                onClick={() => void sendAiPrompt()}
                disabled={aiBusy || !aiPrompt.trim()}
                aria-label="Draft event with AI"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#22C55E] bg-[#22C55E] text-white transition-all hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40"
              >
                {aiBusy ? <Loader2 size={14} className="animate-spin" /> : <ArrowUp size={15} />}
              </button>
            </div>
            {aiError && <p className="text-[11px] leading-4 text-white">{aiError}</p>}
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <span className="font-mono text-[10px] text-white">
                {aiBusy
                  ? 'Drafting event…'
                  : hasDraftContent
                    ? formatDay(startTime)
                    : 'Describe it in a sentence'}
              </span>
              <span className="font-mono text-[10px] text-white">
                {hasDraftContent ? 'Saved automatically' : 'Changes save automatically'}
              </span>
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <span className="font-mono text-[10px] text-white">
              {hasDraftContent ? formatDay(startTime) : 'Changes save automatically'}
            </span>
            <span className="font-mono text-[10px] text-white">
              {hasDraftContent ? 'Saved automatically' : 'Changes save automatically'}
            </span>
          </div>
        )
      }
    >
      <UpgradeSidebar
        open={upgradeOpen}
        onClose={() => setUpgradeOpen(false)}
        feature="event"
      />
      <form
        onSubmit={(event) => {
          event.preventDefault()
        }}
        className="flex flex-col gap-4"
      >
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-[#22C55E]/35 bg-[#22C55E]/10 p-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-[#22C55E]/35 bg-[#22C55E]/15 text-white">
              <Sparkles size={14} />
            </span>
            <div className="min-w-0">
              <p className="text-xs font-bold text-white">Create with AI</p>
              <p className="mt-0.5 text-[11px] leading-5 text-white">
                {aiMode
                  ? 'Describe the event, then refine it with follow-up prompts.'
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
                {aiBusy ? 'Updating…' : 'Draft preview'}
              </span>
            </div>

            <div className="rounded-[24px] border border-[var(--ob-border)] bg-[var(--ob-canvas)] p-3">
              {hasDraftContent ? (
                <div className="ob-depth-card rounded-[20px] border border-[var(--ob-border)] bg-[var(--ob-surface)] p-4">
                  <div className="mb-2 flex flex-wrap items-center gap-1.5">
                    <span className="ob-depth-chip inline-flex items-center rounded-lg border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-2 py-0.5 font-mono text-[9px] font-bold tracking-wider text-white uppercase">
                      Event
                    </span>
                    <span className="ob-depth-chip inline-flex items-center rounded-lg border border-[#22C55E]/35 bg-[#22C55E]/10 px-2 py-0.5 font-mono text-[9px] font-bold tracking-wider text-white uppercase">
                      {isPublic ? 'Public' : 'Private'}
                    </span>
                  </div>
                  <h3 className="text-lg leading-tight font-black text-white [font-family:var(--font-display)]">
                    {title.trim() || 'Untitled event'}
                  </h3>
                  <p className="mt-2 flex items-center gap-1.5 font-mono text-[10px] text-white">
                    <Calendar size={11} />
                    {formatDay(startTime)} · {formatClock(startTime)} – {formatClock(endTime)}
                  </p>
                  {location.trim() && (
                    <p className="mt-1.5 flex items-center gap-1.5 text-xs text-white">
                      <MapPin size={12} className="shrink-0" />
                      {location.trim()}
                    </p>
                  )}
                  {meetingUrl.trim() && (
                    <p className="mt-1.5 flex items-center gap-1.5 truncate font-mono text-[10px] text-white">
                      <Video size={11} className="shrink-0" />
                      {meetingUrl.trim()}
                    </p>
                  )}
                  {description.trim() ? (
                    <MarkdownContent content={description} className="mt-3 text-xs" />
                  ) : (
                    <p className="mt-2 text-xs leading-5 text-white">
                      Add details in the prompt bar and they will appear here.
                    </p>
                  )}
                  <p className="mt-4 flex items-center justify-center gap-1 border-t border-[var(--ob-border)] pt-3 font-mono text-[10px] text-white">
                    <Sparkles size={10} /> Live draft preview
                  </p>
                </div>
              ) : (
                <div className="flex flex-col items-center gap-2 px-4 py-10 text-center">
                  <span className="flex h-10 w-10 items-center justify-center rounded-2xl border border-[#22C55E]/35 bg-[#22C55E]/15 text-white">
                    <Sparkles size={18} />
                  </span>
                  <p className="text-sm font-bold text-white">Your event will appear here</p>
                  <p className="max-w-xs text-xs leading-5 text-white">
                    Describe what you are planning in the prompt bar below. Every prompt
                    updates this preview with a schedule, place, and details.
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
                maxLength={TITLE_LIMITS.event}
                placeholder="Give your event a name..."
                auto={!isManual}
              />
            )}

            <div className="flex flex-col gap-2">
              <SidebarLabel>About</SidebarLabel>
              <div className="rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-4 py-2 transition-colors focus-within:border-[#22C55E]/50">
                <MarkdownEditor
                  value={description}
                  onChange={setDescription}
                  placeholder="Write your event..."
                  minHeight={180}
                  autoFocus
                />
              </div>
            </div>
          </>
        )}

        <button
          type="button"
          onClick={openDateTimePicker}
          className="group flex w-full items-center justify-between gap-3 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] p-3.5 text-left transition-colors hover:border-[var(--ob-border-strong)]"
        >
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#6366F1]/30 bg-[#6366F1]/15 text-white">
              <Calendar size={16} />
            </div>
            <div className="flex min-w-0 flex-col gap-0.5">
              <span className="truncate text-sm font-extrabold text-white">
                {startDate.toLocaleDateString('en-US', {
                  weekday: 'short',
                  month: 'short',
                  day: 'numeric',
                  year: 'numeric',
                })}
              </span>
              <span className="font-mono text-[10px] text-white">
                {startDate.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} -{' '}
                {endDate.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
              </span>
            </div>
          </div>
          <ChevronDown size={16} className="shrink-0 text-white" />
        </button>

        <div className="flex flex-col gap-2 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] p-4">
          <SidebarLabel>Location</SidebarLabel>
          <div className="relative">
            <MapPin
              size={15}
              className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-white"
            />
            <input
              value={location}
              onChange={(event) => setLocation(event.target.value)}
              placeholder="Add a place (optional)"
              className="w-full rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] py-2.5 pr-3 pl-9 text-sm text-white outline-none transition-colors placeholder:text-white focus:border-[var(--ob-border-strong)] [font-family:var(--font-satoshi)]"
            />
          </div>
          {meetingUrl && (
            <div className="flex items-center gap-2 rounded-xl border border-[#6366F1]/30 bg-[#6366F1]/10 px-3 py-2 text-xs text-white">
              <Video size={13} className="shrink-0" />
              <span className="truncate">{meetingUrl}</span>
            </div>
          )}
          <div className="flex flex-wrap gap-1.5 border-t border-[var(--ob-border)] pt-3">
            {(['private', 'public'] as const).map((value) => {
              const active = (value === 'public') === isPublic
              return (
                <button
                  key={value}
                  type="button"
                  onClick={() => setIsPublic(value === 'public')}
                  className={`rounded-lg border px-2.5 py-1.5 font-mono text-[10px] font-black tracking-wider uppercase transition-colors ${
                    active
                      ? 'border-[#22C55E]/50 bg-[#22C55E]/15 text-white'
                      : 'border-[var(--ob-border)] bg-[var(--ob-surface)] text-white hover:border-[var(--ob-border-strong)]'
                  }`}
                >
                  {value}
                </button>
              )
            })}
            <button
              type="button"
              onClick={openLocationPicker}
              className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 font-mono text-[10px] font-black tracking-wider uppercase transition-colors ${
                meetingUrl
                  ? 'border-[#6366F1]/50 bg-[#6366F1]/15 text-white'
                  : 'border-[var(--ob-border)] bg-[var(--ob-surface)] text-white hover:border-[var(--ob-border-strong)]'
              }`}
            >
              <Video size={11} />
              Call
            </button>
          </div>
        </div>
      </form>
    </SidebarFrame>
  )
}

export function EventComposer({
  open,
  onClose,
  workspaceId,
}: {
  open: boolean
  onClose: () => void
  workspaceId: string | null
}) {
  useSidebarPanel(open, {
    key: 'event-composer',
    width: 480,
    presentation: 'fullscreen',
    onClose,
    render: (api) => (
      <EventComposerContent api={api} workspaceId={workspaceId} />
    ),
  })
  return null
}
