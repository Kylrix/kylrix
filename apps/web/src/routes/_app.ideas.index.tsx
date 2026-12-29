import { staticPageHead } from '../lib/site-meta'
import { useEffect, useMemo, useState } from 'react'
import { createFileRoute, useRouter } from '@tanstack/react-router'

import { FileText, KeyRound, Lock, Pin, Plus, Shield, Tag, X } from 'lucide-react'
import { EmptyState } from '../components/shell/PageHeader'
import { EntitySwitchHeader } from '../components/shell/EntitySwitchHeader'
import { ObjectCrudSidebar } from '../components/sidebar/ObjectCrudSidebar'
import { ObjectCard } from '../components/objects/ObjectCard'
import { ObjectCardMeta } from '../components/objects/ObjectCardMeta'
import { useObjectSidebar } from '../components/sidebar/object-sidebar-context'
import { useContextMenu } from '../components/context-menu/ContextMenuProvider'
import { buildObjectMenuItems } from '../components/context-menu/ObjectMenu'
import { useWorkspaceMove } from '../components/context-menu/WorkspaceMoveMenu'
import { ShareStatusButton } from '../components/share/ShareStatusButton'
import { useShareSidebar } from '../components/share/ShareSidebarProvider'
import { useLoginDrawer } from '../components/auth/LoginDrawerProvider'
import {
  useWorkspace,
  getStoredActiveWorkspaceId,
  itemMatchesWorkspaceScope,
  workspaceScopeId,
} from '../components/workspace/WorkspaceProvider'
import { formatRelativeTime, isCiphertext } from '../lib/format'
import {
  buildPendingIdeaDelete,
  buildPendingIdeaUpdate,
  deleteLocalIdea,
  saveLocalIdea,
} from '../lib/offline/idea-store'
import type { LocalIdea } from '../lib/offline/idea-store'
import type { Idea } from '../server/ideas'
import { listIdeas } from '../server/ideas'
import { cancelPending, enqueuePending } from '../lib/local-first/queue'
import { useCachedRows, useLocalRows } from '../lib/local-first/hooks'
import { useLocalFirstCollection } from '../lib/local-first/collection'
import { useShellSession } from '../components/shell/ShellSessionProvider'
import { getShellState } from '../lib/local-first/shell-store'
import { mergeLocalRows } from '../lib/local-first/merge'
import { nudgeSync } from '../lib/local-first/sync'
import { getCurrentSession } from '../server/session'

export const Route = createFileRoute('/_app/ideas/')({
  head: () => staticPageHead('ideas'),
  validateSearch: (search: Record<string, unknown>): { new?: boolean } => ({
    new:
      search.new === true || search.new === '1' || search.new === 'true' ? true : undefined,
  }),
  loader: async () => {
    if (typeof window !== 'undefined') {
      const snapshot = getShellState()
      return {
        signedIn: Boolean(snapshot?.user),
        ideas: [] as Idea[],
        offline: false,
        fromServer: false,
      }
    }
    try {
      const [user, ideas] = await Promise.all([getCurrentSession(), listIdeas()])
      return { signedIn: Boolean(user), ideas, offline: false, fromServer: true }
    } catch {
      return { signedIn: false, ideas: [] as Idea[], offline: true, fromServer: false }
    }
  },
  component: IdeasPage,
})

type IdeaView = Idea & { localOnly?: boolean; cachedOnly?: boolean; pendingAction?: 'create' | 'update' }

function IdeasPage() {
  const loaderData = Route.useLoaderData()
  const shell = useShellSession()
  const signedIn = Boolean(shell.user)
  const search = Route.useSearch()
  const { active } = useWorkspace()
  const storedWorkspaceId = getStoredActiveWorkspaceId()
  const activeWorkspaceId = active ? workspaceScopeId(active) : storedWorkspaceId
  const { rows: ideas } = useLocalFirstCollection<Idea>({
    cacheName: 'ideas',
    initialRows: loaderData.ideas,
    initialFromServer: loaderData.fromServer,
    initialOffline: loaderData.offline,
    enabled: signedIn,
    fetchRemote: () => listIdeas(),
    revalidateKey: activeWorkspaceId ?? 'personal',
    hasScopedRows: (rows) =>
      rows.some((idea) =>
        itemMatchesWorkspaceScope(active, storedWorkspaceId, idea.workspaceId, idea.userId),
      ),
  })
  const { open: openLogin } = useLoginDrawer()
  const { openShare } = useShareSidebar()
  const router = useRouter()
  const { openDetail, openCollaboratorKeys, confirmDelete } = useObjectSidebar()
  const { openMenu } = useContextMenu()
  const getMoveItems = useWorkspaceMove()
  const { rows: localIdeas } = useLocalRows<LocalIdea>('idea')
  const cachedIdeas = useCachedRows<Idea>('ideas')
  const [composerOpen, setComposerOpen] = useState(search.new === true)
  const [selectedTag, setSelectedTag] = useState<string | null>(null)

  useEffect(() => {
    if (search.new === true) setComposerOpen(true)
  }, [search.new])

  const closeComposer = () => {
    setComposerOpen(false)
    if (search.new) void router.navigate({ to: '/ideas', search: {}, replace: true })
  }

  const allIdeas = useMemo<IdeaView[]>(
    () => mergeLocalRows<Idea>(ideas, cachedIdeas, localIdeas),
    [ideas, cachedIdeas, localIdeas],
  )

  const viewerId = shell.user?.id ?? null
  const scoped = useMemo(
    () =>
      allIdeas
        .filter((idea) => {
          if (!itemMatchesWorkspaceScope(active, storedWorkspaceId, idea.workspaceId, idea.userId)) {
            return false
          }
          if (
            active?.keychainScope === false &&
            idea.isEncrypted &&
            idea.userId !== viewerId
          ) {
            return false
          }
          return true
        })
        .sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt))),
    [allIdeas, active, storedWorkspaceId, viewerId],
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


  const shareUrl = (id: string) => `${window.location.origin}/idea/${id}`

  const setIdeaPublic = async (idea: IdeaView, next: boolean): Promise<string | null> => {
    const updated = buildPendingIdeaUpdate(idea, { isPublic: next })
    await saveLocalIdea(updated)
    await enqueuePending('idea', idea.id, 'upsert')
    nudgeSync()
    return next ? shareUrl(idea.id) : null
  }

  const shareIdea = (idea: IdeaView) => {
    if (!signedIn) {
      openLogin()
      return
    }
    const title = idea.title || 'Untitled'
    openShare({
      resourceType: 'idea',
      resourceId: idea.id,
      title,
      isPublic: idea.isPublic,
      accentColor: '#EC4899',
      description: 'Share this idea with a public link. Stop sharing anytime from this panel.',
      getShareUrl: async () => (idea.isPublic ? shareUrl(idea.id) : setIdeaPublic(idea, true)),
      enableShare: () => setIdeaPublic(idea, true),
      disableShare: async () => {
        await setIdeaPublic(idea, false)
      },
    })
  }

  const togglePin = async (idea: IdeaView) => {
    if (!signedIn) {
      openLogin()
      return
    }
    const updated = buildPendingIdeaUpdate(idea, { isPinned: !idea.isPinned })
    await saveLocalIdea(updated)
    await enqueuePending('idea', idea.id, 'upsert')
    nudgeSync()
  }

  const showIdeaMenu = (idea: IdeaView) => {
    openMenu({
      title: `Idea: ${idea.title || 'Untitled'}`,
      items: buildObjectMenuItems({
        kind: 'idea',
        title: idea.title || 'Untitled',
        moveItems: getMoveItems({
          kind: 'idea',
          id: idea.id,
          title: idea.title || 'Untitled',
          row: idea,
          sourceWorkspaceId: idea.workspaceId ?? null,
        }),
        isPublic: idea.isPublic,
        isPinned: idea.isPinned,
        signedIn,
        onOpen: () => openDetail('idea', idea.id),
        onCollaboratorKeys: () =>
          openCollaboratorKeys('idea', idea.id, idea.title || 'Untitled'),
        onCopyText: () =>
          navigator.clipboard.writeText(
            idea.isEncrypted || idea.isLocked ? idea.title : `${idea.title}\n\n${idea.content}`,
          ),
        onToggleShare: () => shareIdea(idea),
        onTogglePin: () => togglePin(idea),
        onDelete: () => confirmDelete({ kind: 'idea', id: idea.id, title: idea.title || 'Untitled', onConfirm: () => remove(idea) }),
      }),
    })
  }

  const remove = async (idea: IdeaView) => {
    if (!idea.cachedOnly && idea.localOnly && idea.pendingAction === 'create') {
      await deleteLocalIdea(idea.id)
      await cancelPending('idea', idea.id)
    } else {
      const pending = buildPendingIdeaDelete(idea)
      await saveLocalIdea(pending)
      await enqueuePending('idea', idea.id, 'delete')
      nudgeSync()
    }
  }

  return (
    <>
      <EntitySwitchHeader
        group="ideas"
        active="ideas"
        title="Ideas"
        action={
          <button
            type="button"
            onClick={() => setComposerOpen(true)}
            className="hidden items-center gap-2 rounded-xl border border-[#6366F1] bg-[#6366F1] px-4 py-2.5 text-xs font-extrabold text-white shadow-[0_4px_12px_rgba(99,102,241,0.25)] transition-all hover:bg-[#5254E8] md:inline-flex"
          >
            <Plus size={15} strokeWidth={2.5} />
            New Idea
          </button>
        }
      />

      {tags.length > 0 && (
        <div className="mb-5 flex w-full min-w-0 items-center gap-2 overflow-x-auto rounded-[24px] border-2 border-[var(--ob-border)] bg-[var(--ob-surface)] p-2 shadow-md select-none [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          <Tag size={14} className="ml-2 shrink-0 text-white" />
          {tags.map((tag) => {
            const isActive = selectedTag === tag
            return (
              <button
                key={tag}
                type="button"
                aria-pressed={isActive}
                onClick={() => setSelectedTag(isActive ? null : tag)}
                className={`shrink-0 whitespace-nowrap rounded-xl border px-4 py-2 text-xs font-bold transition-all ${
                  isActive
                    ? 'border-2 border-white bg-[var(--ob-primary)] text-white shadow-[0_4px_12px_rgba(99,102,241,0.2)]'
                    : 'border-[var(--ob-border)] bg-[var(--ob-canvas)] text-white hover:border-[var(--ob-border-strong)]'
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
              className="ml-2 flex shrink-0 items-center gap-1 whitespace-nowrap px-3 py-1.5 font-mono text-xs font-bold tracking-wider text-white hover:text-white"
            >
              <X size={12} />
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
              : 'Start typing now to capture your first idea.'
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
              <h2 className="px-1 pt-2 font-mono text-[11px] font-bold uppercase tracking-wider text-white">
                Pinned
              </h2>
              <div className={`mt-3 flex flex-wrap gap-4 ${pinned.length === 1 ? 'justify-center' : 'justify-start'}`}>
                {pinned.map((idea) => (
                  <div key={idea.id} className="w-full md:w-[calc((100%-1rem)/2)]">
                    <IdeaCard
                      idea={idea}
                      onOpen={() => openDetail('idea', idea.id)}
                      onShare={() => shareIdea(idea)}
                      onContextMenu={() => showIdeaMenu(idea)}
                    />
                  </div>
                ))}
              </div>
            </section>
          )}

          <section>
            {pinned.length > 0 && (
              <h2 className="px-1 pt-2 font-mono text-[11px] font-bold uppercase tracking-wider text-white">
                All Ideas ({rest.length})
              </h2>
            )}
            <div className={`flex flex-wrap gap-4 ${rest.length === 1 ? 'justify-center' : 'justify-start'} ${pinned.length > 0 ? 'mt-3' : ''}`}>
              {rest.map((idea) => (
                <div key={idea.id} className="w-full md:w-[calc((100%-1rem)/2)]">
                  <IdeaCard
                    idea={idea}
                    onOpen={() => openDetail('idea', idea.id)}
                    onShare={() => shareIdea(idea)}
                    onContextMenu={() => showIdeaMenu(idea)}
                  />
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      <ObjectCrudSidebar
        mode="create"
        kind="idea"
        open={composerOpen}
        onClose={closeComposer}
        workspaceId={activeWorkspaceId}
      />
    </>
  )
}

function IdeaCard({
  idea,
  onOpen,
  onShare,
  onContextMenu,
}: {
  idea: IdeaView
  onOpen: () => void
  onShare: () => void
  onContextMenu: () => void
}) {
  const encrypted =
    idea.isEncrypted || isCiphertext(idea.title) || isCiphertext(idea.content)
  const locked = idea.isLocked && !encrypted
  const excerpt = encrypted
    ? ''
    : idea.summary || idea.content.replace(/\s+/g, ' ').trim().slice(0, 240)
  const updated = formatRelativeTime(idea.updatedAt)
  const sealed = encrypted || locked

  const titleNode = locked ? (
    <>
      <Lock size={14} className="shrink-0 text-white" />
      <span className="font-display text-[0.88rem] font-bold tracking-tight text-white">Locked Idea</span>
    </>
  ) : encrypted ? (
    <>
      <Shield size={14} className="shrink-0 text-white" />
      <span className="font-display text-[0.88rem] font-bold tracking-tight text-white">Encrypted Idea</span>
    </>
  ) : (
    idea.title || 'Untitled'
  )

  const subtitleNode = locked ? (
    <div className="my-0.5 flex items-center gap-2 rounded-xl border border-[#10B981]/30 bg-[var(--ob-canvas)] p-2">
      <span className="grid h-6 w-6 shrink-0 place-items-center rounded-lg bg-[#10B981]/20">
        <Lock size={13} className="text-white" />
      </span>
      <span className="text-[0.76rem] font-medium leading-tight text-white">
        Protected with personal vault key. Click to unlock.
      </span>
    </div>
  ) : encrypted ? (
    <div className="my-0.5 flex items-center gap-2 rounded-xl border border-[#6366F1]/30 bg-[var(--ob-canvas)] p-2">
      <span className="grid h-6 w-6 shrink-0 place-items-center rounded-lg bg-[#6366F1]/20">
        <KeyRound size={13} className="text-white" />
      </span>
      <span className="text-[0.76rem] font-medium leading-tight text-white">
        Encrypted. Unlock to view its contents.
      </span>
    </div>
  ) : excerpt ? (
    <p className="line-clamp-3 break-words text-sm font-medium leading-relaxed text-white">
      {excerpt}
    </p>
  ) : undefined

  return (
    <ObjectCard
      variant="idea"
      uniform
      onClick={onOpen}
      onContextMenu={(event) => {
        event.preventDefault()
        event.stopPropagation()
        onContextMenu()
      }}
      onLongPress={onContextMenu}
      title={titleNode}
      titleClassName={sealed ? 'flex min-w-0 items-center gap-1.5' : undefined}
      syncKind="idea"
      syncId={idea.id}
      dataSearchHit={`idea:${idea.id}`}
      subtitle={subtitleNode}
      trailing={
        <>
          <ShareStatusButton
            isPublic={idea.isPublic}
            accentColor="#EC4899"
            onClick={onShare}
            label={idea.isPublic ? 'Manage sharing' : 'Share idea'}
          />
          {idea.isPinned && <Pin size={13} className="shrink-0 text-white" />}
        </>
      }
      footer={
        <div className="flex items-center justify-between gap-2">
          <ObjectCardMeta tags={idea.tags} />
          <div className="flex shrink-0 items-center gap-1.5 pt-2">
            {updated && (
              <span className="shrink-0 text-[10px] font-semibold text-white">{updated}</span>
            )}
          </div>
        </div>
      }
    />
  )
}
