import crypto from 'crypto';
import { ulid } from '@/lib/utils/ulid';
import { Permission, Query, Role } from '@/lib/data';
import { systemTables } from '@/lib/data/system-tables';
import type { SystemTablesPort } from '@/lib/data/system-tables.port';
import { KYLRIX_CONFIG } from '@/lib/data';
import type { ApiActor } from '@/lib/api/guard';
import { requireScope } from '@/lib/api/guard';
import { resolveParentRef } from '@/lib/api/v1/query';
import { listScopeCatalog, type PatScope } from '@/lib/api/scopes';
import { PatService } from '@/lib/services/pats';
import { getEnclave, unsealRowWithEnclave } from '@/lib/security/aet-server';
import type { AetResourceKey } from '@/lib/security/zero-knowledge';
import { clampNoteTitle } from '@/constants/noteTitle';
import { assertContentLimit, CONTENT_LIMITS, textLength } from '@/lib/limits/content-limits';
import {
  cleanRowData,
  filterNoteData,
} from '@/lib/data';
import { WorkflowDbService } from '@/lib/services/workflows';
import {
  listSessionMessagesForSession,
  recordSessionMessage,
  shapeAgentSessionSummary,
  type AgentSessionMessageRole,
} from '@/lib/agentic/session-messages';
import {
  buildHandoffMarkdown,
  createSessionCheckpoint,
  findLatestSessionIdForRepo,
  getAgentSessionRow,
  getSessionBrief,
  listRecentSessionCheckpoints,
  listSessionCheckpoints,
  normalizeCheckpointKind,
  summarizeSessionCheckpoints,
  type CheckpointState,
} from '@/lib/agentic/session-checkpoints';
import {
  generateRandomVaultSecret,
  parseMekToBytes,
  sealRowFields,
  unsealRowFields,
  unsealRowWithAnyKey,
  deriveMekFromMasterPassword,
  formatVaultSecretToEnv,
  looksEncrypted,
  VAULT_ENCRYPTED_FIELDS,
} from '@/lib/api/vault-crypto';
import {
  enforceWorkspaceJailing,
  getJailedWorkspaceId,
  isWorkspaceJailed,
  assertObjectInWorkspace,
  WorkspaceJailError,
} from '@/lib/workspaces/jailing';
import {
  shapeGoal,
  buildGoalCreateRow,
  buildGoalUpdatePatch,
  resolveWorkspaceId,
  shapeAgentSessionDetail,
  shapeAgentSessionListItem,
  shapeChatChannel,
  shapeChatDetail,
  shapeChatListItem,
  shapeChatMessage,
  shapeEventDetail,
  shapeEventListItem,
  shapeFlowInstallListItem,
  shapeFlowListItem,
  resolveFlowCreateFields,
  shapeFormDetail,
  shapeFormListItem,
  shapeNote,
  deriveNoteCategory,
  shapeProfile,
  shapeTag,
  shapeTokenMe,
  shapeTokenRefreshResult,
  shapeTokenScopeCatalog,
  shapeTrashEventItem,
  shapeTrashFormItem,
  shapeTrashGoalItem,
  shapeTrashNoteItem,
  shapeTrashVaultItem,
  shapeVaultItem,
  shapeTotpSecret,
  shapeWorkspace,
  shapeWorkspaceCollaborator,
  shapeBillingCheckoutSession,
  shapeBillingStatus,
  shapeBillingCouponResult,
} from '@/sdk/contracts';
import {
  filterRootWorkspaceProjects,
  isWorkspaceRecord,
} from '@/lib/projects/sub-projects';
import { ownedWorkspaceListQueries } from '@/lib/projects/workspace-queries';
import { assertActorFeatureAccess } from '@/lib/tools/gate';
import { broadcastRealtimeEvent } from '@/lib/realtime/partykit';
import { db } from '@/lib/db';
import { ensureVaultV2Columns } from '@/lib/db/vault-schema';
import * as schema from '@/lib/db/schema';
import { and, asc, eq } from 'drizzle-orm';
import { ensureInboxSchema } from '@/lib/services/internal/inbox-schema';
import { createMessageInternal } from '@/lib/services/internal/chat';
import {
  canAccessObject,
  loadObjectRow,
  listAccessibleForeignObjectIds,
  type AccessAction,
  type ObjectKind,
} from '@/lib/access/object-access';

const DB = KYLRIX_CONFIG.DATABASES.NOTE;
const NOTES = KYLRIX_CONFIG.TABLES.NOTE?.NOTES || KYLRIX_CONFIG.TABLES.NOTES;
const FLOW_DB = KYLRIX_CONFIG.DATABASES.FLOW;
const TASKS = KYLRIX_CONFIG.TABLES.FLOW.TASKS;
const WORKFLOWS = 'workflows';

const RESERVED_INBOX_CHANNEL_SLUGS = new Set(['general', 'new', 'all']);

function slugifyInboxChannelName(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
}

function parseParticipantIds(raw: unknown): string[] {
  if (Array.isArray(raw)) return raw.filter((id): id is string => typeof id === 'string' && !!id);
  if (typeof raw !== 'string' || !raw.trim()) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string' && !!id) : [];
  } catch {
    return [];
  }
}

async function assertConversationMember(conversationId: string, userId: string) {
  const rows = await db
    .select({
      id: schema.conversations.id,
      type: schema.conversations.type,
      creatorId: schema.conversations.creatorId,
      participants: schema.conversations.participants,
    })
    .from(schema.conversations)
    .where(eq(schema.conversations.id, conversationId))
    .limit(1);
  const conv = rows[0];
  if (!conv) notFound('Chat not found');
  if (conv.creatorId === userId || parseParticipantIds(conv.participants).includes(userId)) {
    return conv;
  }
  const memberRows = await db
    .select({ id: schema.conversationMembers.id })
    .from(schema.conversationMembers)
    .where(
      and(
        eq(schema.conversationMembers.conversationId, conversationId),
        eq(schema.conversationMembers.userId, userId),
      ),
    )
    .limit(1);
  if (!memberRows[0]) notFound('Chat not found');
  return conv;
}

function badRequest(message: string): never {
  const err = new Error(message);
  (err as any).status = 400;
  (err as any).code = 'bad_request';
  throw err;
}

function notFound(message: string): never {
  const err = new Error(message);
  (err as any).status = 404;
  (err as any).code = 'not_found';
  throw err;
}

function forbidden(message: string): never {
  const err = new Error(message);
  (err as any).status = 403;
  (err as any).code = 'forbidden';
  throw err;
}

/**
 * Write-side workspace boundary. `enforceWorkspaceJailing` only constrains
 * jailed tokens and returns arbitrary ids for user PATs, so every mutation that
 * accepts a workspace id must also prove editor access.
 */
async function assertWorkspaceWriteAccess(actor: ApiActor, workspaceId: string | null | undefined) {
  if (!workspaceId) return;
  if (isWorkspaceJailed(actor)) return;
  const { verifyProjectPermission } = await import('@/lib/actions/secure-ops/shared');
  const canEdit = await verifyProjectPermission(workspaceId, actor.userId, 'editor').catch(() => false);
  if (!canEdit) forbidden('Insufficient permissions on workspace');
}

/**
 * One API-side authorization gate. Mirrors the UI/server-action oracle so a
 * collaborator sees the same object through REST, MCP, CLI, and the web app.
 */
async function requireObjectAccess(
  actor: ApiActor,
  kind: ObjectKind,
  id: string,
  action: AccessAction,
  message?: string,
  knownRow?: Record<string, any> | null,
): Promise<Record<string, any>> {
  const row = knownRow !== undefined ? knownRow : await loadObjectRow(kind, id);
  if (!row || !(await canAccessObject({ actorId: actor.userId, kind, id, action, row }))) {
    notFound(message || `${kind.replace('_', ' ')} not found`);
  }
  return row!;
}

async function hasObjectAccess(
  actor: ApiActor,
  kind: ObjectKind,
  id: string,
  action: AccessAction,
  row?: Record<string, any> | null,
): Promise<boolean> {
  if (!id) return false;
  return canAccessObject({ actorId: actor.userId, kind, id, action, row });
}

/**
 * Sealed-read shapes for agent keys (?sealed=1): non-secret metadata plus the
 * raw field ciphertexts under `sealed`. The MEK-wrapped DEK is never returned —
 * the agent cannot use it and does not need it.
 */
function shapeSealedVaultItem(r: any, fields: readonly string[]) {
  const sealed: Record<string, string | null> = {};
  for (const f of fields) {
    const v = r[f];
    sealed[f] = typeof v === 'string' && v.trim() ? v : null;
  }
  return {
    id: String(r.$id || r.id),
    userId: r.userId || null,
    itemType: r.itemType || 'login',
    folderId: r.folderId || null,
    isFavorite: !!r.isFavorite,
    isPinned: !!r.isPinned,
    isPublic: Boolean(r.isPublic),
    isGuest: Boolean(r.isGuest),
    isWorkspace: Boolean(r.isWorkspace),
    projectId: r.projectId || null,
    isEnv: Boolean(r.isEnv),
    tags: Array.isArray(r.tags) ? r.tags : [],
    updatedAt: r.$updatedAt || r.updatedAt || null,
    createdAt: r.$createdAt || r.createdAt || null,
    hasSecret: !!(r.password || r.cardNumber),
    name: 'Protected Secret',
    url: null,
    username: null,
    sealed,
  };
}

function shapeSealedTotpSecret(r: any, fields: readonly string[]) {
  const sealed: Record<string, string | null> = {};
  for (const f of fields) {
    const v = r[f];
    sealed[f] = typeof v === 'string' && v.trim() ? v : null;
  }
  return {
    id: String(r.$id || r.id),
    issuer: 'Encrypted Code',
    accountName: null,
    url: null,
    algorithm: r.algorithm || 'SHA1',
    digits: r.digits || 6,
    period: r.period || 30,
    folderId: r.folderId || null,
    isFavorite: !!r.isFavorite,
    tags: Array.isArray(r.tags) ? r.tags : [],
    updatedAt: r.$updatedAt || r.updatedAt || null,
    createdAt: r.$createdAt || r.createdAt || null,
    hasSecret: !!r.secretKey,
    sealed,
  };
}

export class PaymentRequiredError extends Error {
  status = 402;
  code = 'payment_required';
  constructor(message = 'Backend database storage requires a paid plan.') {
    super(message);
    this.name = 'PaymentRequiredError';
  }
}

export async function assertPaidActor(actor: ApiActor, message = 'Backend database storage requires a paid plan.') {
  const { hasPaidKylrixPlanServer } = await import('@/lib/services/internal/subscription-entitlement');
  const isPaid = await hasPaidKylrixPlanServer(actor.userId);
  if (!isPaid) {
    throw new PaymentRequiredError(message);
  }
}

async function assertCloudSyncPaidActor(actor: ApiActor) {
  const { isSelfHostedDeployment } = await import('@/lib/deployment/surface');
  // Sync endpoints run on the destination cloud node. A self-hosted node has
  // no cloud ledger to inspect, so only gate requests landing on cloud.
  if (isSelfHostedDeployment()) return;

  const { billingTierHasPaidAccess } = await import('@/lib/subscription/tier-resolution');
  const { getVerifiedProEntitlementForUser } = await import(
    '@/lib/services/internal/subscription-entitlement'
  );
  const entitlement = await getVerifiedProEntitlementForUser(actor.userId).catch(() => null);
  if (!entitlement?.active || !billingTierHasPaidAccess(entitlement.uiTier)) {
    throw new PaymentRequiredError(
      'Cloud Sync requires a paid cloud plan. Upgrade to Pro, or to Teams/Org for organization-hosted instances.',
    );
  }
}

/** Rows shared with the actor (collaborator or personal-workspace inheritance). */
async function listForeignObjectRows(
  tables: SystemTablesPort,
  actor: ApiActor,
  kind: ObjectKind,
  databaseId: string,
  tableId: string,
  limit: number,
  usable: (row: any) => boolean,
): Promise<any[]> {
  const ids = await listAccessibleForeignObjectIds({ actorId: actor.userId, kind, limit });
  const rows: any[] = [];
  for (const id of ids) {
    if (rows.length >= limit) break;
    const row = (await tables
      .getRow({ databaseId, tableId, rowId: id })
      .catch(() => null)) as any;
    if (!row || row.userId === actor.userId || !usable(row)) continue;
    if (!(await hasObjectAccess(actor, kind, id, 'read', row))) continue;
    rows.push(row);
  }
  return rows;
}

async function assertTrashItemOwner(
  tables: SystemTablesPort,
  actor: ApiActor,
  kind: string,
  id: string,
) {
  let databaseId: string;
  let tableId: string;
  if (kind === 'vault' || kind === 'secret' || kind === 'credential') {
    databaseId = KYLRIX_CONFIG.DATABASES.VAULT;
    tableId = KYLRIX_CONFIG.TABLES.VAULT.CREDENTIALS || 'credentials';
  } else if (kind === 'goal' || kind === 'task') {
    databaseId = FLOW_DB;
    tableId = TASKS;
  } else if (kind === 'event' || kind === 'events') {
    databaseId = FLOW_DB;
    tableId = 'events';
  } else if (kind === 'form' || kind === 'forms') {
    databaseId = FLOW_DB;
    tableId = 'forms';
  } else {
    databaseId = DB;
    tableId = NOTES;
  }
  const row = (await tables
    .getRow({ databaseId, tableId, rowId: id })
    .catch(() => null)) as any;
  if (!row || row.userId !== actor.userId) {
    notFound('Item not found');
  }
  await assertObjectInWorkspace(tables, actor, kind, id, row);
  return row;
}

const CHAT_DB = KYLRIX_CONFIG.DATABASES.CHAT;
const PROJECT_OBJECTS = 'project_objects';

async function linkObjectToWorkspace(
  tables: SystemTablesPort,
  projectId: string,
  entityKind: 'note' | 'goal' | 'form' | 'event' | 'credential' | 'totp' | 'agent_session' | 'secret',
  entityId: string,
  userId: string,
  metadata?: any
) {
  const now = new Date().toISOString();
  try {
    const existing = await tables.listRows({
      databaseId: CHAT_DB,
      tableId: PROJECT_OBJECTS,
      queries: [
        Query.equal('projectId', projectId),
        Query.equal('entityKind', entityKind),
        Query.equal('entityId', entityId),
        Query.limit(1),
      ],
    }).catch(() => ({ rows: [] as any[] }));
    if (existing.rows && existing.rows.length > 0) return existing.rows[0];

    return await tables.createRow({
      databaseId: CHAT_DB,
      tableId: PROJECT_OBJECTS,
      rowId: ulid(),
      data: {
        projectId,
        entityKind,
        entityId,
        userId,
        role: 'member',
        metadata: metadata ? (typeof metadata === 'string' ? metadata : JSON.stringify(metadata)) : null,
        createdAt: now,
        updatedAt: now,
      },
      permissions: [Permission.read(Role.user(userId))],
    });
  } catch (err) {
    console.warn(`[ApiResources] Failed to link ${entityKind} ${entityId} to workspace ${projectId}:`, err);
    return null;
  }
}

async function unlinkObjectFromWorkspace(
  tables: SystemTablesPort,
  entityKind: string,
  entityId: string
) {
  try {
    const res = await tables.listRows({
      databaseId: CHAT_DB,
      tableId: PROJECT_OBJECTS,
      queries: [
        Query.equal('entityKind', entityKind),
        Query.equal('entityId', entityId),
        Query.limit(25),
      ],
    }).catch(() => ({ rows: [] as any[] }));
    for (const r of res.rows || []) {
      await tables.deleteRow({
        databaseId: CHAT_DB,
        tableId: PROJECT_OBJECTS,
        rowId: (r as any).$id,
      }).catch(() => null);
    }
  } catch (err) {
    console.warn(`[ApiResources] Failed to unlink ${entityKind} ${entityId}:`, err);
  }
}

const TAGS_TABLE = KYLRIX_CONFIG.TABLES.TAGS || KYLRIX_CONFIG.TABLES.NOTE.TAGS || '67ff06280034908cf08a';

async function ensureTagsExist(
  tables: SystemTablesPort,
  userId: string,
  rawTags: unknown[],
): Promise<string[]> {
  if (!Array.isArray(rawTags)) return [];
  const cleanTags = Array.from(
    new Set(
      rawTags
        .map((t) => String(t || '').trim())
        .filter((t) => t.length > 0 && !t.startsWith('workspace:') && !t.startsWith('project:')),
    ),
  );
  if (!cleanTags.length) return [];

  const now = new Date().toISOString();
  for (const name of cleanTags) {
    const nameLower = name.toLowerCase();
    try {
      const existing = await tables
        .listRows({
          databaseId: DB,
          tableId: TAGS_TABLE,
          queries: [
            Query.equal('userId', userId),
            Query.equal('nameLower', nameLower),
            Query.limit(1),
          ],
        })
        .catch(() => ({ rows: [] as any[] }));

      if (existing.rows && existing.rows.length > 0) {
        const row = existing.rows[0];
        await tables
          .updateRow({
            databaseId: DB,
            tableId: TAGS_TABLE,
            rowId: row.$id,
            data: {
              usageCount: (row.usageCount || 0) + 1,
              updatedAt: now,
            },
          })
          .catch(() => null);
      } else {
        await tables
          .createRow({
            databaseId: DB,
            tableId: TAGS_TABLE,
            rowId: ulid(),
            data: {
              name,
              nameLower,
              userId,
              isPublic: false,
              isGuest: false,
              usageCount: 1,
              metadata: JSON.stringify({ color: '#A855F7', description: '' }),
              createdAt: now,
              updatedAt: now,
            },
            permissions: [Permission.read(Role.any()), Permission.update(Role.user(userId))],
          })
          .catch(() => null);
      }
    } catch (err) {
      console.warn(`[ApiResources] Failed to ensure tag '${name}':`, err);
    }
  }

  return cleanTags;
}

async function getWorkspaceObjectIds(
  tables: SystemTablesPort,
  projectId: string,
  entityKind?: string
): Promise<string[]> {
  try {
    const queries = [Query.equal('projectId', projectId), Query.limit(100)];
    if (entityKind) queries.push(Query.equal('entityKind', entityKind));
    const res = await tables.listRows({
      databaseId: CHAT_DB,
      tableId: PROJECT_OBJECTS,
      queries,
    }).catch(() => ({ rows: [] as any[] }));
    return (res.rows || []).map((r: any) => r.entityId).filter(Boolean);
  } catch {
    return [];
  }
}

async function getAllLinkedWorkspaceObjectIds(
  tables: SystemTablesPort,
  entityKind: string
): Promise<Set<string>> {
  try {
    const res = await tables.listRows({
      databaseId: CHAT_DB,
      tableId: PROJECT_OBJECTS,
      queries: [Query.equal('entityKind', entityKind), Query.limit(500)],
    }).catch(() => ({ rows: [] as any[] }));
    return new Set((res.rows || []).map((r: any) => r.entityId).filter(Boolean));
  } catch {
    return new Set();
  }
}

/**
 * Convenience-mode fallback: unwrap the user's managed MEK server-side so
 * first-party CLI/API calls work without a password prompt. Agents, jailed
 * workspace actors and third-party OAuth clients never receive personal escrow.
 */
async function resolveManagedConvenienceMekForActor(
  actor: Partial<ApiActor>,
  opts?: { allowProvision?: boolean }
): Promise<Uint8Array | null> {
  const a = actor as ApiActor;
  if (!a?.userId) return null;
  if (a.isAgent) return null;
  if (a.kind === 'oauth') return null;
  if (isWorkspaceJailed(a)) return null;
  try {
    const { provisionManagedVaultForUser, resolveManagedMek } = await import('@/lib/security/seal-keys');
    const resolved = opts?.allowProvision
      ? await provisionManagedVaultForUser(String(a.userId))
      : await resolveManagedMek(String(a.userId));
    if (!resolved) return null;
    const bytes = new Uint8Array(resolved.mek);
    resolved.mek.fill(0);
    return bytes;
  } catch {
    return null;
  }
}

/**
 * Managed-only collaborator escrow: the row is sealed under the OWNER's key,
 * so a shared reader/editor is served by unwrapping the owner's managed MEK
 * server-side. Personal (unmanaged) keychains stay owner-only — callers get an
 * explicit `owner_key_required` instead of corrupting ciphertext.
 */
async function resolveOwnerEscrowMek(
  requester: Partial<ApiActor>,
  ownerId: string | null | undefined,
): Promise<Uint8Array | null> {
  if (!ownerId) return null;
  const actor = requester as ApiActor;
  if (actor?.isAgent || actor?.kind === 'oauth') return null;
  try {
    const { resolveManagedMek } = await import('@/lib/security/seal-keys');
    const resolved = await resolveManagedMek(String(ownerId));
    if (!resolved) return null;
    const bytes = new Uint8Array(resolved.mek);
    resolved.mek.fill(0);
    return bytes;
  } catch {
    return null;
  }
}

function hasPlaintextField(unsealed: Record<string, any>, fields: readonly string[]): boolean {
  return fields.some(
    (field) => typeof unsealed?.[field] === 'string' && unsealed[field].trim() && !looksEncrypted(unsealed[field]),
  );
}

function lockedSecretError(): never {
  const err = new Error(
    "This secret is locked with the owner's personal key. Ask the owner to enable managed keys or share it via a share link (kylrix env pull <url>).",
  );
  (err as any).status = 403;
  (err as any).code = 'owner_key_required';
  throw err;
}

/**
 * Metadata JSON is a merge target for vault/totp rows: it stores share flags,
 * wrapped DEKs and field ciphertext (v1). Partial updates must overlay the
 * stored object, never replace it with only the patched keys.
 */
function parseStoredMetadata(value: unknown): Record<string, any> {
  let nested = value;
  for (let i = 0; i < 3 && typeof nested === 'string'; i += 1) {
    try {
      nested = JSON.parse(nested);
    } catch {
      return {};
    }
  }
  return nested && typeof nested === 'object' ? { ...(nested as Record<string, any>) } : {};
}

export async function resolveWorkspaceMekBytes(
  tables: any,
  actor: Partial<ApiActor>,
  opts?: {
    workspaceId?: string | null;
    agentId?: string | null;
    mek?: string | null;
    /** Allow lazy managed minting for first-party personal-vault writes. */
    allowProvision?: boolean;
  }
): Promise<Uint8Array | null> {
  if (opts?.mek) {
    try {
      return parseMekToBytes(opts.mek);
    } catch {}
  }

  let targetAgentId = opts?.agentId ? String(opts.agentId).replace(/^agent_/, '') : null;
  // Agent-owned workspaces must keep using the agent key; falling back to the
  // human's managed MEK there would seal rows the agent can never open.
  let agentBoundWorkspace = Boolean(opts?.agentId);

  // 1. Check agentic workspace by workspaceId
  if (!targetAgentId && opts?.workspaceId) {
    try {
      const proj = (await tables
        .getRow({
          databaseId: FLOW_DB,
          tableId: (KYLRIX_CONFIG.TABLES as any).PROJECTS || 'projects',
          rowId: opts.workspaceId,
        })
        .catch(() => null)) as any;

      if (proj) {
        if (proj.isAgentic || proj.agentId) {
          agentBoundWorkspace = true;
          targetAgentId = String(proj.agentId || proj.ownerId).replace(/^agent_/, '');
        }
        if (!targetAgentId && proj.metadata) {
          try {
            const meta = typeof proj.metadata === 'string' ? JSON.parse(proj.metadata) : proj.metadata;
            if (meta.agentId) {
              agentBoundWorkspace = true;
              targetAgentId = String(meta.agentId).replace(/^agent_/, '');
            }
          } catch {}
        }
      }
    } catch {}
  }

  if (targetAgentId) {
    // A. Check agents table
    try {
      const agentRow = (await tables
        .getRow({
          databaseId: FLOW_DB,
          tableId: KYLRIX_CONFIG.TABLES.FLOW.AGENTS,
          rowId: targetAgentId,
        })
        .catch(() => null)) as any;

      if (agentRow?.config) {
        const parsed = JSON.parse(agentRow.config);
        if (parsed.mekHex) return parseMekToBytes(parsed.mekHex);
        if (parsed.entropyHex) return parseMekToBytes(parsed.entropyHex);
      }
    } catch {}

    // B. Check profiles table
    try {
      const profileRow = (await tables
        .getRow({
          databaseId: CHAT_DB,
          tableId: KYLRIX_CONFIG.TABLES.CHAT.PROFILES,
          rowId: `agent_${targetAgentId}`,
        })
        .catch(() => null)) as any;

      if (profileRow?.preferences) {
        const pref = typeof profileRow.preferences === 'string' ? JSON.parse(profileRow.preferences) : profileRow.preferences;
        if (pref.mekHex) return parseMekToBytes(pref.mekHex);
        if (pref.entropyHex) return parseMekToBytes(pref.entropyHex);
      }
    } catch {}
  }

  // C. Managed convenience keychain is authoritative for the human owner in
  // every context: personal vaults and human-owned workspaces both unwrap it
  // server-side so CRUD needs no password prompt. Workspace scoping limits the
  // rows touched, not the KEK. Agents/OAuth/jailed actors and agent-owned
  // workspaces still never receive escrow (guards below).
  if (!agentBoundWorkspace) {
    const managed = await resolveManagedConvenienceMekForActor(actor, {
      allowProvision: opts?.allowProvision === true,
    });
    if (managed) return managed;
  }

  return null;
}

/**
 * HTTP API resource CRUD — TablesDB as the actor user via system client.
 * Tools stay internal; routes do not expose tool.execute.
 */
export const ApiResources = {
  async exportUserData(
    actor: ApiActor,
    options?: { categories?: unknown; workspaceId?: string | null },
  ) {
    const { normalizeExportCategories } = await import('@/lib/data-transfer/format');
    const categories = normalizeExportCategories(options?.categories);
    const scopeByCategory: Record<string, PatScope> = {
      notes: 'notes:read',
      goals: 'goals:read',
      forms: 'forms:read',
      events: 'events:read',
      secrets: 'vault:read',
      codes: 'vault:read',
      workspaces: 'workspaces:read',
      profile: 'profile:read',
    };
    for (const category of categories) requireScope(actor, scopeByCategory[category]);
    const wsId = enforceWorkspaceJailing(actor, options?.workspaceId);
    const { buildUserExport } = await import('@/lib/data-transfer/export');
    return buildUserExport({ userId: actor.userId, categories, workspaceId: wsId });
  },

  async me(actor: ApiActor) {
    requireScope(actor, 'profile:read');
    let tier = 'FREE';
    let isPro = false;
    try {
      const { getVerifiedProEntitlementForUser } = await import('@/lib/services/internal/subscription-entitlement');
      const ent = await getVerifiedProEntitlementForUser(actor.userId).catch(() => null);
      if (ent) {
        tier = ent.uiTier;
        isPro = Boolean(ent.active);
      }
    } catch {
      // Non-fatal
    }
    let identity: { email?: string; name?: string; username?: string } = {};
    try {
      const rows = await db
        .select({
          email: schema.user.email,
          name: schema.user.name,
          username: schema.user.username,
          displayUsername: schema.user.displayUsername,
        })
        .from(schema.user)
        .where(eq(schema.user.id, actor.userId))
        .limit(1);
      const row = rows[0];
      if (row) {
        identity = {
          email: row.email || undefined,
          name: row.name || undefined,
          username: row.displayUsername || row.username || undefined,
        };
      }
    } catch {
      // Identity enrichment is best-effort; token auth still succeeds without it.
    }
    return shapeProfile({
      ...actor,
      ...identity,
      tier,
      quotas: {
        isPro,
        exportAllowed: true,
        aiRateLimitMultiplier: isPro ? 5 : 1,
        api: {
          tier: actor.rateLimits?.tier || tier,
          perMinute: actor.rateLimits?.perMinute,
          perDay: actor.rateLimits?.perDay,
          remainingMinute: actor.rateLimits?.remainingMinute,
          remainingDay: actor.rateLimits?.remainingDay,
          resetMinuteEpoch: actor.rateLimits?.resetMinuteEpoch,
          resetDayEpoch: actor.rateLimits?.resetDayEpoch,
          // Cheap "are we near the wall?" signal for client-side warning UI.
          warning:
            actor.rateLimits && actor.rateLimits.remainingMinute <= Math.ceil(actor.rateLimits.perMinute * 0.2)
              ? 'near_minute_limit'
              : actor.rateLimits && actor.rateLimits.remainingDay <= Math.ceil(actor.rateLimits.perDay * 0.2)
                ? 'near_day_limit'
                : null,
        },
      },
    });
  },

  async listNotes(actor: ApiActor, limit = 25, opts?: { workspaceId?: string | null }) {
    requireScope(actor, 'notes:read');
    const wsId = enforceWorkspaceJailing(actor, opts?.workspaceId);
    if (!wsId && isWorkspaceJailed(actor)) {
      throw new WorkspaceJailError('Personal workspace access is forbidden for jailed workspace actors');
    }

    const cap = Math.min(100, Math.max(1, limit));
    try {
      const { listNotesTurso } = await import('@/lib/actions/turso-ops');
      const tursoRes = await listNotesTurso(actor.userId);
      if (tursoRes.success && tursoRes.rows && tursoRes.rows.length > 0) {
        let rows = tursoRes.rows;
        if (wsId) {
          rows = rows.filter((r: any) => r.projectId === wsId || r.workspaceId === wsId);
        } else {
          rows = rows.filter((r: any) => !r.projectId && !r.workspaceId && !r.isWorkspace);
        }
        if (rows.length > 0) {
          if (!wsId) {
            const { isExcludedNote } = await import('@/lib/data');
            const ownIds = new Set(rows.map((r: any) => String(r.id || r.$id)));
            const foreign = await listForeignObjectRows(
              systemTables(),
              actor,
              'note',
              DB,
              NOTES,
              cap,
              (r) => !isExcludedNote(r) && r.isTrash !== true && r.isDeleted !== true,
            );
            rows = [...rows, ...foreign.filter((r: any) => !ownIds.has(String(r.id || r.$id)))];
          }
          return rows.slice(0, cap).map(shapeNote);
        }
      }
    } catch {}

    const tables = systemTables();
    const { isExcludedNote, ideaListExclusionQueries } = await import('@/lib/data');

    if (wsId) {
      const noteIds = await getWorkspaceObjectIds(tables, wsId, 'note');

      const seen = new Set<string>();
      const rows: any[] = [];

      for (const nid of noteIds) {
        if (seen.has(nid)) continue;
        seen.add(nid);
        const row = (await tables
          .getRow({ databaseId: DB, tableId: NOTES, rowId: nid })
          .catch(() => null)) as any;
        if (row && (await hasObjectAccess(actor, 'note', nid, 'read', row)) && !isExcludedNote(row) && row.isTrash !== true && row.isDeleted !== true) {
          rows.push(shapeNote(row));
        }
      }

      return rows.slice(0, cap);
    }

    // Personal workspace: strictly exclude items belonging to ANY real workspace
    const linkedIds = await getAllLinkedWorkspaceObjectIds(tables, 'note');
    const res = await tables.listRows({
      databaseId: DB,
      tableId: NOTES,
      queries: [
        Query.equal('userId', actor.userId),
        Query.equal('isTrash', false),
        ...ideaListExclusionQueries(),
        Query.orderDesc('$updatedAt'),
        Query.limit(cap),
      ],
    });
    const ownRows = res.rows.filter((r: any) => !isExcludedNote(r) && !linkedIds.has(r.$id));
    const foreign = await listForeignObjectRows(tables, actor, 'note', DB, NOTES, cap, (r) =>
      !isExcludedNote(r) && r.isTrash !== true && r.isDeleted !== true,
    );
    return [...ownRows, ...foreign.slice(0, Math.max(0, cap - ownRows.length))].map(shapeNote);
  },

  async getNote(actor: ApiActor, id: string) {
    requireScope(actor, 'notes:read');
    const tables = systemTables();
    const row = await requireObjectAccess(actor, 'note', id, 'read', 'Idea not found');
    await assertObjectInWorkspace(tables, actor, 'note', id, row);
    return shapeNote(row);
  },

  async getPublicNote(id: string) {
    const tables = systemTables();
    const row = (await tables
      .getRow({ databaseId: DB, tableId: NOTES, rowId: id })
      .catch(() => null)) as any;
    if (!row || (!row.isPublic && !row.isGuest && !row.isPublished)) {
      notFound('Idea not found or is not shared publicly');
    }
    return shapeNote(row);
  },

  async createNote(actor: ApiActor, body: Record<string, unknown>) {
    requireScope(actor, 'notes:write');
    const title = clampNoteTitle(String(body?.title || '').trim() || 'Untitled', 'Untitled');
    const content = body?.content != null ? String(body.content) : '';
    assertContentLimit(content, CONTENT_LIMITS.noteFree, 'Idea content');
    const requestedWs = body?.workspaceId || body?.projectId ? String(body.workspaceId || body.projectId) : null;
    const wsId = enforceWorkspaceJailing(actor, requestedWs);
    if (!wsId && isWorkspaceJailed(actor)) {
      throw new WorkspaceJailError('Creating personal ideas is forbidden for jailed workspace actors');
    }
    await assertWorkspaceWriteAccess(actor, wsId);
    const tables = systemTables();
    const now = new Date().toISOString();
    const noteId = ulid();

    const isPublic = body?.isPublic !== undefined ? Boolean(body.isPublic) : false;
    const isGuest = body?.isGuest !== undefined ? Boolean(body.isGuest) : false;

    const cleanTags = await ensureTagsExist(tables, actor.userId, body?.tags as any[]);
    const category =
      deriveNoteCategory(body?.category, cleanTags) ||
      (body?.category != null ? String(body.category).trim() : '') ||
      null;

    const permissions = isPublic || isGuest
      ? [
          Permission.read(Role.any()),
          Permission.update(Role.user(actor.userId)),
          Permission.delete(Role.user(actor.userId)),
        ]
      : [
          Permission.read(Role.user(actor.userId)),
          Permission.update(Role.user(actor.userId)),
          Permission.delete(Role.user(actor.userId)),
        ];

    const metadataObj: Record<string, unknown> = {
      isWorkspace: Boolean(wsId),
    };
    if (wsId) {
      metadataObj.projectId = wsId;
    }

    const note = await tables.createRow({
      databaseId: DB,
      tableId: NOTES,
      rowId: noteId,
      data: {
        userId: actor.userId,
        title,
        content,
        format: 'markdown',
        isPublic,
        isGuest,
        isWorkspace: Boolean(wsId),
        projectId: wsId || null,
        workspaceId: wsId || null,
        category,
        metadata: JSON.stringify(metadataObj),
        tags: cleanTags,
        createdAt: now,
        updatedAt: now,
      },
      permissions,
    });

    if (wsId) {
      await linkObjectToWorkspace(tables, wsId, 'note', noteId, actor.userId, { title });
    }

    void import('@/lib/actions/turso-ops').then(({ upsertNoteTurso }) => {
      upsertNoteTurso({
        id: noteId,
        userId: actor.userId,
        title,
        content,
        isLocked: false,
        isPublished: isPublic,
        isPinned: false,
        isTrashed: false,
        isWorkspace: Boolean(wsId),
        projectId: wsId || null,
        category,
        tags: Array.isArray(cleanTags) ? JSON.stringify(cleanTags) : null,
        createdAt: now,
        updatedAt: now,
      }).catch((e) => console.warn('[turso] ApiResources note mirror warning:', e));
    }).catch(() => {});

    const shapedNote = shapeNote(note);
    await broadcastRealtimeEvent({ tableId: NOTES, rowId: noteId, action: 'create', payload: shapedNote, userId: actor.userId });
    return shapedNote;
  },

  async updateNote(actor: ApiActor, id: string, body: Record<string, unknown>) {
    requireScope(actor, 'notes:write');
    const requestedWs = body?.workspaceId || body?.projectId ? String(body.workspaceId || body.projectId) : null;
    enforceWorkspaceJailing(actor, requestedWs);
    const tables = systemTables();
    const current = await requireObjectAccess(actor, 'note', id, 'update', 'Idea not found');
    await assertObjectInWorkspace(tables, actor, 'note', id, current);
    const ownerId = String(current.userId || actor.userId);

    const patch: Record<string, unknown> = {
      updatedAt: new Date().toISOString(),
    };
    if (body.title !== undefined) {
      patch.title = clampNoteTitle(String(body.title || '').trim() || 'Untitled', 'Untitled');
    }
    if (body.content !== undefined) {
      const nextContent = String(body.content);
      if (textLength(nextContent) > CONTENT_LIMITS.noteFree) {
        const current = await tables
          .getRow({ databaseId: DB, tableId: NOTES, rowId: id })
          .catch(() => null);
        // Grandfather oversized legacy notes: only enforce growth past the free cap.
        if (textLength((current as any)?.content) <= CONTENT_LIMITS.noteFree) {
          assertContentLimit(nextContent, CONTENT_LIMITS.noteFree, 'Idea content');
        }
      }
      patch.content = nextContent;
    }
    if (body.isPublic !== undefined) patch.isPublic = Boolean(body.isPublic);
    if (body.isGuest !== undefined) patch.isGuest = Boolean(body.isGuest);
    if (body.tags !== undefined) {
      patch.tags = await ensureTagsExist(tables, actor.userId, body.tags as any[]);
    }
    if (body.category !== undefined) {
      patch.category = String(body.category ?? '').trim() || null;
    } else if (body.tags !== undefined) {
      patch.category = deriveNoteCategory(undefined, patch.tags as string[]) || null;
    }

    const filtered = filterNoteData(cleanRowData(patch));
    const row = await tables.updateRow({
      databaseId: DB,
      tableId: NOTES,
      rowId: id,
      data: filtered as any,
    });

    if (requestedWs) {
      await linkObjectToWorkspace(tables, requestedWs, 'note', id, actor.userId, {
        title: (patch.title as string) || (row as any).title,
      });
    }

    void import('@/lib/actions/turso-ops').then(({ upsertNoteTurso }) => {
      const existingProjectId = (row as any).projectId ?? (row as any).project_id ?? null;
      const existingWorkspaceId = (row as any).workspaceId ?? (row as any).workspace_id ?? null;
      const nextWorkspaceId = requestedWs ?? existingProjectId ?? existingWorkspaceId ?? null;
      const keepWorkspace = Boolean(nextWorkspaceId);
      upsertNoteTurso({
        id,
        userId: ownerId,
        title: (row as any).title || '',
        content: (row as any).content || '',
        isLocked: Boolean((row as any).isLocked),
        isPublished: Boolean((row as any).isPublic),
        isPinned: Boolean((row as any).isPinned),
        isTrashed: Boolean((row as any).isTrash),
        isWorkspace: keepWorkspace,
        projectId: keepWorkspace ? nextWorkspaceId : null,
        workspaceId: keepWorkspace ? nextWorkspaceId : null,
        category: (row as any).category ?? null,
        tags: Array.isArray((row as any).tags) ? JSON.stringify((row as any).tags) : null,
        createdAt: (row as any).createdAt || (row as any).$createdAt || new Date().toISOString(),
        updatedAt: (patch.updatedAt as string) || new Date().toISOString(),
      }).catch((e) => console.warn('[turso] ApiResources updateNote mirror warning:', e));
    }).catch(() => {});

    const shapedNote = shapeNote(row);
    await broadcastRealtimeEvent({ tableId: NOTES, rowId: id, action: 'update', payload: shapedNote, userId: ownerId });
    return shapedNote;
  },

  async deleteNote(actor: ApiActor, id: string) {
    requireScope(actor, 'notes:write');
    const tables = systemTables();
    const current = await requireObjectAccess(actor, 'note', id, 'delete', 'Idea not found');
    await assertObjectInWorkspace(tables, actor, 'note', id, current);
    const ownerId = String(current.userId || actor.userId);
    await tables.updateRow({
      databaseId: DB,
      tableId: NOTES,
      rowId: id,
      data: {
        isTrash: true,
        isDeleted: true,
        updatedAt: new Date().toISOString(),
      },
    });
    await unlinkObjectFromWorkspace(tables, 'note', id);

    void import('@/lib/actions/turso-ops').then(({ deleteNoteTurso }) => {
      deleteNoteTurso(id).catch((e) => console.warn('[turso] ApiResources deleteNote mirror warning:', e));
    }).catch(() => {});

    await broadcastRealtimeEvent({ tableId: NOTES, rowId: id, action: 'delete', payload: { id, $id: id, isTrash: true, isDeleted: true }, userId: ownerId });
    return { id, deleted: true, trashed: true };
  },

  async listGoals(
    actor: ApiActor,
    limit = 25,
    opts?: { workspaceId?: string | null; status?: string | null },
  ) {
    requireScope(actor, 'goals:read');
    const wsId = enforceWorkspaceJailing(actor, opts?.workspaceId);
    if (!wsId && isWorkspaceJailed(actor)) {
      throw new WorkspaceJailError('Personal workspace access is forbidden for jailed workspace actors');
    }
    const cap = Math.min(100, Math.max(1, limit));
    const statusFilter = opts?.status ? String(opts.status) : null;

    try {
      const { listGoalsTurso } = await import('@/lib/actions/turso-ops');
      const tursoRes = await listGoalsTurso(actor.userId);
      if (tursoRes.success && tursoRes.rows && tursoRes.rows.length > 0) {
        let rows = tursoRes.rows;
        if (wsId) {
          rows = rows.filter((g: any) => g.projectId === wsId || g.workspaceId === wsId);
        } else {
          rows = rows.filter((g: any) => !g.projectId && !g.workspaceId && !g.isWorkspace);
        }
        if (statusFilter) {
          rows = rows.filter((g: any) => g.status === statusFilter);
        }
        if (rows.length > 0) {
          if (!wsId) {
            const ownIds = new Set(rows.map((g: any) => String(g.id || g.$id)));
            const foreign = await listForeignObjectRows(
              systemTables(),
              actor,
              'goal',
              FLOW_DB,
              TASKS,
              cap,
              (g) => g.isTrash !== true && g.isDeleted !== true && g.status !== 'trash',
            );
            rows = [...rows, ...foreign.filter((g: any) => !ownIds.has(String(g.id || g.$id)))];
            if (statusFilter) rows = rows.filter((g: any) => g.status === statusFilter);
          }
          return rows.slice(0, cap).map(shapeGoal);
        }
      }
    } catch {}

    const tables = systemTables();

    const applyFilters = (rows: ReturnType<typeof shapeGoal>[]) => {
      const filtered = statusFilter ? rows.filter((g) => g.status === statusFilter) : rows;
      return filtered.slice(0, cap);
    };

    if (wsId) {
      const goalIds = await getWorkspaceObjectIds(tables, wsId, 'goal');

      const seen = new Set<string>();
      const rows: ReturnType<typeof shapeGoal>[] = [];

      for (const gid of goalIds) {
        if (seen.has(gid)) continue;
        seen.add(gid);
        const row = (await tables
          .getRow({ databaseId: FLOW_DB, tableId: TASKS, rowId: gid })
          .catch(() => null)) as any;
        if (row && (await hasObjectAccess(actor, 'goal', gid, 'read', row))) {
          rows.push(shapeGoal(row));
        }
      }

      return applyFilters(rows);
    }

    // Personal workspace: strictly exclude items belonging to ANY real workspace
    const linkedIds = await getAllLinkedWorkspaceObjectIds(tables, 'goal');
    const queries = [
      Query.equal('userId', actor.userId),
      Query.equal('isTrash', false),
      Query.orderDesc('$updatedAt'),
      Query.limit(cap),
    ];
    if (statusFilter) queries.splice(1, 0, Query.equal('status', statusFilter));

    const res = await tables.listRows({
      databaseId: FLOW_DB,
      tableId: TASKS,
      queries,
    });
    const ownRows = res.rows.filter((r: any) => !linkedIds.has(r.$id));
    const foreign = await listForeignObjectRows(tables, actor, 'goal', FLOW_DB, TASKS, cap, (g) =>
      g.isTrash !== true && g.isDeleted !== true && g.status !== 'trash',
    );
    return applyFilters(
      [...ownRows, ...foreign.slice(0, Math.max(0, cap - ownRows.length))].map(shapeGoal),
    );
  },

  async getGoal(actor: ApiActor, id: string) {
    requireScope(actor, 'goals:read');
    const tables = systemTables();
    const row = await requireObjectAccess(actor, 'goal', id, 'read', 'Goal not found');
    await assertObjectInWorkspace(tables, actor, 'goal', id, row);
    return shapeGoal(row);
  },

  async createGoal(actor: ApiActor, body: Record<string, unknown>) {
    requireScope(actor, 'goals:write');
    const title = String(body?.title || '').trim();
    if (!title) badRequest('title required');
    assertContentLimit(body?.description, CONTENT_LIMITS.goalDescription, 'Goal description');
    const requestedWs = resolveWorkspaceId(body);
    const wsId = enforceWorkspaceJailing(actor, requestedWs);
    if (!wsId && isWorkspaceJailed(actor)) {
      throw new WorkspaceJailError('Creating personal goals is forbidden for jailed workspace actors');
    }
    await assertWorkspaceWriteAccess(actor, wsId);
    const tables = systemTables();
    const goalId = ulid();

    const rowData = buildGoalCreateRow(actor.userId, body);
    if (wsId) {
      rowData.isWorkspace = true;
      rowData.projectId = wsId;
    }
    if (body?.tags !== undefined) {
      const cleanTags = await ensureTagsExist(tables, actor.userId, body.tags as any[]);
      if (cleanTags.length > 0) rowData.tags = cleanTags;
    }
    rowData.userId = actor.userId;

    const row = await tables.createRow({
      databaseId: FLOW_DB,
      tableId: TASKS,
      rowId: goalId,
      data: rowData as any,
      permissions:
        body?.isPublic === true || body?.isGuest === true
          ? [Permission.read(Role.any()), Permission.update(Role.user(actor.userId))]
          : [Permission.read(Role.user(actor.userId)), Permission.update(Role.user(actor.userId))],
    });

    if (wsId) {
      await linkObjectToWorkspace(tables, wsId, 'goal', goalId, actor.userId, { title });
    }

    try {
      if (rowData.dueDate) {
        const { syncGoalReminder } = await import('@/lib/scheduler/reminders');
        await syncGoalReminder({
          userId: actor.userId,
          goalId,
          title,
          dueDate: String(rowData.dueDate),
          status: String(rowData.status || 'todo'),
        });
      }
    } catch (err: any) {
      console.warn('[api] goal reminder scheduling skipped:', err?.message || err);
    }

    void import('@/lib/actions/turso-ops').then(({ upsertGoalTurso }) => {
      upsertGoalTurso({
        id: goalId,
        userId: actor.userId,
        title,
        description: String(body?.description || ''),
        status: String(body?.status || 'todo'),
        priority: String(body?.priority || 'medium'),
        dueDate: (body?.dueDate as string) || null,
        isWorkspace: Boolean(wsId),
        projectId: wsId || null,
        workspaceId: wsId || null,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      });
    }).catch((e) => console.warn('[turso] ApiResources goal mirror warning:', e));

    const shapedGoal = shapeGoal(row);
    await broadcastRealtimeEvent({ tableId: TASKS, rowId: goalId, action: 'create', payload: shapedGoal });
    return shapedGoal;
  },

  async updateGoal(actor: ApiActor, id: string, body: Record<string, unknown>) {
    requireScope(actor, 'goals:write');
    const requestedWs = resolveWorkspaceId(body);
    if (body.description !== undefined) {
      assertContentLimit(body.description, CONTENT_LIMITS.goalDescription, 'Goal description');
    }
    enforceWorkspaceJailing(actor, requestedWs);
    const tables = systemTables();
    const before = (await requireObjectAccess(actor, 'goal', id, 'update', 'Goal not found')) as any;
    await assertObjectInWorkspace(tables, actor, 'goal', id, before);
    const ownerId = String(before.userId || actor.userId);
    const patch = buildGoalUpdatePatch(body);
    if (requestedWs) {
      patch.isWorkspace = true;
      patch.projectId = requestedWs;
    }
    if (body.tags !== undefined) {
      patch.tags = await ensureTagsExist(tables, actor.userId, body.tags as any[]);
    }
    const row = await tables.updateRow({
      databaseId: FLOW_DB,
      tableId: TASKS,
      rowId: id,
      data: patch as any,
    });

    try {
      if (
        patch.dueDate !== undefined ||
        patch.status !== undefined ||
        patch.completedAt !== undefined ||
        patch.title !== undefined
      ) {
        const { syncGoalReminder } = await import('@/lib/scheduler/reminders');
        await syncGoalReminder({
          userId: ownerId,
          goalId: id,
          title: (patch.title as string) || (before as any).title,
          dueDate: patch.dueDate !== undefined ? (patch.dueDate as any) : (before as any).dueDate,
          status: (patch.status as string) || (before as any).status,
        });
      }
    } catch (err: any) {
      console.warn('[api] goal reminder scheduling skipped:', err?.message || err);
    }

    if (requestedWs) {
      await linkObjectToWorkspace(tables, requestedWs, 'goal', id, actor.userId, {
        title: (patch.title as string) || (row as any).title,
      });
    }

    void import('@/lib/actions/turso-ops').then(({ upsertGoalTurso }) => {
      upsertGoalTurso({
        id,
        userId: ownerId,
        title: (patch.title as string) || (row as any).title,
        description: patch.description !== undefined ? String(patch.description) : (row as any).description,
        status: (patch.status as string) || (row as any).status,
        priority: (patch.priority as string) || (row as any).priority,
        dueDate: patch.dueDate !== undefined ? (patch.dueDate as string) : (row as any).dueDate,
        createdAt: (row as any).$createdAt || new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      });
    }).catch((e) => console.warn('[turso] ApiResources updateGoal mirror warning:', e));

    const shapedGoal = shapeGoal(row);
    await broadcastRealtimeEvent({ tableId: TASKS, rowId: id, action: 'update', payload: shapedGoal, userId: ownerId });
    return shapedGoal;
  },

  async deleteGoal(actor: ApiActor, id: string) {
    requireScope(actor, 'goals:write');
    const tables = systemTables();
    const current = (await requireObjectAccess(actor, 'goal', id, 'delete', 'Goal not found')) as any;
    await assertObjectInWorkspace(tables, actor, 'goal', id, current);
    const ownerId = String(current.userId || actor.userId);
    await tables.updateRow({
      databaseId: FLOW_DB,
      tableId: TASKS,
      rowId: id,
      data: {
        isTrash: true,
        isDeleted: true,
        status: 'trash',
        updatedAt: new Date().toISOString(),
      },
    });
    await unlinkObjectFromWorkspace(tables, 'goal', id);

    try {
      const { cancelReminderJob } = await import('@/lib/scheduler/reminders');
      await cancelReminderJob(ownerId, `goal:${id}`);
    } catch {}

    void import('@/lib/actions/turso-ops').then(({ deleteGoalTurso }) => {
      deleteGoalTurso(id).catch((e) => console.warn('[turso] ApiResources deleteGoal mirror warning:', e));
    });

    await broadcastRealtimeEvent({ tableId: TASKS, rowId: id, action: 'delete', payload: { id, $id: id, isTrash: true, isDeleted: true, status: 'trash' }, userId: ownerId });
    return { id, deleted: true, trashed: true };
  },

  async listFlows(actor: ApiActor, limit = 25) {
    requireScope(actor, 'flows:read');
    const cap = Math.min(100, Math.max(1, limit));
    const tables = systemTables();
    const res = await tables.listRows({
      databaseId: FLOW_DB,
      tableId: WORKFLOWS,
      queries: [
        Query.equal('ownerId', actor.userId),
        Query.orderDesc('$createdAt'),
        Query.limit(cap),
      ],
    });
    const own = res.rows.map((r: any) => shapeFlowListItem(r));
    const seen = new Set(own.map((f: any) => String(f.id)));
    const foreignIds = await listAccessibleForeignObjectIds({ actorId: actor.userId, kind: 'flow', limit: cap });
    const shared: any[] = [];
    for (const flowId of foreignIds) {
      if (seen.has(String(flowId))) continue;
      const wf = await WorkflowDbService.getByWorkflowId(flowId).catch(() => null);
      if (!wf) continue;
      if (!(await hasObjectAccess(actor, 'flow', flowId, 'read', { ...(wf as any), id: flowId }))) continue;
      shared.push(shapeFlowListItem(wf as any));
      if (own.length + shared.length >= cap) break;
    }
    return [...own, ...shared].slice(0, cap);
  },

  async createFlow(actor: ApiActor, body: Record<string, unknown>) {
    requireScope(actor, 'flows:write');
    let fields: ReturnType<typeof resolveFlowCreateFields>;
    try {
      fields = resolveFlowCreateFields(body);
    } catch {
      badRequest('name or title required');
    }
    const wf = {
      id: fields.id,
      name: fields.name,
      description: fields.description,
      niche: fields.niche as any,
      steps: fields.steps,
      isPublic: false,
      isAnonymized: false,
      createdAt: new Date().toISOString(),
    };
    await WorkflowDbService.saveWorkflow(wf, actor.userId);
    return await this.getFlow(actor, fields.id);
  },

  async getFlow(actor: ApiActor, id: string) {
    requireScope(actor, 'flows:read');
    const wf = await WorkflowDbService.getByWorkflowId(id);
    if (!wf) badRequest('Flow not found');
    const allowed = await hasObjectAccess(actor, 'flow', id, 'read', { ...(wf as any), id });
    if (!allowed) notFound('Flow not found');
    return wf;
  },

  async publishFlow(actor: ApiActor, id: string, body: Record<string, unknown>) {
    requireScope(actor, 'flows:write');
    const wf = await WorkflowDbService.getByWorkflowId(id);
    if (!wf) badRequest('Flow not found');
    await requireObjectAccess(actor, 'flow', id, 'update', 'Flow not found', { ...(wf as any), id });
    const { requestFlowPublishSecure } = await import('@/lib/actions/secure-ops/flows');
    const res = await requestFlowPublishSecure({
      flowId: id,
      confirmAware: body.confirmAware !== false,
      actorId: actor.userId,
    });
    if (res.verdict === 'rejected' || res.verdict === 'blocked') {
      return {
        success: false,
        error: (res as any).error || `Publish rejected due to ${res.verdict} security status`,
        verdict: res.verdict,
        pii: res.pii,
      };
    }
    return res;
  },

  async deleteFlow(actor: ApiActor, id: string) {
    requireScope(actor, 'flows:write');
    const wf = await WorkflowDbService.getByWorkflowId(id);
    if (!wf) badRequest('Flow not found');
    await requireObjectAccess(actor, 'flow', id, 'delete', 'Flow not found', { ...(wf as any), id });
    await WorkflowDbService.deleteWorkflow(id);
    return { id, deleted: true };
  },

  // ─── Token self-service (rescue hatch — no extra scope required) ───

  async tokenMe(actor: ApiActor) {
    if (actor.kind !== 'pat' || !actor.patId) {
      return shapeTokenMe(actor);
    }
    const pat = await PatService.getOwned({ patId: actor.patId, userId: actor.userId });
    return shapeTokenMe(actor, { pat, catalog: listScopeCatalog() });
  },

  async tokenScopeCatalog(_actor: ApiActor) {
    return shapeTokenScopeCatalog(listScopeCatalog());
  },

  /**
   * Self-service scope refresh on the CURRENT bearer PAT.
   * Intentionally does not require pats:write — this is the rescue hatch so a
   * half-baked token can grant itself new scopes as the catalog grows.
   */
  async tokenUpdateScopes(
    actor: ApiActor,
    body: Record<string, unknown>,
    mode: 'replace' | 'grant' = 'replace',
  ) {
    if (actor.kind !== 'pat' || !actor.patId) {
      badRequest('Only personal access tokens can refresh their own scopes');
    }
    const scopes = body.scopes ?? body.grant ?? body.add;

    if (actor.isAgent) {
      // Agentic tokens may only narrow or reorder the scopes they already hold.
      // Self-granting new scopes (especially agents:write / collaborators:write)
      // is an escalation path to owner-level credentials.
      const requestedList: string[] = Array.isArray(scopes)
        ? scopes.map(String)
        : typeof scopes === 'string'
          ? scopes.split(',')
          : [];
      const wildcard = requestedList.some((s) => {
        const v = s.trim().toLowerCase();
        return v === '*' || v === 'all' || v === 'full';
      });
      if (wildcard) {
        forbidden('Agentic tokens cannot request wildcard scopes');
      }
      for (const s of requestedList) {
        if (!actor.scopes.includes(s.trim())) {
          badRequest(`Agentic tokens cannot expand their own scopes (requested '${s}').`);
        }
      }
    }

    const pat = await PatService.updateScopes({
      patId: actor.patId!,
      userId: actor.userId,
      scopes,
      mode: body.mode === 'grant' || mode === 'grant' ? 'grant' : 'replace',
    });
    return shapeTokenRefreshResult(pat, 'New scopes apply on the next request with this same token (no re-mint).');
  },

  /**
   * Self-service token revocation on the CURRENT bearer PAT or session (logout).
   */
  async revokeCurrentToken(actor: ApiActor) {
    if (actor.patId) {
      return PatService.revoke({ patId: actor.patId, userId: actor.userId });
    }
    return { success: true };
  },

  async listPats(actor: ApiActor) {
    requireScope(actor, 'pats:read');
    return PatService.listForUser(actor.userId);
  },

  async createPat(actor: ApiActor, body: Record<string, unknown>) {
    requireScope(actor, 'pats:write');
    if (actor.isAgent) {
      forbidden('Agent tokens cannot mint personal access tokens');
    }
    const name = String(body.name || '').trim();
    if (!name) badRequest('name required');
    // AET minting needs the client's MEK, so it only happens in the browser
    // via Server Actions — never through this HTTP endpoint.
    if (body.keyCategory === 'agent_enclave_token' || body.aetEnvelope !== undefined) {
      badRequest('Agent keys are created in Settings, not over this endpoint');
    }
    return PatService.create({
      userId: actor.userId,
      name,
      scopes: body.scopes,
      expiresAt: body.expiresAt != null ? String(body.expiresAt) : null,
    });
  },

  async tokenEnclave(actor: ApiActor) {
    if (actor.kind !== 'pat' || actor.category !== 'agent_enclave_token' || !actor.patId) {
      const err = new Error('This endpoint requires an agent key');
      (err as any).status = 403;
      (err as any).code = 'not_an_agent_key';
      throw err;
    }
    return PatService.getEnclaveEnvelope(actor.patId, actor.userId);
  },

  async revokePat(actor: ApiActor, patId: string) {
    requireScope(actor, 'pats:write');
    if (actor.patId && actor.patId === patId) {
      badRequest('Refuse to revoke the token currently authenticating this request');
    }
    return PatService.revoke({ patId, userId: actor.userId });
  },

  async createAgentKey(actor: ApiActor, body: Record<string, unknown>) {
    if (actor.isAgent) {
      forbidden('Agent tokens cannot mint provisioning keys');
    }
    if (!actor.scopes.includes('pats:write') && !actor.scopes.includes('agents:write') && !actor.scopes.includes('agents:provision')) {
      requireScope(actor, 'pats:write');
    }
    const name = String(body.name || 'Agent Provisioning Key').trim().slice(0, 128);
    // Root Agent Provisioning Keys have the sole purpose of provisioning agents & minting agentic PATs
    const scopes: PatScope[] = ['agents:provision'];
    
    return PatService.create({
      userId: actor.userId,
      name,
      scopes,
      keyCategory: 'agent_provisioning_key',
      expiresAt: body.expiresAt != null ? String(body.expiresAt) : null,
    });
  },

  async initAgentIdentity(actor: ApiActor, targetAgentId: string, body: Record<string, unknown> = {}) {
    if (actor.isAgent) {
      forbidden('Agent tokens cannot provision agent identities');
    }
    if (!actor.scopes.includes('agents:provision') && !actor.scopes.includes('agents:write') && !actor.scopes.includes('pats:write')) {
      requireScope(actor, 'agents:provision');
    }
    const agentId = String(targetAgentId || '').trim();
    if (!agentId) {
      const err = new Error('Missing required agentId');
      (err as any).status = 400;
      throw err;
    }
    const tables = systemTables();
    const now = new Date().toISOString();

    // 1. Check if agent already exists in agents table
    const existingAgentRow = await tables.getRow({
      databaseId: FLOW_DB,
      tableId: 'agents',
      rowId: agentId,
    }).catch(() => null);

    if (existingAgentRow) {
      if (existingAgentRow.ownerId && existingAgentRow.ownerId !== actor.userId) {
        const err = new Error('Forbidden: You do not own this agent');
        (err as any).status = 403;
        throw err;
      }
      // If keys already initialized and forceReset is not requested, prevent accidental rewriting
      if (existingAgentRow.publicKey && !body.forceReset && !body.reset) {
        let parsedConfig: Record<string, any> = {};
        try {
          parsedConfig = JSON.parse(existingAgentRow.config || '{}');
        } catch {}
        if (existingAgentRow.publicKey) {
          const err = new Error('Conflict: Sovereign cryptographic identity is already sealed for this agent. Pass forceReset: true to regenerate.');
          (err as any).status = 409;
          (err as any).code = 'identity_already_sealed';
          (err as any).data = {
            agentId,
            agentUserId: `agent_${agentId}`,
            username: parsedConfig.username,
            name: parsedConfig.name,
            publicKey: existingAgentRow.publicKey,
            workspaceId: parsedConfig.workspaceId,
          };
          throw err;
        }
      }
    }

    // 2. Generate autonomous identity + symmetric agent key material
    const name = String(body.name || 'Autonomous Agent').trim().slice(0, 128);
    const agentType = String(body.agentType || 'autonomous').trim().slice(0, 64);
    const material = this.deriveAgentIdentityKeys();

    const agentUserId = `agent_${agentId}`;
    const cleanHandle = `ag_${name.trim().toLowerCase().replace(/[^a-z0-9_]/g, '') || agentId.slice(0, 8)}`;

    // 3. Resolve or create workspace
    let workspaceId = body.workspaceId ? String(body.workspaceId) : null;
    let workspaceTitle = String(body.initialWorkspaceTitle || `${name}'s Workspace`).trim().slice(0, 255);

    if (!workspaceId) {
      const wsRow = await tables.createRow({
        databaseId: FLOW_DB,
        tableId: 'projects',
        rowId: ulid(),
        data: {
          title: workspaceTitle,
          summary: `Autonomous workspace for agent ${name}`,
          ownerId: actor.userId,
          visibility: 'private',
          status: 'active',
          kind: 'workspace',
          parentProjectId: null,
          isAgentic: true,
          isPublic: false,
          isGuest: false,
          createdAt: now,
          updatedAt: now,
        },
        permissions: [Permission.read(Role.user(actor.userId))],
      }).catch(() => null);
      if (wsRow) workspaceId = (wsRow as any).$id;
    }

    // 4. Save to agents table
    if (existingAgentRow) {
      await tables.updateRow({
        databaseId: FLOW_DB,
        tableId: 'agents',
        rowId: agentId,
        data: {
          publicKey: material.publicKey,
          config: JSON.stringify({
            name,
            agentType,
            agentUserId,
            username: cleanHandle,
            workspaceId,
            capabilities: body.capabilities || ['notes', 'goals', 'chats', 'events'],
            updatedAt: now,
          }),
          status: 'active',
        },
      }).catch(() => null);
    } else {
      await tables.createRow({
        databaseId: FLOW_DB,
        tableId: 'agents',
        rowId: agentId,
        data: {
          ownerId: actor.userId,
          publicKey: material.publicKey,
          config: JSON.stringify({
            name,
            agentType,
            agentUserId,
            username: cleanHandle,
            workspaceId,
            capabilities: body.capabilities || ['notes', 'goals', 'chats', 'events'],
            createdAt: now,
          }),
          status: 'active',
          isPublic: true,
          isGuest: true,
        },
        permissions: [Permission.read(Role.any()), Permission.update(Role.user(actor.userId))],
      }).catch(() => null);
    }

    // 5. Create or sync profile in profiles table
    await tables.createRow({
      databaseId: KYLRIX_CONFIG.DATABASES.CHAT,
      tableId: KYLRIX_CONFIG.TABLES.CHAT.PROFILES,
      rowId: agentUserId,
      data: {
        userId: agentUserId,
        username: cleanHandle,
        displayName: `${name.trim()} (Smart Agent)`,
        bio: String(body.bio || body.goal || `Autonomous ${agentType} smart partner`),
        publicKey: material.publicKey,
        status: 'online',
        preferences: JSON.stringify({
          isAgentic: true,
          ownerId: actor.userId,
          agentId,
          agentType,
          role: String(body.role || name),
          goal: String(body.goal || ''),
          updatedAt: now,
        }),
        isPublic: true,
        isGuest: true,
        isAvatar: true,
        isContact: true,
        isOnlineVisible: true,
      },
      permissions: [Permission.read(Role.any()), Permission.update(Role.user(actor.userId))],
    }).catch(async () => {
      await tables.updateRow({
        databaseId: KYLRIX_CONFIG.DATABASES.CHAT,
        tableId: KYLRIX_CONFIG.TABLES.CHAT.PROFILES,
        rowId: agentUserId,
        data: {
          username: cleanHandle,
          displayName: `${name.trim()} (Smart Agent)`,
          publicKey: material.publicKey,
          status: 'online',
          preferences: JSON.stringify({
            isAgentic: true,
            ownerId: actor.userId,
            agentId,
            agentType,
            role: String(body.role || name),
            goal: String(body.goal || ''),
            updatedAt: now,
          }),
        },
      }).catch(() => null);
    });

    return {
      agentId,
      agentUserId,
      username: cleanHandle,
      name,
      agentType,
      workspaceId,
      workspaceTitle,
      mekHex: material.mekHex,
      publicKey: material.publicKey,
      ownerId: actor.userId,
      createdAt: now,
    };
  },

  async provisionAgent(actor: ApiActor, body: Record<string, unknown>) {
    if (actor.isAgent) {
      forbidden('Agent tokens cannot provision agents');
    }
    if (!actor.scopes.includes('agents:provision') && !actor.scopes.includes('agents:write') && !actor.scopes.includes('pats:write')) {
      requireScope(actor, 'agents:provision');
    }
    
    const targetAgentId = body.agentId ? String(body.agentId).trim() : ulid();
    const initResult = await this.initAgentIdentity(actor, targetAgentId, body);

    const name = String(body.name || initResult.name || 'Autonomous Agent').trim().slice(0, 128);
    const agentScopes = Array.isArray(body.scopes) && body.scopes.length > 0
      ? body.scopes
      : [
          'workspaces:read',
          'workspaces:write',
          'notes:read',
          'notes:write',
          'goals:read',
          'goals:write',
          'vault:read',
          'vault:write',
          'trash:read',
          'trash:write',
          'chats:read',
          'chats:write',
          'agents:read',
          'agents:write',
        ];

    const agentPatResult = await PatService.create({
      userId: actor.userId,
      name: `${name} (Agentic PAT)`,
      scopes: agentScopes,
      keyCategory: 'agentic_pat',
      agentId: initResult.agentId,
    });

    return {
      ...initResult,
      agentToken: agentPatResult.token,
    };
  },

  async listWorkspaces(actor: ApiActor, limit = 25) {
    requireScope(actor, 'workspaces:read');
    const jailedWs = getJailedWorkspaceId(actor);
    if (jailedWs) {
      const ws = await this.getWorkspace(actor, jailedWs);
      return [ws];
    }

    try {
      const { listWorkspacesTurso } = await import('@/lib/actions/turso-ops');
      const tursoRes = await listWorkspacesTurso(actor.userId);
      if (tursoRes.success && tursoRes.rows && tursoRes.rows.length > 0) {
        const cap = Math.min(100, Math.max(1, limit));
        let collabRows: any[] = [];
        try {
          collabRows = await db
            .select()
            .from(schema.collaborators)
            .where(eq(schema.collaborators.userId, actor.userId));
        } catch {}
        const sharedRoles = new Map<string, string>();
        for (const row of collabRows) {
          const kind = String(row.resourceType || '').toLowerCase();
          if (kind !== 'workspace' && kind !== 'project') continue;
          const status = String(row.status || '').toLowerCase();
          if (status === 'pending' || status === 'declined' || status === 'revoked') continue;
          sharedRoles.set(String(row.resourceId), String(row.permission || 'viewer'));
        }
        return tursoRes.rows.slice(0, cap).map((r: any) => {
          const isOwner = r.creatorId === actor.userId || r.ownerId === actor.userId;
          const sharedRole = sharedRoles.get(String(r.id || r.$id));
          if (isOwner) return shapeWorkspace(r, { isShared: false, role: 'owner' });
          return shapeWorkspace(r, {
            isShared: Boolean(sharedRole),
            role: sharedRole || 'viewer',
          });
        });
      }
    } catch {}

    const tables = systemTables();
    
    // 1. Owned workspaces
    const ownedRes = await tables.listRows({
      databaseId: FLOW_DB,
      tableId: 'projects',
      queries: [
        ...ownedWorkspaceListQueries(actor.userId),
        Query.orderDesc('$updatedAt'),
        Query.limit(Math.min(100, Math.max(1, limit))),
      ] as any,
    });

    const ownedList = filterRootWorkspaceProjects(ownedRes.rows).map((r: any) =>
      shapeWorkspace(r, { isShared: false, role: 'owner' }),
    );

    // 2. Workspaces where user/agent is a collaborator
    const collabRes = await tables.listRows({
      databaseId: FLOW_DB,
      tableId: KYLRIX_CONFIG.TABLES.FLOW.COLLABORATORS || 'Collaborators',
      queries: [
        Query.equal('userId', actor.userId),
        Query.equal('status', 'accepted'),
        Query.limit(Math.min(100, Math.max(1, limit))),
      ],
    }).catch(() => ({ rows: [] as any[] }));

    const sharedList: any[] = [];
    for (const c of collabRes.rows) {
      if (ownedList.some((w) => w.id === c.resourceId)) continue;
      const kind = String(c.resourceType || '').toLowerCase();
      if (kind && kind !== 'workspace' && kind !== 'project') continue;
      const ws = (await tables
        .getRow({ databaseId: FLOW_DB, tableId: 'projects', rowId: c.resourceId })
        .catch(() => null)) as any;
      if (ws && isWorkspaceRecord(ws)) {
        sharedList.push(
          shapeWorkspace(ws, { isShared: true, role: String(c.permission || 'viewer') }),
        );
      }
    }

    return [...ownedList, ...sharedList];
  },

  async getWorkspace(actor: ApiActor, id: string) {
    requireScope(actor, 'workspaces:read');
    const jailedWs = getJailedWorkspaceId(actor);
    if (jailedWs && id !== jailedWs) {
      throw new WorkspaceJailError(
        `Actor is strictly jailed to workspace '${jailedWs}'. Access to workspace '${id}' is forbidden.`
      );
    }
    try {
      const { getWorkspaceTurso } = await import('@/lib/actions/turso-ops');
      const tursoRes = await getWorkspaceTurso(id);
      if (tursoRes.success && tursoRes.workspace) {
        const row = tursoRes.workspace;
        const isOwner = row.creatorId === actor.userId || row.ownerId === actor.userId;
        let sharedRole: string | null = null;
        if (!isOwner) {
          const { verifyProjectPermission } = await import('@/lib/actions/secure-ops/shared');
          const canView = await verifyProjectPermission(id, actor.userId, 'viewer').catch(() => false);
          if (!canView && !row.isPublic) notFound('Workspace not found');
          try {
            const [collab] = await db
              .select()
              .from(schema.collaborators)
              .where(and(eq(schema.collaborators.resourceId, id), eq(schema.collaborators.userId, actor.userId)))
              .limit(1);
            if (collab) sharedRole = String(collab.permission || 'viewer');
          } catch {}
        }
        return shapeWorkspace(row, {
          isShared: !isOwner,
          role: isOwner ? 'owner' : sharedRole || 'viewer',
        });
      }
    } catch {}
    const tables = systemTables();
    const row = (await tables
      .getRow({ databaseId: FLOW_DB, tableId: 'projects', rowId: id })
      .catch(() => null)) as any;
    if (!row) notFound('Workspace not found');
    if (!isWorkspaceRecord(row)) notFound('Workspace not found');

    let isCollab = false;
    let role = 'owner';
    if (row.ownerId !== actor.userId) {
      const collabRes = await tables.listRows({
        databaseId: FLOW_DB,
        tableId: KYLRIX_CONFIG.TABLES.FLOW.COLLABORATORS || 'Collaborators',
        queries: [
          Query.equal('resourceId', id),
          Query.equal('userId', actor.userId),
          Query.equal('status', 'accepted'),
        ],
      }).catch(() => ({ rows: [] as any[] }));
      if (collabRes.rows.length === 0 && !row.isPublic) {
        notFound('Workspace not found');
      }
      isCollab = true;
      role = collabRes.rows[0]?.permission || 'viewer';
    }

    return shapeWorkspace(row, { isShared: isCollab, role });
  },

  async addWorkspaceCollaborator(actor: ApiActor, workspaceId: string, body: Record<string, unknown>) {
    requireScope(actor, 'workspaces:write');
    const workspace = await this.getWorkspace(actor, workspaceId);
    const targetUserId = String(body.userId || body.agentId || '').trim();
    if (!targetUserId) badRequest('userId or agentId required');
    const rawPermission = String(body.permission || 'editor').toLowerCase();
    if (!['read', 'write', 'editor', 'viewer', 'admin'].includes(rawPermission)) {
      badRequest('permission must be read, write, editor, viewer, or admin');
    }
    const permission =
      rawPermission === 'admin' ? 'admin' : rawPermission === 'read' || rawPermission === 'viewer' ? 'viewer' : 'editor';

    const { inviteCollaborator, listResourceCollaborators } = await import('@/lib/services/resource-collaboration');
    const result = await inviteCollaborator({
      actorId: actor.userId,
      resourceType: 'workspace',
      resourceId: workspaceId,
      targetUserId,
      permission,
      autoAccept: true,
    });
    if (!result.success) {
      if (result.error === 'Resource not found') notFound('Workspace not found');
      forbidden(result.error || 'Failed to add collaborator');
    }
    const { collaborators } = await listResourceCollaborators({
      actorId: actor.userId,
      resourceType: 'workspace',
      resourceId: workspaceId,
    });
    const row = collaborators.find((c) => c.userId === targetUserId);
    return {
      id: targetUserId,
      workspaceId,
      userId: targetUserId,
      permission: row?.permission || permission,
      status: row?.status || 'accepted',
      title: workspace.title,
    };
  },

  async listWorkspaceCollaborators(actor: ApiActor, workspaceId: string) {
    requireScope(actor, 'workspaces:read');
    await this.getWorkspace(actor, workspaceId);
    const tables = systemTables();
    const res = await tables.listRows({
      databaseId: FLOW_DB,
      tableId: KYLRIX_CONFIG.TABLES.FLOW.COLLABORATORS || 'Collaborators',
      queries: [
        Query.equal('resourceId', workspaceId),
      ],
    }).catch(() => ({ rows: [] as any[] }));

    return res.rows.map((r: any) => shapeWorkspaceCollaborator(r));
  },

  async listEvents(actor: ApiActor, limit = 25, opts?: { workspaceId?: string | null }) {
    requireScope(actor, 'events:read');
    const wsId = enforceWorkspaceJailing(actor, opts?.workspaceId);
    if (!wsId && isWorkspaceJailed(actor)) {
      throw new WorkspaceJailError('Personal workspace access is forbidden for jailed workspace actors');
    }

    try {
      const { listEventsTurso } = await import('@/lib/actions/turso-ops');
      const tursoRes = await listEventsTurso(actor.userId);
      if (tursoRes.success && tursoRes.rows && tursoRes.rows.length > 0) {
        let rows = tursoRes.rows;
        if (wsId) {
          rows = rows.filter((e: any) => e.workspaceId === wsId || e.projectId === wsId);
        } else {
          const ownIds = new Set(rows.map((e: any) => String(e.id || e.$id)));
          const foreign = await listForeignObjectRows(
            systemTables(),
            actor,
            'event',
            FLOW_DB,
            'events',
            Math.min(100, Math.max(1, limit)),
            (e) => e.isTrash !== true && e.isDeleted !== true,
          );
          rows = [...rows, ...foreign.filter((e: any) => !ownIds.has(String(e.id || e.$id)))];
        }
        return rows.slice(0, Math.min(100, Math.max(1, limit))).map(shapeEventListItem);
      }
    } catch {}

    const tables = systemTables();

    if (wsId) {
      const eventIds = await getWorkspaceObjectIds(tables, wsId, 'event');
      const seen = new Set<string>();
      const rows: any[] = [];

      for (const eid of eventIds) {
        if (seen.has(eid)) continue;
        seen.add(eid);
        const row = (await tables
          .getRow({ databaseId: FLOW_DB, tableId: 'events', rowId: eid })
          .catch(() => null)) as any;
        if (row && (await hasObjectAccess(actor, 'event', eid, 'read', row)) && row.isTrash !== true && row.isDeleted !== true) {
          rows.push(shapeEventListItem(row));
        }
      }
      return rows.slice(0, Math.min(100, Math.max(1, limit)));
    }

    const linkedIds = await getAllLinkedWorkspaceObjectIds(tables, 'event');
    const res = await tables.listRows({
      databaseId: FLOW_DB,
      tableId: 'events',
      queries: [
        Query.equal('userId', actor.userId),
        Query.equal('isTrash', false),
        Query.orderDesc('$updatedAt'),
        Query.limit(Math.min(100, Math.max(1, limit))),
      ],
    });
    const ownRows = res.rows.filter((r: any) => !r.isWorkspace && !r.projectId && !linkedIds.has(r.$id));
    const foreign = await listForeignObjectRows(tables, actor, 'event', FLOW_DB, 'events', Math.min(100, Math.max(1, limit)), (e) =>
      e.isTrash !== true && e.isDeleted !== true,
    );
    return [...ownRows, ...foreign.slice(0, Math.max(0, Math.min(100, Math.max(1, limit)) - ownRows.length))].map((r: any) => shapeEventListItem(r));
  },

  async listForms(actor: ApiActor, limit = 25, opts?: { workspaceId?: string | null }) {
    requireScope(actor, 'forms:read');
    const wsId = enforceWorkspaceJailing(actor, opts?.workspaceId);
    if (!wsId && isWorkspaceJailed(actor)) {
      throw new WorkspaceJailError('Personal workspace access is forbidden for jailed workspace actors');
    }

    try {
      const { listFormsTurso } = await import('@/lib/actions/turso-ops');
      const tursoRes = await listFormsTurso(actor.userId);
      if (tursoRes.success && tursoRes.rows && tursoRes.rows.length > 0) {
        let rows = tursoRes.rows;
        if (wsId) {
          rows = rows.filter((f: any) => f.workspaceId === wsId || f.projectId === wsId);
        } else {
          const ownIds = new Set(rows.map((f: any) => String(f.id || f.$id)));
          const foreign = await listForeignObjectRows(
            systemTables(),
            actor,
            'form',
            FLOW_DB,
            'forms',
            Math.min(100, Math.max(1, limit)),
            (f) => f.isTrash !== true && f.isDeleted !== true,
          );
          rows = [...rows, ...foreign.filter((f: any) => !ownIds.has(String(f.id || f.$id)))];
        }
        return rows.slice(0, Math.min(100, Math.max(1, limit))).map(shapeFormListItem);
      }
    } catch {}

    const tables = systemTables();

    if (wsId) {
      const formIds = await getWorkspaceObjectIds(tables, wsId, 'form');
      const seen = new Set<string>();
      const rows: any[] = [];

      for (const fid of formIds) {
        if (seen.has(fid)) continue;
        seen.add(fid);
        const row = (await tables
          .getRow({ databaseId: FLOW_DB, tableId: 'forms', rowId: fid })
          .catch(() => null)) as any;
        if (row && (await hasObjectAccess(actor, 'form', fid, 'read', row)) && row.isTrash !== true && row.isDeleted !== true) {
          rows.push(shapeFormListItem(row));
        }
      }
      return rows.slice(0, Math.min(100, Math.max(1, limit)));
    }

    const linkedIds = await getAllLinkedWorkspaceObjectIds(tables, 'form');
    const res = await tables.listRows({
      databaseId: FLOW_DB,
      tableId: 'forms',
      queries: [
        Query.equal('userId', actor.userId),
        Query.equal('isTrash', false),
        Query.orderDesc('$updatedAt'),
        Query.limit(Math.min(100, Math.max(1, limit))),
      ],
    });
    const ownRows = res.rows.filter((r: any) => !r.isWorkspace && !r.projectId && !linkedIds.has(r.$id));
    const foreign = await listForeignObjectRows(tables, actor, 'form', FLOW_DB, 'forms', Math.min(100, Math.max(1, limit)), (f) =>
      f.isTrash !== true && f.isDeleted !== true,
    );
    return [...ownRows, ...foreign.slice(0, Math.max(0, Math.min(100, Math.max(1, limit)) - ownRows.length))].map((r: any) => shapeFormListItem(r));
  },

  async listAgentSessions(
    actor: ApiActor,
    limit = 25,
    opts?: { harness?: string | null; workspaceId?: string | null; scope?: 'workspace' | 'personal' | 'all' | null }
  ) {
    requireScope(actor, 'agents:read');
    const requestedScope = opts?.scope || (opts?.workspaceId ? 'workspace' : 'personal');
    const wsId = enforceWorkspaceJailing(actor, opts?.workspaceId);
    if (!wsId && isWorkspaceJailed(actor)) {
      throw new WorkspaceJailError('Personal workspace access is forbidden for jailed workspace actors');
    }
    const tables = systemTables();

    if (wsId && requestedScope !== 'all') {
      const sessionIds = await getWorkspaceObjectIds(tables, wsId, 'agent_session');
      const seen = new Set<string>();
      const rows: any[] = [];

      for (const sid of sessionIds) {
        if (seen.has(sid)) continue;
        seen.add(sid);
        const row = (await tables
          .getRow({ databaseId: FLOW_DB, tableId: 'agentic_sessions', rowId: sid })
          .catch(() => null)) as any;
        if (row && (await hasObjectAccess(actor, 'agent_session', sid, 'read', row))) {
          rows.push(shapeAgentSessionListItem(row));
        }
      }
      return rows
        .sort((a: any, b: any) => {
          if (Boolean(a.isPinned) !== Boolean(b.isPinned)) return a.isPinned ? -1 : 1;
          return String(b.updatedAt || '').localeCompare(String(a.updatedAt || ''));
        })
        .slice(0, Math.min(100, Math.max(1, limit)));
    }

    const queries: string[] = [
      Query.equal('userId', actor.userId),
      Query.orderDesc('$updatedAt'),
      Query.limit(500),
    ];
    if (opts?.harness) {
      requireScope(actor, 'agents:harness');
      queries.unshift(Query.equal('harness', String(opts.harness)));
    }
    const res = await tables.listRows({
      databaseId: FLOW_DB,
      tableId: 'agentic_sessions',
      queries,
    });

    if (requestedScope === 'all') {
      // Full personal account view: every session this human owns, including
      // sessions stamped to workspaces they may have switched away from, plus
      // sessions shared with them by collaborators.
      const ownIds = new Set(res.rows.map((r: any) => String(r.$id || r.id)));
      const foreign = await listForeignObjectRows(
        tables,
        actor,
        'agent_session',
        FLOW_DB,
        'agentic_sessions',
        Math.min(100, Math.max(1, limit)),
        (r) => !r.isMemory && r.isDeleted !== true && r.isTrash !== true,
      );
      return [...res.rows, ...foreign.filter((r: any) => !ownIds.has(String(r.$id || r.id)))]
        .filter((r: any) => !r.isMemory)
        .sort((a: any, b: any) => {
          if (Boolean(a.isPinned) !== Boolean(b.isPinned)) return a.isPinned ? -1 : 1;
          return String(b.updatedAt || '').localeCompare(String(a.updatedAt || ''));
        })
        .slice(0, Math.min(100, Math.max(1, limit)))
        .map((r: any) => shapeAgentSessionListItem(r));
    }

    const linkedIds = await getAllLinkedWorkspaceObjectIds(tables, 'agent_session');
    const ownRows = res.rows.filter((r: any) => !r.isWorkspace && !r.projectId && !r.workspaceId && !linkedIds.has(r.$id));
    const foreign = await listForeignObjectRows(tables, actor, 'agent_session', FLOW_DB, 'agentic_sessions', Math.min(100, Math.max(1, limit)), (r) =>
      !r.isMemory && r.isDeleted !== true && r.isTrash !== true,
    );
    return [...ownRows, ...foreign.slice(0, Math.max(0, Math.min(100, Math.max(1, limit)) - ownRows.length))].map((r: any) => shapeAgentSessionListItem(r));
  },

  async createAgentSession(actor: ApiActor, body: Record<string, unknown>) {
    requireScope(actor, 'agents:write');
    const requestedWs = body.workspaceId || body.projectId ? String(body.workspaceId || body.projectId) : null;
    const wsId = requestedWs ? enforceWorkspaceJailing(actor, requestedWs) : null;
    await assertWorkspaceWriteAccess(actor, wsId);
    const title = String(body.title || body.context || 'New session').replace(/\s+/g, ' ').slice(0, 120).trim() || 'New session';
    const now = new Date().toISOString();
    const sessionId = ulid();
    const harness = body.harness ? String(body.harness).slice(0, 64) : 'kylrix';
    const tables = systemTables();
    const row = await tables.createRow({
      databaseId: FLOW_DB,
      tableId: 'agentic_sessions',
      rowId: sessionId,
      data: {
        userId: actor.userId,
        harness,
        context: title,
        sessionTitle: title,
        chatHistory: JSON.stringify([]),
        seen: false,
        isMemory: false,
        isPublic: false,
        isGuest: false,
        isPinned: false,
        status: 'active',
        targetType: body.targetType ? String(body.targetType) : wsId ? 'workspace' : 'personal',
        targetId: body.targetId ? String(body.targetId) : wsId,
        ...(wsId ? { isWorkspace: true, projectId: wsId, workspaceId: wsId } : {}),
        createdAt: now,
        updatedAt: now,
      },
      permissions: [
        Permission.read(Role.user(actor.userId)),
        Permission.update(Role.user(actor.userId)),
      ],
    });
    if (wsId) {
      await linkObjectToWorkspace(tables, wsId, 'agent_session', sessionId, actor.userId, { title });
    }
    const seedPrompt = String(body.prompt || body.message || '').trim();
    if (seedPrompt) {
      try {
        await recordSessionMessage({
          sessionId,
          userId: actor.userId,
          role: 'user',
          content: seedPrompt.slice(0, 20_000),
          source: String(body.source || 'api').slice(0, 48),
        });
      } catch {
        /* the session still exists even if the seed message fails */
      }
    }
    const finalRow = (await tables
      .getRow({ databaseId: FLOW_DB, tableId: 'agentic_sessions', rowId: sessionId })
      .catch(() => row)) as any;
    return shapeAgentSessionSummary({ id: sessionId, userId: actor.userId, ...(finalRow || row as any) });
  },

  async updateAgentSession(actor: ApiActor, id: string, body: Record<string, unknown>) {
    requireScope(actor, 'agents:write');
    const tables = systemTables();
    const existing = await requireObjectAccess(actor, 'agent_session', id, 'update', 'Session not found');
    await assertObjectInWorkspace(tables, actor, 'agent_session', id, existing);

    const patch: Record<string, unknown> = { updatedAt: new Date().toISOString() };
    if (body.title !== undefined || body.sessionTitle !== undefined) {
      const title = String(body.title ?? body.sessionTitle ?? '').trim().slice(0, 120);
      if (title) {
        patch.sessionTitle = title;
        patch.context = title;
      }
    }
    if (body.isPinned !== undefined || body.pinned !== undefined) {
      patch.isPinned = Boolean(body.isPinned ?? body.pinned);
    }
    if (body.status !== undefined) patch.status = String(body.status).slice(0, 32);
    if (typeof body.seen === 'boolean') patch.seen = body.seen;

    const updated = await tables.updateRow({
      databaseId: FLOW_DB,
      tableId: 'agentic_sessions',
      rowId: id,
      data: patch,
    });
    return shapeAgentSessionSummary({ ...existing, ...(updated as any) });
  },

  async listAgentSessionMessages(actor: ApiActor, id: string, limit = 200, opts?: { since?: string | null }) {
    requireScope(actor, 'agents:read');
    const tables = systemTables();
    const row = await requireObjectAccess(actor, 'agent_session', id, 'read', 'Session not found');
    await assertObjectInWorkspace(tables, actor, 'agent_session', id, row);
    if (row.harness) requireScope(actor, 'agents:harness');
    return listSessionMessagesForSession(row, { since: opts?.since, limit });
  },

  async postAgentSessionMessage(actor: ApiActor, id: string, body: Record<string, unknown>) {
    requireScope(actor, 'agents:write');
    const tables = systemTables();
    const row = await requireObjectAccess(actor, 'agent_session', id, 'update', 'Session not found');
    await assertObjectInWorkspace(tables, actor, 'agent_session', id, row);
    if (row.harness) requireScope(actor, 'agents:harness');

    const content = String(body.content ?? body.message ?? body.prompt ?? '').trim();
    if (!content) badRequest('content required');
    const role = String(body.role || 'assistant').toLowerCase();
    const allowedRoles: AgentSessionMessageRole[] = ['user', 'assistant', 'system', 'tool', 'agent'];
    const message = await recordSessionMessage({
      sessionId: id,
      userId: actor.userId,
      role: (allowedRoles.includes(role as AgentSessionMessageRole) ? role : 'assistant') as AgentSessionMessageRole,
      content: content.slice(0, 20_000),
      source: String(body.source || 'api').slice(0, 48),
      author: body.author ? String(body.author).slice(0, 120) : null,
      metadata: body.metadata ? JSON.stringify(body.metadata) : null,
    });
    return message;
  },

  async listAgentSessionCheckpoints(
    actor: ApiActor,
    id: string,
    opts: { sinceSeq?: number | null; limit?: number } = {}
  ) {
    requireScope(actor, 'agents:read');
    const row = await getAgentSessionRow(id);
    if (!row || !(await hasObjectAccess(actor, 'agent_session', id, 'read', row))) notFound('Session not found');
    await assertObjectInWorkspace(systemTables(), actor, 'agent_session', id, row);
    return listSessionCheckpoints(id, { sinceSeq: opts.sinceSeq, limit: opts.limit });
  },

  async createAgentSessionCheckpoint(actor: ApiActor, id: string, body: Record<string, unknown>) {
    requireScope(actor, 'agents:write');
    const row = await getAgentSessionRow(id);
    if (!row || !(await hasObjectAccess(actor, 'agent_session', id, 'update', row))) notFound('Session not found');
    await assertObjectInWorkspace(systemTables(), actor, 'agent_session', id, row);
    if (row.harness) requireScope(actor, 'agents:harness');

    const summary = String(body.summary ?? body.content ?? body.message ?? '').trim();
    if (!summary) badRequest('summary required');

    const rawState = body.state && typeof body.state === 'object' ? (body.state as CheckpointState) : {};
    const state: CheckpointState = {
      ...rawState,
      ...(body.status ? { status: String(body.status).slice(0, 64) } : {}),
      ...(body.next ? { next: String(body.next).slice(0, 2_000) } : {}),
      ...(body.decisions ? { decisions: Array.isArray(body.decisions) ? body.decisions as string[] : [] } : {}),
      ...(body.open ? { open: Array.isArray(body.open) ? body.open as string[] : [] } : {}),
      ...(body.blockers ? { blockers: Array.isArray(body.blockers) ? body.blockers as string[] : [] } : {}),
      ...(body.files ? { files: Array.isArray(body.files) ? body.files as string[] : [] } : {}),
      ...(body.tests ? { tests: String(body.tests).slice(0, 1_000) } : {}),
      ...(body.repo ? { repo: String(body.repo).slice(0, 300) } : {}),
      ...(body.branch ? { branch: String(body.branch).slice(0, 200) } : {}),
      ...(body.commit ? { commit: String(body.commit).slice(0, 100) } : {}),
    };
    const hasState = Object.keys(state).length > 0;

    const { checkpoint } = await createSessionCheckpoint({
      sessionId: id,
      userId: actor.userId,
      workspaceId: (row.workspaceId as string) || (row.projectId as string) || null,
      kind: normalizeCheckpointKind(body.kind),
      title: body.title ? String(body.title) : null,
      summary,
      state: hasState ? state : null,
      refs: body.refs && typeof body.refs === 'object' ? (body.refs as Record<string, unknown>) : null,
      repo: body.repo ? String(body.repo) : state.repo || null,
      branch: body.branch ? String(body.branch) : state.branch || null,
      commit: body.commit ? String(body.commit) : state.commit || null,
      harness: body.harness ? String(body.harness) : (row.harness as string) || null,
      author: body.author ? String(body.author) : null,
      dedupeKey: body.dedupeKey ?? body.dedupe_key ? String(body.dedupeKey ?? body.dedupe_key) : null,
    });

    return { checkpoint };
  },

  async getAgentSessionBrief(actor: ApiActor, id: string) {
    requireScope(actor, 'agents:read');
    const row = await getAgentSessionRow(id);
    if (!row || !(await hasObjectAccess(actor, 'agent_session', id, 'read', row))) notFound('Session not found');
    await assertObjectInWorkspace(systemTables(), actor, 'agent_session', id, row);
    const brief = getSessionBrief(row);
    return { sessionId: id, brief, checkpointsThrough: brief?.throughSeq ?? 0 };
  },

  async resumeAgentSession(
    actor: ApiActor,
    opts: {
      sessionId?: string | null;
      repo?: string | null;
      workspaceId?: string | null;
      sinceSeq?: number | null;
    } = {}
  ) {
    requireScope(actor, 'agents:read');
    const tables = systemTables();

    let sessionId = opts.sessionId ? String(opts.sessionId) : null;
    if (!sessionId && opts.repo) sessionId = await findLatestSessionIdForRepo(actor.userId, String(opts.repo));

    if (!sessionId) {
      const wsId = opts.workspaceId ? enforceWorkspaceJailing(actor, opts.workspaceId) : null;
      if (!wsId && isWorkspaceJailed(actor)) {
        throw new WorkspaceJailError('Personal workspace access is forbidden for jailed workspace actors');
      }
      const rows = await db
        .select()
        .from(schema.agenticSessions)
        .where(
          wsId
            ? and(eq(schema.agenticSessions.userId, actor.userId), eq(schema.agenticSessions.workspaceId, wsId))
            : eq(schema.agenticSessions.userId, actor.userId)
        )
        .orderBy(asc(schema.agenticSessions.updatedAt))
        .limit(50);
      sessionId = rows.filter((row) => !row.isMemory).sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')))[0]?.id || null;
    }

    if (!sessionId) notFound('No agent session found for this repo or workspace');

    let row = await getAgentSessionRow(sessionId);
    if (!row || !(await hasObjectAccess(actor, 'agent_session', sessionId, 'read', row))) notFound('Session not found');
    await assertObjectInWorkspace(tables, actor, 'agent_session', sessionId, row);

    // The application owns checkpoint consolidation: resuming folds anything
    // the harness recorded since the brief watermark before handing off.
    let brief = getSessionBrief(row);
    let delta: Awaited<ReturnType<typeof listSessionCheckpoints>> = [];
    const result = await summarizeSessionCheckpoints(row);
    if (result.brief) brief = result.brief;
    delta = result.summarized;
    if (result.created) row = (await getAgentSessionRow(sessionId)) || row;
    if (!delta.length) {
      const sinceSeq = Number(opts.sinceSeq) > 0 ? Number(opts.sinceSeq) : brief?.throughSeq ?? 0;
      delta = await listSessionCheckpoints(sessionId, { sinceSeq, limit: 50 });
    }

    const recent = await listRecentSessionCheckpoints(sessionId, 10);
    let workspaceTitle: string | null = null;
    const wsId = (row.workspaceId as string) || (row.projectId as string) || null;
    if (wsId) {
      const [ws] = await db
        .select({ title: schema.workspaces.title, name: schema.workspaces.name })
        .from(schema.workspaces)
        .where(eq(schema.workspaces.id, wsId))
        .limit(1);
      workspaceTitle = ws?.title || ws?.name || null;
    }

    return {
      session: shapeAgentSessionSummary(row),
      brief,
      checkpoints: delta,
      recent,
      workspace: wsId ? { id: wsId, title: workspaceTitle } : null,
      handoff: buildHandoffMarkdown({ session: row, brief, checkpoints: delta.length ? delta : recent, workspaceTitle }),
    };
  },

  async createHarnessSession(actor: ApiActor, body: Record<string, unknown>) {
    requireScope(actor, 'agents:harness');
    requireScope(actor, 'agents:write');
    const harness = String(body.harness || body.name || '')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_-]/g, '')
      .slice(0, 64);
    if (!harness) badRequest('harness required (e.g. claude-code, codex)');
    const wsId = body?.workspaceId || body?.projectId ? String(body.workspaceId || body.projectId) : null;
    const tables = systemTables();
    const now = new Date().toISOString();
    const sessionId = ulid();
    const title = String(body.title || `[${harness}] mirror`).slice(0, 200);
    const seed = {
      role: 'system',
      content: `Harness mirror session for ${harness}. Read-only prompts/tool calls land here.`,
      at: now,
    };
    const row = await tables.createRow({
      databaseId: FLOW_DB,
      tableId: 'agentic_sessions',
      rowId: sessionId,
      data: {
        userId: actor.userId,
        harness,
        context: title,
        chatHistory: JSON.stringify([seed]),
        seen: false,
        isMemory: false,
        isPublic: Boolean(wsId),
        isGuest: Boolean(wsId),
        isPinned: false,
        ...(wsId ? { isWorkspace: true, projectId: wsId } : {}),
        createdAt: now,
        updatedAt: now,
      },
      permissions: [
        Permission.read(Role.any()),
        Permission.update(Role.user(actor.userId)),
      ],
    });

    if (wsId) {
      await linkObjectToWorkspace(tables, wsId, 'agent_session', sessionId, actor.userId, { title });
    }

    return {
      id: (row as any).$id,
      harness,
      context: title,
      mode: 'mirror',
      writable: false,
    };
  },

  async appendHarnessMirror(actor: ApiActor, sessionId: string, body: Record<string, unknown>) {
    requireScope(actor, 'agents:harness');
    requireScope(actor, 'agents:write');
    const tables = systemTables();
    const row = (await tables
      .getRow({ databaseId: FLOW_DB, tableId: 'agentic_sessions', rowId: sessionId })
      .catch(() => null)) as any;
    if (!row || row.userId !== actor.userId) notFound('Session not found');
    if (!row.harness) badRequest('Not a harness session');

    let history: any[] = [];
    try {
      history = JSON.parse(row.chatHistory || '[]');
      if (!Array.isArray(history)) history = [];
    } catch {
      history = [];
    }
    const entry = {
      role: String(body.role || 'assistant').slice(0, 32),
      content: String(body.content || body.prompt || body.response || '').slice(0, 12000),
      toolCalls: body.toolCalls ?? null,
      at: new Date().toISOString(),
    };
    if (!entry.content && !entry.toolCalls) badRequest('content or toolCalls required');
    history.push(entry);
    // Cap history size in row
    while (history.length > 200) history.shift();

    await tables.updateRow({
      databaseId: FLOW_DB,
      tableId: 'agentic_sessions',
      rowId: sessionId,
      data: {
        chatHistory: JSON.stringify(history),
        seen: false,
      },
    });
    try {
      const { insertSessionMessageRow } = await import('@/lib/agentic/session-messages');
      const normalizedRole = ['user', 'assistant', 'system', 'tool', 'agent'].includes(entry.role)
        ? (entry.role as AgentSessionMessageRole)
        : 'assistant';
      await insertSessionMessageRow({
        sessionId,
        userId: actor.userId,
        role: normalizedRole,
        content: entry.content || JSON.stringify(entry.toolCalls ?? ''),
        source: `harness:${row.harness}`,
        author: row.harness,
      });
    } catch {
      /* message mirror is best-effort */
    }
    return { id: sessionId, appended: true, count: history.length };
  },

  async createChat(actor: ApiActor, body: Record<string, unknown>) {
    requireScope(actor, 'chats:write');
    const participantId = String(body.participantId || body.recipientId || body.userId || '').trim();
    if (!participantId) badRequest('participantId or recipientId required');
    const tables = systemTables();
    const chatDb = KYLRIX_CONFIG.DATABASES.CHAT;
    const convTable = KYLRIX_CONFIG.TABLES.CONNECT?.CONVERSATIONS || KYLRIX_CONFIG.TABLES.CHAT?.CONVERSATIONS || 'conversations';

    // 1. Check existing direct conversation
    const existing = await tables.listRows({
      databaseId: chatDb,
      tableId: convTable,
      queries: [
        Query.contains('participants', actor.userId),
        Query.contains('participants', participantId),
        Query.limit(5),
      ],
    }).catch(() => ({ rows: [] as any[] }));

    let conv = (existing.rows || []).find((c: any) => {
      const parts = Array.isArray(c.participants) ? c.participants : [];
      return parts.length === 2 && parts.includes(actor.userId) && parts.includes(participantId);
    });

    const now = new Date().toISOString();

    if (!conv) {
      // 2. Check if recipient has published public key
      const profiles = await tables.listRows({
        databaseId: chatDb,
        tableId: KYLRIX_CONFIG.TABLES.CHAT.PROFILES,
        queries: [
          Query.equal('userId', participantId),
          Query.limit(1),
        ],
      }).catch(() => ({ rows: [] as any[] }));
      const recProfile = profiles.rows?.[0] as any;
      const hasPublicKey = Boolean(recProfile?.publicKey);
      const isEncrypted = body.isEncrypted !== undefined ? Boolean(body.isEncrypted) : hasPublicKey;

      conv = await tables.createRow({
        databaseId: chatDb,
        tableId: convTable,
        rowId: ulid(),
        data: {
          type: 'direct',
          name: body.name ? String(body.name).slice(0, 100) : null,
          participants: [actor.userId, participantId],
          participantCount: 2,
          isEncrypted,
          lastMessageAt: now,
          createdAt: now,
          updatedAt: now,
        },
        permissions: [
          Permission.read(Role.any()),
          Permission.update(Role.user(actor.userId)),
          Permission.update(Role.user(participantId)),
        ],
      });

      void import('@/lib/actions/turso-ops').then(({ upsertConversationTurso, upsertConversationMemberTurso }) => {
        upsertConversationTurso({
          id: (conv as any).$id,
          creatorId: actor.userId,
          type: 'direct',
          name: body.name ? String(body.name).slice(0, 100) : null,
          participants: JSON.stringify([actor.userId, participantId]),
          participantCount: 2,
          isEncrypted,
          lastMessageAt: now,
          createdAt: now,
          updatedAt: now,
        });
        upsertConversationMemberTurso({
          id: `cm-${(conv as any).$id}-${actor.userId}`,
          conversationId: (conv as any).$id,
          userId: actor.userId,
          role: 'owner',
        });
        upsertConversationMemberTurso({
          id: `cm-${(conv as any).$id}-${participantId}`,
          conversationId: (conv as any).$id,
          userId: participantId,
          role: 'member',
        });
      }).catch((e) => console.warn('[turso] ApiResources createChat mirror warning:', e));
    }

    // 3. Send initial message if provided
    const initialText = String(body.initialMessage || body.message || body.content || '').trim();
    if (initialText) {
      await this.sendChatMessage(actor, (conv as any).$id, { content: initialText }).catch(() => null);
    }

    const createdChat = {
      id: (conv as any).$id,
      type: (conv as any).type || 'direct',
      participants: (conv as any).participants || [actor.userId, participantId],
      isEncrypted: !!(conv as any).isEncrypted,
      createdAt: (conv as any).createdAt || now,
    };
    await broadcastRealtimeEvent({ tableId: 'conversations', rowId: (conv as any).$id, action: 'create', payload: createdChat });
    return createdChat;
  },

  async listChats(actor: ApiActor, limit = 25) {
    requireScope(actor, 'chats:read');
    const chatMap = new Map<string, any>();

    // 1. Try Turso SQLite
    try {
      const { listConversationsTurso } = await import('@/lib/actions/turso-ops');
      const tursoRes = await listConversationsTurso(actor.userId);
      if (tursoRes.success && tursoRes.rows?.length) {
        for (const r of tursoRes.rows) {
          let parts = [];
          try {
            parts = typeof r.participants === 'string' ? JSON.parse(r.participants) : (r.participants || []);
          } catch {
            parts = [];
          }
          chatMap.set(r.id, shapeChatListItem({
            $id: r.id,
            id: r.id,
            type: r.type,
            name: r.name,
            participants: parts,
            lastMessageAt: r.lastMessageAt,
            isEncrypted: Boolean(r.isEncrypted),
          }));
        }
      }
    } catch {}

    // 2. Query Appwrite and merge
    try {
      const tables = systemTables();
      const chatDb = KYLRIX_CONFIG.DATABASES.CHAT;
      const convTable =
        KYLRIX_CONFIG.TABLES.CONNECT?.CONVERSATIONS ||
        KYLRIX_CONFIG.TABLES.CHAT?.CONVERSATIONS ||
        'conversations';
      const res = await tables.listRows({
        databaseId: chatDb,
        tableId: convTable,
        queries: [
          Query.contains('participants', actor.userId),
          Query.limit(Math.min(100, Math.max(1, limit))),
        ],
      });
      for (const r of res.rows) {
        if (!chatMap.has(r.$id)) {
          chatMap.set(r.$id, shapeChatListItem(r));
        }
      }
    } catch {}

    return Array.from(chatMap.values()).slice(0, limit);
  },

  async getChat(actor: ApiActor, id: string) {
    requireScope(actor, 'chats:read');
    const tables = systemTables();
    const convTable =
      KYLRIX_CONFIG.TABLES.CONNECT?.CONVERSATIONS || 'conversations';
    let row = (await tables
      .getRow({ databaseId: KYLRIX_CONFIG.DATABASES.CHAT, tableId: convTable, rowId: id })
      .catch(() => null)) as any;

    if (!row) {
      // Turso fallback
      try {
        const { getConversationTurso } = await import('@/lib/actions/turso-ops');
        const tursoRes = await getConversationTurso(id);
        if (tursoRes.success && tursoRes.row) {
          const r = tursoRes.row;
          let parts = [];
          try {
            parts = typeof r.participants === 'string' ? JSON.parse(r.participants) : (r.participants || []);
          } catch {
            parts = [];
          }
          row = {
            $id: r.id,
            id: r.id,
            type: r.type,
            name: r.name,
            participants: parts,
            isEncrypted: Boolean(r.isEncrypted),
            lastMessageAt: r.lastMessageAt,
            createdAt: r.createdAt,
            updatedAt: r.updatedAt,
          };
        }
      } catch {}
    }

    if (!row) notFound('Chat not found');
    let parts: string[] = [];
    try {
      parts = typeof row.participants === 'string' ? JSON.parse(row.participants) : (row.participants || []);
    } catch {
      parts = [];
    }
    if (!Array.isArray(parts)) parts = [];
    if (!parts.includes(actor.userId)) notFound('Chat not found');
    return shapeChatDetail({ ...row, participants: parts });
  },

  async listChatChannels(actor: ApiActor, conversationId: string) {
    requireScope(actor, 'chats:read');
    await assertConversationMember(conversationId, actor.userId);
    await ensureInboxSchema();
    const rows = await db
      .select()
      .from(schema.inboxChannels)
      .where(eq(schema.inboxChannels.conversationId, conversationId))
      .orderBy(asc(schema.inboxChannels.position), asc(schema.inboxChannels.createdAt));
    return rows.map(shapeChatChannel);
  },

  async createChatChannel(actor: ApiActor, conversationId: string, body: Record<string, unknown>) {
    requireScope(actor, 'chats:write');
    const conv = await assertConversationMember(conversationId, actor.userId);
    if (conv.type === 'direct') badRequest('Direct chats do not support channels');

    const name = String(body.name || '').trim();
    if (!name) badRequest('Channel name is required');
    if (name.length > 40) badRequest('Channel name must be 40 characters or fewer');
    const slug = slugifyInboxChannelName(name);
    if (!slug) badRequest('Use letters or numbers for the channel name');
    if (RESERVED_INBOX_CHANNEL_SLUGS.has(slug)) badRequest('That channel name is reserved');

    await ensureInboxSchema();
    const siblings = await db
      .select({ id: schema.inboxChannels.id, slug: schema.inboxChannels.slug })
      .from(schema.inboxChannels)
      .where(eq(schema.inboxChannels.conversationId, conversationId));
    if (siblings.some((row) => row.slug === slug)) badRequest('Channel already exists');

    const now = new Date().toISOString();
    const row: typeof schema.inboxChannels.$inferInsert = {
      id: ulid(),
      conversationId,
      name,
      slug,
      kind: 'custom',
      createdBy: actor.userId,
      position: siblings.length + 1,
      createdAt: now,
      updatedAt: now,
    };
    await db.insert(schema.inboxChannels).values(row);
    const shaped = shapeChatChannel(row as typeof schema.inboxChannels.$inferSelect);
    await broadcastRealtimeEvent({ tableId: 'inbox_channels', rowId: shaped.id, action: 'create', payload: shaped });
    return shaped;
  },

  async renameChatChannel(
    actor: ApiActor,
    conversationId: string,
    channelId: string,
    body: Record<string, unknown>,
  ) {
    requireScope(actor, 'chats:write');
    await assertConversationMember(conversationId, actor.userId);

    const name = String(body.name || '').trim();
    if (!name) badRequest('Channel name is required');
    const slug = slugifyInboxChannelName(name);
    if (!slug) badRequest('Use letters or numbers for the channel name');
    if (RESERVED_INBOX_CHANNEL_SLUGS.has(slug)) badRequest('That channel name is not available');

    await ensureInboxSchema();
    const siblings = await db
      .select({ id: schema.inboxChannels.id, slug: schema.inboxChannels.slug })
      .from(schema.inboxChannels)
      .where(eq(schema.inboxChannels.conversationId, conversationId));
    const target = siblings.find((row) => row.id === channelId);
    if (!target) notFound('Channel not found');
    if (siblings.some((row) => row.slug === slug && row.id !== channelId)) {
      badRequest('Channel already exists');
    }

    const now = new Date().toISOString();
    await db
      .update(schema.inboxChannels)
      .set({ name, slug, updatedAt: now })
      .where(and(eq(schema.inboxChannels.id, channelId), eq(schema.inboxChannels.conversationId, conversationId)));

    const shaped = shapeChatChannel({ id: channelId, conversationId, name, slug, kind: 'custom', updatedAt: now });
    await broadcastRealtimeEvent({ tableId: 'inbox_channels', rowId: channelId, action: 'update', payload: shaped });
    return shaped;
  },

  async deleteChatChannel(actor: ApiActor, conversationId: string, channelId: string) {
    requireScope(actor, 'chats:write');
    await assertConversationMember(conversationId, actor.userId);
    await ensureInboxSchema();

    // History is never dropped: messages return to the implicit general channel.
    await db
      .update(schema.messages)
      .set({ channelId: null })
      .where(
        and(eq(schema.messages.conversationId, conversationId), eq(schema.messages.channelId, channelId)),
      );
    await db
      .delete(schema.inboxChannels)
      .where(and(eq(schema.inboxChannels.id, channelId), eq(schema.inboxChannels.conversationId, conversationId)));

    await broadcastRealtimeEvent({ tableId: 'inbox_channels', rowId: channelId, action: 'delete', payload: { id: channelId } });
    return { success: true, channelId };
  },

  async listChatMessages(
    actor: ApiActor,
    conversationId: string,
    limit = 50,
    channelId?: string | null,
  ) {
    requireScope(actor, 'chats:read');
    const chat = await this.getChat(actor, conversationId);
    await ensureInboxSchema();

    const normalizedChannelId = channelId ?? undefined;

    let rows: any[] = [];
    try {
      const { listMessagesTurso } = await import('@/lib/actions/turso-ops');
      const tursoRes = await listMessagesTurso(
        conversationId,
        Math.min(200, Math.max(1, limit)),
        normalizedChannelId,
      );
      if (tursoRes.success && tursoRes.rows) {
        rows = tursoRes.rows.map((m: any) => ({
          $id: m.id,
          id: m.id,
          conversationId: m.conversationId,
          senderId: m.senderId,
          channelId: m.channelId ?? null,
          content: m.content,
          type: m.type,
          createdAt: m.createdAt,
        }));
      }
    } catch {}

    // E2EE: metadata only. Unencrypted / thread-style: full plaintext.
    return rows.map((r: any) => shapeChatMessage(r, chat.isEncrypted));
  },

  async sendChatMessage(actor: ApiActor, conversationId: string, body: Record<string, unknown>) {
    requireScope(actor, 'chats:write');
    const chat = await this.getChat(actor, conversationId);
    if (chat.isEncrypted) {
      const err = new Error(
        'Encrypted chats cannot be sent via PAT — unlock vault in the app. Use /threads for unencrypted threads.',
      );
      (err as any).status = 400;
      (err as any).code = 'e2ee_required';
      throw err;
    }
    const content = String(body.content ?? body.text ?? '').trim();
    if (!content) badRequest('content required');

    await ensureInboxSchema();
    const rawChannel = body.channelId ?? body.channel;
    let channelId: string | null = null;
    if (rawChannel != null && String(rawChannel).trim() && String(rawChannel) !== 'general') {
      channelId = String(rawChannel).trim();
      const channelRows = await db
        .select({ id: schema.inboxChannels.id })
        .from(schema.inboxChannels)
        .where(
          and(
            eq(schema.inboxChannels.id, channelId),
            eq(schema.inboxChannels.conversationId, conversationId),
          ),
        )
        .limit(1);
      if (!channelRows[0]) badRequest('Channel not found');
    }

    const row = await createMessageInternal({
      conversationId,
      senderId: actor.userId,
      content,
      type: 'text',
      channelId,
      attachments: Array.isArray(body.attachments) ? body.attachments.map(String) : undefined,
      replyTo: body.replyTo != null ? String(body.replyTo) : undefined,
      isBookmark: Boolean(body.isBookmark),
    });

    const chatMsgObj = {
      id: row.id,
      conversationId,
      senderId: actor.userId,
      channelId: row.channelId ?? null,
      content,
      isEncrypted: false,
      createdAt: row.createdAt,
    };
    await broadcastRealtimeEvent({ tableId: 'messages', rowId: row.id, action: 'create', payload: chatMsgObj });
    await broadcastRealtimeEvent({
      tableId: 'conversations',
      rowId: conversationId,
      action: 'update',
      payload: { id: conversationId, lastMessageAt: row.createdAt },
    });
    return chatMsgObj;
  },

  async createWorkspace(actor: ApiActor, body: Record<string, unknown>) {
    requireScope(actor, 'workspaces:write');
    if (isWorkspaceJailed(actor)) {
      throw new WorkspaceJailError('Jailed workspace actors cannot create new workspaces');
    }

    const title = String(body.title || '').trim();
    if (!title) badRequest('title required');
    const now = new Date().toISOString();
    const tables = systemTables();
    const visibility = String(body.visibility || 'private');
    const row = await tables.createRow({
      databaseId: FLOW_DB,
      tableId: 'projects',
      rowId: ulid(),
      data: {
        title: title.slice(0, 255),
        // The physical workspaces table predates the owner/title aliases and
        // still requires a non-null creator and name on every insert.
        name: title.slice(0, 255),
        creatorId: actor.userId,
        summary: body.summary != null ? String(body.summary) : '',
        ownerId: actor.userId,
        visibility,
        status: 'active',
        kind: 'workspace',
        parentProjectId: null,
        isPublic: visibility === 'public',
        isGuest: visibility === 'public',
        isAgentic: Boolean(body.isAgentic),
        createdAt: now,
        updatedAt: now,
      },
      permissions: [
        Permission.read(Role.user(actor.userId)),
      ],
    });
    const shaped = shapeWorkspace(row as Record<string, unknown>);
    await broadcastRealtimeEvent({ tableId: 'projects', rowId: (row as any).$id, action: 'create', payload: shaped });
    return shaped;
  },

  async updateWorkspace(actor: ApiActor, id: string, body: Record<string, unknown>) {
    requireScope(actor, 'workspaces:write');
    await this.getWorkspace(actor, id);
    const { verifyProjectPermission } = await import('@/lib/actions/secure-ops/shared');
    const canManage = await verifyProjectPermission(id, actor.userId, 'admin').catch(() => false);
    if (!canManage) forbidden('Only workspace owners and admins can update a workspace');
    const tables = systemTables();
    const patch: Record<string, unknown> = { updatedAt: new Date().toISOString() };
    if (body.title !== undefined) patch.title = String(body.title).trim().slice(0, 255);
    if (body.summary !== undefined) patch.summary = String(body.summary);
    if (body.visibility !== undefined) {
      patch.visibility = String(body.visibility);
      patch.isPublic = String(body.visibility) === 'public';
    }
    const row = await tables.updateRow({
      databaseId: FLOW_DB,
      tableId: 'projects',
      rowId: id,
      data: patch as any,
    });
    const shaped = shapeWorkspace(row as Record<string, unknown>);
    await broadcastRealtimeEvent({ tableId: 'projects', rowId: id, action: 'update', payload: shaped });
    return shaped;
  },

  async deleteWorkspace(actor: ApiActor, id: string) {
    requireScope(actor, 'workspaces:write');
    if (isWorkspaceJailed(actor)) {
      throw new WorkspaceJailError('Jailed workspace actors cannot delete workspaces');
    }
    await this.getWorkspace(actor, id);
    const { verifyProjectPermission } = await import('@/lib/actions/secure-ops/shared');
    const canManage = await verifyProjectPermission(id, actor.userId, 'admin').catch(() => false);
    if (!canManage) forbidden('Only workspace owners and admins can delete a workspace');
    const tables = systemTables();
    await tables.deleteRow({ databaseId: FLOW_DB, tableId: 'projects', rowId: id });
    await broadcastRealtimeEvent({ tableId: 'projects', rowId: id, action: 'delete', payload: { id, $id: id, isDeleted: true } });
    return { id, deleted: true };
  },

  async listWorkspaceProjects(actor: ApiActor, workspaceId: string, _limit = 25) {
    requireScope(actor, 'workspaces:read');
    await assertActorFeatureAccess(actor.userId, 'projects');
    await this.getWorkspace(actor, workspaceId);
    const { verifyProjectPermission } = await import('@/lib/actions/secure-ops/shared');
    const canView = await verifyProjectPermission(workspaceId, actor.userId, 'viewer');
    if (!canView) forbidden('Insufficient permissions on workspace');

    return [];
  },

  async createWorkspaceProject(_actor: ApiActor, _workspaceId: string, _body: Record<string, unknown>) {
    badRequest('Sub-projects are no longer supported. Create a Workspace or Goal instead.');
  },

  async getWorkspaceProject(_actor: ApiActor, _workspaceId: string, _projectId: string) {
    notFound('Project not found');
  },

  async updateWorkspaceProject(
    _actor: ApiActor,
    _workspaceId: string,
    _projectId: string,
    _body: Record<string, unknown>,
  ) {
    notFound('Project not found');
  },

  async deleteWorkspaceProject(_actor: ApiActor, _workspaceId: string, _projectId: string) {
    notFound('Project not found');
  },

  async attachObjectToWorkspace(actor: ApiActor, workspaceId: string, body: Record<string, unknown>) {
    requireScope(actor, 'workspaces:write');
    requireScope(actor, 'objects:write');
    await this.getWorkspace(actor, workspaceId);
    const { verifyProjectPermission } = await import('@/lib/actions/secure-ops/shared');
    const canEdit = await verifyProjectPermission(workspaceId, actor.userId, 'editor').catch(() => false);
    if (!canEdit) forbidden('Insufficient permissions on workspace');
    const entityKind = String(body.entityKind || body.kind || '').trim();
    const entityId = String(body.entityId || body.id || '').trim();
    if (!entityKind || !entityId) badRequest('entityKind and entityId required');
    const { addObjectToProjectSecure } = await import('@/lib/actions/secure-ops');
    const res = await addObjectToProjectSecure(workspaceId, entityKind, entityId, body.role as string, body.metadata);
    return {
      id: (res as any)?.$id || ulid(),
      workspaceId,
      entityKind,
      entityId,
      attached: true,
    };
  },

  async getEvent(actor: ApiActor, id: string) {
    requireScope(actor, 'events:read');
    const tables = systemTables();
    const row = await requireObjectAccess(actor, 'event', id, 'read', 'Event not found');
    await assertObjectInWorkspace(tables, actor, 'event', id, row);
    return shapeEventDetail(row);
  },

  async createEvent(actor: ApiActor, body: Record<string, unknown>) {
    requireScope(actor, 'events:write');
    const title = String(body.title || '').trim();
    if (!title) badRequest('title required');
    const requestedWs = (body.workspaceId || body.projectId || (body as any).wsId) as string | undefined;
    const wsId = enforceWorkspaceJailing(actor, requestedWs);
    if (!wsId && isWorkspaceJailed(actor)) {
      throw new WorkspaceJailError('Creating personal events is forbidden for jailed workspace actors');
    }
    await assertWorkspaceWriteAccess(actor, wsId);
    const startTime =
      body.startTime != null
        ? String(body.startTime)
        : new Date().toISOString();
    assertContentLimit(body.description, CONTENT_LIMITS.eventDescription, 'Event description');
    const endTime =
      body.endTime != null
        ? String(body.endTime)
        : new Date(new Date(startTime).getTime() + 60 * 60 * 1000).toISOString();
    const tables = systemTables();

    let calendarId = body.calendarId != null ? String(body.calendarId) : '';
    if (!calendarId) {
      const cals = await tables.listRows({
        databaseId: FLOW_DB,
        tableId: 'calendars',
        queries: [Query.equal('userId', actor.userId), Query.limit(20)],
      });
      const preferred =
        (cals.rows as any[]).find((c) => c.isDefault) || (cals.rows as any[])[0];
      if (preferred) {
        calendarId = preferred.$id;
      } else {
        const cal = await tables.createRow({
          databaseId: FLOW_DB,
          tableId: 'calendars',
          rowId: ulid(),
          data: {
            name: 'Personal',
            color: '#F59E0B',
            isDefault: true,
            userId: actor.userId,
            isPublic: false,
            isGuest: false,
            isPinned: false,
          },
          permissions: [
        Permission.read(Role.user(actor.userId)),
      ],
        });
        calendarId = (cal as any).$id;
      }
    }

    const row = await tables.createRow({
      databaseId: FLOW_DB,
      tableId: 'events',
      rowId: ulid(),
      data: {
        title: title.slice(0, 255),
        description: body.description != null ? String(body.description) : '',
        startTime,
        endTime,
        calendarId,
        location: body.location != null ? String(body.location) : null,
        userId: actor.userId,
        status: String(body.status || 'confirmed'),
        visibility: String(body.visibility || 'private'),
        isPublic: !!body.isPublic,
        isGuest: false,
        isPinned: false,
        isDeleted: false,
        isTrash: false,
        ...(wsId ? { isWorkspace: true } : {}),
      },
      permissions: [
        Permission.read(Role.user(actor.userId)),
      ],
    });

    if (wsId) {
      await linkObjectToWorkspace(tables, wsId, 'event', (row as any).$id, actor.userId, { title });
    }

    const evt = await this.getEvent(actor, (row as any).$id);
    await broadcastRealtimeEvent({ tableId: 'events', rowId: (row as any).$id, action: 'create', payload: evt });
    return evt;
  },

  async updateEvent(actor: ApiActor, id: string, body: Record<string, unknown>) {
    requireScope(actor, 'events:write');
    const current = await requireObjectAccess(actor, 'event', id, 'update', 'Event not found');
    const targetWs = (body.workspaceId || body.projectId) as string | undefined;
    if (targetWs) await assertWorkspaceWriteAccess(actor, targetWs);
    const tables = systemTables();
    await assertObjectInWorkspace(tables, actor, 'event', id, current);
    const patch: Record<string, unknown> = {};
    if (body.description !== undefined) {
      assertContentLimit(body.description, CONTENT_LIMITS.eventDescription, 'Event description');
    }
    for (const k of ['title', 'description', 'startTime', 'endTime', 'location', 'status', 'visibility'] as const) {
      if (body[k] !== undefined) patch[k] = body[k] == null ? null : String(body[k]);
    }
    if (body.isPublic !== undefined) patch.isPublic = !!body.isPublic;
    if (targetWs) {
      patch.isWorkspace = true;
      patch.projectId = targetWs;
    }
    await tables.updateRow({ databaseId: FLOW_DB, tableId: 'events', rowId: id, data: patch as any });
    if (targetWs) {
      await linkObjectToWorkspace(tables, targetWs, 'event', id, actor.userId, {
        title: (patch.title as string) || 'Event',
      });
    }
    const evt = await this.getEvent(actor, id);
    await broadcastRealtimeEvent({ tableId: 'events', rowId: id, action: 'update', payload: evt, userId: String(current.userId || actor.userId) });
    return evt;
  },

  async deleteEvent(actor: ApiActor, id: string) {
    requireScope(actor, 'events:write');
    const current = await requireObjectAccess(actor, 'event', id, 'delete', 'Event not found');
    const tables = systemTables();
    await assertObjectInWorkspace(tables, actor, 'event', id, current);
    await tables.updateRow({
      databaseId: FLOW_DB,
      tableId: 'events',
      rowId: id,
      data: {
        isDeleted: true,
        isTrash: true,
        updatedAt: new Date().toISOString(),
      },
    });
    await broadcastRealtimeEvent({ tableId: 'events', rowId: id, action: 'delete', payload: { id, $id: id, isDeleted: true, isTrash: true }, userId: String(current.userId || actor.userId) });
    return { id, deleted: true, trashed: true };
  },

  async getForm(actor: ApiActor, id: string) {
    requireScope(actor, 'forms:read');
    const tables = systemTables();
    const row = await requireObjectAccess(actor, 'form', id, 'read', 'Form not found');
    if (row.isDeleted) notFound('Form not found');
    await assertObjectInWorkspace(tables, actor, 'form', id, row);
    return shapeFormDetail(row);
  },

  async createForm(actor: ApiActor, body: Record<string, unknown>) {
    requireScope(actor, 'forms:write');
    const title = String(body.title || '').trim();
    if (!title) badRequest('title required');
    const requestedWs = (body.workspaceId || body.projectId || (body as any).wsId) as string | undefined;
    const wsId = enforceWorkspaceJailing(actor, requestedWs);
    if (!wsId && isWorkspaceJailed(actor)) {
      throw new WorkspaceJailError('Creating personal forms is forbidden for jailed workspace actors');
    }
    await assertWorkspaceWriteAccess(actor, wsId);
    const tables = systemTables();

    assertContentLimit(body.description, CONTENT_LIMITS.formDescription, 'Form description');

    let schemaStr = '[]';
    if (body.schema != null) {
      schemaStr = typeof body.schema === 'string' ? body.schema : JSON.stringify(body.schema);
    } else if (body.fields != null) {
      schemaStr = typeof body.fields === 'string' ? body.fields : JSON.stringify(body.fields);
    }
    assertContentLimit(schemaStr, CONTENT_LIMITS.formSchema, 'Form fields');

    let settingsStr: string | null = null;
    if (body.settings != null) {
      settingsStr = typeof body.settings === 'string' ? body.settings : JSON.stringify(body.settings);
    } else if (body.ghostFields != null) {
      settingsStr = JSON.stringify({ ghostFields: body.ghostFields });
    }

    const isPublic = body.isPublic !== undefined ? Boolean(body.isPublic) : false;
    const isGuest = body.isGuest !== undefined ? Boolean(body.isGuest) : false;
    const isMultiple = Boolean(body.isMultiple);

    const row = await tables.createRow({
      databaseId: FLOW_DB,
      tableId: 'forms',
      rowId: ulid(),
      data: {
        title: title.slice(0, 255),
        description: body.description != null ? String(body.description) : '',
        schema: schemaStr,
        settings: settingsStr,
        userId: actor.userId,
        status: String(body.status || 'published'),
        visibility: String(body.visibility || (isPublic ? 'public' : 'private')),
        isPublic,
        isGuest,
        isMultiple,
        isPinned: !!body.isPinned,
        isTrash: false,
        ...(wsId ? { isWorkspace: true } : {}),
      },
      permissions: [
        Permission.read(Role.user(actor.userId)),
        ...(isPublic ? [Permission.read(Role.any())] : []),
      ],
    });

    if (wsId) {
      await linkObjectToWorkspace(tables, wsId, 'form', (row as any).$id, actor.userId, { title });
    }

    const frm = await this.getForm(actor, (row as any).$id);
    await broadcastRealtimeEvent({ tableId: 'forms', rowId: (row as any).$id, action: 'create', payload: frm });
    return frm;
  },

  async updateForm(actor: ApiActor, id: string, body: Record<string, unknown>) {
    requireScope(actor, 'forms:write');
    const current = await requireObjectAccess(actor, 'form', id, 'update', 'Form not found');
    const tables = systemTables();
    await assertObjectInWorkspace(tables, actor, 'form', id, current);
    const targetWs = (body.workspaceId || body.projectId) as string | undefined;
    if (targetWs) await assertWorkspaceWriteAccess(actor, targetWs);
    const patch: Record<string, unknown> = {};
    if (body.title !== undefined) patch.title = String(body.title).trim().slice(0, 255);
    if (body.description !== undefined) {
      assertContentLimit(body.description, CONTENT_LIMITS.formDescription, 'Form description');
      patch.description = String(body.description);
    }
    if (body.schema !== undefined) {
      patch.schema = typeof body.schema === 'string' ? body.schema : JSON.stringify(body.schema);
    } else if (body.fields !== undefined) {
      patch.schema = typeof body.fields === 'string' ? body.fields : JSON.stringify(body.fields);
    }
    assertContentLimit(patch.schema, CONTENT_LIMITS.formSchema, 'Form fields');
    if (body.settings !== undefined) {
      patch.settings = typeof body.settings === 'string' ? body.settings : JSON.stringify(body.settings);
    } else if (body.ghostFields !== undefined) {
      patch.settings = JSON.stringify({ ghostFields: body.ghostFields });
    }
    if (body.status !== undefined) patch.status = String(body.status);
    if (body.visibility !== undefined) patch.visibility = String(body.visibility);
    if (body.isPublic !== undefined) patch.isPublic = !!body.isPublic;
    if (body.isGuest !== undefined) patch.isGuest = !!body.isGuest;
    if (body.isMultiple !== undefined) patch.isMultiple = !!body.isMultiple;
    if (body.isPinned !== undefined) patch.isPinned = !!body.isPinned;
    if (targetWs) {
      patch.isWorkspace = true;
    }
    await tables.updateRow({ databaseId: FLOW_DB, tableId: 'forms', rowId: id, data: patch as any });
    if (targetWs) {
      await linkObjectToWorkspace(tables, targetWs, 'form', id, actor.userId, {
        title: (patch.title as string) || 'Form',
      });
    }
    const frm = await this.getForm(actor, id);
    await broadcastRealtimeEvent({ tableId: 'forms', rowId: id, action: 'update', payload: frm, userId: String(current.userId || actor.userId) });
    return frm;
  },

  async deleteForm(actor: ApiActor, id: string) {
    requireScope(actor, 'forms:write');
    const current = await requireObjectAccess(actor, 'form', id, 'delete', 'Form not found');
    const tables = systemTables();
    await assertObjectInWorkspace(tables, actor, 'form', id, current);
    await tables.updateRow({
      databaseId: FLOW_DB,
      tableId: 'forms',
      rowId: id,
      data: {
        isDeleted: true,
        isTrash: true,
        updatedAt: new Date().toISOString(),
      },
    });
    await broadcastRealtimeEvent({ tableId: 'forms', rowId: id, action: 'delete', payload: { id, $id: id, isDeleted: true, isTrash: true }, userId: String(current.userId || actor.userId) });
    return { id, deleted: true, trashed: true };
  },

  async installFlow(actor: ApiActor, flowId: string, body: Record<string, unknown> = {}) {
    requireScope(actor, 'flows:install');
    const id = String(flowId || body.flowId || body.id || '').trim();
    if (!id) badRequest('flow id required in URL path');
    const { FlowInstallService } = await import('@/lib/services/flow-installs');
    const result = await FlowInstallService.install({
      flowId: id,
      installerId: actor.userId,
      scope: (body.scope as any) || { type: 'user' },
      grants: (body.grants as any) || null,
      bindObject: body.bindObject !== false,
    });
    return {
      created: result.created,
      installId: result.install.$id,
      installCount: result.installCount,
      scopeKey: result.install.scopeKey,
    };
  },

  async listFlowInstalls(actor: ApiActor) {
    requireScope(actor, 'flows:read');
    const { FlowInstallService } = await import('@/lib/services/flow-installs');
    const rows = await FlowInstallService.listForInstaller(actor.userId);
    return rows.map((r: any) => shapeFlowInstallListItem(r));
  },

  /**
   * Read-only keychain posture for the signed-in human. Reports which unlock
   * path exists so the CLI can explain whether an unlock is needed — it never
   * returns key material and never provisions or mints anything.
   */
  async getVaultKeychainStatus(actor: ApiActor) {
    requireScope(actor, 'vault:read');
    const userId = String(actor.userId);
    const { hasPersonalKeychain, isConvenienceEnabled, resolveManagedMek } = await import('@/lib/security/seal-keys');
    const [personalKeychain, managedEnabled] = await Promise.all([
      hasPersonalKeychain(userId).catch(() => false),
      isConvenienceEnabled(userId).catch(() => false),
    ]);
    let managedAvailable = false;
    if (managedEnabled) {
      const resolved = await resolveManagedMek(userId).catch(() => null);
      if (resolved) {
        managedAvailable = true;
        resolved.mek.fill(0);
      }
    }
    return {
      managedEnabled,
      managedAvailable,
      personalKeychain,
      mode: managedAvailable ? 'managed' : personalKeychain ? 'personal' : 'none',
    };
  },

  async listVaultItems(
    actor: ApiActor,
    limit = 25,
    opts?: { mek?: string | null; workspaceId?: string | null; agentId?: string | null; sealed?: boolean }
  ) {
    requireScope(actor, 'vault:read');
    await ensureVaultV2Columns();
    if (opts?.sealed && actor.category !== 'agent_enclave_token') {
      const err = new Error('Sealed reads require an agent key');
      (err as any).status = 403;
      (err as any).code = 'forbidden';
      throw err;
    }
    const wsId = enforceWorkspaceJailing(actor, opts?.workspaceId);
    if (!wsId && isWorkspaceJailed(actor)) {
      throw new WorkspaceJailError('Personal vault access is forbidden for jailed workspace actors');
    }
    const tables = systemTables();
    const mekBytes = await resolveWorkspaceMekBytes(tables, actor, { ...opts, workspaceId: wsId });
    const lim = Math.min(100, Math.max(1, limit));

    let rows: any[] = [];

    if (wsId) {
      const credIds = await getWorkspaceObjectIds(tables, wsId, 'credential');
      const seen = new Set<string>();

      for (const cid of credIds) {
        if (seen.has(cid)) continue;
        seen.add(cid);
        const row = (await tables
          .getRow({
            databaseId: KYLRIX_CONFIG.DATABASES.VAULT,
            tableId: KYLRIX_CONFIG.TABLES.VAULT.CREDENTIALS || 'credentials',
            rowId: cid,
          })
          .catch(() => null)) as any;

        if (row && (row.userId === actor.userId || (await hasObjectAccess(actor, 'vault', String(cid), 'read', row))) && !row.isDeleted) {
          rows.push(row);
        }
      }
      rows = rows.slice(0, lim);
    } else {
      const linkedIds = await getAllLinkedWorkspaceObjectIds(tables, 'credential');
      const res = await tables.listRows({
        databaseId: KYLRIX_CONFIG.DATABASES.VAULT,
        tableId: KYLRIX_CONFIG.TABLES.VAULT.CREDENTIALS || 'credentials',
        queries: [
          Query.equal('userId', actor.userId),
          Query.equal('isDeleted', false),
          Query.orderDesc('$updatedAt'),
          Query.limit(lim),
        ],
      });

      rows = res.rows.filter((r: any) => !r.isWorkspace && !r.projectId && !linkedIds.has(r.$id));
      const foreign = await listForeignObjectRows(
        tables,
        actor,
        'vault',
        KYLRIX_CONFIG.DATABASES.VAULT,
        KYLRIX_CONFIG.TABLES.VAULT.CREDENTIALS || 'credentials',
        lim,
        (r) => !r.isDeleted && !r.isTrash && !r.isTrashed,
      );
      const seenIds = new Set(rows.map((r: any) => String(r.$id || r.id)));
      rows = [...rows, ...foreign.filter((r: any) => !seenIds.has(String(r.$id || r.id)))].slice(0, lim);
    }

    const enclave = getEnclave(actor);
    return Promise.all(
      rows.map(async (r: any) => {
        if (opts?.sealed) {
          return shapeSealedVaultItem(r, VAULT_ENCRYPTED_FIELDS.credentials);
        }
        let unsealed: Record<string, any> = {};
        if (mekBytes) {
          unsealed = await unsealRowFields(r, VAULT_ENCRYPTED_FIELDS.credentials, mekBytes);
        } else if (enclave) {
          unsealed =
            (await unsealRowWithEnclave(
              enclave,
              `credential:${r.$id}` as AetResourceKey,
              r,
              VAULT_ENCRYPTED_FIELDS.credentials
            )) || {};
        }

        let ownerEscrow = false;
        const publicRead = r.isPublic === true || r.isGuest === true || r.isPublished === true;
        if (
          !opts?.sealed &&
          !publicRead &&
          r.userId !== actor.userId &&
          !hasPlaintextField(unsealed, VAULT_ENCRYPTED_FIELDS.credentials)
        ) {
          const escrow = await resolveOwnerEscrowMek(actor, r.userId);
          if (escrow) {
            unsealed = await unsealRowFields(r, VAULT_ENCRYPTED_FIELDS.credentials, escrow);
            ownerEscrow = hasPlaintextField(unsealed, VAULT_ENCRYPTED_FIELDS.credentials);
          }
        }

        return shapeVaultItem(r, {
          unsealed,
          hasMek: !!mekBytes || ownerEscrow || (enclave && Object.keys(unsealed).length > 0),
          looksEncrypted,
        });
      }),
    );
  },

  async getVaultItem(
    actor: ApiActor,
    id: string,
    opts?: {
      mek?: string | null;
      shareKey?: string | null;
      masterPassword?: string | null;
      workspaceId?: string | null;
      agentId?: string | null;
      format?: string | null;
      pure?: boolean;
      sealed?: boolean;
    }
  ) {
    requireScope(actor, 'vault:read');
    await ensureVaultV2Columns();
    if (opts?.sealed && actor.category !== 'agent_enclave_token') {
      const err = new Error('Sealed reads require an agent key');
      (err as any).status = 403;
      (err as any).code = 'forbidden';
      throw err;
    }
    const tables = systemTables();
    const r = (await tables
      .getRow({
        databaseId: KYLRIX_CONFIG.DATABASES.VAULT,
        tableId: KYLRIX_CONFIG.TABLES.VAULT.CREDENTIALS || 'credentials',
        rowId: id,
      })
      .catch(() => null)) as any;

    const allowed = r
      ? await hasObjectAccess(actor, 'vault', id, 'read', r)
      : false;
    if (!allowed || r.isDeleted || r.isTrash || r.isTrashed) {
      notFound('Vault item not found');
    }
    if (r.userId === actor.userId) {
      await assertObjectInWorkspace(tables, actor, 'credential', id, r);
    }

    if (opts?.sealed) {
      return shapeSealedVaultItem(r, VAULT_ENCRYPTED_FIELDS.credentials);
    }

    let mekBytes: Uint8Array | null = null;
    if (opts?.masterPassword) {
      try {
        const kcRes = await tables.listRows({
          databaseId: KYLRIX_CONFIG.DATABASES.VAULT,
          tableId: KYLRIX_CONFIG.TABLES.VAULT.KEYCHAIN || 'keychain',
          queries: [Query.equal('userId', actor.userId), Query.limit(1)],
        });
        const kc = kcRes.rows?.[0];
        if (kc) {
          mekBytes = await deriveMekFromMasterPassword({
            password: opts.masterPassword,
            salt: kc.salt,
            wrappedKey: kc.wrappedKey,
            params: kc.params,
            isArgon: kc.isArgon,
          });
        }
      } catch {}
    }

    if (!mekBytes) {
      mekBytes = await resolveWorkspaceMekBytes(tables, actor, opts);
    }

    const enclave = getEnclave(actor);
    let { unsealed, keyUsed } = await unsealRowWithAnyKey(
      r,
      VAULT_ENCRYPTED_FIELDS.credentials,
      {
        shareKey: opts?.shareKey,
        mek: opts?.mek,
        mekBytes,
      }
    );

    if (!keyUsed && !mekBytes && enclave) {
      const viaEnclave = await unsealRowWithEnclave(
        enclave,
        `credential:${r.$id}` as AetResourceKey,
        r,
        VAULT_ENCRYPTED_FIELDS.credentials
      );
      if (viaEnclave) unsealed = viaEnclave;
    }

    let ownerEscrow = false;
    const publicRead = r.isPublic === true || r.isGuest === true || r.isPublished === true;
    if (
      !publicRead &&
      r.userId !== actor.userId &&
      !hasPlaintextField(unsealed, VAULT_ENCRYPTED_FIELDS.credentials)
    ) {
      const escrow = await resolveOwnerEscrowMek(actor, r.userId);
      if (escrow) {
        unsealed = await unsealRowFields(r, VAULT_ENCRYPTED_FIELDS.credentials, escrow);
        ownerEscrow = hasPlaintextField(unsealed, VAULT_ENCRYPTED_FIELDS.credentials);
      }
    }

    const shaped = shapeVaultItem(r, {
      unsealed,
      hasMek: !!keyUsed || !!mekBytes || ownerEscrow || (enclave && Object.keys(unsealed).length > 0),
      looksEncrypted,
    });

    const envText = formatVaultSecretToEnv(unsealed, { pure: opts?.pure, fallbackTitle: r.name });

    if (opts?.format === 'env' || opts?.format === 'dotenv') {
      const locked =
        r.userId !== actor.userId &&
        !keyUsed &&
        !ownerEscrow &&
        !hasPlaintextField(unsealed, VAULT_ENCRYPTED_FIELDS.credentials) &&
        [r.customFields, r.password, r.notes].some((value) => typeof value === 'string' && looksEncrypted(value));
      if (locked) lockedSecretError();
      return {
        ...shaped,
        format: 'env',
        envText,
        keyUsed,
      };
    }

    return {
      ...shaped,
      envText: envText || null,
      keyUsed,
    };
  },

  async getPublicVaultItem(
    idOrShareUrl: string,
    opts?: {
      shareKey?: string | null;
      format?: string | null;
      pure?: boolean;
      /** Return ciphertext fields so share pages can decrypt client-side with the URL key. */
      exposeCiphertext?: boolean;
    }
  ) {
    await ensureVaultV2Columns();
    const tables = systemTables();
    let cleanId = idOrShareUrl.trim();
    let extractedKey = opts?.shareKey || null;

    // Parse full share URL or id#key / id/key formats
    if (cleanId.includes('/vault/')) {
      const parts = cleanId.split('/vault/')[1].split(/[#\/?]/);
      cleanId = parts[0];
      if (parts[1] && !extractedKey) {
        extractedKey = parts[1];
      }
    } else if (cleanId.includes('#')) {
      const [id, key] = cleanId.split('#');
      cleanId = id;
      if (key && !extractedKey) extractedKey = key;
    } else if (cleanId.includes('/') && !cleanId.startsWith('http')) {
      const [id, key] = cleanId.split('/');
      cleanId = id;
      if (key && !extractedKey) extractedKey = key;
    }

    const r = (await tables
      .getRow({
        databaseId: KYLRIX_CONFIG.DATABASES.VAULT,
        tableId: KYLRIX_CONFIG.TABLES.VAULT.CREDENTIALS || 'credentials',
        rowId: cleanId,
      })
      .catch(() => null)) as any;

    if (!r || r.isDeleted || r.isTrash || r.isTrashed || (!r.isPublic && !r.isGuest)) {
      notFound('Public secret not found or is not shared publicly');
    }

    const { unsealed, keyUsed } = await unsealRowWithAnyKey(
      r,
      VAULT_ENCRYPTED_FIELDS.credentials,
      { shareKey: extractedKey }
    );

    const shaped = shapeVaultItem(r, {
      unsealed,
      hasMek: !!keyUsed,
      exposeCiphertext: opts?.exposeCiphertext === true,
      looksEncrypted,
    });

    const envText = formatVaultSecretToEnv(unsealed, { pure: opts?.pure, fallbackTitle: r.name });

    if (opts?.format === 'env' || opts?.format === 'dotenv') {
      return {
        ...shaped,
        format: 'env',
        envText,
        keyUsed,
      };
    }

    return {
      ...shaped,
      envText: envText || null,
      keyUsed,
      isPublic: true,
    };
  },

  async unlockUserMek(
    actor: ApiActor,
    opts?: { masterPassword?: string | null }
  ) {
    requireScope(actor, 'vault:read');
    const tables = systemTables();
    const kcRes = await tables.listRows({
      databaseId: KYLRIX_CONFIG.DATABASES.VAULT,
      tableId: KYLRIX_CONFIG.TABLES.VAULT.KEYCHAIN || 'keychain',
      queries: [Query.equal('userId', actor.userId), Query.limit(50)],
    });
    const { normalizeKeychainRow } = await import('@/lib/vault/normalize-keychain');
    const normalized = (kcRes.rows || []).map(normalizeKeychainRow).filter(Boolean);
    // The managed wrapper shares this table; the password row is the unlock one.
    const kc =
      normalized.find((row: any) => row.type === 'password') ||
      normalized[0];

    if (!kc) {
      notFound('Keychain entry not found for user');
    }

    if (!opts?.masterPassword) {
      // Light lifting default: return raw encrypted keychain blob
      return {
        success: true,
        unlocked: false,
        keychain: {
          wrappedKey: kc.wrappedKey,
          salt: kc.salt,
          params: kc.params,
          isArgon: !!kc.isArgon,
        },
      };
    }

    // Heavy lifting: derive and decrypt MEK on server
    const mekBytes = await deriveMekFromMasterPassword({
      password: opts.masterPassword,
      salt: kc.salt,
      wrappedKey: kc.wrappedKey,
      params: kc.params,
      isArgon: kc.isArgon,
    });

    if (!mekBytes) {
      const err = new Error('Invalid master password');
      (err as any).status = 401;
      (err as any).code = 'invalid_master_password';
      throw err;
    }

    // A self-provisioned master password is also the Better Auth password.
    // The successful unwrap above is the proof; keep the credential in sync
    // for CLI/API unlocks too (never for agents/OAuth, whose escrow differs).
    if (kc.type === 'password' && !actor.isAgent && actor.kind !== 'oauth') {
      try {
        const { syncMasterPasswordToBetterAuth } = await import('@/lib/security/masterpass-account-sync');
        await syncMasterPasswordToBetterAuth(String(actor.userId), opts.masterPassword, {
          allowLegacyShort: true,
          unlockProven: true,
        });
      } catch {}
    }

    return {
      success: true,
      unlocked: true,
      mekHex: Buffer.from(mekBytes).toString('hex'),
      mekBase64: Buffer.from(mekBytes).toString('base64'),
      isArgon: !!kc.isArgon,
    };
  },

  async createVaultItem(
    actor: ApiActor,
    body: Record<string, unknown>,
    opts?: { mek?: string | null; workspaceId?: string | null; agentId?: string | null }
  ) {
    requireScope(actor, 'vault:write');
    await ensureVaultV2Columns();
    const name = String(body.name || body.title || '').trim();
    if (!name) badRequest('name required');

    const tables = systemTables();
    const requestedWs = (body.workspaceId || body.projectId || opts?.workspaceId) as string | undefined;
    const wsId = enforceWorkspaceJailing(actor, requestedWs);
    if (!wsId && isWorkspaceJailed(actor)) {
      throw new WorkspaceJailError('Creating personal credentials is forbidden for jailed workspace actors');
    }
    await assertWorkspaceWriteAccess(actor, wsId);
    const agId = (body.agentId || opts?.agentId) as string | undefined;
    const mekBytes = await resolveWorkspaceMekBytes(tables, actor, {
      workspaceId: wsId,
      agentId: agId,
      mek: opts?.mek || (body.mek as string),
      allowProvision: true,
    });

    if (!mekBytes) {
      const err = new Error('Vault creation requires MEK or an Agentic Workspace context (pass X-Kylrix-MEK, mek, or workspaceId)');
      (err as any).status = 400;
      (err as any).code = 'mek_required';
      throw err;
    }

    let rawSecret = body.encrypted_data != null ? String(body.encrypted_data) : (body.encryptedData != null ? String(body.encryptedData) : (body.secret != null ? String(body.secret) : (body.password != null ? String(body.password) : '')));
    let wasGenerated = false;

    const itemType = String(body.itemType || body.type || 'login').slice(0, 50);

    if (!rawSecret && (itemType === 'login')) {
      const genOptions = (body.generateOptions && typeof body.generateOptions === 'object' ? body.generateOptions : {}) as any;
      rawSecret = generateRandomVaultSecret(genOptions);
      wasGenerated = true;
    }

    assertContentLimit(body.notes, CONTENT_LIMITS.vaultNotes, 'Secret notes');
    const payloadToSeal: Record<string, any> = {
      name,
      username: body.username != null ? String(body.username) : null,
      password: rawSecret || null,
      url: body.url != null ? String(body.url) : null,
      notes: body.notes != null ? String(body.notes) : null,
      customFields: body.customFields != null ? (typeof body.customFields === 'object' ? JSON.stringify(body.customFields) : String(body.customFields)) : null,
      cardNumber: body.cardNumber != null ? String(body.cardNumber) : null,
      cardholderName: body.cardholderName != null ? String(body.cardholderName) : null,
      cardExpiry: body.cardExpiry != null ? String(body.cardExpiry) : null,
      cardCVV: body.cardCVV != null ? String(body.cardCVV) : null,
      cardPIN: body.cardPIN != null ? String(body.cardPIN) : null,
    };

    const { encryptedFields, wrappedDek } = await sealRowFields(
      payloadToSeal,
      VAULT_ENCRYPTED_FIELDS.credentials,
      mekBytes
    );

    const itemId = ulid();
    const now = new Date().toISOString();

    const tags = Array.isArray(body.tags) ? body.tags.map(String) : [];

    const row = await tables.createRow({
      databaseId: KYLRIX_CONFIG.DATABASES.VAULT,
      tableId: KYLRIX_CONFIG.TABLES.VAULT.CREDENTIALS || 'credentials',
      rowId: itemId,
      data: {
        userId: actor.userId,
        name: encryptedFields.name || name.slice(0, 100),
        storageVersion: 2,
        username: encryptedFields.username ?? null,
        password: encryptedFields.password ?? null,
        dek: wrappedDek,
        url: encryptedFields.url ?? null,
        notes: encryptedFields.notes ?? null,
        customFields: encryptedFields.customFields ?? null,
        cardNumber: encryptedFields.cardNumber ?? null,
        cardholderName: encryptedFields.cardholderName ?? null,
        cardExpiry: encryptedFields.cardExpiry ?? null,
        cardCVV: encryptedFields.cardCVV ?? null,
        cardPIN: encryptedFields.cardPIN ?? null,
        itemType,
        folderId: body.folderId != null ? String(body.folderId) : null,
        isFavorite: body.isFavorite === true,
        isPinned: body.isPinned === true,
        isDeleted: false,
        isEnv: body.isEnv === true,
        tags,
        ...(wsId ? { isWorkspace: true } : {}),
        createdAt: now,
        updatedAt: now,
      },
      permissions: wsId
        ? [
            Permission.read(Role.any()),
            Permission.update(Role.user(actor.userId)),
            Permission.delete(Role.user(actor.userId)),
          ]
        : [
            Permission.read(Role.user(actor.userId)),
            Permission.update(Role.user(actor.userId)),
            Permission.delete(Role.user(actor.userId)),
          ],
    });

    if (wsId) {
      await linkObjectToWorkspace(tables, wsId, 'credential', itemId, actor.userId, { title: name });
      await linkObjectToWorkspace(tables, wsId, 'secret', itemId, actor.userId, { title: name });
    }

    const createdVaultItem = {
      id: (row as any).$id,
      name,
      storageVersion: 2,
      username: body.username != null ? String(body.username) : null,
      itemType,
      url: body.url != null ? String(body.url) : null,
      folderId: (row as any).folderId,
      isFavorite: !!(row as any).isFavorite,
      isPinned: !!(row as any).isPinned,
      tags,
      secret: rawSecret || null,
      password: rawSecret || null,
      notes: body.notes != null ? String(body.notes) : null,
      customFields: body.customFields ?? null,
      cardNumber: body.cardNumber != null ? String(body.cardNumber) : null,
      cardholderName: body.cardholderName != null ? String(body.cardholderName) : null,
      cardExpiry: body.cardExpiry != null ? String(body.cardExpiry) : null,
      cardCVV: body.cardCVV != null ? String(body.cardCVV) : null,
      cardPIN: body.cardPIN != null ? String(body.cardPIN) : null,
      generated: wasGenerated,
      createdAt: now,
      updatedAt: now,
    };
    await broadcastRealtimeEvent({ tableId: 'credentials', rowId: (row as any).$id, action: 'create', payload: createdVaultItem });
    return createdVaultItem;
  },

  async updateVaultItem(
    actor: ApiActor,
    id: string,
    body: Record<string, unknown>,
    opts?: { mek?: string | null; workspaceId?: string | null; agentId?: string | null }
  ) {
    requireScope(actor, 'vault:write');
    await ensureVaultV2Columns();
    const tables = systemTables();
    const existing = (await tables
      .getRow({
        databaseId: KYLRIX_CONFIG.DATABASES.VAULT,
        tableId: KYLRIX_CONFIG.TABLES.VAULT.CREDENTIALS || 'credentials',
        rowId: id,
      })
      .catch(() => null)) as any;

    // Encrypted vault fields are sealed under the owner's key material. Shared
    // editors are served by the owner's managed escrow; personal (unmanaged)
    // keychains stay owner-only so ciphertext is never re-sealed to a stranger.
    if (!existing) notFound('Vault item not found');
    const isOwner = existing.userId === actor.userId;
    if (!isOwner && !(await hasObjectAccess(actor, 'vault', id, 'update', existing))) {
      notFound('Vault item not found');
    }

    if (body.notes !== undefined) {
      assertContentLimit(body.notes, CONTENT_LIMITS.vaultNotes, 'Secret notes');
    }

    const patch: Record<string, unknown> = {
      updatedAt: new Date().toISOString(),
    };

    if (body.itemType !== undefined) patch.itemType = String(body.itemType).slice(0, 50);
    if (body.folderId !== undefined) patch.folderId = body.folderId == null ? null : String(body.folderId);
    if (body.isFavorite !== undefined) patch.isFavorite = !!body.isFavorite;
    if (body.isPinned !== undefined) patch.isPinned = !!body.isPinned;
    if (body.isEnv !== undefined) patch.isEnv = !!body.isEnv;
    if (body.isPublic !== undefined) patch.isPublic = !!body.isPublic;
    if (body.isGuest !== undefined) patch.isGuest = !!body.isGuest;
    if (body.isShared !== undefined) patch.isShared = !!body.isShared;
    if (body.tags !== undefined && Array.isArray(body.tags)) patch.tags = body.tags.map(String);

    const existingVersion = Number(existing.storageVersion ?? existing.storage_version ?? 1) >= 2 ? 2 : 1;
    const storageVersion = Number(body.storageVersion ?? existingVersion) >= 2 ? 2 : 1;
    if (storageVersion >= 2) patch.storageVersion = 2;

    const hasEncryptedField =
      body.name !== undefined ||
      body.username !== undefined ||
      body.url !== undefined ||
      body.secret !== undefined ||
      body.password !== undefined ||
      body.notes !== undefined ||
      body.customFields !== undefined ||
      body.cardNumber !== undefined ||
      body.cardholderName !== undefined ||
      body.cardExpiry !== undefined ||
      body.cardCVV !== undefined ||
      body.cardPIN !== undefined;

    let sealedFields: Record<string, string | null> | null = null;
    if (hasEncryptedField) {
      const mekBytes = isOwner
        ? await resolveWorkspaceMekBytes(tables, actor, {
            workspaceId: (body.workspaceId || body.projectId || opts?.workspaceId) as string,
            agentId: (body.agentId || opts?.agentId) as string,
            mek: opts?.mek || (body.mek as string),
            allowProvision: true,
          })
        : await resolveOwnerEscrowMek(actor, existing.userId);

      if (!mekBytes) {
        if (!isOwner) lockedSecretError();
        badRequest('Updating encrypted vault fields requires MEK header X-Kylrix-MEK, mek body property, or agentic workspace context');
      }

      const payloadToSeal: Record<string, any> = {};
      if (body.name !== undefined) payloadToSeal.name = String(body.name).trim();
      if (body.username !== undefined) payloadToSeal.username = body.username == null ? null : String(body.username);
      if (body.url !== undefined) payloadToSeal.url = body.url == null ? null : String(body.url);
      if (body.secret !== undefined || body.password !== undefined) {
        payloadToSeal.password = String(body.secret ?? body.password ?? '');
      }
      if (body.notes !== undefined) payloadToSeal.notes = body.notes == null ? null : String(body.notes);
      if (body.customFields !== undefined) {
        payloadToSeal.customFields = body.customFields == null ? null : (typeof body.customFields === 'object' ? JSON.stringify(body.customFields) : String(body.customFields));
      }
      if (body.cardNumber !== undefined) payloadToSeal.cardNumber = body.cardNumber == null ? null : String(body.cardNumber);
      if (body.cardholderName !== undefined) payloadToSeal.cardholderName = body.cardholderName == null ? null : String(body.cardholderName);
      if (body.cardExpiry !== undefined) payloadToSeal.cardExpiry = body.cardExpiry == null ? null : String(body.cardExpiry);
      if (body.cardCVV !== undefined) payloadToSeal.cardCVV = body.cardCVV == null ? null : String(body.cardCVV);
      if (body.cardPIN !== undefined) payloadToSeal.cardPIN = body.cardPIN == null ? null : String(body.cardPIN);

      const { encryptedFields, wrappedDek } = await sealRowFields(
        payloadToSeal,
        Object.keys(payloadToSeal),
        mekBytes,
        existing.dek
      );

      Object.assign(patch, encryptedFields);
      patch.dek = wrappedDek;
      sealedFields = encryptedFields;
    }

    // Merge the stored metadata so partial edits never wipe share flags, tags,
    // folder ids, or the wrapped DEK written by earlier operations.
    const mergedMeta = parseStoredMetadata(existing.metadata);
    for (const key of [
      'itemType', 'folderId', 'isFavorite', 'isPinned', 'isEnv',
      'isPublic', 'isGuest', 'isShared', 'tags', 'dek',
      'totpId', 'faviconUrl', 'attachments',
    ] as const) {
      if ((patch as any)[key] !== undefined) mergedMeta[key] = (patch as any)[key];
    }
    // V1 field ciphertext lives in metadata; force the just-sealed values so a
    // fresh DEK never leaves stale, undecryptable ciphertext behind.
    if (sealedFields) {
      for (const [key, value] of Object.entries(sealedFields)) {
        mergedMeta[key] = value;
      }
    }
    patch.metadata = JSON.stringify(mergedMeta);

    const targetWs = (body.workspaceId || body.projectId || opts?.workspaceId) as string | undefined;
    if (targetWs) {
      patch.isWorkspace = true;
    }

    await tables.updateRow({
      databaseId: KYLRIX_CONFIG.DATABASES.VAULT,
      tableId: KYLRIX_CONFIG.TABLES.VAULT.CREDENTIALS || 'credentials',
      rowId: id,
      data: patch as any,
    });

    if (targetWs && isOwner) {
      await linkObjectToWorkspace(tables, targetWs, 'credential', id, actor.userId, {
        title: (body.name as string) || (existing.name as string),
      });
      await linkObjectToWorkspace(tables, targetWs, 'secret', id, actor.userId, {
        title: (body.name as string) || (existing.name as string),
      });
    }

    const updatedItem = await this.getVaultItem(actor, id, opts);
    await broadcastRealtimeEvent({ tableId: 'credentials', rowId: id, action: 'update', payload: updatedItem });
    return updatedItem;
  },

  async deleteVaultItem(actor: ApiActor, id: string) {
    requireScope(actor, 'vault:write');
    const tables = systemTables();
    const existing = (await tables
      .getRow({
        databaseId: KYLRIX_CONFIG.DATABASES.VAULT,
        tableId: KYLRIX_CONFIG.TABLES.VAULT.CREDENTIALS || 'credentials',
        rowId: id,
      })
      .catch(() => null)) as any;

    if (!existing || !(await hasObjectAccess(actor, 'vault', id, 'delete', existing))) notFound('Vault item not found');

    await tables.updateRow({
      databaseId: KYLRIX_CONFIG.DATABASES.VAULT,
      tableId: KYLRIX_CONFIG.TABLES.VAULT.CREDENTIALS || 'credentials',
      rowId: id,
      data: {
        isDeleted: true,
        updatedAt: new Date().toISOString(),
      },
    });
    await unlinkObjectFromWorkspace(tables, 'credential', id);

    await broadcastRealtimeEvent({ tableId: 'credentials', rowId: id, action: 'delete', payload: { id, $id: id, isDeleted: true } });
    return { id, deleted: true, trashed: true };
  },

  // --- TOTP Secrets ---
  async listTotpSecrets(
    actor: ApiActor,
    limit = 50,
    opts?: { mek?: string | null; workspaceId?: string | null; agentId?: string | null; sealed?: boolean }
  ) {
    requireScope(actor, 'vault:read');
    if (opts?.sealed && actor.category !== 'agent_enclave_token') {
      const err = new Error('Sealed reads require an agent key');
      (err as any).status = 403;
      (err as any).code = 'forbidden';
      throw err;
    }
    const wsId = enforceWorkspaceJailing(actor, opts?.workspaceId);
    if (!wsId && isWorkspaceJailed(actor)) {
      throw new WorkspaceJailError('Personal TOTP access is forbidden for jailed workspace actors');
    }
    const tables = systemTables();
    const lim = Math.min(100, Math.max(1, limit));
    const mekBytes = await resolveWorkspaceMekBytes(tables, actor, { ...opts, workspaceId: wsId });

    let rows: any[] = [];
    if (wsId) {
      const totpIds = await getWorkspaceObjectIds(tables, wsId, 'totp');
      const seen = new Set<string>();

      for (const tid of totpIds) {
        if (seen.has(tid)) continue;
        seen.add(tid);
        const row = (await tables
          .getRow({
            databaseId: KYLRIX_CONFIG.DATABASES.VAULT,
            tableId: KYLRIX_CONFIG.TABLES.VAULT.TOTP_SECRETS || 'totpSecrets',
            rowId: tid,
          })
          .catch(() => null)) as any;

        if (row && (row.userId === actor.userId || (await hasObjectAccess(actor, 'totp', String(tid), 'read', row))) && !row.isDeleted) {
          rows.push(row);
        }
      }
      rows = rows.slice(0, lim);
    } else {
      const linkedIds = await getAllLinkedWorkspaceObjectIds(tables, 'totp');
      const res = await tables.listRows({
        databaseId: KYLRIX_CONFIG.DATABASES.VAULT,
        tableId: KYLRIX_CONFIG.TABLES.VAULT.TOTP_SECRETS || 'totpSecrets',
        queries: [
          Query.equal('userId', actor.userId),
          Query.equal('isDeleted', false),
          Query.orderDesc('$updatedAt'),
          Query.limit(lim),
        ],
      });

      rows = res.rows.filter((r: any) => !r.isWorkspace && !r.projectId && !linkedIds.has(r.$id));
      const foreign = await listForeignObjectRows(
        tables,
        actor,
        'totp',
        KYLRIX_CONFIG.DATABASES.VAULT,
        KYLRIX_CONFIG.TABLES.VAULT.TOTP_SECRETS || 'totpSecrets',
        lim,
        (r) => !r.isDeleted && !r.isTrash && !r.isTrashed,
      );
      const seenIds = new Set(rows.map((r: any) => String(r.$id || r.id)));
      rows = [...rows, ...foreign.filter((r: any) => !seenIds.has(String(r.$id || r.id)))].slice(0, lim);
    }

    const enclave = getEnclave(actor);
    return Promise.all(
      rows.map(async (r: any) => {
        if (opts?.sealed) {
          return shapeSealedTotpSecret(r, VAULT_ENCRYPTED_FIELDS.totpSecrets);
        }
        let unsealed: Record<string, any> = {};
        if (mekBytes) {
          unsealed = await unsealRowFields(r, VAULT_ENCRYPTED_FIELDS.totpSecrets, mekBytes);
        } else if (enclave) {
          unsealed =
            (await unsealRowWithEnclave(
              enclave,
              `totp:${r.$id}` as AetResourceKey,
              r,
              VAULT_ENCRYPTED_FIELDS.totpSecrets
            )) || {};
        }

        return shapeTotpSecret(r, {
          unsealed,
          hasMek: !!mekBytes || (enclave && Object.keys(unsealed).length > 0),
          looksEncrypted,
        });
      }),
    );
  },

  async getTotpSecret(
    actor: ApiActor,
    id: string,
    opts?: { mek?: string | null; workspaceId?: string | null; agentId?: string | null; sealed?: boolean }
  ) {
    requireScope(actor, 'vault:read');
    if (opts?.sealed && actor.category !== 'agent_enclave_token') {
      const err = new Error('Sealed reads require an agent key');
      (err as any).status = 403;
      (err as any).code = 'forbidden';
      throw err;
    }
    const tables = systemTables();
    const r = (await tables
      .getRow({
        databaseId: KYLRIX_CONFIG.DATABASES.VAULT,
        tableId: KYLRIX_CONFIG.TABLES.VAULT.TOTP_SECRETS || 'totpSecrets',
        rowId: id,
      })
      .catch(() => null)) as any;

    const allowed = r ? await hasObjectAccess(actor, 'totp', id, 'read', r) : false;
    if (!allowed || r.isDeleted || r.isTrash || r.isTrashed) {
      notFound('TOTP secret not found');
    }
    if (r.userId === actor.userId) {
      await assertObjectInWorkspace(tables, actor, 'totp', id, r);
    }

    if (opts?.sealed) {
      return shapeSealedTotpSecret(r, VAULT_ENCRYPTED_FIELDS.totpSecrets);
    }

    const mekBytes = await resolveWorkspaceMekBytes(tables, actor, opts);
    let unsealed: Record<string, any> = mekBytes
      ? await unsealRowFields(r, VAULT_ENCRYPTED_FIELDS.totpSecrets, mekBytes)
      : {};
    const enclave = getEnclave(actor);
    if (!mekBytes && enclave) {
      const viaEnclave = await unsealRowWithEnclave(
        enclave,
        `totp:${r.$id}` as AetResourceKey,
        r,
        VAULT_ENCRYPTED_FIELDS.totpSecrets
      );
      if (viaEnclave) unsealed = viaEnclave;
    }

    return shapeTotpSecret(r, {
      unsealed,
      hasMek: !!mekBytes || (enclave && Object.keys(unsealed).length > 0),
      looksEncrypted,
    });
  },

  /**
   * Guest read for /vault/totp/<id>[/<dek>] share links. Mirrors
   * getPublicVaultItem: only rows published via isPublic/isGuest are readable,
   * and ciphertext is returned so the share page can decrypt client-side.
   */
  async getPublicTotpSecret(
    idOrShareUrl: string,
    opts?: { shareKey?: string | null; exposeCiphertext?: boolean }
  ) {
    const tables = systemTables();
    let cleanId = idOrShareUrl.trim();
    let extractedKey = opts?.shareKey || null;

    if (cleanId.includes('/vault/totp/')) {
      const rest = cleanId.split('/vault/totp/')[1].split(/[#?]/)[0];
      const parts = rest.split('/').filter(Boolean);
      cleanId = parts[0];
      // parts[1] is the DEK for seed links; 'temp' marks a 60s token
      // (seed lives client-side, nothing to unseal server-side).
      if (!extractedKey && parts[1] && parts[1] !== 'temp') extractedKey = parts[1];
    } else if (cleanId.includes('/vault/')) {
      const parts = cleanId.split('/vault/')[1].split(/[#\/?]/);
      cleanId = parts[0];
      if (parts[1] && !extractedKey) extractedKey = parts[1];
    } else if (cleanId.includes('#')) {
      const [id, key] = cleanId.split('#');
      cleanId = id;
      if (key && !extractedKey) extractedKey = key;
    } else if (cleanId.includes('/') && !cleanId.startsWith('http')) {
      const [id, key] = cleanId.split('/');
      cleanId = id;
      if (key && !extractedKey) extractedKey = key;
    }

    const r = (await tables
      .getRow({
        databaseId: KYLRIX_CONFIG.DATABASES.VAULT,
        tableId: KYLRIX_CONFIG.TABLES.VAULT.TOTP_SECRETS || 'totpSecrets',
        rowId: cleanId,
      })
      .catch(() => null)) as any;

    if (!r || r.isDeleted || r.isTrash || r.isTrashed || (!r.isPublic && !r.isGuest)) {
      notFound('Public TOTP secret not found or is not shared publicly');
    }

    const { unsealed, keyUsed } = await unsealRowWithAnyKey(
      r,
      VAULT_ENCRYPTED_FIELDS.totpSecrets,
      { shareKey: extractedKey }
    );

    return {
      ...shapeTotpSecret(r, {
        unsealed,
        hasMek: !!keyUsed,
        exposeCiphertext: opts?.exposeCiphertext !== false,
        looksEncrypted,
      }),
      isPublic: true,
    };
  },

  async createTotpSecret(
    actor: ApiActor,
    body: Record<string, unknown>,
    opts?: { mek?: string | null; workspaceId?: string | null; agentId?: string | null }
  ) {
    requireScope(actor, 'vault:write');
    const secretKey = String(body.secretKey || body.secret || '').trim();
    if (!secretKey) badRequest('secretKey required');

    const tables = systemTables();
    const requestedWs = (body.workspaceId || body.projectId || opts?.workspaceId) as string | undefined;
    const wsId = enforceWorkspaceJailing(actor, requestedWs);
    if (!wsId && isWorkspaceJailed(actor)) {
      throw new WorkspaceJailError('Creating personal TOTP secrets is forbidden for jailed workspace actors');
    }
    const agId = (body.agentId || opts?.agentId) as string | undefined;
    const mekBytes = await resolveWorkspaceMekBytes(tables, actor, {
      workspaceId: wsId,
      agentId: agId,
      mek: opts?.mek || (body.mek as string),
      allowProvision: true,
    });

    if (!mekBytes) {
      const err = new Error('TOTP creation requires MEK or an Agentic Workspace context (pass X-Kylrix-MEK, mek, or workspaceId)');
      (err as any).status = 400;
      (err as any).code = 'mek_required';
      throw err;
    }

    const issuer = String(body.issuer || body.name || body.title || 'App').trim();
    const accountName = body.accountName != null ? String(body.accountName).trim() : null;
    const url = body.url != null ? String(body.url).trim() : null;

    const payloadToSeal: Record<string, any> = {
      issuer,
      accountName,
      secretKey,
      url,
    };

    const { encryptedFields, wrappedDek } = await sealRowFields(
      payloadToSeal,
      VAULT_ENCRYPTED_FIELDS.totpSecrets,
      mekBytes
    );

    const tags = Array.isArray(body.tags) ? body.tags.map(String) : [];
    const itemId = ulid();
    const now = new Date().toISOString();

    const row = await tables.createRow({
      databaseId: KYLRIX_CONFIG.DATABASES.VAULT,
      tableId: KYLRIX_CONFIG.TABLES.VAULT.TOTP_SECRETS || 'totpSecrets',
      rowId: itemId,
      data: {
        userId: actor.userId,
        issuer: encryptedFields.issuer || issuer.slice(0, 100),
        accountName: encryptedFields.accountName ?? null,
        secretKey: encryptedFields.secretKey ?? null,
        dek: wrappedDek,
        url: encryptedFields.url ?? null,
        algorithm: String(body.algorithm || 'SHA1'),
        digits: Number(body.digits || 6),
        period: Number(body.period || 30),
        folderId: body.folderId != null ? String(body.folderId) : null,
        isFavorite: body.isFavorite === true,
        isDeleted: false,
        tags,
        ...(wsId ? { isWorkspace: true } : {}),
        createdAt: now,
        updatedAt: now,
      },
      permissions: wsId
        ? [
            Permission.read(Role.any()),
            Permission.update(Role.user(actor.userId)),
            Permission.delete(Role.user(actor.userId)),
          ]
        : [
            Permission.read(Role.user(actor.userId)),
            Permission.update(Role.user(actor.userId)),
            Permission.delete(Role.user(actor.userId)),
          ],
    });

    if (wsId) {
      await linkObjectToWorkspace(tables, wsId, 'totp', itemId, actor.userId, { title: issuer });
    }

    const createdTotp = {
      id: (row as any).$id,
      issuer,
      accountName,
      url,
      algorithm: (row as any).algorithm,
      digits: (row as any).digits,
      period: (row as any).period,
      folderId: (row as any).folderId,
      isFavorite: !!(row as any).isFavorite,
      tags,
      secretKey,
      createdAt: now,
      updatedAt: now,
    };
    await broadcastRealtimeEvent({ tableId: 'totpSecrets', rowId: (row as any).$id, action: 'create', payload: createdTotp });
    return createdTotp;
  },

  async updateTotpSecret(
    actor: ApiActor,
    id: string,
    body: Record<string, unknown>,
    opts?: { mek?: string | null; workspaceId?: string | null; agentId?: string | null }
  ) {
    requireScope(actor, 'vault:write');
    const tables = systemTables();
    const existing = (await tables
      .getRow({
        databaseId: KYLRIX_CONFIG.DATABASES.VAULT,
        tableId: KYLRIX_CONFIG.TABLES.VAULT.TOTP_SECRETS || 'totpSecrets',
        rowId: id,
      })
      .catch(() => null)) as any;

    if (!existing || existing.userId !== actor.userId) notFound('TOTP secret not found');

    const patch: Record<string, unknown> = {
      updatedAt: new Date().toISOString(),
    };

    if (body.algorithm !== undefined) patch.algorithm = String(body.algorithm);
    if (body.digits !== undefined) patch.digits = Number(body.digits);
    if (body.period !== undefined) patch.period = Number(body.period);
    if (body.folderId !== undefined) patch.folderId = body.folderId == null ? null : String(body.folderId);
    if (body.isFavorite !== undefined) patch.isFavorite = !!body.isFavorite;
    if (body.isPublic !== undefined) patch.isPublic = !!body.isPublic;
    if (body.isGuest !== undefined) patch.isGuest = !!body.isGuest;
    if (body.isShared !== undefined) patch.isShared = !!body.isShared;
    if (body.tags !== undefined && Array.isArray(body.tags)) patch.tags = body.tags.map(String);

    const hasEncryptedField =
      body.issuer !== undefined ||
      body.name !== undefined ||
      body.accountName !== undefined ||
      body.secretKey !== undefined ||
      body.secret !== undefined ||
      body.url !== undefined;

    if (hasEncryptedField) {
      const mekBytes = await resolveWorkspaceMekBytes(tables, actor, {
        workspaceId: (body.workspaceId || body.projectId || opts?.workspaceId) as string,
        agentId: (body.agentId || opts?.agentId) as string,
        mek: opts?.mek || (body.mek as string),
        allowProvision: true,
      });

      if (!mekBytes) {
        badRequest('Updating encrypted TOTP fields requires MEK header X-Kylrix-MEK, mek body property, or agentic workspace context');
      }

      const payloadToSeal: Record<string, any> = {};
      if (body.issuer !== undefined || body.name !== undefined) {
        payloadToSeal.issuer = String(body.issuer ?? body.name ?? '').trim();
      }
      if (body.accountName !== undefined) payloadToSeal.accountName = body.accountName == null ? null : String(body.accountName);
      if (body.secretKey !== undefined || body.secret !== undefined) {
        payloadToSeal.secretKey = String(body.secretKey ?? body.secret ?? '').trim();
      }
      if (body.url !== undefined) payloadToSeal.url = body.url == null ? null : String(body.url);

      const { encryptedFields, wrappedDek } = await sealRowFields(
        payloadToSeal,
        Object.keys(payloadToSeal),
        mekBytes,
        existing.dek
      );

      Object.assign(patch, encryptedFields);
      patch.dek = wrappedDek;
    }

    // Same metadata merge rule as vault items: keep share flags and wrapped DEK.
    const mergedMeta = parseStoredMetadata(existing.metadata);
    for (const key of [
      'accountName', 'issuer', 'algorithm', 'digits', 'period', 'url',
      'folderId', 'tags', 'dek', 'isPinned', 'isFavorite',
      'isPublic', 'isGuest', 'isShared',
    ] as const) {
      if ((patch as any)[key] !== undefined) mergedMeta[key] = (patch as any)[key];
    }
    patch.metadata = JSON.stringify(mergedMeta);

    const targetWs = (body.workspaceId || body.projectId || opts?.workspaceId) as string | undefined;
    if (targetWs) {
      patch.isWorkspace = true;
      patch.projectId = targetWs;
    }

    await tables.updateRow({
      databaseId: KYLRIX_CONFIG.DATABASES.VAULT,
      tableId: KYLRIX_CONFIG.TABLES.VAULT.TOTP_SECRETS || 'totpSecrets',
      rowId: id,
      data: patch as any,
    });

    if (targetWs) {
      await linkObjectToWorkspace(tables, targetWs, 'totp', id, actor.userId, {
        title: (body.issuer || existing.issuer) as string,
      });
    }

    const updatedTotp = await this.getTotpSecret(actor, id, opts);
    await broadcastRealtimeEvent({ tableId: 'totpSecrets', rowId: id, action: 'update', payload: updatedTotp });
    return updatedTotp;
  },

  async deleteTotpSecret(actor: ApiActor, id: string) {
    requireScope(actor, 'vault:write');
    const tables = systemTables();
    const existing = (await tables
      .getRow({
        databaseId: KYLRIX_CONFIG.DATABASES.VAULT,
        tableId: KYLRIX_CONFIG.TABLES.VAULT.TOTP_SECRETS || 'totpSecrets',
        rowId: id,
      })
      .catch(() => null)) as any;

    if (!existing || !(await hasObjectAccess(actor, 'totp', id, 'delete', existing))) notFound('TOTP secret not found');

    await tables.updateRow({
      databaseId: KYLRIX_CONFIG.DATABASES.VAULT,
      tableId: KYLRIX_CONFIG.TABLES.VAULT.TOTP_SECRETS || 'totpSecrets',
      rowId: id,
      data: {
        isDeleted: true,
        updatedAt: new Date().toISOString(),
      },
    });
    await unlinkObjectFromWorkspace(tables, 'totp', id);

    await broadcastRealtimeEvent({ tableId: 'totpSecrets', rowId: id, action: 'delete', payload: { id, $id: id, isDeleted: true } });
    return { id, deleted: true, trashed: true };
  },

  async listTrash(actor: ApiActor, limit = 50, opts?: { kind?: string | null }) {
    if (!actor.scopes.includes('trash:read') && !actor.scopes.includes('notes:read') && !actor.scopes.includes('vault:read')) {
      requireScope(actor, 'trash:read');
    }
    const tables = systemTables();
    const targetKind = opts?.kind ? String(opts.kind).toLowerCase() : null;
    const items: any[] = [];
    const lim = Math.min(100, Math.max(1, limit));

    // 1. Trashed Notes
    if (!targetKind || targetKind === 'note' || targetKind === 'notes') {
      const notesRes = await tables.listRows({
        databaseId: DB,
        tableId: NOTES,
        queries: [
          Query.equal('userId', actor.userId),
          Query.equal('isDeleted', true),
          Query.orderDesc('$updatedAt'),
          Query.limit(lim),
        ],
      }).catch(() => ({ rows: [] as any[] }));
      for (const r of notesRes.rows) {
        items.push(shapeTrashNoteItem(r));
      }
    }

    // 2. Trashed Goals / Tasks
    if (!targetKind || targetKind === 'goal' || targetKind === 'goals' || targetKind === 'task' || targetKind === 'tasks') {
      const tasksRes = await tables.listRows({
        databaseId: FLOW_DB,
        tableId: TASKS,
        queries: [
          Query.equal('userId', actor.userId),
          Query.equal('isDeleted', true),
          Query.orderDesc('$updatedAt'),
          Query.limit(lim),
        ],
      }).catch(() => ({ rows: [] as any[] }));
      for (const r of tasksRes.rows) {
        items.push(shapeTrashGoalItem(r));
      }
    }

    // 3. Trashed Vault Credentials
    if (!targetKind || targetKind === 'vault' || targetKind === 'secret' || targetKind === 'credential' || targetKind === 'credentials') {
      const vaultRes = await tables.listRows({
        databaseId: KYLRIX_CONFIG.DATABASES.VAULT,
        tableId: KYLRIX_CONFIG.TABLES.VAULT.CREDENTIALS || 'credentials',
        queries: [
          Query.equal('userId', actor.userId),
          Query.equal('isDeleted', true),
          Query.orderDesc('$updatedAt'),
          Query.limit(lim),
        ],
      }).catch(() => ({ rows: [] as any[] }));
      for (const r of vaultRes.rows) {
        items.push(shapeTrashVaultItem(r));
      }
    }

    // 4. Trashed Events
    if (!targetKind || targetKind === 'event' || targetKind === 'events') {
      const eventRes = await tables.listRows({
        databaseId: FLOW_DB,
        tableId: 'events',
        queries: [
          Query.equal('userId', actor.userId),
          Query.equal('isDeleted', true),
          Query.orderDesc('$updatedAt'),
          Query.limit(lim),
        ],
      }).catch(() => ({ rows: [] as any[] }));
      for (const r of eventRes.rows) {
        items.push(shapeTrashEventItem(r));
      }
    }

    // 5. Trashed Forms
    if (!targetKind || targetKind === 'form' || targetKind === 'forms') {
      const formRes = await tables.listRows({
        databaseId: FLOW_DB,
        tableId: 'forms',
        queries: [
          Query.equal('userId', actor.userId),
          Query.equal('isDeleted', true),
          Query.orderDesc('$updatedAt'),
          Query.limit(lim),
        ],
      }).catch(() => ({ rows: [] as any[] }));
      for (const r of formRes.rows) {
        items.push(shapeTrashFormItem(r));
      }
    }

    items.sort((a, b) => new Date(b.deletedAt || 0).getTime() - new Date(a.deletedAt || 0).getTime());
    const jailedWs = getJailedWorkspaceId(actor);
    if (jailedWs) {
      const filteredItems: any[] = [];
      for (const item of items) {
        try {
          await assertObjectInWorkspace(tables, actor, item.kind || 'note', item.id);
          filteredItems.push(item);
        } catch {}
      }
      return filteredItems.slice(0, lim);
    }
    return items.slice(0, lim);
  },

  async restoreTrash(actor: ApiActor, body: Record<string, unknown>) {
    if (!actor.scopes.includes('trash:write') && !actor.scopes.includes('notes:write') && !actor.scopes.includes('vault:write')) {
      requireScope(actor, 'trash:write');
    }
    const id = String(body.id || body.resourceId || '').trim();
    if (!id) badRequest('id required');
    const kind = String(body.kind || body.type || 'note').toLowerCase();
    const tables = systemTables();
    await assertTrashItemOwner(tables, actor, kind, id);
    const now = new Date().toISOString();

    const targetTbl = kind === 'goal' || kind === 'task' ? TASKS : (kind === 'vault' || kind === 'secret' || kind === 'credential' ? 'credentials' : kind === 'event' ? 'events' : kind === 'form' ? 'forms' : NOTES);

    if (kind === 'vault' || kind === 'secret' || kind === 'credential') {
      await tables.updateRow({
        databaseId: KYLRIX_CONFIG.DATABASES.VAULT,
        tableId: KYLRIX_CONFIG.TABLES.VAULT.CREDENTIALS || 'credentials',
        rowId: id,
        data: { isDeleted: false, updatedAt: now },
      });
      await broadcastRealtimeEvent({ tableId: targetTbl, rowId: id, action: 'update', payload: { id, $id: id, isDeleted: false, isTrash: false } });
      return { id, kind: 'vault', restored: true };
    }

    if (kind === 'note') {
      await tables.updateRow({
        databaseId: DB,
        tableId: NOTES,
        rowId: id,
        data: { isDeleted: false, isTrash: false, updatedAt: now },
      });
      await broadcastRealtimeEvent({ tableId: targetTbl, rowId: id, action: 'update', payload: { id, $id: id, isDeleted: false, isTrash: false } });
      return { id, kind: 'note', restored: true };
    }

    if (kind === 'goal' || kind === 'task') {
      await tables.updateRow({
        databaseId: FLOW_DB,
        tableId: TASKS,
        rowId: id,
        data: { isDeleted: false, isTrash: false, status: 'todo', updatedAt: now },
      });
      await broadcastRealtimeEvent({ tableId: targetTbl, rowId: id, action: 'update', payload: { id, $id: id, isDeleted: false, isTrash: false } });
      return { id, kind: 'goal', restored: true };
    }

    if (kind === 'event') {
      await tables.updateRow({
        databaseId: FLOW_DB,
        tableId: 'events',
        rowId: id,
        data: { isDeleted: false, isTrash: false, updatedAt: now },
      });
      await broadcastRealtimeEvent({ tableId: targetTbl, rowId: id, action: 'update', payload: { id, $id: id, isDeleted: false, isTrash: false } });
      return { id, kind: 'event', restored: true };
    }

    if (kind === 'form') {
      await tables.updateRow({
        databaseId: FLOW_DB,
        tableId: 'forms',
        rowId: id,
        data: { isDeleted: false, isTrash: false, updatedAt: now },
      });
      await broadcastRealtimeEvent({ tableId: targetTbl, rowId: id, action: 'update', payload: { id, $id: id, isDeleted: false, isTrash: false } });
      return { id, kind: 'form', restored: true };
    }

    badRequest(`Unknown trash kind: ${kind}`);
  },

  async purgeTrash(actor: ApiActor, body: Record<string, unknown>) {
    requireScope(actor, 'trash:write');
    const id = String(body.id || body.resourceId || '').trim();
    if (!id) badRequest('id required');
    const kind = String(body.kind || body.type || 'note').toLowerCase();
    const tables = systemTables();
    await assertTrashItemOwner(tables, actor, kind, id);

    const targetTbl = kind === 'goal' || kind === 'task' ? TASKS : (kind === 'vault' || kind === 'secret' || kind === 'credential' ? 'credentials' : kind === 'event' ? 'events' : kind === 'form' ? 'forms' : NOTES);

    if (kind === 'vault' || kind === 'secret' || kind === 'credential') {
      await tables.deleteRow({
        databaseId: KYLRIX_CONFIG.DATABASES.VAULT,
        tableId: KYLRIX_CONFIG.TABLES.VAULT.CREDENTIALS || 'credentials',
        rowId: id,
      });
      await broadcastRealtimeEvent({ tableId: targetTbl, rowId: id, action: 'delete', payload: { id, $id: id, purged: true } });
      return { id, kind: 'vault', purged: true };
    }

    if (kind === 'note') {
      await tables.deleteRow({ databaseId: DB, tableId: NOTES, rowId: id });
      await broadcastRealtimeEvent({ tableId: targetTbl, rowId: id, action: 'delete', payload: { id, $id: id, purged: true } });
      return { id, kind: 'note', purged: true };
    }

    if (kind === 'goal' || kind === 'task') {
      await tables.deleteRow({ databaseId: FLOW_DB, tableId: TASKS, rowId: id });
      await broadcastRealtimeEvent({ tableId: targetTbl, rowId: id, action: 'delete', payload: { id, $id: id, purged: true } });
      return { id, kind: 'goal', purged: true };
    }

    if (kind === 'event') {
      await tables.deleteRow({ databaseId: FLOW_DB, tableId: 'events', rowId: id });
      await broadcastRealtimeEvent({ tableId: targetTbl, rowId: id, action: 'delete', payload: { id, $id: id, purged: true } });
      return { id, kind: 'event', purged: true };
    }

    if (kind === 'form') {
      await tables.deleteRow({ databaseId: FLOW_DB, tableId: 'forms', rowId: id });
      await broadcastRealtimeEvent({ tableId: targetTbl, rowId: id, action: 'delete', payload: { id, $id: id, purged: true } });
      return { id, kind: 'form', purged: true };
    }

    badRequest(`Unknown trash kind: ${kind}`);
  },

  deriveAgentIdentityKeys(): { mekHex: string; publicKey: string } {
    const mek = crypto.randomBytes(32);
    const identity = crypto.randomBytes(32);
    return {
      mekHex: mek.toString('hex'),
      publicKey: `agent_${identity.toString('hex')}`,
    };
  },

  async listThreads(
    actor: ApiActor,
    limit = 25,
    opts?: { parentKind?: string; parentId?: string },
  ) {
    requireScope(actor, 'chats:read');
    const { ThreadService } = await import('@/lib/services/threads');
    if (opts?.parentKind && opts?.parentId) {
      return ThreadService.listForParent(opts.parentKind, opts.parentId, limit);
    }
    return ThreadService.listForOwner(actor.userId, limit);
  },

  async ensureThread(actor: ApiActor, body: Record<string, unknown>) {
    requireScope(actor, 'chats:write');
    const { parentKind, parentId } = resolveParentRef(body);
    if (!parentKind || !parentId) badRequest('parent_kind and parent_id required');
    const { ThreadService } = await import('@/lib/services/threads');
    const result = await ThreadService.getOrCreate({
      parentKind,
      parentId,
      channel: body.channel != null ? String(body.channel) : undefined,
      ownerId: actor.userId,
      title: body.title != null ? String(body.title) : undefined,
      isPublic: body.isPublic === true,
      legacyNoteId: body.legacyNoteId != null ? String(body.legacyNoteId) : null,
    });
    return result;
  },

  async getThread(actor: ApiActor, id: string) {
    requireScope(actor, 'chats:read');
    const { ThreadService } = await import('@/lib/services/threads');
    const thread = await ThreadService.getById(id);
    if (!thread) return notFound('Thread not found');
    if (thread.ownerId !== actor.userId && !thread.isPublic) return notFound('Thread not found');
    return thread;
  },

  async listThreadMessages(
    actor: ApiActor,
    threadId: string,
    limit = 50,
    opts?: { rootMessageId?: string; parentMessageId?: string; topLevelOnly?: boolean },
  ) {
    requireScope(actor, 'chats:read');
    await this.getThread(actor, threadId);
    const { ThreadService } = await import('@/lib/services/threads');
    return ThreadService.listMessages(threadId, {
      limit,
      rootMessageId: opts?.rootMessageId,
      parentMessageId: opts?.parentMessageId,
      topLevelOnly: opts?.topLevelOnly,
      includeLegacyComments: true,
    });
  },

  async createThreadMessage(actor: ApiActor, threadId: string, body: Record<string, unknown>) {
    requireScope(actor, 'chats:write');
    await this.getThread(actor, threadId);
    const text = String(body.content ?? body.text ?? '').trim();
    if (!text) badRequest('content required');
    const { ThreadService } = await import('@/lib/services/threads');
    const threadMsg = await ThreadService.postMessage({
      threadId,
      userId: actor.userId,
      content: text,
      parentMessageId:
        body.parentMessageId != null
          ? String(body.parentMessageId)
          : body.parentCommentId != null
            ? String(body.parentCommentId)
            : null,
      contentType: body.contentType != null ? String(body.contentType) : 'text',
      metadata: body.metadata != null ? String(body.metadata) : null,
      isVoice: body.isVoice === true,
      isEncrypted: body.isEncrypted === true,
    });
    await broadcastRealtimeEvent({ tableId: 'thread_messages', rowId: threadMsg.id, action: 'create', payload: threadMsg });
    await broadcastRealtimeEvent({ tableId: 'threads', rowId: threadId, action: 'update', payload: { id: threadId, updatedAt: new Date().toISOString() } });
    return threadMsg;
  },

  async getWorkspaceThread(actor: ApiActor, workspaceId: string) {
    requireScope(actor, 'chats:read');
    requireScope(actor, 'workspaces:read');
    const tables = systemTables();
    const project = (await tables
      .getRow({ databaseId: FLOW_DB, tableId: 'projects', rowId: workspaceId })
      .catch(() => null)) as any;
    if (!project) notFound('Workspace not found');

    const { ThreadService } = await import('@/lib/services/threads');
    let legacyNoteId: string | null = null;
    try {
      const meta = JSON.parse(project.metadata || '{}');
      legacyNoteId = meta.discussionNoteId || null;
    } catch {
      legacyNoteId = null;
    }

    const { thread, created } = await ThreadService.getOrCreate({
      parentKind: 'workspace',
      parentId: workspaceId,
      channel: ThreadService.CHANNEL_GENERAL,
      ownerId: project.ownerId || actor.userId,
      title: `${project.title || 'Workspace'} discussion`,
      legacyNoteId: project.primaryThreadId ? null : legacyNoteId,
    });

    // Prefer stamped primaryThreadId; adopt legacy if present
    if (legacyNoteId && !thread.legacyNoteId) {
      await ThreadService.adoptLegacyNote({
        parentKind: 'workspace',
        parentId: workspaceId,
        ownerId: project.ownerId || actor.userId,
        legacyNoteId,
        title: `${project.title || 'Workspace'} discussion`,
      });
    }

    const fresh = (await ThreadService.getById(thread.id)) || thread;
    if (fresh.ownerId !== actor.userId && project.ownerId !== actor.userId && !fresh.isPublic) {
      notFound('Thread not found');
    }
    const messages = await ThreadService.listMessages(fresh.id, {
      limit: 100,
      includeLegacyComments: true,
    });
    return {
      workspaceId,
      threadId: fresh.id,
      thread: fresh,
      messages,
      created,
    };
  },

  async replyWorkspaceThread(
    actor: ApiActor,
    workspaceId: string,
    body: Record<string, unknown>,
  ) {
    requireScope(actor, 'chats:write');
    requireScope(actor, 'workspaces:read');
    const pack = await this.getWorkspaceThread(actor, workspaceId);
    if (!pack.threadId) badRequest('Workspace has no discussion thread');
    return this.createThreadMessage(actor, pack.threadId, body);
  },

  async ensureNoteDiscussion(actor: ApiActor, noteId: string) {
    requireScope(actor, 'chats:write');
    requireScope(actor, 'notes:read');
    const note = await requireObjectAccess(actor, 'note', noteId, 'read', 'Idea not found');
    const { ThreadService } = await import('@/lib/services/threads');
    return ThreadService.getOrCreate({
      parentKind: 'note',
      parentId: noteId,
      channel: ThreadService.CHANNEL_DISCUSS,
      ownerId: String(note.userId || actor.userId),
      title: 'Discussion',
    });
  },

  async ensureGoalDiscussion(actor: ApiActor, goalId: string) {
    requireScope(actor, 'chats:write');
    requireScope(actor, 'goals:read');
    const goal = await requireObjectAccess(actor, 'goal', goalId, 'read', 'Goal not found');
    const { ThreadService } = await import('@/lib/services/threads');
    return ThreadService.getOrCreate({
      parentKind: 'goal',
      parentId: goalId,
      channel: ThreadService.CHANNEL_DISCUSS,
      ownerId: String(goal.userId || actor.userId),
      title: 'Goal discussion',
    });
  },

  async listTags(actor: ApiActor, limit = 50) {
    requireScope(actor, 'tags:read');
    const tables = systemTables();
    const res = await tables.listRows({
      databaseId: DB,
      tableId: TAGS_TABLE,
      queries: [
        Query.equal('userId', actor.userId),
        Query.limit(Math.min(200, Math.max(1, limit))),
      ],
    });
    return res.rows.map((r: any) => shapeTag(r));
  },

  async createTag(actor: ApiActor, body: Record<string, unknown>) {
    requireScope(actor, 'tags:write');
    const name = String(body.name || '').trim();
    if (!name) badRequest('Tag name is required');
    const tables = systemTables();
    const now = new Date().toISOString();
    const nameLower = name.toLowerCase();

    const existing = await tables
      .listRows({
        databaseId: DB,
        tableId: TAGS_TABLE,
        queries: [Query.equal('userId', actor.userId), Query.equal('nameLower', nameLower), Query.limit(1)],
      })
      .catch(() => ({ rows: [] as any[] }));

    if (existing.rows && existing.rows.length > 0) {
      return shapeTag(existing.rows[0]);
    }

    const color = typeof body.color === 'string' ? body.color : '#A855F7';
    const description = typeof body.description === 'string' ? body.description : '';
    const created = await tables.createRow({
      databaseId: DB,
      tableId: TAGS_TABLE,
      rowId: ulid(),
      data: {
        name,
        nameLower,
        userId: actor.userId,
        isPublic: !!body.isPublic,
        isGuest: !!body.isGuest,
        usageCount: 0,
        metadata: JSON.stringify({ color, description }),
        createdAt: now,
        updatedAt: now,
      },
      permissions: [Permission.read(Role.any()), Permission.update(Role.user(actor.userId))],
    });

    const shapedTag = shapeTag(created);
    await broadcastRealtimeEvent({ tableId: TAGS_TABLE, rowId: (created as any).$id || shapedTag.id, action: 'create', payload: shapedTag });
    return shapedTag;
  },

  async deleteTag(actor: ApiActor, id: string) {
    if (actor.isAgent || actor.category === 'agentic_pat') {
      forbidden('Autonomous agents cannot delete user tags. Tag deletion requires human owner authorization.');
    }
    requireScope(actor, 'tags:write');
    const tables = systemTables();
    await tables.deleteRow({
      databaseId: DB,
      tableId: TAGS_TABLE,
      rowId: id,
    });
    await broadcastRealtimeEvent({ tableId: TAGS_TABLE, rowId: id, action: 'delete', payload: { id, $id: id } });
    return { id, deleted: true };
  },

  async listObjects(actor: ApiActor, limit = 50) {
    requireScope(actor, 'objects:read');
    // Appwrite-era `objects` is dead. Object links live in `workspace_objects`
    // and are only meaningful inside a workspace the actor can actually see.
    const { db } = await import('@/lib/db');
    const schema = await import('@/lib/db/schema');
    const { desc, inArray } = await import('drizzle-orm');
    const { listWorkspacesTurso } = await import('@/lib/actions/turso-ops');

    const workspaces = await listWorkspacesTurso(actor.userId).catch(() => ({ rows: [] as any[] }));
    const workspaceIds = (workspaces.rows || []).map((w: any) => String(w.id)).filter(Boolean);
    if (!workspaceIds.length) return [];

    const rows = await db
      .select()
      .from(schema.workspaceObjects)
      .where(inArray(schema.workspaceObjects.workspaceId, workspaceIds))
      .orderBy(desc(schema.workspaceObjects.createdAt))
      .limit(Math.min(200, Math.max(1, limit)));

    return rows.map((r: any) => ({
      id: r.id,
      parentKind: 'workspace',
      parentId: r.workspaceId,
      childKind: r.entityKind,
      childId: r.entityId,
      createdAt: r.createdAt || null,
    }));
  },

  async getAgentSession(actor: ApiActor, id: string) {
    requireScope(actor, 'agents:read');
    const tables = systemTables();
    const row = await requireObjectAccess(actor, 'agent_session', id, 'read', 'Session not found');
    await assertObjectInWorkspace(tables, actor, 'agent_session', id, row);
    if (row.harness) requireScope(actor, 'agents:harness');
    return shapeAgentSessionDetail(row);
  },

  async deleteAgentSession(actor: ApiActor, id: string) {
    requireScope(actor, 'agents:write');
    const current = await requireObjectAccess(actor, 'agent_session', id, 'delete', 'Session not found');
    const tables = systemTables();
    await assertObjectInWorkspace(tables, actor, 'agent_session', id, current);
    try {
      const { ensureAgentSessionSchema } = await import('@/lib/services/internal/agent-session-schema');
      await ensureAgentSessionSchema();
      const { db } = await import('@/lib/db');
      const schemaModule = await import('@/lib/db/schema');
      const { eq } = await import('drizzle-orm');
      await db.delete(schemaModule.agenticSessionMessages).where(eq(schemaModule.agenticSessionMessages.sessionId, id));
    } catch {
      /* messages table may not exist yet on legacy deployments */
    }
    await tables.deleteRow({ databaseId: FLOW_DB, tableId: 'agentic_sessions', rowId: id });
    return { id, deleted: true };
  },

  async syncHandshake(actor: ApiActor) {
    await assertCloudSyncPaidActor(actor);
    const { isSelfHostedDeployment, isKylrixCloud } = await import('@/lib/deployment/surface');
    const tables = systemTables();
    let keychainCount = 0;
    try {
      const res = await tables.listRows({
        databaseId: KYLRIX_CONFIG.DATABASES.VAULT,
        tableId: KYLRIX_CONFIG.TABLES.VAULT.KEYCHAIN,
        queries: [Query.equal('userId', actor.userId), Query.limit(20)],
      });
      keychainCount = res.rows.length;
    } catch {
      keychainCount = 0;
    }

    return {
      node: {
        isCloud: !isSelfHostedDeployment() || isKylrixCloud(),
        isSelfHosted: isSelfHostedDeployment(),
        isKylrixCloud: isKylrixCloud(),
        nodeVersion: '1.0.0',
        capabilities: ['account_sync', 'keychain_sync', 'notes_sync', 'goals_sync'],
      },
      account: {
        userId: actor.userId,
        hasKeychain: keychainCount > 0,
        keychainCount,
      },
    };
  },

  async syncAccount(actor: ApiActor, body: Record<string, unknown>) {
    await assertCloudSyncPaidActor(actor);
    const { isSelfHostedDeployment, isKylrixCloud } = await import('@/lib/deployment/surface');

    const accountObj = (body.account || {}) as Record<string, any>;
    const targetEmail = String(accountObj.email || body.email || '').trim().toLowerCase();

    const keychainEntries = Array.isArray(body.keychain)
      ? body.keychain
      : Array.isArray(accountObj.keychain)
      ? accountObj.keychain
      : [];

    const sysTables: any = systemTables();

    // Account sync always targets the authenticated principal. Never resolve or
    // create a user from client-supplied email/userId (cross-tenant takeover).
    const targetUserId = actor.userId;
    const replicatedAccount = false;

    // Master Keychain & Encryption System Replication
    let replicatedKeychain = false;
    let syncedKeychainCount = 0;

    if (keychainEntries.length > 0) {
      const now = new Date().toISOString();

      const existingKeychain = await sysTables.listRows({
        databaseId: KYLRIX_CONFIG.DATABASES.VAULT,
        tableId: KYLRIX_CONFIG.TABLES.VAULT.KEYCHAIN,
        queries: [Query.equal('userId', targetUserId), Query.limit(20)],
      }).catch(() => ({ rows: [] }));

      const existingMap = new Map<string, any>();
      for (const r of existingKeychain.rows || []) {
        if (r.type) existingMap.set(r.type, r);
      }

      for (const entry of keychainEntries) {
        if (!entry.wrappedKey || !entry.salt) continue;
        const entryType = String(entry.type || 'password');
        const existingRow = existingMap.get(entryType);

        if (!existingRow) {
          await sysTables.createRow({
            databaseId: KYLRIX_CONFIG.DATABASES.VAULT,
            tableId: KYLRIX_CONFIG.TABLES.VAULT.KEYCHAIN,
            rowId: ulid(),
            data: {
              userId: targetUserId,
              type: entryType,
              authPass: entry.authPass ?? true,
              wrappedKey: String(entry.wrappedKey),
              salt: String(entry.salt),
              params: typeof entry.params === 'string' ? entry.params : JSON.stringify(entry.params || { algo: 'Argon2id', memory: 65536, iterations: 3, parallelism: 4 }),
              isArgon: entry.isArgon ?? true,
              isPending: false,
              createdAt: now,
              updatedAt: now,
            },
            permissions: [
              Permission.read(Role.user(targetUserId)),
              Permission.update(Role.user(targetUserId)),
              Permission.delete(Role.user(targetUserId)),
            ],
          }).catch((e: any) => console.warn('[syncAccount] Keychain row create warn:', e?.message));
          replicatedKeychain = true;
          syncedKeychainCount++;
        } else {
          if (existingRow.wrappedKey !== entry.wrappedKey || existingRow.salt !== entry.salt) {
            await sysTables.updateRow({
              databaseId: KYLRIX_CONFIG.DATABASES.VAULT,
              tableId: KYLRIX_CONFIG.TABLES.VAULT.KEYCHAIN,
              rowId: existingRow.$id,
              data: {
                wrappedKey: String(entry.wrappedKey),
                salt: String(entry.salt),
                authPass: entry.authPass ?? true,
                params: typeof entry.params === 'string' ? entry.params : JSON.stringify(entry.params || { algo: 'Argon2id', memory: 65536, iterations: 3, parallelism: 4 }),
                isArgon: entry.isArgon ?? true,
                updatedAt: now,
              },
            }).catch((e: any) => console.warn('[syncAccount] Keychain row update warn:', e?.message));
            replicatedKeychain = true;
          }
          syncedKeychainCount++;
        }
      }
    }

    return {
      success: true,
      targetUserId,
      email: targetEmail || undefined,
      replicatedAccount,
      replicatedKeychain,
      syncedKeychainCount,
      node: {
        isCloud: !isSelfHostedDeployment() || isKylrixCloud(),
        isSelfHosted: isSelfHostedDeployment(),
      },
    };
  },

  async createBillingCheckout(
    actor: ApiActor,
    input: {
      planId?: string;
      months?: number;
      ticker?: string;
      coin?: string;
      couponId?: string;
    },
  ) {
    requireScope(actor, 'billing:write');
    const planId = String(input.planId || 'PRO_MONTH').trim();
    const months = Number.isInteger(input.months) && (input.months as number) > 0 ? (input.months as number) : 1;
    const ticker = input.ticker || input.coin;
    const couponId = input.couponId ? String(input.couponId).trim() : undefined;

    const { createSystemClient } = await import('@/lib/data');
    const { calculateSubscriptionPrice } = await import('@/lib/subscription/ppp');
    const { BlockBeeBillingAdapter } = await import('@/lib/billing/providers/blockbee');
    const { resolveBillingNotifyUrl, resolveBillingSuccessUrl } = await import('@/lib/billing/callback-urls');
    const { registerPendingCheckoutWithAdapter } = await import('@/lib/billing/pending-checkout');

    const expectedAmountUsd = calculateSubscriptionPrice(planId, 'US', 'CRYPTO', months);
    const blockbee = new BlockBeeBillingAdapter();

    if (ticker) {
      // Direct Crypto Address Generation for CLI / autonomous agent payments
      const notifyUrl = `${resolveBillingNotifyUrl()}?plan_id=${encodeURIComponent(planId)}&months=${months}&order_id=direct_${actor.userId}_${Date.now()}`;
      const direct = await blockbee.createDirectCryptoAddress(ticker, {
        planId,
        userId: actor.userId,
        countryCode: 'US',
        months,
        amountUsd: expectedAmountUsd,
        notifyUrl,
        redirectUrl: resolveBillingSuccessUrl(),
      });

      // Register pending checkout
      await registerPendingCheckoutWithAdapter({
        paymentId: direct.paymentId,
        providerAdapterId: 'blockbee',
        payerUserId: actor.userId,
        planId,
        months,
        countryCode: 'US',
        expectedAmountUsd,
        couponId,
      }).catch((err) => console.warn('[createBillingCheckout] Registry warn:', err));

      // Record in billing_transactions
      const { databases } = createSystemClient();
      await databases.createRow(
        KYLRIX_CONFIG.DATABASES.NOTE,
        'billing_transactions',
        ulid(),
        {
          paymentId: direct.paymentId,
          userId: actor.userId,
          plan: planId,
          months,
          amountCents: Math.round(expectedAmountUsd * 100),
          amountUsd: `$${expectedAmountUsd.toFixed(2)}`,
          status: 'pending',
          provider: 'blockbee',
          couponId: couponId || null,
          metadata: JSON.stringify({
            coin: direct.coin,
            addressIn: direct.addressIn,
            qrCode: direct.qrCode,
            paymentUri: direct.paymentUri,
            createdAt: new Date().toISOString(),
          }),
        },
        [Permission.read(Role.user(actor.userId))]
      ).catch((err: any) => console.warn('[createBillingCheckout] Transaction log warn:', err));

      return shapeBillingCheckoutSession({
        id: direct.paymentId,
        url: resolveBillingSuccessUrl(),
        planId,
        amountUsd: expectedAmountUsd,
        status: 'pending',
        addressIn: direct.addressIn,
        qrCode: direct.qrCode,
        paymentUri: direct.paymentUri,
        minimumTransactionCoin: direct.minimumTransactionCoin,
        coin: direct.coin,
      });
    }

    // Hosted Checkout URL Flow
    const { createBillingCheckoutSessionAction } = await import('@/lib/actions/billing/billing');
    const session = await createBillingCheckoutSessionAction({
      planId,
      method: 'CRYPTO',
      months,
      couponId,
      jwt: undefined,
    });

    return shapeBillingCheckoutSession({
      id: session.id,
      url: session.url,
      planId,
      amountUsd: expectedAmountUsd,
      status: 'pending',
    });
  },

  async getBillingStatus(actor: ApiActor) {
    requireScope(actor, 'billing:read');
    const { getVerifiedProEntitlementForUser } = await import('@/lib/services/internal/subscription-entitlement');
    const { createSystemClient } = await import('@/lib/data');

    const [entitlement, txList] = await Promise.all([
      getVerifiedProEntitlementForUser(actor.userId).catch(() => ({
        active: false,
        expiresAt: null,
        source: 'none' as const,
        uiTier: 'FREE' as const,
      })),
      (async () => {
        try {
          const { databases } = createSystemClient();
          const list = await databases.listRows(KYLRIX_CONFIG.DATABASES.NOTE, 'billing_transactions', [
            Query.equal('userId', actor.userId),
            Query.orderDesc('$createdAt'),
            Query.limit(20),
          ]);
          return list.rows;
        } catch {
          return [];
        }
      })(),
    ]);

    return shapeBillingStatus({
      userId: actor.userId,
      active: entitlement.active,
      tier: entitlement.uiTier,
      expiresAt: entitlement.expiresAt,
      source: entitlement.source,
      transactions: txList,
    });
  },

  async listSupportedBillingCoins(_actor: ApiActor) {
    const { BlockBeeBillingAdapter } = await import('@/lib/billing/providers/blockbee');
    const blockbee = new BlockBeeBillingAdapter();
    return {
      coins: blockbee.getSupportedCoins(),
    };
  },

  async claimBillingCoupon(actor: ApiActor, input: { couponId: string }) {
    requireScope(actor, 'billing:write');
    const couponId = String(input.couponId || '').trim();
    if (!couponId) badRequest('couponId is required');

    const { claimCouponAction } = await import('@/lib/actions/billing/billing');
    const res = await claimCouponAction(couponId);
    return shapeBillingCouponResult(res as any);
  },

  async listIdentities(actor: ApiActor) {
    const { resolveAllUserIds } = await import('@/lib/actions/turso-ops');
    const { db } = await import('@/lib/db');
    const { account: accountTable } = await import('@/lib/db/schema');
    const { inArray } = await import('drizzle-orm');

    const allUserIds = await resolveAllUserIds(actor.userId);
    const accounts = await db
      .select({
        id: accountTable.id,
        providerId: accountTable.providerId,
        accountId: accountTable.accountId,
        createdAt: accountTable.createdAt,
      })
      .from(accountTable)
      .where(inArray(accountTable.userId, allUserIds));

    return accounts
      .filter((a) => a.providerId && a.providerId !== 'appwrite')
      .map((a) => ({
        id: a.id,
        provider: (a.providerId || '').toLowerCase(),
        accountId: a.accountId,
        connected: true,
        createdAt: a.createdAt,
      }));
  },
};
