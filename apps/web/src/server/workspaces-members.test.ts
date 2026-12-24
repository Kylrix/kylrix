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

describe('createWorkspace', () => {
  it('validates auth and name', async () => {
    await expect((ws.createWorkspace as any)({ data: { name: 'X' } })).rejects.toThrow(
      'Sign in to create a workspace',
    )
    signIn('user-1')
    await expect((ws.createWorkspace as any)({ data: { name: '   ' } })).rejects.toThrow(
      'Give the workspace a name',
    )
    await expect((ws.createWorkspace as any)({ data: {} })).rejects.toThrow(
      'Give the workspace a name',
    )
  })

  it('propagates entitlement errors', async () => {
    signIn('user-1')
    mocks.assertCanCreateWorkspace.mockRejectedValueOnce(new Error('limit reached'))
    await expect((ws.createWorkspace as any)({ data: { name: 'W' } })).rejects.toThrow(
      'limit reached',
    )
  })

  it('creates the workspace and owner membership', async () => {
    signIn('user-1')
    const result = await (ws.createWorkspace as any)({
      data: { name: '  Team  ', description: '  desc  ' },
    })
    expect(result).toEqual({ id: 'ulid-1', name: 'Team' })
    expect(state.inserts[0]).toMatchObject({
      table: 'workspaces',
      values: { id: 'ulid-1', name: 'Team', description: 'desc', keyScheme: 'pending' },
    })
    expect(state.inserts[1]).toMatchObject({
      table: 'workspaceMembers',
      values: { workspaceId: 'ulid-1', userId: 'user-1', role: 'owner' },
    })
    expect(mocks.broadcastRealtimeEvent).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'create', rowId: 'ulid-1' }),
    )
  })

  it('accepts default description', async () => {
    signIn('user-1')
    await (ws.createWorkspace as any)({ data: { name: 'Solo' } })
    expect(state.inserts[0].values.description).toBe('')
  })
})

describe('canManageWorkspace and setWorkspaceMemberPermissions', () => {
  it('checks admin access', async () => {
    queue('workspaces', [{ role: 'owner' }])
    await expect(ws.canManageWorkspace('user-1', 'ws-1')).resolves.toBe(true)
    queue('workspaces', [])
    queue('workspaceMembers', [{ role: 'member', accessScope: 'write', keychainScope: false }])
    await expect(ws.canManageWorkspace('user-1', 'ws-1')).resolves.toBe(false)
    queue('workspaces', [])
    queue('workspaceMembers', [])
    await expect(ws.canManageWorkspace('user-1', 'ws-1')).resolves.toBe(false)
  })

  it('updates permissions with keychain access', async () => {
    queue('workspaces', [{ keyScheme: 'wdek_v1' }], [{ keyScheme: 'wdek_v1' }])
    queue('workspaceKeys', [{ id: 'key-1' }])
    await ws.setWorkspaceMemberPermissions({
      workspaceId: 'ws-1',
      userId: 'target',
      scope: 'admin',
      keychainScope: true,
    })
    expect(state.updates[0]).toMatchObject({
      table: 'workspaceMembers',
      set: { role: 'admin', accessScope: 'admin', keychainScope: true },
    })
    expect(mocks.broadcastRealtimeEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        payload: expect.objectContaining({
          permissionsUpdated: true,
          scope: 'admin',
          keychainScope: true,
        }),
      }),
    )
  })

  it('revokes envelopes and retires the key when keychain access is removed', async () => {
    queue('workspaces', [{ keyScheme: 'pending' }])
    queue('workspaceKeyEnvelopes', [{ id: 'env-1' }])
    await ws.setWorkspaceMemberPermissions({
      workspaceId: 'ws-1',
      userId: 'target',
      scope: 'write',
      keychainScope: false,
    })
    expect(state.updates.map((u) => u.table)).toEqual([
      'workspaceMembers',
      'workspaceKeyEnvelopes',
      'workspaceKeys',
    ])
    expect(state.updates[2].set).toMatchObject({ status: 'rotated' })

    state.updates = []
    queue('workspaces', [{ keyScheme: 'pending' }])
    queue('workspaceKeyEnvelopes', [])
    await ws.setWorkspaceMemberPermissions({
      workspaceId: 'ws-1',
      userId: 'target',
      scope: 'read',
      keychainScope: false,
    })
    expect(state.updates.map((u) => u.table)).toEqual(['workspaceMembers'])
  })

  it('handles envelope lookup failures and retire failures', async () => {
    queue('workspaces', [{ keyScheme: 'pending' }])
    queue('workspaceKeyEnvelopes', [mocks.reject(new Error('nope'))])
    await ws.setWorkspaceMemberPermissions({
      workspaceId: 'ws-1',
      userId: 'target',
      scope: 'read',
      keychainScope: false,
    })
    expect(state.updates.map((u) => u.table)).toEqual(['workspaceMembers'])

    state.updates = []
    queue('workspaces', [{ keyScheme: 'pending' }])
    queue('workspaceKeyEnvelopes', [{ id: 'env-1' }])
    mocks.ensureWorkspaceInviteSchema
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new Error('retire failed'))
    await ws.setWorkspaceMemberPermissions({
      workspaceId: 'ws-1',
      userId: 'target',
      scope: 'read',
      keychainScope: false,
    })
    expect(state.updates.map((u) => u.table)).toEqual([
      'workspaceMembers',
      'workspaceKeyEnvelopes',
    ])
  })
})

describe('listWorkspaceMembers', () => {
  it('handles signed out and non-members', async () => {
    await expect((ws.listWorkspaceMembers as any)({ data: { workspaceId: 'ws-1' } })).resolves.toEqual([])
    signIn('user-1')
    queue('workspaces', [])
    queue('workspaceMembers', [])
    await expect((ws.listWorkspaceMembers as any)({ data: { workspaceId: 'ws-1' } })).resolves.toEqual([])
  })

  it('lists members with avatars and normalized scopes', async () => {
    signIn('user-1')
    queue('workspaces', [{ role: 'owner' }])
    queue('workspaceMembers', [
      {
        userId: 'user-1',
        role: 'owner',
        accessScope: 'admin',
        keychainScope: true,
        name: 'Me',
        email: 'me@x',
        username: null,
      },
      {
        userId: 'user-2',
        role: 'member',
        accessScope: 'read',
        keychainScope: false,
        name: 'Other',
        email: 'o@x',
        username: 'other',
      },
    ])
    mocks.resolveUserAvatars.mockResolvedValueOnce(new Map([['user-2', 'img-2']]))
    const result = await (ws.listWorkspaceMembers as any)({ data: { workspaceId: 'ws-1' } })
    expect(result).toEqual([
      {
        userId: 'user-1',
        name: 'Me',
        email: 'me@x',
        username: null,
        image: null,
        role: 'owner',
        scope: 'admin',
        keychainScope: true,
        isYou: true,
      },
      {
        userId: 'user-2',
        name: 'Other',
        email: 'o@x',
        username: 'other',
        image: 'img-2',
        role: 'member',
        scope: 'read',
        keychainScope: false,
        isYou: false,
      },
    ])
  })

  it('personal workspace member listing upgrades the workspace first', async () => {
    signIn('user-1')
    queue('workspaces', [personalWorkspaceRow()], [personalWorkspaceRow()], [personalWorkspaceRow()], [{ role: 'owner' }])
    queue('workspaceMembers', [personalMemberRow()], [personalMemberRow()], [
      {
        userId: 'user-1',
        role: 'owner',
        accessScope: 'admin',
        keychainScope: true,
        name: 'Me',
        email: 'me@x',
        username: 'me',
      },
    ])
    const result = await (ws.listWorkspaceMembers as any)({ data: { workspaceId: 'user-1' } })
    expect(result).toHaveLength(1)
  })
})

describe('findWorkspaceCollaboratorByIdentifier', () => {
  it('returns null for blank or handle-only input', async () => {
    await expect(ws.findWorkspaceCollaboratorByIdentifier('   ')).resolves.toBeNull()
    await expect(ws.findWorkspaceCollaboratorByIdentifier('@')).resolves.toBeNull()
  })

  it('returns null when no account matches', async () => {
    queue('user', [])
    await expect(ws.findWorkspaceCollaboratorByIdentifier('nobody')).resolves.toBeNull()
  })

  it('returns username and profile username with fallbacks', async () => {
    queue('user', [
      { id: 'u1', name: 'One', email: 'one@x', username: 'userone', profileUsername: 'profileone' },
    ])
    await expect(ws.findWorkspaceCollaboratorByIdentifier('@UserOne')).resolves.toEqual({
      id: 'u1',
      name: 'One',
      email: 'one@x',
      username: 'userone',
      profileUsername: 'profileone',
    })

    queue('user', [
      { id: 'u2', name: 'Two', email: 'two@x', username: null, profileUsername: 'profiletwo' },
    ])
    await expect(ws.findWorkspaceCollaboratorByIdentifier('two@x')).resolves.toEqual({
      id: 'u2',
      name: 'Two',
      email: 'two@x',
      username: 'profiletwo',
      profileUsername: 'profiletwo',
    })

    queue('user', [
      { id: 'u3', name: 'Three', email: 'three@x', username: null, profileUsername: null },
    ])
    await expect(ws.findWorkspaceCollaboratorByIdentifier('three@x')).resolves.toEqual({
      id: 'u3',
      name: 'Three',
      email: 'three@x',
      username: null,
      profileUsername: null,
    })
  })
})

describe('addWorkspaceMember', () => {
  const adminAccess = () => queue('workspaces', [{ role: 'owner' }])
  const enabledCollab = () => queue('workspaces', [{ keyScheme: 'pending' }])

  it('validates auth, identifier, and admin permissions', async () => {
    await expect(
      (ws.addWorkspaceMember as any)({ data: { workspaceId: 'ws-1', identifier: 'x' } }),
    ).rejects.toThrow('Sign in to manage members')

    signIn('user-1')
    await expect(
      (ws.addWorkspaceMember as any)({ data: { workspaceId: 'ws-1', identifier: '  ' } }),
    ).rejects.toThrow('Enter an email or username')

    queue('workspaces', [])
    queue('workspaceMembers', [])
    await expect(
      (ws.addWorkspaceMember as any)({ data: { workspaceId: 'ws-1', identifier: 'x' } }),
    ).rejects.toThrow('Only workspace admins can add members')
  })

  it('rejects disabling collaboration, missing accounts, self, and existing members', async () => {
    signIn('user-1')
    adminAccess()
    queue('workspaces', [{ keyScheme: 'legacy' }])
    await expect(
      (ws.addWorkspaceMember as any)({ data: { workspaceId: 'ws-1', identifier: 'x' } }),
    ).rejects.toThrow(ws.LEGACY_WORKSPACE_COLLABORATION_DISABLED_MESSAGE)

    adminAccess()
    enabledCollab()
    queue('user', [])
    await expect(
      (ws.addWorkspaceMember as any)({ data: { workspaceId: 'ws-1', identifier: 'x' } }),
    ).rejects.toThrow('No Kylrix account matches')

    adminAccess()
    enabledCollab()
    queue('user', [{ id: 'user-1', name: 'Me', email: 'me@x', username: 'me', profileUsername: null }])
    await expect(
      (ws.addWorkspaceMember as any)({ data: { workspaceId: 'ws-1', identifier: 'me' } }),
    ).rejects.toThrow('You are already in this workspace')

    adminAccess()
    enabledCollab()
    queue('user', [{ id: 'target', name: 'T', email: 't@x', username: 't', profileUsername: null }])
    queue('workspaceMembers', [{ id: 'member-existing' }])
    await expect(
      (ws.addWorkspaceMember as any)({ data: { workspaceId: 'ws-1', identifier: 't' } }),
    ).rejects.toThrow('That person is already a member')
  })

  it('adds a member when workspace row is missing and notifications are best effort', async () => {
    signIn('user-1')
    adminAccess()
    enabledCollab()
    queue('user', [{ id: 'target', name: 'T', email: 't@x', username: null, profileUsername: null }])
    queue('workspaceMembers', [])
    queue('workspaces', [])
    queue('user', [])
    mocks.notifyWorkspaceCollaborator.mockRejectedValueOnce(new Error('mail fail'))
    const result = await (ws.addWorkspaceMember as any)({
      data: { workspaceId: 'ws-1', identifier: 't@x', keychainScope: false },
    })
    expect(result).toMatchObject({
      userId: 'target',
      username: null,
      role: 'member',
      scope: 'write',
      keychainScope: false,
      isYou: false,
    })
    expect(mocks.assertWorkspaceMemberCapacity).toHaveBeenCalledWith('user-1', 'ws-1')
    expect(mocks.notifyWorkspaceCollaborator).toHaveBeenCalledWith(
      expect.objectContaining({
        inviterName: null,
        workspaceName: 'a workspace',
        recipientUsername: null,
      }),
    )
  })

  it('adds a keychain-scoped member with creator fallback and inviter name', async () => {
    signIn('user-1')
    adminAccess()
    enabledCollab()
    queue('user', [
      { id: 'target', name: 'T', email: 't@x', username: null, profileUsername: 'profile-t' },
    ])
    queue('workspaceMembers', [])
    queue('workspaces', [{ name: 'Team', creatorId: 'creator', ownerId: null }])
    queue('workspaces', [{ keyScheme: 'wdek_v1' }])
    queue('workspaceKeys', [{ id: 'key-1' }])
    queue('user', [{ name: 'Inviter', username: 'inv' }])
    const result = await (ws.addWorkspaceMember as any)({
      data: { workspaceId: 'ws-1', identifier: 't@x', keychainScope: true },
    })
    expect(result).toMatchObject({
      username: 'profile-t',
      keychainScope: true,
    })
    expect(mocks.assertWorkspaceMemberCapacity).toHaveBeenCalledWith('creator', 'ws-1')
    expect(mocks.notifyWorkspaceCollaborator).toHaveBeenCalledWith(
      expect.objectContaining({ inviterName: 'Inviter', workspaceName: 'Team' }),
    )
  })

  it('uses owner id when present and inviter username fallback', async () => {
    signIn('user-1')
    adminAccess()
    enabledCollab()
    queue('user', [
      { id: 'target', name: 'T', email: 't@x', username: 'founduser', profileUsername: 'p' },
    ])
    queue('workspaceMembers', [])
    queue('workspaces', [{ name: 'Team', creatorId: 'creator', ownerId: 'owner' }])
    queue('user', [{ name: null, username: 'invuser' }])
    const result = await (ws.addWorkspaceMember as any)({
      data: { workspaceId: 'ws-1', identifier: 'founduser' },
    })
    expect(result.username).toBe('founduser')
    expect(mocks.assertWorkspaceMemberCapacity).toHaveBeenCalledWith('owner', 'ws-1')
    expect(mocks.notifyWorkspaceCollaborator).toHaveBeenCalledWith(
      expect.objectContaining({ inviterName: 'invuser' }),
    )
  })
})

describe('updateWorkspaceMember', () => {
  const adminAccess = () => queue('workspaces', [{ role: 'owner' }])
  const enabledCollab = () => queue('workspaces', [{ keyScheme: 'pending' }])
  const workspaceRow = (creatorId = 'owner', ownerId: string | null = 'owner') =>
    queue('workspaces', [{ creatorId, ownerId }])

  it('validates auth, scope, userId, and admin permissions', async () => {
    await expect(
      (ws.updateWorkspaceMember as any)({
        data: { workspaceId: 'ws-1', userId: 'target', scope: 'read' },
      }),
    ).rejects.toThrow('Sign in to manage members')

    signIn('user-1')
    await expect(
      (ws.updateWorkspaceMember as any)({
        data: { workspaceId: 'ws-1', userId: 'target', scope: 'bogus' },
      }),
    ).rejects.toThrow('Choose read, write, or admin access')

    await expect(
      (ws.updateWorkspaceMember as any)({
        data: { workspaceId: 'ws-1', userId: '', scope: 'read' },
      }),
    ).rejects.toThrow('Choose a collaborator')

    queue('workspaces', [])
    queue('workspaceMembers', [])
    await expect(
      (ws.updateWorkspaceMember as any)({
        data: { workspaceId: 'ws-1', userId: 'target', scope: 'read' },
      }),
    ).rejects.toThrow('Only workspace admins can change member permissions')
  })

  it('rejects legacy collaboration, missing workspace, owner target, and non-member target', async () => {
    signIn('user-1')
    adminAccess()
    queue('workspaces', [{ keyScheme: 'legacy' }])
    await expect(
      (ws.updateWorkspaceMember as any)({
        data: { workspaceId: 'ws-1', userId: 'target', scope: 'read' },
      }),
    ).rejects.toThrow(ws.LEGACY_WORKSPACE_COLLABORATION_DISABLED_MESSAGE)

    adminAccess()
    enabledCollab()
    queue('workspaces', [])
    await expect(
      (ws.updateWorkspaceMember as any)({
        data: { workspaceId: 'ws-1', userId: 'target', scope: 'read' },
      }),
    ).rejects.toThrow('Workspace not found')

    adminAccess()
    enabledCollab()
    workspaceRow('target', 'other')
    await expect(
      (ws.updateWorkspaceMember as any)({
        data: { workspaceId: 'ws-1', userId: 'target', scope: 'read' },
      }),
    ).rejects.toThrow("The workspace owner's permissions cannot be changed")

    adminAccess()
    enabledCollab()
    workspaceRow('other', 'target')
    await expect(
      (ws.updateWorkspaceMember as any)({
        data: { workspaceId: 'ws-1', userId: 'target', scope: 'read' },
      }),
    ).rejects.toThrow("The workspace owner's permissions cannot be changed")

    adminAccess()
    enabledCollab()
    workspaceRow()
    queue('workspaceMembers', [])
    await expect(
      (ws.updateWorkspaceMember as any)({
        data: { workspaceId: 'ws-1', userId: 'target', scope: 'read' },
      }),
    ).rejects.toThrow('That person is not a member of this workspace')
  })

  it('updates a member without keychain access', async () => {
    signIn('user-1')
    adminAccess()
    enabledCollab()
    workspaceRow()
    queue('workspaceMembers', [
      { id: 'm1', name: 'Target', email: 't@x', username: null },
    ])
    queue('workspaces', [{ keyScheme: 'pending' }])
    queue('workspaceKeyEnvelopes', [])
    const result = await (ws.updateWorkspaceMember as any)({
      data: { workspaceId: 'ws-1', userId: 'target', scope: 'admin', keychainScope: false },
    })
    expect(result).toEqual({
      userId: 'target',
      name: 'Target',
      email: 't@x',
      username: null,
      image: 'avatar-1',
      role: 'admin',
      scope: 'admin',
      keychainScope: false,
      isYou: false,
    })
  })

  it('updates a member with keychain access and self flag', async () => {
    signIn('user-1')
    adminAccess()
    enabledCollab()
    workspaceRow('owner', 'owner')
    queue('workspaceMembers', [
      { id: 'm1', name: 'Target', email: 't@x', username: 'target' },
    ])
    queue('workspaces', [{ keyScheme: 'wdek_v1' }], [{ keyScheme: 'wdek_v1' }])
    queue('workspaceKeys', [{ id: 'key-1' }])
    const result = await (ws.updateWorkspaceMember as any)({
      data: { workspaceId: 'ws-1', userId: 'user-1', scope: 'write', keychainScope: true },
    })
    expect(result).toMatchObject({
      username: 'target',
      role: 'member',
      scope: 'write',
      keychainScope: true,
      isYou: true,
    })
  })

  it('upgrades a personal workspace before permission checks', async () => {
    signIn('user-1')
    queue(
      'workspaces',
      [personalWorkspaceRow()],
      [personalWorkspaceRow()],
      [personalWorkspaceRow()],
      [{ role: 'owner' }],
      [{ keyScheme: 'pending' }],
      [{ creatorId: 'user-1', ownerId: 'user-1' }],
    )
    queue('workspaceMembers', [personalMemberRow()], [personalMemberRow()])
    await expect(
      (ws.updateWorkspaceMember as any)({
        data: { workspaceId: 'user-1', userId: 'user-1', scope: 'read' },
      }),
    ).rejects.toThrow("The workspace owner's permissions cannot be changed")
  })
})

describe('access revocation and cleanup helpers', () => {
  it('revokes collaborators and access tokens with provided linked ids', async () => {
    await ws.revokeUserWorkspaceAccess('ws-1', 'target', ['obj-1', 'obj-1', ''])
    expect(state.deletes[0].table).toBe('collaborators')
    expect(mocks.revokeWorkspaceAccessTokensForUser).toHaveBeenCalledWith('target', 'ws-1', ['obj-1'])
  })

  it('loads linked ids when omitted and tolerates collaborator delete failures', async () => {
    queue('workspaceObjects', [{ entityId: 'obj-1' }, { entityId: 'obj-1' }, { entityId: '' }])
    state.deleteErrors.push(new Error('missing table'))
    await ws.revokeUserWorkspaceAccess('ws-1', 'target')
    expect(mocks.revokeWorkspaceAccessTokensForUser).toHaveBeenCalledWith('target', 'ws-1', [
      'obj-1',
    ])

    queue('workspaceObjects', [mocks.reject(new Error('missing table'))])
    await ws.revokeUserWorkspaceAccess('ws-1', 'target')
    expect(mocks.revokeWorkspaceAccessTokensForUser).toHaveBeenCalledWith('target', 'ws-1', [])
  })

  it('cleans up removed users, deduplicating and retiring keys when envelopes were revoked', async () => {
    queue('workspaceObjects', [{ entityId: 'obj-1' }, { entityId: 'obj-1' }, { entityId: '' }])
    queue('workspaceKeyEnvelopes', [{ id: 'env-1' }], [])
    await ws.cleanupWorkspaceRemoval('ws-1', ['u1', 'u1', '', 'u2'])
    expect(state.updates.map((u) => u.table)).toEqual(['workspaceKeyEnvelopes', 'workspaceKeys'])
    expect(state.deletes.filter((d) => d.table === 'collaborators')).toHaveLength(2)
    expect(mocks.revokeWorkspaceAccessTokensForUser).toHaveBeenCalledTimes(2)
  })

  it('does not rotate keys when no envelopes were revoked', async () => {
    queue('workspaceObjects', [])
    queue('workspaceKeyEnvelopes', [])
    await ws.cleanupWorkspaceRemoval('ws-1', ['u1'])
    expect(state.updates).toHaveLength(0)
    expect(state.deletes).toHaveLength(1)
  })

  it('swallows envelope lookups and retire failures during cleanup', async () => {
    queue('workspaceObjects', [])
    queue('workspaceKeyEnvelopes', [mocks.reject(new Error('missing table'))])
    await ws.cleanupWorkspaceRemoval('ws-1', ['u1'])
    expect(state.updates).toHaveLength(0)

    queue('workspaceObjects', [])
    queue('workspaceKeyEnvelopes', [{ id: 'env-1' }])
    mocks.ensureWorkspaceInviteSchema.mockRejectedValueOnce(new Error('retire failed'))
    await ws.cleanupWorkspaceRemoval('ws-1', ['u1'])
    expect(state.updates.map((u) => u.table)).toEqual(['workspaceKeyEnvelopes'])
  })

  it('deletes workspace linked collaborators and swallows failures', async () => {
    queue('workspaceObjects', [{ entityId: 'obj-1' }])
    await ws.deleteWorkspaceLinkedCollaborators('ws-1')
    expect(state.deletes[0].table).toBe('collaborators')

    queue('workspaceObjects', [mocks.reject(new Error('missing'))])
    state.deleteErrors.push(new Error('missing table'))
    await ws.deleteWorkspaceLinkedCollaborators('ws-1')
    expect(state.deletes[1].table).toBe('collaborators')
  })
})

describe('removeWorkspaceMember', () => {
  it('validates auth and admin', async () => {
    await expect(
      (ws.removeWorkspaceMember as any)({ data: { workspaceId: 'ws-1', userId: 'target' } }),
    ).rejects.toThrow('Sign in to manage members')
    signIn('user-1')
    queue('workspaces', [])
    queue('workspaceMembers', [])
    await expect(
      (ws.removeWorkspaceMember as any)({ data: { workspaceId: 'ws-1', userId: 'target' } }),
    ).rejects.toThrow('Only workspace admins can remove members')
  })

  it('rejects missing workspace and owner removal', async () => {
    signIn('user-1')
    queue('workspaces', [{ role: 'owner' }], [])
    await expect(
      (ws.removeWorkspaceMember as any)({ data: { workspaceId: 'ws-1', userId: 'target' } }),
    ).rejects.toThrow('Workspace not found')

    queue('workspaces', [{ role: 'owner' }], [{ creatorId: 'target', ownerId: null }])
    await expect(
      (ws.removeWorkspaceMember as any)({ data: { workspaceId: 'ws-1', userId: 'target' } }),
    ).rejects.toThrow('The workspace owner cannot be removed')

    queue('workspaces', [{ role: 'owner' }], [{ creatorId: 'other', ownerId: 'target' }])
    await expect(
      (ws.removeWorkspaceMember as any)({ data: { workspaceId: 'ws-1', userId: 'target' } }),
    ).rejects.toThrow('The workspace owner cannot be removed')
  })

  it('removes a member and cleans up after them', async () => {
    signIn('user-1')
    queue(
      'workspaces',
      [{ role: 'owner' }],
      [{ creatorId: 'owner', ownerId: null }],
      [{ creatorId: 'owner', ownerId: null }],
    )
    queue('workspaceMembers', [{ userId: 'member' }])
    queue('workspaceObjects', [{ entityId: 'obj-1' }])
    queue('workspaceKeyEnvelopes', [{ id: 'env-1' }])
    const result = await (ws.removeWorkspaceMember as any)({
      data: { workspaceId: 'ws-1', userId: 'target' },
    })
    expect(result).toEqual({ ok: true })
    expect(state.deletes.find((d) => d.table === 'workspaceMembers')).toBeTruthy()
    expect(mocks.broadcastRealtimeEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        recipientIds: expect.arrayContaining(['member', 'target', 'user-1']),
        payload: expect.objectContaining({ removed: true }),
      }),
    )
  })

  it('does not duplicate existing recipients', async () => {
    signIn('user-1')
    queue(
      'workspaces',
      [{ role: 'owner' }],
      [{ creatorId: 'owner', ownerId: null }],
      [{ creatorId: 'owner', ownerId: null }],
    )
    queue('workspaceMembers', [{ userId: 'target' }, { userId: 'user-1' }])
    queue('workspaceObjects', [])
    queue('workspaceKeyEnvelopes', [])
    await (ws.removeWorkspaceMember as any)({
      data: { workspaceId: 'ws-1', userId: 'target' },
    })
    const call = mocks.broadcastRealtimeEvent.mock.calls[0][0]
    expect(call.recipientIds.filter((id: string) => id === 'target')).toHaveLength(1)
  })
})
