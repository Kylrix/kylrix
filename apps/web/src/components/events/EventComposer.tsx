import { useState } from 'react'
import { useRouter } from '@tanstack/react-router'
import { Panel } from '../shell/Panel'
import { createEvent } from '../../server/events'
import type { EventItem } from '../../server/events'
import { buildLocalEvent, saveLocalEvent } from '../../lib/offline/event-store'

function defaultStart(): string {
  const date = new Date()
  date.setMinutes(0, 0, 0)
  date.setHours(date.getHours() + 1)
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000)
  return local.toISOString().slice(0, 16)
}

function defaultEnd(): string {
  const date = new Date()
  date.setMinutes(0, 0, 0)
  date.setHours(date.getHours() + 2)
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000)
  return local.toISOString().slice(0, 16)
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
  const router = useRouter()
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [location, setLocation] = useState('')
  const [meetingUrl, setMeetingUrl] = useState('')
  const [startTime, setStartTime] = useState(defaultStart)
  const [endTime, setEndTime] = useState(defaultEnd)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (busy) return
    setError(null)
    setBusy(true)
    try {
      const start = new Date(startTime).toISOString()
      const end = new Date(endTime || startTime).toISOString()
      if (!signedIn) {
        const saved = buildLocalEvent({
          title,
          description,
          location,
          meetingUrl,
          startTime: start,
          endTime: end,
          workspaceId,
        })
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
          const saved = buildLocalEvent({
            title,
            description,
            location,
            meetingUrl,
            startTime: start,
            endTime: end,
            workspaceId,
          })
          await saveLocalEvent(saved)
          onLocalSaved?.(saved)
        }
      }
      setTitle('')
      setDescription('')
      setLocation('')
      setMeetingUrl('')
      onClose()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not save the event')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Panel
      open={open}
      onClose={() => {
        if (!busy) onClose()
      }}
      title="New event"
      width={440}
    >
      <form onSubmit={submit} className="flex flex-col p-4">
        <input
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          placeholder="Event title"
          autoFocus
          maxLength={206}
          className="rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3.5 py-2.5 text-sm text-[var(--ob-text-strong)] outline-none placeholder:text-[var(--ob-text-subtle)] focus:border-[var(--ob-primary)]"
        />

        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <label className="flex flex-col gap-1">
            <span className="text-[10px] font-medium tracking-wider uppercase text-[var(--ob-text-subtle)]">
              Starts
            </span>
            <input
              type="datetime-local"
              value={startTime}
              onChange={(event) => setStartTime(event.target.value)}
              required
              className="rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 py-2 text-sm text-[var(--ob-text)] outline-none focus:border-[var(--ob-primary)]"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-[10px] font-medium tracking-wider uppercase text-[var(--ob-text-subtle)]">
              Ends
            </span>
            <input
              type="datetime-local"
              value={endTime}
              onChange={(event) => setEndTime(event.target.value)}
              className="rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 py-2 text-sm text-[var(--ob-text)] outline-none focus:border-[var(--ob-primary)]"
            />
          </label>
        </div>

        <input
          value={location}
          onChange={(event) => setLocation(event.target.value)}
          placeholder="Location or link (optional)"
          className="mt-3 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3.5 py-2.5 text-sm text-[var(--ob-text)] outline-none placeholder:text-[var(--ob-text-subtle)] focus:border-[var(--ob-primary)]"
        />
        <input
          value={meetingUrl}
          onChange={(event) => setMeetingUrl(event.target.value)}
          placeholder="Join link (optional)"
          type="url"
          maxLength={500}
          className="mt-3 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3.5 py-2.5 text-sm text-[var(--ob-text)] outline-none placeholder:text-[var(--ob-text-subtle)] focus:border-[var(--ob-primary)]"
        />
        <textarea
          value={description}
          onChange={(event) => setDescription(event.target.value)}
          placeholder="Agenda or notes (optional)"
          rows={3}
          className="mt-3 resize-y rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3.5 py-2.5 text-sm leading-6 text-[var(--ob-text)] outline-none placeholder:text-[var(--ob-text-subtle)] focus:border-[var(--ob-primary)]"
        />

        {!signedIn && (
          <p className="mt-3 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 py-2 text-xs text-[var(--ob-text-muted)]">
            This event saves on this device first. Sign in whenever you want it to sync everywhere.
          </p>
        )}

        {error && (
          <p className="mt-3 rounded-xl border border-[var(--ob-danger)]/40 bg-[var(--ob-danger-soft)] px-3 py-2 text-sm text-[var(--ob-danger)]">
            {error}
          </p>
        )}

        <div className="mt-4 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="rounded-xl px-3.5 py-2 text-sm font-medium text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)] disabled:opacity-60"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={busy || !title.trim()}
            className="rounded-xl bg-[var(--ob-primary)] px-4 py-2 text-sm font-semibold text-[var(--ob-on-primary)] transition-opacity hover:opacity-90 disabled:opacity-50"
          >
            {busy ? 'Saving…' : 'Save event'}
          </button>
        </div>
      </form>
    </Panel>
  )
}
