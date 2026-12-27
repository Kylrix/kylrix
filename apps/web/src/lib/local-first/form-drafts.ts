import type { Form } from '../../server/forms'
import type { LocalForm } from '../offline/form-store'
import { deleteLocalForm } from '../offline/form-store'
import { readCacheSync } from '../offline/store'
import { cancelPending, enqueuePending } from './queue'
import { nudgeSync } from './sync'
import { discardObjectAgentSessions } from '../../server/object-agent-sessions'

export function localFormHasContent(
  form: Pick<LocalForm, 'title' | 'description' | 'fields' | 'detailFields'>,
): boolean {
  if (form.title.trim()) return true
  if (form.description.trim()) return true
  const detailFields = form.detailFields ?? []
  if (detailFields.some((field) => field.label.trim())) return true
  return form.fields.some((label) => label.trim())
}

export function isUntitledLocalFormDraft(form: LocalForm): boolean {
  return Boolean(
    form.pendingAction === 'create' &&
      !form.pendingDelete &&
      !form.title.trim(),
  )
}

export function planUntitledFormCleanup(
  forms: LocalForm[],
  workspaceId: string | null,
): { resume: LocalForm | null; discard: LocalForm[] } {
  const scope = workspaceId ?? null
  const drafts = forms
    .filter(
      (form) =>
        isUntitledLocalFormDraft(form) && (form.workspaceId ?? null) === scope,
    )
    .sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)))
  const resume = drafts.find((form) => localFormHasContent(form)) ?? null
  return {
    resume,
    discard: drafts.filter((form) => form.id !== resume?.id),
  }
}

export async function discardLocalFormDraft(id: string): Promise<void> {
  const synced = Boolean(readCacheSync<Form>('forms')?.items.some((row) => row.id === id))
  await deleteLocalForm(id).catch(() => {})
  await cancelPending('form', id)
  if (synced) {
    await enqueuePending('form', id, 'delete')
    nudgeSync()
  } else {
    await discardObjectAgentSessions({ data: { targetType: 'form', targetId: id } }).catch(
      () => undefined,
    )
  }
}
