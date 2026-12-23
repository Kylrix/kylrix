// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({
  stores: new Map<string, Map<string, Record<string, unknown>>>(),
  cache: new Map<string, unknown[]>(),
  pending: new Map<string, { action: string }>(),
  enqueued: [] as Array<{ kind: string; id: string; action: string; extra: unknown }>,
  removedTrash: [] as Array<{ kind: string; id: string }>,
  markRead: vi.fn(),
  markAllRead: vi.fn(),
}))

function getMap(name: string) {
  let map = state.stores.get(name)
  if (!map) {
    map = new Map()
    state.stores.set(name, map)
  }
  return map
}

vi.mock('./store', () => ({
  createLocalStore: (name: string) => ({
    list: async () => [...getMap(name).values()],
    save: async (row: { id: string }) => {
      getMap(name).set(row.id, row as unknown as Record<string, unknown>)
    },
    remove: async (id: string) => {
      getMap(name).delete(id)
    },
  }),
  readCache: async (key: string) => (state.cache.get(key) ?? []) as never,
  writeCache: async (key: string, rows: unknown[]) => {
    state.cache.set(key, rows)
  },
}))

vi.mock('../local-first/queue', () => ({
  enqueuePending: async (kind: string, id: string, action: string, extra: unknown) => {
    state.enqueued.push({ kind, id, action, extra })
  },
  getPending: async (kind: string, id: string) => state.pending.get(`${kind}:${id}`) ?? null,
}))

vi.mock('../local-first/trash-cache', () => ({
  removeTrashCacheItem: async (kind: string, id: string) => {
    state.removedTrash.push({ kind, id })
  },
}))

vi.mock('../../server/notifications', () => ({
  markNotificationRead: state.markRead,
  markAllNotificationsRead: state.markAllRead,
}))

import {
  applyPendingReads,
  clearAllNotificationReads,
  flushPendingNotificationReads,
  getPendingNotificationReads,
  queueAllNotificationsRead,
  queueNotificationRead,
  settleNotificationRead,
} from './notification-reads'
import {
  flushPendingTrashRestores,
  listPendingTrashRestores,
  queueTrashRestore,
  settleTrashRestore,
} from './trash-restore-queue'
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
  buildLocalFlow,
  buildPendingFlowDelete,
  buildPendingFlowUpdate,
  deleteLocalFlow,
  getLocalFlow,
  listLocalFlows,
  restoreLocalFlow,
  saveLocalFlow,
} from './flow-store'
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
  buildLocalTotpItem,
  buildPendingTotpDelete,
  buildPendingTotpUpdate,
  deleteLocalTotpItem,
  listLocalTotpItems,
  restoreLocalTotpItem,
  saveLocalTotpItem,
} from './totp-store'
import {
  buildLocalVaultItem,
  buildPendingVaultDelete,
  buildPendingVaultUpdate,
  deleteLocalVaultItem,
  listLocalVaultItems,
  saveLocalVaultItem,
  vaultFieldsFromRow,
} from './vault-store'
import {
  buildLocalAgentCheckpoint,
  buildLocalAgentMessage,
  buildLocalAgentSession,
  buildPendingAgentDelete,
  buildPendingAgentUpdate,
  deleteLocalAgentCheckpoint,
  deleteLocalAgentMessage,
  deleteLocalAgentSession,
  getLocalAgentSession,
  listLocalAgentCheckpoints,
  listLocalAgentMessages,
  listLocalAgentSessions,
  listPendingAgentCheckpoints,
  listPendingAgentMessages,
  restoreLocalAgentSession,
  saveLocalAgentCheckpoint,
  saveLocalAgentMessage,
  saveLocalAgentSession,
} from './agent-store'

beforeEach(() => {
  state.stores.clear()
  state.cache.clear()
  state.pending.clear()
  state.enqueued = []
  state.removedTrash = []
  state.markRead.mockReset()
  state.markAllRead.mockReset()
})

describe('notification-reads', () => {
  it('queues, dedupes and settles individual reads', async () => {
    expect(await getPendingNotificationReads()).toEqual({ ids: [], all: false })
    await queueNotificationRead('n1')
    await queueNotificationRead('n1')
    await queueNotificationRead('n2')
    expect(await getPendingNotificationReads()).toEqual({ ids: ['n1', 'n2'], all: false })
    await settleNotificationRead('missing')
    await settleNotificationRead('n1')
    expect(await getPendingNotificationReads()).toEqual({ ids: ['n2'], all: false })
    await clearAllNotificationReads()
    expect(await getPendingNotificationReads()).toEqual({ ids: [], all: false })
  })

  it('applies pending reads to items', () => {
    const items = [
      { id: 'a', isRead: true },
      { id: 'b', isRead: false },
    ]
    expect(applyPendingReads(items, { ids: [], all: false })).toBe(items)
    const byId = applyPendingReads(items, { ids: ['b'], all: false })
    expect(byId[1]).not.toBe(items[1])
    expect(byId[1]?.isRead).toBe(true)
    const allRead = applyPendingReads(items, { ids: [], all: true })
    expect(allRead[0]).toBe(items[0])
    expect(allRead[1]?.isRead).toBe(true)
  })

  it('flushes individual reads and keeps failures queued', async () => {
    await queueAllNotificationsRead()
    await queueNotificationRead('ignored')
    expect(await getPendingNotificationReads()).toEqual({ ids: [], all: true })
    await settleNotificationRead('ignored')
    expect(await getPendingNotificationReads()).toEqual({ ids: [], all: true })
    state.markAllRead.mockRejectedValueOnce(new Error('offline'))
    await flushPendingNotificationReads()
    expect(await getPendingNotificationReads()).toEqual({ ids: [], all: true })
    state.markAllRead.mockResolvedValueOnce(undefined)
    await flushPendingNotificationReads()
    expect(await getPendingNotificationReads()).toEqual({ ids: [], all: false })

    await queueNotificationRead('ok')
    await queueNotificationRead('bad')
    state.markRead.mockImplementation(async ({ data }: { data: { id: string } }) => {
      if (data.id === 'bad') throw new Error('fail')
    })
    await flushPendingNotificationReads()
    expect(await getPendingNotificationReads()).toEqual({ ids: ['bad'], all: false })

    state.markRead.mockRejectedValue(new Error('still down'))
    await flushPendingNotificationReads()
    expect(await getPendingNotificationReads()).toEqual({ ids: ['bad'], all: false })

    state.markRead.mockResolvedValue(undefined)
    await flushPendingNotificationReads()
    expect(await getPendingNotificationReads()).toEqual({ ids: [], all: false })
    await flushPendingNotificationReads()
  })
})

describe('trash-restore-queue', () => {
  it('queues, settles and flushes pending restores', async () => {
    expect(await listPendingTrashRestores()).toEqual([])
    await queueTrashRestore('note', 'del-1')
    await queueTrashRestore('goal', 'del-2', '2026-01-01T00:00:00.000Z')
    expect(state.enqueued).toHaveLength(2)
    expect(state.enqueued[1]?.extra).toEqual({ expectedUpdatedAt: '2026-01-01T00:00:00.000Z' })
    expect(await listPendingTrashRestores()).toEqual([])

    state.cache.set('trash-restores', [
      { kind: 'note', trashId: 'del-1' },
      { kind: 'task', trashId: 'del-2' },
      { kind: 'goal', trashId: 'del-3' },
    ])
    state.pending.set('note:del-1', { action: 'restore' })
    state.pending.set('task:del-2', { action: 'delete' })
    state.pending.set('goal:del-3', { action: 'restore' })
    const changed = vi.fn()
    window.addEventListener('kylrix:trash-changed', changed)
    const migrated = await flushPendingTrashRestores()
    window.removeEventListener('kylrix:trash-changed', changed)
    expect(migrated).toBe(3)
    expect(changed).toHaveBeenCalledTimes(3)
    expect(state.enqueued.some((row) => row.id === 'del-2' && row.action === 'restore')).toBe(true)
    expect(state.removedTrash).toHaveLength(3)
    expect(state.cache.get('trash-restores')).toEqual([])

    state.cache.set('trash-restores', [])
    expect(await flushPendingTrashRestores()).toBe(0)
  })

  it('keeps failing restores queued', async () => {
    state.cache.set('trash-restores', [{ kind: 'note', trashId: 'bad' }])
    state.pending.set('note:bad', { action: 'restore' })
    const original = state.removedTrash.length
    const warn = vi.spyOn(console, 'error').mockImplementation(() => {})
    const queueMock = vi.mocked(await import('../local-first/queue'))
    const spy = vi.spyOn(queueMock, 'getPending')
    spy.mockRejectedValueOnce(new Error('corrupt'))
    expect(await flushPendingTrashRestores()).toBe(0)
    expect(state.removedTrash).toHaveLength(original)
    expect(state.cache.get('trash-restores')).toEqual([{ kind: 'note', trashId: 'bad' }])
    spy.mockRestore()
    warn.mockRestore()
  })

  it('ignores settling missing entries', async () => {
    await settleTrashRestore('note', 'none')
    expect(state.cache.has('trash-restores')).toBe(false)
  })
})

describe('idea store', () => {
  it('builds, lists, updates, deletes and restores ideas', async () => {
    const built = buildLocalIdea({ content: 'First line\nsecond', workspaceId: 'ws-1' })
    expect(built).toMatchObject({
      title: 'First line',
      content: 'First line\nsecond',
      workspaceId: 'ws-1',
      pendingAction: 'create',
      localOnly: true,
    })
    expect(buildLocalIdea({ title: '  Title  ' }).title).toBe('Title')
    expect(buildLocalIdea({ title: '', content: '   ' }).title).toBe('Untitled')
    expect(buildLocalIdea({ title: '', content: 'x'.repeat(300) }).title).toHaveLength(206)

    built.updatedAt = '2026-01-01T00:00:00.000Z'
    const newer = buildLocalIdea({ title: 'Newer' })
    newer.updatedAt = '2026-02-01T00:00:00.000Z'
    await saveLocalIdea(built)
    await saveLocalIdea(newer)
    expect((await listLocalIdeas()).map((row) => row.id)).toEqual([newer.id, built.id])
    expect(await getLocalIdea(built.id)).toEqual(built)
    expect(await getLocalIdea('missing')).toBeNull()

    const updatedFromCreate = buildPendingIdeaUpdate(built, { title: 'Updated' })
    expect(updatedFromCreate.pendingAction).toBe('create')
    expect(updatedFromCreate.pendingPatch).toEqual({ title: 'Updated' })
    const updatedFromRemote = buildPendingIdeaUpdate(
      { ...built, localOnly: false, pendingAction: undefined, title: 'X' },
      { content: 'C' },
    )
    expect(updatedFromRemote.pendingAction).toBe('update')

    const deleted = buildPendingIdeaDelete(updatedFromCreate)
    expect(deleted).toMatchObject({ localOnly: true, pendingDelete: true, pendingBaseUpdatedAt: null })
    await saveLocalIdea(deleted)
    await restoreLocalIdea('missing')
    const remote = { ...built, id: 'remote', localOnly: false, pendingAction: undefined as never }
    await saveLocalIdea({ ...remote, pendingDelete: true, updatedAt: '2026-03-01T00:00:00.000Z' })
    await restoreLocalIdea('remote')
    expect((await getLocalIdea('remote'))?.pendingDelete).toBeUndefined()
    await restoreLocalIdea(deleted.id)
    expect((await getLocalIdea(deleted.id))?.pendingDelete).toBeUndefined()
    await deleteLocalIdea(newer.id)
    expect(await getLocalIdea(newer.id)).toBeNull()
  })
})

describe('event store', () => {
  it('builds, sorts, updates, deletes and restores events', async () => {
    const event = buildLocalEvent({
      title: '  Meeting  ',
      description: 'Desc',
      location: ' Room ',
      meetingUrl: ' https://meet.test ',
      startTime: '2026-02-01T10:00:00.000Z',
      endTime: '2026-02-01T11:00:00.000Z',
      workspaceId: 'ws',
    })
    expect(event).toMatchObject({
      title: 'Meeting',
      location: 'Room',
      meetingUrl: 'https://meet.test',
      isAllDay: false,
      isPublic: false,
      reminderEnabled: true,
      pendingAction: 'create',
    })
    expect(buildLocalEvent({ title: 'T', startTime: 'a', endTime: 'b', location: ' ', meetingUrl: ' ', isAllDay: true, isPublic: true })).toMatchObject({ location: null, meetingUrl: null, isAllDay: true, isPublic: true })

    const earlier = buildLocalEvent({ title: 'Earlier', startTime: '2026-01-01T00:00:00.000Z', endTime: '2026-01-01T01:00:00.000Z' })
    await saveLocalEvent(event)
    await saveLocalEvent(earlier)
    expect((await listLocalEvents()).map((row) => row.id)).toEqual([earlier.id, event.id])
    expect(await getLocalEvent(event.id)).toEqual(event)
    expect(await getLocalEvent('missing')).toBeNull()

    const updated = buildPendingEventUpdate(event, { reminderEnabled: false, title: 'Changed' }, true)
    expect(updated).toMatchObject({ pendingAction: 'create', reminderChanged: true, shareChanged: true, pendingPatch: { reminderEnabled: false, title: 'Changed' } })
    const unchangedReminder = buildPendingEventUpdate(
      { ...event, localOnly: false, pendingAction: undefined, reminderChanged: true } as never,
      { title: 'No reminder patch' },
    )
    expect(unchangedReminder.reminderChanged).toBe(true)
    expect(unchangedReminder.pendingAction).toBe('update')
    const reminderSame = buildPendingEventUpdate(
      { ...event, localOnly: false, pendingAction: undefined },
      { reminderEnabled: true },
    )
    expect(reminderSame.reminderChanged).toBe(false)

    const deleted = buildPendingEventDelete(event)
    expect(deleted.pendingBaseUpdatedAt).toBe(event.updatedAt)
    await saveLocalEvent(deleted)
    await restoreLocalEvent('missing')
    await restoreLocalEvent(event.id)
    expect((await getLocalEvent(event.id))?.pendingDelete).toBeUndefined()
    await restoreLocalEvent(earlier.id)
    await deleteLocalEvent(event.id)
    expect(await getLocalEvent(event.id)).toBeNull()
  })
})

describe('goal store', () => {
  it('builds, sorts, updates, deletes and restores goals', async () => {
    const goal = buildLocalGoal({ title: '  Ship  ', workspaceId: 'ws', tags: ['a'] })
    expect(goal).toMatchObject({ title: 'Ship', status: 'todo', priority: 'medium', dueDate: null, workspaceId: 'ws', tags: ['a'], pendingAction: 'create' })
    const older = buildLocalGoal({ title: 'Older', status: 'done', priority: 'high', workspaceId: 'ignored' })
    older.updatedAt = '2026-01-01T00:00:00.000Z'
    await saveLocalGoal(goal)
    await saveLocalGoal(older)
    expect((await listLocalGoals()).map((row) => row.id)).toEqual([goal.id, older.id])
    expect(await getLocalGoal(goal.id)).toEqual(goal)
    expect(await getLocalGoal('x')).toBeNull()

    expect(buildPendingGoalUpdate(goal, { reminderEnabled: false }, true)).toMatchObject({ pendingAction: 'create', reminderChanged: true, shareChanged: true })
    expect(buildPendingGoalUpdate({ ...goal, localOnly: false, pendingAction: undefined, reminderChanged: true } as never, { title: 'x' })).toMatchObject({ pendingAction: 'update', reminderChanged: true })
    expect(buildPendingGoalUpdate({ ...goal, localOnly: false, pendingAction: undefined }, { reminderEnabled: true }).reminderChanged).toBe(false)

    await saveLocalGoal(buildPendingGoalDelete(goal))
    await restoreLocalGoal('missing')
    await restoreLocalGoal(goal.id)
    expect((await getLocalGoal(goal.id))?.pendingDelete).toBeUndefined()
    await restoreLocalGoal(older.id)
    await deleteLocalGoal(goal.id)
    expect(await getLocalGoal(goal.id)).toBeNull()
  })
})

describe('flow store', () => {
  it('builds, sorts, updates, deletes and restores flows', async () => {
    const flow = buildLocalFlow({ name: '  Flow  ', kind: 'manual', workspaceId: 'ws' })
    expect(flow).toMatchObject({ name: 'Flow', kind: 'manual', workspaceId: 'ws', workflowId: flow.id, pendingAction: 'create' })
    expect(buildLocalFlow({ name: '  ', kind: 'manual' }).name).toBe('Untitled flow')
    const older = buildLocalFlow({ name: 'Old', kind: 'manual' })
    older.updatedAt = '2020-01-01T00:00:00.000Z'
    await saveLocalFlow(flow)
    await saveLocalFlow(older)
    expect((await listLocalFlows()).map((row) => row.id)).toEqual([flow.id, older.id])
    expect(await getLocalFlow(flow.id)).toEqual(flow)
    expect(await getLocalFlow('missing')).toBeNull()

    const detail = { ...flow, steps: [{ id: 's1' }], triggers: [{ id: 't1' }] } as never
    const updated = buildPendingFlowUpdate(detail, { name: 'New', steps: [{ id: 's2' }, { id: 's3' }], isPublic: true })
    expect(updated).toMatchObject({ stepCount: 2, triggerCount: 1, detailSteps: [{ id: 's2' }, { id: 's3' }], detailTriggers: [{ id: 't1' }], pendingAction: 'create', shareChanged: true })
    const remoteUpdate = buildPendingFlowUpdate(
      { ...detail, localOnly: false, pendingAction: undefined, shareChanged: true } as never,
      {},
    )
    expect(remoteUpdate).toMatchObject({ pendingAction: 'update', shareChanged: true, stepCount: 1, triggerCount: 1 })

    const deleted = buildPendingFlowDelete(detail)
    await saveLocalFlow(deleted)
    await restoreLocalFlow('missing')
    await restoreLocalFlow(flow.id)
    expect((await getLocalFlow(flow.id))?.pendingDelete).toBeUndefined()
    await restoreLocalFlow(older.id)
    await deleteLocalFlow(flow.id)
    expect(await getLocalFlow(flow.id)).toBeNull()
  })
})

describe('form store', () => {
  it('builds, sorts, updates, deletes and restores forms', async () => {
    const form = buildLocalForm({ title: '  Feedback  ', fields: ['Name', 'Email'], workspaceId: 'ws' })
    expect(form).toMatchObject({ title: 'Feedback', fields: ['Name', 'Email'], fieldCount: 2, responseCount: 0, status: 'draft', pendingAction: 'create' })
    expect(form.detailFields?.map((field) => field.label)).toEqual(['Name', 'Email'])
    const older = buildLocalForm({ title: 'Old', fields: [] })
    older.updatedAt = '2020-01-01T00:00:00.000Z'
    await saveLocalForm(form)
    await saveLocalForm(older)
    expect((await listLocalForms()).map((row) => row.id)).toEqual([form.id, older.id])
    expect(await getLocalForm(form.id)).toEqual(form)
    expect(await getLocalForm('missing')).toBeNull()

    const fields = [{ id: 'f1', label: 'Question', type: 'text', required: true, options: [] }]
    expect(buildPendingFormUpdate({ ...form, detailFields: form.detailFields } as never, { detailFields: fields, isPublished: true })).toMatchObject({ fields: ['Question'], fieldCount: 1, detailFields: fields, pendingAction: 'create', shareChanged: true })
    expect(buildPendingFormUpdate(
      { ...form, fields: form.detailFields, detailFields: form.detailFields, localOnly: false, pendingAction: undefined, shareChanged: true } as never,
      {},
    )).toMatchObject({ pendingAction: 'update', shareChanged: true, fields: ['Name', 'Email'] })

    await saveLocalForm(buildPendingFormDelete(form))
    await restoreLocalForm('missing')
    await restoreLocalForm(form.id)
    expect((await getLocalForm(form.id))?.pendingDelete).toBeUndefined()
    await restoreLocalForm(older.id)
    await deleteLocalForm(form.id)
    expect(await getLocalForm(form.id)).toBeNull()
  })
})

describe('totp store', () => {
  it('builds, sorts, updates, deletes and restores totp items', async () => {
    const item = buildLocalTotpItem({
      issuer: 'Issuer',
      accountName: 'acct',
      encryptedSecret: 'enc',
      dek: 'dek',
      url: 'otpauth://x',
      workspaceId: 'ws',
    })
    expect(item).toMatchObject({ account: 'Issuer', pendingAccount: 'Issuer', pendingMetadata: null, algorithm: 'SHA1', digits: 6, period: 30, pendingKind: 'create' })
    expect(buildLocalTotpItem({ issuer: null, accountName: null, encryptedSecret: 'e', dek: null, pendingAccount: 'Custom', metadata: 'm', algorithm: 'SHA256', digits: 8, period: 60 }).account).toBe('Custom')
    expect(buildLocalTotpItem({ id: 'fixed', issuer: null, accountName: 'acct', encryptedSecret: 'e', dek: null }).account).toBe('acct')
    expect(buildLocalTotpItem({ issuer: null, accountName: null, encryptedSecret: 'e', dek: null }).account).toBe('Authenticator')

    const older = { ...item, id: 'old', createdAt: '2020-01-01T00:00:00.000Z' }
    await saveLocalTotpItem(item)
    await saveLocalTotpItem(older)
    expect((await listLocalTotpItems()).map((row) => row.id)).toEqual([item.id, 'old'])

    expect(buildPendingTotpUpdate(item, { account: 'New', isPublic: true, pendingMetadata: 'meta' })).toMatchObject({ pendingKind: 'create', pendingAccount: 'New', pendingMetadata: 'meta', shareChanged: true })
    expect(buildPendingTotpUpdate({ ...item, localOnly: false, pendingKind: 'update', pendingMetadata: 'old', pendingAccount: 'old', shareChanged: true } as never, { issuer: 'Iss', shareChanged: false })).toMatchObject({ pendingKind: 'update', pendingAccount: 'Iss', pendingMetadata: 'old', shareChanged: false })
    expect(buildPendingTotpUpdate({ ...item, localOnly: false, pendingKind: 'update' } as never, {}).pendingAccount).toBe('Issuer')
    expect(buildPendingTotpUpdate({ ...item, localOnly: false, pendingKind: 'update' } as never, {}).shareChanged).toBe(false)

    await saveLocalTotpItem(buildPendingTotpDelete(item))
    await restoreLocalTotpItem('missing')
    await restoreLocalTotpItem(item.id)
    expect((await listLocalTotpItems()).find((row) => row.id === item.id)?.pendingKind).toBeUndefined()
    await restoreLocalTotpItem('old')
    await deleteLocalTotpItem(item.id)
    expect((await listLocalTotpItems()).some((row) => row.id === item.id)).toBe(false)
  })
})

describe('vault store', () => {
  it('builds, maps fields, updates, deletes and restores vault items', async () => {
    const baseRow = {
      username: 'u',
      password: 'p',
      url: 'url',
      notes: 'n',
      customFields: '[]',
      cardNumber: '4111',
      cardholderName: 'Name',
      cardExpiry: '12/30',
      cardCVV: '123',
      cardPIN: '0000',
    }
    expect(vaultFieldsFromRow(baseRow as never)).toEqual(baseRow)

    const item = buildLocalVaultItem({ type: 'login', name: 'Site', fields: { username: 'u', password: 'p' }, metadata: 'meta', workspaceId: 'ws' })
    expect(item).toMatchObject({ type: 'login', itemType: 'login', storageVersion: 2, username: 'u', password: 'p', url: null, pendingKind: 'create', pendingType: 'login', pendingMetadata: 'meta' })
    expect(buildLocalVaultItem({ id: 'fixed', type: 'note', name: 'N', fields: {}, pendingKind: 'update' }).pendingKind).toBe('update')

    const older = { ...item, id: 'old', updatedAt: '2020-01-01T00:00:00.000Z' }
    await saveLocalVaultItem(item)
    await saveLocalVaultItem(older)
    expect((await listLocalVaultItems()).map((row) => row.id)).toEqual([item.id, 'old'])

    expect(buildPendingVaultUpdate(item, { name: 'New', isPublic: true, pendingMetadata: 'm2', pendingType: 'card' })).toMatchObject({ pendingKind: 'create', pendingType: 'card', pendingMetadata: 'm2', shareChanged: true })
    expect(buildPendingVaultUpdate({ ...item, localOnly: false, pendingKind: 'update', pendingMetadata: 'old', pendingType: 'login', shareChanged: true } as never, { type: 'note', shareChanged: false })).toMatchObject({ pendingKind: 'update', pendingType: 'note', pendingMetadata: 'old', shareChanged: false })
    expect(buildPendingVaultUpdate({ ...item, localOnly: false, pendingKind: 'update', itemType: 'login' } as never, {}).pendingType).toBe('login')
    expect(buildPendingVaultUpdate({ ...item, localOnly: false, pendingKind: 'update' } as never, {}).shareChanged).toBe(false)

    await saveLocalVaultItem(buildPendingVaultDelete(item))
    await deleteLocalVaultItem(item.id)
    expect((await listLocalVaultItems()).some((row) => row.id === item.id)).toBe(false)
  })
})

describe('agent store', () => {
  it('builds, lists and mutates sessions, messages and checkpoints', async () => {
    const session = buildLocalAgentSession({ title: '  Help  ', workspaceId: 'ws' })
    expect(session).toMatchObject({ title: 'Help', harness: 'kylrix', status: 'active', workspaceId: 'ws', pendingAction: 'create' })
    expect(buildLocalAgentSession({}).title).toBe('New session')
    const older = buildLocalAgentSession({ title: 'Old' })
    older.updatedAt = '2020-01-01T00:00:00.000Z'
    await saveLocalAgentSession(session)
    await saveLocalAgentSession(older)
    expect((await listLocalAgentSessions()).map((row) => row.id)).toEqual([session.id, older.id])
    expect(await getLocalAgentSession(session.id)).toEqual(session)
    expect(await getLocalAgentSession('missing')).toBeNull()

    expect(buildPendingAgentUpdate(session, { title: 'New', isPublic: true })).toMatchObject({ pendingAction: 'create', shareChanged: true, pendingPatch: { title: 'New', isPublic: true } })
    expect(buildPendingAgentUpdate({ ...session, pendingAction: 'update', localOnly: false } as never, { title: 'Again' })).toMatchObject({ pendingAction: 'update', shareChanged: false })
    await saveLocalAgentSession(buildPendingAgentDelete(session))
    await restoreLocalAgentSession('missing')
    await restoreLocalAgentSession(session.id)
    expect((await getLocalAgentSession(session.id))?.pendingDelete).toBeUndefined()
    await restoreLocalAgentSession(older.id)
    await deleteLocalAgentSession(session.id)
    expect(await getLocalAgentSession(session.id)).toBeNull()

    const message = buildLocalAgentMessage('s1', 'hello')
    const message2 = buildLocalAgentMessage('s1', 'later')
    message2.createdAt = '2020-01-01T00:00:00.000Z'
    const other = { ...buildLocalAgentMessage('s2', 'other'), pendingSend: false }
    await saveLocalAgentMessage(message)
    await saveLocalAgentMessage(message2)
    await saveLocalAgentMessage(other)
    expect((await listLocalAgentMessages('s1')).map((row) => row.id)).toEqual([message2.id, message.id])
    expect((await listPendingAgentMessages()).map((row) => row.id).sort()).toEqual([message.id, message2.id].sort())
    await deleteLocalAgentMessage(other.id)
    expect((await listLocalAgentMessages('s2')).length).toBe(0)

    const checkpoint = buildLocalAgentCheckpoint('s1', { summary: '  Did work  ', next: '  next  ', kind: 'note' })
    expect(checkpoint).toMatchObject({ summary: 'Did work', next: 'next' })
    const checkpoint2 = buildLocalAgentCheckpoint('s1', { summary: 'Earlier', kind: 'note' })
    checkpoint2.createdAt = '2020-01-01T00:00:00.000Z'
    const otherCheckpoint = buildLocalAgentCheckpoint('s2', { summary: 'Other', next: '  ', kind: 'note' })
    expect(otherCheckpoint.next).toBeUndefined()
    await saveLocalAgentCheckpoint(checkpoint)
    await saveLocalAgentCheckpoint(checkpoint2)
    await saveLocalAgentCheckpoint(otherCheckpoint)
    expect((await listLocalAgentCheckpoints('s1')).map((row) => row.id)).toEqual([checkpoint2.id, checkpoint.id])
    expect((await listPendingAgentCheckpoints()).length).toBe(3)
    await deleteLocalAgentCheckpoint(otherCheckpoint.id)
    expect((await listPendingAgentCheckpoints()).length).toBe(2)
  })
})
