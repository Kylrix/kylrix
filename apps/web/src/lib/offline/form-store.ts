import type { Form } from '../../server/forms'
import { createLocalStore } from './store'

export type LocalForm = Form & { localOnly: true; fields: string[]; pendingDelete?: boolean }

const store = createLocalStore<LocalForm>('forms')

export async function listLocalForms(): Promise<LocalForm[]> {
  const rows = await store.list()
  return rows.sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1))
}

export async function saveLocalForm(form: LocalForm): Promise<void> {
  await store.save(form)
}

export async function deleteLocalForm(id: string): Promise<void> {
  await store.remove(id)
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
  }
}

export function buildPendingFormDelete(form: Form): LocalForm {
  return {
    ...form,
    localOnly: true,
    fields: [],
    pendingDelete: true,
  }
}
