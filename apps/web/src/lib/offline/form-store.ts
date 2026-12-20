import type { Form, FormDetail, FormField } from '../../server/forms'
import { createLocalStore } from './store'
import { capturePendingPatch, pendingBaseOf } from './pending-patch'

export type LocalForm = Omit<Form, 'fields'> & {
  localOnly: true
  fields: string[]
  detailFields?: FormField[]
  pendingAction?: 'create' | 'update'
  pendingDelete?: boolean
  shareChanged?: boolean
  pendingBaseUpdatedAt?: string | null
  pendingPatch?: Record<string, unknown> | null
}

const store = createLocalStore<LocalForm>('forms')

export async function listLocalForms(): Promise<LocalForm[]> {
  const rows = await store.list()
  return rows.sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1))
}

export async function getLocalForm(id: string): Promise<LocalForm | null> {
  const rows = await store.list()
  return rows.find((row) => row.id === id) ?? null
}

export async function saveLocalForm(form: LocalForm): Promise<void> {
  await store.save(form)
}

export async function deleteLocalForm(id: string): Promise<void> {
  await store.remove(id)
}

export async function restoreLocalForm(id: string): Promise<void> {
  const row = await getLocalForm(id)
  if (!row?.pendingDelete) return
  if (row.pendingAction) {
    await store.save({ ...row, pendingDelete: undefined })
  } else {
    await store.remove(id)
  }
}

export function buildLocalForm(input: {
  title: string
  description?: string
  fields: string[]
  workspaceId?: string | null
}): LocalForm {
  const now = new Date().toISOString()
  return {
    id: crypto.randomUUID(),
    title: input.title.trim().slice(0, 200),
    description: String(input.description ?? '').slice(0, 20_000),
    isPublished: false,
    isClosed: false,
    status: 'draft',
    workspaceId: input.workspaceId ?? null,
    fieldCount: input.fields.length,
    responseCount: 0,
    createdAt: now,
    updatedAt: now,
    localOnly: true,
    fields: input.fields,
    pendingAction: 'create',
  }
}

export function buildPendingFormUpdate(
  form: FormDetail & { localOnly?: boolean; pendingAction?: 'create' | 'update' },
  patch: Partial<Pick<Form, 'title' | 'description' | 'isPublished' | 'isClosed'>> & {
    detailFields?: FormField[]
  },
): LocalForm {
  const detailFields = patch.detailFields ?? form.fields
  return {
    ...form,
    ...patch,
    ...capturePendingPatch(form as unknown as Record<string, unknown>, patch),
    fields: detailFields.map((field) => field.label),
    detailFields,
    fieldCount: detailFields.length,
    updatedAt: new Date().toISOString(),
    localOnly: true,
    pendingAction: form.localOnly && form.pendingAction === 'create' ? 'create' : 'update',
    shareChanged:
      patch.isPublished !== undefined || patch.isClosed !== undefined
        ? true
        : Boolean((form as LocalForm).shareChanged),
  }
}

export function buildPendingFormDelete(
  form: Form & { detailFields?: FormField[]; pendingAction?: 'create' | 'update' },
): LocalForm {
  return {
    ...form,
    pendingBaseUpdatedAt: pendingBaseOf(form as unknown as Record<string, unknown>),
    updatedAt: new Date().toISOString(),
    localOnly: true,
    pendingDelete: true,
    fields: [],
  }
}
