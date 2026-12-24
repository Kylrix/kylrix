// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

function deferredEvent<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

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
  const fns = {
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

describe('payload branch coverage', () => {
  const baseEvent = (overrides: Record<string, unknown> = {}) => ({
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

  const baseForm = (overrides: Record<string, unknown> = {}) => ({
    id: 'f1',
    title: 'Form',
    description: 'Desc',
    fields: ['Name'],
    detailFields: undefined,
    isPublished: false,
    isClosed: false,
    workspaceId: 'ws1',
    updatedAt: '2026-01-01T00:00:00Z',
    ...overrides,
  })

  const baseFlow = (overrides: Record<string, unknown> = {}) => ({
    id: 'fl1',
    name: 'Flow',
    description: 'Desc',
    kind: 'manual',
    workspaceId: undefined,
    detailSteps: undefined,
    detailTriggers: undefined,
    isPublic: false,
    updatedAt: '2026-01-01T00:00:00Z',
    ...overrides,
  })

  const baseVault = (overrides: Record<string, unknown> = {}) => ({
    id: 'v1',
    name: 'Secret',
    type: undefined,
    itemType: undefined,
    pendingType: undefined,
    fields: { password: 'pw' },
    metadata: undefined,
    pendingMetadata: undefined,
    dek: undefined,
    isPublic: false,
    isGuest: undefined,
    isShared: undefined,
    workspaceId: undefined,
    pendingKind: undefined,
    shareChanged: undefined,
    updatedAt: '2026-01-01T00:00:00Z',
    ...overrides,
  })

  const baseTotp = (overrides: Record<string, unknown> = {}) => ({
    id: 't1',
    encryptedSecret: 'enc',
    metadata: undefined,
    pendingMetadata: undefined,
    issuer: 'Issuer',
    accountName: 'Account',
    account: 'account',
    pendingAccount: undefined,
    url: 'otpauth://totp',
    algorithm: 'SHA1',
    digits: 6,
    period: 30,
    dek: 'dek',
    isPublic: false,
    isGuest: undefined,
    isShared: undefined,
    workspaceId: undefined,
    pendingKind: undefined,
    shareChanged: undefined,
    updatedAt: '2026-01-01T00:00:00Z',
    ...overrides,
  })

  it('covers goal create and update default branches', async () => {
    await startSync()
    mocks.createGoal.mockResolvedValueOnce({})
    seedLocal('goal', {
      id: 'g1',
      title: 'Title',
      description: 'Description',
      status: 'todo',
      priority: 'medium',
      dueDate: '',
      tags: [],
      isPublic: false,
      reminderEnabled: true,
      updatedAt: 'u1',
      pendingAction: 'create',
    })
    queue(entry({ kind: 'goal', id: 'g1' }))
    await flush()
    expect(mocks.setGoalPublic).not.toHaveBeenCalled()
    expect(mocks.setGoalReminderEnabled).not.toHaveBeenCalled()
    expect(mocks.writeCache).toHaveBeenCalledWith(
      'goals',
      [expect.objectContaining({ id: 'g1', updatedAt: 'u1' })],
    )

    mocks.createGoal.mockResolvedValueOnce({})
    mocks.setGoalPublic.mockResolvedValueOnce({})
    mocks.setGoalReminderEnabled.mockResolvedValueOnce({})
    seedLocal('goal', {
      id: 'g2',
      title: 'Title',
      description: 'Description',
      status: 'todo',
      priority: 'medium',
      dueDate: '',
      tags: [],
      isPublic: false,
      reminderEnabled: true,
      shareChanged: true,
      reminderChanged: true,
      updatedAt: 'u2',
      pendingAction: 'create',
    })
    queue(entry({ kind: 'goal', id: 'g2', key: 'goal:g2' }))
    await flush()
    expect(dataOf(mocks.setGoalPublic, 0)).toEqual({
      id: 'g2',
      isPublic: false,
      expectedUpdatedAt: null,
    })
    expect(dataOf(mocks.setGoalReminderEnabled, 0)).toEqual({
      id: 'g2',
      enabled: true,
      expectedUpdatedAt: null,
    })

    mocks.updateGoal.mockResolvedValueOnce({ updatedAt: 'v1' })
    seedLocal('goal', {
      ...row({ id: 'g3' }),
      pendingAction: 'update',
      pendingPatch: { title: true },
    })
    queue(entry({ kind: 'goal', id: 'g3', key: 'goal:g3' }))
    await flush()
    expect(dataOf(mocks.updateGoal, 0)).toEqual({
      id: 'g3',
      expectedUpdatedAt: null,
      title: 'Title',
    })

    mocks.setGoalPublic.mockResolvedValueOnce({})
    seedLocal('goal', {
      ...row({ id: 'g4' }),
      pendingAction: 'update',
      pendingPatch: { isPublic: true },
    })
    queue(entry({ kind: 'goal', id: 'g4', key: 'goal:g4' }))
    await flush()
    expect(dataOf(mocks.setGoalPublic, 1)).toEqual({
      id: 'g4',
      isPublic: false,
      expectedUpdatedAt: null,
    })

    seedLocal('goal', {
      ...row({ id: 'g5' }),
      pendingAction: 'update',
      pendingPatch: { unrelated: true },
    })
    queue(entry({ kind: 'goal', id: 'g5', key: 'goal:g5' }))
    await flush()
    expect(mocks.updateGoal).toHaveBeenCalledTimes(1)
  })

  it('covers idea partial patches without tags and non-object server responses', async () => {
    await startSync()
    mocks.updateIdea.mockResolvedValueOnce(null)
    seedLocal('idea', {
      id: 'i1',
      title: 'Idea',
      content: 'Content',
      tags: ['one'],
      isPinned: false,
      isPublic: false,
      updatedAt: 'u1',
      pendingAction: 'update',
      pendingPatch: { title: true },
    })
    queue(entry({ kind: 'idea', id: 'i1' }))
    await flush()
    expect(dataOf(mocks.updateIdea)).toEqual({
      id: 'i1',
      expectedUpdatedAt: null,
      title: 'Idea',
    })
  })

  it('covers event create and update default branches', async () => {
    await startSync()
    mocks.createEvent.mockResolvedValueOnce({})
    seedLocal('event', {
      ...baseEvent({ id: 'e1' }),
      pendingAction: 'create',
    })
    queue(entry({ kind: 'event', id: 'e1' }))
    await flush()
    expect(mocks.setEventPublic).not.toHaveBeenCalled()
    expect(mocks.setEventReminderEnabled).not.toHaveBeenCalled()

    mocks.createEvent.mockResolvedValueOnce({})
    mocks.setEventPublic.mockResolvedValueOnce({})
    mocks.setEventReminderEnabled.mockResolvedValueOnce({})
    seedLocal('event', {
      ...baseEvent({
        id: 'e2',
        isPublic: true,
        reminderEnabled: false,
        shareChanged: true,
        reminderChanged: true,
      }),
      pendingAction: 'create',
    })
    queue(entry({ kind: 'event', id: 'e2', key: 'event:e2' }))
    await flush()
    expect(dataOf(mocks.setEventPublic, 0)).toEqual({
      id: 'e2',
      isPublic: true,
      expectedUpdatedAt: null,
    })
    expect(dataOf(mocks.setEventReminderEnabled, 0)).toEqual({
      id: 'e2',
      enabled: false,
      expectedUpdatedAt: null,
    })

    mocks.updateEvent.mockResolvedValueOnce({ updatedAt: 'v1' })
    seedLocal('event', {
      ...baseEvent({
        id: 'e3',
        title: 'Event',
        location: 'Room',
        meetingUrl: 'https://meet',
      }),
      pendingAction: 'update',
      pendingPatch: { startTime: true },
    })
    queue(entry({ kind: 'event', id: 'e3', key: 'event:e3' }))
    await flush()
    expect(dataOf(mocks.updateEvent, 0)).toEqual({
      id: 'e3',
      expectedUpdatedAt: null,
      startTime: '2026-02-01T10:00:00Z',
    })

    mocks.updateEvent.mockResolvedValueOnce({ updatedAt: 'v1' })
    mocks.setEventPublic.mockResolvedValueOnce({ updatedAt: 'v2' })
    mocks.setEventReminderEnabled.mockResolvedValueOnce({})
    seedLocal('event', {
      ...baseEvent({ id: 'e4' }),
      pendingAction: 'update',
      pendingPatch: { title: true, isPublic: true, reminderEnabled: true },
    })
    queue(entry({ kind: 'event', id: 'e4', key: 'event:e4' }))
    await flush()
    expect(dataOf(mocks.updateEvent, 1)).toMatchObject({
      id: 'e4',
      expectedUpdatedAt: null,
      title: 'Event',
    })
    expect(dataOf(mocks.setEventPublic, 1)).toEqual({
      id: 'e4',
      isPublic: false,
      expectedUpdatedAt: 'v1',
    })
    expect(dataOf(mocks.setEventReminderEnabled, 1)).toEqual({
      id: 'e4',
      enabled: true,
      expectedUpdatedAt: 'v2',
    })

    seedLocal('event', {
      ...baseEvent({ id: 'e5' }),
      pendingAction: 'update',
      pendingPatch: { unrelated: true },
    })
    queue(entry({ kind: 'event', id: 'e5', key: 'event:e5' }))
    await flush()
    expect(mocks.updateEvent).toHaveBeenCalledTimes(2)

    mocks.setEventReminderEnabled.mockResolvedValueOnce({})
    seedLocal('event', {
      ...baseEvent({ id: 'e6', reminderEnabled: true }),
      pendingAction: 'update',
      pendingPatch: { reminderEnabled: true },
    })
    queue(entry({ kind: 'event', id: 'e6', key: 'event:e6' }))
    await flush()
    expect(dataOf(mocks.setEventReminderEnabled, 2)).toEqual({
      id: 'e6',
      enabled: true,
      expectedUpdatedAt: null,
    })
  })

  it('covers form create and update null base chains', async () => {
    await startSync()
    mocks.createForm.mockResolvedValueOnce({})
    mocks.updateForm.mockResolvedValueOnce({})
    mocks.setFormPublished.mockResolvedValueOnce({})
    mocks.setFormClosed.mockResolvedValueOnce({})
    seedLocal('form', {
      ...baseForm({
        id: 'f1',
        detailFields: [
          { id: 'd1', label: 'Detail', type: 'text', required: false, options: [] },
        ],
        isPublished: true,
        isClosed: true,
      }),
      pendingAction: 'create',
    })
    queue(entry({ kind: 'form', id: 'f1' }))
    await flush()
    expect(dataOf(mocks.updateForm, 0)).toMatchObject({ expectedUpdatedAt: null })
    expect(dataOf(mocks.setFormPublished, 0)).toEqual({
      id: 'f1',
      published: true,
      expectedUpdatedAt: null,
    })
    expect(dataOf(mocks.setFormClosed, 0)).toEqual({
      id: 'f1',
      closed: true,
      expectedUpdatedAt: null,
    })

    mocks.setFormPublished.mockResolvedValueOnce({})
    mocks.setFormClosed.mockResolvedValueOnce({})
    seedLocal('form', {
      ...baseForm({ id: 'f2' }),
      pendingAction: 'update',
      pendingPatch: { isPublished: true },
    })
    queue(entry({ kind: 'form', id: 'f2', key: 'form:f2' }))
    await flush()
    expect(dataOf(mocks.setFormPublished, 1)).toEqual({
      id: 'f2',
      published: false,
      expectedUpdatedAt: null,
    })
    expect(dataOf(mocks.setFormClosed, 1)).toEqual({
      id: 'f2',
      closed: false,
      expectedUpdatedAt: null,
    })
  })

  it('covers flow create and update default branches', async () => {
    await startSync()
    mocks.createFlow.mockResolvedValueOnce({})
    seedLocal('flow', { ...baseFlow({ id: 'fl1' }), pendingAction: 'create' })
    queue(entry({ kind: 'flow', id: 'fl1' }))
    await flush()
    expect(dataOf(mocks.createFlow, 0)).toMatchObject({ workspaceId: null })
    expect(mocks.updateFlow).not.toHaveBeenCalled()
    expect(mocks.setFlowPublic).not.toHaveBeenCalled()

    mocks.createFlow.mockResolvedValueOnce({})
    mocks.updateFlow.mockResolvedValueOnce({})
    mocks.setFlowPublic.mockResolvedValueOnce({})
    seedLocal('flow', {
      ...baseFlow({
        id: 'fl2',
        detailSteps: [{ title: 'Step' }],
        shareChanged: true,
        isPublic: true,
      }),
      pendingAction: 'create',
    })
    queue(entry({ kind: 'flow', id: 'fl2', key: 'flow:fl2' }))
    await flush()
    expect(dataOf(mocks.updateFlow, 0)).toMatchObject({ expectedUpdatedAt: null })
    expect(dataOf(mocks.setFlowPublic, 0)).toEqual({
      id: 'fl2',
      isPublic: true,
      expectedUpdatedAt: null,
    })

    seedLocal('flow', {
      ...baseFlow({ id: 'fl3' }),
      pendingAction: 'update',
      pendingPatch: { unrelated: true },
    })
    queue(entry({ kind: 'flow', id: 'fl3', key: 'flow:fl3' }))
    await flush()
    expect(mocks.updateFlow).toHaveBeenCalledTimes(1)
    expect(mocks.setFlowPublic).toHaveBeenCalledTimes(1)
  })

  it('covers vault metadata and update branch defaults', async () => {
    await startSync()
    mocks.createVaultSecret.mockResolvedValueOnce({})
    seedLocal('vault', {
      ...baseVault({
        id: 'v1',
        metadata: JSON.stringify({ type: '' }),
      }),
      pendingKind: 'create',
    })
    queue(entry({ kind: 'vault', id: 'v1' }))
    await flush()
    expect(dataOf(mocks.createVaultSecret, 0)).toMatchObject({ type: 'login' })
    expect(
      JSON.parse((dataOf(mocks.createVaultSecret, 0) as Record<string, unknown>).metadata as string),
    ).toMatchObject({ itemType: 'login' })

    mocks.createVaultSecret.mockResolvedValueOnce({})
    seedLocal('vault', {
      ...baseVault({
        id: 'v2',
        metadata: JSON.stringify({ type: 'card' }),
      }),
      pendingKind: 'create',
    })
    queue(entry({ kind: 'vault', id: 'v2', key: 'vault:v2' }))
    await flush()
    expect(dataOf(mocks.createVaultSecret, 1)).toMatchObject({ type: 'login' })
    expect(
      JSON.parse((dataOf(mocks.createVaultSecret, 1) as Record<string, unknown>).metadata as string),
    ).toMatchObject({ itemType: 'card' })

    mocks.createVaultSecret.mockResolvedValueOnce({})
    mocks.setVaultSecretPublic.mockResolvedValueOnce({})
    seedLocal('vault', {
      ...baseVault({
        id: 'v3',
        metadata: '{}',
        shareChanged: true,
      }),
      pendingKind: 'create',
    })
    queue(entry({ kind: 'vault', id: 'v3', key: 'vault:v3' }))
    await flush()
    expect(
      JSON.parse((dataOf(mocks.createVaultSecret, 2) as Record<string, unknown>).metadata as string),
    ).toMatchObject({ itemType: 'login' })
    expect(dataOf(mocks.setVaultSecretPublic, 0)).toEqual({
      id: 'v3',
      isPublic: false,
      expectedUpdatedAt: null,
    })

    mocks.updateVaultSecret.mockResolvedValueOnce({})
    seedLocal('vault', {
      ...baseVault({ id: 'v4', metadata: '{}' }),
      pendingKind: 'update',
      pendingPatch: { type: true },
    })
    queue(entry({ kind: 'vault', id: 'v4', key: 'vault:v4' }))
    await flush()
    expect(dataOf(mocks.updateVaultSecret, 0)).toMatchObject({
      id: 'v4',
      type: 'login',
      expectedUpdatedAt: null,
    })

    mocks.updateVaultSecret.mockResolvedValueOnce({})
    seedLocal('vault', {
      ...baseVault({ id: 'v5', metadata: '{}' }),
      pendingKind: 'update',
      pendingPatch: { workspaceId: true },
    })
    queue(entry({ kind: 'vault', id: 'v5', key: 'vault:v5' }))
    await flush()
    expect(dataOf(mocks.updateVaultSecret, 1)).toMatchObject({
      id: 'v5',
      workspaceId: null,
    })

    seedLocal('vault', {
      ...baseVault({ id: 'v6' }),
      pendingKind: 'update',
      pendingPatch: { unrelated: true },
    })
    queue(entry({ kind: 'vault', id: 'v6', key: 'vault:v6' }))
    await flush()
    expect(mocks.updateVaultSecret).toHaveBeenCalledTimes(2)
  })

  it('covers authenticator and agent default branch chains', async () => {
    await startSync()
    mocks.createTotpSecret.mockResolvedValueOnce({})
    mocks.setTotpSecretPublic.mockResolvedValueOnce({})
    seedLocal('totp', {
      ...baseTotp({ id: 't1', isPublic: true, shareChanged: true }),
      pendingKind: 'create',
    })
    queue(entry({ kind: 'totp', id: 't1' }))
    await flush()
    expect(dataOf(mocks.setTotpSecretPublic, 0)).toEqual({
      id: 't1',
      isPublic: true,
      expectedUpdatedAt: null,
    })

    mocks.updateTotpSecret.mockResolvedValueOnce({})
    seedLocal('totp', {
      ...baseTotp({ id: 't2' }),
      pendingKind: 'update',
      pendingPatch: { workspaceId: true },
    })
    queue(entry({ kind: 'totp', id: 't2', key: 'totp:t2' }))
    await flush()
    expect(dataOf(mocks.updateTotpSecret, 0)).toMatchObject({
      id: 't2',
      workspaceId: null,
      expectedUpdatedAt: null,
    })

    seedLocal('totp', {
      ...baseTotp({ id: 't3' }),
      pendingKind: 'update',
      pendingPatch: { unrelated: true },
    })
    queue(entry({ kind: 'totp', id: 't3', key: 'totp:t3' }))
    await flush()
    expect(mocks.updateTotpSecret).toHaveBeenCalledTimes(1)

    mocks.createAgentSession.mockResolvedValueOnce({})
    mocks.setAgentSessionPublic.mockResolvedValueOnce({})
    seedLocal('agent', {
      id: 'a1',
      title: 'Agent',
      isPinned: false,
      workspaceId: 'ws1',
      isPublic: true,
      shareChanged: true,
      pendingAction: 'create',
      updatedAt: 'u1',
    })
    queue(entry({ kind: 'agent', id: 'a1' }))
    await flush()
    expect(dataOf(mocks.setAgentSessionPublic, 0)).toEqual({
      id: 'a1',
      isPublic: true,
      expectedUpdatedAt: null,
    })

    mocks.createAgentSession.mockResolvedValueOnce({})
    seedLocal('agent', {
      id: 'a2',
      title: 'Agent',
      isPinned: false,
      workspaceId: 'ws1',
      isPublic: false,
      pendingAction: 'create',
      updatedAt: 'u2',
    })
    queue(entry({ kind: 'agent', id: 'a2', key: 'agent:a2' }))
    await flush()
    expect(mocks.createAgentSession).toHaveBeenCalledTimes(2)

    seedLocal('agent', {
      id: 'a3',
      title: 'Agent',
      isPinned: false,
      workspaceId: 'ws1',
      isPublic: false,
      pendingAction: 'update',
      pendingPatch: { unrelated: true },
      updatedAt: 'u3',
    })
    queue(entry({ kind: 'agent', id: 'a3', key: 'agent:a3' }))
    await flush()
    expect(mocks.updateAgentSession).not.toHaveBeenCalled()
  })

  it('covers vault and authenticator move payload fallbacks', async () => {
    await startSync()
    seedLocal('vault', {
      id: 'mv1',
      name: 'Vault',
      type: undefined,
      itemType: undefined,
      pendingType: undefined,
      fields: { password: 'pw' },
      metadata: '{}',
      pendingMoveTarget: 'ws-target',
      pendingMoveSource: undefined,
    })
    seedLocal('totp', {
      id: 'mt1',
      pendingAccount: '   ',
      issuer: '',
      accountName: undefined,
      account: 'Fallback Account',
      encryptedSecret: 'enc',
      metadata: '{}',
    })
    seedLocal('totp', {
      id: 'mt2',
      pendingAccount: undefined,
      issuer: undefined,
      accountName: undefined,
      account: undefined,
      encryptedSecret: 'enc',
      metadata: '{}',
    })
    queue(
      entry({ kind: 'vault', id: 'mv1', action: 'move', key: 'move:vault:mv1' }),
      entry({ kind: 'totp', id: 'mt1', action: 'move', key: 'move:totp:mt1' }),
      entry({ kind: 'totp', id: 'mt2', action: 'move', key: 'move:totp:mt2' }),
    )
    await flush()
    const vaultData = dataOf(mocks.moveObjectToWorkspace, 0) as Record<string, unknown>
    expect(vaultData.vault).toMatchObject({ type: 'login' })
    const totpData = dataOf(mocks.moveObjectToWorkspace, 1) as Record<string, unknown>
    expect(totpData.totp).toEqual({
      account: 'Fallback Account',
      encryptedSecret: 'enc',
      metadata: expect.any(String),
    })
    const totpFallback = dataOf(mocks.moveObjectToWorkspace, 2) as Record<string, unknown>
    expect(totpFallback.totp).toMatchObject({ account: 'Authenticator' })
  })
})

describe('finalization error and branch coverage', () => {
  it('tolerates storage failures during delete conflict finalization', async () => {
    await startSync()
    mocks.deleteGoal.mockResolvedValue({ conflict: 'trashed' })
    mocks.removeLocalRow.mockRejectedValueOnce(new Error('remove local'))
    mocks.writeCache.mockRejectedValueOnce(new Error('write cache'))
    mocks.state.caches.set('goals', [{ id: 'g1' }])
    seedLocal('goal', { ...row({ id: 'g1', updatedAt: 'same' }) })
    queue(entry({ kind: 'goal', id: 'g1', action: 'delete' }))
    await flush()
    expect(mocks.removeLocalRow).toHaveBeenCalledWith('goal', 'g1')
    expect(mocks.writeCache).toHaveBeenCalledWith('goals', [])
    expect(mocks.updatePending).not.toHaveBeenCalled()
  })

  it('covers restore conflict cleanup and changed local rows', async () => {
    await startSync()
    mocks.restoreTrashItem.mockResolvedValue({ conflict: 'trashed' })
    mocks.removeLocalRow.mockRejectedValueOnce(new Error('remove local'))
    mocks.removeTrashCacheItem.mockRejectedValueOnce(new Error('remove trash'))
    seedLocal('goal', {
      ...row({ id: 'g1', updatedAt: 'same' }),
      pendingAction: 'update',
    })
    queue(entry({ kind: 'goal', id: 'g1', action: 'restore' }))
    await flush()
    expect(mocks.removeLocalRow).toHaveBeenCalledWith('goal', 'g1')
    expect(mocks.removeTrashCacheItem).toHaveBeenCalledWith('goal', 'g1')
    expect(mocks.updatePending).not.toHaveBeenCalled()

    mocks.removeLocalRow.mockClear()
    mocks.removeTrashCacheItem.mockClear()
    const snapshot = { ...row({ id: 'g2', updatedAt: 'old' }), pendingAction: 'update' }
    const current = row({ id: 'g2', updatedAt: 'new' })
    mocks.getLocalRow
      .mockResolvedValueOnce(snapshot)
      .mockResolvedValueOnce(snapshot)
      .mockResolvedValueOnce(current)
    queue(entry({ kind: 'goal', id: 'g2', action: 'restore', key: 'goal:g2' }))
    await flush()
    expect(mocks.removeLocalRow).not.toHaveBeenCalled()
    expect(mocks.removeTrashCacheItem).toHaveBeenCalledWith('goal', 'g2')
  })

  it('covers upsert conflict changed rows and read failures', async () => {
    await startSync()
    mocks.updateGoal.mockResolvedValue({ conflict: 'trashed' })
    mocks.state.caches.set('goals', [{ id: 'g1' }])
    const snapshot = { ...row({ id: 'g1', updatedAt: 'old' }), pendingAction: 'update' }
    const current = row({ id: 'g1', updatedAt: 'new' })
    mocks.getLocalRow
      .mockResolvedValueOnce(snapshot)
      .mockResolvedValueOnce(snapshot)
      .mockResolvedValueOnce(current)
    queue(entry({ kind: 'goal', id: 'g1' }))
    await flush()
    expect(mocks.removeLocalRow).not.toHaveBeenCalled()
    expect(mocks.writeCache).toHaveBeenCalledWith('goals', [])

    mocks.state.pending = []
    mocks.removeLocalRow.mockClear()
    const snapshot2 = { ...row({ id: 'g2', updatedAt: 'same' }), pendingAction: 'update' }
    mocks.getLocalRow
      .mockResolvedValueOnce(snapshot2)
      .mockResolvedValueOnce(snapshot2)
      .mockRejectedValueOnce(new Error('read current failed'))
    queue(entry({ kind: 'goal', id: 'g2', key: 'goal:g2' }))
    await flush()
    expect(mocks.removeLocalRow).toHaveBeenCalledWith('goal', 'g2')
  })

  it('tolerates delete and restore finalization errors', async () => {
    await startSync()
    mocks.removeLocalRow.mockRejectedValueOnce(new Error('remove missing'))
    queue(entry({ kind: 'goal', id: 'missing', action: 'delete' }))
    await flush()
    expect(mocks.removeLocalRow).toHaveBeenCalledWith('goal', 'missing')
    expect(mocks.updatePending).not.toHaveBeenCalled()

    mocks.state.pending = []
    mocks.removeTrashCacheItem.mockRejectedValueOnce(new Error('remove trash'))
    const snapshot = { ...row({ id: 'g1', updatedAt: 'old' }) }
    mocks.getLocalRow
      .mockResolvedValueOnce(snapshot)
      .mockResolvedValueOnce(snapshot)
      .mockRejectedValueOnce(new Error('read current'))
    queue(entry({ kind: 'goal', id: 'g1', action: 'restore', key: 'goal:g1' }))
    await flush()
    expect(mocks.removeTrashCacheItem).toHaveBeenCalledWith('goal', 'g1')
    expect(mocks.writeCache).toHaveBeenCalledWith(
      'goals',
      [expect.objectContaining({ id: 'g1', updatedAt: SERVER_UPDATED_AT })],
    )
  })

  it('handles restore base fallbacks, missing timestamps, and cache errors', async () => {
    await startSync()
    mocks.restoreTrashItem.mockResolvedValueOnce({})
    seedLocal('goal', {
      ...row({ id: 'g1', updatedAt: 'old' }),
      pendingAction: 'update',
    })
    queue(entry({ kind: 'goal', id: 'g1', action: 'restore' }))
    await flush()
    expect(mocks.saveLocalRow).toHaveBeenCalledWith(
      'goal',
      expect.objectContaining({ id: 'g1', pendingBaseUpdatedAt: null }),
    )

    mocks.state.pending = []
    mocks.restoreTrashItem.mockResolvedValueOnce({})
    seedLocal('goal', {
      ...row({ id: 'g2', updatedAt: 'old' }),
      deletedAt: 'trash',
      isTrashed: true,
    })
    queue(entry({ kind: 'goal', id: 'g2', action: 'restore', key: 'goal:g2' }))
    await flush()
    const cached = mocks.state.caches.get('goals')?.find((item) => item.id === 'g2')
    expect(cached).toMatchObject({ id: 'g2', updatedAt: 'old' })
    expect(cached).not.toHaveProperty('deletedAt')

    mocks.state.pending = []
    mocks.restoreTrashItem.mockResolvedValue({ updatedAt: SERVER_UPDATED_AT })
    mocks.writeCache.mockRejectedValueOnce(new Error('write failed'))
    mocks.removeLocalRow.mockRejectedValueOnce(new Error('remove failed'))
    seedLocal('goal', {
      ...row({ id: 'g3', updatedAt: 'old' }),
      deletedAt: 'trash',
    })
    queue(entry({ kind: 'goal', id: 'g3', action: 'restore', key: 'goal:g3' }))
    await flush()
    expect(mocks.writeCache).toHaveBeenCalled()
    expect(mocks.removeLocalRow).toHaveBeenCalledWith('goal', 'g3')

    mocks.state.pending = []
    mocks.writeCache.mockRejectedValueOnce(new Error('snapshot write failed'))
    const snapshot = { ...row({ id: 'g4', updatedAt: 'old' }), deletedAt: 'trash' }
    mocks.getLocalRow
      .mockResolvedValueOnce(snapshot)
      .mockResolvedValueOnce(snapshot)
      .mockResolvedValueOnce(null)
    queue(entry({ kind: 'goal', id: 'g4', action: 'restore', key: 'goal:g4' }))
    await flush()
    expect(mocks.removeLocalRow).not.toHaveBeenCalledWith('goal', 'g4')

    mocks.state.pending = []
    mocks.invalidateCacheFreshness.mockRejectedValueOnce(new Error('invalidate failed'))
    queue(entry({ kind: 'goal', id: 'missing', action: 'restore', key: 'goal:missing' }))
    await flush()
    expect(mocks.invalidateCacheFreshness).toHaveBeenCalledWith('goals')
    expect(mocks.updatePending).not.toHaveBeenCalled()
  })

  it('handles stale rebase local read failures', async () => {
    await startSync()
    const snapshot = { ...row({ id: 'g1', updatedAt: 'old' }), pendingAction: 'update' }
    mocks.updateGoal.mockResolvedValue({
      conflict: 'stale',
      currentUpdatedAt: 'server-version',
    })
    mocks.getLocalRow
      .mockResolvedValueOnce(snapshot)
      .mockResolvedValueOnce(snapshot)
      .mockRejectedValueOnce(new Error('latest read failed'))
    queue(entry({ kind: 'goal', id: 'g1' }))
    await flush()
    expect(mocks.updatePending).toHaveBeenCalled()
    expect(mocks.saveLocalRow).not.toHaveBeenCalled()
  })

  it('recovers move targets with null workspace ids', async () => {
    await startSync({ drain: false })
    seedLocal('goal', {
      id: 'gmove-null',
      pendingMove: true,
      pendingMoveSource: undefined,
      pendingMoveTarget: undefined,
    })
    await flush()
    expect(mocks.enqueuePendingMove).toHaveBeenCalledWith('goal', 'gmove-null', {
      sourceWorkspaceId: null,
      targetWorkspaceId: null,
    })
  })
})

describe('remaining sync engine coverage', () => {
  it('tracks the earliest retry when multiple entries fail in one pass', async () => {
    await startSync()
    seedLocal('goal', { ...row({ id: 'g1' }), pendingAction: 'update' })
    seedLocal('goal', { ...row({ id: 'g2' }), pendingAction: 'update' })
    mocks.updateGoal
      .mockRejectedValueOnce(new Error('first failure'))
      .mockRejectedValueOnce(new Error('second failure'))
    queue(
      entry({ kind: 'goal', id: 'g1' }),
      entry({ kind: 'goal', id: 'g2', key: 'goal:g2' }),
    )
    await flush()
    expect(mocks.updatePending).toHaveBeenCalledTimes(2)
  })

  it('breaks the flush loop when the connection drops mid-pass', async () => {
    await startSync()
    seedLocal('goal', { ...row({ id: 'g1' }), pendingAction: 'update' })
    seedLocal('goal', { ...row({ id: 'g2' }), pendingAction: 'update' })
    queue(
      entry({ kind: 'goal', id: 'g1' }),
      entry({ kind: 'goal', id: 'g2', key: 'goal:g2' }),
    )
    mocks.updateGoal.mockImplementationOnce(async () => {
      mocks.state.online = false
      return { updatedAt: SERVER_UPDATED_AT }
    })
    await flush()
    expect(mocks.updateGoal).toHaveBeenCalledTimes(1)
    mocks.state.online = true
  })

  it('guards a scheduled flush that fires while offline', async () => {
    await startSync()
    seedLocal('goal', { ...row({ id: 'g1' }), pendingAction: 'update' })
    queue(entry({ kind: 'goal', id: 'g1' }))
    mod.nudgeSync()
    mocks.state.online = false
    await vi.advanceTimersByTimeAsync(250)
    expect(mocks.updateGoal).not.toHaveBeenCalled()
    mocks.state.online = true
  })

  it('handles non-forced flushes triggered while a flush is in flight', async () => {
    await startSync()
    seedLocal('goal', { ...row({ id: 'g1' }), pendingAction: 'update' })
    queue(entry({ kind: 'goal', id: 'g1' }))
    mocks.updateGoal.mockRejectedValueOnce(new Error('temporary failure'))
    await flush()
    expect(mocks.updateGoal).toHaveBeenCalledTimes(1)

    const gate = deferredEvent<unknown>()
    mocks.updateGoal.mockImplementationOnce(async () => {
      await gate.promise
      return { updatedAt: SERVER_UPDATED_AT }
    })
    const active = mod.flushPendingNow()
    await vi.advanceTimersByTimeAsync(0)
    expect(mocks.updateGoal).toHaveBeenCalledTimes(2)

    vi.advanceTimersByTime(1000)
    gate.resolve({})
    await active
    await Promise.resolve()
    expect(mocks.updateGoal).toHaveBeenCalledTimes(2)
  })

  it('ignores enabling and flushing immediately without timers', async () => {
    const fresh = await import('./sync')
    fresh.setSyncEnabled(true)
    fresh.setSyncEnabled(false)
    mod = fresh
    const cleanup = mod.initSyncEngine()
    cleanups.push(cleanup)
    mod.setSyncEnabled(true)
    await mod.flushPendingNow()
    vi.clearAllMocks()
    mod.flushImmediately()
    await vi.advanceTimersByTimeAsync(0)
    expect(mocks.updateGoal).not.toHaveBeenCalled()
  })

  it('suppresses error, conflict, and restore dispatch events without a window', async () => {
    await startSync()
    seedLocal('goal', { ...row({ id: 'g1' }), pendingAction: 'update' })
    queue(entry({ kind: 'goal', id: 'g1' }))
    mocks.updateGoal.mockImplementationOnce(async () => {
      mod.setSyncEnabled(false)
      throw new Error('failure')
    })
    try {
      vi.stubGlobal('window', undefined)
      await mod.flushPendingNow()
    } finally {
      vi.unstubAllGlobals()
    }
    expect(mocks.updatePending).toHaveBeenCalled()

    mod.setSyncEnabled(true)
    await mod.flushPendingNow()
    vi.clearAllMocks()
    mocks.updateGoal.mockResolvedValueOnce({ conflict: 'trashed' })
    mocks.restoreTrashItem.mockResolvedValueOnce({ updatedAt: SERVER_UPDATED_AT })
    seedLocal('goal', { ...row({ id: 'g2' }), pendingAction: 'update' })
    seedLocal('goal', { ...row({ id: 'g3', updatedAt: 'old' }), deletedAt: 'trash' })
    queue(
      entry({ kind: 'goal', id: 'g2', key: 'goal:g2' }),
      entry({ kind: 'goal', id: 'g3', action: 'restore', key: 'goal:g3' }),
    )
    try {
      vi.stubGlobal('window', undefined)
      await mod.flushPendingNow()
    } finally {
      vi.unstubAllGlobals()
    }
    expect(mocks.updateGoal).toHaveBeenCalled()
    expect(mocks.restoreTrashItem).toHaveBeenCalled()
  })
})
