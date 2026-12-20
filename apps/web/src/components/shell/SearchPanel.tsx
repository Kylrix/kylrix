import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from '@tanstack/react-router'
import {
  Bot,
  CalendarDays,
  ChevronRight,
  FileSpreadsheet,
  FileText,
  GitFork,
  Keyboard,
  Lock,
  Search,
  ShieldCheck,
  Sparkles,
  Tag,
  Target,
  Trash2,
  Workflow,
  X,
  Zap,
} from 'lucide-react'
import type { SidebarLayerApi } from '../sidebar/NativeSidebar'
import { useSidebarPanel } from '../sidebar/NativeSidebar'
import { useObjectSidebar } from '../sidebar/ObjectSidebarProvider'
import { LogoMark } from '../brand/Logo'
import { itemMatchesWorkspaceScope, useWorkspace } from '../workspace/WorkspaceProvider'
import { searchLocalEverything } from '../../lib/offline/quick-search'
import type { QuickHit } from '../../lib/offline/quick-search'
import { searchAll } from '../../server/search'
import type { SessionUser } from '../../server/session'

const KIND_META: Record<
  QuickHit['kind'],
  { label: string; plural: string; icon: typeof FileText; accent: string }
> = {
  idea: { label: 'Idea', plural: 'Ideas', icon: FileText, accent: 'var(--ob-tone-indigo)' },
  goal: { label: 'Goal', plural: 'Goals', icon: Target, accent: 'var(--ob-tone-emerald)' },
  event: { label: 'Event', plural: 'Events', icon: CalendarDays, accent: 'var(--ob-tone-pink-soft)' },
  form: { label: 'Form', plural: 'Forms', icon: FileSpreadsheet, accent: 'var(--ob-tone-amber)' },
  flow: { label: 'Flow', plural: 'Flows', icon: Workflow, accent: 'var(--ob-tone-purple)' },
  agent_session: { label: 'Session', plural: 'Sessions', icon: Bot, accent: 'var(--ob-tone-indigo-soft)' },
  vault: { label: 'Vault', plural: 'Vault', icon: Lock, accent: 'var(--ob-tone-amber)' },
  totp: { label: 'Code', plural: 'Auth codes', icon: ShieldCheck, accent: 'var(--ob-tone-emerald)' },
}

const KIND_ORDER: QuickHit['kind'][] = [
  'idea',
  'goal',
  'event',
  'form',
  'flow',
  'agent_session',
  'vault',
  'totp',
]

const SYSTEM_SHORTCUTS = [
  { key: 'Ctrl + F', desc: 'Search ecosystem' },
  { key: 'Ctrl + K', desc: 'Quick search' },
  { key: 'Ctrl + S', desc: 'Ecosystem apps directory' },
  { key: 'Ctrl + M', desc: 'Profile system panel' },
  { key: 'Ctrl + P', desc: 'Navigate to workspaces' },
  { key: 'Ctrl + N', desc: 'Navigate to ideas' },
  { key: 'Ctrl + T', desc: 'Navigate to tags' },
  { key: 'Ctrl + X', desc: 'Navigate to settings' },
  { key: 'Ctrl + Shift + V', desc: 'Navigate to vault' },
  { key: 'Ctrl + G', desc: 'Navigate to goals' },
  { key: 'Ctrl + Q', desc: 'Navigate to forms' },
  { key: 'Ctrl + E', desc: 'Navigate to events' },
  { key: 'Ctrl + H', desc: 'Navigate to calls / huddles' },
  { key: 'Ctrl + /', desc: 'Full keyboard shortcuts reference' },
] as const

type AppTarget = {
  name: string
  label: string
  color: string
  to: '/ideas' | '/goals' | '/vault' | '/tags' | '/trash' | '/flows'
  icon: typeof FileText
}

const APPS: AppTarget[] = [
  { name: 'ideas', label: 'Ideas', color: 'var(--ob-tone-indigo)', to: '/ideas', icon: FileText },
  { name: 'goals', label: 'Goals', color: 'var(--ob-tone-indigo)', to: '/goals', icon: Target },
  { name: 'vault', label: 'Vault', color: 'var(--ob-tone-indigo)', to: '/vault', icon: Lock },
  { name: 'tags', label: 'Tags', color: 'var(--ob-tone-red)', to: '/tags', icon: Tag },
  { name: 'trash', label: 'Trash', color: 'var(--ob-tone-red)', to: '/trash', icon: Trash2 },
  { name: 'rules', label: 'Rules', color: 'var(--ob-tone-purple)', to: '/flows', icon: Zap },
]

type FallbackTarget = {
  title: string
  description: string
  color: string
  icon: typeof FileText
  to?: '/ideas' | '/goals' | '/vault' | '/flows'
  action?: 'all'
}

const SEARCH_TARGETS: FallbackTarget[] = [
  {
    title: 'All results',
    description: 'Open the full search results page',
    color: 'var(--ob-tone-indigo)',
    icon: Search,
    action: 'all',
  },
  {
    title: 'Ideas',
    description: 'Browse notes and ideas',
    color: 'var(--ob-tone-indigo)',
    icon: FileText,
    to: '/ideas',
  },
  {
    title: 'Goals',
    description: 'Track goals and progress',
    color: 'var(--ob-tone-emerald)',
    icon: Target,
    to: '/goals',
  },
  {
    title: 'Vault',
    description: 'Find items saved in your vault',
    color: 'var(--ob-tone-amber)',
    icon: Lock,
    to: '/vault',
  },
]

const HISTORY_KEY = 'kylrix_search_history'

function readHistory(): string[] {
  try {
    const raw = window.localStorage.getItem(HISTORY_KEY)
    if (!raw) return []
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed.filter((item): item is string => typeof item === 'string').slice(0, 8)
  } catch {
    return []
  }
}

function SearchPanelContent({
  api,
  user,
  online,
  onOpenAgent,
}: {
  api: SidebarLayerApi
  user: SessionUser | null
  online: boolean
  onOpenAgent?: () => void
}) {
  const [query, setQuery] = useState('')
  const [localHits, setLocalHits] = useState<QuickHit[]>([])
  const [remoteHits, setRemoteHits] = useState<QuickHit[]>([])
  const [hitIndex, setHitIndex] = useState(-1)
  const [shortcutsView, setShortcutsView] = useState(false)
  const [workspaceOnly, setWorkspaceOnly] = useState(false)
  const [history, setHistory] = useState<string[]>([])
  const inputRef = useRef<HTMLInputElement>(null)
  const navigate = useNavigate()
  const { openDetail } = useObjectSidebar()
  const { active } = useWorkspace()

  useEffect(() => {
    setHistory(readHistory())
  }, [])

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
    const trimmed = query.trim()
    if (!trimmed) {
      setLocalHits([])
      setRemoteHits([])
      return () => {
        state.cancelled = true
      }
    }

    setLocalHits([])
    setRemoteHits([])

    void searchLocalEverything(query, { limit: 24 })
      .then((local) => {
        if (!state.cancelled) setLocalHits(local)
      })
      .catch(() => {
        if (!state.cancelled) setLocalHits([])
      })

    const remoteTimer = window.setTimeout(() => {
      if (!user || !online || trimmed.length < 2) return
      void searchAll({ data: { query: trimmed } })
        .then((remote) => {
          if (state.cancelled) return
          setRemoteHits(
            remote.map((hit) => ({
              id: hit.id,
              kind: hit.kind,
              title: hit.title,
              snippet: hit.snippet,
              updatedAt: hit.updatedAt,
              workspaceId: hit.workspaceId ?? null,
              ownerId: hit.ownerId ?? null,
              score: hit.score,
            })),
          )
        })
        .catch(() => {
          if (!state.cancelled) setRemoteHits([])
        })
    }, 90)

    return () => {
      state.cancelled = true
      window.clearTimeout(remoteTimer)
    }
  }, [query, user, online])

  useEffect(() => {
    setHitIndex(-1)
  }, [workspaceOnly, active?.id])

  const trimmed = query.trim()
  const hasQuery = trimmed.length >= 1

  const hits = useMemo(() => {
    const merged: QuickHit[] = []
    const seen = new Set<string>()
    for (const hit of [...localHits, ...remoteHits]) {
      const key = `${hit.kind}-${hit.id}`
      if (seen.has(key)) continue
      seen.add(key)
      merged.push(hit)
    }
    return merged
  }, [localHits, remoteHits])

  const displayHits = useMemo(() => {
    if (workspaceOnly && active) {
      return hits.filter((hit) =>
        itemMatchesWorkspaceScope(active, null, hit.workspaceId, hit.ownerId),
      )
    }
    return hits
  }, [hits, workspaceOnly, active])

  const groupedHits = useMemo(() => {
    return KIND_ORDER.map((kind) => ({
      kind,
      items: displayHits.filter((hit) => hit.kind === kind),
    })).filter((group) => group.items.length > 0)
  }, [displayHits])

  const visibleHits = useMemo(
    () => groupedHits.flatMap((group) => group.items.slice(0, 6)),
    [groupedHits],
  )

  const flatIndexByKey = useMemo(() => {
    const map = new Map<string, number>()
    visibleHits.forEach((hit, index) => {
      map.set(`${hit.kind}-${hit.id}`, index)
    })
    return map
  }, [visibleHits])

  const recordSearchQuery = (value: string) => {
    const next = value.trim()
    if (!next) return
    setHistory((prev) => {
      const merged = [next, ...prev.filter((item) => item.toLowerCase() !== next.toLowerCase())].slice(
        0,
        8,
      )
      try {
        window.localStorage.setItem(HISTORY_KEY, JSON.stringify(merged))
      } catch {
        /* storage unavailable */
      }
      return merged
    })
  }

  const openHit = (hit: QuickHit) => {
    recordSearchQuery(trimmed)
    api.close()
    openDetail(hit.kind === 'agent_session' ? 'agent' : hit.kind, hit.id)
  }

  const seeAll = () => {
    if (trimmed.length < 1) return
    recordSearchQuery(trimmed)
    api.close()
    void navigate({ to: '/search', search: { q: trimmed } })
  }

  const go = (to: NonNullable<FallbackTarget['to']>) => {
    api.close()
    void navigate({ to })
  }

  const openSidekick = () => {
    if (!onOpenAgent) return
    api.close()
    onOpenAgent()
  }

  const labelClass =
    'px-0.5 text-[0.66rem] font-extrabold uppercase tracking-[0.12em] text-white/45'

  return (
    <div className="flex h-full min-h-0 w-full flex-col overflow-hidden bg-[var(--ob-surface)] text-white select-none">
      <div className="shrink-0 border-b border-white/[0.08] px-6 pb-[18px] pt-[22px]">
        <div className="mb-[14px] flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-[10px]">
            <LogoMark size={20} />
            <div className="min-w-0">
              <h2 className="m-0 truncate text-[1.05rem] font-black leading-[1.15] tracking-[-0.02em] text-white [font-family:var(--font-display)]">
                {query.trim() ? 'Search results' : 'Find anything'}
              </h2>
              <p className="m-0 truncate text-[0.62rem] font-extrabold uppercase leading-tight tracking-[0.14em] text-white/[0.42]">
                {active?.name || 'All workspaces'}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-[6px]">
            {onOpenAgent && user && (
              <button
                type="button"
                onClick={openSidekick}
                title="Open Search Sidekick"
                className="flex h-8 items-center gap-1.5 rounded-full border border-[#6366F1]/40 bg-[#6366F1]/[0.12] px-3 text-[0.72rem] font-extrabold text-[#C7D2FE] transition-colors hover:border-[#6366F1]/65 hover:bg-[#6366F1]/20"
              >
                <Sparkles size={13} />
                <span>Sidekick</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => api.close()}
              aria-label="Close search"
              className="grid h-8 w-8 place-items-center rounded-[10px] border border-white/10 text-white/75 transition-colors hover:border-white/25 hover:bg-white/[0.06] hover:text-white"
            >
              <X size={14} />
            </button>
          </div>
        </div>

        <div className="flex h-[46px] items-center gap-2 rounded-[14px] border border-white/[0.12] bg-[#161412] px-[14px] transition-[border-color,box-shadow] focus-within:border-[#6366F1]/80 focus-within:shadow-[0_0_0_3px_rgba(99,102,241,0.14)]">
          <Search size={17} className="shrink-0 text-white/50" />
          <input
            ref={inputRef}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                event.preventDefault()
                api.close()
              } else if (event.key === 'Enter') {
                event.preventDefault()
                if (hitIndex >= 0 && hitIndex < visibleHits.length) {
                  openHit(visibleHits[hitIndex])
                } else {
                  seeAll()
                }
              } else if (event.key === 'ArrowDown' && visibleHits.length > 0) {
                event.preventDefault()
                setHitIndex((index) => (index + 1) % visibleHits.length)
              } else if (event.key === 'ArrowUp' && visibleHits.length > 0) {
                event.preventDefault()
                setHitIndex((index) => (index <= 0 ? visibleHits.length - 1 : index - 1))
              }
            }}
            placeholder="Search ideas, goals, events, vault, and more..."
            aria-label="Search your workspace"
            className="min-w-0 flex-1 border-0 bg-transparent p-0 text-[0.88rem] font-semibold text-white outline-none placeholder:text-white/35"
          />
          {query ? (
            <button
              type="button"
              onClick={() => {
                setQuery('')
                inputRef.current?.focus()
              }}
              aria-label="Clear search"
              className="grid place-items-center rounded-md p-0.5 text-white/55 transition-colors hover:text-white"
            >
              <X size={13} />
            </button>
          ) : (
            <span className="flex h-5 shrink-0 items-center rounded-md border border-white/[0.12] px-1.5 text-[0.58rem] font-extrabold tracking-[0.08em] text-white/[0.38]">
              ESC
            </span>
          )}
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">
        <div className="flex flex-col gap-[18px]">
          {shortcutsView ? (
            <div className="grid gap-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-3">
                  <Keyboard size={18} className="shrink-0 text-white" />
                  <div>
                    <p className="m-0 text-base font-black leading-[1.1] text-white [font-family:var(--font-display)]">
                      Keyboard shortcuts
                    </p>
                    <p className="m-0 text-[0.68rem] font-extrabold uppercase tracking-[0.08em] text-white">
                      Quick keys
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShortcutsView(false)}
                  className="min-w-0 rounded-xl border border-white/[0.12] bg-[#161412] px-3 py-1.5 text-xs font-extrabold text-white transition-colors hover:bg-white/[0.06]"
                >
                  Back to search
                </button>
              </div>
              <div className="grid gap-2">
                {SYSTEM_SHORTCUTS.map((item) => (
                  <div
                    key={item.key}
                    className="flex items-center justify-between gap-3 rounded-2xl border-2 border-white/[0.22] bg-[#161412] px-4 py-3 transition-all hover:border-white/40 hover:bg-white/[0.04]"
                  >
                    <span className="min-w-0 text-[0.84rem] font-bold leading-[1.35] text-white">
                      {item.desc}
                    </span>
                    <span className="shrink-0 whitespace-nowrap rounded-lg border border-white/25 bg-white/[0.12] px-2.5 py-1 font-mono text-[0.72rem] font-extrabold text-white">
                      {item.key}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          ) : !hasQuery ? (
            <>
              {history.length > 0 && (
                <div className="grid gap-2">
                  <p className={`m-0 ${labelClass}`}>Recent searches</p>
                  <div className="flex flex-wrap gap-1.5">
                    {history.slice(0, 8).map((item) => (
                      <button
                        key={item}
                        type="button"
                        onClick={() => {
                          setQuery(item)
                          inputRef.current?.focus()
                        }}
                        className="max-w-full overflow-hidden text-ellipsis whitespace-nowrap rounded-full border border-white/10 bg-[#161412] px-3 py-1.5 text-xs font-bold text-white transition-colors hover:border-white/25 hover:bg-[#1C1917]"
                      >
                        {item}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="grid gap-2">
                <p className={`m-0 ${labelClass}`}>Keyboard shortcuts</p>
                <button
                  type="button"
                  onClick={() => setShortcutsView(true)}
                  className="flex w-full items-center gap-2.5 rounded-2xl border border-white/[0.12] bg-[#161412] px-5 py-3 text-left text-white transition-all hover:translate-x-0.5 hover:border-white/30 hover:bg-[#1C1917]"
                >
                  <Keyboard size={18} className="shrink-0 text-white" />
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="font-display text-[0.86rem] font-extrabold leading-tight text-white">
                      View all shortcuts
                    </span>
                    <span className="text-[0.72rem] font-medium leading-[1.3] text-white/65">
                      Quick keys · Ctrl+F to search
                    </span>
                  </span>
                </button>
              </div>

              <div className="grid gap-2">
                <p className={`m-0 ${labelClass}`}>Apps</p>
                <div className="grid grid-cols-3 gap-2">
                  {APPS.map((app) => {
                    const Icon = app.icon
                    return (
                      <button
                        key={app.name}
                        type="button"
                        onClick={() => go(app.to)}
                        className="flex min-w-0 items-center gap-2.5 rounded-2xl border border-white/[0.12] bg-[#161412] px-3 py-2.5 text-left transition-all hover:-translate-y-px hover:bg-[#1C1917]"
                        style={{ borderColor: 'rgba(var(--ob-ink-rgb), 0.12)' }}
                        onMouseEnter={(event) => {
                          event.currentTarget.style.borderColor = `color-mix(in srgb, ${app.color} 40%, transparent)`
                        }}
                        onMouseLeave={(event) => {
                          event.currentTarget.style.borderColor = 'rgba(var(--ob-ink-rgb), 0.12)'
                        }}
                      >
                        <Icon size={18} strokeWidth={2} className="shrink-0" style={{ color: app.color }} />
                        <span className="min-w-0 truncate text-[0.82rem] font-extrabold text-white">
                          {app.label}
                        </span>
                      </button>
                    )
                  })}
                </div>
              </div>

              <div className="grid gap-2">
                <p className={`m-0 ${labelClass}`}>Quick Actions</p>
                <button
                  type="button"
                  onClick={() => go('/flows')}
                  className="flex w-full items-center gap-2.5 rounded-2xl border border-white/[0.12] bg-[#161412] px-5 py-3 text-left text-white transition-all hover:translate-x-0.5 hover:border-[#A855F7]/40 hover:bg-[#1C1917]"
                >
                  <GitFork size={18} strokeWidth={2} className="shrink-0 text-[#6366F1]" />
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="font-display text-[0.86rem] font-extrabold leading-tight text-white">
                      Workflows
                    </span>
                    <span className="text-[0.72rem] font-medium leading-[1.3] text-white/65">
                      Open flows and automations
                    </span>
                  </span>
                </button>
              </div>
            </>
          ) : (
            <div className="grid gap-5">
              {hits.length > 0 && active && (
                <button
                  type="button"
                  onClick={() => setWorkspaceOnly((value) => !value)}
                  className="flex w-fit items-center gap-2 rounded-[10px] border px-2.5 py-1.5 text-[0.7rem] font-extrabold transition-all"
                  style={{
                    borderColor: workspaceOnly
                      ? 'rgba(99,102,241,0.5)'
                      : 'rgba(var(--ob-ink-rgb), 0.14)',
                    backgroundColor: workspaceOnly
                      ? 'rgba(99,102,241,0.12)'
                      : 'rgba(var(--ob-ink-rgb), 0.04)',
                    color: workspaceOnly ? 'var(--ob-tone-indigo-soft)' : 'rgba(var(--ob-ink-rgb), 0.7)',
                  }}
                >
                  <span
                    className="grid h-3 w-3 place-items-center rounded-[4px] border-[1.5px] text-[9px] leading-none text-[var(--ob-on-primary)]"
                    style={{
                      borderColor: workspaceOnly ? '#6366F1' : 'rgba(var(--ob-ink-rgb), 0.35)',
                      backgroundColor: workspaceOnly ? '#6366F1' : 'transparent',
                    }}
                  >
                    {workspaceOnly ? '✓' : ''}
                  </span>
                  <span>This workspace only</span>
                </button>
              )}

              {groupedHits.length > 0 && (
                <div className="grid gap-3">
                  {groupedHits.map((group) => {
                    const meta = KIND_META[group.kind]
                    return (
                      <div key={group.kind} className="grid gap-2">
                        <p className={`m-0 ${labelClass}`}>
                          {meta.plural} · {group.items.length}
                        </p>
                        <div className="grid grid-cols-2 gap-2">
                          {group.items.slice(0, 6).map((hit) => {
                            const Icon = meta.icon
                            const flatIndex = flatIndexByKey.get(`${hit.kind}-${hit.id}`) ?? -1
                            const selected = flatIndex === hitIndex
                            return (
                              <button
                                key={`${hit.kind}-${hit.id}`}
                                type="button"
                                onClick={() => openHit(hit)}
                                onMouseEnter={() => setHitIndex(flatIndex)}
                                className={`flex w-full min-w-0 items-center gap-2.5 rounded-2xl border bg-[#161412] px-3.5 py-3 text-left text-white transition-all hover:-translate-y-px hover:bg-[#1C1917] ${
                                  selected ? 'border-[#6366F1]/60' : 'border-white/[0.08]'
                                }`}
                              >
                                <span className="grid h-[34px] w-[34px] shrink-0 place-items-center rounded-[10px] border border-white/[0.06] bg-white/5">
                                  <Icon size={17} strokeWidth={2} style={{ color: meta.accent }} />
                                </span>
                                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                                  <span className="font-display truncate text-[0.84rem] font-extrabold leading-tight text-white">
                                    {hit.title}
                                  </span>
                                  <span className="truncate text-[0.72rem] font-medium leading-tight text-white/50">
                                    {hit.snippet || meta.label}
                                  </span>
                                </span>
                                <ChevronRight
                                  size={15}
                                  className="shrink-0 text-white opacity-25"
                                />
                              </button>
                            )
                          })}
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}

              {displayHits.length === 0 && (
                <div className="flex items-center gap-2.5 rounded-2xl border border-dashed border-white/[0.12] bg-white/[0.02] px-3.5 py-3">
                  <span className="grid h-[34px] w-[34px] shrink-0 place-items-center rounded-[10px] bg-white/5">
                    <Search size={17} className="text-white/50" />
                  </span>
                  <div className="min-w-0">
                    <p className="font-display m-0 text-[0.84rem] font-extrabold leading-tight text-white">
                      No matches yet
                    </p>
                    <p className="m-0 mt-0.5 text-[0.72rem] font-medium leading-[1.3] text-white/45">
                      {workspaceOnly && hits.length > 0
                        ? 'No matches in this workspace. Turn off the workspace filter to see all.'
                        : 'Try a different word or check the spelling.'}
                    </p>
                  </div>
                </div>
              )}

              <div className="grid gap-2">
                <p className={`m-0 ${labelClass}`}>Ecosystem Search</p>
                <div className="grid gap-2">
                  {SEARCH_TARGETS.map((target) => {
                    const Icon = target.icon
                    return (
                      <button
                        key={target.title}
                        type="button"
                        onClick={() => {
                          if (target.action === 'all') seeAll()
                          else if (target.to) go(target.to)
                        }}
                        className="flex w-full min-w-0 items-center gap-2.5 rounded-2xl border border-white/[0.08] bg-[#161412] px-3.5 py-3 text-left text-white transition-all hover:-translate-y-px hover:bg-[#1C1917]"
                      >
                        <span className="grid h-[34px] w-[34px] shrink-0 place-items-center rounded-[10px] border border-white/[0.06] bg-white/5">
                          <Icon size={17} strokeWidth={2} style={{ color: target.color }} />
                        </span>
                        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                          <span className="font-display truncate text-[0.86rem] font-extrabold leading-tight text-white">
                            {target.title}
                          </span>
                          <span className="truncate text-[0.72rem] font-medium leading-[1.3] text-white/50">
                            {target.description}
                          </span>
                        </span>
                        <ChevronRight size={15} className="shrink-0 text-white opacity-25" />
                      </button>
                    )
                  })}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

export function SearchPanel({
  open,
  onClose,
  user,
  online,
  onOpenAgent,
}: {
  open: boolean
  onClose: () => void
  user: SessionUser | null
  online: boolean
  onOpenAgent?: () => void
}) {
  useSidebarPanel(open, {
    key: 'search',
    width: 560,
    presentation: 'top',
    mobileHeight: 64,
    onClose,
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
        onOpenAgent={onOpenAgent}
      />
    ),
  })
  return null
}
