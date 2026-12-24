import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => {
  const table = (name: string) =>
    new Proxy({ __table: name } as Record<string, unknown>, {
      get(target, column) {
        if (column === '__table') return name
        if (typeof column === 'symbol') return undefined
        const key = String(column)
        if (!(key in target)) target[key] = { table: name, column: key }
        return target[key]
      },
    })

  const state = {
    tables: {} as Record<string, unknown[]>,
    updates: [] as Array<{ table: string; set: Record<string, unknown>; where: unknown }>,
    updateReturning: {} as Record<string, unknown[]>,
    inserts: [] as Array<{ table: string; values: Record<string, unknown> }>,
    insertErrors: [] as Error[],
    upserts: [] as Array<{ table: string; opts: unknown }>,
    deletes: [] as Array<{ table: string; where: unknown }>,
    deleteErrors: [] as Error[],
    ulidCounter: 0,
  }

  const resolveEntry = (entry: unknown) => {
    if (entry && typeof entry === 'object' && '__reject' in entry) {
      return Promise.reject((entry as { __reject: unknown }).__reject)
    }
    return Promise.resolve(entry)
  }

  const takeSelect = (tableName: string) => {
    const queue = state.tables[tableName]
    if (!queue || queue.length === 0) {
      return Promise.reject(new Error(`No queued select for table ${tableName}`))
    }
    return resolveEntry(queue.shift())
  }

  const createSelect = () => {
    const tableName = { value: 'unknown' }
    const chain: Record<string, any> = {
      from(tableRef: any) {
        tableName.value = tableRef?.__table ?? 'unknown'
        return chain
      },
      leftJoin() {
        return chain
      },
      innerJoin() {
        return chain
      },
      where() {
        return chain
      },
      orderBy() {
        return chain
      },
      limit() {
        return chain
      },
      then(resolve: (v: unknown) => unknown, reject?: (r: unknown) => unknown) {
        return takeSelect(tableName.value).then(resolve, reject)
      },
      catch(onRejected: (reason: unknown) => unknown) {
        return takeSelect(tableName.value).catch(onRejected)
      },
    }
    return chain
  }

  const createUpdate = (tableRef: any) => {
    const op = {
      table: tableRef?.__table ?? 'unknown',
      set: {} as Record<string, unknown>,
      where: null as unknown,
      returning: false,
    }
    const chain: Record<string, any> = {
      set(values: Record<string, unknown>) {
        op.set = values
        return chain
      },
      where(where: unknown) {
        op.where = where
        state.updates.push(op)
        return chain
      },
      returning() {
        op.returning = true
        return chain
      },
      then(resolve: (v: unknown) => unknown, reject?: (r: unknown) => unknown) {
        if (!op.returning) return Promise.resolve(undefined).then(resolve, reject)
        const queue = state.updateReturning[op.table]
        const entry = queue && queue.length > 0 ? queue.shift() : []
        return resolveEntry(entry).then(resolve, reject)
      },
      catch(onRejected: (reason: unknown) => unknown) {
        if (!op.returning) return Promise.resolve(undefined).catch(onRejected)
        const queue = state.updateReturning[op.table]
        const entry = queue && queue.length > 0 ? queue.shift() : []
        return resolveEntry(entry).catch(onRejected)
      },
    }
    return chain
  }

  const createInsert = (tableRef: any) => ({
    values(values: Record<string, unknown>) {
      const tableName = tableRef?.__table ?? 'unknown'
      state.inserts.push({ table: tableName, values })
      const error = state.insertErrors.shift()
      const promise = error ? Promise.reject(error) : Promise.resolve()
      const chain: Record<string, any> = {
        onConflictDoUpdate(opts: unknown) {
          state.upserts.push({ table: tableName, opts })
          return promise
        },
        onConflictDoNothing() {
          return promise
        },
        then(resolve: (v: unknown) => unknown, reject?: (r: unknown) => unknown) {
          return promise.then(resolve, reject)
        },
        catch(onRejected: (reason: unknown) => unknown) {
          return promise.catch(onRejected)
        },
      }
      return chain
    },
  })

  const createDelete = (tableRef: any) => ({
    where(where: unknown) {
      state.deletes.push({ table: tableRef?.__table ?? 'unknown', where })
      const error = state.deleteErrors.shift()
      return error ? Promise.reject(error) : Promise.resolve()
    },
  })

  return {
    state,
    createSelect,
    createUpdate,
    createInsert,
    createDelete,
    reject: (error: unknown) => ({ __reject: error }),
    getRequestHeaders: vi.fn(() => new Headers()),
    getCookie: vi.fn(),
    setCookie: vi.fn(),
    ulid: vi.fn(),
    and: vi.fn((...items: unknown[]) => ({ op: 'and', items })),
    asc: vi.fn((value: unknown) => ({ op: 'asc', value })),
    desc: vi.fn((value: unknown) => ({ op: 'desc', value })),
    eq: vi.fn((left: unknown, right: unknown) => ({ op: 'eq', left, right })),
    inArray: vi.fn((left: unknown, right: unknown) => ({ op: 'inArray', left, right })),
    isNull: vi.fn((value: unknown) => ({ op: 'isNull', value })),
    or: vi.fn((...items: unknown[]) => ({ op: 'or', items })),
    sql: vi.fn((...args: unknown[]) => ({ op: 'sql', args })),
    authApi: { getSession: vi.fn() },
    schema: {
      collaborators: table('collaborators'),
      profiles: table('profiles'),
      user: table('user'),
      workspaceInviteUses: table('workspaceInviteUses'),
      workspaceKeyEnvelopes: table('workspaceKeyEnvelopes'),
      workspaceKeys: table('workspaceKeys'),
      workspaceMembers: table('workspaceMembers'),
      workspaceObjects: table('workspaceObjects'),
      workspaceScopedInvites: table('workspaceScopedInvites'),
      workspaces: table('workspaces'),
    },
    ensureWorkspaceInviteSchema: vi.fn(),
    resolveUserAvatar: vi.fn(),
    resolveUserAvatars: vi.fn(),
    createNotification: vi.fn(),
    notifyWorkspaceCollaborator: vi.fn(),
    broadcastRealtimeEvent: vi.fn(),
    assertCanCreateWorkspace: vi.fn(),
    assertWorkspaceMemberCapacity: vi.fn(),
    revokeWorkspaceAccessTokensForUser: vi.fn(),
  }

})

vi.mock('@kylrix/protocol', () => ({ ulid: mocks.ulid }))

vi.mock('@tanstack/react-start', () => ({
  createServerFn: () => {
    let validate = (input: unknown) => input
    const base = {
      validator: (fn: (input: unknown) => unknown) => {
        validate = fn
        return base
      },
      handler: (handler: (context: { data: any }) => unknown) => {
        return (options?: unknown) =>
          handler({
            data: validate(
              options && typeof options === 'object' && 'data' in options
                ? (options as { data: unknown }).data
                : options,
            ),
          })
      },
    }
    return base
  },

}))

vi.mock('@tanstack/react-start/server', () => ({
  getCookie: mocks.getCookie,
  getRequestHeaders: mocks.getRequestHeaders,
  setCookie: mocks.setCookie,

}))

vi.mock('drizzle-orm', () => ({
  and: mocks.and,
  asc: mocks.asc,
  desc: mocks.desc,
  eq: mocks.eq,
  inArray: mocks.inArray,
  isNull: mocks.isNull,
  or: mocks.or,
  sql: mocks.sql,

}))

vi.mock('./auth', () => ({
  auth: { api: { getSession: mocks.authApi.getSession } },

}))

vi.mock('./avatars', () => ({
  resolveUserAvatar: mocks.resolveUserAvatar,
  resolveUserAvatars: mocks.resolveUserAvatars,

}))

vi.mock('./db/client', () => ({
  db: {
    select: vi.fn(() => mocks.createSelect()),
    update: vi.fn((tableRef: unknown) => mocks.createUpdate(tableRef)),
    insert: vi.fn((tableRef: unknown) => mocks.createInsert(tableRef)),
    delete: vi.fn((tableRef: unknown) => mocks.createDelete(tableRef)),
  },

}))

vi.mock('./db/schema', () => mocks.schema)

vi.mock('./db/migrate-workspaces', () => ({
  ensureWorkspaceInviteSchema: mocks.ensureWorkspaceInviteSchema,

}))

vi.mock('./notifications-send', () => ({
  createNotification: mocks.createNotification,
  notifyWorkspaceCollaborator: mocks.notifyWorkspaceCollaborator,

}))

vi.mock('./realtime', () => ({
  broadcastRealtimeEvent: mocks.broadcastRealtimeEvent,

}))

vi.mock('./billing/entitlements', () => ({
  assertCanCreateWorkspace: mocks.assertCanCreateWorkspace,
  assertWorkspaceMemberCapacity: mocks.assertWorkspaceMemberCapacity,

}))

vi.mock('./pats', () => ({
  revokeWorkspaceAccessTokensForUser: mocks.revokeWorkspaceAccessTokensForUser,

}))

import * as ws from './workspaces'

const state = mocks.state

const isReject = (value: unknown) =>
  Boolean(value && typeof value === 'object' && '__reject' in value)

const queue = (table: string, ...batches: unknown[]) => {
  const list = (state.tables[table] ??= [])
  for (const batch of batches) {
    if (Array.isArray(batch) && batch.length > 0 && batch.every((item) => Array.isArray(item) || isReject(item))) {
      list.push(...batch)
    } else {
      list.push(batch)
    }
  }

}

const signIn = (id = 'user-1') =>
  mocks.authApi.getSession.mockResolvedValue({ user: { id } })

const personalWorkspaceRow = (userId = 'user-1') => ({
  id: userId,
  inviteCode: 'personal-code',
  creatorId: userId,
  ownerId: userId,

})

const personalMemberRow = (userId = 'user-1') => ({
  id: 'pm-1',
  role: 'owner',
  accessScope: 'admin',
  keychainScope: true,
  userId,

})

const setupExistingPersonal = (
  userId = 'user-1',
  ownedRows: unknown[] = [{ id: userId }],
  membershipRows: unknown[] = [],
) => {
  queue('workspaces', [personalWorkspaceRow(userId)], ownedRows)
  queue('workspaceMembers', [personalMemberRow(userId)], membershipRows)
}

beforeEach(() => {
  state.tables = {}
  state.updates = []
  state.updateReturning = {}
  state.inserts = []
  state.insertErrors = []
  state.upserts = []
  state.deletes = []
  state.deleteErrors = []
  state.ulidCounter = 0
  mocks.ulid.mockReset().mockImplementation(() => `ulid-${++state.ulidCounter}`)
  mocks.getRequestHeaders.mockReset().mockReturnValue(new Headers())
  mocks.getCookie.mockReset().mockReturnValue(undefined)
  mocks.setCookie.mockReset()
  mocks.authApi.getSession.mockReset().mockResolvedValue(null)
  mocks.ensureWorkspaceInviteSchema.mockReset().mockResolvedValue(undefined)
  mocks.resolveUserAvatar.mockReset().mockResolvedValue('avatar-1')
  mocks.resolveUserAvatars.mockReset().mockResolvedValue(new Map())
  mocks.createNotification.mockReset().mockResolvedValue(undefined)
  mocks.notifyWorkspaceCollaborator.mockReset().mockResolvedValue(undefined)
  mocks.broadcastRealtimeEvent.mockReset().mockResolvedValue(undefined)
  mocks.assertCanCreateWorkspace.mockReset().mockResolvedValue(undefined)
  mocks.assertWorkspaceMemberCapacity.mockReset().mockResolvedValue(undefined)
  mocks.revokeWorkspaceAccessTokensForUser.mockReset().mockResolvedValue(undefined)
  mocks.eq.mockClear()
  mocks.and.mockClear()
  mocks.or.mockClear()
  mocks.inArray.mockClear()
  mocks.isNull.mockClear()
  mocks.sql.mockClear()

})

describe('updateWorkspace', () => {
  it('validates auth and optional input branches', async () => {
    await expect((ws.updateWorkspace as any)({ data: { id: 'ws-1' } })).rejects.toThrow(
      'Sign in to update a workspace',
    )
  })

  it('requires ownership and non-empty names', async () => {
    signIn('user-1')
    queue('workspaces', [])
    await expect(
      (ws.updateWorkspace as any)({ data: { id: 'ws-1', name: 'New' } }),
    ).rejects.toThrow('Only the workspace owner can change its details')

    queue('workspaces', [[{ id: 'ws-1' }]])
    await expect(
      (ws.updateWorkspace as any)({ data: { id: 'ws-1', name: '   ' } }),
    ).rejects.toThrow('Give the workspace a name')
  })

  it('updates name and description and broadcasts', async () => {
    signIn('user-1')
    queue('workspaces', [[{ id: 'ws-1' }]])
    await expect(
      (ws.updateWorkspace as any)({
        data: { id: 'ws-1', name: '  New  ', description: '  Desc  ' },
      }),
    ).resolves.toEqual({ id: 'ws-1' })
    expect(state.updates[0]).toMatchObject({
      table: 'workspaces',
      set: { name: 'New', description: 'Desc' },
    })
    expect(mocks.broadcastRealtimeEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        payload: expect.objectContaining({ name: 'New', description: 'Desc' }),
      }),
    )
  })

  it('updates only timestamps when no fields are provided', async () => {
    signIn('user-1')
    queue('workspaces', [[{ id: 'ws-1' }]])
    await (ws.updateWorkspace as any)({ data: { id: 'ws-1' } })
    expect(state.updates[0].set).not.toHaveProperty('name')
    expect(state.updates[0].set).toHaveProperty('updatedAt')
    const payload = mocks.broadcastRealtimeEvent.mock.calls.at(-1)?.[0].payload
    expect(payload).not.toHaveProperty('name')
    expect(payload).not.toHaveProperty('description')
  })

  it('upgrades personal workspaces before ownership checks', async () => {
    signIn('user-1')
    queue('workspaces', [personalWorkspaceRow()], [[{ id: 'user-1' }]])
    queue('workspaceMembers', [personalMemberRow()])
    await (ws.updateWorkspace as any)({ data: { id: 'user-1', name: 'Renamed' } })
    expect(state.updates[0].set.name).toBe('Renamed')
  })
})

describe('deleteWorkspace', () => {
  it('validates auth, personal workspace, and ownership', async () => {
    await expect((ws.deleteWorkspace as any)({ data: { id: 'ws-1' } })).rejects.toThrow(
      'Sign in to delete a workspace',
    )
    signIn('user-1')
    await expect((ws.deleteWorkspace as any)({ data: { id: 'user-1' } })).rejects.toThrow(
      'Your personal workspace cannot be deleted',
    )
    queue('workspaces', [])
    await expect((ws.deleteWorkspace as any)({ data: { id: 'ws-1' } })).rejects.toThrow(
      'Only the workspace owner can delete it',
    )
  })

  it('deletes workspace rows, invite data, members, and linked collaborators', async () => {
    signIn('user-1')
    queue('workspaces', [{ id: 'ws-1' }], [{ creatorId: 'user-1', ownerId: null }])
    queue('workspaceMembers', [{ userId: 'user-1' }])
    queue('workspaceObjects', [[{ entityId: 'obj-1' }]], [[{ entityId: 'obj-1' }]])
    queue('workspaceKeyEnvelopes', [[], []])
    await expect((ws.deleteWorkspace as any)({ data: { id: 'ws-1' } })).resolves.toEqual({
      id: 'ws-1',
    })
    const deletedTables = state.deletes.map((d) => d.table)
    expect(deletedTables).toEqual([
      'workspaceInviteUses',
      'workspaceScopedInvites',
      'workspaceMembers',
      'collaborators',
      'collaborators',
      'workspaceObjects',
      'workspaces',
    ])
    expect(mocks.broadcastRealtimeEvent).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'delete', payload: { id: 'ws-1', workspaceId: 'ws-1', deleted: true } }),
    )
  })

  it('adds the actor to recipients and retires keys after envelope revocation', async () => {
    signIn('user-1')
    queue('workspaces', [{ id: 'ws-1' }], [{ creatorId: 'creator', ownerId: null }])
    queue('workspaceMembers', [])
    queue('workspaceObjects', [{ entityId: 'obj-1' }], [{ entityId: 'obj-1' }])
    queue('workspaceKeyEnvelopes', [{ id: 'env-1' }], [])
    await (ws.deleteWorkspace as any)({ data: { id: 'ws-1' } })
    const call = mocks.broadcastRealtimeEvent.mock.calls[0][0]
    expect(call.recipientIds).toEqual(expect.arrayContaining(['creator', 'user-1']))
    expect(state.updates.some((u) => u.table === 'workspaceKeys')).toBe(true)
  })

  it('reports failures if recipient lookup rejects', async () => {
    signIn('user-1')
    queue('workspaces', [{ id: 'ws-1' }], mocks.reject(new Error('boo')))
    queue('workspaceMembers', mocks.reject(new Error('boo')))
    queue('workspaceObjects', [], [])
    queue('workspaceKeyEnvelopes', [])
    await expect((ws.deleteWorkspace as any)({ data: { id: 'ws-1' } })).resolves.toEqual({
      id: 'ws-1',
    })
  })
})

describe('leaveWorkspace', () => {
  it('validates auth and owner status', async () => {
    await expect((ws.leaveWorkspace as any)({ data: { id: 'ws-1' } })).rejects.toThrow(
      'Sign in to leave a workspace',
    )
    signIn('user-1')
    queue('workspaces', [[{ id: 'ws-1' }]])
    await expect((ws.leaveWorkspace as any)({ data: { id: 'ws-1' } })).rejects.toThrow(
      'Owners must delete the workspace instead of leaving it',
    )
  })

  it('removes membership, cleans up, and broadcasts leave', async () => {
    signIn('user-1')
    queue('workspaces', [], [{ creatorId: 'owner', ownerId: 'owner' }])
    queue('workspaceMembers', [[{ userId: 'owner' }]])
    queue('workspaceObjects', [[{ entityId: 'obj-1' }]])
    queue('workspaceKeyEnvelopes', [[{ id: 'env-1' }], []])
    await expect((ws.leaveWorkspace as any)({ data: { id: 'ws-1' } })).resolves.toEqual({
      id: 'ws-1',
    })
    expect(state.deletes.some((d) => d.table === 'workspaceMembers')).toBe(true)
    expect(state.updates.some((u) => u.table === 'workspaceKeys')).toBe(true)
    expect(mocks.broadcastRealtimeEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        recipientIds: expect.arrayContaining(['owner', 'user-1']),
        payload: expect.objectContaining({ removed: true, left: true }),
      }),
    )
  })

  it('does not duplicate actor in recipients', async () => {
    signIn('user-1')
    queue('workspaces', [], [{ creatorId: 'other', ownerId: null }])
    queue('workspaceMembers', [[{ userId: 'user-1' }, { userId: 'other' }]])
    queue('workspaceObjects', [])
    queue('workspaceKeyEnvelopes', [[], []])
    await (ws.leaveWorkspace as any)({ data: { id: 'ws-1' } })
    const call = mocks.broadcastRealtimeEvent.mock.calls[0][0]
    expect(call.recipientIds.filter((id: string) => id === 'user-1')).toHaveLength(1)
  })
})
