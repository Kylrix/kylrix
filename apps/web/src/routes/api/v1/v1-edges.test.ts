import { beforeEach, describe, expect, it, vi } from 'vitest'


const mocks = vi.hoisted(() => {
const apiNames = [
  'apiAuthStatus', 'apiCreateAgentSession', 'apiCreateHarnessSession', 'apiAppendHarnessMirror',
  'apiListAgentCheckpoints', 'apiCreateAgentCheckpoint', 'apiGetAgentBrief', 'apiResumeAgentSession',
  'apiCreateChat', 'apiCreateChatChannel', 'apiDeleteChatChannel', 'apiListChatChannels', 'apiRenameChatChannel',
  'apiCreateEvent', 'apiCreateFlow', 'apiCreateForm', 'apiCreateTotp', 'apiCreateGoal', 'apiCreateIdea',
  'apiCreateWorkspace', 'apiCreateWorkspaceInvite', 'apiDeleteAgentSession', 'apiDeleteEvent', 'apiDeleteFlow',
  'apiUpdateFlow', 'apiDeleteForm', 'apiGetAgentSession', 'apiGetChat', 'apiGetEvent', 'apiGetFlow', 'apiGetForm',
  'apiGetGoal', 'apiGetTotp', 'apiEnsureThread', 'apiGetThread', 'apiGetIdea', 'apiUpdateAgentSession',
  'apiUpdateEvent', 'apiUpdateForm', 'apiListChatMessages', 'apiListChats', 'apiListFlowRuns', 'apiListFlows',
  'apiListFlowPrimitives', 'apiListFlowTemplates', 'apiDraftFlow', 'apiPublishFlow', 'apiListThreadMessages',
  'apiListThreads', 'apiSendThreadMessage', 'apiSendChatMessage', 'apiDeleteGoal', 'apiDeleteIdea',
  'apiListAgentMessages', 'apiListAgentSessions', 'apiListEvents', 'apiListFormResponses', 'apiListForms',
  'apiListGoals', 'apiListIdeas', 'apiListIdentities', 'apiListObjects', 'apiListTags', 'apiListTotp',
  'apiSyncHandshake', 'apiSyncAccount', 'apiBillingStatus', 'apiListBillingCoins', 'apiListWorkspaceCollaborators',
  'apiListWorkspaceInvites', 'apiAddWorkspaceCollaborator', 'apiGetWorkspace', 'apiDeleteWorkspace', 'apiDeleteTotp',
  'apiListWorkspaces', 'apiAttachWorkspaceObject', 'apiPostAgentMessage', 'apiProfile', 'apiSearch', 'apiUpdateGoal',
  'apiUpdateIdea', 'apiUpdateTotp', 'apiUpdateWorkspace', 'apiUpdateWorkspaceInvite', 'apiUpdateWorkspaceCollaborator',
  'apiRevokeWorkspaceInvite', 'apiRemoveWorkspaceCollaborator', 'apiCreateTag', 'apiDeleteTag', 'apiCreateVaultItem',
  'apiDeleteVaultItem', 'apiGetVaultItem', 'apiGetPublicVaultItem', 'apiListVaultItems', 'apiUnlockVault',
  'apiUpdateVaultItem', 'apiPruneVaultEnvItem', 'apiVaultKeychainStatus', 'apiGetAgentGuide', 'apiSignIn',
  'apiSignUp', 'apiSubmitFeedback', 'apiListSharedWithMe', 'apiListResourceCollaborators', 'apiInviteCollaborator',
  'apiRespondCollaborator', 'apiRemoveCollaborator',
]
  class ApiError extends Error {
    status: number
    code?: string
    retryAfter?: number
    constructor(status: number, message: string, code?: string, retryAfter?: number) {
      super(message)
      this.status = status
      this.code = code
      this.retryAfter = retryAfter
    }
  }
  class TokenRateLimitError extends Error {
    status: number
    code: string
    retryAfter: number | null
    constructor(message: string, code = 'RATE_LIMITED', retryAfter: number | null = null) {
      super(message)
      this.status = 429
      this.code = code
      this.retryAfter = retryAfter
    }
  }
  class ActorAuthError extends Error {
    status: number
    code: string
    retryAfter: number | null
    constructor(message: string, status = 400, code = 'actor_auth_error', retryAfter: number | null = null) {
      super(message)
      this.status = status
      this.code = code
      this.retryAfter = retryAfter
    }
  }
  const api = Object.fromEntries(apiNames.map((name) => [name, vi.fn()])) as Record<string, ReturnType<typeof vi.fn>>
  return {
    ApiError,
    TokenRateLimitError,
    ActorAuthError,
    api,
    scopeOk: vi.fn(),
    resolveMek: vi.fn(),
    authenticate: vi.fn(),
    authState: { current: null as Record<string, unknown> | null },
    assertBoundTokenRequest: vi.fn(),
    createTokenForUser: vi.fn(),
    getEnclaveEnvelopeForPat: vi.fn(),
    getOwnedToken: vi.fn(),
    listTokensForUser: vi.fn(),
    normalizeScopes: vi.fn(),
    revokeTokenForUser: vi.fn(),
    scopeCatalog: vi.fn(),
    updateTokenScopesForUser: vi.fn(),
    apiCreateCollaboratorToken: vi.fn(),
    apiGetCollaboratorToken: vi.fn(),
    apiListCollaboratorTokens: vi.fn(),
    apiRevokeCollaboratorToken: vi.fn(),
    apiUpdateCollaboratorToken: vi.fn(),
    apiCreateAgentKey: vi.fn(),
    apiInitAgentIdentity: vi.fn(),
    apiProvisionAgent: vi.fn(),
    apiGetSecurityManager: vi.fn(),
    apiReportTokenLeak: vi.fn(),
    apiRestrictTokenScopes: vi.fn(),
    apiRevokeTokenRemote: vi.fn(),
    apiScanTokenActivity: vi.fn(),
    flowInstallList: vi.fn(),
    flowInstallInstall: vi.fn(),
    flowInstallRevoke: vi.fn(),
    flowBindingList: vi.fn(),
    flowBindingUpsert: vi.fn(),
    flowBindingRemove: vi.fn(),
    normalizeScope: vi.fn(),
    objectScopeKey: vi.fn(),
    workspaceScopeKey: vi.fn(),
    runServerFlow: vi.fn(),
    requestPairing: vi.fn(),
    lookupPairingByUserCode: vi.fn(),
    decidePairing: vi.fn(),
    exchangePairingDeviceCode: vi.fn(),
    betterAuthGetSession: vi.fn(),
    rawAuthGetSession: vi.fn(),
    resolveBillingEmail: vi.fn(),
    startCheckoutForUser: vi.fn(),
    publicVaultReporterKeyFromRequest: vi.fn(),
    reportPublicVaultItem: vi.fn(),
    trustedClientIp: vi.fn(),
    claimCouponForUser: vi.fn(),
    exportAccountDataForUser: vi.fn(),
    readPublicIdea: vi.fn(),
    auditActorFromBearer: vi.fn(),
    auditRequestMetaFromRequest: vi.fn(),
    extractResourceId: vi.fn(),
    extractWorkspaceId: vi.fn(),
    recordAuditEvent: vi.fn(),
    isTrashKind: vi.fn(),
    listTrashForUser: vi.fn(),
    purgeTrashItemForUser: vi.fn(),
    restoreTrashItemForUser: vi.fn(),
    listAdminAuditLogsForUser: vi.fn(),
    runAdminOperation: vi.fn(),
    bootstrapActor: vi.fn(),
    claimActorUsername: vi.fn(),
    recoverActor: vi.fn(),
    sendActorEmailVerification: vi.fn(),
    setActorMasterPassword: vi.fn(),
    verifyActorEmail: vi.fn(),
    error: vi.spyOn(console, 'error').mockImplementation(() => undefined),
  }
})

vi.mock('@tanstack/react-router', () => ({
  createFileRoute: (path: string) => (config: Record<string, unknown>) => ({ path, ...config }),
}))

vi.mock('../../../server/api-v1', () => ({
  ...mocks.api,
  ApiError: mocks.ApiError,
  resolveMek: mocks.resolveMek,
  scopeOk: mocks.scopeOk,
}))

vi.mock('../../../server/pats', () => ({
  TokenRateLimitError: mocks.TokenRateLimitError,
  createTokenForUser: mocks.createTokenForUser,
  getEnclaveEnvelopeForPat: mocks.getEnclaveEnvelopeForPat,
  getOwnedToken: mocks.getOwnedToken,
  listTokensForUser: mocks.listTokensForUser,
  normalizeScopes: mocks.normalizeScopes,
  revokeTokenForUser: mocks.revokeTokenForUser,
  scopeCatalog: mocks.scopeCatalog,
  updateTokenScopesForUser: mocks.updateTokenScopesForUser,
}))

vi.mock('../../../server/access', () => ({
  apiCreateCollaboratorToken: mocks.apiCreateCollaboratorToken,
  apiGetCollaboratorToken: mocks.apiGetCollaboratorToken,
  apiListCollaboratorTokens: mocks.apiListCollaboratorTokens,
  apiRevokeCollaboratorToken: mocks.apiRevokeCollaboratorToken,
  apiUpdateCollaboratorToken: mocks.apiUpdateCollaboratorToken,
  assertBoundTokenRequest: mocks.assertBoundTokenRequest,
}))

vi.mock('../../../server/agent-keys', () => ({
  apiCreateAgentKey: mocks.apiCreateAgentKey,
  apiInitAgentIdentity: mocks.apiInitAgentIdentity,
  apiProvisionAgent: mocks.apiProvisionAgent,
}))

vi.mock('../../../server/security-manager', () => ({
  apiGetSecurityManager: mocks.apiGetSecurityManager,
  apiReportTokenLeak: mocks.apiReportTokenLeak,
  apiRestrictTokenScopes: mocks.apiRestrictTokenScopes,
  apiRevokeTokenRemote: mocks.apiRevokeTokenRemote,
  apiScanTokenActivity: mocks.apiScanTokenActivity,
}))

vi.mock('../../../server/flow-bindings', () => ({
  FlowBindingService: {
    listForUser: mocks.flowBindingList,
    upsert: mocks.flowBindingUpsert,
    remove: mocks.flowBindingRemove,
  },
  objectScopeKey: mocks.objectScopeKey,
  workspaceScopeKey: mocks.workspaceScopeKey,
}))

vi.mock('../../../server/flow-installs', () => ({
  FlowInstallService: {
    listForInstaller: mocks.flowInstallList,
    install: mocks.flowInstallInstall,
    revoke: mocks.flowInstallRevoke,
  },
  normalizeScope: mocks.normalizeScope,
}))

vi.mock('../../../server/flow-runtime', () => ({
  runServerFlow: mocks.runServerFlow,
}))

vi.mock('../../../server/bearer-auth', () => ({
  authenticateBearerRequest: mocks.authenticate,
}))

vi.mock('../../../server/pairing', () => ({
  decidePairing: mocks.decidePairing,
  exchangePairingDeviceCode: mocks.exchangePairingDeviceCode,
  lookupPairingByUserCode: mocks.lookupPairingByUserCode,
  requestPairing: mocks.requestPairing,
}))

vi.mock('../../../server/auth', () => ({
  auth: { api: { getSession: mocks.betterAuthGetSession } },
  rawAuth: { api: { getSession: mocks.rawAuthGetSession } },
}))

vi.mock('../../../server/billing/checkout-actions', () => ({
  resolveBillingEmail: mocks.resolveBillingEmail,
  startCheckoutForUser: mocks.startCheckoutForUser,
}))

vi.mock('../../../server/public-vault-safety', () => ({
  publicVaultReporterKeyFromRequest: mocks.publicVaultReporterKeyFromRequest,
  reportPublicVaultItem: mocks.reportPublicVaultItem,
}))

vi.mock('../../../server/client-ip', () => ({
  trustedClientIp: mocks.trustedClientIp,
}))

vi.mock('../../../server/billing/coupons', () => ({
  claimCouponForUser: mocks.claimCouponForUser,
}))

vi.mock('../../../server/data-transfer', () => ({
  exportAccountDataForUser: mocks.exportAccountDataForUser,
}))

vi.mock('../../../server/public.server', () => ({
  readPublicIdea: mocks.readPublicIdea,
}))

vi.mock('../../../server/audit', () => ({
  auditActorFromBearer: mocks.auditActorFromBearer,
  auditRequestMetaFromRequest: mocks.auditRequestMetaFromRequest,
  extractResourceId: mocks.extractResourceId,
  extractWorkspaceId: mocks.extractWorkspaceId,
  recordAuditEvent: mocks.recordAuditEvent,
}))

vi.mock('../../../server/trash', () => ({
  isTrashKind: mocks.isTrashKind,
  listTrashForUser: mocks.listTrashForUser,
  purgeTrashItemForUser: mocks.purgeTrashItemForUser,
  restoreTrashItemForUser: mocks.restoreTrashItemForUser,
}))

vi.mock('../../../server/admin-audit', () => ({
  listAdminAuditLogsForUser: mocks.listAdminAuditLogsForUser,
}))

vi.mock('../../../server/admin', () => ({
  runAdminOperation: mocks.runAdminOperation,
}))

vi.mock('../../../server/actor-auth', () => ({
  ActorAuthError: mocks.ActorAuthError,
  bootstrapActor: mocks.bootstrapActor,
  claimActorUsername: mocks.claimActorUsername,
  recoverActor: mocks.recoverActor,
  sendActorEmailVerification: mocks.sendActorEmailVerification,
  setActorMasterPassword: mocks.setActorMasterPassword,
  verifyActorEmail: mocks.verifyActorEmail,
}))

import { Route } from './$'

type Handler = (ctx?: { request?: Request; params?: { _splat?: string } }) => Promise<Response> | Response
const handlers = (Route as unknown as { server: { handlers: Record<string, Handler> } }).server.handlers

const scopes = [
  ...['profile', 'notes', 'goals', 'events', 'forms', 'flows', 'vault', 'objects', 'billing', 'security', 'collaborators', 'workspaces', 'chats', 'tags', 'agents', 'trash', 'pats'].flatMap((r) => [`${r}:read`, `${r}:write`]),
  'agents:provision',
  'flows:install',
]

const baseAuth = () => ({
  userId: 'user-1',
  scopes: [...scopes],
  tokenId: 'pat-1',
  category: null as string | null,
  agentId: null as string | null,
  workspaceId: null as string | null,
  kind: 'pat' as string | null,
  grant: null as Record<string, unknown> | null,
})

type CallOptions = {
  body?: unknown
  rawBody?: string
  headers?: Record<string, string>
  noParams?: boolean
  url?: string
}

async function call(
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE' | 'OPTIONS',
  path: string,
  opts: CallOptions = {},
): Promise<Response> {
  if (method === 'OPTIONS') return await handlers.OPTIONS() as Response
  const init: RequestInit = { method, headers: { ...(opts.headers ?? {}) } }
  if (opts.rawBody !== undefined) {
    init.body = opts.rawBody
  } else if (opts.body !== undefined) {
    init.body = JSON.stringify(opts.body)
    init.headers = { 'content-type': 'application/json', ...(init.headers ?? {}) }
  }
  const request = new Request(opts.url ?? `https://kylrix.tech/api/v1/${path}`, init)
  const splat = path.split('?')[0]
  return await handlers[method]({ request, params: opts.noParams ? {} : { _splat: splat } }) as Response
}

async function body(response: Response) {
  return await response.json() as Record<string, any>
}

function setupDefaults() {
  vi.clearAllMocks()
  for (const fn of Object.values(mocks.api)) {
    fn.mockReset()
    fn.mockImplementation(() => ({ ok: true }))
  }
  mocks.api.apiSignIn.mockResolvedValue({ user: { id: 'user-1', email: 'user@example.com' } })
  mocks.api.apiSignUp.mockResolvedValue({ user: { id: 'user-2', email: 'signup@example.com' } })
  mocks.authState.current = baseAuth()
  mocks.authenticate.mockImplementation(async () => mocks.authState.current)
  mocks.scopeOk.mockImplementation((list: string[], resource: string, field: string) =>
    list.includes(`${resource}:${field}`) || list.includes(`${resource}:write`),
  )
  mocks.resolveMek.mockReturnValue(null)
  mocks.assertBoundTokenRequest.mockResolvedValue(undefined)
  mocks.normalizeScope.mockImplementation((x: unknown) => x)
  mocks.objectScopeKey.mockImplementation((kind: string, id: string) => `object:${kind}:${id}`)
  mocks.workspaceScopeKey.mockImplementation((id: string) => `workspace:${id}`)
  mocks.runServerFlow.mockResolvedValue({ ran: true })
  mocks.flowInstallList.mockResolvedValue([])
  mocks.flowInstallInstall.mockResolvedValue({ installed: true })
  mocks.flowInstallRevoke.mockResolvedValue({ ok: true })
  mocks.flowBindingList.mockResolvedValue([])
  mocks.flowBindingUpsert.mockResolvedValue({ id: 'binding-1' })
  mocks.flowBindingRemove.mockResolvedValue(undefined)
  mocks.requestPairing.mockResolvedValue({ userCode: 'ABCD-EFGH' })
  mocks.lookupPairingByUserCode.mockResolvedValue(null)
  mocks.decidePairing.mockResolvedValue({ ok: true })
  mocks.exchangePairingDeviceCode.mockResolvedValue({ status: 'approved', token: 'tok', userId: 'u1', scopes: ['profile:read'] })
  mocks.betterAuthGetSession.mockResolvedValue(null)
  mocks.rawAuthGetSession.mockResolvedValue(null)
  mocks.resolveBillingEmail.mockResolvedValue('user@example.com')
  mocks.startCheckoutForUser.mockResolvedValue({ url: 'https://checkout' })
  mocks.publicVaultReporterKeyFromRequest.mockReturnValue('reporter-key')
  mocks.reportPublicVaultItem.mockResolvedValue({ status: 'recorded', reportCount: 1, threshold: 5, suspended: false, suspendedAt: null })
  mocks.trustedClientIp.mockImplementation((req: Request) => req.headers.get('x-test-ip') || '127.0.0.1')
  mocks.claimCouponForUser.mockResolvedValue({ ok: true })
  mocks.exportAccountDataForUser.mockResolvedValue({ ok: true })
  mocks.readPublicIdea.mockResolvedValue({ id: 'idea-1', title: 'Public' })
  mocks.auditActorFromBearer.mockReturnValue({ actorUserId: 'user-1', actorType: 'pat' })
  mocks.auditRequestMetaFromRequest.mockImplementation((req: Request) => ({
    path: new URL(req.url).pathname,
    ip: '1.2.3.4',
    userAgent: 'test-agent',
  }))
  mocks.extractWorkspaceId.mockReturnValue(null)
  mocks.extractResourceId.mockReturnValue(null)
  mocks.recordAuditEvent.mockResolvedValue(undefined)
  mocks.isTrashKind.mockImplementation((value: unknown) => value === 'idea')
  mocks.listTrashForUser.mockResolvedValue([])
  mocks.restoreTrashItemForUser.mockResolvedValue({ restored: true })
  mocks.purgeTrashItemForUser.mockResolvedValue({ purged: true })
  mocks.listAdminAuditLogsForUser.mockResolvedValue({ logs: [] })
  mocks.runAdminOperation.mockResolvedValue({ ok: true })
  mocks.bootstrapActor.mockResolvedValue({ accountId: 'acct-1' })
  mocks.recoverActor.mockResolvedValue({ accountId: 'acct-2' })
  mocks.claimActorUsername.mockResolvedValue({ ok: true })
  mocks.sendActorEmailVerification.mockResolvedValue({ sent: true })
  mocks.setActorMasterPassword.mockResolvedValue({ ok: true })
  mocks.verifyActorEmail.mockResolvedValue({ verified: true })
  mocks.createTokenForUser.mockResolvedValue({ token: 'kyl_pat_x' })
  mocks.getEnclaveEnvelopeForPat.mockResolvedValue({ envelope: 'env' })
  mocks.getOwnedToken.mockResolvedValue(null)
  mocks.listTokensForUser.mockResolvedValue([])
  mocks.normalizeScopes.mockImplementation((value: unknown) => (Array.isArray(value) ? value : []))
  mocks.revokeTokenForUser.mockResolvedValue({ success: true })
  mocks.scopeCatalog.mockReturnValue(['profile:read'])
  mocks.updateTokenScopesForUser.mockResolvedValue({ scopes: ['profile:read'] })
  mocks.apiCreateCollaboratorToken.mockResolvedValue({ id: 'ct-1' })
  mocks.apiGetCollaboratorToken.mockResolvedValue({ id: 'ct-1' })
  mocks.apiListCollaboratorTokens.mockResolvedValue([])
  mocks.apiRevokeCollaboratorToken.mockResolvedValue({ revoked: true })
  mocks.apiUpdateCollaboratorToken.mockResolvedValue({ id: 'ct-1' })
  mocks.apiCreateAgentKey.mockResolvedValue({ id: 'key-1' })
  mocks.apiInitAgentIdentity.mockResolvedValue({ id: 'identity-1' })
  mocks.apiProvisionAgent.mockResolvedValue({ id: 'agent-1' })
  mocks.apiGetSecurityManager.mockResolvedValue({ findings: [] })
  mocks.apiReportTokenLeak.mockResolvedValue({ reported: true })
  mocks.apiRestrictTokenScopes.mockResolvedValue({ restricted: true })
  mocks.apiRevokeTokenRemote.mockResolvedValue({ revoked: true })
  mocks.apiScanTokenActivity.mockResolvedValue({ scanned: true })
}

beforeEach(() => {
  setupDefaults()
})

describe('v1 trash, personal access tokens, token introspection, and audit edges', () => {
  it('serves trash listing, restore, and purge with validation branches', async () => {
    mocks.listTrashForUser.mockResolvedValueOnce([{ id: 'i1' }])
    expect(await body(await call('GET', 'trash?limit=5'))).toEqual([{ id: 'i1' }])
    expect(mocks.listTrashForUser).toHaveBeenCalledWith('user-1', 5)

    mocks.listTrashForUser.mockResolvedValueOnce([])
    expect(await body(await call('GET', 'trash?limit=0'))).toEqual([])
    expect(mocks.listTrashForUser).toHaveBeenLastCalledWith('user-1', undefined)

    mocks.listTrashForUser.mockResolvedValueOnce([])
    await call('GET', 'trash')
    expect(mocks.listTrashForUser).toHaveBeenLastCalledWith('user-1', undefined)

    expect(await body(await call('POST', 'trash/restore', { body: { kind: 'idea', id: 'i1' } }))).toEqual({ restored: true })
    expect(mocks.restoreTrashItemForUser).toHaveBeenCalledWith('user-1', 'idea', 'i1')

    expect(await body(await call('POST', 'trash/purge', { body: { kind: 'idea', id: 'i2' } }))).toEqual({ purged: true })
    expect(mocks.purgeTrashItemForUser).toHaveBeenCalledWith('user-1', 'idea', 'i2')

    const badKind = await call('POST', 'trash/restore', { body: { kind: 'note', id: 'i1' } })
    expect(badKind.status).toBe(400)
    expect(await body(badKind)).toEqual({ error: 'Unknown trash item kind' })

    const missingId = await call('POST', 'trash/purge', { body: { kind: 'idea' } })
    expect(missingId.status).toBe(400)
    expect(await body(missingId)).toEqual({ error: 'Missing item id' })

    expect((await call('DELETE', 'trash')).status).toBe(404)
    expect((await call('POST', 'trash/other', { body: {} })).status).toBe(404)
  })

  it('serves personal access token list, create validation, errors, and revoke', async () => {
    mocks.listTokensForUser.mockResolvedValueOnce([{ id: 'pat-1' }])
    expect(await body(await call('GET', 'pats'))).toEqual([{ id: 'pat-1' }])

    mocks.createTokenForUser.mockResolvedValueOnce({ token: 'kyl_pat_new' })
    const created = await call('POST', 'pats', { body: { name: 'x', scopes: ['profile:read'] } })
    expect(created.status).toBe(201)
    expect(await body(created)).toEqual({ token: 'kyl_pat_new' })
    expect(mocks.normalizeScopes).toHaveBeenCalledWith(['profile:read'])
    expect(mocks.createTokenForUser).toHaveBeenCalledWith('user-1', {
      name: 'x',
      scopes: ['profile:read'],
    })

    const agentCategory = await call('POST', 'pats', { body: { keyCategory: 'agent_enclave_token' } })
    expect(agentCategory.status).toBe(400)
    expect(await body(agentCategory)).toEqual({ error: 'Agent keys are created in Settings, not over this endpoint' })

    const agentEnvelope = await call('POST', 'pats', { body: { aetEnvelope: { sealed: true } } })
    expect(agentEnvelope.status).toBe(400)
    expect(await body(agentEnvelope)).toEqual({ error: 'Agent keys are created in Settings, not over this endpoint' })

    mocks.normalizeScopes.mockReturnValueOnce(['admin:root'])
    const insufficient = await call('POST', 'pats', { body: { scopes: ['admin:root'] } })
    expect(insufficient.status).toBe(403)
    expect(await body(insufficient)).toEqual({ error: 'Cannot create a token with permissions you do not hold' })

    mocks.createTokenForUser.mockRejectedValueOnce(new mocks.ApiError(409, 'duplicate'))
    const duplicate = await call('POST', 'pats', { body: { name: 'dupe' } })
    expect(duplicate.status).toBe(409)
    expect(await body(duplicate)).toEqual({ error: 'duplicate' })

    mocks.createTokenForUser.mockRejectedValueOnce(new Error('token boom'))
    const failed = await call('POST', 'pats', { body: { name: 'bad' } })
    expect(failed.status).toBe(400)
    expect(await body(failed)).toEqual({ error: 'token boom' })

    mocks.createTokenForUser.mockRejectedValueOnce('not an error')
    const unknown = await call('POST', 'pats', { body: { name: 'bad2' } })
    expect(unknown.status).toBe(400)
    expect(await body(unknown)).toEqual({ error: 'Could not create token' })

    expect(await body(await call('DELETE', 'pats/pat-2'))).toEqual({ success: true })
    expect(mocks.revokeTokenForUser).toHaveBeenCalledWith('user-1', 'pat-2')

    expect((await call('DELETE', 'pats')).status).toBe(404)
    expect((await call('GET', 'pats/extra')).status).toBe(404)
  })

  it('serves token self-introspection, enclave envelopes, scope updates, and revoke', async () => {
    mocks.getOwnedToken.mockResolvedValueOnce(null)
    const noRow = await body(await call('GET', 'token'))
    expect(noRow).toEqual({
      auth: 'pat',
      userId: 'user-1',
      patId: 'pat-1',
      scopes: [...scopes],
      category: null,
      grant: null,
      catalog: ['profile:read'],
      note: 'This token has no owned row; use a kyl_pat_ token for self-service.',
    })

    mocks.authState.current = {
      ...baseAuth(),
      kind: null,
      category: 'agent_enclave_token',
      grant: { scope: 'agent' },
      tokenId: 'pat-1',
    }
    mocks.getOwnedToken.mockResolvedValueOnce({ id: 'pat-1', label: 'owned' })
    mocks.recordAuditEvent.mockClear()
    const owned = await body(await call('GET', 'token'))
    expect(owned).toEqual({
      auth: 'pat',
      userId: 'user-1',
      patId: 'pat-1',
      scopes: [...scopes],
      category: 'agent_enclave_token',
      grant: { scope: 'agent' },
      pat: { id: 'pat-1', label: 'owned' },
      catalog: ['profile:read'],
    })
    const auditEvent = mocks.recordAuditEvent.mock.calls.at(-1)?.[0] as { metadata: Record<string, unknown> }
    expect(auditEvent.metadata).not.toHaveProperty('authKind')
    expect(auditEvent.metadata.tokenCategory).toBe('agent_enclave_token')

    mocks.authState.current = baseAuth()
    mocks.getOwnedToken.mockResolvedValueOnce({ id: 'pat-1', label: 'plain' })
    const plainOwned = await body(await call('GET', 'token'))
    expect(plainOwned.category).toBeNull()
    expect(plainOwned.grant).toBeNull()

    mocks.authState.current = {
      ...baseAuth(),
      category: 'agent_enclave_token',
      tokenId: 'pat-enclave',
    }
    mocks.getEnclaveEnvelopeForPat.mockResolvedValueOnce({ envelope: 'env' })
    const enclave = await call('GET', 'token/enclave')
    expect(enclave.status).toBe(200)
    expect(enclave.headers.get('cache-control')).toBe('no-store')
    expect(await body(enclave)).toEqual({ envelope: 'env' })
    expect(mocks.getEnclaveEnvelopeForPat).toHaveBeenCalledWith('user-1', 'pat-enclave')

    mocks.authState.current = baseAuth()
    const forbiddenEnclave = await call('GET', 'token/enclave')
    expect(forbiddenEnclave.status).toBe(403)
    expect(await body(forbiddenEnclave)).toEqual({ error: 'This endpoint requires an agent key' })

    mocks.authState.current = {
      ...baseAuth(),
      category: 'agent_enclave_token',
      tokenId: 'oauth:abc',
    }
    const oauthEnclave = await call('GET', 'token/enclave')
    expect(oauthEnclave.status).toBe(403)
    expect(await body(oauthEnclave)).toEqual({ error: 'This endpoint requires an agent key' })

    mocks.authState.current = baseAuth()
    expect(await body(await call('GET', 'token/scopes'))).toEqual({ scopes: ['profile:read'] })

    await call('POST', 'token/scopes', { body: { scopes: ['a'] } })
    expect(mocks.updateTokenScopesForUser).toHaveBeenLastCalledWith('user-1', 'pat-1', ['a'], 'replace')

    await call('PATCH', 'token/scopes', { body: { mode: 'grant', grant: ['b'] } })
    expect(mocks.updateTokenScopesForUser).toHaveBeenLastCalledWith('user-1', 'pat-1', ['b'], 'grant')

    await call('PATCH', 'token/scopes', { body: { add: ['c'] } })
    expect(mocks.updateTokenScopesForUser).toHaveBeenLastCalledWith('user-1', 'pat-1', ['c'], 'replace')

    await call('PATCH', 'token/scopes', { body: { grant: ['g'], add: ['a'] } })
    expect(mocks.updateTokenScopesForUser).toHaveBeenLastCalledWith('user-1', 'pat-1', ['g'], 'replace')

    await call('PATCH', 'token/scopes', { body: { scopes: ['s'], grant: ['g'] } })
    expect(mocks.updateTokenScopesForUser).toHaveBeenLastCalledWith('user-1', 'pat-1', ['s'], 'replace')

    await call('PATCH', 'token/scopes', { body: { mode: 'grant' } })
    expect(mocks.updateTokenScopesForUser).toHaveBeenLastCalledWith('user-1', 'pat-1', undefined, 'grant')

    expect(await body(await call('DELETE', 'token'))).toEqual({ success: true })
    expect(mocks.revokeTokenForUser).toHaveBeenCalledWith('user-1', 'pat-1')

    expect((await call('POST', 'token')).status).toBe(404)
    expect((await call('GET', 'token/unknown')).status).toBe(404)
    expect((await call('DELETE', 'token/pat-1')).status).toBe(404)
  })

  it('covers audit body peeking branches, malformed bodies, and missing vault workspace', async () => {
    await call('POST', 'tags', { rawBody: 'hi', headers: { 'content-type': 'text/plain' } })
    expect(mocks.extractWorkspaceId).toHaveBeenLastCalledWith(null)

    await call('POST', 'tags', {
      rawBody: '{"a":1}',
      headers: { 'content-type': 'application/json', 'content-length': '2000000' },
    })
    expect(mocks.extractWorkspaceId).toHaveBeenLastCalledWith(null)

    await call('POST', 'tags', {
      rawBody: '{"a":1}',
      headers: { 'content-type': 'application/json', 'content-length': 'abc' },
    })
    expect(mocks.extractWorkspaceId).toHaveBeenLastCalledWith({ a: 1 })

    await call('POST', 'tags', {
      rawBody: '[1,2]',
      headers: { 'content-type': 'application/json' },
    })
    expect(mocks.extractWorkspaceId).toHaveBeenLastCalledWith(null)

    const malformed = await call('POST', 'tags', {
      rawBody: '{',
      headers: { 'content-type': 'application/json' },
    })
    expect(malformed.status).toBe(201)
    expect(mocks.api.apiCreateTag).toHaveBeenLastCalledWith('user-1', {})
    expect(mocks.extractWorkspaceId).toHaveBeenLastCalledWith(null)

    mocks.api.apiGetVaultItem.mockResolvedValueOnce({ id: 'v1' })
    await call('GET', 'vault/v1')
    expect(mocks.api.apiGetVaultItem).toHaveBeenLastCalledWith('user-1', 'v1', expect.objectContaining({
      workspaceId: null,
    }))
  })

  it('evicts expired and oldest buckets from report and public rate maps', async () => {
    const reportWindow = 10 * 60_000
    const minute = 60_000
    const base = Date.now() + 5_000_000_000
    const nowSpy = vi.spyOn(Date, 'now').mockReturnValue(base)
    try {
      // Seed one old report target and old reporter IP, then expire them.
      await call('POST', 'vault/public/old-target/report', {
        body: {},
        headers: { 'x-test-ip': 'old-report-ip' },
      })
      // Fill report target map with 20_001 fresh targets using 2,001 IPs x 10 requests
      // (stays under the 5,000 per-IP map cleanup threshold).
      nowSpy.mockReturnValue(base + reportWindow + 1)
      let target = 0
      for (let ip = 0; ip < 2_001; ip += 1) {
        for (let n = 0; n < 10; n += 1) {
          target += 1
          await call('POST', `vault/public/target-${target}/report`, {
            body: {},
            headers: { 'x-test-ip': `report-ip-${ip}` },
          })
        }
      }

      // Per-IP report map: old reporter IP is expired; add 5,001 fresh IPs to
      // cover expired eviction and oldest-first eviction.
      nowSpy.mockReturnValue(base + 2 * reportWindow + 2)
      for (let i = 0; i < 5_001; i += 1) {
        await call('POST', 'vault/public/roll-target/report', {
          body: {},
          headers: { 'x-test-ip': `report-fill-${i}` },
        })
      }

      // Public read map eviction.
      mocks.api.apiGetPublicVaultItem.mockResolvedValue({ ok: true })
      await call('GET', 'vault/public/old-read', { headers: { 'x-test-ip': 'old-read-ip' } })
      nowSpy.mockReturnValue(base + 2 * reportWindow + minute + 3)
      for (let i = 0; i < 5_001; i += 1) {
        await call('GET', `vault/public/read-${i}`, {
          headers: { 'x-test-ip': `read-fill-${i}` },
        })
      }

      // Public share map eviction.
      await call('GET', 'ideas/public/old-share', { headers: { 'x-test-ip': 'old-share-ip' } })
      nowSpy.mockReturnValue(base + 2 * reportWindow + 2 * minute + 4)
      for (let i = 0; i < 5_001; i += 1) {
        await call('GET', `ideas/public/share-${i}`, {
          headers: { 'x-test-ip': `share-fill-${i}` },
        })
      }
    } finally {
      nowSpy.mockRestore()
    }
  }, 180_000)
})
