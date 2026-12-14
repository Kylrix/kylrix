import { useEffect, useMemo, useState } from 'react'
import { createFileRoute, useRouter } from '@tanstack/react-router'

import { FileText, KeyRound, Lock, Pin, Plus, Shield, WifiOff } from 'lucide-react'
import { EmptyState } from '../components/shell/PageHeader'
import { EntitySwitchHeader } from '../components/shell/EntitySwitchHeader'
import { IdeaComposer } from '../components/ideas/IdeaComposer'
import { ObjectCard } from '../components/objects/ObjectCard'
import { ObjectCardMeta } from '../components/objects/ObjectCardMeta'
import { useObjectSidebar } from '../components/sidebar/ObjectSidebarProvider'
import { useContextMenu } from '../components/context-menu/ContextMenuProvider'
import { buildObjectMenuItems } from '../components/context-menu/ObjectMenu'
import { ShareStatusButton } from '../components/share/ShareStatusButton'
import { useLoginDrawer } from '../components/auth/LoginDrawerProvider'
import { useWorkspace } from '../components/workspace/WorkspaceProvider'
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
  head: () => ({ meta: [{ title: 'Ideas · Kylrix' }] }),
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
  const { rows: ideas, offline: refreshOffline } = useLocalFirstCollection<Idea>({
    cacheName: 'ideas',
    initialRows: loaderData.ideas,
    initialFromServer: loaderData.fromServer,
    initialOffline: loaderData.offline,
    enabled: signedIn,
    fetchRemote: () => listIdeas(),
    revalidateKey: active?.id ?? 'personal',
  })
  const offline = refreshOffline
  const { open: openLogin } = useLoginDrawer()
  const router = useRouter()
  const { openDetail } = useObjectSidebar()
  const { openMenu } = useContextMenu()
  const { rows: localIdeas } = useLocalRows<LocalIdea>('idea')
  const cachedIdeas = useCachedRows<Idea>('ideas')
  const [composerOpen, setComposerOpen] = useState(search.new === true)
  const [selectedTag, setSelectedTag] = useState<string | null>(null)
  const [shareBusyId, setShareBusyId] = useState<string | null>(null)
  const [shareCopiedId, setShareCopiedId] = useState<string | null>(null)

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


  const shareUrl = (id: string) => `${window.location.origin}/idea/${id}`

  const copyIdeaLink = async (idea: IdeaView) => {
    try {
      await navigator.clipboard.writeText(shareUrl(idea.id))
      setShareCopiedId(idea.id)
      window.setTimeout(() => {
        setShareCopiedId((current) => (current === idea.id ? null : current))
      }, 1600)
    } catch {
      /* clipboard unavailable */
    }
  }

  const toggleShare = async (idea: IdeaView) => {
    if (!signedIn) {
      openLogin()
      return
    }
    if (shareBusyId) return
    setShareBusyId(idea.id)
    try {
      const next = !idea.isPublic
      const updated = buildPendingIdeaUpdate(idea, { isPublic: next })
      await saveLocalIdea(updated)
      await enqueuePending('idea', idea.id, 'upsert')
      nudgeSync()
      if (next) await copyIdeaLink(idea)
    } finally {
      setShareBusyId(null)
    }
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
        isPublic: idea.isPublic,
        isPinned: idea.isPinned,
        signedIn,
        onOpen: () => openDetail('idea', idea.id),
        onCopyText: () =>
          navigator.clipboard.writeText(
            idea.isEncrypted || idea.isLocked ? idea.title : `${idea.title}\n\n${idea.content}`,
          ),
        onToggleShare: () => toggleShare(idea),
        onCopyLink: () => copyIdeaLink(idea),
        onTogglePin: () => togglePin(idea),
        onDelete: () => remove(idea),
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
              <h2 className="px-1 pt-2 font-mono text-[11px] font-bold uppercase tracking-wider text-white">
                Pinned
              </h2>
              <div className="mt-3 grid grid-cols-1 gap-4 md:grid-cols-2">
                {pinned.map((idea) => (
                  <IdeaCard
                    key={idea.id}
                    idea={idea}
                    offline={offline}
                    signedIn={signedIn}
                    shareBusy={shareBusyId === idea.id}
                    shareCopied={shareCopiedId === idea.id}
                    onOpen={() => openDetail('idea', idea.id)}
                    onShare={() => void toggleShare(idea)}
                    onContextMenu={() => showIdeaMenu(idea)}
                  />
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
            <div className={`grid grid-cols-1 gap-4 md:grid-cols-2 ${pinned.length > 0 ? 'mt-3' : ''}`}>
              {rest.map((idea) => (
                <IdeaCard
                  key={idea.id}
                  idea={idea}
                  offline={offline}
                  signedIn={signedIn}
                  shareBusy={shareBusyId === idea.id}
                  shareCopied={shareCopiedId === idea.id}
                  onOpen={() => openDetail('idea', idea.id)}
                  onShare={() => void toggleShare(idea)}
                  onContextMenu={() => showIdeaMenu(idea)}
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
      />
    </>
  )
}

function IdeaCard({
  idea,
  deleting,
  offline,
  signedIn,
  shareBusy,
  shareCopied,
  onOpen,
  onShare,
  onContextMenu,
  onDelete,
}: {
  idea: IdeaView
  offline: boolean
  signedIn: boolean
  shareBusy: boolean
  shareCopied: boolean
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
      <Lock size={14} className="shrink-0 text-[#10B981]" />
      <span className="text-[0.88rem] font-bold tracking-tight text-[#10B981]">Locked Idea</span>
    </>
  ) : encrypted ? (
    <>
      <Shield size={14} className="shrink-0 text-[#818CF8]" />
      <span className="text-[0.88rem] font-bold tracking-tight text-[#818CF8]">Encrypted Idea</span>
    </>
  ) : (
    idea.title || 'Untitled'
  )

  const subtitleNode = locked ? (
    <div className="my-0.5 flex items-center gap-2 rounded-xl border border-[#10B981]/30 bg-[#000000] p-2">
      <span className="grid h-6 w-6 shrink-0 place-items-center rounded-lg bg-[#10B981]/20">
        <Lock size={13} className="text-[#10B981]" />
      </span>
      <span className="text-[0.76rem] font-medium leading-tight text-white">
        Protected with personal vault key. Click to unlock.
      </span>
    </div>
  ) : encrypted ? (
    <div className="my-0.5 flex items-center gap-2 rounded-xl border border-[#6366F1]/30 bg-[#000000] p-2">
      <span className="grid h-6 w-6 shrink-0 place-items-center rounded-lg bg-[#6366F1]/20">
        <KeyRound size={13} className="text-[#818CF8]" />
      </span>
      <span className="text-[0.76rem] font-medium leading-tight text-white">
        End-to-end encrypted. Sealed with recipient or group keys.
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
      subtitle={subtitleNode}
      trailing={
        <>
          <ShareStatusButton
            isPublic={idea.isPublic}
            accentColor="#EC4899"
            busy={shareBusy}
            copied={shareCopied}
            onClick={onShare}
            label={idea.isPublic ? 'Stop sharing idea' : 'Share idea'}
          />
          {idea.isPinned && <Pin size={13} className="shrink-0 text-[#F59E0B]" />}
        </>
      }
      footer={
        <div className="flex items-center justify-between gap-2">
          <ObjectCardMeta tags={idea.tags} />
          <div className="flex shrink-0 items-center gap-1.5 pt-2">
            {idea.localOnly && (
              <span className="rounded-md border border-white/10 px-1.5 py-0.5 text-[9px] font-semibold text-white/45">
                {idea.pendingAction === 'update' ? 'Waiting to sync' : 'On this device'}
              </span>
            )}
            {idea.cachedOnly && (offline || !signedIn) && (
              <span className="rounded-md border border-white/10 px-1.5 py-0.5 text-[9px] font-semibold text-white/45">
                Saved copy
              </span>
            )}
            {updated && (
              <span className="shrink-0 text-[10px] font-semibold text-white/35">{updated}</span>
            )}
          </div>
        </div>
      }
    />
  )
}
