import { buildAgentGuide, resolveId, ulid } from '@kylrix/protocol'
import { and, asc, count, desc, eq, inArray, isNull, like, or, sql } from 'drizzle-orm'
import { db } from './db/client'
import { isFormEffectivelyClosed, normalizeFormClosesAt } from '../lib/form-closure'
import {
  account as accountTable,
  agents,
  agentKeychains,
  agenticSessionMessages,
  agenticSessions,
  billingTransactions,
  collaborators,
  conversationMembers,
  conversations,
  events,
  formResponses,
  forms,
  goals,
  ideas,
  inboxChannels,
  keychain,
  messages,
  profiles,
  tags as tagsTable,
  threadMessages,
  threads as threadsTable,
  user,
  totpSecrets,
  vaultItems,
  workspaceInviteUses,
  workspaceMembers,
  workspaceObjects,
  workspaceScopedInvites,
  flowRuns,
  workflows,
  workspaces,
} from './db/schema'
import { ensureUsernameForUser, ensureUsernameSchema } from './usernames'
import { generateSecret } from './secret-generator.server'
import type { SecretGenerateSpec } from './secret-generator.server'
import { decryptAtRestValue } from './at-rest'
import { actorLimitsForUser } from './actor-auth'
import { buildPaymentIntentsFromRows } from './billing/payment-state'
import {
  ACCOUNT_PASSWORD_MIN_LENGTH,
  getAuthMethodPolicy,
  isAuthPasswordlessModeEnabled,
  isEmailPasswordSigninEnabled,
} from './auth-policy'
import {
  getUserDailyUsage,
  rateLimitsForTier,
  UNVERIFIED_RATE_LIMITS,
} from './rate-limits'
import { appendAgentMessage } from './agents.server'
import {
  buildHandoffMarkdown,
  createCheckpoint,
  findLatestSessionIdForRepo,
  findLatestSessionIdForWorkspace,
  getSessionBrief,
  listCheckpoints,
  listRecentCheckpoints,
  normalizeCheckpointKind,
  summarizeSessionCheckpoints,
  workspaceTitleFor,
} from './agent-checkpoints'
import type { CheckpointState } from './agent-checkpoints'
import { auth } from './auth'
import { getPublicVaultSuspensionState } from './public-vault-safety'
import { sendChatMessageCore } from './chats'
import { queryAgentDirectory } from './agent-identity.server'
import {
  flowMetadataWithWorkspace,
  flowWorkspaceIdFromMetadata,
  getFlowById,
  getFlowForUser,
  listFlowsForUser,
  updateFlowById,
  updateFlowForUser,
} from './flows.server'
import {
  FLOW_ACTIONS,
  FLOW_TEMPLATES,
  FLOW_TRIGGERS,
  cloneTemplate,
  getFlowTemplate,
  sanitizeFlowStep,
  sanitizeFlowTrigger,
} from '../lib/flows/flow-catalog'
import type { FlowDraftStep, FlowDraftTrigger } from '../lib/flows/flow-catalog'
import { draftFlowForUser } from './flow-draft'
import { parseAnswers, parseFields } from './forms.server'
import type { AccessDecision } from './access.server'
import { assertCanInstruct } from './harnesses.server'
import {
  canonicalCollaboratorType,
  collaboratorAccess,
  isBoundCollaboratorToken,
  loadCollabResource,
  normalizeCollaboratorPermission,
  resolveResourceAccess,
} from './access.server'
import {
  createTokenForUser,
  isGrantActive,
  PAT_SCOPES,
  revokeWorkspaceAccessTokensForUser,
} from './pats.server'
import type { BearerAuth } from './pats'
import { isUserLocked } from './account-lock-store'
import { hasVerifiedTelegramConnection, telegramLoginConfigured } from './telegram-login.server'
import {
  assertCanCreateWorkspace,
  assertProFeature,
  assertWorkspaceMemberCapacity,
  resolveUserPlanContext,
} from './billing/entitlements'
import type { EntitlementTier } from './billing/entitlements'
import { syncEventReminder, syncGoalReminder } from './reminders'
import {
  hasPersonalKeychain,
  isConvenienceEnabled,
  provisionManagedVaultForUser,
  resolveManagedMek,
} from './seal-keys'
import { dispatchServerFlowEvent } from './flow-runtime'
import {
  addArticleChapterForUser,
  addFeedCommentForUser,
  attachObjectToFeedForUser,
  createArticleForUser,
  createFeedItemForUser,
  deleteFeedCommentForUser,
  deleteFeedItemForUser,
  detachObjectFromFeedForUser,
  getFeedItemForViewer,
  listArticleChaptersForArticle,
  listFeedComments,
  publishObjectForUser,
  readFeed,
  removeArticleChapterForUser,
  reorderArticleChaptersForUser,
  setFeedRepostForUser,
  syncPublishedObjectToFeed,
  toggleFeedLikeForUser,
  toggleFeedRepostForUser,
  toggleFeedSaveForUser,
  unpublishObjectForUser,
  updateFeedItemForUser,
} from './feed.server'
import type { FeedActorInput, FeedAttachmentInput } from '../lib/feed'
import { broadcastRealtimeEvent } from './realtime'
import {
  canAccessPersonalWorkspaceEntity,
  canManageWorkspace,
  canReadWorkspace,
  canUseWorkspaceKeychain,
  canWriteToWorkspace,
  canWriteWithWorkspaceKeychain,
  ensureWorkspaceInviteLink,
  findWorkspaceCollaboratorByIdentifier,
  getPersonalWorkspaceGrants,
  getWorkspaceAccess,
  getWorkspaceCapabilities,
  listWorkspaceInviteLinks,
  myWorkspaceIds,
  normalizeInviteExpiry,
  cleanupWorkspaceRemoval,
  deleteWorkspaceLinkedCollaborators,
  revokeUserWorkspaceAccess,
  revokeWorkspaceInviteLink,
  setWorkspaceMemberPermissions,
  assertWorkspaceCollaborationEnabled,
  assertWorkspaceKeyReadyForKeychain,
  LEGACY_WORKSPACE_COLLABORATION_DISABLED_MESSAGE,
  updateWorkspaceInviteLink,
  workspaceKeychainIds,
  workspaceRecipientIds,
} from './workspaces.server'
import { ensureGoalEncryptionSchema, ensureWorkspaceInviteSchema } from './db/migrate-workspaces'
import {
  oauthActorAllowsWorkspace,
  oauthActorAllowedWorkspaceIds,
  oauthActorCanCreateWorkspaces,
  oauthActorWorkspaceRestricted,
  oauthGrantAllowsResource,
  recordOAuthCreatedWorkspace,
} from './oauth-workspace-grants.server'
import { ensureFormResponseMetaSchema } from './db/migrate-form-response-meta'
import { notifyWorkspaceCollaborator } from './notifications-send'
import {
  looksEncrypted,
  parseKeyToBytes,
  sealFields,
  unsealFields,
  VAULT_ENCRYPTED_FIELDS,
} from '../lib/vault-crypto'
import {
  parseWorkspaceObjectKeyMeta,
  workspaceObjectAadsForMeta,
} from '../lib/workspace-keys'
import {
  createWorkspaceObjectKeyResolver,
  loadWorkspaceLinksForEntities,
  objectWorkspaceContextFromRow,
  resolveObjectWorkspaceContext,
} from './workspace-object-keys'
import type { WorkspaceObjectKeyResolver } from './workspace-object-keys'
import {
  collectEnvPairs,
  filterEnvNotes,
  normalizeEnvSampleKeys,
  pruneEnvPairs,
} from '../lib/env-prune'
import { auditActorFromBearer, recordAuditEvent } from './audit'

const LIST_LIMIT = 200

const TOTP_SEALED_FIELDS = ['issuer', 'accountName', 'url', 'secretKey'] as const

type FlowWriteSurface = 'api' | 'mcp'
type ApiRealtimeKind = 'idea' | 'goal' | 'event' | 'form'

const API_REALTIME_TARGET: Partial<
  Record<string, { kind: ApiRealtimeKind; tableId: string }>
> = {
  note: { kind: 'idea', tableId: 'ideas' },
  goal: { kind: 'goal', tableId: 'goals' },
  event: { kind: 'event', tableId: 'events' },
  form: { kind: 'form', tableId: 'forms' },
}

function realtimeTags(raw: unknown): string[] {
  if (Array.isArray(raw)) return raw.filter((tag): tag is string => typeof tag === 'string')
  if (typeof raw === 'string') return parseTags(raw)
  return []
}

function buildApiRealtimePayload(
  kind: ApiRealtimeKind,
  action: 'created' | 'updated' | 'deleted',
  row: Record<string, unknown>,
  id: string,
): Record<string, unknown> {
  const deleted =
    action === 'deleted'
      ? {
          isTrashed: true,
          ...(kind === 'event' ? { isTrash: true, isDeleted: true } : {}),
          deletedAt: row.deletedAt,
        }
      : {}
  if (kind === 'idea') {
    return {
      id,
      title: str(row.title),
      content: str(row.content),
      summary: typeof row.summary === 'string' ? row.summary : null,
      tags: realtimeTags(row.tags),
      isPinned: Boolean(row.isPinned),
      isLocked: Boolean(row.isLocked),
      isEncrypted: Boolean(row.isEncrypted),
      isPublic: Boolean(row.isPublic),
      isGuest: Boolean(row.isGuest),
      isPublished: Boolean(row.isPublished),
      workspaceId: row.workspaceId ?? null,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      ...deleted,
    }
  }
  if (kind === 'goal') {
    return {
      id,
      title: str(row.title),
      description: str(row.description),
      status: str(row.status) || 'todo',
      priority: str(row.priority) || 'medium',
      dueDate: row.dueDate ?? null,
      completedAt: row.completedAt ?? null,
      tags: realtimeTags(row.tags),
      isEncrypted: Boolean(row.isEncrypted),
      isPublic: parseJsonMeta(typeof row.metadata === 'string' ? row.metadata : null).isPublic === true,
      isGuest: Boolean(row.isGuest),
      reminderEnabled: row.reminderEnabled !== false,
      workspaceId: row.workspaceId ?? null,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      ...deleted,
    }
  }
  if (kind === 'event') {
    const startTime = row.startTime
    return {
      id,
      title: str(row.title),
      description: str(row.description),
      startTime,
      endTime: row.endTime,
      location: row.location ?? null,
      meetingUrl: row.meetingUrl ?? null,
      isAllDay: Boolean(row.isAllDay),
      isPublic: Boolean(row.isPublic),
      isGuest: Boolean(row.isGuest),
      reminderEnabled: row.reminderEnabled !== false,
      workspaceId: row.workspaceId ?? null,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      ...deleted,
    }
  }
  const fields = Array.isArray(row.fields) ? row.fields : null
  return {
    id,
    title: str(row.title),
    description: str(row.description),
    isPublic: Boolean(row.isPublic),
    isGuest: Boolean(row.isGuest),
    isPublished: Boolean(row.isPublished),
    isClosed: isFormEffectivelyClosed(Boolean(row.isClosed), row.closesAt as string | null | undefined),
    closesAt: normalizeFormClosesAt(row.closesAt),
    status: str(row.status) || 'draft',
    workspaceId: row.workspaceId ?? null,
    fieldCount: typeof row.fieldCount === 'number' ? row.fieldCount : 0,
    responseCount: typeof row.responseCount === 'number' ? row.responseCount : 0,
    ...(fields ? { fields, schema: fields } : {}),
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    ...deleted,
  }
}

/** API/MCP writes fire installed flows and push live updates to open clients. */
async function emitFlowWrite(
  surface: FlowWriteSurface,
  userId: string,
  kind: string,
  action: 'created' | 'updated' | 'deleted',
  id: string,
  row: Record<string, unknown>,
  workspaceId?: string | null,
): Promise<void> {
  void dispatchServerFlowEvent({
    userId,
    surface,
    type: `${kind}.${action}`,
    kind,
    id,
    row,
    workspaceId: workspaceId ?? null,
  })
  const target = API_REALTIME_TARGET[kind]!
  const realtimeAction = action === 'created' ? 'create' : action === 'updated' ? 'update' : 'delete'
  await broadcastRealtimeEvent({
    userId,
    kind: target.kind,
    rowId: id,
    action: realtimeAction,
    workspaceId: workspaceId ?? null,
    tableId: target.tableId,
    payload: buildApiRealtimePayload(target.kind, action, row, id),
  })
}
const SEARCH_LIMIT = 25

function parseTags(raw: string | null): string[] {
  if (!raw) return []
  try {
    const value: unknown = JSON.parse(raw)
    if (Array.isArray(value)) {
      return value.filter((tag): tag is string => typeof tag === 'string')
    }
  } catch {
    // fall through
  }
  return raw
    .split(',')
    .map((tag) => tag.trim())
    .filter(Boolean)
}

function str(value: unknown, max = 200_000): string {
  return typeof value === 'string' ? value.slice(0, max) : ''
}

function optionalStr(value: unknown, max = 500): string | null {
  return typeof value === 'string' && value.trim() ? value.trim().slice(0, max) : null
}

function optionalExternalUrl(value: unknown, max = 500): string | null {
  const trimmed = optionalStr(value, max)
  if (!trimmed) return null
  const hasScheme = /^[a-z][a-z0-9+.-]*:/i.test(trimmed)
  if (hasScheme && !/^https?:\/\//i.test(trimmed)) return null
  if (trimmed.startsWith('//')) return null
  const candidate = hasScheme ? trimmed : `https://${trimmed}`
  try {
    const parsed = new URL(candidate)
    return parsed.toString().slice(0, max)
  } catch {
    return null
  }
}

function bool(value: unknown): boolean {
  return value === true || value === 1 || value === 'true'
}

type ScopeField = 'read' | 'write'

function scopeOk(scopes: readonly string[], resource: string, field: ScopeField): boolean {
  return scopes.includes(`${resource}:${field}`) || scopes.includes(`${resource}:write`)
}

export { scopeOk }

export type ObjectAccessKind =
  | 'note'
  | 'goal'
  | 'event'
  | 'form'
  | 'vault'
  | 'totp'
  | 'workspace'
  | 'flow'
  | 'agent_session'

async function ensureObjectRead(
  actor: BearerAuth,
  resourceType: ObjectAccessKind,
  resourceId: string,
  _resource: {
    type: string
    ownerId: string
    title: string
    canonicalId?: string
    workspaceIds?: string[]
  },
  notFound: string,
): Promise<AccessDecision> {
  const decision = await resolveResourceAccess(actor, resourceType, resourceId)
  if (decision.canRead) return decision
  if (decision.workspaceRestricted) {
    throw new ApiError(403, 'This OAuth client is not allowed to access that workspace', 'workspace_not_allowed')
  }
  if (decision.bound) {
    throw new ApiError(403, 'This scoped key can only access its assigned objects')
  }
  throw new ApiError(404, notFound)
}

async function ensureObjectWrite(
  actor: BearerAuth,
  resourceType: ObjectAccessKind,
  resourceId: string,
  _resource: {
    type: string
    ownerId: string
    title: string
    canonicalId?: string
    workspaceIds?: string[]
  },
  forbidden: string,
): Promise<AccessDecision> {
  const decision = await resolveResourceAccess(actor, resourceType, resourceId)
  if (decision.canWrite) return decision
  if (decision.workspaceRestricted) {
    throw new ApiError(403, 'This OAuth client is not allowed to access that workspace', 'workspace_not_allowed')
  }
  if (decision.bound) {
    throw new ApiError(
      403,
      decision.permission
        ? 'This scoped key has read-only access'
        : 'This scoped key can only access its assigned objects',
    )
  }
  throw new ApiError(403, forbidden)
}

export async function assertActorResourceAccess(
  actor: BearerAuth,
  resourceType: ObjectAccessKind,
  resourceId: string,
  need: 'read' | 'write' | 'manage' = 'read',
  notFound = 'Object not found',
): Promise<AccessDecision> {
  const decision = await resolveResourceAccess(actor, resourceType, resourceId)
  const allowed =
    need === 'read'
      ? decision.canRead
      : need === 'write'
        ? decision.canWrite
        : decision.canManage
  if (allowed) return decision
  if (decision.workspaceRestricted) {
    throw new ApiError(403, 'This OAuth client is not allowed to access that workspace', 'workspace_not_allowed')
  }
  if (decision.bound) {
    throw new ApiError(
      403,
      need === 'read'
        ? 'This scoped key can only access its assigned objects'
        : 'This scoped key does not have permission for this object',
    )
  }
  if (need === 'write') throw new ApiError(403, 'You do not have write access to this object')
  throw new ApiError(404, notFound)
}

export function assertActorWorkspaceUnrestricted(
  actor: BearerAuth | null | undefined,
  message: string,
): void {
  if (oauthActorWorkspaceRestricted(actor)) {
    throw new ApiError(403, message, 'workspace_not_allowed')
  }
}

export function assertActorCanMintCredentials(actor: BearerAuth | null | undefined): void {
  assertActorWorkspaceUnrestricted(
    actor,
    'This OAuth client is limited to selected workspaces and cannot create credentials',
  )
}

export function apiGetAgentGuide(opts: {
  workspaceId?: string | null
  repo?: string | null
  existingVersion?: string | null
} = {}) {
  return buildAgentGuide(opts)
}

export async function apiProfile(
  userId: string,
  actor?: { scopes?: readonly string[]; tokenId?: string | null },
) {
  const rows = await db
    .select({
      id: user.id,
      name: user.name,
      email: user.email,
      emailVerified: user.emailVerified,
      username: user.username,
      displayUsername: user.displayUsername,
    })
    .from(user)
    .where(eq(user.id, userId))
    .limit(1)
  const row = rows.at(0)
  if (!row) throw new ApiError(404, 'Account not found')
  const verified = Boolean(row.emailVerified)
  let username: string | null = null
  if (verified) {
    await ensureUsernameSchema()
    username =
      row.username?.trim() ||
      (await ensureUsernameForUser({ id: row.id, email: row.email, name: row.name }))
  }
  const billing = await apiBillingStatus(userId)
  return {
    id: row.id,
    accountId: row.id,
    auth: 'pat',
    scopes: [...(actor?.scopes ?? [])],
    patId: actor?.tokenId ?? null,
    tier: billing.tier,
    name: row.name,
    email: verified ? row.email : null,
    emailVerified: verified,
    username: verified ? username : null,
    displayUsername: verified ? (row.displayUsername ?? username) : null,
    usernameClaimRequired: verified && !username,
    limits: await actorLimitsForUser(userId),
  }
}

export class ApiError extends Error {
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

const authAttempts = new Map<string, { count: number; resetAt: number }>()

function authThrottle(key: string, max: number, windowMs: number): number {
  const now = Date.now()
  if (authAttempts.size > 5000) {
    for (const [other, entry] of authAttempts) {
      if (entry.resetAt <= now) authAttempts.delete(other)
    }
    while (authAttempts.size > 5000) {
      const oldest = authAttempts.keys().next().value
      if (oldest === undefined) break
      authAttempts.delete(oldest)
    }
  }
  const entry = authAttempts.get(key)
  if (!entry || entry.resetAt <= now) {
    authAttempts.set(key, { count: 1, resetAt: now + windowMs })
    return 0
  }
  entry.count += 1
  return entry.count > max ? Math.ceil((entry.resetAt - now) / 1000) : 0
}

export async function apiAuthStatus(email?: string | null, clientKey?: string | null) {
  const policy = getAuthMethodPolicy()
  const telegramAvailable = telegramLoginConfigured()
  const emailPasswordOptional = policy.emailPasswordSignin
  const authMethods = ['pat', 'oauth2', 'pairing', 'email_otp']
  if (telegramAvailable) authMethods.push('telegram_otp')
  if (emailPasswordOptional) authMethods.push('email_password')
  const signinMethods = ['email_otp', 'oauth', 'pairing', 'pat']
  if (telegramAvailable) signinMethods.unshift('telegram_otp')
  if (emailPasswordOptional) signinMethods.push('email_password')
  const base = {
    signupEnabled: true,
    authMethods,
    methods: {
      actorBootstrap: false,
      emailOtpSignup: true,
      emailOtpSignin: true,
      telegramOtpSignup: false,
      telegramOtpSignin: telegramAvailable,
      emailPasswordSignup: false,
      emailPasswordSignin: emailPasswordOptional,
      passkeySignup: policy.passkeySignup,
      passkeySignin: true,
      oauth: true,
      pairing: true,
      passwordless: policy.passwordless,
    },
    signup: {
      emailOtp: true,
      telegramOtp: false,
      oauth: true,
      pairing: true,
      emailPassword: false,
    },
    signin: {
      emailOtp: true,
      telegramOtp: telegramAvailable,
      emailPassword: emailPasswordOptional,
      oauth: true,
      pairing: true,
      pat: true,
    },
    passwordMinLength: ACCOUNT_PASSWORD_MIN_LENGTH,
    passwordSignupSupported: false,
    telegram: {
      signinAvailable: telegramAvailable,
      signupSupported: false,
      requiresExistingAccount: true,
      requiresVerifiedTelegramConnection: true,
      connected: false,
    },
    endpoints: {
      status: 'GET /api/v1/auth/status?email=<email>',
      emailOtpSend: 'POST /api/v1/auth/otp/send',
      emailOtpVerify: 'POST /api/v1/auth/otp/verify',
      telegramOtpSend: '/api/v1/auth/telegram/send (alias: /auth/otp/send { channel: "telegram" })',
      telegramOtpVerify: '/api/v1/auth/telegram/verify (alias: /auth/otp/verify { channel: "telegram" })',
      emailPasswordSignin: emailPasswordOptional ? 'POST /api/v1/auth/signin' : null,
      pairingRequest: 'POST /api/v1/pairing/request',
      pairingApprove: 'POST /api/v1/pairing/approve (human browser session or authorized token)',
      oauthAuthorize: 'GET /oauth/authorize (authorization code + PKCE, human approval)',
      pat: 'Create in Settings -> Agent Keys or POST /api/v1/pats',
    },
    mcpTools: {
      discovery: 'actor_auth_status',
      emailOtp: ['send_email_otp', 'verify_email_otp'],
      telegramOtp: ['send_telegram_otp', 'verify_telegram_otp'],
      emailPassword: emailPasswordOptional ? ['sign_in_actor'] : [],
      pairing: ['pairing_request', 'pairing_exchange'],
      oauth: 'OAuth 2.1 / OIDC at /oauth/authorize',
    },
    instructions: {
      choose:
        'Call actor_auth_status (GET /api/v1/auth/status) with the target email first, then choose one method from availableSigninMethods or availableSignupMethods. Method availability is included in the response.',
      signup:
        'Signup is email OTP only (email OTP send + verify), or OAuth/pairing with human approval. Unknown emails become verified accounts after email OTP. There is no bootstrap, password signup, or Telegram signup.',
      signin:
        'Existing accounts can use email OTP, Telegram OTP when a verified Telegram chat is connected, optional existing email/password when enabled, OAuth, or owner-approved pairing. A successful verification returns a one-time full-scope bearer token.',
      recovery:
        'Use email OTP sign-in on the account email, or have the owner approve a pairing/OAuth flow. There is no public bootstrap or masterPass recovery endpoint.',
      telegram:
        'Telegram OTP is sign-in only. Send with POST /api/v1/auth/telegram/send or MCP send_telegram_otp; verify with /auth/telegram/verify or verify_telegram_otp. The response never contains the code.',
    },
  }
  if (!email) return base
  const normalized = email.trim().toLowerCase()
  // Both dimensions are bounded: an attacker cannot rotate either the address
  // or the source to enumerate accounts without hitting a wall.
  const ipKey = clientKey ? `status:ip:${clientKey}` : 'status:ip:unknown'
  const retry =
    authThrottle(ipKey, 30, 60_000) ||
    authThrottle(`status:${normalized}`, 10, 60_000)
  if (retry > 0) throw new ApiError(429, 'Too many attempts. Wait a minute and try again.')
  const rows = await db
    .select({ id: user.id, emailVerified: user.emailVerified })
    .from(user)
    .where(sql`lower(${user.email}) = ${normalized}`)
    .limit(1)
  const existing = rows.at(0)
  if (!existing) {
    return {
      ...base,
      exists: false,
      telegramConnected: false,
      availableSigninMethods: [],
      availableSignupMethods: ['email_otp', 'oauth', 'pairing'],
      recommendedMethod: 'email_otp',
      recoveryMethods: ['email_otp', 'pairing', 'oauth'],
    }
  }
  const telegramConnected = telegramAvailable
    ? await hasVerifiedTelegramConnection(existing.id)
    : false
  const availableSigninMethods = ['email_otp', 'oauth', 'pairing', 'pat']
  if (telegramConnected) availableSigninMethods.unshift('telegram_otp')
  if (emailPasswordOptional) availableSigninMethods.push('email_password')
  return {
    ...base,
    exists: true,
    emailVerified: Boolean(existing.emailVerified),
    telegramConnected,
    telegram: { ...base.telegram, connected: telegramConnected },
    availableSigninMethods,
    availableSignupMethods: [],
    recommendedMethod: telegramConnected ? 'telegram_otp' : 'email_otp',
    recoveryMethods: telegramConnected
      ? ['email_otp', 'telegram_otp', 'pairing', 'oauth']
      : ['email_otp', 'pairing', 'oauth'],
  }
}

const DEFAULT_FEEDBACK_FORM_ID = '6aae3dab003a7247b90a'

function normalizeFeedbackCategory(value: unknown): string {
  const raw = String(value ?? '')
    .trim()
    .toLowerCase()
  if (raw === 'bug' || raw === 'bug report' || raw === 'issue') return 'Bug Report'
  if (raw === 'feature' || raw === 'feature request') return 'Feature Request'
  if (raw === 'performance' || raw === 'performance issue') return 'Performance Issue'
  return 'General Feedback'
}

function normalizeFeedbackModules(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value
      .map((entry) => String(entry).trim())
      .filter(Boolean)
      .slice(0, 10)
  }
  if (typeof value === 'string') {
    return value
      .split(',')
      .map((entry) => entry.trim())
      .filter(Boolean)
      .slice(0, 10)
  }
  return []
}

export async function apiSubmitFeedback(
  body: Record<string, unknown>,
  submitterId: string | null,
  clientKey: string,
) {
  const retry = authThrottle(`feedback:${clientKey}`, 12, 60_000)
  if (retry > 0) throw new ApiError(429, 'Too many reports. Try again in a minute.')

  const details = (str(body.details, 20_000) || str(body.message, 20_000)).trim()
  if (!details) throw new ApiError(400, 'A summary or details field is required')

  const title =
    str(body.title, 200).trim() ||
    details.split('\n')[0].replace(/\s+/g, ' ').slice(0, 120)
  const category = normalizeFeedbackCategory(body.category)
  const modules = normalizeFeedbackModules(body.modules ?? body.module)
  const metadata =
    body.metadata && typeof body.metadata === 'object'
      ? (body.metadata as Record<string, unknown>)
      : {}

  const payload: Record<string, unknown> = {
    f_category: category,
    f_title: title.slice(0, 200),
    f_details: details.slice(0, 20_000),
    _ghost: {
      ...metadata,
      identity_id: submitterId ?? 'Anonymous',
      submission_source: str(body.source, 48) || 'api',
    },
  }
  if (modules.length > 0) payload.f_module = modules

  const formId = process.env.FEEDBACK_FORM_ID ?? DEFAULT_FEEDBACK_FORM_ID
  const id = ulid()
  await db.insert(formResponses).values({
    id,
    formId,
    respondentId: submitterId,
    dataJson: JSON.stringify(payload),
    createdAt: new Date().toISOString(),
  })
  return { id, formId }
}

export async function apiListObjects(
  userId: string,
  opts: { limit?: number; workspaceId?: string | null } = {},
  actor?: BearerAuth | null,
) {
  const restricted = oauthActorAllowedWorkspaceIds(actor)
  const targetWorkspaceId = opts.workspaceId?.trim() || null
  if (targetWorkspaceId) assertActorWorkspaceAllowed(actor, targetWorkspaceId)
  if (restricted && restricted.size === 0) return []
  const filters = [eq(workspaceObjects.userId, userId)]
  if (targetWorkspaceId) filters.push(eq(workspaceObjects.workspaceId, targetWorkspaceId))
  else if (restricted) filters.push(inArray(workspaceObjects.workspaceId, [...restricted]))
  const rows = await db
    .select()
    .from(workspaceObjects)
    .where(and(...filters))
    .orderBy(desc(workspaceObjects.createdAt))
    .limit(Math.min(LIST_LIMIT, Math.max(1, opts.limit ?? 50)))
  return rows.map((row) => ({
    id: row.id,
    workspaceId: row.workspaceId,
    entityKind: row.entityKind,
    entityId: row.entityId,
    userId: row.userId,
    createdAt: row.createdAt,
  }))
}

export async function apiListIdentities(userId: string) {
  const rows = await db
    .select({
      id: accountTable.id,
      providerId: accountTable.providerId,
      accountId: accountTable.accountId,
      createdAt: accountTable.createdAt,
    })
    .from(accountTable)
    .where(eq(accountTable.userId, userId))
    .limit(50)
  return rows
    .filter((row) => row.providerId && row.providerId !== 'appwrite')
    .map((row) => ({
      id: row.id,
      provider: row.providerId.toLowerCase(),
      accountId: row.accountId,
      connected: true,
      createdAt: row.createdAt,
    }))
}

export async function apiSyncHandshake(userId: string, tokenId: string) {
  const rows = await db
    .select({ total: count() })
    .from(keychain)
    .where(eq(keychain.userId, userId))
  const keychainCount = Number(rows[0].total)
  return {
    authenticated: true,
    tokenId,
    serverTime: new Date().toISOString(),
    node: {
      isCloud: false,
      isSelfHosted: true,
      isKylrixCloud: false,
      nodeVersion: '1.0.0',
      capabilities: ['account_sync', 'keychain_sync', 'notes_sync', 'goals_sync'],
    },
    account: {
      userId,
      hasKeychain: keychainCount > 0,
      keychainCount,
    },
  }
}

export async function apiSyncAccount(userId: string, body: Record<string, unknown>) {
  const accountObj =
    body.account && typeof body.account === 'object'
      ? (body.account as Record<string, unknown>)
      : {}
  const rawEntries = Array.isArray(body.keychain)
    ? body.keychain
    : Array.isArray(accountObj.keychain)
      ? accountObj.keychain
      : []

  const existing = await db
    .select()
    .from(keychain)
    .where(eq(keychain.userId, userId))
    .limit(50)
  const byType = new Map(existing.map((row) => [row.type, row]))

  let replicatedKeychain = false
  let syncedKeychainCount = 0
  const now = new Date().toISOString()

  for (const raw of rawEntries) {
    if (!raw || typeof raw !== 'object') continue
    const entry = raw as Record<string, unknown>
    const wrapped = str(entry.encryptedPayload) || str(entry.wrappedKey)
    const salt = str(entry.nonce) || str(entry.salt)
    if (!wrapped || !salt) continue

    const type = (str(entry.type, 40) || 'password').trim().toLowerCase()
    if (!/^[a-z][a-z0-9_-]{0,39}$/.test(type)) continue
    // Authentication factors (master password, login passkeys, managed escrow)
    // must never be writable through the generic sync endpoint: a low-scope
    // token could otherwise inject a login passkey or overwrite the vault wrap.
    if (type === 'passkey' || type === 'password' || type === 'managed') {
      throw new Error('Keychain authentication factors cannot be synced through this endpoint.')
    }
    const account = (str(entry.account, 120) || type).trim()
    const params =
      typeof entry.params === 'string'
        ? entry.params
        : JSON.stringify(
            entry.params ?? { algo: 'Argon2id', memory: 65536, iterations: 3, parallelism: 4 },
          )
    const existingRow = byType.get(type)

    if (!existingRow) {
      await db.insert(keychain).values({
        id: `keychain_${userId}_${type}`,
        userId,
        account,
        type,
        encryptedPayload: wrapped,
        nonce: salt,
        metadata: params,
        createdAt: now,
        updatedAt: now,
      })
      replicatedKeychain = true
      syncedKeychainCount += 1
      continue
    }

    if (existingRow.encryptedPayload !== wrapped || existingRow.nonce !== salt) {
      await db
        .update(keychain)
        .set({ encryptedPayload: wrapped, nonce: salt, metadata: params, updatedAt: now })
        .where(and(eq(keychain.id, existingRow.id), eq(keychain.userId, userId)))
      replicatedKeychain = true
    }
    syncedKeychainCount += 1
  }

  const email = String(accountObj.email ?? body.email ?? '').trim().toLowerCase()
  return {
    success: true,
    targetUserId: userId,
    email: email || undefined,
    replicatedAccount: false,
    replicatedKeychain,
    syncedKeychainCount,
    node: {
      isCloud: false,
      isSelfHosted: true,
    },
  }
}

export async function apiListBillingCoins() {
  const { getSupportedBillingCoins } = await import('./billing/providers')
  return { coins: getSupportedBillingCoins() }
}

export async function apiBillingStatus(userId: string) {
  const context = await resolveUserPlanContext(userId)
  const { tier, expiresAt } = context
  const limits = context.emailVerified
    ? rateLimitsForTier(tier)
    : UNVERIFIED_RATE_LIMITS
  const callsToday = await getUserDailyUsage(userId)

  const transactions = await db
    .select()
    .from(billingTransactions)
    .where(
      and(
        eq(billingTransactions.userId, userId),
        sql`COALESCE(${billingTransactions.provider}, '') <> 'manual'`,
        sql`CAST(REPLACE(COALESCE(${billingTransactions.amountUsd}, '0'), '$', '') AS REAL) > 0`,
      ),
    )
    .orderBy(desc(billingTransactions.createdAt))
    .limit(20)

  const payments = buildPaymentIntentsFromRows(transactions)
  return {
    authenticated: true,
    userId,
    active: context.proAccess,
    isPro: context.proAccess,
    tier,
    emailVerified: context.emailVerified,
    seats: context.teamsAccess ? context.seats : null,
    expiresAt: tier === 'LIFETIME' ? null : expiresAt,
    source: tier === 'FREE' ? 'none' : 'subscription_row',
    usage: {
      callsToday,
      perDay: limits.perDay,
      perMinute: limits.perMinute,
    },
    features: {
      teams: context.teamsAccess,
      scopedKeys: context.proAccess,
      securityManager: context.teamsAccess,
      backgroundFlows: context.proAccess,
      managedAi: context.proAccess,
    },
    payments,
    transactions: payments.map((payment) => ({
      id: payment.ledgerId,
      paymentId: payment.paymentId,
      plan: payment.plan,
      amountUsd: `$${payment.amountUsd.toFixed(2)}`,
      amount: payment.amountUsd,
      amountRemainingUsd: payment.amountRemainingUsd,
      paidAmountUsd: payment.paidAmountUsd,
      status: payment.status,
      provider: payment.provider,
      method: payment.method,
      createdAt: payment.createdAt,
      expiresAt: payment.expiresAt,
      pollAfterMs: payment.pollAfterMs,
      nextAction: payment.nextAction,
    })),
    upgrade: {
      canCheckout: context.emailVerified,
      plans: ['PRO_MONTH', 'PRO_YEAR', 'TEAMS_MONTH', 'TEAMS_YEAR'],
      methods: ['CARD', 'CRYPTO'],
      lifecycle: [
        'awaiting_payment',
        'confirming',
        'completed',
        'underpaid',
        'expired',
        'failed',
        'cancelled',
      ],
      checkout:
        'POST /api/v1/billing/checkout (MCP create_billing_checkout) returns normalized payment state with paymentId, status, nextAction, hosted url/instructions, amountRemainingUsd, expiresAt, pollAfterMs, provider, and method. Signed provider webhooks are authoritative and activate the plan on completion.',
      payments: {
        list: 'GET /api/v1/billing/payments (MCP list_billing_payments)',
        get: 'GET /api/v1/billing/payments/:id (MCP get_billing_payment)',
        refresh: 'POST /api/v1/billing/payments/:id/refresh (MCP refresh_billing_payment)',
        cancel: 'POST /api/v1/billing/payments/:id/cancel (MCP cancel_billing_payment)',
        resume: 'POST /api/v1/billing/payments/:id/resume (MCP resume_billing_payment)',
        note: 'Follow nextAction and poll using pollAfterMs. No client can mark a payment paid; refresh only reports provider state and waits for the signed webhook.',
      },
      coupon:
        'POST /api/v1/billing/claim (MCP claim_billing_coupon) applies fully discounted passes immediately.',
      note: context.emailVerified
        ? 'Poll GET /api/v1/billing/payments/:id (MCP get_billing_payment) using pollAfterMs until status is completed, expired, underpaid, failed, or cancelled. Resume expired/cancelled/failed/underpaid payments to start a fresh checkout.'
        : 'Verify a real email first (POST /api/v1/auth/otp/send + /auth/otp/verify or /auth/email/send + /auth/email/verify); unverified placeholder accounts cannot complete paid checkout or unlock standard limits.',
    },
  }
}

export type BillingTier = EntitlementTier
export type BillingStatus = Awaited<ReturnType<typeof apiBillingStatus>>

function collaboratorStatus(row: typeof collaborators.$inferSelect): string {
  if (row.status) return row.status
  return row.accepted ? 'accepted' : 'pending'
}

async function collaboratorTitles(rows: (typeof collaborators.$inferSelect)[]) {
  const idsByType = new Map<string, Set<string>>()
  for (const row of rows) {
    const type = canonicalCollaboratorType(row.resourceType)
    const set = idsByType.get(type) ?? new Set<string>()
    set.add(row.resourceId)
    idsByType.set(type, set)
  }
  const titles = new Map<string, string>()
  await Promise.all(
    [...idsByType.entries()].map(async ([type, ids]) => {
      const list = [...ids]
      try {
        switch (type) {
          case 'note':
            for (const row of await db.select({ id: ideas.id, title: ideas.title }).from(ideas).where(inArray(ideas.id, list))) titles.set(row.id, row.title)
            break
          case 'goal':
            for (const row of await db.select({ id: goals.id, title: goals.title }).from(goals).where(inArray(goals.id, list))) titles.set(row.id, row.title)
            break
          case 'event':
            for (const row of await db.select({ id: events.id, title: events.title }).from(events).where(inArray(events.id, list))) titles.set(row.id, row.title)
            break
          case 'form':
            for (const row of await db.select({ id: forms.id, title: forms.title }).from(forms).where(inArray(forms.id, list))) titles.set(row.id, row.title)
            break
          case 'vault':
            for (const row of await db.select({ id: vaultItems.id, title: vaultItems.title }).from(vaultItems).where(inArray(vaultItems.id, list))) titles.set(row.id, row.title)
            break
          case 'totp':
            for (const row of await db.select({ id: totpSecrets.id, title: totpSecrets.account }).from(totpSecrets).where(inArray(totpSecrets.id, list))) titles.set(row.id, row.title)
            break
          case 'workspace':
            for (const row of await db.select({ id: workspaces.id, title: workspaces.name }).from(workspaces).where(inArray(workspaces.id, list))) titles.set(row.id, row.title)
            break
          case 'flow':
            for (const row of await db.select({ id: workflows.workflowId, title: workflows.name }).from(workflows).where(inArray(workflows.workflowId, list))) titles.set(row.id, row.title)
            break
          case 'agent_session':
            for (const row of await db.select({ id: agenticSessions.id, title: agenticSessions.sessionTitle }).from(agenticSessions).where(inArray(agenticSessions.id, list))) titles.set(row.id, row.title ?? '')
            break
        }
      } catch {
        // A drifted table should not blank the whole shared list.
      }
    }),
  )
  return titles
}

export async function apiListSharedWithMe(userId: string, actor?: BearerAuth | null) {
  const rows = await db
    .select()
    .from(collaborators)
    .where(eq(collaborators.userId, userId))
    .orderBy(desc(collaborators.invitedAt))
    .limit(LIST_LIMIT)
  let visibleRows = rows
  if (oauthActorWorkspaceRestricted(actor)) {
    visibleRows = []
    for (const row of rows) {
      const resource = await loadCollabResource(
        canonicalCollaboratorType(row.resourceType),
        row.resourceId,
      )
      if (
        resource &&
        oauthGrantAllowsResource(actor?.workspaceGrant, resource, row.resourceId)
      ) {
        visibleRows.push(row)
      }
    }
  }
  const titles = await collaboratorTitles(visibleRows)
  const shared = visibleRows.map((row) => ({
    id: row.id,
    resourceId: row.resourceId,
    resourceType: canonicalCollaboratorType(row.resourceType),
    ownerId: row.inviterId,
    inviterId: row.inviterId,
    permission: normalizeCollaboratorPermission(row.permission),
    status: collaboratorStatus(row),
    accepted: Boolean(row.accepted),
    invitedAt: row.invitedAt,
    createdAt: row.invitedAt,
    title: titles.get(row.resourceId) ?? '',
  }))
  return { shared, items: shared, count: shared.length }
}

export async function apiListResourceCollaborators(
  userId: string,
  resourceType: string,
  resourceId: string,
  actor?: BearerAuth | null,
) {
  const resource = await loadCollabResource(resourceType, resourceId)
  if (!resource) throw new ApiError(404, 'Resource not found')
  if (
    oauthActorWorkspaceRestricted(actor) &&
    !oauthGrantAllowsResource(actor?.workspaceGrant, resource, resourceId)
  ) {
    throw new ApiError(
      403,
      'This OAuth client is not allowed to access that workspace resource',
      'workspace_not_allowed',
    )
  }
  const access = await collaboratorAccess(userId, resource, resourceId)
  if (!access.isMember) throw new ApiError(403, 'You do not have access to this resource')

  const rows = await db
    .select()
    .from(collaborators)
    .where(
      and(
        eq(collaborators.resourceId, resourceId),
        eq(collaborators.resourceType, canonicalCollaboratorType(resourceType)),
      ),
    )
    .orderBy(desc(collaborators.invitedAt))
    .limit(LIST_LIMIT)

  const userIds = [...new Set(rows.map((row) => row.userId))]
  const profileRows = userIds.length
    ? await db
        .select({ id: user.id, name: user.name, username: user.username })
        .from(user)
        .where(inArray(user.id, userIds))
    : []
  const profileMap = new Map(profileRows.map((profile) => [profile.id, profile]))

  const collaboratorsOut = rows.map((row) => {
    const profile = profileMap.get(row.userId)
    return {
      id: row.id,
      userId: row.userId,
      targetUserId: row.userId,
      displayName: profile?.name || profile?.username || null,
      username: profile?.username ?? null,
      permission: normalizeCollaboratorPermission(row.permission),
      status: collaboratorStatus(row),
      accepted: Boolean(row.accepted),
      invitedAt: row.invitedAt,
      createdAt: row.invitedAt,
    }
  })
  return { collaborators: collaboratorsOut, items: collaboratorsOut, canManage: access.canManage }
}

export async function apiInviteCollaborator(
  userId: string,
  body: Record<string, unknown>,
  actor?: BearerAuth | null,
) {
  const resourceType = canonicalCollaboratorType(String(body.resourceType ?? ''))
  const resourceId = str(body.resourceId, 200).trim()
  const targetUserId = str(body.targetUserId, 100).trim()
  if (!resourceType || !resourceId) throw new ApiError(400, 'resourceType and resourceId are required')
  if (!targetUserId) throw new ApiError(400, 'targetUserId is required')
  if (targetUserId === userId) throw new ApiError(400, 'You cannot invite yourself')
  assertProFeature(await resolveUserPlanContext(userId), 'Object collaboration')

  const resource = await loadCollabResource(resourceType, resourceId)
  if (!resource) throw new ApiError(404, 'Resource not found')
  if (
    oauthActorWorkspaceRestricted(actor) &&
    !oauthGrantAllowsResource(actor?.workspaceGrant, resource, resourceId)
  ) {
    throw new ApiError(
      403,
      'This OAuth client is not allowed to access that workspace resource',
      'workspace_not_allowed',
    )
  }
  const access = await collaboratorAccess(userId, resource, resourceId)
  if (!access.canManage) {
    throw new ApiError(403, 'Only the owner or an admin collaborator can invite')
  }

  const recipient = (
    await db.select({ id: user.id }).from(user).where(eq(user.id, targetUserId)).limit(1)
  ).at(0)
  if (!recipient) throw new ApiError(400, 'Recipient not found')

  const permission = normalizeCollaboratorPermission(body.permission ?? 'write')
  const existing = (
    await db
      .select()
      .from(collaborators)
      .where(
        and(
          eq(collaborators.resourceType, resourceType),
          eq(collaborators.resourceId, resourceId),
          eq(collaborators.userId, targetUserId),
        ),
      )
      .limit(1)
  ).at(0)

  if (existing) {
    await db
      .update(collaborators)
      .set({ permission, inviterId: userId })
      .where(eq(collaborators.id, existing.id))
    return {
      id: existing.id,
      resourceType,
      resourceId,
      targetUserId,
      permission,
      status: collaboratorStatus(existing),
      alreadyCollaborator: Boolean(existing.accepted),
    }
  }

  const now = new Date().toISOString()
  const id = ulid()
  await db.insert(collaborators).values({
    id,
    resourceType,
    resourceId,
    userId: targetUserId,
    permission,
    inviterId: userId,
    status: 'pending',
    invitedAt: now,
    accepted: false,
  })
  return { id, resourceType, resourceId, targetUserId, permission, status: 'pending', invitedAt: now }
}

export async function apiRespondCollaborator(
  userId: string,
  body: Record<string, unknown>,
  actor?: BearerAuth | null,
) {
  const resourceType = canonicalCollaboratorType(String(body.resourceType ?? ''))
  const resourceId = str(body.resourceId, 200).trim()
  if (!resourceType || !resourceId) throw new ApiError(400, 'resourceType and resourceId are required')
  if (oauthActorWorkspaceRestricted(actor)) {
    const resource = await loadCollabResource(resourceType, resourceId)
    if (
      resource &&
      !oauthGrantAllowsResource(actor?.workspaceGrant, resource, resourceId)
    ) {
      throw new ApiError(
        403,
        'This OAuth client is not allowed to access that workspace resource',
        'workspace_not_allowed',
      )
    }
  }
  const accept = body.accept !== false
  const rows = await db
    .update(collaborators)
    .set({ accepted: accept, status: accept ? 'accepted' : 'declined' })
    .where(
      and(
        eq(collaborators.resourceType, resourceType),
        eq(collaborators.resourceId, resourceId),
        eq(collaborators.userId, userId),
      ),
    )
    .returning({ id: collaborators.id })
  if (rows.length === 0) throw new ApiError(404, 'Invitation not found')
  return { success: true, status: accept ? 'accepted' : 'declined', count: rows.length }
}

export async function apiRemoveCollaborator(
  userId: string,
  body: Record<string, unknown>,
  actor?: BearerAuth | null,
) {
  const resourceType = canonicalCollaboratorType(String(body.resourceType ?? ''))
  const resourceId = str(body.resourceId, 200).trim()
  const targetUserId = str(body.targetUserId, 100).trim()
  if (!resourceType || !resourceId || !targetUserId) {
    throw new ApiError(400, 'resourceType, resourceId, and targetUserId are required')
  }
  const resource = await loadCollabResource(resourceType, resourceId)
  if (!resource) throw new ApiError(404, 'Resource not found')
  if (
    oauthActorWorkspaceRestricted(actor) &&
    !oauthGrantAllowsResource(actor?.workspaceGrant, resource, resourceId)
  ) {
    throw new ApiError(
      403,
      'This OAuth client is not allowed to access that workspace resource',
      'workspace_not_allowed',
    )
  }
  const access = await collaboratorAccess(userId, resource, resourceId)
  if (!access.canManage && targetUserId !== userId) {
    throw new ApiError(403, 'Only the owner or an admin collaborator can remove others')
  }
  const rows = await db
    .delete(collaborators)
    .where(
      and(
        eq(collaborators.resourceType, resourceType),
        eq(collaborators.resourceId, resourceId),
        eq(collaborators.userId, targetUserId),
      ),
    )
    .returning({ id: collaborators.id })
  if (rows.length === 0) throw new ApiError(404, 'Collaborator not found')
  await revokeWorkspaceAccessTokensForUser(targetUserId, resourceId)
  return { success: true, removed: rows.length }
}

export async function apiSignUp(_body: Record<string, unknown>) {
  throw new ApiError(
    403,
    'Password signup is permanently disabled. Create or sign in with passwordless email OTP: POST /api/v1/auth/otp/send then /api/v1/auth/otp/verify (or MCP send_email_otp then verify_email_otp). Recovery uses email OTP or owner-approved pairing/OAuth.',
    'email_password_signup_disabled',
  )
}

export async function apiSignIn(body: Record<string, unknown>) {
  if (isAuthPasswordlessModeEnabled() || !isEmailPasswordSigninEnabled()) {
    throw new ApiError(
      403,
      'Email/password sign-in is disabled on this deployment. Use POST /api/v1/auth/otp/send then /auth/otp/verify, Telegram OTP for a connected chat, or owner-approved pairing/OAuth.',
      'email_password_signin_disabled',
    )
  }
  const email = str(body.email, 320).trim().toLowerCase()
  const password = str(body.password, 200)
  if (!email || !password) throw new ApiError(400, 'Email and password are required.')

  const retry = authThrottle(`signin:${email}`, 10, 60_000)
  if (retry > 0) throw new ApiError(429, 'Too many attempts. Wait a minute and try again.')

  let signedIn: Awaited<ReturnType<typeof auth.api.signInEmail>> | null = null
  try {
    signedIn = await auth.api.signInEmail({ body: { email, password } })
  } catch {
    throw new ApiError(401, 'Invalid email or password.')
  }
  const userId = signedIn.user.id
  if (!userId) throw new ApiError(401, 'Invalid email or password.')
  if (await isUserLocked(userId)) {
    throw new ApiError(423, 'This account is locked. Unlock it from the app before signing in.')
  }

  const name = signedIn.user.name || email
  const stored = (
    await db
      .select({ emailVerified: user.emailVerified })
      .from(user)
      .where(eq(user.id, userId))
      .limit(1)
  ).at(0)
  const verified = Boolean(stored?.emailVerified)
  await ensureUsernameSchema()
  const username = verified
    ? await ensureUsernameForUser({ id: userId, email: signedIn.user.email || email, name })
    : null
  const pat = await createTokenForUser(userId, {
    name: 'CLI Session',
    scopes: [...PAT_SCOPES],
    expiresInDays: 0,
  })
  return {
    user: {
      id: userId,
      accountId: userId,
      email: signedIn.user.email || email,
      emailVerified: verified,
      name,
      username,
    },
    accountId: userId,
    emailVerified: verified,
    token: pat.token,
    pat,
    limits: await actorLimitsForUser(userId),
    hint: 'Use Authorization: Bearer <token> for subsequent API/MCP calls.',
  }
}

export async function apiListWorkspaces(userId: string, actor?: BearerAuth | null) {
  const allowed = oauthActorAllowedWorkspaceIds(actor)
  const ids = (await myWorkspaceIds(userId)).filter((id) => !allowed || allowed.has(id))
  if (ids.length === 0) return []
  return db
    .select({
      id: workspaces.id,
      name: workspaces.name,
      description: workspaces.description,
      isAgentic: workspaces.isAgentic,
    })
    .from(workspaces)
    .where(inArray(workspaces.id, ids))
}

export type ListOptions = { workspaceId?: string | null; limit?: number }

function boundedLimit(limit?: number): number {
  if (typeof limit !== 'number' || !Number.isFinite(limit) || limit <= 0) return LIST_LIMIT
  return Math.min(LIST_LIMIT, Math.floor(limit))
}

function assertActorWorkspaceAllowed(
  actor: BearerAuth | null | undefined,
  workspaceId: string | null | undefined,
): void {
  if (oauthActorAllowsWorkspace(actor, workspaceId)) return
  throw new ApiError(
    403,
    'This OAuth client is not allowed to access that workspace',
    'workspace_not_allowed',
  )
}

export function assertActorWorkspaceGrant(
  actor: BearerAuth | null | undefined,
  workspaceId: string | null | undefined,
): void {
  assertActorWorkspaceAllowed(actor, workspaceId)
}

function assertActorPersonalAllowed(
  actor: BearerAuth | null | undefined,
  userId: string,
): void {
  if (oauthActorAllowsWorkspace(actor, userId)) return
  throw new ApiError(
    403,
    'This OAuth client is not allowed to access your personal workspace',
    'workspace_not_allowed',
  )
}

function actorAllowsObjectScope(
  actor: BearerAuth | null | undefined,
  userId: string,
  workspaceId: string | null | undefined,
  personalOwnerId?: string | null,
): boolean {
  if (!oauthActorWorkspaceRestricted(actor)) return true
  return oauthActorAllowsWorkspace(actor, workspaceId ?? personalOwnerId ?? userId)
}

async function assertWorkspaceAccess(
  userId: string,
  workspaceId: string,
  mode: 'read' | 'write' = 'write',
  actor?: BearerAuth | null,
): Promise<void> {
  const allowed =
    mode === 'read'
      ? await canReadWorkspace(userId, workspaceId)
      : await canWriteToWorkspace(userId, workspaceId)
  if (!allowed) {
    throw new ApiError(403, 'You do not have access to that workspace')
  }
  assertActorWorkspaceAllowed(actor, workspaceId)
}

function canSeeEncryptedSharedRow(
  viewerId: string,
  row: { userId: string; isEncrypted?: boolean | null; workspaceId?: string | null },
  keychainIds: ReadonlySet<string>,
  scopeId: string | null | undefined,
  readableWorkspaceIds?: ReadonlySet<string>,
): boolean {
  if (row.workspaceId && readableWorkspaceIds && !readableWorkspaceIds.has(row.workspaceId)) {
    return false
  }
  if (row.userId === viewerId) return true
  if (!row.isEncrypted) return true
  return Boolean(scopeId && keychainIds.has(scopeId))
}

function effectiveRowScopeId(
  row: { userId: string; workspaceId?: string | null },
  personalOwnerIds: ReadonlySet<string>,
): string | null {
  if (row.workspaceId) return row.workspaceId
  return personalOwnerIds.has(row.userId) ? row.userId : null
}

async function ensureTotpWorkspaceAccess(
  userId: string,
  row: { id: string; userId: string; metadata?: string | null },
): Promise<ObjectWorkspaceContextLike> {
  const context = await resolveObjectWorkspaceContext('totp', row)
  if (context.ids.length > 0) {
    const keychainWs = await workspaceKeychainIds(userId)
    if (!context.ids.some((id) => keychainWs.includes(id))) {
      throw new ApiError(404, 'Authenticator not found')
    }
  }
  return context
}

type ObjectWorkspaceContextLike = { ids: string[]; primary: string | null }

async function linkedTotpAccess(
  userId: string,
  row: { id: string; userId: string; metadata?: string | null },
  mode: 'read' | 'write',
  context?: ObjectWorkspaceContextLike,
): Promise<{ allowedWorkspaceId: string | null; linkedMember: boolean }> {
  const workspaceContext = context ?? (await resolveObjectWorkspaceContext('totp', row))
  if (workspaceContext.ids.length === 0) {
    const access = await getWorkspaceAccess(userId, row.userId)
    if (!access) return { allowedWorkspaceId: null, linkedMember: false }
    const allowed =
      access.keychainScope &&
      (mode === 'read' || access.scope === 'write' || access.scope === 'admin')
    return { allowedWorkspaceId: allowed ? row.userId : null, linkedMember: true }
  }
  const capabilities = await getWorkspaceCapabilities(userId)
  const allowed = new Set(mode === 'write' ? capabilities.writeIds : capabilities.readIds)
  const keychainIds = new Set(capabilities.keychainIds)
  let allowedWorkspaceId: string | null = null
  let linkedMember = false
  for (const workspaceId of workspaceContext.ids) {
    if (!allowed.has(workspaceId)) continue
    linkedMember = true
    if (keychainIds.has(workspaceId) && !allowedWorkspaceId) {
      allowedWorkspaceId = workspaceId
    }
  }
  return { allowedWorkspaceId, linkedMember }
}

async function ideaScope(userId: string) {
  const [wsIds, personal] = await Promise.all([
    myWorkspaceIds(userId),
    getPersonalWorkspaceGrants(userId),
  ])
  const personalOwners = personal.readOwnerIds.filter((id) => id !== userId)
  const parts = [eq(ideas.userId, userId), inArray(ideas.workspaceId, wsIds)]
  if (personalOwners.length > 0) {
    parts.push(and(isNull(ideas.workspaceId), inArray(ideas.userId, personalOwners))!)
  }
  return or(...parts)
}

async function goalScope(userId: string) {
  const [wsIds, personal] = await Promise.all([
    myWorkspaceIds(userId),
    getPersonalWorkspaceGrants(userId),
  ])
  const personalOwners = personal.readOwnerIds.filter((id) => id !== userId)
  const parts = [eq(goals.userId, userId), inArray(goals.workspaceId, wsIds)]
  if (personalOwners.length > 0) {
    parts.push(and(isNull(goals.workspaceId), inArray(goals.userId, personalOwners))!)
  }
  return or(...parts)
}

async function eventScope(userId: string) {
  const [wsIds, personal] = await Promise.all([
    myWorkspaceIds(userId),
    getPersonalWorkspaceGrants(userId),
  ])
  const personalOwners = personal.readOwnerIds.filter((id) => id !== userId)
  const parts = [eq(events.creatorId, userId), inArray(events.workspaceId, wsIds)]
  if (personalOwners.length > 0) {
    parts.push(and(isNull(events.workspaceId), inArray(events.creatorId, personalOwners))!)
  }
  return or(...parts)
}

export async function apiListIdeas(
  userId: string,
  opts: ListOptions = {},
  actor?: BearerAuth | null,
) {
  const workspaceId = opts.workspaceId?.trim() || null
  if (workspaceId) await assertWorkspaceAccess(userId, workspaceId, 'read', actor)
  if (!workspaceId && !oauthActorAllowsWorkspace(actor, userId)) return []
  const [capabilities, personal] = await Promise.all([
    getWorkspaceCapabilities(userId),
    getPersonalWorkspaceGrants(userId),
  ])
  const personalOwnerIds = new Set(personal.readOwnerIds)
  const scope = workspaceId
    ? personalOwnerIds.has(workspaceId)
      ? or(
          eq(ideas.workspaceId, workspaceId),
          and(isNull(ideas.workspaceId), eq(ideas.userId, workspaceId)),
        )
      : eq(ideas.workspaceId, workspaceId)
    : and(eq(ideas.userId, userId), isNull(ideas.workspaceId), or(isNull(ideas.isWorkspace), eq(ideas.isWorkspace, false)))
  const keychainIds = new Set(capabilities.keychainIds)
  const readableWorkspaceIds = new Set(capabilities.readIds)
  const rows = (
    await db
      .select()
      .from(ideas)
      .where(and(scope, eq(ideas.isTrashed, false)))
      .orderBy(desc(ideas.isPinned), desc(ideas.updatedAt))
      .limit(boundedLimit(opts.limit))
  ).filter((row) =>
    canSeeEncryptedSharedRow(
      userId,
      row,
      keychainIds,
      effectiveRowScopeId(row, personalOwnerIds),
      readableWorkspaceIds,
    ),
  )
  return rows.map((row) => ({
    id: row.id,
    title: row.title,
    content: row.content,
    summary: row.summary,
    tags: parseTags(row.tags),
    isPinned: Boolean(row.isPinned),
    isLocked: Boolean(row.isLocked),
    isEncrypted: Boolean(row.isEncrypted),
    isPublic: Boolean(row.isPublic),
    isGuest: Boolean(row.isGuest),
    isPublished: Boolean(row.isPublished),
    isArticle: Boolean(row.isArticle),
    workspaceId: row.workspaceId,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }))
}

export async function apiCreateIdea(
  userId: string,
  body: Record<string, unknown>,
  surface: FlowWriteSurface = 'api',
  actor?: BearerAuth | null,
) {
  const title = str(body.title, 206).trim()
  const content = str(body.content)
  if (!title && !content.trim()) throw new ApiError(400, 'Add a title or some content first')
  const workspaceId = optionalStr(body.workspaceId, 120)
  if (workspaceId) {
    if (!(await canWriteToWorkspace(userId, workspaceId))) {
      throw new ApiError(403, 'You do not have access to that workspace')
    }
    assertActorWorkspaceAllowed(actor, workspaceId)
  } else {
    assertActorPersonalAllowed(actor, userId)
  }
  const tags = Array.isArray(body.tags) ? body.tags.filter((t): t is string => typeof t === 'string') : []
  const isPublic =
    body.isPublic !== undefined
      ? bool(body.isPublic)
      : body.isGuest !== undefined
        ? bool(body.isGuest)
        : false
  const isGuest = isPublic
  // Creating an object is never a feed-publication action. Publication is an
  // explicit toggle via publish_to_feed or a later update.
  const isPublished = false
  const isArticle = bool(body.isArticle)

  const now = new Date().toISOString()
  const id = resolveId(body.id)
  const resolvedTitle = title || content.trim().split('\n')[0]
  await db.insert(ideas).values({
    id,
    userId,
    title: resolvedTitle.slice(0, 206),
    content,
    tags: tags.length > 0 ? JSON.stringify(tags) : null,
    isPublished,
    isPublic,
    isGuest,
    isArticle,
    isWorkspace: Boolean(workspaceId),
    workspaceId,
    createdAt: now,
    updatedAt: now,
  })
  if (workspaceId) {
    await db.insert(workspaceObjects).values({
      id: ulid(),
      workspaceId,
      entityKind: 'note',
      entityId: id,
      userId,
      createdAt: now,
    })
  }
  await emitFlowWrite(
    surface,
    userId,
    'note',
    'created',
    id,
    {
      id,
      title: resolvedTitle,
      content,
      tags,
      isPinned: false,
      isLocked: false,
      isEncrypted: false,
      isPublic,
      isGuest,
      isPublished,
      isArticle,
      workspaceId,
      createdAt: now,
      updatedAt: now,
    },
    workspaceId,
  )
  return { id, title: resolvedTitle, content, tags, isPublic, isGuest, isPublished, isArticle, workspaceId, createdAt: now, updatedAt: now }
}

export async function apiGetIdea(userId: string, id: string, actor?: BearerAuth | null) {
  let row: typeof ideas.$inferSelect | undefined
  if (actor) {
    const rows = await db
      .select()
      .from(ideas)
      .where(and(eq(ideas.id, id), eq(ideas.isTrashed, false)))
      .limit(1)
    row = rows.at(0)
    if (!row) throw new ApiError(404, 'Idea not found')
    const decision = await ensureObjectRead(
      actor,
      'note',
      row.id,
      { type: 'note', ownerId: row.userId, title: row.title },
      'Idea not found',
    )
    if (row.userId !== userId && !decision.bound) {
      const [capabilities, personal] = await Promise.all([
        getWorkspaceCapabilities(userId),
        getPersonalWorkspaceGrants(userId),
      ])
      const keychainIds = new Set(capabilities.keychainIds)
      const scopeId = effectiveRowScopeId(row, new Set(personal.readOwnerIds))
      if (!canSeeEncryptedSharedRow(userId, row, keychainIds, scopeId, new Set(capabilities.readIds))) {
        throw new ApiError(404, 'Idea not found')
      }
    }
  } else {
    const scope = await ideaScope(userId)
    const rows = await db
      .select()
      .from(ideas)
      .where(and(eq(ideas.id, id), scope, eq(ideas.isTrashed, false)))
      .limit(1)
    row = rows.at(0)
    if (!row) throw new ApiError(404, 'Idea not found')
    const [capabilities, personal] = await Promise.all([
      getWorkspaceCapabilities(userId),
      getPersonalWorkspaceGrants(userId),
    ])
    const keychainIds = new Set(capabilities.keychainIds)
    const scopeId = effectiveRowScopeId(row, new Set(personal.readOwnerIds))
    if (!canSeeEncryptedSharedRow(userId, row, keychainIds, scopeId, new Set(capabilities.readIds))) {
      throw new ApiError(404, 'Idea not found')
    }
  }
  return {
    id: row.id,
    title: row.title,
    content: row.content,
    summary: row.summary,
    tags: parseTags(row.tags),
    isPinned: Boolean(row.isPinned),
    isLocked: Boolean(row.isLocked),
    isEncrypted: Boolean(row.isEncrypted),
    isPublic: Boolean(row.isPublic),
    isGuest: Boolean(row.isGuest),
    isPublished: Boolean(row.isPublished),
    isArticle: Boolean(row.isArticle),
    workspaceId: row.workspaceId,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }
}

async function loadWritableIdea(userId: string, id: string, actor?: BearerAuth | null) {
  const rows = await db.select().from(ideas).where(eq(ideas.id, id)).limit(1)
  const row = rows.at(0)
  if (!row) throw new ApiError(404, 'Idea not found')
  if (row.workspaceId && !(await canWriteToWorkspace(userId, row.workspaceId))) {
    throw new ApiError(403, 'You do not have access to that idea')
  }
  if (actor) {
    const decision = await ensureObjectWrite(
      actor,
      'note',
      row.id,
      { type: 'note', ownerId: row.userId, title: row.title },
      'You do not have access to that idea',
    )
    if (row.userId !== userId && !decision.bound && row.isEncrypted) {
      if (row.workspaceId) {
        if (!(await canUseWorkspaceKeychain(userId, row.workspaceId))) {
          throw new ApiError(403, 'This workspace does not grant access to encrypted items')
        }
      } else {
        const workspaceAccess = await getWorkspaceAccess(userId, row.userId)
        if (workspaceAccess && !workspaceAccess.keychainScope) {
          throw new ApiError(403, 'This workspace does not grant access to encrypted items')
        }
      }
    }
    return row
  }
  if (row.workspaceId) {
    if (row.isEncrypted && !(await canUseWorkspaceKeychain(userId, row.workspaceId))) {
      throw new ApiError(403, 'This workspace does not grant access to encrypted items')
    }
  } else if (row.userId !== userId) {
    throw new ApiError(403, 'You do not have access to that idea')
  }
  return row
}

export async function apiUpdateIdea(
  userId: string,
  id: string,
  body: Record<string, unknown>,
  surface: FlowWriteSurface = 'api',
  actor?: BearerAuth | null,
) {
  const row = await loadWritableIdea(userId, id, actor)
  const patch: Record<string, unknown> = { updatedAt: new Date().toISOString() }
  if (body.title !== undefined) patch.title = str(body.title, 206).trim() || row.title
  if (body.content !== undefined) patch.content = str(body.content)
  if (body.isPinned !== undefined) patch.isPinned = bool(body.isPinned)
  if (body.isArticle !== undefined) patch.isArticle = bool(body.isArticle)
  if (body.isPublic !== undefined || body.isGuest !== undefined) {
    const shared = body.isPublic !== undefined ? bool(body.isPublic) : bool(body.isGuest)
    patch.isPublic = shared
    patch.isGuest = shared
  }
  if (body.isPublished !== undefined) patch.isPublished = bool(body.isPublished)
  if (body.tags !== undefined) {
    const tags = Array.isArray(body.tags)
      ? body.tags.filter((t): t is string => typeof t === 'string')
      : []
    patch.tags = JSON.stringify(tags)
  }
  await db.update(ideas).set(patch).where(eq(ideas.id, id))
  await emitFlowWrite(surface, row.userId, 'note', 'updated', id, { ...row, ...patch }, row.workspaceId)
  const publishedNow =
    patch.isPublished !== undefined ? Boolean(patch.isPublished) : Boolean(row.isPublished)
  const isPublicNow =
    patch.isPublic !== undefined ? Boolean(patch.isPublic) : Boolean(row.isPublic)
  const isGuestNow =
    patch.isGuest !== undefined ? Boolean(patch.isGuest) : Boolean(row.isGuest)
  if (
    patch.isPublished !== undefined ||
    (Boolean(row.isPublished) &&
      (body.title !== undefined || body.content !== undefined))
  ) {
    await syncPublishedObjectToFeed({
      ownerId: row.userId,
      sourceKind: 'idea',
      sourceId: id,
      published: publishedNow,
    })
  }
  return {
    id,
    updatedAt: patch.updatedAt,
    isPublic: isPublicNow,
    isGuest: isGuestNow,
    isPublished: publishedNow,
    isArticle: patch.isArticle ?? row.isArticle,
  }
}

export async function apiDeleteIdea(
  userId: string,
  id: string,
  surface: FlowWriteSurface = 'api',
  actor?: BearerAuth | null,
) {
  const row = await loadWritableIdea(userId, id, actor)
  const now = new Date().toISOString()
  await db.update(ideas).set({ isTrashed: true, deletedAt: now, updatedAt: now }).where(eq(ideas.id, id))
  await emitFlowWrite(
    surface,
    row.userId,
    'note',
    'deleted',
    id,
    { ...row, isTrashed: true, deletedAt: now, updatedAt: now },
    row.workspaceId,
  )
  return { id, trashed: true, success: true }
}

export async function apiListGoals(
  userId: string,
  opts: ListOptions & { status?: string } = {},
  actor?: BearerAuth | null,
) {
  await ensureGoalEncryptionSchema()
  const workspaceId = opts.workspaceId?.trim() || null
  if (workspaceId) await assertWorkspaceAccess(userId, workspaceId, 'read', actor)
  if (!workspaceId && !oauthActorAllowsWorkspace(actor, userId)) return []
  const status = ['todo', 'in_progress', 'done', 'blocked'].includes(opts.status ?? '')
    ? opts.status
    : null
  const [capabilities, personal] = await Promise.all([
    getWorkspaceCapabilities(userId),
    getPersonalWorkspaceGrants(userId),
  ])
  const personalOwnerIds = new Set(personal.readOwnerIds)
  const scope = workspaceId
    ? personalOwnerIds.has(workspaceId)
      ? or(
          eq(goals.workspaceId, workspaceId),
          and(isNull(goals.workspaceId), eq(goals.userId, workspaceId)),
        )
      : eq(goals.workspaceId, workspaceId)
    : and(eq(goals.userId, userId), isNull(goals.workspaceId), or(isNull(goals.isWorkspace), eq(goals.isWorkspace, false)))
  const keychainIds = new Set(capabilities.keychainIds)
  const readableWorkspaceIds = new Set(capabilities.readIds)
  const rows = (
    await db
      .select()
      .from(goals)
      .where(and(scope, eq(goals.isTrashed, false), status ? eq(goals.status, status) : undefined))
      .orderBy(desc(goals.updatedAt))
      .limit(boundedLimit(opts.limit))
  ).filter((row) =>
    canSeeEncryptedSharedRow(
      userId,
      row,
      keychainIds,
      effectiveRowScopeId(row, personalOwnerIds),
      readableWorkspaceIds,
    ),
  )
  return rows.map((row) => ({
    id: row.id,
    title: row.title,
    description: row.description ?? '',
    status: row.status,
    priority: row.priority ?? 'medium',
    dueDate: row.dueDate,
    completedAt: row.completedAt,
    tags: parseTags(row.tags),
    isEncrypted: Boolean(row.isEncrypted),
    isPublic: parseJsonMeta(row.metadata).isPublic === true,
    isGuest: Boolean(row.isGuest),
    workspaceId: row.workspaceId,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }))
}

export async function apiCreateGoal(
  userId: string,
  body: Record<string, unknown>,
  surface: FlowWriteSurface = 'api',
  actor?: BearerAuth | null,
) {
  const title = str(body.title, 206).trim()
  if (!title) throw new ApiError(400, 'Give the goal a title')
  const workspaceId = optionalStr(body.workspaceId, 120)
  if (workspaceId) {
    if (!(await canWriteToWorkspace(userId, workspaceId))) {
      throw new ApiError(403, 'You do not have access to that workspace')
    }
    assertActorWorkspaceAllowed(actor, workspaceId)
  } else {
    assertActorPersonalAllowed(actor, userId)
  }
  const status = ['todo', 'in_progress', 'done', 'blocked'].includes(str(body.status))
    ? str(body.status)
    : 'todo'
  const priority = ['low', 'medium', 'high'].includes(str(body.priority))
    ? str(body.priority)
    : 'medium'
  const tags = Array.isArray(body.tags) ? body.tags.filter((t): t is string => typeof t === 'string') : []

  const now = new Date().toISOString()
  const id = resolveId(body.id)
  const description = str(body.description, 20_000)
  const dueDate = optionalStr(body.dueDate, 60)
  await db.insert(goals).values({
    id,
    userId,
    title,
    description,
    status,
    priority,
    dueDate,
    isWorkspace: Boolean(workspaceId),
    workspaceId,
    isGuest: false,
    tags: tags.length > 0 ? JSON.stringify(tags) : null,
    createdAt: now,
    updatedAt: now,
  })
  if (workspaceId) {
    await db.insert(workspaceObjects).values({
      id: ulid(),
      workspaceId,
      entityKind: 'goal',
      entityId: id,
      userId,
      createdAt: now,
    })
  }
  await syncGoalReminder(userId, id)
  await emitFlowWrite(
    surface,
    userId,
    'goal',
    'created',
    id,
    {
      id,
      title,
      description,
      status,
      priority,
      dueDate,
      completedAt: null,
      tags,
      isEncrypted: false,
      isPublic: false,
      isGuest: false,
      reminderEnabled: true,
      workspaceId,
      createdAt: now,
      updatedAt: now,
    },
    workspaceId,
  )
  return { id, title, status, priority, workspaceId, createdAt: now, updatedAt: now }
}

export async function apiGetGoal(userId: string, id: string, actor?: BearerAuth | null) {
  await ensureGoalEncryptionSchema()
  let row: typeof goals.$inferSelect | undefined
  if (actor) {
    const rows = await db
      .select()
      .from(goals)
      .where(and(eq(goals.id, id), eq(goals.isTrashed, false)))
      .limit(1)
    row = rows.at(0)
    if (!row) throw new ApiError(404, 'Goal not found')
    const decision = await ensureObjectRead(
      actor,
      'goal',
      row.id,
      { type: 'goal', ownerId: row.userId, title: row.title },
      'Goal not found',
    )
    if (row.userId !== userId && !decision.bound) {
      const [capabilities, personal] = await Promise.all([
        getWorkspaceCapabilities(userId),
        getPersonalWorkspaceGrants(userId),
      ])
      const keychainIds = new Set(capabilities.keychainIds)
      const scopeId = effectiveRowScopeId(row, new Set(personal.readOwnerIds))
      if (!canSeeEncryptedSharedRow(userId, row, keychainIds, scopeId, new Set(capabilities.readIds))) {
        throw new ApiError(404, 'Goal not found')
      }
    }
  } else {
    const scope = await goalScope(userId)
    const rows = await db
      .select()
      .from(goals)
      .where(and(eq(goals.id, id), scope, eq(goals.isTrashed, false)))
      .limit(1)
    row = rows.at(0)
    if (!row) throw new ApiError(404, 'Goal not found')
    const [capabilities, personal] = await Promise.all([
      getWorkspaceCapabilities(userId),
      getPersonalWorkspaceGrants(userId),
    ])
    const keychainIds = new Set(capabilities.keychainIds)
    const scopeId = effectiveRowScopeId(row, new Set(personal.readOwnerIds))
    if (!canSeeEncryptedSharedRow(userId, row, keychainIds, scopeId, new Set(capabilities.readIds))) {
      throw new ApiError(404, 'Goal not found')
    }
  }
  return {
    id: row.id,
    title: row.title,
    description: row.description ?? '',
    status: row.status,
    priority: row.priority ?? 'medium',
    dueDate: row.dueDate,
    completedAt: row.completedAt,
    tags: parseTags(row.tags),
    isEncrypted: Boolean(row.isEncrypted),
    isPublic: parseJsonMeta(row.metadata).isPublic === true,
    isGuest: Boolean(row.isGuest),
    workspaceId: row.workspaceId,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }
}

async function loadWritableGoal(userId: string, id: string, actor?: BearerAuth | null) {
  await ensureGoalEncryptionSchema()
  const rows = await db.select().from(goals).where(eq(goals.id, id)).limit(1)
  const row = rows.at(0)
  if (!row) throw new ApiError(404, 'Goal not found')
  if (row.workspaceId && !(await canWriteToWorkspace(userId, row.workspaceId))) {
    throw new ApiError(403, 'You do not have access to that goal')
  }
  if (actor) {
    const decision = await ensureObjectWrite(
      actor,
      'goal',
      row.id,
      { type: 'goal', ownerId: row.userId, title: row.title },
      'You do not have access to that goal',
    )
    if (row.userId !== userId && !decision.bound && row.isEncrypted) {
      if (row.workspaceId) {
        if (!(await canUseWorkspaceKeychain(userId, row.workspaceId))) {
          throw new ApiError(403, 'This workspace does not grant access to encrypted items')
        }
      } else {
        const workspaceAccess = await getWorkspaceAccess(userId, row.userId)
        if (workspaceAccess && !workspaceAccess.keychainScope) {
          throw new ApiError(403, 'This workspace does not grant access to encrypted items')
        }
      }
    }
    return row
  }
  if (row.workspaceId) {
    if (row.isEncrypted && !(await canUseWorkspaceKeychain(userId, row.workspaceId))) {
      throw new ApiError(403, 'This workspace does not grant access to encrypted items')
    }
  } else if (row.userId !== userId) {
    throw new ApiError(403, 'You do not have access to that goal')
  }
  return row
}

export async function apiUpdateGoal(
  userId: string,
  id: string,
  body: Record<string, unknown>,
  surface: FlowWriteSurface = 'api',
  actor?: BearerAuth | null,
) {
  const row = await loadWritableGoal(userId, id, actor)
  const now = new Date().toISOString()
  const patch: Record<string, unknown> = { updatedAt: now }
  if (body.title !== undefined) patch.title = str(body.title, 206).trim() || row.title
  if (body.description !== undefined) patch.description = str(body.description, 20_000)
  if (body.status !== undefined && ['todo', 'in_progress', 'done', 'blocked'].includes(str(body.status))) {
    patch.status = str(body.status)
    patch.completedAt = str(body.status) === 'done' ? now : null
  }
  if (body.priority !== undefined && ['low', 'medium', 'high'].includes(str(body.priority))) {
    patch.priority = str(body.priority)
  }
  if (body.dueDate !== undefined) patch.dueDate = optionalStr(body.dueDate, 60)
  if (body.tags !== undefined) {
    const tags = Array.isArray(body.tags)
      ? body.tags.filter((t): t is string => typeof t === 'string')
      : []
    patch.tags = JSON.stringify(tags)
  }
  if (body.isPublic !== undefined || body.isGuest !== undefined) {
    const shared = body.isPublic !== undefined ? bool(body.isPublic) : bool(body.isGuest)
    const metadata = parseJsonMeta(row.metadata)
    metadata.isPublic = shared
    patch.metadata = JSON.stringify(metadata)
    patch.isGuest = shared
  }
  await db.update(goals).set(patch).where(eq(goals.id, id))
  await syncGoalReminder(row.userId, id)
  if (body.isPublished !== undefined) {
    if (bool(body.isPublished)) await publishObjectForUser(row.userId, { sourceKind: 'goal', sourceId: id })
    else await unpublishObjectForUser(row.userId, 'goal', id)
  }
  await emitFlowWrite(surface, row.userId, 'goal', 'updated', id, { ...row, ...patch }, row.workspaceId)
  const sharedNow = patch.isGuest !== undefined ? Boolean(patch.isGuest) : Boolean(row.isGuest)
  return { id, title: row.title, isPublic: sharedNow, isGuest: sharedNow, updatedAt: now }
}

export async function apiDeleteGoal(
  userId: string,
  id: string,
  surface: FlowWriteSurface = 'api',
  actor?: BearerAuth | null,
) {
  const row = await loadWritableGoal(userId, id, actor)
  const now = new Date().toISOString()
  await db.update(goals).set({ isTrashed: true, deletedAt: now, updatedAt: now }).where(eq(goals.id, id))
  await syncGoalReminder(row.userId, id)
  await emitFlowWrite(
    surface,
    row.userId,
    'goal',
    'deleted',
    id,
    { ...row, isTrashed: true, deletedAt: now, updatedAt: now },
    row.workspaceId,
  )
  return { id, trashed: true, success: true }
}

export async function apiListEvents(
  userId: string,
  opts: ListOptions = {},
  actor?: BearerAuth | null,
) {
  const workspaceId = opts.workspaceId?.trim() || null
  if (workspaceId) await assertWorkspaceAccess(userId, workspaceId, 'read', actor)
  if (!workspaceId && !oauthActorAllowsWorkspace(actor, userId)) return []
  const personalWorkspace = workspaceId
    ? (await getPersonalWorkspaceGrants(userId)).readOwnerIds.includes(workspaceId)
    : false
  const scope = workspaceId
    ? personalWorkspace
      ? or(
          eq(events.workspaceId, workspaceId),
          and(isNull(events.workspaceId), eq(events.creatorId, workspaceId)),
        )
      : eq(events.workspaceId, workspaceId)
    : and(
        eq(events.creatorId, userId),
        isNull(events.workspaceId),
        or(isNull(events.isWorkspace), eq(events.isWorkspace, false)),
      )
  const rows = await db
    .select()
    .from(events)
    .where(and(scope, eq(events.isTrash, false), eq(events.isDeleted, false)))
    .orderBy(desc(events.startTime))
    .limit(boundedLimit(opts.limit))
  return rows.map((row) => ({
    id: row.id,
    title: row.title,
    description: row.description ?? '',
    startTime: row.startTime,
    endTime: row.endTime,
    location: row.location,
    meetingUrl: row.meetingUrl,
    isAllDay: Boolean(row.isAllDay),
    isPublic: Boolean(row.isPublic),
    isGuest: Boolean(row.isGuest),
    workspaceId: row.workspaceId,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }))
}

export async function apiCreateEvent(
  userId: string,
  body: Record<string, unknown>,
  surface: FlowWriteSurface = 'api',
  actor?: BearerAuth | null,
) {
  const title = str(body.title, 206).trim()
  if (!title) throw new ApiError(400, 'Give the event a title')
  const startTime = optionalStr(body.startTime, 60)
  if (!startTime) throw new ApiError(400, 'An event needs a start time')
  const workspaceId = optionalStr(body.workspaceId, 120)
  if (workspaceId) {
    if (!(await canWriteToWorkspace(userId, workspaceId))) {
      throw new ApiError(403, 'You do not have access to that workspace')
    }
    assertActorWorkspaceAllowed(actor, workspaceId)
  } else {
    assertActorPersonalAllowed(actor, userId)
  }
  const now = new Date().toISOString()
  const id = resolveId(body.id)
  const description = str(body.description, 20_000)
  const endTime = optionalStr(body.endTime, 60) ?? startTime
  const location = optionalStr(body.location, 300)
  const meetingUrl = optionalExternalUrl(body.meetingUrl, 500)
  const isAllDay = bool(body.isAllDay)
  await db.insert(events).values({
    id,
    creatorId: userId,
    title,
    description,
    startTime,
    endTime,
    location,
    meetingUrl,
    isAllDay,
    isPublic: false,
    isGuest: false,
    isWorkspace: Boolean(workspaceId),
    workspaceId,
    isDeleted: false,
    isTrash: false,
    createdAt: now,
    updatedAt: now,
  })
  if (workspaceId) {
    await db.insert(workspaceObjects).values({
      id: ulid(),
      workspaceId,
      entityKind: 'event',
      entityId: id,
      userId,
      createdAt: now,
    })
  }
  await syncEventReminder(userId, id)
  await emitFlowWrite(
    surface,
    userId,
    'event',
    'created',
    id,
    {
      id,
      title,
      description,
      startTime,
      endTime,
      location,
      meetingUrl,
      isAllDay,
      isPublic: false,
      isGuest: false,
      reminderEnabled: true,
      workspaceId,
      createdAt: now,
      updatedAt: now,
    },
    workspaceId,
  )
  return { id, title, startTime, workspaceId, createdAt: now, updatedAt: now }
}

async function loadEventForWrite(userId: string, id: string, actor?: BearerAuth | null) {
  const rows = await db.select().from(events).where(eq(events.id, id)).limit(1)
  const row = rows.at(0)
  if (!row) throw new ApiError(404, 'Event not found')
  if (row.workspaceId && !(await canWriteToWorkspace(userId, row.workspaceId))) {
    throw new ApiError(403, 'You do not have access to this event')
  }
  if (actor) {
    await ensureObjectWrite(
      actor,
      'event',
      row.id,
      { type: 'event', ownerId: row.creatorId, title: row.title },
      'You do not have access to this event',
    )
    return row
  }
  if (row.workspaceId) return row
  if (row.creatorId === userId) return row
  throw new ApiError(403, 'You do not have access to this event')
}

export async function apiGetEvent(userId: string, id: string, actor?: BearerAuth | null) {
  let row: typeof events.$inferSelect | undefined
  if (actor) {
    const rows = await db
      .select()
      .from(events)
      .where(and(eq(events.id, id), eq(events.isTrash, false), eq(events.isDeleted, false)))
      .limit(1)
    row = rows.at(0)
    if (!row) throw new ApiError(404, 'Event not found')
    if (row.workspaceId && !(await canReadWorkspace(userId, row.workspaceId))) {
      throw new ApiError(404, 'Event not found')
    }
    await ensureObjectRead(
      actor,
      'event',
      row.id,
      { type: 'event', ownerId: row.creatorId, title: row.title },
      'Event not found',
    )
  } else {
    const scope = await eventScope(userId)
    const rows = await db
      .select()
      .from(events)
      .where(and(eq(events.id, id), scope, eq(events.isTrash, false), eq(events.isDeleted, false)))
      .limit(1)
    row = rows.at(0)
    if (!row) throw new ApiError(404, 'Event not found')
    if (row.workspaceId && !(await canReadWorkspace(userId, row.workspaceId))) {
      throw new ApiError(404, 'Event not found')
    }
  }
  return {
    id: row.id,
    title: row.title,
    description: row.description ?? '',
    startTime: row.startTime,
    endTime: row.endTime,
    location: row.location,
    meetingUrl: row.meetingUrl,
    isAllDay: Boolean(row.isAllDay),
    isPublic: Boolean(row.isPublic),
    isGuest: Boolean(row.isGuest),
    workspaceId: row.workspaceId,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }
}

export async function apiUpdateEvent(
  userId: string,
  id: string,
  body: Record<string, unknown>,
  surface: FlowWriteSurface = 'api',
  actor?: BearerAuth | null,
) {
  const existing = await loadEventForWrite(userId, id, actor)
  const patch: Partial<typeof events.$inferInsert> = { updatedAt: new Date().toISOString() }

  if (body.title !== undefined) {
    const title = str(body.title, 206).trim()
    if (!title) throw new ApiError(400, 'Give the event a title')
    patch.title = title
  }
  if (body.description !== undefined) patch.description = str(body.description, 20_000)
  if (body.startTime !== undefined) {
    const startTime = optionalStr(body.startTime, 60)
    if (!startTime) throw new ApiError(400, 'An event needs a start time')
    patch.startTime = startTime
  }
  if (body.endTime !== undefined) {
    const endTime = optionalStr(body.endTime, 60)
    if (endTime) patch.endTime = endTime
  }
  if (body.location !== undefined) {
    const location = optionalStr(body.location, 300)
    if (location) patch.location = location
  }
  if (body.meetingUrl !== undefined) {
    const meetingUrl = optionalExternalUrl(body.meetingUrl, 500)
    if (meetingUrl) patch.meetingUrl = meetingUrl
  }
  if (body.isAllDay !== undefined) patch.isAllDay = bool(body.isAllDay)
  if (body.isPublic !== undefined || body.isGuest !== undefined) {
    const shared = body.isPublic !== undefined ? bool(body.isPublic) : bool(body.isGuest)
    patch.isPublic = shared
    patch.isGuest = shared
  }

  await db.update(events).set(patch).where(eq(events.id, existing.id))
  await syncEventReminder(existing.creatorId, existing.id)
  if (body.isPublished !== undefined) {
    if (bool(body.isPublished)) {
      await publishObjectForUser(existing.creatorId, { sourceKind: 'event', sourceId: existing.id })
    } else {
      await unpublishObjectForUser(existing.creatorId, 'event', existing.id)
    }
  }
  const updated = await apiGetEvent(userId, existing.id, actor)
  await emitFlowWrite(surface, existing.creatorId, 'event', 'updated', existing.id, updated, existing.workspaceId)
  return updated
}

export async function apiDeleteEvent(
  userId: string,
  id: string,
  surface: FlowWriteSurface = 'api',
  actor?: BearerAuth | null,
) {
  const existing = await loadEventForWrite(userId, id, actor)
  const now = new Date().toISOString()
  await db
    .update(events)
    .set({ isTrash: true, isDeleted: true, deletedAt: now, updatedAt: now })
    .where(eq(events.id, existing.id))
  await syncEventReminder(existing.creatorId, existing.id)
  await emitFlowWrite(
    surface,
    existing.creatorId,
    'event',
    'deleted',
    existing.id,
    { ...existing, isTrash: true, isDeleted: true, deletedAt: now, updatedAt: now },
    existing.workspaceId,
  )
  return { id: existing.id, trashed: true, success: true }
}

function tagView(row: typeof tagsTable.$inferSelect) {
  const meta = parseJsonMeta(row.metadata)
  return {
    id: row.id,
    name: row.name || row.tag || row.id,
    color: row.color || metaString(meta, 'color'),
    description: metaString(meta, 'description') ?? '',
    usageCount: Number(row.usageCount) || 0,
    isPublic: Boolean(row.isPublic),
    isGuest: Boolean(row.isGuest),
    createdAt: row.createdAt,
  }
}

async function derivedTagSummaries(userId: string, actor?: BearerAuth | null) {
  const [ideaRows, goalRows] = await Promise.all([
    db
      .select({ tags: ideas.tags, workspaceId: ideas.workspaceId, userId: ideas.userId })
      .from(ideas)
      .where(and(eq(ideas.userId, userId), eq(ideas.isTrashed, false)))
      .limit(2000),
    db
      .select({ tags: goals.tags, workspaceId: goals.workspaceId, userId: goals.userId })
      .from(goals)
      .where(and(eq(goals.userId, userId), eq(goals.isTrashed, false)))
      .limit(2000),
  ])
  const counts = new Map<string, { tag: string; ideas: number; goals: number; total: number }>()
  const bump = (tag: string, kind: 'ideas' | 'goals') => {
    const key = tag.toLowerCase()
    const existing = counts.get(key) ?? { tag, ideas: 0, goals: 0, total: 0 }
    existing[kind] += 1
    existing.total += 1
    counts.set(key, existing)
  }
  for (const row of ideaRows) {
    if (!actorAllowsObjectScope(actor, userId, row.workspaceId, row.userId)) continue
    for (const tag of parseTags(row.tags)) bump(tag, 'ideas')
  }
  for (const row of goalRows) {
    if (!actorAllowsObjectScope(actor, userId, row.workspaceId, row.userId)) continue
    for (const tag of parseTags(row.tags)) bump(tag, 'goals')
  }
  return [...counts.values()].sort((a, b) => b.total - a.total || a.tag.localeCompare(b.tag))
}

export async function apiListTags(userId: string, actor?: BearerAuth | null) {
  const rows = await db
    .select()
    .from(tagsTable)
    .where(eq(tagsTable.userId, userId))
    .orderBy(desc(tagsTable.createdAt))
    .limit(200)
  if (rows.length > 0) return rows.map((row) => tagView(row))
  return (await derivedTagSummaries(userId, actor)).map((summary) => ({
    id: summary.tag.toLowerCase(),
    name: summary.tag,
    color: null,
    description: '',
    usageCount: summary.total,
    isPublic: false,
    isGuest: false,
    createdAt: null,
  }))
}

export async function apiCreateTag(userId: string, body: Record<string, unknown>) {
  const name = str(body.name, 100).trim()
  if (!name) throw new ApiError(400, 'Tag name is required')
  const nameLower = name.toLowerCase()
  const existing = await db
    .select()
    .from(tagsTable)
    .where(and(eq(tagsTable.userId, userId), eq(tagsTable.nameLower, nameLower)))
    .limit(1)
  const found = existing.at(0)
  if (found) return tagView(found)

  const color = optionalStr(body.color, 32) ?? '#A855F7'
  const description = optionalStr(body.description, 500) ?? ''
  const now = new Date().toISOString()
  const id = resolveId(body.id)
  await db.insert(tagsTable).values({
    id,
    name,
    nameLower,
    userId,
    metadata: JSON.stringify({ color, description }),
    isPublic: bool(body.isPublic),
    isGuest: bool(body.isGuest),
    usageCount: 0,
    isTrash: false,
    createdAt: now,
    tag: name,
    color,
  })
  const rows = await db.select().from(tagsTable).where(eq(tagsTable.id, id)).limit(1)
  return tagView(rows[0])
}

export async function apiDeleteTag(userId: string, id: string) {
  const rows = await db
    .select({ id: tagsTable.id })
    .from(tagsTable)
    .where(and(eq(tagsTable.id, id), eq(tagsTable.userId, userId)))
    .limit(1)
  if (rows.length === 0) throw new ApiError(404, 'Tag not found')
  await db.delete(tagsTable).where(and(eq(tagsTable.id, id), eq(tagsTable.userId, userId)))
  return { id, deleted: true, success: true }
}

function threadView(row: typeof threadsTable.$inferSelect) {
  return {
    id: row.id,
    title: row.title || 'Thread',
    creatorId: row.creatorId,
    ownerId: row.creatorId,
    targetKind: row.targetKind,
    targetId: row.targetId,
    isLocked: Boolean(row.isLocked),
    isPublic: true,
    legacyNoteId: null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }
}

function threadMessageView(row: typeof threadMessages.$inferSelect) {
  return {
    id: row.id,
    threadId: row.threadId,
    senderId: row.senderId,
    content: row.content,
    metadata: row.metadata,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }
}

function parseThreadParent(row: typeof threadsTable.$inferSelect): { kind: string; parentId: string } {
  const kind = String(row.targetKind || '').trim().toLowerCase()
  const target = String(row.targetId || '')
  const prefix = `${row.targetKind}:`
  const rest = target.startsWith(prefix) ? target.slice(prefix.length) : target
  const separator = rest.lastIndexOf(':')
  return { kind, parentId: separator > 0 ? rest.slice(0, separator) : rest }
}

async function canAccessThreadParent(
  userId: string,
  rawKind: string,
  rawParentId: string,
  actor?: BearerAuth | null,
): Promise<boolean> {
  const kind = rawKind.trim().toLowerCase()
  const parentId = rawParentId.trim()
  if (!kind || !parentId) return false
  const restricted = oauthActorWorkspaceRestricted(actor)
  const allowsResource = async (type: string): Promise<boolean> => {
    if (!restricted) return true
    const resource = await loadCollabResource(type, parentId)
    return Boolean(
      resource && oauthGrantAllowsResource(actor?.workspaceGrant, resource, parentId),
    )
  }
  if (kind === 'user') {
    return parentId === userId && (!restricted || oauthActorAllowsWorkspace(actor, userId))
  }
  if (kind === 'dm' || kind === 'chat') {
    if (!(await conversationAccess(userId, parentId))) return false
    if (!restricted) return true
    const row = (
      await db
        .select({ workspaceId: conversations.workspaceId })
        .from(conversations)
        .where(eq(conversations.id, parentId))
        .limit(1)
    ).at(0)
    return oauthActorAllowsWorkspace(actor, row?.workspaceId ?? userId)
  }

  const wsIds = await myWorkspaceIds(userId)
  const hasWorkspace = (workspaceId: string | null) => Boolean(workspaceId && wsIds.includes(workspaceId))
  const workspaceAllowed = (workspaceId: string | null) =>
    !restricted || oauthActorAllowsWorkspace(actor, workspaceId ?? userId)

  if (kind === 'workspace' || kind === 'workspaces') {
    if (restricted && !oauthActorAllowsWorkspace(actor, parentId)) return false
    if (wsIds.includes(parentId)) return true
    const rows = await db
      .select({ creatorId: workspaces.creatorId, ownerId: workspaces.ownerId })
      .from(workspaces)
      .where(eq(workspaces.id, parentId))
      .limit(1)
    const row = rows.at(0)
    return Boolean(row && (row.creatorId === userId || row.ownerId === userId))
  }

  if (kind === 'agent' || kind === 'agents') {
    const rows = await db
      .select({ ownerId: agents.ownerId })
      .from(agents)
      .where(eq(agents.id, parentId))
      .limit(1)
    return Boolean(rows.at(0)?.ownerId === userId) && workspaceAllowed(null)
  }

  if (kind === 'note' || kind === 'notes' || kind === 'idea' || kind === 'ideas') {
    const rows = await db
      .select({ ownerId: ideas.userId, workspaceId: ideas.workspaceId })
      .from(ideas)
      .where(eq(ideas.id, parentId))
      .limit(1)
    const row = rows.at(0)
    return Boolean(
      row &&
        (row.workspaceId ? hasWorkspace(row.workspaceId) : row.ownerId === userId) &&
        workspaceAllowed(row.workspaceId) &&
        (await allowsResource('note')),
    )
  }
  if (kind === 'goal' || kind === 'goals') {
    const rows = await db
      .select({ ownerId: goals.userId, workspaceId: goals.workspaceId })
      .from(goals)
      .where(eq(goals.id, parentId))
      .limit(1)
    const row = rows.at(0)
    return Boolean(
      row &&
        (row.workspaceId ? hasWorkspace(row.workspaceId) : row.ownerId === userId) &&
        workspaceAllowed(row.workspaceId) &&
        (await allowsResource('goal')),
    )
  }
  if (kind === 'event' || kind === 'events') {
    const rows = await db
      .select({ ownerId: events.creatorId, workspaceId: events.workspaceId })
      .from(events)
      .where(eq(events.id, parentId))
      .limit(1)
    const row = rows.at(0)
    return Boolean(
      row &&
        (row.workspaceId ? hasWorkspace(row.workspaceId) : row.ownerId === userId) &&
        workspaceAllowed(row.workspaceId) &&
        (await allowsResource('event')),
    )
  }
  if (kind === 'form' || kind === 'forms') {
    const rows = await db
      .select({ ownerId: forms.userId, workspaceId: forms.workspaceId })
      .from(forms)
      .where(eq(forms.id, parentId))
      .limit(1)
    const row = rows.at(0)
    return Boolean(
      row &&
        (row.workspaceId ? hasWorkspace(row.workspaceId) : row.ownerId === userId) &&
        workspaceAllowed(row.workspaceId) &&
        (await allowsResource('form')),
    )
  }
  if (
    kind === 'vault' ||
    kind === 'credential' ||
    kind === 'secret' ||
    kind === 'vault_item' ||
    kind === 'vault-item'
  ) {
    const rows = await db
      .select({ ownerId: vaultItems.userId, workspaceId: vaultItems.workspaceId })
      .from(vaultItems)
      .where(eq(vaultItems.id, parentId))
      .limit(1)
    const row = rows.at(0)
    return Boolean(
      row &&
        (row.workspaceId ? hasWorkspace(row.workspaceId) : row.ownerId === userId) &&
        workspaceAllowed(row.workspaceId) &&
        (await allowsResource('vault')),
    )
  }

  if (kind === 'object' || kind === 'objects') {
    const rows = await db
      .select({ userId: workspaceObjects.userId, workspaceId: workspaceObjects.workspaceId })
      .from(workspaceObjects)
      .where(or(eq(workspaceObjects.id, parentId), eq(workspaceObjects.entityId, parentId)))
      .limit(1)
    const row = rows.at(0)
    if (!row) return false
    return hasWorkspace(row.workspaceId) && workspaceAllowed(row.workspaceId)
  }

  return false
}

async function canAccessThread(
  userId: string,
  row: typeof threadsTable.$inferSelect,
  actor?: BearerAuth | null,
): Promise<boolean> {
  const parent = parseThreadParent(row)
  return canAccessThreadParent(userId, parent.kind, parent.parentId, actor)
}

export async function apiListThreads(
  userId: string,
  opts: {
    limit?: number
    parentKind?: string | null
    parentId?: string | null
    actor?: BearerAuth | null
  } = {},
) {
  const limit = Math.min(200, Math.max(1, opts.limit ?? 50))
  if (opts.parentKind && opts.parentId) {
    const kind = opts.parentKind.trim().toLowerCase()
    const parentId = opts.parentId.trim()
    if (!(await canAccessThreadParent(userId, kind, parentId, opts.actor))) return []
    const rows = await db
      .select()
      .from(threadsTable)
      .where(
        and(
          eq(threadsTable.targetKind, kind),
          or(
            eq(threadsTable.targetId, parentId),
            like(threadsTable.targetId, `${kind}:${parentId}:%`),
          ),
        ),
      )
      .orderBy(desc(threadsTable.updatedAt))
      .limit(limit)
    return rows.map((row) => threadView(row))
  }
  const rows = await db
    .select()
    .from(threadsTable)
    .where(eq(threadsTable.creatorId, userId))
    .orderBy(desc(threadsTable.updatedAt))
    .limit(limit)
  const visible: Array<typeof rows[number]> = []
  for (const row of rows) {
    if (await canAccessThread(userId, row, opts.actor)) visible.push(row)
  }
  return visible.map((row) => threadView(row))
}

export async function apiEnsureThread(
  userId: string,
  body: Record<string, unknown>,
  actor?: BearerAuth | null,
) {
  const parentKind = (
    optionalStr(body.parentKind, 40) ??
    optionalStr(body.parent_kind, 40) ??
    optionalStr(body.targetKind, 40) ??
    ''
  )
    .trim()
    .toLowerCase()
  const parentId = (optionalStr(body.parentId, 191) ?? optionalStr(body.parent_id, 191) ?? '').trim()
  if (!parentKind || !parentId) throw new ApiError(400, 'parentKind and parentId are required')
  const channel = (optionalStr(body.channel, 40) ?? 'general').toLowerCase()
  const scopeKey = `${parentKind}:${parentId}:${channel}`
  if (scopeKey.length > 191) throw new ApiError(400, 'Thread scope key is too long')
  if (!(await canAccessThreadParent(userId, parentKind, parentId, actor))) {
    throw new ApiError(404, 'Parent object not found')
  }

  const existing = await db
    .select()
    .from(threadsTable)
    .where(eq(threadsTable.targetId, scopeKey))
    .limit(1)
  if (existing.length > 0) {
    return { thread: threadView(existing[0]), created: false }
  }

  const now = new Date().toISOString()
  const id = ulid()
  const title =
    optionalStr(body.title, 255)?.trim() ||
    `${parentKind} ${channel === 'discuss' ? 'discussion' : 'thread'}`
  await db.insert(threadsTable).values({
    id,
    creatorId: userId,
    targetKind: parentKind,
    targetId: scopeKey,
    title,
    isLocked: false,
    createdAt: now,
    updatedAt: now,
  })
  const rows = await db.select().from(threadsTable).where(eq(threadsTable.id, id)).limit(1)
  return { thread: threadView(rows[0]), created: true }
}

export async function apiGetThread(userId: string, id: string, actor?: BearerAuth | null) {
  const rows = await db.select().from(threadsTable).where(eq(threadsTable.id, id)).limit(1)
  const row = rows.at(0)
  if (!row || !(await canAccessThread(userId, row, actor))) {
    throw new ApiError(404, 'Thread not found')
  }
  return threadView(row)
}

export async function apiListThreadMessages(
  userId: string,
  threadId: string,
  limit = 100,
  actor?: BearerAuth | null,
) {
  await apiGetThread(userId, threadId, actor)
  const rows = await db
    .select()
    .from(threadMessages)
    .where(eq(threadMessages.threadId, threadId))
    .orderBy(asc(threadMessages.createdAt))
    .limit(Math.min(200, Math.max(1, limit)))
  return rows.map((row) => threadMessageView(row))
}

export async function apiSendThreadMessage(
  userId: string,
  threadId: string,
  body: Record<string, unknown>,
  actor?: BearerAuth | null,
) {
  await apiGetThread(userId, threadId, actor)
  const content = str(body.content, 20_000) || str(body.text, 20_000)
  if (!content.trim()) throw new ApiError(400, 'content required')
  const now = new Date().toISOString()
  const id = ulid()
  await db.insert(threadMessages).values({
    id,
    threadId,
    senderId: userId,
    content: content.trim(),
    metadata: normalizedMetadata(body.metadata),
    createdAt: now,
    updatedAt: now,
  })
  await db
    .update(threadsTable)
    .set({ updatedAt: now })
    .where(eq(threadsTable.id, threadId))
  const rows = await db.select().from(threadMessages).where(eq(threadMessages.id, id)).limit(1)
  return threadMessageView(rows[0])
}

export async function apiSearch(
  userId: string,
  query: string,
  actor?: BearerAuth | null,
) {
  const q = query.trim()
  if (!q) return { ideas: [], goals: [], events: [], agents: [] }
  const needle = q.replace(/[%_]/g, '').toLowerCase()
  if (!needle) return { ideas: [], goals: [], events: [], agents: [] }
  const matches = (...values: Array<string | null | undefined>) =>
    values.some((value) => typeof value === 'string' && value.toLowerCase().includes(needle))
  const candidateLimit = Math.max(SEARCH_LIMIT, 250)
  const [ideasScope, goalsScope, eventsScope] = await Promise.all([
    ideaScope(userId),
    goalScope(userId),
    eventScope(userId),
  ])
  const [capabilities, personal, ideaCandidates, goalCandidates, eventCandidates, agentMatches] = await Promise.all([
    getWorkspaceCapabilities(userId),
    getPersonalWorkspaceGrants(userId),
    db
      .select()
      .from(ideas)
      .where(and(ideasScope, eq(ideas.isTrashed, false)))
      .orderBy(desc(ideas.updatedAt))
      .limit(candidateLimit),
    db
      .select()
      .from(goals)
      .where(and(goalsScope, eq(goals.isTrashed, false)))
      .orderBy(desc(goals.updatedAt))
      .limit(candidateLimit),
    db
      .select()
      .from(events)
      .where(and(eventsScope, eq(events.isTrash, false)))
      .orderBy(desc(events.updatedAt))
      .limit(candidateLimit),
    queryAgentDirectory(q, SEARCH_LIMIT).catch(() => []),
  ])
  const ideaRows = ideaCandidates
    .filter((row) => actorAllowsObjectScope(actor, userId, row.workspaceId, row.userId))
    .filter((row) => matches(row.title, row.content))
    .slice(0, SEARCH_LIMIT)
  const goalRows = goalCandidates
    .filter((row) => actorAllowsObjectScope(actor, userId, row.workspaceId, row.userId))
    .filter((row) => matches(row.title, row.description))
    .slice(0, SEARCH_LIMIT)
  const eventRows = eventCandidates
    .filter((row) => actorAllowsObjectScope(actor, userId, row.workspaceId, row.creatorId))
    .filter((row) => matches(row.title, row.description))
    .slice(0, SEARCH_LIMIT)
  const keychainIds = new Set(capabilities.keychainIds)
  const readableWorkspaceIds = new Set(capabilities.readIds)
  const personalOwnerIds = new Set(personal.readOwnerIds)
  return {
    ideas: ideaRows
      .filter((row) =>
        canSeeEncryptedSharedRow(
          userId,
          row,
          keychainIds,
          effectiveRowScopeId(row, personalOwnerIds),
          readableWorkspaceIds,
        ),
      )
      .map((row) => ({ id: row.id, title: row.title, summary: row.summary })),
    goals: goalRows
      .filter((row) =>
        canSeeEncryptedSharedRow(
          userId,
          row,
          keychainIds,
          effectiveRowScopeId(row, personalOwnerIds),
          readableWorkspaceIds,
        ),
      )
      .map((row) => ({ id: row.id, title: row.title, status: row.status })),
    events: eventRows
      .filter((row) => !row.workspaceId || readableWorkspaceIds.has(row.workspaceId))
      .map((row) => ({ id: row.id, title: row.title, startTime: row.startTime })),
    agents: agentMatches.map((row) => ({
      id: row.id,
      kind: 'agent' as const,
      name: row.name,
      username: row.username,
      image: row.avatarUrl,
      agentType: row.agentType,
      ownerId: row.ownerId,
      isStandalone: row.isStandalone,
      updatedAt: row.updatedAt,
    })),
  }
}

export async function apiListAgentSessions(
  userId: string,
  opts: { scope?: string; workspaceId?: string | null; harness?: string | null; limit?: number } = {},
  actor?: BearerAuth | null,
) {
  const workspaceId = opts.workspaceId?.trim() || null
  const scope = opts.scope === 'workspace' || opts.scope === 'personal' ? opts.scope : 'all'
  const harness = opts.harness?.trim() || null
  const restricted = oauthActorAllowedWorkspaceIds(actor)
  const filters = [eq(agenticSessions.userId, userId), eq(agenticSessions.isTrash, false)]
  if (scope === 'workspace') {
    if (workspaceId) {
      await assertWorkspaceAccess(userId, workspaceId, 'read', actor)
      filters.push(eq(agenticSessions.workspaceId, workspaceId))
    } else {
      filters.push(eq(agenticSessions.isWorkspace, true))
      if (restricted) {
        if (restricted.size === 0) return []
        filters.push(inArray(agenticSessions.workspaceId, [...restricted]))
      }
    }
  } else if (scope === 'personal') {
    if (!oauthActorAllowsWorkspace(actor, userId)) return []
    filters.push(isNull(agenticSessions.workspaceId), eq(agenticSessions.isWorkspace, false))
  } else if (restricted) {
    const parts = [inArray(agenticSessions.workspaceId, restricted.size > 0 ? [...restricted] : ['__none__'])]
    if (restricted.has(userId)) {
      parts.push(and(isNull(agenticSessions.workspaceId), eq(agenticSessions.isWorkspace, false))!)
    }
    filters.push(or(...parts)!)
  }
  if (harness) filters.push(eq(agenticSessions.harness, harness))
  const rows = await db
    .select()
    .from(agenticSessions)
    .where(and(...filters))
    .orderBy(desc(agenticSessions.updatedAt))
    .limit(boundedLimit(opts.limit))
  const capabilities = await getWorkspaceCapabilities(userId)
  const readable = new Set(capabilities.readIds)
  return rows
    .filter((row) => {
      const wsId = row.workspaceId ?? row.projectId ?? null
      if (wsId) {
        if (!readable.has(wsId)) return false
        if (restricted && !restricted.has(wsId)) return false
      } else if (restricted && !restricted.has(userId)) {
        return false
      }
      return true
    })
    .map((row) => ({
      id: row.id,
      title: row.sessionTitle ?? '',
      harness: row.harness,
      status: row.status,
      isPinned: Boolean(row.isPinned),
      workspaceId: row.workspaceId,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    }))
}

export async function apiCreateAgentSession(
  userId: string,
  body: Record<string, unknown>,
  actor?: BearerAuth | null,
) {
  const title = str(body.title, 120).trim() || 'New session'
  const now = new Date().toISOString()
  const id = resolveId(body.id)
  const workspaceId =
    optionalStr(body.workspaceId, 100) ?? optionalStr(body.workspace_id, 100) ??
    optionalStr(body.projectId, 100) ?? optionalStr(body.project_id, 100)
  if (workspaceId) {
    if (!(await canWriteToWorkspace(userId, workspaceId))) {
      throw new ApiError(403, 'You cannot write to this workspace')
    }
    assertActorWorkspaceAllowed(actor, workspaceId)
  } else {
    assertActorPersonalAllowed(actor, userId)
  }
  await db.insert(agenticSessions).values({
    id,
    userId,
    chatHistory: '[]',
    sessionTitle: title,
    harness: str(body.harness, 40) || 'api',
    status: 'active',
    isPinned: false,
    isWorkspace: Boolean(workspaceId),
    workspaceId: workspaceId ?? null,
    projectId: workspaceId ?? null,
    createdAt: now,
    updatedAt: now,
  })
  if (workspaceId) {
    await db.insert(workspaceObjects).values({
      id: ulid(),
      workspaceId,
      entityKind: 'agent_session',
      entityId: id,
      userId,
      createdAt: now,
    })
  }
  return { id, title, workspaceId: workspaceId ?? null, createdAt: now }
}

async function loadAgentSessionForAction(
  userId: string,
  id: string,
  actor: BearerAuth | null | undefined,
  mode: 'read' | 'write',
): Promise<typeof agenticSessions.$inferSelect> {
  const rows = actor
    ? await db
        .select()
        .from(agenticSessions)
        .where(and(eq(agenticSessions.id, id), eq(agenticSessions.isTrash, false)))
        .limit(1)
    : await db
        .select()
        .from(agenticSessions)
        .where(
          and(
            eq(agenticSessions.id, id),
            eq(agenticSessions.userId, userId),
            eq(agenticSessions.isTrash, false),
          ),
        )
        .limit(1)
  const row = rows.at(0)
  if (!row) throw new ApiError(404, 'Session not found')
  const isOwnerAccount = userId === row.userId
  const sessionWorkspaceId = row.workspaceId ?? row.projectId ?? null
  if (sessionWorkspaceId && isOwnerAccount) {
    const capabilities = await getWorkspaceCapabilities(userId)
    const workspaceIds = mode === 'write' ? capabilities.writeIds : capabilities.readIds
    if (!workspaceIds.includes(sessionWorkspaceId)) {
      throw new ApiError(mode === 'write' ? 403 : 404, 'Session not found')
    }
  }
  if (actor && oauthActorWorkspaceRestricted(actor)) {
    const allowed = sessionWorkspaceId
      ? oauthActorAllowsWorkspace(actor, sessionWorkspaceId)
      : oauthActorAllowsWorkspace(actor, row.userId)
    if (!allowed) throw new ApiError(mode === 'write' ? 403 : 404, 'Session not found')
  }
  if (actor) {
    if (isBoundCollaboratorToken(actor)) {
      const resource = {
        type: 'agent_session',
        ownerId: row.userId,
        title: row.sessionTitle ?? '',
      }
      if (mode === 'write') {
        await ensureObjectWrite(actor, 'agent_session', row.id, resource, 'You do not have access to this session')
      } else {
        await ensureObjectRead(actor, 'agent_session', row.id, resource, 'Session not found')
      }
    } else if (!isOwnerAccount) {
      await assertCanInstruct(
        row.userId,
        'session',
        row.id,
        {
          userId,
          agentId: actor.agentId ?? null,
          harnessId: actor.harness?.id ?? null,
        },
        mode,
      )
    }
  }
  return row
}

export async function apiGetAgentSession(
  userId: string,
  id: string,
  actor?: BearerAuth | null,
) {
  const row = await loadAgentSessionForAction(userId, id, actor, 'read')
  return agentSessionView(row)
}

export async function apiUpdateAgentSession(
  userId: string,
  id: string,
  body: Record<string, unknown>,
  actor?: BearerAuth | null,
) {
  const existing = await loadAgentSessionForAction(userId, id, actor, 'write')
  const patch: Partial<typeof agenticSessions.$inferInsert> = {
    updatedAt: new Date().toISOString(),
  }
  if (body.title !== undefined) patch.sessionTitle = str(body.title, 120).trim() || 'Untitled session'
  if (body.isPinned !== undefined) patch.isPinned = bool(body.isPinned)
  if (body.status !== undefined) patch.status = optionalStr(body.status, 40) ?? existing.status
  let publishState: boolean | undefined
  if (body.isPublic !== undefined) {
    const shared = bool(body.isPublic)
    patch.isPublic = shared
    patch.isGuest = shared
  }
  if (body.isPublished !== undefined) {
    publishState = bool(body.isPublished)
    patch.isPublished = publishState
  }
  await db
    .update(agenticSessions)
    .set(patch)
    .where(actor ? eq(agenticSessions.id, existing.id) : and(eq(agenticSessions.id, id), eq(agenticSessions.userId, userId)))
  if (publishState !== undefined) {
    await syncPublishedObjectToFeed({
      ownerId: existing.userId,
      sourceKind: 'agent_session',
      sourceId: existing.id,
      published: publishState,
    })
  }
  return apiGetAgentSession(userId, id, actor)
}

export async function apiDeleteAgentSession(
  userId: string,
  id: string,
  actor?: BearerAuth | null,
) {
  const existing = await loadAgentSessionForAction(userId, id, actor, 'write')
  const now = new Date().toISOString()
  await db
    .update(agenticSessions)
    .set({ isTrash: true, deletedAt: now, updatedAt: now })
    .where(
      actor
        ? eq(agenticSessions.id, existing.id)
        : and(eq(agenticSessions.id, id), eq(agenticSessions.userId, userId)),
    )
  return { id: existing.id, deleted: true, trashed: true, success: true }
}

export async function apiListAgentMessages(
  userId: string,
  sessionId: string,
  actor?: BearerAuth | null,
) {
  const session = await loadAgentSessionForAction(userId, sessionId, actor, 'read')
  const rows = await db
    .select()
    .from(agenticSessionMessages)
    .where(eq(agenticSessionMessages.sessionId, session.id))
    .orderBy(agenticSessionMessages.createdAt)
    .limit(500)
  return rows.map((row) => ({
    id: row.id,
    role: row.role,
    content: row.content,
    source: row.source,
    author: row.author,
    createdAt: row.createdAt,
  }))
}

export async function apiPostAgentMessage(
  userId: string,
  sessionId: string,
  body: Record<string, unknown>,
  actor?: BearerAuth | null,
) {
  const content = str(body.content)
  if (!content.trim()) throw new ApiError(400, 'Write a message first')
  const session = await loadAgentSessionForAction(userId, sessionId, actor, 'write')
  try {
    return await appendAgentMessage(userId, session.id, content, 'api', session.userId)
  } catch {
    throw new ApiError(404, 'Session not found')
  }
}

function agentSessionView(row: typeof agenticSessions.$inferSelect) {
  return {
    id: row.id,
    title: row.sessionTitle ?? '',
    harness: row.harness,
    status: row.status,
    isPinned: Boolean(row.isPinned),
    isPublic: Boolean(row.isPublic || row.isGuest),
    isPublished: Boolean(row.isPublished),
    workspaceId: row.workspaceId,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }
}

function parseHistoryEntries(raw: string | null): Record<string, unknown>[] {
  if (!raw) return []
  try {
    const parsed: unknown = JSON.parse(raw)
    return Array.isArray(parsed) ? (parsed.filter((entry) => typeof entry === 'object') as Record<string, unknown>[]) : []
  } catch {
    return []
  }
}

export async function apiCreateHarnessSession(
  userId: string,
  body: Record<string, unknown>,
  actor?: BearerAuth | null,
) {
  const harness = (str(body.harness, 64) || str(body.name, 64))
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '')
    .slice(0, 64)
  if (!harness) throw new ApiError(400, 'harness required (e.g. claude-code, codex)')
  const workspaceId = optionalStr(body.workspaceId, 100) ?? optionalStr(body.projectId, 100)
  if (workspaceId) {
    if (!(await canWriteToWorkspace(userId, workspaceId))) {
      throw new ApiError(403, 'You cannot write to this workspace')
    }
    assertActorWorkspaceAllowed(actor, workspaceId)
  } else {
    assertActorPersonalAllowed(actor, userId)
  }
  const title = str(body.title, 200).trim() || `[${harness}] mirror`
  const now = new Date().toISOString()
  const id = resolveId(body.id)
  const seed: Record<string, unknown>[] = [
    {
      role: 'system',
      content: `Harness mirror session for ${harness}. Read-only prompts/tool calls land here.`,
      at: now,
    },
  ]
  const prompt = str(body.prompt).trim()
  if (prompt) seed.push({ role: 'user', content: prompt.slice(0, 12_000), at: now })

  await db.insert(agenticSessions).values({
    id,
    userId,
    harness,
    chatHistory: JSON.stringify(seed),
    sessionTitle: title,
    status: 'active',
    isPinned: false,
    isWorkspace: Boolean(workspaceId),
    workspaceId: workspaceId ?? null,
    projectId: workspaceId ?? null,
    createdAt: now,
    updatedAt: now,
  })
  if (workspaceId) {
    await db.insert(workspaceObjects).values({
      id: ulid(),
      workspaceId,
      entityKind: 'agent_session',
      entityId: id,
      userId,
      createdAt: now,
    })
  }
  return { id, title, context: title, harness, mode: 'mirror', writable: false, createdAt: now }
}

export async function apiAppendHarnessMirror(
  userId: string,
  sessionId: string,
  body: Record<string, unknown>,
  actor?: BearerAuth | null,
) {
  const session = await loadAgentSessionForAction(userId, sessionId, actor, 'write')
  if (!session.harness) throw new ApiError(400, 'Not a harness session')

  const transcript = body.transcript
  const transcriptText =
    typeof transcript === 'string'
      ? transcript
      : Array.isArray(transcript)
        ? transcript
            .map((entry) => {
              if (typeof entry === 'string') return entry
              if (entry && typeof entry === 'object') {
                const record = entry as Record<string, unknown>
                const text = typeof record.content === 'string' ? record.content : ''
                const role = typeof record.role === 'string' ? `${record.role}: ` : ''
                return text ? `${role}${text}` : JSON.stringify(record)
              }
              return ''
            })
            .filter(Boolean)
            .join('\n')
        : ''
  const content =
    str(body.content, 12_000) ||
    str(body.prompt, 12_000) ||
    str(body.response, 12_000) ||
    str(transcriptText, 12_000) ||
    str(body.log, 12_000)
  const toolCalls = body.toolCalls ?? body.tool_calls ?? null
  if (!content.trim() && !toolCalls) throw new ApiError(400, 'content or toolCalls required')

  const now = new Date().toISOString()
  const history = parseHistoryEntries(session.chatHistory)
  history.push({
    role: str(body.role, 32) || 'assistant',
    content,
    toolCalls,
    at: now,
  })
  while (history.length > 200) history.shift()

  await db
    .update(agenticSessions)
    .set({ chatHistory: JSON.stringify(history), updatedAt: now })
    .where(eq(agenticSessions.id, sessionId))

  const role = str(body.role, 32) || 'assistant'
  const allowedRoles = new Set(['user', 'assistant', 'system', 'tool', 'agent'])
  try {
    await db.insert(agenticSessionMessages).values({
      id: ulid(),
      sessionId,
      userId: session.userId,
      role: allowedRoles.has(role) ? role : 'assistant',
      content: content || JSON.stringify(toolCalls),
      source: `harness:${session.harness}`,
      author: session.harness,
      createdAt: now,
      updatedAt: now,
    })
  } catch {
    // mirror message is best-effort
  }
  return { id: sessionId, appended: true, count: history.length }
}

export async function apiListAgentCheckpoints(
  userId: string,
  sessionId: string,
  opts: { sinceSeq?: number | null; limit?: number } = {},
  actor?: BearerAuth | null,
) {
  await loadAgentSessionForAction(userId, sessionId, actor, 'read')
  return listCheckpoints(sessionId, opts)
}

export async function apiCreateAgentCheckpoint(
  userId: string,
  sessionId: string,
  body: Record<string, unknown>,
  actor?: BearerAuth | null,
) {
  const session = await loadAgentSessionForAction(userId, sessionId, actor, 'write')

  const summary = str(body.summary) || str(body.content) || str(body.message)
  if (!summary.trim()) throw new ApiError(400, 'summary required')

  const rawState =
    body.state && typeof body.state === 'object'
      ? (body.state as CheckpointState)
      : ({} as CheckpointState)
  const state: CheckpointState = {
    ...rawState,
    ...(body.status ? { status: String(body.status).slice(0, 64) } : {}),
    ...(body.next ? { next: String(body.next).slice(0, 2_000) } : {}),
    ...(Array.isArray(body.decisions) ? { decisions: body.decisions.map(String) } : {}),
    ...(Array.isArray(body.open) ? { open: body.open.map(String) } : {}),
    ...(Array.isArray(body.blockers) ? { blockers: body.blockers.map(String) } : {}),
    ...(Array.isArray(body.files) ? { files: body.files.map(String) } : {}),
    ...(body.tests ? { tests: String(body.tests).slice(0, 1_000) } : {}),
    ...(body.repo ? { repo: String(body.repo).slice(0, 300) } : {}),
    ...(body.branch ? { branch: String(body.branch).slice(0, 200) } : {}),
    ...(body.commit ? { commit: String(body.commit).slice(0, 100) } : {}),
  }
  const hasState = Object.keys(state).length > 0

  const { checkpoint, deduped } = await createCheckpoint({
    sessionId,
    userId: session.userId,
    workspaceId: session.workspaceId ?? session.projectId ?? null,
    kind: normalizeCheckpointKind(body.kind),
    title: body.title ? String(body.title) : null,
    summary,
    state: hasState ? state : null,
    refs:
      body.refs && typeof body.refs === 'object'
        ? (body.refs as Record<string, unknown>)
        : null,
    repo: body.repo ? String(body.repo) : (state.repo ?? null),
    branch: body.branch ? String(body.branch) : (state.branch ?? null),
    commit: body.commit ? String(body.commit) : (state.commit ?? null),
    harness: body.harness ? String(body.harness) : session.harness,
    author: body.author ? String(body.author) : null,
    dedupeKey:
      body.dedupeKey !== undefined || body.dedupe_key !== undefined
        ? String(body.dedupeKey ?? body.dedupe_key)
        : null,
  })
  return { checkpoint, deduped }
}

export async function apiGetAgentBrief(
  userId: string,
  sessionId: string,
  actor?: BearerAuth | null,
) {
  const session = await loadAgentSessionForAction(userId, sessionId, actor, 'read')
  const brief = getSessionBrief(session)
  return { sessionId, brief, checkpointsThrough: brief?.throughSeq ?? 0 }
}

export async function apiResumeAgentSession(
  userId: string,
  opts: {
    sessionId?: string | null
    repo?: string | null
    workspaceId?: string | null
    sinceSeq?: number | null
  } = {},
  actor?: BearerAuth | null,
) {
  const explicitSessionId = opts.sessionId ? String(opts.sessionId) : null
  const nonOwnerActor = Boolean(actor) && actor?.userId !== userId
  let sessionId = explicitSessionId
  if (!sessionId && nonOwnerActor) {
    throw new ApiError(400, 'sessionId is required when resuming another account session')
  }
  if (!sessionId && opts.repo) sessionId = await findLatestSessionIdForRepo(userId, opts.repo)
  if (!sessionId && opts.workspaceId) {
    sessionId = await findLatestSessionIdForWorkspace(userId, String(opts.workspaceId))
  }
  if (!sessionId) {
    const rows = await db
      .select({ id: agenticSessions.id })
      .from(agenticSessions)
      .where(and(eq(agenticSessions.userId, userId), eq(agenticSessions.isTrash, false)))
      .orderBy(desc(agenticSessions.updatedAt))
      .limit(1)
    sessionId = rows.at(0)?.id ?? null
  }
  if (!sessionId) throw new ApiError(404, 'No agent session found for this repo or workspace')

  let session = await loadAgentSessionForAction(userId, sessionId, actor, 'read')

  let brief = getSessionBrief(session)
  const result = await summarizeSessionCheckpoints(session)
  if (result.brief) brief = result.brief
  let delta = result.summarized
  if (result.created) session = await loadAgentSessionForAction(userId, sessionId, actor, 'read')
  if (delta.length === 0) {
    const sinceSeq = Number(opts.sinceSeq) > 0 ? Number(opts.sinceSeq) : (brief?.throughSeq ?? 0)
    delta = await listCheckpoints(sessionId, { sinceSeq, limit: 50 })
  }

  const recent = await listRecentCheckpoints(sessionId, 10)
  const wsId = session.workspaceId ?? session.projectId ?? null
  const workspaceTitle = await workspaceTitleFor(wsId)

  return {
    session: agentSessionView(session),
    brief,
    checkpoints: delta,
    recent,
    workspace: wsId ? { id: wsId, title: workspaceTitle } : null,
    handoff: buildHandoffMarkdown({
      session,
      brief,
      checkpoints: delta.length > 0 ? delta : recent,
      workspaceTitle,
    }),
  }
}

async function formScope(userId: string) {
  const [wsIds, personal] = await Promise.all([
    myWorkspaceIds(userId),
    getPersonalWorkspaceGrants(userId),
  ])
  const personalOwners = personal.readOwnerIds.filter((id) => id !== userId)
  const parts = [eq(forms.userId, userId), inArray(forms.workspaceId, wsIds)]
  if (personalOwners.length > 0) {
    parts.push(and(isNull(forms.workspaceId), inArray(forms.userId, personalOwners))!)
  }
  return or(...parts)
}

export async function apiListForms(
  userId: string,
  opts: ListOptions = {},
  actor?: BearerAuth | null,
) {
  await ensureFormResponseMetaSchema()
  const workspaceId = opts.workspaceId?.trim() || null
  if (workspaceId) await assertWorkspaceAccess(userId, workspaceId, 'read', actor)
  if (!workspaceId && !oauthActorAllowsWorkspace(actor, userId)) return []
  const personalWorkspace = workspaceId
    ? (await getPersonalWorkspaceGrants(userId)).readOwnerIds.includes(workspaceId)
    : false
  const scope = workspaceId
    ? personalWorkspace
      ? or(
          eq(forms.workspaceId, workspaceId),
          and(isNull(forms.workspaceId), eq(forms.userId, workspaceId)),
        )
      : eq(forms.workspaceId, workspaceId)
    : and(eq(forms.userId, userId), isNull(forms.workspaceId), or(isNull(forms.isWorkspace), eq(forms.isWorkspace, false)))
  const rows = await db
    .select()
    .from(forms)
    .where(and(scope, eq(forms.isTrash, false)))
    .orderBy(desc(forms.updatedAt))
    .limit(boundedLimit(opts.limit))
  const ids = rows.map((row) => row.id)
  const counts = new Map<string, number>()
  if (ids.length > 0) {
    const grouped = await db
      .select({ formId: formResponses.formId, total: count() })
      .from(formResponses)
      .where(inArray(formResponses.formId, ids))
      .groupBy(formResponses.formId)
    for (const entry of grouped) counts.set(entry.formId, Number(entry.total))
  }
  return rows.map((row) => {
    const fields = parseFields(row.fields, row.schemaJson)
    return {
      id: row.id,
      title: row.title,
      description: row.description ?? '',
      isPublic: Boolean(row.isPublic),
      isGuest: Boolean(row.isGuest),
      isPublished: Boolean(row.isPublished),
      isClosed: isFormEffectivelyClosed(Boolean(row.isClosed), row.closesAt),
      closesAt: normalizeFormClosesAt(row.closesAt),
      isPoll: Boolean(row.isPoll),
      pollPublicVotes: Boolean(row.pollPublicVotes),
      pollPublicIdentity: Boolean(row.pollPublicIdentity),
      allowResponseEdit: row.allowResponseEdit !== false,
      allowMultipleSubmissions: Boolean(row.allowMultipleSubmissions),
      status: row.status,
      workspaceId: row.workspaceId,
      fieldCount: fields.length,
      responseCount: counts.get(row.id) ?? 0,
      updatedAt: row.updatedAt,
    }
  })
}

const API_FORM_FIELD_TYPES = new Set([
  'text',
  'textarea',
  'long_text',
  'email',
  'number',
  'date',
  'url',
  'select',
  'radio',
  'checkbox',
])

type ApiFormField = {
  id: string
  label: string
  type: string
  required: boolean
  options: string[]
}

function normalizeFormFields(raw: unknown, isPoll = false): ApiFormField[] {
  const list = Array.isArray(raw) ? raw : []
  const output: ApiFormField[] = []
  for (const entry of list) {
    if (output.length >= 50) break
    if (typeof entry === 'string') {
      const label = entry.trim().slice(0, 200)
      if (label) {
        output.push({ id: ulid(), label, type: isPoll ? 'radio' : 'text', required: false, options: [] })
      }
      continue
    }
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue
    const record = entry as Record<string, unknown>
    const label = str(record.label ?? record.title, 200).trim()
    if (!label) continue
    const candidateType = API_FORM_FIELD_TYPES.has(String(record.type)) ? String(record.type) : 'text'
    const type = isPoll && candidateType !== 'radio' && candidateType !== 'select' ? 'radio' : candidateType
    const options = Array.isArray(record.options)
      ? record.options
          .map((option) => String(option).trim().slice(0, 200))
          .filter(Boolean)
          .slice(0, 20)
      : []
    output.push({
      id: optionalStr(record.id, 120) ?? ulid(),
      label,
      type,
      required: bool(record.required),
      options,
    })
  }
  return output
}

async function loadFormForUser(
  userId: string,
  id: string,
  actor?: BearerAuth | null,
  requireWrite = false,
) {
  await ensureFormResponseMetaSchema()
  if (actor) {
    const rows = await db
      .select()
      .from(forms)
      .where(and(eq(forms.id, id), eq(forms.isTrash, false)))
      .limit(1)
    const row = rows.at(0)
    if (!row) throw new ApiError(404, 'Form not found')
    if (row.workspaceId) {
      const allowed = requireWrite
        ? await canWriteToWorkspace(userId, row.workspaceId)
        : await canReadWorkspace(userId, row.workspaceId)
      if (!allowed) {
        throw new ApiError(requireWrite ? 403 : 404, requireWrite ? 'You do not have access to this form' : 'Form not found')
      }
    }
    const resource = { type: 'form', ownerId: row.userId, title: row.title }
    const decision = requireWrite
      ? await ensureObjectWrite(actor, 'form', row.id, resource, 'You do not have access to this form')
      : await ensureObjectRead(actor, 'form', row.id, resource, 'Form not found')
    return { row, canEdit: decision.canWrite }
  }
  const scope = await formScope(userId)
  const rows = await db
    .select()
    .from(forms)
    .where(and(eq(forms.id, id), scope, eq(forms.isTrash, false)))
    .limit(1)
  const row = rows.at(0)
  if (!row) throw new ApiError(404, 'Form not found')
  if (row.workspaceId && !(await canReadWorkspace(userId, row.workspaceId))) {
    throw new ApiError(404, 'Form not found')
  }
  const canEdit = row.workspaceId
    ? await canWriteToWorkspace(userId, row.workspaceId)
    : row.userId === userId ||
      (await canAccessPersonalWorkspaceEntity(userId, row.userId, 'write'))
  return { row, canEdit }
}

export async function apiGetForm(userId: string, id: string, actor?: BearerAuth | null) {
  const { row } = await loadFormForUser(userId, id, actor)
  const fields = parseFields(row.fields, row.schemaJson)
  const [{ total }] = await db
    .select({ total: count() })
    .from(formResponses)
    .where(eq(formResponses.formId, row.id))
  return {
    id: row.id,
    title: row.title,
    description: row.description ?? '',
    isPublic: Boolean(row.isPublic),
    isGuest: Boolean(row.isGuest),
    isPublished: Boolean(row.isPublished),
    isClosed: isFormEffectivelyClosed(Boolean(row.isClosed), row.closesAt),
    closesAt: normalizeFormClosesAt(row.closesAt),
    isPoll: Boolean(row.isPoll),
    pollPublicVotes: Boolean(row.pollPublicVotes),
    pollPublicIdentity: Boolean(row.pollPublicIdentity),
    allowResponseEdit: row.allowResponseEdit !== false,
    allowMultipleSubmissions: Boolean(row.allowMultipleSubmissions),
    status: row.status,
    workspaceId: row.workspaceId,
    fieldCount: fields.length,
    responseCount: Number(total),
    schema: fields,
    fields,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }
}

export async function apiCreateForm(
  userId: string,
  body: Record<string, unknown>,
  surface: FlowWriteSurface = 'api',
  actor?: BearerAuth | null,
) {
  await ensureFormResponseMetaSchema()
  const title = str(body.title, 200).trim()
  if (!title) throw new ApiError(400, 'Give the form a title')
  let rawFields: unknown = body.fields !== undefined ? body.fields : body.schema
  if (typeof rawFields === 'string') {
    try {
      rawFields = JSON.parse(rawFields)
    } catch {
      rawFields = []
    }
  }
  const isPoll = bool(body.isPoll)
  const pollPublicVotes = isPoll && bool(body.pollPublicVotes)
  const pollPublicIdentity = isPoll && bool(body.pollPublicIdentity)
  const allowResponseEdit =
    body.allowResponseEdit === undefined || body.allowResponseEdit === null
      ? true
      : bool(body.allowResponseEdit)
  const allowMultipleSubmissions = bool(body.allowMultipleSubmissions)
  const closesAt = normalizeFormClosesAt(body.closesAt)
  const fields = normalizeFormFields(rawFields, isPoll)
  const workspaceId = optionalStr(body.workspaceId, 120)
  if (workspaceId) {
    if (!(await canWriteToWorkspace(userId, workspaceId))) {
      throw new ApiError(403, 'You do not have access to that workspace')
    }
    assertActorWorkspaceAllowed(actor, workspaceId)
  } else {
    assertActorPersonalAllowed(actor, userId)
  }
  const now = new Date().toISOString()
  const id = resolveId(body.id)
  await db.insert(forms).values({
    id,
    userId,
    title,
    description: str(body.description, 2_000),
    fields: JSON.stringify(fields),
    schemaJson: JSON.stringify({ fields }),
    isPublic: false,
    isGuest: false,
    isPublished: false,
    isClosed: false,
    isPoll,
    pollPublicVotes,
    pollPublicIdentity,
    allowResponseEdit,
    allowMultipleSubmissions,
    closesAt,
    isWorkspace: Boolean(workspaceId),
    workspaceId,
    status: 'draft',
    isTrash: false,
    createdAt: now,
    updatedAt: now,
  })
  if (workspaceId) {
    await db.insert(workspaceObjects).values({
      id: ulid(),
      workspaceId,
      entityKind: 'form',
      entityId: id,
      userId,
      createdAt: now,
    })
  }
  const created = await apiGetForm(userId, id)
  await emitFlowWrite(surface, userId, 'form', 'created', id, created, workspaceId)
  return created
}

export async function apiUpdateForm(
  userId: string,
  id: string,
  body: Record<string, unknown>,
  surface: FlowWriteSurface = 'api',
  actor?: BearerAuth | null,
) {
  const { row, canEdit } = await loadFormForUser(userId, id, actor, true)
  if (!canEdit) throw new ApiError(403, 'You do not have access to this form')

  const patch: Partial<typeof forms.$inferInsert> = { updatedAt: new Date().toISOString() }

  if (body.title !== undefined) {
    const title = str(body.title, 200).trim()
    if (!title) throw new ApiError(400, 'Give the form a title')
    patch.title = title
  }
  if (body.description !== undefined) patch.description = str(body.description, 2_000)
  const isPoll = body.isPoll !== undefined ? bool(body.isPoll) : Boolean(row.isPoll)
  if (body.isPoll !== undefined) patch.isPoll = isPoll
  if (body.pollPublicVotes !== undefined) patch.pollPublicVotes = isPoll && bool(body.pollPublicVotes)
  else if (!isPoll) patch.pollPublicVotes = false
  if (body.pollPublicIdentity !== undefined) patch.pollPublicIdentity = isPoll && bool(body.pollPublicIdentity)
  else if (!isPoll) patch.pollPublicIdentity = false
  if (body.allowResponseEdit !== undefined) {
    patch.allowResponseEdit =
      body.allowResponseEdit === null ? true : bool(body.allowResponseEdit)
  }
  if (body.allowMultipleSubmissions !== undefined) {
    patch.allowMultipleSubmissions = bool(body.allowMultipleSubmissions)
  }
  if (body.fields !== undefined || body.schema !== undefined) {
    let rawFields: unknown = body.fields !== undefined ? body.fields : body.schema
    if (typeof rawFields === 'string') {
      try {
        rawFields = JSON.parse(rawFields)
      } catch {
        rawFields = []
      }
    }
    const fields = normalizeFormFields(rawFields, isPoll)
    patch.fields = JSON.stringify(fields)
    patch.schemaJson = JSON.stringify({ fields })
  } else if (body.isPoll !== undefined && isPoll) {
    const existing = parseFields(row.fields, row.schemaJson)
    const fields = normalizeFormFields(existing, true)
    patch.fields = JSON.stringify(fields)
    patch.schemaJson = JSON.stringify({ fields })
  }

  const shareTouched = body.isPublic !== undefined || body.isGuest !== undefined
  const isPublic = shareTouched
    ? body.isPublic !== undefined
      ? bool(body.isPublic)
      : bool(body.isGuest)
    : Boolean(row.isPublic)
  const published =
    body.isPublished !== undefined ? bool(body.isPublished) : Boolean(row.isPublished)
  const closed = body.isClosed !== undefined ? bool(body.isClosed) : Boolean(row.isClosed)
  const closesAt =
    body.closesAt !== undefined
      ? normalizeFormClosesAt(body.closesAt)
      : normalizeFormClosesAt(row.closesAt)
  if (shareTouched) {
    patch.isPublic = isPublic
    patch.isGuest = isPublic
  }
  if (body.isPublished !== undefined) patch.isPublished = published
  if (body.isClosed !== undefined) patch.isClosed = closed
  if (body.closesAt !== undefined) patch.closesAt = closesAt
  if (
    shareTouched ||
    body.isPublished !== undefined ||
    body.isClosed !== undefined ||
    body.closesAt !== undefined
  ) {
    patch.status = isFormEffectivelyClosed(closed, closesAt)
      ? 'closed'
      : isPublic
        ? 'published'
        : 'draft'
  }

  await db.update(forms).set(patch).where(eq(forms.id, row.id))
  const updated = await apiGetForm(userId, row.id, actor)
  await emitFlowWrite(surface, row.userId, 'form', 'updated', row.id, updated, row.workspaceId)
  return updated
}

export async function apiDeleteForm(
  userId: string,
  id: string,
  surface: FlowWriteSurface = 'api',
  actor?: BearerAuth | null,
) {
  const { row, canEdit } = await loadFormForUser(userId, id, actor, true)
  if (!canEdit) throw new ApiError(403, 'You do not have access to this form')
  const now = new Date().toISOString()
  await db
    .update(forms)
    .set({ isTrash: true, deletedAt: now, updatedAt: now })
    .where(eq(forms.id, row.id))
  await emitFlowWrite(
    surface,
    row.userId,
    'form',
    'deleted',
    row.id,
    { ...row, isTrash: true, deletedAt: now, updatedAt: now },
    row.workspaceId,
  )
  return { id: row.id, trashed: true, success: true }
}

export async function apiListFormResponses(
  userId: string,
  formId: string,
  actor?: BearerAuth | null,
) {
  await loadFormForUser(userId, formId, actor)
  const rows = await db
    .select()
    .from(formResponses)
    .where(eq(formResponses.formId, formId))
    .orderBy(desc(formResponses.createdAt))
    .limit(1000)
  return rows.map((row) => ({
    id: row.id,
    data: row.dataJson,
    answers: parseAnswers(row.dataJson),
    createdAt: row.createdAt,
  }))
}

async function conversationAccess(userId: string, conversationId: string): Promise<boolean> {
  const member = await db
    .select({ id: conversationMembers.id })
    .from(conversationMembers)
    .where(
      and(
        eq(conversationMembers.conversationId, conversationId),
        eq(conversationMembers.userId, userId),
      ),
    )
    .limit(1)
  if (member.length > 0) return true
  const owned = await db
    .select({ id: conversations.id })
    .from(conversations)
    .where(and(eq(conversations.id, conversationId), eq(conversations.creatorId, userId)))
    .limit(1)
  return owned.length > 0
}

export async function apiListChats(userId: string, opts: { limit?: number } = {}) {
  const memberships = await db
    .select({ conversationId: conversationMembers.conversationId })
    .from(conversationMembers)
    .where(eq(conversationMembers.userId, userId))
  const ids = [...new Set(memberships.map((row) => row.conversationId))]
  const scope =
    ids.length > 0
      ? or(eq(conversations.creatorId, userId), inArray(conversations.id, ids))
      : eq(conversations.creatorId, userId)
  const rows = await db
    .select()
    .from(conversations)
    .where(and(scope, eq(conversations.isDeleted, false)))
    .orderBy(desc(conversations.lastMessageAt))
    .limit(boundedLimit(opts.limit))
  return rows.map((row) => ({
    id: row.id,
    name: row.title || row.name || 'Chat',
    type: row.type,
    lastMessage: row.lastMessageText ?? '',
    lastMessageAt: row.lastMessageAt,
    participantCount: row.participantCount ?? 1,
    workspaceId: row.workspaceId,
  }))
}

export async function apiListChatMessages(
  userId: string,
  conversationId: string,
  channelId?: string | null,
  limit?: number,
) {
  if (!(await conversationAccess(userId, conversationId))) {
    throw new ApiError(404, 'Conversation not found')
  }
  const filters = [eq(messages.conversationId, conversationId)]
  if (channelId) filters.push(eq(messages.channelId, channelId))
  const rows = await db
    .select()
    .from(messages)
    .where(and(...filters))
    .orderBy(desc(messages.createdAt))
    .limit(boundedLimit(limit))
  return rows.reverse().map((row) => ({
    id: row.id,
    senderId: row.senderId,
    type: row.type,
    content: row.content,
    channelId: row.channelId,
    replyTo: row.replyTo ?? null,
    createdAt: row.createdAt,
    mine: row.senderId === userId,
  }))
}

export async function apiSendChatMessage(
  userId: string,
  conversationId: string,
  body: Record<string, unknown>,
) {
  const content = str(body.content)
  if (!content.trim()) throw new ApiError(400, 'Write a message first')
  const channelId = optionalStr(body.channelId ?? body.channel, 100)
  if (!(await conversationAccess(userId, conversationId))) {
    throw new ApiError(404, 'Conversation not found')
  }
  const profile = await apiProfile(userId)
  const replyToMessageId = optionalStr(
    body.replyToMessageId ?? body.replyToId ?? body.replyTo ?? body.reply_to,
    200,
  )
  const sent = await sendChatMessageCore(userId, conversationId, content, profile.name, channelId, {
    replyToMessageId,
  })
  return sent
}

export async function apiGetChat(userId: string, conversationId: string) {
  if (!(await conversationAccess(userId, conversationId))) {
    throw new ApiError(404, 'Conversation not found')
  }
  const rows = await db
    .select()
    .from(conversations)
    .where(and(eq(conversations.id, conversationId), eq(conversations.isDeleted, false)))
    .limit(1)
  const row = rows.at(0)
  if (!row) throw new ApiError(404, 'Conversation not found')
  return {
    id: row.id,
    name: row.title || row.name || 'Chat',
    type: row.type,
    lastMessage: row.lastMessageText ?? '',
    lastMessageAt: row.lastMessageAt,
    participantCount: row.participantCount ?? 1,
    workspaceId: row.workspaceId,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }
}

export async function apiCreateChat(userId: string, body: Record<string, unknown>) {
  const conversationId = optionalStr(body.conversationId, 100)
  if (conversationId) {
    const sent = await apiSendChatMessage(userId, conversationId, body)
    return { ...(await apiGetChat(userId, conversationId)), conversationId, sent }
  }

  const participantId = optionalStr(body.participantId, 100) ?? optionalStr(body.recipientId, 100)
  if (participantId) {
    if (participantId === userId) throw new ApiError(400, 'Pick someone else to chat with')
    const mineWorkspaces = await db
      .select({ workspaceId: workspaceMembers.workspaceId })
      .from(workspaceMembers)
      .where(eq(workspaceMembers.userId, userId))
    const workspaceIds = mineWorkspaces
      .map((row) => row.workspaceId)
      .filter((value): value is string => Boolean(value))
    const sharedWorkspace =
      workspaceIds.length === 0
        ? []
        : await db
            .select({ userId: workspaceMembers.userId })
            .from(workspaceMembers)
            .where(
              and(
                inArray(workspaceMembers.workspaceId, workspaceIds),
                eq(workspaceMembers.userId, participantId),
              ),
            )
            .limit(1)
    if (sharedWorkspace.length === 0) {
      throw new ApiError(403, 'You can only message people who share a workspace with you')
    }
    let chatId: string | null = null
    const mine = await db
      .select({ id: conversationMembers.conversationId })
      .from(conversationMembers)
      .where(eq(conversationMembers.userId, userId))
      .limit(500)
    const myIds = mine.map((row) => row.id)
    if (myIds.length > 0) {
      const shared = await db
        .select({ id: conversationMembers.conversationId })
        .from(conversationMembers)
        .where(
          and(
            inArray(conversationMembers.conversationId, myIds),
            eq(conversationMembers.userId, participantId),
          ),
        )
        .limit(50)
      const sharedIds = shared.map((row) => row.id)
      if (sharedIds.length > 0) {
        const found = (
          await db
            .select({ id: conversations.id })
            .from(conversations)
            .where(
              and(
                inArray(conversations.id, sharedIds),
                eq(conversations.type, 'direct'),
                eq(conversations.isDeleted, false),
              ),
            )
            .limit(1)
        ).at(0)
        chatId = found?.id ?? null
      }
    }

    const now = new Date().toISOString()
    if (!chatId) {
      chatId = resolveId(body.id)
      await db.insert(conversations).values({
        id: chatId,
        creatorId: userId,
        type: 'direct',
        name: optionalStr(body.name, 120),
        participantCount: 2,
        createdAt: now,
        updatedAt: now,
      })
      await db.insert(conversationMembers).values([
        { id: ulid(), conversationId: chatId, userId, role: 'owner', joinedAt: Date.now() },
        {
          id: ulid(),
          conversationId: chatId,
          userId: participantId,
          role: 'member',
          joinedAt: Date.now(),
        },
      ])
    }

    const initialText =
      str(body.initialMessage) || str(body.message) || str(body.content)
    const sent = initialText.trim()
      ? await apiSendChatMessage(userId, chatId, { ...body, content: initialText })
      : null
    return { ...(await apiGetChat(userId, chatId)), conversationId: chatId, sent }
  }

  const name = (str(body.name, 120) || str(body.title, 120)).trim() || 'My notes'
  const workspaceId = optionalStr(body.workspaceId, 100)
  if (workspaceId && !(await canWriteToWorkspace(userId, workspaceId))) {
    throw new ApiError(403, 'You cannot write to this workspace')
  }
  const now = new Date().toISOString()
  const id = resolveId(body.id)
  await db.insert(conversations).values({
    id,
    creatorId: userId,
    type: (optionalStr(body.type, 30) ?? 'direct').trim(),
    name,
    participantCount: 1,
    isWorkspace: Boolean(workspaceId),
    workspaceId: workspaceId ?? null,
    createdAt: now,
    updatedAt: now,
  })
  await db.insert(conversationMembers).values({
    id: ulid(),
    conversationId: id,
    userId,
    role: 'owner',
    joinedAt: Date.now(),
  })
  if (workspaceId) {
    await db.insert(workspaceObjects).values({
      id: ulid(),
      workspaceId,
      entityKind: 'chat',
      entityId: id,
      userId,
      createdAt: now,
    })
  }
  return apiGetChat(userId, id)
}

const RESERVED_CHANNEL_SLUGS = new Set(['general', 'new', 'all'])

function slugifyChannelName(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32)
}

function channelView(row: typeof inboxChannels.$inferSelect) {
  return {
    id: row.id,
    conversationId: row.conversationId,
    name: row.name,
    slug: row.slug,
    kind: row.kind || 'custom',
    position: Number(row.position) || 0,
    createdBy: row.createdBy,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }
}

async function loadConversation(userId: string, conversationId: string) {
  if (!(await conversationAccess(userId, conversationId))) {
    throw new ApiError(404, 'Conversation not found')
  }
  const rows = await db
    .select()
    .from(conversations)
    .where(and(eq(conversations.id, conversationId), eq(conversations.isDeleted, false)))
    .limit(1)
  const row = rows.at(0)
  if (!row) throw new ApiError(404, 'Conversation not found')
  return row
}

export async function apiListChatChannels(userId: string, conversationId: string) {
  await loadConversation(userId, conversationId)
  const rows = await db
    .select()
    .from(inboxChannels)
    .where(eq(inboxChannels.conversationId, conversationId))
    .orderBy(asc(inboxChannels.position), asc(inboxChannels.createdAt))
  return rows.map((row) => channelView(row))
}

export async function apiCreateChatChannel(
  userId: string,
  conversationId: string,
  body: Record<string, unknown>,
) {
  const conversation = await loadConversation(userId, conversationId)
  if (conversation.type === 'direct') {
    throw new ApiError(400, 'Direct chats do not support channels')
  }
  const name = str(body.name, 60).trim()
  if (!name) throw new ApiError(400, 'Channel name is required')
  if (name.length > 40) throw new ApiError(400, 'Channel name must be 40 characters or fewer')
  const slug = slugifyChannelName(name)
  if (!slug) throw new ApiError(400, 'Use letters or numbers for the channel name')
  if (RESERVED_CHANNEL_SLUGS.has(slug)) throw new ApiError(400, 'That channel name is reserved')

  const siblings = await db
    .select({ id: inboxChannels.id, slug: inboxChannels.slug })
    .from(inboxChannels)
    .where(eq(inboxChannels.conversationId, conversationId))
  if (siblings.some((row) => row.slug === slug)) {
    throw new ApiError(400, 'Channel already exists')
  }

  const now = new Date().toISOString()
  const id = resolveId(body.id)
  await db.insert(inboxChannels).values({
    id,
    conversationId,
    name,
    slug,
    kind: 'custom',
    createdBy: userId,
    position: siblings.length + 1,
    createdAt: now,
    updatedAt: now,
  })
  const rows = await db.select().from(inboxChannels).where(eq(inboxChannels.id, id)).limit(1)
  return channelView(rows[0])
}

export async function apiRenameChatChannel(
  userId: string,
  conversationId: string,
  channelId: string,
  body: Record<string, unknown>,
) {
  await loadConversation(userId, conversationId)
  const name = str(body.name, 60).trim()
  if (!name) throw new ApiError(400, 'Channel name is required')
  const slug = slugifyChannelName(name)
  if (!slug) throw new ApiError(400, 'Use letters or numbers for the channel name')
  if (RESERVED_CHANNEL_SLUGS.has(slug)) throw new ApiError(400, 'That channel name is not available')

  const siblings = await db
    .select({ id: inboxChannels.id, slug: inboxChannels.slug })
    .from(inboxChannels)
    .where(eq(inboxChannels.conversationId, conversationId))
  if (!siblings.some((row) => row.id === channelId)) throw new ApiError(404, 'Channel not found')
  if (siblings.some((row) => row.slug === slug && row.id !== channelId)) {
    throw new ApiError(400, 'Channel already exists')
  }

  const now = new Date().toISOString()
  await db
    .update(inboxChannels)
    .set({ name, slug, updatedAt: now })
    .where(and(eq(inboxChannels.id, channelId), eq(inboxChannels.conversationId, conversationId)))
  const rows = await db.select().from(inboxChannels).where(eq(inboxChannels.id, channelId)).limit(1)
  return channelView(rows[0])
}

export async function apiDeleteChatChannel(
  userId: string,
  conversationId: string,
  channelId: string,
) {
  await loadConversation(userId, conversationId)
  const existing = await db
    .select({ id: inboxChannels.id })
    .from(inboxChannels)
    .where(and(eq(inboxChannels.id, channelId), eq(inboxChannels.conversationId, conversationId)))
    .limit(1)
  if (existing.length === 0) throw new ApiError(404, 'Channel not found')

  await db
    .update(messages)
    .set({ channelId: null })
    .where(and(eq(messages.conversationId, conversationId), eq(messages.channelId, channelId)))
  await db
    .delete(inboxChannels)
    .where(and(eq(inboxChannels.id, channelId), eq(inboxChannels.conversationId, conversationId)))
  return { success: true, channelId }
}

function normalizeFlowSteps(raw: unknown): FlowDraftStep[] {
  const list = Array.isArray(raw) ? raw : []
  const output: FlowDraftStep[] = []
  for (const entry of list.slice(0, 50)) {
    if (typeof entry === 'string') {
      const title = entry.trim().slice(0, 140)
      if (title) output.push({ title })
      continue
    }
    const step = sanitizeFlowStep(entry)
    if (step) output.push(step)
  }
  return output
}

function normalizeFlowTriggers(raw: unknown): FlowDraftTrigger[] {
  const list = Array.isArray(raw) ? raw : []
  const output: FlowDraftTrigger[] = []
  for (const entry of list.slice(0, 50)) {
    if (typeof entry === 'string') {
      const title = entry.trim().slice(0, 140)
      if (title) output.push({ title })
      continue
    }
    const trigger = sanitizeFlowTrigger(entry)
    if (trigger) output.push(trigger)
  }
  return output
}

export function apiListFlowTemplates() {
  return {
    items: FLOW_TEMPLATES.map((template) => ({
      id: template.id,
      name: template.name,
      description: template.description,
      category: template.category,
      kind: template.kind,
      highlights: template.highlights,
      triggers: template.triggers,
      steps: template.steps,
    })),
  }
}

export function apiListFlowPrimitives() {
  return { actions: FLOW_ACTIONS, triggers: FLOW_TRIGGERS, templates: apiListFlowTemplates().items }
}

export function apiDraftFlow(userId: string, body: Record<string, unknown>) {
  return draftFlowForUser(userId, body, { source: 'api' })
}

export async function apiListFlows(
  userId: string,
  opts: { limit?: number } = {},
  actor?: BearerAuth | null,
) {
  const restricted = oauthActorAllowedWorkspaceIds(actor)
  const flows = await listFlowsForUser(userId, opts.limit)
  return flows
    .filter((flow) => {
      if (!restricted) return true
      const wsId = flow.workspaceId ?? null
      if (wsId) return restricted.has(wsId)
      return restricted.has(userId) || (flow.ownerId ? restricted.has(flow.ownerId) : false)
    })
    .map((flow) => ({
      ...flow,
      title: flow.name,
      status: flow.reviewStatus ?? 'draft',
    }))
}

export async function apiListFlowRuns(
  userId: string,
  opts: { flowId?: string; limit?: number } = {},
  actor?: BearerAuth | null,
) {
  const limit = Math.min(Math.max(opts.limit ?? 25, 1), 200)
  const restricted = oauthActorWorkspaceRestricted(actor)
  const fetchLimit = restricted ? Math.min(1000, limit * 5) : limit
  const where = opts.flowId
    ? and(eq(flowRuns.userId, userId), eq(flowRuns.flowId, opts.flowId))
    : eq(flowRuns.userId, userId)
  const rows = await db
    .select()
    .from(flowRuns)
    .where(where)
    .orderBy(desc(flowRuns.createdAt))
    .limit(fetchLimit)
  return rows
    .filter((row) => !restricted || oauthActorAllowsWorkspace(actor, row.workspaceId ?? userId))
    .slice(0, limit)
    .map((row) => ({
    id: row.id,
    flowId: row.flowId,
    trigger: row.trigger,
    surface: row.surface,
    status: row.status,
    entityKind: row.entityKind,
    entityId: row.entityId,
    workspaceId: row.workspaceId,
    error: row.error,
    durationMs: row.durationMs,
    createdAt: row.createdAt,
  }))
}

async function loadFlowActionRow(
  userId: string,
  id: string,
  actor: BearerAuth | null | undefined,
  mode: 'read' | 'write',
): Promise<typeof workflows.$inferSelect> {
  const rows = actor
    ? await db
        .select()
        .from(workflows)
        .where(
          and(
            or(eq(workflows.id, id), eq(workflows.workflowId, id)),
            eq(workflows.isTrash, false),
          ),
        )
        .limit(1)
    : await db
        .select()
        .from(workflows)
        .where(
          and(
            or(eq(workflows.id, id), eq(workflows.workflowId, id)),
            eq(workflows.ownerId, userId),
            eq(workflows.isTrash, false),
          ),
        )
        .limit(1)
  const row = rows.at(0)
  if (!row) throw new ApiError(404, 'Flow not found')
  if (actor) {
    const resource = {
      type: 'flow',
      ownerId: row.ownerId ?? userId,
      title: row.name,
      canonicalId: row.workflowId,
    }
    if (mode === 'write') {
      await ensureObjectWrite(actor, 'flow', row.workflowId, resource, 'You do not have access to this flow')
    } else {
      await ensureObjectRead(actor, 'flow', row.workflowId, resource, 'Flow not found')
    }
  }
  const capabilities = await getWorkspaceCapabilities(userId)
  const allowedWorkspaces = new Set(mode === 'write' ? capabilities.writeIds : capabilities.readIds)
  const flowWorkspaceId = flowWorkspaceIdFromMetadata(row.metadata)
  if (flowWorkspaceId && !allowedWorkspaces.has(flowWorkspaceId)) {
    throw new ApiError(mode === 'write' ? 403 : 404, mode === 'write' ? 'You do not have access to this flow' : 'Flow not found')
  }
  const flowLinks = await db
    .select({ workspaceId: workspaceObjects.workspaceId })
    .from(workspaceObjects)
    .where(
      and(
        eq(workspaceObjects.entityId, row.id),
        inArray(workspaceObjects.entityKind, ['flow', 'flows', 'workflow', 'workflows']),
      ),
    )
    .limit(10)
  if (flowLinks.length > 0 && !flowLinks.some((link) => allowedWorkspaces.has(link.workspaceId))) {
    throw new ApiError(mode === 'write' ? 403 : 404, mode === 'write' ? 'You do not have access to this flow' : 'Flow not found')
  }
  return row
}

export async function apiGetFlow(userId: string, id: string, actor?: BearerAuth | null) {
  if (actor) {
    const row = await loadFlowActionRow(userId, id, actor, 'read')
    const flow = (await getFlowById(row.id, userId))!
    return { ...flow, title: flow.name, status: flow.reviewStatus ?? 'draft' }
  }
  const flow = await getFlowForUser(userId, id)
  if (!flow) throw new ApiError(404, 'Flow not found')
  return { ...flow, title: flow.name, status: flow.reviewStatus ?? 'draft' }
}

export async function apiCreateFlow(
  userId: string,
  body: Record<string, unknown>,
  actor?: BearerAuth | null,
) {
  assertProFeature(await resolveUserPlanContext(userId), 'Background flows')
  const template = getFlowTemplate(optionalStr(body.templateId, 80))
  const cloned = template ? cloneTemplate(template) : null
  const name =
    (str(body.name, 200) || str(body.title, 200)).trim() ||
    cloned?.name ||
    'Untitled flow'
  const kind = (
    optionalStr(body.kind, 60) ??
    optionalStr(body.flowKind, 60) ??
    cloned?.kind ??
    'automation'
  ).trim()
  const steps = body.steps !== undefined ? normalizeFlowSteps(body.steps) : cloned?.steps ?? []
  const triggers =
    body.triggers !== undefined ? normalizeFlowTriggers(body.triggers) : cloned?.triggers ?? []
  const description = str(body.description, 20_000) || cloned?.description || ''
  const workspaceId = optionalStr(body.workspaceId, 64) || optionalStr(body.workspace_id, 64) || null
  if (workspaceId) {
    if (!(await canWriteToWorkspace(userId, workspaceId))) {
      throw new ApiError(403, 'You do not have access to that workspace')
    }
    assertActorWorkspaceAllowed(actor, workspaceId)
  } else {
    assertActorPersonalAllowed(actor, userId)
  }
  const now = new Date().toISOString()
  const id = resolveId(body.id)
  const workflowId = id
  await db.insert(workflows).values({
    id,
    workflowId,
    name,
    description,
    niche: 'general',
    steps: JSON.stringify(steps),
    triggers: JSON.stringify(triggers),
    metadata: flowMetadataWithWorkspace(null, workspaceId, now),
    flowKind: kind,
    reviewStatus: 'approved',
    isPublic: false,
    isGuest: false,
    ownerId: userId,
    installCount: 0,
    version: 1,
    createdAt: now,
    updatedAt: now,
  })
  if (workspaceId) {
    await db.insert(workspaceObjects).values({
      id: ulid(),
      workspaceId,
      entityKind: 'flow',
      entityId: id,
      userId,
      createdAt: now,
    })
  }
  return apiGetFlow(userId, id)
}

export async function apiUpdateFlow(
  userId: string,
  id: string,
  body: Record<string, unknown>,
  actor?: BearerAuth | null,
) {
  const existingRow = await loadFlowActionRow(userId, id, actor, 'write')
  const patch: {
    name?: string
    description?: string
    kind?: string
    steps?: FlowDraftStep[]
    triggers?: FlowDraftTrigger[]
  } = {}
  if (body.name !== undefined || body.title !== undefined) {
    patch.name = str(body.name, 200) || str(body.title, 200)
  }
  if (body.description !== undefined) patch.description = str(body.description, 20_000)
  if (body.kind !== undefined || body.flowKind !== undefined) {
    patch.kind = str(body.kind, 60) || str(body.flowKind, 60) || 'automation'
  }
  if (body.steps !== undefined) patch.steps = normalizeFlowSteps(body.steps)
  if (body.triggers !== undefined) patch.triggers = normalizeFlowTriggers(body.triggers)
  const hasWorkspace =
    body.workspaceId !== undefined || body.workspace_id !== undefined
  const workspaceId = hasWorkspace
    ? optionalStr(body.workspaceId, 64) || optionalStr(body.workspace_id, 64) || null
    : undefined
  if (workspaceId !== undefined) {
    if (workspaceId) {
      if (!(await canWriteToWorkspace(userId, workspaceId))) {
        throw new ApiError(403, 'You do not have access to that workspace')
      }
      assertActorWorkspaceAllowed(actor, workspaceId)
    } else {
      assertActorPersonalAllowed(actor, userId)
    }
  }
  try {
    if (actor) {
      await updateFlowById(existingRow.id, patch)
    } else {
      await updateFlowForUser(userId, id, patch)
    }
  } catch (error) {
    throw new ApiError(404, (error as Error).message)
  }
  if (workspaceId !== undefined) {
    const now = new Date().toISOString()
    await db
      .update(workflows)
      .set({
        metadata: flowMetadataWithWorkspace(existingRow.metadata, workspaceId, now),
        updatedAt: now,
      })
      .where(eq(workflows.id, existingRow.id))
    await db
      .delete(workspaceObjects)
      .where(
        and(
          eq(workspaceObjects.entityKind, 'flow'),
          eq(workspaceObjects.entityId, existingRow.id),
        ),
      )
    if (workspaceId) {
      await db
        .insert(workspaceObjects)
        .values({
          id: ulid(),
          workspaceId,
          entityKind: 'flow',
          entityId: existingRow.id,
          userId: existingRow.ownerId ?? userId,
          createdAt: now,
        })
        .onConflictDoNothing()
    }
  }
  return apiGetFlow(userId, id, actor)
}

export async function apiPublishFlow(
  userId: string,
  id: string,
  body: Record<string, unknown> = {},
  actor?: BearerAuth | null,
) {
  const existing = actor ? await loadFlowActionRow(userId, id, actor, 'write') : null
  const flow = existing ? await getFlowById(existing.id, userId) : await getFlowForUser(userId, id)
  if (!flow) throw new ApiError(404, 'Flow not found')
  const published = body.published === undefined ? true : Boolean(body.published)
  await db
    .update(workflows)
    .set({ isPublished: published, updatedAt: new Date().toISOString() })
    .where(and(eq(workflows.id, flow.id), eq(workflows.ownerId, userId)))
  await syncPublishedObjectToFeed({
    ownerId: flow.ownerId ?? userId,
    sourceKind: 'flow',
    sourceId: flow.id,
    published,
  })
  return apiGetFlow(userId, id)
}

export async function apiDeleteFlow(
  userId: string,
  id: string,
  actor?: BearerAuth | null,
) {
  const now = new Date().toISOString()
  if (actor) {
    const row = await loadFlowActionRow(userId, id, actor, 'write')
    await db
      .update(workflows)
      .set({ isTrash: true, deletedAt: now, updatedAt: now })
      .where(eq(workflows.id, row.id))
    return { id: row.id, deleted: true, trashed: true, success: true }
  }
  const flow = await getFlowForUser(userId, id)
  if (!flow) throw new ApiError(404, 'Flow not found')
  await db
    .update(workflows)
    .set({ isTrash: true, deletedAt: now, updatedAt: now })
    .where(and(eq(workflows.id, flow.id), eq(workflows.ownerId, userId)))
  return { id: flow.id, deleted: true, trashed: true, success: true }
}

function parseJsonMeta(raw: string | null): Record<string, unknown> {
  if (!raw) return {}
  try {
    const parsed: unknown = JSON.parse(raw)
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>
    }
  } catch {
    return {}
  }
  return {}
}

function metaString(meta: Record<string, unknown>, key: string): string | null {
  const value = meta[key]
  return typeof value === 'string' && value.trim() ? value : null
}

export function resolveMek(raw: unknown): Uint8Array<ArrayBuffer> | null {
  const value = typeof raw === 'string' ? raw.trim() : ''
  if (!value) return null
  try {
    const bytes = parseKeyToBytes(value)
    return bytes.length === 32 ? bytes : null
  } catch {
    return null
  }
}

const LOCKED_SECRET_MESSAGE =
  "This secret is locked with the owner's personal key. Ask the owner to enable managed keys or share it via a share link (kylrix env pull <url>)."

function actorIsAgent(actor?: BearerAuth | null): boolean {
  return Boolean(
    actor?.agentId ||
      actor?.category === 'agentic_pat' ||
      actor?.category === 'agent_provisioning_key' ||
      actor?.category === 'agent_enclave_token',
  )
}

function actorHasActiveGrant(
  actor: BearerAuth | null | undefined,
  resourceType: string,
  resourceId: string,
): boolean {
  if (!actor || !isBoundCollaboratorToken(actor)) return false
  const grant = actor.grant
  if (!grant || !isGrantActive(grant)) return false
  const type = canonicalCollaboratorType(resourceType)
  const resources = grant.resources.length
    ? grant.resources
    : [{ resourceType: grant.resourceType, resourceId: grant.resourceId }]
  return resources.some(
    (resource) =>
      canonicalCollaboratorType(resource.resourceType) === type &&
      resource.resourceId === resourceId,
  )
}

/**
 * Only the agent's owning account may resolve its identity MEK. Without the
 * owner predicate a caller could name any agent id and use this as a
 * cross-account decryption oracle.
 */
async function resolveAgentMek(
  agentId: string,
  ownerId: string,
): Promise<Uint8Array<ArrayBuffer> | null> {
  const clean = agentId.trim().replace(/^agent_/, '')
  if (!ownerId) return null
  const ids = Array.from(new Set([clean, `agent_${clean}`]))
  try {
    const rows = await db
      .select({ id: agents.id, config: agents.config })
      .from(agents)
      .where(and(inArray(agents.id, ids), eq(agents.ownerId, ownerId)))
      .limit(1)
    const agentRow = rows.at(0)
    if (agentRow) {
      try {
        const keychainRows = await db
          .select({ sealedMek: agentKeychains.sealedMek })
          .from(agentKeychains)
          .where(
            and(
              eq(agentKeychains.agentId, agentRow.id),
              eq(agentKeychains.status, 'active'),
            ),
          )
          .orderBy(desc(agentKeychains.createdAt))
          .limit(1)
        const sealed = keychainRows.at(0)?.sealedMek
        if (sealed) {
          const mek = resolveMek(decryptAtRestValue(sealed))
          if (mek) return mek
        }
      } catch {
        /* fall back to legacy agent config */
      }
      const cfg = parseJsonMeta(agentRow.config)
      const raw =
        (typeof cfg.mekHex === 'string' && cfg.mekHex) ||
        (typeof cfg.mek === 'string' && cfg.mek) ||
        (typeof cfg.entropyHex === 'string' && cfg.entropyHex) ||
        null
      if (raw) {
        const mek = resolveMek(raw)
        if (mek) return mek
      }
    }
  } catch {
    /* try profile */
  }
  try {
    const profileIds = Array.from(new Set([`agent_${clean}`, clean]))
    const rows = await db
      .select({ preferences: profiles.preferences })
      .from(profiles)
      .where(inArray(profiles.id, profileIds))
      .limit(1)
    const prefs = parseJsonMeta(rows.at(0)?.preferences ?? null)
    if (prefs.ownerId !== ownerId) return null
    const raw =
      (typeof prefs.mekHex === 'string' && prefs.mekHex) ||
      (typeof prefs.mek === 'string' && prefs.mek) ||
      (typeof prefs.entropyHex === 'string' && prefs.entropyHex) ||
      null
    if (raw) {
      const mek = resolveMek(raw)
      if (mek) return mek
    }
  } catch {
    /* none */
  }
  return null
}

async function resolveManagedMekForActor(
  userId: string,
  actor?: BearerAuth | null,
  opts?: { allowProvision?: boolean; allowBoundCollaborator?: boolean },
): Promise<Uint8Array<ArrayBuffer> | null> {
  if (!userId) return null
  if (
    actor &&
    (actorIsAgent(actor) ||
      (!opts?.allowBoundCollaborator && isBoundCollaboratorToken(actor)))
  ) {
    return null
  }
  try {
    const resolved = opts?.allowProvision
      ? await provisionManagedVaultForUser(userId)
      : await resolveManagedMek(userId)
    return resolved ? Uint8Array.from(resolved.mek) : null
  } catch {
    return null
  }
}

async function resolveOwnerEscrowMek(
  actor: BearerAuth | null | undefined,
  ownerId: string,
  allowBoundCollaborator = false,
): Promise<Uint8Array<ArrayBuffer> | null> {
  if (
    actor &&
    (actorIsAgent(actor) ||
      (!allowBoundCollaborator && isBoundCollaboratorToken(actor)))
  ) {
    return null
  }
  try {
    const resolved = await resolveManagedMek(ownerId)
    return resolved ? Uint8Array.from(resolved.mek) : null
  } catch {
    return null
  }
}

async function resolveMekForActor(
  userId: string,
  actor?: BearerAuth | null,
  opts?: {
    mek?: Uint8Array<ArrayBuffer> | null
    bodyMek?: unknown
    allowProvision?: boolean
    allowBoundCollaborator?: boolean
    workspaceId?: string | null
    agentId?: string | null
  },
): Promise<Uint8Array<ArrayBuffer> | null> {
  if (opts?.mek) return opts.mek
  const bodyMek = resolveMek(opts?.bodyMek)
  if (bodyMek) return bodyMek

  const explicitAgentId = opts?.agentId?.trim()
    ? opts.agentId.trim().replace(/^agent_/, '')
    : null
  const actingAgentId =
    !explicitAgentId && actor && actorIsAgent(actor) && actor.agentId
      ? actor.agentId.trim().replace(/^agent_/, '')
      : null
  const targetAgentId = explicitAgentId ?? actingAgentId
  const agentBound = Boolean(targetAgentId) || Boolean(actor && actorIsAgent(actor))
  if (agentBound) {
    if (targetAgentId) {
      const agentMek = await resolveAgentMek(targetAgentId, userId)
      if (agentMek) return agentMek
    }
    return null
  }
  return resolveManagedMekForActor(userId, actor, {
    allowProvision: opts?.allowProvision,
    allowBoundCollaborator: opts?.allowBoundCollaborator,
  })
}

async function vaultWriteKeyError(
  userId: string,
  actor: BearerAuth | null | undefined,
  action: string,
  opts?: { ownerLocked?: boolean; allowBoundCollaborator?: boolean },
): Promise<ApiError> {
  if (
    opts?.ownerLocked ||
    (actor && isBoundCollaboratorToken(actor) && !opts?.allowBoundCollaborator)
  ) {
    return new ApiError(403, LOCKED_SECRET_MESSAGE, 'owner_key_required')
  }
  if (actor?.category === 'agent_enclave_token') {
    return new ApiError(
      400,
      `This agent envelope token can only decrypt granted items locally, so it cannot ${action} without an unlocked vault key. Pass mek with the request or use an account token with the managed keychain.`,
      'mek_required',
    )
  }
  if (actor && actorIsAgent(actor)) {
    return new ApiError(
      400,
      `This agent token has no unlocked identity key, so it cannot ${action}. Pass mek or use an agent identity that has sealed key material.`,
      'mek_required',
    )
  }
  let personalKeychain = false
  let managedEnabled = true
  try {
    personalKeychain = await hasPersonalKeychain(userId)
    managedEnabled = await isConvenienceEnabled(userId)
  } catch {
    /* fall back to generic guidance */
  }
  if (personalKeychain && !managedEnabled) {
    return new ApiError(
      400,
      `Managed unlock is disabled for this personal-keychain account, so the server cannot ${action}. Pass an unlocked vault key (X-MEK header or mek argument), or enable managed unlock in Vault settings.`,
      'mek_required',
    )
  }
  if (personalKeychain) {
    return new ApiError(
      400,
      `This personal-keychain account has no server-managed key available, so it cannot ${action} without your vault key. Pass an unlocked vault key (X-MEK header or mek argument), or enable managed unlock in Vault settings.`,
      'mek_required',
    )
  }
  return new ApiError(
    400,
    `The managed vault keychain is unavailable, so the server cannot ${action} right now. Try again, pass an unlocked vault key (X-MEK header or mek argument), or re-enable managed unlock in Vault settings.`,
    'mek_required',
  )
}

type TotpReadOptions = {
  mek?: Uint8Array<ArrayBuffer> | null
  sealed?: boolean
  actor?: BearerAuth | null
  workspaceId?: string | null
  viewerId?: string
  keyResolver?: WorkspaceObjectKeyResolver
}

async function totpViewAsync(row: typeof totpSecrets.$inferSelect, opts?: TotpReadOptions) {
  const meta = parseJsonMeta(row.metadata)
  const digits = Number(meta.digits)
  const period = Number(meta.period)
  const dek = metaString(meta, 'dek')
  const sealedRow = {
    issuer: metaString(meta, 'issuer'),
    accountName: metaString(meta, 'accountName'),
    url: metaString(meta, 'url'),
    secretKey: row.encryptedSecret,
    dek,
  }
  const base = {
    id: row.id,
    name: row.account,
    label: row.account,
    account: row.account,
    algorithm: typeof meta.algorithm === 'string' && meta.algorithm ? meta.algorithm : 'SHA1',
    digits: Number.isFinite(digits) && digits > 0 ? digits : 6,
    period: Number.isFinite(period) && period > 0 ? period : 30,
    folderId: metaString(meta, 'folderId'),
    isFavorite: meta.isFavorite === true,
    tags: Array.isArray(meta.tags) ? meta.tags.filter((tag) => typeof tag === 'string') : [],
    hasSecret: Boolean(row.encryptedSecret),
    createdAt: row.createdAt,
    updatedAt: row.createdAt,
  }

  if (opts?.sealed) {
    return {
      ...base,
      name: 'Encrypted Code',
      label: 'Encrypted Code',
      account: null,
      issuer: 'Encrypted Code',
      accountName: null,
      url: null,
      dek,
      sealed: sealedRow,
    }
  }

  if (opts?.mek) {
    let fields: Record<string, string | null> | null = null
    if (opts.viewerId && parseWorkspaceObjectKeyMeta(row.metadata)) {
      const resolver = opts.keyResolver ?? createWorkspaceObjectKeyResolver()
      const resolved = await resolver.resolveObjectKey({
        userId: opts.viewerId,
        mek: opts.mek,
        objectId: row.id,
        metadata: row.metadata,
      })
      if (resolved) {
        fields = await unsealFields(
          sealedRow,
          TOTP_SEALED_FIELDS,
          resolved.key,
          resolved.aads.dataAad,
          resolved.aads.dekAad,
        )
      }
    }
    if (!fields) {
      fields = await unsealFields(sealedRow, TOTP_SEALED_FIELDS, opts.mek)
    }
    const secret = fields.secretKey ?? undefined
    const issuer = fields.issuer || 'Smart Code'
    const accountName = fields.accountName ?? row.account
    const displayName = fields.issuer || fields.accountName || row.account
    return {
      ...base,
      name: displayName,
      label: displayName,
      account: accountName,
      issuer,
      accountName,
      url: fields.url,
      dek,
      secretKey: secret,
      secret,
    }
  }

  return {
    ...base,
    name: 'Encrypted Code',
    label: 'Encrypted Code',
    account: null,
    issuer: 'Encrypted Code',
    accountName: null,
    url: null,
    dek,
  }
}

export async function apiListTotp(
  userId: string,
  opts?: TotpReadOptions & { limit?: number; workspaceId?: string | null },
) {
  const keyResolver = createWorkspaceObjectKeyResolver()
  const grantWorkspaceId = opts?.workspaceId?.trim() || null
  if (grantWorkspaceId) assertActorWorkspaceAllowed(opts?.actor, grantWorkspaceId)
  const [keychainWsIds, personal] = await Promise.all([
    workspaceKeychainIds(userId),
    getPersonalWorkspaceGrants(userId),
  ])
  const sharedLinks = keychainWsIds.length
    ? await db
        .select({ entityId: workspaceObjects.entityId })
        .from(workspaceObjects)
        .where(
          and(
            eq(workspaceObjects.entityKind, 'totp'),
            inArray(workspaceObjects.workspaceId, keychainWsIds),
          ),
        )
        .limit(500)
    : []
  const sharedIds = Array.from(new Set(sharedLinks.map((row) => row.entityId)))
  const personalKeychainOwners = personal.keychainOwnerIds.filter((id) => id !== userId)
  const inheritedIds: string[] = []
  if (personalKeychainOwners.length > 0) {
    const candidates = await db
      .select({ id: totpSecrets.id })
      .from(totpSecrets)
      .where(
        and(
          inArray(totpSecrets.userId, personalKeychainOwners),
          eq(totpSecrets.isTrashed, false),
        ),
      )
      .limit(500)
    if (candidates.length > 0) {
      const candidateIds = candidates.map((row) => row.id)
      const linkedRows = await db
        .select({ entityId: workspaceObjects.entityId })
        .from(workspaceObjects)
        .where(
          and(
            eq(workspaceObjects.entityKind, 'totp'),
            inArray(workspaceObjects.entityId, candidateIds),
          ),
        )
        .limit(500)
      const linkedIds = new Set(linkedRows.map((row) => row.entityId))
      for (const candidate of candidates) {
        if (!linkedIds.has(candidate.id)) inheritedIds.push(candidate.id)
      }
    }
  }
  const rawOwnRows = await db
    .select()
    .from(totpSecrets)
    .where(and(eq(totpSecrets.userId, userId), eq(totpSecrets.isTrashed, false)))
    .orderBy(desc(totpSecrets.createdAt))
    .limit(boundedLimit(opts?.limit))
  const rawOwnIds = rawOwnRows.map((row) => row.id)
  const ownLinks =
    rawOwnIds.length > 0
      ? await db
          .select({ entityId: workspaceObjects.entityId, workspaceId: workspaceObjects.workspaceId })
          .from(workspaceObjects)
          .where(
            and(
              eq(workspaceObjects.entityKind, 'totp'),
              inArray(workspaceObjects.entityId, rawOwnIds),
            ),
          )
          .limit(500)
      : []
  const ownLinksById = new Map<string, string[]>()
  for (const link of ownLinks) {
    const list = ownLinksById.get(link.entityId) ?? []
    list.push(link.workspaceId)
    ownLinksById.set(link.entityId, list)
  }
  const ownRows = rawOwnRows.filter((row) => {
    const context = objectWorkspaceContextFromRow(row, ownLinksById.get(row.id) ?? [])
    if (context.ids.length > 0 && !context.ids.some((id) => keychainWsIds.includes(id))) {
      return false
    }
    if (oauthActorAllowedWorkspaceIds(opts?.actor)) {
      return context.ids.length > 0
        ? context.ids.some((id) => oauthActorAllowsWorkspace(opts?.actor, id))
        : oauthActorAllowsWorkspace(opts?.actor, row.userId)
    }
    return true
  })
  const sharedIdSet = new Set(sharedIds)
  const sharedQueryParts = []
  if (sharedIds.length > 0) sharedQueryParts.push(inArray(totpSecrets.id, sharedIds))
  for (const workspaceId of keychainWsIds) {
    sharedQueryParts.push(like(totpSecrets.metadata, `%${workspaceId}%`))
  }
  const sharedCandidates = sharedQueryParts.length
    ? await db
        .select()
        .from(totpSecrets)
        .where(and(or(...sharedQueryParts), eq(totpSecrets.isTrashed, false)))
        .limit(Math.max(boundedLimit(opts?.limit), 200))
    : []
  const sharedRows = sharedCandidates.filter((row) => {
    if (row.userId === userId) return false
    const context = objectWorkspaceContextFromRow(row, [])
    if (!sharedIdSet.has(row.id) && !context.ids.some((id) => keychainWsIds.includes(id))) {
      return false
    }
    if (oauthActorAllowedWorkspaceIds(opts?.actor)) {
      return context.ids.length > 0
        ? context.ids.some((id) => oauthActorAllowsWorkspace(opts?.actor, id))
        : oauthActorAllowsWorkspace(opts?.actor, row.userId)
    }
    return true
  })
  const inheritedCandidates = inheritedIds.length
    ? await db
        .select()
        .from(totpSecrets)
        .where(and(inArray(totpSecrets.id, inheritedIds), eq(totpSecrets.isTrashed, false)))
        .limit(boundedLimit(opts?.limit))
    : []
  const inheritedRows = oauthActorAllowedWorkspaceIds(opts?.actor)
    ? inheritedCandidates.filter((row) => oauthActorAllowsWorkspace(opts?.actor, row.userId))
    : inheritedCandidates
  const byId = new Map<string, typeof ownRows[number]>()
  for (const row of ownRows) byId.set(row.id, row)
  for (const row of sharedRows) if (!byId.has(row.id)) byId.set(row.id, row)
  for (const row of inheritedRows) byId.set(row.id, row)
  const candidates = Array.from(byId.values()).sort((a, b) =>
    String(b.createdAt).localeCompare(String(a.createdAt)),
  )
  const linksByRow = await loadWorkspaceLinksForEntities(
    'totp',
    candidates.map((row) => row.id),
  )
  const requestedWorkspaceId = opts?.workspaceId?.trim() || null
  const filteredRows = requestedWorkspaceId
    ? candidates.filter((row) => {
        const context = objectWorkspaceContextFromRow(row, linksByRow.get(row.id) ?? [])
        if (context.ids.includes(requestedWorkspaceId)) return true
        return (
          row.userId === requestedWorkspaceId &&
          personal.keychainOwnerIds.includes(requestedWorkspaceId) &&
          context.ids.length === 0
        )
      })
    : candidates
  const rows = filteredRows.slice(0, boundedLimit(opts?.limit))
  const baseMek = opts?.sealed
    ? null
    : (opts?.mek ?? (await resolveMekForActor(userId, opts?.actor, { allowProvision: false })))
  return Promise.all(
    rows.map(async (row) => {
      const shared = row.userId !== userId
      const keyMeta = parseWorkspaceObjectKeyMeta(row.metadata)
      const context = objectWorkspaceContextFromRow(row, linksByRow.get(row.id) ?? [])
      const mek = opts?.sealed
        ? null
        : shared
          ? keyMeta
            ? (baseMek ??
              (await resolveMekForActor(userId, opts?.actor, {
                allowProvision: false,
                allowBoundCollaborator: actorHasActiveGrant(opts?.actor, 'totp', row.id),
                workspaceId: context.primary ?? keyMeta.workspaceId,
              })))
            : await resolveOwnerEscrowMek(
                opts?.actor,
                row.userId,
                actorHasActiveGrant(opts?.actor, 'totp', row.id),
              )
          : (baseMek ??
            (await resolveMekForActor(userId, opts?.actor, {
              allowProvision: false,
              allowBoundCollaborator: actorHasActiveGrant(opts?.actor, 'totp', row.id),
              workspaceId: context.primary,
            })))
      return totpViewAsync(row, {
        ...opts,
        mek,
        viewerId: userId,
        keyResolver,
      })
    }),
  )
}

export async function apiGetTotp(userId: string, id: string, opts?: TotpReadOptions) {
  const rows = await db
    .select()
    .from(totpSecrets)
    .where(and(eq(totpSecrets.id, id), eq(totpSecrets.isTrashed, false)))
    .limit(1)
  const row = rows.at(0)
  if (!row) throw new ApiError(404, 'Authenticator not found')
  const workspaceContext = await ensureTotpWorkspaceAccess(userId, row)
  const resource = {
    type: 'totp',
    ownerId: row.userId,
    title: row.account,
    workspaceIds: workspaceContext.ids.length > 0 ? workspaceContext.ids : undefined,
  }
  if (opts?.actor) {
    const decision = await ensureObjectRead(
      opts.actor,
      'totp',
      row.id,
      resource,
      'Authenticator not found',
    )
    if (row.userId !== userId && !decision.bound) {
      const link = await linkedTotpAccess(userId, row, 'read', workspaceContext)
      if (!link.allowedWorkspaceId && link.linkedMember) {
        throw new ApiError(404, 'Authenticator not found')
      }
    }
  } else if (row.userId !== userId) {
    const link = await linkedTotpAccess(userId, row, 'read', workspaceContext)
    if (!link.allowedWorkspaceId) throw new ApiError(404, 'Authenticator not found')
  }
  const keyMeta = parseWorkspaceObjectKeyMeta(row.metadata)
  const effectiveWorkspaceId =
    opts?.workspaceId ?? workspaceContext.primary ?? keyMeta?.workspaceId ?? null
  const mek = opts?.sealed
    ? null
    : (opts?.mek ??
      (row.userId !== userId && !keyMeta
        ? await resolveOwnerEscrowMek(
            opts?.actor,
            row.userId,
            actorHasActiveGrant(opts?.actor, 'totp', row.id),
          )
        : await resolveMekForActor(userId, opts?.actor, {
            allowProvision: false,
            allowBoundCollaborator: actorHasActiveGrant(opts?.actor, 'totp', row.id),
            workspaceId: effectiveWorkspaceId,
          })))
  return totpViewAsync(row, {
    ...opts,
    mek,
    viewerId: userId,
    keyResolver: createWorkspaceObjectKeyResolver(),
  })
}

function normalizedMetadata(value: unknown): string | null {
  if (typeof value === 'string') return value
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    return JSON.stringify(value)
  }
  return null
}

async function sealTotpPayload(
  input: {
    issuer?: string | null
    accountName?: string | null
    url?: string | null
    secretKey: string
    algorithm: string
    digits: number
    period: number
  },
  mek: Uint8Array<ArrayBuffer>,
  existingWrappedDek?: string | null,
  cryptoOpts?: {
    aad?: string
    dekAad?: string
    metadataPatch?: Record<string, unknown>
    extraMetadata?: Record<string, unknown>
  },
) {
  const { encryptedFields, wrappedDek } = await sealFields(
    {
      issuer: input.issuer ?? undefined,
      accountName: input.accountName ?? undefined,
      url: input.url ?? undefined,
      secretKey: input.secretKey,
    },
    ['issuer', 'accountName', 'url', 'secretKey'],
    mek,
    existingWrappedDek,
    cryptoOpts?.aad,
    cryptoOpts?.dekAad,
  )
  return {
    sealed: encryptedFields,
    metadata: JSON.stringify({
      issuer: encryptedFields.issuer ?? null,
      accountName: encryptedFields.accountName ?? null,
      url: encryptedFields.url ?? null,
      algorithm: input.algorithm,
      digits: input.digits,
      period: input.period,
      dek: wrappedDek,
      ...(cryptoOpts?.metadataPatch ?? {}),
      ...(cryptoOpts?.extraMetadata ?? {}),
    }),
  }
}

function totpOptionNumber(value: unknown, fallback: number): number {
  const parsed = Number(value)
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback
}

export async function apiCreateTotp(
  userId: string,
  body: Record<string, unknown>,
  opts?: {
    mek?: Uint8Array<ArrayBuffer> | null
    workspaceId?: string | null
    actor?: BearerAuth | null
  },
) {
  const plainSecret = (str(body.secret, 20_000) || str(body.secretKey, 20_000)).trim()
  const issuer = optionalStr(body.issuer, 200)
  const accountName = str(body.accountName, 200) || str(body.account, 200)
  const label = (
    str(body.name, 200) ||
    issuer ||
    accountName ||
    'Authenticator'
  ).trim()
  const id = resolveId(body.id)
  const now = new Date().toISOString()
  const workspaceId = optionalStr(opts?.workspaceId ?? body.workspaceId, 100)
  if (workspaceId) {
    if (!(await canWriteWithWorkspaceKeychain(userId, workspaceId))) {
      throw new ApiError(403, 'You cannot write encrypted items in this workspace')
    }
    assertActorWorkspaceAllowed(opts?.actor, workspaceId)
  } else {
    assertActorPersonalAllowed(opts?.actor, userId)
  }

  const mek = await resolveMekForActor(userId, opts?.actor, {
    mek: opts?.mek,
    bodyMek: body.mek,
    allowProvision: Boolean(plainSecret),
    workspaceId,
    agentId: optionalStr(body.agentId, 100),
  })

  let workspaceKey: Awaited<ReturnType<WorkspaceObjectKeyResolver['resolveActiveObjectKey']>> = null
  if (plainSecret) {
    if (!mek) {
      throw await vaultWriteKeyError(userId, opts?.actor, 'create this authenticator')
    }
    if (workspaceId) {
      const keyResolver = createWorkspaceObjectKeyResolver()
      const scheme = await keyResolver.workspaceKeyScheme(workspaceId)
      if (scheme === 'wdek_v1') {
        workspaceKey = await keyResolver.resolveActiveObjectKey({
          userId,
          mek,
          workspaceId,
          objectId: id,
        })
        if (!workspaceKey) {
          throw new ApiError(
            403,
            'This workspace uses its own encryption key, but your workspace key envelope could not be unlocked. Make sure you have keychain access to this workspace, then retry.',
            'workspace_key_required',
          )
        }
      }
    }
    const { sealed, metadata } = await sealTotpPayload(
      {
        issuer,
        accountName: accountName || null,
        url: optionalStr(body.url, 2_000),
        secretKey: plainSecret.replace(/\s+/g, ''),
        algorithm: optionalStr(body.algorithm, 20) ?? 'SHA1',
        digits: totpOptionNumber(body.digits, 6),
        period: totpOptionNumber(body.period, 30),
      },
      workspaceKey ? workspaceKey.key : mek,
      undefined,
      workspaceKey
        ? {
            aad: workspaceKey.aads.dataAad,
            dekAad: workspaceKey.aads.dekAad,
            metadataPatch: workspaceKey.metadataPatch,
            extraMetadata: workspaceId
              ? { workspaceId, isWorkspace: true }
              : undefined,
          }
        : workspaceId
          ? { extraMetadata: { workspaceId, isWorkspace: true } }
          : undefined,
    )
    await db.insert(totpSecrets).values({
      id,
      userId,
      account: label,
      encryptedSecret: sealed.secretKey!,
      metadata,
      createdAt: now,
    })
  } else {
    const encryptedSecret = str(body.encryptedSecret, 20_000)
    if (!encryptedSecret) throw new ApiError(400, 'Missing encrypted secret')
    const providedMeta = parseJsonMeta(normalizedMetadata(body.metadata))
    const metadata = workspaceId
      ? JSON.stringify({
          ...providedMeta,
          workspaceId: providedMeta.workspaceId ?? workspaceId,
          isWorkspace: true,
        })
      : normalizedMetadata(body.metadata)
    await db.insert(totpSecrets).values({
      id,
      userId,
      account: label,
      encryptedSecret,
      metadata,
      createdAt: now,
    })
  }

  if (workspaceId) {
    await db.insert(workspaceObjects).values({
      id: ulid(),
      workspaceId,
      entityKind: 'totp',
      entityId: id,
      userId,
      createdAt: now,
    })
  }

  return apiGetTotp(userId, id, { mek, actor: opts?.actor, workspaceId })
}

export async function apiUpdateTotp(
  userId: string,
  id: string,
  body: Record<string, unknown>,
  opts?: {
    mek?: Uint8Array<ArrayBuffer> | null
    actor?: BearerAuth | null
    workspaceId?: string | null
  },
) {
  const rows = await db
    .select()
    .from(totpSecrets)
    .where(and(eq(totpSecrets.id, id), eq(totpSecrets.isTrashed, false)))
    .limit(1)
  const row = rows.at(0)
  if (!row) throw new ApiError(404, 'Authenticator not found')
  const workspaceContext = await ensureTotpWorkspaceAccess(userId, row)
  const resource = {
    type: 'totp',
    ownerId: row.userId,
    title: row.account,
    workspaceIds: workspaceContext.ids.length > 0 ? workspaceContext.ids : undefined,
  }
  if (opts?.actor) {
    const decision = await ensureObjectWrite(
      opts.actor,
      'totp',
      row.id,
      resource,
      'You do not have access to this authenticator',
    )
    if (row.userId !== userId && !decision.bound) {
      const link = await linkedTotpAccess(userId, row, 'write', workspaceContext)
      if (!link.allowedWorkspaceId && link.linkedMember) {
        throw new ApiError(403, 'This workspace does not grant encrypted write access')
      }
    }
  } else if (row.userId !== userId) {
    const link = await linkedTotpAccess(userId, row, 'write', workspaceContext)
    if (!link.allowedWorkspaceId) throw new ApiError(404, 'Authenticator not found')
  }

  const patch: Partial<typeof totpSecrets.$inferInsert> = {}
  const label = str(body.name, 200) || str(body.account, 200) || str(body.accountName, 200)
  if (label.trim()) patch.account = label.trim()

  const plainSecret = (str(body.secret, 20_000) || str(body.secretKey, 20_000)).trim()
  const existingMeta = parseJsonMeta(row.metadata)
  const existingKeyMeta = parseWorkspaceObjectKeyMeta(row.metadata)
  const effectiveWorkspaceId =
    opts?.workspaceId ?? workspaceContext.primary ?? existingKeyMeta?.workspaceId ?? null
  const boundCollaborator = actorHasActiveGrant(opts?.actor, 'totp', row.id)
  const mek =
    opts?.mek ||
    resolveMek(body.mek) ||
    (row.userId !== userId && !existingKeyMeta
      ? await resolveOwnerEscrowMek(
          opts?.actor,
          row.userId,
          boundCollaborator,
        )
      : await resolveMekForActor(userId, opts?.actor, {
          mek: opts?.mek,
          bodyMek: body.mek,
          allowProvision: Boolean(plainSecret),
          allowBoundCollaborator: boundCollaborator,
          workspaceId: effectiveWorkspaceId,
          agentId: optionalStr(body.agentId, 100),
        }))

  if (plainSecret) {
    if (!mek) {
      const preferOwnMek = row.userId === userId || Boolean(existingKeyMeta)
      if (!preferOwnMek) {
        throw new ApiError(403, LOCKED_SECRET_MESSAGE, 'owner_key_required')
      }
      throw await vaultWriteKeyError(userId, opts?.actor, 'update this authenticator', {
        allowBoundCollaborator: boundCollaborator,
      })
    }
    const keyResolver = createWorkspaceObjectKeyResolver()
    const existingKey = existingKeyMeta
      ? await keyResolver.resolveObjectKey({
          userId,
          mek,
          objectId: row.id,
          metadata: row.metadata,
        })
      : null
    if (existingKeyMeta && !existingKey) {
      throw new ApiError(
        403,
        'This workspace uses its own encryption key, but your workspace key envelope could not be unlocked. Make sure you have keychain access to this workspace, then retry.',
        'workspace_key_required',
      )
    }
    const existingSource = {
      issuer: metaString(existingMeta, 'issuer'),
      accountName: metaString(existingMeta, 'accountName'),
      url: metaString(existingMeta, 'url'),
      secretKey: row.encryptedSecret,
      dek: metaString(existingMeta, 'dek'),
    }
    const existingFields = existingKey
      ? await unsealFields(
          existingSource,
          TOTP_SEALED_FIELDS,
          existingKey.key,
          existingKey.aads.dataAad,
          existingKey.aads.dekAad,
        )
      : await unsealFields(
          existingSource,
          TOTP_SEALED_FIELDS,
          mek,
        )
    const nextIssuer = optionalStr(body.issuer, 200)
    const nextAccountName =
      optionalStr(body.accountName, 200) ?? optionalStr(body.account, 200)
    const nextUrl = optionalStr(body.url, 2_000)
    const unresolvedExisting = (
      [
        ['issuer', nextIssuer],
        ['accountName', nextAccountName],
        ['url', nextUrl],
      ] as const
    ).some(([field, override]) => {
      if (override) return false
      const raw = existingSource[field]
      const value = existingFields[field]
      return (
        typeof raw === 'string' &&
        raw.trim() &&
        looksEncrypted(raw) &&
        value === raw
      )
    })
    if (unresolvedExisting) {
      throw new ApiError(
        400,
        'Could not unlock the existing authenticator with this vault key',
        'mek_required',
      )
    }
    const { sealed, metadata } = await sealTotpPayload(
      {
        issuer: nextIssuer ?? existingFields.issuer,
        accountName: nextAccountName ?? existingFields.accountName,
        url: nextUrl ?? existingFields.url,
        secretKey: plainSecret.replace(/\s+/g, ''),
        algorithm: optionalStr(body.algorithm, 20) ?? (typeof existingMeta.algorithm === 'string' ? existingMeta.algorithm : 'SHA1'),
        digits: totpOptionNumber(body.digits, totpOptionNumber(existingMeta.digits, 6)),
        period: totpOptionNumber(body.period, totpOptionNumber(existingMeta.period, 30)),
      },
      existingKey ? existingKey.key : mek,
      metaString(existingMeta, 'dek'),
      existingKey
        ? {
            aad: existingKey.aads.dataAad,
            dekAad: existingKey.aads.dekAad,
            metadataPatch: existingKey.metadataPatch,
          }
        : undefined,
    )
    const freshMeta = parseJsonMeta(metadata)
    patch.encryptedSecret = sealed.secretKey!
    patch.metadata = JSON.stringify({ ...existingMeta, ...freshMeta })
  } else {
    if (body.encryptedSecret !== undefined) {
      const encryptedSecret = str(body.encryptedSecret, 20_000)
      if (!encryptedSecret) throw new ApiError(400, 'Missing encrypted secret')
      patch.encryptedSecret = encryptedSecret
    }
    if (body.metadata !== undefined) {
      const incomingMeta = parseJsonMeta(normalizedMetadata(body.metadata))
      patch.metadata = JSON.stringify({ ...existingMeta, ...incomingMeta })
    }
  }

  if (Object.keys(patch).length > 0) {
    await db
      .update(totpSecrets)
      .set(patch)
      .where(
        eq(totpSecrets.id, row.id),
      )
  }
  return apiGetTotp(userId, row.id, {
    mek,
    actor: opts?.actor,
    workspaceId: effectiveWorkspaceId,
  })
}

export async function apiDeleteTotp(
  userId: string,
  id: string,
  actor?: BearerAuth | null,
) {
  const rows = await db
    .select()
    .from(totpSecrets)
    .where(and(eq(totpSecrets.id, id), eq(totpSecrets.isTrashed, false)))
    .limit(1)
  const row = rows.at(0)
  if (!row) throw new ApiError(404, 'Authenticator not found')
  const workspaceContext = await ensureTotpWorkspaceAccess(userId, row)
  const resource = {
    type: 'totp',
    ownerId: row.userId,
    title: row.account,
    workspaceIds: workspaceContext.ids.length > 0 ? workspaceContext.ids : undefined,
  }
  if (actor) {
    const decision = await ensureObjectWrite(
      actor,
      'totp',
      row.id,
      resource,
      'You do not have access to this authenticator',
    )
    if (row.userId !== userId && !decision.bound) {
      const link = await linkedTotpAccess(userId, row, 'write', workspaceContext)
      if (!link.allowedWorkspaceId && link.linkedMember) {
        throw new ApiError(403, 'This workspace does not grant encrypted write access')
      }
    }
  } else if (row.userId !== userId) {
    const link = await linkedTotpAccess(userId, row, 'write', workspaceContext)
    if (!link.allowedWorkspaceId) throw new ApiError(404, 'Authenticator not found')
  }
  const now = new Date().toISOString()
  await db
    .update(totpSecrets)
    .set({ isTrashed: true, deletedAt: now })
    .where(
      eq(totpSecrets.id, row.id),
    )
  return { id: row.id, deleted: true, trashed: true, success: true }
}

type VaultReadOptions = {
  mek?: Uint8Array<ArrayBuffer> | null
  sealed?: boolean
  format?: string | null
  pure?: boolean
  actor?: BearerAuth | null
  workspaceId?: string | null
  managedResolved?: boolean
  keyResolver?: WorkspaceObjectKeyResolver
  workspaceContext?: ObjectWorkspaceContextLike
}

function envKeyFromTitle(title: string): string {
  const base = title
    .toUpperCase()
    .replace(/[^A-Z0-9_]/g, '_')
    .replace(/^_+|_+$/g, '')
  return base || 'SECRET'
}

function formatEnvLine(key: string, val: string): string {
  let cleanVal = val
  if (
    (cleanVal.includes(' ') ||
      cleanVal.includes('\n') ||
      cleanVal.includes('#') ||
      cleanVal.includes('=')) &&
    !(
      (cleanVal.startsWith('"') && cleanVal.endsWith('"')) ||
      (cleanVal.startsWith("'") && cleanVal.endsWith("'"))
    )
  ) {
    cleanVal = `"${cleanVal.replace(/"/g, '\\"')}"`
  }
  return `${key}=${cleanVal}`
}

function formatSecretEnv(
  unsealed: Record<string, string | null>,
  opts: { pure?: boolean; fallbackTitle: string },
): string | null {
  const lines: string[] = []

  if (unsealed.customFields) {
    let parsedOk = false
    let parsed: unknown = unsealed.customFields
    try {
      parsed = JSON.parse(unsealed.customFields)
      parsedOk = true
    } catch {
      parsedOk = false
    }
    if (parsedOk && Array.isArray(parsed)) {
      for (const entry of parsed) {
        if (!entry || typeof entry !== 'object') continue
        const record = entry as Record<string, unknown>
        const key = String(record.label || record.key || record.name || '').trim()
        const val = String(record.value ?? '')
        if (key) lines.push(formatEnvLine(key, val))
      }
    } else if (parsedOk && parsed && typeof parsed === 'object') {
      for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
        if (key.trim()) lines.push(formatEnvLine(key.trim(), String(value ?? '')))
      }
    } else if (!parsedOk && unsealed.customFields.trim()) {
      const raw = unsealed.customFields
      if (/(^|\n)\s*(?:#|export\s+)?[A-Za-z_][A-Za-z0-9_]*\s*=/.test(raw)) {
        return raw
      }
    }
  }

  if (unsealed.notes) {
    for (const line of unsealed.notes.split(/\r?\n/)) {
      const trimmed = line.trim()
      if (!trimmed || trimmed.startsWith('#')) continue
      const match = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(trimmed)
      if (!match) continue
      const key = match[1]
      let value = match[2]
      if (
        (value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))
      ) {
        value = value.slice(1, -1)
      }
      lines.push(formatEnvLine(key, value))
    }
  }

  if (lines.length === 0 && unsealed.password) {
    const key = envKeyFromTitle(opts.fallbackTitle)
    lines.push(formatEnvLine(key, String(unsealed.password)))
  }

  return lines.length > 0 ? lines.join('\n') : null
}

function isEnvNamesFormat(format?: string | null): boolean {
  const normalized = (format ?? '').trim().toLowerCase()
  return (
    normalized === 'names' ||
    normalized === 'names-only' ||
    normalized === 'names_only' ||
    normalized === 'env-names' ||
    normalized === 'env-names-only' ||
    normalized === 'keys'
  )
}

function extractEnvKeys(
  unsealed: Record<string, string | null>,
  opts: { fallbackTitle: string },
): string[] {
  const keys: string[] = []
  const seen = new Set<string>()
  const push = (raw: string) => {
    const key = raw.trim()
    if (!key || key === 'SECRETS_ID' || key.startsWith('#') || seen.has(key)) return
    seen.add(key)
    keys.push(key)
  }

  if (unsealed.customFields) {
    let parsedOk = false
    let parsed: unknown = unsealed.customFields
    try {
      parsed = JSON.parse(unsealed.customFields)
      parsedOk = true
    } catch {
      parsedOk = false
    }
    if (parsedOk && Array.isArray(parsed)) {
      for (const entry of parsed) {
        if (!entry || typeof entry !== 'object') continue
        const record = entry as Record<string, unknown>
        push(String(record.label || record.key || record.name || ''))
      }
    } else if (parsedOk && parsed && typeof parsed === 'object') {
      for (const key of Object.keys(parsed)) push(key)
    } else if (!parsedOk && unsealed.customFields.trim()) {
      for (const line of unsealed.customFields.split(/\r?\n/)) {
        const trimmed = line.trim()
        if (!trimmed || trimmed.startsWith('#')) continue
        const match = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=/.exec(trimmed)
        if (match) push(match[1])
      }
    }
  }

  if (unsealed.notes) {
    for (const line of unsealed.notes.split(/\r?\n/)) {
      const trimmed = line.trim()
      if (!trimmed || trimmed.startsWith('#')) continue
      const match = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=/.exec(trimmed)
      if (match) push(match[1])
    }
  }

  if (keys.length === 0 && unsealed.password) {
    push(envKeyFromTitle(opts.fallbackTitle))
  }

  return keys
}

function encodeEnvNamesText(names: string[]): string {
  return names.map((key) => `${key}=`).join('\n')
}

function namesOnlyView(
  base: ReturnType<typeof vaultViewBase>,
  ctx: VaultFieldContext,
  opts: { fallbackName: string; extra: Record<string, unknown> },
) {
  const name = opts.fallbackName
  const names = ctx.hasPlaintext ? extractEnvKeys(ctx.unsealed, { fallbackTitle: name }) : []
  return {
    ...base,
    name,
    isEnv: Boolean(
      base.isEnv ||
        base.itemType === 'env' ||
        base.itemType === 'environment' ||
        names.length > 0,
    ),
    hasSecret: !!(ctx.fields.password || ctx.fields.cardNumber),
    format: 'names' as const,
    names,
    keys: names,
    envNames: names,
    envText: encodeEnvNamesText(names),
    keyUsed: ctx.keyUsed || ctx.ownerEscrow,
    locked: !ctx.hasPlaintext,
    ...opts.extra,
  }
}

function isLockedForVaultRead(
  _row: typeof vaultItems.$inferSelect,
  _viewerId: string,
  ctx: VaultFieldContext,
): boolean {
  if (ctx.keyUsed || ctx.ownerEscrow || ctx.hasPlaintext) return false
  return VAULT_ENCRYPTED_FIELDS.some((field) => {
    const raw = ctx.fields[field]
    if (typeof raw !== 'string' || !looksEncrypted(raw)) return false
    const unsealedValue = ctx.unsealed[field]
    return typeof unsealedValue !== 'string' || unsealedValue === raw
  })
}

function vaultRowFields(row: typeof vaultItems.$inferSelect): Record<string, string | null> {
  const meta = parseJsonMeta(row.metadata)
  const isV2 = Number(row.storageVersion) >= 2
  const nonEmpty = (value: string | null | undefined): string | null =>
    typeof value === 'string' && value.length > 0 ? value : null
  const pick = (key: string, column: string | null): string | null =>
    nonEmpty(isV2 ? column : metaString(meta, key))
  return {
    name: isV2 ? row.title : metaString(meta, 'name') || row.title,
    username: pick('username', row.username),
    password: isV2
      ? nonEmpty(row.password)
      : nonEmpty(metaString(meta, 'password') || row.encryptedData),
    url: pick('url', row.url),
    notes: pick('notes', row.notes),
    customFields: pick('customFields', row.customFields),
    cardNumber: pick('cardNumber', row.cardNumber),
    cardholderName: pick('cardholderName', row.cardholderName),
    cardExpiry: pick('cardExpiry', row.cardExpiry),
    cardCVV: pick('cardCVV', row.cardCVV),
    cardPIN: pick('cardPIN', row.cardPIN),
    dek: metaString(meta, 'dek'),
  }
}

function vaultViewBase(
  row: typeof vaultItems.$inferSelect,
  workspaceContext?: ObjectWorkspaceContextLike,
) {
  const meta = parseJsonMeta(row.metadata)
  const effectiveWorkspaceId = row.workspaceId ?? workspaceContext?.primary ?? null
  return {
    id: row.id,
    userId: row.userId,
    itemType: metaString(meta, 'itemType') ?? (row.type || 'login'),
    storageVersion: Number(row.storageVersion) >= 2 ? 2 : 1,
    folderId: metaString(meta, 'folderId'),
    isFavorite: meta.isFavorite === true,
    isPinned: meta.isPinned === true,
    isEnv: meta.isEnv === true,
    isWorkspace: Boolean(
      row.isWorkspace || effectiveWorkspaceId || (workspaceContext?.ids.length ?? 0) > 0,
    ),
    projectId: effectiveWorkspaceId,
    tags: Array.isArray(meta.tags) ? meta.tags.filter((tag) => typeof tag === 'string') : [],
    updatedAt: row.updatedAt,
    createdAt: row.createdAt,
  }
}

const VAULT_SECRET_FIELDS = VAULT_ENCRYPTED_FIELDS.filter((field) => field !== 'name')

function hasPlaintextVaultSecret(
  unsealed: Record<string, string | null>,
  fields: Record<string, string | null>,
): boolean {
  return VAULT_SECRET_FIELDS.some((field) => {
    const value = unsealed[field]
    if (typeof value !== 'string' || !value.trim()) return false
    const original = fields[field]
    if (typeof original === 'string' && original !== value) return true
    return !looksEncrypted(value)
  })
}

type VaultFieldContext = {
  fields: Record<string, string | null>
  unsealed: Record<string, string | null>
  keyUsed: boolean
  ownerEscrow: boolean
  hasPlaintext: boolean
}

async function resolveVaultFieldContext(
  row: typeof vaultItems.$inferSelect,
  viewerId: string,
  opts?: VaultReadOptions,
): Promise<VaultFieldContext> {
  const fields = vaultRowFields(row)
  if (opts?.sealed) {
    return { fields, unsealed: {}, keyUsed: false, ownerEscrow: false, hasPlaintext: false }
  }
  const workspaceContext =
    opts?.workspaceContext ?? (await resolveObjectWorkspaceContext('vault', row))

  let mek = opts?.mek ?? null
  if (!mek && !opts?.managedResolved) {
    mek = await resolveMekForActor(viewerId, opts?.actor, {
      allowProvision: false,
      allowBoundCollaborator: actorHasActiveGrant(opts?.actor, 'vault', row.id),
      workspaceId: opts?.workspaceId ?? workspaceContext.primary ?? row.workspaceId ?? null,
    })
  }

  let unsealed: Record<string, string | null> = {}
  let keyUsed = false
  const keyMeta = parseWorkspaceObjectKeyMeta(row.metadata)
  if (mek) {
    let resolvedKey = null
    if (keyMeta) {
      const resolver = opts?.keyResolver ?? createWorkspaceObjectKeyResolver()
      resolvedKey = await resolver.resolveObjectKey({
        userId: viewerId,
        mek,
        objectId: row.id,
        metadata: row.metadata,
      })
    }
    unsealed = resolvedKey
      ? await unsealFields(
          fields,
          VAULT_ENCRYPTED_FIELDS,
          resolvedKey.key,
          resolvedKey.aads.dataAad,
          resolvedKey.aads.dekAad,
        )
      : await unsealFields(fields, VAULT_ENCRYPTED_FIELDS, mek)
    keyUsed = hasPlaintextVaultSecret(unsealed, fields)
  }
  const hasPlaintext = hasPlaintextVaultSecret(unsealed, fields)
  let ownerEscrow = false

  const meta = parseJsonMeta(row.metadata)
  const publicRead =
    meta.isPublic === true || meta.isGuest === true || meta.isShared === true
  if (!publicRead && row.userId !== viewerId && !hasPlaintext && !keyMeta) {
    const keychainIds =
      workspaceContext.ids.length > 0 ? new Set(await workspaceKeychainIds(viewerId)) : null
    const viewerCanReadWorkspace =
      workspaceContext.ids.length === 0 ||
      workspaceContext.ids.some((id) => keychainIds?.has(id))
    if (viewerCanReadWorkspace) {
      const escrow = await resolveOwnerEscrowMek(
        opts?.actor,
        row.userId,
        actorHasActiveGrant(opts?.actor, 'vault', row.id),
      )
      if (escrow) {
        const viaEscrow = await unsealFields(fields, VAULT_ENCRYPTED_FIELDS, escrow)
        ownerEscrow = hasPlaintextVaultSecret(viaEscrow, fields)
        if (ownerEscrow) {
          return { fields, unsealed: viaEscrow, keyUsed, ownerEscrow: true, hasPlaintext: true }
        }
      }
    }
  }

  return { fields, unsealed, keyUsed, ownerEscrow, hasPlaintext }
}

function buildVaultView(
  row: typeof vaultItems.$inferSelect,
  ctx: VaultFieldContext,
  opts?: VaultReadOptions,
  workspaceContext?: ObjectWorkspaceContextLike,
) {
  const base = vaultViewBase(row, workspaceContext)
  const fields = ctx.fields

  if (opts?.sealed) {
    const sealed: Record<string, string | null> = {}
    for (const field of VAULT_ENCRYPTED_FIELDS) {
      const value = fields[field]
      sealed[field] = typeof value === 'string' && value.trim() ? value : null
    }
    return {
      ...base,
      name: 'Protected Secret',
      username: null,
      url: null,
      hasSecret: !!(fields.password || fields.cardNumber),
      sealed,
      keyUsed: false,
    }
  }

  if (ctx.hasPlaintext) {
    const unsealed = ctx.unsealed
    const name = unsealed.name || row.title || 'Untitled'
    return {
      ...base,
      name,
      username: unsealed.username ?? null,
      url: unsealed.url ?? null,
      hasSecret: !!(unsealed.password || unsealed.cardNumber),
      envText: formatSecretEnv(unsealed, { pure: opts?.pure, fallbackTitle: name }),
      keyUsed: ctx.keyUsed || ctx.ownerEscrow,
      ...(unsealed.password ? { secret: unsealed.password, password: unsealed.password } : {}),
      ...(unsealed.notes ? { notes: unsealed.notes } : {}),
      ...(unsealed.customFields ? { customFields: unsealed.customFields } : {}),
      ...(unsealed.cardNumber ? { cardNumber: unsealed.cardNumber } : {}),
      ...(unsealed.cardholderName ? { cardholderName: unsealed.cardholderName } : {}),
      ...(unsealed.cardExpiry ? { cardExpiry: unsealed.cardExpiry } : {}),
      ...(unsealed.cardCVV ? { cardCVV: unsealed.cardCVV } : {}),
      ...(unsealed.cardPIN ? { cardPIN: unsealed.cardPIN } : {}),
    }
  }

  const unsealedName =
    typeof ctx.unsealed.name === 'string' && !looksEncrypted(ctx.unsealed.name)
      ? ctx.unsealed.name
      : null
  return {
    ...base,
    name:
      unsealedName ||
      (looksEncrypted(row.title) ? 'Protected Secret' : row.title || 'Untitled'),
    username: null,
    url: null,
    hasSecret: !!(fields.password || fields.cardNumber),
    envText: null,
    keyUsed: ctx.keyUsed || ctx.ownerEscrow,
  }
}

async function vaultScope(userId: string) {
  const [wsIds, personal] = await Promise.all([
    workspaceKeychainIds(userId),
    getPersonalWorkspaceGrants(userId),
  ])
  const personalOwners = personal.keychainOwnerIds.filter((id) => id !== userId)
  const linkedIds =
    wsIds.length > 0
      ? (
          await db
            .select({ entityId: workspaceObjects.entityId })
            .from(workspaceObjects)
            .where(
              and(
                inArray(workspaceObjects.workspaceId, wsIds),
                inArray(workspaceObjects.entityKind, ['credential', 'secret', 'vault']),
              ),
            )
            .limit(2000)
        ).map((row) => row.entityId)
      : []
  const parts = [eq(vaultItems.userId, userId)]
  if (wsIds.length > 0) {
    parts.push(inArray(vaultItems.workspaceId, wsIds))
    for (const workspaceId of wsIds) {
      parts.push(like(vaultItems.metadata, `%${workspaceId}%`))
    }
  }
  if (linkedIds.length > 0) parts.push(inArray(vaultItems.id, linkedIds))
  if (personalOwners.length > 0) {
    parts.push(and(isNull(vaultItems.workspaceId), inArray(vaultItems.userId, personalOwners))!)
  }
  return or(...parts)
}

async function loadVaultItem(
  userId: string,
  id: string,
  actor?: BearerAuth | null,
  requireWrite = false,
) {
  const rows = await db
    .select()
    .from(vaultItems)
    .where(and(eq(vaultItems.id, id), eq(vaultItems.isTrashed, false)))
    .limit(1)
  const row = rows.at(0)
  if (!row) throw new ApiError(404, 'Vault item not found')
  const workspaceContext = await resolveObjectWorkspaceContext('vault', row)
  if (actor) {
    const resource = {
      type: 'vault',
      ownerId: row.userId,
      title: row.title,
      workspaceIds: workspaceContext.ids.length > 0 ? workspaceContext.ids : undefined,
    }
    if (requireWrite) {
      await ensureObjectWrite(actor, 'vault', row.id, resource, 'You cannot edit this workspace item')
    } else {
      await ensureObjectRead(actor, 'vault', row.id, resource, 'Vault item not found')
    }
  }
  if (workspaceContext.ids.length > 0) {
    const capabilities = await getWorkspaceCapabilities(userId)
    const keychainIds = new Set(capabilities.keychainIds)
    if (!workspaceContext.ids.some((workspaceId) => keychainIds.has(workspaceId))) {
      throw new ApiError(404, 'Vault item not found')
    }
    if (requireWrite) {
      const writeIds = new Set(capabilities.writeIds)
      const writable = workspaceContext.ids.some(
        (workspaceId) => keychainIds.has(workspaceId) && writeIds.has(workspaceId),
      )
      if (!writable) throw new ApiError(403, 'You cannot edit this workspace item')
    }
  } else if (row.userId !== userId && !actor) {
    throw new ApiError(
      requireWrite ? 403 : 404,
      requireWrite ? 'You cannot edit this vault item' : 'Vault item not found',
    )
  }
  return { row, workspaceContext }
}

export async function apiListVaultItems(
  userId: string,
  options: {
    limit?: number
    workspaceId?: string | null
    mek?: Uint8Array<ArrayBuffer> | null
    sealed?: boolean
    format?: string | null
    pure?: boolean
    actor?: BearerAuth | null
  } = {},
) {
  const scope = await vaultScope(userId)
  const [personal, keychainWsIds] = await Promise.all([
    getPersonalWorkspaceGrants(userId),
    workspaceKeychainIds(userId),
  ])
  const keychainIds = new Set(keychainWsIds)
  const filters = [scope, eq(vaultItems.isTrashed, false)]
  if (options.workspaceId) {
    const targetWorkspaceId = options.workspaceId
    assertActorWorkspaceAllowed(options.actor, targetWorkspaceId)
    const personalWorkspace = personal.keychainOwnerIds.includes(targetWorkspaceId)
    const linkedIds = (
      await db
        .select({ entityId: workspaceObjects.entityId })
        .from(workspaceObjects)
        .where(
          and(
            eq(workspaceObjects.workspaceId, targetWorkspaceId),
            inArray(workspaceObjects.entityKind, ['credential', 'secret', 'vault']),
          ),
        )
        .limit(2000)
    ).map((row) => row.entityId)
    const workspaceParts = [
      eq(vaultItems.workspaceId, targetWorkspaceId),
      like(vaultItems.metadata, `%${targetWorkspaceId}%`),
    ]
    if (linkedIds.length > 0) workspaceParts.push(inArray(vaultItems.id, linkedIds))
    if (personalWorkspace) {
      workspaceParts.push(
        and(isNull(vaultItems.workspaceId), eq(vaultItems.userId, targetWorkspaceId))!,
      )
    }
    filters.push(or(...workspaceParts))
  }
  const requestedLimit = Math.min(200, Math.max(1, options.limit ?? 50))
  const rawRows = await db
    .select()
    .from(vaultItems)
    .where(and(...filters))
    .orderBy(desc(vaultItems.updatedAt))
    .limit(200)
  const linksByRow = await loadWorkspaceLinksForEntities(
    'vault',
    rawRows.map((row) => row.id),
  )
  const rows = rawRows
    .map((row) => ({
      row,
      workspaceContext: objectWorkspaceContextFromRow(row, linksByRow.get(row.id) ?? []),
    }))
    .filter(({ row, workspaceContext }) => {
      if (
        workspaceContext.ids.length > 0 &&
        !workspaceContext.ids.some((id) => keychainIds.has(id))
      ) {
        return false
      }
      if (options.workspaceId) {
        if (workspaceContext.ids.includes(options.workspaceId)) return true
        return (
          personal.keychainOwnerIds.includes(options.workspaceId) &&
          row.userId === options.workspaceId &&
          workspaceContext.ids.length === 0
        )
      }
      if (oauthActorAllowedWorkspaceIds(options.actor) && workspaceContext.ids.length > 0) {
        return workspaceContext.ids.some((id) => oauthActorAllowsWorkspace(options.actor, id))
      }
      if (workspaceContext.ids.length === 0) {
        return oauthActorAllowsWorkspace(options.actor, row.userId)
      }
      return true
    })
    .slice(0, requestedLimit)
  const keyResolver = createWorkspaceObjectKeyResolver()
  const viewOpts: VaultReadOptions = {
    ...options,
    mek: options.sealed ? null : (options.mek ?? null),
    managedResolved: false,
    keyResolver,
  }
  return Promise.all(
    rows.map(async ({ row, workspaceContext }) => {
      const rowOpts: VaultReadOptions = { ...viewOpts, workspaceContext }
      const ctx = await resolveVaultFieldContext(row, userId, rowOpts)
      if (isEnvNamesFormat(options.format)) {
        const base = vaultViewBase(row, workspaceContext)
        const fallbackName = ctx.hasPlaintext
          ? ctx.unsealed.name || row.title || 'Untitled'
          : row.title || 'Untitled'
        return namesOnlyView(base, ctx, {
          fallbackName,
          extra: { itemType: base.itemType },
        })
      }
      return buildVaultView(row, ctx, rowOpts, workspaceContext)
    }),
  )
}

export async function apiGetVaultItem(
  userId: string,
  id: string,
  opts?: VaultReadOptions,
) {
  const { row, workspaceContext } = await loadVaultItem(userId, id, opts?.actor)
  const effectiveWorkspaceId =
    opts?.workspaceId ?? workspaceContext.primary ?? row.workspaceId ?? null
  const keyResolver = opts?.keyResolver ?? createWorkspaceObjectKeyResolver()
  const mek = opts?.sealed
    ? null
    : (opts?.mek ??
      (await resolveMekForActor(userId, opts?.actor, {
        allowProvision: false,
        allowBoundCollaborator: actorHasActiveGrant(opts?.actor, 'vault', row.id),
        workspaceId: effectiveWorkspaceId,
      })))
  const viewOpts: VaultReadOptions = {
    ...opts,
    mek,
    managedResolved: true,
    keyResolver,
    workspaceContext,
  }
  const ctx = await resolveVaultFieldContext(row, userId, viewOpts)
  const shaped = buildVaultView(row, ctx, viewOpts, workspaceContext)
  const envText = ctx.hasPlaintext
    ? formatSecretEnv(ctx.unsealed, { pure: opts?.pure, fallbackTitle: shaped.name })
    : null
  const keyUsed = ctx.keyUsed || ctx.ownerEscrow

  if (isEnvNamesFormat(opts?.format)) {
    if (isLockedForVaultRead(row, userId, ctx)) {
      throw new ApiError(403, LOCKED_SECRET_MESSAGE, 'owner_key_required')
    }
    const base = vaultViewBase(row, workspaceContext)
    const fallbackName = ctx.hasPlaintext
      ? ctx.unsealed.name || row.title || 'Untitled'
      : shaped.name
    return namesOnlyView(base, ctx, {
      fallbackName,
      extra: {
        itemType: shaped.itemType,
        isWorkspace: base.isWorkspace,
        projectId: base.projectId,
        locked: false,
        keyUsed,
      },
    })
  }

  if (opts?.format === 'env' || opts?.format === 'dotenv') {
    if (isLockedForVaultRead(row, userId, ctx)) {
      throw new ApiError(403, LOCKED_SECRET_MESSAGE, 'owner_key_required')
    }
    return {
      ...shaped,
      format: 'env',
      envText: envText ?? '',
      keyUsed,
    }
  }

  return {
    ...shaped,
    envText: envText ?? ('envText' in shaped ? shaped.envText : null),
    keyUsed,
  }
}

export async function apiGetPublicVaultItem(
  idOrShareUrl: string,
  opts: { shareKey?: string | null; format?: string | null; pure?: boolean } = {},
) {
  let cleanId = idOrShareUrl.trim()
  let shareKey = opts.shareKey?.trim() || null

  if (cleanId.includes('#')) {
    const [rawId, rawKey] = cleanId.split('#')
    cleanId = rawId
    if (rawKey && !shareKey) shareKey = rawKey
  } else if (cleanId.includes('/') && !cleanId.startsWith('http')) {
    const [rawId, rawKey] = cleanId.split('/')
    cleanId = rawId
    if (rawKey && !shareKey) shareKey = rawKey
  }

  const rows = await db
    .select()
    .from(vaultItems)
    .where(and(eq(vaultItems.id, cleanId), eq(vaultItems.isTrashed, false)))
    .limit(1)
  const row = rows.at(0)
  if (!row) throw new ApiError(404, 'Public secret not found or is not shared publicly')
  const meta = parseJsonMeta(row.metadata)
  const shared =
    meta.isPublic === true || meta.isGuest === true || meta.isShared === true
  if (!shared) throw new ApiError(404, 'Public secret not found or is not shared publicly')
  const suspension = await getPublicVaultSuspensionState(row.id)
  if (suspension.suspended) {
    throw new ApiError(
      410,
      'This shared item was suspended after reports from multiple unrelated visitors.',
      'public_item_suspended',
    )
  }

  const itemType = metaString(meta, 'itemType') ?? (row.type || 'login')
  const fields = vaultRowFields(row)

  if (!shareKey) {
    if (isEnvNamesFormat(opts.format)) {
      throw new ApiError(403, 'Share key is required to list variable names', 'share_key_required')
    }
    const sealed: Record<string, string | null> = {}
    for (const field of VAULT_ENCRYPTED_FIELDS) {
      const value = fields[field]
      sealed[field] = typeof value === 'string' && value.trim() ? value : null
    }
    return {
      id: row.id,
      name: 'Protected Secret',
      itemType,
      isPublic: true,
      hasSecret: !!(fields.password || fields.cardNumber),
      sealed,
      envText: null,
      keyUsed: false,
    }
  }

  let keyBytes: Uint8Array<ArrayBuffer>
  try {
    keyBytes = parseKeyToBytes(shareKey)
  } catch {
    throw new ApiError(400, 'Invalid share key')
  }
  if (keyBytes.length !== 32) throw new ApiError(400, 'Invalid share key')
  const workspaceMeta = parseWorkspaceObjectKeyMeta(row.metadata)
  const dataAad = workspaceMeta
    ? workspaceObjectAadsForMeta(workspaceMeta, row.id).dataAad
    : undefined
  const unsealed = await unsealFields(fields, VAULT_ENCRYPTED_FIELDS, keyBytes, dataAad)
  const name = unsealed.name || row.title || 'Shared secret'
  if (isEnvNamesFormat(opts.format)) {
    const names = extractEnvKeys(unsealed, { fallbackTitle: name })
    return {
      id: row.id,
      name,
      itemType,
      isPublic: true,
      isEnv: itemType === 'env' || itemType === 'environment' || names.length > 0,
      hasSecret: !!(unsealed.password || unsealed.cardNumber),
      format: 'names' as const,
      names,
      keys: names,
      envNames: names,
      envText: encodeEnvNamesText(names),
      keyUsed: true,
      locked: false,
    }
  }
  return {
    id: row.id,
    name,
    itemType,
    username: unsealed.username,
    url: unsealed.url,
    hasSecret: !!(unsealed.password || unsealed.cardNumber),
    ...(unsealed.password ? { secret: unsealed.password, password: unsealed.password } : {}),
    ...(unsealed.notes ? { notes: unsealed.notes } : {}),
    ...(unsealed.customFields ? { customFields: unsealed.customFields } : {}),
    ...(unsealed.cardNumber ? { cardNumber: unsealed.cardNumber } : {}),
    ...(unsealed.cardholderName ? { cardholderName: unsealed.cardholderName } : {}),
    ...(unsealed.cardExpiry ? { cardExpiry: unsealed.cardExpiry } : {}),
    ...(unsealed.cardCVV ? { cardCVV: unsealed.cardCVV } : {}),
    ...(unsealed.cardPIN ? { cardPIN: unsealed.cardPIN } : {}),
    isPublic: true,
    format: opts.format ?? null,
    envText: formatSecretEnv(unsealed, { pure: opts.pure, fallbackTitle: name }),
    keyUsed: true,
  }
}

function vaultString(value: unknown): string | null {
  if (value === null || value === undefined) return null
  if (typeof value === 'object') return JSON.stringify(value)
  const text = String(value)
  return text
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

const SECRET_GENERATE_MARKERS = new Set([
  '$generate',
  '{{generate}}',
  '{generate}',
  '__generate__',
  '<generate>',
])

function isSecretGenerateMarker(value: unknown): boolean {
  return (
    typeof value === 'string' &&
    SECRET_GENERATE_MARKERS.has(value.trim().toLowerCase())
  )
}

function secretGenerateDirective(
  raw: unknown,
  allowStringMarker = true,
): { requested: boolean; spec: SecretGenerateSpec } {
  if (raw === true) return { requested: true, spec: {} }
  if (allowStringMarker && isSecretGenerateMarker(raw)) {
    return { requested: true, spec: {} }
  }
  if (!isPlainRecord(raw)) return { requested: false, spec: {} }
  const marker = raw.generate ?? raw.$generate ?? raw.__generate
  if (marker === undefined || marker === false) return { requested: false, spec: {} }
  if (isPlainRecord(marker)) {
    return { requested: true, spec: marker }
  }
  const {
    generate: _generate,
    $generate: _dollarGenerate,
    __generate: _dunderGenerate,
    label: _label,
    key: _key,
    name: _name,
    ...rest
  } = raw
  return { requested: true, spec: rest }
}

function generateFieldsSpec(raw: unknown): SecretGenerateSpec | null {
  if (raw === false || raw === null || raw === undefined) return null
  if (raw === true || isSecretGenerateMarker(raw)) return {}
  if (!isPlainRecord(raw)) return null
  const directive = secretGenerateDirective(raw)
  if (directive.requested) return directive.spec
  return raw
}

function applyCustomFieldGeneration(
  raw: unknown,
  generateFields: Record<string, SecretGenerateSpec>,
): unknown {
  if (raw === undefined || raw === null || raw === '') {
    if (Object.keys(generateFields).length === 0) return raw
    const generated: Record<string, string> = {}
    for (const [field, spec] of Object.entries(generateFields)) {
      generated[field] = generateSecret(spec)
    }
    return generated
  }

  if (typeof raw === 'string') {
    const trimmed = raw.trim()
    if (!trimmed) {
      if (Object.keys(generateFields).length === 0) return raw
      const generated: Record<string, string> = {}
      for (const [field, spec] of Object.entries(generateFields)) {
        generated[field] = generateSecret(spec)
      }
      return JSON.stringify(generated)
    }
    try {
      const parsed: unknown = JSON.parse(trimmed)
      if (Array.isArray(parsed) || isPlainRecord(parsed)) {
        return JSON.stringify(applyCustomFieldGeneration(parsed, generateFields))
      }
    } catch {
      // Treat non-JSON customFields as env-style lines.
    }
    const pending = new Map(Object.entries(generateFields))
    let changed = false
    const lines = raw.split(/\r?\n/).map((line) => {
      const match = /^(\s*(?:export\s+)?)([A-Za-z_][A-Za-z0-9_]*)(\s*=\s*)(.*)$/.exec(line)
      if (!match) return line
      const [, lead, key, equals, value] = match
      let spec: SecretGenerateSpec | null = null
      if (isSecretGenerateMarker(value.trim())) {
        spec = {}
      } else if (pending.has(key)) {
        spec = pending.get(key) ?? {}
        pending.delete(key)
      }
      if (!spec) return line
      changed = true
      return `${lead}${key}${equals}${generateSecret(spec)}`
    })
    for (const [field, spec] of pending) {
      lines.push(`${field}=${generateSecret(spec)}`)
      changed = true
    }
    return changed ? lines.join('\n') : raw
  }

  if (Array.isArray(raw)) {
    const pending = new Map(Object.entries(generateFields))
    const output = raw.map((entry) => {
      if (!isPlainRecord(entry)) return entry
      const label = str(entry.label ?? entry.key ?? entry.name, 200).trim()
      let spec: SecretGenerateSpec | null = null
      const entryDirective = secretGenerateDirective(entry)
      if (entryDirective.requested) spec = entryDirective.spec
      if (!spec) {
        const valueDirective = secretGenerateDirective(entry.value)
        if (valueDirective.requested) spec = valueDirective.spec
      }
      if (label) {
        if (!spec && pending.has(label)) spec = pending.get(label) ?? null
        if (pending.has(label)) pending.delete(label)
      }
      if (!spec) return entry
      return { ...entry, value: generateSecret(spec) }
    })
    for (const [field, spec] of pending) {
      output.push({ label: field, value: generateSecret(spec) })
    }
    return output
  }

  if (isPlainRecord(raw)) {
    const pending = new Map(Object.entries(generateFields))
    const output: Record<string, unknown> = {}
    for (const [field, value] of Object.entries(raw)) {
      let spec: SecretGenerateSpec | null = null
      const directive = secretGenerateDirective(value)
      if (directive.requested) spec = directive.spec
      if (pending.has(field)) {
        if (!spec) spec = pending.get(field) ?? null
        pending.delete(field)
      }
      output[field] = spec ? generateSecret(spec) : value
    }
    for (const [field, spec] of pending) {
      output[field] = generateSecret(spec)
    }
    return output
  }

  return raw
}

function prepareVaultBody(rawBody: Record<string, unknown>): {
  body: Record<string, unknown>
  generatedCustomFieldsRequested: boolean
} {
  try {
    const body: Record<string, unknown> = { ...rawBody }
    const generateFields = isPlainRecord(body.generateFields) ? body.generateFields : {}
    const passwordSpecs: SecretGenerateSpec[] = []
    const considerPasswordSpec = (spec: SecretGenerateSpec | null) => {
      if (spec && passwordSpecs.length === 0) passwordSpecs.push(spec)
    }

    if (body.encrypted_data == null && body.encryptedData == null) {
      const rawPassword = body.password ?? body.secret
      const directive = secretGenerateDirective(rawPassword, false)
      if (directive.requested) considerPasswordSpec(directive.spec)
      if (body.generatePassword !== undefined && body.generatePassword !== false) {
        considerPasswordSpec(generateFieldsSpec(body.generatePassword))
      }
      for (const key of ['password', 'secret']) {
        if (Object.prototype.hasOwnProperty.call(generateFields, key)) {
          considerPasswordSpec(generateFieldsSpec(generateFields[key]))
        }
      }
      const passwordSpec = passwordSpecs.at(0)
      if (passwordSpec) {
        const generated = generateSecret(passwordSpec)
        body.password = generated
        body.secret = generated
      }
    }

    const customSpecs: Record<string, SecretGenerateSpec> = {}
    for (const [field, value] of Object.entries(generateFields)) {
      if (field === 'password' || field === 'secret') continue
      const spec = generateFieldsSpec(value)
      if (spec) customSpecs[field] = spec
    }
    const hasCustomSpecs = Object.keys(customSpecs).length > 0
    if (body.customFields !== undefined || hasCustomSpecs) {
      body.customFields = applyCustomFieldGeneration(body.customFields, customSpecs)
    }
    return {
      body,
      generatedCustomFieldsRequested: hasCustomSpecs,
    }
  } catch (error) {
    if (error instanceof ApiError) throw error
    throw new ApiError(
      400,
      error instanceof Error ? error.message : 'Invalid secret generation options',
      'invalid_secret_spec',
    )
  }
}

export function apiGenerateSecret(body: Record<string, unknown>) {
  try {
    const rawInput = isPlainRecord(body.spec) ? body.spec : body
    const secret = generateSecret(rawInput)
    return { secret, length: secret.length }
  } catch (error) {
    throw new ApiError(
      400,
      error instanceof Error ? error.message : 'Invalid secret generation options',
      'invalid_secret_spec',
    )
  }
}


export async function apiCreateVaultItem(
  userId: string,
  body: Record<string, unknown>,
  opts?: {
    mek?: Uint8Array<ArrayBuffer> | null
    workspaceId?: string | null
    actor?: BearerAuth | null
  },
) {
  body = prepareVaultBody(body).body
  const name = (str(body.name, 200) || str(body.title, 200)).trim()
  if (!name) throw new ApiError(400, 'name required')
  const workspaceId = optionalStr(opts?.workspaceId ?? body.workspaceId ?? body.projectId, 100)
  if (workspaceId) {
    if (!(await canWriteWithWorkspaceKeychain(userId, workspaceId))) {
      throw new ApiError(403, 'You cannot write encrypted items in this workspace')
    }
    assertActorWorkspaceAllowed(opts?.actor, workspaceId)
  } else {
    assertActorPersonalAllowed(opts?.actor, userId)
  }
  const mek = await resolveMekForActor(userId, opts?.actor, {
    mek: opts?.mek,
    bodyMek: body.mek,
    allowProvision: true,
    workspaceId,
    agentId: optionalStr(body.agentId, 100),
  })
  if (!mek) {
    throw await vaultWriteKeyError(userId, opts?.actor, 'create this vault item')
  }

  const rawSecret =
    body.encrypted_data != null
      ? String(body.encrypted_data)
      : body.encryptedData != null
        ? String(body.encryptedData)
        : body.secret != null
          ? String(body.secret)
          : body.password != null
            ? String(body.password)
            : ''
  const itemType = (optionalStr(body.itemType, 50) ?? optionalStr(body.type, 50) ?? 'login').trim()
  const payload = {
    name,
    username: vaultString(body.username),
    password: rawSecret || null,
    url: vaultString(body.url),
    notes: vaultString(body.notes),
    customFields: vaultString(body.customFields),
    cardNumber: vaultString(body.cardNumber),
    cardholderName: vaultString(body.cardholderName),
    cardExpiry: vaultString(body.cardExpiry),
    cardCVV: vaultString(body.cardCVV),
    cardPIN: vaultString(body.cardPIN),
  }

  const id = resolveId(body.id)
  const keyResolver = createWorkspaceObjectKeyResolver()
  const workspaceScheme = workspaceId ? await keyResolver.workspaceKeyScheme(workspaceId) : 'legacy'
  const workspaceKey =
    workspaceId && workspaceScheme === 'wdek_v1'
      ? await keyResolver.resolveActiveObjectKey({
          userId,
          mek,
          workspaceId,
          objectId: id,
        })
      : null
  if (workspaceId && workspaceScheme === 'wdek_v1' && !workspaceKey) {
    throw new ApiError(
      403,
      'This workspace uses its own encryption key, but your workspace key envelope could not be unlocked. Make sure you have keychain access to this workspace, then retry.',
      'workspace_key_required',
    )
  }
  const { encryptedFields, wrappedDek } = await sealFields(
    payload,
    VAULT_ENCRYPTED_FIELDS,
    workspaceKey?.key ?? mek,
    undefined,
    workspaceKey?.aads.dataAad,
    workspaceKey?.aads.dekAad,
  )
  const now = new Date().toISOString()
  const metadata = JSON.stringify({
    itemType,
    dek: wrappedDek,
    folderId: optionalStr(body.folderId, 100),
    isFavorite: bool(body.isFavorite),
    isPinned: bool(body.isPinned),
    isEnv: bool(body.isEnv),
    isPublic: bool(body.isPublic) || bool(body.public),
    isGuest: bool(body.isGuest),
    isShared: bool(body.isShared),
    tags: Array.isArray(body.tags) ? body.tags.filter((tag) => typeof tag === 'string') : [],
    ...(workspaceId ? { workspaceId, isWorkspace: true } : {}),
    ...(workspaceKey?.metadataPatch ?? {}),
  })

  await db.insert(vaultItems).values({
    id,
    userId,
    title: encryptedFields.name!,
    type: itemType,
    encryptedData: '',
    iv: null,
    metadata,
    username: encryptedFields.username ?? null,
    password: encryptedFields.password ?? null,
    url: encryptedFields.url ?? null,
    notes: encryptedFields.notes ?? null,
    customFields: encryptedFields.customFields ?? null,
    cardNumber: encryptedFields.cardNumber ?? null,
    cardholderName: encryptedFields.cardholderName ?? null,
    cardExpiry: encryptedFields.cardExpiry ?? null,
    cardCVV: encryptedFields.cardCVV ?? null,
    cardPIN: encryptedFields.cardPIN ?? null,
    isTrashed: false,
    isWorkspace: Boolean(workspaceId),
    workspaceId: workspaceId ?? null,
    storageVersion: 2,
    createdAt: now,
    updatedAt: now,
  })

  if (workspaceId) {
    await db.insert(workspaceObjects).values({
      id: ulid(),
      workspaceId,
      entityKind: 'credential',
      entityId: id,
      userId,
      createdAt: now,
    })
  }

  return apiGetVaultItem(userId, id, { mek, actor: opts?.actor, workspaceId })
}

export async function apiUpdateVaultItem(
  userId: string,
  id: string,
  body: Record<string, unknown>,
  opts?: {
    mek?: Uint8Array<ArrayBuffer> | null
    actor?: BearerAuth | null
    workspaceId?: string | null
  },
) {
  const prepared = prepareVaultBody(body)
  if (prepared.generatedCustomFieldsRequested && body.customFields === undefined) {
    throw new ApiError(400, 'Pass customFields when generating custom fields on update')
  }
  body = prepared.body
  const { row, workspaceContext } = await loadVaultItem(userId, id, opts?.actor, true)
  const effectiveWorkspaceId =
    opts?.workspaceId ?? workspaceContext.primary ?? row.workspaceId ?? null
  let resolvedMek = opts?.mek ?? resolveMek(body.mek)
  const isOwner = !isBoundCollaboratorToken(opts?.actor) && row.userId === userId
  const existingKeyMeta = parseWorkspaceObjectKeyMeta(row.metadata)
  const keyResolver = createWorkspaceObjectKeyResolver()

  const existingMeta = parseJsonMeta(row.metadata)
  const meta: Record<string, unknown> = {
    ...existingMeta,
    itemType:
      optionalStr(body.itemType, 50) ??
      optionalStr(body.type, 50) ??
      metaString(existingMeta, 'itemType') ??
      (row.type || 'login'),
    dek: metaString(existingMeta, 'dek'),
    folderId: optionalStr(body.folderId, 100) ?? metaString(existingMeta, 'folderId'),
    isFavorite: body.isFavorite !== undefined ? bool(body.isFavorite) : existingMeta.isFavorite === true,
    isPinned: body.isPinned !== undefined ? bool(body.isPinned) : existingMeta.isPinned === true,
    isEnv: body.isEnv !== undefined ? bool(body.isEnv) : existingMeta.isEnv === true,
    isPublic:
      body.isPublic !== undefined || body.public !== undefined
        ? bool(body.isPublic ?? body.public)
        : existingMeta.isPublic === true,
    isGuest:
      body.isGuest !== undefined ? bool(body.isGuest) : existingMeta.isGuest === true,
    isShared:
      body.isShared !== undefined ? bool(body.isShared) : existingMeta.isShared === true,
    tags:
      body.tags !== undefined
        ? Array.isArray(body.tags)
          ? body.tags.filter((tag) => typeof tag === 'string')
          : []
        : Array.isArray(existingMeta.tags)
          ? existingMeta.tags
          : [],
  }
  const name = (str(body.name, 200) || str(body.title, 200)).trim()

  const secretInput: Record<string, string | null | undefined> = {}
  if (name) secretInput.name = name
  if (body.username !== undefined) secretInput.username = vaultString(body.username)
  if (
    body.password !== undefined ||
    body.secret !== undefined ||
    body.encrypted_data !== undefined ||
    body.encryptedData !== undefined
  ) {
    secretInput.password = vaultString(
      body.password ?? body.secret ?? body.encrypted_data ?? body.encryptedData,
    )
  }
  if (body.url !== undefined) secretInput.url = vaultString(body.url)
  if (body.notes !== undefined) secretInput.notes = vaultString(body.notes)
  if (body.customFields !== undefined) secretInput.customFields = vaultString(body.customFields)
  if (body.cardNumber !== undefined) secretInput.cardNumber = vaultString(body.cardNumber)
  if (body.cardholderName !== undefined) secretInput.cardholderName = vaultString(body.cardholderName)
  if (body.cardExpiry !== undefined) secretInput.cardExpiry = vaultString(body.cardExpiry)
  if (body.cardCVV !== undefined) secretInput.cardCVV = vaultString(body.cardCVV)
  if (body.cardPIN !== undefined) secretInput.cardPIN = vaultString(body.cardPIN)

  const wasV2 = Number(row.storageVersion) >= 2
  const hasSecretInput = Object.keys(secretInput).length > 0
  const migrateToV2 = !wasV2 && hasSecretInput
  if (wasV2 || migrateToV2) {
    for (const legacyKey of [
      'name',
      'username',
      'password',
      'url',
      'notes',
      'customFields',
      'cardNumber',
      'cardholderName',
      'cardExpiry',
      'cardCVV',
      'cardPIN',
    ]) {
      delete meta[legacyKey]
    }
  }

  const patch: Partial<typeof vaultItems.$inferInsert> = {
    updatedAt: new Date().toISOString(),
    metadata: JSON.stringify(meta),
  }
  if (wasV2) {
    patch.storageVersion = 2
    patch.encryptedData = ''
  }

  if (hasSecretInput) {
    let mek = resolvedMek
    const preferOwnMek = Boolean(existingKeyMeta) || isOwner
    if (!mek && preferOwnMek) {
      mek = await resolveMekForActor(userId, opts?.actor, {
        allowProvision: true,
        allowBoundCollaborator: actorHasActiveGrant(opts?.actor, 'vault', row.id),
        workspaceId: effectiveWorkspaceId,
        agentId: optionalStr(body.agentId, 100),
      })
    } else if (!mek) {
      mek = await resolveOwnerEscrowMek(
        opts?.actor,
        row.userId,
        actorHasActiveGrant(opts?.actor, 'vault', row.id),
      )
    }
    if (!mek) {
      if (!preferOwnMek) {
        throw new ApiError(403, LOCKED_SECRET_MESSAGE, 'owner_key_required')
      }
      throw await vaultWriteKeyError(userId, opts?.actor, 'update secret fields in this vault item', {
        allowBoundCollaborator: actorHasActiveGrant(opts?.actor, 'vault', row.id),
      })
    }
    resolvedMek = mek
    const workspaceKey = existingKeyMeta
      ? await keyResolver.resolveObjectKey({
          userId,
          mek,
          objectId: row.id,
          metadata: row.metadata,
        })
      : null
    if (existingKeyMeta && !workspaceKey) {
      throw new ApiError(
        403,
        'This workspace uses its own encryption key, but your workspace key envelope could not be unlocked. Make sure you have keychain access to this workspace, then retry.',
        'workspace_key_required',
      )
    }
    let payload = secretInput
    if (migrateToV2) {
      const existingFields = vaultRowFields(row)
      const existingPlain = await unsealFields(
        existingFields,
        VAULT_ENCRYPTED_FIELDS,
        workspaceKey?.key ?? mek,
        workspaceKey?.aads.dataAad,
        workspaceKey?.aads.dekAad,
      )
      for (const field of VAULT_ENCRYPTED_FIELDS) {
        const raw = existingFields[field]
        if (
          typeof raw === 'string' &&
          raw.trim() &&
          looksEncrypted(raw) &&
          existingPlain[field] === raw
        ) {
          throw new ApiError(
            400,
            'Could not unlock this item with the current vault key',
            'vault_locked',
          )
        }
      }
      payload = { ...existingPlain, ...secretInput }
    }
    const { encryptedFields, wrappedDek } = await sealFields(
      payload,
      VAULT_ENCRYPTED_FIELDS,
      workspaceKey?.key ?? mek,
      metaString(existingMeta, 'dek'),
      workspaceKey?.aads.dataAad,
      workspaceKey?.aads.dekAad,
    )
    meta.dek = wrappedDek
    if (workspaceKey) Object.assign(meta, workspaceKey.metadataPatch)
    patch.metadata = JSON.stringify(meta)
    const encrypted: Record<string, string | null | undefined> = encryptedFields
    for (const key of ['username', 'password', 'url', 'notes', 'customFields', 'cardNumber', 'cardholderName', 'cardExpiry', 'cardCVV', 'cardPIN'] as const) {
      if (encrypted[key] !== undefined) {
        patch[key] = encrypted[key]
      }
    }
    patch.encryptedData = ''
    if (encrypted.name !== undefined) patch.title = encrypted.name ?? name
    patch.storageVersion = 2
  }

  patch.type = String(meta.itemType)

  await db.update(vaultItems).set(patch).where(and(eq(vaultItems.id, id), eq(vaultItems.isTrashed, false)))
  return apiGetVaultItem(userId, row.id, {
    mek: resolvedMek,
    actor: opts?.actor,
    workspaceId: effectiveWorkspaceId,
    keyResolver,
  })
}

export async function apiPruneVaultEnvItem(
  userId: string,
  id: string,
  body: Record<string, unknown>,
  opts?: {
    mek?: Uint8Array<ArrayBuffer> | null
    actor?: BearerAuth | null
    source?: string
    workspaceId?: string | null
  },
) {
  const { row, workspaceContext } = await loadVaultItem(userId, id, opts?.actor, true)
  const effectiveWorkspaceId =
    opts?.workspaceId ?? workspaceContext.primary ?? row.workspaceId ?? null
  const isOwner = !isBoundCollaboratorToken(opts?.actor) && row.userId === userId
  const existingKeyMeta = parseWorkspaceObjectKeyMeta(row.metadata)
  const preferOwnMek = Boolean(existingKeyMeta) || isOwner
  let mek = opts?.mek ?? resolveMek(body.mek)
  if (!mek && preferOwnMek) {
    mek = await resolveMekForActor(userId, opts?.actor, {
      allowProvision: true,
      workspaceId: effectiveWorkspaceId,
    })
  } else if (!mek) {
    mek = await resolveOwnerEscrowMek(opts?.actor, row.userId)
  }
  if (!mek) {
    if (!preferOwnMek) throw new ApiError(403, LOCKED_SECRET_MESSAGE, 'owner_key_required')
    throw await vaultWriteKeyError(userId, opts?.actor, 'prune secret fields in this vault item', {
      allowBoundCollaborator: actorHasActiveGrant(opts?.actor, 'vault', row.id),
    })
  }
  const keyResolver = createWorkspaceObjectKeyResolver()
  const workspaceKey = existingKeyMeta
    ? await keyResolver.resolveObjectKey({
        userId,
        mek,
        objectId: row.id,
        metadata: row.metadata,
      })
    : null
  if (existingKeyMeta && !workspaceKey) {
    throw new ApiError(
      403,
      'This workspace uses its own encryption key, but your workspace key envelope could not be unlocked. Make sure you have keychain access to this workspace, then retry.',
      'workspace_key_required',
    )
  }

  const fields = vaultRowFields(row)
  const wasV2 = Number(row.storageVersion) >= 2
  const plain: Record<string, string | null> = wasV2
    ? await unsealFields(
        fields,
        VAULT_ENCRYPTED_FIELDS,
        workspaceKey?.key ?? mek,
        workspaceKey?.aads.dataAad,
        workspaceKey?.aads.dekAad,
      )
    : fields
  if (wasV2) {
    for (const field of VAULT_ENCRYPTED_FIELDS) {
      const raw = fields[field]
      if (
        typeof raw === 'string' &&
        raw.trim() &&
        looksEncrypted(raw) &&
        plain[field] === raw
      ) {
        throw new ApiError(
          400,
          'Could not unlock this item with the current vault key',
          'vault_locked',
        )
      }
    }
  }

  const env = collectEnvPairs(plain, plain.name || row.title)
  if (env.pairs.length === 0) {
    throw new ApiError(400, 'This secret has no environment variables to prune')
  }
  const sampleKeys = normalizeEnvSampleKeys(
    body.keys ?? body.sampleKeys ?? body.sample,
  )
  if (sampleKeys.length === 0) {
    throw new ApiError(400, 'Provide a sample environment variable list (dryRun sample or keys)')
  }
  const { kept, removed } = pruneEnvPairs(env.pairs, sampleKeys)
  const dryRun = !(body.dryRun === false || body.apply === true)
  const preview = {
    id: row.id,
    name: plain.name || row.title || 'Untitled',
    dryRun,
    applied: !dryRun,
    kept: kept.map((pair) => pair.label),
    removed,
    keptCount: kept.length,
    removedCount: removed.length,
    sampleCount: sampleKeys.length,
    totalBefore: env.pairs.length,
  }

  if (dryRun) {
    return preview
  }

  const customJson =
    kept.length > 0
      ? JSON.stringify(
          kept.map((pair, index) => ({
            id: pair.id || `cf-${index}`,
            label: pair.label,
            value: pair.value,
          })),
        )
      : ''
  const updateBody: Record<string, unknown> = {
    customFields: customJson,
    isEnv: true,
    itemType:
      metaString(parseJsonMeta(row.metadata), 'itemType') ??
      (row.type || 'env'),
  }
  if (env.sources.notes) {
    updateBody.notes = filterEnvNotes(String(plain.notes), sampleKeys)
  }
  if (env.sources.password) updateBody.password = ''
  await apiUpdateVaultItem(userId, row.id, updateBody, {
    mek,
    actor: opts?.actor,
    workspaceId: effectiveWorkspaceId,
  })

  const actorFields = auditActorFromBearer(opts?.actor)
  await recordAuditEvent({
    accountUserId: userId,
    actorUserId: actorFields.actorUserId ?? userId,
    actorEmail: actorFields.actorEmail,
    actorType: actorFields.actorType,
    actorId: actorFields.actorId,
    onBehalfOfUserId: actorFields.onBehalfOfUserId ?? userId,
    workspaceId: effectiveWorkspaceId,
    action: 'vault.prune',
    resourceType: 'vault',
    resourceId: row.id,
    status: 'success',
    source: opts?.source ?? (opts?.actor ? 'api' : 'web'),
    metadata: {
      dryRun: false,
      keptCount: kept.length,
      removedCount: removed.length,
      removed: removed.slice(0, 100),
    },
  })
  return preview
}

export async function apiDeleteVaultItem(
  userId: string,
  id: string,
  actor?: BearerAuth | null,
) {
  await loadVaultItem(userId, id, actor, true)
  await db
    .update(vaultItems)
    .set({ isTrashed: true, deletedAt: new Date().toISOString(), updatedAt: new Date().toISOString() })
    .where(eq(vaultItems.id, id))
  return { id, deleted: true, trashed: true, success: true }
}

export type VaultKeychainStatus = {
  managedEnabled: boolean
  managedAvailable: boolean
  personalKeychain: boolean
  mode: 'managed' | 'personal' | 'none'
}

export async function apiVaultKeychainStatus(userId: string): Promise<VaultKeychainStatus> {
  const personalKeychain = await hasPersonalKeychain(userId)
  const managedEnabled = await isConvenienceEnabled(userId)
  let managedAvailable = false
  if (managedEnabled) {
    try {
      managedAvailable = Boolean(await resolveManagedMek(userId))
    } catch {
      managedAvailable = false
    }
  }
  return {
    managedEnabled,
    managedAvailable,
    personalKeychain,
    mode: managedAvailable ? 'managed' : personalKeychain ? 'personal' : 'none',
  }
}

export async function apiUnlockVault(userId: string) {
  // Returns only the wrapped keychain blob. The server never derives, sees,
  // or returns the MEK; clients unlock locally with the user's factor.
  const rows = await db
    .select()
    .from(keychain)
    .where(and(eq(keychain.userId, userId), eq(keychain.type, 'password')))
    .limit(1)
  const passwordRow = rows.at(0)
  if (!passwordRow) throw new ApiError(404, 'Set up a master password in the app first')

  const salt = passwordRow.nonce ?? metaString(parseJsonMeta(passwordRow.metadata), 'salt') ?? ''
  const wrappedKey = passwordRow.encryptedPayload
  const params: unknown = parseJsonMeta(passwordRow.metadata).params ?? passwordRow.metadata
  const saltIsArgon = salt.length === 32 || salt.length === 44
  const paramsIsArgon =
    typeof params === 'string'
      ? params.includes('Argon2id')
      : Boolean(params && typeof params === 'object' && 'algo' in params && (params as { algo?: unknown }).algo === 'Argon2id')
  const isArgon = saltIsArgon || paramsIsArgon

  return {
    success: true,
    unlocked: false,
    keychain: { wrappedKey, salt, params, isArgon },
    isArgon,
  }
}

export async function apiGetWorkspace(
  userId: string,
  id: string,
  actor?: BearerAuth | null,
) {
  const rows = await db.select().from(workspaces).where(eq(workspaces.id, id)).limit(1)
  const row = rows.at(0)
  if (!row) throw new ApiError(404, 'Workspace not found')
  if (actor) {
    await ensureObjectRead(
      actor,
      'workspace',
      row.id,
      { type: 'workspace', ownerId: row.ownerId ?? row.creatorId, title: row.name },
      'Workspace not found',
    )
  } else {
    const memberIds = await myWorkspaceIds(userId)
    if (!memberIds.includes(id)) throw new ApiError(404, 'Workspace not found')
  }
  const access = await getWorkspaceAccess(userId, id)
  return {
    id: row.id,
    name: row.name,
    title: row.name,
    description: row.description ?? '',
    summary: row.description ?? '',
    isAgentic: Boolean(row.isAgentic),
    isPublic: Boolean(row.isPublic),
    visibility: row.isPublic ? 'public' : 'private',
    role: row.creatorId === userId || row.ownerId === userId ? 'owner' : 'member',
    scope: access?.scope ?? 'read',
    keychainScope: Boolean(access?.keychainScope),
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }
}

export async function apiUpdateWorkspace(
  userId: string,
  id: string,
  body: Record<string, unknown>,
  actor?: BearerAuth | null,
) {
  if (actor) {
    const rows = await db.select().from(workspaces).where(eq(workspaces.id, id)).limit(1)
    const row = rows.at(0)
    if (!row) throw new ApiError(404, 'Workspace not found')
    await ensureObjectWrite(
      actor,
      'workspace',
      row.id,
      { type: 'workspace', ownerId: row.ownerId ?? row.creatorId, title: row.name },
      'You do not have access to this workspace',
    )
    if (!(await canManageWorkspace(userId, id))) {
      throw new ApiError(403, 'Only workspace admins can update this workspace')
    }
  } else if (!(await canManageWorkspace(userId, id))) {
    throw new ApiError(403, 'Only workspace admins can update this workspace')
  }
  const patch: Partial<typeof workspaces.$inferInsert> = { updatedAt: new Date().toISOString() }
  const rawName = body.name !== undefined ? body.name : body.title
  if (rawName !== undefined) {
    const name = str(rawName, 120).trim()
    if (!name) throw new ApiError(400, 'Give the workspace a name')
    patch.name = name
  }
  const rawDescription = body.description !== undefined ? body.description : body.summary
  if (rawDescription !== undefined) patch.description = str(rawDescription, 500)
  if (body.visibility !== undefined) {
    const visibility = String(body.visibility).trim().toLowerCase()
    if (visibility !== 'private' && visibility !== 'public' && visibility !== 'team') {
      throw new ApiError(400, 'Visibility must be private, public, or team')
    }
    patch.isPublic = visibility === 'public'
  }
  await db.update(workspaces).set(patch).where(eq(workspaces.id, id))
  await broadcastRealtimeEvent({
    userId,
    kind: 'workspace',
    rowId: id,
    action: 'update',
    workspaceId: id,
    tableId: 'workspaces',
    payload: { id, workspaceId: id, ...patch },
  })
  return apiGetWorkspace(userId, id, actor)
}

export async function apiDeleteWorkspace(
  userId: string,
  id: string,
  actor?: BearerAuth | null,
) {
  assertActorWorkspaceAllowed(actor, id)
  const target = (
    await db
      .select({ creatorId: workspaces.creatorId, ownerId: workspaces.ownerId })
      .from(workspaces)
      .where(eq(workspaces.id, id))
      .limit(1)
  ).at(0)
  // Admin-scoped members can manage content but must never be able to destroy
  // the owner's workspace and every member's access along with it.
  if (!target || (target.creatorId !== userId && target.ownerId !== userId)) {
    throw new ApiError(403, 'Only workspace owners can delete this workspace')
  }
  if (id === (target.ownerId ?? target.creatorId)) {
    throw new ApiError(400, 'Your personal workspace cannot be deleted')
  }
  await ensureWorkspaceInviteSchema()
  const recipients = Array.from(new Set([...(await workspaceRecipientIds(id)), userId]))
  await db.delete(workspaceInviteUses).where(eq(workspaceInviteUses.workspaceId, id))
  await db.delete(workspaceScopedInvites).where(eq(workspaceScopedInvites.workspaceId, id))
  await db.delete(workspaceMembers).where(eq(workspaceMembers.workspaceId, id))
  for (const targetUserId of recipients) {
    await revokeUserWorkspaceAccess(id, targetUserId)
  }
  await deleteWorkspaceLinkedCollaborators(id)
  await db.delete(workspaceObjects).where(eq(workspaceObjects.workspaceId, id))
  await db.delete(workspaces).where(eq(workspaces.id, id))
  await broadcastRealtimeEvent({
    userId,
    recipientIds: recipients,
    kind: 'workspace',
    rowId: id,
    action: 'delete',
    workspaceId: id,
    tableId: 'workspaces',
    payload: { id, workspaceId: id, deleted: true },
  })
  return { id, deleted: true, success: true }
}

export async function apiAttachWorkspaceObject(
  userId: string,
  workspaceId: string,
  body: Record<string, unknown>,
  actor?: BearerAuth | null,
) {
  await assertWorkspaceAccess(userId, workspaceId, 'write', actor)
  const entityKind = String(body.entityKind ?? body.kind ?? '').trim()
  const entityId = String(body.entityId ?? body.id ?? '').trim()
  if (!entityKind || !entityId) throw new ApiError(400, 'entityKind and entityId required')

  const kind = canonicalCollaboratorType(entityKind)
  let source:
    | { ownerId: string; workspaceId: string | null; encrypted: boolean }
    | undefined
  if (kind === 'note') {
    const row = (
      await db
        .select({
          ownerId: ideas.userId,
          workspaceId: ideas.workspaceId,
          encrypted: ideas.isEncrypted,
        })
        .from(ideas)
        .where(and(eq(ideas.id, entityId), eq(ideas.isTrashed, false)))
        .limit(1)
    ).at(0)
    source = row ? { ...row, encrypted: Boolean(row.encrypted) } : undefined
  } else if (kind === 'goal') {
    const row = (
      await db
        .select({
          ownerId: goals.userId,
          workspaceId: goals.workspaceId,
          encrypted: goals.isEncrypted,
        })
        .from(goals)
        .where(and(eq(goals.id, entityId), eq(goals.isTrashed, false)))
        .limit(1)
    ).at(0)
    source = row ? { ...row, encrypted: Boolean(row.encrypted) } : undefined
  } else if (kind === 'event') {
    const row = (
      await db
        .select({ ownerId: events.creatorId, workspaceId: events.workspaceId })
        .from(events)
        .where(eq(events.id, entityId))
        .limit(1)
    ).at(0)
    source = row ? { ...row, encrypted: false } : undefined
  } else if (kind === 'form') {
    const row = (
      await db
        .select({ ownerId: forms.userId, workspaceId: forms.workspaceId })
        .from(forms)
        .where(eq(forms.id, entityId))
        .limit(1)
    ).at(0)
    source = row ? { ...row, encrypted: false } : undefined
  } else if (kind === 'vault') {
    const row = (
      await db
        .select({ ownerId: vaultItems.userId, workspaceId: vaultItems.workspaceId })
        .from(vaultItems)
        .where(and(eq(vaultItems.id, entityId), eq(vaultItems.isTrashed, false)))
        .limit(1)
    ).at(0)
    source = row ? { ...row, encrypted: true } : undefined
  } else if (kind === 'totp') {
    const row = (
      await db
        .select({ ownerId: totpSecrets.userId })
        .from(totpSecrets)
        .where(and(eq(totpSecrets.id, entityId), eq(totpSecrets.isTrashed, false)))
        .limit(1)
    ).at(0)
    source = row ? { ownerId: row.ownerId, workspaceId: null, encrypted: true } : undefined
  } else {
    throw new ApiError(400, 'Unsupported entity kind')
  }
  if (!source) throw new ApiError(404, 'Object not found')
  let accessible = false
  if (source.workspaceId) {
    accessible = await canWriteToWorkspace(userId, source.workspaceId)
  } else if (kind === 'totp') {
    const totpLinks = await db
      .select({ workspaceId: workspaceObjects.workspaceId })
      .from(workspaceObjects)
      .where(
        and(
          eq(workspaceObjects.entityKind, 'totp'),
          eq(workspaceObjects.entityId, entityId),
        ),
      )
      .limit(20)
    if (totpLinks.length > 0) {
      for (const link of totpLinks) {
        if (await canWriteWithWorkspaceKeychain(userId, link.workspaceId)) {
          accessible = true
          break
        }
      }
    } else {
      accessible =
        source.ownerId === userId ||
        (await canAccessPersonalWorkspaceEntity(
          userId,
          source.ownerId,
          'write',
          source.encrypted,
        ))
    }
  } else {
    accessible =
      source.ownerId === userId ||
      (await canAccessPersonalWorkspaceEntity(
        userId,
        source.ownerId,
        'write',
        source.encrypted,
      ))
  }
  if (!accessible) throw new ApiError(403, 'You do not have access to that object')
  if (source.workspaceId) {
    assertActorWorkspaceAllowed(actor, source.workspaceId)
  } else if (source.ownerId !== userId) {
    assertActorWorkspaceAllowed(actor, source.ownerId)
  } else {
    assertActorPersonalAllowed(actor, userId)
  }

  const existing = await db
    .select({ id: workspaceObjects.id })
    .from(workspaceObjects)
    .where(
      and(
        eq(workspaceObjects.workspaceId, workspaceId),
        eq(workspaceObjects.entityKind, entityKind),
        eq(workspaceObjects.entityId, entityId),
      ),
    )
    .limit(1)
  const attached = existing.at(0)
  if (attached) {
    return { id: attached.id, workspaceId, entityKind, entityId, attached: true, alreadyAttached: true }
  }
  const id = ulid()
  await db.insert(workspaceObjects).values({
    id,
    workspaceId,
    entityKind,
    entityId,
    userId,
    createdAt: new Date().toISOString(),
  })
  return { id, workspaceId, entityKind, entityId, attached: true }
}

export async function apiListWorkspaceCollaborators(
  userId: string,
  id: string,
  actor?: BearerAuth | null,
) {
  assertActorWorkspaceAllowed(actor, id)
  if (!(await canReadWorkspace(userId, id))) {
    throw new ApiError(404, 'Workspace not found')
  }
  // Read-only collaborators only need identity + role, not everyone's PII.
  const canSeeContactDetails = await canManageWorkspace(userId, id)
  const rows = await db
    .select({
      userId: workspaceMembers.userId,
      role: workspaceMembers.role,
      accessScope: workspaceMembers.accessScope,
      keychainScope: workspaceMembers.keychainScope,
      name: user.name,
      email: user.email,
      username: user.username,
    })
    .from(workspaceMembers)
    .innerJoin(user, eq(user.id, workspaceMembers.userId))
    .where(eq(workspaceMembers.workspaceId, id))
  return rows.map((row) => ({
    userId: row.userId,
    name: row.name,
    email: canSeeContactDetails || row.userId === userId ? row.email : null,
    username: canSeeContactDetails || row.userId === userId ? (row.username ?? null) : null,
    role: row.role,
    scope:
      row.role === 'owner' || row.role === 'admin' || row.accessScope === 'admin'
        ? 'admin'
        : row.accessScope === 'read'
          ? 'read'
          : 'write',
    keychainScope: row.role === 'owner' ? true : Boolean(row.keychainScope),
    isYou: row.userId === userId,
  }))
}

async function assertApiWorkspaceCollaborationEnabled(workspaceId: string): Promise<void> {
  try {
    await assertWorkspaceCollaborationEnabled(workspaceId)
  } catch (caught) {
    throw new ApiError(403, (caught as Error).message)
  }
}

export async function apiAddWorkspaceCollaborator(
  userId: string,
  id: string,
  body: Record<string, unknown>,
  actor?: BearerAuth | null,
) {
  assertActorWorkspaceAllowed(actor, id)
  if (!(await canManageWorkspace(userId, id))) {
    throw new ApiError(403, 'Only workspace owners can add members')
  }
  await assertApiWorkspaceCollaborationEnabled(id)
  const identifier = (str(body.identifier, 320) || str(body.email, 320) || str(body.username, 320) || str(body.userId, 320)).trim()
  if (!identifier) throw new ApiError(400, 'Enter an email or username')

  const found = await findWorkspaceCollaboratorByIdentifier(identifier)
  if (!found) throw new ApiError(404, 'No account matches that email or username')
  if (found.id === userId) throw new ApiError(400, 'You are already in this workspace')

  const existing = await db
    .select({ id: workspaceMembers.id })
    .from(workspaceMembers)
    .where(and(eq(workspaceMembers.workspaceId, id), eq(workspaceMembers.userId, found.id)))
    .limit(1)
  if (existing.length > 0) throw new ApiError(400, 'That person is already a member')

  const workspaceRows = await db
    .select({
      name: workspaces.name,
      creatorId: workspaces.creatorId,
      ownerId: workspaces.ownerId,
    })
    .from(workspaces)
    .where(eq(workspaces.id, id))
    .limit(1)
  const workspaceRow = workspaceRows.at(0)!
  const workspaceOwnerId = workspaceRow.ownerId ?? workspaceRow.creatorId
  await assertWorkspaceMemberCapacity(workspaceOwnerId, id)

  const rawScope = str(body.permission) || str(body.scope)
  const accessScope =
    rawScope === 'read' || rawScope === 'viewer'
      ? 'read'
      : rawScope === 'admin'
        ? 'admin'
        : 'write'
  const keychainScope =
    body.keychainScope === undefined ? false : bool(body.keychainScope)
  if (keychainScope) await assertWorkspaceKeyReadyForKeychain(id)
  await db.insert(workspaceMembers).values({
    id: ulid(),
    workspaceId: id,
    userId: found.id,
    role: accessScope === 'admin' ? 'admin' : 'member',
    accessScope,
    keychainScope,
    createdAt: new Date().toISOString(),
  })
  await broadcastRealtimeEvent({
    userId,
    kind: 'workspace',
    rowId: id,
    action: 'update',
    workspaceId: id,
    tableId: 'workspaces',
    payload: {
      id,
      workspaceId: id,
      name: workspaceRow.name,
      memberUserId: found.id,
      added: true,
      scope: accessScope,
      keychainScope,
    },
  })
  try {
    const inviterRows = await db
      .select({ name: user.name, username: user.username })
      .from(user)
      .where(eq(user.id, userId))
      .limit(1)
    const inviter = inviterRows.at(0)
    await notifyWorkspaceCollaborator({
      recipientId: found.id,
      recipientName: found.name,
      recipientEmail: found.email,
      recipientUsername: found.username,
      inviterId: userId,
      inviterName: inviter?.name ?? null,
      workspaceId: id,
      workspaceName: workspaceRow.name,
      scope: accessScope,
      keychainScope,
    })
  } catch {
    // notifications are best-effort and must not undo the membership
  }
  return {
    userId: found.id,
    name: found.name,
    email: found.email,
    username: found.username,
    role: accessScope === 'admin' ? 'admin' : 'member',
    scope: accessScope,
    keychainScope,
    isYou: false,
  }
}

export async function apiUpdateWorkspaceCollaborator(
  userId: string,
  id: string,
  targetUserId: string,
  body: Record<string, unknown>,
  actor?: BearerAuth | null,
) {
  assertActorWorkspaceAllowed(actor, id)
  if (!(await canManageWorkspace(userId, id))) {
    throw new ApiError(403, 'Only workspace admins can update members')
  }
  await assertApiWorkspaceCollaborationEnabled(id)
  const workspaceRows = await db
    .select({ creatorId: workspaces.creatorId, ownerId: workspaces.ownerId })
    .from(workspaces)
    .where(eq(workspaces.id, id))
    .limit(1)
  const workspace = workspaceRows.at(0)!
  if (targetUserId === workspace.creatorId || targetUserId === workspace.ownerId) {
    throw new ApiError(400, "The workspace owner's permissions cannot be changed")
  }

  const targetRows = await db
    .select({
      id: workspaceMembers.id,
      role: workspaceMembers.role,
      accessScope: workspaceMembers.accessScope,
      keychainScope: workspaceMembers.keychainScope,
      name: user.name,
      email: user.email,
      username: user.username,
    })
    .from(workspaceMembers)
    .innerJoin(user, eq(user.id, workspaceMembers.userId))
    .where(and(eq(workspaceMembers.workspaceId, id), eq(workspaceMembers.userId, targetUserId)))
    .limit(1)
  const target = targetRows.at(0)
  if (!target) throw new ApiError(404, 'That person is not a member of this workspace')

  const currentScope: 'read' | 'write' | 'admin' =
    target.role === 'admin' || target.accessScope === 'admin'
      ? 'admin'
      : target.accessScope === 'read'
        ? 'read'
        : 'write'
  const scope = inviteScopeFromBody(body) ?? currentScope
  const keychainScope = inviteKeychainFromBody(body) ?? target.keychainScope
  await setWorkspaceMemberPermissions({
    workspaceId: id,
    userId: targetUserId,
    scope,
    keychainScope,
  })
  return {
    userId: targetUserId,
    name: target.name,
    email: target.email,
    username: target.username ?? null,
    role: scope === 'admin' ? 'admin' : 'member',
    scope,
    keychainScope,
    isYou: targetUserId === userId,
  }
}

export async function apiRemoveWorkspaceCollaborator(
  userId: string,
  id: string,
  targetUserId: string,
  actor?: BearerAuth | null,
) {
  assertActorWorkspaceAllowed(actor, id)
  if (!(await canManageWorkspace(userId, id))) {
    throw new ApiError(403, 'Only workspace owners can remove members')
  }
  const rows = await db
    .select({ creatorId: workspaces.creatorId, ownerId: workspaces.ownerId })
    .from(workspaces)
    .where(eq(workspaces.id, id))
    .limit(1)
  const workspace = rows.at(0)!
  if (targetUserId === workspace.creatorId || targetUserId === workspace.ownerId) {
    throw new ApiError(400, 'The workspace owner cannot be removed')
  }
  const recipients = Array.from(new Set([...(await workspaceRecipientIds(id)), targetUserId, userId]))
  await db
    .delete(workspaceMembers)
    .where(and(eq(workspaceMembers.workspaceId, id), eq(workspaceMembers.userId, targetUserId)))
  await cleanupWorkspaceRemoval(id, [targetUserId])
  await broadcastRealtimeEvent({
    userId,
    recipientIds: recipients,
    kind: 'workspace',
    rowId: id,
    action: 'update',
    workspaceId: id,
    tableId: 'workspaces',
    payload: { id, workspaceId: id, memberUserId: targetUserId, removed: true },
  })
  return { userId: targetUserId, removed: true, success: true }
}

function inviteScopeFromBody(body: Record<string, unknown>): 'read' | 'write' | 'admin' | undefined {
  const raw =
    body.scope !== undefined
      ? body.scope
      : body.accessScope !== undefined
        ? body.accessScope
        : body.access_scope !== undefined
          ? body.access_scope
          : body.permission !== undefined
            ? body.permission
            : body.role
  if (raw === undefined || raw === null || raw === '') return undefined
  const normalized = String(raw).trim().toLowerCase()
  if (normalized === 'read' || normalized === 'viewer') return 'read'
  if (normalized === 'write' || normalized === 'editor') return 'write'
  if (normalized === 'admin') return 'admin'
  throw new ApiError(400, 'Scope must be read, write, or admin')
}

function inviteKeychainFromBody(body: Record<string, unknown>): boolean | undefined {
  if (body.keychainScope !== undefined) return bool(body.keychainScope)
  if (body.keychain_scope !== undefined) return bool(body.keychain_scope)
  if (body.keychain !== undefined) return bool(body.keychain)
  return undefined
}

function inviteExpiryFromBody(body: Record<string, unknown>): {
  expiresAt: string | null | undefined
  expiresInDays: number | null | undefined
} {
  let expiresAt: string | null | undefined
  if ('expiresAt' in body || 'expires_at' in body) {
    const raw = 'expiresAt' in body ? body.expiresAt : body.expires_at
    expiresAt = raw === null || raw === undefined ? null : String(raw)
  }
  let expiresInDays: number | null | undefined
  if ('expiresInDays' in body || 'expires_in_days' in body) {
    const raw = 'expiresInDays' in body ? body.expiresInDays : body.expires_in_days
    expiresInDays = raw === null || raw === undefined ? null : Number(raw)
  }
  return { expiresAt, expiresInDays }
}

async function assertWorkspaceInviteAdmin(
  userId: string,
  workspaceId: string,
  actor: BearerAuth | null | undefined,
  mode: 'read' | 'write',
) {
  const rows = await db
    .select({
      id: workspaces.id,
      name: workspaces.name,
      creatorId: workspaces.creatorId,
      ownerId: workspaces.ownerId,
      keyScheme: workspaces.keyScheme,
    })
    .from(workspaces)
    .where(eq(workspaces.id, workspaceId))
    .limit(1)
  const row = rows.at(0)
  if (!row) throw new ApiError(404, 'Workspace not found')
  if (row.keyScheme === 'legacy') {
    throw new ApiError(403, LEGACY_WORKSPACE_COLLABORATION_DISABLED_MESSAGE)
  }
  if (actor) {
    const resource = {
      type: 'workspace' as const,
      ownerId: row.ownerId ?? row.creatorId,
      title: row.name,
    }
    if (mode === 'write') {
      await ensureObjectWrite(
        actor,
        'workspace',
        row.id,
        resource,
        'You do not have access to this workspace',
      )
    } else {
      await ensureObjectRead(actor, 'workspace', row.id, resource, 'Workspace not found')
    }
  }
  if (!(await canManageWorkspace(userId, workspaceId))) {
    throw new ApiError(403, 'Only workspace admins can manage invite links')
  }
}

export async function apiListWorkspaceInvites(
  userId: string,
  workspaceId: string,
  actor?: BearerAuth | null,
) {
  await assertWorkspaceInviteAdmin(userId, workspaceId, actor, 'read')
  return listWorkspaceInviteLinks(workspaceId, userId)
}

export async function apiCreateWorkspaceInvite(
  userId: string,
  workspaceId: string,
  body: Record<string, unknown>,
  actor?: BearerAuth | null,
) {
  await assertWorkspaceInviteAdmin(userId, workspaceId, actor, 'write')
  const scope = inviteScopeFromBody(body) ?? 'read'
  const keychainScope = inviteKeychainFromBody(body) ?? false
  const label = str(body.label, 80).trim() || null
  const noReuse = bool(body.noReuse ?? body.no_reuse)
  const expiry = normalizeInviteExpiry(inviteExpiryFromBody(body))
  if (expiry.error) throw new ApiError(400, expiry.error)
  try {
    return await ensureWorkspaceInviteLink({
      workspaceId,
      userId,
      scope,
      keychainScope,
      label,
      expiresAt: expiry.value,
      noReuse,
    })
  } catch (caught) {
    throw new ApiError(400, (caught as Error).message)
  }
}

export async function apiUpdateWorkspaceInvite(
  userId: string,
  workspaceId: string,
  inviteId: string,
  body: Record<string, unknown>,
  actor?: BearerAuth | null,
) {
  await assertWorkspaceInviteAdmin(userId, workspaceId, actor, 'write')
  const scope = inviteScopeFromBody(body)
  const keychainScope = inviteKeychainFromBody(body)
  const label =
    body.label !== undefined ? str(body.label, 80).trim() || null : undefined
  const expiry = normalizeInviteExpiry(inviteExpiryFromBody(body))
  if (expiry.error) throw new ApiError(400, expiry.error)
  try {
    return await updateWorkspaceInviteLink({
      workspaceId,
      actorUserId: userId,
      inviteId,
      scope,
      keychainScope,
      label,
      expiresAt: expiry.value,
    })
  } catch (caught) {
    throw new ApiError(400, (caught as Error).message)
  }
}

export async function apiRevokeWorkspaceInvite(
  userId: string,
  workspaceId: string,
  inviteId: string,
  actor?: BearerAuth | null,
) {
  await assertWorkspaceInviteAdmin(userId, workspaceId, actor, 'write')
  try {
    await revokeWorkspaceInviteLink(workspaceId, inviteId)
  } catch (caught) {
    throw new ApiError(400, (caught as Error).message)
  }
  return { id: inviteId, revoked: true, success: true }
}

export async function apiCreateWorkspace(
  userId: string,
  body: Record<string, unknown>,
  actor?: BearerAuth | null,
) {
  await ensureWorkspaceInviteSchema()
  if (!oauthActorCanCreateWorkspaces(actor)) {
    throw new ApiError(
      403,
      'This OAuth authorization does not include permission to create workspaces',
      'workspace_create_not_allowed',
    )
  }
  const name = (str(body.name, 120) || str(body.title, 120)).trim()
  if (!name) throw new ApiError(400, 'Give the workspace a name')
  await assertCanCreateWorkspace(userId)
  const visibility = body.visibility !== undefined ? String(body.visibility).trim().toLowerCase() : 'private'
  if (visibility !== 'private' && visibility !== 'public' && visibility !== 'team') {
    throw new ApiError(400, 'Visibility must be private, public, or team')
  }
  const now = new Date().toISOString()
  // Workspace IDs are authorization-bearing: a caller-supplied id equal to a
  // user's personal scope id could shadow that user's personal workspace.
  const id = ulid()
  const description = (str(body.description, 500) || str(body.summary, 500)).trim()
  await db.insert(workspaces).values({
    id,
    creatorId: userId,
    ownerId: userId,
    name,
    description,
    inviteCode: ulid().replace(/-/g, ''),
    keyScheme: 'pending',
    isPublic: visibility === 'public',
    isAgentic: bool(body.isAgentic),
    isLocked: false,
    createdAt: now,
    updatedAt: now,
  })
  await db.insert(workspaceMembers).values({
    id: ulid(),
    workspaceId: id,
    userId,
    role: 'owner',
    accessScope: 'admin',
    keychainScope: true,
    createdAt: now,
  })
  if (actor?.kind === 'oauth' && actor.oauthClientId) {
    await recordOAuthCreatedWorkspace(userId, actor.oauthClientId, id)
    if (
      actor.workspaceGrant?.mode === 'selected' &&
      !actor.workspaceGrant.createdWorkspaceIds.includes(id)
    ) {
      actor.workspaceGrant.createdWorkspaceIds.push(id)
    }
  }
  await broadcastRealtimeEvent({
    userId,
    kind: 'workspace',
    rowId: id,
    action: 'create',
    workspaceId: id,
    tableId: 'workspaces',
    payload: { id, name, description },
  })
  return apiGetWorkspace(userId, id, actor)
}


function feedActorFromBody(
  body: Record<string, unknown>,
  actor?: BearerAuth | null,
): FeedActorInput | undefined {
  const actorKind = optionalStr(body.actorKind, 32)
  const actorId = optionalStr(body.actorId, 120)
  const actorName = optionalStr(body.actorName, 160)
  const actorHandle = optionalStr(body.actorHandle, 64)
  const actorAvatarUrl = optionalStr(body.actorAvatarUrl, 600)
  if (actorKind || actorId || actorName || actorHandle || actorAvatarUrl) {
    return {
      ...(actorKind ? { actorKind } : {}),
      ...(actorId ? { actorId } : {}),
      ...(actorName ? { actorName } : {}),
      ...(actorHandle ? { actorHandle } : {}),
      ...(actorAvatarUrl ? { actorAvatarUrl } : {}),
    }
  }
  if (actor?.agentId) {
    return { actorKind: 'agent', actorId: actor.agentId }
  }
  return undefined
}

function parseFeedObjects(raw: unknown): FeedAttachmentInput[] | undefined {
  if (!Array.isArray(raw)) return undefined
  const objects: FeedAttachmentInput[] = []
  for (const entry of raw.slice(0, 24)) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue
    const record = entry as Record<string, unknown>
    const entityKind = str(record.entityKind ?? record.kind, 40).trim()
    const entityId = str(record.entityId ?? record.id, 120).trim()
    if (!entityKind || !entityId) continue
    objects.push({
      entityKind,
      entityId,
      ...(optionalStr(record.title, 206) ? { title: optionalStr(record.title, 206)! } : {}),
      summary: optionalStr(record.summary, 500),
      href: optionalStr(record.href, 500),
    })
  }
  return objects
}

export async function apiListFeed(opts: {
  limit?: number
  category?: string | null
  sourceKind?: string | null
  authorHandle?: string | null
  viewerId?: string | null
} = {}) {
  return readFeed({
    limit: boundedLimit(opts.limit),
    category: optionalStr(opts.category, 40),
    sourceKind: optionalStr(opts.sourceKind, 40),
    authorHandle: optionalStr(opts.authorHandle, 64),
    viewerId: opts.viewerId ?? null,
  })
}

export async function apiGetFeedItem(userId: string, id: string) {
  const item = await getFeedItemForViewer(userId, id)
  if (!item) throw new ApiError(404, 'Feed item not found')
  return item
}

export async function apiCreateFeedItem(
  userId: string,
  body: Record<string, unknown>,
  actor?: BearerAuth | null,
) {
  const title = str(body.title, 206)
  const content = str(body.body, 200_000) || str(body.content, 200_000)
  if (!title.trim() && !content.trim()) throw new ApiError(400, 'Add a title or some content first')
  return createFeedItemForUser(userId, {
    ...(optionalStr(body.id, 64) ? { id: optionalStr(body.id, 64)! } : {}),
    title,
    body: content,
    summary: optionalStr(body.summary, 500),
    ...(optionalStr(body.category, 40) ? { category: optionalStr(body.category, 40)! } : {}),
    coverColor: optionalStr(body.coverColor, 40),
    ...(optionalStr(body.format, 32) ? { format: optionalStr(body.format, 32)! } : {}),
    href: optionalStr(body.href, 500),
    objects: parseFeedObjects(body.objects ?? body.attachments) ?? [],
    ...(feedActorFromBody(body, actor) ?? {}),
  })
}

export async function apiUpdateFeedItem(
  userId: string,
  id: string,
  body: Record<string, unknown>,
) {
  const result = await updateFeedItemForUser(userId, {
    id,
    expectedUpdatedAt: optionalStr(body.expectedUpdatedAt, 64),
    ...(body.title !== undefined ? { title: str(body.title, 206) } : {}),
    ...(body.body !== undefined || body.content !== undefined
      ? { body: str(body.body ?? body.content, 200_000) }
      : {}),
    ...(body.summary !== undefined ? { summary: optionalStr(body.summary, 500) } : {}),
    ...(body.category !== undefined ? { category: str(body.category, 40) } : {}),
    ...(body.coverColor !== undefined ? { coverColor: optionalStr(body.coverColor, 40) } : {}),
    ...(body.format !== undefined ? { format: str(body.format, 32) } : {}),
    ...(body.isPinned !== undefined ? { isPinned: bool(body.isPinned) } : {}),
    ...(body.isPublished !== undefined ? { isPublished: bool(body.isPublished) } : {}),
    ...(body.href !== undefined ? { href: optionalStr(body.href, 500) } : {}),
    ...(body.objects !== undefined || body.attachments !== undefined
      ? { objects: parseFeedObjects(body.objects ?? body.attachments) ?? [] }
      : {}),
  })
  if (result.conflict) throw new ApiError(409, `Feed item conflict: ${result.conflict}`)
  return result.item ?? apiGetFeedItem(userId, id)
}

export async function apiDeleteFeedItem(userId: string, id: string) {
  const result = await deleteFeedItemForUser(userId, { id })
  if (result.conflict) throw new ApiError(409, `Feed item conflict: ${result.conflict}`)
  return { ...result, id, deleted: true }
}

export async function apiToggleFeedLike(userId: string, feedItemId: string) {
  return toggleFeedLikeForUser(userId, feedItemId)
}

export async function apiToggleFeedRepost(
  userId: string,
  feedItemId: string,
  input?: Record<string, unknown>,
) {
  const modeRaw = str(input?.mode ?? input?.repostMode, 16).trim().toLowerCase()
  if (modeRaw === 'repost' || modeRaw === 'quote' || modeRaw === 'remove') {
    const quoteBody =
      typeof input?.body === 'string'
        ? input.body
        : typeof input?.quote === 'string'
          ? input.quote
          : typeof input?.text === 'string'
            ? input.text
            : undefined
    return setFeedRepostForUser(userId, feedItemId, {
      mode: modeRaw,
      body: quoteBody,
    })
  }
  return toggleFeedRepostForUser(userId, feedItemId)
}

export async function apiToggleFeedSave(userId: string, feedItemId: string) {
  return toggleFeedSaveForUser(userId, feedItemId)
}

export async function apiListFeedComments(feedItemId: string, viewerId?: string | null) {
  return listFeedComments(feedItemId, viewerId ?? null)
}

export async function apiAddFeedComment(
  userId: string,
  feedItemId: string,
  body: Record<string, unknown>,
) {
  const text = str(body.body ?? body.comment ?? body.text ?? body.content, 4000)
  return addFeedCommentForUser(userId, feedItemId, text)
}

export async function apiDeleteFeedComment(userId: string, commentId: string) {
  return deleteFeedCommentForUser(userId, commentId)
}

export async function apiPublishToFeed(
  userId: string,
  body: Record<string, unknown>,
  actor?: BearerAuth | null,
) {
  const sourceKind = str(body.sourceKind ?? body.kind ?? body.resourceType, 60).trim()
  const sourceId = str(body.sourceId ?? body.id ?? body.resourceId, 120).trim()
  if (!sourceKind || !sourceId) throw new ApiError(400, 'sourceKind and sourceId are required')
  await assertFeedActorSourceAccess(actor, sourceKind, sourceId, 'write')
  return publishObjectForUser(userId, {
    sourceKind,
    sourceId,
    ...(optionalStr(body.category, 40) ? { category: optionalStr(body.category, 40)! } : {}),
    ...(body.title !== undefined ? { title: str(body.title, 206) } : {}),
    ...(body.body !== undefined || body.content !== undefined
      ? { body: str(body.body ?? body.content, 200_000) }
      : {}),
    ...(body.summary !== undefined ? { summary: optionalStr(body.summary, 500) } : {}),
    ...(body.href !== undefined ? { href: optionalStr(body.href, 500) } : {}),
    ...(body.coverColor !== undefined ? { coverColor: optionalStr(body.coverColor, 40) } : {}),
    ...(feedActorFromBody(body, actor) ?? {}),
  })
}

function feedActorResourceKind(kind: string): ObjectAccessKind | null {
  const normalized = kind.trim().toLowerCase()
  if (normalized === 'idea' || normalized === 'note' || normalized === 'notes' || normalized === 'article') return 'note'
  if (normalized === 'goal' || normalized === 'task' || normalized === 'tasks') return 'goal'
  if (normalized === 'event' || normalized === 'events') return 'event'
  if (normalized === 'form' || normalized === 'forms') return 'form'
  if (normalized === 'flow' || normalized === 'workflow' || normalized === 'workflows') return 'flow'
  if (
    normalized === 'agent_session' ||
    normalized === 'agentic_session' ||
    normalized === 'agentic_sessions' ||
    normalized === 'session' ||
    normalized === 'sessions'
  ) {
    return 'agent_session'
  }
  return null
}

export async function assertActorObjectAccess(
  actor: BearerAuth | null | undefined,
  kind: string,
  id: string,
  need: 'read' | 'write',
): Promise<void> {
  if (!actor) return
  const resourceKind = feedActorResourceKind(kind)
  if (resourceKind) {
    await assertActorResourceAccess(actor, resourceKind, id, need)
    return
  }
  if (kind.trim().toLowerCase() === 'agent' && oauthActorWorkspaceRestricted(actor)) {
    if (!oauthActorAllowsWorkspace(actor, actor.userId)) {
      throw new ApiError(403, 'This OAuth client is not allowed to access that workspace', 'workspace_not_allowed')
    }
  }
}

async function assertFeedActorSourceAccess(
  actor: BearerAuth | null | undefined,
  kind: string,
  id: string,
  need: 'read' | 'write',
): Promise<void> {
  await assertActorObjectAccess(actor, kind, id, need)
}

export async function apiUnpublishFromFeed(
  userId: string,
  body: Record<string, unknown>,
  actor?: BearerAuth | null,
) {
  const sourceKind = str(body.sourceKind ?? body.kind ?? body.resourceType, 60).trim()
  const sourceId = str(body.sourceId ?? body.id ?? body.resourceId, 120).trim()
  if (!sourceKind || !sourceId) throw new ApiError(400, 'sourceKind and sourceId are required')
  await assertFeedActorSourceAccess(actor, sourceKind, sourceId, 'write')
  return unpublishObjectForUser(userId, sourceKind, sourceId)
}

export async function apiAttachFeedObject(
  userId: string,
  feedItemId: string,
  body: Record<string, unknown>,
  actor?: BearerAuth | null,
) {
  const entityKind = str(body.entityKind ?? body.kind, 40).trim()
  const entityId = str(body.entityId ?? body.id ?? body.sourceId, 120).trim()
  if (!entityKind || !entityId) throw new ApiError(400, 'entityKind and entityId are required')
  await assertFeedActorSourceAccess(actor, entityKind, entityId, 'write')
  return attachObjectToFeedForUser(userId, feedItemId, {
    entityKind,
    entityId,
    ...(optionalStr(body.title, 206) ? { title: optionalStr(body.title, 206)! } : {}),
    summary: optionalStr(body.summary, 500),
    href: optionalStr(body.href, 500),
  })
}

export async function apiDetachFeedObject(
  userId: string,
  feedItemId: string,
  body: Record<string, unknown>,
  actor?: BearerAuth | null,
) {
  const entityId = str(body.entityId ?? body.id, 120).trim()
  if (!entityId) throw new ApiError(400, 'entityId is required')
  const entityKind = optionalStr(body.entityKind ?? body.kind, 40) ?? ''
  if (entityKind) await assertFeedActorSourceAccess(actor, entityKind, entityId, 'write')
  return detachObjectFromFeedForUser(userId, feedItemId, {
    entityId,
    entityKind: optionalStr(body.entityKind ?? body.kind, 40),
  })
}

export async function apiCreateArticle(
  userId: string,
  body: Record<string, unknown>,
  actor?: BearerAuth | null,
) {
  const tags = Array.isArray(body.tags)
    ? body.tags.filter((tag): tag is string => typeof tag === 'string')
    : []
  return createArticleForUser(userId, {
    ...(optionalStr(body.id, 64) ? { id: optionalStr(body.id, 64)! } : {}),
    title: str(body.title, 206),
    content: str(body.content ?? body.body, 200_000),
    summary: optionalStr(body.summary, 500),
    tags,
    workspaceId: optionalStr(body.workspaceId, 120),
    actor: feedActorFromBody(body, actor) ?? null,
  })
}

export async function apiGetArticle(
  userId: string,
  id: string,
  actor?: BearerAuth | null,
) {
  const idea = await apiGetIdea(userId, id, actor)
  const chapters = await listArticleChaptersForArticle(id, userId)
  return { ...idea, chapters }
}

export async function apiUpdateArticle(
  userId: string,
  id: string,
  body: Record<string, unknown>,
  actor?: BearerAuth | null,
) {
  await apiUpdateIdea(
    userId,
    id,
    { ...body, isArticle: body.isArticle === undefined ? true : body.isArticle },
    'api',
    actor,
  )
  return apiGetArticle(userId, id, actor)
}

export async function apiDeleteArticle(
  userId: string,
  id: string,
  actor?: BearerAuth | null,
) {
  const result = await apiDeleteIdea(userId, id, 'api', actor)
  await syncPublishedObjectToFeed({
    ownerId: userId,
    sourceKind: 'idea',
    sourceId: id,
    published: false,
  }).catch(() => undefined)
  return result
}

export async function apiListArticleChapters(userId: string, articleId: string) {
  return listArticleChaptersForArticle(articleId, userId)
}

export async function apiAddArticleChapter(
  userId: string,
  articleId: string,
  body: Record<string, unknown>,
) {
  return addArticleChapterForUser(userId, articleId, {
    chapterId: optionalStr(body.chapterId, 64) ?? undefined,
    title: optionalStr(body.title, 206) ?? undefined,
    content: body.content === undefined && body.body === undefined
      ? undefined
      : str(body.content ?? body.body, 200_000),
    summary: optionalStr(body.summary, 500),
    label: optionalStr(body.label, 120),
  })
}

export async function apiRemoveArticleChapter(
  userId: string,
  articleId: string,
  chapterId: string,
) {
  return removeArticleChapterForUser(userId, articleId, chapterId)
}

export async function apiReorderArticleChapters(
  userId: string,
  articleId: string,
  body: Record<string, unknown>,
) {
  const chapterIds = Array.isArray(body.chapterIds)
    ? body.chapterIds.map((id) => String(id))
    : []
  return reorderArticleChaptersForUser(userId, articleId, chapterIds)
}
