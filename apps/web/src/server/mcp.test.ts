import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { BearerAuth } from './pats'
import type { PatScope } from './scopes'

const h = vi.hoisted(() => {
  const fn = () => vi.fn(async (..._args: unknown[]): Promise<any> => ({ ok: true }))
  const apiFn = fn()
  const apiCheckpoint = vi.fn(async () => ({ checkpoint: { id: 'cp-1' } }))
  const scopeOk = vi.fn(() => true)
  const flowBindingsList = vi.fn(async () => [] as Array<Record<string, unknown>>)
  const flowBindingsUpsert = vi.fn(async (input: Record<string, unknown>) => ({
    flowId: input.flowId,
    scopeType: input.scopeType,
    scopeKey: input.scopeKey,
    enabled: input.enabled ?? true,
    surfaces: input.surfaces ?? null,
  }))
  const flowInstallsList = vi.fn(async () => [] as Array<Record<string, unknown>>)
  const flowInstallsInstall = vi.fn(async () => ({ created: true, installCount: 2 }))
  const flowInstallsRevoke = vi.fn(async () => undefined)
  const runServerFlow = vi.fn(async () => ({ ran: true }))
  const listScheduledJobs = vi.fn(async () => [] as Array<Record<string, unknown>>)
  const getOwnedToken = vi.fn(async () => ({
    name: 'Token',
    prefix: 'kx_abc',
    status: 'active',
    expiresAt: null,
    lastUsedAt: null,
  }))
  const resolveBillingEmail = vi.fn(async () => 'user@example.com' as string | null)
  const recordAuditEvent = vi.fn(async (..._args: any[]) => undefined)
  const auditActorFromBearer = vi.fn((auth: BearerAuth | null) => ({
    userId: auth?.userId ?? null,
    workspaceId: 'actor-ws',
  }))
  const auditRequestMetaFromRequest = vi.fn(() => ({
    path: '/mcp',
    ip: '1.2.3.4',
    userAgent: 'vitest',
  }))
  const extractResourceId = vi.fn((args: Record<string, unknown>) =>
    typeof args.id === 'string' ? args.id : null,
  )
  const extractWorkspaceId = vi.fn((args: Record<string, unknown>) =>
    typeof args.workspaceId === 'string' ? args.workspaceId : null,
  )
  const isTrashKind = vi.fn((kind: unknown) => kind === 'idea')
  const isAdminOperation = vi.fn((operation: unknown) => operation === 'stats')
  const dbSelect = vi.fn()
  const flowRows = [{ id: 'run-1', flowId: 'flow-1', createdAt: '2026-01-01' }]
  const workflowRows = [
    { id: 'flow-1', workflowId: 'wf-1', name: 'Matched Flow' },
    { id: 'other', workflowId: 'wf-other', name: 'Other Flow' },
  ]
  const installRows = [
    {
      id: 'install-1',
      flowId: 'flow-1',
      scopeType: 'user',
      scopeKey: 'user',
      createdAt: '2026-01-01',
    },
    {
      id: 'install-2',
      flowId: 'flow-2',
      scopeType: 'workspace',
      scopeKey: 'ws-1',
      createdAt: '2026-01-02',
    },
  ]
  const bindingRows = [
    { flowId: 'flow-1', scopeType: 'workspace', enabled: true, surfaces: ['api'] },
    { flowId: 'flow-1', scopeType: 'user', enabled: false, surfaces: ['web'] },
  ]
  return {
    fn,
    apiFn,
    apiCheckpoint,
    scopeOk,
    flowBindingsList,
    flowBindingsUpsert,
    flowInstallsList,
    flowInstallsInstall,
    flowInstallsRevoke,
    runServerFlow,
    listScheduledJobs,
    getOwnedToken,
    resolveBillingEmail,
    recordAuditEvent,
    auditActorFromBearer,
    auditRequestMetaFromRequest,
    extractResourceId,
    extractWorkspaceId,
    isTrashKind,
    isAdminOperation,
    dbSelect,
    flowRows,
    workflowRows,
    installRows,
    bindingRows,
    objectScopeKey: vi.fn((kind: string, id: string) => `object:${kind}:${id}`),
    workspaceScopeKey: vi.fn((id: string) => `workspace:${id}`),
    createScheduledJob: fn(),
    cancelScheduledJob: fn(),
    rescheduleJob: fn(),
    trustedClientIp: vi.fn(() => '127.0.0.1'),
    mcpResourceMetadataUrl: vi.fn(() => 'https://kylrix.test/.well-known/oauth-protected-resource'),
    claimCouponForUser: fn(),
    startCheckoutForUser: fn(),
    exportAccountDataForUser: fn(),
    actorFn: fn(),
    scopeCatalog: vi.fn(() => ['profile:read']),
    updateTokenScopesForUser: fn(),
    runAdminOperation: fn(),
    adminAudit: fn(),
    securityManagerFn: fn(),
    accessFn: fn(),
    assertBoundMcpTool: vi.fn(async () => undefined),
    restoreTrashItemForUser: fn(),
    purgeTrashItemForUser: fn(),
    listTrashForUser: fn(),
    flowRunsTable: { __table: 'flowRuns' },
    workflowsTable: { __table: 'workflows' },
    and: vi.fn((...args: unknown[]) => args),
    desc: vi.fn((value: unknown) => value),
    eq: vi.fn((...args: unknown[]) => args),
    inArray: vi.fn((...args: unknown[]) => args),
    db: { select: dbSelect },
  }
})

vi.mock('./api-v1', () => ({
  apiBillingStatus: h.apiFn,
  apiCreateAgentCheckpoint: h.apiCheckpoint,
  apiCreateAgentSession: h.apiFn,
  apiCreateChat: h.apiFn,
  apiCreateChatChannel: h.apiFn,
  apiCreateEvent: h.apiFn,
  apiCreateFlow: h.apiFn,
  apiCreateForm: h.apiFn,
  apiCreateGoal: h.apiFn,
  apiCreateIdea: h.apiFn,
  apiCreateTag: h.apiFn,
  apiCreateTotp: h.apiFn,
  apiCreateVaultItem: h.apiFn,
  apiCreateWorkspace: h.apiFn,
  apiCreateWorkspaceInvite: h.apiFn,
  apiAddWorkspaceCollaborator: h.apiFn,
  apiDeleteAgentSession: h.apiFn,
  apiDeleteChatChannel: h.apiFn,
  apiDeleteEvent: h.apiFn,
  apiDeleteFlow: h.apiFn,
  apiDeleteTag: h.apiFn,
  apiDeleteForm: h.apiFn,
  apiDeleteTotp: h.apiFn,
  apiDeleteVaultItem: h.apiFn,
  apiDeleteWorkspace: h.apiFn,
  apiGetAgentGuide: h.apiFn,
  apiGetAgentBrief: h.apiFn,
  apiGetAgentSession: h.apiFn,
  apiGetEvent: h.apiFn,
  apiGetFlow: h.apiFn,
  apiGetForm: h.apiFn,
  apiGetGoal: h.apiFn,
  apiGetIdea: h.apiFn,
  apiGetTotp: h.apiFn,
  apiGetPublicVaultItem: h.apiFn,
  apiGetThread: h.apiFn,
  apiGetVaultItem: h.apiFn,
  apiGetWorkspace: h.apiFn,
  apiListAgentCheckpoints: h.apiFn,
  apiListFlows: h.apiFn,
  apiListFlowPrimitives: h.apiFn,
  apiListFlowTemplates: h.apiFn,
  apiDraftFlow: h.apiFn,
  apiDeleteGoal: h.apiFn,
  apiDeleteIdea: h.apiFn,
  apiListAgentMessages: h.apiFn,
  apiListAgentSessions: h.apiFn,
  apiListChatChannels: h.apiFn,
  apiListChatMessages: h.apiFn,
  apiListChats: h.apiFn,
  apiListEvents: h.apiFn,
  apiListFormResponses: h.apiFn,
  apiListForms: h.apiFn,
  apiListGoals: h.apiFn,
  apiListIdeas: h.apiFn,
  apiListResourceCollaborators: h.apiFn,
  apiListSharedWithMe: h.apiFn,
  apiListThreadMessages: h.apiFn,
  apiListThreads: h.apiFn,
  apiListTags: h.apiFn,
  apiListTotp: h.apiFn,
  apiListVaultItems: h.apiFn,
  apiListWorkspaceCollaborators: h.apiFn,
  apiListWorkspaceInvites: h.apiFn,
  apiListWorkspaces: h.apiFn,
  apiInviteCollaborator: h.apiFn,
  apiPostAgentMessage: h.apiFn,
  apiProfile: h.apiFn,
  apiRemoveCollaborator: h.apiFn,
  apiRemoveWorkspaceCollaborator: h.apiFn,
  apiRenameChatChannel: h.apiFn,
  apiRespondCollaborator: h.apiFn,
  apiResumeAgentSession: h.apiFn,
  apiSendChatMessage: h.apiFn,
  apiEnsureThread: h.apiFn,
  apiGetChat: h.apiFn,
  apiSendThreadMessage: h.apiFn,
  apiSearch: h.apiFn,
  apiSubmitFeedback: h.apiFn,
  apiUpdateAgentSession: h.apiFn,
  apiUpdateEvent: h.apiFn,
  apiUpdateFlow: h.apiFn,
  apiUpdateForm: h.apiFn,
  apiUpdateGoal: h.apiFn,
  apiUpdateIdea: h.apiFn,
  apiUpdateTotp: h.apiFn,
  apiUpdateVaultItem: h.apiFn,
  apiPruneVaultEnvItem: h.apiFn,
  apiUpdateWorkspace: h.apiFn,
  apiUpdateWorkspaceCollaborator: h.apiFn,
  apiUpdateWorkspaceInvite: h.apiFn,
  apiRevokeWorkspaceInvite: h.apiFn,
  resolveMek: h.apiFn,
  scopeOk: h.scopeOk,
}))

vi.mock('./access.server', () => ({
  apiCreateCollaboratorToken: h.accessFn,
  apiListCollaboratorTokens: h.accessFn,
  apiRevokeCollaboratorToken: h.accessFn,
  apiUpdateCollaboratorToken: h.accessFn,
  assertBoundMcpTool: h.assertBoundMcpTool,
}))

vi.mock('./data-transfer.server', () => ({
  exportAccountDataForUser: h.exportAccountDataForUser,
}))

vi.mock('./security-manager.server', () => ({
  apiGetSecurityManager: h.securityManagerFn,
  apiReportTokenLeak: h.securityManagerFn,
  apiRestrictTokenScopes: h.securityManagerFn,
  apiRevokeTokenRemote: h.securityManagerFn,
  apiScanTokenActivity: h.securityManagerFn,
}))

vi.mock('./admin-audit', () => ({
  listAdminAuditLogsForUser: h.adminAudit,
}))

vi.mock('./admin.server', () => ({
  ADMIN_OPERATIONS: ['stats', 'users.list'],
  isAdminOperation: h.isAdminOperation,
  runAdminOperation: h.runAdminOperation,
}))

vi.mock('./pats.server', () => ({
  getOwnedToken: h.getOwnedToken,
  scopeCatalog: h.scopeCatalog,
  updateTokenScopesForUser: h.updateTokenScopesForUser,
}))

vi.mock('./flow-bindings', () => ({
  FlowBindingService: {
    listForUser: h.flowBindingsList,
    upsert: h.flowBindingsUpsert,
  },
  objectScopeKey: h.objectScopeKey,
  workspaceScopeKey: h.workspaceScopeKey,
}))

vi.mock('./flow-installs', () => ({
  FlowInstallService: {
    listForInstaller: h.flowInstallsList,
    install: h.flowInstallsInstall,
    revoke: h.flowInstallsRevoke,
  },
}))

vi.mock('./flow-runtime', () => ({
  runServerFlow: h.runServerFlow,
}))

vi.mock('./scheduler', () => ({
  cancelScheduledJob: h.cancelScheduledJob,
  createScheduledJob: h.createScheduledJob,
  listScheduledJobs: h.listScheduledJobs,
  rescheduleJob: h.rescheduleJob,
}))

vi.mock('./db/client', () => ({
  db: h.db,
}))

vi.mock('./billing/checkout-actions', () => ({
  resolveBillingEmail: h.resolveBillingEmail,
  startCheckoutForUser: h.startCheckoutForUser,
}))

vi.mock('./actor-auth', () => ({
  bootstrapActor: h.actorFn,
  claimActorUsername: h.actorFn,
  recoverActor: h.actorFn,
  sendActorEmailOtp: h.actorFn,
  sendActorEmailVerification: h.actorFn,
  setActorMasterPassword: h.actorFn,
  verifyActorEmail: h.actorFn,
  verifyActorEmailOtp: h.actorFn,
}))

vi.mock('./account-password.server', () => ({
  setActorAccountPassword: h.actorFn,
}))

vi.mock('./client-ip', () => ({
  trustedClientIp: h.trustedClientIp,
}))

vi.mock('./public-origin', () => ({
  mcpResourceMetadataUrl: h.mcpResourceMetadataUrl,
}))

vi.mock('./billing/coupons.server', () => ({
  claimCouponForUser: h.claimCouponForUser,
}))

vi.mock('./db/schema', () => ({
  flowRuns: h.flowRunsTable,
  workflows: h.workflowsTable,
}))

vi.mock('drizzle-orm', () => ({
  and: h.and,
  desc: h.desc,
  eq: h.eq,
  inArray: h.inArray,
}))

vi.mock('./trash.server', () => ({
  isTrashKind: h.isTrashKind,
  listTrashForUser: h.listTrashForUser,
  purgeTrashItemForUser: h.purgeTrashItemForUser,
  restoreTrashItemForUser: h.restoreTrashItemForUser,
}))

vi.mock('./audit', () => ({
  auditActorFromBearer: h.auditActorFromBearer,
  auditRequestMetaFromRequest: h.auditRequestMetaFromRequest,
  extractResourceId: h.extractResourceId,
  extractWorkspaceId: h.extractWorkspaceId,
  recordAuditEvent: h.recordAuditEvent,
}))

vi.mock('@kylrix/protocol', () => ({
  AGENT_GUIDE_SERVER_INSTRUCTIONS: 'Server instructions.',
}))

import {
  executeAgentToolAsUser,
  getAgentToolDescriptor,
  handleMcp,
  isAgentToolAllowed,
  listAgentToolDescriptors,
} from './mcp'

const fullAuth = (overrides: Partial<BearerAuth> = {}): BearerAuth =>
  ({
    userId: 'user-1',
    scopes: [
      'profile:read',
      'notes:read',
      'notes:write',
      'goals:read',
      'goals:write',
      'events:read',
      'events:write',
      'forms:read',
      'forms:write',
      'flows:read',
      'flows:write',
      'chats:read',
      'chats:write',
      'tags:read',
      'tags:write',
      'vault:read',
      'vault:write',
      'agents:read',
      'agents:write',
      'tools:execute',
      'security:read',
      'security:write',
    ] as PatScope[],
    tokenId: 'token-1',
    category: 'personal',
    agentId: null,
    workspaceId: 'auth-ws',
    kind: 'pat',
    grant: null,
    ...overrides,
  }) as BearerAuth

const FULL_ARGS: Record<string, unknown> = {
  id: 'obj-1',
  flowId: 'flow-1',
  workspaceId: 'ws-1',
  limit: 5,
  status: 'todo',
  mek: 'mek-value',
  format: 'json',
  pure: true,
  kind: 'idea',
  entityKind: 'idea',
  entityId: 'idea-1',
  surfaces: ['web', 'invalid', 'mcp', 'api'],
  config: { key: 'value' },
  enabled: false,
  toolId: 'agent.run',
  params: { prompt: 'hello' },
  runAt: '2026-01-01T00:00:00.000Z',
  intervalSeconds: 60,
  maxAttempts: 3,
  sessionId: 'session-1',
  repo: 'repo-1',
  sinceSeq: 2,
  scope: 'all',
  harness: 'claude',
  formatName: 'json',
  shareKey: 'share-key',
  operation: 'stats',
  input: { question: 'Why?' },
  planId: 'PRO_MONTH',
  method: 'CARD',
  months: 3,
  seats: 5,
  couponId: 'COUPON',
  mode: 'replace',
  conversationId: 'chat-1',
  channelId: 'channel-1',
  formId: 'form-1',
  threadId: 'thread-1',
  inviteId: 'invite-1',
  userId: 'target-user',
  resourceType: 'note',
  resourceId: 'resource-1',
  targetUserId: 'target-user',
  parentKind: 'idea',
  parentId: 'parent-1',
  channel: 'general',
  title: 'Thread title',
  content: 'Hello',
  q: 'query',
  name: 'Name',
  details: 'Details',
  email: 'user@example.com',
  username: 'user',
  password: 'password',
  masterPass: 'master-password-1234',
  clientInfo: { name: 'client', version: '1.0' },
  existingVersion: 'v1',
}

function jsonRequest(
  body: unknown,
  method = 'POST',
  headers: Record<string, string> = {},
): Request {
  return new Request('https://kylrix.test/mcp', {
    method,
    headers: { 'content-type': 'application/json', ...headers },
    body: method === 'GET' || method === 'OPTIONS' ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
  })
}

async function rpc(
  method: string,
  params?: Record<string, unknown>,
  auth: BearerAuth | null = fullAuth(),
  id: string | number | null | undefined = 1,
): Promise<{ status: number; body: any; response: Response }> {
  const payload: Record<string, unknown> = { jsonrpc: '2.0', method }
  if (id !== undefined) payload.id = id
  if (params !== undefined) payload.params = params
  const response = await handleMcp(jsonRequest(payload), auth)
  const text = await response.text()
  return { status: response.status, body: text ? JSON.parse(text) : null, response }
}

async function callTool(
  name: string,
  args: Record<string, unknown> = {},
  auth: BearerAuth | null = fullAuth(),
  extraParams: Record<string, unknown> = {},
): Promise<{ status: number; body: any; response: Response }> {
  return rpc('tools/call', { name, arguments: args, ...extraParams }, auth)
}

beforeEach(() => {
  vi.resetAllMocks()
  h.apiFn.mockImplementation(async (..._args: unknown[]) => ({ ok: true }))
  h.apiCheckpoint.mockImplementation(async () => ({ checkpoint: { id: 'cp-1' } }))
  h.scopeOk.mockImplementation(() => true)
  h.flowBindingsList.mockImplementation(async () => [...h.bindingRows])
  h.flowBindingsUpsert.mockImplementation(async (input: Record<string, unknown>) => ({
    flowId: input.flowId,
    scopeType: input.scopeType,
    scopeKey: input.scopeKey,
    enabled: input.enabled ?? true,
    surfaces: input.surfaces ?? null,
  }))
  h.flowInstallsList.mockImplementation(async () => [...h.installRows])
  h.flowInstallsInstall.mockImplementation(async () => ({ created: true, installCount: 2 }))
  h.flowInstallsRevoke.mockImplementation(async () => undefined)
  h.runServerFlow.mockImplementation(async () => ({ ran: true }))
  h.listScheduledJobs.mockImplementation(async () => [
    { id: 'job-agent', toolId: 'agent.run', params: { a: 1 }, result: { ok: true } },
    { id: 'job-flow', toolId: 'flow.run', params: { b: 2 }, result: { ok: true } },
    { id: 'job-other', toolId: 'sync', params: { c: 3 }, result: null },
  ])
  h.getOwnedToken.mockImplementation(async () => ({
    name: 'Token',
    prefix: 'kx_abc',
    status: 'active',
    expiresAt: null,
    lastUsedAt: null,
  }))
  h.resolveBillingEmail.mockImplementation(async () => 'user@example.com')
  h.recordAuditEvent.mockImplementation(async (..._args: any[]) => undefined)
  h.auditActorFromBearer.mockImplementation((auth: BearerAuth | null) => ({
    userId: auth?.userId ?? null,
    workspaceId: 'actor-ws',
  }))
  h.auditRequestMetaFromRequest.mockImplementation(() => ({
    path: '/mcp',
    ip: '1.2.3.4',
    userAgent: 'vitest',
  }))
  h.extractResourceId.mockImplementation((args: Record<string, unknown>) =>
    typeof args.id === 'string' ? args.id : null,
  )
  h.extractWorkspaceId.mockImplementation((args: Record<string, unknown>) =>
    typeof args.workspaceId === 'string' ? args.workspaceId : null,
  )
  h.isTrashKind.mockImplementation((kind: unknown) => kind === 'idea')
  h.isAdminOperation.mockImplementation((operation: unknown) => operation === 'stats')
  h.objectScopeKey.mockImplementation((kind: string, id: string) => `object:${kind}:${id}`)
  h.workspaceScopeKey.mockImplementation((id: string) => `workspace:${id}`)
  h.trustedClientIp.mockImplementation(() => '127.0.0.1')
  h.mcpResourceMetadataUrl.mockImplementation(
    () => 'https://kylrix.test/.well-known/oauth-protected-resource',
  )
  h.claimCouponForUser.mockImplementation(async () => ({ ok: true }))
  h.startCheckoutForUser.mockImplementation(async () => ({ url: 'https://checkout.test' }))
  h.exportAccountDataForUser.mockImplementation(async () => ({ exported: true }))
  h.actorFn.mockImplementation(async (..._args: unknown[]) => ({ actor: true }))
  h.scopeCatalog.mockImplementation(() => ['profile:read'])
  h.updateTokenScopesForUser.mockImplementation(async () => ({ ok: true }))
  h.runAdminOperation.mockImplementation(async () => ({ ran: true }))
  h.adminAudit.mockImplementation(async () => ({ logs: [] }))
  h.securityManagerFn.mockImplementation(async () => ({ manager: true }))
  h.accessFn.mockImplementation(async () => ({ token: true }))
  h.assertBoundMcpTool.mockImplementation(async () => undefined)
  h.restoreTrashItemForUser.mockImplementation(async () => ({ restored: true }))
  h.purgeTrashItemForUser.mockImplementation(async () => ({ purged: true }))
  h.listTrashForUser.mockImplementation(async () => [])
  h.and.mockImplementation((...args: unknown[]) => args)
  h.desc.mockImplementation((value: unknown) => value)
  h.eq.mockImplementation((...args: unknown[]) => args)
  h.inArray.mockImplementation((...args: unknown[]) => args)
  h.createScheduledJob.mockImplementation(async () => ({ id: 'job-created' }))
  h.cancelScheduledJob.mockImplementation(async () => true)
  h.rescheduleJob.mockImplementation(async () => true)
  h.dbSelect.mockImplementation(() => ({
    from: vi.fn(() => {
      const query: Record<string, unknown> = {
        where: vi.fn(() => query),
        orderBy: vi.fn(() => query),
        limit: vi.fn(async () => [...h.flowRows]),
        then: (resolve: (rows: unknown[]) => unknown) => resolve([...h.workflowRows]),
      }
      return query
    }),
  }))
})

describe('MCP agent tool helpers', () => {
  it('decides which tools agents may call', () => {
    expect(isAgentToolAllowed({ name: 'export_user_data', resource: 'profile', field: 'read' })).toBe(false)
    expect(
      isAgentToolAllowed({ name: 'custom', resource: 'profile', field: 'read', scope: 'profile:read' }),
    ).toBe(true)
    expect(
      isAgentToolAllowed({ name: 'custom', resource: 'profile', field: 'read', scope: 'tools:execute' }),
    ).toBe(false)
    h.scopeOk.mockImplementation(() => false)
    expect(isAgentToolAllowed({ name: 'custom', resource: 'profile', field: 'read' })).toBe(false)
    h.scopeOk.mockImplementation(() => true)
    expect(isAgentToolAllowed({ name: 'custom', resource: 'profile', field: 'read' })).toBe(true)
  })

  it('lists and looks up agent tool descriptors', () => {
    const descriptors = listAgentToolDescriptors()
    expect(descriptors.length).toBeGreaterThan(0)
    expect(descriptors.some((tool) => tool.name === 'export_user_data')).toBe(false)
    expect(descriptors.find((tool) => tool.name === 'list_ideas')).toBeTruthy()
    expect(getAgentToolDescriptor('list_ideas')).toMatchObject({ name: 'list_ideas', resource: 'notes' })
    expect(getAgentToolDescriptor('missing_tool')).toBeNull()
    expect(getAgentToolDescriptor('export_user_data')).toBeNull()
    expect(getAgentToolDescriptor('list_scheduled_jobs')).toBeNull()
  })

  it('executes an allowed tool as an in-app agent and rejects unknown or blocked tools', async () => {
    await expect(executeAgentToolAsUser('user-1', 'list_ideas', { limit: 2 })).resolves.toEqual({
      ok: true,
    })
    await expect(executeAgentToolAsUser('user-1', 'missing_tool', {})).rejects.toThrow(
      'Unknown tool: missing_tool',
    )
    await expect(executeAgentToolAsUser('user-1', 'export_user_data', {})).rejects.toThrow(
      'This tool is not available to agents: export_user_data',
    )
  })
})

describe('MCP transport and protocol', () => {
  it('answers preflight and GET requests', async () => {
    const optionsResponse = await handleMcp(jsonRequest(undefined, 'OPTIONS'), null)
    expect(optionsResponse.status).toBe(204)
    expect(optionsResponse.headers.get('access-control-allow-methods')).toContain('POST')

    const getResponse = await handleMcp(jsonRequest(undefined, 'GET'), null)
    expect(getResponse.status).toBe(405)
    expect(await getResponse.json()).toMatchObject({
      error: { code: -32600, message: 'Use POST for JSON-RPC requests' },
      id: null,
    })
  })

  it('rejects invalid JSON', async () => {
    const response = await handleMcp(jsonRequest('{bad json'), null)
    expect(response.status).toBe(400)
    expect(await response.json()).toMatchObject({
      error: { code: -32700, message: 'Invalid JSON' },
      id: null,
    })
  })

  it('accepts notifications, pings, lists tools, and rejects unknown methods', async () => {
    const notification = await rpc('notifications/initialized', undefined, null, undefined)
    expect(notification.status).toBe(202)

    const ping = await rpc('ping', undefined, null, 'ping-1')
    expect(ping.body).toEqual({ jsonrpc: '2.0', id: 'ping-1', result: {} })

    const pingNoId = await rpc('ping', undefined, null, null)
    expect(pingNoId.body.id).toBeNull()

    const list = await rpc('tools/list', undefined, null, 2)
    const names = list.body.result.tools.map((tool: { name: string }) => tool.name)
    expect(names).toContain('bootstrap_actor')
    expect(names).toContain('recover_actor')
    expect(names).toContain('get_agent_guide')
    expect(names).toContain('list_ideas')
    expect(names.length).toBeGreaterThan(120)

    const missingMethod = await handleMcp(jsonRequest({ jsonrpc: '2.0', id: 3 }), null)
    expect(await missingMethod.json()).toEqual({
      jsonrpc: '2.0',
      id: 3,
      error: { code: -32601, message: 'Unknown method: ' },
    })

    const unknownMethod = await rpc('does/not/exist', undefined, null, 4)
    expect(unknownMethod.body).toEqual({
      jsonrpc: '2.0',
      id: 4,
      error: { code: -32601, message: 'Unknown method: does/not/exist' },
    })
  })

  it('handles initialize negotiation, client info, and audit metadata variants', async () => {
    const older = await rpc(
      'initialize',
      {
        protocolVersion: '2024-11-05',
        clientInfo: { name: `  ${'n'.repeat(150)}  `, version: `  ${'v'.repeat(80)}  ` },
      },
      fullAuth({ kind: 'oauth', category: 'oauth' } as any),
      'init-1',
    )
    expect(older.body.result.protocolVersion).toBe('2024-11-05')
    expect(h.recordAuditEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'mcp.initialize',
        metadata: expect.objectContaining({
          authKind: 'oauth',
          tokenCategory: 'oauth',
          credentialId: 'token-1',
        }),
      }),
    )
    const metadata = h.recordAuditEvent.mock.calls[0][0].metadata as Record<string, unknown>
    expect(String(metadata.clientName)).toHaveLength(120)
    expect(String(metadata.clientVersion)).toHaveLength(60)

    const unsupported = await rpc(
      'initialize',
      { protocolVersion: '2099-01-01', clientInfo: { name: ' ', version: '' } },
      null,
      null,
    )
    expect(unsupported.body.result.protocolVersion).toBe('2025-06-18')
    expect(unsupported.body.id).toBeNull()
    const noAuthCall = h.recordAuditEvent.mock.calls.at(-1)![0]
    expect(noAuthCall.metadata).not.toHaveProperty('authKind')
    expect(noAuthCall.metadata).not.toHaveProperty('clientName')

    await rpc('initialize', { clientInfo: ['not', 'object'] }, null, 5)
    await rpc('initialize', { clientInfo: 'not-object', protocolVersion: 123 }, null, 6)
    await rpc('initialize', { clientInfo: { name: 123, version: 45 } }, null, 7)
    await rpc('initialize', undefined, null, 8)
    expect(h.recordAuditEvent).toHaveBeenCalledTimes(6)
  })

  it('ignores audit failures during initialize', async () => {
    h.recordAuditEvent.mockImplementation(async (..._args: any[]) => {
      throw new Error('audit down')
    })
    const response = await rpc('initialize', undefined, null, 8)
    expect(response.status).toBe(200)
    expect(response.body.result.serverInfo).toEqual({ name: 'kylrix', version: '1.0.0' })
  })
})

describe('MCP tools/call dispatch', () => {
  it('reports unknown tools and audits with fallbacks', async () => {
    const unknown = await callTool('missing_tool', {}, null)
    expect(unknown.body).toEqual({
      jsonrpc: '2.0',
      id: 1,
      error: { code: -32602, message: 'Unknown tool: missing_tool' },
    })

    const noNameResponse = await handleMcp(
      jsonRequest({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: {} }),
      null,
    )
    const noName = await noNameResponse.json()
    expect(noName.error).toEqual({ code: -32602, message: 'Unknown tool: ' })
    expect(h.recordAuditEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'mcp.unknown',
        resourceType: 'mcp',
        metadata: expect.objectContaining({ tool: null }),
      }),
    )

    const missingParamsResponse = await handleMcp(
      jsonRequest({ jsonrpc: '2.0', id: 3, method: 'tools/call' }),
      null,
    )
    expect((await missingParamsResponse.json()).error.code).toBe(-32602)
  })

  it('requires authentication for protected tools and advertises resource metadata', async () => {
    const result = await callTool('list_ideas', {}, null)
    expect(result.status).toBe(401)
    expect(result.body.error.code).toBe(-32001)
    expect(result.response.headers.get('www-authenticate')).toContain(
      'https://kylrix.test/.well-known/oauth-protected-resource',
    )
    expect(h.recordAuditEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'mcp.list_ideas',
        status: 'denied',
      }),
    )
  })

  it('enforces token scopes while always allowing the agent guide', async () => {
    h.scopeOk.mockImplementation(() => false)
    const denied = await callTool('list_ideas', {}, fullAuth())
    expect(denied.body.result).toEqual({
      isError: true,
      content: [{ type: 'text', text: 'This token lacks the notes:read permission' }],
    })
    expect(h.recordAuditEvent).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'mcp.list_ideas', status: 'denied' }),
    )

    const guide = await callTool('get_agent_guide', {}, fullAuth())
    expect(guide.body.result.isError).toBeUndefined()

    const explicitDenied = await callTool(
      'schedule_job',
      { toolId: 'sync', runAt: '2026-01-01T00:00:00.000Z' },
      fullAuth({ scopes: ['notes:read'] as PatScope[] }),
    )
    expect(explicitDenied.body.result.content[0].text).toBe(
      'This token lacks the tools:execute permission',
    )

    const explicitAllowed = await callTool(
      'schedule_job',
      { toolId: 'sync', runAt: '2026-01-01T00:00:00.000Z' },
      fullAuth(),
    )
    expect(explicitAllowed.body.result.isError).toBeUndefined()
  })

  it('strips embedded token aliases from tool arguments', async () => {
    await callTool(
      'list_ideas',
      {
        bearerToken: 'secret-1',
        authToken: 'secret-2',
        mcpToken: 'secret-3',
        accessToken: 'secret-4',
        limit: 1,
      },
      fullAuth(),
    )
    expect(h.apiFn).toHaveBeenCalledWith('user-1', { workspaceId: undefined, limit: 1 })
    const forwarded = h.apiFn.mock.calls.at(-1)![1] as Record<string, unknown>
    expect(forwarded).toEqual({ workspaceId: undefined, limit: 1 })
  })

  it('surfaces bound-tool, Error, and non-Error failures without failing audit', async () => {
    h.assertBoundMcpTool.mockImplementation(async () => {
      throw new Error('bound tool rejected')
    })
    const bound = await callTool('list_ideas', {}, fullAuth())
    expect(bound.body.result).toEqual({
      isError: true,
      content: [{ type: 'text', text: 'bound tool rejected' }],
    })

    h.assertBoundMcpTool.mockImplementation(async () => undefined)
    h.apiFn.mockImplementation(async () => {
      throw new Error('handler failed')
    })
    const failed = await callTool('list_ideas', {}, fullAuth())
    expect(failed.body.result.content[0].text).toBe('handler failed')

    h.apiFn.mockImplementation(async () => {
      throw 'raw failure'
    })
    const raw = await callTool('list_ideas', {}, fullAuth())
    expect(raw.body.result.content[0].text).toBe('Tool call failed')

    h.recordAuditEvent.mockImplementation(async (..._args: any[]) => {
      throw new Error('audit failed')
    })
    const auditFailed = await callTool('list_ideas', {}, fullAuth())
    expect(auditFailed.body.result.isError).toBe(true)
  })

  it('calls public bootstrap and recover tools without authentication and includes request context', async () => {
    const bootstrap = await callTool('bootstrap_actor', { name: 'Actor' }, null)
    expect(bootstrap.body.result.isError).toBeUndefined()
    expect(h.actorFn).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'Actor' }),
      expect.objectContaining({ source: 'mcp', clientKey: '127.0.0.1' }),
    )
    const recover = await callTool(
      'recover_actor',
      { accountId: 'acct', masterPass: 'password-password' },
      null,
      { clientInfo: { name: 'Recover Client', version: '2.0' } },
    )
    expect(recover.body.result.isError).toBeUndefined()
    expect(h.trustedClientIp).toHaveBeenCalledTimes(2)
    expect(h.recordAuditEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'mcp.recover_actor',
        metadata: expect.objectContaining({
          clientName: 'Recover Client',
          clientVersion: '2.0',
        }),
      }),
    )
  })

  it('handles tools/call params with non-string names and non-object arguments', async () => {
    const response = await handleMcp(
      jsonRequest({
        jsonrpc: '2.0',
        id: 9,
        method: 'tools/call',
        params: {
          name: 123,
          arguments: null,
          clientInfo: { name: 'Caller', version: '3.0' },
        },
      }),
      fullAuth({ tokenId: 'token-9' }),
    )
    const body = await response.json()
    expect(body.error.code).toBe(-32602)
    expect(h.recordAuditEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        metadata: expect.objectContaining({
          credentialId: 'token-9',
          clientName: 'Caller',
          clientVersion: '3.0',
        }),
      }),
    )
  })
})

describe('MCP tool handlers', () => {
  it('runs every protected tool with empty arguments', async () => {
    const list = await rpc('tools/list', undefined, null, 1)
    const names = list.body.result.tools
      .map((tool: { name: string }) => tool.name)
      .filter((name: string) => name !== 'bootstrap_actor' && name !== 'recover_actor')
    for (const name of names) {
      const result = await callTool(name, {}, fullAuth())
      expect(result.body.jsonrpc).toBe('2.0')
    }
  })

  it('runs every protected tool with populated arguments', async () => {
    const list = await rpc('tools/list', undefined, null, 1)
    const names = list.body.result.tools
      .map((tool: { name: string }) => tool.name)
      .filter((name: string) => name !== 'bootstrap_actor' && name !== 'recover_actor')
    for (const name of names) {
      const result = await callTool(name, { ...FULL_ARGS }, fullAuth())
      expect(result.body.jsonrpc).toBe('2.0')
    }
  })

  it('audits calls with a null actor workspace fallback', async () => {
    h.auditActorFromBearer.mockImplementation(() => ({
      userId: 'user-1',
      workspaceId: null,
    }) as any)
    const result = await callTool('list_ideas', {}, fullAuth())
    expect(result.body.result.isError).toBeUndefined()
    expect(h.recordAuditEvent).toHaveBeenCalledWith(
      expect.objectContaining({ workspaceId: null }),
    )
  })

  it('covers export scope requirements and success', async () => {
    const missing = await callTool(
      'export_user_data',
      {},
      fullAuth({ scopes: ['profile:read'] as PatScope[] }),
    )
    expect(missing.body.result.content[0].text).toContain('Exporting account data requires:')
    const allowed = await callTool('export_user_data', {}, fullAuth())
    expect(allowed.body.result.isError).toBeUndefined()
    expect(h.exportAccountDataForUser).toHaveBeenCalledWith('user-1')
  })

  it('covers flow plugin listing branches', async () => {
    const empty = await callTool('list_flow_plugins', {}, fullAuth())
    expect(empty.body.result.isError).toBeUndefined()

    h.flowInstallsList.mockImplementation(async () => [])
    h.flowBindingsList.mockImplementation(async () => [])
    const none = await callTool('list_flow_plugins', { limit: 1 }, fullAuth())
    expect(none.body.result.isError).toBeUndefined()

    h.flowInstallsList.mockImplementation(async () => [...h.installRows])
    h.flowBindingsList.mockImplementation(async () => [])
    const unbound = await callTool('list_flow_plugins', { limit: 1 }, fullAuth())
    expect(unbound.body.result.isError).toBeUndefined()
  })

  it('covers install/uninstall flow id fallback and matching', async () => {
    const missing = await callTool('install_flow', {}, fullAuth())
    expect(missing.body.result.content[0].text).toBe('id required')
    const byId = await callTool('install_flow', { id: 'flow-1' }, fullAuth())
    expect(byId.body.result.isError).toBeUndefined()
    const byFlowId = await callTool('install_flow', { flowId: 'flow-1' }, fullAuth())
    expect(byFlowId.body.result.isError).toBeUndefined()
    const blank = await callTool('install_flow', { flowId: '   ' }, fullAuth())
    expect(blank.body.result.content[0].text).toBe('id required')

    const uninstallMissing = await callTool('uninstall_flow', {}, fullAuth())
    expect(uninstallMissing.body.result.content[0].text).toBe('id required')
    const uninstallBlank = await callTool('uninstall_flow', { id: '   ' }, fullAuth())
    expect(uninstallBlank.body.result.content[0].text).toBe('id required')
    const uninstall = await callTool('uninstall_flow', { id: 'flow-1' }, fullAuth())
    expect(uninstall.body.result.isError).toBeUndefined()
    const noMatch = await callTool('uninstall_flow', { flowId: 'missing' }, fullAuth())
    expect(noMatch.body.result.isError).toBeUndefined()
  })

  it('covers flow binding scope, surfaces, and config branches', async () => {
    const missing = await callTool('set_flow_binding', {}, fullAuth())
    expect(missing.body.result.content[0].text).toBe('flowId required')
    const blank = await callTool('set_flow_binding', { flowId: '   ' }, fullAuth())
    expect(blank.body.result.content[0].text).toBe('flowId required')

    const userScope = await callTool('set_flow_binding', { flowId: 'flow-1' }, fullAuth())
    expect(userScope.body.result.isError).toBeUndefined()
    expect(h.objectScopeKey).not.toHaveBeenCalled()

    const objectScope = await callTool(
      'set_flow_binding',
      { flowId: 'flow-1', entityKind: 'idea', entityId: 'idea-1' },
      fullAuth(),
    )
    expect(objectScope.body.result.isError).toBeUndefined()
    expect(h.objectScopeKey).toHaveBeenCalledWith('idea', 'idea-1')

    const workspaceScope = await callTool(
      'set_flow_binding',
      { flowId: 'flow-1', entityKind: 'idea', workspaceId: 'ws-1' },
      fullAuth(),
    )
    expect(workspaceScope.body.result.isError).toBeUndefined()
    expect(h.workspaceScopeKey).toHaveBeenCalledWith('ws-1')

    const entityWithoutId = await callTool(
      'set_flow_binding',
      { flowId: 'flow-1', entityKind: 'idea' },
      fullAuth(),
    )
    expect(entityWithoutId.body.result.isError).toBeUndefined()

    const invalidSurfaces = await callTool(
      'set_flow_binding',
      { flowId: 'flow-1', surfaces: ['invalid'] },
      fullAuth(),
    )
    expect(invalidSurfaces.body.result.content[0].text).toBe(
      'At least one surface (web, mcp, api) required',
    )

    const filteredSurfaces = await callTool(
      'set_flow_binding',
      { flowId: 'flow-1', surfaces: ['web', 'invalid', 'api'], enabled: true, config: { a: 1 } },
      fullAuth(),
    )
    expect(filteredSurfaces.body.result.isError).toBeUndefined()
    expect(h.flowBindingsUpsert).toHaveBeenCalledWith(
      expect.objectContaining({
        surfaces: ['web', 'api'],
        enabled: true,
        config: { a: 1 },
      }),
    )

    const nonArraySurfaces = await callTool(
      'set_flow_binding',
      { flowId: 'flow-1', surfaces: 'web' },
      fullAuth(),
    )
    expect(nonArraySurfaces.body.result.isError).toBeUndefined()

    const nonObjectConfig = await callTool(
      'set_flow_binding',
      { flowId: 'flow-1', config: 'not-object' },
      fullAuth(),
    )
    expect(nonObjectConfig.body.result.isError).toBeUndefined()
  })

  it('covers run_flow and flow run listing branches', async () => {
    const missing = await callTool('run_flow', {}, fullAuth())
    expect(missing.body.result.content[0].text).toBe('flowId required')

    h.runServerFlow.mockImplementation(async () => ({ ran: false, reason: 'disabled' }))
    const refused = await callTool('run_flow', { flowId: 'flow-1' }, fullAuth())
    expect(refused.body.result.content[0].text).toBe('disabled')

    h.runServerFlow.mockImplementation(async () => ({ ran: false }))
    const silent = await callTool('run_flow', { flowId: 'flow-1' }, fullAuth())
    expect(silent.body.result.content[0].text).toBe('Flow did not run')

    h.runServerFlow.mockImplementation(async () => ({ ran: true }))
    const ran = await callTool(
      'run_flow',
      { flowId: 'flow-1', kind: 'idea', id: 'idea-1', workspaceId: 'ws-1' },
      fullAuth(),
    )
    expect(ran.body.result.isError).toBeUndefined()

    const runsAll = await callTool('list_flow_runs', {}, fullAuth())
    expect(runsAll.body.result.isError).toBeUndefined()
    const runsOne = await callTool('list_flow_runs', { flowId: 'flow-1', limit: 5 }, fullAuth())
    expect(runsOne.body.result.isError).toBeUndefined()
    expect(h.and).toHaveBeenCalled()
  })

  it('covers scheduled job permissions, redaction, and parameter parsing', async () => {
    const agentDenied = await callTool(
      'schedule_job',
      { toolId: 'agent.run', runAt: '2026-01-01T00:00:00.000Z' },
      fullAuth({ scopes: ['tools:execute'] as PatScope[] }),
    )
    expect(agentDenied.body.result.content[0].text).toBe(
      'Scheduling agent tasks requires the agents:write permission',
    )
    const flowDenied = await callTool(
      'schedule_job',
      { toolId: 'flow.run', runAt: '2026-01-01T00:00:00.000Z' },
      fullAuth({ scopes: ['tools:execute'] as PatScope[] }),
    )
    expect(flowDenied.body.result.content[0].text).toBe(
      'Scheduling flow runs requires the flows:write permission',
    )
    const nonObjectParams = await callTool(
      'schedule_job',
      { toolId: '', params: 'not-object', runAt: '', intervalSeconds: 30, maxAttempts: 2 },
      fullAuth(),
    )
    expect(nonObjectParams.body.result.isError).toBeUndefined()
    expect(h.createScheduledJob).toHaveBeenCalledWith(
      expect.objectContaining({ toolId: '', params: {}, intervalSeconds: 30, maxAttempts: 2 }),
    )

    const restricted = await callTool(
      'list_scheduled_jobs',
      { limit: 2 },
      fullAuth({ scopes: ['tools:execute'] as PatScope[] }),
    )
    const restrictedJobs = JSON.parse(restricted.body.result.content[0].text)
    expect(restrictedJobs).toEqual([
      expect.objectContaining({ id: 'job-agent', params: {}, result: null }),
      expect.objectContaining({ id: 'job-flow', params: {}, result: null }),
      expect.objectContaining({ id: 'job-other', params: { c: 3 } }),
    ])

    const allowed = await callTool('list_scheduled_jobs', {}, fullAuth())
    const allowedJobs = JSON.parse(allowed.body.result.content[0].text)
    expect(allowedJobs[0].params).toEqual({ a: 1 })

    const cancelled = await callTool('cancel_scheduled_job', {}, fullAuth())
    expect(cancelled.body.result.isError).toBeUndefined()
    const rescheduled = await callTool('reschedule_scheduled_job', {}, fullAuth())
    expect(rescheduled.body.result.isError).toBeUndefined()
  })

  it('covers trash kind validation and calls', async () => {
    const badRestore = await callTool('restore_trash', {}, fullAuth())
    expect(badRestore.body.result.content[0].text).toBe('Unknown trash item kind')
    const badPurge = await callTool('purge_trash', { kind: 'unknown' }, fullAuth())
    expect(badPurge.body.result.content[0].text).toBe('Unknown trash item kind')
    await callTool('restore_trash', { kind: 'idea', id: 'idea-1' }, fullAuth())
    await callTool('purge_trash', { kind: 'idea', id: 'idea-1' }, fullAuth())
    expect(h.restoreTrashItemForUser).toHaveBeenCalledWith('user-1', 'idea', 'idea-1')
    expect(h.purgeTrashItemForUser).toHaveBeenCalledWith('user-1', 'idea', 'idea-1')
  })

  it('covers admin operation input validation', async () => {
    const nonString = await callTool('admin_operation', {}, fullAuth())
    expect(nonString.body.result.content[0].text).toBe('Unsupported admin operation')

    const unsupported = await callTool('admin_operation', { operation: 'not-allowed' }, fullAuth())
    expect(unsupported.body.result.content[0].text).toBe('Unsupported admin operation')

    const noInput = await callTool('admin_operation', { operation: 'stats' }, fullAuth())
    expect(noInput.body.result.isError).toBeUndefined()
    expect(h.runAdminOperation).toHaveBeenCalledWith(
      expect.anything(),
      'stats',
      { operation: 'stats' },
      expect.objectContaining({ path: 'mcp:stats' }),
    )

    const arrayInput = await callTool(
      'admin_operation',
      { operation: 'stats', input: ['array'] },
      fullAuth(),
    )
    expect(arrayInput.body.result.isError).toBeUndefined()

    const stringInput = await callTool(
      'admin_operation',
      { operation: 'stats', input: 'string' },
      fullAuth(),
    )
    expect(stringInput.body.result.isError).toBeUndefined()

    const objectInput = await callTool(
      'admin_operation',
      { operation: 'stats', input: { question: 'Why?' } },
      fullAuth(),
    )
    expect(objectInput.body.result.isError).toBeUndefined()
    expect(h.runAdminOperation).toHaveBeenLastCalledWith(
      expect.anything(),
      'stats',
      { question: 'Why?' },
      expect.anything(),
    )
  })

  it('covers billing checkout email and option parsing', async () => {
    h.resolveBillingEmail.mockImplementation(async () => null)
    const noEmail = await callTool('create_billing_checkout', { planId: 'PRO_MONTH' }, fullAuth())
    expect(noEmail.body.result.content[0].text).toBe('Account email missing')

    h.resolveBillingEmail.mockImplementation(async () => 'user@example.com')
    const empty = await callTool('create_billing_checkout', {}, fullAuth())
    expect(empty.body.result.isError).toBeUndefined()
    expect(h.startCheckoutForUser).toHaveBeenLastCalledWith(
      { id: 'user-1', email: 'user@example.com' },
      expect.objectContaining({
        planId: '',
        method: '',
        months: null,
        seats: null,
        couponId: null,
      }),
    )

    const populated = await callTool(
      'create_billing_checkout',
      {
        planId: 'TEAMS_YEAR',
        method: 'CRYPTO',
        months: 12,
        seats: 8,
        couponId: 'SAVE',
      },
      fullAuth(),
    )
    expect(populated.body.result.isError).toBeUndefined()
    expect(h.startCheckoutForUser).toHaveBeenLastCalledWith(
      { id: 'user-1', email: 'user@example.com' },
      expect.objectContaining({
        planId: 'TEAMS_YEAR',
        method: 'CRYPTO',
        months: 12,
        seats: 8,
        couponId: 'SAVE',
      }),
    )
  })

  it('covers token info fallbacks and scope refresh modes', async () => {
    h.getOwnedToken.mockImplementation(async () => null as never)
    const missingToken = await callTool('get_token_info', {}, fullAuth())
    const missing = JSON.parse(missingToken.body.result.content[0].text)
    expect(missing).toMatchObject({
      tokenId: 'token-1',
      name: null,
      prefix: null,
      status: null,
      expiresAt: null,
      lastUsedAt: null,
    })

    const grant = await callTool('refresh_token_scopes', { scopes: ['notes:read'] }, fullAuth())
    expect(grant.body.result.isError).toBeUndefined()
    expect(h.updateTokenScopesForUser).toHaveBeenLastCalledWith(
      'user-1',
      'token-1',
      ['notes:read'],
      'grant',
    )
    await callTool(
      'refresh_token_scopes',
      { scopes: ['notes:read'], mode: 'replace' },
      fullAuth(),
    )
    expect(h.updateTokenScopesForUser).toHaveBeenLastCalledWith(
      'user-1',
      'token-1',
      ['notes:read'],
      'replace',
    )
  })

  it('covers authenticator, vault, agent, and thread option branches', async () => {
    await callTool('get_authenticator', { id: 'totp-1', mek: 'mek' }, fullAuth())
    await callTool('get_authenticator', { id: 'totp-1' }, fullAuth())
    await callTool(
      'create_authenticator',
      { id: 'totp-1', workspaceId: 'ws-1' },
      fullAuth(),
    )
    await callTool('create_authenticator', { id: 'totp-1' }, fullAuth())
    await callTool('update_authenticator', { id: 'totp-1', name: 'Updated' }, fullAuth())

    await callTool(
      'list_vault_items',
      { limit: 10, workspaceId: 'ws-1', mek: 'mek', format: 'json', pure: true },
      fullAuth(),
    )
    await callTool('list_vault_items', {}, fullAuth())
    await callTool(
      'get_vault_item',
      { id: 'vault-1', mek: 'mek', format: 'json', pure: true },
      fullAuth(),
    )
    await callTool('get_vault_item', { id: 'vault-1' }, fullAuth())
    await callTool(
      'resolve_public_vault_secret',
      { idOrShareUrl: 'vault-1', shareKey: 'key', format: 'json', pure: true },
      fullAuth(),
    )
    await callTool('resolve_public_vault_secret', { idOrShareUrl: 'vault-1' }, fullAuth())
    await callTool('create_vault_item', { id: 'vault-1', workspaceId: 'ws-1' }, fullAuth())
    await callTool('create_vault_item', { id: 'vault-1' }, fullAuth())

    await callTool(
      'list_agent_sessions',
      { scope: 'all', workspaceId: 'ws-1', harness: 'claude', limit: 4 },
      fullAuth(),
    )
    await callTool('list_agent_sessions', {}, fullAuth())
    await callTool(
      'resume_agent_session',
      { sessionId: 'session-1', repo: 'repo', workspaceId: 'ws-1', sinceSeq: 3 },
      fullAuth(),
    )
    await callTool('resume_agent_session', {}, fullAuth())
    await callTool(
      'list_agent_session_checkpoints',
      { sessionId: 'session-1', sinceSeq: 2, limit: 5 },
      fullAuth(),
    )
    await callTool('list_agent_session_checkpoints', { sessionId: 'session-1' }, fullAuth())

    await callTool(
      'list_collaborator_tokens',
      { resourceType: 'note', resourceId: 'note-1' },
      fullAuth(),
    )
    await callTool('list_collaborator_tokens', {}, fullAuth())

    await callTool(
      'list_threads',
      { parentKind: 'idea', parentId: 'idea-1', limit: 3 },
      fullAuth(),
    )
    await callTool('list_threads', {}, fullAuth())
    await callTool('list_thread_messages', { threadId: 'thread-1', limit: 2 }, fullAuth())
    await callTool('list_thread_messages', { threadId: 'thread-1' }, fullAuth())
  })
})
