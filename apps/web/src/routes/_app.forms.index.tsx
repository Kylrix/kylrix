import { useEffect, useMemo, useRef, useState } from 'react'
import { createFileRoute, useRouter } from '@tanstack/react-router'
import { ChevronRight, FileSpreadsheet, Plus, Trash2, WifiOff } from 'lucide-react'
import { EmptyState, PageHeader } from '../components/shell/PageHeader'
import { FormComposer } from '../components/forms/FormComposer'
import { useObjectSidebar } from '../components/sidebar/ObjectSidebarProvider'
import { useContextMenu } from '../components/context-menu/ContextMenuProvider'
import { buildObjectMenuItems } from '../components/context-menu/ObjectMenu'
import { ContextMenuTarget } from '../components/context-menu/ContextMenuTarget'
import { ShareStatusButton } from '../components/share/ShareStatusButton'
import { useLoginDrawer } from '../components/auth/LoginDrawerProvider'
import { useWorkspace } from '../components/workspace/WorkspaceProvider'
import { formatDateLabel, isCiphertext } from '../lib/format'
import {
  buildPendingFormDelete,
  deleteLocalForm,
  listLocalForms,
  saveLocalForm,
} from '../lib/offline/form-store'
import { useOnlineTick } from '../lib/offline/online'
import { readCache, writeCache } from '../lib/offline/store'
import type { LocalForm } from '../lib/offline/form-store'
import type { Form } from '../server/forms'
import {
  createForm,
  deleteForm,
  listForms,
  setFormClosed,
  setFormPublished,
  updateForm,
} from '../server/forms'
import { getCurrentSession } from '../server/session'

export const Route = createFileRoute('/_app/forms/')({
  head: () => ({ meta: [{ title: 'Forms · Kylrix' }] }),
  validateSearch: (search: Record<string, unknown>): { new?: boolean } => ({
    new:
      search.new === true || search.new === '1' || search.new === 'true' ? true : undefined,
  }),
  loader: async () => {
    try {
      const [user, forms] = await Promise.all([getCurrentSession(), listForms()])
      return { signedIn: Boolean(user), forms, offline: false }
    } catch {
      return { signedIn: false, forms: [], offline: true }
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
  const { signedIn, forms, offline } = Route.useLoaderData()
  const search = Route.useSearch()
  const { active } = useWorkspace()
  const { open: openLogin } = useLoginDrawer()
  const router = useRouter()
  const { openDetail } = useObjectSidebar()
  const { openMenu } = useContextMenu()
  const [localForms, setLocalForms] = useState<LocalForm[]>([])
  const [cachedForms, setCachedForms] = useState<Form[]>([])
  const [composerOpen, setComposerOpen] = useState(search.new === true)
  const [shareBusyId, setShareBusyId] = useState<string | null>(null)
  const [shareCopiedId, setShareCopiedId] = useState<string | null>(null)
  const syncing = useRef(false)
  const onlineTick = useOnlineTick()

  useEffect(() => {
    if (search.new === true) setComposerOpen(true)
  }, [search.new])

  const closeComposer = () => {
    setComposerOpen(false)
    if (search.new) void router.navigate({ to: '/forms', search: {}, replace: true })
  }

  useEffect(() => {
    let cancelled = false
    void listLocalForms().then((rows) => {
      if (!cancelled) setLocalForms(rows)
    })
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    if (signedIn) void writeCache('forms', forms)
  }, [signedIn, forms])

  useEffect(() => {
    if (signedIn && !offline) return
    let cancelled = false
    void readCache<Form>('forms').then((rows) => {
      if (!cancelled) setCachedForms(rows)
    })
    return () => {
      cancelled = true
    }
  }, [offline, signedIn])

  useEffect(() => {
    if (!signedIn || localForms.length === 0 || syncing.current) return
    syncing.current = true
    void (async () => {
      const pushed: string[] = []
      try {
        for (const form of localForms) {
          if (form.pendingDelete) {
            if (form.pendingAction !== 'create') {
              await deleteForm({ data: { id: form.id } })
            }
          } else if (form.pendingAction === 'update') {
            if (form.detailFields) {
              await updateForm({
                data: {
                  id: form.id,
                  title: form.title,
                  description: form.description,
                  fields: form.detailFields.map((field) => ({
                    id: field.id || undefined,
                    label: field.label,
                    type: field.type,
                    required: field.required,
                    options: field.options,
                  })),
                },
              })
            }
            await setFormPublished({ data: { id: form.id, published: form.isPublished } })
            await setFormClosed({ data: { id: form.id, closed: form.isClosed } })
          } else {
            await createForm({
              data: {
                id: form.id,
                title: form.title,
                description: form.description,
                fields: form.fields,
                workspaceId: form.workspaceId ?? active?.id ?? null,
              },
            })
            await setFormPublished({ data: { id: form.id, published: form.isPublished } })
            await setFormClosed({ data: { id: form.id, closed: form.isClosed } })
          }
          await deleteLocalForm(form.id)
          pushed.push(form.id)
        }
        setLocalForms((rows) => rows.filter((row) => !pushed.includes(row.id)))
        await router.invalidate()
      } catch {
        if (pushed.length > 0) {
          setLocalForms((rows) => rows.filter((row) => !pushed.includes(row.id)))
        }
      } finally {
        syncing.current = false
      }
    })()
  }, [signedIn, localForms, active, router, onlineTick])

  const allForms = useMemo<FormView[]>(() => {
    const localById = new Map(localForms.map((row) => [row.id, row]))
    const deletedIds = new Set(localForms.filter((row) => row.pendingDelete).map((row) => row.id))
    const seen = new Set<string>()
    const merged: FormView[] = []
    for (const form of forms) {
      if (deletedIds.has(form.id)) continue
      seen.add(form.id)
      merged.push(localById.get(form.id) ?? form)
    }
    for (const form of cachedForms) {
      if (seen.has(form.id) || deletedIds.has(form.id)) continue
      seen.add(form.id)
      merged.push(localById.get(form.id) ?? { ...form, cachedOnly: true })
    }
    for (const form of localForms) {
      if (seen.has(form.id) || form.pendingDelete) continue
      seen.add(form.id)
      merged.push(form)
    }
    return merged
  }, [forms, cachedForms, localForms])

  const scoped = useMemo(
    () =>
      offline || !signedIn
        ? allForms
        : allForms.filter((form) => (active ? form.workspaceId === active.id : !form.workspaceId)),
    [allForms, active, offline, signedIn],
  )


  const formShareUrl = (id: string) => `${window.location.origin}/f/${id}`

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
      if (form.localOnly || form.cachedOnly) {
        const updated = buildFormShareUpdate(form, next)
        await saveLocalForm(updated)
        setLocalForms((rows) =>
          rows.some((row) => row.id === form.id)
            ? rows.map((row) => (row.id === form.id ? updated : row))
            : [updated, ...rows],
        )
      } else {
        try {
          await setFormPublished({ data: { id: form.id, published: next } })
          await router.invalidate()
        } catch {
          const updated = buildFormShareUpdate(form, next)
          await saveLocalForm(updated)
          setLocalForms((rows) =>
            rows.some((row) => row.id === form.id)
              ? rows.map((row) => (row.id === form.id ? updated : row))
              : [updated, ...rows],
          )
        }
      }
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
    if (form.localOnly && form.pendingAction !== 'update') {
      await deleteLocalForm(form.id)
      setLocalForms((rows) => rows.filter((row) => row.id !== form.id))
      return
    }
    try {
      await deleteForm({ data: { id: form.id } })
      await router.invalidate()
    } catch {
      const pending = buildPendingFormDelete(form)
      await saveLocalForm(pending)
      setLocalForms((rows) =>
        rows.some((row) => row.id === form.id)
          ? rows.map((row) => (row.id === form.id ? pending : row))
          : [pending, ...rows],
      )
    }
  }

  return (
    <>
      <PageHeader
        title="Forms"
        description="Ask the right questions and keep every response in one workspace."
        action={
          <button
            type="button"
            onClick={() => setComposerOpen(true)}
            className="inline-flex items-center gap-2 rounded-xl bg-[var(--ob-primary)] px-4 py-2 text-sm font-semibold text-[var(--ob-on-primary)] transition-opacity hover:opacity-90"
          >
            <Plus size={16} strokeWidth={2.5} />
            New form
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
                      <button
                        type="button"
                        aria-label="Move form to trash"
                        onClick={() => void remove(form)}
                        className="flex h-7 w-7 items-center justify-center rounded-lg text-white/40 opacity-0 transition-all hover:bg-white/10 hover:text-red-400 focus-visible:opacity-100 group-hover:opacity-100"
                      >
                        <Trash2 size={14} />
                      </button>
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
                    {form.cachedOnly && (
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
        onLocalSaved={(form) => setLocalForms((rows) => [form, ...rows])}
      />
    </>
  )
}
