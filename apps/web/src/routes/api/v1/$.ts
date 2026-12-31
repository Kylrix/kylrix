import { createFileRoute } from '@tanstack/react-router'
import {
  ApiError,
  apiAuthStatus,
  apiGenerateSecret,
  apiCreateAgentSession,
  apiAddArticleChapter,
  apiAddFeedComment,
  apiAttachFeedObject,
  apiCreateArticle,
  apiCreateFeedItem,
  apiDeleteFeedComment,
  apiDeleteFeedItem,
  apiDetachFeedObject,
  apiGetArticle,
  apiUpdateArticle,
  apiDeleteArticle,
  apiGetFeedItem,
  apiListArticleChapters,
  apiListFeed,
  apiListFeedComments,
  apiPublishToFeed,
  apiRemoveArticleChapter,
  apiReorderArticleChapters,
  apiToggleFeedLike,
  apiToggleFeedRepost,
  apiToggleFeedSave,
  apiUnpublishFromFeed,
  apiUpdateFeedItem,
  apiCreateHarnessSession,
  apiAppendHarnessMirror,
  apiListAgentCheckpoints,
  apiCreateAgentCheckpoint,
  apiGetAgentBrief,
  apiResumeAgentSession,
  apiCreateEvent,
  apiCreateFlow,
  apiCreateForm,
  apiCreateTotp,
  apiCreateGoal,
  apiCreateIdea,
  apiCreateWorkspace,
  apiCreateWorkspaceInvite,
  apiDeleteAgentSession,
  apiDeleteEvent,
  apiDeleteFlow,
  apiUpdateFlow,
  apiDeleteForm,
  apiGetAgentSession,
  apiGetEvent,
  apiGetFlow,
  apiGetForm,
  apiGetGoal,
  apiGetTotp,
  apiEnsureThread,
  apiGetThread,
  apiGetIdea,
  apiUpdateAgentSession,
  apiUpdateEvent,
  apiUpdateForm,
  apiListFlowRuns,
  apiListFlows,
  apiListFlowPrimitives,
  apiListFlowTemplates,
  apiDraftFlow,
  apiPublishFlow,
  apiListThreadMessages,
  apiListThreads,
  apiSendThreadMessage,
  apiDeleteGoal,
  apiDeleteIdea,
  apiListAgentMessages,
  apiListAgentSessions,
  apiListEvents,
  apiListFormResponses,
  apiListForms,
  apiListGoals,
  apiListIdeas,
  apiListIdentities,
  apiListObjects,
  apiListTags,
  apiListTotp,
  apiSyncHandshake,
  apiSyncAccount,
  apiBillingStatus,
  apiListBillingCoins,
  apiListWorkspaceCollaborators,
  apiListWorkspaceInvites,
  apiAddWorkspaceCollaborator,
  apiGetWorkspace,
  apiDeleteWorkspace,
  apiDeleteTotp,
  apiListWorkspaces,
  apiAttachWorkspaceObject,
  apiPostAgentMessage,
  apiProfile,
  apiSearch,
  apiUpdateGoal,
  apiUpdateIdea,
  apiUpdateTotp,
  apiUpdateWorkspace,
  apiUpdateWorkspaceInvite,
  apiUpdateWorkspaceCollaborator,
  apiRevokeWorkspaceInvite,
  apiRemoveWorkspaceCollaborator,
  apiCreateTag,
  apiDeleteTag,
  apiCreateVaultItem,
  apiDeleteVaultItem,
  apiGetVaultItem,
  apiGetPublicVaultItem,
  apiListVaultItems,
  apiUnlockVault,
  apiUpdateVaultItem,
  apiPruneVaultEnvItem,
  apiVaultKeychainStatus,
  apiGetAgentGuide,
  apiSignIn,
  apiSubmitFeedback,
  apiListSharedWithMe,
  assertActorCanMintCredentials,
  assertActorObjectAccess,
  assertActorResourceAccess,
  assertActorWorkspaceGrant,
  assertActorWorkspaceUnrestricted,
  apiListResourceCollaborators,
  apiInviteCollaborator,
  apiRespondCollaborator,
  apiRemoveCollaborator,
  resolveMek,
  scopeOk,
} from '../../../server/api-v1'
import {
  agentApiChangeOwnership,
  agentApiDelete,
  agentApiDeleteContext,
  agentApiDeleteMemory,
  agentApiGet,
  agentApiGrantPermission,
  agentApiList,
  agentApiListContexts,
  agentApiListMemories,
  agentApiListOwnershipEvents,
  agentApiListPermissions,
  agentApiMint,
  agentApiRevokePermission,
  agentApiRotateKeychain,
  agentApiSetContext,
  agentApiSetMemory,
  agentApiUnlockKeychain,
  agentApiUpdate,
  agentApiUpgradeStandalone,
  inboxApiCreateChannel,
  inboxApiCreateConversation,
  inboxApiCreateThread,
  inboxApiDeleteChannel,
  inboxApiDeleteConversation,
  inboxApiEnsureWorkspaceInbox,
  inboxApiGetConversation,
  inboxApiGetThread,
  inboxApiListChannels,
  inboxApiListConversations,
  inboxApiListMessages,
  inboxApiListThreadMessages,
  inboxApiListThreads,
  inboxApiMarkRead,
  inboxApiRenameChannel,
  inboxApiSendMessage,
  inboxApiSendThreadMessage,
} from '../../../server/inbox-api'
import type { BearerAuth } from '../../../server/pats'
import {
  TokenRateLimitError,
  createTokenForUser,
  getEnclaveEnvelopeForPat,
  getOwnedToken,
  listTokensForUser,
  normalizeScopes,
  revokeTokenForUser,
  scopeCatalog,
  updateTokenScopesForUser,
} from '../../../server/pats.server'
import {
  apiCreateCollaboratorToken,
  apiGetCollaboratorToken,
  apiListCollaboratorTokens,
  apiRevokeCollaboratorToken,
  apiUpdateCollaboratorToken,
  assertBoundTokenRequest,
} from '../../../server/access.server'
import {
  apiCreateAgentKey,
  apiInitAgentIdentity,
  apiProvisionAgent,
} from '../../../server/agent-keys'
import {
  apiGetSecurityManager,
  apiReportTokenLeak,
  apiRestrictTokenScopes,
  apiRevokeTokenRemote,
  apiScanTokenActivity,
} from '../../../server/security-manager.server'
import {
  FlowBindingService,
  objectScopeKey,
  workspaceScopeKey,
} from '../../../server/flow-bindings'
import type { FlowBindingScopeType, FlowSurface } from '../../../server/flow-bindings'
import { FlowInstallService, normalizeScope } from '../../../server/flow-installs'
import { runServerFlow } from '../../../server/flow-runtime'
import { authenticateBearerRequest } from '../../../server/bearer-auth'
import {
  listFeedComments,
  listPublishableObjectsForUser,
  readFeedItem,
  readPublicArticle,
} from '../../../server/feed.server'
import {
  getMyProfileDetailsForUser,
  updateProfileForUser,
} from '../../../server/profiles.server'
import {
  getPreferencesForUser,
  updatePreferencesForUser,
} from '../../../server/preferences.server'
import {
  countUnreadNotificationsForUser,
  listNotificationsForUser,
  markAllNotificationsReadForUser,
  markNotificationReadForUser,
} from '../../../server/notifications.server'
import {
  addNoteCommentForUser,
  addObjectCommentForUser,
  listNoteCommentsForUser,
  listObjectCommentsForUser,
  parseCommentTargetType,
} from '../../../server/comments.server'
import {
  getPublicFormForId,
  getPublicFormSubmissionForUser,
  submitFormResponseForUser,
} from '../../../server/forms.server'
import {
  getFlowActivationForUser,
  getObjectFlowsForUser,
  getPublicFlowById,
  installSharedFlowForUser,
  listSharedFlowsForUser,
  setFlowPublicForUser,
  setObjectFlowEnabledForUser,
  uninstallSharedFlowForUser,
  updateFlowActivationForUser,
} from '../../../server/flows.server'
import { getPublicGoalById } from '../../../server/goals.server'
import { getPublicEventById } from '../../../server/events.server'
import { moveObjectForUser } from '../../../server/move.server'
import {
  cancelScheduledJob,
  createScheduledJob,
  listScheduledJobs,
  rescheduleJob,
} from '../../../server/scheduler'
import {
  decidePairing,
  exchangePairingDeviceCode,
  lookupPairingByUserCode,
  requestPairing,
} from '../../../server/pairing.server'
import { auth as betterAuth, rawAuth } from '../../../server/auth'
import { resolveBillingEmail, startCheckoutForUser } from '../../../server/billing/checkout-actions'
import {
  publicVaultReporterKeyFromRequest,
  reportPublicVaultItem,
} from '../../../server/public-vault-safety'
import { trustedClientIp } from '../../../server/client-ip'
import {
  claimDriver,
  getHarness,
  grantInstructor,
  heartbeatDriverClaim,
  listDriverClaims,
  listHarnesses,
  listHarnessOverview,
  listInstructors,
  registerHarness,
  releaseDriverClaim,
  revokeInstructor,
} from '../../../server/harnesses.server'
import { claimCouponForUser } from '../../../server/billing/coupons.server'
import {
  cancelBillingPayment,
  getBillingPayment,
  listBillingPayments,
  refreshBillingPayment,
  resumeBillingPayment,
  PaymentServiceError,
} from '../../../server/billing/payments.server'
import { exportAccountDataForUser } from '../../../server/data-transfer.server'
import { readPublicIdea } from '../../../server/public.server'
import {
  auditActorFromBearer,
  auditRequestMetaFromRequest,
  extractResourceId,
  extractWorkspaceId,
  recordAuditEvent,
} from '../../../server/audit'
import { isTrashKind } from '../../../server/trash'
import {
  listTrashForUser,
  purgeTrashItemForUser,
  restoreTrashItemForUser,
} from '../../../server/trash.server'
import { listAdminAuditLogsForUser } from '../../../server/admin-audit'
import { runAdminOperation } from '../../../server/admin.server'
import {
  ActorAuthError,
  claimActorUsername,
  sendActorEmailOtp,
  sendActorEmailVerification,
  sendActorTelegramOtp,
  setActorMasterPassword,
  verifyActorEmail,
  verifyActorEmailOtp,
  verifyActorTelegramOtp,
} from '../../../server/actor-auth'

function json(
  body: unknown,
  status = 200,
  headers: Record<string, string> = {},
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json',
      'access-control-allow-origin': '*',
      'access-control-allow-headers': 'authorization, content-type, x-api-key, x-mek',
      'access-control-expose-headers': 'retry-after',
      'access-control-allow-methods': 'GET, POST, PATCH, DELETE, OPTIONS',
      ...headers,
    },
  })
}

function errorResponse(error: unknown): Response {
  if (error instanceof TokenRateLimitError) {
    return json(
      { error: error.message, code: error.code },
      error.status,
      error.retryAfter !== null ? { 'retry-after': String(error.retryAfter) } : {},
    )
  }
  if (error instanceof ActorAuthError) {
    return json(
      {
        error: error.message,
        code: error.code,
        ...(error.retryAfter !== null ? { retry_after_sec: error.retryAfter } : {}),
      },
      error.status,
      error.retryAfter !== null ? { 'retry-after': String(error.retryAfter) } : {},
    )
  }
  if (error instanceof PaymentServiceError) {
    return json({ error: error.message, code: error.code }, error.status)
  }
  if (error instanceof ApiError) {
    return json(
      { error: error.message, ...(error.code ? { code: error.code } : {}) },
      error.status,
      error.retryAfter ? { 'retry-after': String(error.retryAfter) } : {},
    )
  }
  const message = error instanceof Error ? error.message : 'Something went wrong'
  const code =
    typeof (error as { code?: unknown } | null)?.code === 'string'
      ? (error as { code: string }).code
      : undefined
  const status =
    typeof (error as { status?: unknown } | null)?.status === 'number'
      ? (error as { status: number }).status
      : 500
  const retryAfterRaw = (error as { retryAfter?: unknown } | null)?.retryAfter
  const retryAfter = typeof retryAfterRaw === 'number' && retryAfterRaw > 0 ? Math.ceil(retryAfterRaw) : null
  if (status >= 500) {
    console.error(
      '[api] request failed',
      error instanceof Error ? error.message : 'Unknown server error',
    )
    return json({ error: 'Something went wrong' }, status)
  }
  return json(
    {
      error: message,
      ...(code ? { code } : {}),
      ...(retryAfter !== null ? { retry_after_sec: retryAfter } : {}),
    },
    status,
    retryAfter !== null ? { 'retry-after': String(retryAfter) } : {},
  )
}

const publicShareHits = new Map<string, number[]>()
const PUBLIC_SHARE_WINDOW_MS = 60_000
const PUBLIC_SHARE_MAX = 60
const PUBLIC_SHARE_TRACKED_IPS = 5_000

const routeClientIp = trustedClientIp

function publicShareRetryAfter(request: Request): number | null {
  const key = routeClientIp(request)
  const now = Date.now()
  const recent = (publicShareHits.get(key) ?? []).filter((t) => now - t < PUBLIC_SHARE_WINDOW_MS)
  if (recent.length >= PUBLIC_SHARE_MAX) {
    publicShareHits.set(key, recent)
    return Math.max(1, Math.ceil((PUBLIC_SHARE_WINDOW_MS - (now - recent[0])) / 1000))
  }
  recent.push(now)
  publicShareHits.set(key, recent)
  if (publicShareHits.size > PUBLIC_SHARE_TRACKED_IPS) {
    for (const [other, hits] of publicShareHits) {
      if (hits.every((t) => now - t >= PUBLIC_SHARE_WINDOW_MS)) publicShareHits.delete(other)
    }
    while (publicShareHits.size > PUBLIC_SHARE_TRACKED_IPS) {
      publicShareHits.delete(publicShareHits.keys().next().value as string)
    }
  }
  return null
}

const publicReportHits = new Map<string, number[]>()
const PUBLIC_REPORT_WINDOW_MS = 10 * 60_000
const PUBLIC_REPORT_MAX = 10
const PUBLIC_REPORT_TRACKED_IPS = 5_000

const publicReadHits = new Map<string, number[]>()
const PUBLIC_READ_WINDOW_MS = 60_000
const PUBLIC_READ_MAX = 120
const PUBLIC_READ_TRACKED_IPS = 5_000

function publicReadRetryAfter(request: Request): number | null {
  const key = routeClientIp(request)
  const now = Date.now()
  const recent = (publicReadHits.get(key) ?? []).filter((t) => now - t < PUBLIC_READ_WINDOW_MS)
  if (recent.length >= PUBLIC_READ_MAX) {
    publicReadHits.set(key, recent)
    return Math.max(1, Math.ceil((PUBLIC_READ_WINDOW_MS - (now - recent[0])) / 1000))
  }
  recent.push(now)
  publicReadHits.set(key, recent)
  if (publicReadHits.size > PUBLIC_READ_TRACKED_IPS) {
    for (const [other, hits] of publicReadHits) {
      if (hits.every((t) => now - t >= PUBLIC_READ_WINDOW_MS)) publicReadHits.delete(other)
    }
    while (publicReadHits.size > PUBLIC_READ_TRACKED_IPS) {
      publicReadHits.delete(publicReadHits.keys().next().value as string)
    }
  }
  return null
}

const publicReportTargetHits = new Map<string, number[]>()
const PUBLIC_REPORT_TARGET_MAX = 20

function publicReportTargetRetryAfter(itemId: string): number | null {
  const now = Date.now()
  const recent = (publicReportTargetHits.get(itemId) ?? []).filter(
    (t) => now - t < PUBLIC_REPORT_WINDOW_MS,
  )
  if (recent.length >= PUBLIC_REPORT_TARGET_MAX) {
    publicReportTargetHits.set(itemId, recent)
    return Math.max(1, Math.ceil((PUBLIC_REPORT_WINDOW_MS - (now - recent[0])) / 1000))
  }
  recent.push(now)
  publicReportTargetHits.set(itemId, recent)
  if (publicReportTargetHits.size > 20_000) {
    for (const [other, hits] of publicReportTargetHits) {
      if (hits.every((t) => now - t >= PUBLIC_REPORT_WINDOW_MS)) {
        publicReportTargetHits.delete(other)
      }
    }
    while (publicReportTargetHits.size > 20_000) {
      publicReportTargetHits.delete(publicReportTargetHits.keys().next().value as string)
    }
  }
  return null
}

function publicReportRetryAfter(request: Request): number | null {
  const key = routeClientIp(request)
  const now = Date.now()
  const recent = (publicReportHits.get(key) ?? []).filter((t) => now - t < PUBLIC_REPORT_WINDOW_MS)
  if (recent.length >= PUBLIC_REPORT_MAX) {
    publicReportHits.set(key, recent)
    return Math.max(1, Math.ceil((PUBLIC_REPORT_WINDOW_MS - (now - recent[0])) / 1000))
  }
  recent.push(now)
  publicReportHits.set(key, recent)
  if (publicReportHits.size > PUBLIC_REPORT_TRACKED_IPS) {
    for (const [other, hits] of publicReportHits) {
      if (hits.every((t) => now - t >= PUBLIC_REPORT_WINDOW_MS)) publicReportHits.delete(other)
    }
    while (publicReportHits.size > PUBLIC_REPORT_TRACKED_IPS) {
      publicReportHits.delete(publicReportHits.keys().next().value as string)
    }
  }
  return null
}

const authenticate = authenticateBearerRequest

function auditActionForApi(resource: string, id: string, method: string): string {
  const base = resource
  if (method === 'GET') {
    if (!id) return `${base}.list`
    if (id === 'unlock' || id === 'mek') return `${base}.unlock`
    if (id === 'status') return `${base}.status`
    return `${base}.read`
  }
  if (method === 'POST') {
    if (!id) return `${base}.create`
    return `${base}.${id}`
  }
  if (method === 'DELETE') return `${base}.delete`
  return `${base}.update`
}

async function peekAuditBody(
  request: Request,
  method: string,
): Promise<Record<string, unknown> | null> {
  if (method === 'GET' || method === 'DELETE') {
    return null
  }
  const contentType = request.headers.get('content-type') || ''
  if (!contentType.includes('application/json')) return null
  const length = Number(request.headers.get('content-length') || 0)
  if (Number.isFinite(length) && length > 1_000_000) return null
  try {
    const parsed: unknown = await request.clone().json()
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null
  } catch {
    return null
  }
}

function requireScope(auth: BearerAuth, resource: string, field: 'read' | 'write') {
  if (!scopeOk(auth.scopes, resource, field)) {
    throw new ApiError(403, `This token lacks the ${resource}:${field} permission`)
  }
}

function requireToolsExecute(auth: BearerAuth) {
  if (!scopeOk(auth.scopes, 'tools', 'write') && !auth.scopes.includes('tools:execute')) {
    throw new ApiError(403, 'This token lacks the tools:execute permission')
  }
}

async function bodyOf(request: Request): Promise<Record<string, unknown>> {
  try {
    const parsed: unknown = await request.json()
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {}
  } catch {
    return {}
  }
}

async function handle(request: Request, method: string, splat: string): Promise<Response> {
  if (method === 'OPTIONS') return json({ ok: true })

  const segments = splat.split('/').filter(Boolean)
  if (segments.length === 0) {
    return json({
      name: 'Kylrix API',
      version: 'v1',
      endpoints: [
        '/auth/status',
        '/billing/status',
        '/billing/checkout',
        '/billing/payments',
        '/auth/signin',
        '/auth/otp/send',
        '/auth/otp/verify',
        '/auth/telegram/send',
        '/auth/telegram/verify',
        '/auth/email/send',
        '/auth/email/verify',
        '/auth/username',
        '/auth/keys/password',
        '/me',
        '/preferences',
        '/notifications',
        '/comments',
        '/scheduler/jobs',
        '/token',
        '/pats',
        '/workspaces',
        '/ideas',
        '/notes',
        '/feed',
        '/articles',
        '/goals',
        '/events',
        '/forms',
        '/flows',
        '/chats',
        '/inbox',
        '/threads',
        '/vault',
        '/agents/sessions',
        '/agents/identities',
        '/harnesses',
        '/harnesses/claims',
        '/harnesses/instructors',
        '/tags',
        '/totp',
        '/trash',
        '/search',
        '/generate/secret',
        '/feedback',
        '/objects',
        '/objects/move',
        '/identities',
        '/collaborators/tokens',
        '/security',
        '/admin/audit',
        '/admin/emails/campaign/prepare',
        '/admin/emails/templates',
        '/admin/emails/recipients',
        '/admin/emails/loops',
        '/admin/emails/lists',
        '/admin/emails/contacts/sync',
        '/admin/emails/campaign/sync',
        '/admin/emails/campaign/render',
        '/admin/emails/campaign/preview',
        '/sync/handshake',
      ],
    })
  }

  const publicRequestMeta = auditRequestMetaFromRequest(request)
  const auditPublicApiCall = async (
    action: string,
    response: Response,
    options: {
      accountUserId?: string | null
      actorEmail?: string | null
      resourceType: string
      resourceId?: string | null
      source: string
      error?: string | null
    },
  ): Promise<Response> => {
    try {
      const userId = options.accountUserId ?? null
      await recordAuditEvent({
        accountUserId: userId,
        actorUserId: userId,
        actorEmail: options.actorEmail ?? null,
        actorType: userId ? 'user' : 'anonymous',
        actorId: null,
        onBehalfOfUserId: userId,
        workspaceId: null,
        action,
        resourceType: options.resourceType,
        resourceId: options.resourceId ?? null,
        status: options.error || response.status >= 400 ? 'error' : 'success',
        source: options.source,
        method,
        path: publicRequestMeta.path,
        ip: publicRequestMeta.ip,
        userAgent: publicRequestMeta.userAgent,
        metadata: {
          statusCode: response.status,
          ...(options.error ? { error: options.error.slice(0, 240) } : {}),
        },
      })
    } catch {
      // Auditing must never affect public API responses.
    }
    return response
  }

  const [authResource, authSub] = segments
  if (authResource === 'auth') {
    const sub = (authSub || '').toLowerCase()
    if (method === 'GET' && (sub === 'status' || !sub)) {
      const email = new URL(request.url).searchParams.get('email')
      try {
        return json(await apiAuthStatus(email, routeClientIp(request)))
      } catch (error) {
        return errorResponse(error)
      }
    }
    if (method === 'POST' && (sub === 'signin' || sub === 'login')) {
      try {
        const signedIn = await apiSignIn(await bodyOf(request))
        return await auditPublicApiCall('auth.signin', json(signedIn), {
          accountUserId: signedIn.user.id,
          actorEmail: signedIn.user.email,
          resourceType: 'auth',
          resourceId: signedIn.user.id,
          source: 'api',
        })
      } catch (error) {
        const response = errorResponse(error)
        return await auditPublicApiCall('auth.signin', response, {
          resourceType: 'auth',
          source: 'api',
          error: error instanceof Error ? error.message : 'Sign in failed',
        })
      }
    }
    if (
      method === 'POST' &&
      (sub === 'signup' ||
        sub === 'register' ||
        sub === 'bootstrap' ||
        sub === 'recover' ||
        (segments[1] === 'account' && segments[2] === 'password'))
    ) {
      const message =
        sub === 'bootstrap' || sub === 'recover'
          ? 'Actor bootstrap and masterPass recovery are no longer available over HTTP/MCP. Use passwordless email OTP (POST /api/v1/auth/otp/send then /auth/otp/verify), Telegram OTP sign-in for a connected chat, or owner-approved pairing/OAuth.'
          : 'Password signup and account password setup are disabled. Create or sign in with passwordless email OTP (POST /api/v1/auth/otp/send then /auth/otp/verify). Existing accounts can use email OTP, Telegram OTP, optional existing-password signin when enabled, or owner-approved pairing/OAuth.'
      return await auditPublicApiCall(
        'auth.removed_endpoint',
        json(
          {
            error: message,
            code:
              sub === 'bootstrap' || sub === 'recover'
                ? 'auth_endpoint_removed'
                : 'email_password_signup_disabled',
            endpoints: {
              status: 'GET /api/v1/auth/status',
              emailOtp: ['POST /api/v1/auth/otp/send', 'POST /api/v1/auth/otp/verify'],
              telegramOtp: ['POST /api/v1/auth/telegram/send', 'POST /api/v1/auth/telegram/verify'],
              pairing: 'POST /api/v1/pairing/request',
            },
          },
          410,
        ),
        { resourceType: 'auth', source: 'api', error: message },
      )
    }
    const otpAction = segments[2]
    const isOtpResource = segments[1] === 'otp' || segments[1] === 'telegram'
    if (method === 'POST' && isOtpResource && (otpAction === 'send' || otpAction === 'request')) {
      try {
        const body = await bodyOf(request)
        const rawChannel = String(body.channel ?? '').trim().toLowerCase()
        if (rawChannel && rawChannel !== 'email' && rawChannel !== 'telegram' && rawChannel !== 'auto') {
          throw new ActorAuthError('Choose channel "email" or "telegram".', 400, 'invalid_channel')
        }
        const channel =
          segments[1] === 'telegram'
            ? 'telegram'
            : rawChannel === 'telegram'
              ? 'telegram'
              : 'email'
        const sent =
          channel === 'telegram'
            ? await sendActorTelegramOtp(body, { clientKey: routeClientIp(request) })
            : await sendActorEmailOtp(body, { clientKey: routeClientIp(request) })
        return await auditPublicApiCall(`auth.${channel}.otp.send`, json(sent), {
          resourceType: 'auth',
          source: 'api',
        })
      } catch (error) {
        const response = errorResponse(error)
        return await auditPublicApiCall('auth.otp.send', response, {
          resourceType: 'auth',
          source: 'api',
          error: error instanceof Error ? error.message : 'OTP send failed',
        })
      }
    }
    if (method === 'POST' && isOtpResource && otpAction === 'verify') {
      try {
        const body = await bodyOf(request)
        const rawChannel = String(body.channel ?? '').trim().toLowerCase()
        if (rawChannel && rawChannel !== 'email' && rawChannel !== 'telegram' && rawChannel !== 'auto') {
          throw new ActorAuthError('Choose channel "email" or "telegram".', 400, 'invalid_channel')
        }
        const channel =
          segments[1] === 'telegram'
            ? 'telegram'
            : rawChannel === 'telegram'
              ? 'telegram'
              : 'email'
        const verified =
          channel === 'telegram'
            ? await verifyActorTelegramOtp(body, {
                clientKey: routeClientIp(request),
                source: 'api',
              })
            : await verifyActorEmailOtp(body, {
                clientKey: routeClientIp(request),
                source: 'api',
              })
        return await auditPublicApiCall(`auth.${channel}.otp.verify`, json(verified), {
          accountUserId: String(verified.accountId ?? '') || null,
          actorEmail: typeof verified.email === 'string' ? verified.email : null,
          resourceType: 'auth',
          resourceId: String(verified.accountId ?? '') || null,
          source: 'api',
        })
      } catch (error) {
        const response = errorResponse(error)
        return await auditPublicApiCall('auth.otp.verify', response, {
          resourceType: 'auth',
          source: 'api',
          error: error instanceof Error ? error.message : 'OTP verification failed',
        })
      }
    }
    if (
      method === 'POST' &&
      ((segments[1] === 'email' && (segments[2] === 'send' || segments[2] === 'verification')) ||
        (segments[1] === 'email' && segments[2] === 'verify') ||
        segments[1] === 'username' ||
        (segments[1] === 'keys' && segments[2] === 'password'))
    ) {
      let actorAuth: BearerAuth | null = null
      try {
        actorAuth = await authenticate(request)
      } catch (error) {
        return errorResponse(error)
      }
      if (!actorAuth) return json({ error: 'Missing or invalid token' }, 401)
      try {
        requireScope(actorAuth, 'profile', 'read')
      } catch (error) {
        return errorResponse(error)
      }
      const clientKey = routeClientIp(request)
      const body = await bodyOf(request)
      const action =
        segments[1] === 'email' && segments[2] === 'verify'
          ? 'auth.email.verify'
          : segments[1] === 'email'
            ? 'auth.email.send'
            : segments[1] === 'username'
              ? 'auth.username.claim'
              : 'auth.keys.password'
      try {
        const result =
          segments[1] === 'email' && segments[2] === 'verify'
            ? await verifyActorEmail(actorAuth.userId, body, { clientKey })
            : segments[1] === 'email'
              ? await sendActorEmailVerification(actorAuth.userId, body, { clientKey })
              : segments[1] === 'username'
                ? await claimActorUsername(actorAuth.userId, body)
                : await setActorMasterPassword(actorAuth.userId, body)
        return await auditPublicApiCall(action, json(result), {
          accountUserId: actorAuth.userId,
          resourceType: 'auth',
          resourceId: actorAuth.userId,
          source: 'api',
        })
      } catch (error) {
        const response = errorResponse(error)
        return await auditPublicApiCall(action, response, {
          accountUserId: actorAuth.userId,
          resourceType: 'auth',
          resourceId: actorAuth.userId,
          source: 'api',
          error: error instanceof Error ? error.message : 'Actor auth action failed',
        })
      }
    }
    return json({ error: 'Auth endpoint not found' }, 404)
  }

  if (segments[0] === 'feedback' && segments.length === 1 && method === 'POST') {
    const clientKey = routeClientIp(request)
    const optionalActor = request.headers.get('authorization')
      ? await authenticate(request).catch(() => null)
      : null
    try {
      const response = json(
        await apiSubmitFeedback(await bodyOf(request), optionalActor?.userId ?? null, clientKey),
        201,
      )
      return await auditPublicApiCall('feedback.submit', response, {
        accountUserId: optionalActor?.userId ?? null,
        resourceType: 'feedback',
        source: optionalActor ? 'api' : 'public',
      })
    } catch (error) {
      const response = errorResponse(error)
      return await auditPublicApiCall('feedback.submit', response, {
        accountUserId: optionalActor?.userId ?? null,
        resourceType: 'feedback',
        source: optionalActor ? 'api' : 'public',
        error: error instanceof Error ? error.message : 'Feedback failed',
      })
    }
  }

  const isSecretGenerateRoute =
    (segments[0] === 'generate' &&
      (segments.length === 1 || (segments.length === 2 && segments[1] === 'secret'))) ||
    (segments[0] === 'secrets' && segments[1] === 'generate' && segments.length === 2)
  if (
    isSecretGenerateRoute &&
    (method === 'GET' || method === 'POST')
  ) {
    const retryAfter = publicShareRetryAfter(request)
    if (retryAfter !== null) {
      return json(
        {
          ok: false,
          error: {
            code: 'rate_limited',
            message: 'Too many secret generation requests. Wait a minute and try again.',
            retry_after_sec: retryAfter,
          },
        },
        429,
        { 'retry-after': String(retryAfter) },
      )
    }
    try {
      let input: Record<string, unknown> = {}
      if (method === 'POST') {
        input = await bodyOf(request)
      } else {
        const params = new URL(request.url).searchParams
        for (const key of [
          'length',
          'charset',
          'alphabet',
          'uppercase',
          'lowercase',
          'digits',
          'symbols',
          'excludeAmbiguous',
          'prefix',
          'suffix',
        ]) {
          const value = params.get(key)
          if (value !== null) input[key] = value
        }
      }
      return json(apiGenerateSecret(input))
    } catch (error) {
      return errorResponse(error)
    }
  }

  if (
    method === 'GET' &&
    segments[2] &&
    ((segments[0] === 'vault' && segments[1] === 'public') ||
      (segments[0] === 'public' && segments[1] === 'vault'))
  ) {
    const readRetryAfter = publicReadRetryAfter(request)
    if (readRetryAfter !== null) {
      return json(
        {
          ok: false,
          error: {
            code: 'rate_limited',
            message: 'Too many public reads. Slow down and try again.',
            retry_after_sec: readRetryAfter,
          },
        },
        429,
        { 'retry-after': String(readRetryAfter) },
      )
    }
    const url = new URL(request.url)
    const format = url.searchParams.get('format')
    try {
      const result = await apiGetPublicVaultItem(segments.slice(2).join('/'), {
        shareKey: request.headers.get('x-share-key'),
        format,
        pure: url.searchParams.get('pure') === '1' || url.searchParams.get('pure') === 'true',
      })
      const isTextFormat =
        format === 'env' ||
        format === 'dotenv' ||
        format === 'names' ||
        format === 'names-only' ||
        format === 'names_only' ||
        format === 'env-names' ||
        format === 'env-names-only' ||
        format === 'keys'
      if (isTextFormat && request.headers.get('accept')?.includes('text/plain')) {
        const response = new Response(
          typeof result.envText === 'string' ? result.envText : '',
          {
            headers: {
              'content-type': 'text/plain; charset=utf-8',
              'access-control-allow-origin': '*',
            },
          },
        )
        return await auditPublicApiCall('vault.public_read', response, {
          resourceType: 'vault',
          resourceId: segments.slice(2).join('/'),
          source: 'public',
        })
      }
      const response = json(result)
      return await auditPublicApiCall('vault.public_read', response, {
        resourceType: 'vault',
        resourceId: segments.slice(2).join('/'),
        source: 'public',
      })
    } catch (error) {
      const response = errorResponse(error)
      return await auditPublicApiCall('vault.public_read', response, {
        resourceType: 'vault',
        resourceId: segments.slice(2).join('/'),
        source: 'public',
        error: error instanceof Error ? error.message : 'Public vault read failed',
      })
    }
  }

  if (
    method === 'POST' &&
    segments.length >= 4 &&
    segments[3] === 'report' &&
    ((segments[0] === 'vault' && segments[1] === 'public') ||
      (segments[0] === 'public' && segments[1] === 'vault'))
  ) {
    const retryAfter = publicReportRetryAfter(request)
    if (retryAfter !== null) {
      return json(
        {
          ok: false,
          error: {
            code: 'rate_limited',
            message: 'Too many reports. Wait a few minutes and try again.',
            retry_after_sec: retryAfter,
          },
        },
        429,
        { 'retry-after': String(retryAfter) },
      )
    }
    const itemId = segments.slice(2, -1).join('/')
    const targetRetryAfter = publicReportTargetRetryAfter(itemId)
    if (targetRetryAfter !== null) {
      return json(
        {
          ok: false,
          error: {
            code: 'rate_limited',
            message: 'Too many reports for this item. Try again later.',
            retry_after_sec: targetRetryAfter,
          },
        },
        429,
        { 'retry-after': String(targetRetryAfter) },
      )
    }
    try {
      const body = await bodyOf(request)
      const session = await rawAuth!.api
        .getSession({ headers: request.headers })
        .catch(() => null)
      const reasonParts = [body.reason, body.details]
        .filter((part): part is string => typeof part === 'string' && part.trim().length > 0)
        .map((part) => part.trim())
      const outcome = await reportPublicVaultItem({
        itemId,
        reporterKey: publicVaultReporterKeyFromRequest(request, session?.user.id ?? null),
        reason: reasonParts.join(' — ') || undefined,
        reporterUserId: session?.user.id ?? null,
      })
      if (outcome.status === 'not_found') {
        return json(
          { ok: false, error: { code: 'not_found', message: 'Public secret not found or is not shared publicly' } },
          404,
        )
      }
      if (outcome.status === 'owner') {
        return json(
          {
            ok: false,
            error: {
              code: 'owner_cannot_report',
              message: 'This is your own item. Turn sharing off from your vault instead.',
            },
          },
          400,
        )
      }
      return json({
        ok: true,
        data: {
          reported: outcome.status === 'recorded' || outcome.status === 'suspended',
          alreadyReported: outcome.status === 'already_reported',
          alreadySuspended: outcome.status === 'already_suspended',
          reportCount: outcome.reportCount,
          threshold: outcome.threshold,
          suspended: outcome.suspended,
          suspendedAt: outcome.suspendedAt,
        },
      })
    } catch (error) {
      return errorResponse(error)
    }
  }

  if (segments[0] === 'pairing') {
    const sub = (segments[1] ?? '').toLowerCase()
    if (method === 'POST' && sub === 'request') {
      const retryAfter = publicShareRetryAfter(request)
      if (retryAfter !== null) {
        return json(
          {
            ok: false,
            error: {
              code: 'rate_limited',
              message: 'Too many pairing requests. Wait a few minutes and try again.',
              retry_after_sec: retryAfter,
            },
          },
          429,
          { 'retry-after': String(retryAfter) },
        )
      }
      try {
        const baseUrl = new URL(request.url).origin
        return json({ ok: true, data: await requestPairing(await bodyOf(request), baseUrl) })
      } catch (error) {
        return errorResponse(error)
      }
    }
    if (method === 'GET' && sub === 'verify') {
      const retryAfter = publicShareRetryAfter(request)
      if (retryAfter !== null) {
        return json(
          {
            ok: false,
            error: {
              code: 'rate_limited',
              message: 'Too many pairing lookups. Wait a minute and try again.',
              retry_after_sec: retryAfter,
            },
          },
          429,
          { 'retry-after': String(retryAfter) },
        )
      }
      const code = new URL(request.url).searchParams.get('code') ?? ''
      if (!code) return json({ ok: false, error: { code: 'bad_request', message: 'Pairing code is required' } }, 400)
      try {
        const session = await lookupPairingByUserCode(code)
        return json({ ok: true, data: session ? { found: true, session } : { found: false } })
      } catch (error) {
        return errorResponse(error)
      }
    }
    if (method === 'POST' && sub === 'approve') {
      try {
        const body = await bodyOf(request)
        const code = String(body.code ?? body.userCode ?? '').trim()
        const action = body.action === 'deny' ? 'deny' : 'approve'
        if (!code) {
          return json({ ok: false, error: { code: 'bad_request', message: 'userCode is required' } }, 400)
        }
        // Approval is a browser action: only the cookie session that completed
        // the authorize gate may hand out a pairing credential. Bearer tokens
        // are explicitly not accepted here.
        const session = await betterAuth.api
          .getSession({ headers: request.headers })
          .catch(() => null)
        const userId = session?.user.id ?? null
        if (!userId || !session) {
          return json(
            {
              ok: false,
              error: {
                code: 'unauthorized',
                message: 'Sign in on this browser to review this pairing request, then try again.',
              },
            },
            401,
          )
        }
        const result = await decidePairing({
          userCode: code,
          userId,
          action,
          grantedScopes: body.grantedScopes,
          sessionId: session.session.id,
        })
        if (!result.ok) {
          return json(
            {
              ok: false,
              error: {
                code: result.code ?? 'pairing_failed',
                message: result.error ?? 'Pairing failed',
              },
            },
            result.code === 'authorize_gate_required' ? 403 : 400,
          )
        }
        return json({ ok: true, data: result })
      } catch (error) {
        return errorResponse(error)
      }
    }
    if (method === 'POST' && sub === 'exchange') {
      try {
        const body = await bodyOf(request)
        const deviceCode = String(body.device_code ?? body.deviceCode ?? '').trim()
        const result = await exchangePairingDeviceCode(deviceCode)
        if (result.status === 'authorization_pending') {
          return json(
            { ok: false, error: { code: 'authorization_pending', message: 'Authorization pending user approval' } },
            428,
          )
        }
        if (result.status === 'expired') {
          return json({ ok: false, error: { code: 'expired_token', message: result.error } }, 400)
        }
        if (result.status === 'access_denied') {
          return json({ ok: false, error: { code: 'access_denied', message: result.error } }, 403)
        }
        return json({
          ok: true,
          data: {
            access_token: result.token,
            token_type: 'Bearer',
            user_id: result.userId,
            scopes: result.scopes,
          },
        })
      } catch (error) {
        return errorResponse(error)
      }
    }
    return json({ ok: false, error: { code: 'not_found', message: 'Not found' } }, 404)
  }

  const publicFormId =
    (segments[0] === 'forms' && segments[1] === 'public' && segments[2]) ||
    (segments[0] === 'public' && segments[1] === 'forms' && segments[2])
      ? segments[2]
      : null
  if (publicFormId) {
    const rest = (segments[0] === 'forms' ? segments.slice(3) : segments.slice(3)).filter(Boolean)
    const leaf = rest[0]
    const authHeader = request.headers.get('authorization') || request.headers.get('x-api-key')
    const optionalActor = authHeader ? await authenticate(request).catch(() => null) : null
    if (method === 'GET' && !leaf) {
      const retryAfter = publicShareRetryAfter(request)
      if (retryAfter !== null) {
        return json(
          { ok: false, error: { code: 'rate_limited', message: 'Too many requests. Try again shortly.', retry_after_sec: retryAfter } },
          429,
          { 'retry-after': String(retryAfter) },
        )
      }
      const form = await getPublicFormForId(publicFormId)
      if (!form) return json({ ok: false, error: { code: 'not_found', message: 'Form not found' } }, 404)
      return json({ ok: true, data: form })
    }
    if (
      (method === 'GET' || method === 'POST') &&
      (leaf === 'responses' || leaf === 'submission') &&
      !rest[1]
    ) {
      const retryAfter = publicShareRetryAfter(request)
      if (retryAfter !== null) {
        return json(
          { ok: false, error: { code: 'rate_limited', message: 'Too many requests. Try again shortly.', retry_after_sec: retryAfter } },
          429,
          { 'retry-after': String(retryAfter) },
        )
      }
      try {
        if (optionalActor) {
          await assertActorResourceAccess(
            optionalActor,
            'form',
            publicFormId,
            method === 'POST' ? 'write' : 'read',
          )
        }
        if (method === 'GET') {
          const url = new URL(request.url)
          const submission = await getPublicFormSubmissionForUser({
            formId: publicFormId,
            visitorId: url.searchParams.get('visitorId') ?? undefined,
            userId: optionalActor?.userId ?? null,
            headers: request.headers,
          })
          if (!submission) return json({ ok: false, error: { code: 'not_found', message: 'Submission not found' } }, 404)
          return json({ ok: true, data: submission })
        }
        const body = await bodyOf(request)
        const result = await submitFormResponseForUser({
          formId: publicFormId,
          answers:
            body.answers && typeof body.answers === 'object'
              ? (body.answers as Record<string, string>)
              : {},
          visitorId: typeof body.visitorId === 'string' ? body.visitorId : undefined,
          responseId: typeof body.responseId === 'string' ? body.responseId : undefined,
          userId: optionalActor?.userId ?? null,
          headers: request.headers,
        })
        return json({ ok: true, data: result }, 201)
      } catch (error) {
        if (error instanceof ApiError) throw error
        throw new ApiError(400, error instanceof Error ? error.message : 'Could not submit form')
      }
    }
    return json({ ok: false, error: { code: 'not_found', message: 'Not found' } }, 404)
  }

  if (method === 'GET') {
    const hasAuthHeader = Boolean(
      request.headers.get('authorization') || request.headers.get('x-api-key'),
    )
    const isPublicFeedPath =
      !hasAuthHeader &&
      ((segments[0] === 'feed' &&
        (segments.length === 1 ||
          (segments.length === 2 && segments[1] !== 'publish' && segments[1] !== 'unpublish') ||
          (segments.length === 3 && segments[2] === 'comments'))) ||
        (segments[0] === 'public' && segments[1] === 'feed'))
    if (isPublicFeedPath) {
      const retryAfter = publicShareRetryAfter(request)
      if (retryAfter !== null) {
        return new Response(
          JSON.stringify({
            ok: false,
            error: {
              code: 'rate_limited',
              message: 'Too many requests. Wait a few minutes and try again.',
              retry_after_sec: retryAfter,
            },
          }),
          {
            status: 429,
            headers: {
              'content-type': 'application/json',
              'access-control-allow-origin': '*',
              'retry-after': String(retryAfter),
            },
          },
        )
      }
      const feedId = segments[0] === 'feed' ? segments[1] : segments[2]
      try {
        if (feedId) {
          const item = await readFeedItem(feedId)
          if (!item || !item.isPublished || item.isDeleted) {
            return json({ ok: false, error: { code: 'not_found', message: 'Feed item not found' } }, 404)
          }
          if (segments[2] === 'comments') {
            return json({ ok: true, data: await listFeedComments(feedId, null) })
          }
          return json({ ok: true, data: item })
        }
        const url = new URL(request.url)
        const limitParam = Number(url.searchParams.get('limit'))
        const items = await apiListFeed({
          limit: Number.isFinite(limitParam) && limitParam > 0 ? limitParam : undefined,
          category: url.searchParams.get('category'),
          sourceKind: url.searchParams.get('sourceKind'),
          authorHandle: url.searchParams.get('author') ?? url.searchParams.get('handle'),
        })
        return json({ ok: true, data: items })
      } catch (error) {
        return errorResponse(error)
      }
    }

    if (!hasAuthHeader && segments[0] === 'articles' && segments[1] && !segments[2]) {
      const retryAfter = publicShareRetryAfter(request)
      if (retryAfter !== null) {
        return new Response(
          JSON.stringify({
            ok: false,
            error: {
              code: 'rate_limited',
              message: 'Too many requests. Wait a few minutes and try again.',
              retry_after_sec: retryAfter,
            },
          }),
          {
            status: 429,
            headers: {
              'content-type': 'application/json',
              'access-control-allow-origin': '*',
              'retry-after': String(retryAfter),
            },
          },
        )
      }
      const article = await readPublicArticle(segments[1]).catch(() => null)
      if (!article) {
        return json({ ok: false, error: { code: 'not_found', message: 'Article not found' } }, 404)
      }
      return json({ ok: true, data: article })
    }

    if (
      !hasAuthHeader &&
      segments[0] === 'articles' &&
      segments[1] &&
      segments[2] === 'chapters' &&
      !segments[3]
    ) {
      const article = await readPublicArticle(segments[1]).catch(() => null)
      if (!article) {
        return json({ ok: false, error: { code: 'not_found', message: 'Article not found' } }, 404)
      }
      return json({ ok: true, data: article.chapters })
    }

    const publicObjectKind =
      segments[0] === 'public' && ['goals', 'events', 'flows'].includes(segments[1] ?? '')
        ? segments[1]
        : segments[0] === 'goals' || segments[0] === 'events' || segments[0] === 'flows'
          ? segments[1] === 'public'
            ? segments[0]
            : null
          : null
    const publicObjectId =
      publicObjectKind && segments[2] && !segments[3] ? segments[2] : null
    if (!hasAuthHeader && publicObjectKind && publicObjectId) {
      const retryAfter = publicShareRetryAfter(request)
      if (retryAfter !== null) {
        return json(
          {
            ok: false,
            error: {
              code: 'rate_limited',
              message: 'Too many public reads. Slow down and try again.',
              retry_after_sec: retryAfter,
            },
          },
          429,
          { 'retry-after': String(retryAfter) },
        )
      }
      const data =
        publicObjectKind === 'goals'
          ? await getPublicGoalById(publicObjectId)
          : publicObjectKind === 'events'
            ? await getPublicEventById(publicObjectId)
            : await getPublicFlowById(publicObjectId)
      if (!data) {
        return json(
          {
            ok: false,
            error: {
              code: 'not_found',
              message:
                publicObjectKind === 'goals'
                  ? 'Goal not found'
                  : publicObjectKind === 'events'
                    ? 'Event not found'
                    : 'Flow not found',
            },
          },
          404,
        )
      }
      return json({ ok: true, data })
    }

    const publicNoteId =
      (segments[0] === 'notes' || segments[0] === 'ideas') && segments[1] === 'public'
        ? segments[2]
        : segments[0] === 'public' && (segments[1] === 'notes' || segments[1] === 'ideas')
          ? segments[2]
          : null
    if (publicNoteId) {
      const retryAfter = publicShareRetryAfter(request)
      if (retryAfter !== null) {
        return new Response(
          JSON.stringify({
            ok: false,
            error: {
              code: 'rate_limited',
              message: 'Too many requests. Wait a few minutes and try again.',
              retry_after_sec: retryAfter,
            },
          }),
          {
            status: 429,
            headers: {
              'content-type': 'application/json',
              'access-control-allow-origin': '*',
              'retry-after': String(retryAfter),
            },
          },
        )
      }
      const idea = await readPublicIdea(publicNoteId)
      if (!idea) {
        return json({ ok: false, error: { code: 'not_found', message: 'Idea not found' } }, 404)
      }
      return json({ ok: true, data: idea })
    }
  }

  let auth: BearerAuth | null
  try {
    auth = await authenticate(request)
  } catch (error) {
    return errorResponse(error)
  }
  if (!auth) return json({ error: 'Missing or invalid token' }, 401)

  const [resource, id] = segments
  const startedAt = Date.now()
  const actor = auditActorFromBearer(auth)
  const requestMeta = auditRequestMetaFromRequest(request)
  const bodyPeek = await peekAuditBody(request, method)
  const urlWorkspaceId = new URL(request.url).searchParams.get('workspaceId')
  const auditWorkspaceId =
    extractWorkspaceId(bodyPeek) ??
    urlWorkspaceId ??
    auth.workspaceId ??
    (resource === 'workspaces' && id ? id : null)
  const auditApiCall = async (response: Response, caught?: unknown) => {
    try {
      const isVaultPrune = resource === 'vault' && segments[2] === 'prune' && method === 'POST'
      const isCollabToken = resource === 'collaborators' && id === 'tokens' && Boolean(segments[2])
      const auditAction = isVaultPrune
        ? 'vault.prune'
        : isCollabToken
          ? method === 'DELETE'
            ? 'collaborator.key.revoke'
            : method === 'PATCH'
              ? 'collaborator.key.update'
              : method === 'POST'
                ? 'collaborator.key.create'
                : 'collaborator.key.read'
          : auditActionForApi(resource, id, method)
      await recordAuditEvent({
        ...actor,
        workspaceId: auditWorkspaceId ?? null,
        action: auditAction,
        resourceType: resource,
        resourceId: isCollabToken ? segments[2] : id || extractResourceId(bodyPeek),
        status: caught ? 'error' : response.status >= 400 ? 'error' : 'success',
        source: 'api',
        method,
        path: requestMeta.path,
        ip: requestMeta.ip,
        userAgent: requestMeta.userAgent,
        metadata: {
          statusCode: response.status,
          durationMs: Date.now() - startedAt,
          ...(caught instanceof Error ? { error: caught.message.slice(0, 240) } : {}),
          ...(auth.kind ? { authKind: auth.kind } : {}),
          ...(auth.category ? { tokenCategory: auth.category } : {}),
          scopes: auth.scopes.slice(0, 20),
        },
      })
    } catch {
      // Audit failures must never affect API responses.
    }
  }

  try {
    await assertBoundTokenRequest(auth, method, segments)
    const response = await (async (): Promise<Response> => {

    if (resource === 'me' && method === 'GET') {
      requireScope(auth, 'profile', 'read')
      return json(await apiProfile(auth.userId, auth))
    }

    if (resource === 'me' && method === 'PATCH') {
      requireScope(auth, 'profile', 'write')
      const body = await bodyOf(request)
      const patch: {
        displayName?: string
        bio?: string
        website?: string
        banner?: Parameters<typeof updateProfileForUser>[1]['banner']
      } = {}
      if (typeof body.displayName === 'string') patch.displayName = body.displayName
      if (typeof body.bio === 'string') patch.bio = body.bio
      if (typeof body.website === 'string') patch.website = body.website
      if ('banner' in body) {
        patch.banner = (body.banner === null ? null : body.banner) as typeof patch.banner
      }
      await updateProfileForUser(auth.userId, patch)
      const details = await getMyProfileDetailsForUser(auth.userId)
      return json({ ...(details ?? {}), profile: await apiProfile(auth.userId, auth) })
    }

    if (resource === 'preferences' && method === 'GET') {
      requireScope(auth, 'profile', 'read')
      return json(await getPreferencesForUser(auth.userId))
    }

    if (resource === 'preferences' && method === 'PATCH') {
      requireScope(auth, 'profile', 'write')
      const body = await bodyOf(request)
      return json(await updatePreferencesForUser(auth.userId, body.preferences ?? body))
    }

    if (resource === 'notifications') {
      assertActorWorkspaceUnrestricted(
        auth,
        'This OAuth client is limited to selected workspaces and cannot access account-wide notifications',
      )
      if (method === 'GET' && !id) {
        requireScope(auth, 'profile', 'read')
        const [notifications, unreadCount] = await Promise.all([
          listNotificationsForUser(auth.userId),
          countUnreadNotificationsForUser(auth.userId),
        ])
        return json({ notifications, unreadCount })
      }
      if (method === 'GET' && id === 'count') {
        requireScope(auth, 'profile', 'read')
        return json({ unreadCount: await countUnreadNotificationsForUser(auth.userId) })
      }
      if (method === 'POST' && id === 'read-all') {
        requireScope(auth, 'profile', 'write')
        return json(await markAllNotificationsReadForUser(auth.userId))
      }
      if ((method === 'POST' || method === 'PATCH') && id && segments[2] === 'read' && !segments[3]) {
        requireScope(auth, 'profile', 'write')
        return json(await markNotificationReadForUser(auth.userId, id))
      }
    }

    if (resource === 'agent' && id === 'guide' && method === 'GET') {
      requireScope(auth, 'profile', 'read')
      const url = new URL(request.url)
      return json(
        apiGetAgentGuide({
          workspaceId: url.searchParams.get('workspaceId'),
          repo: url.searchParams.get('repo'),
          existingVersion: url.searchParams.get('existingVersion'),
        }),
      )
    }

    if ((resource === 'export' || resource === 'export-data') && !id) {
      if (method === 'GET' || method === 'POST') {
        requireScope(auth, 'profile', 'read')
        requireScope(auth, 'notes', 'read')
        requireScope(auth, 'goals', 'read')
        requireScope(auth, 'events', 'read')
        requireScope(auth, 'forms', 'read')
        requireScope(auth, 'flows', 'read')
        requireScope(auth, 'vault', 'read')
        assertActorWorkspaceUnrestricted(
          auth,
          'This OAuth client is limited to selected workspaces and cannot export the full account',
        )
        if (method === 'POST') await bodyOf(request)
        return json(await exportAccountDataForUser(auth.userId))
      }
    }

    if (resource === 'tools') {
      return json(
        {
          ok: false,
          error: {
            code: 'gone',
            message:
              'Use REST resource routes (e.g. POST /api/v1/ideas). Tool execution is not a public API.',
          },
        },
        410,
      )
    }

    if (resource === 'objects' && !id && method === 'GET') {
      requireScope(auth, 'objects', 'read')
      const url = new URL(request.url)
      const limitParam = Number(url.searchParams.get('limit'))
      return json(
        await apiListObjects(
          auth.userId,
          {
            limit: Number.isFinite(limitParam) && limitParam > 0 ? limitParam : undefined,
            workspaceId: url.searchParams.get('workspaceId'),
          },
          auth,
        ),
      )
    }

    if (resource === 'objects' && id === 'move' && !segments[2] && method === 'POST') {
      requireScope(auth, 'objects', 'write')
      const body = await bodyOf(request)
      const kind = String(body.kind ?? body.entityKind ?? '').trim()
      const objectId = String(body.id ?? body.entityId ?? '').trim()
      if (!kind || !objectId) throw new ApiError(400, 'kind and id are required')
      try {
        return json(
          await moveObjectForUser(auth.userId, {
            kind,
            id: objectId,
            targetWorkspaceId:
              body.targetWorkspaceId === undefined ? undefined : (body.targetWorkspaceId as string | null),
            sourceWorkspaceId:
              body.sourceWorkspaceId === undefined ? undefined : (body.sourceWorkspaceId as string | null),
            vault: body.vault as Parameters<typeof moveObjectForUser>[1]['vault'],
            totp: body.totp as Parameters<typeof moveObjectForUser>[1]['totp'],
          }, auth),
        )
      } catch (error) {
        throw new ApiError(400, error instanceof Error ? error.message : 'Could not move item')
      }
    }

    if (resource === 'comments') {
      const resolveTarget = (targetTypeRaw: string) => {
        const normalized = targetTypeRaw.trim().toLowerCase()
        if (!normalized || normalized === 'note' || normalized === 'notes' || normalized === 'idea' || normalized === 'ideas') {
          return { isNote: true, objectType: 'note' as const, scopeResource: 'notes' }
        }
        if (normalized === 'goals' || normalized === 'goal') {
          return { isNote: false, objectType: 'goal' as const, scopeResource: 'goals' }
        }
        if (normalized === 'events' || normalized === 'event') {
          return { isNote: false, objectType: 'event' as const, scopeResource: 'events' }
        }
        if (normalized === 'forms' || normalized === 'form') {
          return { isNote: false, objectType: 'form' as const, scopeResource: 'forms' }
        }
        if (normalized === 'flows' || normalized === 'flow') {
          return { isNote: false, objectType: 'flow' as const, scopeResource: 'flows' }
        }
        if (normalized === 'agent' || normalized === 'agents' || normalized === 'agent_session') {
          return { isNote: false, objectType: 'agent_session' as const, scopeResource: 'agents' }
        }
        if (normalized === 'vault' || normalized === 'vault_item') {
          return { isNote: false, objectType: 'vault' as const, scopeResource: 'vault' }
        }
        if (normalized === 'totp' || normalized === 'authenticator' || normalized === 'authenticators') {
          return { isNote: false, objectType: 'totp' as const, scopeResource: 'vault' }
        }
        const type = parseCommentTargetType(normalized)
        if (type === 'event') return { isNote: false, objectType: 'event' as const, scopeResource: 'events' }
        if (type === 'form') return { isNote: false, objectType: 'form' as const, scopeResource: 'forms' }
        if (type === 'flow') return { isNote: false, objectType: 'flow' as const, scopeResource: 'flows' }
        if (type === 'agent_session') {
          return { isNote: false, objectType: 'agent_session' as const, scopeResource: 'agents' }
        }
        if (type === 'vault' || type === 'totp') {
          return { isNote: false, objectType: type, scopeResource: 'vault' }
        }
        return { isNote: false, objectType: 'goal' as const, scopeResource: 'goals' }
      }
      if (method === 'GET') {
        const url = new URL(request.url)
        const targetType = url.searchParams.get('targetType') ?? url.searchParams.get('resourceType') ?? 'note'
        const targetId = url.searchParams.get('targetId') ?? url.searchParams.get('resourceId') ?? id
        if (!targetId) throw new ApiError(400, 'targetId is required')
        const target = resolveTarget(targetType)
        requireScope(auth, target.scopeResource, 'read')
        await assertActorResourceAccess(auth, target.objectType, targetId, 'read')
        return json(
          target.isNote
            ? await listNoteCommentsForUser(auth.userId, targetId)
            : await listObjectCommentsForUser(auth.userId, target.objectType, targetId),
        )
      }
      if (method === 'POST') {
        const body = await bodyOf(request)
        const targetType = String(body.targetType ?? body.resourceType ?? 'note')
        const targetId = String(body.targetId ?? body.resourceId ?? body.id ?? (id || '')).trim()
        const content = String(body.content ?? '')
        if (!targetId) throw new ApiError(400, 'targetId is required')
        const target = resolveTarget(targetType)
        requireScope(auth, target.scopeResource, 'write')
        await assertActorResourceAccess(auth, target.objectType, targetId, 'write')
        const profile = await apiProfile(auth.userId, auth)
        const commentActor = { id: auth.userId, name: profile.name || 'Someone' }
        try {
          const result = target.isNote
            ? await addNoteCommentForUser(commentActor, targetId, content)
            : await addObjectCommentForUser(commentActor, target.objectType, targetId, content)
          return json(result, 201)
        } catch (error) {
          throw new ApiError(400, error instanceof Error ? error.message : 'Could not add comment')
        }
      }
    }

    if (resource === 'identities' && !id && method === 'GET') {
      requireScope(auth, 'profile', 'read')
      return json(await apiListIdentities(auth.userId))
    }

    if (resource === 'billing' && id === 'status' && method === 'GET') {
      requireScope(auth, 'billing', 'read')
      return json(await apiBillingStatus(auth.userId))
    }

    if (resource === 'billing' && id === 'payments') {
      const paymentId = String(segments[2] ?? '').trim()
      const paymentAction = String(segments[3] ?? '').toLowerCase()
      if (!paymentId && method === 'GET') {
        requireScope(auth, 'billing', 'read')
        const url = new URL(request.url)
        const rawLimit = Number.parseInt(url.searchParams.get('limit') ?? '', 10)
        return json(
          await listBillingPayments(auth.userId, {
            status: url.searchParams.get('status'),
            limit: Number.isFinite(rawLimit) ? rawLimit : undefined,
          }),
        )
      }
      if (!paymentId) throw new ApiError(400, 'paymentId is required')
      if (!paymentAction && method === 'GET') {
        requireScope(auth, 'billing', 'read')
        return json(await getBillingPayment(auth.userId, paymentId))
      }
      if (paymentAction === 'refresh' && method === 'POST') {
        requireScope(auth, 'billing', 'write')
        return json(await refreshBillingPayment(auth.userId, paymentId))
      }
      if (paymentAction === 'cancel' && method === 'POST') {
        requireScope(auth, 'billing', 'write')
        return json(await cancelBillingPayment(auth.userId, paymentId))
      }
      if (paymentAction === 'resume' && method === 'POST') {
        requireScope(auth, 'billing', 'write')
        return json(await resumeBillingPayment(auth.userId, paymentId))
      }
      throw new ApiError(404, 'Payment endpoint not found')
    }

    if (resource === 'billing' && id === 'coins' && method === 'GET') {
      requireScope(auth, 'billing', 'read')
      return json(await apiListBillingCoins())
    }

    if (resource === 'billing' && (id === 'checkout' || id === 'pay') && method === 'POST') {
      requireScope(auth, 'billing', 'write')
      const email = await resolveBillingEmail(auth.userId)
      if (!email) throw new ApiError(400, 'Account email missing')
      if (email.endsWith('@unverified.kylrix.local')) {
        throw new ApiError(
          403,
          'Verify a real email before paid checkout: use POST /api/v1/auth/otp/send then /auth/otp/verify, or /auth/email/send then /auth/email/verify.',
          'email_verification_required',
        )
      }
      const body = await bodyOf(request)
      const text = (key: string) =>
        typeof body[key] === 'string' && body[key].trim() ? String(body[key]).trim() : null
      return json(
        await startCheckoutForUser(
          { id: auth.userId, email },
          {
            planId: String(body.planId ?? ''),
            method: String(body.method ?? ''),
            months: typeof body.months === 'number' ? body.months : null,
            seats: typeof body.seats === 'number' ? body.seats : null,
            countryCode: text('countryCode') ?? 'US',
            couponId: text('couponId'),
            giftRecipientId: text('giftRecipientId'),
            giftRecipientName: text('giftRecipientName'),
            giftMessage: text('giftMessage'),
          },
        ),
      )
    }

    if (
      resource === 'billing' &&
      (id === 'coupon' || id === 'claim' || id === 'redeem') &&
      method === 'POST'
    ) {
      requireScope(auth, 'billing', 'write')
      const body = await bodyOf(request)
      return json(await claimCouponForUser(auth.userId, String(body.couponId ?? '')))
    }

    if (resource === 'sync' && id === 'account' && method === 'POST') {
      requireScope(auth, 'profile', 'write')
      return json(await apiSyncAccount(auth.userId, await bodyOf(request)))
    }

    if (resource === 'sync' && (!id || id === 'handshake') && (method === 'GET' || method === 'POST')) {
      requireScope(auth, 'profile', 'read')
      return json(await apiSyncHandshake(auth.userId, auth.tokenId))
    }

    if (resource === 'admin' && (id === 'audit' || id === 'audit-logs') && !segments[2]) {
      if (method === 'GET') {
        requireScope(auth, 'security', 'read')
        const query = Object.fromEntries(new URL(request.url).searchParams.entries())
        return json(
          await listAdminAuditLogsForUser(auth, query, { source: 'api' }),
        )
      }
    }

    if (resource === 'admin' && id === 'stats' && !segments[2] && method === 'GET') {
      requireScope(auth, 'security', 'write')
      return json(
        await runAdminOperation(auth, 'stats', null, {
          source: 'api',
          path: new URL(request.url).pathname,
          method,
        }),
      )
    }

    if (resource === 'admin' && id === 'users' && !segments[2] && method === 'POST') {
      requireScope(auth, 'security', 'write')
      return json(
        await runAdminOperation(auth, 'users.list', await bodyOf(request), {
          source: 'api',
          path: new URL(request.url).pathname,
          method,
        }),
      )
    }

    if (resource === 'admin' && id === 'coupons' && !segments[2]) {
      requireScope(auth, 'security', 'write')
      if (method === 'GET') {
        return json(
          await runAdminOperation(auth, 'coupons.list', null, {
            source: 'api',
            path: new URL(request.url).pathname,
            method,
          }),
        )
      }
      if (method === 'POST') {
        return json(
          await runAdminOperation(auth, 'coupons.create', await bodyOf(request), {
            source: 'api',
            path: new URL(request.url).pathname,
            method,
          }),
        )
      }
    }

    if (resource === 'admin' && id === 'coupons' && segments[2]) {
      requireScope(auth, 'security', 'write')
      if (method === 'DELETE' && !segments[3]) {
        return json(
          await runAdminOperation(auth, 'coupons.delete', { couponId: segments[2] }, {
            source: 'api',
            path: new URL(request.url).pathname,
            method,
          }),
        )
      }
      if (method === 'POST' && segments[3] === 'revoke' && !segments[4]) {
        return json(
          await runAdminOperation(auth, 'coupons.revoke', { couponId: segments[2] }, {
            source: 'api',
            path: new URL(request.url).pathname,
            method,
          }),
        )
      }
    }

    if (resource === 'admin' && id === 'emails' && !segments[2] && method === 'POST') {
      requireScope(auth, 'security', 'write')
      return json(
        await runAdminOperation(auth, 'emails.send', await bodyOf(request), {
          source: 'api',
          path: new URL(request.url).pathname,
          method,
        }),
      )
    }

    if (
      resource === 'admin' &&
      id === 'emails' &&
      segments[2] === 'campaign' &&
      segments[3] === 'prepare' &&
      !segments[4] &&
      method === 'POST'
    ) {
      requireScope(auth, 'security', 'write')
      return json(
        await runAdminOperation(auth, 'emails.campaign.prepare', await bodyOf(request), {
          source: 'api',
          path: new URL(request.url).pathname,
          method,
        }),
      )
    }

    if (resource === 'admin' && id === 'emails' && segments[2] === 'templates') {
      requireScope(auth, 'security', 'write')
      const templateId = segments[3]
      const apiContext = {
        source: 'api' as const,
        path: new URL(request.url).pathname,
        method,
      }
      if (!templateId) {
        if (method === 'GET' && !segments[4]) {
          return json(await runAdminOperation(auth, 'emails.templates.list', null, apiContext))
        }
        if (method === 'POST' && !segments[4]) {
          return json(
            await runAdminOperation(
              auth,
              'emails.templates.create',
              await bodyOf(request),
              apiContext,
            ),
          )
        }
      } else if (!segments[4]) {
        if (method === 'DELETE') {
          return json(
            await runAdminOperation(
              auth,
              'emails.templates.delete',
              { templateId },
              apiContext,
            ),
          )
        }
        if (method === 'POST' || method === 'PATCH' || method === 'PUT') {
          return json(
            await runAdminOperation(
              auth,
              'emails.templates.update',
              { ...(await bodyOf(request)), templateId },
              apiContext,
            ),
          )
        }
      }
    }

    if (resource === 'admin' && id === 'emails' && segments[2] === 'recipients' && !segments[3]) {
      requireScope(auth, 'security', 'write')
      const input =
        method === 'GET'
          ? Object.fromEntries(new URL(request.url).searchParams.entries())
          : await bodyOf(request)
      if (method === 'GET' || method === 'POST') {
        return json(
          await runAdminOperation(auth, 'emails.recipients.list', input, {
            source: 'api',
            path: new URL(request.url).pathname,
            method,
          }),
        )
      }
    }

    if (resource === 'admin' && id === 'emails' && segments[2] === 'loops' && !segments[3] && method === 'GET') {
      requireScope(auth, 'security', 'write')
      return json(
        await runAdminOperation(auth, 'emails.loops.status', null, {
          source: 'api',
          path: new URL(request.url).pathname,
          method,
        }),
      )
    }

    if (resource === 'admin' && id === 'emails' && segments[2] === 'lists' && !segments[3] && method === 'POST') {
      requireScope(auth, 'security', 'write')
      return json(
        await runAdminOperation(auth, 'emails.lists.create', await bodyOf(request), {
          source: 'api',
          path: new URL(request.url).pathname,
          method,
        }),
      )
    }

    if (
      resource === 'admin' &&
      id === 'emails' &&
      segments[2] === 'contacts' &&
      segments[3] === 'sync' &&
      !segments[4] &&
      method === 'POST'
    ) {
      requireScope(auth, 'security', 'write')
      return json(
        await runAdminOperation(auth, 'emails.contacts.sync', await bodyOf(request), {
          source: 'api',
          path: new URL(request.url).pathname,
          method,
        }),
      )
    }

    if (
      resource === 'admin' &&
      id === 'emails' &&
      segments[2] === 'campaign' &&
      segments[3] === 'sync' &&
      !segments[4] &&
      method === 'POST'
    ) {
      requireScope(auth, 'security', 'write')
      return json(
        await runAdminOperation(auth, 'emails.campaign.sync', await bodyOf(request), {
          source: 'api',
          path: new URL(request.url).pathname,
          method,
        }),
      )
    }

    if (
      resource === 'admin' &&
      id === 'emails' &&
      segments[2] === 'campaign' &&
      (segments[3] === 'render' || segments[3] === 'preview') &&
      !segments[4] &&
      method === 'POST'
    ) {
      requireScope(auth, 'security', 'write')
      return json(
        await runAdminOperation(
          auth,
          segments[3] === 'render'
            ? 'emails.campaign.render'
            : 'emails.campaign.preview',
          await bodyOf(request),
          {
            source: 'api',
            path: new URL(request.url).pathname,
            method,
          },
        ),
      )
    }

    if (resource === 'admin' && id === 'seal-key' && !segments[2] && method === 'GET') {
      requireScope(auth, 'security', 'write')
      return json(
        await runAdminOperation(auth, 'seal.status', null, {
          source: 'api',
          path: new URL(request.url).pathname,
          method,
        }),
      )
    }

    if (resource === 'admin' && id === 'billing' && !segments[2] && (method === 'GET' || method === 'POST')) {
      requireScope(auth, 'security', 'write')
      const input =
        method === 'GET'
          ? Object.fromEntries(new URL(request.url).searchParams.entries())
          : await bodyOf(request)
      return json(
        await runAdminOperation(auth, 'billing.overview', input, {
          source: 'api',
          path: new URL(request.url).pathname,
          method,
        }),
      )
    }

    if (resource === 'admin' && id === 'exports' && !segments[2] && method === 'POST') {
      requireScope(auth, 'security', 'write')
      return json(
        await runAdminOperation(auth, 'exports.generate', await bodyOf(request), {
          source: 'api',
          path: new URL(request.url).pathname,
          method,
        }),
      )
    }

    if (resource === 'admin' && id === 'documents' && !segments[2] && method === 'POST') {
      requireScope(auth, 'security', 'write')
      return json(
        await runAdminOperation(auth, 'documents.generate', await bodyOf(request), {
          source: 'api',
          path: new URL(request.url).pathname,
          method,
        }),
      )
    }

    if (resource === 'admin' && id === 'ai' && !segments[2] && method === 'POST') {
      requireScope(auth, 'security', 'write')
      return json(
        await runAdminOperation(auth, 'ai.analyze', await bodyOf(request), {
          source: 'api',
          path: new URL(request.url).pathname,
          method,
        }),
      )
    }

    if (resource === 'security') {
      if (!id && method === 'GET') {
        requireScope(auth, 'security', 'read')
        return json(await apiGetSecurityManager(auth.userId))
      }
      if (id === 'scan' && method === 'POST') {
        requireScope(auth, 'security', 'write')
        return json(await apiScanTokenActivity(auth.userId))
      }
      if (id === 'tokens' && segments[2]) {
        const tokenId = segments[2]
        const action = segments[3]
        if (!action && method === 'DELETE') {
          requireScope(auth, 'security', 'write')
          return json(await apiRevokeTokenRemote(auth.userId, tokenId, await bodyOf(request)))
        }
        if (action === 'report-leak' && method === 'POST') {
          requireScope(auth, 'security', 'write')
          return json(await apiReportTokenLeak(auth.userId, tokenId, await bodyOf(request)))
        }
        if (action === 'restrict' && method === 'POST') {
          requireScope(auth, 'security', 'write')
          return json(await apiRestrictTokenScopes(auth.userId, tokenId, await bodyOf(request)))
        }
        if (action === 'revoke' && method === 'POST') {
          requireScope(auth, 'security', 'write')
          return json(await apiRevokeTokenRemote(auth.userId, tokenId, await bodyOf(request)))
        }
      }
    }

    if (resource === 'collaborators' && id === 'tokens' && !segments[3]) {
      const tokenId = segments[2]
      if (!tokenId) {
        if (method === 'GET') {
          requireScope(auth, 'collaborators', 'read')
          const url = new URL(request.url)
          return json(
            await apiListCollaboratorTokens(auth.userId, {
              resourceType: url.searchParams.get('resourceType'),
              resourceId: url.searchParams.get('resourceId'),
              actor: auth,
            }),
          )
        }
        if (method === 'POST') {
          requireScope(auth, 'collaborators', 'write')
          return json(
            await apiCreateCollaboratorToken(auth.userId, await bodyOf(request), {
              source: 'api',
              actor: auth,
            }),
            201,
          )
        }
      } else {
        if (method === 'GET') {
          requireScope(auth, 'collaborators', 'read')
          return json(await apiGetCollaboratorToken(auth.userId, tokenId, { actor: auth }))
        }
        if (method === 'PATCH' || method === 'POST') {
          requireScope(auth, 'collaborators', 'write')
          return json(
            await apiUpdateCollaboratorToken(
              auth.userId,
              tokenId,
              await bodyOf(request),
              { source: 'api', actor: auth },
            ),
          )
        }
        requireScope(auth, 'collaborators', 'write')
        return json(
          await apiRevokeCollaboratorToken(auth.userId, tokenId, { source: 'api' }),
        )
      }
    }

    if (resource === 'collaborators' && !id) {
      const url = new URL(request.url)
      const resourceType = url.searchParams.get('resourceType')
      const resourceId = url.searchParams.get('resourceId')
      if (method === 'GET') {
        requireScope(auth, 'collaborators', 'read')
        if (resourceType && resourceId) {
          return json(await apiListResourceCollaborators(auth.userId, resourceType, resourceId, auth))
        }
        return json(await apiListSharedWithMe(auth.userId, auth))
      }
      if (method === 'POST') {
        requireScope(auth, 'collaborators', 'write')
        return json(await apiInviteCollaborator(auth.userId, await bodyOf(request), auth), 201)
      }
      if (method === 'PATCH') {
        requireScope(auth, 'collaborators', 'write')
        return json(await apiRespondCollaborator(auth.userId, await bodyOf(request), auth))
      }
      requireScope(auth, 'collaborators', 'write')
      return json(await apiRemoveCollaborator(auth.userId, await bodyOf(request), auth))
    }

    if (resource === 'workspaces' || resource === 'projects') {
      if (method === 'GET' && !id) {
        requireScope(auth, 'workspaces', 'read')
        return json(await apiListWorkspaces(auth.userId, auth))
      }
      if (method === 'POST' && !id) {
        requireScope(auth, 'workspaces', 'write')
        return json(await apiCreateWorkspace(auth.userId, await bodyOf(request), auth), 201)
      }
      if (id && (segments[2] === 'objects' || segments[2] === 'attach') && !segments[3]) {
        if (method === 'POST') {
          requireScope(auth, 'workspaces', 'write')
          requireScope(auth, 'objects', 'write')
          return json(await apiAttachWorkspaceObject(auth.userId, id, await bodyOf(request), auth), 201)
        }
      }
      if (id && segments[2] === 'collaborators') {
        const targetId = segments[3]
        if (method === 'GET' && !targetId) {
          requireScope(auth, 'workspaces', 'read')
          return json(await apiListWorkspaceCollaborators(auth.userId, id, auth))
        }
        if (method === 'POST' && !targetId) {
          requireScope(auth, 'workspaces', 'write')
          return json(
            await apiAddWorkspaceCollaborator(auth.userId, id, await bodyOf(request), auth),
            201,
          )
        }
        if (targetId && (method === 'PATCH' || method === 'POST')) {
          requireScope(auth, 'workspaces', 'write')
          return json(
            await apiUpdateWorkspaceCollaborator(
              auth.userId,
              id,
              targetId,
              await bodyOf(request),
              auth,
            ),
          )
        }
        if (method === 'DELETE' && targetId) {
          requireScope(auth, 'workspaces', 'write')
          return json(await apiRemoveWorkspaceCollaborator(auth.userId, id, targetId, auth))
        }
      }
      if (id && segments[2] === 'invites') {
        const inviteId = segments[3] ? decodeURIComponent(segments[3]) : undefined
        if (method === 'GET' && !inviteId) {
          requireScope(auth, 'workspaces', 'read')
          return json(await apiListWorkspaceInvites(auth.userId, id, auth))
        }
        if (method === 'POST' && !inviteId) {
          requireScope(auth, 'workspaces', 'write')
          const result = await apiCreateWorkspaceInvite(
            auth.userId,
            id,
            await bodyOf(request),
            auth,
          )
          return json(result, result.reused ? 200 : 201)
        }
        if (inviteId && (method === 'PATCH' || method === 'POST')) {
          requireScope(auth, 'workspaces', 'write')
          return json(
            await apiUpdateWorkspaceInvite(
              auth.userId,
              id,
              inviteId,
              await bodyOf(request),
              auth,
            ),
          )
        }
        if (inviteId && method === 'DELETE') {
          requireScope(auth, 'workspaces', 'write')
          return json(await apiRevokeWorkspaceInvite(auth.userId, id, inviteId, auth))
        }
      }
      if (id && !segments[2]) {
        if (method === 'GET') {
          requireScope(auth, 'workspaces', 'read')
          return json(await apiGetWorkspace(auth.userId, id, auth))
        }
        if (method === 'PATCH') {
          requireScope(auth, 'workspaces', 'write')
          return json(await apiUpdateWorkspace(auth.userId, id, await bodyOf(request), auth))
        }
        if (method === 'DELETE') {
          requireScope(auth, 'workspaces', 'write')
          return json(await apiDeleteWorkspace(auth.userId, id, auth))
        }
      }
    }

    if (resource === 'threads') {
      if (method === 'GET' && !id) {
        requireScope(auth, 'chats', 'read')
        const url = new URL(request.url)
        const limitParam = Number(url.searchParams.get('limit'))
        return json(
          await apiListThreads(auth.userId, {
            limit: Number.isFinite(limitParam) && limitParam > 0 ? limitParam : undefined,
            parentKind: url.searchParams.get('parentKind'),
            parentId: url.searchParams.get('parentId'),
            actor: auth,
          }),
        )
      }
      if (method === 'POST' && !id) {
        requireScope(auth, 'chats', 'write')
        return json(await apiEnsureThread(auth.userId, await bodyOf(request), auth))
      }
      if (method === 'GET' && id && !segments[2]) {
        requireScope(auth, 'chats', 'read')
        return json(await apiGetThread(auth.userId, id, auth))
      }
      if (id && segments[2] === 'messages' && method === 'GET') {
        requireScope(auth, 'chats', 'read')
        const limitParam = Number(new URL(request.url).searchParams.get('limit'))
        return json(
          await apiListThreadMessages(
            auth.userId,
            id,
            Number.isFinite(limitParam) && limitParam > 0 ? limitParam : 100,
            auth,
          ),
        )
      }
      if (id && segments[2] === 'messages' && method === 'POST') {
        requireScope(auth, 'chats', 'write')
        return json(await apiSendThreadMessage(auth.userId, id, await bodyOf(request), auth), 201)
      }
    }

    if (resource === 'tags') {
      if (method === 'GET' && !id) {
        requireScope(auth, 'tags', 'read')
        return json(await apiListTags(auth.userId, auth))
      }
      if (method === 'POST' && !id) {
        requireScope(auth, 'tags', 'write')
        return json(await apiCreateTag(auth.userId, await bodyOf(request)), 201)
      }
      if (method === 'DELETE' && id) {
        requireScope(auth, 'tags', 'write')
        return json(await apiDeleteTag(auth.userId, id))
      }
    }

    if (resource === 'search' && method === 'GET') {
      requireScope(auth, 'objects', 'read')
      const query = new URL(request.url).searchParams.get('q') ?? ''
      return json(await apiSearch(auth.userId, query, auth))
    }

    if (resource === 'feed') {
      if (id === 'publish' && !segments[2] && method === 'POST') {
        requireScope(auth, 'feed', 'write')
        return json(await apiPublishToFeed(auth.userId, await bodyOf(request), auth), 201)
      }
      if (id === 'unpublish' && !segments[2] && method === 'POST') {
        requireScope(auth, 'feed', 'write')
        return json(await apiUnpublishFromFeed(auth.userId, await bodyOf(request), auth))
      }
      if (id === 'publishable' && !segments[2] && method === 'GET') {
        requireScope(auth, 'feed', 'read')
        return json(await listPublishableObjectsForUser(auth.userId, auth))
      }
      if (!id && method === 'GET') {
        requireScope(auth, 'feed', 'read')
        const url = new URL(request.url)
        const limitParam = Number(url.searchParams.get('limit'))
        return json(
          await apiListFeed({
            limit: Number.isFinite(limitParam) && limitParam > 0 ? limitParam : undefined,
            category: url.searchParams.get('category'),
            sourceKind: url.searchParams.get('sourceKind'),
            authorHandle: url.searchParams.get('author') ?? url.searchParams.get('handle'),
            viewerId: auth.userId,
          }),
        )
      }
      if (!id && method === 'POST') {
        requireScope(auth, 'feed', 'write')
        return json(await apiCreateFeedItem(auth.userId, await bodyOf(request), auth), 201)
      }
      if (id && segments[2] === 'like' && !segments[3] && method === 'POST') {
        requireScope(auth, 'feed', 'write')
        return json(await apiToggleFeedLike(auth.userId, id))
      }
      if (id && segments[2] === 'repost' && !segments[3] && method === 'POST') {
        requireScope(auth, 'feed', 'write')
        return json(await apiToggleFeedRepost(auth.userId, id, await bodyOf(request)))
      }
      if (id && segments[2] === 'save' && !segments[3] && method === 'POST') {
        requireScope(auth, 'feed', 'write')
        return json(await apiToggleFeedSave(auth.userId, id))
      }
      if (id && segments[2] === 'comments' && !segments[3]) {
        if (method === 'GET') {
          requireScope(auth, 'feed', 'read')
          return json(await apiListFeedComments(id, auth.userId))
        }
        if (method === 'POST') {
          requireScope(auth, 'feed', 'write')
          return json(await apiAddFeedComment(auth.userId, id, await bodyOf(request)), 201)
        }
      }
      if (id && segments[2] === 'comments' && segments[3] && method === 'DELETE') {
        requireScope(auth, 'feed', 'write')
        return json(await apiDeleteFeedComment(auth.userId, segments[3]))
      }
      if (id && segments[2] === 'objects' && !segments[3]) {
        if (method === 'POST') {
          requireScope(auth, 'feed', 'write')
          return json(await apiAttachFeedObject(auth.userId, id, await bodyOf(request), auth), 201)
        }
        if (method === 'DELETE') {
          requireScope(auth, 'feed', 'write')
          return json(await apiDetachFeedObject(auth.userId, id, await bodyOf(request), auth))
        }
      }
      if (id && !segments[2] && method === 'GET') {
        requireScope(auth, 'feed', 'read')
        return json(await apiGetFeedItem(auth.userId, id))
      }
      if (id && !segments[2] && method === 'PATCH') {
        requireScope(auth, 'feed', 'write')
        return json(await apiUpdateFeedItem(auth.userId, id, await bodyOf(request)))
      }
      if (id && !segments[2] && method === 'DELETE') {
        requireScope(auth, 'feed', 'write')
        return json(await apiDeleteFeedItem(auth.userId, id))
      }
    }

    if (resource === 'articles') {
      if (!id && method === 'GET') {
        requireScope(auth, 'feed', 'read')
        const url = new URL(request.url)
        const limitParam = Number(url.searchParams.get('limit'))
        return json(
          await apiListFeed({
            limit: Number.isFinite(limitParam) && limitParam > 0 ? limitParam : undefined,
            category: 'article',
            authorHandle: url.searchParams.get('author') ?? url.searchParams.get('handle'),
          }),
        )
      }
      if (!id && method === 'POST') {
        requireScope(auth, 'feed', 'write')
        return json(await apiCreateArticle(auth.userId, await bodyOf(request), auth), 201)
      }
      if (id && !segments[2] && method === 'GET') {
        requireScope(auth, 'feed', 'read')
        return json(await apiGetArticle(auth.userId, id, auth))
      }
      if (id && !segments[2] && method === 'PATCH') {
        requireScope(auth, 'feed', 'write')
        return json(await apiUpdateArticle(auth.userId, id, await bodyOf(request), auth))
      }
      if (id && !segments[2] && method === 'DELETE') {
        requireScope(auth, 'feed', 'write')
        return json(await apiDeleteArticle(auth.userId, id, auth))
      }
      if (id && segments[2] === 'chapters' && !segments[3]) {
        if (method === 'GET') {
          requireScope(auth, 'feed', 'read')
          return json(await apiListArticleChapters(auth.userId, id))
        }
        if (method === 'POST') {
          requireScope(auth, 'feed', 'write')
          return json(await apiAddArticleChapter(auth.userId, id, await bodyOf(request)), 201)
        }
      }
      if (id && segments[2] === 'chapters' && segments[3] && method === 'DELETE') {
        requireScope(auth, 'feed', 'write')
        return json(await apiRemoveArticleChapter(auth.userId, id, segments[3]))
      }
      if (id && segments[2] === 'chapters' && segments[3] && method === 'POST') {
        requireScope(auth, 'feed', 'write')
        return json(await apiAddArticleChapter(auth.userId, id, { ...(await bodyOf(request)), chapterId: segments[3] }))
      }
      if (id && segments[2] === 'reorder' && method === 'POST') {
        requireScope(auth, 'feed', 'write')
        return json(await apiReorderArticleChapters(auth.userId, id, await bodyOf(request)))
      }
    }

    if (resource === 'ideas' || resource === 'notes') {
      if (method === 'GET' && !id) {
        requireScope(auth, 'notes', 'read')
        const url = new URL(request.url)
        const limitParam = Number(url.searchParams.get('limit'))
        return json(
          await apiListIdeas(
            auth.userId,
            {
              workspaceId: url.searchParams.get('workspaceId'),
              limit: Number.isFinite(limitParam) && limitParam > 0 ? limitParam : undefined,
            },
            auth,
          ),
        )
      }
      if (method === 'POST' && !id) {
        requireScope(auth, 'notes', 'write')
        return json(await apiCreateIdea(auth.userId, await bodyOf(request), 'api', auth), 201)
      }
      if (id && method === 'GET') {
        requireScope(auth, 'notes', 'read')
        return json(await apiGetIdea(auth.userId, id, auth))
      }
      if (id && method === 'PATCH') {
        requireScope(auth, 'notes', 'write')
        return json(await apiUpdateIdea(auth.userId, id, await bodyOf(request), 'api', auth))
      }
      if (id && method === 'DELETE') {
        requireScope(auth, 'notes', 'write')
        return json(await apiDeleteIdea(auth.userId, id, 'api', auth))
      }
    }

    if (resource === 'goals') {
      if (method === 'GET' && !id) {
        requireScope(auth, 'goals', 'read')
        const url = new URL(request.url)
        const limitParam = Number(url.searchParams.get('limit'))
        return json(
          await apiListGoals(
            auth.userId,
            {
              workspaceId: url.searchParams.get('workspaceId'),
              status: url.searchParams.get('status') ?? undefined,
              limit: Number.isFinite(limitParam) && limitParam > 0 ? limitParam : undefined,
            },
            auth,
          ),
        )
      }
      if (method === 'POST' && !id) {
        requireScope(auth, 'goals', 'write')
        return json(await apiCreateGoal(auth.userId, await bodyOf(request), 'api', auth), 201)
      }
      if (id && method === 'GET') {
        requireScope(auth, 'goals', 'read')
        return json(await apiGetGoal(auth.userId, id, auth))
      }
      if (id && method === 'PATCH') {
        requireScope(auth, 'goals', 'write')
        return json(await apiUpdateGoal(auth.userId, id, await bodyOf(request), 'api', auth))
      }
      if (id && method === 'DELETE') {
        requireScope(auth, 'goals', 'write')
        return json(await apiDeleteGoal(auth.userId, id, 'api', auth))
      }
    }

    if (resource === 'chats' || resource === 'inbox') {
      if (resource === 'inbox' && id === 'threads') {
        const threadId = segments[2]
        const leaf = segments[3]
        if (method === 'GET' && threadId && !leaf) {
          requireScope(auth, 'chats', 'read')
          return json(await inboxApiGetThread(auth, threadId))
        }
        if (threadId && leaf === 'messages' && method === 'GET') {
          requireScope(auth, 'chats', 'read')
          const url = new URL(request.url)
          const limitParam = Number(url.searchParams.get('limit'))
          return json(
            await inboxApiListThreadMessages(
              auth,
              threadId,
              Number.isFinite(limitParam) && limitParam > 0 ? limitParam : undefined,
            ),
          )
        }
        if (threadId && leaf === 'messages' && method === 'POST') {
          requireScope(auth, 'chats', 'write')
          return json(await inboxApiSendThreadMessage(auth, threadId, await bodyOf(request)), 201)
        }
        return json({ error: 'Not found' }, 404)
      }
      if (!id && method === 'GET') {
        requireScope(auth, 'chats', 'read')
        const limitParam = Number(new URL(request.url).searchParams.get('limit'))
        return json(
          await inboxApiListConversations(auth, {
            limit: Number.isFinite(limitParam) && limitParam > 0 ? limitParam : undefined,
          }),
        )
      }
      if (!id && method === 'POST') {
        requireScope(auth, 'chats', 'write')
        const body = await bodyOf(request)
        if (
          resource === 'inbox' &&
          (body.inboxType === 'workspace' || body.inboxType === 'personal')
        ) {
          return json(await inboxApiEnsureWorkspaceInbox(auth, body), 201)
        }
        return json(await inboxApiCreateConversation(auth, body), 201)
      }
      if (id && !segments[2] && method === 'GET') {
        requireScope(auth, 'chats', 'read')
        return json(await inboxApiGetConversation(auth, id))
      }
      if (id && !segments[2] && method === 'DELETE') {
        requireScope(auth, 'chats', 'write')
        return json(await inboxApiDeleteConversation(auth, id))
      }
      if (id && segments[2] === 'read' && !segments[3] && method === 'POST') {
        requireScope(auth, 'chats', 'write')
        return json(await inboxApiMarkRead(auth, id))
      }
      if (id && segments[2] === 'messages' && !segments[3] && method === 'GET') {
        requireScope(auth, 'chats', 'read')
        const url = new URL(request.url)
        const limitParam = Number(url.searchParams.get('limit'))
        return json(
          await inboxApiListMessages(auth, id, {
            channelId: url.searchParams.get('channelId') ?? url.searchParams.get('channel') ?? undefined,
            before: url.searchParams.get('before'),
            limit: Number.isFinite(limitParam) && limitParam > 0 ? limitParam : undefined,
            asAgentId: url.searchParams.get('asAgentId'),
          }),
        )
      }
      if (id && segments[2] === 'messages' && !segments[3] && method === 'POST') {
        requireScope(auth, 'chats', 'write')
        return json(await inboxApiSendMessage(auth, id, await bodyOf(request)), 201)
      }
      if (id && segments[2] === 'channels' && !segments[3] && method === 'GET') {
        requireScope(auth, 'chats', 'read')
        return json(await inboxApiListChannels(auth, id))
      }
      if (id && segments[2] === 'channels' && !segments[3] && method === 'POST') {
        requireScope(auth, 'chats', 'write')
        return json(await inboxApiCreateChannel(auth, id, await bodyOf(request)), 201)
      }
      if (id && segments[2] === 'channels' && segments[3] && method === 'PATCH') {
        requireScope(auth, 'chats', 'write')
        return json(
          await inboxApiRenameChannel(auth, id, segments[3], await bodyOf(request)),
        )
      }
      if (id && segments[2] === 'channels' && segments[3] && method === 'DELETE') {
        requireScope(auth, 'chats', 'write')
        return json(await inboxApiDeleteChannel(auth, id, segments[3]))
      }
      if (id && segments[2] === 'threads' && !segments[3] && method === 'GET') {
        requireScope(auth, 'chats', 'read')
        return json(await inboxApiListThreads(auth, id))
      }
      if (id && segments[2] === 'threads' && !segments[3] && method === 'POST') {
        requireScope(auth, 'chats', 'write')
        return json(await inboxApiCreateThread(auth, await bodyOf(request)), 201)
      }
    }

    if (resource === 'forms') {
      if (method === 'GET' && !id) {
        requireScope(auth, 'forms', 'read')
        const url = new URL(request.url)
        const limitParam = Number(url.searchParams.get('limit'))
        return json(
          await apiListForms(
            auth.userId,
            {
              workspaceId: url.searchParams.get('workspaceId'),
              limit: Number.isFinite(limitParam) && limitParam > 0 ? limitParam : undefined,
            },
            auth,
          ),
        )
      }
      if (method === 'POST' && !id) {
        requireScope(auth, 'forms', 'write')
        return json(await apiCreateForm(auth.userId, await bodyOf(request), 'api', auth), 201)
      }
      if (id && segments[2] === 'responses' && method === 'GET' && !segments[3]) {
        requireScope(auth, 'forms', 'read')
        return json(await apiListFormResponses(auth.userId, id, auth))
      }
      if (id && segments[2] === 'responses' && method === 'POST' && !segments[3]) {
        requireScope(auth, 'forms', 'write')
        await assertActorResourceAccess(auth, 'form', id, 'write')
        const body = await bodyOf(request)
        try {
          return json(
            await submitFormResponseForUser({
              formId: id,
              answers:
                body.answers && typeof body.answers === 'object'
                  ? (body.answers as Record<string, string>)
                  : {},
              visitorId: typeof body.visitorId === 'string' ? body.visitorId : undefined,
              responseId: typeof body.responseId === 'string' ? body.responseId : undefined,
              userId: auth.userId,
              headers: request.headers,
            }),
            201,
          )
        } catch (error) {
          if (error instanceof ApiError) throw error
          throw new ApiError(400, error instanceof Error ? error.message : 'Could not submit form')
        }
      }
      if (id && segments[2] === 'submission' && method === 'GET' && !segments[3]) {
        requireScope(auth, 'forms', 'read')
        await assertActorResourceAccess(auth, 'form', id, 'read')
        const url = new URL(request.url)
        const submission = await getPublicFormSubmissionForUser({
          formId: id,
          visitorId: url.searchParams.get('visitorId') ?? undefined,
          userId: auth.userId,
          headers: request.headers,
        })
        if (!submission) return json({ ok: false, error: { code: 'not_found', message: 'Submission not found' } }, 404)
        return json(submission)
      }
      if (id && method === 'GET') {
        requireScope(auth, 'forms', 'read')
        return json(await apiGetForm(auth.userId, id, auth))
      }
      if (id && method === 'PATCH') {
        requireScope(auth, 'forms', 'write')
        return json(await apiUpdateForm(auth.userId, id, await bodyOf(request), 'api', auth))
      }
      if (id && method === 'DELETE') {
        requireScope(auth, 'forms', 'write')
        return json(await apiDeleteForm(auth.userId, id, 'api', auth))
      }
    }

    if (resource === 'agents') {
      const [, sub, agentId, leaf, tail] = segments
      const canProvision = auth.scopes.includes('agents:provision')
      const isAgentActor = Boolean(auth.agentId) || auth.category === 'agent_enclave_token'
      if (sub === 'identities') {
        if (!agentId) {
          if (method === 'GET') {
            requireScope(auth, 'agents', 'read')
            const url = new URL(request.url)
            const includeDetached =
              url.searchParams.get('includeDetached') === 'true' ||
              url.searchParams.get('includeDetached') === '1'
            const limitParam = Number(url.searchParams.get('limit'))
            return json(
              await agentApiList(auth, {
                includeDetached,
                limit: Number.isFinite(limitParam) && limitParam > 0 ? limitParam : undefined,
              }),
            )
          }
          if (method === 'POST') {
            requireScope(auth, 'agents', 'write')
            return json(await agentApiMint(auth, await bodyOf(request)), 201)
          }
        }
        if (agentId && !leaf) {
          if (method === 'GET') {
            requireScope(auth, 'agents', 'read')
            return json(await agentApiGet(auth, agentId))
          }
          if (method === 'PATCH') {
            requireScope(auth, 'agents', 'write')
            return json(await agentApiUpdate(auth, agentId, await bodyOf(request)))
          }
          if (method === 'DELETE') {
            requireScope(auth, 'agents', 'write')
            return json(await agentApiDelete(auth, agentId))
          }
        }
        if (agentId && leaf === 'memories') {
          if (!tail && method === 'GET') {
            requireScope(auth, 'agents', 'read')
            const url = new URL(request.url)
            const limitParam = Number(url.searchParams.get('limit'))
            return json(
              await agentApiListMemories(auth, agentId, {
                key: url.searchParams.get('key') ?? undefined,
                limit: Number.isFinite(limitParam) && limitParam > 0 ? limitParam : undefined,
              }),
            )
          }
          if (!tail && method === 'POST') {
            requireScope(auth, 'agents', 'write')
            return json(await agentApiSetMemory(auth, agentId, await bodyOf(request)), 201)
          }
          if (method === 'DELETE') {
            requireScope(auth, 'agents', 'write')
            const body = await bodyOf(request)
            if (tail) body.id = tail
            return json(await agentApiDeleteMemory(auth, agentId, body))
          }
        }
        if (agentId && leaf === 'contexts') {
          if (!tail && method === 'GET') {
            requireScope(auth, 'agents', 'read')
            const url = new URL(request.url)
            const limitParam = Number(url.searchParams.get('limit'))
            return json(
              await agentApiListContexts(auth, agentId, {
                key: url.searchParams.get('key') ?? undefined,
                limit: Number.isFinite(limitParam) && limitParam > 0 ? limitParam : undefined,
              }),
            )
          }
          if (!tail && method === 'POST') {
            requireScope(auth, 'agents', 'write')
            return json(await agentApiSetContext(auth, agentId, await bodyOf(request)), 201)
          }
          if (method === 'DELETE') {
            requireScope(auth, 'agents', 'write')
            const body = await bodyOf(request)
            if (tail) body.id = tail
            return json(await agentApiDeleteContext(auth, agentId, body))
          }
        }
        if (agentId && leaf === 'permissions') {
          if (!tail && method === 'GET') {
            requireScope(auth, 'agents', 'read')
            return json(await agentApiListPermissions(auth, agentId))
          }
          if (!tail && method === 'POST') {
            requireScope(auth, 'agents', 'write')
            return json(await agentApiGrantPermission(auth, agentId, await bodyOf(request)), 201)
          }
          if (method === 'DELETE') {
            requireScope(auth, 'agents', 'write')
            const body = await bodyOf(request)
            if (tail) body.id = tail
            return json(await agentApiRevokePermission(auth, agentId, body))
          }
        }
        if (agentId && leaf === 'ownership') {
          if (method === 'GET') {
            requireScope(auth, 'agents', 'read')
            return json(await agentApiListOwnershipEvents(auth, agentId))
          }
          if (method === 'POST') {
            requireScope(auth, 'agents', 'write')
            return json(await agentApiChangeOwnership(auth, agentId, await bodyOf(request)))
          }
        }
        if (agentId && leaf === 'keychain' && tail === 'unlock' && method === 'POST') {
          requireScope(auth, 'agents', 'write')
          return json(await agentApiUnlockKeychain(auth, agentId))
        }
        if (agentId && leaf === 'keychain' && tail === 'rotate' && method === 'POST') {
          requireScope(auth, 'agents', 'write')
          return json(await agentApiRotateKeychain(auth, agentId))
        }
        if (agentId && leaf === 'standalone' && !tail && method === 'POST') {
          requireScope(auth, 'agents', 'write')
          return json(await agentApiUpgradeStandalone(auth, agentId, await bodyOf(request)))
        }
        return json({ error: 'Not found' }, 404)
      }
      if (sub === 'keys' && !agentId && method === 'POST') {
        if (isAgentActor) throw new ApiError(403, 'Agent tokens cannot mint provisioning keys')
        assertActorCanMintCredentials(auth)
        if (!canProvision) throw new ApiError(403, 'This token lacks the agents:provision permission')
        const body = await bodyOf(request)
        if (body.keyCategory === 'agent_enclave_token' || body.aetEnvelope !== undefined) {
          throw new ApiError(400, 'Agent keys are created in Settings, not over this endpoint')
        }
        return json(await apiCreateAgentKey(auth.userId, body), 201)
      }
      if (sub === 'provision' && !agentId && method === 'POST') {
        if (isAgentActor) throw new ApiError(403, 'Agent tokens cannot provision agents')
        assertActorCanMintCredentials(auth)
        if (!canProvision) throw new ApiError(403, 'This token lacks the agents:provision permission')
        return json(await apiProvisionAgent(auth.userId, auth.scopes, await bodyOf(request)), 201)
      }
      if (sub && segments[2] === 'identity' && !leaf && method === 'POST') {
        if (isAgentActor) throw new ApiError(403, 'Agent tokens cannot provision agent identities')
        assertActorCanMintCredentials(auth)
        if (!canProvision) throw new ApiError(403, 'This token lacks the agents:provision permission')
        return json(
          await apiInitAgentIdentity(auth.userId, auth.scopes, sub, await bodyOf(request)),
          201,
        )
      }
      if (sub === 'sessions' && !agentId) {
        if (method === 'GET') {
          requireScope(auth, 'agents', 'read')
          const url = new URL(request.url)
          const limitParam = Number(url.searchParams.get('limit'))
          return json(
            await apiListAgentSessions(
              auth.userId,
              {
                scope: url.searchParams.get('scope') ?? undefined,
                workspaceId: url.searchParams.get('workspaceId'),
                harness: url.searchParams.get('harness'),
                limit: Number.isFinite(limitParam) && limitParam > 0 ? limitParam : undefined,
              },
              auth,
            ),
          )
        }
        if (method === 'POST') {
          requireScope(auth, 'agents', 'write')
          const body = await bodyOf(request)
          if (!body.harness && auth.harness?.name) body.harness = auth.harness.name
          return json(await apiCreateAgentSession(auth.userId, body, auth), 201)
        }
      }
      if (sub === 'sessions' && agentId && !leaf) {
        if (method === 'GET') {
          requireScope(auth, 'agents', 'read')
          return json(await apiGetAgentSession(auth.userId, agentId, auth))
        }
        if (method === 'PATCH') {
          requireScope(auth, 'agents', 'write')
          return json(await apiUpdateAgentSession(auth.userId, agentId, await bodyOf(request), auth))
        }
        if (method === 'DELETE') {
          requireScope(auth, 'agents', 'write')
          return json(await apiDeleteAgentSession(auth.userId, agentId, auth))
        }
      }
      if (sub === 'sessions' && agentId && leaf === 'messages') {
        if (method === 'GET') {
          requireScope(auth, 'agents', 'read')
          return json(await apiListAgentMessages(auth.userId, agentId, auth))
        }
        if (method === 'POST') {
          requireScope(auth, 'agents', 'write')
          return json(await apiPostAgentMessage(auth.userId, agentId, await bodyOf(request), auth), 201)
        }
      }
      if (sub === 'harness' && !agentId && method === 'POST') {
        requireScope(auth, 'agents', 'write')
        const body = await bodyOf(request)
        if (!body.harness && !body.name && auth.harness?.name) body.harness = auth.harness.name
        return json(await apiCreateHarnessSession(auth.userId, body, auth), 201)
      }
      if (sub === 'sessions' && agentId && leaf === 'mirror' && method === 'POST') {
        requireScope(auth, 'agents', 'write')
        return json(await apiAppendHarnessMirror(auth.userId, agentId, await bodyOf(request), auth))
      }
      if (sub === 'sessions' && agentId && leaf === 'checkpoints') {
        if (method === 'GET') {
          requireScope(auth, 'agents', 'read')
          const url = new URL(request.url)
          const sinceRaw =
            url.searchParams.get('since_seq') ??
            url.searchParams.get('sinceSeq') ??
            url.searchParams.get('since')
          const limitRaw = Number(url.searchParams.get('limit'))
          return json(
            await apiListAgentCheckpoints(
              auth.userId,
              agentId,
              {
                sinceSeq: sinceRaw ? Number(sinceRaw) : null,
                limit: limitRaw > 0 ? limitRaw : undefined,
              },
              auth,
            ),
          )
        }
        if (method === 'POST') {
          requireScope(auth, 'agents', 'write')
          return json(
            await apiCreateAgentCheckpoint(auth.userId, agentId, await bodyOf(request), auth),
            201,
          )
        }
      }
      if (sub === 'sessions' && agentId && leaf === 'brief' && method === 'GET') {
        requireScope(auth, 'agents', 'read')
        return json(await apiGetAgentBrief(auth.userId, agentId, auth))
      }
      if (sub === 'resume' && !agentId && method === 'GET') {
        requireScope(auth, 'agents', 'read')
        const url = new URL(request.url)
        const sinceRaw =
          url.searchParams.get('since_seq') ?? url.searchParams.get('sinceSeq')
        return json(
          await apiResumeAgentSession(auth.userId, {
            sessionId:
              url.searchParams.get('sessionId') ??
              url.searchParams.get('session_id') ??
              url.searchParams.get('id'),
            repo: url.searchParams.get('repo'),
            workspaceId: url.searchParams.get('workspaceId'),
            sinceSeq: sinceRaw ? Number(sinceRaw) : null,
          }, auth),
        )
      }
    }

    if (resource === 'harnesses') {
      const sub = segments[1] ?? ''
      const subId = segments[2] ?? ''
      const subAction = segments[3] ?? ''
      const harnessActor = {
        userId: auth.userId,
        agentId: auth.agentId ?? null,
        harnessId: auth.harness?.id ?? null,
      }
      const isAgentActor = Boolean(auth.agentId) || auth.category === 'agent_enclave_token'
      const withHarnessIdentity = (body: Record<string, unknown>) => {
        if (!auth.harness) return body
        if (body.name || body.harness || body.harnessName) return body
        return {
          ...body,
          name: auth.harness.name,
          version: body.version ?? auth.harness.version,
          instanceId: body.instanceId ?? auth.harness.instanceId,
          machineId: body.machineId ?? auth.harness.machineId,
          machineLabel: body.machineLabel ?? auth.harness.machineLabel,
          platform: body.platform ?? auth.harness.platform,
        }
      }

      if (sub === 'instructors') {
        if (!subId) {
          if (method === 'GET') {
            requireScope(auth, 'agents', 'read')
            const url = new URL(request.url)
            return json({
              instructors: await listInstructors(auth.userId, {
                targetType: (url.searchParams.get('targetType') as 'agent' | 'session' | 'account' | null) ?? null,
                targetId: url.searchParams.get('targetId'),
                includeRevoked:
                  url.searchParams.get('includeRevoked') === 'true' ||
                  url.searchParams.get('includeRevoked') === '1',
              }),
            })
          }
          if (method === 'POST') {
            requireScope(auth, 'agents', 'write')
            if (isAgentActor) {
              throw new ApiError(403, 'Agent tokens cannot grant instructor access')
            }
            return json(await grantInstructor(auth.userId, await bodyOf(request)), 201)
          }
        }
        if (subId && subAction === 'revoke' && method === 'POST') {
          requireScope(auth, 'agents', 'write')
          if (isAgentActor) {
            throw new ApiError(403, 'Agent tokens cannot revoke instructor access')
          }
          const body = await bodyOf(request)
          return json(await revokeInstructor(auth.userId, { ...body, id: subId }))
        }
        if (subId && !subAction && method === 'DELETE') {
          requireScope(auth, 'agents', 'write')
          if (isAgentActor) {
            throw new ApiError(403, 'Agent tokens cannot revoke instructor access')
          }
          return json(await revokeInstructor(auth.userId, { id: subId }))
        }
        return json({ error: 'Not found' }, 404)
      }

      if (sub === 'claims') {
        if (!subId) {
          if (method === 'GET') {
            requireScope(auth, 'agents', 'read')
            const url = new URL(request.url)
            const includeInactive =
              url.searchParams.get('includeInactive') === 'true' ||
              url.searchParams.get('includeInactive') === '1'
            return json({
              claims: await listDriverClaims(auth.userId, {
                targetType: (url.searchParams.get('targetType') as 'agent' | 'session' | null) ?? null,
                targetId: url.searchParams.get('targetId'),
                harnessId: url.searchParams.get('harnessId') ?? auth.harness?.id ?? null,
                agentId: url.searchParams.get('agentId'),
                sessionId: url.searchParams.get('sessionId'),
                includeInactive,
              }),
            })
          }
          if (method === 'POST') {
            requireScope(auth, 'agents', 'write')
            return json(await claimDriver(auth.userId, await bodyOf(request), harnessActor))
          }
        }
        if (subId && subAction === 'heartbeat' && method === 'POST') {
          requireScope(auth, 'agents', 'write')
          const body = await bodyOf(request)
          return json(await heartbeatDriverClaim(auth.userId, { ...body, claimId: subId }, harnessActor))
        }
        if (subId && (subAction === 'release' || !subAction) && method === 'POST') {
          requireScope(auth, 'agents', 'write')
          const body = await bodyOf(request)
          return json(await releaseDriverClaim(auth.userId, { ...body, claimId: subId }, harnessActor))
        }
        if (subId && !subAction && method === 'DELETE') {
          requireScope(auth, 'agents', 'write')
          return json(await releaseDriverClaim(auth.userId, { claimId: subId }, harnessActor))
        }
        return json({ error: 'Not found' }, 404)
      }

      if ((sub === 'register' || !sub) && method === 'POST') {
        requireScope(auth, 'agents', 'write')
        return json(await registerHarness(auth.userId, withHarnessIdentity(await bodyOf(request))), 201)
      }
      if (!sub && method === 'GET') {
        requireScope(auth, 'agents', 'read')
        const url = new URL(request.url)
        if (url.searchParams.get('overview') === 'true' || url.searchParams.get('overview') === '1') {
          return json(await listHarnessOverview(auth.userId))
        }
        const limitParam = Number(url.searchParams.get('limit'))
        return json({
          harnesses: await listHarnesses(auth.userId, {
            limit: Number.isFinite(limitParam) && limitParam > 0 ? limitParam : undefined,
          }),
        })
      }
      if (sub && !subId && method === 'GET') {
        requireScope(auth, 'agents', 'read')
        const harness = await getHarness(auth.userId, sub)
        if (!harness) throw new ApiError(404, 'Harness not found', 'harness_not_found')
        return json(harness)
      }
      return json({ error: 'Not found' }, 404)
    }

    if (resource === 'flows') {
      if (id === 'shared' && !segments[2] && method === 'GET') {
        requireScope(auth, 'flows', 'read')
        return json(await listSharedFlowsForUser(auth.userId))
      }
      if (id === 'shared' && segments[2] && !segments[4]) {
        const sharedFlowId = segments[2]
        const action = segments[3]
        if (method === 'POST' && action === 'install') {
          if (!auth.scopes.includes('flows:install') && !scopeOk(auth.scopes, 'flows', 'write')) {
            throw new ApiError(403, 'This token lacks the flows:install permission')
          }
          return json(await installSharedFlowForUser(auth.userId, sharedFlowId))
        }
        if (method === 'DELETE' && (!action || action === 'install')) {
          requireScope(auth, 'flows', 'write')
          return json(await uninstallSharedFlowForUser(auth.userId, sharedFlowId))
        }
      }
      if (id === 'object' && !segments[2]) {
        if (method === 'GET') {
          requireScope(auth, 'flows', 'read')
          const url = new URL(request.url)
          const kind = url.searchParams.get('kind') ?? url.searchParams.get('entityKind') ?? ''
          const objectId = url.searchParams.get('id') ?? url.searchParams.get('entityId') ?? ''
          if (!kind || !objectId) throw new ApiError(400, 'kind and id are required')
          const requestedWorkspaceId = url.searchParams.get('workspaceId')
          if (requestedWorkspaceId) assertActorWorkspaceGrant(auth, requestedWorkspaceId)
          await assertActorObjectAccess(auth, kind, objectId, 'read')
          return json(
            await getObjectFlowsForUser(auth.userId, {
              kind,
              id: objectId,
              workspaceId: requestedWorkspaceId,
            }),
          )
        }
        if (method === 'POST' || method === 'PATCH') {
          requireScope(auth, 'flows', 'write')
          const body = await bodyOf(request)
          const kind = String(body.kind ?? body.entityKind ?? '').trim()
          const objectId = String(body.id ?? body.entityId ?? '').trim()
          const flowId = String(body.flowId ?? '').trim()
          if (!kind || !objectId || !flowId) throw new ApiError(400, 'kind, id, and flowId are required')
          if (typeof body.workspaceId === 'string' && body.workspaceId) {
            assertActorWorkspaceGrant(auth, body.workspaceId)
          }
          await assertActorResourceAccess(auth, 'flow', flowId, 'write')
          await assertActorObjectAccess(auth, kind, objectId, 'write')
          try {
            return json(
              await setObjectFlowEnabledForUser(auth.userId, {
                kind,
                id: objectId,
                flowId,
                enabled: body.enabled === true,
                workspaceId: typeof body.workspaceId === 'string' ? body.workspaceId : null,
              }),
            )
          } catch (error) {
            throw new ApiError(400, error instanceof Error ? error.message : 'Could not update flow')
          }
        }
      }
      if (id === 'templates' && !segments[2] && method === 'GET') {
        requireScope(auth, 'flows', 'read')
        return json(apiListFlowTemplates())
      }
      if (id === 'primitives' && !segments[2] && method === 'GET') {
        requireScope(auth, 'flows', 'read')
        return json(apiListFlowPrimitives())
      }
      if (id === 'draft' && !segments[2] && method === 'POST') {
        requireScope(auth, 'flows', 'write')
        return json(await apiDraftFlow(auth.userId, await bodyOf(request)))
      }
      if (id === 'installations' && !segments[2] && method === 'GET') {
        requireScope(auth, 'flows', 'read')
        assertActorWorkspaceUnrestricted(
          auth,
          'This OAuth client is limited to selected workspaces and cannot list account-wide flow installations',
        )
        const rows = await FlowInstallService.listForInstaller(auth.userId)
        return json(
          rows.map((row) => ({
            id: row.id,
            flowId: row.flowId,
            scopeKey: row.scopeKey,
            createdAt: row.createdAt,
          })),
        )
      }
      if (id && segments[2] === 'installations' && !segments[3]) {
        if (method === 'POST') {
          if (!auth.scopes.includes('flows:install') && !scopeOk(auth.scopes, 'flows', 'write')) {
            throw new ApiError(403, 'This token lacks the flows:install permission')
          }
          const body = await bodyOf(request)
          return json(
            await FlowInstallService.install(auth.userId, id, normalizeScope(body.scope)),
          )
        }
        if (method === 'DELETE') {
          requireScope(auth, 'flows', 'write')
          const installs = await FlowInstallService.listForInstaller(auth.userId)
          const matches = installs.filter((row) => row.flowId === id)
          for (const row of matches) {
            await FlowInstallService.revoke(row.id, auth.userId)
          }
          return json({ success: true, flowId: id, revoked: matches.length })
        }
      }
      if (id && segments[2] === 'bindings' && !segments[3]) {
        if (method === 'GET') {
          requireScope(auth, 'flows', 'read')
          await assertActorResourceAccess(auth, 'flow', id, 'read')
          const rows = await FlowBindingService.listForUser(auth.userId)
          return json(rows.filter((row) => row.flowId === id))
        }
        if (method === 'PATCH' || method === 'DELETE') {
          requireScope(auth, 'flows', 'write')
          await assertActorResourceAccess(auth, 'flow', id, 'write')
          const body = await bodyOf(request)
          if (typeof body.workspaceId === 'string' && body.workspaceId) {
            assertActorWorkspaceGrant(auth, body.workspaceId)
          }
          if (body.entityKind && body.entityId) {
            await assertActorObjectAccess(
              auth,
              String(body.entityKind),
              String(body.entityId),
              'write',
            )
          }
          let scopeType: FlowBindingScopeType = 'user'
          let scopeKey = 'user'
          if (body.entityKind && body.entityId) {
            scopeType = 'object'
            scopeKey = objectScopeKey(String(body.entityKind), String(body.entityId))
          } else if (body.workspaceId) {
            scopeType = 'workspace'
            scopeKey = workspaceScopeKey(String(body.workspaceId))
          }
          if (method === 'DELETE') {
            await FlowBindingService.remove({ userId: auth.userId, flowId: id, scopeType, scopeKey })
            return json({ success: true, flowId: id, scopeType, scopeKey })
          }
          let surfaces: FlowSurface[] | undefined
          if (Array.isArray(body.surfaces)) {
            surfaces = body.surfaces.filter(
              (value): value is FlowSurface => value === 'web' || value === 'mcp' || value === 'api',
            )
            if (surfaces.length === 0) {
              return json({ success: false, error: 'At least one surface (web, mcp, api) required' })
            }
          }
          const config =
            body.config && typeof body.config === 'object'
              ? (body.config as Record<string, unknown>)
              : undefined
          const row = await FlowBindingService.upsert({
            userId: auth.userId,
            flowId: id,
            scopeType,
            scopeKey,
            enabled: typeof body.enabled === 'boolean' ? body.enabled : undefined,
            surfaces,
            config,
          })
          return json({ success: true, data: row })
        }
      }
      if (id && segments[2] === 'runs' && !segments[3] && method === 'GET') {
        requireScope(auth, 'flows', 'read')
        const limitParam = Number(new URL(request.url).searchParams.get('limit'))
        return json(
          await apiListFlowRuns(
            auth.userId,
            {
              flowId: id,
              limit: Number.isFinite(limitParam) && limitParam > 0 ? limitParam : undefined,
            },
            auth,
          ),
        )
      }
      if (id && segments[2] === 'run' && !segments[3] && method === 'POST') {
        requireScope(auth, 'flows', 'write')
        const body = await bodyOf(request)
        await assertActorResourceAccess(auth, 'flow', id, 'write')
        if (typeof body.workspaceId === 'string' && body.workspaceId) {
          assertActorWorkspaceGrant(auth, body.workspaceId)
        }
        if (body.kind && body.id) {
          await assertActorObjectAccess(auth, String(body.kind), String(body.id), 'write')
        }
        const result = await runServerFlow({
          userId: auth.userId,
          surface: 'api',
          flowId: id,
          trigger: 'manual',
          kind: body.kind ? String(body.kind) : undefined,
          id: body.id ? String(body.id) : undefined,
          workspaceId: body.workspaceId ? String(body.workspaceId) : null,
        })
        if (!result.ran) {
          return json({ success: false, error: result.reason || 'Flow did not run' })
        }
        return json({ success: true, flowId: id })
      }
      if (!id && method === 'GET') {
        requireScope(auth, 'flows', 'read')
        const limitParam = Number(new URL(request.url).searchParams.get('limit'))
        return json(
          await apiListFlows(
            auth.userId,
            {
              limit: Number.isFinite(limitParam) && limitParam > 0 ? limitParam : undefined,
            },
            auth,
          ),
        )
      }
      if (!id && method === 'POST') {
        requireScope(auth, 'flows', 'write')
        return json(await apiCreateFlow(auth.userId, await bodyOf(request), auth), 201)
      }
      if (id && segments[2] === 'activation' && !segments[3]) {
        if (method === 'GET') {
          requireScope(auth, 'flows', 'read')
          await assertActorResourceAccess(auth, 'flow', id, 'read')
          const activation = await getFlowActivationForUser(auth.userId, id)
          if (!activation) throw new ApiError(404, 'Flow not found')
          return json(activation)
        }
        if (method === 'PATCH' || method === 'POST') {
          requireScope(auth, 'flows', 'write')
          await assertActorResourceAccess(auth, 'flow', id, 'write')
          const body = await bodyOf(request)
          try {
            const activation = await updateFlowActivationForUser(auth.userId, {
              id,
              enabled: typeof body.enabled === 'boolean' ? body.enabled : undefined,
              surfaces: Array.isArray(body.surfaces)
                ? body.surfaces.filter(
                    (value): value is FlowSurface =>
                      value === 'web' || value === 'mcp' || value === 'api',
                  )
                : undefined,
            })
            if (!activation) throw new ApiError(404, 'Flow not found')
            return json(activation)
          } catch (error) {
            if (error instanceof ApiError) throw error
            throw new ApiError(400, error instanceof Error ? error.message : 'Could not update flow activation')
          }
        }
      }
      if (id && segments[2] === 'share' && !segments[3] && (method === 'POST' || method === 'PATCH')) {
        requireScope(auth, 'flows', 'write')
        await assertActorResourceAccess(auth, 'flow', id, 'write')
        const body = await bodyOf(request)
        const isPublic =
          body.isPublic !== undefined ? Boolean(body.isPublic) : Boolean(body.isGuest)
        const result = await setFlowPublicForUser(auth.userId, {
          id,
          isPublic,
          expectedUpdatedAt:
            typeof body.expectedUpdatedAt === 'string' ? body.expectedUpdatedAt : null,
        })
        return json(result)
      }
      if (id && segments[2] === 'publish' && method === 'POST') {
        requireScope(auth, 'flows', 'write')
        return json(await apiPublishFlow(auth.userId, id, await bodyOf(request), auth))
      }
      if (id && method === 'GET') {
        requireScope(auth, 'flows', 'read')
        return json(await apiGetFlow(auth.userId, id, auth))
      }
      if (id && method === 'PATCH') {
        requireScope(auth, 'flows', 'write')
        return json(await apiUpdateFlow(auth.userId, id, await bodyOf(request), auth))
      }
      if (id && method === 'DELETE') {
        requireScope(auth, 'flows', 'write')
        return json(await apiDeleteFlow(auth.userId, id, auth))
      }
    }

    if (resource === 'scheduler' && id === 'jobs') {
      assertActorWorkspaceUnrestricted(
        auth,
        'This OAuth client is limited to selected workspaces and cannot use account-wide scheduler jobs',
      )
      const jobId = segments[2]
      const redactJob = (job: Awaited<ReturnType<typeof listScheduledJobs>>[number]) => {
        if (job.toolId === 'agent.run' && !auth.scopes.includes('agents:write')) {
          return { ...job, params: {}, result: null }
        }
        if (job.toolId === 'flow.run' && !auth.scopes.includes('flows:write')) {
          return { ...job, params: {}, result: null }
        }
        return job
      }
      if (method === 'GET' && !jobId) {
        requireToolsExecute(auth)
        const url = new URL(request.url)
        const limitParam = Number(url.searchParams.get('limit'))
        const jobs = await listScheduledJobs(
          auth.userId,
          Number.isFinite(limitParam) && limitParam > 0 ? limitParam : 50,
        )
        return json(jobs.map(redactJob))
      }
      if (method === 'POST' && !jobId) {
        requireToolsExecute(auth)
        const body = await bodyOf(request)
        const toolId = String(body.toolId ?? '').trim()
        if (toolId === 'agent.run' && !auth.scopes.includes('agents:write')) {
          throw new ApiError(403, 'Scheduling agent tasks requires the agents:write permission')
        }
        if (toolId === 'flow.run' && !auth.scopes.includes('flows:write')) {
          throw new ApiError(403, 'Scheduling flow runs requires the flows:write permission')
        }
        try {
          return json(
            redactJob(
              await createScheduledJob({
                userId: auth.userId,
                toolId,
                params:
                  body.params && typeof body.params === 'object'
                    ? (body.params as Record<string, unknown>)
                    : {},
                runAt: String(body.runAt ?? ''),
                intervalSeconds:
                  typeof body.intervalSeconds === 'number' ? body.intervalSeconds : undefined,
                maxAttempts: typeof body.maxAttempts === 'number' ? body.maxAttempts : undefined,
              }),
            ),
            201,
          )
        } catch (error) {
          throw new ApiError(400, error instanceof Error ? error.message : 'Could not schedule job')
        }
      }
      if (jobId && (method === 'DELETE' || method === 'PATCH')) {
        requireToolsExecute(auth)
        try {
          if (method === 'DELETE') {
            return json({ success: await cancelScheduledJob(auth.userId, jobId), id: jobId })
          }
          const body = await bodyOf(request)
          return json({
            success: await rescheduleJob(auth.userId, jobId, String(body.runAt ?? '')),
            id: jobId,
          })
        } catch (error) {
          if (error instanceof ApiError) throw error
          throw new ApiError(400, error instanceof Error ? error.message : 'Could not update job')
        }
      }
    }

    if (resource === 'events') {
      if (method === 'GET' && !id) {
        requireScope(auth, 'events', 'read')
        const url = new URL(request.url)
        const limitParam = Number(url.searchParams.get('limit'))
        return json(
          await apiListEvents(
            auth.userId,
            {
              workspaceId: url.searchParams.get('workspaceId'),
              limit: Number.isFinite(limitParam) && limitParam > 0 ? limitParam : undefined,
            },
            auth,
          ),
        )
      }
      if (method === 'POST' && !id) {
        requireScope(auth, 'events', 'write')
        return json(await apiCreateEvent(auth.userId, await bodyOf(request), 'api', auth), 201)
      }
      if (id && method === 'GET') {
        requireScope(auth, 'events', 'read')
        return json(await apiGetEvent(auth.userId, id, auth))
      }
      if (id && method === 'PATCH') {
        requireScope(auth, 'events', 'write')
        return json(await apiUpdateEvent(auth.userId, id, await bodyOf(request), 'api', auth))
      }
      if (id && method === 'DELETE') {
        requireScope(auth, 'events', 'write')
        return json(await apiDeleteEvent(auth.userId, id, 'api', auth))
      }
    }

    if (resource === 'vault') {
      const url = new URL(request.url)
      const mek = resolveMek(request.headers.get('x-mek'))
      const sealed = url.searchParams.get('sealed') === '1' || url.searchParams.get('sealed') === 'true'
      const workspaceId = url.searchParams.get('workspaceId') ?? undefined
      const format = url.searchParams.get('format')
      const pure = url.searchParams.get('pure') === '1' || url.searchParams.get('pure') === 'true'
      const limitParam = Number(url.searchParams.get('limit'))
      const limit = Number.isFinite(limitParam) && limitParam > 0 ? limitParam : undefined

      if ((id === 'unlock' || id === 'mek') && !segments[2]) {
        if (method === 'GET' || method === 'POST') {
          requireScope(auth, 'vault', 'read')
          return json(await apiUnlockVault(auth.userId))
        }
      }
      if (id === 'keychain' && segments[2] === 'status' && !segments[3] && method === 'GET') {
        requireScope(auth, 'vault', 'read')
        return json(await apiVaultKeychainStatus(auth.userId))
      }
      if (!id) {
        if (method === 'GET') {
          requireScope(auth, 'vault', 'read')
          return json(
            await apiListVaultItems(auth.userId, {
              limit,
              workspaceId,
              mek,
              sealed,
              format,
              pure,
              actor: auth,
            }),
          )
        }
        if (method === 'POST') {
          requireScope(auth, 'vault', 'write')
          return json(
            await apiCreateVaultItem(auth.userId, await bodyOf(request), {
              mek,
              workspaceId: workspaceId ?? null,
              actor: auth,
            }),
            201,
          )
        }
      }
      if (id && segments[2] === 'prune' && !segments[3] && method === 'POST') {
        requireScope(auth, 'vault', 'write')
        return json(
          await apiPruneVaultEnvItem(auth.userId, id, await bodyOf(request), {
            mek,
            actor: auth,
            source: 'api',
            workspaceId: workspaceId ?? null,
          }),
        )
      }
      if (id && id !== 'unlock' && id !== 'mek' && id !== 'keychain' && !segments[2]) {
        if (method === 'GET') {
          requireScope(auth, 'vault', 'read')
          return json(
            await apiGetVaultItem(auth.userId, id, {
              mek,
              sealed,
              format,
              pure,
              workspaceId: workspaceId ?? null,
              actor: auth,
            }),
          )
        }
        if (method === 'PATCH') {
          requireScope(auth, 'vault', 'write')
          return json(
            await apiUpdateVaultItem(auth.userId, id, await bodyOf(request), {
              mek,
              actor: auth,
              workspaceId: workspaceId ?? null,
            }),
          )
        }
        if (method === 'DELETE') {
          requireScope(auth, 'vault', 'write')
          return json(await apiDeleteVaultItem(auth.userId, id, auth))
        }
      }
    }

    if (resource === 'totp') {
      const url = new URL(request.url)
      const mek = resolveMek(request.headers.get('x-mek'))
      const sealed = url.searchParams.get('sealed') === '1' || url.searchParams.get('sealed') === 'true'
      const workspaceId = url.searchParams.get('workspaceId') ?? undefined
      const limitParam = Number(url.searchParams.get('limit'))
      if (!id && method === 'GET') {
        requireScope(auth, 'vault', 'read')
        return json(
          await apiListTotp(auth.userId, {
            mek,
            sealed,
            limit: Number.isFinite(limitParam) && limitParam > 0 ? limitParam : undefined,
            workspaceId: workspaceId ?? null,
            actor: auth,
          }),
        )
      }
      if (!id && method === 'POST') {
        requireScope(auth, 'vault', 'write')
        return json(
          await apiCreateTotp(auth.userId, await bodyOf(request), {
            mek,
            workspaceId,
            actor: auth,
          }),
          201,
        )
      }
      if (id && method === 'GET') {
        requireScope(auth, 'vault', 'read')
        return json(
          await apiGetTotp(auth.userId, id, { mek, sealed, workspaceId: workspaceId ?? null, actor: auth }),
        )
      }
      if (id && method === 'PATCH') {
        requireScope(auth, 'vault', 'write')
        return json(
          await apiUpdateTotp(auth.userId, id, await bodyOf(request), {
            mek,
            actor: auth,
            workspaceId: workspaceId ?? null,
          }),
        )
      }
      if (id && method === 'DELETE') {
        requireScope(auth, 'vault', 'write')
        return json(await apiDeleteTotp(auth.userId, id, auth))
      }
    }

    if (resource === 'trash') {
      if (method === 'GET' && !id) {
        requireScope(auth, 'trash', 'read')
        const limitParam = Number(new URL(request.url).searchParams.get('limit'))
        return json(
          await listTrashForUser(
            auth.userId,
            Number.isFinite(limitParam) && limitParam > 0 ? limitParam : undefined,
            auth,
          ),
        )
      }
      if (method === 'POST' && (id === 'restore' || id === 'purge')) {
        requireScope(auth, 'trash', 'write')
        const body = await bodyOf(request)
        if (!isTrashKind(body.kind)) throw new ApiError(400, 'Unknown trash item kind')
        const itemId = String(body.id ?? '')
        if (!itemId) throw new ApiError(400, 'Missing item id')
        return json(
          id === 'restore'
            ? await restoreTrashItemForUser(auth.userId, body.kind, itemId, undefined, auth)
            : await purgeTrashItemForUser(auth.userId, body.kind, itemId, auth),
        )
      }
    }

    if (resource === 'pats') {
      if (method === 'GET' && !id) {
        requireScope(auth, 'pats', 'read')
        return json(await listTokensForUser(auth.userId))
      }
      if (method === 'POST' && !id) {
        requireScope(auth, 'pats', 'write')
        assertActorCanMintCredentials(auth)
        try {
          const body = await bodyOf(request)
          if (body.keyCategory === 'agent_enclave_token' || body.aetEnvelope !== undefined) {
            throw new ApiError(400, 'Agent keys are created in Settings, not over this endpoint')
          }
          const requestedScopes = normalizeScopes(body.scopes)
          const held = new Set<string>(auth.scopes)
          if (requestedScopes.some((scope) => !held.has(scope))) {
            throw new ApiError(403, 'Cannot create a token with permissions you do not hold')
          }
          return json(await createTokenForUser(auth.userId, { ...body, scopes: requestedScopes }), 201)
        } catch (error) {
          if (error instanceof ApiError) throw error
          throw new ApiError(400, error instanceof Error ? error.message : 'Could not create token')
        }
      }
      if (method === 'DELETE' && id) {
        requireScope(auth, 'pats', 'write')
        return json(await revokeTokenForUser(auth.userId, id))
      }
    }

    if (resource === 'token') {
      const tokenMe = async () => {
        const pat = await getOwnedToken(auth.userId, auth.tokenId)
        if (!pat) {
          return {
            auth: 'pat',
            userId: auth.userId,
            patId: auth.tokenId,
            scopes: auth.scopes,
            category: auth.category ?? null,
            grant: auth.grant ?? null,
            catalog: scopeCatalog(),
            note: 'This token has no owned row; use a kyl_pat_ token for self-service.',
          }
        }
        return {
          auth: 'pat',
          userId: auth.userId,
          patId: auth.tokenId,
          scopes: auth.scopes,
          category: auth.category ?? null,
          grant: auth.grant ?? null,
          pat,
          catalog: scopeCatalog(),
        }
      }
      if (method === 'GET' && !id) {
        return json(await tokenMe())
      }
      if (method === 'GET' && id === 'enclave') {
        if (auth.category !== 'agent_enclave_token' || auth.tokenId.startsWith('oauth:')) {
          throw new ApiError(403, 'This endpoint requires an agent key')
        }
        return json(await getEnclaveEnvelopeForPat(auth.userId, auth.tokenId), 200, {
          'cache-control': 'no-store',
        })
      }
      if (
        (method === 'GET' || method === 'POST' || method === 'PATCH') &&
        id === 'scopes'
      ) {
        if (method === 'GET') return json({ scopes: scopeCatalog() })
        const body = await bodyOf(request)
        const mode = body.mode === 'grant' ? 'grant' : 'replace'
        return json(
          await updateTokenScopesForUser(
            auth.userId,
            auth.tokenId,
            body.scopes ?? body.grant ?? body.add,
            mode,
          ),
        )
      }
      if (method === 'DELETE' && !id) {
        await revokeTokenForUser(auth.userId, auth.tokenId)
        return json({ success: true })
      }
    }

    return json({ error: 'Not found' }, 404)
    })()
    await auditApiCall(response)
    return response
  } catch (error) {
    const response = errorResponse(error)
    await auditApiCall(response, error)
    return response
  }
}

export const Route = createFileRoute('/api/v1/$')({
  server: {
    handlers: {
      GET: ({ request, params }) => handle(request, 'GET', params._splat ?? ''),
      POST: ({ request, params }) => handle(request, 'POST', params._splat ?? ''),
      PATCH: ({ request, params }) => handle(request, 'PATCH', params._splat ?? ''),
      DELETE: ({ request, params }) => handle(request, 'DELETE', params._splat ?? ''),
      OPTIONS: () => handle(new Request('http://localhost/'), 'OPTIONS', ''),
    },
  },
})
