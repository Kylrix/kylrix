import { useCallback, useMemo, useRef, useState } from 'react'
import { Check, Plus, Search, Tag as TagIcon, X } from 'lucide-react'
import type { SidebarLayerApi } from './NativeSidebar'
import { useNativeSidebar } from './NativeSidebar'
import { resolveAccent, SidebarFrame, SidebarLabel } from './SidebarChrome'
import { useCachedRows, useLocalRows } from '../../lib/local-first/hooks'
import type { TagSummary } from '../../server/tags'

const TAG_MAX_LENGTH = 40

type TagSourceRow = {
  id: string
  tags?: unknown
  updatedAt?: string | null
  createdAt?: string | null
  isTrashed?: boolean
  isTrash?: boolean
  isDeleted?: boolean
  deletedAt?: string | null
  pendingDelete?: boolean
  pendingKind?: string
}

function cleanTag(raw: string): string {
  return raw.trim().replace(/^#+/, '').replace(/\s+/g, ' ').slice(0, TAG_MAX_LENGTH)
}

function tagsFromRow(row: TagSourceRow): string[] {
  const raw = row.tags
  let values: unknown[] = []
  if (Array.isArray(raw)) {
    values = raw
  } else if (typeof raw === 'string' && raw.trim()) {
    try {
      const parsed: unknown = JSON.parse(raw)
      values = Array.isArray(parsed) ? parsed : raw.split(',')
    } catch {
      values = raw.split(',')
    }
  }
  return values
    .filter((value): value is string => typeof value === 'string')
    .map(cleanTag)
    .filter(Boolean)
}

function isActiveTagRow(row: TagSourceRow): boolean {
  return !(
    row.pendingDelete ||
    row.pendingKind === 'delete' ||
    row.isTrashed ||
    row.isTrash ||
    row.isDeleted ||
    (typeof row.deletedAt === 'string' && row.deletedAt)
  )
}

function mergeTagRows(local: TagSourceRow[], cached: TagSourceRow[]): TagSourceRow[] {
  const merged = new Map<string, TagSourceRow>()
  for (const row of cached) if (row.id) merged.set(row.id, row)
  for (const row of local) if (row.id) merged.set(row.id, row)
  return Array.from(merged.values())
}

function buildTagSummaries(
  ideas: TagSourceRow[],
  goals: TagSourceRow[],
): TagSummary[] {
  const counts = new Map<string, TagSummary>()
  const bump = (tag: string, kind: 'ideas' | 'goals') => {
    const key = tag.toLowerCase()
    const existing = counts.get(key) ?? { tag, ideas: 0, goals: 0, total: 0 }
    existing[kind] += 1
    existing.total += 1
    counts.set(key, existing)
  }
  for (const idea of ideas) {
    if (!isActiveTagRow(idea)) continue
    for (const tag of tagsFromRow(idea)) bump(tag, 'ideas')
  }
  for (const goal of goals) {
    if (!isActiveTagRow(goal)) continue
    for (const tag of tagsFromRow(goal)) bump(tag, 'goals')
  }
  return Array.from(counts.values()).sort(
    (a, b) => b.total - a.total || a.tag.localeCompare(b.tag),
  )
}

function sameTag(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase()
}

function withTag(tags: string[], tag: string): string[] {
  if (!tag) return tags
  return tags.some((entry) => sameTag(entry, tag)) ? tags : [...tags, tag]
}

function withoutTag(tags: string[], tag: string): string[] {
  return tags.filter((entry) => !sameTag(entry, tag))
}

export function TagPickerLayer({
  api,
  initialValue,
  onChange,
  accent = '#6366F1',
}: {
  api: SidebarLayerApi
  initialValue: string[]
  onChange: (tags: string[]) => void
  accent?: string
}) {
  const [selected, setSelected] = useState<string[]>(() => {
    const result: string[] = []
    for (const raw of initialValue) {
      const tag = cleanTag(String(raw))
      if (tag && !result.some((entry) => sameTag(entry, tag))) result.push(tag)
    }
    return result
  })
  const [draft, setDraft] = useState('')
  const onChangeRef = useRef(onChange)
  onChangeRef.current = onChange
  const { rows: localIdeas } = useLocalRows<TagSourceRow>('idea')
  const { rows: localGoals } = useLocalRows<TagSourceRow>('goal')
  const cachedIdeas = useCachedRows<TagSourceRow>('ideas')
  const cachedGoals = useCachedRows<TagSourceRow>('goals')
  const suggestions = useMemo(
    () =>
      buildTagSummaries(
        mergeTagRows(localIdeas, cachedIdeas),
        mergeTagRows(localGoals, cachedGoals),
      ),
    [localIdeas, localGoals, cachedIdeas, cachedGoals],
  )

  const commit = (next: string[]) => {
    setSelected(next)
    onChangeRef.current(next)
  }

  const toggle = (tag: string) => {
    commit(
      selected.some((entry) => sameTag(entry, tag))
        ? withoutTag(selected, tag)
        : withTag(selected, tag),
    )
  }

  const addDraft = () => {
    const tag = cleanTag(draft)
    if (!tag) return
    if (!selected.some((entry) => sameTag(entry, tag))) commit(withTag(selected, tag))
    setDraft('')
  }

  const cleanedDraft = cleanTag(draft)
  const needle = cleanedDraft.toLowerCase()
  const filteredSuggestions = useMemo(() => {
    if (!needle) return suggestions
    return suggestions.filter((row) => row.tag.toLowerCase().includes(needle))
  }, [suggestions, needle])
  const draftExists =
    suggestions.some((row) => sameTag(row.tag, cleanedDraft)) ||
    selected.some((entry) => sameTag(entry, cleanedDraft))
  const tone = resolveAccent(accent)
  const selectedStyle = {
    borderColor: `color-mix(in srgb, ${tone} 40%, transparent)`,
    backgroundColor: `color-mix(in srgb, ${tone} 13%, transparent)`,
  } as const

  return (
    <SidebarFrame
      icon={<TagIcon size={15} />}
      accent={accent}
      title="Tags"
      subtitle="Select one or more · changes apply instantly"
      onClose={() => api.close()}
      footer={
        <div className="flex items-center justify-between gap-2">
          <span className="font-mono text-[10px] text-white">
            {selected.length} {selected.length === 1 ? 'tag' : 'tags'} selected
          </span>
          <span className="font-mono text-[10px] text-white">Close when done</span>
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        <div className="flex items-center gap-2 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 py-2.5 transition-colors focus-within:border-[var(--ob-border-strong)]">
          <Search size={14} className="shrink-0 text-white" />
          <input
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault()
                addDraft()
                return
              }
              if (event.key === 'Escape') {
                event.preventDefault()
                if (draft.trim()) {
                  setDraft('')
                } else {
                  api.close()
                }
              }
            }}
            placeholder="Search or create a tag…"
            maxLength={TAG_MAX_LENGTH}
            autoFocus
            aria-label="Search or create a tag"
            className="min-w-0 flex-1 bg-transparent text-xs font-semibold text-white outline-none placeholder:text-white"
          />
          {draft.trim() ? (
            <button
              type="button"
              onClick={() => setDraft('')}
              aria-label="Clear search"
              className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-[var(--ob-border)] bg-[var(--ob-surface)] text-white"
            >
              <X size={11} />
            </button>
          ) : null}
        </div>

        {selected.length > 0 ? (
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <SidebarLabel>Selected</SidebarLabel>
              <button
                type="button"
                onClick={() => commit([])}
                className="font-mono text-[10px] font-bold tracking-wider text-white uppercase underline-offset-2 transition-colors hover:underline"
              >
                Clear all
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {selected.map((tag) => (
                <button
                  key={tag}
                  type="button"
                  onClick={() => toggle(tag)}
                  title={`Remove ${tag}`}
                  className="inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 font-mono text-[10px] font-extrabold text-white uppercase transition-all hover:brightness-110"
                  style={selectedStyle}
                >
                  {tag}
                  <X size={10} />
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="flex items-center gap-2.5 rounded-xl border border-dashed border-[var(--ob-border-strong)] bg-[var(--ob-canvas)] px-3 py-3">
            <TagIcon size={14} className="shrink-0 text-white" />
            <p className="m-0 text-[11px] leading-5 text-white">
              No tags selected yet. Pick from your tags below or type a new one.
            </p>
          </div>
        )}

        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <SidebarLabel>{needle ? 'Matches' : 'Your tags'}</SidebarLabel>
            <span className="font-mono text-[10px] text-white">
              {filteredSuggestions.length}
            </span>
          </div>

          {draft.trim() && !draftExists ? (
            <button
              type="button"
              onClick={addDraft}
              className="flex w-full items-center justify-between gap-2 rounded-xl border border-dashed border-[var(--ob-border-strong)] bg-[var(--ob-canvas)] px-3 py-2.5 text-left transition-colors hover:border-[var(--ob-border-strong)]"
            >
              <span className="flex min-w-0 items-center gap-2">
                <span
                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[var(--ob-border)] bg-[var(--ob-surface)] text-white"
                  style={{ color: tone }}
                >
                  <Plus size={13} />
                </span>
                <span className="min-w-0">
                  <span className="block truncate text-xs font-bold text-white">
                    Create “{cleanedDraft}”
                  </span>
                  <span className="block font-mono text-[9px] text-white">
                    Selected instantly
                  </span>
                </span>
              </span>
              <span className="rounded-md border border-[var(--ob-border)] bg-[var(--ob-surface)] px-1.5 py-0.5 font-mono text-[9px] font-bold text-white uppercase">
                Enter
              </span>
            </button>
          ) : null}

          {filteredSuggestions.length === 0 ? (
            <p className="rounded-xl border border-dashed border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 py-5 text-center text-[11px] leading-5 text-white">
              {needle
                ? 'No existing tag matches. Press Enter to create it.'
                : 'Your tags will collect here as you use them.'}
            </p>
          ) : (
            <div className="flex flex-col gap-1.5">
              {filteredSuggestions.map((row) => {
                const active = selected.some((entry) => sameTag(entry, row.tag))
                const counts = [
                  row.ideas > 0 ? `${row.ideas} ${row.ideas === 1 ? 'idea' : 'ideas'}` : '',
                  row.goals > 0 ? `${row.goals} ${row.goals === 1 ? 'goal' : 'goals'}` : '',
                ]
                  .filter(Boolean)
                  .join(' · ')
                return (
                  <button
                    key={row.tag.toLowerCase()}
                    type="button"
                    onClick={() => toggle(row.tag)}
                    aria-pressed={active}
                    className={`flex w-full items-center justify-between gap-3 rounded-xl border px-3 py-2.5 text-left transition-all ${
                      active
                        ? 'text-white'
                        : 'border-[var(--ob-border)] bg-[var(--ob-canvas)] text-white hover:border-[var(--ob-border-strong)]'
                    }`}
                    style={active ? selectedStyle : undefined}
                  >
                    <span className="flex min-w-0 items-center gap-2.5">
                      <span
                        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[var(--ob-border)] bg-[var(--ob-surface)]"
                        style={{ color: active ? tone : undefined }}
                      >
                        <TagIcon size={12} />
                      </span>
                      <span className="min-w-0">
                        <span className="block truncate text-xs font-bold">{row.tag}</span>
                        {counts ? (
                          <span className="block truncate font-mono text-[9px] text-white">
                            {counts}
                          </span>
                        ) : null}
                      </span>
                    </span>
                    <span
                      className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition-colors ${
                        active
                          ? 'border-transparent'
                          : 'border-[var(--ob-border-strong)] bg-[var(--ob-surface)]'
                      }`}
                      style={active ? { backgroundColor: tone } : undefined}
                    >
                      {active ? <Check size={12} className="text-[var(--ob-on-tone-fill)]" /> : null}
                    </span>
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

export function useTagDrawer({
  value,
  onChange,
  accent = '#6366F1',
  width = 440,
  mobileHeight = 60,
}: {
  value: string[]
  onChange: (tags: string[]) => void
  accent?: string
  width?: number
  mobileHeight?: number
}) {
  const sidebar = useNativeSidebar()
  const valueRef = useRef(value)
  valueRef.current = value
  const onChangeRef = useRef(onChange)
  onChangeRef.current = onChange
  return useCallback(() => {
    sidebar.push({
      key: 'tag-drawer',
      width,
      title: 'Tags',
      presentation: 'bottom',
      mobileHeight,
      render: (pickerApi) => (
        <TagPickerLayer
          api={pickerApi}
          initialValue={valueRef.current}
          onChange={(tags) => onChangeRef.current(tags)}
          accent={accent}
        />
      ),
    })
  }, [sidebar, accent, width, mobileHeight])
}
