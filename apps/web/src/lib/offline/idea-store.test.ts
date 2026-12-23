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
  buildLocalIdea,
  buildPendingIdeaDelete,
  buildPendingIdeaUpdate,
  deleteLocalIdea,
  getLocalIdea,
  listLocalIdeas,
  restoreLocalIdea,
  saveLocalIdea,
} from './idea-store'

beforeEach(() => {
  vi.clearAllMocks()
  mocks.rows.length = 0
  mocks.list.mockImplementation(async () => mocks.rows)
  mocks.save.mockResolvedValue(undefined)
  mocks.remove.mockResolvedValue(undefined)
})

describe('idea store', () => {
  it('lists newest first and gets, saves, deletes, and restores ideas', async () => {
    mocks.rows.push(
      { id: 'old', updatedAt: '2024-01-01' },
      { id: 'new', updatedAt: '2024-01-03' },
      { id: 'mid', updatedAt: '2024-01-02' },
    )
    expect((await listLocalIdeas()).map((row) => row.id)).toEqual(['new', 'mid', 'old'])
    expect(await getLocalIdea('mid')).toMatchObject({ id: 'mid' })
    expect(await getLocalIdea('missing')).toBeNull()

    await saveLocalIdea({ id: 'save' } as never)
    expect(mocks.save).toHaveBeenCalledWith({ id: 'save' })
    await deleteLocalIdea('gone')
    expect(mocks.remove).toHaveBeenCalledWith('gone')

    await restoreLocalIdea('missing')
    mocks.rows.push({ id: 'active', pendingDelete: false })
    await restoreLocalIdea('active')
    expect(mocks.save).toHaveBeenCalledTimes(1)

    mocks.rows.push({ id: 'deleted', pendingDelete: true })
    await restoreLocalIdea('deleted')
    expect(mocks.save).toHaveBeenLastCalledWith({ id: 'deleted', pendingDelete: undefined })
  })

  it('builds local and pending ideas', () => {
    const fromTitle = buildLocalIdea({ title: '  Title  ', content: 'Body', workspaceId: 'ws-1' })
    expect(fromTitle).toMatchObject({
      title: 'Title',
      content: 'Body',
      workspaceId: 'ws-1',
      localOnly: true,
      pendingAction: 'create',
    })

    const fromContent = buildLocalIdea({ content: '\nFirst line\nSecond' })
    expect(fromContent.title).toBe('First line')
    expect(fromContent.workspaceId).toBeNull()

    const fromFirstLine = buildLocalIdea({ content: 'First line\nSecond' })
    expect(fromFirstLine.title).toBe('First line')

    expect(buildLocalIdea({}).title).toBe('Untitled')

    const created = buildPendingIdeaUpdate(
      { id: 'i1', title: 'Old', content: 'Body', localOnly: true, pendingAction: 'create' } as never,
      { title: 'New' },
    )
    expect(created).toMatchObject({ title: 'New', pendingAction: 'create', localOnly: true })
    expect(created.pendingPatch).toEqual({ title: 'New' })

    const updated = buildPendingIdeaUpdate({ id: 'i2', title: 'Old', content: 'Body' } as never, {
      isPinned: true,
    })
    expect(updated.pendingAction).toBe('update')

    const deleted = buildPendingIdeaDelete({
      id: 'i3',
      title: 'Delete me',
      updatedAt: '2024-01-01',
    } as never)
    expect(deleted).toMatchObject({
      pendingDelete: true,
      pendingBaseUpdatedAt: '2024-01-01',
      localOnly: true,
    })
  })
})
