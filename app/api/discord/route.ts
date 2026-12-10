import { NextRequest, NextResponse as NextServerResponse } from 'next/server';
import crypto from 'node:crypto';
import { AsyncLocalStorage } from 'node:async_hooks';
import { ApiResources } from '@/lib/api/resources';
import type { ApiActor } from '@/lib/api/guard';
import { PairingService } from '@/lib/services/pairing';
import { PatService } from '@/lib/services/pats';
import { systemTables } from '@/lib/data/system-tables';
import { KYLRIX_CONFIG } from '@/lib/data';
import { ulid } from '@/lib/utils/ulid';
import { db } from '@/lib/db';
import * as schema from '@/lib/db/schema';
import { eq, and, or } from 'drizzle-orm';
import { getProductName } from '@/lib/config/product';

const BRAND = getProductName();

interface DiscordInteractionContext {
  isExistingEphemeral: boolean;
}

const interactionContext = new AsyncLocalStorage<DiscordInteractionContext>();

/**
 * Hard-Ephemeral Response Proxy:
 * Enforces Discord MessageFlags.EPHEMERAL (64) on all interaction responses (types 4 and 7).
 * Retroactively secures messages in public channels by automatically converting type 7 (UPDATE_MESSAGE)
 * into type 4 (CHANNEL_MESSAGE_WITH_SOURCE) with flags: 64 whenever the source message is not ephemeral,
 * completely preventing user notes/goals/ideas/sessions from ever leaking into public Discord channels.
 */
const NextResponse = Object.assign(
  function NextResponse(...args: ConstructorParameters<typeof NextServerResponse>) {
    return new NextServerResponse(...args);
  },
  NextServerResponse,
  {
    json: (body: any, init?: any) => {
      if (body && typeof body === 'object' && (body.type === 4 || body.type === 7)) {
        let type = body.type;
        let data = body.data;
        if (data) {
          data = { ...data, flags: (data.flags || 0) | 64 };
        } else {
          data = { flags: 64 };
        }
        const ctx = interactionContext.getStore();
        if (type === 7 && ctx && !ctx.isExistingEphemeral) {
          type = 4;
        }
        return NextServerResponse.json({ ...body, type, data }, init);
      }
      return NextServerResponse.json(body, init);
    },
  }
);

/**
 * Validates Discord interaction Ed25519 signature via Node native crypto.
 * Enforces strict 64-hex char (32-byte) public key and 128-hex char (64-byte)
 * signature input validation prior to ASN.1 SPKI parsing to protect against
 * malformed key buffer allocations and signature parsing exceptions.
 */
export function verifyDiscordSignature({
  rawBody,
  signature,
  timestamp,
  clientPublicKey,
}: {
  rawBody: string;
  signature: string;
  timestamp: string;
  clientPublicKey: string;
}): boolean {
  if (!signature || !timestamp || !clientPublicKey) return false;
  // Strict format check: Ed25519 raw public key must be exactly 32 bytes (64 hex characters)
  // and Ed25519 signature must be exactly 64 bytes (128 hex characters)
  if (!/^[0-9a-fA-F]{64}$/.test(clientPublicKey) || !/^[0-9a-fA-F]{128}$/.test(signature)) {
    return false;
  }

  try {
    const keyObject = crypto.createPublicKey({
      key: Buffer.concat([
        Buffer.from('302a300506032b6570032100', 'hex'), // ed25519 SPKI ASN.1 header
        Buffer.from(clientPublicKey, 'hex'),
      ]),
      format: 'der',
      type: 'spki',
    });
    const data = Buffer.from(timestamp + rawBody);
    const sig = Buffer.from(signature, 'hex');
    return crypto.verify(null, data, keyObject, sig);
  } catch {
    return false;
  }
}

/**
 * SSRF guard: strictly allow only legitimate Discord webhook endpoints.
 * Guards against SSRF, internal port scanning, credential smuggling, and path traversal
 * by enforcing HTTPS, standard port 443, no userinfo, allowed Discord domains, and
 * valid Discord webhook snowflake ID and token path format (/api/webhooks/<id>/<token>).
 */
const DISCORD_WEBHOOK_PATH_REGEX = /^\/api\/webhooks\/\d{15,21}\/[\w-]{20,100}\/?$/;

export function isValidDiscordWebhookUrl(urlStr: string | null | undefined): boolean {
  if (!urlStr || typeof urlStr !== 'string') return false;
  try {
    const url = new URL(urlStr);
    if (url.protocol !== 'https:') return false;
    // Block credential smuggling via userinfo
    if (url.username || url.password) return false;
    // Block internal port scanning and non-standard ports
    if (url.port && url.port !== '443') return false;

    const hostname = url.hostname.toLowerCase().replace(/\.+$/, '');
    const isDiscordDomain =
      hostname === 'discord.com' ||
      hostname === 'discordapp.com' ||
      hostname.endsWith('.discord.com') ||
      hostname.endsWith('.discordapp.com');
    if (!isDiscordDomain) return false;

    // Discord webhooks have the structure /api/webhooks/{webhook.id}/{webhook.token}
    return DISCORD_WEBHOOK_PATH_REGEX.test(url.pathname);
  } catch {
    return false;
  }
}

// Discord Contexts: 0 = GUILD, 1 = BOT_DM, 2 = PRIVATE_CHANNEL (DMs/Group DMs)
// Integration Types: 0 = GUILD_INSTALL, 1 = USER_INSTALL
const DEFAULT_COMMAND_SETTINGS = {
  integration_types: [0, 1],
  contexts: [0, 1, 2],
};

export const DISCORD_SLASH_COMMANDS = [
  {
    name: 'menu',
    description: 'Open the interactive ' + BRAND + ' dashboard',
    ...DEFAULT_COMMAND_SETTINGS,
  },
  {
    name: 'help',
    description: 'Show ' + BRAND + ' bot commands and quick guide',
    ...DEFAULT_COMMAND_SETTINGS,
  },
  {
    name: 'ideas',
    description: 'View your recent ideas',
    ...DEFAULT_COMMAND_SETTINGS,
  },
  {
    name: 'idea',
    description: 'Create a new idea',
    ...DEFAULT_COMMAND_SETTINGS,
    options: [
      {
        name: 'title',
        description: 'Title of your idea',
        type: 3, // STRING
        required: true,
      },
      {
        name: 'content',
        description: 'Optional idea details',
        type: 3, // STRING
        required: false,
      },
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
        type: 3, // STRING
        required: false,
      },
      {
        name: 'title',
        description: 'Optional custom title',
        type: 3, // STRING
        required: false,
      },
    ],
  },
  {
    name: 'Save as Idea',
    type: 3, // MESSAGE context menu command
    ...DEFAULT_COMMAND_SETTINGS,
  },
  {
    name: 'Save & Share',
    type: 3, // MESSAGE context menu command
    ...DEFAULT_COMMAND_SETTINGS,
  },
  {
    name: 'idea_read',
    description: 'View an idea by title or ID',
    ...DEFAULT_COMMAND_SETTINGS,
    options: [
      {
        name: 'id',
        description: 'Title or ID of the idea to view',
        type: 3, // STRING
        required: true,
      },
    ],
  },
  {
    name: 'idea_delete',
    description: 'Delete an idea by title or ID',
    ...DEFAULT_COMMAND_SETTINGS,
    options: [
      {
        name: 'id',
        description: 'Title or ID of the idea to delete',
        type: 3, // STRING
        required: true,
      },
    ],
  },
  {
    name: 'goals',
    description: 'View your goals and deliverables',
    ...DEFAULT_COMMAND_SETTINGS,
  },
  {
    name: 'goal',
    description: 'Create a new goal',
    ...DEFAULT_COMMAND_SETTINGS,
    options: [
      {
        name: 'title',
        description: 'Goal title',
        type: 3, // STRING
        required: true,
      },
    ],
  },
  {
    name: 'goal_done',
    description: 'Mark a goal as completed',
    ...DEFAULT_COMMAND_SETTINGS,
    options: [
      {
        name: 'id',
        description: 'Title or ID of the goal to complete',
        type: 3, // STRING
        required: true,
      },
    ],
  },
  {
    name: 'goal_delete',
    description: 'Delete a goal by title or ID',
    ...DEFAULT_COMMAND_SETTINGS,
    options: [
      {
        name: 'id',
        description: 'Title or ID of the goal to delete',
        type: 3, // STRING
        required: true,
      },
    ],
  },
  {
    name: 'workspaces',
    description: 'List, switch, create, or delete workspaces',
    ...DEFAULT_COMMAND_SETTINGS,
    options: [
      {
        name: 'action',
        description: 'Action: list, switch, create, or delete',
        type: 3, // STRING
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
        type: 3, // STRING
        required: false,
      },
    ],
  },
  {
    name: 'workspace',
    description: 'Switch, create, or manage a workspace',
    ...DEFAULT_COMMAND_SETTINGS,
    options: [
      {
        name: 'action',
        description: 'Action: switch, create, delete, or list',
        type: 3, // STRING
        required: false,
        choices: [
          { name: 'Switch Active Workspace', value: 'switch' },
          { name: 'Create Workspace', value: 'create' },
          { name: 'Delete Workspace', value: 'delete' },
          { name: 'List Workspaces', value: 'list' },
        ],
      },
      {
        name: 'name',
        description: 'Workspace name or ID',
        type: 3, // STRING
        required: false,
      },
    ],
  },
  {
    name: 'pair',
    description: 'Connect your ' + BRAND + ' account',
    ...DEFAULT_COMMAND_SETTINGS,
  },
  {
    name: 'link',
    description: 'Connect with a Personal Access Token',
    ...DEFAULT_COMMAND_SETTINGS,
    options: [
      {
        name: 'token',
        description: 'Your ' + BRAND + ' Personal Access Token',
        type: 3, // STRING
        required: true,
      },
    ],
  },
  {
    name: 'unlink',
    description: 'Disconnect your ' + BRAND + ' account',
    ...DEFAULT_COMMAND_SETTINGS,
  },
  {
    name: 'whoami',
    description: 'Check your linked account status',
    ...DEFAULT_COMMAND_SETTINGS,
  },
  {
    name: 'settings',
    description: 'View your account settings',
    ...DEFAULT_COMMAND_SETTINGS,
  },
  {
    name: 'agent',
    description: 'Send a task to your AI assistant',
    ...DEFAULT_COMMAND_SETTINGS,
    options: [
      {
        name: 'prompt',
        description: 'Task instructions',
        type: 3, // STRING
        required: true,
      },
    ],
  },
  {
    name: 'search',
    description: 'Search ideas, goals, and workspace items',
    ...DEFAULT_COMMAND_SETTINGS,
    options: [
      {
        name: 'query',
        description: 'Keyword to search',
        type: 3, // STRING
        required: true,
      },
    ],
  },
  {
    name: 'share',
    description: 'Share an item or save & share a message',
    ...DEFAULT_COMMAND_SETTINGS,
    options: [
      {
        name: 'item',
        description: 'Item title, ID, or text (defaults to tagged/previous message)',
        type: 3, // STRING
        required: false,
      },
      {
        name: 'kind',
        description: 'Optional filter by type',
        type: 3, // STRING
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
];

/**
 * Registers / synchronizes Discord slash commands to the Discord Application.
 */
export async function registerDiscordCommands(options?: {
  botToken?: string;
  applicationId?: string;
}): Promise<{ ok: boolean; count?: number; error?: string }> {
  const botToken = options?.botToken || process.env.DISCORD_BOT_TOKEN;
  const applicationId = options?.applicationId || process.env.DISCORD_APPLICATION_ID;

  if (!botToken || !applicationId) {
    return { ok: false, error: 'Missing DISCORD_BOT_TOKEN or DISCORD_APPLICATION_ID' };
  }

  try {
    const res = await fetch(
      `https://discord.com/api/v10/applications/${applicationId}/commands`,
      {
        method: 'PUT',
        headers: {
          Authorization: `Bot ${botToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(DISCORD_SLASH_COMMANDS),
      }
    );

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      return { ok: false, error: `Discord registration failed: ${res.status} ${errText}` };
    }

    const data = await res.json().catch(() => []);
    return { ok: true, count: Array.isArray(data) ? data.length : DISCORD_SLASH_COMMANDS.length };
  } catch (err: any) {
    return { ok: false, error: err?.message || 'Network error registering commands' };
  }
}

// ── ACCOUNT RESOLUTION & PERSISTENT DISCORD LINKING ──

interface DiscordLinkRecord {
  userId: string;
  linkedAt: number;
  userName?: string;
}

const discordUserCache = new Map<string, DiscordLinkRecord>();
const discordActiveWorkspaceCache = new Map<string, { id: string; name: string }>();

export function getDiscordActiveWorkspace(callerId: string): { id: string; name: string } | null {
  return discordActiveWorkspaceCache.get(callerId) || null;
}

export function setDiscordActiveWorkspace(callerId: string, workspace: { id: string; name: string } | null) {
  if (!workspace || workspace.id === 'personal' || workspace.id === 'default') {
    discordActiveWorkspaceCache.delete(callerId);
  } else {
    discordActiveWorkspaceCache.set(callerId, workspace);
  }
}

export async function resolveActorForDiscordUser(
  callerId: string,
  callerName?: string
): Promise<{ actor: ApiActor; isLinked: boolean }> {
  // 1. In-memory cache hit
  const cached = discordUserCache.get(callerId);
  if (cached) {
    return {
      actor: { userId: cached.userId, kind: 'session', scopes: ['*'] },
      isLinked: true,
    };
  }

  // 2. Query Turso persistent storage
  try {
    const consentRows = await db
      .select({ userId: schema.oauthConsent.userId })
      .from(schema.oauthConsent)
      .where(
        and(
          eq(schema.oauthConsent.clientId, 'discord_account'),
          eq(schema.oauthConsent.referenceId, callerId)
        )
      )
      .limit(1);

    if (consentRows.length > 0 && consentRows[0].userId) {
      const userId = consentRows[0].userId;
      discordUserCache.set(callerId, { userId, linkedAt: Date.now(), userName: callerName });
      return {
        actor: { userId, kind: 'session', scopes: ['*'] },
        isLinked: true,
      };
    }
  } catch {}

  // 3. Fallback query to Appwrite legacy storage (oauth_consent_requests) with 500ms timeout
  try {
    const tables = systemTables();
    const fetchAppwrite = tables.listRows({
      databaseId: KYLRIX_CONFIG.DATABASES.NOTE || 'passwordManagerDb',
      tableId: KYLRIX_CONFIG.TABLES.FLOW.OAUTH_CONSENT_REQUESTS || 'oauth_consent_requests',
      queries: [
        `equal("clientId", "discord_account")`,
        `equal("nonce", ${JSON.stringify(callerId)})`,
        `equal("status", "approved")`,
        'limit(1)',
      ],
    }).catch(() => ({ rows: [] as any[] }));

    const timeout = new Promise<{ rows: any[] }>((resolve) => setTimeout(() => resolve({ rows: [] }), 500));
    const res = await Promise.race([fetchAppwrite, timeout]);

    if (res.rows.length > 0 && res.rows[0].userId) {
      const userId = res.rows[0].userId;
      discordUserCache.set(callerId, { userId, linkedAt: Date.now(), userName: callerName });
      return {
        actor: { userId, kind: 'session', scopes: ['*'] },
        isLinked: true,
      };
    }
  } catch {
    // Non-fatal, gracefully fall back
  }

  // 4. Fallback to sandbox user (callerId)
  return {
    actor: { userId: callerId, kind: 'session', scopes: ['*'] },
    isLinked: false,
  };
}

export async function linkDiscordUserAccount(
  callerId: string,
  userId: string,
  callerName?: string
): Promise<void> {
  discordUserCache.set(callerId, { userId, linkedAt: Date.now(), userName: callerName });

  // 1. Persist to Turso oauthConsent
  try {
    await db
      .delete(schema.oauthConsent)
      .where(
        and(
          eq(schema.oauthConsent.clientId, 'discord_account'),
          eq(schema.oauthConsent.referenceId, callerId)
        )
      )
      .catch(() => null);

    await db.insert(schema.oauthConsent).values({
      id: `consent_discord_${callerId}`,
      clientId: 'discord_account',
      userId,
      referenceId: callerId,
      scopes: ['*'],
      createdAt: new Date(),
      updatedAt: new Date(),
    });
  } catch (err: any) {
    console.error('[discord-link] Failed to persist link in Turso:', err?.message);
  }

  // 2. Legacy Appwrite persistence
  try {
    const tables = systemTables();
    const existing = await tables.listRows({
      databaseId: KYLRIX_CONFIG.DATABASES.NOTE || 'passwordManagerDb',
      tableId: KYLRIX_CONFIG.TABLES.FLOW.OAUTH_CONSENT_REQUESTS || 'oauth_consent_requests',
      queries: [
        `equal("clientId", "discord_account")`,
        `equal("nonce", ${JSON.stringify(callerId)})`,
        'limit(1)',
      ],
    }).catch(() => ({ rows: [] as any[] }));

    const now = new Date().toISOString();
    const meta = JSON.stringify({ callerId, callerName, linkedAt: now });

    if (existing.rows.length > 0) {
      await tables.updateRow({
        databaseId: KYLRIX_CONFIG.DATABASES.NOTE || 'passwordManagerDb',
        tableId: KYLRIX_CONFIG.TABLES.FLOW.OAUTH_CONSENT_REQUESTS || 'oauth_consent_requests',
        rowId: existing.rows[0].$id,
        data: {
          userId,
          status: 'approved',
          requestMeta: meta,
          nonce: callerId,
          decidedAt: now,
        },
      });
    } else {
      await tables.createRow({
        databaseId: KYLRIX_CONFIG.DATABASES.NOTE || 'passwordManagerDb',
        tableId: KYLRIX_CONFIG.TABLES.FLOW.OAUTH_CONSENT_REQUESTS || 'oauth_consent_requests',
        rowId: ulid(),
        data: {
          clientId: 'discord_account',
          userId,
          redirectUri: 'https://discord.com',
          requestedScopes: JSON.stringify(['*']),
          state: `discord_${callerId}`,
          nonce: callerId,
          responseType: 'discord_link',
          status: 'approved',
          requestMeta: meta,
          createdAt: now,
          expiresAt: new Date(Date.now() + 365 * 24 * 3600 * 1000).toISOString(),
          decidedAt: now,
        },
      });
    }
  } catch (err) {
    console.error('[discord-link] Failed to persist link in DB:', err);
  }
}

export async function unlinkDiscordUserAccount(callerId: string): Promise<void> {
  const cachedLink = discordUserCache.get(callerId);
  let legacyLinkedUserId: string | undefined;
  discordUserCache.delete(callerId);
  discordActiveWorkspaceCache.delete(callerId);

  // Resolve the caller's exact legacy row before revoking it.
  try {
    const tables = systemTables();
    const existing = await tables.listRows({
      databaseId: KYLRIX_CONFIG.DATABASES.NOTE || 'passwordManagerDb',
      tableId: KYLRIX_CONFIG.TABLES.FLOW.OAUTH_CONSENT_REQUESTS || 'oauth_consent_requests',
      queries: [
        `equal("clientId", "discord_account")`,
        `equal("nonce", ${JSON.stringify(callerId)})`,
        'limit(1)',
      ],
    }).catch(() => ({ rows: [] as any[] }));
    legacyLinkedUserId = String(existing.rows?.[0]?.userId || '').trim() || undefined;
  } catch {}

  // 1. Delete from Turso oauthConsent
  try {
    const linkedUserIds = [cachedLink?.userId, legacyLinkedUserId].filter(Boolean) as string[];
    const deletionClauses = [
      eq(schema.oauthConsent.referenceId, callerId),
      eq(schema.oauthConsent.userId, callerId),
      ...linkedUserIds.map((userId) => eq(schema.oauthConsent.userId, userId)),
    ];
    await db
      .delete(schema.oauthConsent)
      .where(
        and(
          eq(schema.oauthConsent.clientId, 'discord_account'),
          or(...deletionClauses)
        )
      );
  } catch (err: any) {
    console.error('[discord-unlink] Failed to delete Turso oauthConsent:', err?.message);
  }

  // 2. Legacy Appwrite cleanup
  try {
    const tables = systemTables();
    const existing = await tables.listRows({
      databaseId: KYLRIX_CONFIG.DATABASES.NOTE || 'passwordManagerDb',
      tableId: KYLRIX_CONFIG.TABLES.FLOW.OAUTH_CONSENT_REQUESTS || 'oauth_consent_requests',
      queries: [
        `equal("clientId", "discord_account")`,
        `equal("nonce", ${JSON.stringify(callerId)})`,
      ],
    }).catch(() => ({ rows: [] as any[] }));

    for (const row of existing.rows) {
      await tables.updateRow({
        databaseId: KYLRIX_CONFIG.DATABASES.NOTE || 'passwordManagerDb',
        tableId: KYLRIX_CONFIG.TABLES.FLOW.OAUTH_CONSENT_REQUESTS || 'oauth_consent_requests',
        rowId: row.$id,
        data: { status: 'denied', decidedAt: new Date().toISOString() },
      }).catch(() => null);
    }
  } catch (err) {
    console.error('[discord-unlink] Failed to update DB:', err);
  }
}

// ── DISCORD UI COMPONENT BUILDERS ──

function extractItems(res: any): any[] {
  if (Array.isArray(res)) return res;
  if (Array.isArray(res?.items)) return res.items;
  if (Array.isArray(res?.rows)) return res.rows;
  return [];
}

export function extractTitleSnippet(content: string, maxLen = 60): string {
  if (!content || !content.trim()) return 'Quick Idea';
  const lines = content.trim().split('\n');
  const firstNonEmpty = lines.find((l) => l.trim().length > 0) || content;
  let cleaned = firstNonEmpty
    .replace(/^```[a-z0-9_-]*\s*/i, '')
    .replace(/^[#>\-\*\d\.\s]+/, '')
    .replace(/[`*_~[\]()]/g, '')
    .trim();

  if (!cleaned) cleaned = 'Quick Idea';
  if (cleaned.length <= maxLen) return cleaned;
  return cleaned.slice(0, maxLen).trim() + '...';
}

export interface WorkspaceItemMatch {
  id: string;
  title: string;
  kind: 'idea' | 'goal' | 'workspace' | 'vault';
  kindTitle: string;
  kindKey: string;
  emoji: { name: string };
  emojiChar: string;
  shareUrl: string;
  preview?: string;
  score: number;
}

export function computeFuzzyMatchScore(
  itemTitle: string,
  itemContent: string,
  query: string,
  itemId: string
): number {
  const q = query.trim().toLowerCase();
  if (!q) return 0;
  const title = (itemTitle || '').trim().toLowerCase();
  const content = (itemContent || '').trim().toLowerCase();
  const idLower = (itemId || '').toLowerCase();

  // 1. Exact ID match
  if (idLower === q) return 1000;
  if (idLower.includes(q) && q.length >= 4) return 800;

  // 2. Exact Title
  if (title === q) return 600;

  // 3. Title starts with query
  if (title.startsWith(q)) return 400;

  // 4. Title contains whole query
  if (title.includes(q)) return 300;

  // 5. Query tokens in title / content
  const tokens = q.split(/[\s_\-\/]+/).filter((t) => t.length > 1);
  if (tokens.length === 0) return 0;

  let score = 0;
  let allInTitle = true;
  let matchedTokens = 0;

  for (const token of tokens) {
    if (title.includes(token)) {
      matchedTokens++;
      score += 50;
    } else {
      allInTitle = false;
      if (content.includes(token)) {
        matchedTokens++;
        score += 15;
      }
    }
  }

  if (matchedTokens === 0) return 0;
  if (allInTitle && tokens.length > 1) {
    score += 100;
  }

  return score;
}

export async function searchAndRankWorkspaceItems(
  actor: any,
  queryOrId: string,
  kindFilter?: string
): Promise<{
  exact?: WorkspaceItemMatch;
  topMatches: WorkspaceItemMatch[];
}> {
  const domainUrl = process.env.NEXT_PUBLIC_APP_URL || 'https://kylrix.space';
  const q = queryOrId.trim();
  if (!q) return { topMatches: [] };

  const isQueryWithSpaces = /\s/.test(q);

  // 1. Direct ID check (only if single token / no spaces)
  if (!isQueryWithSpaces) {
    if (!kindFilter || kindFilter === 'idea' || kindFilter === 'note') {
      try {
        const note = await ApiResources.getNote(actor, q);
        if (note && note.id) {
          return {
            exact: {
              id: note.id,
              title: note.title || 'Untitled Idea',
              kind: 'idea',
              kindTitle: 'Idea',
              kindKey: 'idea',
              emoji: { name: '💡' },
              emojiChar: '💡',
              shareUrl: `${domainUrl}/idea/${encodeURIComponent(note.id)}`,
              preview: note.content ? String(note.content).slice(0, 100) : undefined,
              score: 1000,
            },
            topMatches: [],
          };
        }
      } catch {}
    }

    if (!kindFilter || kindFilter === 'goal') {
      try {
        const goal = await ApiResources.getGoal(actor, q);
        if (goal && goal.id) {
          return {
            exact: {
              id: goal.id,
              title: goal.title || 'Goal',
              kind: 'goal',
              kindTitle: 'Goal',
              kindKey: 'goal',
              emoji: { name: '🎯' },
              emojiChar: '🎯',
              shareUrl: `${domainUrl}/goal/${encodeURIComponent(goal.id)}`,
              preview: goal.description ? String(goal.description).slice(0, 100) : undefined,
              score: 1000,
            },
            topMatches: [],
          };
        }
      } catch {}
    }

    if (kindFilter === 'vault' || kindFilter === 'secret') {
      return {
        exact: {
          id: q,
          title: 'Vault Secret',
          kind: 'vault',
          kindTitle: 'Vault Secret',
          kindKey: 'vault',
          emoji: { name: '🔐' },
          emojiChar: '🔐',
          // Vault links need the DEK fragment, which only the unlocked app can build.
          shareUrl: '',
          score: 1000,
        },
        topMatches: [],
      };
    }
  }

  // 2. Fetch candidates from ideas, goals, workspaces
  const fetchIdeas = !kindFilter || kindFilter === 'idea' || kindFilter === 'note';
  const fetchGoals = !kindFilter || kindFilter === 'goal';
  const fetchWs = kindFilter === 'workspace';

  const [notesRes, goalsRes, wsRes] = await Promise.all([
    fetchIdeas ? ApiResources.listNotes(actor, 40).catch(() => []) : Promise.resolve([]),
    fetchGoals ? ApiResources.listGoals(actor, 40).catch(() => []) : Promise.resolve([]),
    fetchWs ? ApiResources.listWorkspaces(actor, 20).catch(() => []) : Promise.resolve([]),
  ]);

  const candidates: WorkspaceItemMatch[] = [];

  for (const n of extractItems(notesRes)) {
    const score = computeFuzzyMatchScore(n.title, n.content, q, n.id);
    if (score > 0) {
      candidates.push({
        id: n.id,
        title: n.title || 'Untitled Idea',
        kind: 'idea',
        kindTitle: 'Idea',
        kindKey: 'idea',
        emoji: { name: '💡' },
        emojiChar: '💡',
        shareUrl: `${domainUrl}/idea/${encodeURIComponent(n.id)}`,
        preview: n.content ? String(n.content).slice(0, 100) : undefined,
        score,
      });
    }
  }

  for (const g of extractItems(goalsRes)) {
    const score = computeFuzzyMatchScore(g.title, g.description, q, g.id);
    if (score > 0) {
      candidates.push({
        id: g.id,
        title: g.title || 'Goal',
        kind: 'goal',
        kindTitle: 'Goal',
        kindKey: 'goal',
        emoji: { name: g.status === 'completed' ? '✅' : '🎯' },
        emojiChar: g.status === 'completed' ? '✅' : '🎯',
        shareUrl: `${domainUrl}/goal/${encodeURIComponent(g.id)}`,
        preview: g.description ? String(g.description).slice(0, 100) : undefined,
        score,
      });
    }
  }

  for (const w of extractItems(wsRes)) {
    const score = computeFuzzyMatchScore(w.name || w.title, '', q, w.id);
    if (score > 0) {
      candidates.push({
        id: w.id,
        title: w.name || w.title || 'Workspace',
        kind: 'workspace',
        kindTitle: 'Workspace',
        kindKey: 'workspace',
        emoji: { name: '📂' },
        emojiChar: '📂',
        shareUrl: `${domainUrl}/workspace/${encodeURIComponent(w.id)}`,
        score,
      });
    }
  }

  candidates.sort((a, b) => b.score - a.score);

  if (candidates.length === 1) {
    return { exact: candidates[0], topMatches: candidates };
  }
  if (candidates.length > 0 && candidates[0].score >= 600 && candidates[0].score > (candidates[1]?.score || 0) + 150) {
    return { exact: candidates[0], topMatches: candidates.slice(0, 3) };
  }

  return {
    topMatches: candidates.slice(0, 3),
  };
}

export async function resolveMessageForSave(
  payload: any,
  inputArg?: string
): Promise<{ content: string; authorName?: string; sourceDesc: string } | null> {
  const botToken = process.env.DISCORD_BOT_TOKEN;
  const channelId = payload?.channel_id;

  // 1. Message link: https://discord.com/channels/<guildId>/<channelId>/<messageId>
  if (inputArg && /https?:\/\/(?:ptb\.|canary\.)?discord(?:app)?\.com\/channels\/(\d+)\/(\d+)\/(\d+)/.test(inputArg)) {
    const match = inputArg.match(/channels\/(\d+)\/(\d+)\/(\d+)/);
    if (match && match[2] && match[3] && botToken) {
      const linkChannelId = match[2];
      const linkMessageId = match[3];
      try {
        const res = await fetch(`https://discord.com/api/v10/channels/${linkChannelId}/messages/${linkMessageId}`, {
          headers: { Authorization: `Bot ${botToken}` },
        });
        if (res.ok) {
          const msg = await res.json();
          const text = msg.content || msg.attachments?.[0]?.url || '';
          if (text) {
            return {
              content: text,
              authorName: msg.author?.username || 'user',
              sourceDesc: `Linked message (<#${linkChannelId}>)`,
            };
          }
        }
      } catch {}
    }
  }

  // 2. Direct message ID (17-20 digits)
  if (inputArg && /^\d{17,20}$/.test(inputArg.trim()) && channelId && botToken) {
    try {
      const res = await fetch(`https://discord.com/api/v10/channels/${channelId}/messages/${inputArg.trim()}`, {
        headers: { Authorization: `Bot ${botToken}` },
      });
      if (res.ok) {
        const msg = await res.json();
        const text = msg.content || msg.attachments?.[0]?.url || '';
        if (text) {
          return {
            content: text,
            authorName: msg.author?.username || 'user',
            sourceDesc: `Message by @${msg.author?.username || 'user'}`,
          };
        }
      }
    } catch {}
  }

  // 3. User passed raw text that is not a link or ID (only if explicit input was provided)
  if (inputArg && inputArg.trim()) {
    return {
      content: inputArg.trim(),
      sourceDesc: 'Direct text input',
    };
  }

  // 4. Command was invoked with resolved messages (Message Context Menu or Interaction Resolved)
  if (payload?.data?.target_id && payload?.data?.resolved?.messages?.[payload.data.target_id]) {
    const msg = payload.data.resolved.messages[payload.data.target_id];
    const text = msg.content || msg.attachments?.[0]?.url || '';
    if (text) {
      return {
        content: text,
        authorName: msg.author?.username || 'user',
        sourceDesc: `Target message by @${msg.author?.username || 'user'}`,
      };
    }
  }
  if (payload?.data?.resolved?.messages) {
    const msgs = Object.values(payload.data.resolved.messages) as any[];
    if (msgs.length > 0) {
      const msg = msgs[0];
      const text = msg.content || msg.attachments?.[0]?.url || '';
      if (text) {
        return {
          content: text,
          authorName: msg.author?.username || 'user',
          sourceDesc: `Referenced message by @${msg.author?.username || 'user'}`,
        };
      }
    }
  }

  // 5. Command was invoked as a reply to a message in Discord
  if (payload?.message?.referenced_message) {
    const ref = payload.message.referenced_message;
    const text = ref.content || ref.attachments?.[0]?.url || '';
    if (text) {
      return {
        content: text,
        authorName: ref.author?.username || 'user',
        sourceDesc: `Replied message by @${ref.author?.username || 'user'}`,
      };
    }
  }

  // 6. Fetch recent messages in channel to capture tagged message or previous non-bot message
  if (channelId && botToken) {
    try {
      const res = await fetch(`https://discord.com/api/v10/channels/${channelId}/messages?limit=10`, {
        headers: { Authorization: `Bot ${botToken}` },
      });
      if (res.ok) {
        const messages: any[] = await res.json();
        // Resolve application/bot ID dynamically from environment; do not hardcode static snowflake IDs
        const botId = process.env.DISCORD_APPLICATION_ID || process.env.NEXT_PUBLIC_DISCORD_APPLICATION_ID;

        // Find latest message not authored by a bot
        const nonBot = messages.find((m) => !m.author?.bot && (!botId || m.author?.id !== botId));
        if (nonBot) {
          // If that message is a reply to another message, the replied-to message is what the user tagged!
          const target = nonBot.referenced_message || nonBot;
          const text = target.content || target.attachments?.[0]?.url || '';
          if (text) {
            return {
              content: text,
              authorName: target.author?.username || 'user',
              sourceDesc: nonBot.referenced_message
                ? `Replied message by @${target.author?.username || 'user'}`
                : `Previous message by @${target.author?.username || 'user'}`,
            };
          }
        }

        // Fallback: any message with text/attachments not authored by our bot
        const prev = messages.find(
          (m) => m.author?.id !== botId && (m.content || (m.attachments && m.attachments.length > 0))
        );
        if (prev) {
          const target = prev.referenced_message || prev;
          const text = target.content || target.attachments?.[0]?.url || '';
          if (text) {
            return {
              content: text,
              authorName: target.author?.username || 'user',
              sourceDesc: `Previous message by @${target.author?.username || 'user'}`,
            };
          }
        }
      }
    } catch {}
  }

  return null;
}

function buildDiscordSelectMenu() {
  return {
    type: 1, // ACTION_ROW
    components: [
      {
        type: 3, // STRING_SELECT
        custom_id: 'kylrix_main_select',
        placeholder: 'Select an option...',
        options: [
          {
            label: 'Ideas',
            value: 'val_ideas',
            description: 'View and create ideas',
            emoji: { name: '💡' },
          },
          {
            label: 'Goals',
            value: 'val_goals',
            description: 'Track goals and tasks',
            emoji: { name: '🎯' },
          },
          {
            label: 'Workspaces',
            value: 'val_workspaces',
            description: 'View your workspaces',
            emoji: { name: '📂' },
          },
          {
            label: 'Settings',
            value: 'val_settings',
            description: 'Account settings',
            emoji: { name: '⚙️' },
          },
          {
            label: 'Pair Account',
            value: 'val_pair',
            description: 'Connect your ' + BRAND + ' account',
            emoji: { name: '🔗' },
          },
          {
            label: 'Main Dashboard',
            value: 'val_main',
            description: 'Return to dashboard',
            emoji: { name: '🏠' },
          },
        ],
      },
    ],
  };
}

function buildDiscordButtonRow(isLinked = false) {
  return {
    type: 1, // ACTION_ROW
    components: [
      { type: 2, style: 1, label: 'Ideas', custom_id: 'btn_ideas', emoji: { name: '💡' } },
      { type: 2, style: 1, label: 'Goals', custom_id: 'btn_goals', emoji: { name: '🎯' } },
      { type: 2, style: 1, label: 'Workspaces', custom_id: 'btn_workspaces', emoji: { name: '📂' } },
      { type: 2, style: 2, label: 'Settings', custom_id: 'btn_settings', emoji: { name: '⚙️' } },
      isLinked
        ? { type: 2, style: 5, label: 'Open App', url: 'https://kylrix.space/app' }
        : { type: 2, style: 1, label: 'Pair Account', custom_id: 'btn_pair', emoji: { name: '🔗' } },
    ],
  };
}

function buildMainDashboardEmbed(callerName: string, isLinked = false) {
  return {
    embeds: [
      {
        title: '⚡ ' + BRAND + ' Workspace Dashboard',
        description:
          `Welcome, **${callerName}**!\n\n` +
          '• **💡 Ideas:** `/idea`, `/ideas`, `/save`\n' +
          '• **🎯 Goals:** `/goal`, `/goals`, `/goal_done`\n' +
          '• **🔗 Share:** `/share`\n' +
          '• **🔍 Search:** `/search`\n' +
          '• **📂 Workspaces:** `/workspaces`\n' +
          '• **⚙️ Account:** `/pair`, `/whoami`\n\n' +
          (isLinked
            ? '🟢 **Account Connected**'
            : '💡 Type `/pair` to connect your ' + BRAND + ' account.'),
        color: 0x6366f1, // Indigo #6366F1
      },
    ],
    components: [buildDiscordSelectMenu(), buildDiscordButtonRow(isLinked)],
  };
}

function buildIdeasEmbed(notes: any[], isLinked = true) {
  const fields =
    notes.length > 0
      ? notes.map((n, idx) => ({
          name: `${idx + 1}. ${n.title || 'Untitled'}`,
          value: `> ${n.content ? n.content.replace(/\n/g, ' ').slice(0, 80) : '*(No content)*'}`,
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
        ];

  const components: any[] = [buildDiscordSelectMenu()];

  // Interactive buttons for first 2 ideas
  if (notes.length > 0) {
    const actionRowComponents: any[] = [];
    notes.slice(0, 2).forEach((n, idx) => {
      actionRowComponents.push({
        type: 2,
        style: 2,
        label: `Read #${idx + 1}`,
        custom_id: `read_idea:${n.id}`,
        emoji: { name: '📖' },
      });
      actionRowComponents.push({
        type: 2,
        style: 4,
        label: `Delete #${idx + 1}`,
        custom_id: `del_idea:${n.id}`,
        emoji: { name: '🗑️' },
      });
    });
    if (actionRowComponents.length > 0) {
      components.push({
        type: 1,
        components: actionRowComponents.slice(0, 5),
      });
    }
  }

  components.push({
    type: 1,
    components: [
      { type: 2, style: 1, label: 'Refresh', custom_id: 'btn_ideas', emoji: { name: '🔄' } },
      { type: 2, style: 2, label: 'Home', custom_id: 'btn_main', emoji: { name: '🏠' } },
      { type: 2, style: 5, label: 'Open in App', url: 'https://kylrix.space/idea' },
    ],
  });

  return {
    embeds: [
      {
        title: '💡 Ideas',
        description: isLinked
          ? 'Your recent ideas:'
          : '💡 *Guest mode.* Use `/pair` to connect your ' + BRAND + ' account.\n\nYour ideas:',
        color: 0x6366f1, // Indigo #6366F1
        fields,
      },
    ],
    components,
  };
}
const buildNotesEmbed = buildIdeasEmbed;

function buildGoalsEmbed(goals: any[], isLinked = true) {
  const fields =
    goals.length > 0
      ? goals.map((g, idx) => {
          const isDone = g.status === 'completed';
          return {
            name: `${isDone ? '✅' : '⏳'} ${idx + 1}. ${g.title || 'Goal'}`,
            value: isDone ? 'Completed' : 'In progress',
            inline: false,
          };
        })
      : [
          {
            name: 'No Goals Found',
            value: isLinked
              ? 'Create a new goal using `/goal title: ...`'
              : 'Create a goal with `/goal` or connect your account with `/pair`.',
            inline: false,
          },
        ];

  const components: any[] = [buildDiscordSelectMenu()];

  if (goals.length > 0) {
    const actionRowComponents: any[] = [];
    goals.slice(0, 2).forEach((g, idx) => {
      const isDone = g.status === 'completed';
      if (!isDone) {
        actionRowComponents.push({
          type: 2,
          style: 3, // Success
          label: `Complete #${idx + 1}`,
          custom_id: `done_goal:${g.id}`,
          emoji: { name: '✅' },
        });
      }
      actionRowComponents.push({
        type: 2,
        style: 4, // Danger
        label: `Delete #${idx + 1}`,
        custom_id: `del_goal:${g.id}`,
        emoji: { name: '🗑️' },
      });
    });
    if (actionRowComponents.length > 0) {
      components.push({
        type: 1,
        components: actionRowComponents.slice(0, 5),
      });
    }
  }

  components.push({
    type: 1,
    components: [
      { type: 2, style: 1, label: 'Refresh', custom_id: 'btn_goals', emoji: { name: '🔄' } },
      { type: 2, style: 2, label: 'Home', custom_id: 'btn_main', emoji: { name: '🏠' } },
      { type: 2, style: 5, label: 'Open in App', url: 'https://kylrix.space/goals' },
    ],
  });

  return {
    embeds: [
      {
        title: '🎯 Goals',
        description: isLinked
          ? 'Your recent goals:'
          : '💡 *Guest mode.* Use `/pair` to connect your ' + BRAND + ' account.\n\nYour goals:',
        color: 0x6366f1, // Indigo #6366F1
        fields,
      },
    ],
    components,
  };
}

function buildWorkspacesEmbed(workspaces: any[], activeWsId?: string | null) {
  const fields =
    workspaces.length > 0
      ? workspaces.map((w, idx) => {
          const isActive = activeWsId === w.id;
          return {
            name: `${idx + 1}. 📂 ${w.name || 'Workspace'} ${isActive ? '🟢 [ACTIVE]' : ''}`,
            value: `ID: \`${w.id}\` · Members: ${w.collaboratorsCount || 1}`,
            inline: false,
          };
        })
      : [
          {
            name: 'Personal Workspace',
            value: 'You are currently in your Personal Virtual Workspace.',
            inline: false,
          },
        ];

  const selectOptions = [
    {
      label: 'Personal Workspace (Default)',
      value: 'ws_switch:personal',
      description: 'Switch to personal virtual workspace',
      default: !activeWsId || activeWsId === 'personal',
    },
    ...workspaces.slice(0, 24).map((w) => ({
      label: (w.name || 'Workspace').slice(0, 50),
      value: `ws_switch:${w.id}`,
      description: `ID: ${w.id}`.slice(0, 50),
      default: activeWsId === w.id,
    })),
  ];

  return {
    embeds: [
      {
        title: '📂 Workspaces Manager',
        description: activeWsId && activeWsId !== 'personal'
          ? `Active Workspace: **${workspaces.find((w) => w.id === activeWsId)?.name || activeWsId}** 🟢\nSelect below to switch active workspace, or use \`/workspaces action:create\` / \`/workspaces action:delete\`.`
          : `Active Workspace: **Personal Workspace** 🟢\nSelect below to switch active workspace, or use \`/workspaces action:create\` / \`/workspaces action:delete\`.`,
        color: 0x6366f1, // Indigo #6366F1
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
          { type: 2, style: 5, label: 'Open App', url: 'https://kylrix.space/app' },
        ],
      },
    ],
  };
}

function buildSettingsEmbed(profile: any, billing: any, callerName: string, isLinked = false) {
  const isPro = Boolean(billing?.active || profile?.quotas?.isPro);
  const tier = isPro ? '⭐ PRO' : (billing?.tier || profile?.tier || 'FREE');

  return {
    embeds: [
      {
        title: '⚙️ Account Settings',
        description: `Settings for **${callerName}**:`,
        color: 0x10b981, // Emerald #10B981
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
          { type: 2, style: 5, label: 'Open App', url: 'https://kylrix.space/app' },
        ],
      },
    ],
  };
}

async function buildPairingEmbed(callerName: string, callerId: string) {
  const session = await PairingService.requestPairing({
    clientName: `Discord (${callerName})`,
    clientType: 'discord',
    requestedScopes: ['*'],
    pairingMetadata: { discordUserId: callerId, callerName },
  });

  return {
    embeds: [
      {
        title: '🔗 Pair ' + BRAND + ' Account',
        description:
          `Link your Discord account to ${BRAND}:\n\n` +
          `1. Click **Authorize in Browser** below\n` +
          `2. Confirm this code: **\`${session.userCode}\`**\n` +
          `3. Click **Check Status** to finish!`,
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
  };
}

function safeStringEqual(a: string, b: string): boolean {
  const ha = crypto.createHash('sha256').update(a).digest();
  const hb = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(ha, hb);
}

/** Bearer auth for server-to-server dispatch (command sync, outbound notifications). */
function hasValidBotBearer(req: NextRequest): boolean {
  const expected = process.env.DISCORD_BOT_TOKEN || '';
  const header = req.headers.get('authorization') || '';
  const provided = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  if (!expected || !provided) return false;
  return safeStringEqual(provided, expected);
}

export async function POST(req: NextRequest) {
  const rawBody = await req.text();
  const signature = req.headers.get('x-signature-ed25519') || '';
  const timestamp = req.headers.get('x-signature-timestamp') || '';
  const discordPublicKey = process.env.DISCORD_PUBLIC_KEY || '';

  let payload: Record<string, any> = {};
  try {
    payload = JSON.parse(rawBody || '{}');
  } catch {
    payload = {};
  }

  // ── 0. AUTHENTICATE BEFORE ANY DISPATCH ──
  // Nothing below this block may execute for unauthenticated callers: the
  // registration/notify actions reach Discord with server credentials, so
  // signature verification must not be skippable by omitting the headers.
  const isProduction = process.env.NODE_ENV === 'production';
  const botAuthorized = hasValidBotBearer(req);
  if (isProduction && !discordPublicKey && !botAuthorized) {
    return NextResponse.json(
      { ok: false, error: 'Discord integration is not configured' },
      { status: 503 }
    );
  }
  const signedByDiscord =
    Boolean(discordPublicKey) &&
    verifyDiscordSignature({ rawBody, signature, timestamp, clientPublicKey: discordPublicKey });
  if (!signedByDiscord && !botAuthorized) {
    // Unsigned payloads are tolerated only in local development without a key.
    if (isProduction || discordPublicKey) {
      return new NextResponse('Invalid request signature', { status: 401 });
    }
  }

  // ── 1. SLASH COMMANDS REGISTRATION DISPATCH ──
  if (payload.action === 'register_commands' || payload.action === 'sync_commands') {
    const regResult = await registerDiscordCommands({
      botToken: payload.botToken,
      applicationId: payload.applicationId,
    });
    return NextResponse.json(regResult);
  }

  // ── 2. OUTBOUND NOTIFICATION / AGENT BROADCAST DISPATCH ──
  if (
    payload.action === 'notify' ||
    payload.action === 'broadcast_agent_update' ||
    Boolean(payload.webhookUrl)
  ) {
    const webhookUrl = payload.webhookUrl || process.env.DISCORD_DEFAULT_WEBHOOK_URL;
    if (!webhookUrl) {
      return NextResponse.json({ ok: false, error: 'Missing webhookUrl' }, { status: 400 });
    }

    if (!isValidDiscordWebhookUrl(webhookUrl)) {
      return NextResponse.json(
        { ok: false, error: 'Invalid or disallowed webhookUrl' },
        { status: 400 }
      );
    }

    try {
      const messageBody: Record<string, any> = {
        content: payload.content || '',
        embeds: payload.embeds || (payload.embed ? [payload.embed] : undefined),
      };

      if (payload.action === 'broadcast_agent_update') {
        messageBody.embeds = [
          {
            title: `🤖 Agent ${payload.agentName || 'Autonomous Agent'} Update`,
            description: payload.message || 'New agentic action executed in workspace.',
            color: 0x6366f1,
            fields: [
              {
                name: 'Workspace',
                value: payload.workspaceTitle || 'Default Workspace',
                inline: true,
              },
              {
                name: 'Timestamp',
                value: new Date().toISOString(),
                inline: true,
              },
            ],
            footer: {
              text: BRAND + ' Autonomous Agent System • kylrix.space',
            },
          },
        ];
      }

      // Enforce strict 5s timeout to protect against slowloris-style hanging sockets and serverless resource exhaustion
      const response = await fetch(webhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(messageBody),
        signal: AbortSignal.timeout(5000),
      });

      if (!response.ok) {
        const errText = await response.text().catch(() => '');
        return NextResponse.json(
          { ok: false, status: response.status, error: errText },
          { status: 502 }
        );
      }

      return NextResponse.json({ ok: true, dispatched: true });
    } catch (err: any) {
      return NextResponse.json({ ok: false, error: err?.message || 'Dispatch error' }, { status: 500 });
    }
  }

  // ── 3. INBOUND DISCORD INTERACTIONS ──
  // Signature verification already ran above, before any dispatch side effects.

  // Type 1: PING (Discord endpoint challenge)
  if (payload.type === 1) {
    return NextResponse.json({ type: 1 });
  }

  const user = payload.user || payload.member?.user || {};
  const callerName = user.global_name || user.username || 'User';
  const callerId = user.id || 'default_user';

  const isExistingEphemeral = Boolean((payload.message?.flags ?? 0) & 64);

  return interactionContext.run({ isExistingEphemeral }, async () => {
    // Cross-user interaction guard: prevent other users in a channel from clicking another user's session
    if (payload.type === 3) {
      const invokingUser =
        payload.message?.interaction_metadata?.user?.id ||
        payload.message?.interaction?.user?.id;

      if (invokingUser && invokingUser !== callerId) {
        return NextResponse.json({
          type: 4,
          data: {
            content: "❌ You cannot interact with another user's " + BRAND + " session. Type `/menu` to open your own private session.",
            flags: 64,
          },
        });
      }
    }

    // Resolve linked actor
    const { actor, isLinked } = await resolveActorForDiscordUser(callerId, callerName);

  // ── 3. TYPE 3: MESSAGE_COMPONENT (Interactive Select Menus & Buttons) ──
  if (payload.type === 3) {
    const customId = payload.data?.custom_id || '';
    const selectedValue = payload.data?.values?.[0] || '';

    // A. Main Menu
    if (customId === 'btn_main' || selectedValue === 'val_main') {
      const data = buildMainDashboardEmbed(callerName, isLinked);
      return NextResponse.json({ type: 7, data }); // Type 7: UPDATE_MESSAGE
    }

    // B. Ideas Menu
    if (customId === 'btn_notes' || customId === 'btn_ideas' || selectedValue === 'val_notes' || selectedValue === 'val_ideas') {
      if (!isLinked) {
        return NextResponse.json({
          type: 4,
          data: {
            content: '🔒 You are not connected to a ' + BRAND + ' account. Use `/menu` or `/pair` to link your account to view your ideas.',
          },
        });
      }
      const notesRes = await ApiResources.listNotes(actor, 25).catch(() => []);
      const data = buildNotesEmbed(extractItems(notesRes), isLinked);
      return NextResponse.json({ type: 7, data });
    }

    // C. Goals Menu
    if (customId === 'btn_goals' || selectedValue === 'val_goals') {
      if (!isLinked) {
        return NextResponse.json({
          type: 4,
          data: {
            content: '🔒 You are not connected to a ' + BRAND + ' account. Use `/menu` or `/pair` to link your account to view your goals.',
          },
        });
      }
      const goalsRes = await ApiResources.listGoals(actor, 25).catch(() => []);
      const data = buildGoalsEmbed(extractItems(goalsRes), isLinked);
      return NextResponse.json({ type: 7, data });
    }

    // D. Workspaces Menu & Switch Workspace Select
    if (
      customId === 'btn_workspaces' ||
      selectedValue === 'val_workspaces' ||
      customId === 'select_switch_workspace' ||
      selectedValue?.startsWith('ws_switch:') ||
      customId.startsWith('ws_switch:')
    ) {
      let activeWs = getDiscordActiveWorkspace(callerId);
      const chosen = selectedValue?.startsWith('ws_switch:')
        ? selectedValue.replace('ws_switch:', '')
        : customId.startsWith('ws_switch:')
        ? customId.replace('ws_switch:', '')
        : null;

      const wsRes = await ApiResources.listWorkspaces(actor, 20).catch(() => []);
      const items = extractItems(wsRes);

      if (chosen) {
        if (chosen === 'personal' || chosen === 'default') {
          setDiscordActiveWorkspace(callerId, null);
          activeWs = null;
        } else {
          const match = items.find((w: any) => w.id === chosen || (w.name && w.name.toLowerCase() === chosen.toLowerCase()));
          if (match) {
            setDiscordActiveWorkspace(callerId, { id: match.id, name: match.name || match.id });
            activeWs = { id: match.id, name: match.name || match.id };
          }
        }
      }

      const data = buildWorkspacesEmbed(items, activeWs?.id);
      return NextResponse.json({ type: 7, data });
    }

    // E. Settings Menu
    if (customId === 'btn_settings' || selectedValue === 'val_settings') {
      const [profile, billing] = await Promise.all([
        ApiResources.me(actor).catch(() => null),
        ApiResources.getBillingStatus(actor).catch(() => null),
      ]);
      const data = buildSettingsEmbed(profile, billing, callerName, isLinked);
      return NextResponse.json({ type: 7, data });
    }

    // F. Pair Account Button / Select
    if (customId === 'btn_pair' || selectedValue === 'val_pair') {
      try {
        const data = await buildPairingEmbed(callerName, callerId);
        return NextResponse.json({ type: 7, data });
      } catch (err: any) {
        return NextResponse.json({
          type: 7,
          data: { content: `❌ Pairing request failed: ${err?.message || 'Error'}` },
        });
      }
    }

    // G. Unlink Account Button
    if (customId === 'btn_unlink') {
      await unlinkDiscordUserAccount(callerId);
      const data = buildMainDashboardEmbed(callerName, false);
      return NextResponse.json({ type: 7, data });
    }

    // H. Read Idea Callback
    if (customId.startsWith('read_idea:') || customId.startsWith('read_note:')) {
      const noteId = customId.replace(/^(read_idea:|read_note:)/, '');
      try {
        const note = await ApiResources.getNote(actor, noteId);
        return NextResponse.json({
          type: 7,
          data: {
            embeds: [
              {
                title: `💡 ${note.title || 'Untitled Idea'}`,
                description: note.content ? `${note.content}` : '*(No content)*',
                color: 0xec4899,
              },
            ],
            components: [
              {
                type: 1,
                components: [
                  { type: 2, style: 1, label: 'Share Link', custom_id: `share_pick:idea:${note.id}`, emoji: { name: '🔗' } },
                  { type: 2, style: 4, label: 'Delete Idea', custom_id: `del_idea:${note.id}`, emoji: { name: '🗑️' } },
                  { type: 2, style: 2, label: 'All Ideas', custom_id: 'btn_ideas', emoji: { name: '💡' } },
                  { type: 2, style: 2, label: 'Main Menu', custom_id: 'btn_main', emoji: { name: '🏠' } },
                ],
              },
            ],
          },
        });
      } catch (err: any) {
        return NextResponse.json({
          type: 7,
          data: { content: `❌ Could not read idea: ${err?.message || 'Idea not found'}` },
        });
      }
    }

    // I. Delete Idea Callback
    if (customId.startsWith('del_idea:') || customId.startsWith('del_note:')) {
      const noteId = customId.replace(/^(del_idea:|del_note:)/, '');
      try {
        await ApiResources.deleteNote(actor, noteId);
        return NextResponse.json({
          type: 7,
          data: {
            embeds: [
              {
                title: '🗑️ Idea Deleted',
                description: 'The idea was removed.',
                color: 0xef4444,
              },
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
        });
      } catch (err: any) {
        return NextResponse.json({
          type: 7,
          data: { content: `❌ Idea deletion failed: ${err?.message || 'Error'}` },
        });
      }
    }

    // J. Mark Goal Done Callback
    if (customId.startsWith('done_goal:')) {
      const goalId = customId.replace('done_goal:', '');
      try {
        const updated = await ApiResources.updateGoal(actor, goalId, { status: 'completed' });
        return NextResponse.json({
          type: 7,
          data: {
            embeds: [
              {
                title: '✅ Goal Completed!',
                description: `**${updated.title || 'Goal'}** marked as completed.`,
                color: 0x10b981,
              },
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
        });
      } catch (err: any) {
        return NextResponse.json({
          type: 7,
          data: { content: `❌ Update failed: ${err?.message || 'Error'}` },
        });
      }
    }

    // K. Delete Goal Callback
    if (customId.startsWith('del_goal:')) {
      const goalId = customId.replace('del_goal:', '');
      try {
        await ApiResources.deleteGoal(actor, goalId);
        return NextResponse.json({
          type: 7,
          data: {
            embeds: [
              {
                title: '🗑️ Goal Deleted',
                description: 'The goal was removed.',
                color: 0xef4444,
              },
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
        });
      } catch (err: any) {
        return NextResponse.json({
          type: 7,
          data: { content: `❌ Goal deletion failed: ${err?.message || 'Error'}` },
        });
      }
    }

    // L. Search Select Menu Pick Callback
    if (customId === 'kylrix_search_select' || selectedValue.startsWith('search_pick_')) {
      const val = selectedValue || '';
      if (val.startsWith('search_pick_idea:') || val.startsWith('search_pick_note:')) {
        const noteId = val.replace(/^(search_pick_idea:|search_pick_note:)/, '');
        try {
          const note = await ApiResources.getNote(actor, noteId);
          return NextResponse.json({
            type: 7,
            data: {
              embeds: [
                {
                  title: `💡 ${note.title || 'Untitled Idea'}`,
                  description: note.content ? `${note.content}` : '*(No content)*',
                  color: 0xec4899,
                },
              ],
              components: [
                {
                  type: 1,
                  components: [
                    { type: 2, style: 5, label: 'Open in Web', url: `https://kylrix.space/idea/${note.id}` },
                    { type: 2, style: 1, label: 'Share Link', custom_id: `share_pick:idea:${note.id}`, emoji: { name: '🔗' } },
                    { type: 2, style: 4, label: 'Delete Idea', custom_id: `del_idea:${note.id}`, emoji: { name: '🗑️' } },
                    { type: 2, style: 2, label: 'Main Menu', custom_id: 'btn_main', emoji: { name: '🏠' } },
                  ],
                },
              ],
            },
          });
        } catch (err: any) {
          return NextResponse.json({
            type: 7,
            data: { content: `❌ Idea not found or inaccessible: ${err?.message || 'Error'}` },
          });
        }
      }

      if (val.startsWith('search_pick_goal:')) {
        const goalId = val.replace('search_pick_goal:', '');
        try {
          const goal = await ApiResources.getGoal(actor, goalId);
          const isDone = goal.status === 'completed';
          return NextResponse.json({
            type: 7,
            data: {
              embeds: [
                {
                  title: `${isDone ? '✅' : '🎯'} ${goal.title || 'Goal'}`,
                  description: goal.description ? `${goal.description}` : '*(No description)*',
                  color: isDone ? 0x10b981 : 0xa855f7,
                  fields: [
                    { name: 'Status', value: isDone ? 'Completed' : 'In progress', inline: true },
                  ],
                },
              ],
              components: [
                {
                  type: 1,
                  components: [
                    !isDone
                      ? { type: 2, style: 3, label: 'Mark Done', custom_id: `done_goal:${goal.id}`, emoji: { name: '✅' } }
                      : { type: 2, style: 1, label: 'All Goals', custom_id: 'btn_goals', emoji: { name: '🎯' } },
                    { type: 2, style: 5, label: 'Open in Web', url: `https://kylrix.space/goal/${goal.id}` },
                    { type: 2, style: 4, label: 'Delete Goal', custom_id: `del_goal:${goal.id}`, emoji: { name: '🗑️' } },
                    { type: 2, style: 2, label: 'Main Menu', custom_id: 'btn_main', emoji: { name: '🏠' } },
                  ],
                },
              ],
            },
          });
        } catch (err: any) {
          return NextResponse.json({
            type: 7,
            data: { content: `❌ Goal not found or inaccessible: ${err?.message || 'Error'}` },
          });
        }
      }
    }

    // M. Check Pairing Status Callback
    if (customId.startsWith('check_pair:')) {
      const deviceCode = customId.replace('check_pair:', '');
      try {
        // Peek instead of exchange so repeated status checks never burn the
        // one-time punch token before the account is actually linked.
        const exchange = await PairingService.peekPairingStatus(deviceCode);
        if (exchange.status === 'approved' && exchange.userId) {
          await linkDiscordUserAccount(callerId, exchange.userId, callerName);
          return NextResponse.json({
            type: 7,
            data: {
              embeds: [
                {
                  title: '🎉 Account Successfully Paired!',
                  description:
                    `Your Discord account is now linked to ${BRAND} account **\`${exchange.userId}\`**.\n\n` +
                    `You can now access your ideas, goals, and workspaces directly from Discord!`,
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
          });
        }

        if (exchange.status === 'pending') {
          return NextResponse.json({
            type: 7,
            data: {
              embeds: [
                {
                  title: '⏳ Waiting for Browser Approval',
                  description:
                    'Authorization is pending in your browser.\n\n' +
                    'Please approve the request on the ' + BRAND + ' page, then tap **Check Status** again.',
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
          });
        }

        return NextResponse.json({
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
        });
      } catch (err: any) {
        return NextResponse.json({
          type: 7,
          data: { content: `❌ Pairing check error: ${err?.message || 'Error'}` },
        });
      }
    }

    // N. Share Pick Callback
    if (customId.startsWith('share_pick:')) {
      const parts = customId.split(':');
      const pickKind = parts[1] || 'idea';
      const pickId = parts[2] || '';
      const domainUrl = process.env.NEXT_PUBLIC_APP_URL || 'https://kylrix.space';
      let sharePath = `/idea/${encodeURIComponent(pickId)}`;
      let kindTitle = 'Idea';

      if (pickKind === 'vault') {
        return NextResponse.json({
          type: 4, // CHANNEL_MESSAGE_WITH_SOURCE (ephemeral)
          data: {
            content:
              '🔐 Vault links must be copied from the vault in the Kylrix app so the decryption key is included. ' +
              'Open **Vault**, tap the item, then use **Copy Public Link**.',
          },
        });
      }

      if (pickKind === 'goal') {
        sharePath = `/goal/${encodeURIComponent(pickId)}`;
        kindTitle = 'Goal';
      } else if (pickKind === 'workspace') {
        sharePath = `/workspace/${encodeURIComponent(pickId)}`;
        kindTitle = 'Workspace';
      }

      const shareUrl = `${domainUrl}${sharePath}`;
      return NextResponse.json({
        type: 7, // UPDATE_MESSAGE
        data: {
          embeds: [
            {
              title: `🔗 Share Link: ${kindTitle}`,
              description: `Here is the link for your **${kindTitle}**:\n\n👉 **[${shareUrl}](${shareUrl})**`,
              color: 0x06b6d4, // Cyan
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
      });
    }

    // Fallback acknowledge
    return NextResponse.json({ type: 7, data: buildMainDashboardEmbed(callerName, isLinked) });
  }

  // ── 4. TYPE 2: APPLICATION_COMMAND (Slash Commands & Message Context Actions) ──
  if (payload.type === 2) {
    const commandName = payload.data?.name || '';
    const commandType = payload.data?.type || 1; // 1 = CHAT_INPUT, 3 = MESSAGE
    const options: any[] = payload.data?.options || [];
    const getOption = (name: string) => options.find((o) => o.name === name)?.value;

    // A. Handle Discord Message Context Menu Actions ("Save as Idea" or "Save & Share")
    if (
      commandType === 3 ||
      commandName === 'Save as Idea' ||
      commandName === 'save_as_idea' ||
      commandName === 'Save & Share' ||
      commandName === 'save_and_share'
    ) {
      const isShareMode = commandName === 'Save & Share' || commandName === 'save_and_share';
      const targetId = payload.data?.target_id;
      const targetMsg = payload.data?.resolved?.messages?.[targetId];
      const rawContent = targetMsg?.content || targetMsg?.attachments?.[0]?.url || '';
      if (!rawContent) {
        return NextResponse.json({
          type: 4,
          data: { content: '❌ Target message contains no text or attachments to save.' },
        });
      }
      const title = extractTitleSnippet(rawContent);
      try {
        const activeWs = getDiscordActiveWorkspace(callerId);
        const newNote = await ApiResources.createNote(actor, {
          title,
          content: rawContent,
          ...(activeWs ? { projectId: activeWs.id, isWorkspace: true } : {}),
        });
        const domainUrl = process.env.NEXT_PUBLIC_APP_URL || 'https://kylrix.space';
        const shareUrl = `${domainUrl}/idea/${encodeURIComponent(newNote.id)}`;

        return NextResponse.json({
          type: 4,
          data: {
            embeds: [
              {
                title: isShareMode ? `🔗 Idea Saved & Shared: ${newNote.title}` : `💡 Idea Saved from Message: ${newNote.title}`,
                description: isShareMode
                  ? `👉 **[${shareUrl}](${shareUrl})**\n\n` +
                    (rawContent.length > 250 ? `> ${rawContent.slice(0, 250)}...` : `> ${rawContent}`)
                  : rawContent.length > 300 ? `${rawContent.slice(0, 300)}...` : `> ${rawContent}`,
                color: isShareMode ? 0x06b6d4 : 0x10b981,
              },
            ],
            components: [
              {
                type: 1,
                components: [
                  { type: 2, style: 5, label: 'Open in Web', url: shareUrl },
                  { type: 2, style: 1, label: 'Share Link', custom_id: `share_pick:idea:${newNote.id}`, emoji: { name: '🔗' } },
                  { type: 2, style: 2, label: 'Main Menu', custom_id: 'btn_main', emoji: { name: '🏠' } },
                ],
              },
            ],
          },
        });
      } catch (err: any) {
        return NextResponse.json({
          type: 4,
          data: { content: `❌ Could not save message as idea: ${err?.message || 'Error'}` },
        });
      }
    }

    switch (commandName) {
      case 'menu': {
        const data = buildMainDashboardEmbed(callerName, isLinked);
        return NextResponse.json({ type: 4, data }); // Type 4: CHANNEL_MESSAGE_WITH_SOURCE
      }

      case 'notes':
      case 'ideas': {
        if (!isLinked) {
          return NextResponse.json({
            type: 4,
            data: {
              content: '🔒 You are not connected to a ' + BRAND + ' account. Use `/menu` or `/pair` to link your account to view your ideas.',
            },
          });
        }
        const notesRes = await ApiResources.listNotes(actor, 25).catch(() => []);
        const data = buildIdeasEmbed(extractItems(notesRes), isLinked);
        return NextResponse.json({ type: 4, data });
      }

      case 'note':
      case 'idea': {
        if (!isLinked) {
          return NextResponse.json({
            type: 4,
            data: {
              content: '🔒 You are not connected to a ' + BRAND + ' account. Use `/menu` or `/pair` to link your account to create ideas.',
            },
          });
        }
        const title = getOption('title') || 'Quick Idea';
        const content = getOption('content') || '';
        try {
          const activeWs = getDiscordActiveWorkspace(callerId);
          const newNote = await ApiResources.createNote(actor, {
            title,
            content,
            ...(activeWs ? { projectId: activeWs.id, isWorkspace: true } : {}),
          });
          return NextResponse.json({
            type: 4,
            data: {
              embeds: [
                {
                  title: `💡 Idea: ${newNote.title}`,
                  description: content ? `> ${content.slice(0, 200)}` : '*(No content)*',
                  color: 0xec4899,
                },
              ],
              components: [
                {
                  type: 1,
                  components: [
                    { type: 2, style: 5, label: 'Open in Web', url: `https://kylrix.space/idea/${newNote.id}` },
                    { type: 2, style: 1, label: 'Share Link', custom_id: `share_pick:idea:${newNote.id}`, emoji: { name: '🔗' } },
                    { type: 2, style: 2, label: 'All Ideas', custom_id: 'btn_ideas', emoji: { name: '💡' } },
                  ],
                },
              ],
            },
          });
        } catch (err: any) {
          return NextResponse.json({
            type: 4,
            data: { content: `❌ Idea creation failed: ${err?.message || 'Error'}` },
          });
        }
      }

      case 'save': {
        const inputArg = String(getOption('message') || getOption('content') || getOption('text') || '').trim();
        const customTitle = String(getOption('title') || '').trim();

        const resolved = await resolveMessageForSave(payload, inputArg);
        if (!resolved || !resolved.content) {
          return NextResponse.json({
            type: 4,
            data: {
              content:
                '❌ Could not find a message to save as an idea.\n\n**How to use `/save`:**\n• Run `/save` directly after a message in the channel\n• Reply to a message and invoke `/save`\n• Pass text or a message link: `/save message: <text or link>`',
            },
          });
        }

        const rawContent = resolved.content;
        const title = customTitle || extractTitleSnippet(rawContent);
        try {
          const activeWs = getDiscordActiveWorkspace(callerId);
          const newNote = await ApiResources.createNote(actor, {
            title,
            content: rawContent,
            ...(activeWs ? { projectId: activeWs.id, isWorkspace: true } : {}),
          });
          return NextResponse.json({
            type: 4,
            data: {
              embeds: [
                {
                  title: `💡 Idea Saved: ${newNote.title}`,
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
                    { type: 2, style: 5, label: 'Open in Web', url: `https://kylrix.space/idea/${newNote.id}` },
                    { type: 2, style: 1, label: 'Share Link', custom_id: `share_pick:idea:${newNote.id}`, emoji: { name: '🔗' } },
                    { type: 2, style: 2, label: 'All Ideas', custom_id: 'btn_ideas', emoji: { name: '💡' } },
                  ],
                },
              ],
            },
          });
        } catch (err: any) {
          return NextResponse.json({
            type: 4,
            data: { content: `❌ Idea save failed: ${err?.message || 'Error'}` },
          });
        }
      }

      case 'note_read':
      case 'idea_read': {
        const id = String(getOption('id') || '').trim();
        if (!id) {
          return NextResponse.json({
            type: 4,
            data: { content: '❌ Idea title or ID is required: `/idea_read id: <title>`' },
          });
        }
        try {
          const resolved = await searchAndRankWorkspaceItems(actor, id, 'idea');
          if (resolved.exact) {
            const note = await ApiResources.getNote(actor, resolved.exact.id);
            return NextResponse.json({
              type: 4,
              data: {
                embeds: [
                  {
                    title: `💡 ${note.title || 'Untitled Idea'}`,
                    description: note.content ? `${note.content}` : '*(No content)*',
                    color: 0xec4899,
                  },
                ],
                components: [
                  {
                    type: 1,
                    components: [
                      { type: 2, style: 5, label: 'Open in Web', url: `https://kylrix.space/idea/${note.id}` },
                      { type: 2, style: 1, label: 'Share Link', custom_id: `share_pick:idea:${note.id}`, emoji: { name: '🔗' } },
                      { type: 2, style: 4, label: 'Delete Idea', custom_id: `del_idea:${note.id}`, emoji: { name: '🗑️' } },
                      { type: 2, style: 2, label: 'All Ideas', custom_id: 'btn_ideas', emoji: { name: '💡' } },
                    ],
                  },
                ],
              },
            });
          }

          if (resolved.topMatches.length > 0) {
            return NextResponse.json({
              type: 4,
              data: {
                embeds: [
                  {
                    title: `🔍 Close Matches for "${id}"`,
                    description: `Select which idea to open:`,
                    color: 0xec4899,
                    fields: resolved.topMatches.map((m, idx) => ({
                      name: `${idx + 1}. 💡 ${m.title}`,
                      value: m.preview ? `> ${m.preview.slice(0, 80)}` : '*(No content)*',
                      inline: false,
                    })),
                  },
                ],
                components: [
                  {
                    type: 1,
                    components: resolved.topMatches.map((m) => ({
                      type: 2,
                      style: 1,
                      label: m.title.length > 25 ? m.title.slice(0, 22) + '...' : m.title,
                      custom_id: `read_idea:${m.id}`,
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
            });
          }

          return NextResponse.json({
            type: 4,
            data: { content: `❌ No ideas found matching "${id}". Use \`/ideas\` to see recent ideas.` },
          });
        } catch (err: any) {
          return NextResponse.json({
            type: 4,
            data: { content: `❌ Could not read idea: ${err?.message || 'Idea not found'}` },
          });
        }
      }

      case 'note_delete':
      case 'idea_delete': {
        const id = String(getOption('id') || '').trim();
        if (!id) {
          return NextResponse.json({
            type: 4,
            data: { content: '❌ Idea title or ID is required: `/idea_delete id: <title>`' },
          });
        }
        try {
          const resolved = await searchAndRankWorkspaceItems(actor, id, 'idea');
          if (resolved.exact) {
            await ApiResources.deleteNote(actor, resolved.exact.id);
            return NextResponse.json({
              type: 4,
              data: {
                embeds: [
                  {
                    title: '🗑️ Idea Deleted',
                    description: `**${resolved.exact.title}** was removed.`,
                    color: 0xef4444,
                  },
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
            });
          }

          if (resolved.topMatches.length > 0) {
            return NextResponse.json({
              type: 4,
              data: {
                embeds: [
                  {
                    title: `🔍 Close Matches to Delete for "${id}"`,
                    description: `Select which idea to delete:`,
                    color: 0xef4444,
                    fields: resolved.topMatches.map((m, idx) => ({
                      name: `${idx + 1}. 💡 ${m.title}`,
                      value: m.preview ? `> ${m.preview.slice(0, 80)}` : '*(No content)*',
                      inline: false,
                    })),
                  },
                ],
                components: [
                  {
                    type: 1,
                    components: resolved.topMatches.map((m) => ({
                      type: 2,
                      style: 4,
                      label: m.title.length > 25 ? m.title.slice(0, 22) + '...' : m.title,
                      custom_id: `del_idea:${m.id}`,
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
            });
          }

          return NextResponse.json({
            type: 4,
            data: { content: `❌ No ideas found matching "${id}" to delete.` },
          });
        } catch (err: any) {
          return NextResponse.json({
            type: 4,
            data: { content: `❌ Idea deletion failed: ${err?.message || 'Error'}` },
          });
        }
      }

      case 'goals': {
        if (!isLinked) {
          return NextResponse.json({
            type: 4,
            data: {
              content: '🔒 You are not connected to a ' + BRAND + ' account. Use `/menu` or `/pair` to link your account to view your goals.',
            },
          });
        }
        const goalsRes = await ApiResources.listGoals(actor, 6).catch(() => []);
        const data = buildGoalsEmbed(extractItems(goalsRes), isLinked);
        return NextResponse.json({ type: 4, data });
      }

      case 'goal': {
        if (!isLinked) {
          return NextResponse.json({
            type: 4,
            data: {
              content: '🔒 You are not connected to a ' + BRAND + ' account. Use `/menu` or `/pair` to link your account to create goals.',
            },
          });
        }
        const title = getOption('title') || 'New Goal';
        const activeWs = getDiscordActiveWorkspace(callerId);
        try {
          const newGoal = await ApiResources.createGoal(actor, {
            title,
            status: 'todo',
            ...(activeWs ? { projectId: activeWs.id, isWorkspace: true } : {}),
          });
          return NextResponse.json({
            type: 4,
            data: {
              embeds: [
                {
                  title: `🎯 Goal: ${newGoal.title}`,
                  description: activeWs ? `Goal added to workspace **${activeWs.name}**.` : 'Goal added to your list.',
                  color: 0xa855f7,
                },
              ],
              components: [
                {
                  type: 1,
                  components: [
                    { type: 2, style: 3, label: 'Mark Done', custom_id: `done_goal:${newGoal.id}`, emoji: { name: '✅' } },
                    { type: 2, style: 5, label: 'Open in Web', url: `https://kylrix.space/goal/${newGoal.id}` },
                    { type: 2, style: 1, label: 'View All Goals', custom_id: 'btn_goals', emoji: { name: '🎯' } },
                  ],
                },
              ],
            },
          });
        } catch (err: any) {
          return NextResponse.json({
            type: 4,
            data: { content: `❌ Goal creation failed: ${err?.message || 'Error'}` },
          });
        }
      }

      case 'goal_done': {
        const id = String(getOption('id') || '').trim();
        if (!id) {
          return NextResponse.json({
            type: 4,
            data: { content: '❌ Goal title or ID is required: `/goal_done id: <title>`' },
          });
        }
        try {
          const resolved = await searchAndRankWorkspaceItems(actor, id, 'goal');
          if (resolved.exact) {
            const updated = await ApiResources.updateGoal(actor, resolved.exact.id, { status: 'completed' });
            return NextResponse.json({
              type: 4,
              data: {
                embeds: [
                  {
                    title: '✅ Goal Completed!',
                    description: `**${updated.title || 'Goal'}** marked as completed.`,
                    color: 0x10b981,
                  },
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
            });
          }

          if (resolved.topMatches.length > 0) {
            return NextResponse.json({
              type: 4,
              data: {
                embeds: [
                  {
                    title: `🔍 Close Matches for "${id}"`,
                    description: `Select which goal to mark completed:`,
                    color: 0x10b981,
                    fields: resolved.topMatches.map((m, idx) => ({
                      name: `${idx + 1}. 🎯 ${m.title}`,
                      value: m.preview ? `> ${m.preview.slice(0, 80)}` : '*(No description)*',
                      inline: false,
                    })),
                  },
                ],
                components: [
                  {
                    type: 1,
                    components: resolved.topMatches.map((m) => ({
                      type: 2,
                      style: 3,
                      label: m.title.length > 25 ? m.title.slice(0, 22) + '...' : m.title,
                      custom_id: `done_goal:${m.id}`,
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
            });
          }

          return NextResponse.json({
            type: 4,
            data: { content: `❌ No goals found matching "${id}". Use \`/goals\` to see active deliverables.` },
          });
        } catch (err: any) {
          return NextResponse.json({
            type: 4,
            data: { content: `❌ Goal update failed: ${err?.message || 'Error'}` },
          });
        }
      }

      case 'goal_delete': {
        const id = String(getOption('id') || '').trim();
        if (!id) {
          return NextResponse.json({
            type: 4,
            data: { content: '❌ Goal title or ID is required: `/goal_delete id: <title>`' },
          });
        }
        try {
          const resolved = await searchAndRankWorkspaceItems(actor, id, 'goal');
          if (resolved.exact) {
            await ApiResources.deleteGoal(actor, resolved.exact.id);
            return NextResponse.json({
              type: 4,
              data: {
                embeds: [
                  {
                    title: '🗑️ Goal Deleted',
                    description: `**${resolved.exact.title}** was removed.`,
                    color: 0xef4444,
                  },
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
            });
          }

          if (resolved.topMatches.length > 0) {
            return NextResponse.json({
              type: 4,
              data: {
                embeds: [
                  {
                    title: `🔍 Close Matches to Delete for "${id}"`,
                    description: `Select which goal to delete:`,
                    color: 0xef4444,
                    fields: resolved.topMatches.map((m, idx) => ({
                      name: `${idx + 1}. 🎯 ${m.title}`,
                      value: m.preview ? `> ${m.preview.slice(0, 80)}` : '*(No description)*',
                      inline: false,
                    })),
                  },
                ],
                components: [
                  {
                    type: 1,
                    components: resolved.topMatches.map((m) => ({
                      type: 2,
                      style: 4,
                      label: m.title.length > 25 ? m.title.slice(0, 22) + '...' : m.title,
                      custom_id: `del_goal:${m.id}`,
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
            });
          }

          return NextResponse.json({
            type: 4,
            data: { content: `❌ No goals found matching "${id}" to delete.` },
          });
        } catch (err: any) {
          return NextResponse.json({
            type: 4,
            data: { content: `❌ Goal deletion failed: ${err?.message || 'Error'}` },
          });
        }
      }

      case 'workspace':
      case 'workspaces': {
        if (!isLinked) {
          return NextResponse.json({
            type: 4,
            data: {
              content: '🔒 You are not connected to a ' + BRAND + ' account. Use `/menu` or `/pair` to link your account to view or manage workspaces.',
            },
          });
        }
        const action = String(getOption('action') || 'list').toLowerCase();
        const nameOrId = String(getOption('name') || '').trim();

        const wsRes = await ApiResources.listWorkspaces(actor, 20).catch(() => []);
        const workspaces = extractItems(wsRes);
        let activeWs = getDiscordActiveWorkspace(callerId);

        if (action === 'create' && nameOrId) {
          try {
            const created = await ApiResources.createWorkspace(actor, {
              name: nameOrId,
              description: 'Created via Discord bot',
            });
            setDiscordActiveWorkspace(callerId, { id: created.id, name: created.name || nameOrId });
            return NextResponse.json({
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
            });
          } catch (err: any) {
            return NextResponse.json({
              type: 4,
              data: { content: `❌ Failed to create workspace: ${err?.message || 'Error'}` },
            });
          }
        }

        if (action === 'switch' && nameOrId) {
          if (nameOrId.toLowerCase() === 'personal' || nameOrId.toLowerCase() === 'default') {
            setDiscordActiveWorkspace(callerId, null);
            return NextResponse.json({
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
            });
          }

          const match = workspaces.find((w: any) =>
            w.id === nameOrId ||
            (w.name && w.name.toLowerCase() === nameOrId.toLowerCase()) ||
            (w.name && w.name.toLowerCase().includes(nameOrId.toLowerCase()))
          );

          if (!match) {
            return NextResponse.json({
              type: 4,
              data: { content: `❌ Workspace "${nameOrId}" not found. Run \`/workspaces\` to view your list.` },
            });
          }

          setDiscordActiveWorkspace(callerId, { id: match.id, name: match.name || match.id });
          return NextResponse.json({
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
          });
        }

        if (action === 'delete' && nameOrId) {
          const match = workspaces.find((w: any) =>
            w.id === nameOrId || (w.name && w.name.toLowerCase() === nameOrId.toLowerCase())
          );
          if (!match) {
            return NextResponse.json({
              type: 4,
              data: { content: `❌ Workspace "${nameOrId}" not found.` },
            });
          }
          try {
            await ApiResources.deleteWorkspace(actor, match.id);
            if (activeWs?.id === match.id) {
              setDiscordActiveWorkspace(callerId, null);
            }
            return NextResponse.json({
              type: 4,
              data: {
                embeds: [
                  {
                    title: '🗑️ Workspace Deleted',
                    description: `Workspace **${match.name || match.id}** has been removed.`,
                    color: 0xef4444,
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
            });
          } catch (err: any) {
            return NextResponse.json({
              type: 4,
              data: { content: `❌ Failed to delete workspace: ${err?.message || 'Error'}` },
            });
          }
        }

        const data = buildWorkspacesEmbed(workspaces, activeWs?.id);
        return NextResponse.json({ type: 4, data });
      }

      case 'pair': {
        try {
          const data = await buildPairingEmbed(callerName, callerId);
          return NextResponse.json({ type: 4, data });
        } catch (err: any) {
          return NextResponse.json({
            type: 4,
            data: { content: `❌ Pairing request failed: ${err?.message || 'Error'}` },
          });
        }
      }

      case 'link': {
        const token = String(getOption('token') || '').trim();
        if (!token) {
          return NextResponse.json({
            type: 4,
            data: { content: '❌ Missing token. Please provide your Personal Access Token: `/link token: kyl_pat_...`' },
          });
        }
        try {
          const verified = await PatService.verifyBearer(token);
          if (!verified || !verified.userId) {
            return NextResponse.json({
              type: 4,
              data: {
                content:
                  '❌ Invalid or expired token.\n' +
                  'Generate a Personal Access Token in **Settings > Developer Tokens** at https://kylrix.space/app, then try `/link <token>`.',
              },
            });
          }

          await linkDiscordUserAccount(callerId, verified.userId, callerName);

          return NextResponse.json({
            type: 4,
            data: {
              embeds: [
                {
                  title: '🎉 ' + BRAND + ' Account Linked!',
                  description:
                    `Your Discord user **${callerName}** is now linked to ${BRAND} account **\`${verified.userId}\`**.\n\n` +
                    `You can now access your ideas, goals, and workspaces directly from Discord!`,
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
          });
        } catch (err: any) {
          return NextResponse.json({
            type: 4,
            data: { content: `❌ Account link failed: ${err?.message || 'Error'}` },
          });
        }
      }

      case 'unlink': {
        await unlinkDiscordUserAccount(callerId);
        return NextResponse.json({
          type: 4,
          data: {
            embeds: [
              {
                title: '👋 Disconnected from ' + BRAND,
                description:
                  'Your Discord account has been disconnected from ' + BRAND + '. Use `/pair` anytime to reconnect!',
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
        });
      }

      case 'whoami': {
        const [profile, billing] = await Promise.all([
          ApiResources.me(actor).catch(() => null),
          ApiResources.getBillingStatus(actor).catch(() => null),
        ]);
        const isPro = Boolean(billing?.active || profile?.quotas?.isPro);
        const tier = isPro ? '⭐ PRO' : (billing?.tier || profile?.tier || 'FREE');

        return NextResponse.json({
          type: 4,
          data: {
            embeds: [
              {
                title: '👤 ' + BRAND + ' Identity & Session',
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
        });
      }

      case 'settings': {
        const [profile, billing] = await Promise.all([
          ApiResources.me(actor).catch(() => null),
          ApiResources.getBillingStatus(actor).catch(() => null),
        ]);
        const data = buildSettingsEmbed(profile, billing, callerName, isLinked);
        return NextResponse.json({ type: 4, data });
      }

      case 'agent': {
        const prompt = String(getOption('prompt') || '').trim();
        if (!prompt) {
          return NextResponse.json({
            type: 4,
            data: { content: '❌ Please provide a prompt: `/agent prompt: <task>`' },
          });
        }
        const activeWs = getDiscordActiveWorkspace(callerId);
        try {
          const { runAgentTask } = await import('@/lib/ai/agent-scheduler');
          const taskResult = await runAgentTask({
            actor,
            prompt,
            workspaceId: activeWs?.id,
            workspaceName: activeWs?.name,
          });

          const description =
            `**Task:** "${prompt.slice(0, 100)}"\n\n` +
            `**Output:**\n${taskResult.output.slice(0, 1500)}\n\n` +
            (taskResult.createdItems?.ideaId ? `💾 *Saved to workspace idea \`${taskResult.createdItems.ideaId}\`*\n` : '') +
            `⚡ *Engine: ${taskResult.provider === 'workers-ai' ? 'Cloudflare Workers AI (Edge GPU)' : taskResult.provider}*`;

          return NextResponse.json({
            type: 4,
            data: {
              embeds: [
                {
                  title: `🤖 Autonomous Agent Run ${activeWs ? `(📁 ${activeWs.name})` : ''}`,
                  description,
                  color: 0x10b981,
                },
              ],
              components: [
                {
                  type: 1,
                  components: [
                    { type: 2, style: 2, label: '💡 View Ideas', custom_id: 'btn_notes', emoji: { name: '💡' } },
                    { type: 2, style: 2, label: '🎯 View Goals', custom_id: 'btn_goals', emoji: { name: '🎯' } },
                    { type: 2, style: 5, label: '🌐 Open App', url: 'https://kylrix.space/app' },
                  ],
                },
              ],
            },
          });
        } catch (err: any) {
          return NextResponse.json({
            type: 4,
            data: {
              embeds: [
                {
                  title: '❌ Agent Task Failed',
                  description: err?.message || 'Execution error',
                  color: 0xef4444,
                },
              ],
            },
          });
        }
      }

      case 'search': {
        const query = String(getOption('query') || '').trim();
        if (!query) {
          return NextResponse.json({
            type: 4,
            data: { content: '❌ Search keyword is required: `/search query: <keyword>`' },
          });
        }
        if (!isLinked) {
          return NextResponse.json({
            type: 4,
            data: {
              content: '🔒 You are not connected to a ' + BRAND + ' account. Use `/menu` or `/pair` to link your account before searching your goals and ideas.',
            },
          });
        }
        try {
          const qLower = query.toLowerCase();
          const [notesRes, goalsRes] = await Promise.all([
            ApiResources.listNotes(actor, 15).catch(() => []),
            ApiResources.listGoals(actor, 15).catch(() => []),
          ]);

          const notes = extractItems(notesRes);
          const goals = extractItems(goalsRes);

          const matchedNotes = notes.filter(
            (n: any) =>
              (n.title && n.title.toLowerCase().includes(qLower)) ||
              (n.content && n.content.toLowerCase().includes(qLower))
          );
          const matchedGoals = goals.filter(
            (g: any) =>
              (g.title && g.title.toLowerCase().includes(qLower)) ||
              (g.description && g.description.toLowerCase().includes(qLower))
          );

          const totalMatches = matchedNotes.length + matchedGoals.length;

          if (totalMatches === 0) {
            return NextResponse.json({
              type: 4,
              data: {
                embeds: [
                  {
                    title: `🔍 No Results for "${query}"`,
                    description: `No items matched your search keyword.`,
                    color: 0x6b7280,
                  },
                ],
                components: [
                  {
                    type: 1,
                    components: [
                      { type: 2, style: 2, label: 'Main Menu', custom_id: 'btn_main', emoji: { name: '🏠' } },
                      { type: 2, style: 5, label: 'Search in App', url: `https://kylrix.space/idea?search=${encodeURIComponent(query)}` },
                    ],
                  },
                ],
              },
            });
          }

          const fields: any[] = [];
          const selectOptions: any[] = [];

          if (matchedNotes.length > 0) {
            fields.push({
              name: `💡 Ideas (${matchedNotes.length})`,
              value: matchedNotes
                .slice(0, 4)
                .map((n: any) => `• **${n.title || 'Untitled'}**`)
                .join('\n'),
              inline: false,
            });
            matchedNotes.slice(0, 10).forEach((n: any) => {
              selectOptions.push({
                label: `Idea: ${((n.title || 'Untitled Idea') as string).slice(0, 80)}`,
                value: `search_pick_idea:${n.id}`,
                description: ((n.content || '') as string).replace(/\n/g, ' ').slice(0, 50) || 'View idea',
                emoji: { name: '💡' },
              });
            });
          }

          if (matchedGoals.length > 0) {
            fields.push({
              name: `🎯 Goals (${matchedGoals.length})`,
              value: matchedGoals
                .slice(0, 4)
                .map((g: any) => `• [${g.status === 'completed' ? '✅' : '⏳'}] **${g.title || 'Goal'}**`)
                .join('\n'),
              inline: false,
            });
            matchedGoals.slice(0, 10).forEach((g: any) => {
              selectOptions.push({
                label: `Goal: ${((g.title || 'Untitled Goal') as string).slice(0, 80)}`,
                value: `search_pick_goal:${g.id}`,
                description: g.status === 'completed' ? 'Completed' : 'In progress',
                emoji: { name: g.status === 'completed' ? '✅' : '🎯' },
              });
            });
          }

          const components: any[] = [];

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
            });
          }

          components.push({
            type: 1,
            components: [
              { type: 2, style: 2, label: 'Main Menu', custom_id: 'btn_main', emoji: { name: '🏠' } },
              { type: 2, style: 5, label: 'Open in App', url: 'https://kylrix.space/app' },
            ],
          });

          return NextResponse.json({
            type: 4,
            data: {
              embeds: [
                {
                  title: `🔍 Search Results: "${query}"`,
                  description: `Found **${totalMatches}** matching items:`,
                  color: 0x3b82f6, // Blue
                  fields,
                },
              ],
              components,
            },
          });
        } catch (err: any) {
          return NextResponse.json({
            type: 4,
            data: { content: `❌ Search error: ${err?.message || 'Failed to search'}` },
          });
        }
      }

      case 'share': {
        const kind = String(getOption('kind') || '').trim().toLowerCase();
        const rawTarget = String(getOption('item') || getOption('id') || getOption('query') || '').trim();
        const domainUrl = process.env.NEXT_PUBLIC_APP_URL || 'https://kylrix.space';

        // A. If no item argument was provided, resolve tagged or previous channel message, save it as an idea, and print out share URI!
        if (!rawTarget) {
          const resolved = await resolveMessageForSave(payload);
          if (resolved && resolved.content) {
            const rawContent = resolved.content;
            const title = extractTitleSnippet(rawContent);
            try {
              const activeWs = getDiscordActiveWorkspace(callerId);
              const newNote = await ApiResources.createNote(actor, {
                title,
                content: rawContent,
                ...(activeWs ? { projectId: activeWs.id, isWorkspace: true } : {}),
              });
              const shareUrl = `${domainUrl}/idea/${encodeURIComponent(newNote.id)}`;
              return NextResponse.json({
                type: 4,
                data: {
                  embeds: [
                    {
                      title: `🔗 Idea Saved & Shared: ${newNote.title}`,
                      description:
                        `👉 **[${shareUrl}](${shareUrl})**\n\n` +
                        (rawContent.length > 200 ? `> ${rawContent.slice(0, 200)}...` : `> ${rawContent}`),
                      color: 0x06b6d4, // Cyan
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
              });
            } catch (err: any) {
              return NextResponse.json({
                type: 4,
                data: { content: `❌ Failed to save & share idea: ${err?.message || 'Error'}` },
              });
            }
          }

          return NextResponse.json({
            type: 4,
            data: {
              content:
                '❌ Could not find a message to save & share.\n\n' +
                '**How to use `/share`:**\n' +
                '• Reply to a message and run `/share`\n' +
                '• Run `/share` directly after a message\n' +
                '• Share existing item: `/share item: <title>`',
            },
          });
        }

        try {
          const resolved = await searchAndRankWorkspaceItems(actor, rawTarget, kind);

          if (resolved.exact) {
            if (resolved.exact.kind === 'vault') {
              return NextResponse.json({
                type: 4,
                data: {
                  content:
                    '🔐 Vault links must be copied from the vault in the Kylrix app so the decryption key is included. ' +
                    'Open **Vault**, tap the item, then use **Copy Public Link**.',
                },
              });
            }
            const { title, shareUrl } = resolved.exact;
            return NextResponse.json({
              type: 4,
              data: {
                embeds: [
                  {
                    title: `🔗 Share Link: ${title}`,
                    description: `👉 **[${shareUrl}](${shareUrl})**`,
                    color: 0x06b6d4, // Cyan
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
            });
          }

          if (resolved.topMatches.length > 0) {
            return NextResponse.json({
              type: 4,
              data: {
                embeds: [
                  {
                    title: `🔍 Close Matches for "${rawTarget}"`,
                    description: `Select which item to share:`,
                    color: 0x3b82f6,
                    fields: resolved.topMatches.map((m, idx) => ({
                      name: `${m.emojiChar} ${idx + 1}. ${m.title}`,
                      value: `Type: **${m.kindTitle}**${m.preview ? `\n> ${m.preview.slice(0, 80)}` : ''}`,
                      inline: false,
                    })),
                  },
                ],
                components: [
                  {
                    type: 1,
                    components: resolved.topMatches.map((m) => ({
                      type: 2,
                      style: 1,
                      label: m.title.length > 25 ? m.title.slice(0, 22) + '...' : m.title,
                      custom_id: `share_pick:${m.kindKey}:${m.id}`,
                      emoji: { name: m.emojiChar },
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
            });
          }

          return NextResponse.json({
            type: 4,
            data: {
              embeds: [
                {
                  title: `🔍 No Matches for "${rawTarget}"`,
                  description:
                    `Could not find any items matching "${rawTarget}".\n\n` +
                    `• Try searching keywords with \`/search query: <keyword>\`\n` +
                    `• Or list recent ideas with \`/ideas\` or goals with \`/goals\``,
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
          });
        } catch (err: any) {
          return NextResponse.json({
            type: 4,
            data: { content: `❌ Share lookup failed: ${err?.message || 'Error'}` },
          });
        }
      }

      case 'help':
      default: {
        const data = buildMainDashboardEmbed(callerName, isLinked);
        return NextResponse.json({ type: 4, data });
      }
    }
  }

  return NextResponse.json({ ok: true, status: 'ready', timestamp: new Date().toISOString() });
  });
}

export async function GET(req: NextRequest) {
  const url = new URL(req.url);
  const sync = url.searchParams.get('sync');
  if (sync === 'true' || sync === 'commands') {
    if (process.env.NODE_ENV === 'production' && !hasValidBotBearer(req)) {
      return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
    }
    const regResult = await registerDiscordCommands();
    return NextResponse.json({
      ok: regResult.ok,
      service: 'kylrix-discord-bot',
      syncResult: regResult,
      commandCount: DISCORD_SLASH_COMMANDS.length,
      commands: DISCORD_SLASH_COMMANDS.map((c) => `/${c.name}`),
    });
  }

  const applicationId = process.env.DISCORD_APPLICATION_ID || process.env.NEXT_PUBLIC_DISCORD_APPLICATION_ID || '';
  const installUrl = applicationId
    ? `https://discord.com/oauth2/authorize?client_id=${applicationId}&scope=bot+applications.commands&permissions=277025778752&integration_type=0`
    : null;

  return NextResponse.json({
    ok: true,
    service: 'kylrix-discord-bot',
    status: 'online',
    applicationId: applicationId || undefined,
    installUrl: installUrl || undefined,
    commands: DISCORD_SLASH_COMMANDS.map((c) => `/${c.name}`),
  });
}
