import { useEffect, useRef, useState } from 'react'
import { Calendar, ChevronDown, MapPin, Video } from 'lucide-react'
import type { SidebarLayerApi } from '../sidebar/NativeSidebar'
import { useNativeSidebar, useSidebarPanel } from '../sidebar/NativeSidebar'
import {
  SidebarClearButton,
  SidebarDoneButton,
  SidebarFrame,
  SidebarLabel,
  SidebarTitleField,
} from '../sidebar/SidebarChrome'
import { TITLE_LIMITS, useAutoTitle } from '../sidebar/useAutoTitle'
import { MarkdownEditor } from '../markdown/MarkdownEditor'
import {
  DateTimePickerLayer,
  LocationPickerLayer,
} from '../sidebar/SidebarPickers'
import type {
  DateTimePickerMessage,
  LocationPickerMessage,
} from '../sidebar/SidebarPickers'
import type { EventItem } from '../../server/events'
import {
  buildLocalEvent,
  deleteLocalEvent,
  saveLocalEvent,
} from '../../lib/offline/event-store'
import type { LocalEvent } from '../../lib/offline/event-store'
import { readCacheSync } from '../../lib/offline/store'
import { cancelPending, enqueuePending } from '../../lib/local-first/queue'
import { nudgeSync } from '../../lib/local-first/sync'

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

function EventComposerContent({
  api,
  workspaceId,
  onLocalSaved,
}: {
  api: SidebarLayerApi
  workspaceId: string | null
  onLocalSaved?: (event: EventItem) => void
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
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const draftRef = useRef<LocalEvent | null>(null)
  const timerRef = useRef<number | null>(null)
  const skipCleanupRef = useRef(false)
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
    setError(null)
  }

  const discardDraft = () => {
    const draft = draftRef.current
    draftRef.current = null
    if (timerRef.current) {
      window.clearTimeout(timerRef.current)
      timerRef.current = null
    }
    if (!draft) return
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

  const clearAll = () => {
    discardDraft()
    resetFields()
  }

  const toIso = (value: string, fallback?: string) => {
    const parsed = new Date(value || fallback || '')
    return Number.isNaN(parsed.getTime()) ? new Date().toISOString() : parsed.toISOString()
  }

  const persistDraft = async (): Promise<LocalEvent | null> => {
    const v = valuesRef.current
    const existing = draftRef.current
    const hasContent = Boolean(
      v.title.trim() ||
        v.description.trim() ||
        v.location.trim() ||
        v.meetingUrl.trim(),
    )
    if (!hasContent && !existing) return null
    const start = toIso(v.startTime)
    const end = toIso(v.endTime, v.startTime)
    const base =
      existing ??
      buildLocalEvent({
        title: v.title,
        description: v.description,
        location: v.location,
        meetingUrl: v.meetingUrl,
        startTime: start,
        endTime: end,
        workspaceId: v.workspaceId,
      })
    const draft: LocalEvent = {
      ...base,
      title: v.title.trim().slice(0, TITLE_LIMITS.event),
      description: String(v.description).slice(0, 20_000),
      location: v.location.trim() || null,
      meetingUrl: v.meetingUrl.trim() || null,
      startTime: start,
      endTime: end,
      isPublic: v.isPublic,
      workspaceId: v.workspaceId,
      updatedAt: new Date().toISOString(),
      localOnly: true,
      pendingAction: 'create',
    }
    draftRef.current = draft
    await saveLocalEvent(draft)
    if (v.title.trim()) {
      await enqueuePending('event', draft.id, 'upsert', { typing: true })
      nudgeSync({ typing: true })
    } else {
      await cancelPending('event', draft.id)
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
      if (skipCleanupRef.current) return
      if (timerRef.current) {
        window.clearTimeout(timerRef.current)
        timerRef.current = null
      }
      void persistRef.current()
    }
  }, [])

  const openDateTimePicker = () => {
    sidebar.push({
      key: 'datetime-picker',
      width: 460,
      presentation: 'bottom',
      mobileHeight: 82,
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
      mobileHeight: 78,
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

  const submit = async () => {
    if (busy) return
    if (!title.trim()) return
    setError(null)
    setBusy(true)
    try {
      if (timerRef.current) {
        window.clearTimeout(timerRef.current)
        timerRef.current = null
      }
      const saved = await persistDraft()
      if (!saved) return
      await enqueuePending('event', saved.id, 'upsert')
      nudgeSync()
      onLocalSaved?.(saved)
      skipCleanupRef.current = true
      draftRef.current = null
      resetFields()
      api.close()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not save the event')
    } finally {
      setBusy(false)
    }
  }

  const startDate = new Date(startTime)
  const endDate = new Date(endTime)

  return (
    <SidebarFrame
      icon={<Calendar size={15} />}
      accent="#22C55E"
      title="New Event"
      subtitle="Plan something on a date"
      onClose={() => api.close()}
      headerActions={<SidebarClearButton onClick={clearAll} disabled={busy} />}
      footer={
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-1.5">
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
          <SidebarDoneButton
            onClick={() => void submit()}
            busy={busy}
            disabled={!title.trim()}
            label="Create event"
            accent="#22C55E"
          />
        </div>
      }
    >
      <form
        onSubmit={(event) => {
          event.preventDefault()
          void submit()
        }}
        className="flex flex-col gap-4"
      >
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
        </div>

        {error && (
          <p className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-white">
            {error}
          </p>
        )}
      </form>
    </SidebarFrame>
  )
}

export function EventComposer({
  open,
  onClose,
  workspaceId,
  onLocalSaved,
}: {
  open: boolean
  onClose: () => void
  workspaceId: string | null
  onLocalSaved?: (event: EventItem) => void
}) {
  useSidebarPanel(open, {
    key: 'event-composer',
    width: 480,
    presentation: 'bottom',
    mobileHeight: 92,
    onClose,
    render: (api) => (
      <EventComposerContent
        api={api}
        workspaceId={workspaceId}
        onLocalSaved={onLocalSaved}
      />
    ),
  })
  return null
}
