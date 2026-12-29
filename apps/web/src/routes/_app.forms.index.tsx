import { staticPageHead } from '../lib/site-meta'
import { useEffect, useMemo, useRef, useState } from 'react'
import { createFileRoute, useRouter } from '@tanstack/react-router'
import { FileSpreadsheet, Plus } from 'lucide-react'
import { EmptyState } from '../components/shell/PageHeader'
import { EntitySwitchHeader } from '../components/shell/EntitySwitchHeader'
import { ObjectCrudSidebar } from '../components/sidebar/ObjectCrudSidebar'
import { ObjectCard } from '../components/objects/ObjectCard'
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
import { isFormEffectivelyClosed } from '../lib/form-closure'
import {
  buildPendingFormDelete,
  deleteLocalForm,
  saveLocalForm,
} from '../lib/offline/form-store'
import { capturePendingPatch } from '../lib/offline/pending-patch'
import type { LocalForm } from '../lib/offline/form-store'
import {
  discardLocalFormDraft,
  planUntitledFormCleanup,
} from '../lib/local-first/form-drafts'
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
    alwaysRevalidate: true,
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
  const cleaningDraftsRef = useRef<Set<string>>(new Set())

  useEffect(() => {
    if (!signedIn) return
    const { discard } = planUntitledFormCleanup(localForms, activeWorkspaceId)
    for (const row of discard) {
      if (cleaningDraftsRef.current.has(row.id)) continue
      cleaningDraftsRef.current.add(row.id)
      void discardLocalFormDraft(row.id).finally(() => {
        cleaningDraftsRef.current.delete(row.id)
      })
    }
  }, [localForms, activeWorkspaceId, signedIn])

  useEffect(() => {
    if (search.new === true) setComposerOpen(true)
  }, [search.new])

  const closeComposer = () => {
    setComposerOpen(false)
    if (search.new) void router.navigate({ to: '/forms', search: {}, replace: true })
  }

  const allForms = useMemo<FormView[]>(() => {
    const merged = mergeLocalRows<Form>(forms, cachedForms, localForms)
    const responseCounts = new Map<string, number>()
    for (const row of [...forms, ...cachedForms, ...localForms, ...merged]) {
      if ((row as LocalForm).pendingDelete) continue
      const current = Number(row.responseCount) || 0
      responseCounts.set(row.id, Math.max(responseCounts.get(row.id) ?? 0, current))
    }
    return merged.map((row) => {
      const count = responseCounts.get(row.id)
      return count !== undefined && count > (Number(row.responseCount) || 0)
        ? { ...row, responseCount: count }
        : row
    })
  }, [forms, cachedForms, localForms])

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

  const buildFormShareUpdate = (form: FormView, isPublic: boolean): LocalForm => {
    const existing = form as Partial<LocalForm>
    const sharePatch = capturePendingPatch(
      form,
      { isPublic, isGuest: isPublic },
    )
    return {
      ...form,
      fields: existing.fields ?? [],
      detailFields: existing.detailFields,
      isPublic,
      isGuest: isPublic,
      status: isPublic ? 'published' : 'draft',
      updatedAt: new Date().toISOString(),
      localOnly: true,
      pendingAction: existing.pendingAction === 'create' ? 'create' : 'update',
      shareChanged: true,
      ...sharePatch,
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
      isPublic: form.isPublic,
      accentColor: '#6366F1',
      description: 'Publish this form at a public link. Unpublish anytime from this panel.',
      getShareUrl: async () => (form.isPublic ? formShareUrl(form.id) : setFormPublic(form, true)),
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
        isPublic: form.isPublic,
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
            aria-label="Create Form"
            className="inline-flex items-center gap-2 rounded-xl border border-[#6366F1] bg-[#6366F1] px-3 py-2.5 text-xs font-extrabold text-white shadow-[0_4px_12px_rgba(99,102,241,0.25)] transition-all hover:bg-[#5254E8] sm:px-4"
          >
            <Plus size={15} strokeWidth={2.5} />
            <span className="hidden sm:inline">Create Form</span>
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
        <div
          className={`flex flex-wrap gap-4 ${
            scoped.length === 1 ? 'justify-center' : 'justify-start'
          }`}
        >
          {scoped.map((form) => {
            const encrypted = isCiphertext(form.title)
            const updated = formatRelativeTime(form.updatedAt || form.createdAt)
            const effectivelyClosed = isFormEffectivelyClosed(form.isClosed, form.closesAt)
            const statusLabel = effectivelyClosed
              ? 'Closed'
              : form.isPublic
                ? 'Live'
                : 'Draft'
            const statusTone =
              form.isPublic && !effectivelyClosed
                ? 'var(--ob-tone-emerald)'
                : 'var(--ob-tone-amber)'
            const fieldLabel = `${form.fieldCount} ${
              form.fieldCount === 1 ? 'field' : 'fields'
            }`
            const responseLabel = `${form.responseCount} ${
              form.responseCount === 1 ? 'response' : 'responses'
            }`
            return (
              <div key={form.id} className="w-full md:w-[calc((100%-1rem)/2)]">
                <ObjectCard
                  variant="idea"
                  uniform
                  onClick={() => openDetail('form', form.id)}
                  onContextMenu={(event) => {
                    event.preventDefault()
                    event.stopPropagation()
                    showFormMenu(form)
                  }}
                  onLongPress={() => showFormMenu(form)}
                  title={encrypted ? 'Encrypted form' : form.title || 'Untitled form'}
                  syncKind="form"
                  syncId={form.id}
                  dataSearchHit={`form:${form.id}`}
                  subtitle={
                    <p className="line-clamp-2 break-words text-[0.8125rem] font-medium leading-relaxed text-white sm:text-sm">
                      {encrypted
                        ? 'Encrypted form.'
                        : form.description || 'No description provided.'}
                    </p>
                  }
                  trailing={
                    <>
                      <ShareStatusButton
                        isPublic={form.isPublic}
                        accentColor="#6366F1"
                        onClick={() => shareForm(form)}
                        label={form.isPublic ? 'Manage sharing' : 'Share form'}
                      />
                      <span
                        className="ob-depth-chip inline-flex shrink-0 items-center rounded-lg border px-2 py-0.5 font-mono text-[9px] font-black uppercase tracking-wider text-white"
                        style={{
                          backgroundColor: `color-mix(in srgb, ${statusTone} 14.5%, transparent)`,
                          borderColor: `color-mix(in srgb, ${statusTone} 53.3%, transparent)`,
                        }}
                      >
                        {statusLabel}
                      </span>
                    </>
                  }
                  footer={
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-1.5 pt-2">
                        <span className="ob-depth-chip inline-flex shrink-0 items-center rounded-lg border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-2 py-0.5 font-mono text-[9px] font-bold uppercase tracking-wider text-white">
                          {fieldLabel}
                        </span>
                        <span className="ob-depth-chip inline-flex shrink-0 items-center rounded-lg border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-2 py-0.5 font-mono text-[9px] font-bold uppercase tracking-wider text-white">
                          {responseLabel}
                        </span>
                        <span className="ob-depth-chip inline-flex shrink-0 items-center rounded-lg border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-2 py-0.5 font-mono text-[9px] font-bold uppercase tracking-wider text-white">
                          {form.isPoll
                            ? form.pollPublicVotes
                              ? 'Poll · Public'
                              : 'Poll'
                            : 'Form'}
                        </span>
                      </div>
                      {updated && (
                        <span className="shrink-0 pt-2 text-[10px] font-semibold text-white">
                          {updated}
                        </span>
                      )}
                    </div>
                  }
                />
              </div>
            )
          })}
        </div>
      )}

      <ObjectCrudSidebar
        mode="create"
        kind="form"
        open={composerOpen}
        onClose={closeComposer}
        workspaceId={activeWorkspaceId}
      />
    </>
  )
}
