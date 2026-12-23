import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => {
  const schema = {
    agents: {
      id: { col: 'agents.id' },
      ownerId: { col: 'agents.ownerId' },
      publicKey: { col: 'agents.publicKey' },
      config: { col: 'agents.config' },
    },
    apiKeys: {
      metadata: { col: 'apiKeys.metadata' },
      enabled: { col: 'apiKeys.enabled' },
      expiresAt: { col: 'apiKeys.expiresAt' },
      referenceId: { col: 'apiKeys.referenceId' },
    },
    profiles: {
      id: { col: 'profiles.id' },
    },
    workspaces: {
      id: { col: 'workspaces.id' },
      name: { col: 'workspaces.name' },
      creatorId: { col: 'workspaces.creatorId' },
      ownerId: { col: 'workspaces.ownerId' },
    },
  }
  const db = {
    run: vi.fn(),
    select: vi.fn(),
    insert: vi.fn(),
    update: vi.fn(),
  }
  return {
    schema,
    db,
    selectQueue: [] as Array<unknown[] | Error>,
    insertCalls: [] as Array<{ table: unknown; values: Record<string, unknown>; conflict: unknown }>,
    updateCalls: [] as Array<{ table: unknown; values: Record<string, unknown>; condition: unknown }>,
    onConflictDoUpdate: vi.fn(),
    ensureTokenSchema: vi.fn(),
    normalizeScopes: vi.fn(),
    createTokenForUser: vi.fn(),
    resolveUserPlanContext: vi.fn(),
    apiCreateWorkspace: vi.fn(),
    ulid: vi.fn(),
    eq: vi.fn((left: unknown, right: unknown) => ({ op: 'eq', left, right })),
    and: vi.fn((...conditions: unknown[]) => ({ op: 'and', conditions })),
    sql: vi.fn((strings: unknown, ...values: unknown[]) => ({ op: 'sql', strings, values })),
  }
})

vi.mock('@kylrix/protocol', () => ({ ulid: mocks.ulid }))
vi.mock('drizzle-orm', () => ({
  and: mocks.and,
  eq: mocks.eq,
  sql: mocks.sql,
}))
vi.mock('./db/client', () => ({ db: mocks.db }))
vi.mock('./db/schema', () => mocks.schema)
vi.mock('./pats', () => ({
  createTokenForUser: mocks.createTokenForUser,
  ensureTokenSchema: mocks.ensureTokenSchema,
  normalizeScopes: mocks.normalizeScopes,
}))
vi.mock('./billing/entitlements', () => {
  class PlanLimitError extends Error {
    code: string
    constructor(message: string, code: string) {
      super(message)
      this.name = 'PlanLimitError'
      this.code = code
    }
  }
  return {
    FREE_AGENT_KEY_LIMIT: 1,
    PlanLimitError,
    resolveUserPlanContext: mocks.resolveUserPlanContext,
  }
})
vi.mock('./api-v1', () => {
  class ApiError extends Error {
    status: number
    constructor(status: number, message: string) {
      super(message)
      this.name = 'ApiError'
      this.status = status
    }
  }
  return {
    ApiError,
    apiCreateWorkspace: mocks.apiCreateWorkspace,
  }
})

let agentKeys: typeof import('./agent-keys')

const findInsert = (table: unknown) =>
  mocks.insertCalls.find((entry) => entry.table === table)

beforeEach(async () => {
  vi.clearAllMocks()
  mocks.selectQueue = []
  mocks.insertCalls = []
  mocks.updateCalls = []

  mocks.db.run.mockReset().mockResolvedValue(undefined)
  mocks.db.select.mockReset().mockImplementation(() => {
    const next = mocks.selectQueue.shift() ?? []
    if (next instanceof Error) throw next
    const promise = Promise.resolve(next)
    const chain: any = {
      from: () => chain,
      where: () => chain,
      limit: async () => next,
      then: promise.then.bind(promise),
      catch: promise.catch.bind(promise),
    }
    return { from: () => chain }
  })
  mocks.db.insert.mockReset().mockImplementation((table: unknown) => ({
    values: (values: Record<string, unknown>) => {
      const call = { table, values, conflict: null as unknown }
      mocks.insertCalls.push(call)
      return {
        onConflictDoUpdate: (opts: unknown) => {
          call.conflict = opts
          return mocks.onConflictDoUpdate(opts)
        },
      }
    },
  }))
  mocks.db.update.mockReset().mockImplementation((table: unknown) => ({
    set: (values: Record<string, unknown>) => ({
      where: (condition: unknown) => {
        mocks.updateCalls.push({ table, values, condition })
        return Promise.resolve()
      },
    }),
  }))
  mocks.onConflictDoUpdate.mockReset().mockResolvedValue(undefined)
  mocks.ensureTokenSchema.mockReset().mockResolvedValue(undefined)
  mocks.normalizeScopes.mockReset().mockImplementation((scopes: string[]) => [...scopes])
  mocks.createTokenForUser.mockReset().mockResolvedValue({
    id: 'token-id',
    token: 'tok-123',
  })
  mocks.resolveUserPlanContext.mockReset().mockResolvedValue({
    selfHosted: false,
    proAccess: true,
  })
  mocks.apiCreateWorkspace.mockReset().mockResolvedValue({
    id: 'ws-created',
    name: 'Created WS',
  })
  mocks.ulid.mockReset().mockReturnValue('ulid-1')

  vi.resetModules()
  agentKeys = await import('./agent-keys')
})

describe('apiInitAgentIdentity', () => {
  it('creates an agent identity and default profile with generated keys', async () => {
    mocks.selectQueue = [[]]
    const startedAt = Date.now()
    const result = await agentKeys.apiInitAgentIdentity(
      'user-1',
      ['agents:provision'],
      ' a1 ',
    )

    expect(mocks.db.run).toHaveBeenCalledWith(expect.objectContaining({ op: 'sql' }))
    expect(mocks.eq).toHaveBeenCalledWith(mocks.schema.agents.id, 'a1')
    expect(mocks.apiCreateWorkspace).toHaveBeenCalledWith('user-1', {
      name: "Autonomous Agent's Workspace",
      description: 'Autonomous workspace for agent Autonomous Agent',
      isAgentic: true,
    })

    const agentInsert = findInsert(mocks.schema.agents)!
    expect(agentInsert.values).toMatchObject({
      id: 'a1',
      ownerId: 'user-1',
      status: 'active',
      isPublic: true,
      isGuest: true,
    })
    const config = JSON.parse(String(agentInsert.values.config))
    expect(config).toMatchObject({
      name: 'Autonomous Agent',
      agentType: 'autonomous',
      agentUserId: 'agent_a1',
      username: 'ag_autonomousagent',
      workspaceId: 'ws-created',
      capabilities: ['notes', 'goals', 'chats', 'events'],
    })
    expect(Date.parse(config.createdAt)).toBeGreaterThanOrEqual(startedAt)
    expect(config.updatedAt).toBe(config.createdAt)

    const profileInsert = findInsert(mocks.schema.profiles)!
    expect(profileInsert.values).toMatchObject({
      id: 'agent_a1',
      userId: 'agent_a1',
      username: 'ag_autonomousagent',
      displayName: 'Autonomous Agent (Smart Agent)',
      bio: 'Autonomous autonomous smart partner',
    })
    expect(JSON.parse(String(profileInsert.values.preferences))).toMatchObject({
      isAgentic: true,
      ownerId: 'user-1',
      agentId: 'a1',
      agentType: 'autonomous',
      role: 'Autonomous Agent',
      goal: '',
    })
    expect(profileInsert.conflict).toEqual({
      target: mocks.schema.profiles.id,
      set: expect.objectContaining({ username: 'ag_autonomousagent' }),
    })

    expect(result).toMatchObject({
      agentId: 'a1',
      agentUserId: 'agent_a1',
      username: 'ag_autonomousagent',
      name: 'Autonomous Agent',
      agentType: 'autonomous',
      workspaceId: 'ws-created',
      workspaceTitle: 'Created WS',
      ownerId: 'user-1',
      createdAt: config.createdAt,
    })
    expect(result.publicKey).toMatch(/^agent_[0-9a-f]{64}$/)
    expect(result.mekHex).toMatch(/^[0-9a-f]{64}$/)
  })

  it('updates an existing agent, preserves createdAt, trims fields, and tolerates profile conflicts', async () => {
    mocks.selectQueue = [
      [
        {
          id: 'a1',
          ownerId: 'user-1',
          publicKey: 'sealed-key',
          config: JSON.stringify({ createdAt: '2020-01-01T00:00:00.000Z' }),
        },
      ],
      [{ id: 'ws-1', name: 'Shared WS', creatorId: 'other', ownerId: 'user-1' }],
    ]
    mocks.onConflictDoUpdate.mockRejectedValueOnce(new Error('profile conflict'))
    const result = await agentKeys.apiInitAgentIdentity(
      'user-1',
      ['agents:provision'],
      'a1',
      {
        forceReset: true,
        name: '  !!!  ',
        agentType: ' helper ',
        workspaceId: ' ws-1 ',
        capabilities: ['notes'],
        bio: 'Custom bio',
        role: 'Custom role',
        goal: 'Custom goal',
      },
    )

    expect(mocks.db.insert).not.toHaveBeenCalledWith(mocks.schema.agents)
    expect(mocks.updateCalls).toHaveLength(1)
    expect(mocks.updateCalls[0]!.table).toBe(mocks.schema.agents)
    expect(mocks.updateCalls[0]!.values.status).toBe('active')
    const config = JSON.parse(String(mocks.updateCalls[0]!.values.config))
    expect(config).toMatchObject({
      name: '!!!',
      agentType: 'helper',
      username: 'ag_a1',
      workspaceId: 'ws-1',
      capabilities: ['notes'],
      createdAt: '2020-01-01T00:00:00.000Z',
    })
    const profileInsert = findInsert(mocks.schema.profiles)!
    expect(profileInsert.values).toMatchObject({
      username: 'ag_a1',
      displayName: '!!! (Smart Agent)',
      bio: 'Custom bio',
    })
    expect(JSON.parse(String(profileInsert.values.preferences))).toMatchObject({
      role: 'Custom role',
      goal: 'Custom goal',
    })
    expect(result).toMatchObject({
      agentId: 'a1',
      username: 'ag_a1',
      name: '!!!',
      agentType: 'helper',
      workspaceId: 'ws-1',
      workspaceTitle: 'Shared WS',
    })
  })

  it('accepts reset aliases, blank public keys, trimmed workspace ids, and config edge cases', async () => {
    mocks.selectQueue = [
      [
        {
          id: 'a1',
          ownerId: 'user-1',
          publicKey: 'sealed-key',
          config: '{bad json',
        },
      ],
      [{ id: 'ws-creator', name: 'Creator WS', creatorId: 'user-1', ownerId: 'other' }],
    ]
    const resetResult = await agentKeys.apiInitAgentIdentity(
      'user-1',
      ['agents:provision'],
      'a1',
      {
        reset: true,
        name: '   ',
        agentType: '   ',
        workspaceId: ' ws-creator ',
        initialWorkspaceTitle: '  ignored title  ',
        goal: 'Only a goal',
        capabilities: 'not-an-array',
      },
    )
    expect(resetResult).toMatchObject({
      name: 'Autonomous Agent',
      agentType: 'autonomous',
      workspaceId: 'ws-creator',
      workspaceTitle: 'Creator WS',
    })
    expect(mocks.updateCalls).toHaveLength(1)
    expect(findInsert(mocks.schema.profiles)!.values.bio).toBe('Only a goal')

    mocks.selectQueue = [[]]
    const blankKeyResult = await agentKeys.apiInitAgentIdentity(
      'user-1',
      ['agents:provision'],
      'a2',
      {
        workspaceId: 42,
        name: 'Blank Key Agent',
        initialWorkspaceTitle: '  Explicit Title  ',
      },
    )
    expect(blankKeyResult.workspaceId).toBe('ws-created')
    expect(mocks.apiCreateWorkspace).toHaveBeenLastCalledWith('user-1', {
      name: 'Explicit Title',
      description: 'Autonomous workspace for agent Blank Key Agent',
      isAgentic: true,
    })
    const blankKeyInsert = findInsert(mocks.schema.agents)!
    const blankKeyConfig = JSON.parse(String(blankKeyInsert.values.config))
    expect(blankKeyConfig.name).toBe('Blank Key Agent')
    expect(mocks.updateCalls).toHaveLength(1)

    mocks.insertCalls = []
    mocks.selectQueue = [[]]
    const whitespaceWorkspace = await agentKeys.apiInitAgentIdentity(
      'user-1',
      ['agents:provision'],
      'a3',
      { workspaceId: '   ' },
    )
    expect(whitespaceWorkspace.workspaceId).toBe('ws-created')
    expect(mocks.apiCreateWorkspace).toHaveBeenLastCalledWith('user-1', {
      name: "Autonomous Agent's Workspace",
      description: 'Autonomous workspace for agent Autonomous Agent',
      isAgentic: true,
    })
  })

  it('rejects missing scope, invalid agent ids, ownership conflicts, conflicts, and forbidden workspaces', async () => {
    await expect(
      agentKeys.apiInitAgentIdentity('user-1', [], 'a1'),
    ).rejects.toMatchObject({
      status: 403,
      message: 'This token lacks the agents:provision permission',
    })

    await expect(
      agentKeys.apiInitAgentIdentity('user-1', ['agents:provision'], '   '),
    ).rejects.toMatchObject({ status: 400, message: 'Missing required agentId' })

    mocks.selectQueue = [[{ id: 'a1', ownerId: 'owner-2', publicKey: '' }]]
    await expect(
      agentKeys.apiInitAgentIdentity('user-1', ['agents:provision'], 'a1'),
    ).rejects.toMatchObject({ status: 403, message: 'Forbidden: You do not own this agent' })

    mocks.selectQueue = [[{ id: 'a1', ownerId: 'user-1', publicKey: 'sealed' }]]
    await expect(
      agentKeys.apiInitAgentIdentity('user-1', ['agents:provision'], 'a1'),
    ).rejects.toMatchObject({ status: 409 })

    mocks.selectQueue = [[{ id: 'a1', ownerId: 'user-1', publicKey: 'sealed' }]]
    await expect(
      agentKeys.apiInitAgentIdentity('user-1', ['agents:provision'], 'a1', {
        forceReset: false,
        reset: true,
      }),
    ).rejects.toMatchObject({ status: 409 })

    mocks.selectQueue = [[]]
    await expect(
      agentKeys.apiInitAgentIdentity('user-1', ['agents:provision'], 'a1', {
        workspaceId: 'ws-missing',
      }),
    ).rejects.toMatchObject({
      status: 403,
      message: 'Forbidden: You do not have access to this workspace',
    })

    mocks.selectQueue = [[]]
    await expect(
      agentKeys.apiInitAgentIdentity('user-1', ['agents:provision'], 'a1', {
        workspaceId: 'ws-other',
      }),
    ).rejects.toMatchObject({ status: 403 })
  })

  it('tolerates schema DDL failures and still provisions identity', async () => {
    mocks.db.run.mockRejectedValueOnce(new Error('ddl offline'))
    mocks.selectQueue = [[]]
    await expect(
      agentKeys.apiInitAgentIdentity('user-1', ['agents:provision'], 'a1'),
    ).resolves.toMatchObject({ agentId: 'a1' })
    expect(mocks.db.run).toHaveBeenCalledTimes(1)
  })
})

describe('apiProvisionAgent', () => {
  it('uses default scopes and generated agent ids when not provided', async () => {
    mocks.selectQueue = [[]]
    const result = await agentKeys.apiProvisionAgent('user-1', ['agents:provision'], {})

    expect(mocks.ulid).toHaveBeenCalledTimes(1)
    expect(mocks.normalizeScopes).not.toHaveBeenCalled()
    expect(mocks.createTokenForUser).toHaveBeenCalledWith('user-1', {
      name: 'Autonomous Agent (Agentic PAT)',
      scopes: [...agentKeys.AGENT_DEFAULT_SCOPES],
      keyCategory: 'agentic_pat',
      agentId: 'ulid-1',
    })
    expect(result).toMatchObject({
      agentId: 'ulid-1',
      agentToken: 'tok-123',
      defaultWorkspaceId: 'ws-created',
    })
  })

  it('uses requested allowed scopes and trims provided agent ids', async () => {
    mocks.selectQueue = [[]]
    mocks.normalizeScopes.mockReturnValueOnce(['notes:read', 'goals:write'])
    await agentKeys.apiProvisionAgent('user-1', ['agents:provision'], {
      agentId: '  agent-7  ',
      name: 'Researcher',
      scopes: ['notes:read', 'goals:write'],
    })

    expect(mocks.ulid).not.toHaveBeenCalled()
    expect(mocks.normalizeScopes).toHaveBeenCalledWith(['notes:read', 'goals:write'])
    expect(mocks.createTokenForUser).toHaveBeenCalledWith('user-1', {
      name: 'Researcher (Agentic PAT)',
      scopes: ['notes:read', 'goals:write'],
      keyCategory: 'agentic_pat',
      agentId: 'agent-7',
    })
  })

  it('rejects scopes beyond the provisioning authority', async () => {
    mocks.selectQueue = [[]]
    mocks.normalizeScopes.mockReturnValueOnce(['notes:read', 'billing:manage', 'vault:read'])
    await expect(
      agentKeys.apiProvisionAgent('user-1', ['agents:provision'], {
        scopes: ['notes:read', 'billing:manage', 'vault:read'],
      }),
    ).rejects.toMatchObject({
      status: 403,
      message: "Cannot grant permissions beyond this key's authority: billing:manage, vault:read",
    })
    expect(mocks.createTokenForUser).not.toHaveBeenCalled()
  })

  it('enforces the free agent token limit while skipping counts for pro and self-hosted', async () => {
    mocks.resolveUserPlanContext.mockResolvedValueOnce({ selfHosted: true, proAccess: false })
    mocks.selectQueue = [[]]
    await expect(
      agentKeys.apiProvisionAgent('user-1', ['agents:provision'], {}),
    ).resolves.toMatchObject({ agentToken: 'tok-123' })
    expect(mocks.ensureTokenSchema).not.toHaveBeenCalled()

    mocks.resolveUserPlanContext.mockResolvedValueOnce({ selfHosted: false, proAccess: false })
    mocks.selectQueue = [
      [
        { metadata: null, enabled: true, expiresAt: null },
        { metadata: JSON.stringify({ category: 'other' }), enabled: true, expiresAt: null },
        { metadata: JSON.stringify({ category: 'agentic_pat' }), enabled: true, expiresAt: new Date(Date.now() + 60_000) },
        { metadata: JSON.stringify({ category: 'agentic_pat' }), enabled: true, expiresAt: null },
      ],
    ]
    await expect(
      agentKeys.apiProvisionAgent('user-1', ['agents:provision'], {}),
    ).rejects.toMatchObject({
      message: 'Free accounts can run 1 active agent token. Upgrade to Pro for unlimited agent tokens.',
      code: 'agent_key_limit_reached',
    })
  })

  it('counts only active matching tokens and tolerates all metadata shapes', async () => {
    mocks.resolveUserPlanContext.mockResolvedValueOnce({ selfHosted: false, proAccess: false })
    mocks.selectQueue = [
      [
        { metadata: '', enabled: true, expiresAt: null },
        { metadata: 'not-json', enabled: true, expiresAt: null },
        { metadata: '[]', enabled: true, expiresAt: null },
        { metadata: '42', enabled: true, expiresAt: null },
        { metadata: JSON.stringify({ category: 'other' }), enabled: true, expiresAt: null },
        {
          metadata: JSON.stringify({ category: 'agentic_pat' }),
          enabled: true,
          expiresAt: new Date(Date.now() - 60_000),
        },
      ],
      [],
    ]
    await expect(
      agentKeys.apiProvisionAgent('user-1', ['agents:provision'], {}),
    ).resolves.toMatchObject({ agentToken: 'tok-123' })
    expect(mocks.ensureTokenSchema).toHaveBeenCalledTimes(1)
    expect(mocks.and).toHaveBeenCalled()
  })
})

describe('apiCreateAgentKey', () => {
  it('enforces capacity for provisioning keys and formats plan errors', async () => {
    mocks.resolveUserPlanContext.mockResolvedValueOnce({ selfHosted: false, proAccess: false })
    mocks.selectQueue = [
      [
        {
          metadata: JSON.stringify({ category: 'agent_provisioning_key', label: 'key' }),
          enabled: true,
          expiresAt: new Date(Date.now() + 60_000),
        },
      ],
    ]
    await expect(agentKeys.apiCreateAgentKey('user-1', {})).rejects.toMatchObject({
      message:
        'Free accounts can have 1 active agent provisioning key. Upgrade to Pro for unlimited agent keys.',
      code: 'agent_key_limit_reached',
    })
    expect(mocks.createTokenForUser).not.toHaveBeenCalled()
  })

  it('creates provisioning keys with provided and fallback names', async () => {
    mocks.resolveUserPlanContext.mockResolvedValue({ selfHosted: false, proAccess: true })
    mocks.createTokenForUser
      .mockResolvedValueOnce({ id: 't1', token: 'tok-1' })
      .mockResolvedValueOnce({ id: 't2', token: 'tok-2' })
      .mockResolvedValueOnce({ id: 't3', token: 'tok-3' })

    await expect(
      agentKeys.apiCreateAgentKey('user-1', {
        name: '  My Key  ',
        expiresAt: '2027-01-01T00:00:00.000Z',
      }),
    ).resolves.toEqual({ id: 't1', token: 'tok-1' })
    expect(mocks.createTokenForUser).toHaveBeenLastCalledWith('user-1', {
      name: 'My Key',
      scopes: ['agents:provision'],
      keyCategory: 'agent_provisioning_key',
      expiresAt: '2027-01-01T00:00:00.000Z',
    })

    await agentKeys.apiCreateAgentKey('user-1', { name: '   ' })
    expect(mocks.createTokenForUser).toHaveBeenLastCalledWith('user-1', {
      name: 'Agent Provisioning Key',
      scopes: ['agents:provision'],
      keyCategory: 'agent_provisioning_key',
      expiresAt: undefined,
    })

    await agentKeys.apiCreateAgentKey('user-1', {})
    expect(mocks.createTokenForUser).toHaveBeenLastCalledWith('user-1', {
      name: 'Agent Provisioning Key',
      scopes: ['agents:provision'],
      keyCategory: 'agent_provisioning_key',
      expiresAt: undefined,
    })
  })
})
