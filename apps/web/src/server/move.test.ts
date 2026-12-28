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
    selectQueue: [] as unknown[],
    insertQueue: [] as unknown[],
    updateQueue: [] as unknown[],
    deleteQueue: [] as unknown[],
    inserts: [] as Array<{ table: unknown; values: Record<string, unknown> }>,
    updates: [] as Array<{ table: unknown; values: Record<string, unknown> }>,
    deletes: [] as Array<{ table: unknown; cond?: unknown }>,
  }
  const resolveEntry = (entry: unknown) =>
    entry && typeof entry === 'object' && '__reject' in entry
      ? Promise.reject((entry as { __reject: unknown }).__reject)
      : Promise.resolve(entry)

  function makeChain(getEntry: () => unknown, isDelete = false) {
    const chain: Record<string, any> = {
      from() {
        return chain
      },
      where(cond?: unknown) {
        if (isDelete) state.deletes.push({ table: chain.__table, cond })
        return chain
      },
      orderBy() {
        return chain
      },
      limit() {
        return chain
      },
      set(values: Record<string, unknown>) {
        state.updates.push({ table: chain.__table, values })
        return chain
      },
      values(values: Record<string, unknown>) {
        state.inserts.push({ table: chain.__table, values })
        return chain
      },
      then(resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) {
        return resolveEntry(getEntry()).then(resolve, reject)
      },
      catch(onRejected: (reason: unknown) => unknown) {
        return resolveEntry(getEntry()).catch(onRejected)
      },
    }
    return chain
  }

  return {
    state,
    createSelect: () =>
      makeChain(() => (state.selectQueue.length > 0 ? state.selectQueue.shift() : [])),
    createInsert: (table: unknown) => {
      const chain = makeChain(() =>
        state.insertQueue.length > 0 ? state.insertQueue.shift() : undefined,
      )
      chain.__table = table
      return chain
    },
    createUpdate: (table: unknown) => {
      const chain = makeChain(() =>
        state.updateQueue.length > 0 ? state.updateQueue.shift() : undefined,
      )
      chain.__table = table
      return chain
    },
    createDelete: (table: unknown) => {
      const chain = makeChain(
        () => (state.deleteQueue.length > 0 ? state.deleteQueue.shift() : undefined),
        true,
      )
      chain.__table = table
      return chain
    },
    ulid: vi.fn(),
    getRequestHeaders: vi.fn(),
    and: vi.fn((...items: unknown[]) => ({ op: 'and', items })),
    count: vi.fn(() => ({ op: 'count' })),
    eq: vi.fn((left: unknown, right: unknown) => ({ op: 'eq', left, right })),
    inArray: vi.fn((left: unknown, values: unknown[]) => ({ op: 'inArray', left, values })),
    schema: {
      agenticSessions: table('agenticSessions'),
      events: table('events'),
      formResponses: table('formResponses'),
      forms: table('forms'),
      goals: table('goals'),
      ideas: table('ideas'),
      totpSecrets: table('totpSecrets'),
      vaultItems: table('vaultItems'),
      workflows: table('workflows'),
      workspaceKeys: table('workspaceKeys'),
      workspaceObjects: table('workspaceObjects'),
      workspaces: table('workspaces'),
    },
    getSession: vi.fn(),
    canAccessPersonalWorkspaceEntity: vi.fn(),
    canWriteToWorkspace: vi.fn(),
    canWriteWithWorkspaceKeychain: vi.fn(),
    broadcastRealtimeEvent: vi.fn(),
    isReminderEnabled: vi.fn(),
    flowMetadataWithWorkspace: vi.fn(),
    flowWorkspaceIdFromMetadata: vi.fn(),
    toFlowDetail: vi.fn(),
    vaultRowToSecret: vi.fn(),
  }
})

vi.mock('@kylrix/protocol', () => ({ ulid: mocks.ulid }))
vi.mock('@tanstack/react-start', () => ({
  createServerFn: () => {
    let validate = (input: unknown) => input
    const builder = {
      validator: (fn: (input: unknown) => unknown) => {
        validate = fn
        return builder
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
    return builder
  },
}))
vi.mock('@tanstack/react-start/server', () => ({
  getRequestHeaders: mocks.getRequestHeaders,
}))
vi.mock('drizzle-orm', () => ({
  and: mocks.and,
  count: mocks.count,
  eq: mocks.eq,
  inArray: mocks.inArray,
}))
vi.mock('./auth', () => ({ auth: { api: { getSession: mocks.getSession } } }))
vi.mock('./db/client', () => ({
  db: {
    select: vi.fn(() => mocks.createSelect()),
    insert: vi.fn((table: unknown) => mocks.createInsert(table)),
    update: vi.fn((table: unknown) => mocks.createUpdate(table)),
    delete: vi.fn((table: unknown) => mocks.createDelete(table)),
  },
}))
vi.mock('./db/schema', () => mocks.schema)
vi.mock('./workspaces.server', () => ({
  canAccessPersonalWorkspaceEntity: mocks.canAccessPersonalWorkspaceEntity,
  canWriteToWorkspace: mocks.canWriteToWorkspace,
  canWriteWithWorkspaceKeychain: mocks.canWriteWithWorkspaceKeychain,
}))
vi.mock('./realtime', () => ({ broadcastRealtimeEvent: mocks.broadcastRealtimeEvent }))
vi.mock('./reminders', () => ({ isReminderEnabled: mocks.isReminderEnabled }))
vi.mock('./flows.server', () => ({
  flowMetadataWithWorkspace: mocks.flowMetadataWithWorkspace,
  flowWorkspaceIdFromMetadata: mocks.flowWorkspaceIdFromMetadata,
  toFlowDetail: mocks.toFlowDetail,
}))
vi.mock('./vault.server', () => ({ vaultRowToSecret: mocks.vaultRowToSecret }))

import { canonicalObjectKind, moveObjectToWorkspace } from './move.server'

function pushSelect(...results: unknown[]) {
  mocks.state.selectQueue.push(...results)
}

function move(data: Record<string, unknown>) {
  return moveObjectToWorkspace({ data } as any)
}

function ideaRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'idea-1',
    userId: 'u1',
    title: 'Idea',
    content: 'Content',
    summary: 'Summary',
    tags: '[]',
    isPinned: false,
    isPublished: false,
    isLocked: false,
    isEncrypted: false,
    workspaceId: null,
    metadata: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  }
}

function goalRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'goal-1',
    userId: 'u1',
    title: 'Goal',
    description: 'Goal description',
    status: 'todo',
    priority: 'high',
    dueDate: '2026-02-01',
    completedAt: null,
    workspaceId: null,
    metadata: null,
    tags: '[]',
    isEncrypted: false,
    createdAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  }
}

function eventRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'event-1',
    creatorId: 'u1',
    title: 'Event',
    description: 'Event description',
    startTime: '2026-01-01T10:00:00.000Z',
    endTime: '2026-01-01T11:00:00.000Z',
    location: 'Room',
    meetingUrl: null,
    isAllDay: false,
    isPublic: false,
    workspaceId: null,
    metadata: null,
    status: 'scheduled',
    createdAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  }
}

function formRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'form-1',
    userId: 'u1',
    title: 'Form',
    description: 'Form description',
    fields: JSON.stringify([{ id: 'a' }]),
    schemaJson: null,
    isPublished: false,
    isClosed: false,
    closesAt: null,
    status: 'draft',
    workspaceId: null,
    metadata: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  }
}

function flowRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'flow-1',
    ownerId: 'u1',
    workflowId: 'flow-1',
    name: 'Flow',
    description: 'Desc',
    flowKind: 'automation',
    metadata: null,
    steps: '[]',
    triggers: '[]',
    reviewStatus: 'approved',
    isPublic: false,
    installCount: 0,
    version: 1,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-02T00:00:00.000Z',
    ...overrides,
  }
}

function vaultRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'vault-1',
    userId: 'u1',
    workspaceId: null,
    title: 'Old vault',
    type: 'login',
    storageVersion: 1,
    encryptedData: 'enc',
    metadata: JSON.stringify({
      keyScheme: 'wdek_v1',
      keyWorkspaceId: 'ws-old',
      keyId: 'old-key',
      keyEpoch: 2,
      keyAadVersion: 1,
      name: 'Legacy name',
      username: 'legacy-user',
      password: 'legacy-pass',
      url: 'legacy-url',
      notes: 'legacy-notes',
      customFields: 'legacy-fields',
      cardNumber: 'legacy-card',
      cardholderName: 'legacy-holder',
      cardExpiry: 'legacy-expiry',
      cardCVV: 'legacy-cvv',
      cardPIN: 'legacy-pin',
      keep: true,
    }),
    username: 'old-user',
    password: 'old-pass',
    url: 'old-url',
    notes: 'old-notes',
    customFields: 'old-fields',
    cardNumber: 'old-card',
    cardholderName: 'old-holder',
    cardExpiry: 'old-expiry',
    cardCVV: 'old-cvv',
    cardPIN: 'old-pin',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-02T00:00:00.000Z',
    ...overrides,
  }
}

function totpRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'totp-1',
    userId: 'u1',
    account: 'Old account',
    encryptedSecret: 'old-secret',
    metadata: JSON.stringify({ workspaceId: 'ws-old', digits: 8, period: 60 }),
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-02T00:00:00.000Z',
    ...overrides,
  }
}

function agentRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'agent-1',
    userId: 'u1',
    sessionTitle: 'Session',
    harness: 'codex',
    status: 'active',
    isPinned: false,
    isPublic: false,
    workspaceId: null,
    projectId: null,
    metadata: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  }
}

function vaultPayload(overrides: Record<string, unknown> = {}) {
  return {
    title: 'Vault item',
    type: 'login',
    metadata: { custom: 'yes' },
    fields: {
      username: 'alice',
      password: 'secret',
      url: 'https://example.com',
      notes: 'note',
      customFields: 'cf',
      cardNumber: '4242',
      cardholderName: 'Alice',
      cardExpiry: '12/30',
      cardCVV: '123',
      cardPIN: '9999',
    },
    ...overrides,
  }
}

function totpPayload(overrides: Record<string, unknown> = {}) {
  return {
    account: 'alice@example.com',
    encryptedSecret: 'enc-secret',
    metadata: { digits: 6, period: 30 },
    ...overrides,
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.state.selectQueue.length = 0
  mocks.state.insertQueue.length = 0
  mocks.state.updateQueue.length = 0
  mocks.state.deleteQueue.length = 0
  mocks.state.inserts.length = 0
  mocks.state.updates.length = 0
  mocks.state.deletes.length = 0
  mocks.ulid.mockReturnValue('new-join')
  mocks.getRequestHeaders.mockReturnValue(new Headers())
  mocks.getSession.mockResolvedValue({ user: { id: 'u1' } })
  mocks.canAccessPersonalWorkspaceEntity.mockResolvedValue(true)
  mocks.canWriteToWorkspace.mockResolvedValue(true)
  mocks.canWriteWithWorkspaceKeychain.mockResolvedValue(true)
  mocks.broadcastRealtimeEvent.mockResolvedValue(undefined)
  mocks.isReminderEnabled.mockReturnValue(false)
  mocks.flowMetadataWithWorkspace.mockImplementation(
    (raw: string | null | undefined, workspaceId: string | null, updatedAt: string) =>
      JSON.stringify({
        ...(raw
          ? (() => {
              try {
                const parsed = JSON.parse(raw)
                return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
                  ? parsed
                  : {}
              } catch {
                return {}
              }
            })()
          : {}),
        isWorkspace: Boolean(workspaceId),
        workspaceId,
        projectId: workspaceId,
        updatedAt,
      }),
  )
  mocks.flowWorkspaceIdFromMetadata.mockImplementation((raw: string | null | undefined) => {
    if (!raw) return null
    try {
      const parsed = JSON.parse(raw)
      const direct = parsed?.workspaceId ?? parsed?.projectId
      return typeof direct === 'string' && direct.trim() ? direct.trim() : null
    } catch {
      return null
    }
  })
  mocks.toFlowDetail.mockImplementation((row: any, isOwner: boolean) => ({
    id: row.id,
    workflowId: row.workflowId,
    name: row.name,
    description: row.description ?? '',
    kind: row.flowKind ?? 'automation',
    isPublic: Boolean(row.isPublic),
    workspaceId: row.metadata ? JSON.parse(row.metadata).workspaceId ?? null : null,
    reviewStatus: row.reviewStatus,
    stepCount: 0,
    triggerCount: 0,
    installCount: row.installCount ?? 0,
    version: row.version ?? 1,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    steps: [],
    triggers: [],
    isOwner,
  }))
  mocks.vaultRowToSecret.mockImplementation((row: any) => ({
    id: row.id,
    title: row.title,
    type: row.type,
    username: row.username,
    password: row.password,
    updatedAt: row.updatedAt,
  }))
})

describe('canonicalObjectKind', () => {
  it('maps aliases, trims/case-folds, and rejects unknown kinds', () => {
    expect(canonicalObjectKind('  NOTES ')).toBe('note')
    expect(canonicalObjectKind('task')).toBe('goal')
    expect(canonicalObjectKind('calendar_event')).toBe('event')
    expect(canonicalObjectKind('vault_items')).toBe('credential')
    expect(canonicalObjectKind('totp_secrets')).toBe('totp')
    expect(canonicalObjectKind('workflow')).toBe('flow')
    expect(canonicalObjectKind('agent-session')).toBe('agent_session')
    expect(canonicalObjectKind('unknown')).toBeNull()
  })
})

describe('validator and early guards', () => {
  it('validates vault and totp payloads before touching the database', async () => {
    expect(() => move({ kind: 'note', id: '', vault: 'bad' })).toThrow(
      'Invalid vault move payload',
    )
    expect(() => move({ kind: 'note', id: '', vault: [] })).toThrow(
      'Invalid vault move payload',
    )
    expect(() => move({ kind: 'note', id: '', vault: { title: '   ' } })).toThrow(
      'Vault item title is required to move it',
    )
    expect(() => move({ kind: 'note', id: '', vault: { title: 123 } })).toThrow(
      'Vault item title is required to move it',
    )
    expect(() =>
      move({ kind: 'note', id: '', vault: { title: 'V', metadata: 'bad' } }),
    ).toThrow('Invalid encrypted item metadata')
    expect(() =>
      move({ kind: 'note', id: '', vault: { title: 'V', metadata: [] } }),
    ).toThrow('Invalid encrypted item metadata')
    expect(() =>
      move({ kind: 'note', id: '', vault: { title: 'V', metadata: 'null' } }),
    ).toThrow('Invalid encrypted item metadata')
    expect(() =>
      move({
        kind: 'note',
        id: '',
        vault: { title: 'V', metadata: {}, fields: { username: 5 } },
      }),
    ).toThrow('Invalid vault item field')

    expect(() => move({ kind: 'note', id: '', totp: 'bad' })).toThrow(
      'Invalid authenticator move payload',
    )
    expect(() => move({ kind: 'note', id: '', totp: [] })).toThrow(
      'Invalid authenticator move payload',
    )
    expect(() => move({ kind: 'note', id: '', totp: { account: '  ' } })).toThrow(
      'Authenticator account is required to move it',
    )
    expect(() =>
      move({ kind: 'note', id: '', totp: { account: 'A', encryptedSecret: '' } }),
    ).toThrow('Encrypted authenticator secret is required to move it')
    expect(() =>
      move({ kind: 'note', id: '', totp: { account: 'A', encryptedSecret: 5 } }),
    ).toThrow('Encrypted authenticator secret is required to move it')
    expect(() =>
      move({
        kind: 'note',
        id: '',
        totp: { account: 'A', encryptedSecret: 's', metadata: 'bad' },
      }),
    ).toThrow('Invalid encrypted item metadata')
    await expect(
      move({ kind: 'unknown', id: 'x', vault: vaultPayload({ fields: undefined }) }),
    ).rejects.toThrow('Unsupported object type')
    await expect(
      move({
        kind: 'unknown',
        id: 'x',
        targetWorkspaceId: '   ',
        sourceWorkspaceId: '   ',
      }),
    ).rejects.toThrow('Unsupported object type')
    expect(() =>
      move({ kind: 'note', id: '', totp: { account: 5, encryptedSecret: 's' } }),
    ).toThrow('Authenticator account is required to move it')
    await expect(
      move({ kind: 'note', id: '', totp: { account: 'A', encryptedSecret: 's', metadata: {} } }),
    ).rejects.toThrow('Missing object id')
  })

  it('checks auth, kind, id, workspace permissions, and prepared payload requirements', async () => {
    mocks.getSession.mockResolvedValueOnce(null)
    await expect(move({ kind: 'note', id: 'n1' })).rejects.toThrow(
      'Sign in to move this item',
    )

    await expect(move({ kind: 'unknown', id: 'n1' })).rejects.toThrow(
      'Unsupported object type',
    )
    await expect(move({ kind: 'note', id: '   ' })).rejects.toThrow('Missing object id')

    mocks.canWriteToWorkspace.mockResolvedValueOnce(false)
    await expect(move({ kind: 'note', id: 'n1', targetWorkspaceId: 'ws1' })).rejects.toThrow(
      'You do not have access to that workspace',
    )

    mocks.canWriteWithWorkspaceKeychain.mockResolvedValueOnce(false)
    await expect(
      move({ kind: 'credential', id: 'v1', targetWorkspaceId: 'ws1', vault: vaultPayload() }),
    ).rejects.toThrow('You do not have keychain access to that workspace')

    mocks.canWriteWithWorkspaceKeychain.mockResolvedValueOnce(false)
    await expect(
      move({ kind: 'totp', id: 't1', targetWorkspaceId: 'ws1', totp: totpPayload() }),
    ).rejects.toThrow('You do not have keychain access to that workspace')

    await expect(move({ kind: 'credential', id: 'v1' })).rejects.toThrow(
      'Encrypted vault data is required to move this item',
    )
    await expect(move({ kind: 'totp', id: 't1' })).rejects.toThrow(
      'Encrypted authenticator data is required to move this item',
    )
  })
})

describe('note moves', () => {
  it('rejects missing ideas and unauthorized source access', async () => {
    pushSelect([], [])
    await expect(move({ kind: 'note', id: 'missing' })).rejects.toThrow('Idea not found')

    pushSelect([], [ideaRow({ workspaceId: 'ws-old', isEncrypted: true })])
    mocks.canWriteWithWorkspaceKeychain.mockResolvedValueOnce(false)
    await expect(move({ kind: 'note', id: 'n1' })).rejects.toThrow(
      'You do not have access to this idea',
    )

    pushSelect([], [ideaRow({ workspaceId: 'ws-old', isEncrypted: false })])
    mocks.canWriteToWorkspace.mockResolvedValueOnce(false)
    await expect(move({ kind: 'note', id: 'n1' })).rejects.toThrow(
      'You do not have access to this idea',
    )

    pushSelect([], [ideaRow({ userId: 'u2', isEncrypted: false })])
    mocks.canAccessPersonalWorkspaceEntity.mockResolvedValueOnce(false)
    await expect(move({ kind: 'note', id: 'n1' })).rejects.toThrow(
      'You do not have access to this idea',
    )
  })

  it('moves a note into a workspace, sanitizes tags and metadata, and updates joins', async () => {
    pushSelect(
      [{ workspaceId: 'ws-old' }],
      [
        ideaRow({
          id: 'idea-1',
          title: 'Pinned',
          metadata: JSON.stringify({ keep: true, isWorkspace: false }),
          tags: JSON.stringify([
            'project:old',
            'workspace:old',
            'ws:old',
            ' Keep ',
            'Keep',
            'dup',
            'dup',
            123,
            '   ',
          ]),
          isPinned: 1,
          isPublished: 1,
          isLocked: 1,
          isEncrypted: 0,
          workspaceId: 'ws-old',
        }),
      ],
    )
    const result = await move({ kind: 'notes', id: ' idea-1 ', targetWorkspaceId: ' ws1 ' })
    expect(mocks.canWriteToWorkspace).toHaveBeenCalledWith('u1', 'ws-old')
    expect(mocks.canWriteToWorkspace).toHaveBeenCalledTimes(2)
    expect(result).toEqual({
      success: true,
      entityKind: 'note',
      entityId: 'idea-1',
      workspaceId: 'ws1',
      isWorkspace: true,
      updatedAt: expect.any(String),
      previousWorkspaceId: 'ws-old',
      entity: {
        id: 'idea-1',
        title: 'Pinned',
        content: 'Content',
        summary: 'Summary',
        tags: ['Keep', 'dup', 'project:ws1'],
        isPinned: true,
        isPublic: true,
        isLocked: true,
        isEncrypted: false,
        workspaceId: 'ws1',
        isWorkspace: true,
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: expect.any(String),
      },
      row: expect.objectContaining({ id: 'idea-1' }),
    })
    const update = mocks.state.updates.find((entry) => entry.table === mocks.schema.ideas)
    expect(update?.values).toMatchObject({
      isWorkspace: true,
      workspaceId: 'ws1',
      tags: JSON.stringify(['Keep', 'dup', 'project:ws1']),
    })
    expect(JSON.parse(String(update?.values.metadata))).toMatchObject({
      keep: true,
      isWorkspace: true,
      workspaceId: 'ws1',
      projectId: 'ws1',
    })
    expect(mocks.state.deletes).toHaveLength(1)
    expect(mocks.state.deletes[0].table).toBe(mocks.schema.workspaceObjects)
    expect(mocks.state.inserts).toHaveLength(1)
    expect(mocks.state.inserts[0].values).toMatchObject({
      id: 'new-join',
      workspaceId: 'ws1',
      entityKind: 'note',
      entityId: 'idea-1',
      userId: 'u1',
    })
    expect(mocks.broadcastRealtimeEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: 'idea',
        rowId: 'idea-1',
        tableId: 'ideas',
        workspaceId: 'ws1',
      }),
    )
  })

  it('moves personal notes out of workspaces using source fallback and handles malformed metadata/tags', async () => {
    pushSelect(
      [],
      [
        ideaRow({
          workspaceId: null,
          userId: 'u2',
          isEncrypted: true,
          metadata: 'bad-json',
          tags: 'bad-json',
        }),
      ],
    )
    mocks.canAccessPersonalWorkspaceEntity.mockResolvedValueOnce(true)
    const result = await move({
      kind: 'idea',
      id: 'n1',
      sourceWorkspaceId: ' ws-src ',
      targetWorkspaceId: 'personal',
    })
    expect(result.previousWorkspaceId).toBe('ws-src')
    expect(result.workspaceId).toBeNull()
    expect(result.isWorkspace).toBe(false)
    expect(result.entity).toMatchObject({ tags: [] })
    expect(mocks.canAccessPersonalWorkspaceEntity).toHaveBeenCalledWith(
      'u1',
      'u2',
      'write',
      true,
    )
    expect(JSON.parse(String(mocks.state.updates.at(-1)?.values.metadata))).toMatchObject({
      isWorkspace: false,
      workspaceId: null,
      projectId: null,
    })
    expect(mocks.state.deletes).toHaveLength(1)
    expect(mocks.state.inserts).toHaveLength(0)

    pushSelect(
      [{ workspaceId: null }],
      [
        ideaRow({
          workspaceId: null,
          metadata: JSON.stringify({ keep: 1 }),
          tags: JSON.stringify({ nope: true }),
        }),
      ],
    )
    const fallback = await move({ kind: 'note', id: 'n2', sourceWorkspaceId: 'ignored' })
    expect(fallback.previousWorkspaceId).toBe('ignored')
  })

  it('handles personal own notes with non-array tags and workspace options', async () => {
    pushSelect(
      [],
      [ideaRow({ workspaceId: null, metadata: JSON.stringify([1, 2]), tags: JSON.stringify(['ws:old', 'ok']) })],
    )
    const result = await move({ kind: 'note', id: 'n3', targetWorkspaceId: 'default' })
    expect(result.previousWorkspaceId).toBeNull()
    expect(result.entity).toMatchObject({ tags: ['ok'] })
    expect(mocks.canAccessPersonalWorkspaceEntity).not.toHaveBeenCalled()

    pushSelect([], [ideaRow({ workspaceId: null, tags: null })])
    const noTags = await move({ kind: 'note', id: 'n4' })
    expect(noTags.entity).toMatchObject({ tags: [] })

    pushSelect([], [ideaRow({ workspaceId: 'ws-old', isEncrypted: true })])
    await expect(move({ kind: 'note', id: 'n5' })).resolves.toMatchObject({
      entity: { isEncrypted: true },
    })
  })
})

describe('goal moves', () => {
  it('rejects missing goals and unauthorized access paths', async () => {
    pushSelect([], [])
    await expect(move({ kind: 'goal', id: 'missing' })).rejects.toThrow('Goal not found')

    pushSelect([], [goalRow({ workspaceId: 'ws-old', isEncrypted: true })])
    mocks.canWriteWithWorkspaceKeychain.mockResolvedValueOnce(false)
    await expect(move({ kind: 'goal', id: 'g1' })).rejects.toThrow(
      'You do not have access to this goal',
    )

    pushSelect([], [goalRow({ workspaceId: 'ws-old', isEncrypted: false })])
    mocks.canWriteToWorkspace.mockResolvedValueOnce(false)
    await expect(move({ kind: 'goal', id: 'g1' })).rejects.toThrow(
      'You do not have access to this goal',
    )

    pushSelect([], [goalRow({ userId: 'u2' })])
    mocks.canAccessPersonalWorkspaceEntity.mockResolvedValueOnce(false)
    await expect(move({ kind: 'goal', id: 'g1' })).rejects.toThrow(
      'You do not have access to this goal',
    )
  })

  it('moves goals with metadata flags, tag filtering, and fallbacks', async () => {
    pushSelect(
      [{ workspaceId: 'ws-old' }],
      [
        goalRow({
          id: 'goal-1',
          workspaceId: 'ws-old',
          description: null,
          priority: null,
          status: null,
          metadata: JSON.stringify({ isPublic: true, reminderEnabled: true }),
          tags: JSON.stringify(['project:old', 'keep']),
        }),
      ],
    )
    mocks.isReminderEnabled.mockReturnValueOnce(true)
    const result = await move({ kind: 'task', id: 'goal-1', targetWorkspaceId: 'ws1' })
    expect(result.entity).toEqual({
      id: 'goal-1',
      title: 'Goal',
      description: '',
      status: null,
      priority: 'medium',
      dueDate: '2026-02-01',
      completedAt: null,
      workspaceId: 'ws1',
      tags: ['keep', 'project:ws1'],
      isPublic: true,
      reminderEnabled: true,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: expect.any(String),
    })
    expect(mocks.state.updates.find((entry) => entry.table === mocks.schema.goals)?.values).toMatchObject({
      isWorkspace: true,
      workspaceId: 'ws1',
      projectId: 'ws1',
    })
    expect(mocks.broadcastRealtimeEvent).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'goal', tableId: 'goals', rowId: 'goal-1' }),
    )
    expect(mocks.isReminderEnabled).toHaveBeenCalled()
    expect(mocks.canAccessPersonalWorkspaceEntity).not.toHaveBeenCalled()

    pushSelect(
      [],
      [goalRow({ id: 'goal-2', workspaceId: null, userId: 'u2', isEncrypted: true, metadata: '{"isPublic":false}' })],
    )
    const personal = await move({ kind: 'goals', id: 'goal-2' })
    expect(personal.previousWorkspaceId).toBeNull()
    expect(personal.entity).toMatchObject({
      workspaceId: null,
      tags: [],
      isPublic: false,
      reminderEnabled: false,
    })
    expect(mocks.canAccessPersonalWorkspaceEntity).toHaveBeenCalledWith(
      'u1',
      'u2',
      'write',
      true,
    )
  })

  it('moves own personal goals without calling personal access helper', async () => {
    pushSelect([], [goalRow({ id: 'goal-3', workspaceId: null, userId: 'u1', metadata: null })])
    const result = await move({
      kind: 'goal',
      id: 'goal-3',
      targetWorkspaceId: 'u1',
    })
    expect(result.workspaceId).toBeNull()
    expect(mocks.canAccessPersonalWorkspaceEntity).not.toHaveBeenCalled()
    expect(mocks.state.updates.find((entry) => entry.table === mocks.schema.goals)?.values).toMatchObject({
      isWorkspace: false,
      workspaceId: null,
      projectId: null,
    })

    pushSelect([], [goalRow({ id: 'goal-4', workspaceId: 'ws-old', isEncrypted: true })])
    await expect(move({ kind: 'goal', id: 'goal-4' })).resolves.toMatchObject({
      entity: { id: 'goal-4' },
    })
  })
})

describe('event moves', () => {
  it('rejects missing and unauthorized events', async () => {
    pushSelect([], [])
    await expect(move({ kind: 'event', id: 'missing' })).rejects.toThrow('Event not found')

    pushSelect([], [eventRow({ workspaceId: 'ws-old' })])
    mocks.canWriteToWorkspace.mockResolvedValueOnce(false)
    await expect(move({ kind: 'event', id: 'e1' })).rejects.toThrow(
      'You do not have access to this event',
    )

    pushSelect([], [eventRow({ creatorId: 'u2' })])
    mocks.canAccessPersonalWorkspaceEntity.mockResolvedValueOnce(false)
    await expect(move({ kind: 'event', id: 'e1' })).rejects.toThrow(
      'You do not have access to this event',
    )
  })

  it('moves events with metadata, reminder state, and fallback fields', async () => {
    pushSelect(
      [{ workspaceId: 'ws-old' }],
      [
        eventRow({
          id: 'event-1',
          workspaceId: 'ws-old',
          description: null,
          isAllDay: 1,
          isPublic: 1,
          metadata: JSON.stringify({ reminderEnabled: true }),
        }),
      ],
    )
    mocks.isReminderEnabled.mockReturnValueOnce(true)
    const result = await move({ kind: 'events', id: 'event-1', targetWorkspaceId: 'ws1' })
    expect(result.entity).toEqual({
      id: 'event-1',
      title: 'Event',
      description: '',
      startTime: '2026-01-01T10:00:00.000Z',
      endTime: '2026-01-01T11:00:00.000Z',
      location: 'Room',
      meetingUrl: null,
      isAllDay: true,
      isPublic: true,
      workspaceId: 'ws1',
      status: 'scheduled',
      reminderEnabled: true,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: expect.any(String),
    })
    expect(mocks.state.updates.find((entry) => entry.table === mocks.schema.events)?.values).toMatchObject({
      isWorkspace: true,
      workspaceId: 'ws1',
    })
    expect(mocks.broadcastRealtimeEvent).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'event', tableId: 'events', rowId: 'event-1' }),
    )

    pushSelect([], [eventRow({ id: 'event-2', creatorId: 'u2', metadata: null })])
    const personal = await move({ kind: 'calendar_event', id: 'event-2', targetWorkspaceId: 'guest' })
    expect(personal.workspaceId).toBeNull()
    expect(personal.previousWorkspaceId).toBeNull()
    expect(personal.entity).toMatchObject({ reminderEnabled: false, isAllDay: false })
    expect(mocks.canAccessPersonalWorkspaceEntity).toHaveBeenCalledWith('u1', 'u2', 'write')
  })
})

describe('form moves', () => {
  it('rejects missing forms and unauthorized access paths', async () => {
    pushSelect([], [])
    await expect(move({ kind: 'form', id: 'missing' })).rejects.toThrow('Form not found')

    pushSelect([], [formRow({ workspaceId: 'ws-old' })])
    mocks.canWriteToWorkspace.mockResolvedValueOnce(false)
    await expect(move({ kind: 'form', id: 'f1' })).rejects.toThrow(
      'You do not have access to this form',
    )

    pushSelect([], [formRow({ userId: 'u2' })])
    mocks.canAccessPersonalWorkspaceEntity.mockResolvedValueOnce(false)
    await expect(move({ kind: 'form', id: 'f1' })).rejects.toThrow(
      'You do not have access to this form',
    )
  })

  it('moves forms with response totals and field count parsing variants', async () => {
    pushSelect(
      [{ workspaceId: 'ws-old' }],
      [
        formRow({
          id: 'form-1',
          workspaceId: 'ws-old',
          description: null,
          fields: JSON.stringify([{ id: 'a' }, { id: 'b' }]),
          schemaJson: 'bad-json',
          isPublished: 1,
          isClosed: 1,
          status: 'closed',
        }),
      ],
      [{ total: '3' }],
    )
    const result = await move({ kind: 'form', id: 'form-1', targetWorkspaceId: 'ws1' })
    expect(result.entity).toEqual({
      id: 'form-1',
      title: 'Form',
      description: '',
      isPublished: true,
      isClosed: true,
      closesAt: null,
      status: 'closed',
      workspaceId: 'ws1',
      fieldCount: 2,
      responseCount: 3,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: expect.any(String),
    })
    expect(mocks.state.updates.find((entry) => entry.table === mocks.schema.forms)?.values).toMatchObject({
      isWorkspace: true,
      workspaceId: 'ws1',
    })
    expect(mocks.broadcastRealtimeEvent).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'form', tableId: 'forms', rowId: 'form-1' }),
    )

    pushSelect(
      [],
      [
        formRow({
          id: 'form-2',
          workspaceId: null,
          fields: null,
          schemaJson: JSON.stringify({ fields: [{ id: 'a' }, { id: 'b' }, { id: 'c' }] }),
        }),
      ],
      [{ total: 0 }],
    )
    const schemaWrapped = await move({ kind: 'forms', id: 'form-2' })
    expect(schemaWrapped.entity).toMatchObject({ fieldCount: 3, responseCount: 0, workspaceId: null })

    pushSelect(
      [],
      [
        formRow({
          id: 'form-3',
          fields: 'bad-json',
          schemaJson: JSON.stringify({ fields: 'not-array' }),
        }),
      ],
      [{ total: 1 }],
    )
    const malformed = await move({ kind: 'form', id: 'form-3' })
    expect(malformed.entity).toMatchObject({ fieldCount: 0 })

    pushSelect(
      [],
      [
        formRow({
          id: 'form-4',
          fields: JSON.stringify({ other: true }),
          schemaJson: JSON.stringify([]),
        }),
      ],
      [{ total: 2 }],
    )
    const schemaArray = await move({ kind: 'form', id: 'form-4', targetWorkspaceId: 'default' })
    expect(schemaArray.entity).toMatchObject({ fieldCount: 0 })
  })
})

describe('flow moves', () => {
  it('rejects missing flows, wrong owners, and linked workspace permissions', async () => {
    pushSelect([], [])
    await expect(move({ kind: 'flow', id: 'missing' })).rejects.toThrow('Flow not found')

    pushSelect([], [flowRow({ ownerId: 'u2' })])
    await expect(move({ kind: 'flow', id: 'flow-1' })).rejects.toThrow('Flow not found')

    pushSelect(
      [],
      [flowRow({ id: 'flow-1', ownerId: 'u1', metadata: JSON.stringify({ workspaceId: 'ws-meta' }) })],
      [{ workspaceId: 'ws-linked' }, { workspaceId: '' }, { workspaceId: 'ws-linked' }],
    )
    mocks.canWriteToWorkspace.mockResolvedValueOnce(false)
    await expect(move({ kind: 'flow', id: 'flow-1' })).rejects.toThrow('Flow not found')
  })

  it('moves flows and syncs linked/metadata workspaces', async () => {
    pushSelect(
      [{ workspaceId: 'ws-old' }],
      [
        flowRow({
          id: 'flow-1',
          ownerId: 'u1',
          workflowId: 'workflow-1',
          name: 'My Flow',
          description: null,
          flowKind: 'automation',
          metadata: JSON.stringify({ workspaceId: 'ws-meta' }),
        }),
      ],
      [{ workspaceId: 'ws1' }, { workspaceId: 'ws2' }, { workspaceId: 'ws1' }, { workspaceId: '' }],
    )
    const result = await move({ kind: 'flows', id: 'flow-1', targetWorkspaceId: 'ws1' })
    expect(result.entity).toMatchObject({
      id: 'flow-1',
      workflowId: 'workflow-1',
      name: 'My Flow',
      description: '',
      isOwner: true,
      isWorkspace: true,
      workspaceId: 'ws1',
    })
    expect(mocks.canWriteToWorkspace).toHaveBeenCalledWith('u1', 'ws-meta')
    expect(mocks.state.updates.find((entry) => entry.table === mocks.schema.workflows)?.values).toMatchObject({
      metadata: expect.any(String),
      updatedAt: expect.any(String),
    })
    expect(mocks.broadcastRealtimeEvent).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'flow', tableId: 'workflows', rowId: 'flow-1' }),
    )

    pushSelect(
      [],
      [flowRow({ id: 'flow-2', ownerId: 'u1', metadata: null })],
      [],
    )
    const plain = await move({ kind: 'workflow', id: 'flow-2' })
    expect(plain.entity).toMatchObject({ id: 'flow-2', isWorkspace: false })
    expect(plain.previousWorkspaceId).toBeNull()
  })
})

describe('credential moves', () => {
  function keyMeta(overrides: Record<string, unknown> = {}) {
    return {
      keyScheme: 'wdek_v1',
      keyWorkspaceId: 'ws1',
      keyId: 'key-1',
      keyEpoch: 1,
      ...overrides,
    }
  }

  it('rejects missing vault items, unauthorized workspaces, and non-owners', async () => {
    pushSelect([], [])
    await expect(
      move({ kind: 'credential', id: 'missing', vault: vaultPayload() }),
    ).rejects.toThrow('Vault item not found')

    pushSelect([], [vaultRow({ workspaceId: null })], [{ workspaceId: 'ws-linked' }])
    mocks.canWriteWithWorkspaceKeychain.mockResolvedValueOnce(false)
    await expect(
      move({ kind: 'credential', id: 'v1', vault: vaultPayload() }),
    ).rejects.toThrow('Vault item not found')

    pushSelect([], [vaultRow({ workspaceId: 'ws-row' })], [])
    mocks.canWriteWithWorkspaceKeychain.mockResolvedValueOnce(false)
    await expect(
      move({ kind: 'credential', id: 'v1', vault: vaultPayload() }),
    ).rejects.toThrow('Vault item not found')

    pushSelect([], [vaultRow({ userId: 'u2', workspaceId: null })], [])
    await expect(
      move({ kind: 'credential', id: 'v1', vault: vaultPayload() }),
    ).rejects.toThrow('Only the owner can move a vault item')
  })

  it('moves vault items to personal scope, strips legacy fields, and maps all field values', async () => {
    const updated = vaultRow({
      id: 'vault-1',
      title: 'Vault item',
      type: 'login',
      username: 'alice',
      password: 'secret',
      updatedAt: '2026-02-01T00:00:00.000Z',
    })
    pushSelect([], [vaultRow({ workspaceId: null })], [], [updated])
    const result = await move({
      kind: 'credential',
      id: 'vault-1',
      vault: vaultPayload({
        metadata: {
          custom: 'yes',
          username: 'incoming-legacy-user',
          name: 'incoming-legacy-name',
        },
      }),
    })
    expect(result).toMatchObject({
      entityKind: 'credential',
      entityId: 'vault-1',
      workspaceId: null,
      isWorkspace: false,
      previousWorkspaceId: null,
    })
    expect(result.entity).toMatchObject({
      id: 'vault-1',
      title: 'Vault item',
      type: 'login',
      username: 'alice',
      password: 'secret',
      isWorkspace: false,
    })
    const update = mocks.state.updates.find((entry) => entry.table === mocks.schema.vaultItems)
    expect(update?.values).toMatchObject({
      title: 'Vault item',
      type: 'login',
      storageVersion: 2,
      encryptedData: '',
      isWorkspace: false,
      workspaceId: null,
      username: 'alice',
      password: 'secret',
      url: 'https://example.com',
      notes: 'note',
      customFields: 'cf',
      cardNumber: '4242',
      cardholderName: 'Alice',
      cardExpiry: '12/30',
      cardCVV: '123',
      cardPIN: '9999',
    })
    const metadata = JSON.parse(String(update?.values.metadata))
    expect(metadata).toMatchObject({
      keep: true,
      custom: 'yes',
      isWorkspace: false,
      workspaceId: null,
      projectId: null,
    })
    expect(metadata).not.toHaveProperty('keyScheme')
    expect(metadata).not.toHaveProperty('keyWorkspaceId')
    expect(metadata).not.toHaveProperty('keyId')
    expect(metadata).not.toHaveProperty('keyEpoch')
    expect(metadata).not.toHaveProperty('keyAadVersion')
    expect(metadata).not.toHaveProperty('name')
    expect(metadata).not.toHaveProperty('username')
    expect(metadata).not.toHaveProperty('cardPIN')
    expect(mocks.state.inserts).toHaveLength(0)
    expect(mocks.state.deletes).toHaveLength(0)
    expect(mocks.broadcastRealtimeEvent).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'vault', tableId: 'vault_items', rowId: 'vault-1' }),
    )
  })

  it('defaults vault type and nulls omitted fields while accepting string metadata', async () => {
    pushSelect([], [vaultRow({ workspaceId: null })], [], [vaultRow({ workspaceId: null })])
    const result = await move({
      kind: 'vault',
      id: 'vault-1',
      vault: vaultPayload({
        title: '  Trimmed title  ',
        type: '   ',
        metadata: JSON.stringify({ custom: 'string-meta' }),
        fields: { username: 'alice' },
      }),
    })
    expect(result.entity).toBeDefined()
    const update = mocks.state.updates.find((entry) => entry.table === mocks.schema.vaultItems)
    expect(update?.values).toMatchObject({
      title: 'Trimmed title',
      type: 'login',
      username: 'alice',
      password: null,
      url: null,
      notes: null,
      customFields: null,
      cardNumber: null,
      cardholderName: null,
      cardExpiry: null,
      cardCVV: null,
      cardPIN: null,
    })
    expect(JSON.parse(String(update?.values.metadata))).toMatchObject({ custom: 'string-meta' })

    pushSelect([], [vaultRow({ workspaceId: null })], [], [vaultRow({ workspaceId: null })])
    await move({
      kind: 'credential',
      id: 'vault-1',
      vault: vaultPayload({ title: 'No fields', fields: undefined }),
    })
    const noFieldsUpdate = mocks.state.updates.find(
      (entry) => entry.table === mocks.schema.vaultItems && entry.values.title === 'No fields',
    )
    expect(noFieldsUpdate?.values).toMatchObject({ username: null, password: null, cardPIN: null })
  })

  it('allows moving to a workspace with no key scheme or legacy scheme and falls back when updated row is missing', async () => {
    pushSelect(
      [{ workspaceId: 'ws-old' }],
      [vaultRow({ workspaceId: null })],
      [],
      [{ keyScheme: 'legacy' }],
      [],
    )
    const result = await move({
      kind: 'credential',
      id: 'vault-1',
      targetWorkspaceId: 'ws1',
      vault: vaultPayload({ metadata: {} }),
    })
    expect(result.entity).toEqual({})
    expect(result.entityId).toBe('vault-1')
    expect(result.updatedAt).toEqual(expect.any(String))
    expect(result.previousWorkspaceId).toBe('ws-old')
    expect(mocks.state.deletes).toHaveLength(1)
    expect(mocks.state.inserts).toHaveLength(1)
    expect(mocks.state.inserts[0].values).toMatchObject({ entityKind: 'credential' })
    expect(mocks.broadcastRealtimeEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: 'vault',
        tableId: 'vault_items',
        rowId: 'vault-1',
        payload: expect.objectContaining({ id: 'vault-1' }),
      }),
    )

    pushSelect([], [vaultRow({ workspaceId: null })], [], [{ keyScheme: null }], [vaultRow()])
    await expect(
      move({
        kind: 'credential',
        id: 'vault-1',
        targetWorkspaceId: 'ws1',
        vault: vaultPayload({ metadata: { keyScheme: null } }),
      }),
    ).resolves.toBeDefined()
  })

  it('validates workspace key bindings for all invalid metadata fields', async () => {
    const invalidMetadata = [
      keyMeta({ keyScheme: 'bad' }),
      keyMeta({ keyWorkspaceId: 'other' }),
      keyMeta({ keyId: undefined }),
      keyMeta({ keyId: '' }),
      keyMeta({ keyId: 'x'.repeat(129) }),
      keyMeta({ keyEpoch: '1' }),
      keyMeta({ keyEpoch: 1.5 }),
      keyMeta({ keyEpoch: 0 }),
    ]
    for (const metadata of invalidMetadata) {
      pushSelect([], [vaultRow({ workspaceId: null })], [])
      await expect(
        move({
          kind: 'credential',
          id: 'vault-1',
          targetWorkspaceId: 'ws1',
          vault: vaultPayload({ metadata }),
        }),
      ).rejects.toThrow('Item encryption is not bound to the target workspace')
    }

    pushSelect([], [vaultRow({ workspaceId: null })], [])
    await expect(
      move({
        kind: 'credential',
        id: 'vault-1',
        vault: vaultPayload({ metadata: keyMeta() }),
      }),
    ).rejects.toThrow('Item encryption is not bound to the target workspace')
  })

  it('validates target workspace existence, legacy/key requirements, and key epoch', async () => {
    pushSelect([], [vaultRow({ workspaceId: null })], [], [])
    await expect(
      move({
        kind: 'credential',
        id: 'vault-1',
        targetWorkspaceId: 'ws1',
        vault: vaultPayload({ metadata: {} }),
      }),
    ).rejects.toThrow('Workspace not found')

    pushSelect([], [vaultRow({ workspaceId: null })], [], [{ keyScheme: 'legacy' }])
    await expect(
      move({
        kind: 'credential',
        id: 'vault-1',
        targetWorkspaceId: 'ws1',
        vault: vaultPayload({ metadata: keyMeta() }),
      }),
    ).rejects.toThrow('Legacy workspaces cannot use a workspace key')

    pushSelect([], [vaultRow({ workspaceId: null })], [], [{ keyScheme: 'wdek_v1' }])
    await expect(
      move({
        kind: 'credential',
        id: 'vault-1',
        targetWorkspaceId: 'ws1',
        vault: vaultPayload({ metadata: {} }),
      }),
    ).rejects.toThrow('Encrypt this item with the workspace key before moving it')

    pushSelect([], [vaultRow({ workspaceId: null })], [], [{ keyScheme: 'wdek_v1' }], [])
    await expect(
      move({
        kind: 'credential',
        id: 'vault-1',
        targetWorkspaceId: 'ws1',
        vault: vaultPayload({ metadata: keyMeta() }),
      }),
    ).rejects.toThrow('Item encryption is not bound to the target workspace')

    pushSelect(
      [],
      [vaultRow({ workspaceId: null })],
      [],
      [{ keyScheme: 'wdek_v1' }],
      [{ id: 'key-1', epoch: 2 }],
    )
    await expect(
      move({
        kind: 'credential',
        id: 'vault-1',
        targetWorkspaceId: 'ws1',
        vault: vaultPayload({ metadata: keyMeta() }),
      }),
    ).rejects.toThrow('Item encryption is not bound to the target workspace')
  })

  it('moves a workspace-key-bound vault item into a workspace', async () => {
    const updated = vaultRow({
      id: 'vault-1',
      workspaceId: 'ws1',
      username: 'alice',
      updatedAt: '2026-03-01T00:00:00.000Z',
    })
    pushSelect(
      [{ workspaceId: 'ws-old' }],
      [vaultRow({ workspaceId: 'ws-old' })],
      [{ workspaceId: 'ws-old' }],
      [{ keyScheme: 'wdek_v1' }],
      [{ id: 'key-1', epoch: 1 }],
      [updated],
    )
    const result = await move({
      kind: 'credential',
      id: 'vault-1',
      targetWorkspaceId: 'ws1',
      vault: vaultPayload({ metadata: keyMeta() }),
    })
    expect(result).toMatchObject({
      workspaceId: 'ws1',
      isWorkspace: true,
      previousWorkspaceId: 'ws-old',
    })
    expect(result.entity).toMatchObject({
      id: 'vault-1',
      username: 'alice',
      isWorkspace: true,
    })
    const update = mocks.state.updates.find((entry) => entry.table === mocks.schema.vaultItems)
    expect(JSON.parse(String(update?.values.metadata))).toMatchObject({
      keyScheme: 'wdek_v1',
      keyWorkspaceId: 'ws1',
      keyId: 'key-1',
      keyEpoch: 1,
      isWorkspace: true,
      workspaceId: 'ws1',
    })
    expect(mocks.state.inserts).toHaveLength(1)
    expect(mocks.broadcastRealtimeEvent).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'vault', tableId: 'vault_items', rowId: 'vault-1' }),
    )
  })
})

describe('totp moves', () => {
  it('rejects missing smart codes, unauthorized workspaces, and non-owners', async () => {
    pushSelect([], [])
    await expect(move({ kind: 'totp', id: 'missing', totp: totpPayload() })).rejects.toThrow(
      'Smart code not found',
    )

    pushSelect([], [totpRow({ metadata: JSON.stringify({ workspaceId: ' ws-meta ' }) })], [
      { workspaceId: 'ws-linked' },
    ])
    mocks.canWriteWithWorkspaceKeychain.mockResolvedValueOnce(false)
    await expect(move({ kind: 'totp', id: 'totp-1', totp: totpPayload() })).rejects.toThrow(
      'Smart code not found',
    )

    pushSelect([], [totpRow({ userId: 'u2', metadata: '{}' })], [])
    await expect(move({ kind: 'totp', id: 'totp-1', totp: totpPayload() })).rejects.toThrow(
      'Only the owner can move this smart code',
    )
  })

  it('moves smart codes with metadata defaults, fallbacks, and optional strings', async () => {
    const updated = totpRow({
      id: 'totp-1',
      account: 'Updated Account',
      encryptedSecret: 'new-secret',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-02-01T00:00:00.000Z',
      metadata: '{}',
    })
    pushSelect([], [totpRow()], [], [updated])
    const result = await move({
      kind: 'totp',
      id: 'totp-1',
      totp: totpPayload({
        metadata: {
          digits: '7',
          period: 60,
          accountName: 'Meta Account',
          issuer: 'Issuer',
          url: '   ',
          dek: 5,
          algorithm: '   ',
          isPublic: true,
          isGuest: false,
          isShared: true,
          username: 'incoming-legacy-user',
          name: 'incoming-legacy-name',
        },
      }),
    })
    expect(result.entity).toMatchObject({
      id: 'totp-1',
      account: 'Updated Account',
      encryptedSecret: 'new-secret',
      accountName: 'Meta Account',
      issuer: 'Issuer',
      url: null,
      dek: null,
      algorithm: 'SHA1',
      digits: 7,
      period: 60,
      workspaceId: null,
      workspaceIds: [],
      isWorkspace: false,
      isPublic: true,
      isGuest: false,
      isShared: true,
      updatedAt: expect.any(String),
    })
    const update = mocks.state.updates.find((entry) => entry.table === mocks.schema.totpSecrets)
    expect(update?.values).toMatchObject({
      account: 'alice@example.com',
      encryptedSecret: 'enc-secret',
    })
    const metadata = JSON.parse(String(update?.values.metadata))
    expect(metadata).toMatchObject({
      username: 'incoming-legacy-user',
      name: 'incoming-legacy-name',
      isWorkspace: false,
      workspaceId: null,
      projectId: null,
    })
    expect(metadata).not.toHaveProperty('keyScheme')
    expect(metadata).not.toHaveProperty('keyId')
    expect(mocks.broadcastRealtimeEvent).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'totp', tableId: 'totp_secrets', rowId: 'totp-1' }),
    )
  })

  it('falls back to the existing row and handles account/algorithm/digit/period fallbacks', async () => {
    pushSelect(
      [],
      [
        totpRow({
          account: '',
          metadata: JSON.stringify({ workspaceId: '  ', username: 'legacy-prev', name: 'Legacy name' }),
        }),
      ],
      [],
      [],
    )
    const result = await move({
      kind: 'totp',
      id: 'totp-1',
      totp: totpPayload({
        metadata: {
          accountName: 'Fallback Name',
          url: 'https://example.com',
          dek: 'dek-string',
          algorithm: 'SHA256',
          digits: 0,
          period: -1,
        },
      }),
    })
    expect(result.entity).toMatchObject({
      id: 'totp-1',
      account: 'Fallback Name',
      accountName: 'Fallback Name',
      url: 'https://example.com',
      dek: 'dek-string',
      algorithm: 'SHA256',
      digits: 6,
      period: 30,
      workspaceIds: [],
      isPublic: false,
      isGuest: false,
      isShared: false,
    })
    expect(result.entity.createdAt).toBe('2026-01-01T00:00:00.000Z')

    pushSelect(
      [],
      [totpRow({ account: '', metadata: JSON.stringify({ workspaceId: 5 }) })],
      [],
      [totpRow({ account: '', metadata: '{}' })],
    )
    const fallback = await move({
      kind: 'totp',
      id: 'totp-1',
      totp: totpPayload({
        metadata: {
          digits: 'not-a-number',
          period: 'not-a-number',
          accountName: 5,
          issuer: '   ',
          url: 5,
          dek: '   ',
          algorithm: 5,
          isPublic: false,
          isGuest: false,
          isShared: false,
        },
      }),
    })
    expect(fallback.entity).toMatchObject({
      account: 'Authenticator',
      algorithm: 'SHA1',
      digits: 6,
      period: 30,
    })
  })

  it('moves smart codes into a workspace with workspace metadata and join row', async () => {
    pushSelect(
      [{ workspaceId: 'ws-old' }],
      [totpRow({ account: 'Workspace account', metadata: JSON.stringify({ workspaceId: 'ws-old' }) })],
      [{ workspaceId: 'ws-old' }],
      [],
    )
    const result = await move({
      kind: 'totp',
      id: 'totp-1',
      targetWorkspaceId: 'inbox',
      totp: totpPayload({ metadata: {} }),
    })
    expect(result.workspaceId).toBeNull()
    expect(result.isWorkspace).toBe(false)

    pushSelect(
      [{ workspaceId: 'ws-old' }],
      [totpRow({ id: 'totp-2', account: 'Workspace account', metadata: JSON.stringify({ workspaceId: 5 }) })],
      [],
      [{ keyScheme: 'legacy' }],
      [],
    )
    const moved = await move({
      kind: 'totp',
      id: 'totp-2',
      targetWorkspaceId: 'ws1',
      totp: totpPayload(),
    })
    expect(moved).toMatchObject({
      workspaceId: 'ws1',
      isWorkspace: true,
      previousWorkspaceId: 'ws-old',
    })
    expect(moved.entity).toMatchObject({
      workspaceId: 'ws1',
      workspaceIds: ['ws1'],
      isWorkspace: true,
    })
    expect(mocks.state.inserts.at(-1)?.values).toMatchObject({
      workspaceId: 'ws1',
      entityKind: 'totp',
      entityId: 'totp-2',
    })
    expect(mocks.broadcastRealtimeEvent).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'totp', tableId: 'totp_secrets', rowId: 'totp-2' }),
    )
  })
})

describe('agent session moves', () => {
  it('rejects missing sessions, non-owners, and unauthorized workspace links', async () => {
    pushSelect([], [])
    await expect(move({ kind: 'agent', id: 'missing' })).rejects.toThrow('Session not found')

    pushSelect([], [agentRow({ userId: 'u2' })])
    await expect(move({ kind: 'agent', id: 'agent-1' })).rejects.toThrow('Session not found')

    pushSelect(
      [],
      [agentRow({ workspaceId: 'ws-old', projectId: 'ws-proj' })],
      [{ workspaceId: 'ws-linked' }, { workspaceId: null }],
    )
    mocks.canWriteToWorkspace.mockResolvedValueOnce(false)
    await expect(move({ kind: 'agent', id: 'agent-1' })).rejects.toThrow('Session not found')
  })

  it('moves agent sessions and updates metadata and links', async () => {
    pushSelect(
      [{ workspaceId: 'ws-old' }],
      [
        agentRow({
          id: 'agent-1',
          sessionTitle: 'Title',
          isPinned: 1,
          isPublic: 1,
          workspaceId: 'ws-old',
          projectId: 'ws-proj',
          metadata: 'bad-json',
        }),
      ],
      [{ workspaceId: 'ws-linked' }, { workspaceId: 'ws-old' }],
    )
    const result = await move({
      kind: 'agent_session',
      id: 'agent-1',
      targetWorkspaceId: 'ws1',
    })
    expect(result.entity).toEqual({
      id: 'agent-1',
      title: 'Title',
      harness: 'codex',
      status: 'active',
      isPinned: true,
      isPublic: true,
      workspaceId: 'ws1',
      isWorkspace: true,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: expect.any(String),
    })
    expect(
      mocks.state.updates.find((entry) => entry.table === mocks.schema.agenticSessions)?.values,
    ).toMatchObject({
      isWorkspace: true,
      workspaceId: 'ws1',
      projectId: 'ws1',
    })
    expect(mocks.state.inserts).toHaveLength(1)
    expect(mocks.state.deletes).toHaveLength(1)
    expect(mocks.broadcastRealtimeEvent).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'agent', tableId: 'agentic_sessions', rowId: 'agent-1' }),
    )

    pushSelect(
      [],
      [agentRow({ id: 'agent-2', sessionTitle: null, workspaceId: null, projectId: null })],
      [],
    )
    const personal = await move({
      kind: 'agentic_sessions',
      id: 'agent-2',
      targetWorkspaceId: 'u1',
    })
    expect(personal.entity).toMatchObject({
      title: '',
      isPinned: false,
      isPublic: false,
      workspaceId: null,
      isWorkspace: false,
    })
    expect(personal.previousWorkspaceId).toBeNull()
  })
})
