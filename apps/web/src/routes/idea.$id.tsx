import { useEffect, useState } from 'react'
import { createFileRoute, Link, useNavigate, useRouter } from '@tanstack/react-router'
import {
  ArrowLeft,
  CloudOff,
  Globe,
  GlobeLock,
  Lock,
  Pin,
  Trash2,
} from 'lucide-react'
import { NoteComments } from '../components/comments/NoteComments'
import { SharedPageShell, SharedUnavailable } from '../components/share/SharedPageShell'
import { SharedWorkspaceBar } from '../components/share/SharedWorkspaceBar'
import { SignInButton } from '../components/auth/SignInButton'
import { formatDateLabel, formatRelativeTime } from '../lib/format'
import { listNoteComments } from '../server/comments'
import type { NoteComment } from '../server/comments'
import { getPublicIdea } from '../server/public'
import type { PublicIdea } from '../server/public'
import { getCurrentSession } from '../server/session'
import type { Idea } from '../server/ideas'
import { getIdea } from '../server/ideas'
import { readCache, readCacheSync } from '../lib/offline/store'
import { getShellState } from '../lib/local-first/shell-store'
import {
  buildPendingIdeaDelete,
  buildPendingIdeaUpdate,
  deleteLocalIdea,
  getLocalIdea,
  saveLocalIdea,
} from '../lib/offline/idea-store'
import type { LocalIdea } from '../lib/offline/idea-store'
import { cancelPending, enqueuePending } from '../lib/local-first/queue'
import { nudgeSync } from '../lib/local-first/sync'
import { MarkdownContent } from '../components/markdown/MarkdownContent'
import { MarkdownEditor } from '../components/markdown/MarkdownEditor'

export const Route = createFileRoute('/idea/$id')({
  head: () => ({ meta: [{ title: 'Idea · Kylrix' }] }),
  loader: async ({ params }) => {
    if (typeof window !== 'undefined') {
      const snapshot = getShellState()
      const cached = snapshot?.user
        ? (readCacheSync<Idea>('ideas')?.items.find((row) => row.id === params.id) ?? null)
        : null
      return {
        signedIn: Boolean(snapshot?.user),
        idea: cached,
        shared: null as PublicIdea | null,
        comments: [] as NoteComment[],
        offline: false,
        fromServer: false,
      }
    }
    let user: Awaited<ReturnType<typeof getCurrentSession>> = null
    try {
      user = await getCurrentSession()
    } catch {
      user = null
    }

    let idea: Idea | null = null
    let loadFailed = false
    if (user) {
      try {
        idea = await getIdea({ data: { id: params.id } })
      } catch {
        loadFailed = true
      }
    }

    if (idea) {
      const comments = idea.isPublic
        ? await listNoteComments({ data: { noteId: idea.id } }).catch(() => [])
        : []
      return { signedIn: true, idea, shared: null, comments, offline: false, fromServer: true }
    }

    const shared = await getPublicIdea({ data: { id: params.id } }).catch(() => null)
    const comments = shared
      ? await listNoteComments({ data: { noteId: shared.id } }).catch(() => [])
      : []
    return {
      signedIn: Boolean(user),
      idea: null,
      shared,
      comments,
      offline: loadFailed && !shared,
      fromServer: true,
    }
  },
  component: IdeaPage,
})

type IdeaRouteData = {
  signedIn: boolean
  idea: Idea | null
  shared: PublicIdea | null
  comments: NoteComment[]
  offline: boolean
  fromServer: boolean
}

function IdeaPage() {
  const { id } = Route.useParams()
  return <IdeaPageContent key={id} />
}

function IdeaPageContent() {
  const loaderData = Route.useLoaderData<IdeaRouteData>()
  const { id } = Route.useParams()
  const router = useRouter()
  const navigate = useNavigate()
  const [data, setData] = useState<IdeaRouteData>(loaderData)
  const { signedIn, idea, shared, comments, offline } = data
  const [hydrated, setHydrated] = useState(loaderData.fromServer || Boolean(loaderData.idea))

  const [title, setTitle] = useState(idea?.title ?? '')
  const [content, setContent] = useState(idea?.content ?? '')
  const [busy, setBusy] = useState(false)
  const [savedAt, setSavedAt] = useState<string | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [tagDraft, setTagDraft] = useState('')
  const [cachedIdea, setCachedIdea] = useState<Idea | null>(null)
  const [pendingIdea, setPendingIdea] = useState<LocalIdea | null>(null)
  const [offlineTitle, setOfflineTitle] = useState('')
  const [offlineContent, setOfflineContent] = useState('')
  const localMode = !idea && (offline || !signedIn)

  useEffect(() => {
    if (loaderData.fromServer) {
      setData(loaderData)
      setHydrated(true)
      return
    }
    setData(loaderData)
    setHydrated(Boolean(loaderData.idea))
    if (typeof window === 'undefined') return
    let cancelled = false
    const isCancelled = () => cancelled
    const load = async () => {
      const snapshot = getShellState()
      const user = snapshot ? snapshot.user : await getCurrentSession().catch(() => null)
      let failed = false
      if (user) {
        let remote: Idea | null = null
        try {
          remote = await getIdea({ data: { id } })
        } catch {
          failed = true
        }
        if (isCancelled()) return
        if (remote) {
          setData({
            signedIn: true,
            idea: remote,
            shared: null,
            comments: [],
            offline: false,
            fromServer: false,
          })
          setHydrated(true)
          if (remote.isPublic) {
            const nextComments = await listNoteComments({ data: { noteId: remote.id } }).catch(
              () => [],
            )
            if (!isCancelled()) setData((previous) => ({ ...previous, comments: nextComments }))
          }
          return
        }
      }
      const sharedIdea = await getPublicIdea({ data: { id } }).catch(() => null)
      if (isCancelled()) return
      if (sharedIdea) {
        setData({
          signedIn: Boolean(user),
          idea: null,
          shared: sharedIdea,
          comments: [],
          offline: false,
          fromServer: false,
        })
        setHydrated(true)
        const nextComments = await listNoteComments({ data: { noteId: sharedIdea.id } }).catch(
          () => [],
        )
        if (!isCancelled()) setData((previous) => ({ ...previous, comments: nextComments }))
        return
      }
      setData({
        signedIn: Boolean(user),
        idea: loaderData.idea,
        shared: null,
        comments: [],
        offline: failed && !loaderData.idea,
        fromServer: false,
      })
      setHydrated(true)
    }
    void load()
    return () => {
      cancelled = true
    }
  }, [id, loaderData])

  useEffect(() => {
    if (pendingIdea) return
    setTitle(idea?.title ?? '')
    setContent(idea?.content ?? '')
  }, [idea?.id, idea?.title, idea?.content])

  useEffect(() => {
    if (!localMode || shared) return
    const state = { cancelled: false }
    void (async () => {
      const local = await getLocalIdea(id)
      if (state.cancelled) return
      if (local) {
        setCachedIdea(local)
        return
      }
      const rows = await readCache<Idea>('ideas')
      setCachedIdea(rows.find((row) => row.id === id) ?? null)
    })()
    return () => {
      state.cancelled = true
    }
  }, [localMode, id, shared])

  useEffect(() => {
    if (!localMode || !cachedIdea) return
    setOfflineTitle(cachedIdea.title)
    setOfflineContent(cachedIdea.content)
  }, [localMode, cachedIdea])

  useEffect(() => {
    if (shared) return
    const state = { cancelled: false }
    void getLocalIdea(id).then((local) => {
      if (state.cancelled || !local) return
      setPendingIdea(local)
      setTitle(local.title)
      setContent(local.content)
    })
    return () => {
      state.cancelled = true
    }
  }, [id, shared])

  useEffect(() => {
    const onSynced = (event: Event) => {
      const detail = (event as CustomEvent<{ kind?: string; id?: string }>).detail
      if (detail.kind !== 'idea' || detail.id !== id) return
      setPendingIdea(null)
      void router.invalidate()
    }
    window.addEventListener('kylrix-local-synced', onSynced)
    return () => window.removeEventListener('kylrix-local-synced', onSynced)
  }, [id, router])

  if (!hydrated && !idea && !shared) {
    return (
      <SharedPageShell signedIn={signedIn}>
        <div className="min-h-[70vh]" />
      </SharedPageShell>
    )
  }

  if (shared) {
    return (
      <SharedPageShell signedIn={signedIn}>
        <div className="mx-auto w-full max-w-[1000px] px-4 pb-12 pt-4 sm:px-6">
          <SharedWorkspaceBar
            objectType="idea"
            signedIn={signedIn}
            itemData={{
              id: shared.id,
              title: shared.title,
              content: shared.content,
              fields: shared.tags.map((tag) => ({ label: 'Tag', value: tag })),
            }}
          />
          <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_280px]">
            <div className="min-w-0">
              <article className="rounded-[22px] border border-white/[0.08] bg-black p-5 sm:p-7">
                <p className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-[#6366F1]">
                  Shared idea
                </p>
                <h1 className="mt-2 break-words text-3xl font-extrabold tracking-tight text-white [font-family:var(--font-display)] sm:text-4xl">
                  {shared.title}
                </h1>
                <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-white">
                  <span>Updated {formatDateLabel(shared.updatedAt)}</span>
                  <span>·</span>
                  <span>Read-only shared link</span>
                </div>
                {shared.content ? (
                  <MarkdownContent
                    content={shared.content}
                    className="mt-6 break-words text-[15px] leading-8 text-white"
                  />
                ) : (
                  <p className="mt-6 text-[15px] leading-8 text-white">
                    This idea has no content yet.
                  </p>
                )}
                {shared.tags.length > 0 && (
                  <div className="mt-6 flex flex-wrap gap-1.5 border-t border-white/[0.08] pt-4">
                    {shared.tags.map((tag) => (
                      <span
                        key={tag}
                        className="rounded-full border border-[#6366F1]/20 bg-[#6366F1]/10 px-2.5 py-0.5 text-[11px] font-semibold text-[#6366F1]"
                      >
                        {tag}
                      </span>
                    ))}
                  </div>
                )}
              </article>
              <NoteComments noteId={shared.id} signedIn={signedIn} comments={comments} />
            </div>
            <aside className="flex min-w-0 flex-col gap-4">
              <div className="rounded-2xl border border-white/[0.06] bg-[#161412] p-4">
                <p className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-white">
                  Visibility
                </p>
                <p className="mt-2 flex items-center gap-1.5 text-sm font-semibold text-white">
                  <Globe size={14} className="text-[#6366F1]" />
                  Public link
                </p>
                <p className="mt-1 text-xs leading-5 text-white">
                  Anyone with this link can read it. Editing is limited to the owner.
                </p>
              </div>
              <div className="rounded-2xl border border-white/[0.06] bg-[#161412] p-4">
                <p className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-white">
                  Details
                </p>
                <dl className="mt-2 space-y-1.5 text-xs text-white">
                  <div className="flex justify-between gap-2">
                    <dt>Updated</dt>
                    <dd>{formatDateLabel(shared.updatedAt)}</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt>Tags</dt>
                    <dd>{shared.tags.length}</dd>
                  </div>
                </dl>
              </div>
            </aside>
          </div>
        </div>
      </SharedPageShell>
    )
  }

  if (localMode) {
    if (!cachedIdea) {
      return (
        <SharedPageShell signedIn={signedIn}>
          <SharedUnavailable
            icon={<Lock size={22} />}
            title={offline ? 'This idea is not saved offline' : 'This idea is not available'}
            description={
              offline
                ? 'You are offline and this idea is not saved on this device.'
                : 'Sign in to open this idea, or ask the owner for a public link.'
            }
          />
          {!offline && (
            <div className="flex justify-center pb-12">
              <SignInButton className="inline-flex rounded-xl bg-[#6366F1] px-4 py-2 text-sm font-semibold text-white" />
            </div>
          )}
        </SharedPageShell>
      )
    }

    const hidden = cachedIdea.isEncrypted || cachedIdea.isLocked
    const saveOffline = async () => {
      if (busy) return
      if (offlineTitle === cachedIdea.title && offlineContent === cachedIdea.content) return
      setBusy(true)
      try {
        const local = buildPendingIdeaUpdate(cachedIdea, {
          title: offlineTitle,
          content: offlineContent,
        })
        await saveLocalIdea(local)
        await enqueuePending('idea', local.id, 'upsert')
        nudgeSync()
        setCachedIdea(local)
        setPendingIdea(local)
        setSavedAt(new Date().toISOString())
      } finally {
        setBusy(false)
      }
    }

    return (
      <SharedPageShell signedIn={signedIn}>
        <div className="mx-auto w-full max-w-[1000px] px-4 pb-12 pt-4 sm:px-6">
          <Link
            to="/ideas"
            className="mb-3 inline-flex items-center gap-1.5 text-sm font-semibold text-white hover:text-[#6366F1]"
          >
            <ArrowLeft size={15} />
            Ideas
          </Link>
          <div className="rounded-[22px] border border-white/[0.08] bg-black p-5 sm:p-7">
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <span className="rounded-full border border-white/20 px-2 py-0.5 text-[10px] font-semibold text-white">
                Saved copy
              </span>
              {offline && <CloudOff size={13} className="text-white" />}
              {cachedIdea.isPinned && <Pin size={13} className="text-[#F59E0B]" />}
              <span className="ml-auto text-[11px] text-white">
                {formatRelativeTime(cachedIdea.updatedAt)}
              </span>
            </div>
            {hidden ? (
              <>
                <h1 className="text-3xl font-extrabold text-white [font-family:var(--font-display)]">
                  Encrypted idea
                </h1>
                <p className="mt-3 text-sm leading-7 text-white">
                  Unlock in a Kylrix app to read this idea.
                </p>
              </>
            ) : (
              <>
                <input
                  value={offlineTitle}
                  onChange={(event) => setOfflineTitle(event.target.value)}
                  placeholder="Untitled idea"
                  maxLength={206}
                  className="w-full bg-transparent text-3xl font-extrabold tracking-tight text-white outline-none placeholder:text-white/35 [font-family:var(--font-display)]"
                />
                <MarkdownEditor
                  value={offlineContent}
                  onChange={setOfflineContent}
                  placeholder="Write here…"
                  minHeight={320}
                  className="mt-5 text-[15px] leading-8 text-white"
                />
                <div className="mt-4 flex items-center justify-end gap-2 border-t border-white/[0.08] pt-4">
                  {savedAt && <span className="text-xs text-emerald-400">Saved on this device</span>}
                  <button
                    type="button"
                    onClick={() => void saveOffline()}
                    disabled={
                      busy ||
                      (offlineTitle === cachedIdea.title && offlineContent === cachedIdea.content)
                    }
                    className="rounded-xl bg-[#6366F1] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
                  >
                    {busy ? 'Saving…' : 'Save'}
                  </button>
                </div>
              </>
            )}
            {cachedIdea.tags.length > 0 && (
              <div className="mt-4 flex flex-wrap gap-1.5">
                {cachedIdea.tags.map((tag) => (
                  <span
                    key={tag}
                    className="rounded-full border border-[#6366F1]/20 bg-[#6366F1]/10 px-2.5 py-0.5 text-[11px] font-semibold text-[#6366F1]"
                  >
                    {tag}
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>
      </SharedPageShell>
    )
  }

  const current = pendingIdea ?? idea
  if (!current) {
    return (
      <SharedPageShell signedIn={signedIn}>
        <SharedUnavailable
          icon={<Globe size={22} />}
          title="This idea is not public"
          description="The link may be expired, or the owner turned sharing off."
        />
      </SharedPageShell>
    )
  }
  const locked = current.isEncrypted || current.isLocked
  const dirty = !locked && (title !== current.title || content !== current.content)

  const save = async () => {
    if (busy || !dirty) return
    setBusy(true)
    setError(null)
    try {
      const local = buildPendingIdeaUpdate(current, { title, content })
      await saveLocalIdea(local)
      await enqueuePending('idea', id, 'upsert')
      nudgeSync()
      setPendingIdea(local)
      setSavedAt(new Date().toISOString())
    } finally {
      setBusy(false)
    }
  }

  const togglePin = async () => {
    if (busy) return
    setBusy(true)
    try {
      const local = buildPendingIdeaUpdate(current, { isPinned: !current.isPinned })
      await saveLocalIdea(local)
      await enqueuePending('idea', id, 'upsert')
      nudgeSync()
      setPendingIdea(local)
    } finally {
      setBusy(false)
    }
  }

  const setTags = async (next: string[]) => {
    if (busy) return
    setBusy(true)
    try {
      const local = buildPendingIdeaUpdate(current, { tags: next })
      await saveLocalIdea(local)
      await enqueuePending('idea', id, 'upsert')
      nudgeSync()
      setPendingIdea(local)
    } finally {
      setBusy(false)
    }
  }

  const addTag = () => {
    const tag = tagDraft.trim().toLowerCase()
    if (!tag) return
    if (current.tags.includes(tag)) {
      setTagDraft('')
      return
    }
    setTagDraft('')
    void setTags([...current.tags, tag])
  }

  const toggleShare = async () => {
    if (busy || locked) return
    setBusy(true)
    try {
      const local = buildPendingIdeaUpdate(current, { isPublic: !current.isPublic })
      await saveLocalIdea(local)
      await enqueuePending('idea', id, 'upsert')
      nudgeSync()
      setPendingIdea(local)
    } finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      if (pendingIdea?.pendingAction === 'create') {
        await deleteLocalIdea(id)
        await cancelPending('idea', id)
      } else {
        const pending = buildPendingIdeaDelete(current)
        await saveLocalIdea(pending)
        await enqueuePending('idea', id, 'delete')
        nudgeSync()
      }
      await navigate({ to: '/ideas' })
    } finally {
      setBusy(false)
    }
  }

  return (
    <SharedPageShell signedIn={signedIn}>
      <div className="mx-auto w-full max-w-[1000px] px-4 pb-12 pt-4 sm:px-6">
        <div className="mb-3 flex items-center justify-between gap-3">
          <Link
            to="/ideas"
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-white transition-colors hover:text-[#6366F1]"
          >
            <ArrowLeft size={15} />
            Ideas
          </Link>
          <span className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-white">
            Idea workspace
          </span>
        </div>

        <SharedWorkspaceBar
          objectType="idea"
          signedIn={signedIn}
          itemData={{
            id: current.id,
            title: current.title,
            content: current.content,
            status: current.isPublic ? 'Public' : 'Private',
            fields: current.tags.map((tag) => ({ label: 'Tag', value: tag })),
          }}
        />

        {pendingIdea && (
          <div className="mb-4 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-2xl border border-white/[0.12] bg-[#161412] px-4 py-3 text-xs text-white">
            <CloudOff size={13} className="shrink-0" />
            <span>Saved on this device. It syncs automatically when you reconnect.</span>
          </div>
        )}

        {current.isPublic && !locked && (
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#6366F1]/30 bg-[#6366F1]/10 px-4 py-3">
            <p className="flex items-center gap-1.5 text-xs font-medium text-white">
              <Globe size={13} className="text-[#6366F1]" />
              Anyone with this link can read the idea.
            </p>
            <Link
              to="/idea/$id"
              params={{ id: current.id }}
              target="_blank"
              className="text-xs font-semibold text-[#6366F1] hover:underline"
            >
              Open public link
            </Link>
          </div>
        )}

        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_280px]">
          <div className="min-w-0">
            {locked ? (
              <div className="rounded-[22px] border border-white/[0.08] bg-black p-8 text-center">
                <Lock size={22} className="mx-auto text-white" />
                <h1 className="mt-3 text-lg font-semibold text-white">Encrypted idea</h1>
                <p className="mx-auto mt-1 max-w-sm text-sm leading-6 text-white">
                  This idea is encrypted on the client. Open it in a Kylrix app with your vault
                  unlocked to read or edit it.
                </p>
              </div>
            ) : (
              <div className="rounded-[22px] border border-white/[0.08] bg-black p-5 sm:p-7">
                <input
                  value={title}
                  onChange={(event) => setTitle(event.target.value)}
                  placeholder="Untitled idea"
                  maxLength={206}
                  className="w-full bg-transparent text-3xl font-extrabold tracking-tight text-white outline-none placeholder:text-white/30 [font-family:var(--font-display)]"
                />
                <MarkdownEditor
                  value={content}
                  onChange={setContent}
                  placeholder="Write here…"
                  minHeight={320}
                  className="mt-5 text-[15px] leading-8 text-white"
                />
                {error && (
                  <p className="mt-3 rounded-xl border border-red-500/40 bg-red-500/10 px-3 py-2 text-sm text-red-400">
                    {error}
                  </p>
                )}
                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.08] pt-4">
                  <span className="text-[11px] font-medium text-white">
                    Updated {formatRelativeTime(current.updatedAt)}
                    {current.createdAt && ` · Created ${formatDateLabel(current.createdAt)}`}
                  </span>
                  <div className="flex items-center gap-2">
                    {savedAt && !dirty && (
                      <span className="text-xs text-emerald-400">
                        {pendingIdea ? 'Saved on this device' : 'Saved'}
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => void save()}
                      disabled={busy || !dirty}
                      className="rounded-xl bg-[#6366F1] px-4 py-2 text-sm font-semibold text-white transition-opacity hover:bg-[#5254E8] disabled:opacity-50"
                    >
                      {busy ? 'Saving…' : 'Save'}
                    </button>
                  </div>
                </div>
              </div>
            )}

            {current.isPublic && <NoteComments noteId={current.id} signedIn comments={comments} />}
          </div>

          <aside className="flex min-w-0 flex-col gap-4">
            <div className="rounded-2xl border border-white/[0.06] bg-[#161412] p-4">
              <p className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-white">
                Details
              </p>
              <div className="mt-3 flex flex-col gap-2">
                <button
                  type="button"
                  onClick={() => void toggleShare()}
                  disabled={busy || locked}
                  className={`flex w-full items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-xs font-semibold transition-colors disabled:opacity-50 ${
                    current.isPublic
                      ? 'border-[#6366F1]/40 bg-[#6366F1]/10 text-[#6366F1]'
                      : 'border-white/[0.12] bg-black text-white hover:border-white/30'
                  }`}
                >
                  <span className="flex items-center gap-2">
                    {current.isPublic ? <GlobeLock size={14} /> : <Globe size={14} />}
                    {current.isPublic ? 'Shared publicly' : 'Share publicly'}
                  </span>
                  <span className="font-mono text-[9px] uppercase tracking-wider">
                    {current.isPublic ? 'On' : 'Off'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => void togglePin()}
                  disabled={busy}
                  className={`flex w-full items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-xs font-semibold transition-colors disabled:opacity-50 ${
                    current.isPinned
                      ? 'border-[#F59E0B]/40 bg-[#F59E0B]/10 text-[#F59E0B]'
                      : 'border-white/[0.12] bg-black text-white hover:border-white/30'
                  }`}
                >
                  <span className="flex items-center gap-2">
                    <Pin size={14} />
                    {current.isPinned ? 'Pinned to top' : 'Pin idea'}
                  </span>
                  <span className="font-mono text-[9px] uppercase tracking-wider">
                    {current.isPinned ? 'On' : 'Off'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (!confirmDelete) {
                      setConfirmDelete(true)
                      return
                    }
                    setConfirmDelete(false)
                    void remove()
                  }}
                  disabled={busy}
                  className={`flex w-full items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-xs font-semibold transition-colors disabled:opacity-50 ${
                    confirmDelete
                      ? 'border-red-500/40 bg-red-500/10 text-red-400'
                      : 'border-white/[0.12] bg-black text-white hover:border-red-500/40 hover:text-red-400'
                  }`}
                >
                  <span className="flex items-center gap-2">
                    <Trash2 size={14} />
                    {confirmDelete ? 'Confirm move to trash' : 'Move to trash'}
                  </span>
                </button>
              </div>
              <dl className="mt-4 space-y-1.5 border-t border-white/[0.08] pt-3 text-xs text-white">
                <div className="flex justify-between gap-2">
                  <dt>Updated</dt>
                  <dd>{formatDateLabel(current.updatedAt)}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt>Created</dt>
                  <dd>{formatDateLabel(current.createdAt)}</dd>
                </div>
              </dl>
            </div>

            <div className="rounded-2xl border border-white/[0.06] bg-[#161412] p-4">
              <p className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-white">
                Tags
              </p>
              <div className="mt-3 flex flex-wrap items-center gap-1.5">
                {current.tags.map((tag) => (
                  <span
                    key={tag}
                    className="inline-flex items-center gap-1 rounded-full border border-[#6366F1]/20 bg-[#6366F1]/10 px-2.5 py-0.5 text-[11px] font-semibold text-[#6366F1]"
                  >
                    {tag}
                    <button
                      type="button"
                      onClick={() => void setTags(current.tags.filter((item) => item !== tag))}
                      aria-label={`Remove tag ${tag}`}
                      className="transition-colors hover:text-red-400"
                    >
                      ×
                    </button>
                  </span>
                ))}
                <input
                  value={tagDraft}
                  onChange={(event) => setTagDraft(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' || event.key === ',') {
                      event.preventDefault()
                      addTag()
                    }
                  }}
                  onBlur={addTag}
                  placeholder="Add tag"
                  maxLength={40}
                  className="w-24 rounded-full border border-dashed border-white/20 bg-black px-2.5 py-0.5 text-[11px] text-white outline-none placeholder:text-white/40 focus:border-[#6366F1]"
                />
              </div>
            </div>
          </aside>
        </div>
      </div>
    </SharedPageShell>
  )
}
