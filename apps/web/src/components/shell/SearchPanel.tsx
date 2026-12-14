import { useEffect, useRef, useState } from 'react'
import { useNavigate } from '@tanstack/react-router'
import {
  Bot,
  CalendarDays,
  FileSpreadsheet,
  FileText,
  Search,
  Target,
  Workflow,
} from 'lucide-react'
import { Panel } from './Panel'
import { searchLocalEverything } from '../../lib/offline/quick-search'
import type { QuickHit } from '../../lib/offline/quick-search'
import { searchAll } from '../../server/search'
import type { SearchHit } from '../../server/search'
import type { SessionUser } from '../../server/session'

const KIND_META: Record<QuickHit['kind'], { label: string; icon: typeof FileText }> = {
  idea: { label: 'Idea', icon: FileText },
  goal: { label: 'Goal', icon: Target },
  event: { label: 'Event', icon: CalendarDays },
  form: { label: 'Form', icon: FileSpreadsheet },
  flow: { label: 'Flow', icon: Workflow },
  agent_session: { label: 'Session', icon: Bot },
}

export function SearchPanel({
  open,
  onClose,
  user,
  online,
}: {
  open: boolean
  onClose: () => void
  user: SessionUser | null
  online: boolean
}) {
  const [query, setQuery] = useState('')
  const [hits, setHits] = useState<QuickHit[]>([])
  const [hitIndex, setHitIndex] = useState(-1)
  const inputRef = useRef<HTMLInputElement>(null)
  const navigate = useNavigate()

  useEffect(() => {
    if (!open) {
      setQuery('')
      setHits([])
      setHitIndex(-1)
      return
    }
    const id = window.setTimeout(() => {
      inputRef.current?.focus()
      inputRef.current?.select()
    }, 40)
    return () => window.clearTimeout(id)
  }, [open])

  useEffect(() => {
    if (!open) return
    setHitIndex(-1)
    const state = { cancelled: false }
    if (query.trim().length < 2) {
      setHits([])
      return () => {
        state.cancelled = true
      }
    }
    const timer = window.setTimeout(() => {
      void Promise.all([
        searchLocalEverything(query),
        user && online
          ? searchAll({ data: { query: query.trim() } }).catch((): SearchHit[] => [])
          : Promise.resolve<SearchHit[]>([]),
      ]).then(([local, remote]) => {
        if (state.cancelled) return
        const merged: QuickHit[] = [...local]
        const seen = new Set(local.map((hit) => `${hit.kind}-${hit.id}`))
        for (const hit of remote) {
          const key = `${hit.kind}-${hit.id}`
          if (seen.has(key)) continue
          seen.add(key)
          merged.push({
            id: hit.id,
            kind: hit.kind,
            title: hit.title,
            snippet: hit.snippet,
            updatedAt: hit.updatedAt,
          })
        }
        setHits(merged.slice(0, 12))
      })
    }, 120)
    return () => {
      state.cancelled = true
      window.clearTimeout(timer)
    }
  }, [open, query, user, online])

  const close = () => {
    onClose()
  }

  const openHit = (hit: QuickHit) => {
    close()
    const params = { id: hit.id }
    if (hit.kind === 'idea') void navigate({ to: '/idea/$id', params })
    else if (hit.kind === 'goal') void navigate({ to: '/goals/$id', params })
    else if (hit.kind === 'event') void navigate({ to: '/events/$id', params })
    else if (hit.kind === 'form') void navigate({ to: '/forms/$id', params })
    else if (hit.kind === 'flow') void navigate({ to: '/flows/$id', params })
    else void navigate({ to: '/agents/$id', params })
  }

  const seeAll = () => {
    const q = query.trim()
    if (q.length < 2) return
    close()
    void navigate({ to: '/search', search: { q } })
  }

  const trimmed = query.trim()

  return (
    <Panel open={open} onClose={close} title="Search" icon={<Search size={16} />} width={520}>
      <div className="border-b border-[var(--ob-border)] p-4">
        <div className="relative">
          <Search
            size={15}
            strokeWidth={2.5}
            className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--ob-text-subtle)]"
          />
          <input
            ref={inputRef}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                if (hitIndex >= 0 && hitIndex < hits.length) {
                  event.preventDefault()
                  openHit(hits[hitIndex])
                } else {
                  event.preventDefault()
                  seeAll()
                }
              } else if (event.key === 'ArrowDown' && hits.length > 0) {
                event.preventDefault()
                setHitIndex((index) => (index + 1) % hits.length)
              } else if (event.key === 'ArrowUp' && hits.length > 0) {
                event.preventDefault()
                setHitIndex((index) => (index <= 0 ? hits.length - 1 : index - 1))
              }
            }}
            placeholder="Search ideas, goals, events, forms, flows…"
            aria-label="Search your workspace"
            className="h-11 w-full rounded-full border border-[var(--ob-border)] bg-[var(--ob-canvas)] pl-10 pr-4 text-sm font-semibold text-[var(--ob-text)] outline-none placeholder:text-[var(--ob-text-subtle)] focus:border-[var(--ob-primary)]/40"
          />
        </div>
        {!user && (
          <p className="mt-2 text-[11px] text-[var(--ob-text-subtle)]">
            Searching items saved on this device. Sign in to search everything.
          </p>
        )}
      </div>

      {trimmed.length < 2 ? (
        <p className="px-4 py-10 text-center text-xs text-[var(--ob-text-subtle)]">
          Type at least two characters.
        </p>
      ) : hits.length === 0 ? (
        <p className="px-4 py-10 text-center text-xs text-[var(--ob-text-subtle)]">
          Nothing matched on this device yet. Press Enter for a full search.
        </p>
      ) : (
        <ul className="flex flex-col gap-0.5 p-2">
          {hits.map((hit, index) => {
            const meta = KIND_META[hit.kind]
            const Icon = meta.icon
            return (
              <li key={`${hit.kind}-${hit.id}`}>
                <button
                  type="button"
                  onClick={() => openHit(hit)}
                  onMouseEnter={() => setHitIndex(index)}
                  className={`flex w-full items-start gap-2.5 rounded-xl px-2.5 py-2 text-left transition-colors hover:bg-[var(--ob-hover)] ${
                    index === hitIndex ? 'bg-[var(--ob-hover)]' : ''
                  }`}
                >
                  <Icon size={15} className="mt-0.5 shrink-0 text-[var(--ob-text-subtle)]" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold text-[var(--ob-text-strong)]">
                      {hit.title}
                    </span>
                    {hit.snippet && (
                      <span className="mt-0.5 block truncate text-xs text-[var(--ob-text-muted)]">
                        {hit.snippet}
                      </span>
                    )}
                  </span>
                  <span className="mt-0.5 shrink-0 rounded-full border border-[var(--ob-border)] px-2 py-0.5 text-[10px] font-medium text-[var(--ob-text-subtle)]">
                    {meta.label}
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      )}

      {trimmed.length >= 2 && (
        <div className="sticky bottom-0 border-t border-[var(--ob-border)] bg-[var(--ob-surface-raised)]">
          <button
            type="button"
            onClick={seeAll}
            className="flex w-full items-center justify-between gap-2 px-4 py-3 text-xs font-medium text-[var(--ob-primary)] transition-colors hover:bg-[var(--ob-hover)]"
          >
            <span>See all results</span>
            <span className="text-[var(--ob-text-subtle)]">Enter</span>
          </button>
        </div>
      )}
    </Panel>
  )
}
