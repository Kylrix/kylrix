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

describe('v1 route shell and public endpoints', () => {
  it('handles options and root discovery, including fallback splat params', async () => {
    const options = await call('OPTIONS', '')
    expect(options.status).toBe(200)
    expect(await body(options)).toEqual({ ok: true })
    expect(options.headers.get('access-control-allow-origin')).toBe('*')

    for (const method of ['GET', 'POST', 'PATCH', 'DELETE'] as const) {
      const response = await call(method, '', { noParams: true })
      const payload = await body(response)
      expect(payload.name).toBe('Kylrix API')
      expect(payload.endpoints).toContain('/vault')
    }
    // Explicit OPTIONS handler ignores its args and still responds.
    const direct = await handlers.OPTIONS({ request: new Request('http://localhost/'), params: {} }) as Response
    expect(direct.status).toBe(200)
  })

  it('reports auth status on GET status/root and handles errors', async () => {
    mocks.api.apiAuthStatus.mockResolvedValueOnce({ authenticated: false })
    const status = await call('GET', 'auth/status', { headers: { 'x-test-ip': '10.0.0.1' }, url: 'https://kylrix.tech/api/v1/auth/status?email=a%40b.com' })
    expect(status.status).toBe(200)
    expect(await body(status)).toEqual({ authenticated: false })
    expect(mocks.api.apiAuthStatus).toHaveBeenCalledWith('a@b.com', '10.0.0.1')

    mocks.api.apiAuthStatus.mockResolvedValueOnce({ authenticated: false })
    const root = await call('GET', 'auth')
    expect(await body(root)).toEqual({ authenticated: false })
    expect(mocks.api.apiAuthStatus).toHaveBeenLastCalledWith(null, '127.0.0.1')

    mocks.api.apiAuthStatus.mockRejectedValueOnce(new mocks.ApiError(400, 'bad email'))
    const failed = await call('GET', 'auth/status')
    expect(failed.status).toBe(400)
    expect(await body(failed)).toEqual({ error: 'bad email' })
  })

  it('handles signin aliases, signup aliases, audit swallowing, and failures', async () => {
    mocks.recordAuditEvent.mockRejectedValueOnce(new Error('audit down'))
    const signin = await call('POST', 'auth/signin', { body: { email: 'a@b.com' } })
    expect(signin.status).toBe(200)
    expect(await body(signin)).toEqual({ user: { id: 'user-1', email: 'user@example.com' } })
    expect(mocks.api.apiSignIn).toHaveBeenCalledWith({ email: 'a@b.com' })
    expect(mocks.recordAuditEvent).toHaveBeenCalledWith(expect.objectContaining({
      action: 'auth.signin',
      accountUserId: 'user-1',
      actorEmail: 'user@example.com',
      source: 'api',
      status: 'success',
    }))

    const login = await call('POST', 'auth/login', { rawBody: 'null', headers: { 'content-type': 'application/json' } })
    expect(login.status).toBe(200)
    expect(mocks.api.apiSignIn).toHaveBeenLastCalledWith({})

    mocks.api.apiSignIn.mockRejectedValueOnce(new Error('invalid credentials'))
    const signinError = await call('POST', 'auth/signin', { body: {} })
    expect(signinError.status).toBe(500)
    expect(await body(signinError)).toEqual({ error: 'Something went wrong' })
    expect(mocks.error).toHaveBeenCalled()

    mocks.api.apiSignIn.mockRejectedValueOnce('nope')
    const signinUnknown = await call('POST', 'auth/signin', { body: {} })
    expect(signinUnknown.status).toBe(500)

    const signup = await call('POST', 'auth/signup', { body: { email: 's@b.com' } })
    expect(signup.status).toBe(201)
    expect(await body(signup)).toEqual({ user: { id: 'user-2', email: 'signup@example.com' } })

    const register = await call('POST', 'auth/register', { body: {} })
    expect(register.status).toBe(201)

    mocks.api.apiSignUp.mockRejectedValueOnce(new Error('taken'))
    expect((await call('POST', 'auth/signup', { body: {} })).status).toBe(500)
    mocks.api.apiSignUp.mockRejectedValueOnce(null)
    expect((await call('POST', 'auth/register', { body: {} })).status).toBe(500)
  })

  it('handles bootstrap and recover success, missing account ids, and failures', async () => {
    const boot = await call('POST', 'auth/bootstrap', { body: { email: 'a@b.com' }, headers: { 'x-test-ip': '10.0.0.2' } })
    expect(boot.status).toBe(201)
    expect(mocks.bootstrapActor).toHaveBeenCalledWith({ email: 'a@b.com' }, { source: 'api', clientKey: '10.0.0.2' })
    expect(mocks.recordAuditEvent).toHaveBeenLastCalledWith(expect.objectContaining({
      action: 'auth.bootstrap',
      accountUserId: 'acct-1',
      resourceId: 'acct-1',
      source: 'api',
    }))

    mocks.bootstrapActor.mockResolvedValueOnce({})
    expect((await call('POST', 'auth/bootstrap', { body: {} })).status).toBe(201)
    expect(mocks.recordAuditEvent).toHaveBeenLastCalledWith(expect.objectContaining({
      accountUserId: null,
      resourceId: null,
    }))
    mocks.bootstrapActor.mockRejectedValueOnce(new Error('rate limited'))
    const bootError = await call('POST', 'auth/bootstrap', { body: {} })
    expect(bootError.status).toBe(500)
    mocks.bootstrapActor.mockRejectedValueOnce(42)
    expect((await call('POST', 'auth/bootstrap', { body: {} })).status).toBe(500)

    const recovered = await call('POST', 'auth/recover', { body: { email: 'a@b.com' } })
    expect(recovered.status).toBe(200)
    expect(mocks.recoverActor).toHaveBeenCalledWith({ email: 'a@b.com' }, { source: 'api', clientKey: '127.0.0.1' })
    expect(mocks.recordAuditEvent).toHaveBeenLastCalledWith(expect.objectContaining({
      action: 'auth.recover',
      accountUserId: 'acct-2',
      source: 'api',
    }))
    mocks.recoverActor.mockResolvedValueOnce({ accountId: null })
    await call('POST', 'auth/recover', { body: {} })
    expect(mocks.recordAuditEvent).toHaveBeenLastCalledWith(expect.objectContaining({
      accountUserId: null,
      resourceId: null,
    }))
    mocks.recoverActor.mockRejectedValueOnce(new Error('bad recovery'))
    expect((await call('POST', 'auth/recover', { body: {} })).status).toBe(500)
    mocks.recoverActor.mockRejectedValueOnce(undefined)
    expect((await call('POST', 'auth/recover', { body: {} })).status).toBe(500)
  })

  it('handles authenticated actor auth actions and all failures', async () => {
    mocks.verifyActorEmail.mockResolvedValueOnce({ verified: true })
    const verify = await call('POST', 'auth/email/verify', { body: { code: '1' }, headers: { 'x-test-ip': '10.0.0.3' } })
    expect(verify.status).toBe(200)
    expect(await body(verify)).toEqual({ verified: true })
    expect(mocks.verifyActorEmail).toHaveBeenCalledWith('user-1', { code: '1' }, { clientKey: '10.0.0.3' })

    const send = await call('POST', 'auth/email/send', { body: {} })
    expect(send.status).toBe(200)
    expect(mocks.sendActorEmailVerification).toHaveBeenCalled()
    const sendAlias = await call('POST', 'auth/email/verification', { body: {} })
    expect(sendAlias.status).toBe(200)

    const username = await call('POST', 'auth/username', { body: { username: 'foo' } })
    expect(username.status).toBe(200)
    expect(mocks.claimActorUsername).toHaveBeenCalledWith('user-1', { username: 'foo' })

    const password = await call('POST', 'auth/keys/password', { body: { password: 'pw' } })
    expect(password.status).toBe(200)
    expect(mocks.setActorMasterPassword).toHaveBeenCalledWith('user-1', { password: 'pw' })

    mocks.authenticate.mockRejectedValueOnce(new Error('auth blew up'))
    expect((await call('POST', 'auth/email/send', { body: {} })).status).toBe(500)

    mocks.authenticate.mockResolvedValueOnce(null)
    const missing = await call('POST', 'auth/email/send', { body: {} })
    expect(missing.status).toBe(401)
    expect(await body(missing)).toEqual({ error: 'Missing or invalid token' })

    const limited = baseAuth()
    limited.scopes = []
    mocks.authState.current = limited
    const forbidden = await call('POST', 'auth/email/send', { body: {} })
    expect(forbidden.status).toBe(403)
    expect(await body(forbidden)).toEqual({ error: 'This token lacks the profile:read permission' })

    mocks.authState.current = baseAuth()
    mocks.verifyActorEmail.mockRejectedValueOnce(new Error('expired code'))
    expect((await call('POST', 'auth/email/verify', { body: {} })).status).toBe(500)
    mocks.sendActorEmailVerification.mockRejectedValueOnce('bad')
    expect((await call('POST', 'auth/email/send', { body: {} })).status).toBe(500)
    mocks.claimActorUsername.mockRejectedValueOnce(new Error('taken'))
    expect((await call('POST', 'auth/username', { body: {} })).status).toBe(500)
    mocks.setActorMasterPassword.mockRejectedValueOnce(null)
    expect((await call('POST', 'auth/keys/password', { body: {} })).status).toBe(500)

    const notFound = await call('POST', 'auth/unknown', { body: {} })
    expect(notFound.status).toBe(404)
    expect(await body(notFound)).toEqual({ error: 'Auth endpoint not found' })

    const getUnknown = await call('GET', 'auth/unknown')
    expect(getUnknown.status).toBe(404)
  })

  it('submits feedback anonymously, with optional auth, with auth failure, and with errors', async () => {
    const anon = await call('POST', 'feedback', { body: { message: 'hi' }, headers: { 'x-test-ip': '10.0.0.4' } })
    expect(anon.status).toBe(201)
    expect(mocks.api.apiSubmitFeedback).toHaveBeenCalledWith({ message: 'hi' }, null, '10.0.0.4')
    expect(mocks.authenticate).not.toHaveBeenCalled()
    expect(mocks.recordAuditEvent).toHaveBeenLastCalledWith(expect.objectContaining({
      action: 'feedback.submit',
      accountUserId: null,
      source: 'public',
      status: 'success',
    }))

    const authed = await call('POST', 'feedback', { body: {}, headers: { authorization: 'Bearer tok' } })
    expect(authed.status).toBe(201)
    expect(mocks.authenticate).toHaveBeenCalled()
    expect(mocks.api.apiSubmitFeedback).toHaveBeenLastCalledWith({}, 'user-1', '127.0.0.1')
    expect(mocks.recordAuditEvent).toHaveBeenLastCalledWith(expect.objectContaining({
      accountUserId: 'user-1',
      source: 'api',
    }))

    mocks.authenticate.mockRejectedValueOnce(new Error('invalid'))
    const badAuth = await call('POST', 'feedback', { body: {}, headers: { authorization: 'Bearer bad' } })
    expect(badAuth.status).toBe(201)
    expect(mocks.api.apiSubmitFeedback).toHaveBeenLastCalledWith({}, null, '127.0.0.1')

    mocks.api.apiSubmitFeedback.mockRejectedValueOnce(new Error('too short'))
    const err = await call('POST', 'feedback', { body: {} })
    expect(err.status).toBe(500)
    mocks.api.apiSubmitFeedback.mockRejectedValueOnce(new Error('still bad'))
    expect((await call('POST', 'feedback', { body: {}, headers: { authorization: 'Bearer tok' } })).status).toBe(500)
    mocks.api.apiSubmitFeedback.mockRejectedValueOnce('non-error')
    const nonError = await call('POST', 'feedback', { body: {} })
    expect(nonError.status).toBe(500)

    // Other methods or extra segments fall through to unauthenticated handling.
    mocks.authenticate.mockResolvedValue(null)
    expect((await call('GET', 'feedback')).status).toBe(401)
    expect((await call('POST', 'feedback/extra', { body: {} })).status).toBe(401)
  })

  it('serves public vault items across formats, text streams, pure flags, and errors', async () => {
    mocks.api.apiGetPublicVaultItem.mockResolvedValueOnce({ item: { id: 'v1' } })
    const jsonResponse = await call('GET', 'vault/public/v1?format=json&pure=1', {
      headers: { 'x-share-key': 'share-1', accept: 'application/json' },
    })
    expect(jsonResponse.status).toBe(200)
    expect(await body(jsonResponse)).toEqual({ item: { id: 'v1' } })
    expect(mocks.api.apiGetPublicVaultItem).toHaveBeenCalledWith('v1', { shareKey: 'share-1', format: 'json', pure: true })

    const formatList = ['env', 'dotenv', 'names', 'names-only', 'names_only', 'env-names', 'env-names-only', 'keys']
    for (const format of formatList) {
      mocks.api.apiGetPublicVaultItem.mockResolvedValueOnce({ envText: `TEXT:${format}` })
      const textual = await call('GET', `public/vault/v1?format=${format}&pure=true`, {
        headers: { accept: 'text/plain' },
      })
      expect(textual.status).toBe(200)
      expect(textual.headers.get('content-type')).toBe('text/plain; charset=utf-8')
      expect(await textual.text()).toBe(`TEXT:${format}`)
    }

    mocks.api.apiGetPublicVaultItem.mockResolvedValueOnce({ ok: true })
    const emptyText = await call('GET', 'vault/public/v1?format=env&pure=0', {
      headers: { accept: 'text/plain' },
    })
    expect(await emptyText.text()).toBe('')

    mocks.api.apiGetPublicVaultItem.mockRejectedValueOnce(new Error('missing'))
    const err = await call('GET', 'vault/public/v1')
    expect(err.status).toBe(500)
    mocks.api.apiGetPublicVaultItem.mockRejectedValueOnce('missing non-error')
    expect((await call('GET', 'public/vault/v1')).status).toBe(500)

    // Non-public paths and non-GET methods skip this branch.
    mocks.authenticate.mockResolvedValue(null)
    expect((await call('GET', 'vault/private/v1')).status).toBe(401)
    expect((await call('POST', 'vault/public/v1', { body: {} })).status).toBe(401)
    expect((await call('GET', 'vault/public')).status).toBe(401)
    expect((await call('GET', 'public/vault')).status).toBe(401)
  })

  it('rate-limits public vault reads', async () => {
    const ip = '10.9.0.1'
    for (let i = 0; i < 120; i += 1) {
      mocks.api.apiGetPublicVaultItem.mockResolvedValueOnce({ ok: true })
      const response = await call('GET', `vault/public/item-${i}`, { headers: { 'x-test-ip': ip } })
      expect(response.status).toBe(200)
    }
    const limited = await call('GET', 'vault/public/item-final', { headers: { 'x-test-ip': ip } })
    expect(limited.status).toBe(429)
    expect(limited.headers.get('retry-after')).toBe('60')
    expect(await body(limited)).toEqual({
      ok: false,
      error: { code: 'rate_limited', message: 'Too many public reads. Slow down and try again.', retry_after_sec: 60 },
    })
    // Exercise the max-age 1 clamp as well.
    const now = vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 59_500)
    const limitedAgain = await call('GET', 'vault/public/item-again', { headers: { 'x-test-ip': ip } })
    expect(limitedAgain.status).toBe(429)
    expect(limitedAgain.headers.get('retry-after')).toBe('1')
    now.mockRestore()
  })

  it('handles public secret reports: outcomes, sessions, body reasons, and errors', async () => {
    const reportPath = (prefix: string, id: string) => `${prefix}/${id}/report`
    mocks.rawAuthGetSession.mockResolvedValueOnce({ user: { id: 'user-9' } })
    mocks.reportPublicVaultItem.mockResolvedValueOnce({ status: 'recorded', reportCount: 1, threshold: 5, suspended: false, suspendedAt: null })
    const recorded = await call('POST', reportPath('vault/public', 'v1'), {
      body: { reason: ' leak ', details: ' details ' },
      headers: { 'x-test-ip': '10.1.0.1' },
    })
    expect(recorded.status).toBe(200)
    expect(await body(recorded)).toEqual({
      ok: true,
      data: {
        reported: true,
        alreadyReported: false,
        alreadySuspended: false,
        reportCount: 1,
        threshold: 5,
        suspended: false,
        suspendedAt: null,
      },
    })
    expect(mocks.reportPublicVaultItem).toHaveBeenCalledWith({
      itemId: 'v1',
      reporterKey: 'reporter-key',
      reason: 'leak — details',
      reporterUserId: 'user-9',
    })

    mocks.rawAuthGetSession.mockRejectedValueOnce(new Error('session down'))
    mocks.reportPublicVaultItem.mockResolvedValueOnce({ status: 'suspended', reportCount: 5, threshold: 5, suspended: true, suspendedAt: 'now' })
    const suspended = await call('POST', reportPath('public/vault', 'v2'), {
      body: { reason: '   ', details: 42 },
      headers: { 'x-test-ip': '10.1.0.2' },
    })
    expect(await body(suspended)).toMatchObject({ ok: true, data: { reported: true, suspended: true, suspendedAt: 'now' } })
    expect(mocks.reportPublicVaultItem).toHaveBeenLastCalledWith({
      itemId: 'v2',
      reporterKey: 'reporter-key',
      reason: undefined,
      reporterUserId: null,
    })

    for (const [status, expected] of [
      ['already_reported', { reported: false, alreadyReported: true, alreadySuspended: false }],
      ['already_suspended', { reported: false, alreadyReported: false, alreadySuspended: true }],
    ] as const) {
      mocks.reportPublicVaultItem.mockResolvedValueOnce({
        status, reportCount: 2, threshold: 5, suspended: false, suspendedAt: null,
      })
      const response = await call('POST', reportPath('vault/public', `s-${status}`), {
        body: { details: ' only details ' },
        headers: { 'x-test-ip': `10.1.1.${Math.random()}` },
      })
      expect(await body(response)).toMatchObject({ ok: true, data: expected })
    }

    mocks.reportPublicVaultItem.mockResolvedValueOnce({ status: 'recorded', reportCount: 1, threshold: 5, suspended: false, suspendedAt: null })
    await call('POST', reportPath('vault/public', 'reason-only'), { body: { reason: 'only' }, headers: { 'x-test-ip': '10.1.1.5' } })
    expect(mocks.reportPublicVaultItem).toHaveBeenLastCalledWith(expect.objectContaining({ reason: 'only' }))

    mocks.reportPublicVaultItem.mockResolvedValueOnce({ status: 'not_found', reportCount: 0, threshold: 5, suspended: false, suspendedAt: null })
    const notFound = await call('POST', reportPath('vault/public', 'missing'), { body: {}, headers: { 'x-test-ip': '10.1.1.6' } })
    expect(notFound.status).toBe(404)
    expect(await body(notFound)).toEqual({
      ok: false,
      error: { code: 'not_found', message: 'Public secret not found or is not shared publicly' },
    })

    mocks.reportPublicVaultItem.mockResolvedValueOnce({ status: 'owner', reportCount: 0, threshold: 5, suspended: false, suspendedAt: null })
    const owner = await call('POST', reportPath('vault/public', 'owned'), { body: {}, headers: { 'x-test-ip': '10.1.1.7' } })
    expect(owner.status).toBe(400)
    expect(await body(owner)).toEqual({
      ok: false,
      error: { code: 'owner_cannot_report', message: 'This is your own item. Turn sharing off from your vault instead.' },
    })

    mocks.reportPublicVaultItem.mockRejectedValueOnce(new Error('report failed'))
    const error = await call('POST', reportPath('vault/public', 'err'), { body: {}, headers: { 'x-test-ip': '10.1.1.8' } })
    expect(error.status).toBe(500)

    // Mismatched paths do not enter the report branch.
    mocks.authenticate.mockResolvedValue(null)
    expect((await call('POST', 'vault/public/v1/not-report', { body: {} })).status).toBe(401)
    expect((await call('POST', 'vault/public/v1/extra', { body: {} })).status).toBe(401)
  })

  it('rate-limits public reports per IP and per target', async () => {
    for (let i = 0; i < 10; i += 1) {
      mocks.reportPublicVaultItem.mockResolvedValueOnce({ status: 'recorded', reportCount: 1, threshold: 5, suspended: false, suspendedAt: null })
      const response = await call('POST', `vault/public/ip-${i}/report`, {
        body: {},
        headers: { 'x-test-ip': '10.2.0.1' },
      })
      expect(response.status).toBe(200)
    }
    const limited = await call('POST', 'vault/public/final/report', {
      body: {},
      headers: { 'x-test-ip': '10.2.0.1' },
    })
    expect(limited.status).toBe(429)
    expect(await body(limited)).toMatchObject({
      ok: false,
      error: { code: 'rate_limited', message: 'Too many reports. Wait a few minutes and try again.' },
    })

    for (let i = 0; i < 20; i += 1) {
      mocks.reportPublicVaultItem.mockResolvedValueOnce({ status: 'recorded', reportCount: 1, threshold: 5, suspended: false, suspendedAt: null })
      const response = await call('POST', 'vault/public/targeted/report', {
        body: {},
        headers: { 'x-test-ip': `10.2.1.${i}` },
      })
      expect(response.status).toBe(200)
    }
    const targetLimited = await call('POST', 'vault/public/targeted/report', {
      body: {},
      headers: { 'x-test-ip': '10.2.1.200' },
    })
    expect(targetLimited.status).toBe(429)
    expect(await body(targetLimited)).toMatchObject({
      ok: false,
      error: { code: 'rate_limited', message: 'Too many reports for this item. Try again later.' },
    })

    // Invalid ids still bypass only the target key once per unique id.
    mocks.reportPublicVaultItem.mockResolvedValueOnce({ status: 'not_found', reportCount: 0, threshold: 5, suspended: false, suspendedAt: null })
    expect((await call('POST', 'public/vault/x/y/report', { body: {}, headers: { 'x-test-ip': '10.2.2.1' } })).status).toBe(404)
  })

  it('handles pairing request, verify, approve, exchange, and unknown routes', async () => {
    mocks.requestPairing.mockResolvedValueOnce({ userCode: 'AAAA-BBBB' })
    const requested = await call('POST', 'pairing/request', { body: { clientName: 'CLI' } })
    expect(requested.status).toBe(200)
    expect(await body(requested)).toEqual({ ok: true, data: { userCode: 'AAAA-BBBB' } })
    expect(mocks.requestPairing).toHaveBeenCalledWith({ clientName: 'CLI' }, 'https://kylrix.tech')
    mocks.requestPairing.mockRejectedValueOnce(new Error('bad pairing'))
    expect((await call('POST', 'pairing/request', { body: {} })).status).toBe(500)

    const noCode = await call('GET', 'pairing/verify')
    expect(noCode.status).toBe(400)
    expect(await body(noCode)).toEqual({ ok: false, error: { code: 'bad_request', message: 'Pairing code is required' } })

    mocks.lookupPairingByUserCode.mockResolvedValueOnce(null)
    const notFound = await call('GET', 'pairing/verify?code=ABCD')
    expect(await body(notFound)).toEqual({ ok: true, data: { found: false } })
    expect(mocks.lookupPairingByUserCode).toHaveBeenCalledWith('ABCD')

    mocks.lookupPairingByUserCode.mockResolvedValueOnce({ id: 'session-1' })
    const found = await call('GET', 'pairing/verify?code=ABCD')
    expect(await body(found)).toEqual({ ok: true, data: { found: true, session: { id: 'session-1' } } })
    mocks.lookupPairingByUserCode.mockRejectedValueOnce(new Error('boom'))
    expect((await call('GET', 'pairing/verify?code=ABCD')).status).toBe(500)

    const missingCode = await call('POST', 'pairing/approve', { body: {} })
    expect(missingCode.status).toBe(400)
    expect(await body(missingCode)).toEqual({ ok: false, error: { code: 'bad_request', message: 'userCode is required' } })

    mocks.betterAuthGetSession.mockRejectedValueOnce(new Error('no session'))
    const unauth = await call('POST', 'pairing/approve', { body: { userCode: 'ABCD' } })
    expect(unauth.status).toBe(401)
    expect(await body(unauth)).toMatchObject({ ok: false, error: { code: 'unauthorized' } })

    mocks.betterAuthGetSession.mockResolvedValueOnce({ user: { id: 'user-1' }, session: { id: 'sess-1' } })
    mocks.decidePairing.mockResolvedValueOnce({ ok: false, code: 'authorize_gate_required', error: 'gate' })
    const gate = await call('POST', 'pairing/approve', { body: { code: ' ABCD ', action: 'deny', grantedScopes: ['profile:read'] } })
    expect(gate.status).toBe(403)
    expect(await body(gate)).toEqual({ ok: false, error: { code: 'authorize_gate_required', message: 'gate' } })
    expect(mocks.decidePairing).toHaveBeenCalledWith({
      userCode: 'ABCD', userId: 'user-1', action: 'deny', grantedScopes: ['profile:read'], sessionId: 'sess-1',
    })

    mocks.betterAuthGetSession.mockResolvedValueOnce({ user: { id: 'user-1' }, session: { id: 'sess-1' } })
    mocks.decidePairing.mockResolvedValueOnce({ ok: false })
    const badApprove = await call('POST', 'pairing/approve', { body: { userCode: 'ABCD' } })
    expect(badApprove.status).toBe(400)
    expect(await body(badApprove)).toEqual({ ok: false, error: { code: 'pairing_failed', message: 'Pairing failed' } })

    mocks.betterAuthGetSession.mockResolvedValueOnce({ user: { id: 'user-1' }, session: { id: 'sess-1' } })
    mocks.decidePairing.mockResolvedValueOnce({ ok: false, code: 'custom', error: 'nope' })
    const customFail = await call('POST', 'pairing/approve', { body: { code: 'ABCD' } })
    expect(customFail.status).toBe(400)
    expect(await body(customFail)).toEqual({ ok: false, error: { code: 'custom', message: 'nope' } })

    mocks.betterAuthGetSession.mockResolvedValueOnce({ user: { id: 'user-1' }, session: { id: 'sess-1' } })
    mocks.decidePairing.mockResolvedValueOnce({ ok: true })
    const approved = await call('POST', 'pairing/approve', { body: { code: 'ABCD' } })
    expect(approved.status).toBe(200)
    expect(await body(approved)).toEqual({ ok: true, data: { ok: true } })
    expect(mocks.decidePairing).toHaveBeenLastCalledWith(expect.objectContaining({ action: 'approve' }))

    mocks.betterAuthGetSession.mockResolvedValueOnce(null)
    expect((await call('POST', 'pairing/approve', { body: { code: 'X' } })).status).toBe(401)
    mocks.betterAuthGetSession.mockResolvedValueOnce({ user: { id: '' }, session: { id: 's' } })
    expect((await call('POST', 'pairing/approve', { body: { code: 'X' } })).status).toBe(401)

    mocks.betterAuthGetSession.mockResolvedValueOnce({ user: { id: 'u' }, session: { id: 's' } })
    mocks.decidePairing.mockRejectedValueOnce(new Error('approve throw'))
    expect((await call('POST', 'pairing/approve', { body: { code: 'X' } })).status).toBe(500)

    mocks.exchangePairingDeviceCode.mockResolvedValueOnce({ status: 'authorization_pending' })
    const pending = await call('POST', 'pairing/exchange', { body: { device_code: 'dev' } })
    expect(pending.status).toBe(428)
    expect(await body(pending)).toEqual({
      ok: false,
      error: { code: 'authorization_pending', message: 'Authorization pending user approval' },
    })
    expect(mocks.exchangePairingDeviceCode).toHaveBeenCalledWith('dev')

    mocks.exchangePairingDeviceCode.mockResolvedValueOnce({ status: 'expired', error: 'expired' })
    const expired = await call('POST', 'pairing/exchange', { body: { deviceCode: 'dev2' } })
    expect(expired.status).toBe(400)
    expect(await body(expired)).toEqual({ ok: false, error: { code: 'expired_token', message: 'expired' } })

    mocks.exchangePairingDeviceCode.mockResolvedValueOnce({ status: 'access_denied', error: 'denied' })
    const denied = await call('POST', 'pairing/exchange', { body: { deviceCode: 'dev3' } })
    expect(denied.status).toBe(403)
    expect(await body(denied)).toEqual({ ok: false, error: { code: 'access_denied', message: 'denied' } })

    mocks.exchangePairingDeviceCode.mockResolvedValueOnce({ status: 'approved', token: 'tok', userId: 'u1', scopes: ['profile:read'] })
    const exchanged = await call('POST', 'pairing/exchange', { body: { deviceCode: 'dev4' } })
    expect(exchanged.status).toBe(200)
    expect(await body(exchanged)).toEqual({
      ok: true,
      data: { access_token: 'tok', token_type: 'Bearer', user_id: 'u1', scopes: ['profile:read'] },
    })
    mocks.exchangePairingDeviceCode.mockRejectedValueOnce(new Error('exchange failed'))
    expect((await call('POST', 'pairing/exchange', { body: {} })).status).toBe(500)

    expect((await call('GET', 'pairing/nope')).status).toBe(404)
    expect((await call('GET', 'pairing')).status).toBe(404)
    expect((await call('POST', 'pairing/unknown', { body: {} })).status).toBe(404)
  })

  it('serves public ideas under all path aliases and handles rate limiting and not found', async () => {
    for (const path of ['notes/public/i1', 'ideas/public/i1', 'public/notes/i1', 'public/ideas/i1']) {
      mocks.readPublicIdea.mockResolvedValueOnce({ id: 'i1' })
      const response = await call('GET', path, { headers: { 'x-test-ip': `10.3.0.${path.length}` } })
      expect(response.status).toBe(200)
      expect(await body(response)).toEqual({ ok: true, data: { id: 'i1' } })
    }
    expect(mocks.readPublicIdea).toHaveBeenCalledWith('i1')

    mocks.readPublicIdea.mockResolvedValueOnce(null)
    const missing = await call('GET', 'notes/public/missing', { headers: { 'x-test-ip': '10.3.1.1' } })
    expect(missing.status).toBe(404)
    expect(await body(missing)).toEqual({ ok: false, error: { code: 'not_found', message: 'Idea not found' } })

    // Non-matching public paths skip this block.
    mocks.authenticate.mockResolvedValue(null)
    expect((await call('GET', 'notes/public')).status).toBe(401)
    expect((await call('GET', 'public/unknown/i1')).status).toBe(401)
    expect((await call('POST', 'notes/public/i1', { body: {} })).status).toBe(401)

    const ip = '10.3.2.1'
    for (let i = 0; i < 60; i += 1) {
      mocks.readPublicIdea.mockResolvedValueOnce({ id: `i-${i}` })
      expect((await call('GET', `ideas/public/i-${i}`, { headers: { 'x-test-ip': ip } })).status).toBe(200)
    }
    const limited = await call('GET', 'ideas/public/final', { headers: { 'x-test-ip': ip } })
    expect(limited.status).toBe(429)
    expect(limited.headers.get('retry-after')).toBe('60')
    expect(await body(limited)).toMatchObject({
      ok: false,
      error: { code: 'rate_limited', message: 'Too many requests. Wait a few minutes and try again.' },
    })
  })

  it('rate-limits pairing requests and lookups with the shared public share bucket', async () => {
    const ip = '10.4.0.1'
    for (let i = 0; i < 60; i += 1) {
      mocks.requestPairing.mockResolvedValueOnce({ userCode: `C-${i}` })
      expect((await call('POST', 'pairing/request', { body: {}, headers: { 'x-test-ip': ip } })).status).toBe(200)
    }
    const limitedRequest = await call('POST', 'pairing/request', { body: {}, headers: { 'x-test-ip': ip } })
    expect(limitedRequest.status).toBe(429)
    expect(await body(limitedRequest)).toMatchObject({
      ok: false,
      error: { code: 'rate_limited', message: 'Too many pairing requests. Wait a few minutes and try again.' },
    })

    const ip2 = '10.4.0.2'
    for (let i = 0; i < 60; i += 1) {
      mocks.lookupPairingByUserCode.mockResolvedValueOnce(null)
      expect((await call('GET', `pairing/verify?code=C${i}`, { headers: { 'x-test-ip': ip2 } })).status).toBe(200)
    }
    const limitedVerify = await call('GET', 'pairing/verify?code=last', { headers: { 'x-test-ip': ip2 } })
    expect(limitedVerify.status).toBe(429)
    expect(await body(limitedVerify)).toMatchObject({
      ok: false,
      error: { code: 'rate_limited', message: 'Too many pairing lookups. Wait a minute and try again.' },
    })
  })

  it('returns 401 when authentication throws or is missing', async () => {
    mocks.authenticate.mockRejectedValueOnce(new Error('auth exploded'))
    const thrown = await call('GET', 'me')
    expect(thrown.status).toBe(500)
    mocks.authenticate.mockRejectedValueOnce(new mocks.ApiError(401, 'bad token'))
    expect((await call('GET', 'me')).status).toBe(401)
    mocks.authenticate.mockResolvedValueOnce(null)
    const missing = await call('GET', 'me')
    expect(missing.status).toBe(401)
    expect(await body(missing)).toEqual({ error: 'Missing or invalid token' })
  })
})

describe('v1 error response mapping', () => {
  it('maps TokenRateLimitError variants', async () => {
    mocks.api.apiProfile.mockRejectedValueOnce(new mocks.TokenRateLimitError('slow down', 'RATE_LIMITED', 30))
    const withRetry = await call('GET', 'me')
    expect(withRetry.status).toBe(429)
    expect(withRetry.headers.get('retry-after')).toBe('30')
    expect(await body(withRetry)).toEqual({ error: 'slow down', code: 'RATE_LIMITED' })

    mocks.api.apiProfile.mockRejectedValueOnce(new mocks.TokenRateLimitError('slow down'))
    const noRetry = await call('GET', 'me')
    expect(noRetry.status).toBe(429)
    expect(noRetry.headers.get('retry-after')).toBeNull()
  })

  it('maps ActorAuthError variants', async () => {
    mocks.api.apiProfile.mockRejectedValueOnce(new mocks.ActorAuthError('verify', 403, 'verify_required', 12))
    const withRetry = await call('GET', 'me')
    expect(withRetry.status).toBe(403)
    expect(withRetry.headers.get('retry-after')).toBe('12')
    expect(await body(withRetry)).toEqual({ error: 'verify', code: 'verify_required', retry_after_sec: 12 })

    mocks.api.apiProfile.mockRejectedValueOnce(new mocks.ActorAuthError('verify'))
    const noRetry = await call('GET', 'me')
    expect(noRetry.status).toBe(400)
    expect(noRetry.headers.get('retry-after')).toBeNull()
  })

  it('maps ApiError variants', async () => {
    mocks.api.apiProfile.mockRejectedValueOnce(new mocks.ApiError(422, 'bad', 'bad_input', 5))
    const full = await call('GET', 'me')
    expect(full.status).toBe(422)
    expect(full.headers.get('retry-after')).toBe('5')
    expect(await body(full)).toEqual({ error: 'bad', code: 'bad_input' })

    mocks.api.apiProfile.mockRejectedValueOnce(new mocks.ApiError(404, 'missing'))
    const bare = await call('GET', 'me')
    expect(bare.status).toBe(404)
    expect(bare.headers.get('retry-after')).toBeNull()
    expect(await body(bare)).toEqual({ error: 'missing' })
  })

  it('maps generic errors with codes, statuses, retry headers, and safe 500 bodies', async () => {
    mocks.api.apiProfile.mockRejectedValueOnce({ message: 'conflict', code: 'conflict_code', status: 409, retryAfter: 2.2 })
    const coded = await call('GET', 'me')
    expect(coded.status).toBe(409)
    expect(coded.headers.get('retry-after')).toBe('3')
    expect(await body(coded)).toEqual({ error: 'Something went wrong', code: 'conflict_code', retry_after_sec: 3 })

    mocks.api.apiProfile.mockRejectedValueOnce({ message: 'bad request', status: 400, retryAfter: 0 })
    const plain = await call('GET', 'me')
    expect(plain.status).toBe(400)
    expect(await body(plain)).toEqual({ error: 'Something went wrong' })

    mocks.api.apiProfile.mockRejectedValueOnce({ message: 'bad request', status: 400, retryAfter: '3' })
    expect((await call('GET', 'me')).status).toBe(400)

    mocks.api.apiProfile.mockRejectedValueOnce({ message: 'bad request', code: 42 })
    expect((await call('GET', 'me')).status).toBe(500)

    mocks.api.apiProfile.mockRejectedValueOnce('string failure')
    const strFail = await call('GET', 'me')
    expect(strFail.status).toBe(500)
    expect(await body(strFail)).toEqual({ error: 'Something went wrong' })

    mocks.api.apiProfile.mockRejectedValueOnce(new Error('boom'))
    const err500 = await call('GET', 'me')
    expect(err500.status).toBe(500)
    expect(await body(err500)).toEqual({ error: 'Something went wrong' })

    mocks.api.apiProfile.mockRejectedValueOnce({ status: 503 })
    expect((await call('GET', 'me')).status).toBe(503)

    mocks.api.apiProfile.mockRejectedValueOnce(null)
    expect((await call('GET', 'me')).status).toBe(500)
  })
})

describe('v1 authenticated core resources', () => {
  it('serves profile, agent guide, export, tools, objects, and identities', async () => {
    mocks.api.apiProfile.mockResolvedValueOnce({ id: 'user-1' })
    const me = await call('GET', 'me')
    expect(me.status).toBe(200)
    expect(await body(me)).toEqual({ id: 'user-1' })
    expect(mocks.api.apiProfile).toHaveBeenCalledWith('user-1', expect.objectContaining({ userId: 'user-1' }))
    expect((await call('POST', 'me', { body: {} })).status).toBe(404)

    const guide = await call('GET', 'agent/guide?workspaceId=w1&repo=r1&existingVersion=v1')
    expect(guide.status).toBe(200)
    expect(mocks.api.apiGetAgentGuide).toHaveBeenCalledWith({ workspaceId: 'w1', repo: 'r1', existingVersion: 'v1' })
    expect((await call('POST', 'agent/guide', { body: {} })).status).toBe(404)
    expect((await call('GET', 'agent/other')).status).toBe(404)

    for (const resource of ['export', 'export-data']) {
      mocks.exportAccountDataForUser.mockResolvedValue({ account: resource })
      const get = await call('GET', resource)
      expect(get.status).toBe(200)
      expect(await body(get)).toEqual({ account: resource })
      const post = await call('POST', resource, { body: { reason: 'x' } })
      expect(post.status).toBe(200)
    }
    expect(mocks.exportAccountDataForUser).toHaveBeenCalledWith('user-1')
    expect((await call('PATCH', 'export', { body: {} })).status).toBe(404)
    expect((await call('GET', 'export/extra')).status).toBe(404)
    expect((await call('POST', 'export-data/extra', { body: {} })).status).toBe(404)

    const tools = await call('GET', 'tools')
    expect(tools.status).toBe(410)
    expect(await body(tools)).toMatchObject({ ok: false, error: { code: 'gone' } })
    expect((await call('POST', 'tools', { body: {} })).status).toBe(410)
    expect((await call('GET', 'tools/extra')).status).toBe(410)

    for (const query of ['', '?limit=5', '?limit=0', '?limit=abc', '?limit=-1&workspaceId=w1']) {
      mocks.api.apiListObjects.mockResolvedValueOnce([{ id: 'o1' }])
      const response = await call('GET', `objects${query}`)
      expect(response.status).toBe(200)
      expect(await body(response)).toEqual([{ id: 'o1' }])
    }
    expect(mocks.api.apiListObjects).toHaveBeenNthCalledWith(1, 'user-1', { limit: undefined, workspaceId: null })
    expect(mocks.api.apiListObjects).toHaveBeenNthCalledWith(2, 'user-1', { limit: 5, workspaceId: null })
    expect(mocks.api.apiListObjects).toHaveBeenNthCalledWith(5, 'user-1', { limit: undefined, workspaceId: 'w1' })
    expect((await call('POST', 'objects', { body: {} })).status).toBe(404)
    expect((await call('GET', 'objects/o1')).status).toBe(404)

    const identities = await call('GET', 'identities')
    expect(identities.status).toBe(200)
    expect(mocks.api.apiListIdentities).toHaveBeenCalledWith('user-1')
    expect((await call('GET', 'identities/extra')).status).toBe(404)
    expect((await call('POST', 'identities', { body: {} })).status).toBe(404)
  })

  it('serves billing status, coins, checkout variants, coupons, and coupon aliases', async () => {
    const status = await call('GET', 'billing/status')
    expect(status.status).toBe(200)
    expect(mocks.api.apiBillingStatus).toHaveBeenCalledWith('user-1')
    const coins = await call('GET', 'billing/coins')
    expect(coins.status).toBe(200)
    expect(mocks.api.apiListBillingCoins).toHaveBeenCalled()

    mocks.startCheckoutForUser.mockResolvedValueOnce({
      url: 'https://pay',
      data: {
        planId: 'pro',
        method: 'card',
        months: 12,
        seats: 5,
        countryCode: 'NG',
        couponId: 'SAVE',
        giftRecipientId: 'g1',
        giftRecipientName: 'Gift',
        giftMessage: 'Enjoy',
      },
    })
    const checkout = await call('POST', 'billing/checkout', {
      body: {
        planId: 'pro', method: 'card', months: 12, seats: 5,
        countryCode: ' NG ', couponId: ' SAVE ', giftRecipientId: ' g1 ',
        giftRecipientName: ' Gift ', giftMessage: ' Enjoy ',
      },
    })
    expect(checkout.status).toBe(200)
    expect(await body(checkout)).toEqual({ url: 'https://pay', data: expect.objectContaining({ planId: 'pro' }) })
    expect(mocks.startCheckoutForUser).toHaveBeenCalledWith({ id: 'user-1', email: 'user@example.com' }, {
      planId: 'pro',
      method: 'card',
      months: 12,
      seats: 5,
      countryCode: 'NG',
      couponId: 'SAVE',
      giftRecipientId: 'g1',
      giftRecipientName: 'Gift',
      giftMessage: 'Enjoy',
    })

    const pay = await call('POST', 'billing/pay', { body: {} })
    expect(pay.status).toBe(200)
    expect(mocks.startCheckoutForUser).toHaveBeenLastCalledWith({ id: 'user-1', email: 'user@example.com' }, {
      planId: '',
      method: '',
      months: null,
      seats: null,
      countryCode: 'US',
      couponId: null,
      giftRecipientId: null,
      giftRecipientName: null,
      giftMessage: null,
    })

    const payNonStrings = await call('POST', 'billing/pay', {
      body: { months: '12', seats: '5', countryCode: 5, couponId: '   ', giftRecipientId: 1, giftRecipientName: '', giftMessage: null },
    })
    expect(payNonStrings.status).toBe(200)
    expect(mocks.startCheckoutForUser).toHaveBeenLastCalledWith(expect.anything(), {
      planId: '',
      method: '',
      months: null,
      seats: null,
      countryCode: 'US',
      couponId: null,
      giftRecipientId: null,
      giftRecipientName: null,
      giftMessage: null,
    })

    mocks.resolveBillingEmail.mockResolvedValueOnce(null)
    const noEmail = await call('POST', 'billing/checkout', { body: {} })
    expect(noEmail.status).toBe(400)
    expect(await body(noEmail)).toEqual({ error: 'Account email missing' })
    expect((await call('POST', 'billing/status', { body: {} })).status).toBe(404)
    expect((await call('GET', 'billing/checkout')).status).toBe(404)

    for (const action of ['coupon', 'claim', 'redeem']) {
      mocks.claimCouponForUser.mockResolvedValueOnce({ discounted: action })
      const response = await call('POST', `billing/${action}`, { body: { couponId: 'SAVE' } })
      expect(response.status).toBe(200)
      expect(await body(response)).toEqual({ discounted: action })
    }
    expect(mocks.claimCouponForUser).toHaveBeenLastCalledWith('user-1', 'SAVE')
    await call('POST', 'billing/coupon', { body: {} })
    expect(mocks.claimCouponForUser).toHaveBeenLastCalledWith('user-1', '')
    expect((await call('GET', 'billing/coupon')).status).toBe(404)
  })

  it('serves sync, admin, and security endpoints with all method branches', async () => {
    mocks.api.apiSyncAccount.mockResolvedValueOnce({ synced: true })
    const account = await call('POST', 'sync/account', { body: { cursor: 'c1' } })
    expect(account.status).toBe(200)
    expect(mocks.api.apiSyncAccount).toHaveBeenCalledWith('user-1', { cursor: 'c1' })
    expect((await call('GET', 'sync/account')).status).toBe(404)

    mocks.api.apiSyncHandshake.mockResolvedValue({ handshake: true })
    for (const [method, path] of [['GET', 'sync'], ['POST', 'sync'], ['GET', 'sync/handshake'], ['POST', 'sync/handshake']] as const) {
      const response = await call(method, path, method === 'POST' ? { body: {} } : {})
      expect(response.status).toBe(200)
      expect(await body(response)).toEqual({ handshake: true })
    }
    expect(mocks.api.apiSyncHandshake).toHaveBeenLastCalledWith('user-1', 'pat-1')
    expect((await call('GET', 'sync/other')).status).toBe(404)
    expect((await call('PATCH', 'sync/handshake', { body: {} })).status).toBe(404)

    mocks.listAdminAuditLogsForUser.mockResolvedValueOnce({ logs: [{ id: 'a1' }] })
    const audit = await call('GET', 'admin/audit?limit=10&actor=x')
    expect(audit.status).toBe(200)
    expect(mocks.listAdminAuditLogsForUser).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 'user-1' }),
      { limit: '10', actor: 'x' },
      { source: 'api' },
    )
    const auditLogs = await call('GET', 'admin/audit-logs')
    expect(auditLogs.status).toBe(200)
    expect(mocks.listAdminAuditLogsForUser).toHaveBeenLastCalledWith(expect.anything(), {}, { source: 'api' })
    expect((await call('POST', 'admin/audit', { body: {} })).status).toBe(404)
    expect((await call('GET', 'admin/audit/extra')).status).toBe(404)
    expect((await call('GET', 'admin/audit-logs/extra')).status).toBe(404)

    const adminCases = [
      ['GET', 'admin/stats', undefined, 'stats', null],
      ['POST', 'admin/users', { q: 'a' }, 'users.list', { q: 'a' }],
      ['GET', 'admin/coupons', undefined, 'coupons.list', null],
      ['POST', 'admin/coupons', { code: 'X' }, 'coupons.create', { code: 'X' }],
      ['DELETE', 'admin/coupons/c1', undefined, 'coupons.delete', { couponId: 'c1' }],
      ['POST', 'admin/coupons/c1/revoke', undefined, 'coupons.revoke', { couponId: 'c1' }],
      ['POST', 'admin/emails', { to: 'a@b.com' }, 'emails.send', { to: 'a@b.com' }],
      ['GET', 'admin/seal-key', undefined, 'seal.status', null],
      ['GET', 'admin/billing?range=30d', undefined, 'billing.overview', { range: '30d' }],
      ['POST', 'admin/billing', { range: '7d' }, 'billing.overview', { range: '7d' }],
      ['POST', 'admin/exports', { kind: 'x' }, 'exports.generate', { kind: 'x' }],
      ['POST', 'admin/documents', { kind: 'x' }, 'documents.generate', { kind: 'x' }],
      ['POST', 'admin/ai', { prompt: 'x' }, 'ai.analyze', { prompt: 'x' }],
    ] as const
    for (const [method, path, payload, operation, input] of adminCases) {
      mocks.runAdminOperation.mockResolvedValueOnce({ operation })
      const response = await call(method, path, payload === undefined ? {} : { body: payload })
      expect(response.status).toBe(200)
      expect(await body(response)).toEqual({ operation })
      expect(mocks.runAdminOperation).toHaveBeenLastCalledWith(
        expect.objectContaining({ userId: 'user-1' }),
        operation,
        input,
        { source: 'api', path: `/api/v1/${path.split('?')[0]}`, method },
      )
    }
    expect((await call('POST', 'admin/stats', { body: {} })).status).toBe(404)
    expect((await call('GET', 'admin/users')).status).toBe(404)
    expect((await call('PATCH', 'admin/coupons', { body: {} })).status).toBe(404)
    expect((await call('PATCH', 'admin/coupons/c1', { body: {} })).status).toBe(404)
    expect((await call('DELETE', 'admin/coupons/c1/extra')).status).toBe(404)
    expect((await call('POST', 'admin/coupons/c1/revoke/extra', { body: {} })).status).toBe(404)
    expect((await call('POST', 'admin/emails/extra', { body: {} })).status).toBe(404)
    expect((await call('POST', 'admin/seal-key', { body: {} })).status).toBe(404)
    expect((await call('PATCH', 'admin/billing', { body: {} })).status).toBe(404)
    expect((await call('POST', 'admin/exports/extra', { body: {} })).status).toBe(404)
    expect((await call('POST', 'admin/documents/extra', { body: {} })).status).toBe(404)
    expect((await call('POST', 'admin/ai/extra', { body: {} })).status).toBe(404)

    mocks.apiGetSecurityManager.mockResolvedValueOnce({ findings: ['f'] })
    const security = await call('GET', 'security')
    expect(security.status).toBe(200)
    expect(mocks.apiGetSecurityManager).toHaveBeenCalledWith('user-1')
    const scan = await call('POST', 'security/scan')
    expect(scan.status).toBe(200)
    expect(mocks.apiScanTokenActivity).toHaveBeenCalledWith('user-1')
    expect((await call('GET', 'security/scan')).status).toBe(404)
    expect((await call('POST', 'security', { body: {} })).status).toBe(404)

    const tokenActions = [
      ['DELETE', 'security/tokens/t1', undefined, mocks.apiRevokeTokenRemote, {}],
      ['POST', 'security/tokens/t1/report-leak', { note: 'x' }, mocks.apiReportTokenLeak, { note: 'x' }],
      ['POST', 'security/tokens/t1/restrict', { scopes: [] }, mocks.apiRestrictTokenScopes, { scopes: [] }],
      ['POST', 'security/tokens/t1/revoke', { reason: 'x' }, mocks.apiRevokeTokenRemote, { reason: 'x' }],
    ] as const
    for (const [method, path, payload, fn, expectedBody] of tokenActions) {
      fn.mockResolvedValueOnce({ done: path })
      const response = await call(method, path, payload ? { body: payload } : {})
      expect(response.status).toBe(200)
      expect(fn).toHaveBeenLastCalledWith('user-1', 't1', expectedBody)
    }
    expect((await call('GET', 'security/tokens/t1')).status).toBe(404)
    expect((await call('POST', 'security/tokens/t1/other', { body: {} })).status).toBe(404)
    expect((await call('GET', 'security/tokens')).status).toBe(404)
    expect((await call('POST', 'security/other', { body: {} })).status).toBe(404)
    expect((await call('GET', 'security/other')).status).toBe(404)
  })

  it('enforces token scope checks and bound-token errors', async () => {
    const limited = baseAuth()
    limited.scopes = []
    mocks.authState.current = limited
    const denied = await call('GET', 'me')
    expect(denied.status).toBe(403)
    expect(await body(denied)).toEqual({ error: 'This token lacks the profile:read permission' })

    mocks.authState.current = baseAuth()
    mocks.assertBoundTokenRequest.mockRejectedValueOnce(new mocks.ApiError(403, 'bound token mismatch'))
    const bound = await call('GET', 'me')
    expect(bound.status).toBe(403)
    expect(await body(bound)).toEqual({ error: 'bound token mismatch' })
  })
})

describe('v1 collaboration, workspace, and content resources', () => {
  it('serves collaborator token CRUD, collaborator sharing, and response errors', async () => {
    mocks.apiListCollaboratorTokens.mockResolvedValueOnce([{ id: 'ct-1' }])
    const list = await call('GET', 'collaborators/tokens?resourceType=idea&resourceId=i1')
    expect(list.status).toBe(200)
    expect(await body(list)).toEqual([{ id: 'ct-1' }])
    expect(mocks.apiListCollaboratorTokens).toHaveBeenCalledWith('user-1', { resourceType: 'idea', resourceId: 'i1' })

    const listBlank = await call('GET', 'collaborators/tokens')
    expect(listBlank.status).toBe(200)
    expect(mocks.apiListCollaboratorTokens).toHaveBeenLastCalledWith('user-1', { resourceType: null, resourceId: null })

    const created = await call('POST', 'collaborators/tokens', { body: { resourceType: 'idea' } })
    expect(created.status).toBe(201)
    expect(mocks.apiCreateCollaboratorToken).toHaveBeenCalledWith('user-1', { resourceType: 'idea' }, { source: 'api' })

    const got = await call('GET', 'collaborators/tokens/ct-1')
    expect(got.status).toBe(200)
    expect(mocks.apiGetCollaboratorToken).toHaveBeenCalledWith('user-1', 'ct-1')

    for (const method of ['PATCH', 'POST'] as const) {
      mocks.apiUpdateCollaboratorToken.mockResolvedValueOnce({ updated: method })
      const response = await call(method, 'collaborators/tokens/ct-1', { body: { label: method } })
      expect(response.status).toBe(200)
      expect(mocks.apiUpdateCollaboratorToken).toHaveBeenLastCalledWith('user-1', 'ct-1', { label: method }, { source: 'api' })
    }

    const removed = await call('DELETE', 'collaborators/tokens/ct-1')
    expect(removed.status).toBe(200)
    expect(mocks.apiRevokeCollaboratorToken).toHaveBeenCalledWith('user-1', 'ct-1', { source: 'api' })

    // Unsupported methods and extra segments fall through.
    expect((await call('POST', 'collaborators/tokens', { body: {} })).status).toBe(201)
    expect((await call('DELETE', 'collaborators/tokens')).status).toBe(404)
    expect((await call('GET', 'collaborators/tokens/ct-1/extra')).status).toBe(404)
    expect((await call('POST', 'collaborators/tokens/ct-1/extra', { body: {} })).status).toBe(404)

    mocks.api.apiListResourceCollaborators.mockResolvedValueOnce({ collaborators: [] })
    const resourceCollabs = await call('GET', 'collaborators?resourceType=idea&resourceId=i1')
    expect(resourceCollabs.status).toBe(200)
    expect(mocks.api.apiListResourceCollaborators).toHaveBeenCalledWith('user-1', 'idea', 'i1')
    mocks.api.apiListSharedWithMe.mockResolvedValueOnce({ shared: [] })
    const shared = await call('GET', 'collaborators')
    expect(shared.status).toBe(200)
    expect(mocks.api.apiListSharedWithMe).toHaveBeenCalledWith('user-1')
    expect((await call('GET', 'collaborators?resourceType=idea')).status).toBe(200)
    expect(mocks.api.apiListSharedWithMe).toHaveBeenCalledTimes(2)

    const invited = await call('POST', 'collaborators', { body: { email: 'x@y.com' } })
    expect(invited.status).toBe(201)
    expect(mocks.api.apiInviteCollaborator).toHaveBeenCalledWith('user-1', { email: 'x@y.com' })
    await call('PATCH', 'collaborators', { body: { id: 'inv' } })
    expect(mocks.api.apiRespondCollaborator).toHaveBeenCalledWith('user-1', { id: 'inv' })
    await call('DELETE', 'collaborators', { body: { id: 'inv' } })
    expect(mocks.api.apiRemoveCollaborator).toHaveBeenCalledWith('user-1', { id: 'inv' })
    expect((await call('POST', 'collaborators', { body: {'x':1} })).status).toBe(201)
  })

  it('serves workspace CRUD, object attach, collaborator, invite, and alias branches', async () => {
    mocks.api.apiListWorkspaces.mockResolvedValueOnce([{ id: 'w1' }])
    const list = await call('GET', 'workspaces')
    expect(list.status).toBe(200)
    expect(mocks.api.apiListWorkspaces).toHaveBeenCalledWith('user-1')
    const created = await call('POST', 'workspaces', { body: { name: 'W' } })
    expect(created.status).toBe(201)
    expect(mocks.api.apiCreateWorkspace).toHaveBeenCalledWith('user-1', { name: 'W' })

    for (const segment of ['objects', 'attach']) {
      mocks.api.apiAttachWorkspaceObject.mockResolvedValueOnce({ attached: segment })
      const response = await call('POST', `workspaces/w1/${segment}`, { body: { kind: 'idea', id: 'i1' } })
      expect(response.status).toBe(201)
      expect(await body(response)).toEqual({ attached: segment })
    }
    expect(mocks.api.apiAttachWorkspaceObject).toHaveBeenLastCalledWith('user-1', 'w1', { kind: 'idea', id: 'i1' })
    expect((await call('GET', 'workspaces/w1/objects')).status).toBe(404)
    expect((await call('POST', 'workspaces/w1/objects/extra', { body: {} })).status).toBe(404)
    expect((await call('POST', 'workspaces/w1/attach/extra', { body: {} })).status).toBe(404)

    mocks.api.apiListWorkspaceCollaborators.mockResolvedValueOnce({ collaborators: [] })
    const collabList = await call('GET', 'workspaces/w1/collaborators')
    expect(collabList.status).toBe(200)
    expect(mocks.api.apiListWorkspaceCollaborators).toHaveBeenCalledWith('user-1', 'w1')
    const collabAdd = await call('POST', 'workspaces/w1/collaborators', { body: { email: 'c@d.com' } })
    expect(collabAdd.status).toBe(201)
    expect(mocks.api.apiAddWorkspaceCollaborator).toHaveBeenCalledWith('user-1', 'w1', { email: 'c@d.com' })
    for (const method of ['PATCH', 'POST'] as const) {
      mocks.api.apiUpdateWorkspaceCollaborator.mockResolvedValueOnce({ updated: method })
      const response = await call(method, 'workspaces/w1/collaborators/u2', { body: { role: 'editor' } })
      expect(response.status).toBe(200)
      expect(mocks.api.apiUpdateWorkspaceCollaborator).toHaveBeenLastCalledWith('user-1', 'w1', 'u2', { role: 'editor' })
    }
    const collabRemove = await call('DELETE', 'workspaces/w1/collaborators/u2')
    expect(collabRemove.status).toBe(200)
    expect(mocks.api.apiRemoveWorkspaceCollaborator).toHaveBeenCalledWith('user-1', 'w1', 'u2')
    expect((await call('GET', 'workspaces/w1/collaborators/u2')).status).toBe(404)
    expect((await call('DELETE', 'workspaces/w1/collaborators')).status).toBe(404)

    mocks.api.apiListWorkspaceInvites.mockResolvedValueOnce([{ id: 'inv1' }])
    const inviteList = await call('GET', 'workspaces/w1/invites')
    expect(inviteList.status).toBe(200)
    expect(mocks.api.apiListWorkspaceInvites).toHaveBeenCalledWith('user-1', 'w1', expect.objectContaining({ userId: 'user-1' }))
    mocks.api.apiCreateWorkspaceInvite.mockResolvedValueOnce({ id: 'inv-new', reused: false })
    const inviteCreate = await call('POST', 'workspaces/w1/invites', { body: { email: 'e@f.com' } })
    expect(inviteCreate.status).toBe(201)
    mocks.api.apiCreateWorkspaceInvite.mockResolvedValueOnce({ id: 'inv-reused', reused: true })
    const inviteReuse = await call('POST', 'workspaces/w1/invites', { body: { email: 'e@f.com' } })
    expect(inviteReuse.status).toBe(200)
    for (const method of ['PATCH', 'POST'] as const) {
      mocks.api.apiUpdateWorkspaceInvite.mockResolvedValueOnce({ updated: method })
      const response = await call(method, 'workspaces/w1/invites/inv%201', { body: { role: 'viewer' } })
      expect(response.status).toBe(200)
      expect(mocks.api.apiUpdateWorkspaceInvite).toHaveBeenLastCalledWith(
        'user-1', 'w1', 'inv 1', { role: 'viewer' }, expect.objectContaining({ userId: 'user-1' }),
      )
    }
    const inviteRevoke = await call('DELETE', 'workspaces/w1/invites/inv1')
    expect(inviteRevoke.status).toBe(200)
    expect(mocks.api.apiRevokeWorkspaceInvite).toHaveBeenCalledWith('user-1', 'w1', 'inv1', expect.objectContaining({ userId: 'user-1' }))
    expect((await call('GET', 'workspaces/w1/invites/inv1')).status).toBe(404)
    expect((await call('DELETE', 'workspaces/w1/invites')).status).toBe(404)

    mocks.api.apiGetWorkspace.mockResolvedValueOnce({ id: 'w1' })
    const got = await call('GET', 'workspaces/w1')
    expect(got.status).toBe(200)
    expect(mocks.api.apiGetWorkspace).toHaveBeenCalledWith('user-1', 'w1', expect.objectContaining({ userId: 'user-1' }))
    await call('PATCH', 'workspaces/w1', { body: { name: 'Renamed' } })
    expect(mocks.api.apiUpdateWorkspace).toHaveBeenCalledWith('user-1', 'w1', { name: 'Renamed' }, expect.objectContaining({ userId: 'user-1' }))
    const deleted = await call('DELETE', 'workspaces/w1')
    expect(deleted.status).toBe(200)
    expect(mocks.api.apiDeleteWorkspace).toHaveBeenCalledWith('user-1', 'w1')
    expect((await call('POST', 'workspaces/w1', { body: {} })).status).toBe(404)
    expect((await call('GET', 'workspaces/w1/unknown')).status).toBe(404)
    expect((await call('POST', 'workspaces/w1/unknown', { body: {} })).status).toBe(404)

    // Projects alias follows the same block.
    mocks.api.apiListWorkspaces.mockResolvedValueOnce([{ id: 'p1' }])
    const projects = await call('GET', 'projects')
    expect(projects.status).toBe(200)
    expect(await body(projects)).toEqual([{ id: 'p1' }])
  })

  it('serves threads, tags, and search endpoints', async () => {
    for (const query of ['', '?limit=10', '?limit=0', '?limit=oops&parentKind=idea&parentId=i1']) {
      mocks.api.apiListThreads.mockResolvedValueOnce([{ id: 't1' }])
      const response = await call('GET', `threads${query}`)
      expect(response.status).toBe(200)
      expect(await body(response)).toEqual([{ id: 't1' }])
    }
    expect(mocks.api.apiListThreads).toHaveBeenNthCalledWith(1, 'user-1', { limit: undefined, parentKind: null, parentId: null })
    expect(mocks.api.apiListThreads).toHaveBeenNthCalledWith(2, 'user-1', { limit: 10, parentKind: null, parentId: null })
    expect(mocks.api.apiListThreads).toHaveBeenNthCalledWith(4, 'user-1', { limit: undefined, parentKind: 'idea', parentId: 'i1' })

    const ensured = await call('POST', 'threads', { body: { parentKind: 'idea', parentId: 'i1' } })
    expect(ensured.status).toBe(200)
    expect(mocks.api.apiEnsureThread).toHaveBeenCalledWith('user-1', { parentKind: 'idea', parentId: 'i1' })

    const thread = await call('GET', 'threads/t1')
    expect(thread.status).toBe(200)
    expect(mocks.api.apiGetThread).toHaveBeenCalledWith('user-1', 't1')

    for (const query of ['', '?limit=5', '?limit=-1', '?limit=x']) {
      mocks.api.apiListThreadMessages.mockResolvedValueOnce([{ id: 'm1' }])
      const response = await call('GET', `threads/t1/messages${query}`)
      expect(response.status).toBe(200)
    }
    expect(mocks.api.apiListThreadMessages).toHaveBeenNthCalledWith(1, 'user-1', 't1', 100)
    expect(mocks.api.apiListThreadMessages).toHaveBeenNthCalledWith(2, 'user-1', 't1', 5)

    const sent = await call('POST', 'threads/t1/messages', { body: { text: 'hi' } })
    expect(sent.status).toBe(201)
    expect(mocks.api.apiSendThreadMessage).toHaveBeenCalledWith('user-1', 't1', { text: 'hi' })
    expect((await call('DELETE', 'threads',)).status).toBe(404)
    expect((await call('DELETE', 'threads/t1')).status).toBe(404)
    expect((await call('GET', 'threads/t1/unknown')).status).toBe(404)
    expect((await call('POST', 'threads/t1/unknown', { body: {} })).status).toBe(404)
    expect((await call('GET', 'threads/t1/messages/extra')).status).toBe(200)

    const tags = await call('GET', 'tags')
    expect(tags.status).toBe(200)
    expect(mocks.api.apiListTags).toHaveBeenCalledWith('user-1')
    const tagCreated = await call('POST', 'tags', { body: { name: 'x' } })
    expect(tagCreated.status).toBe(201)
    expect(mocks.api.apiCreateTag).toHaveBeenCalledWith('user-1', { name: 'x' })
    const tagDeleted = await call('DELETE', 'tags/t1')
    expect(tagDeleted.status).toBe(200)
    expect(mocks.api.apiDeleteTag).toHaveBeenCalledWith('user-1', 't1')
    expect((await call('DELETE', 'tags')).status).toBe(404)
    expect((await call('PATCH', 'tags/t1', { body: {} })).status).toBe(404)

    mocks.api.apiSearch.mockResolvedValueOnce({ results: [] })
    const search = await call('GET', 'search?q=hello')
    expect(search.status).toBe(200)
    expect(mocks.api.apiSearch).toHaveBeenCalledWith('user-1', 'hello')
    await call('GET', 'search')
    expect(mocks.api.apiSearch).toHaveBeenLastCalledWith('user-1', '')
    expect((await call('POST', 'search', { body: {} })).status).toBe(404)
  })

  it('serves ideas/notes and goals CRUD with filter and limit branches', async () => {
    for (const query of ['', '?limit=7', '?limit=0', '?limit=-3&workspaceId=w1']) {
      mocks.api.apiListIdeas.mockResolvedValueOnce([{ id: 'i1' }])
      const response = await call('GET', `ideas${query}`)
      expect(response.status).toBe(200)
    }
    expect(mocks.api.apiListIdeas).toHaveBeenNthCalledWith(1, 'user-1', { workspaceId: null, limit: undefined })
    expect(mocks.api.apiListIdeas).toHaveBeenNthCalledWith(2, 'user-1', { workspaceId: null, limit: 7 })
    expect(mocks.api.apiListIdeas).toHaveBeenNthCalledWith(4, 'user-1', { workspaceId: 'w1', limit: undefined })

    const noteList = await call('GET', 'notes?limit=3')
    expect(noteList.status).toBe(200)
    expect(mocks.api.apiListIdeas).toHaveBeenLastCalledWith('user-1', { workspaceId: null, limit: 3 })

    const created = await call('POST', 'ideas', { body: { title: 'T' } })
    expect(created.status).toBe(201)
    expect(mocks.api.apiCreateIdea).toHaveBeenCalledWith('user-1', { title: 'T' })
    await call('POST', 'notes', { body: { title: 'N' } })
    expect(mocks.api.apiCreateIdea).toHaveBeenLastCalledWith('user-1', { title: 'N' })
    const idea = await call('GET', 'ideas/i1')
    expect(idea.status).toBe(200)
    expect(mocks.api.apiGetIdea).toHaveBeenCalledWith('user-1', 'i1', expect.objectContaining({ userId: 'user-1' }))
    await call('PATCH', 'ideas/i1', { body: { title: 'T2' } })
    expect(mocks.api.apiUpdateIdea).toHaveBeenCalledWith('user-1', 'i1', { title: 'T2' }, 'api', expect.objectContaining({ userId: 'user-1' }))
    await call('DELETE', 'ideas/i1')
    expect(mocks.api.apiDeleteIdea).toHaveBeenCalledWith('user-1', 'i1', 'api', expect.objectContaining({ userId: 'user-1' }))
    expect((await call('PATCH', 'ideas', { body: {} })).status).toBe(404)
    expect((await call('DELETE', 'ideas',)).status).toBe(404)

    for (const query of ['', '?limit=4&workspaceId=w1&status=done', '?limit=0']) {
      mocks.api.apiListGoals.mockResolvedValueOnce([{ id: 'g1' }])
      const response = await call('GET', `goals${query}`)
      expect(response.status).toBe(200)
    }
    expect(mocks.api.apiListGoals).toHaveBeenNthCalledWith(1, 'user-1', { workspaceId: null, status: undefined, limit: undefined })
    expect(mocks.api.apiListGoals).toHaveBeenNthCalledWith(2, 'user-1', { workspaceId: 'w1', status: 'done', limit: 4 })
    const goalCreated = await call('POST', 'goals', { body: { title: 'G' } })
    expect(goalCreated.status).toBe(201)
    expect(mocks.api.apiCreateGoal).toHaveBeenCalledWith('user-1', { title: 'G' })
    await call('GET', 'goals/g1')
    expect(mocks.api.apiGetGoal).toHaveBeenCalledWith('user-1', 'g1', expect.objectContaining({ userId: 'user-1' }))
    await call('PATCH', 'goals/g1', { body: { status: 'done' } })
    expect(mocks.api.apiUpdateGoal).toHaveBeenCalledWith('user-1', 'g1', { status: 'done' }, 'api', expect.objectContaining({ userId: 'user-1' }))
    await call('DELETE', 'goals/g1')
    expect(mocks.api.apiDeleteGoal).toHaveBeenCalledWith('user-1', 'g1', 'api', expect.objectContaining({ userId: 'user-1' }))
    expect((await call('PATCH', 'goals', { body: {} })).status).toBe(404)
    expect((await call('DELETE', 'goals',)).status).toBe(404)
  })

  it('serves chats and forms endpoints with nested branches', async () => {
    for (const query of ['', '?limit=2', '?limit=0', '?limit=bad']) {
      mocks.api.apiListChats.mockResolvedValueOnce([{ id: 'c1' }])
      const response = await call('GET', `chats${query}`)
      expect(response.status).toBe(200)
    }
    expect(mocks.api.apiListChats).toHaveBeenNthCalledWith(1, 'user-1', { limit: undefined })
    expect(mocks.api.apiListChats).toHaveBeenNthCalledWith(2, 'user-1', { limit: 2 })

    const created = await call('POST', 'chats', { body: { title: 'C' } })
    expect(created.status).toBe(201)
    expect(mocks.api.apiCreateChat).toHaveBeenCalledWith('user-1', { title: 'C' })
    await call('GET', 'chats/c1')
    expect(mocks.api.apiGetChat).toHaveBeenCalledWith('user-1', 'c1')

    for (const query of ['', '?channelId=general&limit=5', '?limit=0', '?limit=x']) {
      mocks.api.apiListChatMessages.mockResolvedValueOnce([])
      const response = await call('GET', `chats/c1/messages${query}`)
      expect(response.status).toBe(200)
    }
    expect(mocks.api.apiListChatMessages).toHaveBeenNthCalledWith(1, 'user-1', 'c1', undefined, undefined)
    expect(mocks.api.apiListChatMessages).toHaveBeenNthCalledWith(2, 'user-1', 'c1', 'general', 5)
    const sent = await call('POST', 'chats/c1/messages', { body: { text: 'hi' } })
    expect(sent.status).toBe(201)
    expect(mocks.api.apiSendChatMessage).toHaveBeenCalledWith('user-1', 'c1', { text: 'hi' })

    await call('GET', 'chats/c1/channels')
    expect(mocks.api.apiListChatChannels).toHaveBeenCalledWith('user-1', 'c1')
    const channel = await call('POST', 'chats/c1/channels', { body: { name: 'general' } })
    expect(channel.status).toBe(201)
    expect(mocks.api.apiCreateChatChannel).toHaveBeenCalledWith('user-1', 'c1', { name: 'general' })
    await call('PATCH', 'chats/c1/channels/ch1', { body: { name: 'renamed' } })
    expect(mocks.api.apiRenameChatChannel).toHaveBeenCalledWith('user-1', 'c1', 'ch1', { name: 'renamed' })
    await call('DELETE', 'chats/c1/channels/ch1')
    expect(mocks.api.apiDeleteChatChannel).toHaveBeenCalledWith('user-1', 'c1', 'ch1')
    expect((await call('GET', 'chats/c1/channels/ch1')).status).toBe(404)
    expect((await call('POST', 'chats/c1/channels/ch1', { body: {} })).status).toBe(404)
    expect((await call('GET', 'chats/c1/unknown')).status).toBe(404)
    expect((await call('DELETE', 'chats/c1')).status).toBe(404)

    for (const query of ['', '?limit=9&workspaceId=w1', '?limit=0']) {
      mocks.api.apiListForms.mockResolvedValueOnce([])
      const response = await call('GET', `forms${query}`)
      expect(response.status).toBe(200)
    }
    expect(mocks.api.apiListForms).toHaveBeenNthCalledWith(1, 'user-1', { workspaceId: null, limit: undefined })
    expect(mocks.api.apiListForms).toHaveBeenNthCalledWith(2, 'user-1', { workspaceId: 'w1', limit: 9 })
    const formCreated = await call('POST', 'forms', { body: { title: 'F' } })
    expect(formCreated.status).toBe(201)
    expect(mocks.api.apiCreateForm).toHaveBeenCalledWith('user-1', { title: 'F' })
    await call('GET', 'forms/f1/responses')
    expect(mocks.api.apiListFormResponses).toHaveBeenCalledWith('user-1', 'f1', expect.objectContaining({ userId: 'user-1' }))
    await call('GET', 'forms/f1')
    expect(mocks.api.apiGetForm).toHaveBeenCalledWith('user-1', 'f1', expect.objectContaining({ userId: 'user-1' }))
    await call('PATCH', 'forms/f1', { body: { title: 'F2' } })
    expect(mocks.api.apiUpdateForm).toHaveBeenCalledWith('user-1', 'f1', { title: 'F2' }, 'api', expect.objectContaining({ userId: 'user-1' }))
    await call('DELETE', 'forms/f1')
    expect(mocks.api.apiDeleteForm).toHaveBeenCalledWith('user-1', 'f1', 'api', expect.objectContaining({ userId: 'user-1' }))
    expect((await call('PATCH', 'forms', { body: {} })).status).toBe(404)
    expect((await call('DELETE', 'forms',)).status).toBe(404)
  })
})

describe('v1 agents, flows, events, vault, and tokens', () => {
  it('serves agent keys, provisioning, and identity setup with permission guards', async () => {
    const agentActor = baseAuth()
    agentActor.agentId = 'agent-1'
    mocks.authState.current = agentActor
    expect((await call('POST', 'agents/keys', { body: {} })).status).toBe(403)
    expect((await call('POST', 'agents/provision', { body: {} })).status).toBe(403)
    expect((await call('POST', 'agents/foo/identity', { body: {} })).status).toBe(403)
    expect((await body(await call('POST', 'agents/keys', { body: {} }))).error).toBe('Agent tokens cannot mint provisioning keys')
    expect((await body(await call('POST', 'agents/provision', { body: {} }))).error).toBe('Agent tokens cannot provision agents')
    expect((await body(await call('POST', 'agents/foo/identity', { body: {} }))).error).toBe('Agent tokens cannot provision agent identities')

    const enclave = baseAuth()
    enclave.category = 'agent_enclave_token'
    mocks.authState.current = enclave
    expect((await call('POST', 'agents/keys', { body: {} })).status).toBe(403)

    const noProvision = baseAuth()
    noProvision.scopes = ['agents:read', 'agents:write']
    mocks.authState.current = noProvision
    expect(await body(await call('POST', 'agents/keys', { body: {} }))).toEqual({ error: 'This token lacks the agents:provision permission' })
    expect(await body(await call('POST', 'agents/provision', { body: {} }))).toEqual({ error: 'This token lacks the agents:provision permission' })
    expect(await body(await call('POST', 'agents/foo/identity', { body: {} }))).toEqual({ error: 'This token lacks the agents:provision permission' })

    mocks.authState.current = baseAuth()
    expect((await body(await call('POST', 'agents/keys', { body: { keyCategory: 'agent_enclave_token' } }))).error)
      .toBe('Agent keys are created in Settings, not over this endpoint')
    expect((await body(await call('POST', 'agents/keys', { body: { aetEnvelope: { x: 1 } } }))).error)
      .toBe('Agent keys are created in Settings, not over this endpoint')

    mocks.apiCreateAgentKey.mockResolvedValueOnce({ id: 'key-1' })
    const key = await call('POST', 'agents/keys', { body: { name: 'k' } })
    expect(key.status).toBe(201)
    expect(await body(key)).toEqual({ id: 'key-1' })
    expect(mocks.apiCreateAgentKey).toHaveBeenCalledWith('user-1', { name: 'k' })

    mocks.apiProvisionAgent.mockResolvedValueOnce({ id: 'agent-1' })
    const provision = await call('POST', 'agents/provision', { body: { name: 'a' } })
    expect(provision.status).toBe(201)
    expect(mocks.apiProvisionAgent).toHaveBeenCalledWith('user-1', expect.any(Array), { name: 'a' })

    mocks.apiInitAgentIdentity.mockResolvedValueOnce({ id: 'ident-1' })
    const identity = await call('POST', 'agents/foo/identity', { body: { name: 'id' } })
    expect(identity.status).toBe(201)
    expect(mocks.apiInitAgentIdentity).toHaveBeenCalledWith('user-1', expect.any(Array), 'foo', { name: 'id' })
    expect((await call('POST', 'agents/foo/identity/extra', { body: {} })).status).toBe(404)
    expect((await call('POST', 'agents/identity', { body: {} })).status).toBe(404)

    for (const query of ['', '?limit=10&scope=mine&workspaceId=w1&harness=codex', '?limit=0', '?limit=x']) {
      mocks.api.apiListAgentSessions.mockResolvedValueOnce([])
      const response = await call('GET', `agents/sessions${query}`)
      expect(response.status).toBe(200)
    }
    expect(mocks.api.apiListAgentSessions).toHaveBeenNthCalledWith(1, 'user-1', { scope: undefined, workspaceId: null, harness: null, limit: undefined })
    expect(mocks.api.apiListAgentSessions).toHaveBeenNthCalledWith(2, 'user-1', { scope: 'mine', workspaceId: 'w1', harness: 'codex', limit: 10 })
    const session = await call('POST', 'agents/sessions', { body: { title: 'S' } })
    expect(session.status).toBe(201)
    expect(mocks.api.apiCreateAgentSession).toHaveBeenCalledWith('user-1', { title: 'S' })
    expect((await call('PATCH', 'agents/sessions', { body: {} })).status).toBe(404)

    mocks.api.apiGetAgentSession.mockResolvedValueOnce({ id: 's1' })
    const sessionGet = await call('GET', 'agents/sessions/s1')
    expect(sessionGet.status).toBe(200)
    expect(mocks.api.apiGetAgentSession).toHaveBeenCalledWith('user-1', 's1', expect.objectContaining({ userId: 'user-1' }))
    await call('PATCH', 'agents/sessions/s1', { body: { status: 'done' } })
    expect(mocks.api.apiUpdateAgentSession).toHaveBeenCalledWith('user-1', 's1', { status: 'done' }, expect.objectContaining({ userId: 'user-1' }))
    await call('DELETE', 'agents/sessions/s1')
    expect(mocks.api.apiDeleteAgentSession).toHaveBeenCalledWith('user-1', 's1', expect.objectContaining({ userId: 'user-1' }))
    expect((await call('POST', 'agents/sessions/s1', { body: {} })).status).toBe(404)

    mocks.api.apiListAgentMessages.mockResolvedValueOnce([])
    const messages = await call('GET', 'agents/sessions/s1/messages')
    expect(messages.status).toBe(200)
    expect(mocks.api.apiListAgentMessages).toHaveBeenCalledWith('user-1', 's1', expect.objectContaining({ userId: 'user-1' }))
    const postMessage = await call('POST', 'agents/sessions/s1/messages', { body: { text: 'hi' } })
    expect(postMessage.status).toBe(201)
    expect(mocks.api.apiPostAgentMessage).toHaveBeenCalledWith('user-1', 's1', { text: 'hi' }, expect.objectContaining({ userId: 'user-1' }))
    expect((await call('DELETE', 'agents/sessions/s1/messages')).status).toBe(404)

    const harness = await call('POST', 'agents/harness', { body: { name: 'H' } })
    expect(harness.status).toBe(201)
    expect(mocks.api.apiCreateHarnessSession).toHaveBeenCalledWith('user-1', { name: 'H' })

    const mirror = await call('POST', 'agents/sessions/s1/mirror', { body: { event: 'x' } })
    expect(mirror.status).toBe(200)
    expect(mocks.api.apiAppendHarnessMirror).toHaveBeenCalledWith('user-1', 's1', { event: 'x' })

    for (const query of ['', '?since_seq=5&limit=2', '?sinceSeq=7&limit=0', '?since=9&limit=x']) {
      mocks.api.apiListAgentCheckpoints.mockResolvedValueOnce([])
      const response = await call('GET', `agents/sessions/s1/checkpoints${query}`)
      expect(response.status).toBe(200)
    }
    expect(mocks.api.apiListAgentCheckpoints).toHaveBeenNthCalledWith(1, 'user-1', 's1', { sinceSeq: null, limit: undefined })
    expect(mocks.api.apiListAgentCheckpoints).toHaveBeenNthCalledWith(2, 'user-1', 's1', { sinceSeq: 5, limit: 2 })
    expect(mocks.api.apiListAgentCheckpoints).toHaveBeenNthCalledWith(3, 'user-1', 's1', { sinceSeq: 7, limit: undefined })
    expect(mocks.api.apiListAgentCheckpoints).toHaveBeenNthCalledWith(4, 'user-1', 's1', { sinceSeq: 9, limit: undefined })
    const checkpoint = await call('POST', 'agents/sessions/s1/checkpoints', { body: { summary: 'x' } })
    expect(checkpoint.status).toBe(201)
    expect(mocks.api.apiCreateAgentCheckpoint).toHaveBeenCalledWith('user-1', 's1', { summary: 'x' })
    expect((await call('DELETE', 'agents/sessions/s1/checkpoints')).status).toBe(404)

    mocks.api.apiGetAgentBrief.mockResolvedValueOnce({ brief: 'b' })
    const brief = await call('GET', 'agents/sessions/s1/brief')
    expect(brief.status).toBe(200)
    expect(mocks.api.apiGetAgentBrief).toHaveBeenCalledWith('user-1', 's1')

    for (const query of [
      '',
      '?sessionId=s1&repo=r1&workspaceId=w1&since_seq=4',
      '?session_id=s2&sinceSeq=6',
      '?id=s3&since=8',
    ]) {
      mocks.api.apiResumeAgentSession.mockResolvedValueOnce({ resumed: true })
      const response = await call('GET', `agents/resume${query}`)
      expect(response.status).toBe(200)
    }
    expect(mocks.api.apiResumeAgentSession).toHaveBeenNthCalledWith(1, 'user-1', {
      sessionId: null, repo: null, workspaceId: null, sinceSeq: null,
    })
    expect(mocks.api.apiResumeAgentSession).toHaveBeenNthCalledWith(2, 'user-1', {
      sessionId: 's1', repo: 'r1', workspaceId: 'w1', sinceSeq: 4,
    })
    expect(mocks.api.apiResumeAgentSession).toHaveBeenNthCalledWith(3, 'user-1', {
      sessionId: 's2', repo: null, workspaceId: null, sinceSeq: 6,
    })
    expect(mocks.api.apiResumeAgentSession).toHaveBeenNthCalledWith(4, 'user-1', {
      sessionId: 's3', repo: null, workspaceId: null, sinceSeq: null,
    })
    expect((await call('POST', 'agents/resume', { body: {} })).status).toBe(404)
    expect((await call('GET', 'agents/unknown')).status).toBe(404)
  })

  it('serves flow catalog, installs, bindings, runs, and CRUD branches', async () => {
    mocks.api.apiListFlowTemplates.mockReturnValueOnce({ items: [{ id: 'tpl' }] })
    const templates = await call('GET', 'flows/templates')
    expect(templates.status).toBe(200)
    expect(await body(templates)).toEqual({ items: [{ id: 'tpl' }] })
    expect((await call('GET', 'flows/templates/extra')).status).toBe(200)
    expect((await call('POST', 'flows/templates', { body: {} })).status).toBe(404)

    mocks.api.apiListFlowPrimitives.mockReturnValueOnce({ actions: [] })
    expect(await body(await call('GET', 'flows/primitives'))).toEqual({ actions: [] })
    expect((await call('GET', 'flows/primitives/extra')).status).toBe(200)
    expect((await call('POST', 'flows/primitives', { body: {} })).status).toBe(404)

    mocks.api.apiDraftFlow.mockResolvedValueOnce({ id: 'draft-1' })
    const draft = await call('POST', 'flows/draft', { body: { name: 'D' } })
    expect(draft.status).toBe(200)
    expect(mocks.api.apiDraftFlow).toHaveBeenCalledWith('user-1', { name: 'D' })
    expect((await call('POST', 'flows/draft/extra', { body: {} })).status).toBe(404)
    expect((await call('GET', 'flows/draft')).status).toBe(200)

    mocks.flowInstallList.mockResolvedValueOnce([{ id: 'inst1', flowId: 'f1', scopeKey: 'user', createdAt: 'now', extra: 'x' }])
    const installations = await call('GET', 'flows/installations')
    expect(await body(installations)).toEqual([{ id: 'inst1', flowId: 'f1', scopeKey: 'user', createdAt: 'now' }])
    expect((await call('GET', 'flows/installations/extra')).status).toBe(200)

    const installPath = 'flows/f1/installations'
    const install1 = await call('POST', installPath, { body: { scope: { type: 'all' } } })
    expect(install1.status).toBe(200)
    expect(mocks.normalizeScope).toHaveBeenCalledWith({ type: 'all' })
    expect(mocks.flowInstallInstall).toHaveBeenCalledWith('user-1', 'f1', { type: 'all' })

    const writeButNoInstall = baseAuth()
    writeButNoInstall.scopes = ['flows:write', 'flows:read']
    mocks.authState.current = writeButNoInstall
    expect((await call('POST', installPath, { body: {} })).status).toBe(200)
    const readOnly = baseAuth()
    readOnly.scopes = ['flows:read']
    mocks.authState.current = readOnly
    const deniedInstall = await call('POST', installPath, { body: {} })
    expect(deniedInstall.status).toBe(403)
    expect(await body(deniedInstall)).toEqual({ error: 'This token lacks the flows:install permission' })
    mocks.authState.current = baseAuth()

    mocks.flowInstallList.mockResolvedValueOnce([
      { id: 'i1', flowId: 'f1' }, { id: 'i2', flowId: 'f2' }, { id: 'i3', flowId: 'f1' },
    ])
    const uninstall = await call('DELETE', installPath)
    expect(uninstall.status).toBe(200)
    expect(await body(uninstall)).toEqual({ success: true, flowId: 'f1', revoked: 2 })
    expect(mocks.flowInstallRevoke).toHaveBeenCalledTimes(2)
    expect(mocks.flowInstallRevoke).toHaveBeenNthCalledWith(1, 'i1', 'user-1')
    expect(mocks.flowInstallRevoke).toHaveBeenNthCalledWith(2, 'i3', 'user-1')
    expect((await call('POST', 'flows/f1/installations/extra', { body: {} })).status).toBe(404)

    mocks.flowBindingList.mockResolvedValueOnce([
      { id: 'b1', flowId: 'f1' }, { id: 'b2', flowId: 'f2' },
    ])
    const bindings = await call('GET', 'flows/f1/bindings')
    expect(await body(bindings)).toEqual([{ id: 'b1', flowId: 'f1' }])
    expect((await call('GET', 'flows/f1/bindings/extra')).status).toBe(200)

    mocks.flowBindingUpsert.mockResolvedValueOnce({ id: 'b1' })
    const upsertDefault = await call('PATCH', 'flows/f1/bindings', { body: { enabled: true } })
    expect(await body(upsertDefault)).toEqual({ success: true, data: { id: 'b1' } })
    expect(mocks.flowBindingUpsert).toHaveBeenLastCalledWith({
      userId: 'user-1', flowId: 'f1', scopeType: 'user', scopeKey: 'user',
      enabled: true, surfaces: undefined, config: undefined,
    })

    await call('PATCH', 'flows/f1/bindings', {
      body: { entityKind: 'idea', entityId: 'i1', enabled: false, surfaces: ['web', 'mcp', 'api', 'bad'], config: { x: 1 } },
    })
    expect(mocks.flowBindingUpsert).toHaveBeenLastCalledWith({
      userId: 'user-1', flowId: 'f1', scopeType: 'object', scopeKey: 'object:idea:i1',
      enabled: false, surfaces: ['web', 'mcp', 'api'], config: { x: 1 },
    })

    await call('PATCH', 'flows/f1/bindings', { body: { entityKind: 'idea', workspaceId: 'w1' } })
    expect(mocks.flowBindingUpsert).toHaveBeenLastCalledWith(expect.objectContaining({
      scopeType: 'workspace', scopeKey: 'workspace:w1',
    }))

    const invalidSurfaces = await call('PATCH', 'flows/f1/bindings', {
      body: { surfaces: ['bad'], config: 'string', enabled: 'yes' },
    })
    expect(await body(invalidSurfaces)).toEqual({ success: false, error: 'At least one surface (web, mcp, api) required' })
    expect(mocks.flowBindingUpsert).toHaveBeenCalledTimes(3)

    await call('PATCH', 'flows/f1/bindings', { body: { surfaces: 'all' } })
    expect(mocks.flowBindingUpsert).toHaveBeenLastCalledWith(expect.objectContaining({
      surfaces: undefined, config: undefined, enabled: undefined,
    }))

    const remove = await call('DELETE', 'flows/f1/bindings', { body: { workspaceId: 'w2' } })
    expect(await body(remove)).toEqual({ success: true, flowId: 'f1', scopeType: 'workspace', scopeKey: 'workspace:w2' })
    expect(mocks.flowBindingRemove).toHaveBeenCalledWith({
      userId: 'user-1', flowId: 'f1', scopeType: 'workspace', scopeKey: 'workspace:w2',
    })
    expect((await call('POST', 'flows/f1/bindings', { body: {} })).status).toBe(404)
    expect((await call('GET', 'flows/f1/installations')).status).toBe(200)

    for (const query of ['', '?limit=5', '?limit=0', '?limit=x']) {
      mocks.api.apiListFlowRuns.mockResolvedValueOnce([])
      expect((await call('GET', `flows/f1/runs${query}`)).status).toBe(200)
    }
    expect(mocks.api.apiListFlowRuns).toHaveBeenNthCalledWith(1, 'user-1', { flowId: 'f1', limit: undefined })
    expect(mocks.api.apiListFlowRuns).toHaveBeenNthCalledWith(2, 'user-1', { flowId: 'f1', limit: 5 })
    expect((await call('GET', 'flows/f1/runs/extra')).status).toBe(200)

    mocks.runServerFlow.mockResolvedValueOnce({ ran: true })
    const ran = await call('POST', 'flows/f1/run', {
      body: { kind: 'idea', id: 'i1', workspaceId: 'w1' },
    })
    expect(await body(ran)).toEqual({ success: true, flowId: 'f1' })
    expect(mocks.runServerFlow).toHaveBeenLastCalledWith({
      userId: 'user-1', surface: 'api', flowId: 'f1', trigger: 'manual',
      kind: 'idea', id: 'i1', workspaceId: 'w1',
    })

    mocks.runServerFlow.mockResolvedValueOnce({ ran: false, reason: 'locked' })
    const skipped = await call('POST', 'flows/f1/run', { body: {} })
    expect(await body(skipped)).toEqual({ success: false, error: 'locked' })
    expect(mocks.runServerFlow).toHaveBeenLastCalledWith({
      userId: 'user-1', surface: 'api', flowId: 'f1', trigger: 'manual',
      kind: undefined, id: undefined, workspaceId: null,
    })
    mocks.runServerFlow.mockResolvedValueOnce({ ran: false })
    expect(await body(await call('POST', 'flows/f1/run', { body: {} }))).toEqual({
      success: false, error: 'Flow did not run',
    })
    expect((await call('GET', 'flows/f1/run')).status).toBe(200)

    for (const query of ['', '?limit=5', '?limit=0', '?limit=x']) {
      mocks.api.apiListFlows.mockResolvedValueOnce([])
      expect((await call('GET', `flows${query}`)).status).toBe(200)
    }
    expect(mocks.api.apiListFlows).toHaveBeenNthCalledWith(1, 'user-1', { limit: undefined })
    expect(mocks.api.apiListFlows).toHaveBeenNthCalledWith(2, 'user-1', { limit: 5 })
    const created = await call('POST', 'flows', { body: { name: 'F' } })
    expect(created.status).toBe(201)
    expect(mocks.api.apiCreateFlow).toHaveBeenCalledWith('user-1', { name: 'F' })

    mocks.api.apiPublishFlow.mockResolvedValueOnce({ published: true })
    const published = await call('POST', 'flows/f1/publish', { body: { note: 'x' } })
    expect(await body(published)).toEqual({ published: true })
    expect(mocks.api.apiPublishFlow).toHaveBeenCalledWith('user-1', 'f1', { note: 'x' })
    expect((await call('PATCH', 'flows/f1/publish', { body: {} })).status).toBe(200)

    mocks.api.apiGetFlow.mockResolvedValueOnce({ id: 'f1' })
    expect(await body(await call('GET', 'flows/f1'))).toEqual({ id: 'f1' })
    expect(mocks.api.apiGetFlow).toHaveBeenCalledWith('user-1', 'f1', expect.objectContaining({ userId: 'user-1' }))
    await call('PATCH', 'flows/f1', { body: { name: 'F2' } })
    expect(mocks.api.apiUpdateFlow).toHaveBeenCalledWith('user-1', 'f1', { name: 'F2' }, expect.objectContaining({ userId: 'user-1' }))
    await call('DELETE', 'flows/f1')
    expect(mocks.api.apiDeleteFlow).toHaveBeenCalledWith('user-1', 'f1', expect.objectContaining({ userId: 'user-1' }))
    expect((await call('POST', 'flows/f1/unknown', { body: {} })).status).toBe(404)
  })

  it('serves events CRUD and vault/totp branches', async () => {
    for (const query of ['', '?limit=5&workspaceId=w1', '?limit=0', '?limit=x']) {
      mocks.api.apiListEvents.mockResolvedValueOnce([])
      expect((await call('GET', `events${query}`)).status).toBe(200)
    }
    expect(mocks.api.apiListEvents).toHaveBeenNthCalledWith(1, 'user-1', { workspaceId: null, limit: undefined })
    expect(mocks.api.apiListEvents).toHaveBeenNthCalledWith(2, 'user-1', { workspaceId: 'w1', limit: 5 })
    const event = await call('POST', 'events', { body: { title: 'E' } })
    expect(event.status).toBe(201)
    expect(mocks.api.apiCreateEvent).toHaveBeenCalledWith('user-1', { title: 'E' })
    mocks.api.apiGetEvent.mockResolvedValueOnce({ id: 'e1' })
    expect(await body(await call('GET', 'events/e1'))).toEqual({ id: 'e1' })
    expect(mocks.api.apiGetEvent).toHaveBeenCalledWith('user-1', 'e1', expect.objectContaining({ userId: 'user-1' }))
    await call('PATCH', 'events/e1', { body: { title: 'E2' } })
    expect(mocks.api.apiUpdateEvent).toHaveBeenCalledWith('user-1', 'e1', { title: 'E2' }, 'api', expect.objectContaining({ userId: 'user-1' }))
    await call('DELETE', 'events/e1')
    expect(mocks.api.apiDeleteEvent).toHaveBeenCalledWith('user-1', 'e1', 'api', expect.objectContaining({ userId: 'user-1' }))
    expect((await call('PATCH', 'events', { body: {} })).status).toBe(404)
    expect((await call('DELETE', 'events',)).status).toBe(404)

    mocks.resolveMek.mockReturnValueOnce(new Uint8Array(32))
    mocks.api.apiListVaultItems.mockResolvedValueOnce([])
    const vaultList = await call('GET', 'vault?limit=5&workspaceId=w1&sealed=1&format=json&pure=true', {
      headers: { 'x-mek': 'mek-key' },
    })
    expect(vaultList.status).toBe(200)
    expect(mocks.resolveMek).toHaveBeenCalledWith('mek-key')
    expect(mocks.api.apiListVaultItems).toHaveBeenCalledWith('user-1', {
      limit: 5,
      workspaceId: 'w1',
      mek: expect.any(Uint8Array),
      sealed: true,
      format: 'json',
      pure: true,
      actor: expect.objectContaining({ userId: 'user-1' }),
    })
    mocks.resolveMek.mockReturnValue(null)
    for (const query of ['', '?sealed=true&pure=1', '?sealed=0&pure=0&limit=0', '?limit=x']) {
      mocks.api.apiListVaultItems.mockResolvedValueOnce([])
      expect((await call('GET', `vault${query}`)).status).toBe(200)
    }
    expect(mocks.api.apiListVaultItems).toHaveBeenLastCalledWith('user-1', {
      limit: undefined,
      workspaceId: undefined,
      mek: null,
      sealed: false,
      format: null,
      pure: false,
      actor: expect.objectContaining({ userId: 'user-1' }),
    })

    mocks.api.apiCreateVaultItem.mockResolvedValueOnce({ id: 'v1' })
    const created = await call('POST', 'vault?workspaceId=w1', { body: { name: 's' } })
    expect(created.status).toBe(201)
    expect(await body(created)).toEqual({ id: 'v1' })
    expect(mocks.api.apiCreateVaultItem).toHaveBeenCalledWith('user-1', { name: 's' }, {
      mek: null, workspaceId: 'w1', actor: expect.objectContaining({ userId: 'user-1' }),
    })
    const createdNoWorkspace = await call('POST', 'vault', { body: {} })
    expect(createdNoWorkspace.status).toBe(201)
    expect(mocks.api.apiCreateVaultItem).toHaveBeenLastCalledWith('user-1', {}, {
      mek: null, workspaceId: null, actor: expect.objectContaining({ userId: 'user-1' }),
    })

    for (const id of ['unlock', 'mek']) {
      for (const method of ['GET', 'POST'] as const) {
        mocks.api.apiUnlockVault.mockResolvedValueOnce({ id })
        const response = await call(method, `vault/${id}`, method === 'POST' ? { body: {} } : {})
        expect(response.status).toBe(200)
        expect(await body(response)).toEqual({ id })
      }
      expect((await call('GET', `vault/${id}/extra`)).status).toBe(404)
      expect((await call('DELETE', `vault/${id}`)).status).toBe(404)
    }
    expect(mocks.api.apiUnlockVault).toHaveBeenCalledWith('user-1')

    mocks.api.apiVaultKeychainStatus.mockResolvedValueOnce({ mode: 'managed' })
    expect(await body(await call('GET', 'vault/keychain/status'))).toEqual({ mode: 'managed' })
    expect(mocks.api.apiVaultKeychainStatus).toHaveBeenCalledWith('user-1')
    expect((await call('GET', 'vault/keychain/status/extra')).status).toBe(404)
    expect((await call('GET', 'vault/keychain')).status).toBe(404)
    expect((await call('POST', 'vault/keychain/status', { body: {} })).status).toBe(404)

    mocks.api.apiPruneVaultEnvItem.mockResolvedValueOnce({ pruned: ['A'] })
    const pruned = await call('POST', 'vault/v1/prune', { body: { keep: ['A'] } })
    expect(await body(pruned)).toEqual({ pruned: ['A'] })
    expect(mocks.api.apiPruneVaultEnvItem).toHaveBeenCalledWith('user-1', 'v1', { keep: ['A'] }, {
      mek: null, actor: expect.objectContaining({ userId: 'user-1' }), source: 'api',
    })
    expect((await call('POST', 'vault/v1/prune/extra', { body: {} })).status).toBe(404)

    mocks.api.apiGetVaultItem.mockResolvedValueOnce({ id: 'v1' })
    const got = await call('GET', 'vault/v1?sealed=true&format=env&pure=1&workspaceId=w1', { headers: { 'x-mek': 'm' } })
    expect(await body(got)).toEqual({ id: 'v1' })
    expect(mocks.api.apiGetVaultItem).toHaveBeenCalledWith('user-1', 'v1', {
      mek: null, sealed: true, format: 'env', pure: true, workspaceId: 'w1',
      actor: expect.objectContaining({ userId: 'user-1' }),
    })
    await call('PATCH', 'vault/v1', { body: { name: 'renamed' } })
    expect(mocks.api.apiUpdateVaultItem).toHaveBeenCalledWith('user-1', 'v1', { name: 'renamed' }, {
      mek: null, actor: expect.objectContaining({ userId: 'user-1' }),
    })
    await call('DELETE', 'vault/v1')
    expect(mocks.api.apiDeleteVaultItem).toHaveBeenCalledWith('user-1', 'v1', expect.objectContaining({ userId: 'user-1' }))
    expect((await call('GET', 'vault/v1/unknown')).status).toBe(404)
    expect((await call('POST', 'vault/v1', { body: {} })).status).toBe(404)
    expect((await call('PATCH', 'vault', { body: {} })).status).toBe(404)

    for (const query of ['', '?limit=5&sealed=1&workspaceId=w1', '?sealed=true&limit=0', '?limit=x']) {
      mocks.api.apiListTotp.mockResolvedValueOnce([])
      expect((await call('GET', `totp${query}`)).status).toBe(200)
    }
    expect(mocks.api.apiListTotp).toHaveBeenNthCalledWith(1, 'user-1', {
      mek: null, sealed: false, limit: undefined, actor: expect.objectContaining({ userId: 'user-1' }),
    })
    expect(mocks.api.apiListTotp).toHaveBeenNthCalledWith(2, 'user-1', {
      mek: null, sealed: true, limit: 5, actor: expect.objectContaining({ userId: 'user-1' }),
    })
    const totpCreated = await call('POST', 'totp?workspaceId=w1', { body: { secret: 'x' } })
    expect(totpCreated.status).toBe(201)
    expect(mocks.api.apiCreateTotp).toHaveBeenCalledWith('user-1', { secret: 'x' }, {
      mek: null, workspaceId: 'w1', actor: expect.objectContaining({ userId: 'user-1' }),
    })
    await call('POST', 'totp', { body: {} })
    expect(mocks.api.apiCreateTotp).toHaveBeenLastCalledWith('user-1', {}, {
      mek: null, workspaceId: undefined, actor: expect.objectContaining({ userId: 'user-1' }),
    })
    mocks.api.apiGetTotp.mockResolvedValueOnce({ id: 't1' })
    expect(await body(await call('GET', 'totp/t1?sealed=1'))).toEqual({ id: 't1' })
    expect(mocks.api.apiGetTotp).toHaveBeenCalledWith('user-1', 't1', {
      mek: null, sealed: true, actor: expect.objectContaining({ userId: 'user-1' }),
    })
    await call('PATCH', 'totp/t1', { body: { name: 'n' } })
    expect(mocks.api.apiUpdateTotp).toHaveBeenCalledWith('user-1', 't1', { name: 'n' }, {
      mek: null, actor: expect.objectContaining({ userId: 'user-1' }),
    })
    await call('DELETE', 'totp/t1')
    expect(mocks.api.apiDeleteTotp).toHaveBeenCalledWith('user-1', 't1', expect.objectContaining({ userId: 'user-1' }))
    expect((await call('PATCH', 'totp', { body: {} })).status).toBe(404)
    expect((await call('DELETE', 'totp',)).status).toBe(404)
  })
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
