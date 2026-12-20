import { useEffect, useRef, useState } from 'react'
import { ObjectOverflowButton } from '../context-menu/ObjectOverflowButton'
import {
  Bell,
  BellOff,
  Calendar,
  CalendarDays,
  Globe,
  GlobeLock,
  MapPin,
  Video,
} from 'lucide-react'
import type { SidebarLayerApi } from '../sidebar/NativeSidebar'
import { useNativeSidebar } from '../sidebar/NativeSidebar'
import { MarkdownEditor } from '../markdown/MarkdownEditor'
import {
  SidebarCard,
  SidebarDoneButton,
  SidebarFrame,
  SidebarGhostButton,
  SidebarLabel,
  formatSidebarClock,
  formatSidebarDay,
} from '../sidebar/SidebarChrome'
import {
  DateTimePickerLayer,
  LocationPickerLayer,
} from '../sidebar/SidebarPickers'
import type {
  DateTimePickerMessage,
  LocationPickerMessage,
} from '../sidebar/SidebarPickers'
import { getEvent } from '../../server/events'
import type { EventItem } from '../../server/events'
import { readCacheEntry, readCacheSync } from '../../lib/offline/store'
import { LOCAL_FIRST_TTL_MS } from '../../lib/local-first/freshness'
import {
  buildPendingEventDelete,
  buildPendingEventUpdate,
  deleteLocalEvent,
  getLocalEvent,
  saveLocalEvent,
} from '../../lib/offline/event-store'
import { cancelPending, enqueuePending } from '../../lib/local-first/queue'
import { nudgeSync } from '../../lib/local-first/sync'
import { SyncStatusDot } from '../common/SyncStatusDot'
import { ObjectMetadataCard } from '../common/ObjectMetadataCard'
import { useLiveObjectRow } from '../../lib/local-first/hooks'
import { useShareSidebar } from '../share/ShareSidebarProvider'

type EventView = EventItem & { localOnly?: boolean; pendingAction?: 'create' | 'update'; shareChanged?: boolean }

type EventPatch = Partial<
  Pick<
    EventItem,
    | 'title'
    | 'description'
    | 'startTime'
    | 'endTime'
    | 'location'
    | 'meetingUrl'
    | 'isAllDay'
    | 'isPublic'
    | 'reminderEnabled'
  >
>

export function EventDetailSidebar({ api, id }: { api: SidebarLayerApi; id: string }) {
  const sidebar = useNativeSidebar()
  const { openShare } = useShareSidebar()
  const initialCached = readCacheSync<EventItem>('events')?.items.find((row) => row.id === id) ?? null
  const [event, setEvent] = useState<EventView | null>(initialCached)
  const [title, setTitle] = useState(initialCached?.title ?? '')
  const [description, setDescription] = useState(initialCached?.description ?? '')
  const [startTime, setStartTime] = useState(initialCached?.startTime ?? '')
  const [endTime, setEndTime] = useState(initialCached?.endTime ?? '')
  const [location, setLocation] = useState(initialCached?.location ?? '')
  const [meetingUrl, setMeetingUrl] = useState(initialCached?.meetingUrl ?? '')
  const [isAllDay, setIsAllDay] = useState(initialCached?.isAllDay ?? false)
  const [reminderEnabled, setReminderEnabled] = useState(initialCached?.reminderEnabled ?? true)
  const [loading, setLoading] = useState(!initialCached)
  const [busy, setBusy] = useState(false)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const eventRef = useRef<EventView | null>(event)
  eventRef.current = event
  const timerRef = useRef<number | null>(null)
  const pendingPatchRef = useRef<EventPatch | null>(null)
  const dirtyRef = useRef(false)
  const savePatchRef = useRef<
    (patch: EventPatch, shareChanged?: boolean, typing?: boolean) => Promise<void>
  >(async () => {})

  const applyEvent = (next: EventView | null) => {
    setEvent(next)
    setTitle(next?.title ?? '')
    setDescription(next?.description ?? '')
    setStartTime(next?.startTime ?? '')
    setEndTime(next?.endTime ?? '')
    setLocation(next?.location ?? '')
    setMeetingUrl(next?.meetingUrl ?? '')
    setIsAllDay(next?.isAllDay ?? false)
    setReminderEnabled(next?.reminderEnabled ?? true)
  }

  useEffect(() => {
    const state = { cancelled: false }
    const isCancelled = () => state.cancelled
    void (async () => {
      let local: (EventView & { pendingDelete?: boolean }) | null = null
      try {
        local = await getLocalEvent(id)
      } catch {
        local = null
      }
      if (isCancelled()) return
      if (local?.pendingDelete) {
        applyEvent(null)
        setLoading(false)
        return
      }
      if (local) {
        applyEvent(local)
        setLoading(false)
      }
      const cacheEntry = await readCacheEntry<EventItem>('events').catch(() => null)
      if (isCancelled()) return
      const cached = cacheEntry?.items.find((row) => row.id === id) ?? null
      if (!local && cached) {
        applyEvent(cached)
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
      let remote: EventItem | null = null
      try {
        remote = await getEvent({ data: { id } }).catch(() => null)
      } catch {
        remote = null
      }
      if (isCancelled()) return
      if (remote && !local && !dirtyRef.current) applyEvent(remote)
      setLoading(false)
    })()
    return () => {
      state.cancelled = true
    }
  }, [id])

  const liveEvent = useLiveObjectRow<EventView>('event', id)
  useEffect(() => {
    if (!liveEvent) return
    const current = eventRef.current
    if (current && String(liveEvent.updatedAt) <= String(current.updatedAt)) return
    const dirty =
      dirtyRef.current ||
      Boolean(timerRef.current) ||
      Boolean(pendingPatchRef.current)
    if (dirty) {
      eventRef.current = liveEvent
      setEvent(liveEvent)
      return
    }
    applyEvent(liveEvent)
    setLoading(false)
  }, [liveEvent])

  useEffect(
    () =>
      api.subscribe((payload) => {
        const message = payload as DateTimePickerMessage | LocationPickerMessage
        if (message.type === 'datetime-picked') {
          if (message.start) setStartTime(message.start)
          if (message.end) setEndTime(message.end)
          setSaved(false)
        } else {
          setLocation(message.location)
          setMeetingUrl(message.meetingUrl)
          setSaved(false)
        }
      }),
    [api],
  )

  const patchLocal = async (
    patch: EventPatch,
    shareChanged = false,
    typing = false,
  ) => {
    const base = eventRef.current
    if (!base) return
    const local = buildPendingEventUpdate(base, patch, shareChanged)
    eventRef.current = local
    setEvent(local)
    await saveLocalEvent(local)
    await enqueuePending('event', local.id, 'upsert', typing ? { typing: true } : {})
    nudgeSync(typing ? { typing: true } : {})
    setSaved(true)
  }
  savePatchRef.current = patchLocal

  useEffect(() => {
    if (!event || loading) return
    if (!title.trim() || !startTime) {
      dirtyRef.current = true
      return
    }
    const nextLocation = location.trim() ? location.trim() : null
    const nextMeetingUrl = meetingUrl.trim() ? meetingUrl.trim() : null
    const patch: EventPatch = {
      title,
      description,
      startTime,
      endTime: endTime || startTime,
      location: nextLocation,
      meetingUrl: nextMeetingUrl,
      isAllDay,
      reminderEnabled,
    }
    const changed =
      patch.title !== event.title ||
      patch.description !== event.description ||
      patch.startTime !== event.startTime ||
      (patch.endTime ?? null) !== (event.endTime || event.startTime || null) ||
      (patch.location ?? null) !== (event.location ?? null) ||
      (patch.meetingUrl ?? null) !== (event.meetingUrl ?? null) ||
      Boolean(patch.isAllDay) !== Boolean(event.isAllDay) ||
      Boolean(patch.reminderEnabled) !== Boolean(event.reminderEnabled)
    if (!changed) {
      dirtyRef.current = false
      pendingPatchRef.current = null
      if (timerRef.current) {
        window.clearTimeout(timerRef.current)
        timerRef.current = null
      }
      return
    }
    dirtyRef.current = true
    pendingPatchRef.current = patch
    if (timerRef.current) window.clearTimeout(timerRef.current)
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null
      const latest = pendingPatchRef.current
      if (!latest) return
      pendingPatchRef.current = null
      void savePatchRef
        .current(latest, Boolean(eventRef.current?.shareChanged), true)
        .finally(() => {
          if (!pendingPatchRef.current) dirtyRef.current = false
        })
    }, 200)
    return () => {
      if (timerRef.current) {
        window.clearTimeout(timerRef.current)
        timerRef.current = null
      }
    }
  }, [
    title,
    description,
    startTime,
    endTime,
    location,
    meetingUrl,
    isAllDay,
    reminderEnabled,
    event,
    loading,
  ])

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
        void savePatchRef.current(pending, Boolean(eventRef.current?.shareChanged), true)
      }
    }
  }, [])

  const save = async () => {
    if (!event || busy || !title.trim() || !startTime) return
    if (timerRef.current) {
      window.clearTimeout(timerRef.current)
      timerRef.current = null
    }
    pendingPatchRef.current = null
    dirtyRef.current = false
    setBusy(true)
    setError(null)
    const patch = {
      title,
      description,
      startTime,
      endTime: endTime || startTime,
      location: location.trim() ? location.trim() : null,
      meetingUrl: meetingUrl.trim() ? meetingUrl.trim() : null,
      isAllDay,
      reminderEnabled,
    }
    try {
      await patchLocal(patch, Boolean(event.shareChanged))
    } finally {
      setBusy(false)
    }
  }

  const shareUrl = (targetId: string) => `${window.location.origin}/events/${targetId}`

  const setShared = async (next: boolean): Promise<string | null> => {
    if (!event) return null
    await patchLocal({ isPublic: next }, true)
    return next ? shareUrl(event.id) : null
  }

  const openSharePanel = () => {
    if (!event) return
    openShare({
      resourceType: 'event',
      resourceId: event.id,
      title: event.title || 'Untitled',
      isPublic: event.isPublic,
      accentColor: '#22C55E',
      description: 'Share this event with a public link. Stop sharing anytime from this panel.',
      getShareUrl: async () => (event.isPublic ? shareUrl(event.id) : setShared(true)),
      enableShare: () => setShared(true),
      disableShare: async () => {
        await setShared(false)
      },
    })
  }

  const toggleReminder = async () => {
    if (!event || busy) return
    setBusy(true)
    try {
      const next = !reminderEnabled
      setReminderEnabled(next)
      await patchLocal({ reminderEnabled: next }, Boolean(event.shareChanged))
    } finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    if (!event || busy) return
    setBusy(true)
    try {
      if (timerRef.current) {
        window.clearTimeout(timerRef.current)
        timerRef.current = null
      }
      pendingPatchRef.current = null
      dirtyRef.current = false
      if (event.localOnly && event.pendingAction === 'create') {
        await deleteLocalEvent(id).catch(() => {})
        await cancelPending('event', id)
      } else {
        await saveLocalEvent(buildPendingEventDelete(event))
        await enqueuePending('event', id, 'delete')
        nudgeSync()
      }
      api.close()
    } finally {
      setBusy(false)
    }
  }

  const openDateTimePicker = () => {
    sidebar.push({
      key: 'datetime-picker',
      width: 460,
      render: (pickerApi) => (
        <DateTimePickerLayer
          api={pickerApi}
          parentKey={api.key}
          start={startTime || null}
          end={endTime || null}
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

  return (
    <SidebarFrame
      dataSearchHit={`event:${id}`}
      icon={<Calendar size={15} />}
      accent="#22C55E"
      title={event?.title || 'Event'}
      titleAccessory={event ? <SyncStatusDot kind="event" id={event.id} /> : undefined}
      subtitle={event ? formatSidebarDay(event.startTime) : loading ? 'Loading...' : 'Not found'}
      onBack={() => api.close()}
      headerActions={
        event ? (
          <>
            <button
              type="button"
              onClick={() => void toggleReminder()}
              disabled={busy}
              title={reminderEnabled ? 'Turn off reminder' : 'Remind me before it starts'}
              className={`flex h-8 w-8 items-center justify-center rounded-xl border transition-all disabled:opacity-40 ${
                reminderEnabled
                  ? 'border-[#22C55E]/40 bg-[#22C55E]/15 text-[#22C55E]'
                  : 'border-white/10 bg-[#0A0908] text-white/60 hover:border-white/20 hover:text-white'
              }`}
            >
              {reminderEnabled ? <Bell size={14} /> : <BellOff size={14} />}
            </button>
            <button
              type="button"
              onClick={openSharePanel}
              disabled={busy}
              title={event.isPublic ? 'Manage sharing' : 'Share publicly'}
              className={`flex h-8 w-8 items-center justify-center rounded-xl border transition-all disabled:opacity-40 ${
                event.isPublic
                  ? 'border-[#22C55E]/40 bg-[#22C55E]/15 text-[#22C55E]'
                  : 'border-white/10 bg-[#0A0908] text-white/60 hover:border-white/20 hover:text-white'
              }`}
            >
              {event.isPublic ? <GlobeLock size={14} /> : <Globe size={14} />}
            </button>
            <ObjectOverflowButton
  kind="event"
  id={event.id}
  title={event.title || 'Untitled'}
  workspaceId={event.workspaceId ?? null}
  row={event}
  onDelete={remove}
  disabled={busy}
/>
          </>
        ) : undefined
      }
      footer={
        event ? (
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-[10px] text-white/35">
              {saved ? 'Saved' : 'Unsaved changes'}
            </span>
            <div className="flex items-center gap-2">
              <SidebarGhostButton onClick={() => api.close()}>Close</SidebarGhostButton>
              <SidebarDoneButton
                onClick={() => void save()}
                busy={busy}
                disabled={!title.trim() || !startTime}
                label="Save event"
                accent="#22C55E"
              />
            </div>
          </div>
        ) : undefined
      }
    >
      {loading ? (
        <p className="py-12 text-center text-xs text-white/35">Loading event...</p>
      ) : !event ? (
        <p className="py-12 text-center text-xs text-white/35">This event could not be found.</p>
      ) : (
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-1">
            <SidebarLabel>Event Title</SidebarLabel>
            <input
              value={title}
              onChange={(input) => {
                setTitle(input.target.value)
                setSaved(false)
              }}
              placeholder="Event title"
              maxLength={206}
              className="w-full border-0 border-b border-white/10 bg-transparent px-0 py-1.5 text-xl font-bold text-white placeholder-white/20 outline-none transition-colors focus:border-[#22C55E] [font-family:var(--font-display)]"
            />
          </div>

          <button
            type="button"
            onClick={openDateTimePicker}
            className="group flex w-full items-center gap-3 rounded-2xl border border-white/10 bg-black p-3.5 text-left transition-all hover:border-[#6366F1]/40 hover:bg-white/[0.02]"
          >
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#6366F1]/30 bg-[#6366F1]/15 text-[#818CF8]">
              <CalendarDays size={16} />
            </div>
            <div className="min-w-0 flex-1">
              <p className="font-mono text-[10px] font-bold tracking-widest text-white/35 uppercase">
                When
              </p>
              <p className="mt-0.5 truncate text-sm font-bold text-white">
                {startTime ? formatSidebarDay(startTime) : 'Select a date'}
              </p>
              {startTime && (
                <p className="mt-0.5 font-mono text-[11px] text-white/45">
                  {formatSidebarClock(startTime)} - {formatSidebarClock(endTime || startTime)}
                </p>
              )}
            </div>
            <span className="text-[10px] font-mono font-bold tracking-wider text-[#818CF8] uppercase">
              Edit
            </span>
          </button>

          <button
            type="button"
            onClick={openLocationPicker}
            className="group flex w-full items-center gap-3 rounded-2xl border border-white/10 bg-black p-3.5 text-left transition-all hover:border-[#10B981]/40 hover:bg-white/[0.02]"
          >
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#10B981]/30 bg-[#10B981]/15 text-[#34D399]">
              <MapPin size={16} />
            </div>
            <div className="min-w-0 flex-1">
              <p className="font-mono text-[10px] font-bold tracking-widest text-white/35 uppercase">
                Where
              </p>
              <p className={`mt-0.5 truncate text-sm font-bold ${location ? 'text-white' : 'text-white/35'}`}>
                {location || 'Add a place or meeting link'}
              </p>
              {meetingUrl && (
                <p className="mt-0.5 flex items-center gap-1 truncate font-mono text-[11px] text-[#818CF8]">
                  <Video size={11} /> {meetingUrl}
                </p>
              )}
            </div>
            <span className="text-[10px] font-mono font-bold tracking-wider text-[#34D399] uppercase">
              Edit
            </span>
          </button>

          <div className="flex items-center justify-between rounded-2xl border border-white/5 bg-[#1C1A18] px-3.5 py-2.5">
            <SidebarLabel>All day</SidebarLabel>
            <button
              type="button"
              onClick={() => {
                setIsAllDay((value) => !value)
                setSaved(false)
              }}
              className={`rounded-lg border px-2.5 py-1 font-mono text-[10px] font-black tracking-wider uppercase transition-colors ${
                isAllDay
                  ? 'border-[#22C55E]/40 bg-[#22C55E]/15 text-[#22C55E]'
                  : 'border-white/10 bg-white/[0.03] text-white/45'
              }`}
            >
              {isAllDay ? 'Yes' : 'No'}
            </button>
          </div>

          <div className="flex flex-col gap-1">
            <SidebarLabel>About</SidebarLabel>
            <div className="rounded-2xl border border-white/10 bg-[#0A0908] px-3.5 py-2 transition-colors focus-within:border-[#22C55E]/40">
              <MarkdownEditor
                value={description}
                onChange={(next) => {
                  setDescription(next)
                  setSaved(false)
                }}
                placeholder="Write your event..."
                minHeight={140}
              />
            </div>
          </div>

          {event.isPublic && (
            <SidebarCard className="flex items-center gap-2 border-[#22C55E]/25 bg-[#22C55E]/10 text-[11px] text-white/60">
              <Globe size={13} className="text-[#22C55E]" />
              <span>Anyone with the public link can view this event.</span>
            </SidebarCard>
          )}

          <ObjectMetadataCard
            id={event.id}
            workspaceId={event.workspaceId}
            createdAt={event.createdAt}
            updatedAt={event.updatedAt}
          />

          {error && (
            <p className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-400">
              {error}
            </p>
          )}
        </div>
      )}
    </SidebarFrame>
  )
}
