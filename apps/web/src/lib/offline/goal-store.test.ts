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
  buildLocalGoal,
  buildPendingGoalDelete,
  buildPendingGoalUpdate,
  deleteLocalGoal,
  getLocalGoal,
  listLocalGoals,
  restoreLocalGoal,
  saveLocalGoal,
} from './goal-store'

beforeEach(() => {
  vi.clearAllMocks()
  mocks.rows.length = 0
  mocks.list.mockImplementation(async () => mocks.rows)
  mocks.save.mockResolvedValue(undefined)
  mocks.remove.mockResolvedValue(undefined)
})

describe('goal store', () => {
  it('lists newest first and gets, saves, deletes, and restores goals', async () => {
    mocks.rows.push(
      { id: 'old', updatedAt: '2024-01-01' },
      { id: 'new', updatedAt: '2024-01-03' },
      { id: 'mid', updatedAt: '2024-01-02' },
    )
    expect((await listLocalGoals()).map((row) => row.id)).toEqual(['new', 'mid', 'old'])
    expect(await getLocalGoal('new')).toMatchObject({ id: 'new' })
    expect(await getLocalGoal('missing')).toBeNull()

    await saveLocalGoal({ id: 'save' } as never)
    expect(mocks.save).toHaveBeenCalledWith({ id: 'save' })
    await deleteLocalGoal('gone')
    expect(mocks.remove).toHaveBeenCalledWith('gone')

    await restoreLocalGoal('missing')
    mocks.rows.push({ id: 'active' })
    await restoreLocalGoal('active')
    mocks.rows.push({ id: 'deleted', pendingDelete: true })
    await restoreLocalGoal('deleted')
    expect(mocks.save).toHaveBeenLastCalledWith({ id: 'deleted', pendingDelete: undefined })
  })

  it('builds local and pending goals', () => {
    const goal = buildLocalGoal({
      title: '  Ship it  ',
      description: 'Desc',
      priority: 'high',
      status: 'in_progress',
      dueDate: '2024-05-01',
      workspaceId: 'ws-1',
      tags: ['a'],
    })
    expect(goal).toMatchObject({
      title: 'Ship it',
      description: 'Desc',
      priority: 'high',
      status: 'in_progress',
      dueDate: '2024-05-01',
      workspaceId: 'ws-1',
      tags: ['a'],
    })
    expect(buildLocalGoal({ title: 'Default' })).toMatchObject({
      description: '',
      priority: 'medium',
      status: 'todo',
      dueDate: null,
      workspaceId: null,
      tags: [],
    })

    const base = {
      id: 'g1',
      title: 'Goal',
      reminderEnabled: true,
      localOnly: true,
      pendingAction: 'create',
    }
    const created = buildPendingGoalUpdate(base as never, { title: 'New' }, true)
    expect(created).toMatchObject({
      pendingAction: 'create',
      shareChanged: true,
      reminderChanged: false,
    })

    const reminderChanged = buildPendingGoalUpdate(
      { ...base, localOnly: false, reminderChanged: true, shareChanged: true } as never,
      { reminderEnabled: false },
      false,
    )
    expect(reminderChanged).toMatchObject({
      pendingAction: 'update',
      reminderChanged: true,
      shareChanged: true,
    })

    const clearedReminder = buildPendingGoalUpdate(
      { ...base, localOnly: false, reminderEnabled: true, reminderChanged: true } as never,
      { reminderEnabled: true },
    )
    expect(clearedReminder.reminderChanged).toBe(true)

    const noExisting = buildPendingGoalUpdate(
      { ...base, localOnly: false, reminderEnabled: true } as never,
      { reminderEnabled: true },
    )
    expect(noExisting.reminderChanged).toBe(false)

    const deleted = buildPendingGoalDelete({
      ...base,
      updatedAt: '2024-02-02',
    } as never)
    expect(deleted).toMatchObject({
      pendingDelete: true,
      pendingBaseUpdatedAt: '2024-02-02',
      localOnly: true,
    })
  })
})
