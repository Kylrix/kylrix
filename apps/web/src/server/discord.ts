import { and, eq, sql } from 'drizzle-orm'
import {
  apiBillingStatus,
  apiCreateGoal,
  apiCreateIdea,
  apiCreateWorkspace,
  apiDeleteGoal,
  apiDeleteIdea,
  apiDeleteWorkspace,
  apiGetGoal,
  apiGetIdea,
  apiListGoals,
  apiListIdeas,
  apiListWorkspaces,
  apiProfile,
  apiUpdateGoal,
} from './api-v1'
import { db } from './db/client'
import { discordConnections, oauthConsent } from './db/schema'
import { runAgentTask } from './agent-runner'
import { peekPairingStatus, requestPairing } from './pairing'
import { isBoundCollaboratorToken } from './access'
import { TokenRateLimitError, verifyBearer } from './pats'
import { isUserLocked } from './account-lock-store'

const BRAND = 'Kylrix'

// ── Types ──

type DiscordUser = {
  id?: string
  username?: string
  global_name?: string
}

type DiscordMessage = {
  content?: string
  author?: { username?: string; id?: string; bot?: boolean }
  attachments?: Array<{ url?: string }>
  referenced_message?: DiscordMessage
}

type DiscordOption = { name?: string; value?: unknown }

type DiscordInteractionData = {
  name?: string
  type?: number
  custom_id?: string
  values?: string[]
  options?: DiscordOption[]
  target_id?: string
  resolved?: { messages?: Record<string, DiscordMessage> }
}

export type DiscordPayload = {
  type?: number
  action?: string
  user?: DiscordUser
  member?: { user?: DiscordUser }
  data?: DiscordInteractionData
  message?: {
    flags?: number
    interaction_metadata?: { user?: { id?: string } }
    interaction?: { user?: { id?: string } }
    referenced_message?: DiscordMessage
    content?: string
  }
  channel_id?: string
  botToken?: string
  applicationId?: string
  webhookUrl?: string
  content?: string
  embeds?: unknown[]
  embed?: unknown
  agentName?: string
  workspaceTitle?: string
}

type EmbedField = { name: string; value: string; inline?: boolean }
type Embed = {
  title?: string
  description?: string
  color?: number
  fields?: EmbedField[]
  footer?: { text: string }
}
type Component = Record<string, unknown>
type ActionRow = { type: 1; components: Component[] }
type ResponseData = {
  content?: string
  embeds?: Embed[]
  components?: Array<ActionRow | Component>
  flags?: number
}
export type InteractionResponse = { type: number; data?: ResponseData }

type DiscordActor = { userId: string }

export type DiscordItemKind = 'idea' | 'goal' | 'workspace' | 'vault'

export type DiscordItemMatch = {
  id: string
  title: string
  kind: DiscordItemKind
  kindTitle: string
  kindKey: string
  emoji: { name: string }
  emojiChar: string
  shareUrl: string
  preview?: string
  score: number
}

// ── Constants ──

const DEFAULT_COMMAND_SETTINGS: Record<string, number[]> = {
  integration_types: [0, 1],
  contexts: [0, 1, 2],
}

const STRING_OPTION = 3

export const DISCORD_SLASH_COMMANDS = [
  { name: 'menu', description: `Open the interactive ${BRAND} dashboard`, ...DEFAULT_COMMAND_SETTINGS },
  { name: 'help', description: `Show ${BRAND} bot commands and quick guide`, ...DEFAULT_COMMAND_SETTINGS },
  { name: 'ideas', description: 'View your recent ideas', ...DEFAULT_COMMAND_SETTINGS },
  {
    name: 'idea',
    description: 'Create a new idea',
    ...DEFAULT_COMMAND_SETTINGS,
    options: [
      { name: 'title', description: 'Title of your idea', type: STRING_OPTION, required: true },
      { name: 'content', description: 'Optional idea details', type: STRING_OPTION, required: false },
    ],
  },
  {
    name: 'save',
    description: 'Save a message or text as an idea',
    ...DEFAULT_COMMAND_SETTINGS,
    options: [
      {
        name: 'message',
        description: 'Optional text or message link (defaults to previous message)',
        type: STRING_OPTION,
        required: false,
      },
      { name: 'title', description: 'Optional custom title', type: STRING_OPTION, required: false },
    ],
  },
  { name: 'Save as Idea', type: 3, ...DEFAULT_COMMAND_SETTINGS },
  { name: 'Save & Share', type: 3, ...DEFAULT_COMMAND_SETTINGS },
  {
    name: 'idea_read',
    description: 'View an idea by title or ID',
    ...DEFAULT_COMMAND_SETTINGS,
    options: [{ name: 'id', description: 'Title or ID of the idea to view', type: STRING_OPTION, required: true }],
  },
  {
    name: 'idea_delete',
    description: 'Delete an idea by title or ID',
    ...DEFAULT_COMMAND_SETTINGS,
    options: [{ name: 'id', description: 'Title or ID of the idea to delete', type: STRING_OPTION, required: true }],
  },
  { name: 'goals', description: 'View your goals and deliverables', ...DEFAULT_COMMAND_SETTINGS },
  {
    name: 'goal',
    description: 'Create a new goal',
    ...DEFAULT_COMMAND_SETTINGS,
    options: [{ name: 'title', description: 'Goal title', type: STRING_OPTION, required: true }],
  },
  {
    name: 'goal_done',
    description: 'Mark a goal as completed',
    ...DEFAULT_COMMAND_SETTINGS,
    options: [{ name: 'id', description: 'Title or ID of the goal to complete', type: STRING_OPTION, required: true }],
  },
  {
    name: 'goal_delete',
    description: 'Delete a goal by title or ID',
    ...DEFAULT_COMMAND_SETTINGS,
    options: [{ name: 'id', description: 'Title or ID of the goal to delete', type: STRING_OPTION, required: true }],
  },
  {
    name: 'workspaces',
    description: 'List, switch, create, or delete workspaces',
    ...DEFAULT_COMMAND_SETTINGS,
    options: [
      {
        name: 'action',
        description: 'Action: list, switch, create, or delete',
        type: STRING_OPTION,
        required: false,
        choices: [
          { name: 'List Workspaces', value: 'list' },
          { name: 'Switch Active Workspace', value: 'switch' },
          { name: 'Create Workspace', value: 'create' },
          { name: 'Delete Workspace', value: 'delete' },
        ],
      },
      {
        name: 'name',
        description: 'Workspace name or ID (for switch/create/delete)',
        type: STRING_OPTION,
        required: false,
      },
    ],
  },
  { name: 'pair', description: `Connect your ${BRAND} account`, ...DEFAULT_COMMAND_SETTINGS },
  {
    name: 'link',
    description: 'Connect with a Personal Access Token',
    ...DEFAULT_COMMAND_SETTINGS,
    options: [
      { name: 'token', description: `Your ${BRAND} Personal Access Token`, type: STRING_OPTION, required: true },
    ],
  },
  { name: 'unlink', description: `Disconnect your ${BRAND} account`, ...DEFAULT_COMMAND_SETTINGS },
  { name: 'whoami', description: 'Check your linked account status', ...DEFAULT_COMMAND_SETTINGS },
  { name: 'settings', description: 'View your account settings', ...DEFAULT_COMMAND_SETTINGS },
  {
    name: 'agent',
    description: 'Send a task to your AI assistant',
    ...DEFAULT_COMMAND_SETTINGS,
    options: [{ name: 'prompt', description: 'Task instructions', type: STRING_OPTION, required: true }],
  },
  {
    name: 'search',
    description: 'Search ideas, goals, and workspace items',
    ...DEFAULT_COMMAND_SETTINGS,
    options: [{ name: 'query', description: 'Keyword to search', type: STRING_OPTION, required: true }],
  },
  {
    name: 'share',
    description: 'Share an item or save & share a message',
    ...DEFAULT_COMMAND_SETTINGS,
    options: [
      {
        name: 'item',
        description: 'Item title, ID, or text (defaults to tagged/previous message)',
        type: STRING_OPTION,
        required: false,
      },
      {
        name: 'kind',
        description: 'Optional filter by type',
        type: STRING_OPTION,
        required: false,
        choices: [
          { name: 'Idea', value: 'idea' },
          { name: 'Goal', value: 'goal' },
          { name: 'Workspace', value: 'workspace' },
          { name: 'Vault Secret (open app)', value: 'vault' },
        ],
      },
    ],
  },
]

// ── Signature verification ──

function hexToBytes(hex: string): Uint8Array {
  const bytes = new Uint8Array(hex.length / 2)
  for (let index = 0; index < bytes.length; index += 1) {
    bytes[index] = Number.parseInt(hex.slice(index * 2, index * 2 + 2), 16)
  }
  return bytes
}

export async function verifyDiscordSignature(input: {
  rawBody: string
  signature: string
  timestamp: string
  clientPublicKey: string
}): Promise<boolean> {
  const { rawBody, signature, timestamp, clientPublicKey } = input
  if (!signature || !timestamp || !clientPublicKey) return false
  if (!/^[0-9a-fA-F]{64}$/.test(clientPublicKey)) return false
  if (!/^[0-9a-fA-F]{128}$/.test(signature)) return false
  try {
    const key = await crypto.subtle.importKey(
      'raw',
      new Uint8Array(hexToBytes(clientPublicKey)),
      { name: 'Ed25519' },
      false,
      ['verify'],
    )
    return await crypto.subtle.verify(
      { name: 'Ed25519' },
      key,
      new Uint8Array(hexToBytes(signature)),
      new TextEncoder().encode(timestamp + rawBody),
    )
  } catch {
    return false
  }
}

export function constantTimeEqual(left: string, right: string): boolean {
  const a = new TextEncoder().encode(left)
  const b = new TextEncoder().encode(right)
  if (a.length !== b.length) return false
  let diff = 0
  for (let index = 0; index < a.length; index += 1) diff |= a[index] ^ b[index]
  return diff === 0
}

function hasValidBotBearer(request: Request): boolean {
  const expected = process.env.DISCORD_BOT_TOKEN ?? ''
  const header = request.headers.get('authorization') ?? ''
  const provided = header.startsWith('Bearer ') ? header.slice(7).trim() : ''
  if (!expected || !provided) return false
  return constantTimeEqual(provided, expected)
}

// ── SSRF guard for outbound webhooks ──

const DISCORD_WEBHOOK_PATH_REGEX = /^\/api\/webhooks\/\d{15,21}\/[\w-]{20,100}\/?$/

export function isValidDiscordWebhookUrl(urlStr: string | null | undefined): boolean {
  if (!urlStr || typeof urlStr !== 'string') return false
  try {
    const url = new URL(urlStr)
    if (url.protocol !== 'https:') return false
    if (url.username || url.password) return false
    if (url.port && url.port !== '443') return false
    const hostname = url.hostname.toLowerCase().replace(/\.+$/, '')
    const isDiscordDomain =
      hostname === 'discord.com' ||
      hostname === 'discordapp.com' ||
      hostname.endsWith('.discord.com') ||
      hostname.endsWith('.discordapp.com')
    if (!isDiscordDomain) return false
    return DISCORD_WEBHOOK_PATH_REGEX.test(url.pathname)
  } catch {
    return false
  }
}

// ── Command registration ──

export async function registerDiscordCommands(options?: {
  botToken?: string
  applicationId?: string
}): Promise<{ ok: boolean; count?: number; error?: string }> {
  const botToken = options?.botToken ?? process.env.DISCORD_BOT_TOKEN
  const applicationId = options?.applicationId ?? process.env.DISCORD_APPLICATION_ID
  if (!botToken || !applicationId) {
    return { ok: false, error: 'Missing DISCORD_BOT_TOKEN or DISCORD_APPLICATION_ID' }
  }
  try {
    const response = await fetch(
      `https://discord.com/api/v10/applications/${applicationId}/commands`,
      {
        method: 'PUT',
        headers: { authorization: `Bot ${botToken}`, 'content-type': 'application/json' },
        body: JSON.stringify(DISCORD_SLASH_COMMANDS),
      },
    )
    if (!response.ok) {
      return { ok: false, error: `Discord registration failed: ${response.status} ${await response.text()}` }
    }
    const payload: unknown = await response.json().catch(() => [])
    return {
      ok: true,
      count: Array.isArray(payload) ? payload.length : DISCORD_SLASH_COMMANDS.length,
    }
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : 'Network error registering commands' }
  }
}

// ── Persistent account linking ──

type LinkRecord = {
  userId: string
  discordName?: string
  activeWorkspaceId: string | null
  activeWorkspaceName: string | null
}

const linkCache = new Map<string, LinkRecord>()
let schemaReady: Promise<void> | null = null

function ensureDiscordSchema(): Promise<void> {
  schemaReady ??= db
    .run(
      sql`CREATE TABLE IF NOT EXISTS discord_connections (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        discord_name TEXT,
        active_workspace_id TEXT,
        active_workspace_name TEXT,
        created_at TEXT,
        updated_at TEXT
      )`,
    )
    .then(() => undefined)
    .catch(() => undefined)
  return schemaReady
}

function remember(callerId: string, record: LinkRecord): void {
  linkCache.set(callerId, record)
}

export function getDiscordActiveWorkspace(callerId: string): { id: string; name: string } | null {
  const record = linkCache.get(callerId)
  if (!record?.activeWorkspaceId) return null
  return { id: record.activeWorkspaceId, name: record.activeWorkspaceName ?? record.activeWorkspaceId }
}

export async function setDiscordActiveWorkspace(
  callerId: string,
  workspace: { id: string; name: string } | null,
): Promise<void> {
  const existing = linkCache.get(callerId)
  if (!existing) return
  const next: LinkRecord = {
    ...existing,
    activeWorkspaceId: workspace?.id ?? null,
    activeWorkspaceName: workspace?.name ?? null,
  }
  remember(callerId, next)
  await ensureDiscordSchema()
  await db
    .update(discordConnections)
    .set({
      activeWorkspaceId: next.activeWorkspaceId,
      activeWorkspaceName: next.activeWorkspaceName,
      updatedAt: new Date().toISOString(),
    })
    .where(eq(discordConnections.id, callerId))
    .catch(() => undefined)
}

export async function resolveActorForDiscordUser(
  callerId: string,
  callerName?: string,
): Promise<{ actor: DiscordActor; isLinked: boolean }> {
  const cached = linkCache.get(callerId)
  if (cached) return { actor: { userId: cached.userId }, isLinked: true }

  await ensureDiscordSchema()
  const rows = await db
    .select()
    .from(discordConnections)
    .where(eq(discordConnections.id, callerId))
    .limit(1)
    .catch(() => [])
  const row = rows.at(0)
  if (row?.userId) {
    remember(callerId, {
      userId: row.userId,
      discordName: row.discordName ?? callerName,
      activeWorkspaceId: row.activeWorkspaceId,
      activeWorkspaceName: row.activeWorkspaceName,
    })
    return { actor: { userId: row.userId }, isLinked: true }
  }

  // Legacy links written by earlier builds live in oauth_consent.
  const legacy = await db
    .select({ userId: oauthConsent.userId })
    .from(oauthConsent)
    .where(and(eq(oauthConsent.clientId, 'discord_account'), eq(oauthConsent.referenceId, callerId)))
    .limit(1)
    .catch(() => [])
  const legacyUserId = legacy.at(0)?.userId
  if (legacyUserId) {
    remember(callerId, { userId: legacyUserId, discordName: callerName, activeWorkspaceId: null, activeWorkspaceName: null })
    return { actor: { userId: legacyUserId }, isLinked: true }
  }

  return { actor: { userId: callerId }, isLinked: false }
}

export async function linkDiscordUserAccount(
  callerId: string,
  userId: string,
  callerName?: string,
): Promise<void> {
  const existing = linkCache.get(callerId)
  const now = new Date().toISOString()
  remember(callerId, {
    userId,
    discordName: callerName,
    activeWorkspaceId: existing?.activeWorkspaceId ?? null,
    activeWorkspaceName: existing?.activeWorkspaceName ?? null,
  })
  await ensureDiscordSchema()
  await db
    .insert(discordConnections)
    .values({
      id: callerId,
      userId,
      discordName: callerName ?? null,
      createdAt: now,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: discordConnections.id,
      set: { userId, discordName: callerName ?? null, updatedAt: now },
    })
    .catch(() => undefined)
}

export async function unlinkDiscordUserAccount(callerId: string): Promise<void> {
  linkCache.delete(callerId)
  await ensureDiscordSchema()
  await db.delete(discordConnections).where(eq(discordConnections.id, callerId)).catch(() => undefined)
}

// ── Helpers ──

function appOrigin(): string {
  return process.env.NEXT_PUBLIC_APP_URL ?? process.env.APP_URL ?? 'https://kylrix.tech'
}

function errorText(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback
}

function isGoalDone(status: unknown): boolean {
  return status === 'done' || status === 'completed'
}

export function extractTitleSnippet(content: string, maxLen = 60): string {
  if (!content || !content.trim()) return 'Quick Idea'
  const lines = content.trim().split('\n')
  const firstNonEmpty = lines.find((line) => line.trim().length > 0) ?? content
  let cleaned = firstNonEmpty
    .replace(/^```[a-z0-9_-]*\s*/i, '')
    .replace(/^[#>\-*\d.\s]+/, '')
    .replace(/[`*_~[\]()]/g, '')
    .trim()
  if (!cleaned) cleaned = 'Quick Idea'
  return cleaned.length <= maxLen ? cleaned : `${cleaned.slice(0, maxLen).trim()}...`
}

export function computeFuzzyMatchScore(
  itemTitle: string,
  itemContent: string,
  query: string,
  itemId: string,
): number {
  const q = query.trim().toLowerCase()
  if (!q) return 0
  const title = (itemTitle || '').trim().toLowerCase()
  const content = (itemContent || '').trim().toLowerCase()
  const idLower = (itemId || '').toLowerCase()

  if (idLower === q) return 1000
  if (idLower.includes(q) && q.length >= 4) return 800
  if (title === q) return 600
  if (title.startsWith(q)) return 400
  if (title.includes(q)) return 300

  const tokens = q.split(/[\s_\-/]+/).filter((token) => token.length > 1)
  if (tokens.length === 0) return 0

  let score = 0
  let allInTitle = true
  let matchedTokens = 0
  for (const token of tokens) {
    if (title.includes(token)) {
      matchedTokens += 1
      score += 50
    } else {
      allInTitle = false
      if (content.includes(token)) {
        matchedTokens += 1
        score += 15
      }
    }
  }
  if (matchedTokens === 0) return 0
  if (allInTitle && tokens.length > 1) score += 100
  return score
}

async function activeWorkspaceId(callerId: string): Promise<string | null> {
  return getDiscordActiveWorkspace(callerId)?.id ?? null
}

export async function listIdeasForDiscord(callerId: string, actor: DiscordActor, limit: number) {
  const workspaceId = await activeWorkspaceId(callerId)
  return apiListIdeas(actor.userId, workspaceId ? { workspaceId, limit } : { limit })
}

export async function listGoalsForDiscord(callerId: string, actor: DiscordActor, limit: number) {
  const workspaceId = await activeWorkspaceId(callerId)
  return apiListGoals(actor.userId, workspaceId ? { workspaceId, limit } : { limit })
}

export async function createIdeaForDiscord(
  callerId: string,
  actor: DiscordActor,
  input: { title: string; content: string },
) {
  const workspaceId = await activeWorkspaceId(callerId)
  return apiCreateIdea(actor.userId, {
    title: input.title,
    content: input.content,
    ...(workspaceId ? { workspaceId } : {}),
  })
}

// ── Search & ranking ──

export async function searchAndRankWorkspaceItems(
  callerId: string,
  actor: DiscordActor,
  queryOrId: string,
  kindFilter?: string,
): Promise<{ exact?: DiscordItemMatch; topMatches: DiscordItemMatch[] }> {
  const origin = appOrigin()
  const query = queryOrId.trim()
  if (!query) return { topMatches: [] }
  const isQueryWithSpaces = /\s/.test(query)

  if (!isQueryWithSpaces) {
    if (!kindFilter || kindFilter === 'idea' || kindFilter === 'note') {
      try {
        const idea = await apiGetIdea(actor.userId, query)
        if (idea.id) {
          return {
            exact: {
              id: idea.id,
              title: idea.title || 'Untitled Idea',
              kind: 'idea',
              kindTitle: 'Idea',
              kindKey: 'idea',
              emoji: { name: '💡' },
              emojiChar: '💡',
              shareUrl: `${origin}/idea/${encodeURIComponent(idea.id)}`,
              preview: idea.content ? idea.content.slice(0, 100) : undefined,
              score: 1000,
            },
            topMatches: [],
          }
        }
      } catch {
        // Not an id; fall through to fuzzy search.
      }
    }

    if (!kindFilter || kindFilter === 'goal') {
      try {
        const goal = await apiGetGoal(actor.userId, query)
        if (goal.id) {
          return {
            exact: {
              id: goal.id,
              title: goal.title || 'Goal',
              kind: 'goal',
              kindTitle: 'Goal',
              kindKey: 'goal',
              emoji: { name: '🎯' },
              emojiChar: '🎯',
              shareUrl: `${origin}/goal/${encodeURIComponent(goal.id)}`,
              preview: goal.description ? goal.description.slice(0, 100) : undefined,
              score: 1000,
            },
            topMatches: [],
          }
        }
      } catch {
        // Not an id; fall through to fuzzy search.
      }
    }

    if (kindFilter === 'vault' || kindFilter === 'secret') {
      return {
        exact: {
          id: query,
          title: 'Vault Secret',
          kind: 'vault',
          kindTitle: 'Vault Secret',
          kindKey: 'vault',
          emoji: { name: '🔐' },
          emojiChar: '🔐',
          shareUrl: '',
          score: 1000,
        },
        topMatches: [],
      }
    }
  }

  const fetchIdeas = !kindFilter || kindFilter === 'idea' || kindFilter === 'note'
  const fetchGoals = !kindFilter || kindFilter === 'goal'
  const fetchWorkspaces = kindFilter === 'workspace'

  const [ideas, goals, workspaces] = await Promise.all([
    fetchIdeas ? listIdeasForDiscord(callerId, actor, 40).catch(() => []) : Promise.resolve([]),
    fetchGoals ? listGoalsForDiscord(callerId, actor, 40).catch(() => []) : Promise.resolve([]),
    fetchWorkspaces
      ? apiListWorkspaces(actor.userId)
          .then((rows) => rows.slice(0, 20))
          .catch(() => [])
      : Promise.resolve([]),
  ])

  const candidates: DiscordItemMatch[] = []
  for (const idea of ideas) {
    const score = computeFuzzyMatchScore(idea.title, idea.content, query, idea.id)
    if (score > 0) {
      candidates.push({
        id: idea.id,
        title: idea.title || 'Untitled Idea',
        kind: 'idea',
        kindTitle: 'Idea',
        kindKey: 'idea',
        emoji: { name: '💡' },
        emojiChar: '💡',
        shareUrl: `${origin}/idea/${encodeURIComponent(idea.id)}`,
        preview: idea.content ? idea.content.slice(0, 100) : undefined,
        score,
      })
    }
  }

  for (const goal of goals) {
    const score = computeFuzzyMatchScore(goal.title, goal.description, query, goal.id)
    if (score > 0) {
      const done = isGoalDone(goal.status)
      candidates.push({
        id: goal.id,
        title: goal.title || 'Goal',
        kind: 'goal',
        kindTitle: 'Goal',
        kindKey: 'goal',
        emoji: { name: done ? '✅' : '🎯' },
        emojiChar: done ? '✅' : '🎯',
        shareUrl: `${origin}/goal/${encodeURIComponent(goal.id)}`,
        preview: goal.description ? goal.description.slice(0, 100) : undefined,
        score,
      })
    }
  }

  for (const workspace of workspaces) {
    const score = computeFuzzyMatchScore(workspace.name, '', query, workspace.id)
    if (score > 0) {
      candidates.push({
        id: workspace.id,
        title: workspace.name || 'Workspace',
        kind: 'workspace',
        kindTitle: 'Workspace',
        kindKey: 'workspace',
        emoji: { name: '📂' },
        emojiChar: '📂',
        shareUrl: `${origin}/workspace/${encodeURIComponent(workspace.id)}`,
        score,
      })
    }
  }

  candidates.sort((a, b) => b.score - a.score)
  if (candidates.length === 1) return { exact: candidates[0], topMatches: candidates }
  if (
    candidates.length > 0 &&
    candidates[0].score >= 600 &&
    candidates[0].score > (candidates[1]?.score ?? 0) + 150
  ) {
    return { exact: candidates[0], topMatches: candidates.slice(0, 3) }
  }
  return { topMatches: candidates.slice(0, 3) }
}

// ── Discord message resolution ──

export async function resolveMessageForSave(
  payload: DiscordPayload,
  inputArg?: string,
): Promise<{ content: string; authorName?: string; sourceDesc: string } | null> {
  const botToken = process.env.DISCORD_BOT_TOKEN
  const channelId = payload.channel_id
  const messageText = (message: DiscordMessage | undefined): string =>
    message?.content || message?.attachments?.[0]?.url || ''

  if (
    inputArg &&
    /https?:\/\/(?:ptb\.|canary\.)?discord(?:app)?\.com\/channels\/(\d+)\/(\d+)\/(\d+)/.test(inputArg)
  ) {
    const match = inputArg.match(/channels\/(\d+)\/(\d+)\/(\d+)/)
    if (match?.[2] && match[3] && botToken) {
      const linkChannelId = match[2]
      try {
        const response = await fetch(
          `https://discord.com/api/v10/channels/${linkChannelId}/messages/${match[3]}`,
          { headers: { authorization: `Bot ${botToken}` } },
        )
        if (response.ok) {
          const message = (await response.json()) as DiscordMessage
          const text = messageText(message)
          if (text) {
            return {
              content: text,
              authorName: message.author?.username ?? 'user',
              sourceDesc: `Linked message (<#${linkChannelId}>)`,
            }
          }
        }
      } catch {
        // Fall through to direct text handling.
      }
    }
  }

  if (inputArg && /^\d{17,20}$/.test(inputArg.trim()) && channelId && botToken) {
    try {
      const response = await fetch(
        `https://discord.com/api/v10/channels/${channelId}/messages/${inputArg.trim()}`,
        { headers: { authorization: `Bot ${botToken}` } },
      )
      if (response.ok) {
        const message = (await response.json()) as DiscordMessage
        const text = messageText(message)
        if (text) {
          return {
            content: text,
            authorName: message.author?.username ?? 'user',
            sourceDesc: `Message by @${message.author?.username ?? 'user'}`,
          }
        }
      }
    } catch {
      // Fall through.
    }
  }

  if (inputArg && inputArg.trim()) {
    return { content: inputArg.trim(), sourceDesc: 'Direct text input' }
  }

  const targetId = payload.data?.target_id
  const resolvedMessages = payload.data?.resolved?.messages
  if (targetId && resolvedMessages?.[targetId]) {
    const message = resolvedMessages[targetId]
    const text = messageText(message)
    if (text) {
      return {
        content: text,
        authorName: message.author?.username ?? 'user',
        sourceDesc: `Target message by @${message.author?.username ?? 'user'}`,
      }
    }
  }
  if (resolvedMessages) {
    const first = Object.values(resolvedMessages)[0]
    const text = messageText(first)
    if (text) {
      return {
        content: text,
        authorName: first.author?.username ?? 'user',
        sourceDesc: `Referenced message by @${first.author?.username ?? 'user'}`,
      }
    }
  }

  const referenced = payload.message?.referenced_message
  if (referenced) {
    const text = messageText(referenced)
    if (text) {
      return {
        content: text,
        authorName: referenced.author?.username ?? 'user',
        sourceDesc: `Replied message by @${referenced.author?.username ?? 'user'}`,
      }
    }
  }

  if (channelId && botToken) {
    try {
      const response = await fetch(`https://discord.com/api/v10/channels/${channelId}/messages?limit=10`, {
        headers: { authorization: `Bot ${botToken}` },
      })
      if (response.ok) {
        const messages = (await response.json()) as DiscordMessage[]
        const botId = process.env.DISCORD_APPLICATION_ID
        const nonBot = messages.find(
          (message) => !message.author?.bot && (!botId || message.author?.id !== botId),
        )
        if (nonBot) {
          const target = nonBot.referenced_message ?? nonBot
          const text = messageText(target)
          if (text) {
            return {
              content: text,
              authorName: target.author?.username ?? 'user',
              sourceDesc: nonBot.referenced_message
                ? `Replied message by @${target.author?.username ?? 'user'}`
                : `Previous message by @${target.author?.username ?? 'user'}`,
            }
          }
        }
        const previous = messages.find(
          (message) =>
            message.author?.id !== botId &&
            (message.content || (message.attachments && message.attachments.length > 0)),
        )
        if (previous) {
          const target = previous.referenced_message ?? previous
          const text = messageText(target)
          if (text) {
            return {
              content: text,
              authorName: target.author?.username ?? 'user',
              sourceDesc: `Previous message by @${target.author?.username ?? 'user'}`,
            }
          }
        }
      }
    } catch {
      // No message context available.
    }
  }

  return null
}

// ── Discord UI builders ──

function buildDiscordSelectMenu(): ActionRow {
  return {
    type: 1,
    components: [
      {
        type: 3,
        custom_id: 'kylrix_main_select',
        placeholder: 'Select an option...',
        options: [
          { label: 'Ideas', value: 'val_ideas', description: 'View and create ideas', emoji: { name: '💡' } },
          { label: 'Goals', value: 'val_goals', description: 'Track goals and tasks', emoji: { name: '🎯' } },
          { label: 'Workspaces', value: 'val_workspaces', description: 'View your workspaces', emoji: { name: '📂' } },
          { label: 'Settings', value: 'val_settings', description: 'Account settings', emoji: { name: '⚙️' } },
          { label: 'Pair Account', value: 'val_pair', description: `Connect your ${BRAND} account`, emoji: { name: '🔗' } },
          { label: 'Main Dashboard', value: 'val_main', description: 'Return to dashboard', emoji: { name: '🏠' } },
        ],
      },
    ],
  }
}

function buildDiscordButtonRow(isLinked = false): ActionRow {
  return {
    type: 1,
    components: [
      { type: 2, style: 1, label: 'Ideas', custom_id: 'btn_ideas', emoji: { name: '💡' } },
      { type: 2, style: 1, label: 'Goals', custom_id: 'btn_goals', emoji: { name: '🎯' } },
      { type: 2, style: 1, label: 'Workspaces', custom_id: 'btn_workspaces', emoji: { name: '📂' } },
      { type: 2, style: 2, label: 'Settings', custom_id: 'btn_settings', emoji: { name: '⚙️' } },
      isLinked
        ? { type: 2, style: 5, label: 'Open App', url: `${appOrigin()}/app` }
        : { type: 2, style: 1, label: 'Pair Account', custom_id: 'btn_pair', emoji: { name: '🔗' } },
    ],
  }
}

function buildMainDashboardEmbed(callerName: string, isLinked = false): ResponseData {
  return {
    embeds: [
      {
        title: `⚡ ${BRAND} Workspace Dashboard`,
        description:
          `Welcome, **${callerName}**!\n\n` +
          '• **💡 Ideas:** `/idea`, `/ideas`, `/save`\n' +
          '• **🎯 Goals:** `/goal`, `/goals`, `/goal_done`\n' +
          '• **🔗 Share:** `/share`\n' +
          '• **🔍 Search:** `/search`\n' +
          '• **📂 Workspaces:** `/workspaces`\n' +
          '• **⚙️ Account:** `/pair`, `/whoami`\n\n' +
          (isLinked ? '🟢 **Account Connected**' : `💡 Type \`/pair\` to connect your ${BRAND} account.`),
        color: 0x6366f1,
      },
    ],
    components: [buildDiscordSelectMenu(), buildDiscordButtonRow(isLinked)],
  }
}

type DiscordIdea = { id: string; title: string; content: string }
type DiscordGoal = { id: string; title: string; description: string; status: string }
type DiscordWorkspace = { id: string; name: string; description?: string | null }

function buildIdeasEmbed(ideas: DiscordIdea[], isLinked = true): ResponseData {
  const fields: EmbedField[] =
    ideas.length > 0
      ? ideas.map((idea, index) => ({
          name: `${index + 1}. ${idea.title || 'Untitled'}`,
          value: `> ${idea.content ? idea.content.replace(/\n/g, ' ').slice(0, 80) : '*(No content)*'}`,
          inline: false,
        }))
      : [
          {
            name: 'No Ideas Found',
            value: isLinked
              ? 'Create your first idea using `/idea title: ...`'
              : 'Create an idea with `/idea` or connect your account with `/pair`.',
            inline: false,
          },
        ]

  const components: Array<ActionRow | Component> = [buildDiscordSelectMenu()]
  if (ideas.length > 0) {
    const buttons: Component[] = []
    ideas.slice(0, 2).forEach((idea, index) => {
      buttons.push({
        type: 2,
        style: 2,
        label: `Read #${index + 1}`,
        custom_id: `read_idea:${idea.id}`,
        emoji: { name: '📖' },
      })
      buttons.push({
        type: 2,
        style: 4,
        label: `Delete #${index + 1}`,
        custom_id: `del_idea:${idea.id}`,
        emoji: { name: '🗑️' },
      })
    })
    components.push({ type: 1, components: buttons.slice(0, 5) })
  }

  components.push({
    type: 1,
    components: [
      { type: 2, style: 1, label: 'Refresh', custom_id: 'btn_ideas', emoji: { name: '🔄' } },
      { type: 2, style: 2, label: 'Home', custom_id: 'btn_main', emoji: { name: '🏠' } },
      { type: 2, style: 5, label: 'Open in App', url: `${appOrigin()}/ideas` },
    ],
  })

  return {
    embeds: [
      {
        title: '💡 Ideas',
        description: isLinked
          ? 'Your recent ideas:'
          : `💡 *Guest mode.* Use \`/pair\` to connect your ${BRAND} account.\n\nYour ideas:`,
        color: 0x6366f1,
        fields,
      },
    ],
    components,
  }
}

function buildGoalsEmbed(goals: DiscordGoal[], isLinked = true): ResponseData {
  const fields: EmbedField[] =
    goals.length > 0
      ? goals.map((goal, index) => {
          const done = isGoalDone(goal.status)
          return {
            name: `${done ? '✅' : '⏳'} ${index + 1}. ${goal.title || 'Goal'}`,
            value: done ? 'Completed' : 'In progress',
            inline: false,
          }
        })
      : [
          {
            name: 'No Goals Found',
            value: isLinked ? 'Create a new goal using `/goal title: ...`' : 'Create a goal with `/goal` or connect your account with `/pair`.',
            inline: false,
          },
        ]

  const components: Array<ActionRow | Component> = [buildDiscordSelectMenu()]
  if (goals.length > 0) {
    const buttons: Component[] = []
    goals.slice(0, 2).forEach((goal, index) => {
      if (!isGoalDone(goal.status)) {
        buttons.push({
          type: 2,
          style: 3,
          label: `Complete #${index + 1}`,
          custom_id: `done_goal:${goal.id}`,
          emoji: { name: '✅' },
        })
      }
      buttons.push({
        type: 2,
        style: 4,
        label: `Delete #${index + 1}`,
        custom_id: `del_goal:${goal.id}`,
        emoji: { name: '🗑️' },
      })
    })
    if (buttons.length > 0) components.push({ type: 1, components: buttons.slice(0, 5) })
  }

  components.push({
    type: 1,
    components: [
      { type: 2, style: 1, label: 'Refresh', custom_id: 'btn_goals', emoji: { name: '🔄' } },
      { type: 2, style: 2, label: 'Home', custom_id: 'btn_main', emoji: { name: '🏠' } },
      { type: 2, style: 5, label: 'Open in App', url: `${appOrigin()}/goals` },
    ],
  })

  return {
    embeds: [
      {
        title: '🎯 Goals',
        description: isLinked
          ? 'Your recent goals:'
          : `💡 *Guest mode.* Use \`/pair\` to connect your ${BRAND} account.\n\nYour goals:`,
        color: 0x6366f1,
        fields,
      },
    ],
    components,
  }
}

function buildWorkspacesEmbed(workspaces: DiscordWorkspace[], activeWsId?: string | null): ResponseData {
  const fields: EmbedField[] =
    workspaces.length > 0
      ? workspaces.map((workspace, index) => ({
          name: `${index + 1}. 📂 ${workspace.name || 'Workspace'} ${activeWsId === workspace.id ? '🟢 [ACTIVE]' : ''}`,
          value: `ID: \`${workspace.id}\``,
          inline: false,
        }))
      : [
          {
            name: 'Personal Workspace',
            value: 'You are currently in your Personal Virtual Workspace.',
            inline: false,
          },
        ]

  const selectOptions = [
    {
      label: 'Personal Workspace (Default)',
      value: 'ws_switch:personal',
      description: 'Switch to personal virtual workspace',
      default: !activeWsId || activeWsId === 'personal',
    },
    ...workspaces.slice(0, 24).map((workspace) => ({
      label: (workspace.name || 'Workspace').slice(0, 50),
      value: `ws_switch:${workspace.id}`,
      description: `ID: ${workspace.id}`.slice(0, 50),
      default: activeWsId === workspace.id,
    })),
  ]

  const activeName =
    activeWsId && activeWsId !== 'personal'
      ? workspaces.find((workspace) => workspace.id === activeWsId)?.name || activeWsId
      : 'Personal Workspace'

  return {
    embeds: [
      {
        title: '📂 Workspaces Manager',
        description: `Active Workspace: **${activeName}** 🟢\nSelect below to switch active workspace, or use \`/workspaces action:create\` / \`/workspaces action:delete\`.`,
        color: 0x6366f1,
        fields,
      },
    ],
    components: [
      {
        type: 1,
        components: [
          {
            type: 3,
            custom_id: 'select_switch_workspace',
            placeholder: '🔄 Switch Active Workspace...',
            options: selectOptions,
          },
        ],
      },
      {
        type: 1,
        components: [
          { type: 2, style: 1, label: 'Refresh', custom_id: 'btn_workspaces', emoji: { name: '🔄' } },
          { type: 2, style: 2, label: 'Main Menu', custom_id: 'btn_main', emoji: { name: '🏠' } },
          { type: 2, style: 5, label: 'Open App', url: `${appOrigin()}/app` },
        ],
      },
    ],
  }
}

function buildSettingsEmbed(
  profile: { tier?: string } | null,
  billing: { tier?: string } | null,
  callerName: string,
  isLinked = false,
): ResponseData {
  const tier = billing?.tier ?? profile?.tier ?? 'FREE'
  return {
    embeds: [
      {
        title: '⚙️ Account Settings',
        description: `Settings for **${callerName}**:`,
        color: 0x10b981,
        fields: [
          { name: 'Plan', value: tier, inline: true },
          { name: 'Status', value: isLinked ? '🟢 Connected' : 'Not linked (use `/pair`)', inline: true },
        ],
      },
    ],
    components: [
      buildDiscordSelectMenu(),
      {
        type: 1,
        components: [
          isLinked
            ? { type: 2, style: 4, label: 'Disconnect', custom_id: 'btn_unlink', emoji: { name: '🔌' } }
            : { type: 2, style: 1, label: 'Connect', custom_id: 'btn_pair', emoji: { name: '🔗' } },
          { type: 2, style: 2, label: 'Home', custom_id: 'btn_main', emoji: { name: '🏠' } },
          { type: 2, style: 5, label: 'Open App', url: `${appOrigin()}/app` },
        ],
      },
    ],
  }
}

async function buildPairingEmbed(callerName: string, callerId: string): Promise<ResponseData> {
  const session = await requestPairing(
    {
      clientName: `Discord (${callerName})`,
      clientType: 'discord',
      requestedScopes: ['*'],
      pairingMetadata: { discordUserId: callerId, callerName },
    },
    appOrigin(),
  )

  return {
    embeds: [
      {
        title: `🔗 Pair ${BRAND} Account`,
        description:
          `Link your Discord account to ${BRAND}:\n\n` +
          '1. Click **Authorize in Browser** below\n' +
          `2. Confirm this code: **\`${session.userCode}\`**\n` +
          '3. Click **Check Status** to finish!',
        color: 0x6366f1,
        fields: [
          { name: 'Pairing Code', value: `\`${session.userCode}\``, inline: true },
          { name: 'Expires In', value: '15 min', inline: true },
        ],
      },
    ],
    components: [
      {
        type: 1,
        components: [
          { type: 2, style: 5, label: 'Authorize in Browser', url: session.verificationUriComplete },
          { type: 2, style: 1, label: 'Check Status', custom_id: `check_pair:${session.deviceCode}`, emoji: { name: '🔄' } },
          { type: 2, style: 2, label: 'Home', custom_id: 'btn_main', emoji: { name: '🏠' } },
        ],
      },
    ],
  }
}

// ── HTTP helpers ──

function json(body: unknown, status = 200, headers?: Record<string, string>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', ...headers },
  })
}

function ephemeralResponder(isExistingEphemeral: boolean) {
  return (body: InteractionResponse): Response => {
    if (body.type !== 4 && body.type !== 7) return json(body)
    const data: ResponseData = { ...(body.data ?? {}), flags: ((body.data?.flags ?? 0) | 64) }
    const type = body.type === 7 && !isExistingEphemeral ? 4 : body.type
    return json({ ...body, type, data })
  }
}

const DASHBOARD = (callerName: string, isLinked: boolean): InteractionResponse => ({
  type: 7,
  data: buildMainDashboardEmbed(callerName, isLinked),
})

const NOT_LINKED_IDEAS = `🔒 You are not connected to a ${BRAND} account. Use \`/menu\` or \`/pair\` to link your account to view your ideas.`
const NOT_LINKED_GOALS = `🔒 You are not connected to a ${BRAND} account. Use \`/menu\` or \`/pair\` to link your account to view your goals.`
const NOT_LINKED_WORKSPACES = `🔒 You are not connected to a ${BRAND} account. Use \`/menu\` or \`/pair\` to link your account to view or manage workspaces.`

// ── Component interactions (type 3) ──

async function handleComponent(
  payload: DiscordPayload,
  actor: DiscordActor,
  callerId: string,
  callerName: string,
  isLinked: boolean,
): Promise<InteractionResponse> {
  const customId = payload.data?.custom_id ?? ''
  const selectedValue = payload.data?.values?.[0] ?? ''

  if (customId === 'btn_main' || selectedValue === 'val_main') {
    return DASHBOARD(callerName, isLinked)
  }

  if (
    customId === 'btn_notes' ||
    customId === 'btn_ideas' ||
    selectedValue === 'val_notes' ||
    selectedValue === 'val_ideas'
  ) {
    if (!isLinked) {
      return { type: 4, data: { content: NOT_LINKED_IDEAS } }
    }
    const ideas = await listIdeasForDiscord(callerId, actor, 25).catch(() => [])
    return { type: 7, data: buildIdeasEmbed(ideas, isLinked) }
  }

  if (customId === 'btn_goals' || selectedValue === 'val_goals') {
    if (!isLinked) {
      return { type: 4, data: { content: NOT_LINKED_GOALS } }
    }
    const goals = await listGoalsForDiscord(callerId, actor, 25).catch(() => [])
    return { type: 7, data: buildGoalsEmbed(goals, isLinked) }
  }

  if (
    customId === 'btn_workspaces' ||
    selectedValue === 'val_workspaces' ||
    customId === 'select_switch_workspace' ||
    selectedValue.startsWith('ws_switch:') ||
    customId.startsWith('ws_switch:')
  ) {
    let activeWs = getDiscordActiveWorkspace(callerId)
    const chosen = selectedValue.startsWith('ws_switch:')
      ? selectedValue.replace('ws_switch:', '')
      : customId.startsWith('ws_switch:')
        ? customId.replace('ws_switch:', '')
        : null

    const workspaces = await apiListWorkspaces(actor.userId)
      .then((rows) => rows.slice(0, 20))
      .catch(() => [])

    if (chosen) {
      if (chosen === 'personal' || chosen === 'default') {
        await setDiscordActiveWorkspace(callerId, null)
        activeWs = null
      } else {
        const match = workspaces.find(
          (workspace) =>
            workspace.id === chosen ||
            (workspace.name && workspace.name.toLowerCase() === chosen.toLowerCase()),
        )
        if (match) {
          activeWs = { id: match.id, name: match.name || match.id }
          await setDiscordActiveWorkspace(callerId, activeWs)
        }
      }
    }

    return { type: 7, data: buildWorkspacesEmbed(workspaces, activeWs?.id) }
  }

  if (customId === 'btn_settings' || selectedValue === 'val_settings') {
    const [profile, billing] = await Promise.all([
      apiProfile(actor.userId).catch(() => null),
      apiBillingStatus(actor.userId).catch(() => null),
    ])
    return { type: 7, data: buildSettingsEmbed(profile, billing, callerName, isLinked) }
  }

  if (customId === 'btn_pair' || selectedValue === 'val_pair') {
    try {
      return { type: 7, data: await buildPairingEmbed(callerName, callerId) }
    } catch (error) {
      return { type: 7, data: { content: `❌ Pairing request failed: ${errorText(error, 'Error')}` } }
    }
  }

  if (customId === 'btn_unlink') {
    await unlinkDiscordUserAccount(callerId)
    return { type: 7, data: buildMainDashboardEmbed(callerName, false) }
  }

  if (customId.startsWith('read_idea:') || customId.startsWith('read_note:')) {
    const ideaId = customId.replace(/^(read_idea:|read_note:)/, '')
    try {
      const idea = await apiGetIdea(actor.userId, ideaId)
      return {
        type: 7,
        data: {
          embeds: [
            {
              title: `💡 ${idea.title || 'Untitled Idea'}`,
              description: idea.content ? idea.content : '*(No content)*',
              color: 0xec4899,
            },
          ],
          components: [
            {
              type: 1,
              components: [
                { type: 2, style: 1, label: 'Share Link', custom_id: `share_pick:idea:${idea.id}`, emoji: { name: '🔗' } },
                { type: 2, style: 4, label: 'Delete Idea', custom_id: `del_idea:${idea.id}`, emoji: { name: '🗑️' } },
                { type: 2, style: 2, label: 'All Ideas', custom_id: 'btn_ideas', emoji: { name: '💡' } },
                { type: 2, style: 2, label: 'Main Menu', custom_id: 'btn_main', emoji: { name: '🏠' } },
              ],
            },
          ],
        },
      }
    } catch (error) {
      return { type: 7, data: { content: `❌ Could not read idea: ${errorText(error, 'Idea not found')}` } }
    }
  }

  if (customId.startsWith('del_idea:') || customId.startsWith('del_note:')) {
    const ideaId = customId.replace(/^(del_idea:|del_note:)/, '')
    try {
      await apiDeleteIdea(actor.userId, ideaId)
      return {
        type: 7,
        data: {
          embeds: [{ title: '🗑️ Idea Deleted', description: 'The idea was removed.', color: 0xef4444 }],
          components: [
            {
              type: 1,
              components: [
                { type: 2, style: 1, label: 'Back to Ideas', custom_id: 'btn_ideas', emoji: { name: '💡' } },
                { type: 2, style: 2, label: 'Main Menu', custom_id: 'btn_main', emoji: { name: '🏠' } },
              ],
            },
          ],
        },
      }
    } catch (error) {
      return { type: 7, data: { content: `❌ Idea deletion failed: ${errorText(error, 'Error')}` } }
    }
  }

  if (customId.startsWith('done_goal:')) {
    const goalId = customId.replace('done_goal:', '')
    try {
      const updated = await apiUpdateGoal(actor.userId, goalId, { status: 'done' })
      return {
        type: 7,
        data: {
          embeds: [
            { title: '✅ Goal Completed!', description: `**${updated.title || 'Goal'}** marked as completed.`, color: 0x10b981 },
          ],
          components: [
            {
              type: 1,
              components: [
                { type: 2, style: 1, label: 'Back to Goals', custom_id: 'btn_goals', emoji: { name: '🎯' } },
                { type: 2, style: 2, label: 'Main Menu', custom_id: 'btn_main', emoji: { name: '🏠' } },
              ],
            },
          ],
        },
      }
    } catch (error) {
      return { type: 7, data: { content: `❌ Update failed: ${errorText(error, 'Error')}` } }
    }
  }

  if (customId.startsWith('del_goal:')) {
    const goalId = customId.replace('del_goal:', '')
    try {
      await apiDeleteGoal(actor.userId, goalId)
      return {
        type: 7,
        data: {
          embeds: [{ title: '🗑️ Goal Deleted', description: 'The goal was removed.', color: 0xef4444 }],
          components: [
            {
              type: 1,
              components: [
                { type: 2, style: 1, label: 'Back to Goals', custom_id: 'btn_goals', emoji: { name: '🎯' } },
                { type: 2, style: 2, label: 'Main Menu', custom_id: 'btn_main', emoji: { name: '🏠' } },
              ],
            },
          ],
        },
      }
    } catch (error) {
      return { type: 7, data: { content: `❌ Goal deletion failed: ${errorText(error, 'Error')}` } }
    }
  }

  if (customId === 'kylrix_search_select' || selectedValue.startsWith('search_pick_')) {
    if (selectedValue.startsWith('search_pick_idea:') || selectedValue.startsWith('search_pick_note:')) {
      const ideaId = selectedValue.replace(/^(search_pick_idea:|search_pick_note:)/, '')
      try {
        const idea = await apiGetIdea(actor.userId, ideaId)
        return {
          type: 7,
          data: {
            embeds: [
              {
                title: `💡 ${idea.title || 'Untitled Idea'}`,
                description: idea.content ? idea.content : '*(No content)*',
                color: 0xec4899,
              },
            ],
            components: [
              {
                type: 1,
                components: [
                  { type: 2, style: 5, label: 'Open in Web', url: `${appOrigin()}/idea/${idea.id}` },
                  { type: 2, style: 1, label: 'Share Link', custom_id: `share_pick:idea:${idea.id}`, emoji: { name: '🔗' } },
                  { type: 2, style: 4, label: 'Delete Idea', custom_id: `del_idea:${idea.id}`, emoji: { name: '🗑️' } },
                  { type: 2, style: 2, label: 'Main Menu', custom_id: 'btn_main', emoji: { name: '🏠' } },
                ],
              },
            ],
          },
        }
      } catch (error) {
        return { type: 7, data: { content: `❌ Idea not found or inaccessible: ${errorText(error, 'Error')}` } }
      }
    }

    if (selectedValue.startsWith('search_pick_goal:')) {
      const goalId = selectedValue.replace('search_pick_goal:', '')
      try {
        const goal = await apiGetGoal(actor.userId, goalId)
        const done = isGoalDone(goal.status)
        return {
          type: 7,
          data: {
            embeds: [
              {
                title: `${done ? '✅' : '🎯'} ${goal.title || 'Goal'}`,
                description: goal.description ? goal.description : '*(No description)*',
                color: done ? 0x10b981 : 0xa855f7,
                fields: [{ name: 'Status', value: done ? 'Completed' : 'In progress', inline: true }],
              },
            ],
            components: [
              {
                type: 1,
                components: [
                  done
                    ? { type: 2, style: 1, label: 'All Goals', custom_id: 'btn_goals', emoji: { name: '🎯' } }
                    : { type: 2, style: 3, label: 'Mark Done', custom_id: `done_goal:${goal.id}`, emoji: { name: '✅' } },
                  { type: 2, style: 5, label: 'Open in Web', url: `${appOrigin()}/goal/${goal.id}` },
                  { type: 2, style: 4, label: 'Delete Goal', custom_id: `del_goal:${goal.id}`, emoji: { name: '🗑️' } },
                  { type: 2, style: 2, label: 'Main Menu', custom_id: 'btn_main', emoji: { name: '🏠' } },
                ],
              },
            ],
          },
        }
      } catch (error) {
        return { type: 7, data: { content: `❌ Goal not found or inaccessible: ${errorText(error, 'Error')}` } }
      }
    }
  }

  if (customId.startsWith('check_pair:')) {
    const deviceCode = customId.replace('check_pair:', '')
    try {
      const exchange = await peekPairingStatus(deviceCode)
      if (exchange.status === 'approved' && exchange.userId) {
        await linkDiscordUserAccount(callerId, exchange.userId, callerName)
        return {
          type: 7,
          data: {
            embeds: [
              {
                title: '🎉 Account Successfully Paired!',
                description:
                  `Your Discord account is now linked to ${BRAND} account **\`${exchange.userId}\`**.\n\n` +
                  'You can now access your ideas, goals, and workspaces directly from Discord!',
                color: 0x10b981,
              },
            ],
            components: [
              {
                type: 1,
                components: [
                  { type: 2, style: 1, label: 'View Ideas', custom_id: 'btn_ideas', emoji: { name: '💡' } },
                  { type: 2, style: 1, label: 'View Goals', custom_id: 'btn_goals', emoji: { name: '🎯' } },
                  { type: 2, style: 2, label: 'Main Menu', custom_id: 'btn_main', emoji: { name: '🏠' } },
                ],
              },
            ],
          },
        }
      }

      if (exchange.status === 'pending') {
        return {
          type: 7,
          data: {
            embeds: [
              {
                title: '⏳ Waiting for Browser Approval',
                description:
                  'Authorization is pending in your browser.\n\n' +
                  `Please approve the request on the ${BRAND} page, then tap **Check Status** again.`,
                color: 0xf59e0b,
              },
            ],
            components: [
              {
                type: 1,
                components: [
                  { type: 2, style: 1, label: 'Check Status Again', custom_id: `check_pair:${deviceCode}`, emoji: { name: '🔄' } },
                  { type: 2, style: 2, label: 'Main Menu', custom_id: 'btn_main', emoji: { name: '🏠' } },
                ],
              },
            ],
          },
        }
      }

      return {
        type: 7,
        data: {
          embeds: [
            {
              title: '❌ Pairing Session Expired',
              description: 'This pairing session has expired or was denied. Use `/pair` to start a fresh pairing request.',
              color: 0xef4444,
            },
          ],
          components: [
            {
              type: 1,
              components: [
                { type: 2, style: 1, label: 'New Pairing', custom_id: 'btn_pair', emoji: { name: '🔗' } },
                { type: 2, style: 2, label: 'Main Menu', custom_id: 'btn_main', emoji: { name: '🏠' } },
              ],
            },
          ],
        },
      }
    } catch (error) {
      return { type: 7, data: { content: `❌ Pairing check error: ${errorText(error, 'Error')}` } }
    }
  }

  if (customId.startsWith('share_pick:')) {
    const parts = customId.split(':')
    const pickKind = parts[1] ?? 'idea'
    const pickId = parts[2] ?? ''

    if (pickKind === 'vault') {
      return {
        type: 4,
        data: {
          content:
            '🔐 Vault links must be copied from the vault in the Kylrix app so the decryption key is included. ' +
            'Open **Vault**, tap the item, then use **Copy Public Link**.',
        },
      }
    }

    let sharePath = `/idea/${encodeURIComponent(pickId)}`
    let kindTitle = 'Idea'
    if (pickKind === 'goal') {
      sharePath = `/goal/${encodeURIComponent(pickId)}`
      kindTitle = 'Goal'
    } else if (pickKind === 'workspace') {
      sharePath = `/workspace/${encodeURIComponent(pickId)}`
      kindTitle = 'Workspace'
    }
    const shareUrl = `${appOrigin()}${sharePath}`

    return {
      type: 7,
      data: {
        embeds: [
          {
            title: `🔗 Share Link: ${kindTitle}`,
            description: `Here is the link for your **${kindTitle}**:\n\n👉 **[${shareUrl}](${shareUrl})**`,
            color: 0x06b6d4,
          },
        ],
        components: [
          {
            type: 1,
            components: [
              { type: 2, style: 5, label: 'Open Link', url: shareUrl },
              { type: 2, style: 1, label: 'All Ideas', custom_id: 'btn_ideas', emoji: { name: '💡' } },
              { type: 2, style: 2, label: 'Main Menu', custom_id: 'btn_main', emoji: { name: '🏠' } },
            ],
          },
        ],
      },
    }
  }

  return DASHBOARD(callerName, isLinked)
}

// ── Slash commands (type 2) ──

async function handleCommand(
  payload: DiscordPayload,
  actor: DiscordActor,
  callerId: string,
  callerName: string,
  isLinked: boolean,
): Promise<InteractionResponse> {
  const commandName = payload.data?.name ?? ''
  const commandType = payload.data?.type ?? 1
  const options = payload.data?.options ?? []
  const getOption = (name: string): unknown => options.find((option) => option.name === name)?.value

  if (
    commandType === 3 ||
    commandName === 'Save as Idea' ||
    commandName === 'save_as_idea' ||
    commandName === 'Save & Share' ||
    commandName === 'save_and_share'
  ) {
    const isShareMode = commandName === 'Save & Share' || commandName === 'save_and_share'
    const targetId = payload.data?.target_id
    const targetMessage = targetId ? payload.data?.resolved?.messages?.[targetId] : undefined
    const rawContent = targetMessage?.content || targetMessage?.attachments?.[0]?.url || ''
    if (!rawContent) {
      return { type: 4, data: { content: '❌ Target message contains no text or attachments to save.' } }
    }
    const title = extractTitleSnippet(rawContent)
    try {
      const idea = await createIdeaForDiscord(callerId, actor, { title, content: rawContent })
      const shareUrl = `${appOrigin()}/idea/${encodeURIComponent(idea.id)}`
      return {
        type: 4,
        data: {
          embeds: [
            {
              title: isShareMode ? `🔗 Idea Saved & Shared: ${idea.title}` : `💡 Idea Saved from Message: ${idea.title}`,
              description: isShareMode
                ? `👉 **[${shareUrl}](${shareUrl})**\n\n` +
                  (rawContent.length > 250 ? `> ${rawContent.slice(0, 250)}...` : `> ${rawContent}`)
                : rawContent.length > 300
                  ? `${rawContent.slice(0, 300)}...`
                  : `> ${rawContent}`,
              color: isShareMode ? 0x06b6d4 : 0x10b981,
            },
          ],
          components: [
            {
              type: 1,
              components: [
                { type: 2, style: 5, label: 'Open in Web', url: shareUrl },
                { type: 2, style: 1, label: 'Share Link', custom_id: `share_pick:idea:${idea.id}`, emoji: { name: '🔗' } },
                { type: 2, style: 2, label: 'Main Menu', custom_id: 'btn_main', emoji: { name: '🏠' } },
              ],
            },
          ],
        },
      }
    } catch (error) {
      return { type: 4, data: { content: `❌ Could not save message as idea: ${errorText(error, 'Error')}` } }
    }
  }

  switch (commandName) {
    case 'menu': {
      return { type: 4, data: buildMainDashboardEmbed(callerName, isLinked) }
    }

    case 'notes':
    case 'ideas': {
      if (!isLinked) return { type: 4, data: { content: NOT_LINKED_IDEAS } }
      const ideas = await listIdeasForDiscord(callerId, actor, 25).catch(() => [])
      return { type: 4, data: buildIdeasEmbed(ideas, isLinked) }
    }

    case 'note':
    case 'idea': {
      if (!isLinked) {
        return {
          type: 4,
          data: { content: `🔒 You are not connected to a ${BRAND} account. Use \`/menu\` or \`/pair\` to link your account to create ideas.` },
        }
      }
      const title = String(getOption('title') ?? 'Quick Idea')
      const content = String(getOption('content') ?? '')
      try {
        const idea = await createIdeaForDiscord(callerId, actor, { title, content })
        return {
          type: 4,
          data: {
            embeds: [
              {
                title: `💡 Idea: ${idea.title}`,
                description: content ? `> ${content.slice(0, 200)}` : '*(No content)*',
                color: 0xec4899,
              },
            ],
            components: [
              {
                type: 1,
                components: [
                  { type: 2, style: 5, label: 'Open in Web', url: `${appOrigin()}/idea/${idea.id}` },
                  { type: 2, style: 1, label: 'Share Link', custom_id: `share_pick:idea:${idea.id}`, emoji: { name: '🔗' } },
                  { type: 2, style: 2, label: 'All Ideas', custom_id: 'btn_ideas', emoji: { name: '💡' } },
                ],
              },
            ],
          },
        }
      } catch (error) {
        return { type: 4, data: { content: `❌ Idea creation failed: ${errorText(error, 'Error')}` } }
      }
    }

    case 'save': {
      const inputArg = String(getOption('message') ?? getOption('content') ?? getOption('text') ?? '').trim()
      const customTitle = String(getOption('title') ?? '').trim()
      const resolved = await resolveMessageForSave(payload, inputArg)
      if (!resolved?.content) {
        return {
          type: 4,
          data: {
            content:
              '❌ Could not find a message to save as an idea.\n\n**How to use `/save`:**\n' +
              '• Run `/save` directly after a message in the channel\n' +
              '• Reply to a message and invoke `/save`\n' +
              '• Pass text or a message link: `/save message: <text or link>`',
          },
        }
      }
      const rawContent = resolved.content
      const title = customTitle || extractTitleSnippet(rawContent)
      try {
        const idea = await createIdeaForDiscord(callerId, actor, { title, content: rawContent })
        return {
          type: 4,
          data: {
            embeds: [
              {
                title: `💡 Idea Saved: ${idea.title}`,
                description: rawContent.length > 250 ? `> ${rawContent.slice(0, 250)}...` : `> ${rawContent}`,
                color: 0x10b981,
                fields: [
                  { name: 'Author', value: resolved.authorName ? `@${resolved.authorName}` : callerName, inline: true },
                  { name: 'Source', value: resolved.sourceDesc, inline: true },
                ],
              },
            ],
            components: [
              {
                type: 1,
                components: [
                  { type: 2, style: 5, label: 'Open in Web', url: `${appOrigin()}/idea/${idea.id}` },
                  { type: 2, style: 1, label: 'Share Link', custom_id: `share_pick:idea:${idea.id}`, emoji: { name: '🔗' } },
                  { type: 2, style: 2, label: 'All Ideas', custom_id: 'btn_ideas', emoji: { name: '💡' } },
                ],
              },
            ],
          },
        }
      } catch (error) {
        return { type: 4, data: { content: `❌ Idea save failed: ${errorText(error, 'Error')}` } }
      }
    }

    case 'note_read':
    case 'idea_read': {
      const id = String(getOption('id') ?? '').trim()
      if (!id) return { type: 4, data: { content: '❌ Idea title or ID is required: `/idea_read id: <title>`' } }
      try {
        const resolved = await searchAndRankWorkspaceItems(callerId, actor, id, 'idea')
        if (resolved.exact) {
          const idea = await apiGetIdea(actor.userId, resolved.exact.id)
          return {
            type: 4,
            data: {
              embeds: [
                {
                  title: `💡 ${idea.title || 'Untitled Idea'}`,
                  description: idea.content ? idea.content : '*(No content)*',
                  color: 0xec4899,
                },
              ],
              components: [
                {
                  type: 1,
                  components: [
                    { type: 2, style: 5, label: 'Open in Web', url: `${appOrigin()}/idea/${idea.id}` },
                    { type: 2, style: 1, label: 'Share Link', custom_id: `share_pick:idea:${idea.id}`, emoji: { name: '🔗' } },
                    { type: 2, style: 4, label: 'Delete Idea', custom_id: `del_idea:${idea.id}`, emoji: { name: '🗑️' } },
                    { type: 2, style: 2, label: 'All Ideas', custom_id: 'btn_ideas', emoji: { name: '💡' } },
                  ],
                },
              ],
            },
          }
        }

        if (resolved.topMatches.length > 0) {
          return {
            type: 4,
            data: {
              embeds: [
                {
                  title: `🔍 Close Matches for "${id}"`,
                  description: 'Select which idea to open:',
                  color: 0xec4899,
                  fields: resolved.topMatches.map((match, index) => ({
                    name: `${index + 1}. 💡 ${match.title}`,
                    value: match.preview ? `> ${match.preview.slice(0, 80)}` : '*(No content)*',
                    inline: false,
                  })),
                },
              ],
              components: [
                {
                  type: 1,
                  components: resolved.topMatches.map((match) => ({
                    type: 2,
                    style: 1,
                    label: match.title.length > 25 ? `${match.title.slice(0, 22)}...` : match.title,
                    custom_id: `read_idea:${match.id}`,
                    emoji: { name: '📖' },
                  })),
                },
                {
                  type: 1,
                  components: [
                    { type: 2, style: 1, label: 'All Ideas', custom_id: 'btn_ideas', emoji: { name: '💡' } },
                    { type: 2, style: 2, label: 'Main Menu', custom_id: 'btn_main', emoji: { name: '🏠' } },
                  ],
                },
              ],
            },
          }
        }

        return { type: 4, data: { content: `❌ No ideas found matching "${id}". Use \`/ideas\` to see recent ideas.` } }
      } catch (error) {
        return { type: 4, data: { content: `❌ Could not read idea: ${errorText(error, 'Idea not found')}` } }
      }
    }

    case 'note_delete':
    case 'idea_delete': {
      const id = String(getOption('id') ?? '').trim()
      if (!id) return { type: 4, data: { content: '❌ Idea title or ID is required: `/idea_delete id: <title>`' } }
      try {
        const resolved = await searchAndRankWorkspaceItems(callerId, actor, id, 'idea')
        if (resolved.exact) {
          await apiDeleteIdea(actor.userId, resolved.exact.id)
          return {
            type: 4,
            data: {
              embeds: [
                { title: '🗑️ Idea Deleted', description: `**${resolved.exact.title}** was removed.`, color: 0xef4444 },
              ],
              components: [
                {
                  type: 1,
                  components: [
                    { type: 2, style: 1, label: 'Back to Ideas', custom_id: 'btn_ideas', emoji: { name: '💡' } },
                    { type: 2, style: 2, label: 'Main Menu', custom_id: 'btn_main', emoji: { name: '🏠' } },
                  ],
                },
              ],
            },
          }
        }

        if (resolved.topMatches.length > 0) {
          return {
            type: 4,
            data: {
              embeds: [
                {
                  title: `🔍 Close Matches to Delete for "${id}"`,
                  description: 'Select which idea to delete:',
                  color: 0xef4444,
                  fields: resolved.topMatches.map((match, index) => ({
                    name: `${index + 1}. 💡 ${match.title}`,
                    value: match.preview ? `> ${match.preview.slice(0, 80)}` : '*(No content)*',
                    inline: false,
                  })),
                },
              ],
              components: [
                {
                  type: 1,
                  components: resolved.topMatches.map((match) => ({
                    type: 2,
                    style: 4,
                    label: match.title.length > 25 ? `${match.title.slice(0, 22)}...` : match.title,
                    custom_id: `del_idea:${match.id}`,
                    emoji: { name: '🗑️' },
                  })),
                },
                {
                  type: 1,
                  components: [
                    { type: 2, style: 1, label: 'Back to Ideas', custom_id: 'btn_ideas', emoji: { name: '💡' } },
                    { type: 2, style: 2, label: 'Main Menu', custom_id: 'btn_main', emoji: { name: '🏠' } },
                  ],
                },
              ],
            },
          }
        }

        return { type: 4, data: { content: `❌ No ideas found matching "${id}" to delete.` } }
      } catch (error) {
        return { type: 4, data: { content: `❌ Idea deletion failed: ${errorText(error, 'Error')}` } }
      }
    }

    case 'goals': {
      if (!isLinked) return { type: 4, data: { content: NOT_LINKED_GOALS } }
      const goals = await listGoalsForDiscord(callerId, actor, 6).catch(() => [])
      return { type: 4, data: buildGoalsEmbed(goals, isLinked) }
    }

    case 'goal': {
      if (!isLinked) {
        return {
          type: 4,
          data: { content: `🔒 You are not connected to a ${BRAND} account. Use \`/menu\` or \`/pair\` to link your account to create goals.` },
        }
      }
      const title = String(getOption('title') ?? 'New Goal')
      const workspaceId = await activeWorkspaceId(callerId)
      try {
        const goal = await apiCreateGoal(actor.userId, {
          title,
          status: 'todo',
          ...(workspaceId ? { workspaceId } : {}),
        })
        const activeWs = getDiscordActiveWorkspace(callerId)
        return {
          type: 4,
          data: {
            embeds: [
              {
                title: `🎯 Goal: ${goal.title}`,
                description: activeWs ? `Goal added to workspace **${activeWs.name}**.` : 'Goal added to your list.',
                color: 0xa855f7,
              },
            ],
            components: [
              {
                type: 1,
                components: [
                  { type: 2, style: 3, label: 'Mark Done', custom_id: `done_goal:${goal.id}`, emoji: { name: '✅' } },
                  { type: 2, style: 5, label: 'Open in Web', url: `${appOrigin()}/goal/${goal.id}` },
                  { type: 2, style: 1, label: 'View All Goals', custom_id: 'btn_goals', emoji: { name: '🎯' } },
                ],
              },
            ],
          },
        }
      } catch (error) {
        return { type: 4, data: { content: `❌ Goal creation failed: ${errorText(error, 'Error')}` } }
      }
    }

    case 'goal_done': {
      const id = String(getOption('id') ?? '').trim()
      if (!id) return { type: 4, data: { content: '❌ Goal title or ID is required: `/goal_done id: <title>`' } }
      try {
        const resolved = await searchAndRankWorkspaceItems(callerId, actor, id, 'goal')
        if (resolved.exact) {
          const updated = await apiUpdateGoal(actor.userId, resolved.exact.id, { status: 'done' })
          return {
            type: 4,
            data: {
              embeds: [
                { title: '✅ Goal Completed!', description: `**${updated.title || 'Goal'}** marked as completed.`, color: 0x10b981 },
              ],
              components: [
                {
                  type: 1,
                  components: [
                    { type: 2, style: 1, label: 'Back to Goals', custom_id: 'btn_goals', emoji: { name: '🎯' } },
                    { type: 2, style: 2, label: 'Main Menu', custom_id: 'btn_main', emoji: { name: '🏠' } },
                  ],
                },
              ],
            },
          }
        }

        if (resolved.topMatches.length > 0) {
          return {
            type: 4,
            data: {
              embeds: [
                {
                  title: `🔍 Close Matches for "${id}"`,
                  description: 'Select which goal to mark completed:',
                  color: 0x10b981,
                  fields: resolved.topMatches.map((match, index) => ({
                    name: `${index + 1}. 🎯 ${match.title}`,
                    value: match.preview ? `> ${match.preview.slice(0, 80)}` : '*(No description)*',
                    inline: false,
                  })),
                },
              ],
              components: [
                {
                  type: 1,
                  components: resolved.topMatches.map((match) => ({
                    type: 2,
                    style: 3,
                    label: match.title.length > 25 ? `${match.title.slice(0, 22)}...` : match.title,
                    custom_id: `done_goal:${match.id}`,
                    emoji: { name: '✅' },
                  })),
                },
                {
                  type: 1,
                  components: [
                    { type: 2, style: 1, label: 'Back to Goals', custom_id: 'btn_goals', emoji: { name: '🎯' } },
                    { type: 2, style: 2, label: 'Main Menu', custom_id: 'btn_main', emoji: { name: '🏠' } },
                  ],
                },
              ],
            },
          }
        }

        return { type: 4, data: { content: `❌ No goals found matching "${id}". Use \`/goals\` to see active deliverables.` } }
      } catch (error) {
        return { type: 4, data: { content: `❌ Goal update failed: ${errorText(error, 'Error')}` } }
      }
    }

    case 'goal_delete': {
      const id = String(getOption('id') ?? '').trim()
      if (!id) return { type: 4, data: { content: '❌ Goal title or ID is required: `/goal_delete id: <title>`' } }
      try {
        const resolved = await searchAndRankWorkspaceItems(callerId, actor, id, 'goal')
        if (resolved.exact) {
          await apiDeleteGoal(actor.userId, resolved.exact.id)
          return {
            type: 4,
            data: {
              embeds: [
                { title: '🗑️ Goal Deleted', description: `**${resolved.exact.title}** was removed.`, color: 0xef4444 },
              ],
              components: [
                {
                  type: 1,
                  components: [
                    { type: 2, style: 1, label: 'Back to Goals', custom_id: 'btn_goals', emoji: { name: '🎯' } },
                    { type: 2, style: 2, label: 'Main Menu', custom_id: 'btn_main', emoji: { name: '🏠' } },
                  ],
                },
              ],
            },
          }
        }

        if (resolved.topMatches.length > 0) {
          return {
            type: 4,
            data: {
              embeds: [
                {
                  title: `🔍 Close Matches to Delete for "${id}"`,
                  description: 'Select which goal to delete:',
                  color: 0xef4444,
                  fields: resolved.topMatches.map((match, index) => ({
                    name: `${index + 1}. 🎯 ${match.title}`,
                    value: match.preview ? `> ${match.preview.slice(0, 80)}` : '*(No description)*',
                    inline: false,
                  })),
                },
              ],
              components: [
                {
                  type: 1,
                  components: resolved.topMatches.map((match) => ({
                    type: 2,
                    style: 4,
                    label: match.title.length > 25 ? `${match.title.slice(0, 22)}...` : match.title,
                    custom_id: `del_goal:${match.id}`,
                    emoji: { name: '🗑️' },
                  })),
                },
                {
                  type: 1,
                  components: [
                    { type: 2, style: 1, label: 'Back to Goals', custom_id: 'btn_goals', emoji: { name: '🎯' } },
                    { type: 2, style: 2, label: 'Main Menu', custom_id: 'btn_main', emoji: { name: '🏠' } },
                  ],
                },
              ],
            },
          }
        }

        return { type: 4, data: { content: `❌ No goals found matching "${id}" to delete.` } }
      } catch (error) {
        return { type: 4, data: { content: `❌ Goal deletion failed: ${errorText(error, 'Error')}` } }
      }
    }

    case 'workspace':
    case 'workspaces': {
      if (!isLinked) return { type: 4, data: { content: NOT_LINKED_WORKSPACES } }
      const action = String(getOption('action') ?? 'list').toLowerCase()
      const nameOrId = String(getOption('name') ?? '').trim()
      const workspaces = await apiListWorkspaces(actor.userId)
        .then((rows) => rows.slice(0, 20))
        .catch(() => [])
      let activeWs = getDiscordActiveWorkspace(callerId)

      if (action === 'create' && nameOrId) {
        try {
          const created = await apiCreateWorkspace(actor.userId, {
            name: nameOrId,
            description: 'Created via Discord bot',
          })
          activeWs = { id: created.id, name: created.name || nameOrId }
          await setDiscordActiveWorkspace(callerId, activeWs)
          return {
            type: 4,
            data: {
              embeds: [
                {
                  title: '🎉 Workspace Created & Activated!',
                  description: `Workspace **${created.name || nameOrId}** has been created and set as your active workspace 🟢\nID: \`${created.id}\``,
                  color: 0x10b981,
                },
              ],
              components: [
                {
                  type: 1,
                  components: [
                    { type: 2, style: 1, label: 'All Workspaces', custom_id: 'btn_workspaces', emoji: { name: '📂' } },
                    { type: 2, style: 2, label: 'Main Menu', custom_id: 'btn_main', emoji: { name: '🏠' } },
                  ],
                },
              ],
            },
          }
        } catch (error) {
          return { type: 4, data: { content: `❌ Failed to create workspace: ${errorText(error, 'Error')}` } }
        }
      }

      if (action === 'switch' && nameOrId) {
        if (nameOrId.toLowerCase() === 'personal' || nameOrId.toLowerCase() === 'default') {
          await setDiscordActiveWorkspace(callerId, null)
          return {
            type: 4,
            data: {
              embeds: [
                {
                  title: '🔄 Switched to Personal Workspace',
                  description: 'Your active workspace is now set to **Personal Workspace** 🟢',
                  color: 0x6366f1,
                },
              ],
              components: [
                {
                  type: 1,
                  components: [
                    { type: 2, style: 1, label: 'All Workspaces', custom_id: 'btn_workspaces', emoji: { name: '📂' } },
                    { type: 2, style: 2, label: 'Main Menu', custom_id: 'btn_main', emoji: { name: '🏠' } },
                  ],
                },
              ],
            },
          }
        }

        const match = workspaces.find(
          (workspace) =>
            workspace.id === nameOrId ||
            (workspace.name && workspace.name.toLowerCase() === nameOrId.toLowerCase()) ||
            (workspace.name && workspace.name.toLowerCase().includes(nameOrId.toLowerCase())),
        )
        if (!match) {
          return { type: 4, data: { content: `❌ Workspace "${nameOrId}" not found. Run \`/workspaces\` to view your list.` } }
        }
        activeWs = { id: match.id, name: match.name || match.id }
        await setDiscordActiveWorkspace(callerId, activeWs)
        return {
          type: 4,
          data: {
            embeds: [
              {
                title: '🔄 Active Workspace Switched!',
                description: `Switched active workspace to **${match.name || match.id}** 🟢\nNew ideas and goals created via Discord will now target this workspace.`,
                color: 0x6366f1,
              },
            ],
            components: [
              {
                type: 1,
                components: [
                  { type: 2, style: 1, label: 'View Ideas', custom_id: 'btn_ideas', emoji: { name: '💡' } },
                  { type: 2, style: 1, label: 'View Goals', custom_id: 'btn_goals', emoji: { name: '🎯' } },
                  { type: 2, style: 2, label: 'All Workspaces', custom_id: 'btn_workspaces', emoji: { name: '📂' } },
                ],
              },
            ],
          },
        }
      }

      if (action === 'delete' && nameOrId) {
        const match = workspaces.find(
          (workspace) =>
            workspace.id === nameOrId ||
            (workspace.name && workspace.name.toLowerCase() === nameOrId.toLowerCase()),
        )
        if (!match) return { type: 4, data: { content: `❌ Workspace "${nameOrId}" not found.` } }
        try {
          await apiDeleteWorkspace(actor.userId, match.id)
          if (activeWs?.id === match.id) await setDiscordActiveWorkspace(callerId, null)
          return {
            type: 4,
            data: {
              embeds: [
                { title: '🗑️ Workspace Deleted', description: `Workspace **${match.name || match.id}** has been removed.`, color: 0xef4444 },
              ],
              components: [
                {
                  type: 1,
                  components: [
                    { type: 2, style: 1, label: 'All Workspaces', custom_id: 'btn_workspaces', emoji: { name: '📂' } },
                    { type: 2, style: 2, label: 'Main Menu', custom_id: 'btn_main', emoji: { name: '🏠' } },
                  ],
                },
              ],
            },
          }
        } catch (error) {
          return { type: 4, data: { content: `❌ Failed to delete workspace: ${errorText(error, 'Error')}` } }
        }
      }

      return { type: 4, data: buildWorkspacesEmbed(workspaces, activeWs?.id) }
    }

    case 'pair': {
      try {
        return { type: 4, data: await buildPairingEmbed(callerName, callerId) }
      } catch (error) {
        return { type: 4, data: { content: `❌ Pairing request failed: ${errorText(error, 'Error')}` } }
      }
    }

    case 'link': {
      const token = String(getOption('token') ?? '').trim()
      if (!token) {
        return { type: 4, data: { content: '❌ Missing token. Please provide your Personal Access Token: `/link token: kyl_pat_...`' } }
      }
      try {
        const verified = await verifyBearer(token)
        if (verified && isBoundCollaboratorToken(verified)) {
          return {
            type: 4,
            data: {
              content:
                '❌ Scoped keys only access their assigned objects and cannot link a Discord account. Use a full personal token instead.',
            },
          }
        }
        if (!verified?.userId) {
          return {
            type: 4,
            data: {
              content:
                '❌ Invalid or expired token.\n' +
                `Generate a Personal Access Token in **Settings > Developer Tokens** at ${appOrigin()}/app, then try \`/link <token>\`.`,
            },
          }
        }
        if (await isUserLocked(verified.userId)) {
          return {
            type: 4,
            data: { content: '🔒 This account is locked. Unlock it from the app first.' },
          }
        }
        await linkDiscordUserAccount(callerId, verified.userId, callerName)
        return {
          type: 4,
          data: {
            embeds: [
              {
                title: `🎉 ${BRAND} Account Linked!`,
                description:
                  `Your Discord user **${callerName}** is now linked to ${BRAND} account **\`${verified.userId}\`**.\n\n` +
                  'You can now access your ideas, goals, and workspaces directly from Discord!',
                color: 0x10b981,
              },
            ],
            components: [
              {
                type: 1,
                components: [
                  { type: 2, style: 1, label: 'View Ideas', custom_id: 'btn_ideas', emoji: { name: '💡' } },
                  { type: 2, style: 1, label: 'View Goals', custom_id: 'btn_goals', emoji: { name: '🎯' } },
                  { type: 2, style: 2, label: 'Main Menu', custom_id: 'btn_main', emoji: { name: '🏠' } },
                ],
              },
            ],
          },
        }
      } catch (error) {
        if (error instanceof TokenRateLimitError) {
          return {
            type: 4,
            data: {
              content: `❌ Too many requests. Try again${error.retryAfter ? ` in ${error.retryAfter}s` : ' shortly'}.`,
            },
          }
        }
        return { type: 4, data: { content: `❌ Account link failed: ${errorText(error, 'Error')}` } }
      }
    }

    case 'unlink': {
      await unlinkDiscordUserAccount(callerId)
      return {
        type: 4,
        data: {
          embeds: [
            {
              title: `👋 Disconnected from ${BRAND}`,
              description: `Your Discord account has been disconnected from ${BRAND}. Use \`/pair\` anytime to reconnect!`,
              color: 0x6b7280,
            },
          ],
          components: [
            {
              type: 1,
              components: [
                { type: 2, style: 1, label: 'Pair Account', custom_id: 'btn_pair', emoji: { name: '🔗' } },
                { type: 2, style: 2, label: 'Main Menu', custom_id: 'btn_main', emoji: { name: '🏠' } },
              ],
            },
          ],
        },
      }
    }

    case 'whoami': {
      const [profile, billing] = await Promise.all([
        apiProfile(actor.userId).catch(() => null),
        apiBillingStatus(actor.userId).catch(() => null),
      ])
      const tier = billing?.tier ?? profile?.tier ?? 'FREE'
      return {
        type: 4,
        data: {
          embeds: [
            {
              title: `👤 ${BRAND} Identity & Session`,
              description: `Account details for **${callerName}**:`,
              color: isLinked ? 0x10b981 : 0xf59e0b,
              fields: [
                { name: 'Status', value: isLinked ? '🟢 Connected' : 'Not linked (run `/pair`)', inline: true },
                { name: 'Plan', value: `**${tier}**`, inline: true },
              ],
            },
          ],
          components: [
            {
              type: 1,
              components: [
                isLinked
                  ? { type: 2, style: 2, label: 'Settings', custom_id: 'btn_settings', emoji: { name: '⚙️' } }
                  : { type: 2, style: 1, label: 'Pair Account', custom_id: 'btn_pair', emoji: { name: '🔗' } },
                { type: 2, style: 2, label: 'Main Menu', custom_id: 'btn_main', emoji: { name: '🏠' } },
              ],
            },
          ],
        },
      }
    }

    case 'settings': {
      const [profile, billing] = await Promise.all([
        apiProfile(actor.userId).catch(() => null),
        apiBillingStatus(actor.userId).catch(() => null),
      ])
      return { type: 4, data: buildSettingsEmbed(profile, billing, callerName, isLinked) }
    }

    case 'agent': {
      const prompt = String(getOption('prompt') ?? '').trim()
      if (!prompt) return { type: 4, data: { content: '❌ Please provide a prompt: `/agent prompt: <task>`' } }
      if (!isLinked) {
        return {
          type: 4,
          data: { content: `🔒 You are not connected to a ${BRAND} account. Use \`/menu\` or \`/pair\` to link your account before sending agent tasks.` },
        }
      }
      try {
        const activeWs = getDiscordActiveWorkspace(callerId)
        const result = await runAgentTask({
          userId: actor.userId,
          prompt,
          workspaceId: activeWs?.id,
          workspaceName: activeWs?.name,
        })
        if (!result.success) {
          return { type: 4, data: { content: `❌ ${result.error || 'Agent task failed.'}` } }
        }
        const description =
          `**Task:** "${prompt.slice(0, 100)}"\n\n` +
          `**Output:**\n${result.output.slice(0, 1500)}\n\n` +
          (result.createdItems?.ideaId
            ? `💾 *Saved to workspace idea \`${result.createdItems.ideaId}\`*\n`
            : '') +
          `⚡ *Engine: ${result.provider === 'workers-ai' ? 'Cloudflare Workers AI (Edge GPU)' : result.provider}*`
        const components: Component[] = [
          {
            type: 1,
            components: [
              { type: 2, style: 2, label: '💡 View Ideas', custom_id: 'btn_notes', emoji: { name: '💡' } },
              { type: 2, style: 2, label: '🎯 View Goals', custom_id: 'btn_goals', emoji: { name: '🎯' } },
              ...(result.createdItems?.ideaId
                ? [
                    {
                      type: 2,
                      style: 5,
                      label: 'Open in Web',
                      url: `${appOrigin()}/idea/${encodeURIComponent(result.createdItems.ideaId)}`,
                    },
                  ]
                : [{ type: 2, style: 5, label: '🌐 Open App', url: `${appOrigin()}/app` }]),
            ],
          },
        ]
        return {
          type: 4,
          data: {
            embeds: [
              {
                title: `🤖 Autonomous Agent Run${activeWs ? ` (📁 ${activeWs.name})` : ''}`,
                description,
                color: 0x10b981,
              },
            ],
            components,
          },
        }
      } catch (error) {
        return {
          type: 4,
          data: {
            embeds: [
              {
                title: '❌ Agent Task Failed',
                description: errorText(error, 'Execution error'),
                color: 0xef4444,
              },
            ],
          },
        }
      }
    }

    case 'search': {
      const query = String(getOption('query') ?? '').trim()
      if (!query) return { type: 4, data: { content: '❌ Search keyword is required: `/search query: <keyword>`' } }
      if (!isLinked) {
        return {
          type: 4,
          data: {
            content: `🔒 You are not connected to a ${BRAND} account. Use \`/menu\` or \`/pair\` to link your account before searching your goals and ideas.`,
          },
        }
      }
      try {
        const qLower = query.toLowerCase()
        const [ideas, goals] = await Promise.all([
          listIdeasForDiscord(callerId, actor, 15).catch(() => []),
          listGoalsForDiscord(callerId, actor, 15).catch(() => []),
        ])
        const matchedIdeas = ideas.filter(
          (idea) =>
            (idea.title && idea.title.toLowerCase().includes(qLower)) ||
            (idea.content && idea.content.toLowerCase().includes(qLower)),
        )
        const matchedGoals = goals.filter(
          (goal) =>
            (goal.title && goal.title.toLowerCase().includes(qLower)) ||
            (goal.description && goal.description.toLowerCase().includes(qLower)),
        )
        const totalMatches = matchedIdeas.length + matchedGoals.length

        if (totalMatches === 0) {
          return {
            type: 4,
            data: {
              embeds: [
                {
                  title: `🔍 No Results for "${query}"`,
                  description: 'No items matched your search keyword.',
                  color: 0x6b7280,
                },
              ],
              components: [
                {
                  type: 1,
                  components: [
                    { type: 2, style: 2, label: 'Main Menu', custom_id: 'btn_main', emoji: { name: '🏠' } },
                    { type: 2, style: 5, label: 'Search in App', url: `${appOrigin()}/ideas?search=${encodeURIComponent(query)}` },
                  ],
                },
              ],
            },
          }
        }

        const fields: EmbedField[] = []
        const selectOptions: Component[] = []

        if (matchedIdeas.length > 0) {
          fields.push({
            name: `💡 Ideas (${matchedIdeas.length})`,
            value: matchedIdeas
              .slice(0, 4)
              .map((idea) => `• **${idea.title || 'Untitled'}**`)
              .join('\n'),
            inline: false,
          })
          matchedIdeas.slice(0, 10).forEach((idea) => {
            selectOptions.push({
              label: `Idea: ${(idea.title || 'Untitled Idea').slice(0, 80)}`,
              value: `search_pick_idea:${idea.id}`,
              description: (idea.content || '').replace(/\n/g, ' ').slice(0, 50) || 'View idea',
              emoji: { name: '💡' },
            })
          })
        }

        if (matchedGoals.length > 0) {
          fields.push({
            name: `🎯 Goals (${matchedGoals.length})`,
            value: matchedGoals
              .slice(0, 4)
              .map((goal) => `• [${isGoalDone(goal.status) ? '✅' : '⏳'}] **${goal.title || 'Goal'}**`)
              .join('\n'),
            inline: false,
          })
          matchedGoals.slice(0, 10).forEach((goal) => {
            selectOptions.push({
              label: `Goal: ${(goal.title || 'Untitled Goal').slice(0, 80)}`,
              value: `search_pick_goal:${goal.id}`,
              description: isGoalDone(goal.status) ? 'Completed' : 'In progress',
              emoji: { name: isGoalDone(goal.status) ? '✅' : '🎯' },
            })
          })
        }

        const components: Array<ActionRow | Component> = []
        if (selectOptions.length > 0) {
          components.push({
            type: 1,
            components: [
              {
                type: 3,
                custom_id: 'kylrix_search_select',
                placeholder: 'Select an item to view...',
                options: selectOptions.slice(0, 25),
              },
            ],
          })
        }
        components.push({
          type: 1,
          components: [
            { type: 2, style: 2, label: 'Main Menu', custom_id: 'btn_main', emoji: { name: '🏠' } },
            { type: 2, style: 5, label: 'Open in App', url: `${appOrigin()}/app` },
          ],
        })

        return {
          type: 4,
          data: {
            embeds: [
              {
                title: `🔍 Search Results: "${query}"`,
                description: `Found **${totalMatches}** matching items:`,
                color: 0x3b82f6,
                fields,
              },
            ],
            components,
          },
        }
      } catch (error) {
        return { type: 4, data: { content: `❌ Search error: ${errorText(error, 'Failed to search')}` } }
      }
    }

    case 'share': {
      const kind = String(getOption('kind') ?? '').trim().toLowerCase()
      const rawTarget = String(getOption('item') ?? getOption('id') ?? getOption('query') ?? '').trim()

      if (!rawTarget) {
        const resolved = await resolveMessageForSave(payload)
        if (resolved?.content) {
          const rawContent = resolved.content
          const title = extractTitleSnippet(rawContent)
          try {
            const idea = await createIdeaForDiscord(callerId, actor, { title, content: rawContent })
            const shareUrl = `${appOrigin()}/idea/${encodeURIComponent(idea.id)}`
            return {
              type: 4,
              data: {
                embeds: [
                  {
                    title: `🔗 Idea Saved & Shared: ${idea.title}`,
                    description:
                      `👉 **[${shareUrl}](${shareUrl})**\n\n` +
                      (rawContent.length > 200 ? `> ${rawContent.slice(0, 200)}...` : `> ${rawContent}`),
                    color: 0x06b6d4,
                  },
                ],
                components: [
                  {
                    type: 1,
                    components: [
                      { type: 2, style: 5, label: 'Open Link', url: shareUrl },
                      { type: 2, style: 2, label: 'Main Menu', custom_id: 'btn_main', emoji: { name: '🏠' } },
                    ],
                  },
                ],
              },
            }
          } catch (error) {
            return { type: 4, data: { content: `❌ Failed to save & share idea: ${errorText(error, 'Error')}` } }
          }
        }

        return {
          type: 4,
          data: {
            content:
              '❌ Could not find a message to save & share.\n\n' +
              '**How to use `/share`:**\n' +
              '• Reply to a message and run `/share`\n' +
              '• Run `/share` directly after a message\n' +
              '• Share existing item: `/share item: <title>`',
          },
        }
      }

      try {
        const resolved = await searchAndRankWorkspaceItems(callerId, actor, rawTarget, kind)
        if (resolved.exact) {
          if (resolved.exact.kind === 'vault') {
            return {
              type: 4,
              data: {
                content:
                  '🔐 Vault links must be copied from the vault in the Kylrix app so the decryption key is included. ' +
                  'Open **Vault**, tap the item, then use **Copy Public Link**.',
              },
            }
          }
          const { title, shareUrl } = resolved.exact
          return {
            type: 4,
            data: {
              embeds: [{ title: `🔗 Share Link: ${title}`, description: `👉 **[${shareUrl}](${shareUrl})**`, color: 0x06b6d4 }],
              components: [
                {
                  type: 1,
                  components: [
                    { type: 2, style: 5, label: 'Open Link', url: shareUrl },
                    { type: 2, style: 2, label: 'Main Menu', custom_id: 'btn_main', emoji: { name: '🏠' } },
                  ],
                },
              ],
            },
          }
        }

        if (resolved.topMatches.length > 0) {
          return {
            type: 4,
            data: {
              embeds: [
                {
                  title: `🔍 Close Matches for "${rawTarget}"`,
                  description: 'Select which item to share:',
                  color: 0x3b82f6,
                  fields: resolved.topMatches.map((match, index) => ({
                    name: `${match.emojiChar} ${index + 1}. ${match.title}`,
                    value: `Type: **${match.kindTitle}**${match.preview ? `\n> ${match.preview.slice(0, 80)}` : ''}`,
                    inline: false,
                  })),
                },
              ],
              components: [
                {
                  type: 1,
                  components: resolved.topMatches.map((match) => ({
                    type: 2,
                    style: 1,
                    label: match.title.length > 25 ? `${match.title.slice(0, 22)}...` : match.title,
                    custom_id: `share_pick:${match.kindKey}:${match.id}`,
                    emoji: { name: match.emojiChar },
                  })),
                },
                {
                  type: 1,
                  components: [
                    { type: 2, style: 2, label: 'Main Menu', custom_id: 'btn_main', emoji: { name: '🏠' } },
                  ],
                },
              ],
            },
          }
        }

        return {
          type: 4,
          data: {
            embeds: [
              {
                title: `🔍 No Matches for "${rawTarget}"`,
                description:
                  `Could not find any items matching "${rawTarget}".\n\n` +
                  '• Try searching keywords with `/search query: <keyword>`\n' +
                  '• Or list recent ideas with `/ideas` or goals with `/goals`',
                color: 0xef4444,
              },
            ],
            components: [
              {
                type: 1,
                components: [
                  { type: 2, style: 1, label: 'View Ideas', custom_id: 'btn_ideas', emoji: { name: '💡' } },
                  { type: 2, style: 1, label: 'View Goals', custom_id: 'btn_goals', emoji: { name: '🎯' } },
                  { type: 2, style: 2, label: 'Main Menu', custom_id: 'btn_main', emoji: { name: '🏠' } },
                ],
              },
            ],
          },
        }
      } catch (error) {
        return { type: 4, data: { content: `❌ Share lookup failed: ${errorText(error, 'Error')}` } }
      }
    }

    case 'help':
    default:
      return { type: 4, data: buildMainDashboardEmbed(callerName, isLinked) }
  }
}

// ── Request entry points ──

export async function handleDiscordPost(request: Request): Promise<Response> {
  const rawBody = await request.text()
  const isProduction = process.env.NODE_ENV === 'production'
  const botAuthorized = hasValidBotBearer(request)

  let payload: DiscordPayload = {}
  try {
    payload = JSON.parse(rawBody || '{}') as DiscordPayload
  } catch {
    payload = {}
  }

  const discordPublicKey = process.env.DISCORD_PUBLIC_KEY ?? ''
  if (isProduction && !discordPublicKey && !botAuthorized) {
    return json({ ok: false, error: 'Discord integration is not configured' }, 503)
  }
  const signedByDiscord =
    Boolean(discordPublicKey) &&
    (await verifyDiscordSignature({
      rawBody,
      signature: request.headers.get('x-signature-ed25519') ?? '',
      timestamp: request.headers.get('x-signature-timestamp') ?? '',
      clientPublicKey: discordPublicKey,
    }))
  if (!signedByDiscord && !botAuthorized && (isProduction || discordPublicKey)) {
    return new Response('Invalid request signature', { status: 401 })
  }

  if (payload.action === 'register_commands' || payload.action === 'sync_commands') {
    const result = await registerDiscordCommands({
      botToken: payload.botToken,
      applicationId: payload.applicationId,
    })
    return json(result)
  }

  if (
    payload.action === 'notify' ||
    payload.action === 'broadcast_agent_update' ||
    Boolean(payload.webhookUrl)
  ) {
    const webhookUrl = payload.webhookUrl ?? process.env.DISCORD_DEFAULT_WEBHOOK_URL
    if (!webhookUrl) return json({ ok: false, error: 'Missing webhookUrl' }, 400)
    if (!isValidDiscordWebhookUrl(webhookUrl)) {
      return json({ ok: false, error: 'Invalid or disallowed webhookUrl' }, 400)
    }
    try {
      const messageBody: Record<string, unknown> = {
        content: payload.content ?? '',
        embeds: payload.embeds ?? (payload.embed ? [payload.embed] : undefined),
      }
      if (payload.action === 'broadcast_agent_update') {
        messageBody.embeds = [
          {
            title: `🤖 Agent ${payload.agentName || 'Autonomous Agent'} Update`,
            description:
              (typeof (payload as { message?: unknown }).message === 'string'
                ? (payload as { message?: string }).message
                : payload.message?.content) ?? `New agentic action executed in workspace.`,
            color: 0x6366f1,
            fields: [
              { name: 'Workspace', value: payload.workspaceTitle || 'Default Workspace', inline: true },
              { name: 'Timestamp', value: new Date().toISOString(), inline: true },
            ],
            footer: { text: `${BRAND} Autonomous Agent System • kylrix.tech` },
          },
        ]
      }
      const response = await fetch(webhookUrl, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(messageBody),
        signal: AbortSignal.timeout(5000),
      })
      if (!response.ok) {
        return json({ ok: false, status: response.status, error: await response.text().catch(() => '') }, 502)
      }
      return json({ ok: true, dispatched: true })
    } catch (error) {
      return json({ ok: false, error: errorText(error, 'Dispatch error') }, 500)
    }
  }

  if (payload.type === 1) return json({ type: 1 })

  const user = payload.user ?? payload.member?.user ?? {}
  const callerName = user.global_name ?? user.username ?? 'User'
  const callerId = user.id ?? 'default_user'
  const isExistingEphemeral = Boolean((payload.message?.flags ?? 0) & 64)
  const respond = ephemeralResponder(isExistingEphemeral)

  if (payload.type === 3) {
    const invokingUser =
      payload.message?.interaction_metadata?.user?.id ?? payload.message?.interaction?.user?.id
    if (invokingUser && invokingUser !== callerId) {
      return respond({
        type: 4,
        data: {
          content: `❌ You cannot interact with another user's ${BRAND} session. Type \`/menu\` to open your own private session.`,
        },
      })
    }
  }

  const { actor, isLinked } = await resolveActorForDiscordUser(callerId, callerName)

  if (payload.type === 3) {
    return respond(await handleComponent(payload, actor, callerId, callerName, isLinked))
  }

  if (payload.type === 2) {
    return respond(await handleCommand(payload, actor, callerId, callerName, isLinked))
  }

  return json({ ok: true, status: 'ready', timestamp: new Date().toISOString() })
}

export async function handleDiscordGet(request: Request): Promise<Response> {
  const url = new URL(request.url)
  const sync = url.searchParams.get('sync')
  if (sync === 'true' || sync === 'commands') {
    if (process.env.NODE_ENV === 'production' && !hasValidBotBearer(request)) {
      return json({ ok: false, error: 'Unauthorized' }, 401)
    }
    const result = await registerDiscordCommands()
    return json({
      ok: result.ok,
      service: 'kylrix-discord-bot',
      syncResult: result,
      commandCount: DISCORD_SLASH_COMMANDS.length,
      commands: DISCORD_SLASH_COMMANDS.map((command) => `/${command.name}`),
    })
  }

  const applicationId =
    process.env.DISCORD_APPLICATION_ID ?? process.env.NEXT_PUBLIC_DISCORD_APPLICATION_ID ?? ''
  const installUrl = applicationId
    ? `https://discord.com/oauth2/authorize?client_id=${applicationId}&scope=bot+applications.commands&permissions=277025778752&integration_type=0`
    : null

  return json({
    ok: true,
    service: 'kylrix-discord-bot',
    status: 'online',
    applicationId: applicationId || undefined,
    installUrl: installUrl || undefined,
    commands: DISCORD_SLASH_COMMANDS.map((command) => `/${command.name}`),
  })
}
