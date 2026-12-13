import { useEffect, useState } from 'react'
import { createFileRoute, Link, useNavigate, useRouter } from '@tanstack/react-router'
import { ArrowLeft, CalendarDays, Globe, GlobeLock, Trash2 } from 'lucide-react'
import { EmptyState, PageHeader } from '../components/shell/PageHeader'
import { SignInButton } from '../components/auth/SignInButton'
import { formatDateLabel, formatTimeLabel } from '../lib/format'
import type { EventItem } from '../server/events'
import { deleteEvent, getEvent, setEventPublic, updateEvent } from '../server/events'
import { readCache } from '../lib/offline/store'
import { getCurrentSession } from '../server/session'

export const Route = createFileRoute('/_app/events/$id')({
  loader: async ({ params }) => {
    try {
      const user = await getCurrentSession()
      const event = user ? await getEvent({ data: { id: params.id } }) : null
      return { signedIn: Boolean(user), event, offline: false }
    } catch {
      return { signedIn: false, event: null, offline: true }
    }
  },
  component: EventDetailPage,
})

function toLocalInput(value: string | null): string {
  if (!value) return ''
  const date = new Date(value)
  if (!Number.isFinite(date.getTime())) return ''
  const pad = (part: number) => String(part).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}

function EventDetailPage() {
  const { signedIn, event, offline } = Route.useLoaderData()
  const { id } = Route.useParams()
  const router = useRouter()
  const navigate = useNavigate()

  const [title, setTitle] = useState(event?.title ?? '')
  const [description, setDescription] = useState(event?.description ?? '')
  const [startTime, setStartTime] = useState(toLocalInput(event?.startTime ?? null))
  const [endTime, setEndTime] = useState(toLocalInput(event?.endTime ?? null))
  const [location, setLocation] = useState(event?.location ?? '')
  const [meetingUrl, setMeetingUrl] = useState(event?.meetingUrl ?? '')
  const [isAllDay, setIsAllDay] = useState(event?.isAllDay ?? false)
  const [isPublic, setIsPublic] = useState(event?.isPublic ?? false)
  const [busy, setBusy] = useState(false)
  const [saved, setSaved] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [cachedEvent, setCachedEvent] = useState<EventItem | null>(null)

  useEffect(() => {
    if (!offline) return
    let cancelled = false
    void readCache<EventItem>('events').then((rows) => {
      if (!cancelled) setCachedEvent(rows.find((row) => row.id === id) ?? null)
    })
    return () => {
      cancelled = true
    }
  }, [offline, id])

  useEffect(() => {
    setTitle(event?.title ?? '')
    setDescription(event?.description ?? '')
    setStartTime(toLocalInput(event?.startTime ?? null))
    setEndTime(toLocalInput(event?.endTime ?? null))
    setLocation(event?.location ?? '')
    setMeetingUrl(event?.meetingUrl ?? '')
    setIsAllDay(event?.isAllDay ?? false)
    setIsPublic(event?.isPublic ?? false)
  }, [
    event?.id,
    event?.title,
    event?.description,
    event?.startTime,
    event?.endTime,
    event?.location,
    event?.meetingUrl,
    event?.isAllDay,
    event?.isPublic,
  ])

  if (offline) {
    if (!cachedEvent) {
      return (
        <EmptyState
          icon={<CalendarDays size={22} />}
          title="You are offline"
          description="This event is not saved on this device. Open it again when you reconnect."
        />
      )
    }
    return (
      <>
        <Link
          to="/events"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-[var(--ob-primary)] hover:underline"
        >
          <ArrowLeft size={14} />
          Back to events
        </Link>
        <div className="mt-4 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-6">
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <span className="rounded-full border border-[var(--ob-border)] px-2 py-0.5 text-[10px] font-medium text-[var(--ob-text-subtle)]">
              Saved copy
            </span>
            <span className="text-[11px] text-[var(--ob-text-subtle)]">
              {formatDateLabel(cachedEvent.startTime)} ·{' '}
              {formatTimeLabel(cachedEvent.startTime, cachedEvent.isAllDay)}
            </span>
          </div>
          <h1 className="text-xl font-semibold text-[var(--ob-text-strong)]">
            {cachedEvent.title || 'Untitled event'}
          </h1>
          {cachedEvent.location && (
            <p className="mt-1 text-sm text-[var(--ob-text-muted)]">{cachedEvent.location}</p>
          )}
          {cachedEvent.description && (
            <p className="mt-3 whitespace-pre-wrap text-sm leading-7 text-[var(--ob-text)]">
              {cachedEvent.description}
            </p>
          )}
        </div>
      </>
    )
  }

  if (!signedIn) {
    return (
      <EmptyState
        icon={<CalendarDays size={22} />}
        title="Sign in to open this event"
        description="Events are tied to your account."
        action={
          <SignInButton />
        }
      />
    )
  }

  if (!event) {
    return (
      <>
        <PageHeader title="Event not found" description="It may have been deleted." />
        <Link
          to="/events"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-[var(--ob-primary)] hover:underline"
        >
          <ArrowLeft size={14} />
          Back to events
        </Link>
      </>
    )
  }

  const save = async () => {
    if (busy || !title.trim() || !startTime) return
    setBusy(true)
    setError(null)
    try {
      await updateEvent({
        data: {
          id,
          title,
          description,
          startTime: new Date(startTime).toISOString(),
          endTime: endTime ? new Date(endTime).toISOString() : new Date(startTime).toISOString(),
          location: location.trim() ? location : null,
          meetingUrl: meetingUrl.trim() ? meetingUrl : null,
          isAllDay,
        },
      })
      await router.invalidate()
      setSaved(true)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not save the event')
    } finally {
      setBusy(false)
    }
  }

  const toggleShare = async () => {
    setBusy(true)
    setError(null)
    try {
      const result = await setEventPublic({ data: { id, isPublic: !isPublic } })
      setIsPublic(result.isPublic)
      await router.invalidate()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not change sharing')
    } finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    setBusy(true)
    try {
      await deleteEvent({ data: { id } })
      await router.invalidate()
      await navigate({ to: '/events' })
    } finally {
      setBusy(false)
    }
  }

  const inputClass =
    'rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 py-2 text-sm text-[var(--ob-text)] outline-none focus:border-[var(--ob-primary)]'

  return (
    <div className="mx-auto max-w-3xl">
      <div className="mb-4 flex items-center justify-between gap-3">
        <Link
          to="/events"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-[var(--ob-text-muted)] transition-colors hover:text-[var(--ob-text)]"
        >
          <ArrowLeft size={15} />
          Events
        </Link>
        <div className="flex items-center gap-1.5">
          {isPublic && (
            <Link
              to="/e/$id"
              params={{ id }}
              className="inline-flex items-center gap-1 rounded-lg border border-[var(--ob-border)] px-2.5 py-1.5 text-xs font-medium text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)]"
            >
              <Globe size={12} />
              Public page
            </Link>
          )}
          <button
            type="button"
            onClick={() => void toggleShare()}
            disabled={busy}
            aria-pressed={isPublic}
            aria-label={isPublic ? 'Stop sharing publicly' : 'Share publicly'}
            className={`flex h-8 w-8 items-center justify-center rounded-lg border transition-colors disabled:opacity-50 ${
              isPublic
                ? 'border-[var(--ob-primary)] bg-[var(--ob-chip)] text-[var(--ob-text-strong)]'
                : 'border-[var(--ob-border)] text-[var(--ob-text-muted)] hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)]'
            }`}
          >
            {isPublic ? <GlobeLock size={14} /> : <Globe size={14} />}
          </button>
          <button
            type="button"
            onClick={() => {
              if (!confirmDelete) {
                setConfirmDelete(true)
                return
              }
              setConfirmDelete(false)
              void remove()
            }}
            disabled={busy}
            aria-label={confirmDelete ? 'Confirm delete event' : 'Delete event'}
            title={confirmDelete ? 'Click again to delete' : 'Delete event'}
            className={`flex h-8 items-center justify-center rounded-lg border border-[var(--ob-border)] transition-colors hover:bg-[var(--ob-hover)] disabled:opacity-50 ${
              confirmDelete
                ? 'px-2 text-xs font-semibold text-[var(--ob-danger)]'
                : 'w-8 text-[var(--ob-text-muted)] hover:text-[var(--ob-danger)]'
            }`}
          >
            {confirmDelete ? 'Delete?' : <Trash2 size={14} />}
          </button>
        </div>
      </div>

      <div className="rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-5 sm:p-6">
        <input
          value={title}
          onChange={(input) => {
            setTitle(input.target.value)
            setSaved(false)
          }}
          placeholder="Event title"
          maxLength={206}
          className="w-full bg-transparent text-2xl font-semibold tracking-tight text-[var(--ob-text-strong)] outline-none placeholder:text-[var(--ob-text-subtle)]"
        />
        <textarea
          value={description}
          onChange={(input) => {
            setDescription(input.target.value)
            setSaved(false)
          }}
          placeholder="Agenda, notes, or context"
          rows={5}
          className="mt-4 min-h-[120px] w-full resize-y bg-transparent text-sm leading-7 text-[var(--ob-text)] outline-none placeholder:text-[var(--ob-text-subtle)]"
        />

        <div className="mt-4 flex flex-wrap items-end gap-3">
          <label className="flex flex-col gap-1 text-xs text-[var(--ob-text-muted)]">
            Starts
            <input
              type="datetime-local"
              value={startTime}
              onChange={(input) => {
                setStartTime(input.target.value)
                setSaved(false)
              }}
              className={inputClass}
            />
          </label>
          <label className="flex flex-col gap-1 text-xs text-[var(--ob-text-muted)]">
            Ends (optional)
            <input
              type="datetime-local"
              value={endTime}
              onChange={(input) => {
                setEndTime(input.target.value)
                setSaved(false)
              }}
              className={inputClass}
            />
          </label>
          <label className="flex items-center gap-2 pb-2.5 text-sm text-[var(--ob-text)]">
            <input
              type="checkbox"
              checked={isAllDay}
              onChange={(input) => {
                setIsAllDay(input.target.checked)
                setSaved(false)
              }}
              className="accent-[var(--ob-primary)]"
            />
            All day
          </label>
        </div>

        <label className="mt-3 flex flex-col gap-1 text-xs text-[var(--ob-text-muted)]">
          Location
          <input
            value={location}
            onChange={(input) => {
              setLocation(input.target.value)
              setSaved(false)
            }}
            placeholder="Where is it?"
            maxLength={300}
            className={inputClass}
          />
        </label>

        <label className="mt-3 flex flex-col gap-1 text-xs text-[var(--ob-text-muted)]">
          Join link
          <input
            value={meetingUrl}
            onChange={(input) => {
              setMeetingUrl(input.target.value)
              setSaved(false)
            }}
            placeholder="Video call or meeting link"
            type="url"
            maxLength={500}
            className={inputClass}
          />
        </label>

        {error && (
          <p className="mt-3 rounded-xl border border-[var(--ob-danger)]/40 bg-[var(--ob-danger-soft)] px-3 py-2 text-sm text-[var(--ob-danger)]">
            {error}
          </p>
        )}

        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--ob-border)] pt-4">
          <span className="text-[11px] text-[var(--ob-text-subtle)]">
            {formatDateLabel(event.startTime)} · {formatTimeLabel(event.startTime, event.isAllDay)}
          </span>
          <div className="flex items-center gap-2">
            {saved && <span className="text-xs text-[var(--ob-success)]">Saved</span>}
            <button
              type="button"
              onClick={() => void save()}
              disabled={busy || !title.trim() || !startTime}
              className="rounded-xl bg-[var(--ob-primary)] px-4 py-2 text-sm font-semibold text-[var(--ob-on-primary)] transition-opacity hover:opacity-90 disabled:opacity-50"
            >
              {busy ? 'Saving…' : 'Save'}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
