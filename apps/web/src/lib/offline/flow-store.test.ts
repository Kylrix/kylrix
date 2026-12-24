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
  buildLocalFlow,
  buildPendingFlowDelete,
  buildPendingFlowUpdate,
  deleteLocalFlow,
  getLocalFlow,
  listLocalFlows,
  restoreLocalFlow,
  saveLocalFlow,
} from './flow-store'

beforeEach(() => {
  vi.clearAllMocks()
  mocks.rows.length = 0
  mocks.list.mockImplementation(async () => mocks.rows)
  mocks.save.mockResolvedValue(undefined)
  mocks.remove.mockResolvedValue(undefined)
})

describe('flow store', () => {
  it('lists newest first and gets, saves, deletes, and restores flows', async () => {
    mocks.rows.push(
      { id: 'new', updatedAt: '2024-01-03' },
      { id: 'old', updatedAt: '2024-01-01' },
      { id: 'mid', updatedAt: '2024-01-02' },
      { id: 'no-date' },
      { id: 'no-date-2' },
    )
    const sorted = (await listLocalFlows()).map((row) => row.id)
    expect(sorted.slice(0, 3)).toEqual(['new', 'mid', 'old'])
    expect(new Set(sorted.slice(3))).toEqual(new Set(['no-date', 'no-date-2']))
    expect(await getLocalFlow('old')).toMatchObject({ id: 'old' })
    expect(await getLocalFlow('missing')).toBeNull()

    await saveLocalFlow({ id: 'save' } as never)
    expect(mocks.save).toHaveBeenCalledWith({ id: 'save' })
    await deleteLocalFlow('gone')
    expect(mocks.remove).toHaveBeenCalledWith('gone')

    await restoreLocalFlow('missing')
    mocks.rows.push({ id: 'active' })
    await restoreLocalFlow('active')
    mocks.rows.push({ id: 'deleted', pendingDelete: true })
    await restoreLocalFlow('deleted')
    expect(mocks.save).toHaveBeenLastCalledWith({ id: 'deleted', pendingDelete: undefined })
  })

  it('builds local and pending flows', () => {
    const flow = buildLocalFlow({
      name: '  My flow  ',
      description: 'Desc',
      kind: 'automation',
      workspaceId: 'ws-1',
    })
    expect(flow).toMatchObject({
      name: 'My flow',
      description: 'Desc',
      kind: 'automation',
      workspaceId: 'ws-1',
      workflowId: flow.id,
      localOnly: true,
      pendingAction: 'create',
    })
    expect(buildLocalFlow({ name: '', kind: 'automation' })).toMatchObject({
      name: 'Untitled flow',
      description: '',
      workspaceId: null,
    })

    const base = {
      id: 'f1',
      name: 'Flow',
      steps: [{ id: 's1' }],
      triggers: [{ id: 't1' }],
      localOnly: true,
      pendingAction: 'create',
    }
    const created = buildPendingFlowUpdate(base as never, { name: 'Renamed', isPublic: true })
    expect(created).toMatchObject({
      pendingAction: 'create',
      shareChanged: true,
      stepCount: 1,
      triggerCount: 1,
      detailSteps: base.steps,
      detailTriggers: base.triggers,
    })

    const updated = buildPendingFlowUpdate(
      { ...base, localOnly: false, shareChanged: true } as never,
      { steps: [{ id: 's2' }, { id: 's3' }] as any, triggers: [{ id: 't2' }] as any, isPublic: undefined },
    )
    expect(updated).toMatchObject({
      pendingAction: 'update',
      shareChanged: true,
      stepCount: 2,
      triggerCount: 1,
    })

    const unshared = buildPendingFlowUpdate(
      { ...base, localOnly: false, shareChanged: false } as never,
      { isPublic: undefined },
    )
    expect(unshared.shareChanged).toBe(false)

    const deleted = buildPendingFlowDelete({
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
