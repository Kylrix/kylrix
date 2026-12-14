import { useEffect, useMemo, useRef, useState } from 'react'
import { createFileRoute, useRouter } from '@tanstack/react-router'
import { FileSpreadsheet, Plus, Reply, WifiOff } from 'lucide-react'
import { EmptyState, PageHeader } from '../components/shell/PageHeader'
import { FormComposer } from '../components/forms/FormComposer'
import { useObjectSidebar } from '../components/sidebar/ObjectSidebarProvider'
import { useLoginDrawer } from '../components/auth/LoginDrawerProvider'
import { useWorkspace } from '../components/workspace/WorkspaceProvider'
import { formatRelativeTime, isCiphertext } from '../lib/format'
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
      const user = await getCurrentSession()
      const forms = user ? await listForms() : []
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
  const [localForms, setLocalForms] = useState<LocalForm[]>([])
  const [cachedForms, setCachedForms] = useState<Form[]>([])
  const [composerOpen, setComposerOpen] = useState(search.new === true)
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
          } else if (form.pendingAction === 'update' && form.detailFields) {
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
        <div className="grid gap-3 sm:grid-cols-2">
          {scoped.map((form) => {
            const encrypted = isCiphertext(form.title)
            return (
              <article
                key={form.id}
                className="group relative flex flex-col gap-2 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-4 transition-colors hover:border-[var(--ob-border-mid)]"
              >
                <div className="flex items-start justify-between gap-2">
                  <h3 className="min-w-0 flex-1 text-sm font-semibold text-[var(--ob-text-strong)]">
                    <button
                      type="button"
                      onClick={() => openDetail('form', form.id)}
                      className="max-w-full truncate text-left hover:underline"
                    >
                      {encrypted ? 'Encrypted form' : form.title || 'Untitled form'}
                    </button>
                  </h3>
                  {(
                    <button
                      type="button"
                      aria-label="Move form to trash"
                      onClick={() => void remove(form)}
                      className="rounded-lg px-2 py-1 text-[11px] font-medium text-[var(--ob-text-subtle)] opacity-0 transition-all hover:bg-[var(--ob-hover)] hover:text-[var(--ob-danger)] focus-visible:opacity-100 group-hover:opacity-100"
                    >
                      Delete
                    </button>
                  )}
                </div>

                {form.description && !encrypted && (
                  <p className="line-clamp-2 text-sm text-[var(--ob-text-muted)]">
                    {form.description}
                  </p>
                )}

                <div className="mt-auto flex flex-wrap items-center gap-1.5 pt-1">
                  <span
                    className={`rounded-full border px-2 py-0.5 text-[10px] font-medium uppercase ${
                      form.isClosed
                        ? 'border-[var(--ob-border)] text-[var(--ob-text-subtle)]'
                        : form.isPublished
                          ? 'border-[var(--ob-success)] text-[var(--ob-success)]'
                          : 'border-[var(--ob-border)] text-[var(--ob-text-muted)]'
                    }`}
                  >
                    {form.isClosed ? 'Closed' : form.isPublished ? 'Live' : 'Draft'}
                  </span>
                  <span className="rounded-full border border-[var(--ob-border)] px-2 py-0.5 text-[10px] font-medium text-[var(--ob-text-subtle)]">
                    {form.fieldCount} {form.fieldCount === 1 ? 'field' : 'fields'}
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-full border border-[var(--ob-border)] px-2 py-0.5 text-[10px] font-medium text-[var(--ob-text-subtle)]">
                    <Reply size={10} />
                    {form.responseCount}
                  </span>
                  {form.localOnly && (
                    <span className="rounded-full border border-[var(--ob-border)] px-2 py-0.5 text-[10px] font-medium text-[var(--ob-text-subtle)]">
                      {form.pendingAction === 'update' ? 'Waiting to sync' : 'On this device'}
                    </span>
                  )}
                  {form.cachedOnly && (
                    <span className="rounded-full border border-[var(--ob-border)] px-2 py-0.5 text-[10px] font-medium text-[var(--ob-text-subtle)]">
                      Saved copy
                    </span>
                  )}
                  <span className="ml-auto text-[11px] text-[var(--ob-text-subtle)]">
                    {formatRelativeTime(form.updatedAt)}
                  </span>
                </div>
              </article>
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
