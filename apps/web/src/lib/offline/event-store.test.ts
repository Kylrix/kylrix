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
  buildLocalEvent,
  buildPendingEventDelete,
  buildPendingEventUpdate,
  deleteLocalEvent,
  getLocalEvent,
  listLocalEvents,
  restoreLocalEvent,
  saveLocalEvent,
} from './event-store'

beforeEach(() => {
  vi.clearAllMocks()
  mocks.rows.length = 0
  mocks.list.mockImplementation(async () => mocks.rows)
  mocks.save.mockResolvedValue(undefined)
  mocks.remove.mockResolvedValue(undefined)
})

describe('event store', () => {
  it('lists earliest first and gets, saves, deletes, and restores events', async () => {
    mocks.rows.push(
      { id: 'late', startTime: '2024-01-03' },
      { id: 'early', startTime: '2024-01-01' },
      { id: 'mid', startTime: '2024-01-02' },
    )
    expect((await listLocalEvents()).map((row) => row.id)).toEqual(['early', 'mid', 'late'])
    expect(await getLocalEvent('mid')).toMatchObject({ id: 'mid' })
    expect(await getLocalEvent('missing')).toBeNull()

    await saveLocalEvent({ id: 'save' } as never)
    expect(mocks.save).toHaveBeenCalledWith({ id: 'save' })
    await deleteLocalEvent('gone')
    expect(mocks.remove).toHaveBeenCalledWith('gone')

    await restoreLocalEvent('missing')
    mocks.rows.push({ id: 'active' })
    await restoreLocalEvent('active')
    mocks.rows.push({ id: 'deleted', pendingDelete: true })
    await restoreLocalEvent('deleted')
    expect(mocks.save).toHaveBeenLastCalledWith({ id: 'deleted', pendingDelete: undefined })
  })

  it('builds local and pending events', () => {
    const event = buildLocalEvent({
      title: '  Meeting  ',
      description: 'Desc',
      location: '  Room 1  ',
      meetingUrl: '  https://meet  ',
      startTime: '2024-05-01T10:00:00Z',
      endTime: '2024-05-01T11:00:00Z',
      isAllDay: true,
      isPublic: true,
      workspaceId: 'ws-1',
    })
    expect(event).toMatchObject({
      title: 'Meeting',
      description: 'Desc',
      location: 'Room 1',
      meetingUrl: 'https://meet',
      isAllDay: true,
      isPublic: true,
      workspaceId: 'ws-1',
    })
    expect(
      buildLocalEvent({
        title: 'Default',
        startTime: 's',
        endTime: 'e',
      }),
    ).toMatchObject({
      description: '',
      location: null,
      meetingUrl: null,
      isAllDay: false,
      isPublic: false,
      workspaceId: null,
    })
    expect(
      buildLocalEvent({
        title: 'Trim',
        location: '   ',
        startTime: 's',
        endTime: 'e',
      }).location,
    ).toBeNull()

    const base = {
      id: 'e1',
      title: 'Event',
      reminderEnabled: true,
      localOnly: true,
      pendingAction: 'create',
    }
    const created = buildPendingEventUpdate(base as never, { title: 'New' }, true)
    expect(created).toMatchObject({
      pendingAction: 'create',
      shareChanged: true,
      reminderChanged: false,
    })

    const reminderChanged = buildPendingEventUpdate(
      { ...base, localOnly: false, reminderChanged: true, shareChanged: true } as never,
      { reminderEnabled: false },
      false,
    )
    expect(reminderChanged).toMatchObject({
      pendingAction: 'update',
      reminderChanged: true,
      shareChanged: true,
    })

    const cleared = buildPendingEventUpdate(
      { ...base, localOnly: false, reminderEnabled: true, reminderChanged: true } as never,
      { reminderEnabled: true },
    )
    expect(cleared.reminderChanged).toBe(true)

    const unchanged = buildPendingEventUpdate(
      { ...base, localOnly: false, reminderEnabled: true } as never,
      { reminderEnabled: true },
    )
    expect(unchanged.reminderChanged).toBe(false)

    const deleted = buildPendingEventDelete({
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
