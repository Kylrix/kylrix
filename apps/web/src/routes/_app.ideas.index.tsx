import { useEffect, useMemo, useRef, useState } from 'react'
import { createFileRoute, useRouter } from '@tanstack/react-router'

import { FileText, Globe, Lock, Pin, Plus, Trash2, WifiOff } from 'lucide-react'
import { EmptyState, PageHeader } from '../components/shell/PageHeader'
import { IdeaComposer } from '../components/ideas/IdeaComposer'
import { useObjectSidebar } from '../components/sidebar/ObjectSidebarProvider'
import { useLoginDrawer } from '../components/auth/LoginDrawerProvider'
import { useWorkspace } from '../components/workspace/WorkspaceProvider'
import { formatRelativeTime, isCiphertext } from '../lib/format'
import {
  buildPendingIdeaDelete,
  deleteLocalIdea,
  listLocalIdeas,
  saveLocalIdea,
} from '../lib/offline/idea-store'
import { readCache, writeCache } from '../lib/offline/store'
import { useOnlineTick } from '../lib/offline/online'
import type { LocalIdea } from '../lib/offline/idea-store'
import type { Idea } from '../server/ideas'
import { createIdea, deleteIdea, listIdeas, updateIdea } from '../server/ideas'
import { getCurrentSession } from '../server/session'

export const Route = createFileRoute('/_app/ideas/')({
  head: () => ({ meta: [{ title: 'Ideas · Kylrix' }] }),
  validateSearch: (search: Record<string, unknown>): { new?: boolean } => ({
    new:
      search.new === true || search.new === '1' || search.new === 'true' ? true : undefined,
  }),
  loader: async () => {
    try {
      const user = await getCurrentSession()
      const ideas = user ? await listIdeas() : []
      return { signedIn: Boolean(user), ideas, offline: false }
    } catch {
      return { signedIn: false, ideas: [], offline: true }
    }
  },
  component: IdeasPage,
})

type IdeaView = Idea & { localOnly?: boolean; cachedOnly?: boolean; pendingAction?: 'create' | 'update' }

function IdeasPage() {
  const { signedIn, ideas, offline } = Route.useLoaderData()
  const search = Route.useSearch()
  const { active } = useWorkspace()
  const { open: openLogin } = useLoginDrawer()
  const router = useRouter()
  const { openDetail } = useObjectSidebar()
  const [localIdeas, setLocalIdeas] = useState<LocalIdea[]>([])
  const [cachedIdeas, setCachedIdeas] = useState<Idea[]>([])
  const [composerOpen, setComposerOpen] = useState(search.new === true)
  const [selectedTag, setSelectedTag] = useState<string | null>(null)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const syncing = useRef(false)
  const onlineTick = useOnlineTick()

  useEffect(() => {
    if (search.new === true) setComposerOpen(true)
  }, [search.new])

  const closeComposer = () => {
    setComposerOpen(false)
    if (search.new) void router.navigate({ to: '/ideas', search: {}, replace: true })
  }

  useEffect(() => {
    let cancelled = false
    void listLocalIdeas().then((rows) => {
      if (!cancelled) setLocalIdeas(rows)
    })
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    if (signedIn) void writeCache('ideas', ideas)
  }, [signedIn, ideas])

  useEffect(() => {
    if (signedIn && !offline) return
    let cancelled = false
    void readCache<Idea>('ideas').then((rows) => {
      if (!cancelled) setCachedIdeas(rows)
    })
    return () => {
      cancelled = true
    }
  }, [offline, signedIn])

  useEffect(() => {
    if (!signedIn || localIdeas.length === 0 || syncing.current) return
    syncing.current = true
    void (async () => {
      const pushed: string[] = []
      try {
        for (const idea of localIdeas) {
          if (idea.pendingDelete) {
            if (idea.pendingAction !== 'create') {
              await deleteIdea({ data: { id: idea.id } })
            }
          } else if (idea.pendingAction === 'update') {
            await updateIdea({
              data: {
                id: idea.id,
                title: idea.title,
                content: idea.content,
                tags: idea.tags,
                isPinned: idea.isPinned,
                isPublic: idea.isPublic,
              },
            })
          } else {
            await createIdea({
              data: {
                id: idea.id,
                title: idea.title,
                content: idea.content,
                tags: idea.tags,
                isPinned: idea.isPinned,
                isPublic: idea.isPublic,
                workspaceId: idea.workspaceId ?? active?.id ?? null,
              },
            })
          }
          await deleteLocalIdea(idea.id)
          pushed.push(idea.id)
        }
        setLocalIdeas((rows) => rows.filter((row) => !pushed.includes(row.id)))
        await router.invalidate()
      } catch {
        if (pushed.length > 0) {
          setLocalIdeas((rows) => rows.filter((row) => !pushed.includes(row.id)))
        }
      } finally {
        syncing.current = false
      }
    })()
  }, [signedIn, localIdeas, active, router, onlineTick])

  const allIdeas = useMemo<IdeaView[]>(() => {
    const localById = new Map(localIdeas.map((row) => [row.id, row]))
    const deletedIds = new Set(localIdeas.filter((row) => row.pendingDelete).map((row) => row.id))
    const seen = new Set<string>()
    const merged: IdeaView[] = []
    for (const idea of ideas) {
      if (deletedIds.has(idea.id)) continue
      seen.add(idea.id)
      merged.push(localById.get(idea.id) ?? idea)
    }
    for (const idea of cachedIdeas) {
      if (seen.has(idea.id) || deletedIds.has(idea.id)) continue
      seen.add(idea.id)
      merged.push(localById.get(idea.id) ?? { ...idea, cachedOnly: true })
    }
    for (const idea of localIdeas) {
      if (seen.has(idea.id) || idea.pendingDelete) continue
      seen.add(idea.id)
      merged.push(idea)
    }
    return merged
  }, [ideas, cachedIdeas, localIdeas])

  const scoped = useMemo(
    () =>
      offline
        ? allIdeas
        : allIdeas.filter((idea) =>
            active ? idea.workspaceId === active.id : !idea.workspaceId,
          ),
    [allIdeas, active, offline],
  )

  const tags = useMemo(() => {
    const seen = new Set<string>()
    for (const idea of scoped) {
      for (const tag of idea.tags) {
        seen.add(tag)
        if (seen.size >= 16) break
      }
    }
    return Array.from(seen)
  }, [scoped])

  const visible = useMemo(
    () => (selectedTag ? scoped.filter((idea) => idea.tags.includes(selectedTag)) : scoped),
    [scoped, selectedTag],
  )

  const pinned = visible.filter((idea) => idea.isPinned)
  const rest = visible.filter((idea) => !idea.isPinned)

  const remove = async (idea: IdeaView) => {
    setDeletingId(idea.id)
    try {
      if (idea.localOnly && idea.pendingAction !== 'update') {
        await deleteLocalIdea(idea.id)
        setLocalIdeas((rows) => rows.filter((row) => row.id !== idea.id))
      } else {
        try {
          await deleteIdea({ data: { id: idea.id } })
          await router.invalidate()
        } catch {
          const pending = buildPendingIdeaDelete(idea)
          await saveLocalIdea(pending)
          setLocalIdeas((rows) =>
            rows.some((row) => row.id === idea.id)
              ? rows.map((row) => (row.id === idea.id ? pending : row))
              : [pending, ...rows],
          )
        }
      }
    } finally {
      setDeletingId(null)
    }
  }

  return (
    <>
      <PageHeader
        title="Ideas"
        description={
          active
            ? `Capture thoughts in ${active.name}, while they are still warm.`
            : 'Capture thoughts, drafts, and decisions while they are still warm.'
        }
        action={
          <button
            type="button"
            onClick={() => setComposerOpen(true)}
            className="inline-flex items-center gap-2 rounded-xl bg-[var(--ob-primary)] px-4 py-2 text-sm font-semibold text-[var(--ob-on-primary)] transition-opacity hover:opacity-90"
          >
            <Plus size={16} strokeWidth={2.5} />
            New idea
          </button>
        }
      />

      {offline ? (
        <div className="mb-5 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-4 py-3 text-sm text-[var(--ob-text-muted)]">
          <WifiOff size={15} className="shrink-0 text-[var(--ob-text-subtle)]" />
          <span>You are offline. Showing ideas saved on this device.</span>
        </div>
      ) : (
        !signedIn && (
          <div className="mb-5 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-4 py-3 text-sm text-[var(--ob-text-muted)]">
            <WifiOff size={15} className="shrink-0 text-[var(--ob-text-subtle)]" />
            <span>Ideas save on this device first. Nothing is lost when the network drops.</span>
            <button
              type="button"
              onClick={openLogin}
              className="font-semibold text-[var(--ob-primary)] hover:underline"
            >
              Sign in to sync
            </button>
          </div>
        )
      )}

      {tags.length > 0 && (
        <div className="mb-5 flex flex-wrap items-center gap-2">
          {tags.map((tag) => {
            const isActive = selectedTag === tag
            return (
              <button
                key={tag}
                type="button"
                aria-pressed={isActive}
                onClick={() => setSelectedTag(isActive ? null : tag)}
                className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                  isActive
                    ? 'border-[var(--ob-primary)] bg-[var(--ob-chip)] text-[var(--ob-text-strong)]'
                    : 'border-[var(--ob-border)] text-[var(--ob-text-muted)] hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)]'
                }`}
              >
                {tag}
              </button>
            )
          })}
          {selectedTag && (
            <button
              type="button"
              onClick={() => setSelectedTag(null)}
              className="text-xs font-medium text-[var(--ob-primary)] hover:underline"
            >
              Clear
            </button>
          )}
        </div>
      )}

      {visible.length === 0 ? (
        <EmptyState
          icon={<FileText size={22} />}
          title={selectedTag ? 'Nothing under this tag' : 'No ideas yet'}
          description={
            selectedTag
              ? 'Try another tag or clear the filter.'
              : 'Start typing now. Ideas are kept on this device and sync when you sign in.'
          }
          action={
            !selectedTag ? (
              <button
                type="button"
                onClick={() => setComposerOpen(true)}
                className="rounded-xl bg-[var(--ob-primary)] px-4 py-2 text-sm font-semibold text-[var(--ob-on-primary)]"
              >
                Create your first idea
              </button>
            ) : undefined
          }
        />
      ) : (
        <div className="flex flex-col gap-6">
          {pinned.length > 0 && (
            <section>
              <h2 className="mb-3 text-xs font-semibold tracking-wider uppercase text-[var(--ob-text-subtle)]">
                Pinned
              </h2>
              <div className="grid gap-3 sm:grid-cols-2">
                {pinned.map((idea) => (
                  <IdeaCard
                    key={idea.id}
                    idea={idea}
                    deleting={deletingId === idea.id}
                    onOpen={() => openDetail('idea', idea.id)}
                    onDelete={() => remove(idea)}
                  />
                ))}
              </div>
            </section>
          )}

          <section>
            {pinned.length > 0 && (
              <h2 className="mb-3 text-xs font-semibold tracking-wider uppercase text-[var(--ob-text-subtle)]">
                All ideas
              </h2>
            )}
            <div className="grid gap-3 sm:grid-cols-2">
              {rest.map((idea) => (
                <IdeaCard
                  key={idea.id}
                  idea={idea}
                  deleting={deletingId === idea.id}
                  onOpen={() => openDetail('idea', idea.id)}
                  onDelete={() => remove(idea)}
                />
              ))}
            </div>
          </section>
        </div>
      )}

      <IdeaComposer
        open={composerOpen}
        onClose={closeComposer}
        workspaceId={active?.id ?? null}
        signedIn={signedIn}
        onLocalSaved={(idea) => {
          if ('localOnly' in idea) setLocalIdeas((rows) => [idea as LocalIdea, ...rows])
        }}
      />
    </>
  )
}

function IdeaCard({
  idea,
  deleting,
  onOpen,
  onDelete,
}: {
  idea: IdeaView
  deleting: boolean
  onOpen: () => void
  onDelete: () => void
}) {
  const encrypted = idea.isEncrypted || idea.isLocked || isCiphertext(idea.title) || isCiphertext(idea.content)
  const title = encrypted ? 'Encrypted idea' : idea.title || 'Untitled'
  const excerpt = encrypted
    ? 'Unlock in a Kylrix app to read this idea.'
    : idea.summary || idea.content.replace(/\s+/g, ' ').trim().slice(0, 180)
  const updated = formatRelativeTime(idea.updatedAt)

  return (
    <article className="group relative flex flex-col gap-2 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-4 transition-colors hover:border-[var(--ob-border-mid)]">
      <div className="flex items-start justify-between gap-2">
        <h3 className="min-w-0 flex-1 text-sm font-semibold text-[var(--ob-text-strong)]">
          <button
            type="button"
            onClick={onOpen}
            className="line-clamp-2 text-left hover:underline"
          >
            {title}
          </button>
        </h3>
        <div className="flex items-center gap-1">
          {idea.localOnly && (
            <span className="rounded-full border border-[var(--ob-border)] px-2 py-0.5 text-[10px] font-medium text-[var(--ob-text-subtle)]">
              {idea.pendingAction === 'update' ? 'Waiting to sync' : 'On this device'}
            </span>
          )}
          {idea.cachedOnly && (
            <span className="rounded-full border border-[var(--ob-border)] px-2 py-0.5 text-[10px] font-medium text-[var(--ob-text-subtle)]">
              Saved copy
            </span>
          )}
          {encrypted && <Lock size={13} className="text-[var(--ob-text-subtle)]" />}
          {idea.isPublic && <Globe size={13} className="text-[var(--ob-text-subtle)]" />}
          {idea.isPinned && <Pin size={13} className="text-[var(--ob-primary)]" />}
          {(
            <button
              type="button"
              aria-label="Move idea to trash"
              disabled={deleting}
              onClick={onDelete}
              className="flex h-7 w-7 items-center justify-center rounded-lg text-[var(--ob-text-subtle)] opacity-0 transition-all hover:bg-[var(--ob-hover)] hover:text-[var(--ob-danger)] focus-visible:opacity-100 group-hover:opacity-100 disabled:opacity-40"
            >
              <Trash2 size={14} />
            </button>
          )}
        </div>
      </div>

      {excerpt && (
        <p className="line-clamp-3 text-sm leading-6 text-[var(--ob-text-muted)]">{excerpt}</p>
      )}

      <div className="mt-auto flex items-center justify-between gap-2 pt-1">
        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
          {idea.tags.slice(0, 4).map((tag) => (
            <span
              key={tag}
              className="rounded-full border border-[var(--ob-border)] px-2 py-0.5 text-[10px] font-medium text-[var(--ob-text-subtle)]"
            >
              {tag}
            </span>
          ))}
        </div>
        {updated && <span className="shrink-0 text-[11px] text-[var(--ob-text-subtle)]">{updated}</span>}
      </div>
    </article>
  )
}
