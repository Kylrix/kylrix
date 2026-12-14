import { useEffect, useState } from 'react'
import { useRouter } from '@tanstack/react-router'
import {
  Calendar,
  Check,
  ChevronDown,
  MapPin,
  RotateCcw,
  Video,
} from 'lucide-react'
import type { SidebarLayerApi } from '../sidebar/NativeSidebar'
import { useNativeSidebar, useSidebarPanel } from '../sidebar/NativeSidebar'
import { SidebarFrame, SidebarLabel } from '../sidebar/SidebarChrome'
import {
  DateTimePickerLayer,
  LocationPickerLayer,
} from '../sidebar/SidebarPickers'
import type {
  DateTimePickerMessage,
  LocationPickerMessage,
} from '../sidebar/SidebarPickers'
import { createEvent } from '../../server/events'
import type { EventItem } from '../../server/events'
import { buildLocalEvent, saveLocalEvent } from '../../lib/offline/event-store'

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
  signedIn,
  onLocalSaved,
}: {
  api: SidebarLayerApi
  workspaceId: string | null
  signedIn: boolean
  onLocalSaved?: (event: EventItem) => void
}) {
  const router = useRouter()
  const sidebar = useNativeSidebar()
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [location, setLocation] = useState('')
  const [meetingUrl, setMeetingUrl] = useState('')
  const [startTime, setStartTime] = useState(defaultStart)
  const [endTime, setEndTime] = useState(defaultEnd)
  const [isPublic, setIsPublic] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(
    () =>
      api.subscribe((payload) => {
        const message = payload as DateTimePickerMessage | LocationPickerMessage
        if (message.type === 'datetime-picked') {
          if (message.start) setStartTime(message.start)
          if (message.end) setEndTime(message.end)
        } else {
          setLocation(message.location)
          setMeetingUrl(message.meetingUrl)
        }
      }),
    [api],
  )

  const clearAll = () => {
    setTitle('')
    setDescription('')
    setLocation('')
    setMeetingUrl('')
    setStartTime(defaultStart())
    setEndTime(defaultEnd())
    setIsPublic(false)
    setError(null)
  }

  const openDateTimePicker = () => {
    sidebar.push({
      key: 'datetime-picker',
      width: 460,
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
      const start = new Date(startTime).toISOString()
      const end = new Date(endTime || startTime).toISOString()
      if (!signedIn) {
        const saved = {
          ...buildLocalEvent({
            title,
            description,
            location,
            meetingUrl,
            startTime: start,
            endTime: end,
            workspaceId,
          }),
          isPublic,
        }
        await saveLocalEvent(saved)
        onLocalSaved?.(saved)
      } else {
        try {
          await createEvent({
            data: {
              title,
              description,
              location,
              meetingUrl,
              startTime: start,
              endTime: end,
              workspaceId,
            },
          })
          await router.invalidate()
        } catch {
          const saved = {
            ...buildLocalEvent({
              title,
              description,
              location,
              meetingUrl,
              startTime: start,
              endTime: end,
              workspaceId,
            }),
            isPublic,
          }
          await saveLocalEvent(saved)
          onLocalSaved?.(saved)
        }
      }
      clearAll()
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
      subtitle={signedIn ? 'Plan something on a date' : 'Saves on this device'}
      onBack={() => api.close()}
      headerActions={
        <>
          <button
            type="button"
            onClick={clearAll}
            className="flex shrink-0 items-center gap-1.5 rounded-xl border border-red-500/20 px-2.5 py-1 text-xs font-bold text-red-400 transition-all hover:bg-white/5 hover:text-red-300"
          >
            <RotateCcw size={13} />
            <span>Clear</span>
          </button>
          <button
            type="button"
            onClick={() => void submit()}
            disabled={busy || !title.trim()}
            className="flex shrink-0 items-center gap-1.5 rounded-xl border border-[#22C55E]/30 bg-[#22C55E]/15 px-3 py-1.5 text-xs font-extrabold text-[#22C55E] transition-all hover:bg-[#22C55E]/25 disabled:opacity-40"
          >
            <Check size={13} strokeWidth={3} />
            <span>{busy ? 'Saving...' : 'Save'}</span>
          </button>
        </>
      }
      footer={
        <div className="flex items-center justify-between gap-2">
          <div className="flex flex-wrap gap-1.5">
            {(['private', 'public'] as const).map((value) => {
              const active = (value === 'public') === isPublic
              return (
                <button
                  key={value}
                  type="button"
                  onClick={() => setIsPublic(value === 'public')}
                  className={`rounded-lg border px-2.5 py-1 font-mono text-[10px] font-black tracking-wider uppercase transition-colors ${
                    active
                      ? 'border-[#22C55E]/40 bg-[#22C55E]/15 text-[#22C55E]'
                      : 'border-white/10 bg-white/[0.03] text-white/45'
                  }`}
                >
                  {value}
                </button>
              )
            })}
            <button
              type="button"
              onClick={openLocationPicker}
              className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 font-mono text-[10px] font-black tracking-wider uppercase transition-colors ${
                meetingUrl
                  ? 'border-[#6366F1]/40 bg-[#6366F1]/15 text-[#6366F1]'
                  : 'border-white/10 bg-white/[0.03] text-white/45'
              }`}
            >
              <Video size={11} />
              Call
            </button>
          </div>
          <button
            type="button"
            onClick={() => void submit()}
            disabled={busy || !title.trim()}
            className="flex shrink-0 items-center gap-1.5 rounded-xl bg-[#22C55E] px-4 py-2 font-mono text-xs font-extrabold tracking-wider text-black uppercase shadow-[0_4px_12px_rgba(34,197,94,0.25)] transition-all hover:bg-[#16A34A] disabled:opacity-40"
          >
            <Check size={14} strokeWidth={3} />
            <span>{busy ? 'Saving...' : 'Create Event'}</span>
          </button>
        </div>
      }
    >
      <form
        onSubmit={(event) => {
          event.preventDefault()
          void submit()
        }}
        className="flex flex-col gap-2.5"
      >
        <input
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          placeholder="Give your event a name..."
          autoFocus
          maxLength={206}
          className="w-full shrink-0 rounded-xl border border-white/5 bg-white/[0.02] px-3 py-2 text-xl font-black text-white placeholder-white/20 outline-none transition-all focus:border-[#22C55E]/30 [font-family:var(--font-display)]"
        />

        <textarea
          value={description}
          onChange={(event) => setDescription(event.target.value)}
          placeholder="Write your event..."
          rows={7}
          className="min-h-[180px] w-full resize-none rounded-xl border border-white/[0.06] bg-transparent px-3 py-2 text-lg text-white placeholder-white/20 outline-none transition-all hover:border-white/10 focus:border-[#22C55E]/30"
        />

        <button
          type="button"
          onClick={openDateTimePicker}
          className="group flex w-full items-center justify-between rounded-xl border border-white/10 bg-black/40 p-2.5 text-left transition-all hover:bg-black/60"
        >
          <div className="flex items-center gap-2.5">
            <div className="rounded-lg bg-[#6366F1]/15 p-1.5 text-[#6366F1]">
              <Calendar size={16} />
            </div>
            <div className="flex flex-col">
              <span className="text-xs font-extrabold text-white">
                {startDate.toLocaleDateString('en-US', {
                  weekday: 'short',
                  month: 'short',
                  day: 'numeric',
                  year: 'numeric',
                })}
              </span>
              <span className="font-mono text-[10px] text-white/50">
                {startDate.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} -{' '}
                {endDate.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
              </span>
            </div>
          </div>
          <ChevronDown size={16} className="text-white/40 transition-colors group-hover:text-white" />
        </button>

        <label className="flex items-center gap-2 font-mono text-[10px] tracking-wider text-white/40 uppercase">
          <MapPin size={14} />
          <input
            value={location}
            onChange={(event) => setLocation(event.target.value)}
            placeholder="Location (optional)"
            className="flex-1 rounded-lg border border-white/5 bg-black/40 px-2 py-1.5 text-xs tracking-normal text-white normal-case placeholder:text-white/25"
          />
        </label>

        {meetingUrl && (
          <div className="flex items-center gap-2 rounded-xl border border-[#6366F1]/20 bg-[#6366F1]/10 px-3 py-2 text-xs text-[#818CF8]">
            <Video size={13} />
            <span className="truncate">{meetingUrl}</span>
          </div>
        )}

        {!signedIn && (
          <p className="rounded-xl border border-white/10 bg-[#0A0908] px-3 py-2 text-xs text-white/45">
            This event saves on this device first. Sign in whenever you want it to sync everywhere.
          </p>
        )}

        {error && (
          <p className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-400">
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
  signedIn,
  onLocalSaved,
}: {
  open: boolean
  onClose: () => void
  workspaceId: string | null
  signedIn: boolean
  onLocalSaved?: (event: EventItem) => void
}) {
  useSidebarPanel(open, {
    key: 'event-composer',
    width: 480,
    render: (api) => (
      <EventComposerContent
        api={{
          ...api,
          close: (result) => {
            api.close(result)
            onClose()
          },
        }}
        workspaceId={workspaceId}
        signedIn={signedIn}
        onLocalSaved={onLocalSaved}
      />
    ),
  })
  return null
}
