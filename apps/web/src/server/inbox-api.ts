import type { JsonObject } from '../lib/json-value'
import { InboxError } from './inbox-errors'
import { decryptInboxContent } from '../lib/inbox-crypto'
import type { BearerAuth } from './pats'
import { resolveManagedMek } from './seal-keys'
import {
  oauthActorAllowedWorkspaceIds,
  oauthActorAllowsWorkspace,
} from './oauth-workspace-grants.server'
import type {
  InboxChannel,
  InboxConversation,
  InboxMessage,
  InboxThread,
  InboxThreadMessage,
} from '../lib/inbox'
import {
  createInboxChannel,
  createInboxConversation,
  createInboxThread,
  deleteInboxChannel,
  deleteInboxConversation,
  ensureWorkspaceInbox,
  getInboxConversation,
  getInboxThread,
  listInboxChannels,
  listInboxConversations,
  listInboxMessages,
  listInboxThreadMessages,
  listInboxThreads,
  markInboxRead,
  renameInboxChannel,
  resolveInboxMessageConversationId,
  sendChatMessageCore,
  upsertInboxThreadMessage,
} from './inbox.server'
import {
  changeAgentOwnership,
  deleteAgentContext,
  deleteAgentIdentity,
  deleteAgentMemory,
  getAgentIdentity,
  grantAgentPermission,
  listAgentContexts,
  listAgentIdentities,
  listAgentMemories,
  listAgentOwnershipEvents,
  listAgentPermissions,
  mintAgentIdentity,
  revokeAgentPermission,
  rotateAgentKeychain,
  setAgentContext,
  setAgentMemory,
  unlockAgentKeychain,
  updateAgentIdentity,
  upgradeAgentToStandalone,
} from './agent-identity.server'

function str(value: unknown, max = 20_000): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : ''
}

function optionalStr(value: unknown, max = 200): string | null {
  const text = str(value, max)
  return text || null
}

function bool(value: unknown, fallback = false): boolean {
  if (typeof value === 'boolean') return value
  if (value === 'true' || value === 1) return true
  if (value === 'false' || value === 0) return false
  return fallback
}

function numberValue(value: unknown): number | undefined {
  const parsed = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(parsed) && parsed > 0 ? parsed : undefined
}

function authAgentId(auth: BearerAuth): string | null {
  return auth.agentId ?? null
}

function authHarnessId(auth: BearerAuth): string | null {
  return auth.harness?.id ?? null
}

function isAgentContext(auth: BearerAuth): boolean {
  return Boolean(auth.agentId || auth.harness)
}

const INBOX_CIPHER_PREFIX = 'inbox-aes-gcm:'

type InboxDecoder = (
  content: string | null | undefined,
  aad: string,
) => Promise<{ content: string; decrypted: boolean }>

function createInboxDecoder(userId: string): InboxDecoder {
  let mekPromise: Promise<Uint8Array<ArrayBuffer> | null> | null = null
  const loadMek = async (): Promise<Uint8Array<ArrayBuffer> | null> => {
    try {
      const resolved = await resolveManagedMek(userId)
      return resolved ? Uint8Array.from(resolved.mek) : null
    } catch {
      return null
    }
  }
  return async (content, aad) => {
    const raw = content ?? ''
    if (!raw.startsWith(INBOX_CIPHER_PREFIX)) return { content: raw, decrypted: false }
    if (!mekPromise) mekPromise = loadMek()
    const mek = await mekPromise
    if (!mek) return { content: raw, decrypted: false }
    const decoded = await decryptInboxContent(raw, mek, aad)
    return decoded === null
      ? { content: raw, decrypted: false }
      : { content: decoded, decrypted: true }
  }
}

async function conversationView(row: InboxConversation, decode: InboxDecoder) {
  const preview = await decode(row.lastMessageText, `kylrix-inbox:${row.id}`)
  return {
    ...row,
    title: row.name,
    lastMessageText: preview.content || null,
    lastMessage: preview.content,
  }
}

function assertInboxScopeAllowed(auth: BearerAuth, workspaceId: string | null | undefined) {
  if (oauthActorAllowsWorkspace(auth, workspaceId ?? auth.userId)) return
  throw new InboxError(
    403,
    'This OAuth client is not allowed to access that conversation workspace',
    'workspace_not_allowed',
  )
}

async function assertConversationGrant(auth: BearerAuth, conversationId: string) {
  const conversation = await getInboxConversation(auth.userId, conversationId, {
    authAgentId: authAgentId(auth),
    harnessId: authHarnessId(auth),
  })
  assertInboxScopeAllowed(auth, conversation.workspaceId)
  return conversation
}

async function assertThreadGrant(auth: BearerAuth, threadId: string) {
  const thread = await getInboxThread(auth.userId, threadId, {
    authAgentId: authAgentId(auth),
    harnessId: authHarnessId(auth),
  })
  await assertConversationGrant(auth, thread.conversationId)
  return thread
}

type ParticipantInput = { id: string; kind?: 'user' | 'agent' }

function parseParticipants(raw: unknown): ParticipantInput[] | null {
  if (!Array.isArray(raw)) return null
  const list: ParticipantInput[] = []
  for (const entry of raw) {
    if (typeof entry === 'string' && entry.trim()) {
      list.push({ id: entry.trim() })
      continue
    }
    if (entry && typeof entry === 'object') {
      const record = entry as Record<string, unknown>
      const id = optionalStr(record.id ?? record.userId ?? record.agentId, 200)
      if (!id) continue
      const kindRaw = str(record.kind ?? record.type, 20).toLowerCase()
      list.push({
        id,
        kind: kindRaw === 'agent' ? 'agent' : kindRaw === 'user' ? 'user' : undefined,
      })
    }
  }
  return list.length > 0 ? list : null
}

async function messageView(row: InboxMessage, userId: string, decode: InboxDecoder) {
  const decoded = await decode(row.content, `kylrix-inbox:${row.conversationId}`)
  return {
    ...row,
    ...(decoded.decrypted ? { content: decoded.content, isEncrypted: false } : {}),
    mine: row.senderId === userId,
  }
}

async function threadMessageView(row: InboxThreadMessage, userId: string, decode: InboxDecoder) {
  const decoded = await decode(row.content, `kylrix-inbox-thread:${row.threadId}`)
  return {
    ...row,
    ...(decoded.decrypted ? { content: decoded.content, isEncrypted: false } : {}),
    mine: row.senderId === userId,
  }
}

export async function inboxApiEnsureWorkspaceInbox(auth: BearerAuth, body: Record<string, unknown>) {
  if (isAgentContext(auth)) {
    throw new InboxError(403, 'Agent and harness contexts cannot access shared workspace inboxes', 'workspace_inbox_forbidden')
  }
  const workspaceId = optionalStr(body.workspaceId ?? body.projectId, 200)
  assertInboxScopeAllowed(auth, workspaceId || null)
  const conversation = await ensureWorkspaceInbox(auth.userId, {
    workspaceId,
    workspaceName: optionalStr(body.workspaceName ?? body.name, 120),
  })
  return conversationView(conversation, createInboxDecoder(auth.userId))
}

export async function inboxApiListConversations(
  auth: BearerAuth,
  opts: { limit?: number } = {},
) {
  const allowed = oauthActorAllowedWorkspaceIds(auth)
  const rows = await listInboxConversations(auth.userId, {
    limit: numberValue(opts.limit),
    authAgentId: authAgentId(auth), harnessId: authHarnessId(auth),
    allowedWorkspaceIds: allowed,
    allowPersonal: !allowed || allowed.has(auth.userId),
  })
  const decode = createInboxDecoder(auth.userId)
  return Promise.all(
    rows
      .filter((row) => oauthActorAllowsWorkspace(auth, row.workspaceId ?? auth.userId))
      .map((row) => conversationView(row, decode)),
  )
}

export async function inboxApiGetConversation(auth: BearerAuth, conversationId: string) {
  const row = await assertConversationGrant(auth, conversationId)
  return conversationView(row, createInboxDecoder(auth.userId))
}

export async function inboxApiCreateConversation(auth: BearerAuth, body: Record<string, unknown>) {
  const conversationId = optionalStr(body.conversationId, 200)
  if (conversationId) {
    const initial = str(body.initialMessage ?? body.message ?? body.content, 20_000)
    const sent = initial
      ? await inboxApiSendMessage(auth, conversationId, { ...body, content: initial })
      : null
    return { ...(await inboxApiGetConversation(auth, conversationId)), conversationId, sent }
  }

  const inboxTypeHint = optionalStr(body.inboxType, 40)?.toLowerCase()
  if (inboxTypeHint === 'workspace' || inboxTypeHint === 'personal') {
    return inboxApiEnsureWorkspaceInbox(auth, body)
  }
  if (optionalStr(body.workspaceId, 200) && !optionalStr(body.participantId, 200) && !parseParticipants(body.participants)) {
    return inboxApiEnsureWorkspaceInbox(auth, body)
  }

  if (!oauthActorAllowsWorkspace(auth, auth.userId)) {
    throw new InboxError(
      403,
      'This OAuth client is not allowed to access personal conversations',
      'workspace_not_allowed',
    )
  }
  const participants = parseParticipants(body.participants)
  const participantId =
    optionalStr(body.participantId ?? body.recipientId ?? body.userId, 200) ?? participants?.[0]?.id ?? null
  const typeInput = optionalStr(body.type, 30)?.toLowerCase()
  const inboxType = inboxTypeHint ?? (typeInput === 'group' ? 'group' : null)
  const conversation = await createInboxConversation(auth.userId, {
    id: optionalStr(body.id, 120),
    type: typeInput === 'group' || inboxType === 'group' ? 'group' : 'direct',
    inboxType,
    name: optionalStr(body.name ?? body.title, 120),
    participants,
    participantId,
    asAgentId: optionalStr(body.asAgentId, 200),
    authAgentId: authAgentId(auth), harnessId: authHarnessId(auth),
  })
  const initial = str(body.initialMessage ?? body.message ?? body.content, 20_000)
  const sent = initial
    ? await inboxApiSendMessage(auth, conversation.id, { ...body, content: initial })
    : null
  return {
    ...(await conversationView(conversation, createInboxDecoder(auth.userId))),
    conversationId: conversation.id,
    sent,
  }
}

export async function inboxApiDeleteConversation(auth: BearerAuth, conversationId: string) {
  await assertConversationGrant(auth, conversationId)
  return deleteInboxConversation(auth.userId, conversationId, {
    authAgentId: authAgentId(auth), harnessId: authHarnessId(auth),
  })
}

export async function inboxApiMarkRead(auth: BearerAuth, conversationId: string) {
  await assertConversationGrant(auth, conversationId)
  return markInboxRead(auth.userId, conversationId, {
    authAgentId: authAgentId(auth), harnessId: authHarnessId(auth),
  })
}

export async function inboxApiListMessages(
  auth: BearerAuth,
  conversationId: string,
  opts: {
    channelId?: string | null
    before?: string | null
    limit?: number
    asAgentId?: string | null
  } = {},
) {
  await assertConversationGrant(auth, conversationId)
  const rows = await listInboxMessages(auth.userId, conversationId, {
    channelId: opts.channelId === undefined ? undefined : optionalStr(opts.channelId, 200),
    before: optionalStr(opts.before, 100),
    limit: numberValue(opts.limit),
    asAgentId: optionalStr(opts.asAgentId, 200),
    authAgentId: authAgentId(auth), harnessId: authHarnessId(auth),
  })
  const decode = createInboxDecoder(auth.userId)
  return Promise.all(rows.map((row) => messageView(row, auth.userId, decode)))
}

export async function inboxApiSendMessage(
  auth: BearerAuth,
  conversationId: string,
  body: Record<string, unknown>,
) {
  const content = str(body.content ?? body.text ?? body.message, 20_000)
  if (!content) throw new Error('Write a message first')
  await assertConversationGrant(auth, conversationId)
  const asAgentId = optionalStr(body.asAgentId, 200) ?? authAgentId(auth) ?? undefined
  const row = await sendChatMessageCore(
    auth.userId,
    conversationId,
    content,
    '',
    optionalStr(body.channelId ?? body.channel, 200),
    {
      id: optionalStr(body.id, 120),
      isEncrypted: bool(body.isEncrypted),
      asAgentId: asAgentId ?? null,
      authAgentId: authAgentId(auth), harnessId: authHarnessId(auth),
      replyToMessageId: optionalStr(
        body.replyToMessageId ?? body.replyToId ?? body.replyTo ?? body.reply_to,
        200,
      ),
    },
  )
  return messageView(row, auth.userId, createInboxDecoder(auth.userId))
}

export async function inboxApiListChannels(auth: BearerAuth, conversationId: string) {
  await assertConversationGrant(auth, conversationId)
  return listInboxChannels(auth.userId, conversationId, {
    authAgentId: authAgentId(auth), harnessId: authHarnessId(auth),
  })
}

export async function inboxApiCreateChannel(
  auth: BearerAuth,
  conversationId: string,
  body: Record<string, unknown>,
): Promise<InboxChannel> {
  await assertConversationGrant(auth, conversationId)
  return createInboxChannel(auth.userId, {
    id: optionalStr(body.id, 120),
    conversationId,
    name: str(body.name, 60),
    slug: optionalStr(body.slug, 60),
    kind: optionalStr(body.kind, 30),
    asAgentId: optionalStr(body.asAgentId, 200),
    authAgentId: authAgentId(auth), harnessId: authHarnessId(auth),
  })
}

export async function inboxApiRenameChannel(
  auth: BearerAuth,
  conversationId: string,
  channelId: string,
  body: Record<string, unknown>,
): Promise<InboxChannel> {
  await assertConversationGrant(auth, conversationId)
  return renameInboxChannel(auth.userId, {
    conversationId,
    channelId,
    name: str(body.name, 60),
    asAgentId: optionalStr(body.asAgentId, 200),
    authAgentId: authAgentId(auth), harnessId: authHarnessId(auth),
  })
}

export async function inboxApiDeleteChannel(
  auth: BearerAuth,
  conversationId: string,
  channelId: string,
) {
  await assertConversationGrant(auth, conversationId)
  return deleteInboxChannel(auth.userId, {
    conversationId,
    channelId,
    authAgentId: authAgentId(auth), harnessId: authHarnessId(auth),
  })
}

export async function inboxApiListThreads(auth: BearerAuth, conversationId: string) {
  await assertConversationGrant(auth, conversationId)
  return listInboxThreads(auth.userId, conversationId, {
    authAgentId: authAgentId(auth), harnessId: authHarnessId(auth),
  })
}

export async function inboxApiGetThread(auth: BearerAuth, threadId: string): Promise<InboxThread> {
  return assertThreadGrant(auth, threadId)
}

export async function inboxApiCreateThread(auth: BearerAuth, body: Record<string, unknown>) {
  const messageId = optionalStr(body.messageId ?? body.targetId, 200)
  if (!messageId) throw new Error('messageId is required')
  const conversationId = await resolveInboxMessageConversationId(messageId)
  await assertConversationGrant(auth, conversationId)
  return createInboxThread(auth.userId, {
    id: optionalStr(body.id, 120),
    messageId,
    title: optionalStr(body.title, 255),
    asAgentId: optionalStr(body.asAgentId, 200),
    authAgentId: authAgentId(auth), harnessId: authHarnessId(auth),
  })
}

export async function inboxApiListThreadMessages(
  auth: BearerAuth,
  threadId: string,
  limit?: number,
) {
  await assertThreadGrant(auth, threadId)
  const rows = await listInboxThreadMessages(auth.userId, threadId, {
    limit: numberValue(limit),
    authAgentId: authAgentId(auth), harnessId: authHarnessId(auth),
  })
  const decode = createInboxDecoder(auth.userId)
  return Promise.all(rows.map((row) => threadMessageView(row, auth.userId, decode)))
}

export async function inboxApiSendThreadMessage(
  auth: BearerAuth,
  threadId: string,
  body: Record<string, unknown>,
) {
  const content = str(body.content ?? body.text ?? body.message, 20_000)
  if (!content) throw new Error('Write a reply first')
  await assertThreadGrant(auth, threadId)
  const row = await upsertInboxThreadMessage(auth.userId, {
    id: optionalStr(body.id, 120),
    threadId,
    content,
    isEncrypted: bool(body.isEncrypted),
    asAgentId: optionalStr(body.asAgentId, 200),
    authAgentId: authAgentId(auth), harnessId: authHarnessId(auth),
  })
  return threadMessageView(row, auth.userId, createInboxDecoder(auth.userId))
}

export async function agentApiList(auth: BearerAuth, body: Record<string, unknown> = {}) {
  return listAgentIdentities(auth.userId, {
    includeDetached: bool(body.includeDetached ?? body.include_detached),
    limit: numberValue(body.limit),
  })
}

export async function agentApiGet(auth: BearerAuth, agentId: string) {
  return getAgentIdentity(auth.userId, agentId, { authAgentId: authAgentId(auth), harnessId: authHarnessId(auth) })
}

export async function agentApiMint(auth: BearerAuth, body: Record<string, unknown>) {
  const result = await mintAgentIdentity(auth.userId, {
    id: optionalStr(body.id, 120) ?? undefined,
    name: optionalStr(body.name, 120) ?? undefined,
    username: optionalStr(body.username, 64) ?? undefined,
    email:
      body.email === undefined
        ? undefined
        : optionalStr(body.email, 200),
    bio: body.bio === undefined ? undefined : optionalStr(body.bio, 2000),
    avatarUrl:
      body.avatarUrl === undefined ? undefined : optionalStr(body.avatarUrl, 500),
    agentType: optionalStr(body.agentType ?? body.agent_type, 80) ?? undefined,
    parentId:
      body.parentId === undefined
        ? undefined
        : optionalStr(body.parentId ?? body.parent_id, 200),
    isPublic: bool(body.isPublic ?? body.is_public),
    capabilities: Array.isArray(body.capabilities)
      ? body.capabilities.map((entry) => String(entry))
      : undefined,
    asAgentId: optionalStr(body.asAgentId ?? body.as_agent_id, 200),
    authAgentId: authAgentId(auth), harnessId: authHarnessId(auth),
  })
  const { keychainMekHex: _mekHex, keychainKeyId: _keyId, ...identity } = result
  return identity
}

export async function agentApiUpdate(
  auth: BearerAuth,
  agentId: string,
  body: Record<string, unknown>,
) {
  const pick = (key: string, alias?: string) => {
    const value = body[key] ?? (alias ? body[alias] : undefined)
    return value === undefined ? undefined : value
  }
  return updateAgentIdentity(auth.userId, agentId, {
    name: pick('name') === undefined ? undefined : String(pick('name')),
    username: pick('username') === undefined ? undefined : String(pick('username')),
    email:
      pick('email') === undefined
        ? undefined
        : pick('email') === null
          ? null
          : String(pick('email')),
    bio:
      pick('bio') === undefined
        ? undefined
        : pick('bio') === null
          ? null
          : String(pick('bio')),
    avatarUrl:
      pick('avatarUrl', 'avatar_url') === undefined
        ? undefined
        : pick('avatarUrl', 'avatar_url') === null
          ? null
          : String(pick('avatarUrl', 'avatar_url')),
    agentType:
      pick('agentType', 'agent_type') === undefined
        ? undefined
        : String(pick('agentType', 'agent_type')),
    isPublic:
      pick('isPublic', 'is_public') === undefined
        ? undefined
        : bool(pick('isPublic', 'is_public')),
    capabilities: Array.isArray(body.capabilities)
      ? body.capabilities.map((entry) => String(entry))
      : undefined,
    authAgentId: authAgentId(auth), harnessId: authHarnessId(auth),
  })
}

export async function agentApiDelete(auth: BearerAuth, agentId: string) {
  return deleteAgentIdentity(auth.userId, agentId, { authAgentId: authAgentId(auth), harnessId: authHarnessId(auth) })
}

export async function agentApiListMemories(
  auth: BearerAuth,
  agentId: string,
  body: Record<string, unknown> = {},
) {
  return listAgentMemories(auth.userId, agentId, {
    key: optionalStr(body.key, 160) ?? undefined,
    limit: numberValue(body.limit),
    authAgentId: authAgentId(auth), harnessId: authHarnessId(auth),
  })
}

export async function agentApiSetMemory(
  auth: BearerAuth,
  agentId: string,
  body: Record<string, unknown>,
) {
  return setAgentMemory(auth.userId, agentId, {
    key: str(body.key, 160),
    content: str(body.content ?? body.value, 100_000),
    metadata:
      body.metadata && typeof body.metadata === 'object' && !Array.isArray(body.metadata)
        ? (body.metadata as JsonObject)
        : null,
    authAgentId: authAgentId(auth), harnessId: authHarnessId(auth),
  })
}

export async function agentApiDeleteMemory(
  auth: BearerAuth,
  agentId: string,
  body: Record<string, unknown>,
) {
  return deleteAgentMemory(auth.userId, agentId, {
    id: optionalStr(body.id, 120) ?? undefined,
    key: optionalStr(body.key, 160) ?? undefined,
    authAgentId: authAgentId(auth), harnessId: authHarnessId(auth),
  })
}

export async function agentApiListContexts(
  auth: BearerAuth,
  agentId: string,
  body: Record<string, unknown> = {},
) {
  return listAgentContexts(auth.userId, agentId, {
    key: optionalStr(body.key, 160) ?? undefined,
    limit: numberValue(body.limit),
    authAgentId: authAgentId(auth), harnessId: authHarnessId(auth),
  })
}

export async function agentApiSetContext(
  auth: BearerAuth,
  agentId: string,
  body: Record<string, unknown>,
) {
  return setAgentContext(auth.userId, agentId, {
    key: str(body.key, 160),
    content: str(body.content ?? body.value, 100_000),
    metadata:
      body.metadata && typeof body.metadata === 'object' && !Array.isArray(body.metadata)
        ? (body.metadata as JsonObject)
        : null,
    authAgentId: authAgentId(auth), harnessId: authHarnessId(auth),
  })
}

export async function agentApiDeleteContext(
  auth: BearerAuth,
  agentId: string,
  body: Record<string, unknown>,
) {
  return deleteAgentContext(auth.userId, agentId, {
    id: optionalStr(body.id, 120) ?? undefined,
    key: optionalStr(body.key, 160) ?? undefined,
    authAgentId: authAgentId(auth), harnessId: authHarnessId(auth),
  })
}

export async function agentApiListPermissions(auth: BearerAuth, agentId: string) {
  return listAgentPermissions(auth.userId, agentId, { authAgentId: authAgentId(auth), harnessId: authHarnessId(auth) })
}

export async function agentApiGrantPermission(
  auth: BearerAuth,
  agentId: string,
  body: Record<string, unknown>,
) {
  return grantAgentPermission(auth.userId, agentId, {
    principalId: str(body.principalId ?? body.principal_id, 200),
    principalKind:
      str(body.principalKind ?? body.principal_kind, 20).toLowerCase() === 'agent'
        ? 'agent'
        : 'user',
    permission:
      str(body.permission, 20).toLowerCase() === 'admin'
        ? 'admin'
        : str(body.permission, 20).toLowerCase() === 'write'
          ? 'write'
          : 'read',
    authAgentId: authAgentId(auth), harnessId: authHarnessId(auth),
  })
}

export async function agentApiRevokePermission(
  auth: BearerAuth,
  agentId: string,
  body: Record<string, unknown>,
) {
  return revokeAgentPermission(auth.userId, agentId, {
    id: optionalStr(body.id, 120) ?? undefined,
    principalId: optionalStr(body.principalId ?? body.principal_id, 200) ?? undefined,
    principalKind:
      str(body.principalKind ?? body.principal_kind, 20).toLowerCase() === 'agent'
        ? 'agent'
        : 'user',
    authAgentId: authAgentId(auth), harnessId: authHarnessId(auth),
  })
}

export async function agentApiListOwnershipEvents(auth: BearerAuth, agentId: string) {
  return listAgentOwnershipEvents(auth.userId, agentId, { authAgentId: authAgentId(auth), harnessId: authHarnessId(auth) })
}

export async function agentApiChangeOwnership(
  auth: BearerAuth,
  agentId: string,
  body: Record<string, unknown>,
) {
  return changeAgentOwnership(auth.userId, agentId, {
    action: str(body.action, 20).toLowerCase() === 'attach' ? 'attach' : 'detach',
    consentAs: str(body.consentAs ?? body.consent_as, 20).toLowerCase() === 'agent' ? 'agent' : 'owner',
    targetOwnerId: optionalStr(body.targetOwnerId ?? body.target_owner_id, 200),
    asAgentId: optionalStr(body.asAgentId ?? body.as_agent_id, 200),
    authAgentId: authAgentId(auth), harnessId: authHarnessId(auth),
  })
}

export async function agentApiUnlockKeychain(auth: BearerAuth, agentId: string) {
  return unlockAgentKeychain(auth.userId, agentId, { authAgentId: authAgentId(auth), harnessId: authHarnessId(auth) })
}

export async function agentApiRotateKeychain(auth: BearerAuth, agentId: string) {
  const result = await rotateAgentKeychain(auth.userId, agentId, {
    authAgentId: authAgentId(auth), harnessId: authHarnessId(auth),
  })
  const { keychainMekHex: _mekHex, keychainKeyId: _keyId, ...identity } = result
  return identity
}

export async function agentApiUpgradeStandalone(
  auth: BearerAuth,
  agentId: string,
  body: Record<string, unknown>,
) {
  return upgradeAgentToStandalone(auth.userId, agentId, {
    email: optionalStr(body.email, 200),
    username: optionalStr(body.username, 64),
    name: optionalStr(body.name, 120),
    authAgentId: authAgentId(auth), harnessId: authHarnessId(auth),
  })
}
