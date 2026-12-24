import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => {
  const store = {
    getLocalStoreRecordSync: vi.fn(),
    listLocalStoreSync: vi.fn(),
  }
  const make = (_prefix: string) => ({
    list: vi.fn(async (..._args: any[]): Promise<any[]> => []),
    get: vi.fn(async (..._args: any[]): Promise<any> => null),
    save: vi.fn(async (..._args: any[]): Promise<any> => undefined),
    remove: vi.fn(async (..._args: any[]): Promise<any> => undefined),
  })
  return {
    store,
    agent: make('agent'),
    event: make('event'),
    flow: make('flow'),
    form: make('form'),
    goal: make('goal'),
    idea: make('idea'),
    totp: make('totp'),
    vault: make('vault'),
  }
})

vi.mock('../offline/store', () => mocks.store)
vi.mock('../offline/agent-store', () => ({
  listLocalAgentSessions: mocks.agent.list,
  getLocalAgentSession: mocks.agent.get,
  saveLocalAgentSession: mocks.agent.save,
  deleteLocalAgentSession: mocks.agent.remove,
}))
vi.mock('../offline/event-store', () => ({
  listLocalEvents: mocks.event.list,
  getLocalEvent: mocks.event.get,
  saveLocalEvent: mocks.event.save,
  deleteLocalEvent: mocks.event.remove,
}))
vi.mock('../offline/flow-store', () => ({
  listLocalFlows: mocks.flow.list,
  getLocalFlow: mocks.flow.get,
  saveLocalFlow: mocks.flow.save,
  deleteLocalFlow: mocks.flow.remove,
}))
vi.mock('../offline/form-store', () => ({
  listLocalForms: mocks.form.list,
  getLocalForm: mocks.form.get,
  saveLocalForm: mocks.form.save,
  deleteLocalForm: mocks.form.remove,
}))
vi.mock('../offline/goal-store', () => ({
  listLocalGoals: mocks.goal.list,
  getLocalGoal: mocks.goal.get,
  saveLocalGoal: mocks.goal.save,
  deleteLocalGoal: mocks.goal.remove,
}))
vi.mock('../offline/idea-store', () => ({
  listLocalIdeas: mocks.idea.list,
  getLocalIdea: mocks.idea.get,
  saveLocalIdea: mocks.idea.save,
  deleteLocalIdea: mocks.idea.remove,
}))
vi.mock('../offline/totp-store', () => ({
  listLocalTotpItems: mocks.totp.list,
  saveLocalTotpItem: mocks.totp.save,
  deleteLocalTotpItem: mocks.totp.remove,
}))
vi.mock('../offline/vault-store', () => ({
  listLocalVaultItems: mocks.vault.list,
  saveLocalVaultItem: mocks.vault.save,
  deleteLocalVaultItem: mocks.vault.remove,
}))

import {
  CACHE_BY_KIND,
  getLocalRow,
  getLocalRowSync,
  isDeletedRow,
  isPendingRow,
  KIND_BY_STORE,
  listLocalRows,
  listLocalRowsSync,
  removeLocalRow,
  saveLocalRow,
  STORE_BY_KIND,
  stripLocalMarkers,
} from './registry'
import type { ObjectKind } from './queue'

const kinds: ObjectKind[] = ['goal', 'idea', 'event', 'form', 'flow', 'vault', 'totp', 'agent']

beforeEach(() => {
  vi.clearAllMocks()
  for (const item of [
    mocks.agent,
    mocks.event,
    mocks.flow,
    mocks.form,
    mocks.goal,
    mocks.idea,
    mocks.totp,
    mocks.vault,
  ]) {
    item.list.mockResolvedValue([])
    item.get.mockResolvedValue(null)
    item.save.mockResolvedValue(undefined)
    item.remove.mockResolvedValue(undefined)
  }
  mocks.store.listLocalStoreSync.mockReturnValue([])
  mocks.store.getLocalStoreRecordSync.mockReturnValue(null)
})

describe('registry maps', () => {
  it('maps every kind to its store and cache', () => {
    expect(STORE_BY_KIND).toEqual({
      goal: 'goals',
      idea: 'ideas',
      event: 'events',
      form: 'forms',
      flow: 'flows',
      vault: 'vault',
      totp: 'totp',
      agent: 'agentSessions',
    })
    expect(CACHE_BY_KIND).toEqual({
      goal: 'goals',
      idea: 'ideas',
      event: 'events',
      form: 'forms',
      flow: 'flows',
      vault: 'vault:secrets',
      totp: 'vault:totp',
      agent: 'agent-sessions',
    })
    expect(KIND_BY_STORE).toEqual({
      goals: 'goal',
      ideas: 'idea',
      events: 'event',
      forms: 'form',
      flows: 'flow',
      vault: 'vault',
      totp: 'totp',
      agentSessions: 'agent',
    })
  })
})

describe('sync registry accessors', () => {
  it('delegates list and get to the matching local store', () => {
    mocks.store.listLocalStoreSync.mockReturnValue([{ id: 'a' }])
    expect(listLocalRowsSync('idea')).toEqual([{ id: 'a' }])
    expect(mocks.store.listLocalStoreSync).toHaveBeenCalledWith('ideas')

    mocks.store.getLocalStoreRecordSync.mockReturnValue({ id: 'b' })
    expect(getLocalRowSync('form', 'b')).toEqual({ id: 'b' })
    expect(mocks.store.getLocalStoreRecordSync).toHaveBeenCalledWith('forms', 'b')
  })
})

describe('async registry accessors', () => {
  it('lists rows for every kind', async () => {
    for (const kind of kinds) {
      const row = { id: `${kind}-1` }
      const item = mocks[kind as keyof typeof mocks] as typeof mocks.goal
      item.list.mockResolvedValueOnce([row])
      await expect(listLocalRows(kind)).resolves.toEqual([row])
      expect(item.list).toHaveBeenCalledTimes(1)
    }
  })

  it('gets rows directly for direct stores and searches for vault and totp', async () => {
    for (const kind of ['goal', 'idea', 'event', 'form', 'flow', 'agent'] as const) {
      const item = mocks[kind]
      item.get.mockResolvedValueOnce({ id: 'x', source: kind })
      await expect(getLocalRow(kind, 'x')).resolves.toEqual({ id: 'x', source: kind })
      expect(item.get).toHaveBeenCalledWith('x')
    }

    mocks.vault.list.mockResolvedValueOnce([{ id: 'v1' }, { id: 'v2' }])
    await expect(getLocalRow('vault', 'v2')).resolves.toEqual({ id: 'v2' })
    mocks.vault.list.mockResolvedValueOnce([{ id: 'v1' }])
    await expect(getLocalRow('vault', 'missing')).resolves.toBeNull()

    mocks.totp.list.mockResolvedValueOnce([{ id: 't1' }, { id: 't2' }])
    await expect(getLocalRow('totp', 't2')).resolves.toEqual({ id: 't2' })
    mocks.totp.list.mockResolvedValueOnce([{ id: 't1' }])
    await expect(getLocalRow('totp', 'missing')).resolves.toBeNull()
  })

  it('saves and deletes rows for every kind', async () => {
    for (const kind of kinds) {
      const item = mocks[kind as keyof typeof mocks] as typeof mocks.goal
      const row = { id: `save-${kind}` }
      await saveLocalRow(kind, row)
      expect(item.save).toHaveBeenCalledWith(row)
      await removeLocalRow(kind, row.id)
      expect(item.remove).toHaveBeenCalledWith(row.id)
    }
  })
})

describe('row marker helpers', () => {
  it('detects pending and deleted rows', () => {
    expect((isPendingRow as any)({ id: 'a' })).toBe(false)
    expect((isPendingRow as any)({ id: 'a', pendingAction: 'create' })).toBe(true)
    expect((isPendingRow as any)({ id: 'a', pendingDelete: true })).toBe(true)
    expect((isPendingRow as any)({ id: 'a', pendingKind: 'update' })).toBe(true)
    expect((isPendingRow as any)({ id: 'a', pendingSend: true })).toBe(true)
    expect((isPendingRow as any)({ id: 'a', pendingMove: true })).toBe(true)

    expect((isDeletedRow as any)({ id: 'a' })).toBe(false)
    expect((isDeletedRow as any)({ id: 'a', pendingDelete: true })).toBe(true)
    expect((isDeletedRow as any)({ id: 'a', pendingKind: 'delete' })).toBe(true)
    expect((isDeletedRow as any)({ id: 'a', pendingKind: 'update' })).toBe(false)
  })

  it('strips local-only markers without mutating the input', () => {
    const row = {
      id: 'a',
      title: 'Keep',
      localOnly: true,
      pendingAction: 'update',
      pendingDelete: true,
      pendingKind: 'update',
      pendingType: 'idea',
      pendingMetadata: { a: 1 },
      pendingAccount: 'u1',
      pendingBaseUpdatedAt: 'base',
      pendingPatch: { title: 'x' },
      pendingSend: true,
      shareChanged: true,
      pendingMove: true,
      pendingMoveSource: 'w1',
      pendingMoveTarget: 'w2',
    }
    const stripped = stripLocalMarkers(row)
    expect(stripped).toEqual({ id: 'a', title: 'Keep' })
    expect(row.pendingAction).toBe('update')
    expect(stripped).not.toBe(row)
  })
})
