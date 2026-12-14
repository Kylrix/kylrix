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
import type { SidebarLayerApi } from '../sidebar/NativeSidebar'
import { useSidebarPanel } from '../sidebar/NativeSidebar'
import { useObjectSidebar } from '../sidebar/ObjectSidebarProvider'
import { SidebarFrame, SIDEBAR_INPUT } from '../sidebar/SidebarChrome'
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

function SearchPanelContent({
  api,
  user,
  online,
}: {
  api: SidebarLayerApi
  user: SessionUser | null
  online: boolean
}) {
  const [query, setQuery] = useState('')
  const [hits, setHits] = useState<QuickHit[]>([])
  const [hitIndex, setHitIndex] = useState(-1)
  const inputRef = useRef<HTMLInputElement>(null)
  const navigate = useNavigate()
  const { openDetail } = useObjectSidebar()

  useEffect(() => {
    const id = window.setTimeout(() => {
      inputRef.current?.focus()
      inputRef.current?.select()
    }, 40)
    return () => window.clearTimeout(id)
  }, [])

  useEffect(() => {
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
  }, [query, user, online])

  const openHit = (hit: QuickHit) => {
    api.close()
    openDetail(hit.kind === 'agent_session' ? 'agent' : hit.kind, hit.id)
  }

  const seeAll = () => {
    const q = query.trim()
    if (q.length < 2) return
    api.close()
    void navigate({ to: '/search', search: { q } })
  }

  const trimmed = query.trim()

  return (
    <SidebarFrame
      icon={<Search size={15} />}
      accent="#6366F1"
      title="Search"
      subtitle="Ideas, goals, events, forms, flows"
      onClose={() => api.close()}
    >
      <div className="border-b border-white/5 p-4">
        <div className="relative">
          <Search
            size={15}
            strokeWidth={2.5}
            className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-white/35"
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
            placeholder="Search ideas, goals, events, forms, flows..."
            aria-label="Search your workspace"
            className={`${SIDEBAR_INPUT} h-11 rounded-full pl-10 pr-4`}
          />
        </div>
        {!user && (
          <p className="mt-2 text-[11px] text-white/35">
            Searching items saved on this device. Sign in to search everything.
          </p>
        )}
      </div>

      {trimmed.length < 2 ? (
        <p className="px-4 py-10 text-center text-xs text-white/35">
          Type at least two characters.
        </p>
      ) : hits.length === 0 ? (
        <p className="px-4 py-10 text-center text-xs text-white/35">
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
                  className={`flex w-full items-start gap-2.5 rounded-xl px-2.5 py-2 text-left transition-colors hover:bg-white/[0.06] ${
                    index === hitIndex ? 'bg-white/[0.06]' : ''
                  }`}
                >
                  <Icon size={15} className="mt-0.5 shrink-0 text-white/45" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold text-white">
                      {hit.title}
                    </span>
                    {hit.snippet && (
                      <span className="mt-0.5 block truncate text-xs text-white/50">
                        {hit.snippet}
                      </span>
                    )}
                  </span>
                  <span className="mt-0.5 shrink-0 rounded-full border border-white/10 px-2 py-0.5 text-[10px] font-bold text-white/45">
                    {meta.label}
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      )}

      {trimmed.length >= 2 && (
        <div className="sticky bottom-0 border-t border-white/5 bg-[#161412]">
          <button
            type="button"
            onClick={seeAll}
            className="flex w-full items-center justify-between gap-2 px-4 py-3 text-xs font-bold text-[#818CF8] transition-colors hover:bg-white/[0.04]"
          >
            <span>See all results</span>
            <span className="font-mono text-white/35">Enter</span>
          </button>
        </div>
      )}
    </SidebarFrame>
  )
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
  useSidebarPanel(open, {
    key: 'search',
    width: 460,
    render: (api) => (
      <SearchPanelContent
        api={{
          ...api,
          close: (result) => {
            api.close(result)
            onClose()
          },
        }}
        user={user}
        online={online}
      />
    ),
  })
  return null
}
