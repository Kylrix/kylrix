import { staticPageHead } from '../lib/site-meta'
import { useEffect, useMemo, useState } from 'react'
import { createFileRoute, useRouter } from '@tanstack/react-router'
import { ChevronRight, FileSpreadsheet, Plus } from 'lucide-react'
import { EmptyState } from '../components/shell/PageHeader'
import { EntitySwitchHeader } from '../components/shell/EntitySwitchHeader'
import { FormComposer } from '../components/forms/FormComposer'
import { useObjectSidebar } from '../components/sidebar/object-sidebar-context'
import { useContextMenu } from '../components/context-menu/ContextMenuProvider'
import { buildObjectMenuItems } from '../components/context-menu/ObjectMenu'
import { useWorkspaceMove } from '../components/context-menu/WorkspaceMoveMenu'
import { ContextMenuTarget } from '../components/context-menu/ContextMenuTarget'
import { ShareStatusButton } from '../components/share/ShareStatusButton'
import { useShareSidebar } from '../components/share/ShareSidebarProvider'
import { SyncStatusDot } from '../components/common/SyncStatusDot'
import { useLoginDrawer } from '../components/auth/LoginDrawerProvider'
import {
  useWorkspace,
  getStoredActiveWorkspaceId,
  itemMatchesWorkspaceScope,
  workspaceScopeId,
} from '../components/workspace/WorkspaceProvider'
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
  head: () => staticPageHead('forms'),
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
  const storedWorkspaceId = getStoredActiveWorkspaceId()
  const activeWorkspaceId = active ? workspaceScopeId(active) : storedWorkspaceId
  const { rows: forms } = useLocalFirstCollection<Form>({
    cacheName: 'forms',
    initialRows: loaderData.forms,
    initialFromServer: loaderData.fromServer,
    initialOffline: loaderData.offline,
    enabled: signedIn,
    fetchRemote: () => listForms(),
    revalidateKey: activeWorkspaceId ?? 'personal',
    hasScopedRows: (rows) =>
      rows.some((form) =>
        itemMatchesWorkspaceScope(active, storedWorkspaceId, form.workspaceId, form.userId),
      ),
  })
  const { open: openLogin } = useLoginDrawer()
  const { openShare } = useShareSidebar()
  const router = useRouter()
  const { openDetail, openCollaboratorKeys, confirmDelete } = useObjectSidebar()
  const { openMenu } = useContextMenu()
  const getMoveItems = useWorkspaceMove()
  const cachedForms = useCachedRows<Form>('forms')
  const [composerOpen, setComposerOpen] = useState(search.new === true)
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
      allForms
        .filter((form) =>
          itemMatchesWorkspaceScope(active, storedWorkspaceId, form.workspaceId, form.userId),
        )
        .sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt))),
    [allForms, active, storedWorkspaceId],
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

  const setFormPublic = async (form: FormView, next: boolean): Promise<string | null> => {
    const updated = buildFormShareUpdate(form, next)
    await saveLocalForm(updated)
    await enqueuePending('form', form.id, 'upsert')
    nudgeSync()
    return next ? formShareUrl(form.id) : null
  }

  const shareForm = (form: FormView) => {
    if (!signedIn) {
      openLogin()
      return
    }
    const title = form.title || 'Untitled'
    openShare({
      resourceType: 'form',
      resourceId: form.id,
      title,
      isPublic: form.isPublished,
      accentColor: '#6366F1',
      description: 'Publish this form at a public link. Unpublish anytime from this panel.',
      getShareUrl: async () => (form.isPublished ? formShareUrl(form.id) : setFormPublic(form, true)),
      enableShare: () => setFormPublic(form, true),
      disableShare: async () => {
        await setFormPublic(form, false)
      },
    })
  }

  const showFormMenu = (form: FormView) => {
    openMenu({
      title: `Form: ${form.title || 'Untitled'}`,
      items: buildObjectMenuItems({
        kind: 'form',
        title: form.title || 'Untitled',
        moveItems: getMoveItems({
          kind: 'form',
          id: form.id,
          title: form.title || 'Untitled',
          row: form,
          sourceWorkspaceId: form.workspaceId ?? null,
        }),
        isPublic: form.isPublished,
        onOpen: () => openDetail('form', form.id),
        onCollaboratorKeys: () =>
          openCollaboratorKeys('form', form.id, form.title || 'Untitled'),
        onCopyText: () =>
          navigator.clipboard.writeText(
            form.description ? `${form.title}\n\n${form.description}` : form.title,
          ),
        onToggleShare: () => shareForm(form),
        onDelete: () => confirmDelete({ kind: 'form', id: form.id, title: form.title || 'Untitled', onConfirm: () => remove(form) }),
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

      {scoped.length === 0 ? (
        <EmptyState
          icon={<FileSpreadsheet size={22} />}
          title="No forms yet"
          description="Build your first form to start collecting responses."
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
        <div className={`flex flex-wrap gap-5 ${scoped.length === 1 ? 'justify-center' : 'justify-start'}`}>
          {scoped.map((form) => {
            const encrypted = isCiphertext(form.title)
            const updatedDate = formatDateLabel(form.updatedAt || form.createdAt)
            const statusLabel = form.isClosed
              ? 'closed'
              : form.status || (form.isPublished ? 'published' : 'draft')
            return (
              <div
                key={form.id}
                className="w-full md:w-[calc((100%-1.25rem)/2)] lg:w-[calc((100%-2.5rem)/3)]"
              >
                <ContextMenuTarget
                  data-search-hit={`form:${form.id}`}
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
                className="ob-depth-card group relative flex h-full cursor-pointer select-none flex-col justify-between rounded-2xl border-2 border-white/20 bg-[var(--ob-surface)] p-5 transition-all hover:-translate-y-0.5 hover:border-white/40"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border-2 border-white/20 bg-[var(--ob-canvas)] text-white transition-colors group-hover:border-[#6366F1]/60">
                        <FileSpreadsheet size={15} />
                      </div>
                      <h3 className="truncate text-base font-extrabold tracking-tight text-white transition-colors group-hover:text-white [font-family:var(--font-display)]">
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
                        onClick={() => shareForm(form)}
                        label={form.isPublished ? 'Manage sharing' : 'Share form'}
                      />
                      <span
                        className={`rounded-full border px-2 py-0.5 font-mono text-[9px] font-extrabold uppercase tracking-wider ${
                          form.isPublished && !form.isClosed
                            ? 'border-emerald-500/20 bg-emerald-500/10 text-white'
                            : 'border-amber-500/20 bg-amber-500/10 text-white'
                        }`}
                      >
                        {statusLabel}
                      </span>
                    </div>
                  </div>

                  <p className="line-clamp-2 min-h-[2.5rem] text-xs leading-relaxed text-white">
                    {encrypted
                      ? 'Encrypted form.'
                      : form.description || 'No description provided.'}
                  </p>
                </div>

                <div className="mt-4 flex items-center justify-between border-t-2 border-white/20 pt-4">
                  <div className="flex items-center gap-2 font-mono text-[11px] text-white">
                    <span>{updatedDate}</span>
                    <span>•</span>
                    <span>
                      {form.fieldCount} {form.fieldCount === 1 ? 'field' : 'fields'}
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={(event) => {
                        event.stopPropagation()
                        openDetail('form', form.id)
                      }}
                      className="cursor-pointer rounded-lg border-2 border-white/20 bg-[var(--ob-canvas)] px-2.5 py-1 text-[11px] font-bold text-white transition-colors hover:border-white/40"
                    >
                      Edit
                    </button>
                    <div className="text-white transition-opacity">
                      <ChevronRight size={14} />
                    </div>
                  </div>
                </div>
                </ContextMenuTarget>
              </div>
            )
          })}
        </div>
      )}

      <FormComposer
        open={composerOpen}
        onClose={closeComposer}
        workspaceId={activeWorkspaceId}
      />
    </>
  )
}
