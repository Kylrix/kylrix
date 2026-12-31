import { customType, index, integer, real, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core'
import { encryptedText } from './encrypted-text'

const flexibleTimestamp = customType<{ data: Date; driverData: string | number }>({
  dataType() {
    return 'integer'
  },
  toDriver(value: Date) {
    return Math.floor(value.getTime() / 1000)
  },
  fromDriver(value: string | number) {
    if (typeof value === 'string') {
      if (/^-?\d+(?:\.\d+)?$/.test(value.trim())) {
        return new Date(Number(value) * 1000)
      }
      return new Date(value)
    }
    return new Date(value * 1000)
  },
})

export const user = sqliteTable('user', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  email: text('email').notNull().unique(),
  emailVerified: integer('email_verified', { mode: 'boolean' }).notNull().default(false),
  username: text('username').unique(),
  displayUsername: text('display_username'),
  image: text('image'),
  twoFactorEnabled: integer('two_factor_enabled', { mode: 'boolean' }).default(false),
  isContributor: integer('is_contributor', { mode: 'boolean' }).default(false),
  contributorLastCheckedAt: text('contributor_last_checked_at'),
  contributorPrCount: integer('contributor_pr_count').default(0),
  createdAt: integer('created_at', { mode: 'timestamp' }).notNull(),
  updatedAt: integer('updated_at', { mode: 'timestamp' }).notNull(),
})

export const session = sqliteTable(
  'session',
  {
    id: text('id').primaryKey(),
    expiresAt: integer('expires_at', { mode: 'timestamp' }).notNull(),
    token: text('token').notNull().unique(),
    createdAt: integer('created_at', { mode: 'timestamp' }).notNull(),
    updatedAt: integer('updated_at', { mode: 'timestamp' }).notNull(),
    ipAddress: text('ip_address'),
    userAgent: text('user_agent'),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
  },
  (table) => [index('session_user_id_idx').on(table.userId)],
)

export const account = sqliteTable(
  'account',
  {
    id: text('id').primaryKey(),
    accountId: text('account_id').notNull(),
    providerId: text('provider_id').notNull(),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    accessToken: text('access_token'),
    refreshToken: text('refresh_token'),
    idToken: text('id_token'),
    accessTokenExpiresAt: integer('access_token_expires_at', { mode: 'timestamp' }),
    refreshTokenExpiresAt: integer('refresh_token_expires_at', { mode: 'timestamp' }),
    scope: text('scope'),
    password: text('password'),
    createdAt: integer('created_at', { mode: 'timestamp' }).notNull(),
    updatedAt: integer('updated_at', { mode: 'timestamp' }).notNull(),
  },
  (table) => [index('account_user_id_idx').on(table.userId)],
)

export const ideas = sqliteTable(
  'ideas',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').notNull(),
    title: encryptedText('title').notNull().default(''),
    content: encryptedText('content').notNull().default(''),
    summary: encryptedText('summary'),
    isLocked: integer('is_locked', { mode: 'boolean' }).default(false),
    isPublished: integer('is_published', { mode: 'boolean' }).default(false),
    isPublic: integer('is_public', { mode: 'boolean' }).default(false),
    isGuest: integer('is_guest', { mode: 'boolean' }).default(false),
    isArticle: integer('is_article', { mode: 'boolean' }).default(false),
    isPinned: integer('is_pinned', { mode: 'boolean' }).default(false),
    isTrashed: integer('is_trashed', { mode: 'boolean' }).default(false),
    isWorkspace: integer('is_workspace', { mode: 'boolean' }).default(false),
    workspaceId: text('workspace_id'),
    category: encryptedText('category'),
    tags: encryptedText('tags'),
    format: encryptedText('format'),
    metadata: encryptedText('metadata'),
    isEncrypted: integer('is_encrypted', { mode: 'boolean' }).default(false),
    deletedAt: text('deleted_at'),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [index('ideas_user_updated_idx').on(table.userId, table.updatedAt)],
)

export const vaultItems = sqliteTable(
  'vault_items',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').notNull(),
    title: text('title').notNull(),
    type: text('type').notNull(),
    encryptedData: text('encrypted_data').notNull(),
    iv: text('iv'),
    metadata: text('metadata'),
    username: text('username'),
    password: text('password'),
    url: text('url'),
    notes: text('notes'),
    customFields: text('custom_fields'),
    cardNumber: text('card_number'),
    cardholderName: text('cardholder_name'),
    cardExpiry: text('card_expiry'),
    cardCVV: text('card_cvv'),
    cardPIN: text('card_pin'),
    isTrashed: integer('is_trashed', { mode: 'boolean' }).default(false),
    isWorkspace: integer('is_workspace', { mode: 'boolean' }).default(false),
    workspaceId: text('workspace_id'),
    storageVersion: integer('storage_version').notNull().default(1),
    deletedAt: text('deleted_at'),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [index('vault_user_updated_idx').on(table.userId, table.updatedAt)],
)

export const accountLockdowns = sqliteTable('account_lockdowns', {
  userId: text('user_id').primaryKey(),
  lockedAt: text('locked_at').notNull(),
  lockedBySessionId: text('locked_by_session_id'),
  failedAttempts: integer('failed_attempts').notNull().default(0),
  attemptWindowStartedAt: text('attempt_window_started_at'),
  lockedUntil: text('locked_until'),
  updatedAt: text('updated_at').notNull(),
})

export const authorizeGateVerifications = sqliteTable(
  'authorize_gate_verifications',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').notNull(),
    sessionId: text('session_id').notNull(),
    verifiedAt: text('verified_at'),
    expiresAt: text('expires_at'),
    method: text('method'),
    failedAttempts: integer('failed_attempts').notNull().default(0),
    attemptWindowStartedAt: text('attempt_window_started_at'),
    lockedUntil: text('locked_until'),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [
    uniqueIndex('authorize_gate_verifications_user_session_uidx').on(
      table.userId,
      table.sessionId,
    ),
    index('authorize_gate_verifications_user_expires_idx').on(table.userId, table.expiresAt),
  ],
)

export const publicVaultReports = sqliteTable(
  'public_vault_reports',
  {
    id: text('id').primaryKey(),
    itemId: text('item_id').notNull(),
    reporterKey: text('reporter_key').notNull(),
    reason: text('reason'),
    createdAt: text('created_at').notNull(),
  },
  (table) => [
    uniqueIndex('public_vault_reports_item_reporter_idx').on(table.itemId, table.reporterKey),
    index('public_vault_reports_item_idx').on(table.itemId),
  ],
)

export const totpTempShares = sqliteTable('totp_temp_shares', {
  id: text('id').primaryKey(),
  totpId: text('totp_id').notNull(),
  ciphertext: text('ciphertext').notNull(),
  expiresAt: integer('expires_at').notNull(),
  createdAt: integer('created_at').notNull(),
  consumedAt: integer('consumed_at'),
})

export const keychain = sqliteTable(
  'keychain',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').notNull(),
    account: text('account').notNull(),
    type: text('type').notNull(),
    encryptedPayload: text('encrypted_payload').notNull(),
    nonce: text('nonce'),
    metadata: text('metadata'),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [index('keychain_user_idx').on(table.userId)],
)

export const totpSecrets = sqliteTable(
  'totp_secrets',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').notNull(),
    account: text('account').notNull(),
    encryptedSecret: text('encrypted_secret').notNull(),
    metadata: text('metadata'),
    isTrashed: integer('is_trashed', { mode: 'boolean' }).default(false),
    deletedAt: text('deleted_at'),
    createdAt: text('created_at').notNull(),
  },
  (table) => [index('totp_user_idx').on(table.userId)],
)

export const forms = sqliteTable(
  'forms',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').notNull(),
    title: encryptedText('title').notNull(),
    description: encryptedText('description').default(''),
    schemaJson: encryptedText('schema_json'),
    fields: encryptedText('fields'),
    isPublic: integer('is_public', { mode: 'boolean' }).default(false),
    isGuest: integer('is_guest', { mode: 'boolean' }).default(false),
    isPublished: integer('is_published', { mode: 'boolean' }).default(false),
    isClosed: integer('is_closed', { mode: 'boolean' }).default(false),
    isPoll: integer('is_poll', { mode: 'boolean' }).default(false),
    pollPublicVotes: integer('poll_public_votes', { mode: 'boolean' }).default(false),
    pollPublicIdentity: integer('poll_public_identity', { mode: 'boolean' }).default(false),
    allowResponseEdit: integer('allow_response_edit', { mode: 'boolean' }).default(true),
    allowMultipleSubmissions: integer('allow_multiple_submissions', { mode: 'boolean' }).default(false),
    closesAt: text('closes_at'),
    isWorkspace: integer('is_workspace', { mode: 'boolean' }).default(false),
    workspaceId: text('workspace_id'),
    status: text('status'),
    metadata: encryptedText('metadata'),
    isTrash: integer('is_trash', { mode: 'boolean' }).default(false),
    deletedAt: text('deleted_at'),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [index('forms_user_updated_idx').on(table.userId, table.updatedAt)],
)

export const formResponses = sqliteTable(
  'form_responses',
  {
    id: text('id').primaryKey(),
    formId: text('form_id').notNull(),
    respondentId: text('respondent_id'),
    dataJson: encryptedText('data_json'),
    deviceKey: text('device_key'),
    clientKey: text('client_key'),
    metadata: text('metadata'),
    createdAt: text('created_at').notNull(),
  },
  (table) => [
    index('form_responses_form_idx').on(table.formId),
    index('idx_form_responses_form_device').on(table.formId, table.deviceKey),
    index('idx_form_responses_form_client').on(table.formId, table.clientKey),
    index('idx_form_responses_form_respondent').on(table.formId, table.respondentId),
  ],
)

export const conversations = sqliteTable(
  'conversations',
  {
    id: text('id').primaryKey(),
    creatorId: text('creator_id').notNull(),
    type: text('type').notNull().default('direct'),
    name: encryptedText('name'),
    title: encryptedText('title'),
    lastMessageId: text('last_message_id'),
    lastMessageAt: text('last_message_at'),
    lastMessageText: encryptedText('last_message_text'),
    lastMessageSenderId: text('last_message_sender_id'),
    participantCount: integer('participant_count').default(1),
    isDeleted: integer('is_deleted', { mode: 'boolean' }).default(false),
    isWorkspace: integer('is_workspace', { mode: 'boolean' }).default(false),
    workspaceId: text('workspace_id'),
    inboxType: text('inbox_type').notNull().default('direct'),
    dmKey: text('dm_key'),
    interactionCount: integer('interaction_count').notNull().default(0),
    createdAt: text('created_at'),
    updatedAt: text('updated_at'),
  },
  (table) => [
    index('conversations_last_message_idx').on(table.lastMessageAt),
    index('conversations_rank_idx').on(table.interactionCount, table.lastMessageAt),
  ],
)

export const conversationMembers = sqliteTable(
  'conversation_members',
  {
    id: text('id').primaryKey(),
    conversationId: text('conversation_id').notNull(),
    userId: text('user_id').notNull(),
    role: text('role').default('member'),
    joinedAt: integer('joined_at'),
    memberKind: text('member_kind').notNull().default('user'),
    agentId: text('agent_id'),
    lastReadAt: text('last_read_at'),
    isPinned: integer('is_pinned', { mode: 'boolean' }).notNull().default(false),
    isMuted: integer('is_muted', { mode: 'boolean' }).notNull().default(false),
  },
  (table) => [
    index('conversation_members_user_idx').on(table.userId),
    index('conversation_members_conversation_idx').on(table.conversationId),
  ],
)

export const messages = sqliteTable(
  'messages',
  {
    id: text('id').primaryKey(),
    conversationId: text('conversation_id').notNull(),
    senderId: text('sender_id').notNull(),
    type: text('type').notNull().default('text'),
    content: encryptedText('content').default(''),
    metadata: encryptedText('metadata'),
    channelId: text('channel_id'),
    replyTo: text('reply_to'),
    senderKind: text('sender_kind').notNull().default('user'),
    isEncrypted: integer('is_encrypted', { mode: 'boolean' }).notNull().default(false),
    threadCount: integer('thread_count').notNull().default(0),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [
    index('messages_conversation_created_idx').on(table.conversationId, table.createdAt),
    index('messages_conversation_channel_created_idx').on(
      table.conversationId,
      table.channelId,
      table.createdAt,
    ),
  ],
)

export const workflows = sqliteTable(
  'workflows',
  {
    id: text('id').primaryKey(),
    workflowId: text('workflow_id').notNull(),
    name: encryptedText('name').notNull(),
    description: encryptedText('description').default(''),
    niche: encryptedText('niche').notNull().default('general'),
    steps: encryptedText('steps').notNull().default('[]'),
    triggers: encryptedText('triggers').default('[]'),
    metadata: encryptedText('metadata'),
    flowKind: text('flow_kind').default('automation'),
    reviewStatus: text('review_status').default('approved'),
    isPublic: integer('is_public', { mode: 'boolean' }).default(false),
    isGuest: integer('is_guest', { mode: 'boolean' }).default(false),
    isPublished: integer('is_published', { mode: 'boolean' }).default(false),
    ownerId: text('owner_id'),
    installCount: integer('install_count').default(0),
    version: integer('version').default(1),
    isTrash: integer('is_trash', { mode: 'boolean' }).default(false),
    deletedAt: text('deleted_at'),
    createdAt: text('created_at'),
    updatedAt: text('updated_at'),
  },
  (table) => [index('workflows_owner_idx').on(table.ownerId)],
)

export const flowInstalls = sqliteTable(
  'flow_installs',
  {
    id: text('id').primaryKey(),
    flowId: text('flow_id').notNull(),
    installerId: text('installer_id').notNull(),
    scopeKey: text('scope_key').notNull(),
    scopeType: text('scope_type').notNull(),
    grants: encryptedText('grants'),
    status: text('status').default('installed'),
    pinnedVersion: integer('pinned_version').default(1),
    autoUpdate: integer('auto_update', { mode: 'boolean' }).default(true),
    installedHash: text('installed_hash'),
    createdAt: text('created_at'),
    updatedAt: text('updated_at'),
    userId: text('user_id'),
    installedAt: text('installed_at'),
    config: encryptedText('config'),
  },
  (table) => [index('flow_installs_installer_idx').on(table.installerId, table.status)],
)

export const flowBindings = sqliteTable(
  'flow_bindings',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').notNull(),
    flowId: text('flow_id').notNull(),
    scopeType: text('scope_type').notNull().default('user'),
    scopeKey: text('scope_key').notNull(),
    enabled: integer('enabled', { mode: 'boolean' }).notNull().default(true),
    surfaces: encryptedText('surfaces'),
    config: encryptedText('config'),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [
    index('flow_bindings_user_idx').on(table.userId, table.enabled),
    index('flow_bindings_scope_idx').on(table.userId, table.scopeType, table.scopeKey),
  ],
)

export const flowRuns = sqliteTable(
  'flow_runs',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').notNull(),
    flowId: text('flow_id').notNull(),
    trigger: text('trigger').notNull(),
    surface: text('surface').notNull().default('web'),
    status: text('status').notNull().default('ok'),
    entityKind: text('entity_kind'),
    entityId: text('entity_id'),
    workspaceId: text('workspace_id'),
    input: encryptedText('input'),
    output: encryptedText('output'),
    error: encryptedText('error'),
    durationMs: integer('duration_ms'),
    createdAt: text('created_at').notNull(),
  },
  (table) => [
    index('flow_runs_user_idx').on(table.userId, table.createdAt),
    index('flow_runs_flow_idx').on(table.flowId, table.createdAt),
  ],
)

export const scheduledJobs = sqliteTable(
  'scheduled_jobs',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').notNull(),
    toolId: text('tool_id').notNull(),
    params: encryptedText('params').notNull().default('{}'),
    status: text('status').notNull().default('pending'),
    nextRunAt: integer('next_run_at').notNull(),
    intervalSeconds: integer('interval_seconds'),
    attempts: integer('attempts').notNull().default(0),
    maxAttempts: integer('max_attempts').notNull().default(5),
    leaseUntil: integer('lease_until'),
    lastError: encryptedText('last_error'),
    result: encryptedText('result'),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
    completedAt: integer('completed_at'),
  },
  (table) => [
    index('idx_scheduled_jobs_due').on(table.status, table.nextRunAt),
    index('idx_scheduled_jobs_user').on(table.userId, table.status, table.nextRunAt),
  ],
)

export const agenticSessions = sqliteTable(
  'agentic_sessions',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').notNull(),
    chatHistory: encryptedText('chat_history'),
    sessionTitle: encryptedText('session_title'),
    harness: text('harness'),
    status: text('status'),
    isPinned: integer('is_pinned', { mode: 'boolean' }).default(false),
    isPublic: integer('is_public', { mode: 'boolean' }).default(false),
    isPublished: integer('is_published', { mode: 'boolean' }).default(false),
    isGuest: integer('is_guest', { mode: 'boolean' }).default(false),
    isWorkspace: integer('is_workspace', { mode: 'boolean' }).default(false),
    workspaceId: text('workspace_id'),
    projectId: text('project_id'),
    targetType: text('target_type'),
    targetId: text('target_id'),
    agentId: text('agent_id'),
    metadata: encryptedText('metadata'),
    isTrash: integer('is_trash', { mode: 'boolean' }).default(false),
    deletedAt: text('deleted_at'),
    createdAt: text('created_at'),
    updatedAt: text('updated_at'),
  },
  (table) => [index('agentic_sessions_user_updated_idx').on(table.userId, table.updatedAt)],
)

export const agenticSessionMessages = sqliteTable(
  'agentic_session_messages',
  {
    id: text('id').primaryKey(),
    sessionId: text('session_id').notNull(),
    userId: text('user_id').notNull(),
    role: text('role').notNull(),
    content: encryptedText('content').notNull(),
    source: text('source'),
    author: encryptedText('author'),
    metadata: encryptedText('metadata'),
    createdAt: text('created_at'),
    updatedAt: text('updated_at'),
  },
  (table) => [index('agentic_msgs_session_idx').on(table.sessionId, table.createdAt)],
)

export const agenticSessionCheckpoints = sqliteTable(
  'agentic_session_checkpoints',
  {
    id: text('id').primaryKey(),
    sessionId: text('session_id').notNull(),
    userId: text('user_id').notNull(),
    workspaceId: text('workspace_id'),
    seq: integer('seq').notNull(),
    kind: text('kind').default('progress'),
    title: encryptedText('title'),
    summary: encryptedText('summary').notNull(),
    state: encryptedText('state'),
    refs: encryptedText('refs'),
    repo: text('repo'),
    branch: encryptedText('branch'),
    commitRef: encryptedText('commit_ref'),
    harness: text('harness'),
    author: encryptedText('author'),
    dedupeKey: text('dedupe_key'),
    createdAt: text('created_at'),
    updatedAt: text('updated_at'),
  },
  (table) => [index('agentic_checkpoints_session_idx').on(table.sessionId, table.seq)],
)

export const notifications = sqliteTable(
  'notifications',
  {
    id: text('id').primaryKey(),
    originatorId: text('originator_id').notNull(),
    targets: text('targets').notNull(),
    targetPointer: text('target_pointer'),
    type: text('type').default('direct'),
    metadata: encryptedText('metadata'),
    isRead: integer('is_read', { mode: 'boolean' }).default(false),
    createdAt: text('created_at'),
  },
  (table) => [index('notifications_created_idx').on(table.createdAt)],
)

export const unorganicEmails = sqliteTable(
  'unorganic_emails',
  {
    id: text('id').primaryKey(),
    eventType: text('event_type').notNull(),
    sourceApp: text('source_app').notNull(),
    actorId: text('actor_id'),
    recipientId: text('recipient_id'),
    recipientEmail: text('recipient_email'),
    resourceType: text('resource_type'),
    resourceId: text('resource_id'),
    templateKey: text('template_key').notNull(),
    priority: integer('priority').default(0),
    status: text('status').notNull().default('pending'),
    dedupeKey: text('dedupe_key').notNull().unique(),
    attempts: integer('attempts').default(0),
    sentAt: text('sent_at'),
    expiresAt: text('expires_at'),
    processedAt: text('processed_at'),
    blockedReason: text('blocked_reason'),
    metadata: text('metadata'),
  },
  (table) => [
    index('idx_unorganic_emails_recipient').on(
      table.recipientId,
      table.status,
      table.sentAt,
    ),
    index('idx_unorganic_emails_status').on(table.status, table.priority),
  ],
)

export const comments = sqliteTable(
  'comments',
  {
    id: text('id').primaryKey(),
    targetId: text('target_id'),
    targetType: text('target_type'),
    noteId: text('note_id'),
    resourceId: text('resource_id'),
    resourceType: text('resource_type'),
    userId: text('user_id'),
    content: encryptedText('content'),
    metadata: encryptedText('metadata'),
    parentCommentId: text('parent_comment_id'),
    isPublic: integer('is_public', { mode: 'boolean' }).default(false),
    isGuest: integer('is_guest', { mode: 'boolean' }).default(false),
    isEncrypted: integer('is_encrypted', { mode: 'boolean' }).default(false),
    isTrash: integer('is_trash', { mode: 'boolean' }).default(false),
    createdAt: text('created_at'),
    updatedAt: text('updated_at'),
  },
  (table) => [index('comments_resource_idx').on(table.resourceId, table.resourceType)],
)

export const goals = sqliteTable(
  'goals',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').notNull(),
    title: encryptedText('title').notNull(),
    description: encryptedText('description').default(''),
    status: text('status').notNull().default('todo'),
    priority: text('priority').default('medium'),
    dueDate: text('due_date'),
    completedAt: text('completed_at'),
    isWorkspace: integer('is_workspace', { mode: 'boolean' }).default(false),
    workspaceId: text('workspace_id'),
    projectId: text('project_id'),
    tags: encryptedText('tags'),
    metadata: encryptedText('metadata'),
    isEncrypted: integer('is_encrypted', { mode: 'boolean' }).default(false),
    isPublished: integer('is_published', { mode: 'boolean' }).default(false),
    isGuest: integer('is_guest', { mode: 'boolean' }).default(false),
    isTrashed: integer('is_trashed', { mode: 'boolean' }).default(false),
    deletedAt: text('deleted_at'),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [index('goals_user_updated_idx').on(table.userId, table.updatedAt)],
)

export const events = sqliteTable(
  'events',
  {
    id: text('id').primaryKey(),
    creatorId: text('creator_id').notNull(),
    title: encryptedText('title').notNull(),
    description: encryptedText('description').default(''),
    startTime: text('start_time').notNull(),
    endTime: text('end_time').notNull(),
    location: encryptedText('location'),
    isAllDay: integer('is_all_day', { mode: 'boolean' }).default(false),
    isPublic: integer('is_public', { mode: 'boolean' }).default(false),
    isGuest: integer('is_guest', { mode: 'boolean' }).default(false),
    isPublished: integer('is_published', { mode: 'boolean' }).default(false),
    isWorkspace: integer('is_workspace', { mode: 'boolean' }).default(false),
    workspaceId: text('workspace_id'),
    metadata: encryptedText('metadata'),
    status: text('status'),
    meetingUrl: encryptedText('meeting_url'),
    visibility: text('visibility'),
    recurrenceRule: encryptedText('recurrence_rule'),
    calendarId: text('calendar_id'),
    isDeleted: integer('is_deleted', { mode: 'boolean' }).default(false),
    isTrash: integer('is_trash', { mode: 'boolean' }).default(false),
    deletedAt: text('deleted_at'),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [index('events_creator_start_idx').on(table.creatorId, table.startTime)],
)

export const workspaces = sqliteTable('workspaces', {
  id: text('id').primaryKey(),
  creatorId: text('creator_id').notNull(),
  ownerId: text('owner_id'),
  name: encryptedText('name').notNull(),
  description: encryptedText('description').default(''),
  slug: text('slug'),
  inviteCode: text('invite_code'),
  inviteAccessScope: text('invite_access_scope').notNull().default('read'),
  inviteKeychainScope: integer('invite_keychain_scope', { mode: 'boolean' }).notNull().default(false),
  inviteExpiresAt: text('invite_expires_at'),
  keyScheme: text('key_scheme').notNull().default('pending'),
  isPublic: integer('is_public', { mode: 'boolean' }).default(false),
  isAgentic: integer('is_agentic', { mode: 'boolean' }).default(false),
  isLocked: integer('is_locked', { mode: 'boolean' }).default(false),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
})

export const workspaceMembers = sqliteTable(
  'workspace_members',
  {
    id: text('id').primaryKey(),
    workspaceId: text('workspace_id').notNull(),
    userId: text('user_id').notNull(),
    role: text('role').notNull().default('member'),
    accessScope: text('access_scope').notNull().default('write'),
    keychainScope: integer('keychain_scope', { mode: 'boolean' }).notNull().default(false),
    createdAt: text('created_at').notNull(),
  },
  (table) => [index('workspace_members_user_idx').on(table.userId)],
)

export const workspaceScopedInvites = sqliteTable(
  'workspace_scoped_invites',
  {
    id: text('id').primaryKey(),
    workspaceId: text('workspace_id').notNull(),
    code: text('code').notNull(),
    label: encryptedText('label'),
    accessScope: text('access_scope').notNull().default('read'),
    keychainScope: integer('keychain_scope', { mode: 'boolean' }).notNull().default(false),
    createdBy: text('created_by').notNull(),
    revokedAt: text('revoked_at'),
    expiresAt: text('expires_at'),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [
    index('workspace_scoped_invites_code_idx').on(table.code),
    index('workspace_scoped_invites_workspace_idx').on(table.workspaceId),
  ],
)

export const workspaceInviteUses = sqliteTable(
  'workspace_invite_uses',
  {
    id: text('id').primaryKey(),
    workspaceId: text('workspace_id').notNull(),
    inviteId: text('invite_id'),
    inviteCode: text('invite_code').notNull(),
    userId: text('user_id'),
    visitorKey: text('visitor_key').notNull(),
    firstViewedAt: text('first_viewed_at').notNull(),
    lastViewedAt: text('last_viewed_at').notNull(),
    joinedAt: text('joined_at'),
    viewCount: integer('view_count').notNull().default(1),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [
    uniqueIndex('workspace_invite_uses_identity_idx').on(table.inviteCode, table.visitorKey),
    index('workspace_invite_uses_workspace_idx').on(table.workspaceId),
    index('workspace_invite_uses_code_idx').on(table.inviteCode),
  ],
)

export const userIdentityKeys = sqliteTable(
  'user_identity_keys',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').notNull(),
    keyId: text('key_id').notNull(),
    publicKey: text('public_key').notNull(),
    algorithm: text('algorithm').notNull().default('X25519'),
    status: text('status').notNull().default('active'),
    createdAt: text('created_at').notNull(),
    revokedAt: text('revoked_at'),
  },
  (table) => [
    uniqueIndex('user_identity_keys_user_key_idx').on(table.userId, table.keyId),
    index('user_identity_keys_user_status_idx').on(table.userId, table.status),
  ],
)

export const workspaceKeys = sqliteTable(
  'workspace_keys',
  {
    id: text('id').primaryKey(),
    workspaceId: text('workspace_id').notNull(),
    epoch: integer('epoch').notNull(),
    status: text('status').notNull().default('active'),
    createdAt: text('created_at').notNull(),
    rotatedAt: text('rotated_at'),
  },
  (table) => [
    uniqueIndex('workspace_keys_workspace_epoch_idx').on(table.workspaceId, table.epoch),
    index('workspace_keys_workspace_status_idx').on(table.workspaceId, table.status),
  ],
)

export const workspaceKeyEnvelopes = sqliteTable(
  'workspace_key_envelopes',
  {
    id: text('id').primaryKey(),
    workspaceKeyId: text('workspace_key_id').notNull(),
    workspaceId: text('workspace_id').notNull(),
    recipientUserId: text('recipient_user_id').notNull(),
    recipientKeyId: text('recipient_key_id').notNull(),
    wrappedWdek: text('wrapped_wdek').notNull(),
    createdAt: text('created_at').notNull(),
    revokedAt: text('revoked_at'),
  },
  (table) => [
    uniqueIndex('workspace_key_envelopes_recipient_idx').on(
      table.workspaceKeyId,
      table.recipientUserId,
      table.recipientKeyId,
    ),
    index('workspace_key_envelopes_workspace_user_idx').on(
      table.workspaceId,
      table.recipientUserId,
    ),
  ],
)

export const workspaceObjects = sqliteTable(
  'workspace_objects',
  {
    id: text('id').primaryKey(),
    workspaceId: text('workspace_id').notNull(),
    entityKind: text('entity_kind').notNull(),
    entityId: text('entity_id').notNull(),
    userId: text('user_id').notNull(),
    createdAt: text('created_at').notNull(),
  },
  (table) => [index('workspace_objects_entity_idx').on(table.entityKind, table.entityId)],
)

export const agents = sqliteTable(
  'agents',
  {
    id: text('id').primaryKey(),
    ownerId: text('owner_id').notNull(),
    parentId: text('parent_id'),
    publicKey: text('public_key').notNull(),
    config: encryptedText('config').notNull(),
    status: text('status').default('idle'),
    isPublic: integer('is_public', { mode: 'boolean' }).default(false),
    isPublished: integer('is_published', { mode: 'boolean' }).default(false),
    isGuest: integer('is_guest', { mode: 'boolean' }).default(false),
    username: text('username'),
    displayName: text('display_name'),
    email: text('email'),
    bio: text('bio'),
    avatarUrl: text('avatar_url'),
    agentType: text('agent_type'),
    isStandalone: integer('is_standalone', { mode: 'boolean' }).notNull().default(false),
    ownerLinked: integer('owner_linked', { mode: 'boolean' }).notNull().default(true),
    detachedAt: text('detached_at'),
    lastSeenAt: text('last_seen_at'),
    createdAt: text('created_at'),
    updatedAt: text('updated_at'),
  },
  (table) => [
    index('agents_owner_idx').on(table.ownerId),
    index('agents_parent_idx').on(table.parentId),
    index('agents_username_idx').on(table.username),
    index('agents_email_idx').on(table.email),
  ],
)

export const agentMemories = sqliteTable(
  'agent_memories',
  {
    id: text('id').primaryKey(),
    agentId: text('agent_id').notNull(),
    ownerId: text('owner_id').notNull(),
    key: text('key').notNull(),
    content: text('content').notNull().default(''),
    metadata: text('metadata'),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [index('agent_memories_agent_idx').on(table.agentId)],
)

export const agentContexts = sqliteTable(
  'agent_contexts',
  {
    id: text('id').primaryKey(),
    agentId: text('agent_id').notNull(),
    ownerId: text('owner_id').notNull(),
    key: text('key').notNull(),
    content: text('content').notNull().default(''),
    metadata: text('metadata'),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [index('agent_contexts_agent_idx').on(table.agentId)],
)

export const agentPermissions = sqliteTable(
  'agent_permissions',
  {
    id: text('id').primaryKey(),
    agentId: text('agent_id').notNull(),
    principalId: text('principal_id').notNull(),
    principalKind: text('principal_kind').notNull().default('user'),
    permission: text('permission').notNull().default('read'),
    grantedBy: text('granted_by'),
    createdAt: text('created_at').notNull(),
    revokedAt: text('revoked_at'),
  },
  (table) => [index('agent_permissions_agent_idx').on(table.agentId)],
)

export const agentOwnershipEvents = sqliteTable(
  'agent_ownership_events',
  {
    id: text('id').primaryKey(),
    agentId: text('agent_id').notNull(),
    action: text('action').notNull().default('detach'),
    requestedBy: text('requested_by').notNull(),
    requesterKind: text('requester_kind').notNull().default('user'),
    ownerConsentAt: text('owner_consent_at'),
    agentConsentAt: text('agent_consent_at'),
    ownerConsentBy: text('owner_consent_by'),
    targetOwnerId: text('target_owner_id'),
    status: text('status').notNull().default('pending'),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
    resolvedAt: text('resolved_at'),
  },
  (table) => [index('agent_ownership_events_agent_idx').on(table.agentId, table.status)],
)

export const agentKeychains = sqliteTable(
  'agent_keychains',
  {
    id: text('id').primaryKey(),
    agentId: text('agent_id').notNull(),
    keyId: text('key_id').notNull(),
    publicKey: text('public_key').notNull(),
    sealedMek: text('sealed_mek').notNull(),
    algorithm: text('algorithm').notNull().default('X25519'),
    mode: text('mode').notNull().default('managed'),
    status: text('status').notNull().default('active'),
    createdAt: text('created_at').notNull(),
    rotatedAt: text('rotated_at'),
  },
  (table) => [index('agent_keychains_agent_idx').on(table.agentId, table.status)],
)

export const collaborators = sqliteTable(
  'collaborators',
  {    id: text('id').primaryKey(),
    resourceId: text('resource_id').notNull(),
    resourceType: text('resource_type').notNull(),
    userId: text('user_id').notNull(),
    permission: text('permission').notNull().default('read'),
    inviterId: text('inviter_id'),
    status: text('status').default('pending'),
    invitedAt: text('invited_at'),
    accepted: integer('accepted', { mode: 'boolean' }).default(false),
    expiresAt: text('expires_at'),
    role: text('role'),
    metadata: encryptedText('metadata'),
  },
  (table) => [
    index('collaborators_resource_idx').on(table.resourceType, table.resourceId),
    index('collaborators_user_idx').on(table.userId),
  ],
)

export const subscriptions = sqliteTable(
  'subscriptions',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').notNull(),
    tier: text('tier').notNull().default('free'),
    status: text('status').notNull().default('active'),
    referralCode: text('referral_code'),
    metadata: encryptedText('metadata'),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
    currentPeriodEnd: text('current_period_end'),
    plan: text('plan'),
    seats: integer('seats').default(1),
    currentPeriodStart: text('current_period_start'),
  },
  (table) => [index('subscriptions_user_idx').on(table.userId)],
)

export const billingTransactions = sqliteTable(
  'billing_transactions',
  {
    id: text('id').primaryKey(),
    paymentId: text('payment_id').notNull(),
    userId: text('user_id').notNull(),
    plan: text('plan').notNull(),
    amountUsd: text('amount_usd').notNull(),
    status: text('status').default('completed'),
    provider: text('provider').default('crypto'),
    couponId: text('coupon_id'),
    metadata: encryptedText('metadata'),
    createdAt: text('created_at'),
    updatedAt: text('updated_at'),
    amount: real('amount'),
    currency: text('currency'),
  },
  (table) => [index('billing_transactions_user_idx').on(table.userId)],
)

export const userSettings = sqliteTable('user_settings', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull().unique(),
  preferences: encryptedText('preferences'),
  securityFlags: encryptedText('security_flags'),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
  theme: text('theme'),
  currency: text('currency'),
  language: text('language'),
  autoLock: integer('auto_lock').default(0),
  clipboardTimeout: integer('clipboard_timeout').default(30),
  metadata: encryptedText('metadata'),
  locale: text('locale'),
  notifications: encryptedText('notifications'),
  securityPreferences: encryptedText('security_preferences'),
})

export const billingWebhookLogs = sqliteTable('billing_webhook_logs', {
  id: text('id').primaryKey(),
  paymentId: text('payment_id'),
  provider: text('provider').default('blockbee'),
  payload: encryptedText('payload').notNull(),
  headers: encryptedText('headers'),
  status: text('status').default('processed'),
  errorMessage: encryptedText('error_message'),
  metadata: encryptedText('metadata'),
  createdAt: text('created_at'),
})

export const coupons = sqliteTable('coupons', {
  id: text('id').primaryKey(),
  createdBy: text('created_by').notNull(),
  title: encryptedText('title'),
  note: encryptedText('note'),
  targetUserId: text('target_user_id'),
  status: text('status').default('active'),
  discountPercent: integer('discount_percent').default(0),
  discountPercentage: integer('discount_percentage').default(0),
  redemptionLimit: integer('redemption_limit').default(1),
  redemptionCount: integer('redemption_count').default(0),
  seats: integer('seats').default(1),
  expiresAt: text('expires_at'),
  metadata: encryptedText('metadata'),
  createdAt: text('created_at'),
  updatedAt: text('updated_at'),
  code: text('code'),
  maxUses: integer('max_uses').default(100),
  usedCount: integer('used_count').default(0),
  isActive: integer('is_active').default(1),
})

export const sponsorships = sqliteTable('sponsorships', {
  id: text('id').primaryKey(),
  userId: text('user_id'),
  sponsorName: encryptedText('sponsor_name'),
  sponsorUrl: encryptedText('sponsor_url'),
  sponsorEmail: encryptedText('sponsor_email'),
  sponsorMessage: encryptedText('sponsor_message'),
  amount: text('amount').notNull().default('0'),
  currency: text('currency').default('USD'),
  provider: text('provider').default('crypto'),
  tier: text('tier').notNull().default('supporter'),
  status: text('status').default('completed'),
  txHash: encryptedText('tx_hash'),
  isPublic: integer('is_public').default(1),
  isAnonymous: integer('is_anonymous').default(0),
  badgeAward: integer('badge_award').default(0),
  metadata: encryptedText('metadata'),
  createdAt: text('created_at'),
})

export const userBadges = sqliteTable('user_badges', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull(),
  badgeId: text('badge_id').notNull(),
  badgeType: text('badge_type'),
  tier: text('tier'),
  name: text('name').notNull(),
  description: encryptedText('description'),
  icon: text('icon'),
  isPublic: integer('is_public').default(1),
  awardedAt: text('awarded_at'),
  sponsorshipId: text('sponsorship_id'),
  metadata: encryptedText('metadata'),
  badgeName: text('badge_name'),
})

export const verification = sqliteTable(
  'verification',
  {
    id: text('id').primaryKey(),
    identifier: text('identifier').notNull(),
    value: text('value').notNull(),
    expiresAt: integer('expires_at', { mode: 'timestamp' }).notNull(),
    createdAt: integer('created_at', { mode: 'timestamp' }),
    updatedAt: integer('updated_at', { mode: 'timestamp' }),
  },
  (table) => [index('verification_identifier_idx').on(table.identifier)],
)

export const apikey = sqliteTable(
  'apikey',
  {
    id: text('id').primaryKey(),
    name: text('name'),
    start: text('start'),
    prefix: text('prefix'),
    key: text('key').notNull(),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    refillInterval: integer('refill_interval'),
    refillAmount: integer('refill_amount'),
    lastRefillAt: flexibleTimestamp('last_refill_at'),
    enabled: integer('enabled', { mode: 'boolean' }).default(true),
    rateLimitEnabled: integer('rate_limit_enabled', { mode: 'boolean' }).default(false),
    rateLimitTimeWindow: integer('rate_limit_time_window'),
    rateLimitMax: integer('rate_limit_max'),
    requestCount: integer('request_count').default(0),
    remaining: integer('remaining'),
    lastRequest: flexibleTimestamp('last_request'),
    expiresAt: flexibleTimestamp('expires_at'),
    createdAt: flexibleTimestamp('created_at').notNull(),
    updatedAt: flexibleTimestamp('updated_at').notNull(),
    permissions: text('permissions'),
    metadata: text('metadata'),
    category: text('category').default('user_pat'),
    workspaceId: text('workspace_id'),
    isWorkspace: integer('is_workspace', { mode: 'boolean' }).default(false),
    displayInSessions: integer('display_in_sessions', { mode: 'boolean' }).default(false),
    clientName: text('client_name'),
    lastUsedAt: flexibleTimestamp('last_used_at'),
  },
  (table) => [index('apikey_user_idx').on(table.userId)],
)

export const tokenSecurityStates = sqliteTable(
  'token_security_states',
  {
    tokenId: text('token_id').primaryKey(),
    ownerId: text('owner_id').notNull(),
    status: text('status').notNull().default('healthy'),
    riskScore: integer('risk_score').notNull().default(0),
    riskLevel: text('risk_level').notNull().default('low'),
    reason: encryptedText('reason'),
    firstSeenAt: text('first_seen_at'),
    lastSeenAt: text('last_seen_at'),
    lastIp: encryptedText('last_ip'),
    lastUserAgent: encryptedText('last_user_agent'),
    lastPath: encryptedText('last_path'),
    requestCount: integer('request_count').notNull().default(0),
    windowStartedAt: text('window_started_at'),
    windowCount: integer('window_count').notNull().default(0),
    recentIps: encryptedText('recent_ips'),
    indicators: encryptedText('indicators'),
    leakDetectedAt: text('leak_detected_at'),
    restrictedAt: text('restricted_at'),
    revokedAt: text('revoked_at'),
    scopesBeforeRestriction: encryptedText('scopes_before_restriction'),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [
    index('token_security_states_owner_idx').on(table.ownerId),
    index('token_security_states_status_idx').on(table.status),
  ],
)

export const tokenSecurityEvents = sqliteTable(
  'token_security_events',
  {
    id: text('id').primaryKey(),
    ownerId: text('owner_id').notNull(),
    tokenId: text('token_id'),
    tokenName: encryptedText('token_name'),
    tokenPrefix: encryptedText('token_prefix'),
    type: text('type').notNull(),
    severity: text('severity').notNull().default('info'),
    message: encryptedText('message').notNull(),
    path: encryptedText('path'),
    ip: encryptedText('ip'),
    userAgent: encryptedText('user_agent'),
    metadata: encryptedText('metadata'),
    createdAt: text('created_at').notNull(),
  },
  (table) => [
    index('token_security_events_owner_idx').on(table.ownerId, table.createdAt),
    index('token_security_events_token_idx').on(table.tokenId, table.createdAt),
  ],
)

export const passkey = sqliteTable(
  'passkey',
  {
    id: text('id').primaryKey(),
    name: text('name'),
    publicKey: text('public_key').notNull(),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    credentialID: text('credential_id').notNull(),
    counter: integer('counter').notNull(),
    deviceType: text('device_type').notNull(),
    backedUp: integer('backed_up', { mode: 'boolean' }).notNull(),
    transports: text('transports'),
    createdAt: flexibleTimestamp('created_at'),
    aaguid: text('aaguid'),
  },
  (table) => [
    index('passkey_userId_idx').on(table.userId),
    index('passkey_credentialId_idx').on(table.credentialID),
  ],
)

export const twoFactor = sqliteTable('two_factor', {
  id: text('id').primaryKey(),
  secret: text('secret').notNull(),
  backupCodes: text('backup_codes').notNull(),
  userId: text('user_id')
    .notNull()
    .references(() => user.id, { onDelete: 'cascade' }),
  verified: integer('verified', { mode: 'boolean' }).default(true),
  failedVerificationCount: integer('failed_verification_count').default(0),
  lockedUntil: integer('locked_until', { mode: 'timestamp' }),
})

export const tags = sqliteTable(
  'tags',
  {
    id: text('id').primaryKey(),
    name: text('name').notNull(),
    nameLower: text('name_lower').notNull(),
    userId: text('user_id'),
    metadata: encryptedText('metadata'),
    isPublic: integer('is_public', { mode: 'boolean' }).default(false),
    isGuest: integer('is_guest', { mode: 'boolean' }).default(false),
    usageCount: integer('usage_count').default(0),
    isTrash: integer('is_trash', { mode: 'boolean' }).default(false),
    createdAt: text('created_at'),
    tag: text('tag'),
    color: text('color'),
  },
  (table) => [index('tags_user_idx').on(table.userId)],
)

export const threads = sqliteTable('threads', {
  id: text('id').primaryKey(),
  creatorId: text('creator_id').notNull(),
  targetKind: text('target_kind').notNull(),
  targetId: text('target_id').notNull(),
  title: encryptedText('title'),
  isLocked: integer('is_locked', { mode: 'boolean' }).default(false),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
})

export const threadMessages = sqliteTable('thread_messages', {
  id: text('id').primaryKey(),
  threadId: text('thread_id').notNull(),
  senderId: text('sender_id').notNull(),
  senderKind: text('sender_kind').notNull().default('user'),
  content: encryptedText('content').notNull(),
  metadata: encryptedText('metadata'),
  isEncrypted: integer('is_encrypted', { mode: 'boolean' }).notNull().default(false),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
})

export const inboxChannels = sqliteTable('inbox_channels', {
  id: text('id').primaryKey(),
  conversationId: text('conversation_id').notNull(),
  name: encryptedText('name').notNull(),
  slug: text('slug').notNull(),
  kind: text('kind').default('custom'),
  createdBy: text('created_by'),
  position: integer('position').default(0),
  createdAt: text('created_at'),
  updatedAt: text('updated_at'),
})

export const inboxDrafts = sqliteTable(
  'inbox_drafts',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').notNull(),
    conversationId: text('conversation_id').notNull(),
    scope: text('scope').notNull().default('main'),
    content: encryptedText('content').notNull().default(''),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [
    uniqueIndex('inbox_drafts_user_conversation_scope_idx').on(
      table.userId,
      table.conversationId,
      table.scope,
    ),
    index('inbox_drafts_conversation_idx').on(table.conversationId),
  ],
)

export const profiles = sqliteTable(
  'profiles',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').notNull().unique(),
    username: text('username').notNull(),
    displayName: text('display_name'),
    bio: encryptedText('bio'),
    avatar: encryptedText('avatar'),
    avatarUrl: encryptedText('avatar_url'),
    bannerUrl: encryptedText('banner_url'),
    website: encryptedText('website'),
    socialLinks: encryptedText('social_links'),
    publicKey: text('public_key'),
    status: text('status').default('active'),
    preferences: encryptedText('preferences'),
    metadata: encryptedText('metadata'),
    isPublic: integer('is_public', { mode: 'boolean' }).default(true),
    isGuest: integer('is_guest', { mode: 'boolean' }).default(false),
    isAvatar: integer('is_avatar', { mode: 'boolean' }).default(false),
    isContact: integer('is_contact', { mode: 'boolean' }).default(false),
    isOnlineVisible: integer('is_online_visible', { mode: 'boolean' }).default(true),
    createdAt: text('created_at'),
    updatedAt: text('updated_at'),
  },
  (table) => [index('profiles_username_idx').on(table.username)],
)

export const jwks = sqliteTable('jwks', {
  id: text('id').primaryKey(),
  publicKey: text('public_key').notNull(),
  privateKey: text('private_key').notNull(),
  createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull(),
  expiresAt: integer('expires_at', { mode: 'timestamp_ms' }),
  alg: text('alg'),
  crv: text('crv'),
})

export const oauthClient = sqliteTable(
  'oauth_client',
  {
    id: text('id').primaryKey(),
    clientId: text('client_id').notNull().unique(),
    clientSecret: text('client_secret'),
    clientDiscoveryId: text('client_discovery_id'),
    disabled: integer('disabled', { mode: 'boolean' }).default(false),
    skipConsent: integer('skip_consent', { mode: 'boolean' }),
    enableEndSession: integer('enable_end_session', { mode: 'boolean' }),
    subjectType: text('subject_type'),
    scopes: text('scopes', { mode: 'json' }),
    clientCredentialsScopes: text('client_credentials_scopes', { mode: 'json' }),
    userId: text('user_id').references(() => user.id, { onDelete: 'cascade' }),
    createdAt: integer('created_at', { mode: 'timestamp_ms' }),
    updatedAt: integer('updated_at', { mode: 'timestamp_ms' }),
    name: text('name'),
    uri: text('uri'),
    icon: text('icon'),
    contacts: text('contacts', { mode: 'json' }),
    tos: text('tos'),
    policy: text('policy'),
    softwareId: text('software_id'),
    softwareVersion: text('software_version'),
    softwareStatement: text('software_statement'),
    redirectUris: text('redirect_uris', { mode: 'json' }).notNull(),
    postLogoutRedirectUris: text('post_logout_redirect_uris', { mode: 'json' }),
    backchannelLogoutUri: text('backchannel_logout_uri'),
    backchannelLogoutSessionRequired: integer('backchannel_logout_session_required', {
      mode: 'boolean',
    }),
    tokenEndpointAuthMethod: text('token_endpoint_auth_method'),
    applicationType: text('application_type'),
    jwks: text('jwks'),
    jwksUri: text('jwks_uri'),
    grantTypes: text('grant_types', { mode: 'json' }),
    responseTypes: text('response_types', { mode: 'json' }),
    requirePKCE: integer('require_pkce', { mode: 'boolean' }),
    dpopBoundAccessTokens: integer('dpop_bound_access_tokens', { mode: 'boolean' }).default(false),
    referenceId: text('reference_id'),
    metadata: text('metadata', { mode: 'json' }),
  },
  (table) => [index('oauthClient_userId_idx').on(table.userId)],
)

export const oauthResource = sqliteTable('oauth_resource', {
  id: text('id').primaryKey(),
  identifier: text('identifier').notNull().unique(),
  name: text('name').notNull(),
  accessTokenTtl: integer('access_token_ttl'),
  refreshTokenTtl: integer('refresh_token_ttl'),
  signingAlgorithm: text('signing_algorithm'),
  signingKeyId: text('signing_key_id'),
  allowedScopes: text('allowed_scopes', { mode: 'json' }),
  customClaims: text('custom_claims', { mode: 'json' }),
  dpopBoundAccessTokensRequired: integer('dpop_bound_access_tokens_required', {
    mode: 'boolean',
  }).default(false),
  disabled: integer('disabled', { mode: 'boolean' }).default(false),
  createdAt: integer('created_at', { mode: 'timestamp_ms' }),
  updatedAt: integer('updated_at', { mode: 'timestamp_ms' }),
  policyVersion: integer('policy_version').default(1),
  metadata: text('metadata', { mode: 'json' }),
})

export const oauthClientResource = sqliteTable(
  'oauth_client_resource',
  {
    id: text('id').primaryKey(),
    clientId: text('client_id')
      .notNull()
      .references(() => oauthClient.clientId, { onDelete: 'cascade' }),
    resourceId: text('resource_id')
      .notNull()
      .references(() => oauthResource.identifier, { onDelete: 'cascade' }),
    metadata: text('metadata', { mode: 'json' }),
    createdAt: integer('created_at', { mode: 'timestamp_ms' }),
  },
  (table) => [
    uniqueIndex('oauthClientResource_clientId_resourceId_uidx').on(
      table.clientId,
      table.resourceId,
    ),
    index('oauthClientResource_clientId_idx').on(table.clientId),
    index('oauthClientResource_resourceId_idx').on(table.resourceId),
  ],
)

export const oauthRefreshToken = sqliteTable(
  'oauth_refresh_token',
  {
    id: text('id').primaryKey(),
    token: text('token').notNull().unique(),
    clientId: text('client_id')
      .notNull()
      .references(() => oauthClient.clientId, { onDelete: 'cascade' }),
    sessionId: text('session_id').references(() => session.id, { onDelete: 'set null' }),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    referenceId: text('reference_id'),
    authorizationCodeId: text('authorization_code_id'),
    resources: text('resources', { mode: 'json' }),
    requestedUserInfoClaims: text('requested_user_info_claims', { mode: 'json' }),
    expiresAt: integer('expires_at', { mode: 'timestamp_ms' }),
    createdAt: integer('created_at', { mode: 'timestamp_ms' }),
    revoked: integer('revoked', { mode: 'timestamp_ms' }),
    rotatedAt: integer('rotated_at', { mode: 'timestamp_ms' }),
    rotationReplayResponse: text('rotation_replay_response'),
    rotationReplayExpiresAt: integer('rotation_replay_expires_at', { mode: 'timestamp_ms' }),
    authTime: integer('auth_time', { mode: 'timestamp_ms' }),
    confirmation: text('confirmation', { mode: 'json' }),
    scopes: text('scopes', { mode: 'json' }).notNull(),
  },
  (table) => [
    index('oauthRefreshToken_clientId_idx').on(table.clientId),
    index('oauthRefreshToken_sessionId_idx').on(table.sessionId),
    index('oauthRefreshToken_userId_idx').on(table.userId),
    index('oauthRefreshToken_authorizationCodeId_idx').on(table.authorizationCodeId),
  ],
)

export const oauthAccessToken = sqliteTable(
  'oauth_access_token',
  {
    id: text('id').primaryKey(),
    token: text('token').unique(),
    clientId: text('client_id')
      .notNull()
      .references(() => oauthClient.clientId, { onDelete: 'cascade' }),
    sessionId: text('session_id').references(() => session.id, { onDelete: 'set null' }),
    userId: text('user_id').references(() => user.id, { onDelete: 'cascade' }),
    referenceId: text('reference_id'),
    authorizationCodeId: text('authorization_code_id'),
    resources: text('resources', { mode: 'json' }),
    requestedUserInfoClaims: text('requested_user_info_claims', { mode: 'json' }),
    refreshId: text('refresh_id').references(() => oauthRefreshToken.id, { onDelete: 'cascade' }),
    expiresAt: integer('expires_at', { mode: 'timestamp_ms' }),
    createdAt: integer('created_at', { mode: 'timestamp_ms' }),
    revoked: integer('revoked', { mode: 'timestamp_ms' }),
    confirmation: text('confirmation', { mode: 'json' }),
    scopes: text('scopes', { mode: 'json' }).notNull(),
  },
  (table) => [
    index('oauthAccessToken_clientId_idx').on(table.clientId),
    index('oauthAccessToken_sessionId_idx').on(table.sessionId),
    index('oauthAccessToken_userId_idx').on(table.userId),
    index('oauthAccessToken_authorizationCodeId_idx').on(table.authorizationCodeId),
    index('oauthAccessToken_refreshId_idx').on(table.refreshId),
  ],
)

export const oauthConsent = sqliteTable(
  'oauth_consent',
  {
    id: text('id').primaryKey(),
    clientId: text('client_id')
      .notNull()
      .references(() => oauthClient.clientId, { onDelete: 'cascade' }),
    userId: text('user_id').references(() => user.id, { onDelete: 'cascade' }),
    referenceId: text('reference_id'),
    resources: text('resources', { mode: 'json' }),
    requestedUserInfoClaims: text('requested_user_info_claims', { mode: 'json' }),
    scopes: text('scopes', { mode: 'json' }).notNull(),
    createdAt: integer('created_at', { mode: 'timestamp_ms' }),
    updatedAt: integer('updated_at', { mode: 'timestamp_ms' }),
  },
  (table) => [
    index('oauthConsent_clientId_idx').on(table.clientId),
    index('oauthConsent_userId_idx').on(table.userId),
  ],
)

export const oauthWorkspaceGrant = sqliteTable(
  'oauth_workspace_grant',
  {
    id: text('id').primaryKey(),
    clientId: text('client_id')
      .notNull()
      .references(() => oauthClient.clientId, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    accessMode: text('access_mode').notNull().default('all'),
    workspaceIds: text('workspace_ids', { mode: 'json' }).notNull(),
    createdWorkspaceIds: text('created_workspace_ids', { mode: 'json' }).notNull(),
    canCreateWorkspaces: integer('can_create_workspaces', { mode: 'boolean' })
      .notNull()
      .default(true),
    createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull(),
    updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).notNull(),
  },
  (table) => [
    uniqueIndex('oauthWorkspaceGrant_clientId_userId_uidx').on(table.clientId, table.userId),
    index('oauthWorkspaceGrant_userId_idx').on(table.userId),
  ],
)

export const oauthClientAssertion = sqliteTable('oauth_client_assertion', {
  id: text('id').primaryKey(),
  expiresAt: integer('expires_at', { mode: 'timestamp_ms' }).notNull(),
})

export const telegramConnections = sqliteTable('telegram_connections', {
  id: text('id').primaryKey(),
  pairCode: text('pair_code'),
  tgChatId: text('tg_chat_id'),
  tgUsername: text('tg_username'),
  isVerified: integer('is_verified', { mode: 'boolean' }).notNull().default(false),
  createdAt: text('created_at'),
})

export const discordConnections = sqliteTable('discord_connections', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull(),
  discordName: encryptedText('discord_name'),
  activeWorkspaceId: text('active_workspace_id'),
  activeWorkspaceName: encryptedText('active_workspace_name'),
  createdAt: text('created_at'),
  updatedAt: text('updated_at'),
})

export const convenienceSettings = sqliteTable('convenience_settings', {
  userId: text('user_id').primaryKey(),
  enabled: integer('enabled', { mode: 'boolean' }).notNull().default(true),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
})

export const sealRoots = sqliteTable(
  'seal_roots',
  {
    id: text('id').primaryKey(),
    version: integer('version').notNull(),
    sealedRoot: text('sealed_root').notNull(),
    envFingerprint: text('env_fingerprint').notNull(),
    status: text('status').notNull().default('active'),
    origin: text('origin').notNull().default('generated'),
    createdAt: text('created_at').notNull(),
    rotatedAt: text('rotated_at'),
  },
  (table) => [
    uniqueIndex('idx_seal_roots_version').on(table.version),
    index('idx_seal_roots_status').on(table.status),
  ],
)

export const userSealKeys = sqliteTable('user_seal_keys', {
  userId: text('user_id').primaryKey(),
  encryptedSealKey: text('encrypted_seal_key').notNull(),
  rootVersion: integer('root_version').notNull(),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
})

export const managedKeySeals = sqliteTable('managed_key_seals', {
  userId: text('user_id').primaryKey(),
  keychainId: text('keychain_id').notNull(),
  encryptedPassword: text('encrypted_password').notNull(),
  encryptedMek: text('encrypted_mek'),
  rootVersion: integer('root_version').notNull(),
  createdAt: text('created_at').notNull(),
  rotatedAt: text('rotated_at'),
  lastUsedAt: text('last_used_at'),
})

export const userConvenienceSessions = sqliteTable('user_convenience_sessions', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull(),
  deviceId: text('device_id'),
  publicKey: text('public_key'),
  expiresAt: text('expires_at'),
  createdAt: text('created_at').notNull(),
  lastUsedAt: text('last_used_at'),
})

export const apiKeys = sqliteTable(
  'api_keys',
  {
    id: text('id').primaryKey(),
    configId: text('config_id').notNull().default('default'),
    name: text('name'),
    start: text('start'),
    prefix: text('prefix'),
    key: text('key').notNull(),
    referenceId: text('reference_id').notNull(),
    refillInterval: integer('refill_interval'),
    refillAmount: integer('refill_amount'),
    lastRefillAt: flexibleTimestamp('last_refill_at'),
    enabled: integer('enabled', { mode: 'boolean' }).default(true),
    rateLimitEnabled: integer('rate_limit_enabled', { mode: 'boolean' }).default(true),
    rateLimitTimeWindow: integer('rate_limit_time_window'),
    rateLimitMax: integer('rate_limit_max'),
    requestCount: integer('request_count').default(0),
    remaining: integer('remaining'),
    lastRequest: flexibleTimestamp('last_request'),
    expiresAt: flexibleTimestamp('expires_at'),
    createdAt: flexibleTimestamp('created_at').notNull(),
    updatedAt: flexibleTimestamp('updated_at').notNull(),
    permissions: text('permissions'),
    metadata: text('metadata'),
  },
  (table) => [
    index('api_keys_reference_idx').on(table.referenceId),
    index('api_keys_key_idx').on(table.key),
    index('api_keys_config_idx').on(table.configId),
  ],
)

export const tokenGrants = sqliteTable(
  'token_grants',
  {
    id: text('id').primaryKey(),
    tokenId: text('token_id')
      .notNull()
      .references(() => apiKeys.id, { onDelete: 'cascade' }),
    ownerId: text('owner_id').notNull(),
    resourceType: text('resource_type').notNull(),
    resourceId: text('resource_id').notNull(),
    resources: text('resources'),
    permission: text('permission').notNull().default('viewer'),
    createdBy: text('created_by').notNull(),
    createdAt: text('created_at').notNull(),
    expiresAt: text('expires_at'),
    revokedAt: text('revoked_at'),
  },
  (table) => [
    uniqueIndex('token_grants_token_idx').on(table.tokenId),
    index('token_grants_owner_idx').on(table.ownerId),
    index('token_grants_resource_idx').on(table.resourceType, table.resourceId),
  ],
)

export const realtimeEvents = sqliteTable(
  'realtime_events',
  {
    seq: integer('seq').primaryKey({ autoIncrement: true }),
    userId: text('user_id'),
    kind: text('kind').notNull(),
    rowId: text('row_id').notNull().default(''),
    action: text('action').notNull().default('update'),
    workspaceId: text('workspace_id'),
    tableId: text('table_id'),
    payload: encryptedText('payload'),
    createdAt: integer('created_at').notNull(),
  },
  (table) => [
    index('realtime_events_user_seq_idx').on(table.userId, table.seq),
    index('realtime_events_workspace_seq_idx').on(table.workspaceId, table.seq),
    index('realtime_events_created_idx').on(table.createdAt),
  ],
)

export const atRestBackfillState = sqliteTable('at_rest_backfill_state', {
  id: text('id').primaryKey(),
  completedAt: text('completed_at'),
  updatedAt: text('updated_at').notNull(),
})

export const schemaVersions = sqliteTable('kylrix_schema_versions', {
  key: text('key').primaryKey(),
  version: integer('version').notNull(),
  updatedAt: text('updated_at').notNull(),
})

export const adminEmailTemplates = sqliteTable(
  'admin_email_templates',
  {
    id: text('id').primaryKey(),
    name: text('name').notNull(),
    description: text('description').notNull().default(''),
    subject: text('subject').notNull(),
    previewText: text('preview_text').notNull().default(''),
    fromName: text('from_name').notNull().default(''),
    fromEmail: text('from_email').notNull().default(''),
    replyToEmail: text('reply_to_email').notNull().default(''),
    body: text('body').notNull(),
    category: text('category').notNull().default('announcement'),
    isSeeded: integer('is_seeded', { mode: 'boolean' }).notNull().default(false),
    loopsCampaignId: text('loops_campaign_id'),
    loopsEmailMessageId: text('loops_email_message_id'),
    loopsCampaignUrl: text('loops_campaign_url'),
    loopsRevisionId: text('loops_revision_id'),
    loopsSyncedAt: text('loops_synced_at'),
    createdBy: text('created_by'),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [
    index('idx_admin_email_templates_updated').on(table.updatedAt),
    index('idx_admin_email_templates_campaign').on(table.loopsCampaignId),
  ],
)

export const adminEmailSettings = sqliteTable('admin_email_settings', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
  updatedAt: text('updated_at').notNull(),
})


export const feedItems = sqliteTable(
  'feed_items',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').notNull(),
    actorKind: text('actor_kind').notNull().default('user'),
    actorId: text('actor_id'),
    actorName: text('actor_name'),
    actorHandle: text('actor_handle'),
    actorAvatarUrl: text('actor_avatar_url'),
    title: encryptedText('title').notNull().default(''),
    body: encryptedText('body').notNull().default(''),
    summary: encryptedText('summary'),
    category: text('category').notNull().default('update'),
    sourceKind: text('source_kind'),
    sourceId: text('source_id'),
    href: text('href'),
    coverColor: text('cover_color'),
    format: text('format').notNull().default('markdown'),
    metadata: encryptedText('metadata'),
    status: text('status').notNull().default('published'),
    isPublished: integer('is_published', { mode: 'boolean' }).notNull().default(true),
    isPinned: integer('is_pinned', { mode: 'boolean' }).notNull().default(false),
    isFeatured: integer('is_featured', { mode: 'boolean' }).notNull().default(false),
    isDeleted: integer('is_deleted', { mode: 'boolean' }).notNull().default(false),
    publishedAt: text('published_at'),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [
    index('feed_items_user_published_idx').on(table.userId, table.isPublished, table.publishedAt),
    index('feed_items_published_idx').on(table.isPublished, table.publishedAt),
    index('feed_items_source_idx').on(table.sourceKind, table.sourceId),
  ],
)

export const feedItemObjects = sqliteTable(
  'feed_item_objects',
  {
    id: text('id').primaryKey(),
    feedItemId: text('feed_item_id').notNull(),
    entityKind: text('entity_kind').notNull(),
    entityId: text('entity_id').notNull(),
    title: text('title').notNull().default(''),
    summary: encryptedText('summary'),
    href: text('href'),
    imageUrl: text('image_url'),
    position: integer('position').notNull().default(0),
    metadata: encryptedText('metadata'),
    createdAt: text('created_at').notNull(),
  },
  (table) => [
    index('feed_item_objects_item_idx').on(table.feedItemId, table.position),
  ],
)

export const articleChapters = sqliteTable(
  'article_chapters',
  {
    id: text('id').primaryKey(),
    articleId: text('article_id').notNull(),
    chapterId: text('chapter_id').notNull(),
    userId: text('user_id').notNull(),
    position: integer('position').notNull().default(0),
    label: text('label'),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [
    index('article_chapters_article_idx').on(table.articleId, table.position),
  ],
)

export const feedLikes = sqliteTable(
  'feed_likes',
  {
    id: text('id').primaryKey(),
    feedItemId: text('feed_item_id').notNull(),
    userId: text('user_id').notNull(),
    createdAt: text('created_at').notNull(),
  },
  (table) => [
    uniqueIndex('feed_likes_unique_idx').on(table.feedItemId, table.userId),
    index('feed_likes_user_idx').on(table.userId),
  ],
)

export const feedSaves = sqliteTable(
  'feed_saves',
  {
    id: text('id').primaryKey(),
    feedItemId: text('feed_item_id').notNull(),
    userId: text('user_id').notNull(),
    createdAt: text('created_at').notNull(),
  },
  (table) => [
    uniqueIndex('feed_saves_unique_idx').on(table.feedItemId, table.userId),
    index('feed_saves_user_idx').on(table.userId),
  ],
)

export const feedComments = sqliteTable(
  'feed_comments',
  {
    id: text('id').primaryKey(),
    feedItemId: text('feed_item_id').notNull(),
    userId: text('user_id').notNull(),
    body: encryptedText('body').notNull().default(''),
    isDeleted: integer('is_deleted', { mode: 'boolean' }).notNull().default(false),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [
    index('feed_comments_item_idx').on(table.feedItemId, table.createdAt),
  ],
)

export const feedReposts = sqliteTable(
  'feed_reposts',
  {
    id: text('id').primaryKey(),
    feedItemId: text('feed_item_id').notNull(),
    userId: text('user_id').notNull(),
    repostItemId: text('repost_item_id'),
    repostKind: text('repost_kind').notNull().default('repost'),
    createdAt: text('created_at').notNull(),
  },
  (table) => [
    uniqueIndex('feed_reposts_unique_idx').on(table.feedItemId, table.userId),
    index('feed_reposts_user_idx').on(table.userId),
  ],
)

export const harnesses = sqliteTable(
  'harnesses',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').notNull(),
    name: text('name').notNull(),
    version: text('version').notNull().default(''),
    instanceId: text('instance_id').notNull().default('default'),
    machineId: text('machine_id').notNull().default(''),
    machineLabel: text('machine_label').notNull().default(''),
    platform: text('platform').notNull().default(''),
    status: text('status').notNull().default('online'),
    metadata: text('metadata'),
    firstSeenAt: text('first_seen_at').notNull(),
    lastSeenAt: text('last_seen_at').notNull(),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [
    uniqueIndex('harnesses_identity_idx').on(
      table.userId,
      table.name,
      table.instanceId,
      table.machineId,
    ),
    index('harnesses_user_last_seen_idx').on(table.userId, table.lastSeenAt),
  ],
)

export const agentDriverClaims = sqliteTable(
  'agent_driver_claims',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').notNull(),
    harnessId: text('harness_id').notNull(),
    targetType: text('target_type').notNull().default('agent'),
    targetId: text('target_id').notNull(),
    mode: text('mode').notNull().default('shared'),
    status: text('status').notNull().default('active'),
    leaseExpiresAt: text('lease_expires_at').notNull(),
    lastHeartbeatAt: text('last_heartbeat_at').notNull(),
    releasedAt: text('released_at'),
    metadata: text('metadata'),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [
    uniqueIndex('agent_driver_claims_identity_idx').on(
      table.userId,
      table.harnessId,
      table.targetType,
      table.targetId,
    ),
    index('agent_driver_claims_target_idx').on(
      table.userId,
      table.targetType,
      table.targetId,
      table.status,
    ),
    index('agent_driver_claims_expiry_idx').on(table.status, table.leaseExpiresAt),
  ],
)

export const agentInstructors = sqliteTable(
  'agent_instructors',
  {
    id: text('id').primaryKey(),
    ownerUserId: text('owner_user_id').notNull(),
    targetType: text('target_type').notNull().default('account'),
    targetId: text('target_id').notNull(),
    principalKind: text('principal_kind').notNull().default('user'),
    principalId: text('principal_id').notNull(),
    label: text('label'),
    permission: text('permission').notNull().default('instruct'),
    status: text('status').notNull().default('active'),
    grantedBy: text('granted_by').notNull(),
    expiresAt: text('expires_at'),
    metadata: text('metadata'),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
    revokedAt: text('revoked_at'),
  },
  (table) => [
    uniqueIndex('agent_instructors_identity_idx').on(
      table.ownerUserId,
      table.targetType,
      table.targetId,
      table.principalKind,
      table.principalId,
    ),
    index('agent_instructors_lookup_idx').on(
      table.ownerUserId,
      table.targetType,
      table.targetId,
      table.status,
    ),
  ],
)
