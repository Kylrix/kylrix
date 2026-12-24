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
