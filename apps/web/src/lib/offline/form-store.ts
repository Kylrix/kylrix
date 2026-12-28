import { ulid } from '@kylrix/protocol'
import type { Form, FormDetail, FormField } from '../../server/forms'
import { createLocalStore } from './store'
import { capturePendingPatch, pendingBaseOf } from './pending-patch'
import { recordObjectHistory } from './object-history'
import { normalizeFormClosesAt } from '../form-closure'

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
  await store.save({ ...row, pendingDelete: undefined })
}

export function buildLocalForm(input: {
  id?: string
  title: string
  description?: string
  fields: string[]
  detailFields?: FormField[]
  workspaceId?: string | null
  isPoll?: boolean
  pollPublicVotes?: boolean
  pollPublicIdentity?: boolean
  allowResponseEdit?: boolean | null
  allowMultipleSubmissions?: boolean | null
  closesAt?: string | null
}): LocalForm {
  const now = new Date().toISOString()
  const isPoll = Boolean(input.isPoll)
  const detailFields: FormField[] =
    input.detailFields && input.detailFields.length > 0
      ? input.detailFields
      : input.fields.map((label) => ({
          id: ulid(),
          label,
          type: 'text',
          required: false,
          options: [],
        }))
  return {
    id: input.id?.trim() || ulid(),
    title: input.title.trim().slice(0, 200),
    description: String(input.description ?? '').slice(0, 20_000),
    isPublic: false,
    isGuest: false,
    isPublished: false,
    isClosed: false,
    isPoll,
    pollPublicVotes: isPoll && Boolean(input.pollPublicVotes),
    pollPublicIdentity: isPoll && Boolean(input.pollPublicIdentity),
    allowResponseEdit: input.allowResponseEdit !== false,
    allowMultipleSubmissions: Boolean(input.allowMultipleSubmissions),
    closesAt: normalizeFormClosesAt(input.closesAt),
    status: 'draft',
    workspaceId: input.workspaceId ?? null,
    fieldCount: input.fields.length,
    responseCount: 0,
    createdAt: now,
    updatedAt: now,
    localOnly: true,
    fields: detailFields.map((field) => field.label),
    detailFields,
    pendingAction: 'create',
  }
}

export function buildPendingFormUpdate(
  form: FormDetail & {
    localOnly?: boolean
    pendingAction?: 'create' | 'update'
    detailFields?: FormField[]
  },
  patch: Partial<
    Pick<
      Form,
      | 'title'
      | 'description'
      | 'isPublic'
      | 'isGuest'
      | 'isPublished'
      | 'isClosed'
      | 'isPoll'
      | 'pollPublicVotes'
      | 'pollPublicIdentity'
      | 'allowResponseEdit'
      | 'allowMultipleSubmissions'
      | 'closesAt'
    >
  > & {
    detailFields?: FormField[]
  },
): LocalForm {
  const storedDetailFields = form.detailFields
  const rawFields = form.fields as unknown
  const fallbackFields: FormField[] =
    Array.isArray(rawFields) && typeof rawFields[0] === 'string'
      ? rawFields.map((label) => {
          const text = String(label)
          return { id: text, label: text, type: 'text', required: false, options: [] }
        })
      : form.fields
  const detailFields =
    patch.detailFields ??
    (storedDetailFields && storedDetailFields.length > 0
      ? storedDetailFields
      : fallbackFields)
  const isPoll = patch.isPoll ?? Boolean(form.isPoll)
  const pollPublicVotes =
    isPoll && (patch.pollPublicVotes ?? Boolean(form.pollPublicVotes))
  const pollPublicIdentity =
    isPoll && (patch.pollPublicIdentity ?? Boolean(form.pollPublicIdentity))
  const allowResponseEdit =
    patch.allowResponseEdit ?? form.allowResponseEdit !== false
  const allowMultipleSubmissions =
    patch.allowMultipleSubmissions ?? Boolean(form.allowMultipleSubmissions)
  const shared = patch.isPublic !== undefined ? patch.isPublic : patch.isGuest
  const nextPatch = shared !== undefined ? { ...patch, isPublic: shared, isGuest: shared } : patch
  const next: LocalForm = {
    ...form,
    ...nextPatch,
    isPoll,
    pollPublicVotes,
    pollPublicIdentity,
    allowResponseEdit,
    allowMultipleSubmissions,
    closesAt:
      patch.closesAt !== undefined
        ? normalizeFormClosesAt(patch.closesAt)
        : normalizeFormClosesAt(form.closesAt),
    ...capturePendingPatch(form, nextPatch),
    fields: detailFields.map((field) => field.label),
    detailFields,
    fieldCount: detailFields.length,
    updatedAt: new Date().toISOString(),
    localOnly: true,
    pendingAction: form.localOnly && form.pendingAction === 'create' ? 'create' : 'update',
    shareChanged:
      nextPatch.isPublic !== undefined || nextPatch.isClosed !== undefined
        ? true
        : Boolean((form as unknown as LocalForm).shareChanged),
  }
  recordObjectHistory('form', form.id, form, next)
  return next
}

export function buildPendingFormDelete(
  form: Form & { detailFields?: FormField[]; pendingAction?: 'create' | 'update' },
): LocalForm {
  return {
    ...form,
    pendingBaseUpdatedAt: pendingBaseOf(form),
    updatedAt: new Date().toISOString(),
    localOnly: true,
    pendingDelete: true,
    fields: [],
  }
}
