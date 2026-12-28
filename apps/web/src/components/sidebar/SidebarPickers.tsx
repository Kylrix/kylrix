import { useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import {
  Calendar,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  MapPin,
  Plus,
  Search,
  Tag as TagIcon,
  Trash2,
  Video,
} from 'lucide-react'
import type { SidebarLayerApi } from './NativeSidebar'
import {
  resolveAccent,
  SidebarDoneButton,
  SidebarFrame,
  SidebarGhostButton,
  SIDEBAR_INPUT,
} from './SidebarChrome'
import { listTags } from '../../server/tags'

const SIDEBAR_INPUT_NESTED = SIDEBAR_INPUT.replace('bg-[var(--ob-surface)]', 'bg-[var(--ob-canvas)]')

export type DatePickerMessage = { type: 'date-picked'; value: string | null }
export type DateTimePickerMessage = {
  type: 'datetime-picked'
  start: string | null
  end: string | null
}
export type LocationPickerMessage = {
  type: 'location-picked'
  location: string
  meetingUrl: string
}
export type TagPickerMessage = { type: 'tags-picked'; tags: string[] }

export type ChoiceOption = {
  value: string
  label: string
  description?: string
  meta?: string
  icon?: ReactNode
}

export function ChoicePickerLayer({
  api,
  title,
  subtitle,
  options,
  value,
  accent = '#6366F1',
  searchable = false,
  searchPlaceholder = 'Search options',
}: {
  api: SidebarLayerApi
  title: string
  subtitle?: string
  options: ChoiceOption[]
  value: string
  accent?: string
  searchable?: boolean
  searchPlaceholder?: string
}) {
  const [query, setQuery] = useState('')
  const tone = resolveAccent(accent)

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase()
    if (!needle) return options
    return options.filter((option) =>
      `${option.label} ${option.description ?? ''} ${option.meta ?? ''}`
        .toLowerCase()
        .includes(needle),
    )
  }, [options, query])

  return (
    <SidebarFrame
      icon={<Check size={15} />}
      accent={accent}
      title={title}
      subtitle={subtitle}
      onClose={() => api.close()}
    >
      <div className="flex flex-col gap-3">
        {(searchable || options.length > 8) && (
          <div className="relative">
            <Search
              size={14}
              className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-white"
            />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={searchPlaceholder}
              className={`${SIDEBAR_INPUT_NESTED} pl-8`}
            />
          </div>
        )}
        {visible.length === 0 ? (
          <p className="py-10 text-center text-xs text-white">No matching options.</p>
        ) : (
          <div className="flex flex-col gap-1">
            {visible.map((option) => {
              const active = option.value === value
              return (
                <button
                  key={option.value || '__empty__'}
                  type="button"
                  onClick={() => api.close(option.value)}
                  className={`flex w-full items-center gap-3 rounded-xl border px-3 py-2.5 text-left transition-colors ${
                    active
                      ? 'border-[var(--ob-border-strong)] bg-[var(--ob-canvas)] text-white'
                      : 'border-[var(--ob-border)] bg-[var(--ob-canvas)] text-white hover:border-[var(--ob-border-strong)] hover:text-white'
                  }`}
                >
                  {option.icon && (
                    <span
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border"
                      style={{
                        borderColor: `color-mix(in srgb, ${tone} 22%, transparent)`,
                        backgroundColor: `color-mix(in srgb, ${tone} 12%, transparent)`,
                        color: tone,
                      }}
                    >
                      {option.icon}
                    </span>
                  )}
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2">
                      <span className="truncate text-xs font-bold">{option.label}</span>
                      {option.meta && (
                        <span className="shrink-0 rounded-md border border-[var(--ob-border)] px-1.5 py-0.5 font-mono text-[9px] font-bold text-white uppercase">
                          {option.meta}
                        </span>
                      )}
                    </span>
                    {option.description && (
                      <span className="mt-0.5 block truncate text-[11px] text-white">
                        {option.description}
                      </span>
                    )}
                  </span>
                  {active && (
                    <span
                      className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full"
                      style={{ backgroundColor: `color-mix(in srgb, ${tone} 22%, transparent)`, color: tone }}
                    >
                      <Check size={12} strokeWidth={3} />
                    </span>
                  )}
                </button>
              )
            })}
          </div>
        )}
      </div>
    </SidebarFrame>
  )
}

function dateInputFrom(value: string | null | undefined): string {
  if (!value) return ''
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value
  const date = new Date(value)
  if (!Number.isFinite(date.getTime())) return ''
  const pad = (part: number) => String(part).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

function localInputFrom(value: string | null | undefined): string {
  if (!value) return ''
  const date = new Date(value)
  if (!Number.isFinite(date.getTime())) return ''
  const pad = (part: number) => String(part).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}

function isoFromLocalInput(value: string): string {
  return new Date(value).toISOString()
}

function offsetDate(days: number): string {
  const date = new Date()
  date.setDate(date.getDate() + days)
  const pad = (part: number) => String(part).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

function dateDisplayFrom(value: string): string {
  if (!value) return ''
  const parts = value.split('-').map(Number)
  if (parts.length !== 3 || parts.some((part) => !Number.isFinite(part))) return value
  const date = new Date(parts[0], parts[1] - 1, parts[2])
  if (!Number.isFinite(date.getTime())) return value
  return date.toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })
}

export function DatePickerLayer({
  api,
  parentKey,
  value,
  title = 'Due date',
  accent = '#A855F7',
  onPick,
}: {
  api: SidebarLayerApi
  parentKey?: string
  value: string | null
  title?: string
  accent?: string
  onPick?: (value: string | null) => void
}) {
  const initial = dateInputFrom(value)
  const [draft, setDraft] = useState(initial)
  const [monthAnchor, setMonthAnchor] = useState(() => {
    if (initial) {
      const [year, month] = initial.split('-').map(Number)
      if (Number.isFinite(year) && Number.isFinite(month)) return new Date(year, month - 1, 1)
    }
    const now = new Date()
    return new Date(now.getFullYear(), now.getMonth(), 1)
  })
  const accentTone = resolveAccent(accent)
  const today = offsetDate(0)

  const pad = (part: number) => String(part).padStart(2, '0')
  const dateValue = (year: number, month: number, day: number) =>
    `${year}-${pad(month + 1)}-${pad(day)}`

  const pickDate = (next: string) => {
    setDraft(next)
    if (next) {
      const [year, month] = next.split('-').map(Number)
      if (Number.isFinite(year) && Number.isFinite(month)) {
        setMonthAnchor(new Date(year, month - 1, 1))
      }
    }
  }

  const year = monthAnchor.getFullYear()
  const month = monthAnchor.getMonth()
  const daysInMonth = new Date(year, month + 1, 0).getDate()
  const firstWeekday = new Date(year, month, 1).getDay()
  const weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
  const monthLabel = monthAnchor.toLocaleDateString(undefined, {
    month: 'long',
    year: 'numeric',
  })
  const cells: Array<{ key: string; value: string; day: number } | null> = [
    ...Array.from({ length: firstWeekday }, () => null),
    ...Array.from({ length: daysInMonth }, (_, index) => {
      const day = index + 1
      return {
        key: dateValue(year, month, day),
        value: dateValue(year, month, day),
        day,
      }
    }),
  ]

  const apply = () => {
    const next = draft || null
    onPick?.(next)
    if (parentKey) {
      api.send(parentKey, { type: 'date-picked', value: next } satisfies DatePickerMessage)
    }
    api.close()
  }

  return (
    <SidebarFrame
      icon={<Calendar size={15} />}
      accent={accent}
      title={title}
      subtitle={draft ? dateDisplayFrom(draft) : 'Choose a date'}
      onClose={() => api.close()}
      footer={
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setDraft('')}
            className="flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-bold text-white hover:text-white"
          >
            <Trash2 size={12} />
            Clear
          </button>
          <div className="flex items-center gap-2">
            <SidebarGhostButton onClick={() => api.close()}>Cancel</SidebarGhostButton>
            <SidebarDoneButton onClick={apply} label="Set date" accent={accent} />
          </div>
        </div>
      }
    >
      <div className="flex flex-col gap-3">
        <div className="rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] p-3">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              aria-label="Previous month"
              onClick={() => setMonthAnchor(new Date(year, month - 1, 1))}
              className="flex h-8 w-8 items-center justify-center rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] text-white transition-colors hover:border-[var(--ob-border-strong)]"
            >
              <ChevronLeft size={15} />
            </button>
            <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-white">
              {monthLabel}
            </span>
            <button
              type="button"
              aria-label="Next month"
              onClick={() => setMonthAnchor(new Date(year, month + 1, 1))}
              className="flex h-8 w-8 items-center justify-center rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] text-white transition-colors hover:border-[var(--ob-border-strong)]"
            >
              <ChevronRight size={15} />
            </button>
          </div>
          <div className="mt-3 grid grid-cols-7 gap-1 text-center font-mono text-[9px] font-bold uppercase tracking-wider text-white">
            {weekdays.map((weekday) => (
              <span key={weekday} className="py-1">
                {weekday.slice(0, 1)}
              </span>
            ))}
          </div>
          <div className="mt-1 grid grid-cols-7 gap-1">
            {cells.map((cell, index) => {
              if (!cell) return <span key={`empty-${index}`} aria-hidden="true" />
              const selected = draft === cell.value
              const isToday = today === cell.value
              return (
                <button
                  key={cell.key}
                  type="button"
                  aria-label={dateDisplayFrom(cell.value)}
                  aria-pressed={selected}
                  onClick={() => pickDate(cell.value)}
                  className={`flex h-9 items-center justify-center rounded-xl border font-mono text-xs font-bold transition-colors ${
                    selected
                      ? 'border-transparent text-white'
                      : 'border-transparent bg-transparent text-white hover:border-[var(--ob-border-strong)] hover:bg-[var(--ob-surface)]'
                  } ${isToday && !selected ? 'border-[var(--ob-border-strong)]' : ''}`}
                  style={
                    selected
                      ? {
                          backgroundColor: accentTone,
                          borderColor: accentTone,
                        }
                      : undefined
                  }
                >
                  {cell.day}
                </button>
              )
            })}
          </div>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {[
            { label: 'Today', value: offsetDate(0) },
            { label: 'Tomorrow', value: offsetDate(1) },
            { label: 'Next week', value: offsetDate(7) },
            { label: 'In 30 days', value: offsetDate(30) },
          ].map((option) => (
            <button
              key={option.label}
              type="button"
              onClick={() => pickDate(option.value)}
              className={`rounded-full border px-2.5 py-1 text-[11px] font-bold transition-colors ${
                draft === option.value
                  ? 'border-[var(--ob-border-strong)] bg-[var(--ob-canvas)] text-white'
                  : 'border-[var(--ob-border)] bg-[var(--ob-canvas)] text-white hover:border-[var(--ob-border-strong)] hover:text-white'
              }`}
            >
              {option.label}
            </button>
          ))}
        </div>
      </div>
    </SidebarFrame>
  )
}

export function DateTimePickerLayer({
  api,
  parentKey,
  start,
  end,
  title = 'Date & time',
  accent = '#22C55E',
  mode = 'range',
}: {
  api: SidebarLayerApi
  parentKey: string
  start: string | null
  end: string | null
  title?: string
  accent?: string
  mode?: 'range' | 'single'
}) {
  const single = mode === 'single'
  const [startDraft, setStartDraft] = useState(() => localInputFrom(start))
  const [endDraft, setEndDraft] = useState(() => (single ? '' : localInputFrom(end)))

  useEffect(() => {
    if (single) return
    if (!endDraft && startDraft) {
      const endDate = new Date(new Date(startDraft).getTime() + 60 * 60 * 1000)
      setEndDraft(localInputFrom(endDate.toISOString()))
    }
  }, [single, startDraft, endDraft])

  const apply = () => {
    if (!startDraft) return
    const startValue = isoFromLocalInput(startDraft)
    const endValue = single ? null : endDraft ? isoFromLocalInput(endDraft) : null
    api.send(parentKey, {
      type: 'datetime-picked',
      start: startValue,
      end: endValue,
    } satisfies DateTimePickerMessage)
    api.close()
  }

  const clear = () => {
    api.send(parentKey, {
      type: 'datetime-picked',
      start: null,
      end: null,
    } satisfies DateTimePickerMessage)
    api.close()
  }

  return (
    <SidebarFrame
      icon={<Clock size={15} />}
      accent={accent}
      title={title}
      onClose={() => api.close()}
      footer={
        <div
          className={`flex items-center gap-2 ${
            single ? 'justify-between' : 'justify-end'
          }`}
        >
          {single ? (
            <button
              type="button"
              onClick={clear}
              className="flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-bold text-white hover:text-white"
            >
              <Trash2 size={12} />
              Clear
            </button>
          ) : null}
          <div className="flex items-center gap-2">
            <SidebarGhostButton onClick={() => api.close()}>Cancel</SidebarGhostButton>
            <SidebarDoneButton
              onClick={apply}
              disabled={!startDraft}
              label={single ? 'Set closure' : 'Apply'}
              accent={accent}
            />
          </div>
        </div>
      }
    >
      {single ? (
        <div className="flex flex-col gap-3">
          <label className="flex flex-col gap-1.5">
            <span className="text-[10px] font-mono font-bold tracking-widest text-white uppercase">
              Closes at
            </span>
            <input
              type="datetime-local"
              value={startDraft}
              onChange={(event) => setStartDraft(event.target.value)}
              className={SIDEBAR_INPUT_NESTED}
            />
          </label>
          <p className="text-[11px] leading-5 text-white">
            Responses stop automatically at this time. Leave it empty to keep the form open
            until you close it manually.
          </p>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          <label className="flex flex-col gap-1.5">
            <span className="text-[10px] font-mono font-bold tracking-widest text-white uppercase">
              Starts
            </span>
            <input
              type="datetime-local"
              value={startDraft}
              onChange={(event) => setStartDraft(event.target.value)}
              className={SIDEBAR_INPUT_NESTED}
            />
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="text-[10px] font-mono font-bold tracking-widest text-white uppercase">
              Ends
            </span>
            <input
              type="datetime-local"
              value={endDraft}
              onChange={(event) => setEndDraft(event.target.value)}
              className={SIDEBAR_INPUT_NESTED}
            />
          </label>
        </div>
      )}
    </SidebarFrame>
  )
}

export function LocationPickerLayer({
  api,
  parentKey,
  location,
  meetingUrl,
  accent = '#10B981',
}: {
  api: SidebarLayerApi
  parentKey: string
  location: string
  meetingUrl: string
  accent?: string
}) {
  const [locationDraft, setLocationDraft] = useState(location)
  const [meetingDraft, setMeetingDraft] = useState(meetingUrl)

  const apply = () => {
    api.send(parentKey, {
      type: 'location-picked',
      location: locationDraft.trim(),
      meetingUrl: meetingDraft.trim(),
    } satisfies LocationPickerMessage)
    api.close()
  }

  return (
    <SidebarFrame
      icon={<MapPin size={15} />}
      accent={accent}
      title="Location & meeting"
      onClose={() => api.close()}
      footer={
        <div className="flex items-center justify-end gap-2">
          <SidebarGhostButton onClick={() => api.close()}>Cancel</SidebarGhostButton>
          <SidebarDoneButton onClick={apply} label="Apply" accent={accent} />
        </div>
      }
    >
      <div className="flex flex-col gap-3">
        <label className="flex flex-col gap-1.5">
          <span className="text-[10px] font-mono font-bold tracking-widest text-white uppercase">
            <MapPin size={11} className="mr-1 inline" />
            Place
          </span>
          <input
            value={locationDraft}
            onChange={(event) => setLocationDraft(event.target.value)}
            placeholder="Online event or address"
            className={SIDEBAR_INPUT_NESTED}
          />
        </label>
        <label className="flex flex-col gap-1.5">
          <span className="text-[10px] font-mono font-bold tracking-widest text-white uppercase">
            <Video size={11} className="mr-1 inline" />
            Join link
          </span>
          <input
            value={meetingDraft}
            onChange={(event) => setMeetingDraft(event.target.value)}
            placeholder="https://meet.example.com/room"
            type="url"
            maxLength={500}
            className={SIDEBAR_INPUT_NESTED}
          />
        </label>
      </div>
    </SidebarFrame>
  )
}

export function TagPickerLayer({
  api,
  parentKey,
  value,
  accent = '#6366F1',
}: {
  api: SidebarLayerApi
  parentKey: string
  value: string[]
  accent?: string
}) {
  const [selected, setSelected] = useState<string[]>(value)
  const [suggestions, setSuggestions] = useState<string[]>([])
  const [draft, setDraft] = useState('')

  useEffect(() => {
    const state = { cancelled: false }
    void listTags()
      .then((rows) => {
        if (state.cancelled) return
        setSuggestions(rows.map((row) => row.tag).slice(0, 30))
      })
      .catch(() => {
        if (!state.cancelled) setSuggestions([])
      })
    return () => {
      state.cancelled = true
    }
  }, [])

  const toggle = (tag: string) => {
    setSelected((current) =>
      current.some((entry) => entry.toLowerCase() === tag.toLowerCase())
        ? current.filter((entry) => entry.toLowerCase() !== tag.toLowerCase())
        : [...current, tag],
    )
  }

  const addDraft = () => {
    const clean = draft.trim().slice(0, 40)
    if (!clean) return
    setSelected((current) =>
      current.some((entry) => entry.toLowerCase() === clean.toLowerCase())
        ? current
        : [...current, clean],
    )
    setDraft('')
  }

  const apply = () => {
    api.send(parentKey, { type: 'tags-picked', tags: selected } satisfies TagPickerMessage)
    api.close()
  }

  return (
    <SidebarFrame
      icon={<TagIcon size={15} />}
      accent={accent}
      title="Select tags"
      onClose={() => api.close()}
      footer={
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-mono text-white">
            {selected.length} selected
          </span>
          <div className="flex items-center gap-2">
            <SidebarGhostButton onClick={() => api.close()}>Cancel</SidebarGhostButton>
            <SidebarDoneButton onClick={apply} label="Apply" accent={accent} />
          </div>
        </div>
      }
    >
      <div className="flex flex-col gap-3">
        <div className="flex items-center gap-2">
          <input
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault()
                addDraft()
              }
            }}
            placeholder="Create a tag"
            maxLength={40}
            className={SIDEBAR_INPUT_NESTED}
          />
          <button
            type="button"
            onClick={addDraft}
            disabled={!draft.trim()}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-dashed border-[var(--ob-border-strong)] bg-[var(--ob-canvas)] text-white hover:border-[var(--ob-border-strong)] hover:text-white disabled:opacity-40"
            aria-label="Add tag"
          >
            <Plus size={15} />
          </button>
        </div>

        {selected.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {selected.map((tag) => (
              <button
                key={tag}
                type="button"
                onClick={() => toggle(tag)}
                className="rounded-full border px-2.5 py-1 text-[11px] font-bold"
                style={{
                  borderColor: `color-mix(in srgb, ${resolveAccent(accent)} 33%, transparent)`,
                  backgroundColor: `color-mix(in srgb, ${resolveAccent(accent)} 13%, transparent)`,
                  color: 'var(--ob-text-strong)',
                }}
              >
                {tag} ×
              </button>
            ))}
          </div>
        )}

        <div className="flex flex-col gap-1">
          <span className="text-[10px] font-mono font-bold tracking-widest text-white uppercase">
            Your tags
          </span>
          {suggestions.length === 0 ? (
            <p className="py-6 text-center text-xs text-white">
              No saved tags yet. Type one above to create it.
            </p>
          ) : (
            <div className="flex flex-col gap-1">
              {suggestions.map((tag) => {
                const isSelected = selected.some(
                  (entry) => entry.toLowerCase() === tag.toLowerCase(),
                )
                return (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => toggle(tag)}
                    className={`flex items-center justify-between rounded-xl border px-3 py-2 text-left text-xs font-bold transition-colors ${
                      isSelected
                        ? 'border-[var(--ob-border-strong)] bg-[var(--ob-canvas)] text-white'
                        : 'border-[var(--ob-border)] bg-[var(--ob-canvas)] text-white hover:border-[var(--ob-border-strong)] hover:text-white'
                    }`}
                  >
                    <span className="truncate">{tag}</span>
                    {isSelected && (
                      <span className="text-[10px] font-mono text-white">
                        Selected
                      </span>
                    )}
                  </button>
                )
              })}
            </div>
          )}
        </div>
      </div>
    </SidebarFrame>
  )
}
