import { useMemo, useState } from 'react'
import { createFileRoute, Link, useRouter } from '@tanstack/react-router'
import { FileSpreadsheet, Plus, Reply } from 'lucide-react'
import { EmptyState, PageHeader } from '../components/shell/PageHeader'
import { FormComposer } from '../components/forms/FormComposer'
import { useWorkspace } from '../components/workspace/WorkspaceProvider'
import { formatRelativeTime, isCiphertext } from '../lib/format'
import type { Form } from '../server/forms'
import { deleteForm, listForms } from '../server/forms'
import { getCurrentSession } from '../server/session'

export const Route = createFileRoute('/_app/forms/')({
  loader: async () => {
    const user = await getCurrentSession()
    const forms = user ? await listForms() : []
    return { signedIn: Boolean(user), forms }
  },
  component: FormsPage,
})

function FormsPage() {
  const { signedIn, forms } = Route.useLoaderData()
  const { active } = useWorkspace()
  const router = useRouter()
  const [composerOpen, setComposerOpen] = useState(false)

  const scoped = useMemo(
    () => forms.filter((form) => (active ? form.workspaceId === active.id : !form.workspaceId)),
    [forms, active],
  )

  const remove = async (form: Form) => {
    await deleteForm({ data: { id: form.id } })
    await router.invalidate()
  }

  return (
    <>
      <PageHeader
        title="Forms"
        description="Ask the right questions and keep every response in one workspace."
        action={
          signedIn ? (
            <button
              type="button"
              onClick={() => setComposerOpen(true)}
              className="inline-flex items-center gap-2 rounded-xl bg-[var(--ob-primary)] px-4 py-2 text-sm font-semibold text-[var(--ob-on-primary)] transition-opacity hover:opacity-90"
            >
              <Plus size={16} strokeWidth={2.5} />
              New form
            </button>
          ) : undefined
        }
      />

      {!signedIn ? (
        <EmptyState
          icon={<FileSpreadsheet size={22} />}
          title="Sign in to see your forms"
          description="Forms and their responses live in your account."
          action={
            <Link
              to="/sign-in"
              className="rounded-xl bg-[var(--ob-primary)] px-4 py-2 text-sm font-semibold text-[var(--ob-on-primary)]"
            >
              Sign in
            </Link>
          }
        />
      ) : scoped.length === 0 ? (
        <EmptyState
          icon={<FileSpreadsheet size={22} />}
          title="No forms yet"
          description="Forms you build will show up here with their responses and live preview."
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
                    <Link to="/forms/$id" params={{ id: form.id }} className="hover:underline">
                      {encrypted ? 'Encrypted form' : form.title || 'Untitled form'}
                    </Link>
                  </h3>
                  <button
                    type="button"
                    aria-label="Move form to trash"
                    onClick={() => void remove(form)}
                    className="rounded-lg px-2 py-1 text-[11px] font-medium text-[var(--ob-text-subtle)] opacity-0 transition-all hover:bg-[var(--ob-hover)] hover:text-[var(--ob-danger)] focus-visible:opacity-100 group-hover:opacity-100"
                  >
                    Delete
                  </button>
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
        onClose={() => setComposerOpen(false)}
        workspaceId={active?.id ?? null}
      />
    </>
  )
}
