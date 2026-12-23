import { beforeEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({
  stores: new Map<string, Map<string, Record<string, unknown>>>(),
}))

vi.mock('./store', () => ({
  createLocalStore: (name: string) => {
    if (!state.stores.has(name)) state.stores.set(name, new Map())
    const rows = state.stores.get(name)!
    return {
      list: async () => [...rows.values()],
      save: async (row: Record<string, unknown>) => {
        rows.set(String(row.id), row)
      },
      remove: async (id: string) => {
        rows.delete(id)
      },
    }
  },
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

const timestampMatcher = expect.any(String)

beforeEach(() => {
  state.stores.clear()
})

describe('local idea store', () => {
  it('lists sorted ideas and supports save/get/delete/restore', async () => {
    const older = buildLocalIdea({ title: 'Older', content: 'Body' })
    older.updatedAt = '2026-01-01T00:00:00.000Z'
    const middle = { ...buildLocalIdea({ title: 'Middle' }), updatedAt: '2026-01-15T00:00:00.000Z' }
    const newer = { ...buildLocalIdea({ title: 'Newer' }), updatedAt: '2026-02-01T00:00:00.000Z' }
    await saveLocalIdea(middle)
    await saveLocalIdea(newer)
    await saveLocalIdea(older)
    expect((await listLocalIdeas()).map((row) => row.id)).toEqual([newer.id, middle.id, older.id])
    expect(await getLocalIdea('missing')).toBeNull()
    expect((await getLocalIdea(older.id))?.title).toBe('Older')

    const deleted = { ...older, pendingDelete: true }
    await saveLocalIdea(deleted)
    await restoreLocalIdea(older.id)
    expect((await getLocalIdea(older.id))?.pendingDelete).toBeUndefined()

    await restoreLocalIdea(newer.id)
    expect((await getLocalIdea(newer.id))?.pendingDelete).toBeUndefined()
    await restoreLocalIdea('missing')

    await deleteLocalIdea(older.id)
    expect(await getLocalIdea(older.id)).toBeNull()
  })

  it('builds new ideas and pending updates/deletes', () => {
    const local = buildLocalIdea({ content: '\n  First line\nSecond line', workspaceId: 'ws-1' })
    expect(local).toMatchObject({
      title: 'First line',
      content: '\n  First line\nSecond line',
      workspaceId: 'ws-1',
      summary: null,
      tags: [],
      isPinned: false,
      isLocked: false,
      isEncrypted: false,
      isPublic: false,
      localOnly: true,
      pendingAction: 'create',
      createdAt: timestampMatcher,
      updatedAt: timestampMatcher,
    })
    expect(buildLocalIdea({ content: '' }).title).toBe('Untitled')
    expect(buildLocalIdea({ title: '  Trimmed  ' }).title).toBe('Trimmed')
    expect(buildLocalIdea({ content: ['x'.repeat(300)].join('') }).title).toHaveLength(206)

    const existing = { ...local, localOnly: false, pendingAction: undefined } as never
    const updated = buildPendingIdeaUpdate(existing, {
      title: 'Changed',
      tags: ['a'],
      isPinned: true,
      isPublic: false,
    })
    expect(updated).toMatchObject({
      title: 'Changed',
      tags: ['a'],
      isPinned: true,
      isPublic: false,
      localOnly: true,
      pendingAction: 'update',
      pendingBaseUpdatedAt: local.updatedAt,
      pendingPatch: { title: 'Changed', tags: ['a'], isPinned: true, isPublic: false },
      updatedAt: timestampMatcher,
    })

    const localCreate = buildPendingIdeaUpdate(local, { title: 'Still creating' })
    expect(localCreate.pendingAction).toBe('create')
    expect(localCreate.pendingBaseUpdatedAt).toBeNull()

    const deleted = buildPendingIdeaDelete(local)
    expect(deleted).toMatchObject({
      pendingDelete: true,
      pendingBaseUpdatedAt: local.updatedAt,
      localOnly: true,
      updatedAt: timestampMatcher,
    })
  })
})

describe('local goal store', () => {
  it('lists sorted goals and supports save/get/delete/restore', async () => {
    const older = { ...buildLocalGoal({ title: 'Older' }), updatedAt: '2026-01-01' }
    const newer = { ...buildLocalGoal({ title: 'Newer' }), updatedAt: '2026-02-01' }
    await saveLocalGoal(older)
    await saveLocalGoal(newer)
    expect((await listLocalGoals()).map((row) => row.id)).toEqual([newer.id, older.id])
    expect(await getLocalGoal('missing')).toBeNull()
    await saveLocalGoal({ ...older, pendingDelete: true })
    await restoreLocalGoal(older.id)
    expect((await getLocalGoal(older.id))?.pendingDelete).toBeUndefined()
    await restoreLocalGoal('missing')
    await deleteLocalGoal(older.id)
    expect(await getLocalGoal(older.id)).toBeNull()
  })

  it('builds goals and pending updates/deletes', () => {
    const local = buildLocalGoal({
      title: `  ${'G'.repeat(300)}  `,
      description: 'D'.repeat(20_100),
      dueDate: '2026-12-01',
      workspaceId: 'ws-1',
      tags: ['x'],
      priority: 'high',
      status: 'in_progress',
    })
    expect(local.title).toHaveLength(206)
    expect(local.description).toHaveLength(20_000)
    expect(local).toMatchObject({
      status: 'in_progress',
      priority: 'high',
      dueDate: '2026-12-01',
      workspaceId: 'ws-1',
      tags: ['x'],
      completedAt: null,
      isPublic: false,
      isEncrypted: false,
      reminderEnabled: true,
      localOnly: true,
      pendingAction: 'create',
    })
    expect(buildLocalGoal({ title: 'Defaults' })).toMatchObject({
      title: 'Defaults',
      description: '',
      status: 'todo',
      priority: 'medium',
      dueDate: null,
      workspaceId: null,
      tags: [],
    })

    const existing = { ...local, localOnly: false, pendingAction: undefined } as never
    const updated = buildPendingGoalUpdate(existing, {
      title: 'Updated',
      reminderEnabled: false,
      status: 'done',
    })
    expect(updated).toMatchObject({
      title: 'Updated',
      reminderEnabled: false,
      pendingAction: 'update',
      reminderChanged: true,
      shareChanged: false,
      pendingPatch: { title: 'Updated', reminderEnabled: false, status: 'done' },
    })
    expect(buildPendingGoalUpdate(local, { title: 'Creating' }).pendingAction).toBe('create')

    const unchangedReminder = buildPendingGoalUpdate(
      { ...existing, reminderChanged: true } as never,
      { title: 'No reminder change' },
    )
    expect(unchangedReminder.reminderChanged).toBe(true)

    const withShare = buildPendingGoalUpdate(
      { ...existing, shareChanged: true } as never,
      { reminderEnabled: true },
      true,
    )
    expect(withShare.shareChanged).toBe(true)
    expect(withShare.reminderChanged).toBe(false)

    const deleted = buildPendingGoalDelete(local)
    expect(deleted).toMatchObject({ pendingDelete: true, pendingBaseUpdatedAt: local.updatedAt })
  })
})

describe('local event store', () => {
  it('lists sorted events and supports save/get/delete/restore', async () => {
    const later = { ...buildLocalEvent({ title: 'Later', startTime: '2026-02-01', endTime: '2026-02-02' }) }
    const middle = { ...buildLocalEvent({ title: 'Middle', startTime: '2026-01-15', endTime: '2026-01-16' }) }
    const earlier = { ...buildLocalEvent({ title: 'Earlier', startTime: '2026-01-01', endTime: '2026-01-02' }) }
    await saveLocalEvent(later)
    await saveLocalEvent(earlier)
    await saveLocalEvent(middle)
    expect((await listLocalEvents()).map((row) => row.id)).toEqual([earlier.id, middle.id, later.id])
    expect(await getLocalEvent('missing')).toBeNull()
    await saveLocalEvent({ ...earlier, pendingDelete: true })
    await restoreLocalEvent(earlier.id)
    expect((await getLocalEvent(earlier.id))?.pendingDelete).toBeUndefined()
    await restoreLocalEvent('missing')
    await deleteLocalEvent(earlier.id)
    expect(await getLocalEvent(earlier.id)).toBeNull()
  })

  it('builds events and pending updates/deletes', () => {
    const local = buildLocalEvent({
      title: `  ${'E'.repeat(300)}  `,
      description: 'D'.repeat(20_100),
      location: '  Room 1  ',
      meetingUrl: '  https://meet.test  ',
      startTime: '2026-01-01',
      endTime: '2026-01-02',
      isAllDay: true,
      isPublic: true,
      workspaceId: 'ws-1',
    })
    expect(local.title).toHaveLength(206)
    expect(local.description).toHaveLength(20_000)
    expect(local).toMatchObject({
      location: 'Room 1',
      meetingUrl: 'https://meet.test',
      isAllDay: true,
      isPublic: true,
      workspaceId: 'ws-1',
      status: null,
      reminderEnabled: true,
      localOnly: true,
      pendingAction: 'create',
    })
    expect(
      buildLocalEvent({ title: 'Default', startTime: 's', endTime: 'e' }),
    ).toMatchObject({
      title: 'Default',
      description: '',
      location: null,
      meetingUrl: null,
      isAllDay: false,
      isPublic: false,
      workspaceId: null,
    })

    const existing = { ...local, localOnly: false, pendingAction: undefined } as never
    const updated = buildPendingEventUpdate(existing, {
      title: 'Updated',
      reminderEnabled: false,
      isAllDay: false,
    })
    expect(updated).toMatchObject({
      title: 'Updated',
      reminderChanged: true,
      shareChanged: false,
      pendingAction: 'update',
      pendingPatch: { title: 'Updated', reminderEnabled: false, isAllDay: false },
    })
    expect(buildPendingEventUpdate(local, { title: 'Creating' }).pendingAction).toBe('create')
    expect(
      buildPendingEventUpdate(
        { ...existing, reminderChanged: true, shareChanged: true } as never,
        { title: 'Keep flags' },
      ),
    ).toMatchObject({ reminderChanged: true, shareChanged: true })
    expect(
      buildPendingEventUpdate({ ...existing } as never, { reminderEnabled: true }, true),
    ).toMatchObject({ reminderChanged: false, shareChanged: true })
    expect(buildPendingEventDelete(local)).toMatchObject({
      pendingDelete: true,
      pendingBaseUpdatedAt: local.updatedAt,
    })
  })
})

describe('local form store', () => {
  it('lists sorted forms and supports save/get/delete/restore', async () => {
    const older = { ...buildLocalForm({ title: 'Older', fields: [] }), updatedAt: '2026-01-01' }
    const newer = { ...buildLocalForm({ title: 'Newer', fields: [] }), updatedAt: '2026-02-01' }
    await saveLocalForm(older)
    await saveLocalForm(newer)
    expect((await listLocalForms()).map((row) => row.id)).toEqual([newer.id, older.id])
    expect(await getLocalForm('missing')).toBeNull()
    await saveLocalForm({ ...older, pendingDelete: true })
    await restoreLocalForm(older.id)
    expect((await getLocalForm(older.id))?.pendingDelete).toBeUndefined()
    await restoreLocalForm('missing')
    await deleteLocalForm(older.id)
    expect(await getLocalForm(older.id)).toBeNull()
  })

  it('builds forms and pending updates/deletes', () => {
    const local = buildLocalForm({
      title: `  ${'F'.repeat(300)}  `,
      description: 'D'.repeat(20_100),
      fields: ['Email', 'Name'],
      workspaceId: 'ws-1',
    })
    expect(local.title).toHaveLength(200)
    expect(local.description).toHaveLength(20_000)
    expect(local).toMatchObject({
      isPublished: false,
      isClosed: false,
      status: 'draft',
      workspaceId: 'ws-1',
      fieldCount: 2,
      responseCount: 0,
      fields: ['Email', 'Name'],
      localOnly: true,
      pendingAction: 'create',
    })
    expect(local.detailFields).toEqual([
      expect.objectContaining({ label: 'Email', type: 'text', required: false, options: [] }),
      expect.objectContaining({ label: 'Name', type: 'text', required: false, options: [] }),
    ])

    const detailFields = [
      { id: 'f1', label: 'Renamed', type: 'text' as const, required: true, options: [] },
    ]
    const existing = {
      ...local,
      localOnly: false,
      pendingAction: undefined,
      fields: local.detailFields ?? [],
    } as never
    const updated = buildPendingFormUpdate(existing, {
      title: 'Updated',
      detailFields,
    })
    expect(updated).toMatchObject({
      title: 'Updated',
      fields: ['Renamed'],
      detailFields,
      fieldCount: 1,
      shareChanged: false,
      pendingAction: 'update',
      pendingPatch: { title: 'Updated', detailFields },
    })
    expect(
      buildPendingFormUpdate(local, { isPublished: true }).pendingAction,
    ).toBe('create')
    expect(buildPendingFormUpdate(local, { isClosed: true }).shareChanged).toBe(true)
    expect(
      buildPendingFormUpdate({ ...existing, shareChanged: true } as never, { title: 'Keep' })
        .shareChanged,
    ).toBe(true)

    const deleted = buildPendingFormDelete(local)
    expect(deleted).toMatchObject({
      pendingDelete: true,
      fields: [],
      pendingBaseUpdatedAt: local.updatedAt,
    })
  })
})

describe('local flow store', () => {
  it('lists sorted flows and supports save/get/delete/restore', async () => {
    const older = { ...buildLocalFlow({ name: 'Older', kind: 'manual' }), updatedAt: '2026-01-01' }
    const newer = { ...buildLocalFlow({ name: 'Newer', kind: 'manual' }), updatedAt: '2026-02-01' }
    const undated = { ...buildLocalFlow({ name: 'Undated', kind: 'manual' }), updatedAt: undefined }
    await saveLocalFlow(older)
    await saveLocalFlow(newer)
    await saveLocalFlow(undated as never)
    const ordered = await listLocalFlows()
    expect(ordered[0].id).toBe(newer.id)
    expect(ordered[ordered.length - 1].id).toBe(undated.id)
    expect(await getLocalFlow('missing')).toBeNull()
    await saveLocalFlow({ ...older, pendingDelete: true })
    await restoreLocalFlow(older.id)
    expect((await getLocalFlow(older.id))?.pendingDelete).toBeUndefined()
    await restoreLocalFlow('missing')
    await deleteLocalFlow(older.id)
    expect(await getLocalFlow(older.id)).toBeNull()
  })

  it('orders flows with missing update timestamps', async () => {
    for (const flow of await listLocalFlows()) await deleteLocalFlow(flow.id)
    const first = { ...buildLocalFlow({ name: 'First', kind: 'manual' }), updatedAt: undefined }
    const second = { ...buildLocalFlow({ name: 'Second', kind: 'manual' }), updatedAt: undefined }
    await saveLocalFlow(first as never)
    await saveLocalFlow(second as never)
    expect(await listLocalFlows()).toHaveLength(2)
  })

  it('builds flows and pending updates/deletes', () => {
    const local = buildLocalFlow({
      name: `  ${'N'.repeat(300)}  `,
      description: 'D'.repeat(20_100),
      kind: 'trigger',
      workspaceId: 'ws-1',
    })
    expect(local.name).toHaveLength(200)
    expect(local.description).toHaveLength(20_000)
    expect(local).toMatchObject({
      workflowId: local.id,
      kind: 'trigger',
      workspaceId: 'ws-1',
      isPublic: false,
      reviewStatus: null,
      stepCount: 0,
      triggerCount: 0,
      installCount: 0,
      version: 1,
      localOnly: true,
      pendingAction: 'create',
    })
    expect(buildLocalFlow({ name: '   ', kind: 'manual' }).name).toBe('Untitled flow')

    const steps = [{ id: 's1', type: 'action' }] as never[]
    const triggers = [{ id: 't1', type: 'trigger' }, { id: 't2', type: 'trigger' }] as never[]
    const existing = {
      ...local,
      localOnly: false,
      pendingAction: undefined,
      steps: [],
      triggers: [],
    } as never
    const updated = buildPendingFlowUpdate(existing, {
      name: 'Updated',
      steps,
    })
    expect(updated).toMatchObject({
      name: 'Updated',
      stepCount: 1,
      triggerCount: 0,
      detailSteps: steps,
      detailTriggers: [],
      shareChanged: false,
      pendingAction: 'update',
      pendingPatch: { name: 'Updated', steps },
    })
    expect(
      buildPendingFlowUpdate({ ...local, steps: [], triggers: [] } as never, { isPublic: true, triggers, steps }).pendingAction,
    ).toBe('create')
    expect(
      buildPendingFlowUpdate({ ...existing, shareChanged: true } as never, { name: 'Keep' })
        .shareChanged,
    ).toBe(true)
    expect(
      buildPendingFlowUpdate({ ...existing } as never, { isPublic: false }).shareChanged,
    ).toBe(true)

    const deleted = buildPendingFlowDelete(local)
    expect(deleted).toMatchObject({
      pendingDelete: true,
      pendingBaseUpdatedAt: local.updatedAt,
    })
  })
})
