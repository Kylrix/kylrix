import { useMemo, useState } from 'react'
import { createFileRoute, Link, useRouter } from '@tanstack/react-router'

import { FileText, Globe, Lock, Pin, Plus, Trash2 } from 'lucide-react'
import { EmptyState, PageHeader } from '../components/shell/PageHeader'
import { IdeaComposer } from '../components/ideas/IdeaComposer'
import { useWorkspace } from '../components/workspace/WorkspaceProvider'
import { formatRelativeTime, isCiphertext } from '../lib/format'
import type { Idea } from '../server/ideas'
import { deleteIdea, listIdeas } from '../server/ideas'
import { getCurrentSession } from '../server/session'

export const Route = createFileRoute('/_app/ideas/')({
  loader: async () => {
    const user = await getCurrentSession()
    const ideas = user ? await listIdeas() : []
    return { signedIn: Boolean(user), ideas }
  },
  component: IdeasPage,
})

function IdeasPage() {
  const { signedIn, ideas } = Route.useLoaderData()
  const { active } = useWorkspace()
  const router = useRouter()
  const [composerOpen, setComposerOpen] = useState(false)
  const [selectedTag, setSelectedTag] = useState<string | null>(null)
  const [deletingId, setDeletingId] = useState<string | null>(null)

  const scoped = useMemo(
    () =>
      ideas.filter((idea) =>
        active ? idea.workspaceId === active.id : !idea.workspaceId,
      ),
    [ideas, active],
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

  const remove = async (idea: Idea) => {
    setDeletingId(idea.id)
    try {
      await deleteIdea({ data: { id: idea.id } })
      await router.invalidate()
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
          signedIn ? (
            <button
              type="button"
              onClick={() => setComposerOpen(true)}
              className="inline-flex items-center gap-2 rounded-xl bg-[var(--ob-primary)] px-4 py-2 text-sm font-semibold text-[var(--ob-on-primary)] transition-opacity hover:opacity-90"
            >
              <Plus size={16} strokeWidth={2.5} />
              New idea
            </button>
          ) : undefined
        }
      />

      {!signedIn ? (
        <EmptyState
          icon={<FileText size={22} />}
          title="Sign in to see your ideas"
          description="Your ideas are tied to your account so they follow you across devices."
          action={
            <Link
              to="/sign-in"
              className="rounded-xl bg-[var(--ob-primary)] px-4 py-2 text-sm font-semibold text-[var(--ob-on-primary)]"
            >
              Sign in
            </Link>
          }
        />
      ) : (
        <>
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
                  : 'Ideas you create will appear here, newest first.'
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
                      onDelete={() => remove(idea)}
                    />
                  ))}
                </div>
              </section>
            </div>
          )}
        </>
      )}

      <IdeaComposer
        open={composerOpen}
        onClose={() => setComposerOpen(false)}
        workspaceId={active?.id ?? null}
      />
    </>
  )
}

function IdeaCard({
  idea,
  deleting,
  onDelete,
}: {
  idea: Idea
  deleting: boolean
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
          <Link
            to="/idea/$id"
            params={{ id: idea.id }}
            className="line-clamp-2 hover:underline"
          >
            {title}
          </Link>
        </h3>
        <div className="flex items-center gap-1">
          {encrypted && <Lock size={13} className="text-[var(--ob-text-subtle)]" />}
          {idea.isPublic && <Globe size={13} className="text-[var(--ob-text-subtle)]" />}
          {idea.isPinned && <Pin size={13} className="text-[var(--ob-primary)]" />}
          <button
            type="button"
            aria-label="Move idea to trash"
            disabled={deleting}
            onClick={onDelete}
            className="flex h-7 w-7 items-center justify-center rounded-lg text-[var(--ob-text-subtle)] opacity-0 transition-all hover:bg-[var(--ob-hover)] hover:text-[var(--ob-danger)] focus-visible:opacity-100 group-hover:opacity-100 disabled:opacity-40"
          >
            <Trash2 size={14} />
          </button>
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
