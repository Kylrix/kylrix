import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  rows: [] as Record<string, unknown>[],
  list: vi.fn(),
  save: vi.fn(),
  remove: vi.fn(),
}))

vi.mock('./store', () => ({
  createLocalStore: () => ({
    list: mocks.list,
    save: mocks.save,
    remove: mocks.remove,
  }),
}))

import {
  buildLocalForm,
  buildPendingFormDelete,
  buildPendingFormUpdate,
  deleteLocalForm,
  getLocalForm,
  listLocalForms,
  restoreLocalForm,
  saveLocalForm,
} from './form-store'

beforeEach(() => {
  vi.clearAllMocks()
  mocks.rows.length = 0
  mocks.list.mockImplementation(async () => mocks.rows)
  mocks.save.mockResolvedValue(undefined)
  mocks.remove.mockResolvedValue(undefined)
})

describe('form store', () => {
  it('lists newest first and gets, saves, deletes, and restores forms', async () => {
    mocks.rows.push(
      { id: 'old', updatedAt: '2024-01-01' },
      { id: 'new', updatedAt: '2024-01-03' },
      { id: 'mid', updatedAt: '2024-01-02' },
    )
    expect((await listLocalForms()).map((row) => row.id)).toEqual(['new', 'mid', 'old'])
    expect(await getLocalForm('mid')).toMatchObject({ id: 'mid' })
    expect(await getLocalForm('missing')).toBeNull()

    await saveLocalForm({ id: 'save' } as never)
    expect(mocks.save).toHaveBeenCalledWith({ id: 'save' })
    await deleteLocalForm('gone')
    expect(mocks.remove).toHaveBeenCalledWith('gone')

    await restoreLocalForm('missing')
    mocks.rows.push({ id: 'active' })
    await restoreLocalForm('active')
    mocks.rows.push({ id: 'deleted', pendingDelete: true })
    await restoreLocalForm('deleted')
    expect(mocks.save).toHaveBeenLastCalledWith({ id: 'deleted', pendingDelete: undefined })
  })

  it('builds local and pending forms', () => {
    const form = buildLocalForm({
      title: '  Survey  ',
      description: 'Desc',
      fields: ['Name', 'Email'],
      workspaceId: 'ws-1',
    })
    expect(form).toMatchObject({
      title: 'Survey',
      description: 'Desc',
      fields: ['Name', 'Email'],
      fieldCount: 2,
      workspaceId: 'ws-1',
      localOnly: true,
      pendingAction: 'create',
    })
    expect(form.detailFields).toHaveLength(2)
    expect(form.detailFields?.[0]).toMatchObject({ label: 'Name', type: 'text', required: false })

    expect(buildLocalForm({ title: 'Default', fields: [] })).toMatchObject({
      description: '',
      workspaceId: null,
      fieldCount: 0,
    })

    const base = {
      id: 'f1',
      title: 'Form',
      fields: [{ id: 'field-1', label: 'Old' }],
      localOnly: true,
      pendingAction: 'create',
    }
    const created = buildPendingFormUpdate(base as never, { isPublished: true })
    expect(created).toMatchObject({
      pendingAction: 'create',
      shareChanged: true,
      fieldCount: 1,
      fields: ['Old'],
      detailFields: base.fields,
    })

    const closed = buildPendingFormUpdate(
      { ...base, localOnly: false, shareChanged: true } as never,
      { isClosed: false, detailFields: [{ id: 'f2', label: 'New', type: 'text', required: false, options: [] }] },
    )
    expect(closed).toMatchObject({
      pendingAction: 'update',
      shareChanged: true,
      fieldCount: 1,
      fields: ['New'],
    })

    const fallbackShare = buildPendingFormUpdate(
      { ...base, localOnly: false, shareChanged: true } as never,
      { title: 'Renamed' },
    )
    expect(fallbackShare.shareChanged).toBe(true)

    const noShare = buildPendingFormUpdate(
      { ...base, localOnly: false, shareChanged: false } as never,
      { title: 'Renamed' },
    )
    expect(noShare.shareChanged).toBe(false)

    const deleted = buildPendingFormDelete({
      ...base,
      updatedAt: '2024-02-02',
    } as never)
    expect(deleted).toMatchObject({
      pendingDelete: true,
      pendingBaseUpdatedAt: '2024-02-02',
      localOnly: true,
      fields: [],
    })
  })
})
