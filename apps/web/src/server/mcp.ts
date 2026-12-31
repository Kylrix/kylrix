import { AGENT_GUIDE_SERVER_INSTRUCTIONS } from '@kylrix/protocol'
import { harnessIdentityFromHeaders, normalizeHarnessRequestIdentity } from '../lib/harnesses'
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
  scheduleHarnessTouch,
} from './harnesses.server'
import {
  apiAuthStatus,
  assertActorCanMintCredentials,
  assertActorObjectAccess,
  assertActorResourceAccess,
  assertActorWorkspaceGrant,
  assertActorWorkspaceUnrestricted,
  apiGenerateSecret,
  apiBillingStatus,
  apiCreateAgentCheckpoint,
  apiCreateAgentSession,
  apiCreateEvent,
  apiCreateFlow,
  apiCreateForm,
  apiCreateGoal,
  apiCreateIdea,
  apiCreateTag,
  apiCreateTotp,
  apiCreateVaultItem,
  apiCreateWorkspace,
  apiCreateWorkspaceInvite,
  apiAddArticleChapter,
  apiAddFeedComment,
  apiAttachFeedObject,
  apiCreateArticle,
  apiCreateFeedItem,
  apiDeleteFeedComment,
  apiDeleteFeedItem,
  apiDetachFeedObject,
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
  apiAddWorkspaceCollaborator,
  apiDeleteAgentSession,
  apiDeleteEvent,
  apiDeleteFlow,
  apiDeleteTag,
  apiDeleteForm,
  apiDeleteTotp,
  apiDeleteVaultItem,
  apiDeleteWorkspace,
  apiGetAgentGuide,
  apiGetAgentBrief,
  apiGetAgentSession,
  apiGetEvent,
  apiGetFlow,
  apiGetForm,
  apiGetGoal,
  apiGetIdea,
  apiGetTotp,
  apiGetPublicVaultItem,
  apiGetThread,
  apiGetVaultItem,
  apiGetWorkspace,
  apiListAgentCheckpoints,
  apiListFlows,
  apiListFlowRuns,
  apiListFlowPrimitives,
  apiListFlowTemplates,
  apiDraftFlow,
  apiDeleteGoal,
  apiDeleteIdea,
  apiListAgentMessages,
  apiListAgentSessions,
  apiListEvents,
  apiListFormResponses,
  apiListForms,
  apiListGoals,
  apiListIdeas,
  apiListResourceCollaborators,
  apiListSharedWithMe,
  apiListThreadMessages,
  apiListThreads,
  apiListTags,
  apiListTotp,
  apiListVaultItems,
  apiListWorkspaceCollaborators,
  apiListWorkspaceInvites,
  apiListWorkspaces,
  apiInviteCollaborator,
  apiPostAgentMessage,
  apiProfile,
  apiRemoveCollaborator,
  apiRemoveWorkspaceCollaborator,
  apiRespondCollaborator,
  apiResumeAgentSession,
  apiEnsureThread,
  apiSendThreadMessage,
  apiSearch,
  apiSignIn,
  apiSubmitFeedback,
  apiUpdateAgentSession,
  apiUpdateEvent,
  apiUpdateFlow,
  apiUpdateForm,
  apiUpdateGoal,
  apiUpdateIdea,
  apiUpdateTotp,
  apiUpdateVaultItem,
  apiPruneVaultEnvItem,
  apiUpdateWorkspace,
  apiUpdateWorkspaceCollaborator,
  apiUpdateWorkspaceInvite,
  apiRevokeWorkspaceInvite,
  apiUnlockVault,
  apiVaultKeychainStatus,
  apiAppendHarnessMirror,
  apiAttachWorkspaceObject,
  apiCreateHarnessSession,
  apiDeleteArticle,
  apiGetArticle,
  apiListBillingCoins,
  apiListIdentities,
  apiListObjects,
  apiPublishFlow,
  apiSyncAccount,
  apiSyncHandshake,
  apiUpdateArticle,
  resolveMek,
  scopeOk,
} from './api-v1'
import type { ObjectAccessKind } from './api-v1'
import { listPublishableObjectsForUser } from './feed.server'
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
} from './flows.server'
import {
  getPublicFormForId,
  getPublicFormSubmissionForUser,
  submitFormResponseForUser,
} from './forms.server'
import { getPublicGoalById } from './goals.server'
import { getPublicEventById } from './events.server'
import {
  countUnreadNotificationsForUser,
  listNotificationsForUser,
  markAllNotificationsReadForUser,
  markNotificationReadForUser,
} from './notifications.server'
import { getPreferencesForUser, updatePreferencesForUser } from './preferences.server'
import { getMyProfileDetailsForUser, updateProfileForUser } from './profiles.server'
import {
  addNoteCommentForUser,
  addObjectCommentForUser,
  listNoteCommentsForUser,
  listObjectCommentsForUser,
  parseCommentTargetType,
} from './comments.server'
import { moveObjectForUser } from './move.server'
import { reportPublicVaultItem } from './public-vault-safety'
import { readPublicArticle, readPublicIdea } from './public.server'
import {
  apiCreateAgentKey,
  apiInitAgentIdentity,
  apiProvisionAgent,
} from './agent-keys'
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
} from './inbox-api'
import {
  apiCreateCollaboratorToken,
  apiListCollaboratorTokens,
  apiRevokeCollaboratorToken,
  apiUpdateCollaboratorToken,
  assertBoundMcpTool,
} from './access.server'
import { exportAccountDataForUser } from './data-transfer.server'
import {
  apiGetSecurityManager,
  apiReportTokenLeak,
  apiRestrictTokenScopes,
  apiRevokeTokenRemote,
  apiScanTokenActivity,
} from './security-manager.server'
import { listAdminAuditLogsForUser } from './admin-audit'
import { ADMIN_OPERATIONS, isAdminOperation, runAdminOperation } from './admin.server'
import {
  createTokenForUser,
  getEnclaveEnvelopeForPat,
  getOwnedToken,
  listTokensForUser,
  normalizeScopes,
  revokeTokenForUser,
  scopeCatalog,
  updateTokenScopesForUser,
} from './pats.server'
import type { BearerAuth } from './pats'
import type { PatScope } from './scopes'
import type { AgentToolDescriptor } from './agent-tool-types'
import {
  FlowBindingService,
  objectScopeKey,
  workspaceScopeKey,
} from './flow-bindings'
import type { FlowSurface } from './flow-bindings'
import { FlowInstallService, normalizeScope } from './flow-installs'
import { runServerFlow } from './flow-runtime'
import {
  cancelScheduledJob,
  createScheduledJob,
  listScheduledJobs,
  rescheduleJob,
} from './scheduler'
import { db } from './db/client'
import { resolveBillingEmail, startCheckoutForUser } from './billing/checkout-actions'
import {
  claimActorUsername,
  sendActorEmailOtp,
  sendActorEmailVerification,
  sendActorTelegramOtp,
  setActorMasterPassword,
  verifyActorEmail,
  verifyActorEmailOtp,
  verifyActorTelegramOtp,
} from './actor-auth'
import { trustedClientIp } from './client-ip'
import { mcpResourceMetadataUrl } from './public-origin'
import { claimCouponForUser } from './billing/coupons.server'
import {
  cancelBillingPayment,
  getBillingPayment,
  listBillingPayments,
  refreshBillingPayment,
  resumeBillingPayment,
} from './billing/payments.server'
import { workflows } from './db/schema'
import { inArray } from 'drizzle-orm'
import {
  isTrashKind,
  listTrashForUser,
  purgeTrashItemForUser,
  restoreTrashItemForUser,
} from './trash.server'
import {
  auditActorFromBearer,
  auditRequestMetaFromRequest,
  extractResourceId,
  extractWorkspaceId,
  recordAuditEvent,
} from './audit'

import type { JsonObject } from '../lib/json-value'

type McpToolContext = { request: Request }

type ToolDef = {
  name: string
  description: string
  resource: string
  field: 'read' | 'write'
  /** Explicit scope when a tool is not expressible as resource:read/write. */
  scope?: string
  /** Alternative explicit scopes where any one grants access. */
  scopeAny?: readonly string[]
  /** Resolve a per-call scope when the resource depends on arguments. */
  scopeForArgs?: (args: JsonObject, field: 'read' | 'write') => string | null
  inputSchema: JsonObject
  run: (auth: BearerAuth, args: JsonObject, ctx?: McpToolContext) => Promise<unknown>
}

type PublicToolDef = {
  name: string
  description: string
  resource: string
  field: 'read' | 'write'
  inputSchema: JsonObject
  run: (args: JsonObject, ctx: McpToolContext) => Promise<unknown>
}

function commentResourceScope(targetTypeRaw: unknown): { resource: string; objectType: ObjectAccessKind; isNote: boolean } {
  const normalized = String(targetTypeRaw ?? 'note').trim().toLowerCase()
  if (!normalized || normalized === 'note' || normalized === 'notes' || normalized === 'idea' || normalized === 'ideas') {
    return { resource: 'notes', objectType: 'note', isNote: true }
  }
  if (normalized === 'agent' || normalized === 'agents') {
    return { resource: 'agents', objectType: 'agent_session', isNote: false }
  }
  if (normalized === 'goals') return { resource: 'goals', objectType: 'goal', isNote: false }
  if (normalized === 'events') return { resource: 'events', objectType: 'event', isNote: false }
  if (normalized === 'forms') return { resource: 'forms', objectType: 'form', isNote: false }
  if (normalized === 'flows') return { resource: 'flows', objectType: 'flow', isNote: false }
  if (normalized === 'totp' || normalized === 'authenticator' || normalized === 'authenticators') {
    return { resource: 'vault', objectType: 'totp', isNote: false }
  }
  if (normalized === 'vault' || normalized === 'vault_item') {
    return { resource: 'vault', objectType: 'vault', isNote: false }
  }
  const objectType = parseCommentTargetType(normalized)
  const resource =
    objectType === 'goal'
      ? 'goals'
      : objectType === 'event'
        ? 'events'
        : objectType === 'form'
          ? 'forms'
          : objectType === 'flow'
            ? 'flows'
            : objectType === 'agent_session'
              ? 'agents'
              : 'vault'
  return { resource, objectType, isNote: false }
}

function commentScopeForArgs(args: JsonObject, field: 'read' | 'write'): string {
  const targetType = args.targetType ?? args.resourceType ?? args.kind ?? 'note'
  return `${commentResourceScope(targetType).resource}:${field}`
}

function assertCommentScope(auth: BearerAuth, args: JsonObject, field: 'read' | 'write') {
  const targetType = args.targetType ?? args.resourceType ?? args.kind ?? 'note'
  const { resource } = commentResourceScope(targetType)
  if (!scopeOk(auth.scopes, resource, field)) {
    throw new Error(`This token lacks the ${resource}:${field} permission`)
  }
}

const stringProp = (description: string) => ({ type: 'string', description })
const numberProp = (description: string) => ({ type: 'number', description })
const toolMek = (args: JsonObject, ctx?: McpToolContext): Uint8Array<ArrayBuffer> | null =>
  resolveMek(args.mek) ?? resolveMek(ctx?.request.headers.get('x-mek'))
const booleanProp = (description: string) => ({ type: 'boolean', description })

const listQueryProps = {
  workspaceId: stringProp('Optional workspace to read from. Omit for personal items only.'),
  limit: numberProp('Maximum rows to return (capped at 200).'),
}

function listOpts(args: JsonObject) {
  return {
    workspaceId: typeof args.workspaceId === 'string' ? args.workspaceId : undefined,
    limit: typeof args.limit === 'number' ? args.limit : undefined,
  }
}

const TOOLS: ToolDef[] = [
  {
    name: 'get_agent_guide',
    description:
      'Read the versioned Kylrix agent guide: workspace-per-repo mapping, the exact AGENTS.md instruction block, and when to update ideas, goals, and agent session checkpoints. Call at session start and after MCP reconnect; pass existingVersion to detect staleness.',
    resource: 'profile',
    field: 'read',
    inputSchema: {
      type: 'object',
      properties: {
        workspaceId: stringProp('Optional workspace this session belongs to'),
        repo: stringProp('Optional repository or project name'),
        existingVersion: stringProp('Version from the current AGENTS.md Kylrix block, if any'),
      },
    },
    run: async (_auth, args) =>
      apiGetAgentGuide({
        workspaceId: typeof args.workspaceId === 'string' ? args.workspaceId : null,
        repo: typeof args.repo === 'string' ? args.repo : null,
        existingVersion: typeof args.existingVersion === 'string' ? args.existingVersion : null,
      }),
  },
  {
    name: 'send_actor_email_verification',
    description:
      'Attach an email address to this existing authenticated account and send a 6-digit verification code to it. Requires a bearer token. Verifying an email allows claim_actor_username and enables web sign-in with Google/GitHub using that same verified email to reach this account. The code is emailed by Kylrix and never returned by the API. Rate limited per IP and actor.',
    resource: 'profile',
    field: 'read',
    inputSchema: {
      type: 'object',
      properties: {
        email: stringProp('Email address to attach and verify for this actor'),
      },
      required: ['email'],
    },
    run: (auth, args, ctx) =>
      sendActorEmailVerification(auth.userId, args, {
        clientKey: trustedClientIp(ctx!.request),
      }),
  },
  {
    name: 'verify_actor_email',
    description:
      'Verify the email attached to this actor using the 6-digit code sent by send_actor_email_verification. Once verified, the 6-month unverified wipe timer is removed, standard plan rate limits unlock, claim_actor_username becomes available, and Google/GitHub web sign-in with the same verified email links to this same actor (accountId).',
    resource: 'profile',
    field: 'read',
    inputSchema: {
      type: 'object',
      properties: {
        code: stringProp('6-digit verification code from the email'),
      },
      required: ['code'],
    },
    run: (auth, args, ctx) =>
      verifyActorEmail(auth.userId, args, {
        clientKey: trustedClientIp(ctx!.request),
      }),
  },
  {
    name: 'claim_actor_username',
    description:
      'Claim or change the public @username for this actor. Requires a verified email (call send_actor_email_verification then verify_actor_email first); usernames cannot be acquired before verification. Username must be 3-32 chars: lowercase letters, numbers, dots, or underscores. Email-OTP signup accounts start with an auto-assigned username; call this to pick a preferred handle.',
    resource: 'profile',
    field: 'read',
    inputSchema: {
      type: 'object',
      properties: {
        username: stringProp('Desired username (3-32 chars: a-z, 0-9, ., _; leading @ is ignored)'),
      },
      required: ['username'],
    },
    run: (auth, args) => claimActorUsername(auth.userId, args),
  },
  {
    name: 'set_actor_master_password',
    description:
      'Set or change the master password (min 16 chars) for this actor. By default Kylrix wraps the existing vault MEK with your master password while keeping managed unlock enabled alongside it, so managed keychain only turns off when you explicitly pass disableManaged: true (selfCustodialOnly alias). Personal keychain setup adopts the existing managed MEK, removing escrow dependence. On a self-custodial account changing the password requires currentMasterPass. WARNING: disabling managed unlock makes this vault unrecoverable without the master password; losing it means permanent loss of encrypted data and access. API/MCP access recovery uses email OTP or owner-approved pairing/OAuth, not this passphrase.',
    resource: 'profile',
    field: 'read',
    inputSchema: {
      type: 'object',
      properties: {
        masterPass: stringProp('New master password (minimum 16 characters)'),
        currentMasterPass: stringProp('Current master password (required to change password once managed unlock is disabled)'),
        disableManaged: booleanProp('Explicitly disable managed unlock after wrapping (default false; managed stays enabled)'),
      },
      required: ['masterPass'],
    },
    run: (auth, args) => setActorMasterPassword(auth.userId, args),
  },
  {
    name: 'whoami',
    description: 'Show the signed-in account behind this token.',
    resource: 'profile',
    field: 'read',
    inputSchema: { type: 'object', properties: {} },
    run: (auth) => apiProfile(auth.userId, auth),
  },
  {
    name: 'get_my_profile',
    description: 'Read the signed-in account profile, public handle, and editable profile details (display name, bio, website, banner).',
    resource: 'profile',
    field: 'read',
    inputSchema: { type: 'object', properties: {} },
    run: async (auth) => ({
      ...(await apiProfile(auth.userId, auth)),
      details: await getMyProfileDetailsForUser(auth.userId),
    }),
  },
  {
    name: 'export_user_data',
    description: 'Export every idea, goal, event, form, flow, vault item, and TOTP row you own.',
    resource: 'profile',
    field: 'read',
    inputSchema: { type: 'object', properties: {} },
    run: async (auth) => {
      assertActorWorkspaceUnrestricted(
        auth,
        'This OAuth client is limited to selected workspaces and cannot export the full account',
      )
      const required: PatScope[] = [
        'profile:read',
        'notes:read',
        'goals:read',
        'events:read',
        'forms:read',
        'flows:read',
        'vault:read',
      ]
      const missing = required.filter((scope) => !auth.scopes.includes(scope))
      if (missing.length > 0) {
        throw new Error(`Exporting account data requires: ${missing.join(', ')}`)
      }
      return exportAccountDataForUser(auth.userId)
    },
  },
  {
    name: 'list_workspaces',
    description: 'List the workspaces this account can open.',
    resource: 'workspaces',
    field: 'read',
    inputSchema: { type: 'object', properties: {} },
    run: (auth) => apiListWorkspaces(auth.userId, auth),
  },
  {
    name: 'create_workspace',
    description: 'Create a workspace (project) and join it as owner.',
    resource: 'workspaces',
    field: 'write',
    inputSchema: {
      type: 'object',
      properties: {
        name: stringProp('Workspace name'),
        description: stringProp('Short description'),
      },
      required: ['name'],
    },
    run: (auth, args) => apiCreateWorkspace(auth.userId, args, auth),
  },
  {
    name: 'list_ideas',
    description:
      'List ideas and notes, newest first. Pass workspaceId to read a workspace; omit it for personal notes.',
    resource: 'notes',
    field: 'read',
    inputSchema: { type: 'object', properties: { ...listQueryProps } },
    run: (auth, args) => apiListIdeas(auth.userId, listOpts(args), auth),
  },
  {
    name: 'create_idea',
    description: 'Create a new idea or note.',
    resource: 'notes',
    field: 'write',
    inputSchema: {
      type: 'object',
      properties: {
        id: stringProp('Optional explicit id'),
        title: stringProp('Short title'),
        content: stringProp('Body text in markdown'),
        tags: { type: 'array', items: { type: 'string' } },
        isPublic: { type: 'boolean', description: 'Make shareable (paired with isGuest)' },
        isGuest: { type: 'boolean', description: 'Alias for isPublic' },
        isArticle: { type: 'boolean', description: 'Mark as a long-form article' },
        workspaceId: stringProp('Optional workspace to file it under'),
      },
      required: ['title'],
    },
    run: (auth, args) => apiCreateIdea(auth.userId, args, 'mcp', auth),
  },
  {
    name: 'update_idea',
    description: 'Update an idea title, content, tags, or pin state.',
    resource: 'notes',
    field: 'write',
    inputSchema: {
      type: 'object',
      properties: {
        id: stringProp('Idea id'),
        title: stringProp('New title'),
        content: stringProp('New body'),
        tags: { type: 'array', items: { type: 'string' } },
        isPinned: { type: 'boolean' },
        isPublic: { type: 'boolean', description: 'Share publicly/with guests (paired with isGuest)' },
        isGuest: { type: 'boolean', description: 'Alias for isPublic' },
        isArticle: { type: 'boolean', description: 'Toggle article flag' },
        isPublished: { type: 'boolean', description: 'Explicit feed publication toggle' },
      },
      required: ['id'],
    },
    run: (auth, args) => apiUpdateIdea(auth.userId, String(args.id), args, 'mcp', auth),
  },
  {
    name: 'delete_idea',
    description: 'Move an idea to the trash.',
    resource: 'notes',
    field: 'write',
    inputSchema: { type: 'object', properties: { id: stringProp('Idea id') }, required: ['id'] },
    run: (auth, args) => apiDeleteIdea(auth.userId, String(args.id), 'mcp', auth),
  },
  {
    name: 'list_feed',
    description:
      'Read the public feed, including first-class feed posts and published objects (articles, forms, goals, events, flows, agent sessions, agents). Filter by category or author handle.',
    resource: 'feed',
    field: 'read',
    inputSchema: {
      type: 'object',
      properties: {
        limit: numberProp('Maximum items to return'),
        category: stringProp('Filter by category, e.g. article, update, form, progress'),
        authorHandle: stringProp('Filter by author handle'),
        sourceKind: stringProp('Filter by source kind'),
      },
    },
    run: (auth, args) =>
      apiListFeed({
        limit: typeof args.limit === 'number' ? args.limit : undefined,
        category: typeof args.category === 'string' ? args.category : null,
        sourceKind: typeof args.sourceKind === 'string' ? args.sourceKind : null,
        authorHandle:
          typeof args.authorHandle === 'string'
            ? args.authorHandle
            : typeof args.handle === 'string'
              ? args.handle
              : null,
        viewerId: auth.userId,
      }),
  },
  {
    name: 'get_feed_item',
    description: 'Read one feed item by id, including its attached object snapshots.',
    resource: 'feed',
    field: 'read',
    inputSchema: {
      type: 'object',
      properties: { id: stringProp('Feed item id') },
      required: ['id'],
    },
    run: (auth, args) => apiGetFeedItem(auth.userId, String(args.id)),
  },
  {
    name: 'create_feed_item',
    description:
      'Publish a first-class feed post. Attach any allowed objects (ideas, goals, events, forms, flows, agent sessions, agents, or other feed items). Agents may publish under any actor identity by passing actorKind/actorId/actorName/actorHandle/actorAvatarUrl; ownership remains the signed-in human account. Vault items and auth codes are rejected.',
    resource: 'feed',
    field: 'write',
    inputSchema: {
      type: 'object',
      properties: {
        id: stringProp('Optional explicit id'),
        title: stringProp('Post title'),
        body: stringProp('Markdown body'),
        summary: stringProp('Short summary'),
        category: stringProp('Category, e.g. update, progress, release, announcement'),
        format: stringProp('Post format, e.g. post, article, update'),
        coverColor: stringProp('Accent color hex'),
        href: stringProp('Optional link for the post'),
        objects: {
          type: 'array',
          description: 'Objects to attach: { entityKind, entityId, title?, summary?, href? }',
          items: { type: 'object' },
        },
        attachments: {
          type: 'array',
          description: 'Alias for objects',
          items: { type: 'object' },
        },
        actorKind: stringProp('Identity kind (user, agent, system)'),
        actorId: stringProp('Identity id'),
        actorName: stringProp('Display name to publish as'),
        actorHandle: stringProp('Handle to publish as'),
        actorAvatarUrl: stringProp('Avatar URL to publish as'),
      },
      required: ['title'],
    },
    run: (auth, args) => apiCreateFeedItem(auth.userId, args, auth),
  },
  {
    name: 'update_feed_item',
    description: 'Update a feed post title, body, category, pin state, publication state, or attached objects.',
    resource: 'feed',
    field: 'write',
    inputSchema: {
      type: 'object',
      properties: {
        id: stringProp('Feed item id'),
        expectedUpdatedAt: stringProp('Optimistic concurrency timestamp'),
        title: stringProp('New title'),
        body: stringProp('New markdown body'),
        content: stringProp('Alias for body'),
        summary: stringProp('New summary'),
        category: stringProp('New category'),
        format: stringProp('New format'),
        coverColor: stringProp('New accent color'),
        isPinned: { type: 'boolean' },
        isPublished: { type: 'boolean' },
        href: stringProp('New link'),
        objects: {
          type: 'array',
          description: 'Replacement attached objects list',
          items: { type: 'object' },
        },
        attachments: {
          type: 'array',
          description: 'Alias for objects',
          items: { type: 'object' },
        },
      },
      required: ['id'],
    },
    run: (auth, args) => apiUpdateFeedItem(auth.userId, String(args.id), args),
  },
  {
    name: 'delete_feed_item',
    description: 'Remove a feed post.',
    resource: 'feed',
    field: 'write',
    inputSchema: {
      type: 'object',
      properties: { id: stringProp('Feed item id') },
      required: ['id'],
    },
    run: (auth, args) => apiDeleteFeedItem(auth.userId, String(args.id)),
  },
  {
    name: 'like_feed_item',
    description: 'Toggle your like on a feed post and return updated like/comment/repost counts.',
    resource: 'feed',
    field: 'write',
    inputSchema: {
      type: 'object',
      properties: { id: stringProp('Feed item id') },
      required: ['id'],
    },
    run: (auth, args) => apiToggleFeedLike(auth.userId, String(args.id)),
  },
  {
    name: 'save_feed_item',
    description: 'Toggle saving a feed post (bookmark). Returns updated saved state along with interaction counts.',
    resource: 'feed',
    field: 'write',
    inputSchema: {
      type: 'object',
      properties: { id: stringProp('Feed item id') },
      required: ['id'],
    },
    run: (auth, args) => apiToggleFeedSave(auth.userId, String(args.id)),
  },
  {
    name: 'repost_feed_item',
    description:
      'Repost or quote a feed post, or remove your repost. Omit mode to toggle a plain repost.',
    resource: 'feed',
    field: 'write',
    inputSchema: {
      type: 'object',
      properties: {
        id: stringProp('Feed item id'),
        mode: {
          type: 'string',
          enum: ['repost', 'quote', 'remove'],
          description: 'repost (default toggle), quote (requires body), or remove.',
        },
        body: stringProp('Quote text when mode is quote'),
      },
      required: ['id'],
    },
    run: (auth, args) => apiToggleFeedRepost(auth.userId, String(args.id), args),
  },
  {
    name: 'list_feed_comments',
    description: 'List comments on a feed post.',
    resource: 'feed',
    field: 'read',
    inputSchema: {
      type: 'object',
      properties: { feedItemId: stringProp('Feed item id') },
      required: ['feedItemId'],
    },
    run: (auth, args) => apiListFeedComments(String(args.feedItemId), auth.userId),
  },
  {
    name: 'add_feed_comment',
    description: 'Comment on a feed post.',
    resource: 'feed',
    field: 'write',
    inputSchema: {
      type: 'object',
      properties: {
        feedItemId: stringProp('Feed item id'),
        body: stringProp('Comment text'),
      },
      required: ['feedItemId', 'body'],
    },
    run: (auth, args) =>
      apiAddFeedComment(auth.userId, String(args.feedItemId), { body: args.body }),
  },
  {
    name: 'delete_feed_comment',
    description: 'Delete a comment on a feed post (comment author or post owner).',
    resource: 'feed',
    field: 'write',
    inputSchema: {
      type: 'object',
      properties: { id: stringProp('Comment id') },
      required: ['id'],
    },
    run: (auth, args) => apiDeleteFeedComment(auth.userId, String(args.id)),
  },
  {
    name: 'list_feed_publishable',
    description:
      'List your publishable objects (ideas, goals, events, forms, flows, agent sessions, agents) with ids and publication state so you can publish or attach them.',
    resource: 'feed',
    field: 'read',
    inputSchema: { type: 'object', properties: {} },
    run: (auth) => listPublishableObjectsForUser(auth.userId, auth),
  },
  {
    name: 'publish_to_feed',
    description:
      'Publish an existing object to the feed by sourceKind and sourceId, setting isPublished and creating/updating its feed item. Allowed kinds: idea, goal, event, form, flow, agent_session, agent. Vault items and auth codes cannot be published. Agents may supply actor identity fields.',
    resource: 'feed',
    field: 'write',
    inputSchema: {
      type: 'object',
      properties: {
        sourceKind: stringProp('Object kind: idea, goal, event, form, flow, agent_session, agent'),
        sourceId: stringProp('Object id'),
        category: stringProp('Optional feed category'),
        title: stringProp('Optional feed title override'),
        body: stringProp('Optional feed body override'),
        summary: stringProp('Optional summary override'),
        coverColor: stringProp('Optional accent color'),
        actorKind: stringProp('Identity kind'),
        actorId: stringProp('Identity id'),
        actorName: stringProp('Display name to publish as'),
        actorHandle: stringProp('Handle to publish as'),
        actorAvatarUrl: stringProp('Avatar URL to publish as'),
      },
      required: ['sourceKind', 'sourceId'],
    },
    run: (auth, args) => apiPublishToFeed(auth.userId, args, auth),
  },
  {
    name: 'unpublish_from_feed',
    description: 'Unpublish an object from the feed and clear its isPublished state.',
    resource: 'feed',
    field: 'write',
    inputSchema: {
      type: 'object',
      properties: {
        sourceKind: stringProp('Object kind'),
        sourceId: stringProp('Object id'),
      },
      required: ['sourceKind', 'sourceId'],
    },
    run: (auth, args) => apiUnpublishFromFeed(auth.userId, args, auth),
  },
  {
    name: 'attach_feed_object',
    description:
      'Attach any allowed existing object to a feed item as a contained reference (idea, goal, event, form, flow, agent session, agent, or feed item).',
    resource: 'feed',
    field: 'write',
    inputSchema: {
      type: 'object',
      properties: {
        feedItemId: stringProp('Feed item id'),
        entityKind: stringProp('Object kind'),
        entityId: stringProp('Object id'),
        title: stringProp('Optional snapshot title'),
        summary: stringProp('Optional snapshot summary'),
        href: stringProp('Optional snapshot link'),
      },
      required: ['feedItemId', 'entityKind', 'entityId'],
    },
    run: (auth, args) => apiAttachFeedObject(auth.userId, String(args.feedItemId), args, auth),
  },
  {
    name: 'detach_feed_object',
    description: 'Remove an attached object from a feed item.',
    resource: 'feed',
    field: 'write',
    inputSchema: {
      type: 'object',
      properties: {
        feedItemId: stringProp('Feed item id'),
        entityId: stringProp('Attached object id'),
        entityKind: stringProp('Optional object kind'),
      },
      required: ['feedItemId', 'entityId'],
    },
    run: (auth, args) => apiDetachFeedObject(auth.userId, String(args.feedItemId), args, auth),
  },
  {
    name: 'create_article',
    description:
      'Create a long-form article draft (an idea with article chapters). Creation never publishes to the feed; call publish_to_feed, update_article with isPublished, or publish separately. Agents may publish under any actor identity fields while ownership remains the human account.',
    resource: 'feed',
    field: 'write',
    inputSchema: {
      type: 'object',
      properties: {
        id: stringProp('Optional explicit id'),
        title: stringProp('Article title'),
        content: stringProp('Article body in markdown (alias: body)'),
        body: stringProp('Alias for content'),
        summary: stringProp('Short summary'),
        tags: { type: 'array', items: { type: 'string' } },
        workspaceId: stringProp('Optional workspace'),
        actorKind: stringProp('Identity kind'),
        actorId: stringProp('Identity id'),
        actorName: stringProp('Display name to publish as'),
        actorHandle: stringProp('Handle to publish as'),
        actorAvatarUrl: stringProp('Avatar URL to publish as'),
      },
      required: ['title'],
    },
    run: (auth, args) => apiCreateArticle(auth.userId, args, auth),
  },
  {
    name: 'list_article_chapters',
    description: 'List the ordered chapters of an article.',
    resource: 'feed',
    field: 'read',
    inputSchema: {
      type: 'object',
      properties: { articleId: stringProp('Article idea id') },
      required: ['articleId'],
    },
    run: (auth, args) => apiListArticleChapters(auth.userId, String(args.articleId)),
  },
  {
    name: 'add_article_chapter',
    description:
      'Add a chapter to an article. Pass an existing idea chapterId, or create a new chapter idea with title/content.',
    resource: 'feed',
    field: 'write',
    inputSchema: {
      type: 'object',
      properties: {
        articleId: stringProp('Article idea id'),
        chapterId: stringProp('Existing idea id to use as the chapter'),
        title: stringProp('New chapter idea title'),
        content: stringProp('New chapter idea content'),
        summary: stringProp('Optional chapter summary'),
        label: stringProp('Optional sidebar label'),
      },
      required: ['articleId'],
    },
    run: (auth, args) => apiAddArticleChapter(auth.userId, String(args.articleId), args),
  },
  {
    name: 'remove_article_chapter',
    description: 'Remove a chapter from an article (the chapter idea itself is kept).',
    resource: 'feed',
    field: 'write',
    inputSchema: {
      type: 'object',
      properties: {
        articleId: stringProp('Article idea id'),
        chapterId: stringProp('Chapter idea id'),
      },
      required: ['articleId', 'chapterId'],
    },
    run: (auth, args) =>
      apiRemoveArticleChapter(auth.userId, String(args.articleId), String(args.chapterId)),
  },
  {
    name: 'reorder_article_chapters',
    description: 'Reorder the chapters of an article using an ordered list of chapter ids.',
    resource: 'feed',
    field: 'write',
    inputSchema: {
      type: 'object',
      properties: {
        articleId: stringProp('Article idea id'),
        chapterIds: { type: 'array', items: { type: 'string' } },
      },
      required: ['articleId', 'chapterIds'],
    },
    run: (auth, args) => apiReorderArticleChapters(auth.userId, String(args.articleId), args),
  },
  {
    name: 'list_goals',
    description:
      'List goals and their statuses. Pass workspaceId to read a workspace; omit it for personal goals.',
    resource: 'goals',
    field: 'read',
    inputSchema: {
      type: 'object',
      properties: {
        ...listQueryProps,
        status: { type: 'string', enum: ['todo', 'in_progress', 'done', 'blocked'] },
      },
    },
    run: (auth, args) =>
      apiListGoals(
        auth.userId,
        {
          ...listOpts(args),
          status: typeof args.status === 'string' ? args.status : undefined,
        },
        auth,
      ),
  },
  {
    name: 'create_goal',
    description: 'Create a goal with a todo status.',
    resource: 'goals',
    field: 'write',
    inputSchema: {
      type: 'object',
      properties: {
        id: stringProp('Optional explicit id'),
        title: stringProp('Goal title'),
        description: stringProp('Details'),
        status: { type: 'string', enum: ['todo', 'in_progress', 'done', 'blocked'], description: 'Initial status (default todo)' },
        priority: { type: 'string', enum: ['low', 'medium', 'high'] },
        dueDate: stringProp('ISO date'),
        tags: { type: 'array', items: { type: 'string' } },
        workspaceId: stringProp('Optional workspace'),
      },
      required: ['title'],
    },
    run: (auth, args) => apiCreateGoal(auth.userId, args, 'mcp', auth),
  },
  {
    name: 'update_goal',
    description: 'Update a goal. Set status to todo, in_progress, done, or blocked.',
    resource: 'goals',
    field: 'write',
    inputSchema: {
      type: 'object',
      properties: {
        id: stringProp('Goal id'),
        title: stringProp('New title'),
        description: stringProp('New details'),
        status: { type: 'string', enum: ['todo', 'in_progress', 'done', 'blocked'] },
        priority: { type: 'string', enum: ['low', 'medium', 'high'] },
        dueDate: stringProp('ISO date'),
        tags: { type: 'array', items: { type: 'string' } },
        isPublic: { type: 'boolean', description: 'Share publicly/with guests (paired with isGuest)' },
        isGuest: { type: 'boolean', description: 'Alias for isPublic' },
        isPublished: { type: 'boolean', description: 'Explicit feed publication toggle' },
      },
      required: ['id'],
    },
    run: (auth, args) => apiUpdateGoal(auth.userId, String(args.id), args, 'mcp', auth),
  },
  {
    name: 'delete_goal',
    description: 'Move a goal to the trash.',
    resource: 'goals',
    field: 'write',
    inputSchema: { type: 'object', properties: { id: stringProp('Goal id') }, required: ['id'] },
    run: (auth, args) => apiDeleteGoal(auth.userId, String(args.id), 'mcp', auth),
  },
  {
    name: 'list_events',
    description:
      'List calendar events. Pass workspaceId to read a workspace; omit it for personal events.',
    resource: 'events',
    field: 'read',
    inputSchema: { type: 'object', properties: { ...listQueryProps } },
    run: (auth, args) => apiListEvents(auth.userId, listOpts(args), auth),
  },
  {
    name: 'create_event',
    description: 'Create a calendar event.',
    resource: 'events',
    field: 'write',
    inputSchema: {
      type: 'object',
      properties: {
        id: stringProp('Optional explicit id'),
        title: stringProp('Event title'),
        startTime: stringProp('ISO start time'),
        endTime: stringProp('ISO end time'),
        description: stringProp('Details'),
        location: stringProp('Place'),
        meetingUrl: stringProp('Optional meeting URL'),
        isAllDay: { type: 'boolean', description: 'All-day event' },
        workspaceId: stringProp('Optional workspace'),
      },
      required: ['title', 'startTime'],
    },
    run: (auth, args) => apiCreateEvent(auth.userId, args, 'mcp', auth),
  },
  {
    name: 'list_chats',
    description:
      'List inbox conversations for the current actor, ranked by interaction count and recency. Includes workspace inboxes, direct messages, agent DMs, and group inboxes.',
    resource: 'chats',
    field: 'read',
    inputSchema: {
      type: 'object',
      properties: {
        limit: numberProp('Maximum conversations to return'),
      },
    },
    run: (auth, args) =>
      inboxApiListConversations(auth, {
        limit: typeof args.limit === 'number' ? args.limit : undefined,
      }),
  },
  {
    name: 'ensure_workspace_inbox',
    description:
      'Mint or return the single inbox for a workspace (idempotent), or the personal inbox when workspaceId is omitted.',
    resource: 'chats',
    field: 'write',
    inputSchema: {
      type: 'object',
      properties: {
        workspaceId: stringProp('Workspace id; omit for the personal inbox'),
        workspaceName: stringProp('Workspace display name when creating the inbox'),
      },
    },
    run: (auth, args) => inboxApiEnsureWorkspaceInbox(auth, args),
  },
  {
    name: 'list_chat_messages',
    description:
      'Read the messages in an inbox conversation, optionally limited to a channel. Each message includes replyTo when it directly replies to another message.',
    resource: 'chats',
    field: 'read',
    inputSchema: {
      type: 'object',
      properties: {
        conversationId: stringProp('Conversation id'),
        channelId: stringProp('Optional channel id or slug'),
        limit: numberProp('Maximum messages to return'),
        before: stringProp('Only messages before this ISO timestamp'),
        asAgentId: stringProp('Optional owned agent id to act as'),
      },
      required: ['conversationId'],
    },
    run: (auth, args) =>
      inboxApiListMessages(auth, String(args.conversationId), {
        channelId: typeof args.channelId === 'string' ? args.channelId : undefined,
        limit: typeof args.limit === 'number' ? args.limit : undefined,
        before: typeof args.before === 'string' ? args.before : undefined,
        asAgentId: typeof args.asAgentId === 'string' ? args.asAgentId : undefined,
      }),
  },
  {
    name: 'send_chat_message',
    description:
      'Send a message into an inbox conversation or channel. Prefer direct replies when responding to a specific message: pass the source message replyToMessageId, which links the reply and routes it into that message channel automatically. channelId can still be passed for a standalone message; omit it for general. Pass asAgentId to speak as one of your owned agents.',
    resource: 'chats',
    field: 'write',
    inputSchema: {
      type: 'object',
      properties: {
        conversationId: stringProp('Conversation id'),
        content: stringProp('Message text'),
        channelId: stringProp('Optional channel id or slug for a standalone message'),
        replyToMessageId: stringProp('Preferred when replying: source message id being replied to; links the reply and uses that message channel'),
        asAgentId: stringProp('Optional owned agent id to speak as'),
        isEncrypted: booleanProp('Mark as client-encrypted ciphertext'),
      },
      required: ['conversationId', 'content'],
    },
    run: (auth, args) => inboxApiSendMessage(auth, String(args.conversationId), args),
  },
  {
    name: 'get_chat',
    description: 'Read one inbox conversation with its participants and latest message.',
    resource: 'chats',
    field: 'read',
    inputSchema: {
      type: 'object',
      properties: { conversationId: stringProp('Conversation id') },
      required: ['conversationId'],
    },
    run: (auth, args) => inboxApiGetConversation(auth, String(args.conversationId)),
  },
  {
    name: 'create_chat',
    description:
      'Create a direct chat with a user or agent, create a group inbox (not tied to a workspace), or post into an existing conversation. When replying to a specific message, pass replyToMessageId so the reply is linked and stays in that message channel; otherwise pass channelId for a standalone message. Use participants/participantId and optional workspaceId + inboxType for workspace/personal inboxes.',
    resource: 'chats',
    field: 'write',
    inputSchema: {
      type: 'object',
      properties: {
        participantId: stringProp('User or agent id for a direct chat'),
        participants: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              id: stringProp('User or agent id'),
              kind: { type: 'string', enum: ['user', 'agent'] },
            },
            required: ['id'],
          },
        },
        type: { type: 'string', enum: ['direct', 'group'] },
        inboxType: stringProp('Optional: workspace, personal, group, direct, agent_direct'),
        name: stringProp('Chat or group name'),
        title: stringProp('Alias for name'),
        conversationId: stringProp('Existing conversation id to post into'),
        channelId: stringProp('Optional channel id or slug for the posted message'),
        replyToMessageId: stringProp('Preferred when replying: source message id being replied to; links the reply and uses that message channel'),
        initialMessage: stringProp('Optional first message'),
        message: stringProp('Alias for the first message'),
        content: stringProp('Alias for the first message'),
        workspaceId: stringProp('Optional workspace (workspace inbox)'),
        workspaceName: stringProp('Optional workspace name'),
        asAgentId: stringProp('Optional owned agent id to speak as'),
        isEncrypted: booleanProp('Mark the first message as client-encrypted'),
      },
    },
    run: (auth, args) => inboxApiCreateConversation(auth, args),
  },
  {
    name: 'delete_chat',
    description: 'Delete an inbox conversation for the current actor.',
    resource: 'chats',
    field: 'write',
    inputSchema: {
      type: 'object',
      properties: { conversationId: stringProp('Conversation id') },
      required: ['conversationId'],
    },
    run: (auth, args) => inboxApiDeleteConversation(auth, String(args.conversationId)),
  },
  {
    name: 'mark_chat_read',
    description: 'Mark an inbox conversation as read for the current actor.',
    resource: 'chats',
    field: 'write',
    inputSchema: {
      type: 'object',
      properties: { conversationId: stringProp('Conversation id') },
      required: ['conversationId'],
    },
    run: (auth, args) => inboxApiMarkRead(auth, String(args.conversationId)),
  },
  {
    name: 'list_chat_channels',
    description: 'List the channels in an inbox conversation.',
    resource: 'chats',
    field: 'read',
    inputSchema: {
      type: 'object',
      properties: { conversationId: stringProp('Conversation id') },
      required: ['conversationId'],
    },
    run: (auth, args) => inboxApiListChannels(auth, String(args.conversationId)),
  },
  {
    name: 'create_chat_channel',
    description: 'Create a channel inside a workspace, personal, or group inbox.',
    resource: 'chats',
    field: 'write',
    inputSchema: {
      type: 'object',
      properties: {
        conversationId: stringProp('Conversation id'),
        name: stringProp('Channel name'),
        slug: stringProp('Optional channel slug'),
        asAgentId: stringProp('Optional owned agent id to act as'),
      },
      required: ['conversationId', 'name'],
    },
    run: (auth, args) => inboxApiCreateChannel(auth, String(args.conversationId), args),
  },
  {
    name: 'rename_chat_channel',
    description: 'Rename a channel in an inbox conversation.',
    resource: 'chats',
    field: 'write',
    inputSchema: {
      type: 'object',
      properties: {
        conversationId: stringProp('Conversation id'),
        channelId: stringProp('Channel id'),
        name: stringProp('New channel name'),
        asAgentId: stringProp('Optional owned agent id to act as'),
      },
      required: ['conversationId', 'channelId', 'name'],
    },
    run: (auth, args) =>
      inboxApiRenameChannel(
        auth,
        String(args.conversationId),
        String(args.channelId),
        args,
      ),
  },
  {
    name: 'delete_chat_channel',
    description: 'Delete a channel from an inbox conversation. Messages in the channel move back to the main thread.',
    resource: 'chats',
    field: 'write',
    inputSchema: {
      type: 'object',
      properties: {
        conversationId: stringProp('Conversation id'),
        channelId: stringProp('Channel id'),
      },
      required: ['conversationId', 'channelId'],
    },
    run: (auth, args) =>
      inboxApiDeleteChannel(auth, String(args.conversationId), String(args.channelId)),
  },
  {
    name: 'list_inbox_threads',
    description: 'List discussion threads inside an inbox conversation.',
    resource: 'chats',
    field: 'read',
    inputSchema: {
      type: 'object',
      properties: { conversationId: stringProp('Conversation id') },
      required: ['conversationId'],
    },
    run: (auth, args) => inboxApiListThreads(auth, String(args.conversationId)),
  },
  {
    name: 'get_inbox_thread',
    description: 'Read one inbox thread with its target message and reply count.',
    resource: 'chats',
    field: 'read',
    inputSchema: {
      type: 'object',
      properties: { threadId: stringProp('Inbox thread id') },
      required: ['threadId'],
    },
    run: (auth, args) => inboxApiGetThread(auth, String(args.threadId)),
  },
  {
    name: 'create_inbox_thread',
    description: 'Start a thread on an inbox message (idempotent per message).',
    resource: 'chats',
    field: 'write',
    inputSchema: {
      type: 'object',
      properties: {
        messageId: stringProp('Target message id'),
        title: stringProp('Optional thread title'),
        asAgentId: stringProp('Optional owned agent id to act as'),
      },
      required: ['messageId'],
    },
    run: (auth, args) => inboxApiCreateThread(auth, args),
  },
  {
    name: 'list_inbox_thread_messages',
    description: 'List replies in an inbox thread.',
    resource: 'chats',
    field: 'read',
    inputSchema: {
      type: 'object',
      properties: {
        threadId: stringProp('Inbox thread id'),
        limit: numberProp('Maximum replies to return'),
      },
      required: ['threadId'],
    },
    run: (auth, args) =>
      inboxApiListThreadMessages(
        auth,
        String(args.threadId),
        typeof args.limit === 'number' ? args.limit : undefined,
      ),
  },
  {
    name: 'send_inbox_thread_message',
    description: 'Reply inside an inbox thread. Pass asAgentId to speak as one of your owned agents.',
    resource: 'chats',
    field: 'write',
    inputSchema: {
      type: 'object',
      properties: {
        threadId: stringProp('Inbox thread id'),
        content: stringProp('Reply text'),
        asAgentId: stringProp('Optional owned agent id to speak as'),
        isEncrypted: booleanProp('Mark as client-encrypted ciphertext'),
      },
      required: ['threadId', 'content'],
    },
    run: (auth, args) => inboxApiSendThreadMessage(auth, String(args.threadId), args),
  },
  {
    name: 'list_agents',
    description:
      'List agent identities owned by or accessible to the authenticated actor. Agents are virtual users with usernames, ids, memory, context, permissions, and keychains.',
    resource: 'agents',
    field: 'read',
    inputSchema: {
      type: 'object',
      properties: {
        includeDetached: booleanProp('Include detached agent identities'),
        limit: numberProp('Maximum agents to return'),
      },
    },
    run: (auth, args) => agentApiList(auth, args),
  },
  {
    name: 'get_agent',
    description: 'Read one agent identity and its keychain metadata.',
    resource: 'agents',
    field: 'read',
    inputSchema: {
      type: 'object',
      properties: { agentId: stringProp('Agent id') },
      required: ['agentId'],
    },
    run: (auth, args) => agentApiGet(auth, String(args.agentId)),
  },
  {
    name: 'mint_agent',
    description:
      'Mint a new agent identity tied to the authenticated owner (mandatory owner linkage; no ownerId needed). Supports names like Sam/Mark, unique usernames, virtual ids, optional email, parent agents, capabilities, memory, context, and a dedicated keychain.',
    resource: 'agents',
    field: 'write',
    inputSchema: {
      type: 'object',
      properties: {
        id: stringProp('Optional explicit agent id'),
        name: stringProp('Display name (e.g. Sam)'),
        username: stringProp('Unique username'),
        email: stringProp('Optional email for standalone login and billing'),
        bio: stringProp('Optional bio'),
        avatarUrl: stringProp('Optional avatar URL'),
        agentType: stringProp('Optional type, e.g. assistant, coding, research'),
        parentId: stringProp('Optional parent agent id'),
        isPublic: booleanProp('Optional public visibility'),
        capabilities: { type: 'array', items: { type: 'string' } },
        asAgentId: stringProp('Optional owned agent id to act as'),
      },
    },
    run: (auth, args) => agentApiMint(auth, args),
  },
  {
    name: 'update_agent',
    description: 'Update an agent identity profile, username, email, or capabilities.',
    resource: 'agents',
    field: 'write',
    inputSchema: {
      type: 'object',
      properties: {
        agentId: stringProp('Agent id'),
        name: stringProp('Display name'),
        username: stringProp('Unique username'),
        email: stringProp('Optional email or null to remove'),
        bio: stringProp('Optional bio'),
        avatarUrl: stringProp('Optional avatar URL'),
        agentType: stringProp('Optional type'),
        isPublic: booleanProp('Visibility'),
        capabilities: { type: 'array', items: { type: 'string' } },
      },
      required: ['agentId'],
    },
    run: (auth, args) =>
      agentApiUpdate(auth, String(args.agentId), args),
  },
  {
    name: 'delete_agent',
    description: 'Discard/delete an agent identity owned or administered by the current actor.',
    resource: 'agents',
    field: 'write',
    inputSchema: {
      type: 'object',
      properties: { agentId: stringProp('Agent id') },
      required: ['agentId'],
    },
    run: (auth, args) => agentApiDelete(auth, String(args.agentId)),
  },
  {
    name: 'list_agent_memories',
    description: 'List an agent\'s persistent memory records (durable, lower-frequency knowledge).',
    resource: 'agents',
    field: 'read',
    inputSchema: {
      type: 'object',
      properties: {
        agentId: stringProp('Agent id'),
        key: stringProp('Optional exact key filter'),
        limit: numberProp('Maximum records to return'),
      },
      required: ['agentId'],
    },
    run: (auth, args) => agentApiListMemories(auth, String(args.agentId), args),
  },
  {
    name: 'set_agent_memory',
    description: 'Create or update an agent memory record by key.',
    resource: 'agents',
    field: 'write',
    inputSchema: {
      type: 'object',
      properties: {
        agentId: stringProp('Agent id'),
        key: stringProp('Memory key'),
        content: stringProp('Memory content'),
        metadata: { type: 'object' },
      },
      required: ['agentId', 'key', 'content'],
    },
    run: (auth, args) => agentApiSetMemory(auth, String(args.agentId), args),
  },
  {
    name: 'delete_agent_memory',
    description: 'Delete an agent memory record by id or key.',
    resource: 'agents',
    field: 'write',
    inputSchema: {
      type: 'object',
      properties: {
        agentId: stringProp('Agent id'),
        id: stringProp('Record id'),
        key: stringProp('Memory key'),
      },
      required: ['agentId'],
    },
    run: (auth, args) => agentApiDeleteMemory(auth, String(args.agentId), args),
  },
  {
    name: 'list_agent_contexts',
    description: 'List an agent\'s working context records (frequently updated harness context).',
    resource: 'agents',
    field: 'read',
    inputSchema: {
      type: 'object',
      properties: {
        agentId: stringProp('Agent id'),
        key: stringProp('Optional exact key filter'),
        limit: numberProp('Maximum records to return'),
      },
      required: ['agentId'],
    },
    run: (auth, args) => agentApiListContexts(auth, String(args.agentId), args),
  },
  {
    name: 'set_agent_context',
    description: 'Create or update an agent context record by key.',
    resource: 'agents',
    field: 'write',
    inputSchema: {
      type: 'object',
      properties: {
        agentId: stringProp('Agent id'),
        key: stringProp('Context key'),
        content: stringProp('Context content'),
        metadata: { type: 'object' },
      },
      required: ['agentId', 'key', 'content'],
    },
    run: (auth, args) => agentApiSetContext(auth, String(args.agentId), args),
  },
  {
    name: 'delete_agent_context',
    description: 'Delete an agent context record by id or key.',
    resource: 'agents',
    field: 'write',
    inputSchema: {
      type: 'object',
      properties: {
        agentId: stringProp('Agent id'),
        id: stringProp('Record id'),
        key: stringProp('Context key'),
      },
      required: ['agentId'],
    },
    run: (auth, args) => agentApiDeleteContext(auth, String(args.agentId), args),
  },
  {
    name: 'list_agent_permissions',
    description: 'List active access permissions granted on an agent identity.',
    resource: 'agents',
    field: 'read',
    inputSchema: {
      type: 'object',
      properties: { agentId: stringProp('Agent id') },
      required: ['agentId'],
    },
    run: (auth, args) => agentApiListPermissions(auth, String(args.agentId)),
  },
  {
    name: 'grant_agent_permission',
    description: 'Grant a user or another agent read/write/admin access to an agent identity.',
    resource: 'agents',
    field: 'write',
    inputSchema: {
      type: 'object',
      properties: {
        agentId: stringProp('Agent id'),
        principalId: stringProp('User or agent id to grant access'),
        principalKind: { type: 'string', enum: ['user', 'agent'] },
        permission: { type: 'string', enum: ['read', 'write', 'admin'] },
      },
      required: ['agentId', 'principalId'],
    },
    run: (auth, args) => agentApiGrantPermission(auth, String(args.agentId), args),
  },
  {
    name: 'revoke_agent_permission',
    description: 'Revoke an access permission from an agent identity.',
    resource: 'agents',
    field: 'write',
    inputSchema: {
      type: 'object',
      properties: {
        agentId: stringProp('Agent id'),
        id: stringProp('Permission record id'),
        principalId: stringProp('User or agent id'),
        principalKind: { type: 'string', enum: ['user', 'agent'] },
      },
      required: ['agentId'],
    },
    run: (auth, args) => agentApiRevokePermission(auth, String(args.agentId), args),
  },
  {
    name: 'list_agent_ownership_events',
    description: 'List ownership/consent history for an agent identity.',
    resource: 'agents',
    field: 'read',
    inputSchema: {
      type: 'object',
      properties: { agentId: stringProp('Agent id') },
      required: ['agentId'],
    },
    run: (auth, args) => agentApiListOwnershipEvents(auth, String(args.agentId)),
  },
  {
    name: 'change_agent_ownership',
    description:
      'Detach or re-attach an agent identity. Detaching requires owner consent and removes owner access; re-attaching requires owner consent and targetOwnerId. Agent consent can be supplied with asAgentId=agentId.',
    resource: 'agents',
    field: 'write',
    inputSchema: {
      type: 'object',
      properties: {
        agentId: stringProp('Agent id'),
        action: { type: 'string', enum: ['detach', 'attach'] },
        consentAs: { type: 'string', enum: ['owner', 'agent'] },
        targetOwnerId: stringProp('Target owner user id for attach'),
        asAgentId: stringProp('Optional owned agent id to act as'),
      },
      required: ['agentId', 'action'],
    },
    run: (auth, args) => agentApiChangeOwnership(auth, String(args.agentId), args),
  },
  {
    name: 'unlock_agent_keychain',
    description: 'Unlock an agent\'s dedicated keychain for the current owner/admin (returns key material for agent use).',
    resource: 'agents',
    field: 'read',
    inputSchema: {
      type: 'object',
      properties: { agentId: stringProp('Agent id') },
      required: ['agentId'],
    },
    run: (auth, args) => agentApiUnlockKeychain(auth, String(args.agentId)),
  },
  {
    name: 'rotate_agent_keychain',
    description: 'Rotate an agent\'s dedicated keychain and return the updated identity.',
    resource: 'agents',
    field: 'write',
    inputSchema: {
      type: 'object',
      properties: { agentId: stringProp('Agent id') },
      required: ['agentId'],
    },
    run: (auth, args) => agentApiRotateKeychain(auth, String(args.agentId)),
  },
  {
    name: 'upgrade_agent_standalone',
    description: 'Upgrade an agent identity into a standalone account that can sign in with its own credentials and billing.',
    resource: 'agents',
    field: 'write',
    inputSchema: {
      type: 'object',
      properties: {
        agentId: stringProp('Agent id'),
        email: stringProp('Email for the standalone account'),
        username: stringProp('Optional username'),
        name: stringProp('Optional display name'),
      },
      required: ['agentId'],
    },
    run: (auth, args) => agentApiUpgradeStandalone(auth, String(args.agentId), args),
  },
  {
    name: 'list_forms',
    description:
      'List your forms and whether they are published. Pass workspaceId to read a workspace; omit it for personal forms.',
    resource: 'forms',
    field: 'read',
    inputSchema: { type: 'object', properties: { ...listQueryProps } },
    run: (auth, args) => apiListForms(auth.userId, listOpts(args), auth),
  },
  {
    name: 'list_form_responses',
    description: 'Read the responses submitted to one of your forms.',
    resource: 'forms',
    field: 'read',
    inputSchema: {
      type: 'object',
      properties: { formId: stringProp('Form id') },
      required: ['formId'],
    },
    run: (auth, args) => apiListFormResponses(auth.userId, String(args.formId), auth),
  },
  {
    name: 'list_flows',
    description: 'List your automations and flows.',
    resource: 'flows',
    field: 'read',
    inputSchema: { type: 'object', properties: { limit: numberProp('Maximum flows to return') } },
    run: (auth, args) =>
      apiListFlows(auth.userId, { limit: typeof args.limit === 'number' ? args.limit : undefined }, auth),
  },
  {
    name: 'list_flow_templates',
    description: 'List ready-made flow recipes with executable triggers and steps. Use a template id with create_flow.',
    resource: 'flows',
    field: 'read',
    inputSchema: { type: 'object', properties: {} },
    run: async () => apiListFlowTemplates(),
  },
  {
    name: 'list_flow_primitives',
    description: 'List the actions, triggers, and templates that flow steps can use, including parameter names and types.',
    resource: 'flows',
    field: 'read',
    inputSchema: { type: 'object', properties: {} },
    run: async () => apiListFlowPrimitives(),
  },
  {
    name: 'draft_flow',
    description:
      'Turn a short description into a validated flow draft using the primitive catalog. Review and then create it with create_flow.',
    resource: 'flows',
    field: 'write',
    inputSchema: {
      type: 'object',
      properties: {
        prompt: stringProp('What the flow should do, in one or two sentences'),
        workspaceId: stringProp('Optional workspace'),
      },
      required: ['prompt'],
    },
    run: (auth, args) => apiDraftFlow(auth.userId, args),
  },
  {
    name: 'create_flow',
    description:
      'Create a flow with executable steps and triggers, or start from a templateId. Background flows require the Pro or Teams plan.',
    resource: 'flows',
    field: 'write',
    inputSchema: {
      type: 'object',
      properties: {
        id: stringProp('Optional explicit id'),
        name: stringProp('Flow name'),
        description: stringProp('What it does'),
        kind: stringProp('automation, agent, or template'),
        flowKind: stringProp('Alias for kind'),
        templateId: stringProp('Optional template id from list_flow_templates'),
        steps: { type: 'array', items: { type: 'object' } },
        triggers: { type: 'array', items: { type: 'object' } },
        workspaceId: stringProp('Optional workspace'),
      },
      required: [],
    },
    run: (auth, args) => apiCreateFlow(auth.userId, args, auth),
  },
  {
    name: 'get_flow',
    description: 'Read one flow with its steps and triggers.',
    resource: 'flows',
    field: 'read',
    inputSchema: {
      type: 'object',
      properties: { id: stringProp('Flow id or workflow id') },
      required: ['id'],
    },
    run: (auth, args) => apiGetFlow(auth.userId, String(args.id), auth),
  },
  {
    name: 'update_flow',
    description: 'Rename a flow or replace its steps, triggers, or description.',
    resource: 'flows',
    field: 'write',
    inputSchema: {
      type: 'object',
      properties: {
        id: stringProp('Flow id or workflow id'),
        name: stringProp('New name'),
        description: stringProp('New description'),
        kind: stringProp('New kind (automation, agent, or template)'),
        flowKind: stringProp('Alias for kind'),
        steps: { type: 'array', items: { type: 'object' } },
        triggers: { type: 'array', items: { type: 'object' } },
        workspaceId: stringProp('Move to this workspace id, or null to clear'),
      },
      required: ['id'],
    },
    run: (auth, args) => apiUpdateFlow(auth.userId, String(args.id), args, auth),
  },
  {
    name: 'delete_flow',
    description: 'Move one of your flows to the trash.',
    resource: 'flows',
    field: 'write',
    inputSchema: {
      type: 'object',
      properties: { id: stringProp('Flow id or workflow id') },
      required: ['id'],
    },
    run: (auth, args) => apiDeleteFlow(auth.userId, String(args.id), auth),
  },
  {
    name: 'list_flow_plugins',
    description: 'List installed live flow plugins with their enabled state and allowed surfaces.',
    resource: 'flows',
    field: 'read',
    inputSchema: {
      type: 'object',
      properties: { limit: numberProp('Maximum plugins to return') },
    },
    run: async (auth, args) => {
      const limit = Math.min(Math.max(typeof args.limit === 'number' ? args.limit : 50, 1), 200)
      const installs = await FlowInstallService.listForInstaller(auth.userId)
      const visibleInstalls: typeof installs = []
      for (const row of installs.slice(0, limit)) {
        try {
          await assertActorResourceAccess(auth, 'flow', row.flowId, 'read')
          visibleInstalls.push(row)
        } catch {
          // restricted OAuth clients only see plugins for flows they can access
        }
      }
      const limited = visibleInstalls
      const bindings = await FlowBindingService.listForUser(auth.userId)
      const ids = [...new Set(limited.map((row) => row.flowId))]
      const nameRows =
        ids.length > 0
          ? await db
              .select({
                id: workflows.id,
                workflowId: workflows.workflowId,
                name: workflows.name,
              })
              .from(workflows)
              .where(inArray(workflows.id, ids))
          : []
      const nameById = new Map<string, string>()
      for (const row of nameRows) {
        nameById.set(row.id, row.name)
        nameById.set(row.workflowId, row.name)
      }
      return limited.map((row) => {
        const binding = bindings.find(
          (entry) => entry.flowId === row.flowId && entry.scopeType === 'user',
        )
        return {
          flowId: row.flowId,
          name: nameById.get(row.flowId) ?? row.flowId,
          enabled: binding ? binding.enabled : true,
          surfaces: binding?.surfaces ?? null,
          scopeType: row.scopeType,
          scopeKey: row.scopeKey,
          installedAt: row.createdAt,
        }
      })
    },
  },
  {
    name: 'install_flow',
    description: 'Install a flow plugin so it becomes active immediately across web, MCP and API.',
    resource: 'flows',
    field: 'write',
    inputSchema: {
      type: 'object',
      properties: {
        id: stringProp('Flow id to install'),
        scope: {
          type: 'object',
          description: 'Optional install scope: { type: "user" | "all" } or { type: "kind", kind } or { type: "object", kind, id }',
        },
      },
      required: ['id'],
    },
    run: async (auth, args) => {
      const flowId = String(args.id ?? args.flowId ?? '').trim()
      if (!flowId) throw new Error('id required')
      try {
        await assertActorResourceAccess(auth, 'flow', flowId, 'read')
      } catch {
        // Public flows owned by others are installable; private flows require access.
      }
      const result = await FlowInstallService.install(
        auth.userId,
        flowId,
        normalizeScope(args.scope),
      )
      return { success: true, flowId, created: result.created, installCount: result.installCount }
    },
  },
  {
    name: 'uninstall_flow',
    description: 'Uninstall a flow plugin, revoking all installs for the caller.',
    resource: 'flows',
    field: 'write',
    inputSchema: {
      type: 'object',
      properties: { id: stringProp('Flow id to uninstall') },
      required: ['id'],
    },
    run: async (auth, args) => {
      const flowId = String(args.id ?? args.flowId ?? '').trim()
      if (!flowId) throw new Error('id required')
      const installs = await FlowInstallService.listForInstaller(auth.userId)
      const matches = installs.filter((row) => row.flowId === flowId)
      for (const row of matches) {
        await FlowInstallService.revoke(row.id, auth.userId)
      }
      return { success: true, flowId, revoked: matches.length }
    },
  },
  {
    name: 'set_flow_binding',
    description:
      'Enable, disable, restrict surfaces, or set config for a flow at user, workspace, or object scope.',
    resource: 'flows',
    field: 'write',
    inputSchema: {
      type: 'object',
      properties: {
        flowId: stringProp('Flow id to configure'),
        enabled: { type: 'boolean', description: 'Enable or disable the flow for this scope' },
        surfaces: {
          type: 'array',
          items: { type: 'string' },
          description: 'Allowed surfaces (web, mcp, api)',
        },
        workspaceId: stringProp('Workspace id to scope the binding'),
        entityKind: stringProp('Object kind to scope the binding'),
        entityId: stringProp('Object id to scope the binding'),
        config: { type: 'object', description: 'Flow config values for this scope' },
      },
      required: ['flowId'],
    },
    run: async (auth, args) => {
      const flowId = String(args.flowId ?? '').trim()
      if (!flowId) throw new Error('flowId required')
      await assertActorResourceAccess(auth, 'flow', flowId, 'write')
      let scopeType: 'user' | 'workspace' | 'object' = 'user'
      let scopeKey = 'user'
      if (args.entityKind && args.entityId) {
        scopeType = 'object'
        scopeKey = objectScopeKey(String(args.entityKind), String(args.entityId))
        await assertActorObjectAccess(
          auth,
          String(args.entityKind),
          String(args.entityId),
          'write',
        )
      } else if (args.workspaceId) {
        assertActorWorkspaceGrant(auth, String(args.workspaceId))
        scopeType = 'workspace'
        scopeKey = workspaceScopeKey(String(args.workspaceId))
      }
      let surfaces: FlowSurface[] | undefined
      if (Array.isArray(args.surfaces)) {
        surfaces = args.surfaces.filter(
          (value): value is FlowSurface => value === 'web' || value === 'mcp' || value === 'api',
        )
        if (surfaces.length === 0) throw new Error('At least one surface (web, mcp, api) required')
      }
      const config =
        args.config && typeof args.config === 'object'
          ? (args.config as Record<string, unknown>)
          : undefined
      const row = await FlowBindingService.upsert({
        userId: auth.userId,
        flowId,
        scopeType,
        scopeKey,
        enabled: typeof args.enabled === 'boolean' ? args.enabled : undefined,
        surfaces,
        config,
      })
      return {
        success: true,
        data: {
          flowId: row.flowId,
          scopeType: row.scopeType,
          scopeKey: row.scopeKey,
          enabled: row.enabled,
          surfaces: row.surfaces,
        },
      }
    },
  },
  {
    name: 'list_flow_bindings',
    description: 'List flow bindings for the caller, optionally filtered to one flow id.',
    resource: 'flows',
    field: 'read',
    inputSchema: {
      type: 'object',
      properties: { flowId: stringProp('Optional flow id filter') },
    },
    run: async (auth, args) => {
      const flowId = typeof args.flowId === 'string' ? args.flowId.trim() : ''
      if (flowId) {
        await assertActorResourceAccess(auth, 'flow', flowId, 'read')
      } else {
        assertActorWorkspaceUnrestricted(
          auth,
          'This OAuth client is limited to selected workspaces and must filter flow bindings by flowId',
        )
      }
      const rows = await FlowBindingService.listForUser(auth.userId)
      return flowId ? rows.filter((row) => row.flowId === flowId) : rows
    },
  },
  {
    name: 'remove_flow_binding',
    description: 'Remove a flow binding for user, workspace, or object scope.',
    resource: 'flows',
    field: 'write',
    inputSchema: {
      type: 'object',
      properties: {
        flowId: stringProp('Flow id'),
        workspaceId: stringProp('Optional workspace id scope'),
        entityKind: stringProp('Optional object kind scope'),
        entityId: stringProp('Optional object id scope'),
      },
      required: ['flowId'],
    },
    run: async (auth, args) => {
      const flowId = String(args.flowId ?? args.id ?? '').trim()
      if (!flowId) throw new Error('flowId required')
      await assertActorResourceAccess(auth, 'flow', flowId, 'write')
      let scopeType: 'user' | 'workspace' | 'object' = 'user'
      let scopeKey = 'user'
      if (args.entityKind && args.entityId) {
        scopeType = 'object'
        scopeKey = objectScopeKey(String(args.entityKind), String(args.entityId))
        await assertActorObjectAccess(
          auth,
          String(args.entityKind),
          String(args.entityId),
          'write',
        )
      } else if (args.workspaceId) {
        assertActorWorkspaceGrant(auth, String(args.workspaceId))
        scopeType = 'workspace'
        scopeKey = workspaceScopeKey(String(args.workspaceId))
      }
      await FlowBindingService.remove({ userId: auth.userId, flowId, scopeType, scopeKey })
      return { success: true, flowId, scopeType, scopeKey }
    },
  },
  {
    name: 'run_flow',
    description: 'Run an installed flow now on the MCP surface. Respects installs and bindings. Requires the Pro or Teams plan.',
    resource: 'flows',
    field: 'write',
    inputSchema: {
      type: 'object',
      properties: {
        flowId: stringProp('Flow id or workflow id'),
        kind: stringProp('Optional entity kind the run targets'),
        id: stringProp('Optional entity id the run targets'),
        workspaceId: stringProp('Optional workspace context'),
      },
      required: ['flowId'],
    },
    run: async (auth, args) => {
      const flowId = String(args.flowId ?? '').trim()
      if (!flowId) throw new Error('flowId required')
      await assertActorResourceAccess(auth, 'flow', flowId, 'write')
      if (args.workspaceId) assertActorWorkspaceGrant(auth, String(args.workspaceId))
      if (args.kind && args.id) {
        await assertActorObjectAccess(auth, String(args.kind), String(args.id), 'write')
      }
      const result = await runServerFlow({
        userId: auth.userId,
        surface: 'mcp',
        flowId,
        kind: args.kind ? String(args.kind) : undefined,
        id: args.id ? String(args.id) : undefined,
        workspaceId: args.workspaceId ? String(args.workspaceId) : null,
      })
      if (!result.ran) throw new Error(result.reason || 'Flow did not run')
      return { success: true, flowId }
    },
  },
  {
    name: 'list_flow_runs',
    description: 'List recent flow run attempts with status, trigger, surface and error.',
    resource: 'flows',
    field: 'read',
    inputSchema: {
      type: 'object',
      properties: {
        flowId: stringProp('Optional flow id to filter'),
        limit: numberProp('Maximum runs to return (capped at 200)'),
      },
    },
    run: async (auth, args) => {
      if (args.flowId) {
        await assertActorResourceAccess(auth, 'flow', String(args.flowId), 'read')
      }
      return apiListFlowRuns(
        auth.userId,
        {
          flowId: args.flowId ? String(args.flowId) : undefined,
          limit: typeof args.limit === 'number' ? args.limit : undefined,
        },
        auth,
      )
    },
  },
  {
    name: 'schedule_job',
    description:
      'Schedule a notification, agent task, or flow run later, one-shot or repeating. toolId: notify.user (params.body), notify.telegram (params.text), notify.email (params.subject, params.body), agent.run (params.prompt, optional params.workspaceId/params.context), or flow.run (params.flowId). Scheduled agent.run and flow.run require the Pro or Teams plan; notifications stay available on Free.',
    resource: 'tools',
    field: 'write',
    scope: 'tools:execute',
    inputSchema: {
      type: 'object',
      properties: {
        toolId: stringProp('Tool id: notify.user, notify.telegram, notify.email, agent.run, or flow.run'),
        params: { type: 'object', description: 'Parameters passed to the tool on execution' },
        runAt: stringProp('ISO timestamp for the first run'),
        intervalSeconds: numberProp('Optional repeat interval in seconds (minimum 60)'),
        maxAttempts: numberProp('Retry cap, default 5'),
      },
      required: ['toolId', 'runAt'],
    },
    run: (auth, args) => {
      assertActorWorkspaceUnrestricted(
        auth,
        'This OAuth client is limited to selected workspaces and cannot use account-wide scheduler jobs',
      )
      const toolId = String(args.toolId || '').trim()
      if (toolId === 'agent.run' && !auth.scopes.includes('agents:write')) {
        throw new Error('Scheduling agent tasks requires the agents:write permission')
      }
      if (toolId === 'flow.run' && !auth.scopes.includes('flows:write')) {
        throw new Error('Scheduling flow runs requires the flows:write permission')
      }
      return createScheduledJob({
        userId: auth.userId,
        toolId,
        params:
          args.params && typeof args.params === 'object'
            ? (args.params as Record<string, unknown>)
            : {},
        runAt: String(args.runAt || ''),
        intervalSeconds: typeof args.intervalSeconds === 'number' ? args.intervalSeconds : undefined,
        maxAttempts: typeof args.maxAttempts === 'number' ? args.maxAttempts : undefined,
      })
    },
  },
  {
    name: 'list_scheduled_jobs',
    description: 'List your scheduled jobs with status, next run time, and last result or error.',
    resource: 'tools',
    field: 'read',
    scope: 'tools:execute',
    inputSchema: {
      type: 'object',
      properties: { limit: numberProp('Max jobs to return (default 50, max 100)') },
    },
    run: async (auth, args) => {
      assertActorWorkspaceUnrestricted(
        auth,
        'This OAuth client is limited to selected workspaces and cannot use account-wide scheduler jobs',
      )
      const jobs = await listScheduledJobs(
        auth.userId,
        typeof args.limit === 'number' ? args.limit : 50,
      )
      return jobs.map((job) => {
        if (job.toolId === 'agent.run' && !auth.scopes.includes('agents:write')) {
          return { ...job, params: {}, result: null }
        }
        if (job.toolId === 'flow.run' && !auth.scopes.includes('flows:write')) {
          return { ...job, params: {}, result: null }
        }
        return job
      })
    },
  },
  {
    name: 'cancel_scheduled_job',
    description: 'Cancel a pending, running, or failed scheduled job by id.',
    resource: 'tools',
    field: 'write',
    scope: 'tools:execute',
    inputSchema: {
      type: 'object',
      properties: { id: stringProp('Scheduled job id') },
      required: ['id'],
    },
    run: async (auth, args) => {
      assertActorWorkspaceUnrestricted(
        auth,
        'This OAuth client is limited to selected workspaces and cannot use account-wide scheduler jobs',
      )
      const id = String(args.id || '')
      const success = await cancelScheduledJob(auth.userId, id)
      return { success, id }
    },
  },
  {
    name: 'reschedule_scheduled_job',
    description: 'Move a pending, failed, or cancelled scheduled job to a new run time.',
    resource: 'tools',
    field: 'write',
    scope: 'tools:execute',
    inputSchema: {
      type: 'object',
      properties: {
        id: stringProp('Scheduled job id'),
        runAt: stringProp('New ISO timestamp'),
      },
      required: ['id', 'runAt'],
    },
    run: async (auth, args) => {
      assertActorWorkspaceUnrestricted(
        auth,
        'This OAuth client is limited to selected workspaces and cannot use account-wide scheduler jobs',
      )
      const id = String(args.id || '')
      const success = await rescheduleJob(auth.userId, id, String(args.runAt || ''))
      return { success, id }
    },
  },
  {
    name: 'create_form',
    description: 'Create a form. Fields can be labels or objects with label and type.',
    resource: 'forms',
    field: 'write',
    inputSchema: {
      type: 'object',
      properties: {
        title: stringProp('Form title'),
        description: stringProp('Intro text'),
        fields: { type: 'array', items: { type: 'object' } },
        schema: { type: 'array', items: { type: 'object' }, description: 'Alias for fields' },
        isPoll: { type: 'boolean', description: 'Use poll mode (radio/select questions only)' },
        pollPublicVotes: { type: 'boolean', description: 'Let voters see vote counts (poll mode only)' },
        pollPublicIdentity: { type: 'boolean', description: 'Reserved for future public voter identity setting' },
        allowResponseEdit: { type: 'boolean', description: 'Allow respondents to edit their response (default true)' },
        allowMultipleSubmissions: { type: 'boolean', description: 'Allow multiple responses from the same person or device (default false)' },
        closesAt: { type: 'string', description: 'Optional ISO 8601 timestamp when the form/poll closes; pass an empty string or null to clear' },
        workspaceId: stringProp('Optional workspace'),
      },
      required: ['title', 'fields'],
    },
    run: (auth, args) => apiCreateForm(auth.userId, args, 'mcp', auth),
  },
  {
    name: 'update_form',
    description: 'Update a form title, description, questions, or publish state.',
    resource: 'forms',
    field: 'write',
    inputSchema: {
      type: 'object',
      properties: {
        id: stringProp('Form id'),
        title: stringProp('New title'),
        description: stringProp('New intro text'),
        fields: { type: 'array', items: { type: 'object' } },
        schema: { type: 'array', items: { type: 'object' }, description: 'Alias for fields' },
        isPublished: { type: 'boolean', description: 'Explicit feed publication toggle' },
        isPublic: { type: 'boolean', description: 'Make the form open/shareable (paired with isGuest)' },
        isGuest: { type: 'boolean', description: 'Alias for isPublic' },
        isClosed: { type: 'boolean' },
        isPoll: { type: 'boolean' },
        pollPublicVotes: { type: 'boolean' },
        pollPublicIdentity: { type: 'boolean' },
        allowResponseEdit: { type: 'boolean' },
        allowMultipleSubmissions: { type: 'boolean' },
        closesAt: { type: 'string', description: 'Optional ISO 8601 closure timestamp; pass an empty string or null to clear' },
      },
      required: ['id'],
    },
    run: (auth, args) => apiUpdateForm(auth.userId, String(args.id), args, 'mcp', auth),
  },
  {
    name: 'delete_form',
    description: 'Move a form to the trash.',
    resource: 'forms',
    field: 'write',
    inputSchema: {
      type: 'object',
      properties: { id: stringProp('Form id') },
      required: ['id'],
    },
    run: (auth, args) => apiDeleteForm(auth.userId, String(args.id), 'mcp', auth),
  },
  {
    name: 'list_trash',
    description: 'List trashed ideas, goals, events, forms, flows, vault items, authenticators, and agent sessions. Vault and authenticator items carry sealed payloads for client-side decryption.',
    resource: 'trash',
    field: 'read',
    inputSchema: { type: 'object', properties: { limit: numberProp('Maximum items to return') } },
    run: (auth, args) =>
      listTrashForUser(
        auth.userId,
        typeof args.limit === 'number' ? args.limit : undefined,
        auth,
      ),
  },
  {
    name: 'restore_trash',
    description: 'Restore a trashed item by kind and id.',
    resource: 'trash',
    field: 'write',
    inputSchema: {
      type: 'object',
      properties: {
        kind: { type: 'string', enum: ['idea', 'goal', 'event', 'form', 'flow', 'vault', 'totp', 'agent'] },
        id: stringProp('Item id'),
      },
      required: ['kind', 'id'],
    },
    run: (auth, args) => {
      if (!isTrashKind(args.kind)) throw new Error('Unknown trash item kind')
      return restoreTrashItemForUser(auth.userId, args.kind, String(args.id), undefined, auth)
    },
  },
  {
    name: 'purge_trash',
    description: 'Permanently delete a trashed item by kind and id.',
    resource: 'trash',
    field: 'write',
    inputSchema: {
      type: 'object',
      properties: {
        kind: { type: 'string', enum: ['idea', 'goal', 'event', 'form', 'flow', 'vault', 'totp', 'agent'] },
        id: stringProp('Item id'),
      },
      required: ['kind', 'id'],
    },
    run: (auth, args) => {
      if (!isTrashKind(args.kind)) throw new Error('Unknown trash item kind')
      return purgeTrashItemForUser(auth.userId, args.kind, String(args.id), auth)
    },
  },
  {
    name: 'list_authenticators',
    description: 'List sealed authenticator (TOTP) entries.',
    resource: 'vault',
    field: 'read',
    inputSchema: {
      type: 'object',
      properties: {
        workspaceId: stringProp('Optional workspace filter'),
        limit: numberProp('Maximum entries to return'),
        sealed: { type: 'boolean', description: 'Return sealed ciphertext without decrypting' },
      },
    },
    run: (auth, args) =>
      apiListTotp(auth.userId, {
        limit: typeof args.limit === 'number' ? args.limit : undefined,
        workspaceId: args.workspaceId ? String(args.workspaceId) : null,
        sealed: args.sealed === true,
        actor: auth,
      }),
  },
  {
    name: 'get_authenticator',
    description: 'Read one authenticator (TOTP) entry. Pass the vault key to decrypt its secret, or use sealed=true for ciphertext.',
    resource: 'vault',
    field: 'read',
    inputSchema: {
      type: 'object',
      properties: {
        id: stringProp('Authenticator id'),
        workspaceId: stringProp('Optional workspace hint'),
        sealed: { type: 'boolean', description: 'Return sealed ciphertext without decrypting' },
        mek: stringProp('Unlocked vault key (hex or base64)'),
      },
      required: ['id'],
    },
    run: (auth, args, ctx) =>
      apiGetTotp(auth.userId, String(args.id), {
        mek: toolMek(args, ctx),
        sealed: args.sealed === true,
        workspaceId: args.workspaceId ? String(args.workspaceId) : null,
        actor: auth,
      }),
  },
  {
    name: 'create_authenticator',
    description: 'Create an authenticator (TOTP) entry. Uses the managed vault keychain automatically; pass mek only to encrypt with a specific key.',
    resource: 'vault',
    field: 'write',
    inputSchema: {
      type: 'object',
      properties: {
        name: stringProp('Display label'),
        issuer: stringProp('Service or issuer name'),
        accountName: stringProp('Account label'),
        account: stringProp('Alias for accountName'),
        secret: stringProp('2FA secret key'),
        secretKey: stringProp('Alias for secret'),
        encryptedSecret: stringProp('Pre-encrypted secret when storing a client-sealed entry'),
        metadata: {
          type: ['string', 'object'],
          description: 'Optional metadata JSON for a pre-encrypted entry',
        },
        url: stringProp('Optional URL'),
        algorithm: stringProp('SHA1 | SHA256 | SHA512'),
        digits: numberProp('Code length (default 6)'),
        period: numberProp('Refresh window in seconds (default 30)'),
        workspaceId: stringProp('Optional workspace'),
        mek: stringProp('Optional unlocked vault key (hex or base64); managed keychain is used by default'),
      },
      anyOf: [
        { required: ['secret'] },
        { required: ['secretKey'] },
        { required: ['encryptedSecret'] },
      ],
    },
    run: (auth, args, ctx) =>
      apiCreateTotp(auth.userId, args, {
        mek: toolMek(args, ctx),
        workspaceId: args.workspaceId ? String(args.workspaceId) : null,
        actor: auth,
      }),
  },
  {
    name: 'update_authenticator',
    description: 'Rename or update an authenticator (TOTP) entry. Uses the managed vault keychain automatically; pass mek only to encrypt with a specific key.',
    resource: 'vault',
    field: 'write',
    inputSchema: {
      type: 'object',
      properties: {
        id: stringProp('Authenticator id'),
        workspaceId: stringProp('Optional workspace hint'),
        name: stringProp('Display label'),
        issuer: stringProp('Issuer'),
        accountName: stringProp('Account label'),
        account: stringProp('Alias for accountName'),
        secret: stringProp('New 2FA secret key'),
        secretKey: stringProp('Alias for secret'),
        encryptedSecret: stringProp('Pre-encrypted secret for a client-sealed update'),
        metadata: {
          type: ['string', 'object'],
          description: 'Optional metadata JSON to merge for a pre-encrypted update',
        },
        url: stringProp('Optional URL'),
        algorithm: stringProp('SHA1 | SHA256 | SHA512'),
        digits: numberProp('Code length'),
        period: numberProp('Refresh window in seconds'),
        mek: stringProp('Optional unlocked vault key (hex or base64); managed keychain is used by default'),
      },
      required: ['id'],
    },
    run: (auth, args, ctx) => {
      const { id, ...body } = args
      return apiUpdateTotp(auth.userId, String(id), body, {
        mek: toolMek(args, ctx),
        workspaceId: args.workspaceId ? String(args.workspaceId) : null,
        actor: auth,
      })
    },
  },
  {
    name: 'delete_authenticator',
    description: 'Move an authenticator (TOTP) entry to trash.',
    resource: 'vault',
    field: 'write',
    inputSchema: {
      type: 'object',
      properties: { id: stringProp('Authenticator id') },
      required: ['id'],
    },
    run: (auth, args) => apiDeleteTotp(auth.userId, String(args.id), auth),
  },
  {
    name: 'list_vault_items',
    description: 'List vault items. Pass the vault key to reveal secrets on your side.',
    resource: 'vault',
    field: 'read',
    inputSchema: {
      type: 'object',
      properties: {
        workspaceId: stringProp('Optional workspace filter'),
        mek: stringProp('Unlocked vault key (hex or base64) to decrypt secrets'),
        sealed: { type: 'boolean', description: 'Return sealed ciphertext without decrypting' },
        limit: { type: 'number', description: 'Max rows (default 50)' },
        format: stringProp('Optional output format; use "names" to return env variable names only'),
        pure: { type: 'boolean', description: 'Return pure text output without metadata' },
      },
    },
    run: (auth, args, ctx) =>
      apiListVaultItems(auth.userId, {
        limit: typeof args.limit === 'number' ? args.limit : 50,
        workspaceId: args.workspaceId ? String(args.workspaceId) : null,
        mek: toolMek(args, ctx),
        sealed: args.sealed === true,
        format: typeof args.format === 'string' ? args.format : null,
        pure: args.pure === true,
        actor: auth,
      }),
  },
  {
    name: 'get_vault_item',
    description: 'Read one vault item. Pass the vault key to decrypt its secrets.',
    resource: 'vault',
    field: 'read',
    inputSchema: {
      type: 'object',
      properties: {
        id: stringProp('Vault item id'),
        workspaceId: stringProp('Optional workspace hint'),
        mek: stringProp('Unlocked vault key (hex or base64) to decrypt secrets'),
        sealed: { type: 'boolean', description: 'Return sealed ciphertext without decrypting' },
        format: stringProp('Optional output format; use "names" to return env variable names only'),
        pure: { type: 'boolean', description: 'Return pure text output without metadata' },
      },
      required: ['id'],
    },
    run: (auth, args, ctx) =>
      apiGetVaultItem(auth.userId, String(args.id), {
        mek: toolMek(args, ctx),
        sealed: args.sealed === true,
        workspaceId: args.workspaceId ? String(args.workspaceId) : null,
        format: typeof args.format === 'string' ? args.format : null,
        pure: args.pure === true,
        actor: auth,
      }),
  },
  {
    name: 'resolve_public_vault_secret',
    description:
      'Resolve a publicly shared vault item or share URL without a signed-in browser session.',
    resource: 'vault',
    field: 'read',
    inputSchema: {
      type: 'object',
      properties: {
        idOrShareUrl: stringProp('Vault item id, share URL, or id#shareKey'),
        shareKey: stringProp('Optional share key when the link does not include one'),
        format: stringProp('Optional output format'),
        pure: { type: 'boolean', description: 'Return only the secret payload' },
      },
      required: ['idOrShareUrl'],
    },
    run: (_auth, args) =>
      apiGetPublicVaultItem(String(args.idOrShareUrl), {
        shareKey: typeof args.shareKey === 'string' ? args.shareKey : null,
        format: typeof args.format === 'string' ? args.format : null,
        pure: args.pure === true,
      }),
  },
  {
    name: 'get_vault_keychain_status',
    description: 'Inspect the vault keychain mode: whether managed unlock is enabled/available, a personal keychain exists, and the active mode (managed | personal | none).',
    resource: 'vault',
    field: 'read',
    inputSchema: { type: 'object', properties: {} },
    run: (auth) => apiVaultKeychainStatus(auth.userId),
  },
  {
    name: 'unlock_vault_mek',
    description: 'Fetch the wrapped personal-keychain blob needed to unlock the vault locally with the master password. Returns only the wrapped keychain payload, never the unwrapped MEK. Blocked for in-app agent tokens.',
    resource: 'vault',
    field: 'read',
    inputSchema: { type: 'object', properties: {} },
    run: (auth) => apiUnlockVault(auth.userId),
  },
  {
    name: 'report_public_vault_item',
    description: 'Report a publicly shared vault item for abuse. Reporting the same item twice is idempotent; items over threshold are suspended from public access.',
    resource: 'vault',
    field: 'read',
    inputSchema: {
      type: 'object',
      properties: {
        itemId: stringProp('Public vault item id'),
        reason: stringProp('Optional reason for the report'),
      },
      required: ['itemId'],
    },
    run: async (auth, args) => {
      const outcome = await reportPublicVaultItem({
        itemId: String(args.itemId),
        reporterKey: `user:${auth.userId}`,
        reason: typeof args.reason === 'string' ? args.reason : undefined,
        reporterUserId: auth.userId,
      })
      if (outcome.status === 'not_found') throw new Error('Public secret not found or is not shared publicly')
      if (outcome.status === 'owner') {
        throw new Error('This is your own item. Turn sharing off from your vault instead.')
      }
      return {
        reported: outcome.status === 'recorded' || outcome.status === 'suspended',
        alreadyReported: outcome.status === 'already_reported',
        alreadySuspended: outcome.status === 'already_suspended',
        reportCount: outcome.reportCount,
        threshold: outcome.threshold,
        suspended: outcome.suspended,
        suspendedAt: outcome.suspendedAt,
      }
    },
  },
  {
    name: 'create_vault_item',
    description: 'Create a vault item. Uses the managed vault keychain automatically; pass mek only to encrypt with a specific key.',
    resource: 'vault',
    field: 'write',
    inputSchema: {
      type: 'object',
      properties: {
        name: stringProp('Item name'),
        title: stringProp('Alias for name'),
        username: stringProp('Username or email'),
        password: {
          type: ['string', 'object'],
          description: 'Password or secret value. Pass { generate: true, ...options } to have Kylrix generate it.',
        },
        secret: {
          type: ['string', 'object'],
          description: 'Alias for password. Also accepts { generate: true, ...options }.',
        },
        generatePassword: {
          type: ['boolean', 'object'],
          description: 'Generate the password/secret field. Boolean true uses defaults or pass a secret generator spec.',
        },
        generateFields: {
          type: 'object',
          description:
            'Map of field name to boolean or generator spec. Use password/secret for the main secret, or any custom field name to generate that field. Example: { "API_KEY": { "length": 32, "charset": "hex" } }.',
        },
        url: stringProp('Website URL'),
        notes: stringProp('Free-form notes'),
        customFields: {
          type: ['object', 'array', 'string'],
          description:
            'Custom fields or environment variables. Entries may generate values inline: array entries support { label, generate: true | spec } or value { generate: true } / "$generate"; object values accept { generate: true | spec } or "$generate". JSON string and env-line forms also accept "$generate".',
        },
        cardNumber: stringProp('Card number'),
        cardholderName: stringProp('Cardholder name'),
        cardExpiry: stringProp('Card expiry'),
        cardCVV: stringProp('Card CVV'),
        cardPIN: stringProp('Card PIN'),
        itemType: stringProp('login | note | card | identity | env (default login)'),
        folderId: stringProp('Optional folder id'),
        isFavorite: { type: 'boolean', description: 'Mark as favorite' },
        isPinned: { type: 'boolean', description: 'Pin the item' },
        isEnv: { type: 'boolean', description: 'Treat as environment variables' },
        isPublic: { type: 'boolean', description: 'Make shareable as a public secret' },
        isGuest: { type: 'boolean', description: 'Allow guest access' },
        isShared: { type: 'boolean', description: 'Share within the workspace' },
        tags: { type: 'array', items: { type: 'string' }, description: 'Tags to attach' },
        workspaceId: stringProp('Optional workspace to file it under'),
        mek: stringProp('Optional unlocked vault key (hex or base64); managed keychain is used by default'),
      },
      anyOf: [{ required: ['name'] }, { required: ['title'] }],
    },
    run: (auth, args, ctx) =>
      apiCreateVaultItem(auth.userId, args, {
        mek: toolMek(args, ctx),
        workspaceId: args.workspaceId ? String(args.workspaceId) : null,
        actor: auth,
      }),
  },
  {
    name: 'update_vault_item',
    description: 'Update a vault item. Uses the managed vault keychain automatically; pass mek only to encrypt with a specific key.',
    resource: 'vault',
    field: 'write',
    inputSchema: {
      type: 'object',
      properties: {
        id: stringProp('Vault item id'),
        workspaceId: stringProp('Optional workspace hint'),
        name: stringProp('Item name'),
        title: stringProp('Alias for name'),
        username: stringProp('Username or email'),
        password: {
          type: ['string', 'object'],
          description: 'Password or secret value. Pass { generate: true, ...options } to have Kylrix generate it.',
        },
        secret: {
          type: ['string', 'object'],
          description: 'Alias for password. Also accepts { generate: true, ...options }.',
        },
        generatePassword: {
          type: ['boolean', 'object'],
          description: 'Generate the password/secret field. Boolean true uses defaults or pass a secret generator spec.',
        },
        generateFields: {
          type: 'object',
          description:
            'Map of field name to boolean or generator spec. Use password/secret for the main secret, or any custom field name to generate that field. Example: { "API_KEY": { "length": 32, "charset": "hex" } }.',
        },
        url: stringProp('Website URL'),
        notes: stringProp('Free-form notes'),
        customFields: {
          type: ['object', 'array', 'string'],
          description:
            'Custom fields or environment variables. Entries may generate values inline: array entries support { label, generate: true | spec } or value { generate: true } / "$generate"; object values accept { generate: true | spec } or "$generate". JSON string and env-line forms also accept "$generate".',
        },
        cardNumber: stringProp('Card number'),
        cardholderName: stringProp('Cardholder name'),
        cardExpiry: stringProp('Card expiry'),
        cardCVV: stringProp('Card CVV'),
        cardPIN: stringProp('Card PIN'),
        itemType: stringProp('Item type'),
        folderId: stringProp('Optional folder id'),
        isFavorite: { type: 'boolean', description: 'Mark as favorite' },
        isPinned: { type: 'boolean', description: 'Pin the item' },
        isEnv: { type: 'boolean', description: 'Treat as environment variables' },
        isPublic: { type: 'boolean', description: 'Make shareable as a public secret' },
        isGuest: { type: 'boolean', description: 'Allow guest access' },
        isShared: { type: 'boolean', description: 'Share within the workspace' },
        tags: { type: 'array', items: { type: 'string' }, description: 'Tags to attach' },
        mek: stringProp('Optional unlocked vault key (hex or base64); managed keychain is used by default'),
      },
      required: ['id'],
    },
    run: (auth, args, ctx) =>
      apiUpdateVaultItem(auth.userId, String(args.id), args, {
        mek: toolMek(args, ctx),
        actor: auth,
        workspaceId: args.workspaceId ? String(args.workspaceId) : null,
      }),
  },
  {
    name: 'prune_vault_env',
    description:
      'Prune environment variables from a vault env secret that are absent from a sample list (env.example). Dry-run preview by default; pass apply=true or dryRun=false to prune. Values are never returned.',
    resource: 'vault',
    field: 'write',
    inputSchema: {
      type: 'object',
      properties: {
        id: stringProp('Vault secret id'),
        workspaceId: stringProp('Optional workspace hint'),
        sample: stringProp('Sample env list contents (dotenv, names, or JSON)'),
        keys: { type: 'array', items: { type: 'string' }, description: 'Sample variable names' },
        dryRun: { type: 'boolean', description: 'Preview only (default true)' },
        apply: { type: 'boolean', description: 'Apply the prune' },
        mek: stringProp('Unlocked vault key (hex or base64)'),
      },
      required: ['id'],
    },
    run: (auth, args, ctx) =>
      apiPruneVaultEnvItem(auth.userId, String(args.id), args, {
        mek: toolMek(args, ctx),
        actor: auth,
        source: 'mcp',
        workspaceId: args.workspaceId ? String(args.workspaceId) : null,
      }),
  },
  {
    name: 'delete_vault_item',
    description: 'Move a vault item to trash.',
    resource: 'vault',
    field: 'write',
    inputSchema: {
      type: 'object',
      properties: { id: stringProp('Vault item id') },
      required: ['id'],
    },
    run: (auth, args) => apiDeleteVaultItem(auth.userId, String(args.id), auth),
  },
  {
    name: 'list_agent_sessions',
    description:
      'List agent sessions shared across harnesses. Pass scope=workspace or personal to narrow, or all (default).',
    resource: 'agents',
    field: 'read',
    inputSchema: {
      type: 'object',
      properties: {
        scope: { type: 'string', enum: ['workspace', 'personal', 'all'] },
        workspaceId: stringProp('Workspace id when scope=workspace'),
        harness: stringProp('Only sessions from this harness'),
        limit: numberProp('Maximum sessions to return'),
      },
    },
    run: (auth, args) =>
      apiListAgentSessions(
        auth.userId,
        {
          scope: typeof args.scope === 'string' ? args.scope : undefined,
          workspaceId: typeof args.workspaceId === 'string' ? args.workspaceId : undefined,
          harness: typeof args.harness === 'string' ? args.harness : undefined,
          limit: typeof args.limit === 'number' ? args.limit : undefined,
        },
        auth,
      ),
  },
  {
    name: 'create_agent_session',
    description: 'Start a new agent session.',
    resource: 'agents',
    field: 'write',
    inputSchema: {
      type: 'object',
      properties: {
        title: stringProp('Session title'),
        harness: stringProp('Harness label, e.g. claude-code'),
        workspaceId: stringProp('Optional workspace id for a workspace-scoped session'),
        projectId: stringProp('Alias for workspaceId'),
      },
    },
    run: (auth, args) => {
      const input: Record<string, unknown> = { ...args }
      if (!input.harness && auth.harness?.name) input.harness = auth.harness.name
      return apiCreateAgentSession(auth.userId, input, auth)
    },
  },
  {
    name: 'get_agent_session',
    description: 'Load one agent session by id.',
    resource: 'agents',
    field: 'read',
    inputSchema: {
      type: 'object',
      properties: { sessionId: stringProp('Session id') },
      required: ['sessionId'],
    },
    run: (auth, args) => apiGetAgentSession(auth.userId, String(args.sessionId), auth),
  },
  {
    name: 'list_agent_session_messages',
    description: 'Read the messages in an agent session.',
    resource: 'agents',
    field: 'read',
    inputSchema: {
      type: 'object',
      properties: { sessionId: stringProp('Session id') },
      required: ['sessionId'],
    },
    run: (auth, args) => apiListAgentMessages(auth.userId, String(args.sessionId), auth),
  },
  {
    name: 'post_agent_session_message',
    description: 'Post a message into an agent session so the human sees it in the app.',
    resource: 'agents',
    field: 'write',
    inputSchema: {
      type: 'object',
      properties: {
        sessionId: stringProp('Session id'),
        content: stringProp('Message text'),
      },
      required: ['sessionId', 'content'],
    },
    run: (auth, args) =>
      apiPostAgentMessage(auth.userId, String(args.sessionId), { content: args.content }, auth),
  },
  {
    name: 'resume_agent_session',
    description:
      'Resume the latest agent session for a repo or workspace and get a handoff brief plus checkpoints.',
    resource: 'agents',
    field: 'read',
    inputSchema: {
      type: 'object',
      properties: {
        sessionId: stringProp('Explicit session id (optional)'),
        repo: stringProp('Repo slug such as Kylrix/kylrix'),
        workspaceId: stringProp('Workspace id (optional)'),
        sinceSeq: { type: 'number', description: 'Only return checkpoints after this sequence' },
      },
    },
    run: (auth, args) =>
      apiResumeAgentSession(auth.userId, {
        sessionId: args.sessionId ? String(args.sessionId) : null,
        repo: args.repo ? String(args.repo) : null,
        workspaceId: args.workspaceId ? String(args.workspaceId) : null,
        sinceSeq: typeof args.sinceSeq === 'number' ? args.sinceSeq : null,
      }, auth),
  },
  {
    name: 'checkpoint_agent_session',
    description:
      'Record a checkpoint (progress, decision, blocker, handoff) on an agent session so the next harness can resume.',
    resource: 'agents',
    field: 'write',
    inputSchema: {
      type: 'object',
      properties: {
        sessionId: stringProp('Session id'),
        summary: stringProp('What changed, in one or two sentences'),
        kind: stringProp('progress | decision | handoff | milestone | blocker | note'),
        title: stringProp('Short headline (optional)'),
        next: stringProp('Single next step (optional)'),
        status: stringProp('Free-form status (optional)'),
        decisions: { type: 'array', items: { type: 'string' } },
        open: { type: 'array', items: { type: 'string' } },
        blockers: { type: 'array', items: { type: 'string' } },
        files: { type: 'array', items: { type: 'string' } },
        repo: stringProp('Repo slug (optional)'),
        branch: stringProp('Branch (optional)'),
        commit: stringProp('Commit hash (optional)'),
        dedupeKey: stringProp('Idempotency key (optional)'),
      },
      required: ['sessionId', 'summary'],
    },
    run: async (auth, args) => {
      const { checkpoint } = await apiCreateAgentCheckpoint(
        auth.userId,
        String(args.sessionId),
        args,
        auth,
      )
      return checkpoint
    },
  },
  {
    name: 'list_agent_session_checkpoints',
    description: 'List checkpoints recorded on an agent session, oldest first.',
    resource: 'agents',
    field: 'read',
    inputSchema: {
      type: 'object',
      properties: {
        sessionId: stringProp('Session id'),
        sinceSeq: { type: 'number', description: 'Only return checkpoints after this sequence' },
        limit: { type: 'number', description: 'Max rows (default 100)' },
      },
      required: ['sessionId'],
    },
    run: (auth, args) =>
      apiListAgentCheckpoints(
        auth.userId,
        String(args.sessionId),
        {
          sinceSeq: typeof args.sinceSeq === 'number' ? args.sinceSeq : null,
          limit: typeof args.limit === 'number' ? args.limit : 100,
        },
        auth,
      ),
  },
  {
    name: 'get_agent_session_brief',
    description: 'Read the folded handoff brief and checkpoint watermark for an agent session.',
    resource: 'agents',
    field: 'read',
    inputSchema: {
      type: 'object',
      properties: { sessionId: stringProp('Session id') },
      required: ['sessionId'],
    },
    run: (auth, args) => apiGetAgentBrief(auth.userId, String(args.sessionId), auth),
  },
  {
    name: 'list_collaborator_tokens',
    description:
      'List scoped keys: object-scoped keys that grant an agent access to one or more selected objects.',
    resource: 'collaborators',
    field: 'read',
    inputSchema: {
      type: 'object',
      properties: {
        resourceType: stringProp('Optional object type filter'),
        resourceId: stringProp('Optional object id filter'),
      },
    },
    run: (auth, args) =>
      apiListCollaboratorTokens(auth.userId, {
        resourceType: typeof args.resourceType === 'string' ? args.resourceType : null,
        resourceId: typeof args.resourceId === 'string' ? args.resourceId : null,
        actor: auth,
      }),
  },
  {
    name: 'create_collaborator_token',
    description:
      'Create a scoped key limited to one or more selected objects (note, goal, event, form, vault, totp, flow, workspace, or agent_session). Unlike standard agent keys, the exact objects are chosen at mint time and all share one permission level. Pass resources for multiple objects (for example a note id, a goal id, and a vault item id) or a single resourceId; object types are detected automatically when omitted. Requires the Pro or Teams plan.',
    resource: 'collaborators',
    field: 'write',
    inputSchema: {
      type: 'object',
      properties: {
        name: stringProp('Key label (defaults to the selected object names)'),
        resourceType: stringProp('Optional object type: note | goal | event | form | vault | totp | flow | workspace | agent_session (auto-detected from resourceId)'),
        resourceId: stringProp('Exact object id this key can access (single-object shorthand)'),
        resources: {
          type: 'array',
          minItems: 1,
          maxItems: 50,
          description: 'Objects this key can access. Provide one entry per object; each resourceId is required and resourceType is auto-detected when omitted.',
          items: {
            type: 'object',
            properties: {
              resourceType: stringProp('Optional object type (auto-detected from resourceId)'),
              resourceId: stringProp('Exact object id'),
            },
            required: ['resourceId'],
          },
        },
        permission: { type: 'string', enum: ['read', 'write', 'admin'] },
        expiresInDays: numberProp('Days until expiry (0 for never)'),
      },
    },
    run: (auth, args) => apiCreateCollaboratorToken(auth.userId, args, { source: 'mcp', actor: auth }),
  },
  {
    name: 'update_collaborator_token',
    description:
      'Change the permission level of a scoped key (read, write, or admin) across all its assigned objects.',
    resource: 'collaborators',
    field: 'write',
    inputSchema: {
      type: 'object',
      properties: {
        id: stringProp('Scoped key id'),
        permission: { type: 'string', enum: ['read', 'write', 'admin'] },
      },
      required: ['id', 'permission'],
    },
    run: (auth, args) =>
      apiUpdateCollaboratorToken(
        auth.userId,
        String(args.id),
        { permission: args.permission },
        { source: 'mcp', actor: auth },
      ),
  },
  {
    name: 'revoke_collaborator_token',
    description:
      'Revoke a scoped key.',
    resource: 'collaborators',
    field: 'write',
    inputSchema: {
      type: 'object',
      properties: { id: stringProp('Scoped key id') },
      required: ['id'],
    },
    run: (auth, args) =>
      apiRevokeCollaboratorToken(auth.userId, String(args.id), { source: 'mcp', actor: auth }),
  },
  {
    name: 'get_security_manager',
    description:
      'Teams Security Manager overview: token risk states, leak/abuse detections, incident trail, and remote revoke endpoints. Teams and Organization only.',
    resource: 'security',
    field: 'read',
    inputSchema: { type: 'object', properties: {} },
    run: (auth) => apiGetSecurityManager(auth.userId),
  },
  {
    name: 'list_admin_audit_logs',
    description:
      'List platform audit logs. The authenticated account must be listed in the ADMINS allowlist, the token must include security:read, and workspace-scoped, collaborator, and agent tokens are rejected.',
    resource: 'security',
    field: 'read',
    inputSchema: {
      type: 'object',
      properties: {
        action: stringProp('Exact audit action, e.g. vault.unlock'),
        actionPrefix: stringProp('Audit action prefix, e.g. vault.'),
        workspaceId: stringProp('Filter by workspace id'),
        actorUserId: stringProp('Filter by actor user id'),
        onBehalfOfUserId: stringProp('Filter by on-behalf-of user id'),
        resourceType: stringProp('Filter by resource type'),
        resourceId: stringProp('Filter by resource id'),
        status: stringProp('Filter by status, e.g. success, error, denied'),
        source: stringProp('Filter by source, e.g. web, api, mcp'),
        before: stringProp('Only return entries before this ISO timestamp'),
        beforeId: stringProp('Pagination cursor id'),
        limit: numberProp('Maximum rows to return (capped at 200)'),
      },
    },
    run: (auth, args) =>
      listAdminAuditLogsForUser(auth, args, { source: 'mcp' }),
  },
  {
    name: 'admin_operation',
    description:
      'Run an allowlisted platform admin operation. Requires a personal account PAT or OAuth token (workspace, collaborator, delegated, and agent tokens are rejected), membership in the ADMINS allowlist, and security:write. Every call is audited. Operations: stats, users.list, coupons.list, coupons.create, coupons.revoke, coupons.delete, emails.send (legacy transactional notifications), emails.campaign.prepare (sync selected recipients to a Loops mailing list and create/update a draft campaign; never sends), emails.templates.list, emails.templates.create, emails.templates.update, emails.templates.delete, emails.recipients.list, emails.loops.status, emails.lists.create, emails.contacts.sync (upsert Loops contacts with resolved usernames without sending), emails.campaign.sync (create/update a Loops draft from a template; never sends), emails.campaign.render (render a synced draft via Loops HTML preview; never sends), emails.campaign.preview (send test previews of a synced draft to up to 5 addresses), seal.status, billing.overview, exports.generate, documents.generate, ai.analyze.',
    resource: 'security',
    field: 'write',
    inputSchema: {
      type: 'object',
      properties: {
        operation: {
          type: 'string',
          description: 'Allowlisted admin operation',
          enum: [...ADMIN_OPERATIONS],
        },
        input: {
          type: 'object',
          description: 'Operation input (for example { couponId } or { question }).',
          additionalProperties: true,
        },
      },
      required: ['operation'],
    },
    run: (auth, args) => {
      const operation = typeof args.operation === 'string' ? args.operation : ''
      if (!isAdminOperation(operation)) throw new Error('Unsupported admin operation')
      const input =
        args.input && typeof args.input === 'object' && !Array.isArray(args.input)
          ? (args.input as Record<string, unknown>)
          : args
      return runAdminOperation(auth, operation, input, {
        source: 'mcp',
        path: `mcp:${operation}`,
        method: 'MCP',
      })
    },
  },
  {
    name: 'scan_key_activity',
    description:
      'Re-scan key activity for leaks and abuse, auto-restricting risky keys. Teams and Organization only.',
    resource: 'security',
    field: 'write',
    inputSchema: { type: 'object', properties: {} },
    run: (auth) => apiScanTokenActivity(auth.userId),
  },
  {
    name: 'report_leaked_key',
    description:
      'Report a key as leaked. Its scopes are automatically reduced to read-only immediately. Teams and Organization only.',
    resource: 'security',
    field: 'write',
    inputSchema: {
      type: 'object',
      properties: {
        id: stringProp('Token id'),
        reason: stringProp('Optional incident note'),
        source: stringProp('Optional leak source'),
      },
      required: ['id'],
    },
    run: (auth, args) =>
      apiReportTokenLeak(auth.userId, String(args.id), {
        reason: args.reason,
        source: args.source,
      }),
  },
  {
    name: 'restrict_key_scopes',
    description:
      'Restrict a key to read-only (or supplied) scopes. Teams and Organization only.',
    resource: 'security',
    field: 'write',
    inputSchema: {
      type: 'object',
      properties: {
        id: stringProp('Token id'),
        reason: stringProp('Optional reason'),
        scopes: {
          type: 'array',
          items: { type: 'string' },
          description: 'Optional subset of the current scopes to keep',
        },
      },
      required: ['id'],
    },
    run: (auth, args) =>
      apiRestrictTokenScopes(auth.userId, String(args.id), {
        reason: args.reason,
        scopes: args.scopes,
      }),
  },
  {
    name: 'revoke_key_remotely',
    description:
      'Instantly revoke a key remotely. Teams and Organization only.',
    resource: 'security',
    field: 'write',
    inputSchema: {
      type: 'object',
      properties: {
        id: stringProp('Token id'),
        reason: stringProp('Optional reason'),
      },
      required: ['id'],
    },
    run: (auth, args) =>
      apiRevokeTokenRemote(auth.userId, String(args.id), { reason: args.reason }),
  },
  {
    name: 'list_collaborators',
    description: 'List the people and agents invited to a resource.',
    resource: 'collaborators',
    field: 'read',
    inputSchema: {
      type: 'object',
      properties: {
        resourceType: stringProp('note | goal | event | form | vault | totp | flow | workspace'),
        resourceId: stringProp('Resource id'),
      },
      required: ['resourceType', 'resourceId'],
    },
    run: (auth, args) =>
      apiListResourceCollaborators(
        auth.userId,
        String(args.resourceType),
        String(args.resourceId),
        auth,
      ),
  },
  {
    name: 'invite_collaborator',
    description: 'Invite someone to a resource with read or write permission. Object collaboration requires the Pro or Teams plan.',
    resource: 'collaborators',
    field: 'write',
    inputSchema: {
      type: 'object',
      properties: {
        resourceType: stringProp('note | goal | event | form | vault | totp | flow | workspace'),
        resourceId: stringProp('Resource id'),
        targetUserId: stringProp('User id to invite'),
        permission: stringProp('read or write (default write)'),
      },
      required: ['resourceType', 'resourceId', 'targetUserId'],
    },
    run: (auth, args) => apiInviteCollaborator(auth.userId, args, auth),
  },
  {
    name: 'remove_collaborator',
    description: 'Remove someone from a resource you invited them to.',
    resource: 'collaborators',
    field: 'write',
    inputSchema: {
      type: 'object',
      properties: {
        resourceType: stringProp('Resource type'),
        resourceId: stringProp('Resource id'),
        targetUserId: stringProp('User id to remove'),
      },
      required: ['resourceType', 'resourceId', 'targetUserId'],
    },
    run: (auth, args) => apiRemoveCollaborator(auth.userId, args, auth),
  },
  {
    name: 'respond_to_collaboration_invite',
    description: 'Accept or decline an invitation to a shared resource.',
    resource: 'collaborators',
    field: 'write',
    inputSchema: {
      type: 'object',
      properties: {
        resourceType: stringProp('Resource type'),
        resourceId: stringProp('Resource id'),
        accept: { type: 'boolean', description: 'True to accept, false to decline' },
      },
      required: ['resourceType', 'resourceId'],
    },
    run: (auth, args) => apiRespondCollaborator(auth.userId, args, auth),
  },
  {
    name: 'list_shared_with_me',
    description: 'List resources other people have shared with this account.',
    resource: 'collaborators',
    field: 'read',
    inputSchema: { type: 'object', properties: {} },
    run: (auth) => apiListSharedWithMe(auth.userId, auth),
  },
  {
    name: 'list_available_scopes',
    description: 'List every permission a personal token can hold.',
    resource: 'profile',
    field: 'read',
    inputSchema: { type: 'object', properties: {} },
    run: async () => ({ scopes: scopeCatalog() }),
  },
  {
    name: 'refresh_token_scopes',
    description: 'Grant or replace scopes on the token used for this request.',
    resource: 'profile',
    field: 'read',
    inputSchema: {
      type: 'object',
      properties: {
        scopes: { type: 'array', items: { type: 'string' } },
        mode: stringProp('grant or replace (default grant)'),
      },
      required: ['scopes'],
    },
    run: (auth, args) =>
      updateTokenScopesForUser(
        auth.userId,
        auth.tokenId,
        args.scopes,
        args.mode === 'replace' ? 'replace' : 'grant',
      ),
  },
  {
    name: 'get_billing_status',
    description:
      'Show the subscription tier, limits, email verification state, normalized payments (status, nextAction, amountRemainingUsd, expiresAt, pollAfterMs, hosted url/instructions), and HTTP/MCP upgrade guidance. Signed provider webhooks are authoritative and activate the plan on completion. Prefer get_billing_payment for following a specific checkout.',
    resource: 'billing',
    field: 'read',
    inputSchema: { type: 'object', properties: {} },
    run: (auth) => apiBillingStatus(auth.userId),
  },
  {
    name: 'create_billing_checkout',
    description:
      'Start a Pro ($12/mo, or $126/yr = 10.5 months) or Teams checkout ($60/mo base with 5 seats total including the owner, +$10/mo per extra seat; $630/yr base, $105/yr per extra seat) with card or crypto. Requires a verified real email. Returns normalized payment state: ok, url, id, paymentId, status (awaiting_payment, confirming, completed, underpaid, expired, failed, cancelled), paymentId, amountUsd, amountRemainingUsd, expiresAt, pollAfterMs, nextAction (with message/instructions/url), and payment. Open the hosted url and complete payment there; follow nextAction and poll get_billing_payment every pollAfterMs. Use refresh_billing_payment for an out-of-band provider check, cancel_billing_payment to cancel locally, resume_billing_payment to reopen or start a fresh checkout, and signed provider webhooks remain authoritative. No client can mark a payment paid. For instant API-only upgrades use claim_billing_coupon with a fully discounted pass.',
    resource: 'billing',
    field: 'write',
    inputSchema: {
      type: 'object',
      properties: {
        planId: stringProp('Plan id such as PRO_MONTH, PRO_YEAR, TEAMS_MONTH, or TEAMS_YEAR'),
        method: {
          type: 'string',
          enum: ['CRYPTO', 'CARD'],
          description: 'How the buyer wants to pay',
        },
        months: numberProp('Optional prepaid months (crypto only, max 36)'),
        seats: numberProp('Team seats, 5 to 100 (default 5; extra seats are $10/mo each)'),
        couponId: stringProp('Optional coupon code to apply'),
      },
      required: ['planId', 'method'],
    },
    run: async (auth, args) => {
      const email = await resolveBillingEmail(auth.userId)
      if (!email) throw new Error('Account email missing')
      if (email.endsWith('@unverified.kylrix.local')) {
        throw new Error(
          'Verify a real email before paid checkout: use send_email_otp + verify_email_otp, or send_actor_email_verification + verify_actor_email.',
        )
      }
      return startCheckoutForUser(
        { id: auth.userId, email },
        {
          planId: String(args.planId ?? ''),
          method: String(args.method ?? ''),
          months: typeof args.months === 'number' ? args.months : null,
          seats: typeof args.seats === 'number' ? args.seats : null,
          countryCode: 'US',
          couponId: typeof args.couponId === 'string' ? args.couponId : null,
          giftRecipientId: null,
          giftRecipientName: null,
          giftMessage: null,
        },
      )
    },
  },
  {
    name: 'claim_billing_coupon',
    description:
      'Apply a coupon code. Fully discounted gift passes activate immediately; others apply at checkout.',
    resource: 'billing',
    field: 'write',
    inputSchema: {
      type: 'object',
      properties: {
        couponId: stringProp('Coupon or gift pass code'),
      },
      required: ['couponId'],
    },
    run: (auth, args) => claimCouponForUser(auth.userId, String(args.couponId ?? '')),
  },
  {
    name: 'list_billing_payments',
    description:
      'List recent checkout payments with normalized lifecycle fields (status, nextAction, amountRemainingUsd, expiresAt, pollAfterMs, provider, method, hosted url). Optionally filter by status and bound with limit.',
    resource: 'billing',
    field: 'read',
    inputSchema: {
      type: 'object',
      properties: {
        status: stringProp('Optional status filter: awaiting_payment, confirming, completed, underpaid, expired, failed, or cancelled'),
        limit: numberProp('Maximum payments to return (default 20, max 100)'),
      },
    },
    run: (auth, args) =>
      listBillingPayments(auth.userId, {
        status: typeof args.status === 'string' ? args.status : null,
        limit: typeof args.limit === 'number' ? args.limit : undefined,
      }),
  },
  {
    name: 'get_billing_payment',
    description:
      'Get one payment by paymentId with normalized status, nextAction instructions, amountRemainingUsd, paidAmountUsd, expiresAt, pollAfterMs, provider, method, hosted url, and lifecycle timestamps. Follow nextAction and poll using pollAfterMs until completed/expired/underpaid/failed/cancelled. No client mark-paid path exists; signed provider webhooks complete fulfillment.',
    resource: 'billing',
    field: 'read',
    inputSchema: {
      type: 'object',
      properties: {
        paymentId: stringProp('Payment/checkout id returned by create_billing_checkout'),
      },
      required: ['paymentId'],
    },
    run: (auth, args) => getBillingPayment(auth.userId, String(args.paymentId ?? '')),
  },
  {
    name: 'refresh_billing_payment',
    description:
      'Ask the payment provider for an out-of-band status update and return the refreshed normalized payment plus refresh metadata. Provider-paid results become confirming only; the signed provider webhook remains authoritative and completes fulfillment. Local expiration rules apply when provider state is unavailable.',
    resource: 'billing',
    field: 'write',
    inputSchema: {
      type: 'object',
      properties: {
        paymentId: stringProp('Payment/checkout id to refresh'),
      },
      required: ['paymentId'],
    },
    run: (auth, args) => refreshBillingPayment(auth.userId, String(args.paymentId ?? '')),
  },
  {
    name: 'cancel_billing_payment',
    description:
      'Cancel a pending or unfinished payment locally (metadata only; no client can mark it paid). Returns the normalized payment with status cancelled and nextAction guidance. A late signed provider webhook remains authoritative and can still complete the payment.',
    resource: 'billing',
    field: 'write',
    inputSchema: {
      type: 'object',
      properties: {
        paymentId: stringProp('Payment/checkout id to cancel'),
      },
      required: ['paymentId'],
    },
    run: (auth, args) => cancelBillingPayment(auth.userId, String(args.paymentId ?? '')),
  },
  {
    name: 'resume_billing_payment',
    description:
      'Resume a payment by paymentId. For awaiting_payment or confirming, reopens the existing hosted checkout and nextAction. For expired, cancelled, failed, or underpaid, starts a fresh provider checkout with the same plan/method/seats/coupon and returns the full create_billing_checkout response plus resumedFrom and previous details.',
    resource: 'billing',
    field: 'write',
    inputSchema: {
      type: 'object',
      properties: {
        paymentId: stringProp('Payment/checkout id to resume'),
      },
      required: ['paymentId'],
    },
    run: (auth, args) => resumeBillingPayment(auth.userId, String(args.paymentId ?? '')),
  },
  {
    name: 'list_tags',
    description: 'List your tags with colors and usage counts.',
    resource: 'tags',
    field: 'read',
    inputSchema: { type: 'object', properties: {} },
    run: (auth) => apiListTags(auth.userId, auth),
  },
  {
    name: 'create_tag',
    description: 'Create a tag, or return it when it already exists.',
    resource: 'tags',
    field: 'write',
    inputSchema: {
      type: 'object',
      properties: {
        name: stringProp('Tag name'),
        color: stringProp('Hex color such as #6366F1'),
        description: stringProp('Optional description'),
      },
      required: ['name'],
    },
    run: (auth, args) => apiCreateTag(auth.userId, args),
  },
  {
    name: 'delete_tag',
    description: 'Delete one of your tags.',
    resource: 'tags',
    field: 'write',
    inputSchema: { type: 'object', properties: { id: stringProp('Tag id') }, required: ['id'] },
    run: (auth, args) => apiDeleteTag(auth.userId, String(args.id)),
  },
  {
    name: 'get_idea',
    description: 'Read one idea or note by id.',
    resource: 'notes',
    field: 'read',
    inputSchema: { type: 'object', properties: { id: stringProp('Idea id') }, required: ['id'] },
    run: (auth, args) => apiGetIdea(auth.userId, String(args.id), auth),
  },
  {
    name: 'get_goal',
    description: 'Read one goal by id.',
    resource: 'goals',
    field: 'read',
    inputSchema: { type: 'object', properties: { id: stringProp('Goal id') }, required: ['id'] },
    run: (auth, args) => apiGetGoal(auth.userId, String(args.id), auth),
  },
  {
    name: 'get_event',
    description: 'Read one event by id.',
    resource: 'events',
    field: 'read',
    inputSchema: { type: 'object', properties: { id: stringProp('Event id') }, required: ['id'] },
    run: (auth, args) => apiGetEvent(auth.userId, String(args.id), auth),
  },
  {
    name: 'update_event',
    description: 'Update an event title, description, times, or location.',
    resource: 'events',
    field: 'write',
    inputSchema: {
      type: 'object',
      properties: {
        id: stringProp('Event id'),
        title: stringProp('New title'),
        description: stringProp('New description'),
        startTime: stringProp('Start time (ISO 8601)'),
        endTime: stringProp('End time (ISO 8601)'),
        location: stringProp('Location'),
        meetingUrl: stringProp('Optional meeting URL'),
        isAllDay: { type: 'boolean', description: 'All-day event' },
        isPublic: { type: 'boolean', description: 'Share publicly/with guests (paired with isGuest)' },
        isGuest: { type: 'boolean', description: 'Alias for isPublic' },
        isPublished: { type: 'boolean', description: 'Explicit feed publication toggle' },
      },
      required: ['id'],
    },
    run: (auth, args) => apiUpdateEvent(auth.userId, String(args.id), args, 'mcp', auth),
  },
  {
    name: 'delete_event',
    description: 'Move an event to the trash.',
    resource: 'events',
    field: 'write',
    inputSchema: { type: 'object', properties: { id: stringProp('Event id') }, required: ['id'] },
    run: (auth, args) => apiDeleteEvent(auth.userId, String(args.id), 'mcp', auth),
  },
  {
    name: 'get_form',
    description: 'Read one form, including its fields.',
    resource: 'forms',
    field: 'read',
    inputSchema: { type: 'object', properties: { id: stringProp('Form id') }, required: ['id'] },
    run: (auth, args) => apiGetForm(auth.userId, String(args.id), auth),
  },
  {
    name: 'update_agent_session',
    description: 'Rename, pin, or change the status of an agent session.',
    resource: 'agents',
    field: 'write',
    inputSchema: {
      type: 'object',
      properties: {
        id: stringProp('Session id'),
        title: stringProp('New title'),
        isPinned: { type: 'boolean', description: 'Pin the session' },
        status: stringProp('Session status, e.g. active or archived'),
      },
      required: ['id'],
    },
    run: (auth, args) => apiUpdateAgentSession(auth.userId, String(args.id), args, auth),
  },
  {
    name: 'delete_agent_session',
    description: 'Move an agent session to the trash. Its messages are kept until the trash is purged.',
    resource: 'agents',
    field: 'write',
    inputSchema: { type: 'object', properties: { id: stringProp('Session id') }, required: ['id'] },
    run: (auth, args) => apiDeleteAgentSession(auth.userId, String(args.id), auth),
  },
  {
    name: 'get_workspace',
    description: 'Read one workspace by id.',
    resource: 'workspaces',
    field: 'read',
    inputSchema: { type: 'object', properties: { id: stringProp('Workspace id') }, required: ['id'] },
    run: (auth, args) => apiGetWorkspace(auth.userId, String(args.id), auth),
  },
  {
    name: 'update_workspace',
    description: 'Rename a workspace or change its description.',
    resource: 'workspaces',
    field: 'write',
    inputSchema: {
      type: 'object',
      properties: {
        id: stringProp('Workspace id'),
        name: stringProp('New name'),
        description: stringProp('New description'),
      },
      required: ['id'],
    },
    run: (auth, args) => apiUpdateWorkspace(auth.userId, String(args.id), args, auth),
  },
  {
    name: 'delete_workspace',
    description: 'Delete a workspace and its internal links. Items are not deleted.',
    resource: 'workspaces',
    field: 'write',
    inputSchema: { type: 'object', properties: { id: stringProp('Workspace id') }, required: ['id'] },
    run: (auth, args) => apiDeleteWorkspace(auth.userId, String(args.id), auth),
  },
  {
    name: 'list_workspace_collaborators',
    description: 'List the members of a workspace.',
    resource: 'workspaces',
    field: 'read',
    inputSchema: { type: 'object', properties: { id: stringProp('Workspace id') }, required: ['id'] },
    run: (auth, args) => apiListWorkspaceCollaborators(auth.userId, String(args.id), auth),
  },
  {
    name: 'add_workspace_collaborator',
    description:
      'Add a person to a workspace by email, username, or user id. Seat caps are owner-inclusive: Free 2 people total (owner + 1), Pro 3 total (owner + 2), Teams per subscription seats.',
    resource: 'workspaces',
    field: 'write',
    inputSchema: {
      type: 'object',
      properties: {
        id: stringProp('Workspace id'),
        identifier: stringProp('Email, username, or user id'),
        keychainScope: {
          type: 'boolean',
          description: 'Opt the member into managed-keychain decryption (default false)',
        },
      },
      required: ['id', 'identifier'],
    },
    run: (auth, args) => apiAddWorkspaceCollaborator(auth.userId, String(args.id), args, auth),
  },
  {
    name: 'update_workspace_collaborator',
    description:
      'Change an existing workspace member’s access scope and optional managed-keychain access.',
    resource: 'workspaces',
    field: 'write',
    inputSchema: {
      type: 'object',
      properties: {
        id: stringProp('Workspace id'),
        userId: stringProp('Member user id'),
        scope: stringProp('Access scope: read, write, or admin'),
        keychainScope: {
          type: 'boolean',
          description: 'Whether the member can decrypt managed-keychain items',
        },
      },
      required: ['id', 'userId'],
    },
    run: (auth, args) =>
      apiUpdateWorkspaceCollaborator(auth.userId, String(args.id), String(args.userId), args, auth),
  },
  {
    name: 'remove_workspace_collaborator',
    description: 'Remove a member from a workspace.',
    resource: 'workspaces',
    field: 'write',
    inputSchema: {
      type: 'object',
      properties: {
        id: stringProp('Workspace id'),
        userId: stringProp('Member user id'),
      },
      required: ['id', 'userId'],
    },
    run: (auth, args) =>
      apiRemoveWorkspaceCollaborator(auth.userId, String(args.id), String(args.userId), auth),
  },
  {
    name: 'list_workspace_invites',
    description:
      'List a workspace default invite link and scoped invite links, including expiry state and tracked viewers/joins for each link.',
    resource: 'workspaces',
    field: 'read',
    inputSchema: {
      type: 'object',
      properties: { id: stringProp('Workspace id') },
      required: ['id'],
    },
    run: (auth, args) => apiListWorkspaceInvites(auth.userId, String(args.id), auth),
  },
  {
    name: 'create_workspace_invite',
    description:
      'Return a workspace invite link for a permission and keychain combination. By default this reuses an existing active link with the exact same scope and keychainScope instead of minting another one. Set noReuse: true explicitly to force a brand-new link even if a match exists. Links are valid forever unless expiresAt or expiresInDays is supplied.',
    resource: 'workspaces',
    field: 'write',
    inputSchema: {
      type: 'object',
      properties: {
        id: stringProp('Workspace id'),
        scope: stringProp('Access scope: read, write, or admin (default read)'),
        keychainScope: {
          type: 'boolean',
          description: 'Whether recipients can decrypt managed-keychain items',
        },
        label: stringProp('Optional label for a scoped link'),
        expiresAt: stringProp('Optional ISO timestamp when the link expires; omit or null for forever'),
        expiresInDays: numberProp('Optional validity in days from now'),
        noReuse: {
          type: 'boolean',
          description: 'Explicitly force a new link even if a matching active link exists',
        },
      },
      required: ['id'],
    },
    run: (auth, args) => apiCreateWorkspaceInvite(auth.userId, String(args.id), args, auth),
  },
  {
    name: 'update_workspace_invite',
    description:
      'Update a workspace invite link by id (or "default") — permissions, label, or validity. Use expiresAt: null for forever.',
    resource: 'workspaces',
    field: 'write',
    inputSchema: {
      type: 'object',
      properties: {
        id: stringProp('Workspace id'),
        inviteId: stringProp('Invite id, or "default" for the workspace default invite'),
        scope: stringProp('Access scope: read, write, or admin'),
        keychainScope: { type: 'boolean', description: 'Whether keychain access is included' },
        label: stringProp('Label for a scoped link (empty clears it)'),
        expiresAt: stringProp('ISO expiry timestamp, or null for forever'),
        expiresInDays: numberProp('Validity in days from now'),
      },
      required: ['id', 'inviteId'],
    },
    run: (auth, args) =>
      apiUpdateWorkspaceInvite(
        auth.userId,
        String(args.id),
        String(args.inviteId),
        args,
        auth,
      ),
  },
  {
    name: 'revoke_workspace_invite',
    description: 'Revoke a scoped workspace invite link immediately.',
    resource: 'workspaces',
    field: 'write',
    inputSchema: {
      type: 'object',
      properties: {
        id: stringProp('Workspace id'),
        inviteId: stringProp('Scoped invite id'),
      },
      required: ['id', 'inviteId'],
    },
    run: (auth, args) =>
      apiRevokeWorkspaceInvite(auth.userId, String(args.id), String(args.inviteId), auth),
  },
  {
    name: 'list_threads',
    description: 'List discussion threads, optionally scoped to a parent object.',
    resource: 'chats',
    field: 'read',
    inputSchema: {
      type: 'object',
      properties: {
        parentKind: stringProp('Parent kind, e.g. note or goal'),
        parentId: stringProp('Parent object id'),
        limit: numberProp('Maximum threads to return'),
      },
    },
    run: (auth, args) =>
      apiListThreads(auth.userId, {
        parentKind: typeof args.parentKind === 'string' ? args.parentKind : undefined,
        parentId: typeof args.parentId === 'string' ? args.parentId : undefined,
        limit: typeof args.limit === 'number' ? args.limit : undefined,
        actor: auth,
      }),
  },
  {
    name: 'get_thread',
    description: 'Read one discussion thread.',
    resource: 'chats',
    field: 'read',
    inputSchema: { type: 'object', properties: { id: stringProp('Thread id') }, required: ['id'] },
    run: (auth, args) => apiGetThread(auth.userId, String(args.id), auth),
  },
  {
    name: 'list_thread_messages',
    description: 'List the messages in a discussion thread.',
    resource: 'chats',
    field: 'read',
    inputSchema: {
      type: 'object',
      properties: {
        threadId: stringProp('Thread id'),
        limit: numberProp('Maximum messages to return'),
      },
      required: ['threadId'],
    },
    run: (auth, args) =>
      apiListThreadMessages(
        auth.userId,
        String(args.threadId),
        typeof args.limit === 'number' ? args.limit : undefined,
      ),
  },
  {
    name: 'send_thread_message',
    description: 'Post a message into a discussion thread.',
    resource: 'chats',
    field: 'write',
    inputSchema: {
      type: 'object',
      properties: {
        threadId: stringProp('Thread id'),
        content: stringProp('Message text'),
      },
      required: ['threadId', 'content'],
    },
    run: (auth, args) =>
      apiSendThreadMessage(auth.userId, String(args.threadId), { content: args.content }, auth),
  },
  {
    name: 'create_thread_message',
    description: 'Post a message into a discussion thread (alias of send_thread_message).',
    resource: 'chats',
    field: 'write',
    inputSchema: {
      type: 'object',
      properties: {
        threadId: stringProp('Thread id'),
        content: stringProp('Message text'),
      },
      required: ['threadId', 'content'],
    },
    run: (auth, args) =>
      apiSendThreadMessage(auth.userId, String(args.threadId), { content: args.content }, auth),
  },
  {
    name: 'ensure_thread',
    description:
      'Find or create the discussion thread for an object. parentKind is one of note, goal, workspace, event, form, call, dm, agent, object, user.',
    resource: 'chats',
    field: 'write',
    inputSchema: {
      type: 'object',
      properties: {
        parentKind: stringProp('Parent object kind'),
        parentId: stringProp('Parent object id'),
        channel: stringProp('Optional channel slug (default general)'),
        title: stringProp('Optional thread title'),
      },
      required: ['parentKind', 'parentId'],
    },
    run: (auth, args) =>
      apiEnsureThread(
        auth.userId,
        {
          parentKind: args.parentKind,
          parentId: args.parentId,
          channel: args.channel,
          title: args.title,
        },
        auth,
      ),
  },
  {
    name: 'get_token_info',
    description: 'Show which access token is calling and which scopes it carries.',
    resource: 'profile',
    field: 'read',
    inputSchema: { type: 'object', properties: {} },
    run: async (auth) => {
      const token = await getOwnedToken(auth.userId, auth.tokenId)
      return {
        tokenId: auth.tokenId,
        scopes: auth.scopes,
        name: token?.name ?? null,
        prefix: token?.prefix ?? null,
        status: token?.status ?? null,
        expiresAt: token?.expiresAt ?? null,
        lastUsedAt: token?.lastUsedAt ?? null,
      }
    },
  },
  {
    name: 'get_token_enclave',
    description: 'Fetch the sealed zero-exposure agent-key envelope for the calling agent key (agent keys only; never returns plaintext).',
    resource: 'profile',
    field: 'read',
    inputSchema: { type: 'object', properties: {} },
    run: (auth) => {
      if (auth.category !== 'agent_enclave_token' || auth.tokenId.startsWith('oauth:')) {
        throw new Error('This tool requires an agent key')
      }
      return getEnclaveEnvelopeForPat(auth.userId, auth.tokenId)
    },
  },
  {
    name: 'revoke_current_token',
    description: 'Revoke the access token used for this request.',
    resource: 'profile',
    field: 'write',
    inputSchema: { type: 'object', properties: {} },
    run: (auth) => revokeTokenForUser(auth.userId, auth.tokenId),
  },
  {
    name: 'submit_feedback',
    description: 'Send a bug report or product feedback to the Kylrix team.',
    resource: 'profile',
    field: 'read',
    inputSchema: {
      type: 'object',
      properties: {
        details: stringProp('What happened, in your own words'),
        title: stringProp('Short summary'),
        category: stringProp('bug, idea, or other'),
      },
      required: ['details'],
    },
    run: (auth, args) => apiSubmitFeedback(args, auth.userId, 'mcp'),
  },
  {
    name: 'search',
    description: 'Search ideas, goals, events, and the agent directory by text.',
    resource: 'objects',
    field: 'read',
    inputSchema: {
      type: 'object',
      properties: { q: stringProp('Search query') },
      required: ['q'],
    },
    run: (auth, args) => apiSearch(auth.userId, String(args.q ?? ''), auth),
  },
  {
    name: 'list_articles',
    description: 'List published or authored articles from the feed, optionally filtered by author handle.',
    resource: 'feed',
    field: 'read',
    inputSchema: {
      type: 'object',
      properties: {
        limit: numberProp('Maximum articles to return'),
        authorHandle: stringProp('Filter by author handle'),
        author: stringProp('Alias for authorHandle'),
      },
    },
    run: (auth, args) =>
      apiListFeed({
        limit: typeof args.limit === 'number' ? args.limit : undefined,
        category: 'article',
        authorHandle:
          typeof args.authorHandle === 'string'
            ? args.authorHandle
            : typeof args.author === 'string'
              ? args.author
              : null,
        viewerId: auth.userId,
      }),
  },
  {
    name: 'get_article',
    description: 'Read one article you own, including its chapters.',
    resource: 'feed',
    field: 'read',
    inputSchema: { type: 'object', properties: { id: stringProp('Article idea id') }, required: ['id'] },
    run: (auth, args) => apiGetArticle(auth.userId, String(args.id), auth),
  },
  {
    name: 'update_article',
    description: 'Update an article you own (title, content, tags, sharing, publication). Publication is only changed when isPublished is passed explicitly.',
    resource: 'feed',
    field: 'write',
    inputSchema: {
      type: 'object',
      properties: {
        id: stringProp('Article idea id'),
        title: stringProp('New title'),
        content: stringProp('New markdown body (alias: body)'),
        body: stringProp('Alias for content'),
        summary: stringProp('New summary'),
        tags: { type: 'array', items: { type: 'string' } },
        isPublic: { type: 'boolean', description: 'Share publicly/with guests (paired with isGuest)' },
        isGuest: { type: 'boolean', description: 'Alias for isPublic' },
        isArticle: { type: 'boolean', description: 'Article flag (defaults true)' },
        isPublished: { type: 'boolean', description: 'Explicit feed publication toggle' },
        workspaceId: stringProp('Optional workspace'),
      },
      required: ['id'],
    },
    run: (auth, args) => apiUpdateArticle(auth.userId, String(args.id), args, auth),
  },
  {
    name: 'delete_article',
    description: 'Move an article you own to the trash and remove its published feed mirror.',
    resource: 'feed',
    field: 'write',
    inputSchema: { type: 'object', properties: { id: stringProp('Article idea id') }, required: ['id'] },
    run: (auth, args) => apiDeleteArticle(auth.userId, String(args.id), auth),
  },
  {
    name: 'get_public_article',
    description: 'Read a publicly shared article by id, including its chapters, without requiring ownership.',
    resource: 'feed',
    field: 'read',
    inputSchema: { type: 'object', properties: { id: stringProp('Public article id') }, required: ['id'] },
    run: async (_auth, args) => {
      const article = await readPublicArticle(String(args.id))
      if (!article) throw new Error('Article not found')
      return article
    },
  },
  {
    name: 'get_public_idea',
    description: 'Read a publicly shared or published idea by id without requiring ownership.',
    resource: 'notes',
    field: 'read',
    inputSchema: { type: 'object', properties: { id: stringProp('Public idea id') }, required: ['id'] },
    run: async (_auth, args) => {
      const idea = await readPublicIdea(String(args.id))
      if (!idea) throw new Error('Idea not found')
      return idea
    },
  },
  {
    name: 'update_my_profile',
    description: 'Update your account profile details: displayName, bio, website, or banner style.',
    resource: 'profile',
    field: 'write',
    inputSchema: {
      type: 'object',
      properties: {
        displayName: stringProp('Display name'),
        bio: stringProp('Short bio'),
        website: stringProp('Website URL'),
        banner: { description: 'Banner style object or null to clear' },
      },
    },
    run: async (auth, args) => {
      const patch: {
        displayName?: string
        bio?: string
        website?: string
        banner?: Parameters<typeof updateProfileForUser>[1]['banner']
      } = {}
      if (typeof args.displayName === 'string') patch.displayName = args.displayName
      if (typeof args.bio === 'string') patch.bio = args.bio
      if (typeof args.website === 'string') patch.website = args.website
      if ('banner' in args) {
        patch.banner = (args.banner === null ? null : args.banner) as typeof patch.banner
      }
      await updateProfileForUser(auth.userId, patch)
      const details = await getMyProfileDetailsForUser(auth.userId)
      return { ...(details ?? {}), profile: await apiProfile(auth.userId, auth) }
    },
  },
  {
    name: 'get_preferences',
    description: 'Read synced user preferences (theme, layout, editor and notification settings).',
    resource: 'profile',
    field: 'read',
    inputSchema: { type: 'object', properties: {} },
    run: (auth) => getPreferencesForUser(auth.userId),
  },
  {
    name: 'update_preferences',
    description: 'Patch synced user preferences. Provided fields merge into the existing preferences.',
    resource: 'profile',
    field: 'write',
    inputSchema: {
      type: 'object',
      properties: {
        preferences: { type: 'object', description: 'Preference patch object' },
      },
    },
    run: (auth, args) => updatePreferencesForUser(auth.userId, args.preferences ?? args),
  },
  {
    name: 'list_notifications',
    description: 'List recent account notifications with the unread count.',
    resource: 'profile',
    field: 'read',
    inputSchema: { type: 'object', properties: {} },
    run: async (auth) => {
      assertActorWorkspaceUnrestricted(
        auth,
        'This OAuth client is limited to selected workspaces and cannot list account-wide notifications',
      )
      const [notifications, unreadCount] = await Promise.all([
        listNotificationsForUser(auth.userId),
        countUnreadNotificationsForUser(auth.userId),
      ])
      return { notifications, unreadCount }
    },
  },
  {
    name: 'count_unread_notifications',
    description: 'Return the current unread notification count.',
    resource: 'profile',
    field: 'read',
    inputSchema: { type: 'object', properties: {} },
    run: async (auth) => {
      assertActorWorkspaceUnrestricted(
        auth,
        'This OAuth client is limited to selected workspaces and cannot read account-wide notifications',
      )
      return { unreadCount: await countUnreadNotificationsForUser(auth.userId) }
    },
  },
  {
    name: 'mark_notification_read',
    description: 'Mark one notification as read.',
    resource: 'profile',
    field: 'write',
    inputSchema: { type: 'object', properties: { id: stringProp('Notification id') }, required: ['id'] },
    run: (auth, args) => {
      assertActorWorkspaceUnrestricted(
        auth,
        'This OAuth client is limited to selected workspaces and cannot update account-wide notifications',
      )
      return markNotificationReadForUser(auth.userId, String(args.id))
    },
  },
  {
    name: 'mark_all_notifications_read',
    description: 'Mark all notifications for this account as read.',
    resource: 'profile',
    field: 'write',
    inputSchema: { type: 'object', properties: {} },
    run: (auth) => {
      assertActorWorkspaceUnrestricted(
        auth,
        'This OAuth client is limited to selected workspaces and cannot update account-wide notifications',
      )
      return markAllNotificationsReadForUser(auth.userId)
    },
  },
  {
    name: 'list_identities',
    description: 'List connected sign-in identities for this account.',
    resource: 'profile',
    field: 'read',
    inputSchema: { type: 'object', properties: {} },
    run: (auth) => apiListIdentities(auth.userId),
  },
  {
    name: 'list_comments',
    description: 'List comments on an idea/note or an object (goal, event, form, flow, agent_session, vault item, or auth code). Requires the matching read scope for the target type.',
    resource: 'notes',
    field: 'read',
    scopeForArgs: commentScopeForArgs,
    inputSchema: {
      type: 'object',
      properties: {
        targetType: stringProp('note/idea, goal, event, form, flow, agent_session, vault, or totp'),
        targetId: stringProp('Target object id'),
        id: stringProp('Alias for targetId'),
        resourceType: stringProp('Alias for targetType'),
        resourceId: stringProp('Alias for targetId'),
      },
      required: ['targetId'],
    },
    run: async (auth, args) => {
      assertCommentScope(auth, args, 'read')
      const targetId = String(args.targetId ?? args.resourceId ?? args.id ?? '').trim()
      if (!targetId) throw new Error('targetId required')
      const target = commentResourceScope(args.targetType ?? args.resourceType)
      await assertActorResourceAccess(auth, target.objectType, targetId, 'read')
      return target.isNote
        ? listNoteCommentsForUser(auth.userId, targetId)
        : listObjectCommentsForUser(auth.userId, target.objectType, targetId)
    },
  },
  {
    name: 'add_comment',
    description: 'Add a comment to an idea/note or an object (goal, event, form, flow, agent_session, vault item, or auth code). Requires the matching write scope for the target type.',
    resource: 'notes',
    field: 'write',
    scopeForArgs: commentScopeForArgs,
    inputSchema: {
      type: 'object',
      properties: {
        targetType: stringProp('note/idea, goal, event, form, flow, agent_session, vault, or totp'),
        targetId: stringProp('Target object id'),
        id: stringProp('Alias for targetId'),
        resourceType: stringProp('Alias for targetType'),
        resourceId: stringProp('Alias for targetId'),
        content: stringProp('Comment text'),
      },
      required: ['targetId', 'content'],
    },
    run: async (auth, args) => {
      assertCommentScope(auth, args, 'write')
      const targetId = String(args.targetId ?? args.resourceId ?? args.id ?? '').trim()
      const content = String(args.content ?? '')
      if (!targetId) throw new Error('targetId required')
      const target = commentResourceScope(args.targetType ?? args.resourceType)
      await assertActorResourceAccess(auth, target.objectType, targetId, 'write')
      const profile = await apiProfile(auth.userId, auth)
      const actor = { id: auth.userId, name: profile.name || 'Someone' }
      return target.isNote
        ? addNoteCommentForUser(actor, targetId, content)
        : addObjectCommentForUser(actor, target.objectType, targetId, content)
    },
  },
  {
    name: 'list_objects',
    description: 'List workspace object joins visible to the caller, optionally filtered to one workspace.',
    resource: 'objects',
    field: 'read',
    inputSchema: {
      type: 'object',
      properties: {
        workspaceId: stringProp('Optional workspace id filter'),
        limit: numberProp('Maximum rows (capped at 200)'),
      },
    },
    run: (auth, args) =>
      apiListObjects(
        auth.userId,
        {
          workspaceId: typeof args.workspaceId === 'string' ? args.workspaceId : null,
          limit: typeof args.limit === 'number' ? args.limit : undefined,
        },
        auth,
      ),
  },
  {
    name: 'move_object',
    description: 'Move an object between workspaces (or to personal when targetWorkspaceId is null). Encrypted vault/authenticator rows require their encrypted vault/totp payloads.',
    resource: 'objects',
    field: 'write',
    inputSchema: {
      type: 'object',
      properties: {
        kind: stringProp('Object kind (idea, goal, event, form, flow, agent_session, vault, totp, ...)'),
        entityKind: stringProp('Alias for kind'),
        id: stringProp('Object id'),
        entityId: stringProp('Alias for id'),
        targetWorkspaceId: stringProp('Destination workspace id, or null for personal'),
        sourceWorkspaceId: stringProp('Optional source workspace id'),
        vault: { type: 'object', description: 'Encrypted vault payload when moving a credential' },
        totp: { type: 'object', description: 'Encrypted TOTP payload when moving an authenticator' },
      },
    },
    run: (auth, args) => {
      const kind = String(args.kind ?? args.entityKind ?? '').trim()
      const id = String(args.id ?? args.entityId ?? '').trim()
      if (!kind || !id) throw new Error('kind and id are required')
      return moveObjectForUser(auth.userId, {
        kind,
        id,
        targetWorkspaceId:
          args.targetWorkspaceId === undefined || args.targetWorkspaceId === null
            ? null
            : String(args.targetWorkspaceId),
        sourceWorkspaceId:
          args.sourceWorkspaceId === undefined || args.sourceWorkspaceId === null
            ? undefined
            : String(args.sourceWorkspaceId),
        vault: args.vault as Parameters<typeof moveObjectForUser>[1]['vault'],
        totp: args.totp as Parameters<typeof moveObjectForUser>[1]['totp'],
      }, auth)
    },
  },
  {
    name: 'attach_workspace_object',
    description: 'Attach an existing object to a workspace (requires workspaces:write and objects:write).',
    resource: 'workspaces',
    field: 'write',
    scopeAny: ['workspaces:write'],
    inputSchema: {
      type: 'object',
      properties: {
        workspaceId: stringProp('Workspace id'),
        entityKind: stringProp('Object kind'),
        entityId: stringProp('Object id'),
      },
      required: ['workspaceId', 'entityKind', 'entityId'],
    },
    run: (auth, args) => {
      if (!scopeOk(auth.scopes, 'objects', 'write')) {
        throw new Error('This token lacks the objects:write permission')
      }
      return apiAttachWorkspaceObject(auth.userId, String(args.workspaceId), args, auth)
    },
  },
  {
    name: 'get_public_goal',
    description: 'Read a publicly shared goal by id.',
    resource: 'goals',
    field: 'read',
    inputSchema: { type: 'object', properties: { id: stringProp('Public goal id') }, required: ['id'] },
    run: async (_auth, args) => {
      const goal = await getPublicGoalById(String(args.id))
      if (!goal) throw new Error('Goal not found')
      return goal
    },
  },
  {
    name: 'get_public_event',
    description: 'Read a publicly shared event by id.',
    resource: 'events',
    field: 'read',
    inputSchema: { type: 'object', properties: { id: stringProp('Public event id') }, required: ['id'] },
    run: async (_auth, args) => {
      const event = await getPublicEventById(String(args.id))
      if (!event) throw new Error('Event not found')
      return event
    },
  },
  {
    name: 'get_public_flow',
    description: 'Read a publicly shared flow by id.',
    resource: 'flows',
    field: 'read',
    inputSchema: { type: 'object', properties: { id: stringProp('Public flow id') }, required: ['id'] },
    run: async (_auth, args) => {
      const flow = await getPublicFlowById(String(args.id))
      if (!flow) throw new Error('Flow not found')
      return flow
    },
  },
  {
    name: 'get_public_form',
    description: 'Read an open/public form by id, including fields and poll state.',
    resource: 'forms',
    field: 'read',
    inputSchema: { type: 'object', properties: { id: stringProp('Public form id') }, required: ['id'] },
    run: async (_auth, args) => {
      const form = await getPublicFormForId(String(args.id))
      if (!form) throw new Error('Form not found')
      return form
    },
  },
  {
    name: 'get_form_submission',
    description: 'Read the caller’s latest submission for a public form.',
    resource: 'forms',
    field: 'read',
    inputSchema: {
      type: 'object',
      properties: {
        formId: stringProp('Form id'),
        visitorId: stringProp('Optional visitor id cookie/token'),
      },
      required: ['formId'],
    },
    run: async (auth, args, ctx) => {
      const submission = await getPublicFormSubmissionForUser({
        formId: String(args.formId),
        visitorId: typeof args.visitorId === 'string' ? args.visitorId : undefined,
        userId: auth.userId,
        headers: ctx?.request.headers ?? new Headers(),
      })
      if (!submission) throw new Error('Submission not found')
      return submission
    },
  },
  {
    name: 'submit_form_response',
    description: 'Submit answers to an open/public form on behalf of the signed-in account.',
    resource: 'forms',
    field: 'write',
    inputSchema: {
      type: 'object',
      properties: {
        formId: stringProp('Form id'),
        answers: { type: 'object', description: 'Map of field id/key to answer value' },
        visitorId: stringProp('Optional visitor id'),
        responseId: stringProp('Optional existing response id when editing allowed'),
      },
      required: ['formId'],
    },
    run: async (auth, args, ctx) => {
      try {
        return await submitFormResponseForUser({
          formId: String(args.formId),
          answers:
            args.answers && typeof args.answers === 'object'
              ? (args.answers as Record<string, string>)
              : {},
          visitorId: typeof args.visitorId === 'string' ? args.visitorId : undefined,
          responseId: typeof args.responseId === 'string' ? args.responseId : undefined,
          userId: auth.userId,
          headers: ctx?.request.headers ?? new Headers(),
        })
      } catch (error) {
        throw new Error(error instanceof Error ? error.message : 'Could not submit form')
      }
    },
  },
  {
    name: 'publish_flow',
    description: 'Explicitly publish or unpublish a flow to/from the feed.',
    resource: 'flows',
    field: 'write',
    inputSchema: {
      type: 'object',
      properties: {
        id: stringProp('Flow id'),
        published: { type: 'boolean', description: 'True to publish (default), false to unpublish' },
      },
      required: ['id'],
    },
    run: (auth, args) => apiPublishFlow(auth.userId, String(args.id), args, auth),
  },
  {
    name: 'share_flow',
    description: 'Toggle public/guest sharing for a flow (sharing flags stay paired; this is not feed publication).',
    resource: 'flows',
    field: 'write',
    inputSchema: {
      type: 'object',
      properties: {
        id: stringProp('Flow id'),
        isPublic: { type: 'boolean', description: 'Share publicly/with guests (paired with isGuest)' },
        isGuest: { type: 'boolean', description: 'Alias for isPublic' },
        expectedUpdatedAt: stringProp('Optimistic concurrency timestamp'),
      },
      required: ['id'],
    },
    run: async (auth, args) => {
      await assertActorResourceAccess(auth, 'flow', String(args.id), 'write')
      const isPublic =
        args.isPublic !== undefined ? Boolean(args.isPublic) : Boolean(args.isGuest)
      return setFlowPublicForUser(auth.userId, {
        id: String(args.id),
        isPublic,
        expectedUpdatedAt: typeof args.expectedUpdatedAt === 'string' ? args.expectedUpdatedAt : null,
      })
    },
  },
  {
    name: 'list_shared_flows',
    description: 'List public flows shared by other people that can be installed.',
    resource: 'flows',
    field: 'read',
    inputSchema: { type: 'object', properties: {} },
    run: (auth) => listSharedFlowsForUser(auth.userId),
  },
  {
    name: 'install_shared_flow',
    description: 'Install a shared/public flow for the current user.',
    resource: 'flows',
    field: 'write',
    scopeAny: ['flows:install', 'flows:write'],
    inputSchema: {
      type: 'object',
      properties: { id: stringProp('Shared flow id') },
      required: ['id'],
    },
    run: (auth, args) => {
      if (!auth.scopes.includes('flows:install') && !scopeOk(auth.scopes, 'flows', 'write')) {
        throw new Error('This token lacks the flows:install permission')
      }
      return installSharedFlowForUser(auth.userId, String(args.id))
    },
  },
  {
    name: 'uninstall_shared_flow',
    description: 'Uninstall a previously installed shared flow.',
    resource: 'flows',
    field: 'write',
    inputSchema: {
      type: 'object',
      properties: { id: stringProp('Shared flow id') },
      required: ['id'],
    },
    run: (auth, args) => uninstallSharedFlowForUser(auth.userId, String(args.id)),
  },
  {
    name: 'get_flow_activation',
    description: 'Read a flow’s install, enabled, and surface activation state for the current user.',
    resource: 'flows',
    field: 'read',
    inputSchema: {
      type: 'object',
      properties: { id: stringProp('Flow id') },
      required: ['id'],
    },
    run: async (auth, args) => {
      await assertActorResourceAccess(auth, 'flow', String(args.id), 'read')
      const activation = await getFlowActivationForUser(auth.userId, String(args.id))
      if (!activation) throw new Error('Flow not found')
      return activation
    },
  },
  {
    name: 'update_flow_activation',
    description: 'Enable/disable an installed flow and restrict its allowed surfaces (web, mcp, api).',
    resource: 'flows',
    field: 'write',
    inputSchema: {
      type: 'object',
      properties: {
        id: stringProp('Flow id'),
        enabled: { type: 'boolean', description: 'Enable or disable the flow' },
        surfaces: { type: 'array', items: { type: 'string' }, description: 'Allowed surfaces' },
      },
      required: ['id'],
    },
    run: async (auth, args) => {
      await assertActorResourceAccess(auth, 'flow', String(args.id), 'write')
      try {
        const surfaces = Array.isArray(args.surfaces)
          ? args.surfaces.filter(
              (value): value is FlowSurface => value === 'web' || value === 'mcp' || value === 'api',
            )
          : undefined
        const activation = await updateFlowActivationForUser(auth.userId, {
          id: String(args.id),
          enabled: typeof args.enabled === 'boolean' ? args.enabled : undefined,
          surfaces,
        })
        if (!activation) throw new Error('Flow not found')
        return activation
      } catch (error) {
        throw new Error(error instanceof Error ? error.message : 'Could not update flow activation')
      }
    },
  },
  {
    name: 'list_object_flows',
    description: 'List installed flows with their effective enabled state for one object.',
    resource: 'flows',
    field: 'read',
    inputSchema: {
      type: 'object',
      properties: {
        kind: stringProp('Object kind'),
        entityKind: stringProp('Alias for kind'),
        id: stringProp('Object id'),
        entityId: stringProp('Alias for id'),
        workspaceId: stringProp('Optional workspace id'),
      },
    },
    run: async (auth, args) => {
      const kind = String(args.kind ?? args.entityKind ?? '').trim()
      const id = String(args.id ?? args.entityId ?? '').trim()
      if (!kind || !id) throw new Error('kind and id are required')
      if (typeof args.workspaceId === 'string' && args.workspaceId) {
        assertActorWorkspaceGrant(auth, args.workspaceId)
      }
      await assertActorObjectAccess(auth, kind, id, 'read')
      return getObjectFlowsForUser(auth.userId, {
        kind,
        id,
        workspaceId: typeof args.workspaceId === 'string' ? args.workspaceId : null,
      })
    },
  },
  {
    name: 'set_object_flow_enabled',
    description: 'Turn an installed flow on or off for one object without changing global flow settings.',
    resource: 'flows',
    field: 'write',
    inputSchema: {
      type: 'object',
      properties: {
        kind: stringProp('Object kind'),
        entityKind: stringProp('Alias for kind'),
        id: stringProp('Object id'),
        entityId: stringProp('Alias for id'),
        flowId: stringProp('Installed flow id'),
        enabled: { type: 'boolean', description: 'Enable or disable for this object' },
        workspaceId: stringProp('Optional workspace id'),
      },
      required: ['flowId'],
    },
    run: async (auth, args) => {
      const kind = String(args.kind ?? args.entityKind ?? '').trim()
      const id = String(args.id ?? args.entityId ?? '').trim()
      if (typeof args.workspaceId === 'string' && args.workspaceId) {
        assertActorWorkspaceGrant(auth, args.workspaceId)
      }
      await assertActorResourceAccess(auth, 'flow', String(args.flowId), 'write')
      await assertActorObjectAccess(auth, kind, id, 'write')
      try {
        return await setObjectFlowEnabledForUser(auth.userId, {
          kind,
          id,
          flowId: String(args.flowId),
          enabled: args.enabled === true,
          workspaceId: typeof args.workspaceId === 'string' ? args.workspaceId : null,
        })
      } catch (error) {
        throw new Error(error instanceof Error ? error.message : 'Could not update flow')
      }
    },
  },
  {
    name: 'list_billing_coins',
    description: 'List supported crypto billing coins for checkout.',
    resource: 'billing',
    field: 'read',
    inputSchema: { type: 'object', properties: {} },
    run: () => apiListBillingCoins(),
  },
  {
    name: 'sync_handshake',
    description: 'Authenticate and inspect account sync capabilities and keychain status.',
    resource: 'profile',
    field: 'read',
    inputSchema: { type: 'object', properties: {} },
    run: (auth) => apiSyncHandshake(auth.userId, auth.tokenId),
  },
  {
    name: 'sync_account',
    description: 'Replicate the account keychain envelope to the server sync store.',
    resource: 'profile',
    field: 'write',
    inputSchema: {
      type: 'object',
      properties: {
        account: { type: 'object', description: 'Optional account wrapper containing keychain entries' },
        keychain: { type: 'array', items: { type: 'object' }, description: 'Keychain envelope entries' },
      },
    },
    run: (auth, args) => apiSyncAccount(auth.userId, args),
  },
  {
    name: 'create_harness_session',
    description: 'Create a read-only harness mirror session (e.g. claude-code, codex) with optional prompt and workspace.',
    resource: 'agents',
    field: 'write',
    inputSchema: {
      type: 'object',
      properties: {
        id: stringProp('Optional explicit session id'),
        harness: stringProp('Harness name (e.g. claude-code, codex)'),
        name: stringProp('Alias for harness'),
        title: stringProp('Session title'),
        prompt: stringProp('Initial user prompt'),
        workspaceId: stringProp('Optional workspace id'),
      },
    },
    run: (auth, args) => {
      const input: Record<string, unknown> = { ...args }
      if (!input.harness && !input.name && auth.harness?.name) input.harness = auth.harness.name
      return apiCreateHarnessSession(auth.userId, input, auth)
    },
  },
  {
    name: 'append_agent_session_mirror',
    description: 'Append transcript/prompt/response/tool-call entries to a harness mirror session.',
    resource: 'agents',
    field: 'write',
    inputSchema: {
      type: 'object',
      properties: {
        id: stringProp('Session id'),
        sessionId: stringProp('Alias for id'),
        content: stringProp('Text content to append'),
        prompt: stringProp('Prompt text'),
        response: stringProp('Response text'),
        transcript: { description: 'Transcript string or array of entries' },
        toolCalls: { description: 'Optional tool call records' },
      },
    },
    run: (auth, args) => {
      const sessionId = String(args.id ?? args.sessionId ?? '').trim()
      if (!sessionId) throw new Error('id required')
      return apiAppendHarnessMirror(auth.userId, sessionId, args, auth)
    },
  },
  {
    name: 'register_harness',
    description:
      'Register or refresh this harness and machine identity. Call at session start with name/version plus stable machineId/instanceId (or set X-Kylrix-Harness / X-Kylrix-Harness-* / X-Kylrix-Machine-* headers) so multiple harnesses and machines are differentiated deterministically with minimal database overhead.',
    resource: 'agents',
    field: 'write',
    inputSchema: {
      type: 'object',
      properties: {
        name: stringProp('Harness name, e.g. qoder, claude-code, cursor'),
        version: stringProp('Harness version'),
        instanceId: stringProp('Stable process/instance id on this machine'),
        machineId: stringProp('Stable machine id (hostname or hardware id)'),
        machineLabel: stringProp('Human-readable machine label'),
        platform: stringProp('Operating system or platform'),
        metadata: { type: 'object', description: 'Optional metadata merged into the harness record' },
      },
    },
    run: (auth, args) => {
      const input: Record<string, unknown> = { ...args }
      if (!input.name && !input.harness && !input.harnessName && auth.harness) {
        input.name = auth.harness.name
        if (!input.version) input.version = auth.harness.version
        if (!input.instanceId) input.instanceId = auth.harness.instanceId
        if (!input.machineId) input.machineId = auth.harness.machineId
        if (!input.machineLabel) input.machineLabel = auth.harness.machineLabel
        if (!input.platform) input.platform = auth.harness.platform
      }
      return registerHarness(auth.userId, input)
    },
  },
  {
    name: 'list_harnesses',
    description:
      'List harnesses and machines registered for this account. Use overview=true for harnesses plus active driver claims and instructor grants.',
    resource: 'agents',
    field: 'read',
    inputSchema: {
      type: 'object',
      properties: {
        overview: booleanProp('Include active driver claims and instructor grants'),
        limit: numberProp('Maximum harnesses to return'),
      },
    },
    run: async (auth, args) => {
      if (args.overview === true) return listHarnessOverview(auth.userId)
      return {
        harnesses: await listHarnesses(auth.userId, {
          limit: typeof args.limit === 'number' ? args.limit : undefined,
        }),
      }
    },
  },
  {
    name: 'get_harness',
    description: 'Read one harness/machine record by its stable harnessId.',
    resource: 'agents',
    field: 'read',
    inputSchema: {
      type: 'object',
      properties: { harnessId: stringProp('Stable harness id (hrn_...)') },
      required: ['harnessId'],
    },
    run: async (auth, args) => {
      const harness = await getHarness(auth.userId, String(args.harnessId))
      if (!harness) throw new Error('Harness not found')
      return harness
    },
  },
  {
    name: 'list_agent_drivers',
    description:
      'List harnesses currently driving your agents or sessions (advisory lease claims). Check this before driving an agent; by default leave agents driven exclusively by another harness alone.',
    resource: 'agents',
    field: 'read',
    inputSchema: {
      type: 'object',
      properties: {
        targetType: { type: 'string', enum: ['agent', 'session'] },
        targetId: stringProp('Agent or session id'),
        agentId: stringProp('Filter to claims on this agent'),
        sessionId: stringProp('Filter to claims on this session'),
        harnessId: stringProp('Filter to one harness'),
        includeInactive: booleanProp('Include released and expired claims'),
      },
    },
    run: async (auth, args) => ({
      claims: await listDriverClaims(auth.userId, {
        targetType:
          args.targetType === 'agent' || args.targetType === 'session'
            ? args.targetType
            : null,
        targetId: typeof args.targetId === 'string' ? args.targetId : null,
        agentId: typeof args.agentId === 'string' ? args.agentId : null,
        sessionId: typeof args.sessionId === 'string' ? args.sessionId : null,
        harnessId: typeof args.harnessId === 'string' ? args.harnessId : null,
        includeInactive: args.includeInactive === true,
      }),
    }),
  },
  {
    name: 'claim_agent_driver',
    description:
      'Claim that this harness is driving an agent or session with an advisory lease. Default mode=exclusive returns conflicts without stealing another harness claim; use mode=shared only after coordinating via harness inboxes, or force=true to reclaim.',
    resource: 'agents',
    field: 'write',
    inputSchema: {
      type: 'object',
      properties: {
        targetType: { type: 'string', enum: ['agent', 'session'] },
        targetId: stringProp('Agent or session id'),
        agentId: stringProp('Agent id alias for targetId with targetType=agent'),
        sessionId: stringProp('Session id alias for targetId with targetType=session'),
        harnessId: stringProp('Harness id (defaults to the authenticated harness identity)'),
        mode: { type: 'string', enum: ['exclusive', 'shared'] },
        leaseSeconds: numberProp('Lease duration in seconds (30-3600, default 300)'),
        force: booleanProp('Release other active claims and take over'),
        metadata: { type: 'object', description: 'Optional claim metadata' },
      },
    },
    run: (auth, args) =>
      claimDriver(auth.userId, args, {
        userId: auth.userId,
        agentId: auth.agentId ?? null,
        harnessId: auth.harness?.id ?? null,
      }),
  },
  {
    name: 'heartbeat_agent_driver_claim',
    description: 'Renew an active driver claim lease so other harnesses leave the agent alone.',
    resource: 'agents',
    field: 'write',
    inputSchema: {
      type: 'object',
      properties: {
        claimId: stringProp('Claim id (or id alias)'),
        id: stringProp('Alias for claimId'),
        leaseSeconds: numberProp('Lease duration in seconds (30-3600, default 300)'),
        mode: { type: 'string', enum: ['exclusive', 'shared'] },
        force: booleanProp('Reclaim if the lease expired and conflicts exist'),
      },
    },
    run: (auth, args) =>
      heartbeatDriverClaim(auth.userId, args, {
        userId: auth.userId,
        agentId: auth.agentId ?? null,
        harnessId: auth.harness?.id ?? null,
      }),
  },
  {
    name: 'release_agent_driver_claim',
    description: 'Release a driver claim when finished so another harness can take over.',
    resource: 'agents',
    field: 'write',
    inputSchema: {
      type: 'object',
      properties: {
        claimId: stringProp('Claim id (or id alias)'),
        id: stringProp('Alias for claimId'),
        targetType: { type: 'string', enum: ['agent', 'session'] },
        targetId: stringProp('Agent or session id when releasing by target'),
        agentId: stringProp('Agent id alias'),
        sessionId: stringProp('Session id alias'),
        harnessId: stringProp('Harness id (defaults to the authenticated harness identity)'),
      },
    },
    run: (auth, args) =>
      releaseDriverClaim(auth.userId, args, {
        userId: auth.userId,
        agentId: auth.agentId ?? null,
        harnessId: auth.harness?.id ?? null,
      }),
  },
  {
    name: 'list_agent_instructors',
    description:
      'List manually registered driving instructors for your account, agent, or session. By default only the owner account may instruct agents; external users, agents, or harnesses need an explicit grant.',
    resource: 'agents',
    field: 'read',
    inputSchema: {
      type: 'object',
      properties: {
        targetType: { type: 'string', enum: ['agent', 'session', 'account'] },
        targetId: stringProp('Target id (omit for account)'),
        includeRevoked: booleanProp('Include revoked grants'),
      },
    },
    run: async (auth, args) => ({
      instructors: await listInstructors(auth.userId, {
        targetType:
          args.targetType === 'agent' ||
          args.targetType === 'session' ||
          args.targetType === 'account'
            ? args.targetType
            : null,
        targetId: typeof args.targetId === 'string' ? args.targetId : null,
        includeRevoked: args.includeRevoked === true,
      }),
    }),
  },
  {
    name: 'grant_agent_instructor',
    description:
      'Owner-only: explicitly register a user, agent, or harness as a driving instructor for your account, agent, or session. Required before another principal can instruct/read/write it. Agent tokens cannot call this.',
    resource: 'agents',
    field: 'write',
    inputSchema: {
      type: 'object',
      properties: {
        targetType: { type: 'string', enum: ['account', 'agent', 'session'] },
        targetId: stringProp('Agent or session id (omit for account)'),
        agentId: stringProp('Agent id alias'),
        sessionId: stringProp('Session id alias'),
        principalKind: { type: 'string', enum: ['user', 'agent', 'harness'] },
        principalId: stringProp('User id, agent id, or harness id to authorize'),
        label: stringProp('Optional label'),
        permission: { type: 'string', enum: ['read', 'write'] },
        expiresAt: stringProp('Optional ISO expiry timestamp'),
      },
      required: ['principalId'],
    },
    run: (auth, args) => {
      if (auth.agentId || auth.category === 'agent_enclave_token') {
        throw new Error('Agent tokens cannot grant instructor access')
      }
      return grantInstructor(auth.userId, args)
    },
  },
  {
    name: 'revoke_agent_instructor',
    description:
      'Owner-only: revoke a previously granted driving instructor. Agent tokens cannot call this.',
    resource: 'agents',
    field: 'write',
    inputSchema: {
      type: 'object',
      properties: {
        id: stringProp('Instructor grant id'),
        instructorId: stringProp('Alias for id'),
        targetType: { type: 'string', enum: ['account', 'agent', 'session'] },
        targetId: stringProp('Target id when revoking by target + principal'),
        principalKind: { type: 'string', enum: ['user', 'agent', 'harness'] },
        principalId: stringProp('Principal id when revoking by target + principal'),
      },
    },
    run: (auth, args) => {
      if (auth.agentId || auth.category === 'agent_enclave_token') {
        throw new Error('Agent tokens cannot revoke instructor access')
      }
      return revokeInstructor(auth.userId, args)
    },
  },
  {
    name: 'create_agent_key',
    description: 'Create an agent provisioning key (requires agents:provision).',
    resource: 'agents',
    field: 'write',
    scope: 'agents:provision',
    inputSchema: {
      type: 'object',
      properties: {
        name: stringProp('Key name'),
        expiresAt: stringProp('Optional ISO expiry'),
      },
    },
    run: (auth, args) => {
      assertActorCanMintCredentials(auth)
      if (auth.agentId || auth.category === 'agent_enclave_token') {
        throw new Error('Agent tokens cannot mint provisioning keys')
      }
      if (args.keyCategory === 'agent_enclave_token' || args.aetEnvelope !== undefined) {
        throw new Error('Agent keys are created in Settings, not over this endpoint')
      }
      return apiCreateAgentKey(auth.userId, args)
    },
  },
  {
    name: 'provision_agent',
    description: 'Provision an agent identity with a fresh agent token and managed keys (requires agents:provision).',
    resource: 'agents',
    field: 'write',
    scope: 'agents:provision',
    inputSchema: {
      type: 'object',
      properties: {
        agentId: stringProp('Optional explicit agent id'),
        name: stringProp('Agent display name'),
        agentType: stringProp('Agent type (default autonomous)'),
        role: stringProp('Agent role'),
        goal: stringProp('Agent goal'),
        bio: stringProp('Agent bio'),
        capabilities: { type: 'array', items: { type: 'string' } },
        scopes: { type: 'array', items: { type: 'string' }, description: 'Optional subset of agent-default scopes' },
        workspaceId: stringProp('Optional workspace id'),
        initialWorkspaceTitle: stringProp('Initial workspace title when creating one'),
      },
    },
    run: (auth, args) => {
      assertActorCanMintCredentials(auth)
      if (auth.agentId || auth.category === 'agent_enclave_token') {
        throw new Error('Agent tokens cannot provision agents')
      }
      return apiProvisionAgent(auth.userId, auth.scopes, args)
    },
  },
  {
    name: 'init_agent_identity',
    description: 'Create or re-seal a sovereign cryptographic identity for an agent (requires agents:provision).',
    resource: 'agents',
    field: 'write',
    scope: 'agents:provision',
    inputSchema: {
      type: 'object',
      properties: {
        agentId: stringProp('Target agent id'),
        name: stringProp('Agent display name'),
        agentType: stringProp('Agent type'),
        forceReset: { type: 'boolean', description: 'Regenerate existing sealed identity' },
        workspaceId: stringProp('Optional workspace id'),
        initialWorkspaceTitle: stringProp('Initial workspace title'),
        bio: stringProp('Agent bio'),
        goal: stringProp('Agent goal'),
        role: stringProp('Agent role'),
        capabilities: { type: 'array', items: { type: 'string' } },
      },
      required: ['agentId'],
    },
    run: (auth, args) => {
      assertActorCanMintCredentials(auth)
      if (auth.agentId || auth.category === 'agent_enclave_token') {
        throw new Error('Agent tokens cannot provision agent identities')
      }
      return apiInitAgentIdentity(auth.userId, auth.scopes, String(args.agentId), args)
    },
  },
  {
    name: 'list_pats',
    description: 'List personal access tokens owned by this account (never returns token secrets).',
    resource: 'pats',
    field: 'read',
    inputSchema: { type: 'object', properties: {} },
    run: (auth) => listTokensForUser(auth.userId),
  },
  {
    name: 'create_pat',
    description: 'Create a scoped personal access token. Requested scopes must be a subset of the calling token’s scopes; the secret is returned once.',
    resource: 'pats',
    field: 'write',
    inputSchema: {
      type: 'object',
      properties: {
        name: stringProp('Token name'),
        scopes: { type: 'array', items: { type: 'string' } },
        expiresInDays: numberProp('Optional expiry in days'),
        expiresAt: stringProp('Optional ISO expiry'),
        keyCategory: stringProp('Token category'),
        agentId: stringProp('Optional agent id for agentic tokens'),
        workspaceId: stringProp('Optional workspace id'),
      },
    },
    run: (auth, args) => {
      assertActorCanMintCredentials(auth)
      if (auth.agentId || auth.category === 'agent_enclave_token') {
        throw new Error('Agent tokens cannot create personal access tokens')
      }
      if (args.keyCategory === 'agent_enclave_token' || args.aetEnvelope !== undefined) {
        throw new Error('Agent keys are created in Settings, not over this endpoint')
      }
      const requestedScopes = normalizeScopes(args.scopes)
      const held = new Set<string>(auth.scopes)
      if (requestedScopes.some((scope) => !held.has(scope))) {
        throw new Error('Cannot create a token with permissions you do not hold')
      }
      return createTokenForUser(auth.userId, { ...args, scopes: requestedScopes })
    },
  },
  {
    name: 'revoke_pat',
    description: 'Revoke a personal access token owned by this account.',
    resource: 'pats',
    field: 'write',
    inputSchema: { type: 'object', properties: { id: stringProp('Token id') }, required: ['id'] },
    run: (auth, args) => revokeTokenForUser(auth.userId, String(args.id)),
  },
]

const PUBLIC_TOOLS: PublicToolDef[] = [
  {
    name: 'actor_auth_status',
    description:
      'AUTH DISCOVERY (no credentials required). Reports every available signup and sign-in method for this deployment and, when email is supplied, whether that account exists plus availableSigninMethods/availableSignupMethods, Telegram connection readiness, and a recommended method. Call this first, then choose a method: email OTP signup/signin, Telegram OTP sign-in for an existing account with a verified Telegram chat, optional existing email/password sign-in when enabled, OAuth 2.1 authorization, or owner-approved pairing. No bootstrap, password signup, or Telegram signup exists. No code is ever returned.',
    resource: 'profile',
    field: 'read',
    inputSchema: {
      type: 'object',
      properties: { email: stringProp('Optional email to check for an existing account and its available methods') },
    },
    run: (args, ctx) =>
      apiAuthStatus(
        typeof args.email === 'string' ? args.email : null,
        trustedClientIp(ctx.request),
      ),
  },
  {
    name: 'send_email_otp',
    description:
      'EMAIL OTP SIGNUP / SIGN-IN STEP 1 (no credentials required). Emails a 6-digit one-time code. Never returns the code. If the email has no account, verifying creates a verified account with personal workspace, managed vault, auto-assigned username, and a one-time full-scope bearer token; an existing email signs in and returns a fresh token. Rate limited per IP and email. Use verify_email_otp next.',
    resource: 'profile',
    field: 'read',
    inputSchema: {
      type: 'object',
      properties: { email: stringProp('Email address to sign in or create an account with') },
      required: ['email'],
    },
    run: (args, ctx) =>
      sendActorEmailOtp(args, { clientKey: trustedClientIp(ctx.request) }),
  },
  {
    name: 'verify_email_otp',
    description:
      'EMAIL OTP SIGNUP / SIGN-IN STEP 2 (no credentials required). Verifies the 6-digit code from send_email_otp. Existing accounts sign in; unknown emails create a verified account with personal workspace, managed vault, username, and a one-time full-scope bearer token. Use actor_auth_status first if you need to choose a method.',
    resource: 'profile',
    field: 'read',
    inputSchema: {
      type: 'object',
      properties: {
        email: stringProp('Email address used with send_email_otp'),
        code: stringProp('6-digit verification code from the email'),
        name: stringProp('Optional display name used only when creating a new account'),
      },
      required: ['email', 'code'],
    },
    run: (args, ctx) =>
      verifyActorEmailOtp(args, { clientKey: trustedClientIp(ctx.request), source: 'mcp' }),
  },
  {
    name: 'send_telegram_otp',
    description:
      'TELEGRAM OTP SIGN-IN STEP 1 (no credentials required). Sends a 6-digit one-time code to the verified Telegram chat already linked to an existing account. Sign-in only — never creates accounts. Requires actor_auth_status to report telegram_otp as available (deployment bot configured and account has a verified Telegram connection). Never returns the code. Use verify_telegram_otp next. For recovery prefer email OTP or owner-approved pairing.',
    resource: 'profile',
    field: 'read',
    inputSchema: {
      type: 'object',
      properties: { email: stringProp('Email of the existing account with linked Telegram') },
      required: ['email'],
    },
    run: (args, ctx) =>
      sendActorTelegramOtp(args, { clientKey: trustedClientIp(ctx.request) }),
  },
  {
    name: 'verify_telegram_otp',
    description:
      'TELEGRAM OTP SIGN-IN STEP 2 (no credentials required). Verifies the 6-digit code from send_telegram_otp for an existing account and returns a one-time full-scope bearer token plus profile data. Sign-in only; unknown emails are rejected. Use actor_auth_status first to discover whether Telegram sign-in is available for an email.',
    resource: 'profile',
    field: 'read',
    inputSchema: {
      type: 'object',
      properties: {
        email: stringProp('Email of the existing account'),
        code: stringProp('6-digit verification code from Telegram'),
      },
      required: ['email', 'code'],
    },
    run: (args, ctx) =>
      verifyActorTelegramOtp(args, { clientKey: trustedClientIp(ctx.request), source: 'mcp' }),
  },
  {
    name: 'sign_in_actor',
    description:
      'Optional existing email/password sign-in, only when actor_auth_status reports emailPasswordSignin=true. Returns a one-time full-scope bearer token plus profile. Password signup and password setup are disabled; accounts are created with email OTP, and recovery uses email OTP or owner-approved pairing/OAuth. For passwordless sign-in use send_email_otp + verify_email_otp, or send_telegram_otp + verify_telegram_otp for a connected Telegram chat.',
    resource: 'profile',
    field: 'read',
    inputSchema: {
      type: 'object',
      properties: {
        email: stringProp('Email address of an existing account'),
        password: stringProp('Existing account password'),
      },
      required: ['email', 'password'],
    },
    run: (args) => apiSignIn(args),
  },
  {
    name: 'generate_secret',
    description:
      'SECRET GENERATOR (no credentials required). Generates a cryptographically secure random secret/password. Supports length, charset presets (full, alphanumeric, letters, lowercase, uppercase, digits, hex, base64url, custom), a custom alphabet, per-class toggles, excludeAmbiguous, and prefix/suffix. Use this standalone or pass generatePassword/generateFields/field { generate: true } when calling create_vault_item or update_vault_item so Kylrix generates and encrypts values without the client handling them.',
    resource: 'vault',
    field: 'read',
    inputSchema: {
      type: 'object',
      properties: {
        length: { type: ['number', 'string'], description: 'Total secret length (default 24, max 512)' },
        charset: stringProp(
          'Preset: full | alphanumeric | letters | lowercase | uppercase | digits | hex | base64url | custom',
        ),
        alphabet: stringProp('Custom alphabet when charset is custom or for direct picking'),
        uppercase: booleanProp('Include uppercase letters'),
        lowercase: booleanProp('Include lowercase letters'),
        digits: booleanProp('Include digits'),
        symbols: booleanProp('Include symbols'),
        excludeAmbiguous: booleanProp('Remove ambiguous characters (0 O o 1 l I |)'),
        prefix: stringProp('Optional fixed prefix (counts toward length)'),
        suffix: stringProp('Optional fixed suffix (counts toward length)'),
      },
    },
    run: async (args) => apiGenerateSecret(args),
  },
]

// Scope ceiling for in-app and scheduled agents. This is intentionally much
// narrower than a user token: no vault, tokens, collaborators, security,
// billing, admin, provisioning, installs, or scheduled-job spawning.
export const AGENT_TOOL_SCOPES: readonly PatScope[] = [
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
  'feed:read',
  'feed:write',
  'objects:read',
  'objects:write',
  'workspaces:read',
  'agents:read',
  'agents:write',
]

const AGENT_BLOCKED_TOOLS = new Set<string>([
  'export_user_data',
  'unlock_vault_mek',
  'purge_trash',
  'restore_trash',
  'install_flow',
  'uninstall_flow',
  'set_flow_binding',
  'remove_flow_binding',
  'install_shared_flow',
  'uninstall_shared_flow',
  'update_flow_activation',
  'set_object_flow_enabled',
  'schedule_job',
  'cancel_scheduled_job',
  'reschedule_scheduled_job',
  'refresh_token_scopes',
  'get_token_info',
  'get_security_manager',
  'scan_key_activity',
  'report_leaked_key',
  'restrict_key_scopes',
  'revoke_key_remotely',
  'create_billing_checkout',
  'claim_billing_coupon',
  'refresh_billing_payment',
  'cancel_billing_payment',
  'resume_billing_payment',
  'delete_idea',
  'delete_goal',
  'delete_event',
  'delete_form',
  'delete_flow',
  'delete_tag',
  'delete_workspace',
  'delete_vault_item',
  'delete_authenticator',
  'delete_agent_session',
  'delete_feed_item',
  'delete_article',
  'update_my_profile',
  'sync_account',
  'create_agent_key',
  'provision_agent',
  'init_agent_identity',
  'list_pats',
  'create_pat',
  'revoke_pat',
  'revoke_current_token',
  'get_token_enclave',
  'mark_notification_read',
  'mark_all_notifications_read',
  'send_actor_email_verification',
  'verify_actor_email',
  'claim_actor_username',
  'set_actor_master_password',
  'grant_agent_instructor',
  'revoke_agent_instructor',
])

type AgentToolShape = {
  name: string
  resource: string
  field: 'read' | 'write'
  scope?: string
  scopeAny?: readonly string[]
}

export function isAgentToolAllowed(tool: AgentToolShape): boolean {
  if (AGENT_BLOCKED_TOOLS.has(tool.name)) return false
  if (tool.scope) return (AGENT_TOOL_SCOPES as readonly string[]).includes(tool.scope)
  if (tool.scopeAny?.length) {
    return tool.scopeAny.some((scope) => (AGENT_TOOL_SCOPES as readonly string[]).includes(scope))
  }
  return scopeOk(AGENT_TOOL_SCOPES, tool.resource, tool.field)
}

export function listAgentToolDescriptors(): AgentToolDescriptor[] {
  return TOOLS.filter((tool) => isAgentToolAllowed(tool)).map(
    ({ name, description, resource, field, inputSchema }) => ({
      name,
      description,
      resource,
      field,
      inputSchema,
    }),
  )
}

export function getAgentToolDescriptor(name: string): AgentToolDescriptor | null {
  const tool = TOOLS.find((entry) => entry.name === name)
  if (!tool || !isAgentToolAllowed(tool)) return null
  return {
    name: tool.name,
    description: tool.description,
    resource: tool.resource,
    field: tool.field,
    inputSchema: tool.inputSchema,
  }
}

export async function executeAgentToolAsUser(
  userId: string,
  name: string,
  args: Record<string, unknown>,
): Promise<unknown> {
  const tool = TOOLS.find((entry) => entry.name === name)
  if (!tool) throw new Error(`Unknown tool: ${name}`)
  if (!isAgentToolAllowed(tool)) {
    throw new Error(`This tool is not available to agents: ${name}`)
  }
  const auth: BearerAuth = {
    userId,
    scopes: [...AGENT_TOOL_SCOPES],
    tokenId: 'in-app-agent',
    category: 'agentic_pat',
    agentId: null,
    workspaceId: null,
    kind: 'pat',
    grant: null,
  }
  return tool.run(auth, args as JsonObject)
}

function toolCatalog() {
  return [...PUBLIC_TOOLS, ...TOOLS].map(({ name, description, inputSchema }) => ({
    name,
    description,
    inputSchema,
  }))
}

const EMBEDDED_TOKEN_KEYS = ['bearerToken', 'authToken', 'mcpToken', 'accessToken'] as const

type JsonRpcRequest = {
  jsonrpc?: string
  id?: string | number | null
  method?: string
  params?: JsonObject
}

function rpcResult(id: JsonRpcRequest['id'], result: unknown) {
  return { jsonrpc: '2.0', id: id ?? null, result }
}

function rpcError(id: JsonRpcRequest['id'], code: number, message: string) {
  return { jsonrpc: '2.0', id: id ?? null, error: { code, message } }
}

function clientInfoFrom(params: JsonObject | undefined): {
  name: string | null
  version: string | null
} {
  const raw = params?.clientInfo
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { name: null, version: null }
  }
  const record = raw as Record<string, unknown>
  return {
    name: typeof record.name === 'string' ? record.name.trim().slice(0, 120) || null : null,
    version:
      typeof record.version === 'string' ? record.version.trim().slice(0, 60) || null : null,
  }
}

function attachMcpHarness(
  request: Request,
  auth: BearerAuth | null,
  clientInfo: { name: string | null; version: string | null },
) {
  if (!auth) return null
  if (auth.harness) return auth.harness
  if (!clientInfo.name) return null
  const headerIdentity = harnessIdentityFromHeaders(auth.userId, request.headers)
  const identity = normalizeHarnessRequestIdentity(auth.userId, {
    name: clientInfo.name,
    version: clientInfo.version ?? headerIdentity?.version,
    instanceId: headerIdentity?.instanceId,
    machineId: headerIdentity?.machineId,
    machineLabel: headerIdentity?.machineLabel,
    platform: headerIdentity?.platform,
  })
  if (!identity) return null
  auth.harness = identity
  scheduleHarnessTouch(auth.userId, identity)
  return identity
}

export async function handleMcp(request: Request, auth: BearerAuth | null): Promise<Response> {
  const headers = {
    'content-type': 'application/json',
    'access-control-allow-origin': '*',
    'access-control-allow-headers':
      'authorization, content-type, accept, x-mek, mcp-protocol-version, mcp-session-id, last-event-id, x-kylrix-harness, x-kylrix-harness-name, x-kylrix-harness-version, x-kylrix-harness-instance, x-kylrix-instance-id, x-kylrix-machine-id, x-kylrix-machine, x-kylrix-machine-label, x-kylrix-machine-name, x-kylrix-machine-platform',
    'access-control-allow-methods': 'POST, GET, HEAD, OPTIONS',
    'access-control-expose-headers': 'www-authenticate, retry-after, mcp-protocol-version',
  }

  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers })
  }

  if (request.method === 'GET') {
    return new Response(JSON.stringify(rpcError(null, -32600, 'Use POST for JSON-RPC requests')), {
      status: 405,
      headers,
    })
  }

  let payload: JsonRpcRequest
  try {
    payload = (await request.json()) as JsonRpcRequest
  } catch {
    return new Response(JSON.stringify(rpcError(null, -32700, 'Invalid JSON')), {
      status: 400,
      headers,
    })
  }

  const method = payload.method ?? ''
  const id = payload.id

  if (method.startsWith('notifications/')) {
    return new Response(null, { status: 202, headers })
  }

  if (method === 'initialize') {
    const requestedVersion =
      payload.params && typeof payload.params.protocolVersion === 'string'
        ? payload.params.protocolVersion
        : ''
    const supportedVersions = ['2025-06-18', '2025-03-26', '2024-11-05']
    const result = {
      protocolVersion: supportedVersions.includes(requestedVersion)
        ? requestedVersion
        : '2025-06-18',
      capabilities: { tools: {} },
      serverInfo: { name: 'kylrix', version: '1.0.0' },
      instructions:
        `${AGENT_GUIDE_SERVER_INSTRUCTIONS} Actors are agnostic (human, agent, or service). Authentication mirrors the web app's closed methods: there is no bootstrap, password signup, or Telegram signup, and no public account-password setup or masterPass recovery. Start by calling actor_auth_status (or GET /api/v1/auth/status?email=...) to discover available signup/signin methods and per-email availability, then choose one. Sign up or sign in with email OTP via send_email_otp then verify_email_otp (unknown emails create a verified account with personal workspace, managed vault, auto username, and token; existing emails sign in). Existing accounts with a verified Telegram connection and a configured bot can sign in with send_telegram_otp then verify_telegram_otp. Existing email/password sign-in is available only when actor_auth_status reports it enabled, and there is no password signup UI or API. OAuth 2.1 / OIDC and owner-approved device pairing provide human-approved signup/signin and recovery. Recovery uses email OTP or owner-approved pairing/OAuth; no public bootstrap/recover endpoint exists. New email-OTP accounts are created verified with an auto-assigned username; existing authenticated accounts can update email verification with send_actor_email_verification then verify_actor_email and set a preferred username with claim_actor_username. Legacy unverified accounts, if any, are limited to 8 req/min and 125/day and wiped after 6 months of inactivity. Billing is fully manageable over HTTP/MCP: get_billing_status shows tier and payments; claim_billing_coupon applies fully discounted passes immediately; create_billing_checkout starts a provider-hosted card/crypto checkout and returns normalized payment state with paymentId, status, nextAction, hosted url/instructions, amountRemainingUsd, expiresAt, and pollAfterMs. The signed provider webhook is authoritative; agents should follow nextAction and poll get_billing_payment (or POST /api/v1/billing/payments/:id/refresh) using pollAfterMs until status is completed/expired/underpaid/failed/cancelled. cancel_billing_payment marks the local intent cancelled, and resume_billing_payment reopens or starts a fresh checkout for expired/cancelled payments. No client can mark a payment paid. Pass the returned token via Authorization: Bearer or as bearerToken alongside subsequent MCP tool arguments on this stateless endpoint. Kylrix is a local-first workspace for zero-exposure agent secrets (raw values never enter prompts; personal-keychain vaults are zero-knowledge; default managed accounts can be server-unwrapped until personal setup) and persistent memory. Use tools/list to discover available tools for ideas, goals, events, forms, flows, chats, feed/articles, workspaces, tags, vault, and trash. Use workspaceId arguments when working inside a workspace; omit it for personal items. Free plans include personal vault, sync, persistent memory, unlimited share links, and basic MCP/API access (30 req/min, 500/day), plus up to 3 workspaces, 2 people per workspace (owner + 1 member), and 1 active agent key. Pro raises limits (600 req/min, 50k/day), unlocks unlimited workspaces, agent keys, and share links, background flows, scheduled agent/flow jobs, managed AI agents, scoped keys, and up to 3 people per workspace (owner + 2 members). Scoped keys (create_collaborator_token / list_collaborator_tokens / update_collaborator_token / revoke_collaborator_token) access one or more selected objects (for example a note and a goal) with one shared read, write, or admin permission level on Pro and Teams plans, and multiple keys can exist per object. prune_vault_env prunes secret variables absent from a sample env list. Teams plans ($60/mo base with 5 seats total including the owner, +$10/mo per extra seat) unlock 3,000 req/min, roles, shared vaults, audit logs, and Security Manager tools (get_security_manager, scan_key_activity, report_leaked_key, restrict_key_scopes, revoke_key_remotely) for leak detection, automatic scope restriction, and instant remote revocation.`,
    }
    const clientInfo = clientInfoFrom(payload.params)
    attachMcpHarness(request, auth, clientInfo)
    try {
      const actor = auditActorFromBearer(auth)
      const requestMeta = auditRequestMetaFromRequest(request)
      await recordAuditEvent({
        ...actor,
        action: 'mcp.initialize',
        resourceType: 'mcp',
        status: 'success',
        source: 'mcp',
        method: request.method,
        path: requestMeta.path,
        ip: requestMeta.ip,
        userAgent: requestMeta.userAgent,
        metadata: {
          protocolVersion: result.protocolVersion,
          ...(clientInfo.name ? { clientName: clientInfo.name } : {}),
          ...(clientInfo.version ? { clientVersion: clientInfo.version } : {}),
          ...(auth?.kind ? { authKind: auth.kind } : {}),
          ...(auth?.category ? { tokenCategory: auth.category } : {}),
          credentialId: auth?.tokenId ?? null,
        },
      })
    } catch {
      // Audit failures must never affect MCP responses.
    }
    return new Response(JSON.stringify(rpcResult(id, result)), { headers })
  }

  if (method === 'ping') {
    return new Response(JSON.stringify(rpcResult(id, {})), { headers })
  }

  if (method === 'tools/list') {
    return new Response(JSON.stringify(rpcResult(id, { tools: toolCatalog() })), { headers })
  }

  if (method === 'tools/call') {
    const startedAt = Date.now()
    const params = payload.params ?? {}
    const name = String(params.name ?? '')
    const rawArgs = (params.arguments as JsonObject | undefined) ?? {}
    const args: JsonObject = { ...rawArgs }
    for (const key of EMBEDDED_TOKEN_KEYS) delete args[key]
    const protectedTool = TOOLS.find((entry) => entry.name === name)
    const publicTool = PUBLIC_TOOLS.find((entry) => entry.name === name)
    const tool = protectedTool ?? publicTool
    const actor = auditActorFromBearer(auth)
    const requestMeta = auditRequestMetaFromRequest(request)
    const requestClient = clientInfoFrom(params)
    attachMcpHarness(request, auth, requestClient)
    const auditToolCall = async (
      status: string,
      detail?: { error?: string; toolName?: string },
    ) => {
      try {
        await recordAuditEvent({
          ...actor,
          workspaceId: extractWorkspaceId(args) ?? actor.workspaceId ?? null,
          action: `mcp.${detail?.toolName ?? (name || 'unknown')}`,
          resourceType: tool?.resource ?? 'mcp',
          resourceId: extractResourceId(args),
          status,
          source: 'mcp',
          method: request.method,
          path: requestMeta.path,
          ip: requestMeta.ip,
          userAgent: requestMeta.userAgent,
          metadata: {
            tool: detail?.toolName ?? (name || null),
            durationMs: Date.now() - startedAt,
            credentialId: auth?.tokenId ?? null,
            ...(requestClient.name ? { clientName: requestClient.name } : {}),
            ...(requestClient.version ? { clientVersion: requestClient.version } : {}),
            ...(detail?.error ? { error: detail.error.slice(0, 240) } : {}),
            ...(auth?.kind ? { authKind: auth.kind } : {}),
            ...(auth?.category ? { tokenCategory: auth.category } : {}),
          },
        })
      } catch {
        // Audit failures must never affect MCP responses.
      }
    }
    if (!tool) {
      await auditToolCall('error', { error: 'Unknown tool' })
      return new Response(JSON.stringify(rpcError(id, -32602, `Unknown tool: ${name}`)), { headers })
    }
    if (protectedTool && !auth) {
      await auditToolCall('denied', { error: 'Authentication required' })
      return new Response(
        JSON.stringify(
          rpcError(
            id,
            -32001,
            'Authentication required for this tool. Pass Authorization: Bearer <token>, include bearerToken alongside tool arguments, or call actor_auth_status then sign in with send_email_otp + verify_email_otp (or send_telegram_otp + verify_telegram_otp for a connected Telegram chat).',
          ),
        ),
        {
          status: 401,
          headers: {
            ...headers,
            'www-authenticate': `Bearer resource_metadata="${mcpResourceMetadataUrl(request)}"`,
          },
        },
      )
    }
    if (protectedTool && auth) {
      const guideTool = protectedTool.name === 'get_agent_guide'
      const scopeAllowedFor = (scope: string): boolean => {
        if (auth.scopes.includes(scope as PatScope)) return true
        const [resource, field, ...extra] = scope.split(':')
        if (extra.length === 0 && resource && (field === 'read' || field === 'write')) {
          return scopeOk(auth.scopes, resource, field)
        }
        return false
      }
      const dynamicScope = protectedTool.scopeForArgs?.(args, protectedTool.field) ?? null
      const explicitScopes = dynamicScope
        ? [dynamicScope]
        : protectedTool.scopeAny?.length
          ? protectedTool.scopeAny
          : protectedTool.scope
            ? [protectedTool.scope]
            : null
      const requiredScope = explicitScopes
        ? explicitScopes.join(' or ')
        : `${protectedTool.resource}:${protectedTool.field}`
      const scopeAllowed = explicitScopes
        ? explicitScopes.some((scope) => scopeAllowedFor(scope))
        : scopeOk(auth.scopes, protectedTool.resource, protectedTool.field)
      if (!guideTool && !scopeAllowed) {
        await auditToolCall('denied', { error: 'Insufficient token scope' })
        return new Response(
          JSON.stringify(
            rpcResult(id, {
              isError: true,
              content: [
                {
                  type: 'text',
                  text: `This token lacks the ${requiredScope} permission`,
                },
              ],
            }),
          ),
          { headers },
        )
      }
    }
    try {
      if (protectedTool && auth) {
        await assertBoundMcpTool(auth, name, args)
      }
      const output =
        publicTool && !protectedTool
          ? await publicTool.run(args, { request })
          : await protectedTool!.run(auth!, args, { request })
      await auditToolCall('success')
      return new Response(
        JSON.stringify(
          rpcResult(id, {
            content: [{ type: 'text', text: JSON.stringify(output, null, 2) }],
          }),
        ),
        { headers },
      )
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Tool call failed'
      await auditToolCall('error', { error: message })
      return new Response(
        JSON.stringify(rpcResult(id, { isError: true, content: [{ type: 'text', text: message }] })),
        { headers },
      )
    }
  }

  return new Response(JSON.stringify(rpcError(id, -32601, `Unknown method: ${method}`)), { headers })
}
