import { useEffect, useMemo, useState } from 'react'
import { createFileRoute, useRouter } from '@tanstack/react-router'
import { ChevronRight, FileSpreadsheet, Plus, WifiOff } from 'lucide-react'
import { EmptyState } from '../components/shell/PageHeader'
import { EntitySwitchHeader } from '../components/shell/EntitySwitchHeader'
import { FormComposer } from '../components/forms/FormComposer'
import { useObjectSidebar } from '../components/sidebar/ObjectSidebarProvider'
import { useContextMenu } from '../components/context-menu/ContextMenuProvider'
import { buildObjectMenuItems } from '../components/context-menu/ObjectMenu'
import { ContextMenuTarget } from '../components/context-menu/ContextMenuTarget'
import { ShareStatusButton } from '../components/share/ShareStatusButton'
import { SyncStatusDot } from '../components/common/SyncStatusDot'
import { useLoginDrawer } from '../components/auth/LoginDrawerProvider'
import { useWorkspace } from '../components/workspace/WorkspaceProvider'
import { formatDateLabel, isCiphertext } from '../lib/format'
import {
  buildPendingFormDelete,
  deleteLocalForm,
  saveLocalForm,
} from '../lib/offline/form-store'
import type { LocalForm } from '../lib/offline/form-store'
import type { Form } from '../server/forms'
import { listForms } from '../server/forms'
import { cancelPending, enqueuePending } from '../lib/local-first/queue'
import { useCachedRows, useLocalRows } from '../lib/local-first/hooks'
import { useLocalFirstCollection } from '../lib/local-first/collection'
import { useShellSession } from '../components/shell/ShellSessionProvider'
import { getShellState } from '../lib/local-first/shell-store'
import { mergeLocalRows } from '../lib/local-first/merge'
import { nudgeSync } from '../lib/local-first/sync'
import { getCurrentSession } from '../server/session'

export const Route = createFileRoute('/_app/forms/')({
  head: () => ({ meta: [{ title: 'Forms · Kylrix' }] }),
  validateSearch: (search: Record<string, unknown>): { new?: boolean } => ({
    new:
      search.new === true || search.new === '1' || search.new === 'true' ? true : undefined,
  }),
  loader: async () => {
    if (typeof window !== 'undefined') {
      const snapshot = getShellState()
      return {
        signedIn: Boolean(snapshot?.user),
        forms: [] as Form[],
        offline: false,
        fromServer: false,
      }
    }
    try {
      const [user, forms] = await Promise.all([getCurrentSession(), listForms()])
      return { signedIn: Boolean(user), forms, offline: false, fromServer: true }
    } catch {
      return { signedIn: false, forms: [] as Form[], offline: true, fromServer: false }
    }
  },
  component: FormsPage,
})

type FormView = Form & {
  localOnly?: boolean
  cachedOnly?: boolean
  pendingAction?: 'create' | 'update'
}

function FormsPage() {
  const loaderData = Route.useLoaderData()
  const shell = useShellSession()
  const signedIn = Boolean(shell.user)
  const search = Route.useSearch()
  const { active } = useWorkspace()
  const { rows: forms, offline: refreshOffline } = useLocalFirstCollection<Form>({
    cacheName: 'forms',
    initialRows: loaderData.forms,
    initialFromServer: loaderData.fromServer,
    initialOffline: loaderData.offline,
    enabled: signedIn,
    fetchRemote: () => listForms(),
    revalidateKey: active?.id ?? 'personal',
  })
  const offline = refreshOffline
  const { open: openLogin } = useLoginDrawer()
  const router = useRouter()
  const { openDetail } = useObjectSidebar()
  const { openMenu } = useContextMenu()
  const cachedForms = useCachedRows<Form>('forms')
  const [composerOpen, setComposerOpen] = useState(search.new === true)
  const [shareBusyId, setShareBusyId] = useState<string | null>(null)
  const [shareCopiedId, setShareCopiedId] = useState<string | null>(null)
  const { rows: localForms } = useLocalRows<LocalForm>('form')

  useEffect(() => {
    if (search.new === true) setComposerOpen(true)
  }, [search.new])

  const closeComposer = () => {
    setComposerOpen(false)
    if (search.new) void router.navigate({ to: '/forms', search: {}, replace: true })
  }

  const allForms = useMemo<FormView[]>(
    () => mergeLocalRows<Form>(forms, cachedForms, localForms),
    [forms, cachedForms, localForms],
  )

  const scoped = useMemo(
    () =>
      offline || !signedIn
        ? allForms
        : allForms.filter((form) => (active ? form.workspaceId === active.id : !form.workspaceId)),
    [allForms, active, offline, signedIn],
  )


  const formShareUrl = (id: string) => `${window.location.origin}/form/${id}`

  const buildFormShareUpdate = (form: FormView, isPublished: boolean): LocalForm => {
    const existing = form as Partial<LocalForm>
    return {
      ...form,
      fields: existing.fields ?? [],
      detailFields: existing.detailFields,
      isPublished,
      status: isPublished ? 'published' : 'draft',
      updatedAt: new Date().toISOString(),
      localOnly: true,
      pendingAction: existing.pendingAction === 'create' ? 'create' : 'update',
    }
  }

  const copyFormLink = async (form: FormView) => {
    try {
      await navigator.clipboard.writeText(formShareUrl(form.id))
      setShareCopiedId(form.id)
      window.setTimeout(() => {
        setShareCopiedId((current) => (current === form.id ? null : current))
      }, 1600)
    } catch {
      /* clipboard unavailable */
    }
  }

  const toggleShare = async (form: FormView) => {
    if (!signedIn) {
      openLogin()
      return
    }
    if (shareBusyId) return
    setShareBusyId(form.id)
    try {
      const next = !form.isPublished
      const updated = buildFormShareUpdate(form, next)
      await saveLocalForm(updated)
      await enqueuePending('form', form.id, 'upsert')
      nudgeSync()
      if (next) await copyFormLink(form)
    } finally {
      setShareBusyId(null)
    }
  }

  const showFormMenu = (form: FormView) => {
    openMenu({
      title: `Form: ${form.title || 'Untitled'}`,
      items: buildObjectMenuItems({
        kind: 'form',
        title: form.title || 'Untitled',
        isPublic: form.isPublished,
        onOpen: () => openDetail('form', form.id),
        onCopyText: () =>
          navigator.clipboard.writeText(
            form.description ? `${form.title}\n\n${form.description}` : form.title,
          ),
        onToggleShare: () => toggleShare(form),
        onCopyLink: () => copyFormLink(form),
        onDelete: () => remove(form),
      }),
    })
  }

  const remove = async (form: FormView) => {
    if (!form.cachedOnly && form.localOnly && form.pendingAction === 'create') {
      await deleteLocalForm(form.id)
      await cancelPending('form', form.id)
      return
    }
    const pending = buildPendingFormDelete(form)
    await saveLocalForm(pending)
    await enqueuePending('form', form.id, 'delete')
    nudgeSync()
  }

  return (
    <>
      <EntitySwitchHeader
        group="ideas"
        active="forms"
        title="Forms"
        action={
          <button
            type="button"
            onClick={() => setComposerOpen(true)}
            className="hidden items-center gap-2 rounded-xl border border-[#6366F1] bg-[#6366F1] px-4 py-2.5 text-xs font-extrabold text-white shadow-[0_4px_12px_rgba(99,102,241,0.25)] transition-all hover:bg-[#5254E8] md:inline-flex"
          >
            <Plus size={15} strokeWidth={2.5} />
            Create Form
          </button>
        }
      />

      {offline ? (
        <div className="mb-5 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-4 py-3 text-sm text-[var(--ob-text-muted)]">
          <WifiOff size={15} className="shrink-0 text-[var(--ob-text-subtle)]" />
          <span>You are offline. Showing forms saved on this device.</span>
        </div>
      ) : (
        !signedIn && (
          <div className="mb-5 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-4 py-3 text-sm text-[var(--ob-text-muted)]">
            <WifiOff size={15} className="shrink-0 text-[var(--ob-text-subtle)]" />
            <span>Forms save on this device first. Nothing is lost when the network drops.</span>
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

      {scoped.length === 0 ? (
        <EmptyState
          icon={<FileSpreadsheet size={22} />}
          title="No forms yet"
          description="Build your first form. It is kept on this device and syncs when you sign in."
          action={
            <button
              type="button"
              onClick={() => setComposerOpen(true)}
              className="rounded-xl bg-[var(--ob-primary)] px-4 py-2 text-sm font-semibold text-[var(--ob-on-primary)]"
            >
              Create your first form
            </button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
          {scoped.map((form) => {
            const encrypted = isCiphertext(form.title)
            const updatedDate = formatDateLabel(form.updatedAt || form.createdAt)
            const statusLabel = form.isClosed
              ? 'closed'
              : form.status || (form.isPublished ? 'published' : 'draft')
            return (
              <ContextMenuTarget
                key={form.id}
                onMenu={() => showFormMenu(form)}
                onClick={() => openDetail('form', form.id)}
                onKeyDown={(event) => {
                  if (event.target !== event.currentTarget) return
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault()
                    openDetail('form', form.id)
                  }
                }}
                role="button"
                tabIndex={0}
                className="ob-depth-card group relative flex h-full cursor-pointer select-none flex-col justify-between rounded-2xl border-2 border-white/20 bg-[#000000] p-5 transition-all hover:-translate-y-0.5 hover:border-white/40 hover:bg-[#080808]"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border-2 border-white/20 bg-[#161412] text-[#6366F1] transition-colors group-hover:border-[#6366F1]/60">
                        <FileSpreadsheet size={15} />
                      </div>
                      <h3 className="truncate text-base font-extrabold tracking-tight text-white transition-colors group-hover:text-[#6366F1] [font-family:var(--font-display)]">
                        {encrypted ? 'Encrypted form' : form.title || 'Untitled Form'}
                      </h3>
                      <SyncStatusDot kind="form" id={form.id} />
                    </div>

                    <div
                      className="flex shrink-0 items-center gap-1.5"
                      onClick={(event) => event.stopPropagation()}
                    >
                      <ShareStatusButton
                        isPublic={form.isPublished}
                        accentColor="#6366F1"
                        busy={shareBusyId === form.id}
                        copied={shareCopiedId === form.id}
                        onClick={() => toggleShare(form)}
                        label={form.isPublished ? 'Unpublish form' : 'Publish form'}
                      />
                      <span
                        className={`rounded-full border px-2 py-0.5 font-mono text-[9px] font-extrabold uppercase tracking-wider ${
                          form.isPublished && !form.isClosed
                            ? 'border-emerald-500/20 bg-emerald-500/10 text-emerald-400'
                            : 'border-amber-500/20 bg-amber-500/10 text-amber-400'
                        }`}
                      >
                        {statusLabel}
                      </span>
                    </div>
                  </div>

                  <p className="line-clamp-2 min-h-[2.5rem] text-xs leading-relaxed text-white opacity-70">
                    {encrypted
                      ? 'Encrypted form.'
                      : form.description || 'No description provided.'}
                  </p>
                </div>

                <div className="mt-4 flex items-center justify-between border-t-2 border-white/20 pt-4">
                  <div className="flex items-center gap-2 font-mono text-[11px] text-white opacity-70">
                    <span>{updatedDate}</span>
                    <span>•</span>
                    <span>
                      {form.fieldCount} {form.fieldCount === 1 ? 'field' : 'fields'}
                    </span>
                    {form.localOnly && (
                      <>
                        <span>•</span>
                        <span className="text-white/60">
                          {form.pendingAction === 'update' ? 'Waiting to sync' : 'On this device'}
                        </span>
                      </>
                    )}
                    {form.cachedOnly && (offline || !signedIn) && (
                      <>
                        <span>•</span>
                        <span className="text-white/60">Saved copy</span>
                      </>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={(event) => {
                        event.stopPropagation()
                        openDetail('form', form.id)
                      }}
                      className="cursor-pointer rounded-lg border-2 border-white/20 bg-[#161412] px-2.5 py-1 text-[11px] font-bold text-white transition-colors hover:border-white/40 hover:bg-[#6366F1]/15"
                    >
                      Edit
                    </button>
                    <div className="text-white opacity-50 transition-opacity group-hover:opacity-100">
                      <ChevronRight size={14} />
                    </div>
                  </div>
                </div>
              </ContextMenuTarget>
            )
          })}
        </div>
      )}

      <FormComposer
        open={composerOpen}
        onClose={closeComposer}
        workspaceId={active?.id ?? null}
        signedIn={signedIn}
      />
    </>
  )
}
