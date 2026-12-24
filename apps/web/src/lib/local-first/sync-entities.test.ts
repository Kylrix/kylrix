// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => {
  const state = {
    pending: [] as Array<Record<string, unknown>>,
    local: new Map<string, Map<string, Record<string, unknown>>>(),
    caches: new Map<string, Array<Record<string, unknown>>>(),
    online: true,
    failGetLocal: false,
    failListLocal: false,
    failReadCache: false,
    failListPending: false,
    failAgentMessages: false,
    failAgentCheckpoints: false,
  }
  const fns: Record<string, ReturnType<typeof vi.fn>> = {
    ackPending: vi.fn(),
    enqueuePending: vi.fn(),
    enqueuePendingMove: vi.fn(),
    listPending: vi.fn(),
    updatePending: vi.fn(),
    getLocalRow: vi.fn(),
    listLocalRows: vi.fn(),
    removeLocalRow: vi.fn(),
    saveLocalRow: vi.fn(),
    invalidateCacheFreshness: vi.fn(),
    readCache: vi.fn(),
    writeCache: vi.fn(),
    putVaultCacheRow: vi.fn(),
    putVaultTotpCacheRow: vi.fn(),
    removeVaultCacheRow: vi.fn(),
    removeVaultTotpCacheRow: vi.fn(),
    createGoal: vi.fn(),
    deleteGoal: vi.fn(),
    setGoalPublic: vi.fn(),
    setGoalReminderEnabled: vi.fn(),
    updateGoal: vi.fn(),
    createIdea: vi.fn(),
    deleteIdea: vi.fn(),
    updateIdea: vi.fn(),
    createEvent: vi.fn(),
    deleteEvent: vi.fn(),
    setEventPublic: vi.fn(),
    setEventReminderEnabled: vi.fn(),
    updateEvent: vi.fn(),
    createForm: vi.fn(),
    deleteForm: vi.fn(),
    setFormClosed: vi.fn(),
    setFormPublished: vi.fn(),
    updateForm: vi.fn(),
    createFlow: vi.fn(),
    deleteFlow: vi.fn(),
    setFlowPublic: vi.fn(),
    updateFlow: vi.fn(),
    createTotpSecret: vi.fn(),
    createVaultSecret: vi.fn(),
    deleteTotpSecret: vi.fn(),
    deleteVaultSecret: vi.fn(),
    setTotpSecretPublic: vi.fn(),
    setVaultSecretPublic: vi.fn(),
    updateTotpSecret: vi.fn(),
    updateVaultSecret: vi.fn(),
    removeTrashCacheItem: vi.fn(),
    upsertTrashCacheItem: vi.fn(),
    vaultFieldsFromRow: vi.fn(),
    addAgentCheckpoint: vi.fn(),
    createAgentSession: vi.fn(),
    deleteAgentSession: vi.fn(),
    runAgentTurn: vi.fn(),
    setAgentSessionPublic: vi.fn(),
    updateAgentSession: vi.fn(),
    deleteLocalAgentCheckpoint: vi.fn(),
    deleteLocalAgentMessage: vi.fn(),
    listPendingAgentCheckpoints: vi.fn(),
    listPendingAgentMessages: vi.fn(),
    moveObjectToWorkspace: vi.fn(),
    restoreTrashItem: vi.fn(),
    finalizeWorkspaceMoveLocally: vi.fn(),
    hasNonMovePending: vi.fn(),
    compareMergePreference: vi.fn(),
    rowVersion: vi.fn(),
    trashItemFromLocalRow: vi.fn(),
  }
  return { state, ...fns }
})

vi.mock('./queue', () => ({
  ackPending: mocks.ackPending,
  enqueuePending: mocks.enqueuePending,
  enqueuePendingMove: mocks.enqueuePendingMove,
  listPending: mocks.listPending,
  pendingKey: (kind: string, id: string) => `${kind}:${id}`,
  pendingMoveKey: (kind: string, id: string) => `move:${kind}:${id}`,
  updatePending: mocks.updatePending,
}))

vi.mock('./registry', () => ({
  CACHE_BY_KIND: {
    goal: 'goals',
    idea: 'ideas',
    event: 'events',
    form: 'forms',
    flow: 'flows',
    vault: 'vault:secrets',
    totp: 'vault:totp',
    agent: 'agent-sessions',
  },
  getLocalRow: mocks.getLocalRow,
  isPendingRow: (row: Record<string, unknown>) =>
    Boolean(
      row.pendingAction ||
        row.pendingDelete ||
        row.pendingKind ||
        row.pendingSend ||
        row.pendingMove,
    ),
  listLocalRows: mocks.listLocalRows,
  removeLocalRow: mocks.removeLocalRow,
  saveLocalRow: mocks.saveLocalRow,
  stripLocalMarkers: (row: Record<string, unknown>) => {
    const copy = { ...row }
    for (const key of [
      'localOnly',
      'pendingAction',
      'pendingDelete',
      'pendingKind',
      'pendingType',
      'pendingMetadata',
      'pendingAccount',
      'pendingBaseUpdatedAt',
      'pendingPatch',
      'pendingSend',
      'shareChanged',
      'pendingMove',
      'pendingMoveSource',
      'pendingMoveTarget',
    ]) {
      delete copy[key]
    }
    return copy
  },
}))

vi.mock('../offline/store', () => ({
  invalidateCacheFreshness: mocks.invalidateCacheFreshness,
  readCache: mocks.readCache,
  writeCache: mocks.writeCache,
}))

vi.mock('./vault-cache', () => ({
  putVaultCacheRow: mocks.putVaultCacheRow,
  putVaultTotpCacheRow: mocks.putVaultTotpCacheRow,
  removeVaultCacheRow: mocks.removeVaultCacheRow,
  removeVaultTotpCacheRow: mocks.removeVaultTotpCacheRow,
}))

vi.mock('../../server/goals', () => ({
  createGoal: mocks.createGoal,
  deleteGoal: mocks.deleteGoal,
  setGoalPublic: mocks.setGoalPublic,
  setGoalReminderEnabled: mocks.setGoalReminderEnabled,
  updateGoal: mocks.updateGoal,
}))
vi.mock('../../server/ideas', () => ({
  createIdea: mocks.createIdea,
  deleteIdea: mocks.deleteIdea,
  updateIdea: mocks.updateIdea,
}))
vi.mock('../../server/events', () => ({
  createEvent: mocks.createEvent,
  deleteEvent: mocks.deleteEvent,
  setEventPublic: mocks.setEventPublic,
  setEventReminderEnabled: mocks.setEventReminderEnabled,
  updateEvent: mocks.updateEvent,
}))
vi.mock('../../server/forms', () => ({
  createForm: mocks.createForm,
  deleteForm: mocks.deleteForm,
  setFormClosed: mocks.setFormClosed,
  setFormPublished: mocks.setFormPublished,
  updateForm: mocks.updateForm,
}))
vi.mock('../../server/flows', () => ({
  createFlow: mocks.createFlow,
  deleteFlow: mocks.deleteFlow,
  setFlowPublic: mocks.setFlowPublic,
  updateFlow: mocks.updateFlow,
}))
vi.mock('../../server/vault', () => ({
  createTotpSecret: mocks.createTotpSecret,
  createVaultSecret: mocks.createVaultSecret,
  deleteTotpSecret: mocks.deleteTotpSecret,
  deleteVaultSecret: mocks.deleteVaultSecret,
  setTotpSecretPublic: mocks.setTotpSecretPublic,
  setVaultSecretPublic: mocks.setVaultSecretPublic,
  updateTotpSecret: mocks.updateTotpSecret,
  updateVaultSecret: mocks.updateVaultSecret,
}))
vi.mock('./trash-cache', () => ({
  removeTrashCacheItem: mocks.removeTrashCacheItem,
  isTrashableKind: (kind: string) =>
    ['idea', 'goal', 'event', 'form', 'flow', 'vault', 'totp', 'agent'].includes(kind),
  trashItemFromLocalRow: mocks.trashItemFromLocalRow,
  upsertTrashCacheItem: mocks.upsertTrashCacheItem,
}))
vi.mock('../offline/vault-store', () => ({
  vaultFieldsFromRow: mocks.vaultFieldsFromRow,
}))
vi.mock('../../server/agents', () => ({
  addAgentCheckpoint: mocks.addAgentCheckpoint,
  createAgentSession: mocks.createAgentSession,
  deleteAgentSession: mocks.deleteAgentSession,
  runAgentTurn: mocks.runAgentTurn,
  setAgentSessionPublic: mocks.setAgentSessionPublic,
  updateAgentSession: mocks.updateAgentSession,
}))
vi.mock('../offline/agent-store', () => ({
  deleteLocalAgentCheckpoint: mocks.deleteLocalAgentCheckpoint,
  deleteLocalAgentMessage: mocks.deleteLocalAgentMessage,
  listPendingAgentCheckpoints: mocks.listPendingAgentCheckpoints,
  listPendingAgentMessages: mocks.listPendingAgentMessages,
}))
vi.mock('./merge', () => ({
  compareMergePreference: mocks.compareMergePreference,
  rowVersion: mocks.rowVersion,
}))
vi.mock('../../server/move', () => ({
  moveObjectToWorkspace: mocks.moveObjectToWorkspace,
}))
vi.mock('../../server/trash', () => ({
  restoreTrashItem: mocks.restoreTrashItem,
}))
vi.mock('./move', () => ({
  finalizeWorkspaceMoveLocally: mocks.finalizeWorkspaceMoveLocally,
  hasNonMovePending: mocks.hasNonMovePending,
}))

type SyncModule = typeof import('./sync')
let mod: SyncModule
const cleanups: Array<() => void> = []
const SERVER_FNS = [
  'createGoal',
  'deleteGoal',
  'setGoalPublic',
  'setGoalReminderEnabled',
  'updateGoal',
  'createIdea',
  'deleteIdea',
  'updateIdea',
  'createEvent',
  'deleteEvent',
  'setEventPublic',
  'setEventReminderEnabled',
  'updateEvent',
  'createForm',
  'deleteForm',
  'setFormClosed',
  'setFormPublished',
  'updateForm',
  'createFlow',
  'deleteFlow',
  'setFlowPublic',
  'updateFlow',
  'createTotpSecret',
  'createVaultSecret',
  'deleteTotpSecret',
  'deleteVaultSecret',
  'setTotpSecretPublic',
  'setVaultSecretPublic',
  'updateTotpSecret',
  'updateVaultSecret',
  'addAgentCheckpoint',
  'createAgentSession',
  'deleteAgentSession',
  'runAgentTurn',
  'setAgentSessionPublic',
  'updateAgentSession',
] as const

const DEFAULT_NOW = new Date('2026-01-01T00:00:00.000Z')
const SERVER_UPDATED_AT = '2026-01-02T00:00:00.000Z'

function localMap(kind: string) {
  let rows = mocks.state.local.get(kind)
  if (!rows) {
    rows = new Map()
    mocks.state.local.set(kind, rows)
  }
  return rows
}

function seedLocal(kind: string, row: Record<string, unknown>) {
  localMap(kind).set(String(row.id), row)
  return row
}

function entry(overrides: Record<string, unknown> = {}) {
  const kind = (overrides.kind as string) ?? 'goal'
  const id = (overrides.id as string) ?? 'g1'
  return {
    key: `${kind}:${id}`,
    kind,
    id,
    action: 'upsert',
    revision: 1,
    attempts: 0,
    queuedAt: DEFAULT_NOW.getTime(),
    ...overrides,
  }
}

function queue(...entries: Array<Record<string, unknown>>) {
  mocks.state.pending.push(...(entries as never[]))
}

function row(overrides: Record<string, unknown> = {}) {
  return {
    id: 'g1',
    title: 'Title',
    description: 'Description',
    content: 'Content',
    status: 'todo',
    priority: 'medium',
    dueDate: '',
    tags: ['one'],
    isPinned: false,
    isPublic: false,
    reminderEnabled: true,
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  }
}

function resetMocks() {
  for (const [name, fn] of Object.entries(mocks)) {
    if (name === 'state') continue
    const mock = fn as ReturnType<typeof vi.fn>
    mock.mockReset()
  }
  for (const name of SERVER_FNS) {
    ;(mocks[name] as ReturnType<typeof vi.fn>).mockResolvedValue({
      updatedAt: SERVER_UPDATED_AT,
    })
  }
  mocks.state.pending = []
  mocks.state.local.clear()
  mocks.state.caches.clear()
  mocks.state.online = true
  mocks.state.failGetLocal = false
  mocks.state.failListLocal = false
  mocks.state.failReadCache = false
  mocks.state.failListPending = false
  mocks.state.failAgentMessages = false
  mocks.state.failAgentCheckpoints = false

  mocks.ackPending.mockImplementation(async (key: string, revision: number) => {
    const index = mocks.state.pending.findIndex(
      (item) => item.key === key && item.revision === revision,
    )
    if (index < 0) return false
    mocks.state.pending.splice(index, 1)
    return true
  })
  mocks.listPending.mockImplementation(async () => [...mocks.state.pending])
  mocks.enqueuePending.mockImplementation(async (kind: string, id: string, action: string) => ({
    key: `${kind}:${id}`,
    kind,
    id,
    action,
    revision: 1,
    attempts: 0,
    queuedAt: Date.now(),
  }))
  mocks.enqueuePendingMove.mockImplementation(
    async (kind: string, id: string, options: Record<string, unknown>) => ({
      key: `move:${kind}:${id}`,
      kind,
      id,
      action: 'move',
      revision: 1,
      attempts: 0,
      queuedAt: Date.now(),
      ...options,
    }),
  )
  mocks.updatePending.mockImplementation(async (target: Record<string, unknown>, patch: Record<string, unknown>) => {
    const index = mocks.state.pending.findIndex(
      (item) => item.key === target.key && item.revision === target.revision,
    )
    if (index >= 0) mocks.state.pending[index] = { ...mocks.state.pending[index], ...patch }
  })
  mocks.getLocalRow.mockImplementation(async (kind: string, id: string) => {
    if (mocks.state.failGetLocal) throw new Error('local read failed')
    return localMap(kind).get(id) ?? null
  })
  mocks.listLocalRows.mockImplementation(async (kind: string) => {
    if (mocks.state.failListLocal) throw new Error('local list failed')
    return [...localMap(kind).values()]
  })
  mocks.saveLocalRow.mockImplementation(async (kind: string, next: Record<string, unknown>) => {
    localMap(kind).set(String(next.id), next)
  })
  mocks.removeLocalRow.mockImplementation(async (kind: string, id: string) => {
    localMap(kind).delete(id)
  })
  mocks.readCache.mockImplementation(async (name: string) => {
    if (mocks.state.failReadCache) throw new Error('cache read failed')
    return [...(mocks.state.caches.get(name) ?? [])]
  })
  mocks.writeCache.mockImplementation(async (name: string, rows: Array<Record<string, unknown>>) => {
    mocks.state.caches.set(name, [...rows])
  })
  mocks.invalidateCacheFreshness.mockResolvedValue(undefined)
  mocks.putVaultCacheRow.mockResolvedValue(undefined)
  mocks.putVaultTotpCacheRow.mockResolvedValue(undefined)
  mocks.removeVaultCacheRow.mockResolvedValue(undefined)
  mocks.removeVaultTotpCacheRow.mockResolvedValue(undefined)
  mocks.vaultFieldsFromRow.mockImplementation((value: Record<string, unknown>) =>
    value.fields ?? { password: 'secret' },
  )
  mocks.removeTrashCacheItem.mockResolvedValue(undefined)
  mocks.upsertTrashCacheItem.mockResolvedValue(undefined)
  mocks.trashItemFromLocalRow.mockImplementation((kind: string, value: Record<string, unknown>) => ({
    kind,
    id: value.id,
    title: value.title ?? value.name ?? 'Item',
    deletedAt: value.deletedAt,
  }))
  mocks.deleteLocalAgentCheckpoint.mockResolvedValue(undefined)
  mocks.deleteLocalAgentMessage.mockResolvedValue(undefined)
  mocks.listPendingAgentCheckpoints.mockResolvedValue([])
  mocks.listPendingAgentMessages.mockResolvedValue([])
  mocks.moveObjectToWorkspace.mockResolvedValue({
    entityId: 'moved-id',
    workspaceId: 'ws-target',
    updatedAt: SERVER_UPDATED_AT,
    previousWorkspaceId: 'ws-prev',
    entity: { title: 'Moved' },
  })
  mocks.restoreTrashItem.mockResolvedValue({ updatedAt: SERVER_UPDATED_AT })
  mocks.finalizeWorkspaceMoveLocally.mockResolvedValue(undefined)
  mocks.hasNonMovePending.mockImplementation((kind: string, value: Record<string, unknown>) => {
    if (value.pendingDelete === true) return true
    if (value.shareChanged === true || value.reminderChanged === true) return true
    if (kind === 'vault' || kind === 'totp') {
      return Boolean(
        value.pendingKind === 'create' ||
          value.pendingKind === 'update' ||
          value.pendingKind === 'delete' ||
          value.pendingType ||
          value.pendingAccount ||
          value.pendingSend,
      )
    }
    return Boolean(
      value.pendingAction === 'create' ||
        value.pendingAction === 'update' ||
        value.pendingSend,
    )
  })
  mocks.rowVersion.mockImplementation((value: Record<string, unknown>) =>
    String(value.updatedAt ?? value.createdAt ?? ''),
  )
  mocks.compareMergePreference.mockImplementation(
    (a: Record<string, unknown>, b: Record<string, unknown>) => {
      const av = String(a.updatedAt ?? a.createdAt ?? '')
      const bv = String(b.updatedAt ?? b.createdAt ?? '')
      return av === bv ? 0 : av > bv ? 1 : -1
    },
  )
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(DEFAULT_NOW)
  vi.resetModules()
  resetMocks()
  Object.defineProperty(navigator, 'onLine', {
    configurable: true,
    get: () => mocks.state.online,
  })
})

afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup()
  try {
    delete (navigator as unknown as { onLine?: boolean }).onLine
  } catch {
    /* ignore */
  }
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

async function startSync({ drain = true } = {}) {
  mod = await import('./sync')
  const cleanup = mod.initSyncEngine()
  cleanups.push(cleanup)
  mod.setSyncEnabled(true)
  if (drain) {
    await mod.flushPendingNow()
    vi.clearAllMocks()
  }
  return { cleanup }
}

async function flush() {
  await mod.flushPendingNow()
}

function dataOf(fn: unknown, call = 0) {
  return (fn as ReturnType<typeof vi.fn>).mock.calls[call]?.[0]?.data
}

describe('goal sync', () => {
  it('deletes synced goals and skips deleting unsynced creates', async () => {
    await startSync()
    seedLocal('goal', {
      ...row(),
      pendingBaseUpdatedAt: 'base-1',
      updatedAt: '2026-01-01T00:00:00Z',
    })
    queue(entry({ kind: 'goal', id: 'g1', action: 'delete' }))
    await flush()
    expect(dataOf(mocks.deleteGoal)).toEqual({
      id: 'g1',
      expectedUpdatedAt: 'base-1',
    })

    mocks.deleteGoal.mockClear()
    mocks.upsertTrashCacheItem.mockClear()
    mocks.state.pending = []
    seedLocal('goal', { ...row({ id: 'g2' }), pendingAction: 'create' })
    mocks.getLocalRow.mockResolvedValueOnce(row({ id: 'g2' }))
    queue(entry({ kind: 'goal', id: 'g2', action: 'delete', key: 'goal:g2' }))
    await flush()
    expect(mocks.deleteGoal).not.toHaveBeenCalled()
    expect(mocks.upsertTrashCacheItem).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'goal', id: 'g2' }),
    )
    expect(localMap('goal').has('g2')).toBe(false)

    mocks.deleteGoal.mockClear()
    mocks.state.pending = []
    queue(entry({ kind: 'goal', id: 'g3', action: 'delete', key: 'goal:g3' }))
    await flush()
    expect(dataOf(mocks.deleteGoal)).toEqual({ id: 'g3', expectedUpdatedAt: null })
  })

  it('creates goals and chains public and reminder updates with version advancement', async () => {
    await startSync()
    mocks.createGoal.mockResolvedValue({ updatedAt: 'v1' })
    mocks.setGoalPublic.mockResolvedValue({ updatedAt: 'v2' })
    mocks.setGoalReminderEnabled.mockResolvedValue({ updatedAt: 'v3' })
    seedLocal('goal', {
      ...row({
        id: 'g1',
        isPublic: false,
        reminderEnabled: false,
        dueDate: '',
        workspaceId: 'ws1',
        shareChanged: true,
      }),
      pendingAction: 'create',
    })
    queue(entry({ kind: 'goal', id: 'g1' }))
    await flush()
    expect(dataOf(mocks.createGoal)).toEqual({
      id: 'g1',
      title: 'Title',
      description: 'Description',
      status: 'todo',
      priority: 'medium',
      dueDate: null,
      tags: ['one'],
      workspaceId: 'ws1',
    })
    expect(dataOf(mocks.setGoalPublic)).toEqual({
      id: 'g1',
      isPublic: false,
      expectedUpdatedAt: 'v1',
    })
    expect(dataOf(mocks.setGoalReminderEnabled)).toEqual({
      id: 'g1',
      enabled: false,
      expectedUpdatedAt: 'v2',
    })
    expect(mocks.writeCache).toHaveBeenCalledWith(
      'goals',
      [expect.objectContaining({ id: 'g1', updatedAt: 'v3' })],
    )
  })

  it('supports public defaults and expected base versions during goal creation', async () => {
    await startSync()
    mocks.createGoal.mockResolvedValue({})
    mocks.setGoalReminderEnabled.mockResolvedValue({})
    seedLocal('goal', {
      ...row({ id: 'g1', isPublic: true, reminderEnabled: false, dueDate: '2026-02-01' }),
      pendingAction: 'create',
      pendingBaseUpdatedAt: 'base-expected',
    })
    queue(entry({ kind: 'goal', id: 'g1' }))
    await flush()
    expect(dataOf(mocks.createGoal).dueDate).toBe('2026-02-01')
    expect(dataOf(mocks.setGoalPublic)).toEqual({
      id: 'g1',
      isPublic: true,
      expectedUpdatedAt: 'base-expected',
    })
    expect(dataOf(mocks.setGoalReminderEnabled)).toEqual({
      id: 'g1',
      enabled: false,
      expectedUpdatedAt: SERVER_UPDATED_AT,
    })
  })

  it('short-circuits goal creation when any chained response conflicts', async () => {
    await startSync()
    mocks.createGoal.mockResolvedValue({ conflict: 'stale', updatedAt: 'v1' })
    mocks.state.caches.set('goals', [
      { id: 'g1', title: 'Old', updatedAt: '2025-01-01T00:00:00Z' },
    ])
    seedLocal('goal', { ...row({ id: 'g1' }), pendingAction: 'create' })
    queue(entry({ kind: 'goal', id: 'g1' }))
    await flush()
    expect(mocks.setGoalPublic).not.toHaveBeenCalled()
    expect(mocks.setGoalReminderEnabled).not.toHaveBeenCalled()
    expect(localMap('goal').has('g1')).toBe(false)
    expect(mocks.writeCache).toHaveBeenCalledWith('goals', [])

    mocks.state.pending = []
    mocks.createGoal.mockResolvedValue({ updatedAt: 'v1' })
    mocks.setGoalPublic.mockResolvedValue({ conflict: 'trashed' })
    seedLocal('goal', { ...row({ id: 'g2', shareChanged: true }), pendingAction: 'create' })
    queue(entry({ kind: 'goal', id: 'g2' }))
    await flush()
    expect(mocks.setGoalReminderEnabled).not.toHaveBeenCalled()

    mocks.state.pending = []
    mocks.setGoalPublic.mockResolvedValue({ updatedAt: 'v2' })
    mocks.setGoalReminderEnabled.mockResolvedValue({ conflict: 'stale', currentUpdatedAt: 'v9' })
    seedLocal('goal', {
      ...row({ id: 'g3', shareChanged: true, reminderChanged: true }),
      pendingAction: 'create',
    })
    queue(entry({ kind: 'goal', id: 'g3' }))
    await flush()
    expect(mocks.setGoalReminderEnabled).toHaveBeenCalled()
  })

  it('updates goals with full and partial patches and chains share/reminder changes', async () => {
    await startSync()
    mocks.updateGoal.mockResolvedValue({ updatedAt: 'v1' })
    mocks.setGoalPublic.mockResolvedValue({ updatedAt: 'v2' })
    mocks.setGoalReminderEnabled.mockResolvedValue({ updatedAt: 'v3' })
    seedLocal('goal', {
      ...row({
        id: 'g1',
        dueDate: '',
        isPublic: true,
        reminderEnabled: false,
        shareChanged: true,
        reminderChanged: true,
        pendingBaseUpdatedAt: 'base-1',
      }),
      pendingAction: 'update',
    })
    queue(entry({ kind: 'goal', id: 'g1' }))
    await flush()
    expect(dataOf(mocks.updateGoal)).toEqual({
      id: 'g1',
      expectedUpdatedAt: 'base-1',
      title: 'Title',
      description: 'Description',
      priority: 'medium',
      dueDate: null,
      status: 'todo',
      tags: ['one'],
    })
    expect(dataOf(mocks.setGoalPublic)).toEqual({
      id: 'g1',
      isPublic: true,
      expectedUpdatedAt: 'v1',
    })
    expect(dataOf(mocks.setGoalReminderEnabled)).toEqual({
      id: 'g1',
      enabled: false,
      expectedUpdatedAt: 'v2',
    })

    mocks.updateGoal.mockClear()
    mocks.setGoalPublic.mockClear()
    mocks.setGoalReminderEnabled.mockClear()
    mocks.state.pending = []
    seedLocal('goal', {
      ...row({ id: 'g2', status: 'done' }),
      pendingAction: 'update',
      pendingBaseUpdatedAt: '',
      pendingPatch: { status: 'done', isPublic: true },
    })
    queue(entry({ kind: 'goal', id: 'g2', key: 'goal:g2' }))
    await flush()
    expect(dataOf(mocks.updateGoal)).toEqual({
      id: 'g2',
      expectedUpdatedAt: null,
      status: 'done',
    })
    expect(dataOf(mocks.setGoalPublic)).toEqual({
      id: 'g2',
      isPublic: false,
      expectedUpdatedAt: 'v1',
    })
    expect(mocks.setGoalReminderEnabled).not.toHaveBeenCalled()
  })

  it('handles reminder-only goal patches and invalid or missing patch shapes', async () => {
    await startSync()
    seedLocal('goal', {
      ...row({ id: 'g1', reminderEnabled: false }),
      pendingAction: 'update',
      pendingPatch: { reminderEnabled: true },
    })
    queue(entry({ kind: 'goal', id: 'g1' }))
    await flush()
    expect(mocks.updateGoal).not.toHaveBeenCalled()
    expect(mocks.setGoalReminderEnabled).toHaveBeenCalledWith({
      data: { id: 'g1', enabled: false, expectedUpdatedAt: null },
    })

    mocks.updateGoal.mockClear()
    mocks.setGoalReminderEnabled.mockClear()
    mocks.state.pending = []
    seedLocal('goal', {
      ...row({ id: 'g2' }),
      pendingAction: 'update',
      pendingPatch: ['not', 'an', 'object'],
    })
    queue(entry({ kind: 'goal', id: 'g2', key: 'goal:g2' }))
    await flush()
    expect(dataOf(mocks.updateGoal)).toMatchObject({
      id: 'g2',
      expectedUpdatedAt: null,
      title: 'Title',
    })

    mocks.state.pending = []
    queue(entry({ kind: 'goal', id: 'missing', key: 'goal:missing' }))
    await flush()
    expect(mocks.updateGoal).toHaveBeenCalledTimes(1)
  })

  it('stops goal updates and share/reminder chains when server responses conflict', async () => {
    await startSync()
    mocks.updateGoal.mockResolvedValue({ conflict: 'stale', currentUpdatedAt: 'v2' })
    mocks.state.failGetLocal = false
    seedLocal('goal', {
      ...row({ id: 'g1', shareChanged: true, reminderChanged: true }),
      pendingAction: 'update',
    })
    queue(entry({ kind: 'goal', id: 'g1' }))
    await flush()
    expect(mocks.setGoalPublic).not.toHaveBeenCalled()
    expect(mocks.setGoalReminderEnabled).not.toHaveBeenCalled()

    mocks.updateGoal.mockResolvedValue({ updatedAt: 'v1' })
    mocks.setGoalPublic.mockResolvedValue({ conflict: 'stale' })
    mocks.state.pending = []
    seedLocal('goal', {
      ...row({ id: 'g2', shareChanged: true, reminderChanged: true }),
      pendingAction: 'update',
    })
    queue(entry({ kind: 'goal', id: 'g2', key: 'goal:g2' }))
    await flush()
    expect(mocks.setGoalReminderEnabled).not.toHaveBeenCalled()

    mocks.state.pending = []
    mocks.setGoalReminderEnabled.mockResolvedValue({ conflict: 'trashed' })
    seedLocal('goal', {
      ...row({ id: 'g3', reminderChanged: true }),
      pendingAction: 'update',
    })
    queue(entry({ kind: 'goal', id: 'g3', key: 'goal:g3' }))
    await flush()
    expect(mocks.upsertTrashCacheItem).not.toHaveBeenCalled()
  })
})

describe('idea sync', () => {
  it('creates and updates ideas with full and partial payloads', async () => {
    await startSync()
    mocks.createIdea.mockResolvedValue({ updatedAt: 'v1' })
    seedLocal('idea', {
      ...row({
        id: 'i1',
        content: 'Body',
        isPinned: true,
        isPublic: true,
        workspaceId: 'ws1',
      }),
      pendingAction: 'create',
    })
    queue(entry({ kind: 'idea', id: 'i1' }))
    await flush()
    expect(dataOf(mocks.createIdea)).toEqual({
      id: 'i1',
      title: 'Title',
      content: 'Body',
      tags: ['one'],
      isPinned: true,
      isPublic: true,
      workspaceId: 'ws1',
    })

    mocks.updateIdea.mockResolvedValue({ updatedAt: 'v2' })
    mocks.state.pending = []
    seedLocal('idea', {
      ...row({ id: 'i2', content: 'Changed', tags: ['two'], isPinned: true, isPublic: true }),
      pendingAction: 'update',
      pendingBaseUpdatedAt: 'base',
    })
    queue(entry({ kind: 'idea', id: 'i2', key: 'idea:i2' }))
    await flush()
    expect(dataOf(mocks.updateIdea)).toEqual({
      id: 'i2',
      expectedUpdatedAt: 'base',
      title: 'Title',
      content: 'Changed',
      isPinned: true,
      isPublic: true,
      tags: ['two'],
    })

    mocks.updateIdea.mockClear()
    mocks.state.pending = []
    seedLocal('idea', {
      ...row({ id: 'i3' }),
      pendingAction: 'update',
      pendingPatch: { title: 'New', tags: ['x'] },
    })
    queue(entry({ kind: 'idea', id: 'i3', key: 'idea:i3' }))
    await flush()
    expect(dataOf(mocks.updateIdea)).toEqual({
      id: 'i3',
      expectedUpdatedAt: null,
      title: 'Title',
      tags: ['one'],
    })

    mocks.state.pending = []
    queue(entry({ kind: 'idea', id: 'missing', key: 'idea:missing' }))
    await flush()
    expect(mocks.updateIdea).toHaveBeenCalledTimes(1)
  })

  it('deletes ideas and returns conflicts from create responses', async () => {
    await startSync()
    seedLocal('idea', {
      ...row({ id: 'i1' }),
      pendingBaseUpdatedAt: 'base',
    })
    queue(entry({ kind: 'idea', id: 'i1', action: 'delete' }))
    await flush()
    expect(dataOf(mocks.deleteIdea)).toEqual({ id: 'i1', expectedUpdatedAt: 'base' })

    mocks.deleteIdea.mockClear()
    mocks.state.pending = []
    mocks.createIdea.mockResolvedValue({ conflict: 'stale', currentUpdatedAt: 'v2' })
    seedLocal('idea', { ...row({ id: 'i2' }), pendingAction: 'create' })
    queue(entry({ kind: 'idea', id: 'i2', key: 'idea:i2' }))
    await flush()
    expect(mocks.updateIdea).not.toHaveBeenCalled()
    expect(mocks.deleteIdea).not.toHaveBeenCalled()

    mocks.state.pending = []
    queue(entry({ kind: 'idea', id: 'missing', action: 'delete', key: 'idea:missing' }))
    await flush()
    expect(dataOf(mocks.deleteIdea)).toEqual({ id: 'missing', expectedUpdatedAt: null })

    mocks.state.pending = []
    seedLocal('idea', { ...row({ id: 'i3' }), pendingAction: 'create' })
    mocks.getLocalRow.mockResolvedValueOnce(row({ id: 'i3' }))
    queue(entry({ kind: 'idea', id: 'i3', action: 'delete', key: 'idea:i3' }))
    await flush()
    expect(mocks.deleteIdea).toHaveBeenCalledTimes(1)
  })
})

describe('event sync', () => {
  const eventRow = (overrides: Record<string, unknown> = {}) => ({
    id: 'e1',
    title: 'Event',
    description: 'Desc',
    startTime: '2026-02-01T10:00:00Z',
    endTime: '2026-02-01T11:00:00Z',
    location: undefined,
    meetingUrl: undefined,
    isAllDay: false,
    isPublic: false,
    reminderEnabled: true,
    workspaceId: 'ws1',
    updatedAt: '2026-01-01T00:00:00Z',
    ...overrides,
  })

  it('creates events and chains share and reminder updates', async () => {
    await startSync()
    mocks.createEvent.mockResolvedValue({ updatedAt: 'v1' })
    mocks.setEventPublic.mockResolvedValue({ updatedAt: 'v2' })
    mocks.setEventReminderEnabled.mockResolvedValue({ updatedAt: 'v3' })
    seedLocal('event', {
      ...eventRow({ shareChanged: true, reminderEnabled: false }),
      pendingAction: 'create',
    })
    queue(entry({ kind: 'event', id: 'e1' }))
    await flush()
    expect(dataOf(mocks.createEvent)).toEqual({
      id: 'e1',
      title: 'Event',
      description: 'Desc',
      startTime: '2026-02-01T10:00:00Z',
      endTime: '2026-02-01T11:00:00Z',
      location: '',
      meetingUrl: '',
      isAllDay: false,
      workspaceId: 'ws1',
    })
    expect(dataOf(mocks.setEventPublic)).toEqual({
      id: 'e1',
      isPublic: false,
      expectedUpdatedAt: 'v1',
    })
    expect(dataOf(mocks.setEventReminderEnabled)).toEqual({
      id: 'e1',
      enabled: false,
      expectedUpdatedAt: 'v2',
    })
  })

  it('supports public defaults and conflicts during event creation', async () => {
    await startSync()
    mocks.createEvent.mockResolvedValue({ conflict: 'stale' })
    seedLocal('event', { ...eventRow({ id: 'e1', isPublic: true }), pendingAction: 'create' })
    queue(entry({ kind: 'event', id: 'e1' }))
    await flush()
    expect(mocks.setEventPublic).not.toHaveBeenCalled()
    expect(mocks.setEventReminderEnabled).not.toHaveBeenCalled()

    mocks.state.pending = []
    mocks.createEvent.mockResolvedValue({ updatedAt: 'v1' })
    mocks.setEventPublic.mockResolvedValue({ conflict: 'trashed' })
    seedLocal('event', { ...eventRow({ id: 'e2', isPublic: true }), pendingAction: 'create' })
    queue(entry({ kind: 'event', id: 'e2', key: 'event:e2' }))
    await flush()
    expect(mocks.setEventReminderEnabled).not.toHaveBeenCalled()

    mocks.state.pending = []
    mocks.setEventPublic.mockResolvedValue({ updatedAt: 'v2' })
    mocks.setEventReminderEnabled.mockResolvedValue({ conflict: 'stale' })
    seedLocal('event', {
      ...eventRow({ id: 'e3', isPublic: true, reminderEnabled: false }),
      pendingAction: 'create',
    })
    queue(entry({ kind: 'event', id: 'e3', key: 'event:e3' }))
    await flush()
    expect(mocks.setEventReminderEnabled).toHaveBeenCalled()
  })

  it('updates events with full and partial patches', async () => {
    await startSync()
    mocks.updateEvent.mockResolvedValue({ updatedAt: 'v1' })
    mocks.setEventPublic.mockResolvedValue({ updatedAt: 'v2' })
    mocks.setEventReminderEnabled.mockResolvedValue({ updatedAt: 'v3' })
    seedLocal('event', {
      ...eventRow({
        id: 'e1',
        location: '',
        meetingUrl: '',
        isPublic: true,
        reminderEnabled: false,
        shareChanged: true,
        reminderChanged: true,
      }),
      pendingAction: 'update',
      pendingBaseUpdatedAt: 'base',
    })
    queue(entry({ kind: 'event', id: 'e1' }))
    await flush()
    expect(dataOf(mocks.updateEvent)).toEqual({
      id: 'e1',
      expectedUpdatedAt: 'base',
      title: 'Event',
      description: 'Desc',
      startTime: '2026-02-01T10:00:00Z',
      endTime: '2026-02-01T11:00:00Z',
      location: null,
      meetingUrl: null,
      isAllDay: false,
    })
    expect(dataOf(mocks.setEventPublic)).toEqual({
      id: 'e1',
      isPublic: true,
      expectedUpdatedAt: 'v1',
    })
    expect(dataOf(mocks.setEventReminderEnabled)).toEqual({
      id: 'e1',
      enabled: false,
      expectedUpdatedAt: 'v2',
    })

    mocks.updateEvent.mockClear()
    mocks.setEventPublic.mockClear()
    mocks.setEventReminderEnabled.mockClear()
    mocks.state.pending = []
    seedLocal('event', {
      ...eventRow({ id: 'e2', location: 'Room', meetingUrl: 'https://meet' }),
      pendingAction: 'update',
      pendingPatch: { title: 'Renamed', location: 'Room', meetingUrl: 'https://meet' },
    })
    queue(entry({ kind: 'event', id: 'e2', key: 'event:e2' }))
    await flush()
    expect(dataOf(mocks.updateEvent)).toEqual({
      id: 'e2',
      expectedUpdatedAt: null,
      title: 'Event',
      location: 'Room',
      meetingUrl: 'https://meet',
    })
    expect(mocks.setEventPublic).not.toHaveBeenCalled()
    expect(mocks.setEventReminderEnabled).not.toHaveBeenCalled()

    mocks.updateEvent.mockClear()
    mocks.state.pending = []
    seedLocal('event', {
      ...eventRow({ id: 'e3' }),
      pendingAction: 'update',
      pendingPatch: { isPublic: true, reminderEnabled: true },
    })
    queue(entry({ kind: 'event', id: 'e3', key: 'event:e3' }))
    await flush()
    expect(mocks.updateEvent).not.toHaveBeenCalled()
    expect(mocks.setEventPublic).toHaveBeenCalled()
    expect(mocks.setEventReminderEnabled).toHaveBeenCalled()
  })

  it('short-circuits event updates when responses conflict', async () => {
    await startSync()
    mocks.updateEvent.mockResolvedValue({ conflict: 'stale' })
    seedLocal('event', {
      ...eventRow({ shareChanged: true, reminderChanged: true }),
      pendingAction: 'update',
    })
    queue(entry({ kind: 'event', id: 'e1' }))
    await flush()
    expect(mocks.setEventPublic).not.toHaveBeenCalled()

    mocks.state.pending = []
    mocks.updateEvent.mockResolvedValue({ updatedAt: 'v1' })
    mocks.setEventPublic.mockResolvedValue({ conflict: 'trashed' })
    seedLocal('event', {
      ...eventRow({ id: 'e2', shareChanged: true, reminderChanged: true }),
      pendingAction: 'update',
    })
    queue(entry({ kind: 'event', id: 'e2', key: 'event:e2' }))
    await flush()
    expect(mocks.setEventReminderEnabled).not.toHaveBeenCalled()

    mocks.state.pending = []
    mocks.setEventPublic.mockResolvedValue({ updatedAt: 'v2' })
    mocks.setEventReminderEnabled.mockResolvedValue({ conflict: 'stale' })
    seedLocal('event', {
      ...eventRow({ id: 'e3', reminderChanged: true }),
      pendingAction: 'update',
    })
    queue(entry({ kind: 'event', id: 'e3', key: 'event:e3' }))
    await flush()
    expect(mocks.setEventReminderEnabled).toHaveBeenCalled()
  })

  it('deletes events and handles unsynced event deletes plus missing rows', async () => {
    await startSync()
    seedLocal('event', { ...eventRow(), pendingBaseUpdatedAt: 'base' })
    queue(entry({ kind: 'event', id: 'e1', action: 'delete' }))
    await flush()
    expect(dataOf(mocks.deleteEvent)).toEqual({ id: 'e1', expectedUpdatedAt: 'base' })

    mocks.deleteEvent.mockClear()
    mocks.state.pending = []
    seedLocal('event', { ...eventRow({ id: 'e2' }), pendingAction: 'create' })
    mocks.getLocalRow.mockResolvedValueOnce(eventRow({ id: 'e2' }))
    queue(entry({ kind: 'event', id: 'e2', action: 'delete', key: 'event:e2' }))
    await flush()
    expect(mocks.deleteEvent).not.toHaveBeenCalled()

    mocks.state.pending = []
    queue(entry({ kind: 'event', id: 'missing', action: 'delete', key: 'event:missing' }))
    await flush()
    expect(dataOf(mocks.deleteEvent)).toEqual({ id: 'missing', expectedUpdatedAt: null })

    mocks.state.pending = []
    queue(entry({ kind: 'event', id: 'missing-upsert', key: 'event:missing-upsert' }))
    await flush()
    expect(mocks.updateEvent).not.toHaveBeenCalled()
  })
})

describe('form sync', () => {
  const formRow = (overrides: Record<string, unknown> = {}) => ({
    id: 'f1',
    title: 'Form',
    description: 'Desc',
    fields: ['Name', 'Email'],
    detailFields: undefined,
    isPublished: false,
    isClosed: false,
    workspaceId: 'ws1',
    updatedAt: '2026-01-01T00:00:00Z',
    ...overrides,
  })

  it('creates forms with fallback fields and skips detail updates', async () => {
    await startSync()
    seedLocal('form', { ...formRow({ detailFields: [] }), pendingAction: 'create' })
    queue(entry({ kind: 'form', id: 'f1' }))
    await flush()
    expect(dataOf(mocks.createForm)).toEqual({
      id: 'f1',
      title: 'Form',
      description: 'Desc',
      fields: [
        { id: 'Name', label: 'Name', type: 'text', required: false, options: [] },
        { id: 'Email', label: 'Email', type: 'text', required: false, options: [] },
      ],
      workspaceId: 'ws1',
    })
    expect(mocks.updateForm).not.toHaveBeenCalled()
    expect(mocks.setFormPublished).not.toHaveBeenCalled()
    expect(mocks.setFormClosed).not.toHaveBeenCalled()
  })

  it('creates forms with detail fields and chains publish and close updates', async () => {
    await startSync()
    mocks.createForm.mockResolvedValue({ updatedAt: 'v1' })
    mocks.updateForm.mockResolvedValue({ updatedAt: 'v2' })
    mocks.setFormPublished.mockResolvedValue({ updatedAt: 'v3' })
    mocks.setFormClosed.mockResolvedValue({ updatedAt: 'v4' })
    const fields = [
      { id: 'd1', label: 'Choice', type: 'select', required: true, options: ['a'] },
    ]
    seedLocal('form', {
      ...formRow({
        detailFields: fields,
        isPublished: true,
        isClosed: true,
        shareChanged: true,
      }),
      pendingAction: 'create',
      pendingBaseUpdatedAt: 'base',
    })
    queue(entry({ kind: 'form', id: 'f1' }))
    await flush()
    expect(dataOf(mocks.createForm)).toEqual({
      id: 'f1',
      title: 'Form',
      description: 'Desc',
      fields,
      workspaceId: 'ws1',
    })
    expect(dataOf(mocks.updateForm)).toEqual({
      id: 'f1',
      title: 'Form',
      description: 'Desc',
      fields,
      expectedUpdatedAt: 'v1',
    })
    expect(dataOf(mocks.setFormPublished)).toEqual({
      id: 'f1',
      published: true,
      expectedUpdatedAt: 'v2',
    })
    expect(dataOf(mocks.setFormClosed)).toEqual({
      id: 'f1',
      closed: true,
      expectedUpdatedAt: 'v3',
    })
  })

  it('short-circuits form creation when any chained request conflicts', async () => {
    await startSync()
    mocks.createForm.mockResolvedValue({ conflict: 'stale' })
    seedLocal('form', {
      ...formRow({ detailFields: [{ id: 'x', label: 'X', type: 'text', required: false, options: [] }], isPublished: true, isClosed: true }),
      pendingAction: 'create',
    })
    queue(entry({ kind: 'form', id: 'f1' }))
    await flush()
    expect(mocks.updateForm).not.toHaveBeenCalled()
    expect(mocks.setFormPublished).not.toHaveBeenCalled()

    mocks.state.pending = []
    mocks.createForm.mockResolvedValue({ updatedAt: 'v1' })
    mocks.updateForm.mockResolvedValue({ conflict: 'trashed' })
    seedLocal('form', {
      ...formRow({ id: 'f2', detailFields: [{ id: 'x', label: 'X', type: 'text', required: false, options: [] }], isPublished: true, isClosed: true }),
      pendingAction: 'create',
    })
    queue(entry({ kind: 'form', id: 'f2', key: 'form:f2' }))
    await flush()
    expect(mocks.setFormPublished).not.toHaveBeenCalled()

    mocks.state.pending = []
    mocks.updateForm.mockResolvedValue({ updatedAt: 'v2' })
    mocks.setFormPublished.mockResolvedValue({ conflict: 'stale' })
    seedLocal('form', {
      ...formRow({ id: 'f3', detailFields: [{ id: 'x', label: 'X', type: 'text', required: false, options: [] }], isPublished: true, isClosed: true }),
      pendingAction: 'create',
    })
    queue(entry({ kind: 'form', id: 'f3', key: 'form:f3' }))
    await flush()
    expect(mocks.setFormClosed).not.toHaveBeenCalled()

    mocks.state.pending = []
    mocks.setFormPublished.mockResolvedValue({ updatedAt: 'v3' })
    mocks.setFormClosed.mockResolvedValue({ conflict: 'trashed' })
    seedLocal('form', {
      ...formRow({ id: 'f4', isPublished: true, isClosed: true }),
      pendingAction: 'create',
    })
    queue(entry({ kind: 'form', id: 'f4', key: 'form:f4' }))
    await flush()
    expect(mocks.setFormClosed).toHaveBeenCalled()
  })

  it('updates forms with full, partial, and field-only patches', async () => {
    await startSync()
    mocks.updateForm.mockResolvedValue({ updatedAt: 'v1' })
    mocks.setFormPublished.mockResolvedValue({ updatedAt: 'v2' })
    mocks.setFormClosed.mockResolvedValue({ updatedAt: 'v3' })
    seedLocal('form', { ...formRow(), pendingAction: 'update', pendingBaseUpdatedAt: 'base' })
    queue(entry({ kind: 'form', id: 'f1' }))
    await flush()
    expect(dataOf(mocks.updateForm)).toEqual({
      id: 'f1',
      expectedUpdatedAt: 'base',
      title: 'Form',
      description: 'Desc',
      fields: [
        { id: 'Name', label: 'Name', type: 'text', required: false, options: [] },
        { id: 'Email', label: 'Email', type: 'text', required: false, options: [] },
      ],
    })

    mocks.updateForm.mockClear()
    mocks.state.pending = []
    seedLocal('form', {
      ...formRow({ id: 'f2' }),
      pendingAction: 'update',
      pendingPatch: { title: 'New', description: 'New desc', detailFields: true },
    })
    queue(entry({ kind: 'form', id: 'f2', key: 'form:f2' }))
    await flush()
    expect(dataOf(mocks.updateForm)).toEqual({
      id: 'f2',
      expectedUpdatedAt: null,
      title: 'Form',
      description: 'Desc',
      fields: [
        { id: 'Name', label: 'Name', type: 'text', required: false, options: [] },
        { id: 'Email', label: 'Email', type: 'text', required: false, options: [] },
      ],
    })

    mocks.updateForm.mockClear()
    mocks.state.pending = []
    seedLocal('form', {
      ...formRow({ id: 'f3' }),
      pendingAction: 'update',
      pendingPatch: { title: 'Only title' },
    })
    queue(entry({ kind: 'form', id: 'f3', key: 'form:f3' }))
    await flush()
    expect(dataOf(mocks.updateForm)).toEqual({
      id: 'f3',
      expectedUpdatedAt: null,
      title: 'Form',
    })

    mocks.updateForm.mockClear()
    mocks.state.pending = []
    seedLocal('form', {
      ...formRow({ id: 'f4' }),
      pendingAction: 'update',
      pendingPatch: { description: 'Only desc' },
    })
    queue(entry({ kind: 'form', id: 'f4', key: 'form:f4' }))
    await flush()
    expect(dataOf(mocks.updateForm)).toEqual({
      id: 'f4',
      expectedUpdatedAt: null,
      description: 'Desc',
    })

    mocks.updateForm.mockClear()
    mocks.state.pending = []
    seedLocal('form', {
      ...formRow({ id: 'f5', detailFields: [{ id: 'd', label: 'D', type: 'text', required: false, options: [] }] }),
      pendingAction: 'update',
      pendingPatch: { detailFields: true },
    })
    queue(entry({ kind: 'form', id: 'f5', key: 'form:f5' }))
    await flush()
    expect(dataOf(mocks.updateForm)).toEqual({
      id: 'f5',
      expectedUpdatedAt: null,
      fields: [{ id: 'd', label: 'D', type: 'text', required: false, options: [] }],
    })
  })

  it('skips primary form updates when only sharing changes and handles empty forms', async () => {
    await startSync()
    mocks.setFormPublished.mockResolvedValue({ updatedAt: 'v1' })
    mocks.setFormClosed.mockResolvedValue({ updatedAt: 'v2' })
    seedLocal('form', {
      ...formRow(),
      pendingAction: 'update',
      pendingPatch: { isPublished: true },
    })
    queue(entry({ kind: 'form', id: 'f1' }))
    await flush()
    expect(mocks.updateForm).not.toHaveBeenCalled()
    expect(dataOf(mocks.setFormPublished)).toEqual({
      id: 'f1',
      published: false,
      expectedUpdatedAt: null,
    })
    expect(dataOf(mocks.setFormClosed)).toEqual({
      id: 'f1',
      closed: false,
      expectedUpdatedAt: 'v1',
    })

    mocks.updateForm.mockClear()
    mocks.setFormPublished.mockClear()
    mocks.setFormClosed.mockClear()
    mocks.state.pending = []
    seedLocal('form', {
      ...formRow({ id: 'f2', fields: [], detailFields: undefined }),
      pendingAction: 'update',
    })
    queue(entry({ kind: 'form', id: 'f2', key: 'form:f2' }))
    await flush()
    expect(dataOf(mocks.updateForm)).toEqual({
      id: 'f2',
      expectedUpdatedAt: null,
      title: 'Form',
      description: 'Desc',
    })
    expect(mocks.setFormPublished).not.toHaveBeenCalled()

    mocks.updateForm.mockClear()
    mocks.state.pending = []
    seedLocal('form', {
      ...formRow({ id: 'f3', fields: [], detailFields: [] }),
      pendingAction: 'update',
      pendingPatch: { detailFields: true },
    })
    queue(entry({ kind: 'form', id: 'f3', key: 'form:f3' }))
    await flush()
    expect(mocks.updateForm).not.toHaveBeenCalled()

    mocks.state.pending = []
    seedLocal('form', {
      ...formRow({ id: 'f4', shareChanged: true }),
      pendingAction: 'update',
      pendingPatch: { title: 'T' },
    })
    queue(entry({ kind: 'form', id: 'f4', key: 'form:f4' }))
    await flush()
    expect(mocks.setFormPublished).toHaveBeenCalled()
  })

  it('short-circuits form updates when any response conflicts', async () => {
    await startSync()
    mocks.updateForm.mockResolvedValue({ conflict: 'stale' })
    seedLocal('form', {
      ...formRow({ shareChanged: true }),
      pendingAction: 'update',
    })
    queue(entry({ kind: 'form', id: 'f1' }))
    await flush()
    expect(mocks.setFormPublished).not.toHaveBeenCalled()

    mocks.state.pending = []
    mocks.updateForm.mockResolvedValue({ updatedAt: 'v1' })
    mocks.setFormPublished.mockResolvedValue({ conflict: 'trashed' })
    seedLocal('form', {
      ...formRow({ id: 'f2', shareChanged: true }),
      pendingAction: 'update',
    })
    queue(entry({ kind: 'form', id: 'f2', key: 'form:f2' }))
    await flush()
    expect(mocks.setFormClosed).not.toHaveBeenCalled()

    mocks.state.pending = []
    mocks.setFormPublished.mockResolvedValue({ updatedAt: 'v2' })
    mocks.setFormClosed.mockResolvedValue({ conflict: 'stale' })
    seedLocal('form', {
      ...formRow({ id: 'f3', shareChanged: true }),
      pendingAction: 'update',
    })
    queue(entry({ kind: 'form', id: 'f3', key: 'form:f3' }))
    await flush()
    expect(mocks.setFormClosed).toHaveBeenCalled()
  })

  it('deletes forms, skips unsynced creates, and handles missing rows', async () => {
    await startSync()
    seedLocal('form', { ...formRow(), pendingBaseUpdatedAt: 'base' })
    queue(entry({ kind: 'form', id: 'f1', action: 'delete' }))
    await flush()
    expect(dataOf(mocks.deleteForm)).toEqual({ id: 'f1', expectedUpdatedAt: 'base' })

    mocks.deleteForm.mockClear()
    mocks.state.pending = []
    seedLocal('form', { ...formRow({ id: 'f2' }), pendingAction: 'create' })
    mocks.getLocalRow.mockResolvedValueOnce(formRow({ id: 'f2' }))
    queue(entry({ kind: 'form', id: 'f2', action: 'delete', key: 'form:f2' }))
    await flush()
    expect(mocks.deleteForm).not.toHaveBeenCalled()

    mocks.state.pending = []
    queue(entry({ kind: 'form', id: 'missing', action: 'delete', key: 'form:missing' }))
    await flush()
    expect(dataOf(mocks.deleteForm)).toEqual({ id: 'missing', expectedUpdatedAt: null })

    mocks.state.pending = []
    queue(entry({ kind: 'form', id: 'missing-upsert', key: 'form:missing-upsert' }))
    await flush()
    expect(mocks.updateForm).not.toHaveBeenCalled()
  })
})

describe('flow sync', () => {
  const flowRow = (overrides: Record<string, unknown> = {}) => ({
    id: 'fl1',
    name: 'Flow',
    description: 'Desc',
    kind: 'manual',
    workspaceId: 'ws1',
    detailSteps: undefined,
    detailTriggers: undefined,
    isPublic: false,
    updatedAt: '2026-01-01T00:00:00Z',
    ...overrides,
  })

  it('creates flows with mapped detail steps and triggers', async () => {
    await startSync()
    mocks.createFlow.mockResolvedValue({ updatedAt: 'v1' })
    mocks.updateFlow.mockResolvedValue({ updatedAt: 'v2' })
    mocks.setFlowPublic.mockResolvedValue({ updatedAt: 'v3' })
    const steps = [
      {
        title: 'Step',
        detail: 'Do it',
        actionId: 'notify.user',
        flowId: 'f2',
        params: { a: 1 },
        condition: 'x',
        continueOnError: true,
        type: 'action',
        entityKinds: ['idea'],
        tags: ['tag'],
      },
      {},
    ]
    seedLocal('flow', {
      ...flowRow({ id: 'fl1', detailSteps: steps, detailTriggers: [{ title: 'Trigger' }], isPublic: true }),
      pendingAction: 'create',
      pendingBaseUpdatedAt: 'base',
    })
    queue(entry({ kind: 'flow', id: 'fl1' }))
    await flush()
    expect(dataOf(mocks.createFlow)).toEqual({
      id: 'fl1',
      name: 'Flow',
      description: 'Desc',
      kind: 'manual',
      workspaceId: 'ws1',
    })
    expect(dataOf(mocks.updateFlow)).toEqual({
      id: 'fl1',
      name: 'Flow',
      description: 'Desc',
      steps,
      triggers: [{ title: 'Trigger' }],
      expectedUpdatedAt: 'v1',
    })
    expect(dataOf(mocks.setFlowPublic)).toEqual({
      id: 'fl1',
      isPublic: true,
      expectedUpdatedAt: 'v2',
    })
  })

  it('creates flows without detail updates and short-circuits on conflicts', async () => {
    await startSync()
    mocks.createFlow.mockResolvedValue({ conflict: 'stale' })
    seedLocal('flow', {
      ...flowRow({ id: 'fl1', detailSteps: [{ actionId: 'a' }], isPublic: true }),
      pendingAction: 'create',
    })
    queue(entry({ kind: 'flow', id: 'fl1' }))
    await flush()
    expect(mocks.updateFlow).not.toHaveBeenCalled()
    expect(mocks.setFlowPublic).not.toHaveBeenCalled()

    mocks.state.pending = []
    mocks.createFlow.mockResolvedValue({ updatedAt: 'v1' })
    mocks.updateFlow.mockResolvedValue({ conflict: 'trashed' })
    seedLocal('flow', {
      ...flowRow({ id: 'fl2', detailSteps: [{ actionId: 'a' }], isPublic: true }),
      pendingAction: 'create',
    })
    queue(entry({ kind: 'flow', id: 'fl2', key: 'flow:fl2' }))
    await flush()
    expect(mocks.setFlowPublic).not.toHaveBeenCalled()

    mocks.state.pending = []
    mocks.updateFlow.mockResolvedValue({ updatedAt: 'v2' })
    mocks.setFlowPublic.mockResolvedValue({ conflict: 'trashed' })
    seedLocal('flow', {
      ...flowRow({ id: 'fl3', detailSteps: [{ actionId: 'a' }], isPublic: true }),
      pendingAction: 'create',
    })
    queue(entry({ kind: 'flow', id: 'fl3', key: 'flow:fl3' }))
    await flush()
    expect(mocks.setFlowPublic).toHaveBeenCalledTimes(1)

    mocks.state.pending = []
    mocks.createFlow.mockResolvedValue({ updatedAt: 'v1' })
    mocks.updateFlow.mockClear()
    mocks.setFlowPublic.mockClear()
    seedLocal('flow', { ...flowRow({ id: 'fl4' }), pendingAction: 'create' })
    queue(entry({ kind: 'flow', id: 'fl4', key: 'flow:fl4' }))
    await flush()
    expect(mocks.updateFlow).not.toHaveBeenCalled()
    expect(mocks.setFlowPublic).not.toHaveBeenCalled()
  })

  it('updates flows with full, partial, and sharing-only patches', async () => {
    await startSync()
    mocks.updateFlow.mockResolvedValue({ updatedAt: 'v1' })
    mocks.setFlowPublic.mockResolvedValue({ updatedAt: 'v2' })
    seedLocal('flow', {
      ...flowRow({ detailSteps: [{ title: 'S' }], detailTriggers: [{ title: 'T' }] }),
      pendingAction: 'update',
    })
    queue(entry({ kind: 'flow', id: 'fl1' }))
    await flush()
    expect(dataOf(mocks.updateFlow)).toEqual({
      id: 'fl1',
      expectedUpdatedAt: null,
      name: 'Flow',
      description: 'Desc',
      steps: [{ title: 'S' }],
      triggers: [{ title: 'T' }],
    })

    for (const [index, patch] of [
      { name: 'Only name' },
      { description: 'Only desc' },
      { steps: true },
      { triggers: true },
    ].entries()) {
      mocks.updateFlow.mockClear()
      mocks.state.pending = []
      seedLocal('flow', {
        ...flowRow({ id: `p${index}` }),
        pendingAction: 'update',
        pendingPatch: patch,
      })
      queue(entry({ kind: 'flow', id: `p${index}`, key: `flow:p${index}` }))
      await flush()
      expect(dataOf(mocks.updateFlow)).toMatchObject({ id: `p${index}`, expectedUpdatedAt: null })
    }

    mocks.updateFlow.mockClear()
    mocks.state.pending = []
    seedLocal('flow', {
      ...flowRow({ id: 'sh1', shareChanged: true }),
      pendingAction: 'update',
      pendingPatch: { isPublic: true },
    })
    queue(entry({ kind: 'flow', id: 'sh1', key: 'flow:sh1' }))
    await flush()
    expect(mocks.updateFlow).not.toHaveBeenCalled()
    expect(dataOf(mocks.setFlowPublic)).toEqual({
      id: 'sh1',
      isPublic: false,
      expectedUpdatedAt: null,
    })

    mocks.setFlowPublic.mockClear()
    mocks.state.pending = []
    seedLocal('flow', {
      ...flowRow({ id: 'sh2' }),
      pendingAction: 'update',
      pendingPatch: { name: 'N', isPublic: true },
    })
    mocks.updateFlow.mockResolvedValue({ updatedAt: 'v1' })
    queue(entry({ kind: 'flow', id: 'sh2', key: 'flow:sh2' }))
    await flush()
    expect(dataOf(mocks.setFlowPublic)).toEqual({
      id: 'sh2',
      isPublic: false,
      expectedUpdatedAt: 'v1',
    })
  })

  it('short-circuits flow updates on update and public conflicts', async () => {
    await startSync()
    mocks.updateFlow.mockResolvedValue({ conflict: 'stale' })
    seedLocal('flow', {
      ...flowRow({ shareChanged: true }),
      pendingAction: 'update',
      pendingPatch: { name: 'N' },
    })
    queue(entry({ kind: 'flow', id: 'fl1' }))
    await flush()
    expect(mocks.setFlowPublic).not.toHaveBeenCalled()

    mocks.state.pending = []
    mocks.updateFlow.mockResolvedValue({ updatedAt: 'v1' })
    mocks.setFlowPublic.mockResolvedValue({ conflict: 'trashed' })
    seedLocal('flow', {
      ...flowRow({ id: 'fl2', shareChanged: true }),
      pendingAction: 'update',
      pendingPatch: { name: 'N' },
    })
    queue(entry({ kind: 'flow', id: 'fl2', key: 'flow:fl2' }))
    await flush()
    expect(mocks.setFlowPublic).toHaveBeenCalled()
  })

  it('deletes flows and skips unsynced creates or missing rows', async () => {
    await startSync()
    seedLocal('flow', { ...flowRow(), pendingBaseUpdatedAt: 'base' })
    queue(entry({ kind: 'flow', id: 'fl1', action: 'delete' }))
    await flush()
    expect(dataOf(mocks.deleteFlow)).toEqual({ id: 'fl1', expectedUpdatedAt: 'base' })

    mocks.deleteFlow.mockClear()
    mocks.state.pending = []
    seedLocal('flow', { ...flowRow({ id: 'fl2' }), pendingAction: 'create' })
    mocks.getLocalRow.mockResolvedValueOnce(flowRow({ id: 'fl2' }))
    queue(entry({ kind: 'flow', id: 'fl2', action: 'delete', key: 'flow:fl2' }))
    await flush()
    expect(mocks.deleteFlow).not.toHaveBeenCalled()

    mocks.state.pending = []
    queue(entry({ kind: 'flow', id: 'missing', action: 'delete', key: 'flow:missing' }))
    await flush()
    expect(dataOf(mocks.deleteFlow)).toEqual({ id: 'missing', expectedUpdatedAt: null })

    mocks.state.pending = []
    queue(entry({ kind: 'flow', id: 'missing-up', key: 'flow:missing-up' }))
    await flush()
    expect(mocks.updateFlow).not.toHaveBeenCalled()
  })
})
