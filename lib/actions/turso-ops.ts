'use server';

import { cache } from 'react';
import { client, db } from '@/lib/db';
import * as schema from '@/lib/db/schema';
import { eq, and, or, inArray, desc, isNull } from 'drizzle-orm';
import { invalidateRowCache, getActor } from '@/lib/actions/secure-ops/shared';
import { CONTENT_LIMITS, textLength } from '@/lib/limits/content-limits';
import { createReadCache } from '@/lib/server/read-cache';
import { verifyInternalWriteCapability } from '@/lib/security/internal-capabilities';
import { ensureVaultV2Columns } from '@/lib/db/vault-schema';

function tooLong(length: number, limit: number, label: string) {
  return `${label} is too long (${length.toLocaleString('en-US')} characters). The limit is ${limit.toLocaleString('en-US')} characters.`;
}

type CacheEntry<T> = {
  data: T;
  expiresAt: number;
};

const queryTTLMs = 60000; // 60 seconds short TTL for list queries with write-invalidation
const resourceCache = new Map<string, CacheEntry<any>>();
// Cross-request coalescing for reads that several components request on mount.
const readCache = createReadCache(20_000);
// Account identity resolution is stable between signups; React `cache()` only dedupes
// within one render/request, so each server action invocation would re-run 5+ queries.
const resolvedUserIdsTTLMs = 5 * 60 * 1000;
const resolvedUserIdsCache = new Map<string, CacheEntry<string[]>>();
// Hard safety caps: every list read must be bounded so a runaway row count can never
// amplify reads/writes or payload sizes on the free Turso tier.
const LIST_SAFETY_LIMIT = 500;
// Batch upserts are for explicit multi-row edits, never for re-uploading a page of
// server rows. Anything larger is a runaway sync loop, so reject it outright instead
// of burning row-write quota.
const MAX_BULK_UPSERT_ROWS = 25;

function stripUndefined<T extends Record<string, any>>(value: T): T {
  const out: Record<string, any> = {};
  for (const [key, entry] of Object.entries(value)) {
    if (entry !== undefined) out[key] = entry;
  }
  return out as T;
}

function asBoolean(value: unknown): boolean | undefined {
  if (value === undefined || value === null) return undefined;
  return value === true || value === 1 || value === '1' || value === 'true';
}

/**
 * Normalizes Appwrite-shaped live rows / partial patches into the physical `ideas` columns.
 * Partial patches rely on this because `onConflictDoUpdate` still evaluates NOT NULL insert
 * constraints (created_at/updated_at/user_id), which previously broke every web edit.
 */
function shapeNoteWrite(data: Record<string, any>, fallbackNow: string) {
  const hasProjectField = 'projectId' in data || 'project_id' in data;
  const hasWorkspaceField = 'workspaceId' in data || 'workspace_id' in data;
  const projectId = hasProjectField ? (data.projectId ?? data.project_id ?? null) : undefined;
  const workspaceId = hasWorkspaceField ? (data.workspaceId ?? data.workspace_id ?? null) : projectId;
  const isWorkspace = asBoolean(data.isWorkspace ?? data.is_workspace);
  // Explicit personal intent must clear BOTH columns, otherwise stale workspace_id keeps
  // the idea hidden from the personal view.
  const personalIntent =
    isWorkspace === false ||
    (hasProjectField && projectId === null) ||
    (!hasProjectField && hasWorkspaceField && workspaceId === null);

  const hasCreatedAt = data.createdAt || data.$createdAt || data.created_at;
  const tags = Array.isArray(data.tags) ? JSON.stringify(data.tags) : (data.tags ?? undefined);
  const jsonText = (value: unknown) =>
    value === undefined || value === null
      ? undefined
      : (typeof value === 'object' ? JSON.stringify(value) : String(value));
  return stripUndefined({
    id: String(data.id || data.$id || '').trim() || undefined,
    userId: String(data.userId || data.user_id || data.creatorId || '').trim() || undefined,
    title: data.title ?? undefined,
    content: data.content ?? undefined,
    summary: data.summary ?? undefined,
    isLocked: asBoolean(data.isLocked ?? data.is_locked),
    isPublished: asBoolean(data.isPublished ?? data.is_published),
    isPinned: asBoolean(data.isPinned ?? data.is_pinned),
    isTrashed: asBoolean(data.isTrashed ?? data.isTrash ?? data.is_trashed),
    isPublic: asBoolean(data.isPublic ?? data.is_public),
    isEncrypted: asBoolean(data.isEncrypted ?? data.is_encrypted),
    isAgentic: asBoolean(data.isAgentic ?? data.is_agentic),
    isWorkspace: personalIntent ? false : isWorkspace,
    workspaceId: personalIntent ? null : workspaceId,
    projectId: personalIntent ? null : projectId,
    category: data.category ?? undefined,
    tags,
    metadata: jsonText(data.metadata),
    format: data.format ?? undefined,
    dek: data.dek ?? undefined,
    article: data.article ?? undefined,
    crdt: jsonText(data.crdt),
    attachments: jsonText(data.attachments),
    parentNoteId: data.parentNoteId ?? data.parent_note_id ?? undefined,
    status: data.status ?? undefined,
    createdAt: hasCreatedAt || fallbackNow,
    updatedAt: data.updatedAt || data.$updatedAt || data.updated_at || fallbackNow,
    _hasExplicitCreatedAt: Boolean(hasCreatedAt),
  });
}

function noteUpsertParts(data: Record<string, any>, fallbackNow: string) {
  const shaped = shapeNoteWrite(data, fallbackNow);
  const hasExplicitCreatedAt = shaped._hasExplicitCreatedAt;
  delete (shaped as any)._hasExplicitCreatedAt;
  const insertPayload = stripUndefined({ ...shaped });
  const updatePayload = stripUndefined({ ...shaped });
  if (!hasExplicitCreatedAt) delete (updatePayload as any).createdAt;
  // Ownership is immutable on conflict: a stale/forged upsert must never re-home a row.
  delete (updatePayload as any).userId;
  return { insertPayload, updatePayload };
}

export async function invalidateResourceCache(keyPrefix?: string, userId?: string, rowId?: string) {
  if (!keyPrefix && !userId && !rowId) {
    resourceCache.clear();
    resolvedUserIdsCache.clear();
    await invalidateRowCache();
    return;
  }
  for (const key of resourceCache.keys()) {
    if (keyPrefix && key.startsWith(keyPrefix)) {
      if (!userId || key.includes(`:${userId}`)) {
        resourceCache.delete(key);
      }
    } else if (userId && key.includes(`:${userId}`)) {
      resourceCache.delete(key);
    }
  }

  if (rowId) {
    await invalidateRowCache(undefined, rowId);
  }
  if (keyPrefix) {
    const tableMap: Record<string, string> = {
      notes: 'ideas',
      ideas: 'ideas',
      goals: 'tasks',
      tasks: 'tasks',
      vault: 'credentials',
      credentials: 'credentials',
      totp: 'totpSecrets',
      workspaces: 'projects',
      projects: 'projects',
      forms: 'forms',
      events: 'events',
    };
    await invalidateRowCache(tableMap[keyPrefix] || keyPrefix, rowId);
  }
}

/**
 * Consolidates duplicate user entries matching the same email into a single canonical user ID.
 * Re-links accounts, sessions, and domain resources to ensure seamless data access across all auth methods.
 */
export async function consolidateUserByEmail(
  email: string,
  candidateData?: { id?: string; name?: string; image?: string | null; emailVerified?: boolean }
) {
  const normalizedEmail = String(email || '').trim().toLowerCase();
  if (!normalizedEmail) return null;

  // Imported rows carry ISO-string created_at while Better Auth writes integer
  // epochs; drizzle's timestamp mapper throws on the mix. Read identity rows raw
  // and normalize so consolidation works for every legacy account.
  const userCreatedSeconds = `CAST(CASE
    WHEN typeof(created_at) IN ('integer', 'real') OR created_at GLOB '[0-9]*'
      THEN CASE WHEN CAST(created_at AS INTEGER) > 100000000000 THEN CAST(created_at AS INTEGER) / 1000 ELSE CAST(created_at AS INTEGER) END
    ELSE strftime('%s', created_at)
  END AS INTEGER)`;
  type IdentityRow = {
    id: string;
    name: string;
    email: string;
    emailVerified: boolean;
    image: string | null;
    username: string | null;
    displayUsername: string | null;
    createdAt: Date;
  };
  const mapIdentityRow = (row: any): IdentityRow => ({
    id: String(row.id),
    name: row.name || '',
    email: row.email || '',
    emailVerified: Boolean(Number(row.email_verified) || row.email_verified === 'true'),
    image: row.image || null,
    username: row.username || null,
    displayUsername: row.display_username || null,
    createdAt: new Date((Number(row.created_s) || Math.floor(Date.now() / 1000)) * 1000),
  });
  const readIdentityRows = async (whereSql: string, args: any[]): Promise<IdentityRow[]> => {
    const res: any = await client.execute({
      sql: `SELECT id, name, email, email_verified, image, username, display_username, ${userCreatedSeconds} AS created_s FROM user WHERE ${whereSql}`,
      args,
    });
    return (res?.rows || []).map(mapIdentityRow);
  };

  try {
    let matchingUsers = await readIdentityRows('LOWER(email) = ?', [normalizedEmail]);

    if (candidateData?.id) {
      const byId = await readIdentityRows('id = ? LIMIT 1', [candidateData.id]);
      const u = byId[0];
      if (u && u.email.trim().toLowerCase() === normalizedEmail) {
        if (!matchingUsers.some((x) => x.id === u.id)) {
          matchingUsers.push(u);
        }
      }
    }

    if (!matchingUsers.length) {
      if (!candidateData?.id) return null;
      const now = new Date();
      const newUser = {
        id: candidateData.id,
        name: candidateData.name || normalizedEmail.split('@')[0],
        email: normalizedEmail,
        emailVerified: Boolean(candidateData.emailVerified),
        createdAt: now,
        updatedAt: now,
      };
      await db.insert(schema.user).values(newUser).onConflictDoNothing();
      return newUser;
    }

    if (candidateData?.id && !matchingUsers.some((u) => u.id === candidateData.id)) {
      const now = new Date();
      await db.insert(schema.user).values({
        id: candidateData.id,
        name: candidateData.name || normalizedEmail.split('@')[0],
        email: normalizedEmail,
        emailVerified: Boolean(candidateData.emailVerified),
        image: candidateData.image || null,
        createdAt: now,
        updatedAt: now,
      }).onConflictDoNothing();
      const candidateUser = await readIdentityRows('id = ? LIMIT 1', [candidateData.id]);
      if (candidateUser.length > 0) matchingUsers.push(candidateUser[0]);
    }

    let canonicalUser = candidateData?.id
      ? matchingUsers.find((u) => u.id === candidateData.id) || matchingUsers[0]
      : matchingUsers[0];
    if (!candidateData?.id) {
      for (const u of matchingUsers) {
        const uCreated = u.createdAt ? new Date(u.createdAt).getTime() : Date.now();
        const canCreated = canonicalUser.createdAt ? new Date(canonicalUser.createdAt).getTime() : Date.now();
        if (uCreated < canCreated) {
          canonicalUser = u;
        }
      }
    }

    const canonicalId = canonicalUser.id;
    const duplicateUsers = matchingUsers.filter((u) => u.id !== canonicalId);

    if (duplicateUsers.length > 0) {
      const duplicateIds = duplicateUsers.map((u) => u.id);
      const { inArray } = await import('drizzle-orm');

      for (const dupId of duplicateIds) {
        const dupAccounts = await db
          .select({ id: schema.account.id, providerId: schema.account.providerId })
          .from(schema.account)
          .where(eq(schema.account.userId, dupId));

        for (const acc of dupAccounts) {
          const existingAcc = await db
            .select({ id: schema.account.id })
            .from(schema.account)
            .where(
              and(
                eq(schema.account.userId, canonicalId),
                eq(schema.account.providerId, acc.providerId)
              )
            )
            .limit(1);

          if (existingAcc.length > 0) {
            await db.delete(schema.account).where(eq(schema.account.id, acc.id)).catch(() => {});
          } else {
            await db
              .update(schema.account)
              .set({ userId: canonicalId, updatedAt: new Date() })
              .where(eq(schema.account.id, acc.id))
              .catch(() => {});
          }
        }
      }

      await db.update(schema.session).set({ userId: canonicalId }).where(inArray(schema.session.userId, duplicateIds)).catch(() => {});
      await db.update(schema.notes).set({ userId: canonicalId }).where(inArray(schema.notes.userId, duplicateIds)).catch(() => {});
      await db.update(schema.goals).set({ userId: canonicalId }).where(inArray(schema.goals.userId, duplicateIds)).catch(() => {});
      await db.update(schema.projects).set({ creatorId: canonicalId }).where(inArray(schema.projects.creatorId, duplicateIds)).catch(() => {});
      await db.update(schema.projectObjects).set({ userId: canonicalId }).where(inArray(schema.projectObjects.userId, duplicateIds)).catch(() => {});
      await db.update(schema.vaultItems).set({ userId: canonicalId }).where(inArray(schema.vaultItems.userId, duplicateIds)).catch(() => {});
      await db.update(schema.totpSecrets).set({ userId: canonicalId }).where(inArray(schema.totpSecrets.userId, duplicateIds)).catch(() => {});
      await db.update(schema.keychain).set({ userId: canonicalId }).where(inArray(schema.keychain.userId, duplicateIds)).catch(() => {});
      await db.update(schema.forms).set({ userId: canonicalId }).where(inArray(schema.forms.userId, duplicateIds)).catch(() => {});
      await db.update(schema.events).set({ userId: canonicalId }).where(inArray(schema.events.userId, duplicateIds)).catch(() => {});
      await db.update(schema.agenticSessions).set({ userId: canonicalId }).where(inArray(schema.agenticSessions.userId, duplicateIds)).catch(() => {});
      await db.update(schema.conversations).set({ creatorId: canonicalId }).where(inArray(schema.conversations.creatorId, duplicateIds)).catch(() => {});
      await db.update(schema.subscriptions).set({ userId: canonicalId }).where(inArray(schema.subscriptions.userId, duplicateIds)).catch(() => {});

      const existingSettings = await db.select({ id: schema.userSettings.id }).from(schema.userSettings).where(eq(schema.userSettings.userId, canonicalId)).limit(1);
      if (existingSettings.length > 0) {
        await db.delete(schema.userSettings).where(inArray(schema.userSettings.userId, duplicateIds)).catch(() => {});
      } else {
        await db.update(schema.userSettings).set({ userId: canonicalId }).where(inArray(schema.userSettings.userId, duplicateIds)).catch(() => {});
      }

      const existingProfile = await db.select({ id: schema.profiles.id }).from(schema.profiles).where(eq(schema.profiles.userId, canonicalId)).limit(1);
      if (existingProfile.length > 0) {
        await db.delete(schema.profiles).where(inArray(schema.profiles.userId, duplicateIds)).catch(() => {});
      } else {
        await db.update(schema.profiles).set({ userId: canonicalId }).where(inArray(schema.profiles.userId, duplicateIds)).catch(() => {});
      }

      // Re-point every remaining user-owned table before the duplicate `user`
      // rows are deleted. Skipping this would orphan (or cascade-delete) API
      // keys, passkeys, messages and billing history — a real risk when an
      // imported account is merged into a fresh OAuth sign-up.
      const placeholders = duplicateIds.map(() => '?').join(', ');
      const plainColumns: Array<[string, string]> = [
        ['apikey', 'user_id'],
        ['passkey', 'user_id'],
        ['two_factor', 'user_id'],
        ['oauth_client', 'user_id'],
        ['oauth_refresh_token', 'user_id'],
        ['oauth_access_token', 'user_id'],
        ['oauth_consent', 'user_id'],
        ['identities', 'user_id'],
        ['agent_byok_keys', 'user_id'],
        ['user_convenience_sessions', 'user_id'],
        ['telegram_connections', 'user_id'],
        ['security_logs', 'user_id'],
        ['team_audit_logs', 'user_id'],
        ['key_mapping', 'user_id'],
        ['activity_log', 'user_id'],
        ['compute_ledger', 'user_id'],
        ['billing_transactions', 'user_id'],
        ['sponsorships', 'user_id'],
        ['referrals', 'user_id'],
        ['workspaces', 'owner_id'],
        ['external_contexts', 'user_id'],
        ['threads', 'creator_id'],
        ['thread_messages', 'sender_id'],
        ['form_submissions', 'user_id'],
        ['calendars', 'user_id'],
        ['event_guests', 'user_id'],
        ['agentic_session_messages', 'user_id'],
        ['agentic_session_checkpoints', 'user_id'],
        ['tool_calls', 'user_id'],
        ['agentic_telemetry', 'user_id'],
        ['flow_installs', 'installer_id'],
        ['flow_installs', 'user_id'],
        ['flow_reviews', 'actor_id'],
        ['flow_bindings', 'user_id'],
        ['flow_runs', 'user_id'],
        ['workflows', 'owner_id'],
        ['tags', 'user_id'],
        ['contexts', 'user_id'],
        ['knowledge_graph', 'user_id'],
        ['patterns', 'user_id'],
        ['comments', 'user_id'],
        ['extensions', 'user_id'],
        ['messages', 'sender_id'],
        ['inbox_channels', 'created_by'],
        ['unorganic_emails', 'actor_id'],
        ['unorganic_emails', 'recipient_id'],
        ['epochs', 'created_by'],
      ];
      for (const [table, column] of plainColumns) {
        await client
          .execute({
            sql: `UPDATE ${table} SET ${column} = ? WHERE ${column} IN (${placeholders})`,
            args: [canonicalId, ...duplicateIds],
          })
          .catch(() => {});
      }

      // Pair-unique tables: merging may collide with an existing row the
      // canonical user already owns, so ignore conflicts and drop leftovers.
      const uniqueColumns: Array<[string, string]> = [
        ['user_resource_pins', 'user_id'],
        ['user_badges', 'user_id'],
        ['conversation_members', 'user_id'],
        ['workspace_members', 'user_id'],
        ['account_ledger', 'user_id'],
        ['reactions', 'user_id'],
        ['resource_tags', 'user_id'],
        ['session_objects', 'user_id'],
        ['follows', 'follower_id'],
        ['follows', 'following_id'],
        ['join_requests', 'requester_id'],
      ];
      for (const [table, column] of uniqueColumns) {
        await client
          .execute({
            sql: `UPDATE OR IGNORE ${table} SET ${column} = ? WHERE ${column} IN (${placeholders})`,
            args: [canonicalId, ...duplicateIds],
          })
          .catch(() => {});
        await client
          .execute({
            sql: `DELETE FROM ${table} WHERE ${column} IN (${placeholders})`,
            args: duplicateIds,
          })
          .catch(() => {});
      }

      await db
        .update(schema.user)
        .set({
          name: candidateData?.name || canonicalUser.name,
          email: normalizedEmail,
          emailVerified: Boolean(candidateData?.emailVerified ?? canonicalUser.emailVerified),
          image: candidateData?.image || canonicalUser.image || null,
          updatedAt: new Date(),
        })
        .where(eq(schema.user.id, canonicalId));

      await db.delete(schema.user).where(inArray(schema.user.id, duplicateIds)).catch(() => {});
    } else if (candidateData) {
      await db
        .update(schema.user)
        .set({
          name: candidateData.name || canonicalUser.name,
          email: normalizedEmail,
          emailVerified: Boolean(candidateData.emailVerified ?? canonicalUser.emailVerified),
          image: candidateData.image || canonicalUser.image || null,
          updatedAt: new Date(),
        })
        .where(eq(schema.user.id, canonicalId));
    }

    const freshRows = await readIdentityRows('id = ? LIMIT 1', [canonicalId]);
    return freshRows[0] || canonicalUser;
  } catch (err: any) {
    console.error('[turso-ops] consolidateUserByEmail error:', err);
    return null;
  }
}

const userSyncCache = new Map<string, number>();
const USER_SYNC_TTL_MS = 10 * 60 * 1000;

/**
 * Ensures a user exists in Turso/Better Auth table.
 */
export async function ensureBetterAuthUserTurso(data: {
  id: string;
  name: string;
  email: string;
  emailVerified?: boolean;
  image?: string | null;
}) {
  try {
    const now = Date.now();
    const lastSync = userSyncCache.get(data.id);
    if (lastSync && now - lastSync < USER_SYNC_TTL_MS) {
      return { success: true, user: { id: data.id } };
    }

    const consolidated = await consolidateUserByEmail(data.email, {
      id: data.id,
      name: data.name,
      image: data.image,
      emailVerified: data.emailVerified,
    });

    if (consolidated) {
      userSyncCache.set(data.id, Date.now());
      // Give every new account a per-user seal key at birth so agent BYOK keys
      // and sealed secrets have room by default (no first-use prompt).
      try {
        const { getOrCreateUserSealKey } = await import('@/lib/security/seal-keys');
        await getOrCreateUserSealKey(consolidated.id);
      } catch {}
      return {
        success: true,
        user: {
          id: consolidated.id,
        },
      };
    }

    return { success: false, error: 'User consolidation failed' };
  } catch (err: any) {
    console.error('[turso-ops] ensureBetterAuthUserTurso failed:', err);
    return { success: false, error: err.message };
  }
}

export async function getUserSyncStatusTurso(userId: string) {
  try {
    const rows = await db
      .select({
        id: schema.user.id,
      })
      .from(schema.user)
      .where(eq(schema.user.id, userId))
      .limit(1);
    if (!rows.length) return null;
    return rows[0];
  } catch (err: any) {
    console.warn('[turso-ops] getUserSyncStatusTurso error:', err);
    return null;
  }
}

export async function checkAndSyncAppwritePasswordToBetterAuth(_params: {
  email: string;
  password: string;
  appwriteUserId?: string;
}) {
  return { synced: false, hasExistingBetterAuthPassword: true };
}

export async function getUserPasswordSyncStatusTurso(_userIdentifier: {
  userId?: string;
  email?: string;
}) {
  return {
    hasAppwriteAccount: false,
    appwritePasswordSynced: true,
    needsAppwritePasswordCheck: false,
    appwriteAccountId: null,
  };
}

// ========================================================
// TURSO KEYCHAIN, VAULT, WORKSPACES, DOMAIN OPS
// ========================================================

export async function upsertKeychainTurso(data: typeof schema.keychain.$inferInsert) {
  await enforceDirectActionScope(data.userId);
  try {
    const updatedAt = data.updatedAt || new Date().toISOString();
    const payload = { ...data, updatedAt };
    const updatePayload: Record<string, any> = { ...payload };
    delete updatePayload.userId;
    delete updatePayload.createdAt;
    await db.insert(schema.keychain).values(payload).onConflictDoUpdate({
      target: schema.keychain.id,
      set: updatePayload,
    });
    readCache.invalidate('keychain:');
    return { success: true };
  } catch (err: any) {
    console.error('[turso-ops] upsertKeychainTurso failed:', err);
    return { success: false, error: err.message };
  }
}

import { normalizeKeychainRow as normalizeKeychainRowSync } from '@/lib/vault/normalize-keychain';

export async function normalizeKeychainRow(row: any): Promise<any> {
  return normalizeKeychainRowSync(row);
}

/**
 * Resolves canonical user IDs for a user using indexed lookups (id PK, email index, account userId)
 * to bridge fragmented user accounts across OAuth providers and legacy Appwrite migrations.
 */
export const resolveAllUserIds = cache(async function resolveAllUserIds(userId: string): Promise<string[]> {
  const cleanId = String(userId || '').trim();
  if (!cleanId) return [];

  const cachedIds = resolvedUserIdsCache.get(cleanId);
  if (cachedIds && cachedIds.expiresAt > Date.now()) {
    return cachedIds.data;
  }

  const allUserIds = new Set<string>([cleanId]);
  const emailsToQuery = new Set<string>();

  if (cleanId.includes('@')) {
    emailsToQuery.add(cleanId.toLowerCase());
  }

  try {
    const { sql } = await import('drizzle-orm');

    // 1. Fetch primary user record by ID, appwriteAccountId, or email, and account records by userId or accountId
    const userConditions = [
      eq(schema.user.id, cleanId),
      eq(schema.user.appwriteAccountId, cleanId),
    ];
    if (cleanId.includes('@')) {
      userConditions.push(eq(schema.user.email, cleanId.toLowerCase()));
    }

    const [matchedUsers, initialAccounts] = await Promise.all([
      db
        .select({
          id: schema.user.id,
          appwriteAccountId: schema.user.appwriteAccountId,
          email: schema.user.email,
        })
        .from(schema.user)
        .where(or(...userConditions))
        .limit(20),
      db
        .select({
          userId: schema.account.userId,
          accountId: schema.account.accountId,
        })
        .from(schema.account)
        .where(
          or(
            eq(schema.account.userId, cleanId),
            eq(schema.account.accountId, cleanId)
          )
        )
        .limit(20),
    ]);

    for (const u of matchedUsers) {
      if (u.id) allUserIds.add(u.id);
      if (u.appwriteAccountId) allUserIds.add(u.appwriteAccountId);
      if (u.email?.trim()) emailsToQuery.add(u.email.trim().toLowerCase());
    }

    for (const acc of initialAccounts) {
      if (acc.userId) allUserIds.add(acc.userId);
      if (acc.accountId) allUserIds.add(acc.accountId);
    }

    // 2. Fetch user records for any newly discovered user IDs from initialAccounts
    const currentIdsForUserLookup = Array.from(allUserIds).filter(Boolean);
    if (currentIdsForUserLookup.length > 0) {
      const secondaryUsers = await db
        .select({
          id: schema.user.id,
          appwriteAccountId: schema.user.appwriteAccountId,
          email: schema.user.email,
        })
        .from(schema.user)
        .where(
          or(
            inArray(schema.user.id, currentIdsForUserLookup),
            inArray(schema.user.appwriteAccountId, currentIdsForUserLookup)
          )
        )
        .limit(50);

      for (const u of secondaryUsers) {
        if (u.id) allUserIds.add(u.id);
        if (u.appwriteAccountId) allUserIds.add(u.appwriteAccountId);
        if (u.email?.trim()) emailsToQuery.add(u.email.trim().toLowerCase());
      }
    }

    // 3. Query all user IDs from schema.user sharing that normalized email address (LOWER(email))
    if (emailsToQuery.size > 0) {
      for (const email of emailsToQuery) {
        const sharedEmailUsers = await db
          .select({
            id: schema.user.id,
            appwriteAccountId: schema.user.appwriteAccountId,
            email: schema.user.email,
          })
          .from(schema.user)
          .where(sql`LOWER(${schema.user.email}) = ${email.toLowerCase()}`)
          .limit(50);

        for (const sharedU of sharedEmailUsers) {
          if (sharedU.id) allUserIds.add(sharedU.id);
          if (sharedU.appwriteAccountId) allUserIds.add(sharedU.appwriteAccountId);
          if (sharedU.email?.trim()) emailsToQuery.add(sharedU.email.trim().toLowerCase());
        }
      }
    }

    // 4. Query schema.account for all account.userId rows matching ANY of those user IDs OR accountId matching any linked social provider ID
    const currentResolved = Array.from(allUserIds).filter(Boolean);
    if (currentResolved.length > 0) {
      const accountRows = await db
        .select({ userId: schema.account.userId, accountId: schema.account.accountId })
        .from(schema.account)
        .where(
          or(
            inArray(schema.account.userId, currentResolved),
            inArray(schema.account.accountId, currentResolved)
          )
        )
        .limit(50);

      for (const acc of accountRows) {
        if (acc.userId) allUserIds.add(acc.userId);
        if (acc.accountId) allUserIds.add(acc.accountId);
      }
    }

    // 5. Query user records for any account.userId values discovered that weren't in allUserIds yet
    const afterAccountResolved = Array.from(allUserIds).filter(Boolean);
    if (afterAccountResolved.length > currentResolved.length) {
      const accountLinkedUsers = await db
        .select({
          id: schema.user.id,
          appwriteAccountId: schema.user.appwriteAccountId,
          email: schema.user.email,
        })
        .from(schema.user)
        .where(inArray(schema.user.id, afterAccountResolved))
        .limit(50);

      for (const u of accountLinkedUsers) {
        if (u.id) allUserIds.add(u.id);
        if (u.appwriteAccountId) allUserIds.add(u.appwriteAccountId);
        if (u.email?.trim()) emailsToQuery.add(u.email.trim().toLowerCase());
      }
    }

    // 4. Query workspaceMembers and collaborators for any linked user IDs
    const finalResolved = Array.from(allUserIds).filter(Boolean);
    if (finalResolved.length > 0) {
      const [memberUsers, collabUsers] = await Promise.all([
        db
          .select({ userId: schema.workspaceMembers.userId })
          .from(schema.workspaceMembers)
          .where(inArray(schema.workspaceMembers.userId, finalResolved))
          .limit(50),
        db
          .select({ userId: schema.collaborators.userId })
          .from(schema.collaborators)
          .where(inArray(schema.collaborators.userId, finalResolved))
          .limit(50),
      ]);

      for (const m of memberUsers) {
        if (m.userId) allUserIds.add(m.userId);
      }
      for (const c of collabUsers) {
        if (c.userId) allUserIds.add(c.userId);
      }
    }
  } catch (err) {
    console.warn('[turso-ops] resolveAllUserIds warning:', err);
  }

  const resolvedIds = Array.from(allUserIds).filter(Boolean);
  resolvedUserIdsCache.set(cleanId, {
    data: resolvedIds,
    expiresAt: Date.now() + resolvedUserIdsTTLMs,
  });
  return resolvedIds;
});

/**
 * `'use server'` exports become browser-callable action endpoints. When this module is
 * invoked as an action (Next-Action header present), return the signed-in user id.
 * Server-internal callers (webhooks, cron jobs, API routes) carry no action header and
 * get `undefined`, so they keep working unchanged.
 */
async function directActionCallerIdUncached(): Promise<string | null | undefined> {
  try {
    const { headers } = await import('next/headers');
    const hdrs = await headers();
    if (!hdrs.get('next-action')) return undefined;
    // Reuse the request-scoped actor lookup from secure-ops instead of a second
    // Better Auth session query per row read. Pass `undefined` explicitly so the
    // React cache key matches secure-ops' `getActor(jwt)` calls.
    const actor = await getActor(undefined);
    return actor?.$id || null;
  } catch {
    return undefined;
  }
}

// Dedupe the Better Auth session lookup within one request/action; callers such as
// getNoteTurso previously triggered it twice per read.
const directActionCallerId = cache(directActionCallerIdUncached);

async function enforceDirectActionScope(userId?: string | null): Promise<void> {
  if (!userId || userId === 'guest' || userId === 'thread') return;
  const callerId = await directActionCallerId();
  if (callerId === undefined) return;
  if (!callerId) throw new Error('Unauthorized');
  if (callerId === userId) return;
  const aliases = await resolveAllUserIds(callerId).catch(() => [callerId] as string[]);
  if (!aliases.includes(userId)) throw new Error('Forbidden');
}

/**
 * Rejects direct browser invocations of writers that only have trusted
 * server-internal callers (webhooks, cron, API routes, secure actions).
 */
async function rejectDirectActionCall(): Promise<void> {
  let hdrs: any;
  try {
    const { headers } = await import('next/headers');
    hdrs = await headers();
  } catch {
    return;
  }
  if (hdrs.get('next-action')) throw new Error('Forbidden');
}

function requireInternalWriteCapability(cap: unknown, scope: string): void {
  if (!verifyInternalWriteCapability(cap, scope)) throw new Error('Forbidden');
}

export async function invalidateKeychainReadCache(): Promise<{ success: true }> {
  readCache.invalidate('keychain:');
  return { success: true };
}

export const listKeychainTurso = cache(async function listKeychainTurso(userId: string) {
  await enforceDirectActionScope(userId);
  return readCache.run(`keychain:${userId}`, async () => {
    try {
      const allUserIds = await resolveAllUserIds(userId);

      const rows = await db
        .select()
        .from(schema.keychain)
        .where(inArray(schema.keychain.userId, allUserIds));
      const normalizedRows = Array.isArray(rows) ? rows.map(normalizeKeychainRowSync) : [];
      return { success: true, rows: normalizedRows };
    } catch (err: any) {
      console.error('[turso-ops] listKeychainTurso failed:', err);
      return { success: false, rows: [], error: err.message };
    }
  });
});

export async function deleteKeychainTurso(id: string) {
  try {
    const ownerRows = await db
      .select({ userId: schema.keychain.userId })
      .from(schema.keychain)
      .where(eq(schema.keychain.id, id))
      .limit(1);
    await enforceDirectActionScope(ownerRows[0]?.userId);
    await db.delete(schema.keychain).where(eq(schema.keychain.id, id));
    readCache.invalidate('keychain:');
    return { success: true };
  } catch (err: any) {
    console.error('[turso-ops] deleteKeychainTurso failed:', err);
    return { success: false, error: err.message };
  }
}

export async function upsertVaultItemTurso(data: any) {
  try {
    await ensureVaultV2Columns();
    const rawData = data || {};
    const wrappedDek = rawData.dek || rawData.wrappedDek || rawData.metadata?.dek;
    const sensitiveValue = rawData.password ?? rawData.secret ?? rawData.encryptedData ?? rawData.encrypted_data;
    if (sensitiveValue && String(sensitiveValue).trim() && (!wrappedDek || !String(wrappedDek).trim())) {
      throw new Error('Refusing plaintext vault item write: encrypted fields require wrapped DEK');
    }
    const has = (k: string) => rawData[k] !== undefined;
    const vaultItemId = String(rawData.id || rawData.$id || '').trim();
    const userId = rawData.userId || rawData.user_id;
    if (!vaultItemId || !userId) {
      return { success: false, error: 'Missing vault item id or userId' };
    }
    await enforceDirectActionScope(userId);
    if (rawData.notes !== undefined) {
      const incomingLength = textLength(rawData.notes);
      if (incomingLength > CONTENT_LIMITS.vaultNotes) {
        let existingLength = 0;
        try {
          const rows = await db
            .select({ metadata: schema.vaultItems.metadata, notes: schema.vaultItems.notes })
            .from(schema.vaultItems)
            .where(eq(schema.vaultItems.id, vaultItemId))
            .limit(1);
          const meta = rows[0]?.metadata ? JSON.parse(rows[0].metadata) : {};
          existingLength = Math.max(textLength(meta?.notes), textLength(rows[0]?.notes));
        } catch {}
        if (existingLength <= CONTENT_LIMITS.vaultNotes) {
          throw new Error(tooLong(incomingLength, CONTENT_LIMITS.vaultNotes, 'Secret notes'));
        }
      }
    }
    invalidateResourceCache('vault', userId, vaultItemId);

    const hasEncrypted = has('encrypted_data') || has('encryptedData') || has('password') || has('secret');
    const hasTitle = has('title') || has('name');
    const hasType = has('type') || has('itemType');
    const hasTrash = has('isTrashed') || has('isDeleted') || has('isTrash');
    const hasWorkspaceFlag = has('isWorkspace');
    const storageVersion = Number(rawData.storageVersion ?? rawData.storage_version ?? 0) >= 2 ? 2 : 1;
    const isV2 = storageVersion >= 2;

    const secretFields = [
      'name', 'username', 'password', 'url', 'notes', 'customFields',
      'cardNumber', 'cardholderName', 'cardExpiry', 'cardCVV', 'cardPIN',
    ];
    const extraFields = [
      'name', 'username', 'password', 'url', 'notes', 'customFields',
      'itemType', 'tags', 'folderId', 'totpId', 'cardNumber', 'cardholderName',
      'cardExpiry', 'cardCVV', 'cardPIN', 'cardType', 'isFavorite', 'isPinned',
      'isPublic', 'isGuest', 'isShared',
      'isEnv', 'dek', 'faviconUrl', 'attachments'
    ];
    const hasMetadataChange = has('metadata') || extraFields.some((f) => has(f));

    const titleVal = rawData.title || rawData.name || 'Untitled Secret';
    const typeVal = rawData.type || rawData.itemType || 'login';
    const encryptedDataVal =
      rawData.encrypted_data ?? rawData.encryptedData ?? rawData.password ?? rawData.secret ?? '';
    const isTrashedVal = Boolean(rawData.isTrashed ?? rawData.isDeleted ?? rawData.isTrash ?? false);
    const rawWorkspaceId = rawData.workspaceId ?? rawData.workspace_id ?? rawData.projectId ?? rawData.project_id;
    const personalIntent =
      rawData.isWorkspace === false ||
      ((has('workspaceId') || has('workspace_id')) && (rawData.workspaceId ?? rawData.workspace_id) === null) ||
      ((has('projectId') || has('project_id')) && (rawData.projectId ?? rawData.project_id) === null);

    const newIv = () => {
      if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
        const bytes = new Uint8Array(12);
        crypto.getRandomValues(bytes);
        return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
      }
      return '000000000000000000000000';
    };

    // Metadata is the storage home for extra vault fields. Merge over the stored document so a
    // partial edit (e.g. pin only) never wipes usernames, URLs or notes.
    let metaObj: Record<string, any> | null = null;
    if (hasMetadataChange) {
      metaObj = {};
      if (typeof rawData.metadata === 'string') {
        try { metaObj = JSON.parse(rawData.metadata); } catch { metaObj = {}; }
      } else if (rawData.metadata && typeof rawData.metadata === 'object') {
        metaObj = { ...rawData.metadata };
      } else {
        try {
          const rows = await db
            .select()
            .from(schema.vaultItems)
            .where(eq(schema.vaultItems.id, vaultItemId))
            .limit(1);
          const stored = rows?.[0]?.metadata;
          if (typeof stored === 'string' && stored.trim()) {
            try { metaObj = JSON.parse(stored) || {}; } catch {}
          } else if (stored && typeof stored === 'object') {
            metaObj = { ...(stored as any) };
          }
        } catch {}
      }
      if (!metaObj) metaObj = {};
      for (const field of extraFields) {
        if (!has(field)) continue;
        if (isV2 && secretFields.includes(field)) continue;
        // Explicit metadata wins over legacy top-level aliases; merged stored metadata does not.
        if (rawData.metadata !== undefined && field in metaObj) continue;
        metaObj[field] = rawData[field];
      }
      if (isV2) {
        for (const field of secretFields) delete metaObj[field];
      }
    }

    const nowIso = new Date().toISOString();
    const v2Columns: Record<string, any> = isV2
      ? {
          username: has('username') ? rawData.username : null,
          password: has('password') || has('secret') ? (rawData.password ?? rawData.secret ?? null) : null,
          url: has('url') ? rawData.url : null,
          notes: has('notes') ? rawData.notes : null,
          customFields: has('customFields')
            ? (rawData.customFields == null
                ? null
                : typeof rawData.customFields === 'string'
                  ? rawData.customFields
                  : JSON.stringify(rawData.customFields))
            : null,
          cardNumber: has('cardNumber') ? rawData.cardNumber : null,
          cardholderName: has('cardholderName') ? rawData.cardholderName : null,
          cardExpiry: has('cardExpiry') ? rawData.cardExpiry : null,
          cardCVV: has('cardCVV') ? rawData.cardCVV : null,
          cardPIN: has('cardPIN') ? rawData.cardPIN : null,
        }
      : {};
    const insertPayload: typeof schema.vaultItems.$inferInsert = {
      id: vaultItemId,
      userId,
      title: hasTitle ? titleVal : 'Untitled Secret',
      type: hasType ? typeVal : 'login',
      storageVersion: isV2 ? 2 : 1,
      encryptedData: isV2 ? '' : (hasEncrypted ? String(encryptedDataVal) : ''),
      iv: rawData.iv && String(rawData.iv).trim()
        ? String(rawData.iv).trim()
        : (hasEncrypted && !isV2 ? newIv() : null),
      metadata: metaObj ? JSON.stringify(metaObj) : '{}',
      isTrashed: hasTrash ? isTrashedVal : false,
      isWorkspace: hasWorkspaceFlag ? Boolean(rawData.isWorkspace) : false,
      workspaceId: personalIntent ? null : (rawWorkspaceId ?? null),
      createdAt: rawData.createdAt || nowIso,
      updatedAt: rawData.updatedAt || nowIso,
      ...v2Columns,
    };

    // Only patch columns the caller actually sent; defaults above exist solely to satisfy
    // SQLite NOT NULL checks on the attempted insert row.
    const updatePayload: Record<string, any> = { updatedAt: rawData.updatedAt || nowIso };
    if (hasTitle) updatePayload.title = titleVal;
    if (hasType) updatePayload.type = typeVal;
    if (isV2) {
      updatePayload.storageVersion = 2;
      updatePayload.encryptedData = '';
      for (const [field, value] of Object.entries(v2Columns)) {
        if (value !== null || has(field) || (field === 'password' && (has('password') || has('secret')))) {
          updatePayload[field] = value;
        }
      }
    } else if (hasEncrypted) {
      updatePayload.encryptedData = String(encryptedDataVal);
      const explicitIv = rawData.iv && String(rawData.iv).trim() !== '' ? String(rawData.iv).trim() : null;
      updatePayload.iv = explicitIv || newIv();
    } else if (rawData.iv !== undefined) {
      updatePayload.iv = rawData.iv && String(rawData.iv).trim() !== '' ? String(rawData.iv).trim() : null;
    }
    if (metaObj) updatePayload.metadata = JSON.stringify(metaObj);
    if (hasTrash) updatePayload.isTrashed = isTrashedVal;
    if (personalIntent) {
      updatePayload.isWorkspace = false;
      updatePayload.workspaceId = null;
    } else {
      if (hasWorkspaceFlag) updatePayload.isWorkspace = Boolean(rawData.isWorkspace);
      if (rawWorkspaceId !== undefined) updatePayload.workspaceId = rawWorkspaceId;
    }

    await db.insert(schema.vaultItems).values(insertPayload).onConflictDoUpdate({
      target: schema.vaultItems.id,
      set: updatePayload,
    });

    try {
      const { broadcastRealtimeEvent } = await import('@/lib/realtime/partykit');
      await broadcastRealtimeEvent({
        tableId: 'credentials',
        rowId: String(vaultItemId),
        action: 'update',
        payload: { $id: vaultItemId, ...insertPayload, ...updatePayload, userId },
        userId: String(userId),
      }).catch(() => {});
    } catch {}

    return { success: true };
  } catch (err: any) {
    console.error('[turso-ops] upsertVaultItemTurso failed:', err);
    return { success: false, error: err.message };
  }
}

const parseMetadata = (raw: any) => {
  if (!raw || typeof raw !== 'string') return typeof raw === 'object' ? raw : {};
  try {
    const parsed = JSON.parse(raw);
    return typeof parsed === 'string' ? JSON.parse(parsed) : parsed;
  } catch {
    return {};
  }
};

export const listVaultItemsTurso = cache(async function listVaultItemsTurso(userId: string, workspaceId?: string | null) {
  await ensureVaultV2Columns();
  const wsKey = workspaceId && workspaceId !== 'personal' && workspaceId !== userId ? workspaceId : 'personal';
  const cacheKey = `vault:${userId}:${wsKey}`;
  const cached = resourceCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  try {
    let rows: any[] = [];
    if (wsKey !== 'personal') {
      const attachedObjects = await db
        .select({ entityId: schema.workspaceObjects.entityId })
        .from(schema.workspaceObjects)
        .where(
          and(
            eq(schema.workspaceObjects.workspaceId, wsKey),
            or(
              eq(schema.workspaceObjects.entityKind, 'credential'),
              eq(schema.workspaceObjects.entityKind, 'password'),
              eq(schema.workspaceObjects.entityKind, 'vault_item'),
              eq(schema.workspaceObjects.entityKind, 'secret')
            )
          )
        )
        .limit(2_000);
      const attachedItemIds = attachedObjects.map((o) => o.entityId).filter(Boolean);

      const conditions = [eq(schema.vaultItems.workspaceId, wsKey)];
      if (attachedItemIds.length > 0) {
        conditions.push(inArray(schema.vaultItems.id, attachedItemIds));
      }

      rows = await db
        .select()
        .from(schema.vaultItems)
        .where(
          and(
            eq(schema.vaultItems.isTrashed, false),
            or(...conditions)
          )
        )
        .limit(LIST_SAFETY_LIMIT);
    } else {
      const allUserIds = await resolveAllUserIds(userId);
      rows = await db
        .select()
        .from(schema.vaultItems)
        .where(and(inArray(schema.vaultItems.userId, allUserIds), eq(schema.vaultItems.isTrashed, false)))
        .limit(LIST_SAFETY_LIMIT);
    }
    const normalizedRows = rows.map((row: any) => {
      const parsed = parseMetadata(row.metadata);
      const fields = parsed && typeof parsed === 'object' ? parsed : {};
      const isV2 = Number(row.storageVersion ?? 1) >= 2;
      return {
        ...row,
        $id: row.id,
        storageVersion: isV2 ? 2 : 1,
        name: (isV2 ? row.title : fields.name || row.title),
        username: (isV2 ? row.username : fields.username) || '',
        url: (isV2 ? row.url : fields.url) || '',
        password: (isV2 ? row.password : fields.password || row.encryptedData) || '',
        notes: (isV2 ? row.notes : fields.notes) || '',
        customFields: (isV2 ? row.customFields : fields.customFields) || '',
        type: fields.itemType || row.type,
        dek: fields.dek || row.dek || null,
        isFavorite: fields.isFavorite ?? false,
        isPinned: fields.isPinned ?? false,
        isPublic: fields.isPublic ?? false,
        isGuest: fields.isGuest ?? false,
        isShared: fields.isShared ?? false,
        tags: fields.tags || [],
        folderId: fields.folderId || null,
        totpId: fields.totpId || null,
        projectId: row.workspaceId || fields.projectId || null,
        isWorkspace: Boolean(row.isWorkspace || fields.isWorkspace),
        cardNumber: isV2 ? row.cardNumber : fields.cardNumber || null,
        cardholderName: isV2 ? row.cardholderName : fields.cardholderName || null,
        cardExpiry: isV2 ? row.cardExpiry : fields.cardExpiry || null,
        cardCVV: isV2 ? row.cardCVV : fields.cardCVV || null,
        cardPIN: isV2 ? row.cardPIN : fields.cardPIN || null,
        cardType: fields.cardType || null,
      };
    });
    const result = { success: true, rows: normalizedRows };
    resourceCache.set(cacheKey, { data: result, expiresAt: Date.now() + queryTTLMs });
    return result;
  } catch (err: any) {
    console.error('[turso-ops] listVaultItemsTurso failed:', err);
    return { success: false, rows: [], error: err.message };
  }
});

export async function deleteVaultItemTurso(id: string) {
  try {
    const ownerRows = await db
      .select({ userId: schema.vaultItems.userId })
      .from(schema.vaultItems)
      .where(eq(schema.vaultItems.id, id))
      .limit(1);
    if (ownerRows[0]) await enforceDirectActionScope(ownerRows[0].userId);
    invalidateResourceCache('vault', undefined, id);
    await db
      .update(schema.vaultItems)
      .set({ isTrashed: true, updatedAt: new Date().toISOString() })
      .where(eq(schema.vaultItems.id, id));

    try {
      const { broadcastRealtimeEvent } = await import('@/lib/realtime/partykit');
      await broadcastRealtimeEvent({
        tableId: 'credentials',
        rowId: id,
        action: 'delete',
        payload: { $id: id, id, isTrashed: true, isDeleted: true },
      }).catch(() => {});
    } catch {}

    return { success: true };
  } catch (err: any) {
    console.error('[turso-ops] deleteVaultItemTurso failed:', err);
    return { success: false, error: err.message };
  }
}

export async function upsertTotpSecretTurso(data: any) {
  try {
    const rawData = data || {};
    const wrappedDek = rawData.dek || rawData.wrappedDek;
    const sensitiveValue = rawData.secretKey ?? rawData.secret ?? rawData.encryptedSecret;
    if (sensitiveValue && String(sensitiveValue).trim() && (!wrappedDek || !String(wrappedDek).trim())) {
      throw new Error('Refusing plaintext TOTP write: encrypted fields require wrapped DEK');
    }
    const has = (k: string) => rawData[k] !== undefined;
    const totpId = String(rawData.id || rawData.$id || '').trim();
    const userId = rawData.userId || rawData.user_id;
    if (!totpId || !userId) {
      return { success: false, error: 'Missing TOTP id or userId' };
    }
    await enforceDirectActionScope(userId);
    invalidateResourceCache('totp', userId, totpId);

    const hasAccount = has('account') || has('accountName');
    const hasSecret = has('encryptedSecret') || has('secretKey') || has('secret');
    const accountVal = rawData.account || rawData.accountName || 'Account';
    const encryptedSecretVal = rawData.encryptedSecret || rawData.secretKey || rawData.secret || '';

    const extraFields = [
      'accountName', 'issuer', 'algorithm', 'digits', 'period', 'url',
      'folderId', 'tags', 'dek', 'isPinned', 'isFavorite', 'isPublic', 'isGuest', 'isShared'
    ];
    const hasMetadataChange = has('metadata') || extraFields.some((f) => has(f));

    // Merge over stored metadata so partial edits (pin, folder) never wipe issuer/algorithm.
    let metaObj: Record<string, any> | null = null;
    if (hasMetadataChange) {
      metaObj = {};
      if (typeof rawData.metadata === 'string') {
        try { metaObj = JSON.parse(rawData.metadata); } catch { metaObj = {}; }
      } else if (rawData.metadata && typeof rawData.metadata === 'object') {
        metaObj = { ...rawData.metadata };
      } else {
        try {
          const rows = await db
            .select()
            .from(schema.totpSecrets)
            .where(eq(schema.totpSecrets.id, totpId))
            .limit(1);
          const stored = rows?.[0]?.metadata;
          if (typeof stored === 'string' && stored.trim()) {
            try { metaObj = JSON.parse(stored) || {}; } catch {}
          } else if (stored && typeof stored === 'object') {
            metaObj = { ...(stored as any) };
          }
        } catch {}
      }
      if (!metaObj) metaObj = {};
      for (const field of extraFields) {
        if (!has(field)) continue;
        if (rawData.metadata !== undefined && field in metaObj) continue;
        metaObj[field] = rawData[field];
      }
    }

    const insertPayload: typeof schema.totpSecrets.$inferInsert = {
      id: totpId,
      userId,
      account: hasAccount ? accountVal : 'Account',
      encryptedSecret: hasSecret ? String(encryptedSecretVal) : '',
      metadata: metaObj ? JSON.stringify(metaObj) : '{}',
      createdAt: rawData.createdAt || new Date().toISOString(),
    };

    const updatePayload: Record<string, any> = {};
    if (hasAccount) updatePayload.account = accountVal;
    if (hasSecret) updatePayload.encryptedSecret = String(encryptedSecretVal);
    if (metaObj) updatePayload.metadata = JSON.stringify(metaObj);

    await db.insert(schema.totpSecrets).values(insertPayload).onConflictDoUpdate({
      target: schema.totpSecrets.id,
      set: updatePayload,
    });

    try {
      const { broadcastRealtimeEvent } = await import('@/lib/realtime/partykit');
      await broadcastRealtimeEvent({
        tableId: 'totpSecrets',
        rowId: String(totpId),
        action: 'update',
        payload: { $id: totpId, ...insertPayload, ...updatePayload, userId },
        userId: String(userId),
      }).catch(() => {});
    } catch {}

    return { success: true };
  } catch (err: any) {
    console.error('[turso-ops] upsertTotpSecretTurso failed:', err);
    return { success: false, error: err.message };
  }
}

export const listTotpSecretsTurso = cache(async function listTotpSecretsTurso(userId: string, workspaceId?: string | null) {
  const wsKey = workspaceId && workspaceId !== 'personal' && workspaceId !== userId ? workspaceId : 'personal';
  const cacheKey = `totp:${userId}:${wsKey}`;
  const cached = resourceCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  try {
    let rows: any[] = [];
    if (wsKey !== 'personal') {
      const attachedObjects = await db
        .select({ entityId: schema.workspaceObjects.entityId })
        .from(schema.workspaceObjects)
        .where(
          and(
            eq(schema.workspaceObjects.workspaceId, wsKey),
            eq(schema.workspaceObjects.entityKind, 'totp')
          )
        )
        .limit(2_000);
      const attachedItemIds = attachedObjects.map((o) => o.entityId).filter(Boolean);

      if (attachedItemIds.length > 0) {
        rows = await db
          .select()
          .from(schema.totpSecrets)
          .where(inArray(schema.totpSecrets.id, attachedItemIds))
          .limit(LIST_SAFETY_LIMIT);
      } else {
        rows = [];
      }
    } else {
      const allUserIds = await resolveAllUserIds(userId);
      rows = await db
        .select()
        .from(schema.totpSecrets)
        .where(inArray(schema.totpSecrets.userId, allUserIds))
        .limit(LIST_SAFETY_LIMIT);
    }
    const normalizedRows = rows.map((row: any) => {
      const parsed = parseMetadata(row.metadata);
      const meta = parsed && typeof parsed === 'object' ? parsed : {};
      return {
        ...row,
        $id: row.id,
        secretKey: row.encryptedSecret || meta.secretKey || '',
        accountName: meta.accountName || row.account,
        issuer: meta.issuer || '',
        algorithm: meta.algorithm || 'SHA1',
        digits: meta.digits || 6,
        period: meta.period || 30,
        url: meta.url || '',
        folderId: meta.folderId || '',
        tags: meta.tags || [],
        dek: meta.dek || null,
        isPinned: Boolean(meta.isPinned),
        isFavorite: Boolean(meta.isFavorite),
        isPublic: Boolean(meta.isPublic),
        isGuest: Boolean(meta.isGuest),
        isShared: Boolean(meta.isShared),
        projectId: meta.projectId || meta.workspaceId || null,
        workspaceId: meta.workspaceId || meta.projectId || null,
        isWorkspace: Boolean(meta.isWorkspace) || Boolean(meta.projectId || meta.workspaceId),
        updatedAt: meta.updatedAt || row.createdAt || null,
      };
    });
    const result = { success: true, rows: normalizedRows };
    resourceCache.set(cacheKey, { data: result, expiresAt: Date.now() + queryTTLMs });
    return result;
  } catch (err: any) {
    console.error('[turso-ops] listTotpSecretsTurso failed:', err);
    return { success: false, rows: [], error: err.message };
  }
});

export async function deleteTotpSecretTurso(id: string) {
  try {
    const ownerRows = await db
      .select({ userId: schema.totpSecrets.userId })
      .from(schema.totpSecrets)
      .where(eq(schema.totpSecrets.id, id))
      .limit(1);
    if (ownerRows[0]) await enforceDirectActionScope(ownerRows[0].userId);
    invalidateResourceCache('totp', undefined, id);
    await db.delete(schema.totpSecrets).where(eq(schema.totpSecrets.id, id));

    try {
      const { broadcastRealtimeEvent } = await import('@/lib/realtime/partykit');
      await broadcastRealtimeEvent({
        tableId: 'totpSecrets',
        rowId: id,
        action: 'delete',
        payload: { $id: id, id, isTrashed: true, isDeleted: true },
      }).catch(() => {});
    } catch {}

    return { success: true };
  } catch (err: any) {
    console.error('[turso-ops] deleteTotpSecretTurso failed:', err);
    return { success: false, error: err.message };
  }
}

export async function upsertProjectTurso(data: Partial<typeof schema.projects.$inferInsert> & { id: string; creatorId: string; name?: string; title?: string; isExternal?: boolean; externalClient?: string | null }) {
  try {
    invalidateResourceCache('workspaces', data.creatorId);
    const now = new Date().toISOString();
    const has = (k: string) => (data as any)[k] !== undefined;
    const nameVal = data.name || data.title || 'Workspace';
    const titleVal = data.title || data.name || nameVal;

    // Partial-safe: a rename or privacy toggle must not reset every other column.
    const updatePayload: Record<string, any> = { updatedAt: now };
    if (has('name') || has('title')) {
      updatePayload.name = nameVal;
      updatePayload.title = titleVal;
    }
    // Ownership is immutable on conflict; only the insert may seed owner/creator.
    if (has('description') || has('summary')) {
      updatePayload.description = data.description ?? data.summary ?? '';
      updatePayload.summary = data.summary ?? data.description ?? null;
    }
    if (has('slug')) updatePayload.slug = data.slug;
    if (has('inviteCode')) updatePayload.inviteCode = data.inviteCode;
    if (has('status')) updatePayload.status = data.status;
    if (has('visibility')) updatePayload.visibility = data.visibility;
    else if (has('isPublic')) updatePayload.visibility = data.isPublic ? 'public' : 'private';
    if (has('parentProjectId')) updatePayload.parentProjectId = data.parentProjectId;
    if (has('kind')) updatePayload.kind = data.kind;
    if (has('dek')) updatePayload.dek = data.dek;
    if (has('isPublic')) updatePayload.isPublic = Boolean(data.isPublic);
    if (has('isAgentic')) updatePayload.isAgentic = Boolean(data.isAgentic);
    if (has('isLocked')) updatePayload.isLocked = Boolean(data.isLocked);
    if (has('privacyMode')) updatePayload.privacyMode = Boolean(data.privacyMode);

    if (has('metadata') || has('isExternal') || has('externalClient')) {
      let metaObj: Record<string, any> = {};
      if (typeof data.metadata === 'string') {
        try { metaObj = JSON.parse(data.metadata) || {}; } catch { metaObj = {}; }
      } else if (data.metadata && typeof data.metadata === 'object') {
        metaObj = { ...(data.metadata as Record<string, any>) };
      } else {
        try {
          const rows = await db
            .select({ metadata: schema.projects.metadata })
            .from(schema.projects)
            .where(eq(schema.projects.id, data.id))
            .limit(1);
          const stored = rows?.[0]?.metadata;
          if (typeof stored === 'string' && stored.trim()) metaObj = JSON.parse(stored) || {};
        } catch {}
      }
      if (data.isExternal !== undefined) metaObj.isExternal = Boolean(data.isExternal);
      if (data.externalClient !== undefined) metaObj.externalClient = data.externalClient;
      updatePayload.metadata = Object.keys(metaObj).length > 0 ? JSON.stringify(metaObj) : null;
    }

    const insertPayload = stripUndefined({
      id: data.id,
      creatorId: data.creatorId,
      ownerId: data.ownerId || data.creatorId,
      name: nameVal,
      title: titleVal,
      description: data.description ?? data.summary ?? '',
      summary: data.summary ?? data.description ?? null,
      slug: data.slug ?? null,
      inviteCode: data.inviteCode ?? null,
      status: data.status || 'active',
      visibility: data.visibility ?? (has('isPublic') ? (data.isPublic ? 'public' : 'private') : 'private'),
      parentProjectId: data.parentProjectId ?? null,
      kind: data.kind || 'workspace',
      dek: data.dek ?? null,
      isPublic: data.isPublic !== undefined ? Boolean(data.isPublic) : false,
      isAgentic: data.isAgentic !== undefined ? Boolean(data.isAgentic) : false,
      isLocked: data.isLocked !== undefined ? Boolean(data.isLocked) : false,
      privacyMode: data.privacyMode !== undefined ? Boolean(data.privacyMode) : false,
      metadata: updatePayload.metadata !== undefined ? updatePayload.metadata : (data.metadata ?? null),
      createdAt: data.createdAt || now,
      updatedAt: data.updatedAt || now,
    });

    await db.insert(schema.projects).values(insertPayload).onConflictDoUpdate({
      target: schema.projects.id,
      set: updatePayload as any,
    });
    return { success: true };
  } catch (err: any) {
    console.error('[turso-ops] upsertProjectTurso failed:', err);
    return { success: false, error: err.message };
  }
}

export async function deleteWorkspaceTurso(workspaceId: string) {
  try {
    invalidateResourceCache('workspaces');
    await db.delete(schema.projectObjects).where(eq(schema.projectObjects.workspaceId, workspaceId)).catch(() => {});
    await db.delete(schema.workspaceMembers).where(eq(schema.workspaceMembers.workspaceId, workspaceId)).catch(() => {});
    await db.delete(schema.collaborators).where(
      eq(schema.collaborators.resourceId, workspaceId)
    ).catch(() => {});
    await db.delete(schema.projects).where(eq(schema.projects.id, workspaceId));
    return { success: true };
  } catch (err: any) {
    console.error('[turso-ops] deleteWorkspaceTurso failed:', err);
    return { success: false, error: err.message };
  }
}

export const listWorkspacesTurso = cache(async function listWorkspacesTurso(userId: string) {
  await enforceDirectActionScope(userId);
  const cacheKey = `workspaces:${userId}`;
  const cached = resourceCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  try {
    const allUserIds = await resolveAllUserIds(userId);

    // Workspace visibility is ownership plus explicit collaboration only.
    // `workspace_members` is a vestigial Appwrite-era table with no writer and
    // `workspace_objects` rows are a consequence of access, not evidence of it.
    // Unioning either attached unrelated accounts' workspaces (and their
    // objects) to whoever happened to be signed in on the same device.
    const [ownedRows, collabMemberships] = await Promise.all([
      db
        .select()
        .from(schema.projects)
        .where(
          or(
            inArray(schema.projects.creatorId, allUserIds),
            inArray(schema.projects.ownerId, allUserIds)
          )
        )
        .limit(LIST_SAFETY_LIMIT),
      db
        .select({ resourceId: schema.collaborators.resourceId })
        .from(schema.collaborators)
        .where(
          and(
            inArray(schema.collaborators.userId, allUserIds),
            inArray(schema.collaborators.resourceType, ['project', 'workspace']),
            or(eq(schema.collaborators.status, 'accepted'), eq(schema.collaborators.accepted, true))
          )
        )
        .limit(2_000),
    ]);

    const ownedIds = new Set(ownedRows.map((r) => r.id));
    const memberIds = Array.from(new Set(collabMemberships.map((r) => r.resourceId)))
      .filter((id) => Boolean(id) && !ownedIds.has(id));

    const sharedRows = memberIds.length
      ? await db.select().from(schema.projects).where(inArray(schema.projects.id, memberIds)).limit(LIST_SAFETY_LIMIT)
      : [];

    const combinedMap = new Map<string, any>();
    for (const r of [...ownedRows, ...sharedRows]) {
      const nameVal = r.name || r.title || 'Workspace';
      const titleVal = r.title || r.name || nameVal;
      const ownerVal = r.ownerId || r.creatorId || userId;
      combinedMap.set(r.id, {
        ...r,
        $id: r.id,
        id: r.id,
        name: nameVal,
        title: titleVal,
        ownerId: ownerVal,
        creatorId: r.creatorId || ownerVal,
      });
    }

    const rows = Array.from(combinedMap.values());
    const result = { success: true, rows };
    resourceCache.set(cacheKey, { data: result, expiresAt: Date.now() + queryTTLMs });
    return result;
  } catch (err: any) {
    console.error('[turso-ops] listWorkspacesTurso failed:', err);
    return { success: false, rows: [], error: err.message };
  }
});

export async function getWorkspaceTurso(id: string) {
  try {
    const rows = await db
      .select()
      .from(schema.projects)
      .where(eq(schema.projects.id, id))
      .limit(1);
    if (rows.length === 0) return { success: false, workspace: null };

    // Direct action calls must prove membership; workspace rows carry invite codes.
    const callerId = await directActionCallerId();
    if (callerId !== undefined) {
      if (!callerId) throw new Error('Unauthorized');
      const ws: any = rows[0];
      const ownerId = ws.ownerId || ws.creatorId || '';
      let allowed = ownerId === callerId || Boolean(ws.isPublic) || Boolean(ws.isAgentic);
      if (!allowed) {
        const collaborator = await db
          .select({ id: schema.collaborators.id })
          .from(schema.collaborators)
          .where(and(
            eq(schema.collaborators.resourceId, id),
            eq(schema.collaborators.userId, callerId),
            or(eq(schema.collaborators.status, 'accepted'), eq(schema.collaborators.accepted, true)),
          ))
          .limit(1)
          .catch(() => []);
        allowed = collaborator.length > 0;
      }
      if (!allowed) throw new Error('Forbidden');
    }

    return { success: true, workspace: rows[0] };
  } catch (err: any) {
    console.error('[turso-ops] getWorkspaceTurso failed:', err);
    return { success: false, workspace: null, error: err.message };
  }
}

export async function upsertWorkspaceObjectTurso(data: typeof schema.projectObjects.$inferInsert) {
  try {
    await enforceDirectActionScope((data as any).userId);
    await db.insert(schema.projectObjects).values(data).onConflictDoUpdate({
      target: schema.projectObjects.id,
      set: data,
    });
    return { success: true };
  } catch (err: any) {
    console.error('[turso-ops] upsertWorkspaceObjectTurso failed:', err);
    return { success: false, error: err.message };
  }
}

export async function upsertUserSettingsTurso(data: typeof schema.userSettings.$inferInsert) {
  await enforceDirectActionScope(data.userId);
  try {
    const updatedAt = new Date().toISOString();
    await db.insert(schema.userSettings).values({ ...data, updatedAt }).onConflictDoUpdate({
      target: schema.userSettings.userId,
      set: {
        preferences: data.preferences,
        securityFlags: data.securityFlags,
        updatedAt,
      },
    });
    readCache.invalidate('usersettings:');
    return { success: true };
  } catch (err: any) {
    console.error('[turso-ops] upsertUserSettingsTurso failed:', err);
    return { success: false, error: err.message };
  }
}

export const getUserSettingsTurso = cache(async function getUserSettingsTurso(userId: string) {
  await enforceDirectActionScope(userId);
  return readCache.run(`usersettings:${userId}`, async () => {
    try {
      const rows = await db
        .select()
        .from(schema.userSettings)
        .where(eq(schema.userSettings.userId, userId))
        .limit(1);
      return { success: true, settings: rows[0] || null };
    } catch (err: any) {
      return { success: false, settings: null, error: err.message };
    }
  }, 15_000);
});

export async function listUserSessionsTurso(userId: string) {
  try {
    await enforceDirectActionScope(userId);
    const rows = await db
      .select()
      .from(schema.session)
      .where(eq(schema.session.userId, userId));
    return { success: true, sessions: rows };
  } catch (err: any) {
    return { success: false, sessions: [], error: err.message };
  }
}

export async function deleteUserSessionTurso(sessionId: string) {
  try {
    const rows = await db
      .select({ userId: schema.session.userId })
      .from(schema.session)
      .where(eq(schema.session.id, sessionId))
      .limit(1);
    if (!rows[0]) return { success: false, error: 'Session not found' };
    await enforceDirectActionScope(rows[0].userId);
    await db
      .delete(schema.session)
      .where(and(eq(schema.session.id, sessionId), eq(schema.session.userId, rows[0].userId)));
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

export async function upsertThreadTurso(data: typeof schema.threads.$inferInsert) {
  try {
    await enforceDirectActionScope((data as any).creatorId);
    const updatedAt = data.updatedAt || new Date().toISOString();
    const payload = { ...data, updatedAt };
    const updatePayload: Record<string, any> = { ...payload };
    delete updatePayload.creatorId;
    delete updatePayload.targetKind;
    delete updatePayload.targetId;
    delete updatePayload.createdAt;
    await db.insert(schema.threads).values(payload).onConflictDoUpdate({
      target: schema.threads.id,
      set: updatePayload,
    });
    return { success: true };
  } catch (err: any) {
    console.error('[turso-ops] upsertThreadTurso failed:', err);
    return { success: false, error: err.message };
  }
}

export async function upsertThreadMessageTurso(data: typeof schema.threadMessages.$inferInsert) {
  try {
    await enforceDirectActionScope((data as any).senderId);
    const updatedAt = data.updatedAt || new Date().toISOString();
    const payload = { ...data, updatedAt };
    const updatePayload: Record<string, any> = { ...payload };
    delete updatePayload.threadId;
    delete updatePayload.senderId;
    delete updatePayload.createdAt;
    await db.insert(schema.threadMessages).values(payload).onConflictDoUpdate({
      target: schema.threadMessages.id,
      set: updatePayload,
    });
    return { success: true };
  } catch (err: any) {
    console.error('[turso-ops] upsertThreadMessageTurso failed:', err);
    return { success: false, error: err.message };
  }
}

export async function upsertNotesBatchTurso(items: (typeof schema.notes.$inferInsert)[]) {
  if (!Array.isArray(items) || items.length === 0) {
    return { success: true, count: 0 };
  }
  if (items.length > MAX_BULK_UPSERT_ROWS) {
    console.error('[turso-ops] upsertNotesBatchTurso blocked oversized batch:', items.length);
    return { success: false, count: 0, error: `Bulk note sync blocked: ${items.length} rows exceeds ${MAX_BULK_UPSERT_ROWS}` };
  }

  try {
    const ownerIds = Array.from(new Set(items.map((i) => (i as any)?.userId).filter(Boolean))) as string[];
    for (const uid of ownerIds) await enforceDirectActionScope(uid);
    if (items[0]?.userId) invalidateResourceCache('notes', items[0].userId);
    for (const item of items) {
      if (item?.id) invalidateResourceCache('notes', undefined, item.id);
    }
    const { broadcastRealtimeEvent } = await import('@/lib/realtime/partykit');

    // Same libSQL-over-HTTP rule as upsertGoalsBatchTurso: an interactive
    // transaction that hits a constraint failure auto-rolls back server-side, the
    // client's ROLLBACK then errors and the shared connection is poisoned. Write
    // row-by-row so a single bad note cannot wedge auth/session reads or stall
    // other writes for minutes.
    const nowIso = new Date().toISOString();
    const written: Array<{ insertPayload: any; updatePayload: any }> = [];
    const failures: Array<{ id: string; error: string }> = [];

    for (const raw of items) {
      if (!raw || !raw.id) continue;
      const { insertPayload, updatePayload } = noteUpsertParts(raw as any, nowIso);
      if (!insertPayload.id || !insertPayload.userId) continue;

      try {
        await db.insert(schema.notes).values(insertPayload as any).onConflictDoUpdate({
          target: schema.notes.id,
          set: updatePayload as any,
        });
        written.push({ insertPayload, updatePayload });
      } catch (rowErr: any) {
        failures.push({ id: String(insertPayload.id), error: rowErr?.message || String(rowErr) });
      }
    }

    for (const { insertPayload, updatePayload } of written) {
      await broadcastRealtimeEvent({
        databaseId: 'turso',
        tableId: 'ideas',
        rowId: String(insertPayload.id),
        action: 'update',
        payload: { $id: insertPayload.id, ...insertPayload, ...updatePayload },
        userId: String(insertPayload.userId),
      }).catch(() => {});
    }

    if (failures.length > 0) {
      console.error('[turso-ops] upsertNotesBatchTurso row failures:', failures);
    }

    return {
      success: failures.length === 0,
      count: written.length,
      ...(failures.length > 0 ? { failures } : {}),
    };
  } catch (err: any) {
    console.error('[turso-ops] upsertNotesBatchTurso failed:', err);
    return { success: false, error: err.message };
  }
}

export async function upsertNoteTurso(data: typeof schema.notes.$inferInsert) {
  try {
    await enforceDirectActionScope(data.userId);
    invalidateResourceCache('notes', data.userId, data.id);
    const nowIso = new Date().toISOString();
    const { insertPayload, updatePayload } = noteUpsertParts(data as any, nowIso);
    if (!insertPayload.id || !insertPayload.userId) {
      return { success: false, error: 'Missing idea id or userId' };
    }

    if ((data as any).content !== undefined) {
      const incomingLength = textLength((data as any).content);
      const wantsArticle = Boolean((data as any).article);
      if (incomingLength > CONTENT_LIMITS.noteFree || wantsArticle) {
        let existing: any = null;
        try {
          const rows = await db
            .select({ content: schema.notes.content, article: schema.notes.article })
            .from(schema.notes)
            .where(eq(schema.notes.id, insertPayload.id))
            .limit(1);
          existing = rows[0] || null;
        } catch {}
        const isArticle =
          (data as any).article !== undefined ? wantsArticle : Boolean(existing?.article);
        const limit = isArticle ? CONTENT_LIMITS.noteArticle : CONTENT_LIMITS.noteFree;
        // Grandfather oversized legacy notes; only block growth past the limit.
        if (textLength(existing?.content) <= limit && incomingLength > limit) {
          return {
            success: false,
            error: tooLong(incomingLength, limit, isArticle ? 'Article content' : 'Idea content'),
          };
        }
      }
    }

    await db.insert(schema.notes).values(insertPayload as any).onConflictDoUpdate({
      target: schema.notes.id,
      set: updatePayload as any,
    });

    try {
      const { broadcastRealtimeEvent } = await import('@/lib/realtime/partykit');
      const payload = { $id: insertPayload.id, ...insertPayload, ...updatePayload };
      await broadcastRealtimeEvent({
        databaseId: 'turso',
        tableId: 'ideas',
        rowId: String(insertPayload.id),
        action: 'update',
        payload,
        userId: String(insertPayload.userId),
      }).catch(() => {});
    } catch {}

    return { success: true };
  } catch (err: any) {
    console.error('[turso-ops] upsertNoteTurso failed:', err);
    return { success: false, error: err.message };
  }
}

export async function deleteNoteTurso(noteId: string) {
  try {
    invalidateResourceCache('notes', undefined, noteId);
    const updatedAt = new Date().toISOString();
    const ownerRows = await db
      .select({ userId: schema.notes.userId })
      .from(schema.notes)
      .where(eq(schema.notes.id, noteId))
      .limit(1);
    const ownerId = ownerRows[0]?.userId;
    if (ownerId) await enforceDirectActionScope(ownerId);
    await db
      .update(schema.notes)
      .set({ isTrashed: true, updatedAt })
      .where(eq(schema.notes.id, noteId));

    try {
      const { broadcastRealtimeEvent } = await import('@/lib/realtime/partykit');
      await broadcastRealtimeEvent({
        databaseId: 'turso',
        tableId: 'ideas',
        rowId: noteId,
        action: 'delete',
        payload: { $id: noteId, id: noteId, isDeleted: true, isTrash: true, userId: ownerId || undefined, updatedAt },
        userId: ownerId,
      }).catch(() => {});
    } catch {}

    return { success: true };
  } catch (err: any) {
    console.error('[turso-ops] deleteNoteTurso failed:', err);
    return { success: false, error: err.message };
  }
}

export const listNotesTurso = cache(async function listNotesTurso(userId: string, opts?: { fresh?: boolean }) {
  await enforceDirectActionScope(userId);
  const cacheKey = `notes:${userId}`;
  const cached = resourceCache.get(cacheKey);
  if (!opts?.fresh && cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  try {
    const allUserIds = await resolveAllUserIds(userId);

    const rows = await db
      .select()
      .from(schema.notes)
      .where(
        and(
          inArray(schema.notes.userId, allUserIds),
          // Legacy rows can have a NULL is_trashed; `= 0` would hide them forever.
          or(eq(schema.notes.isTrashed, false), isNull(schema.notes.isTrashed)),
        ),
      )
      .orderBy(desc(schema.notes.updatedAt))
      .limit(LIST_SAFETY_LIMIT);
    // Live copy + merge layer key rows by `$id`; Drizzle returns the physical `id`.
    const shapedRows = rows.map((row) => ({
      ...row,
      $id: row.id,
      $createdAt: row.createdAt,
      $updatedAt: row.updatedAt,
    }));
    const result = { success: true, rows: shapedRows };
    resourceCache.set(cacheKey, { data: result, expiresAt: Date.now() + queryTTLMs });
    return result;
  } catch (err: any) {
    console.error('[turso-ops] listNotesTurso failed:', err);
    return { success: false, rows: [], error: err.message };
  }
});

export async function getNoteTurso(noteId: string) {
  try {
    const rows = await db
      .select()
      .from(schema.notes)
      .where(eq(schema.notes.id, noteId))
      .limit(1);
    if (rows.length > 0) {
      const callerId = await directActionCallerId();
      if (callerId !== undefined) {
        const row: any = rows[0];
        const readable = row.userId === callerId || Boolean(row.isPublished) || Boolean(row.isPublic) || Boolean(row.isGuest);
        if (!readable) throw new Error('Forbidden');
      }
      const row = { ...rows[0], $id: rows[0].id, $createdAt: rows[0].createdAt, $updatedAt: rows[0].updatedAt };
      return { success: true, row };
    }
    return { success: false, row: null };
  } catch (err: any) {
    console.error('[turso-ops] getNoteTurso failed:', err);
    return { success: false, row: null, error: err.message };
  }
}

function goalUpsertParts(data: Record<string, any>, now: string) {
  const insertPayload: Record<string, any> = stripUndefined({
    ...data,
    id: data.id,
    userId: data.userId,
    // Required insert columns. SQLite validates the attempted insert row even when the
    // conflict turns into an UPDATE, so partial patches must still supply these.
    title: data.title ?? '',
    status: data.status ?? 'todo',
    createdAt: data.createdAt || now,
    updatedAt: data.updatedAt || now,
  });
  delete insertPayload.$id;

  const updatePayload: Record<string, any> = stripUndefined({ ...data });
  delete updatePayload.$id;
  delete updatePayload.id;
  delete updatePayload.userId;
  if (!data.createdAt) delete updatePayload.createdAt;
  updatePayload.updatedAt = data.updatedAt || now;
  return { insertPayload, updatePayload };
}

export async function upsertGoalsBatchTurso(
  items: (Partial<typeof schema.goals.$inferInsert> & { id: string; userId: string; title: string })[]
) {
  if (!Array.isArray(items) || items.length === 0) {
    return { success: true, count: 0 };
  }
  if (items.length > MAX_BULK_UPSERT_ROWS) {
    console.error('[turso-ops] upsertGoalsBatchTurso blocked oversized batch:', items.length);
    return { success: false, count: 0, error: `Bulk goal sync blocked: ${items.length} rows exceeds ${MAX_BULK_UPSERT_ROWS}` };
  }

  try {
    const ownerIds = Array.from(new Set(items.map((i) => (i as any)?.userId).filter(Boolean))) as string[];
    for (const uid of ownerIds) await enforceDirectActionScope(uid);
    if (items[0]?.userId) invalidateResourceCache('goals', items[0].userId);
    const { broadcastRealtimeEvent } = await import('@/lib/realtime/partykit');

    // libSQL over HTTP has no durable interactive transaction: if one row violates
    // a constraint the server auto-rolls back, the follow-up ROLLBACK fails with
    // "cannot rollback - no transaction is active", and the shared client is left
    // wedged so even Better Auth session reads start failing — which surfaced as a
    // multi-minute retry storm that stalled unrelated writes (form submits). Write
    // row-by-row so one poisoned row can neither wedge the client nor block the batch.
    const now = new Date().toISOString();
    const written: Array<{ data: any; insertPayload: any; updatePayload: any }> = [];
    const failures: Array<{ id: string; error: string }> = [];

    for (const data of items) {
      if (!data || !data.id) continue;
      try {
        const { insertPayload, updatePayload } = goalUpsertParts(data as any, now);
        await db.insert(schema.goals).values(insertPayload as any).onConflictDoUpdate({
          target: schema.goals.id,
          set: updatePayload as any,
        });
        written.push({ data, insertPayload, updatePayload });
      } catch (rowErr: any) {
        failures.push({ id: data.id, error: rowErr?.message || String(rowErr) });
      }
    }

    for (const { data, insertPayload, updatePayload } of written) {
      await broadcastRealtimeEvent({
        tableId: 'tasks',
        rowId: data.id,
        action: 'update',
        payload: { $id: data.id, ...insertPayload, ...updatePayload, userId: data.userId },
        userId: data.userId,
      }).catch(() => {});
    }

    if (failures.length > 0) {
      console.error('[turso-ops] upsertGoalsBatchTurso row failures:', failures);
    }

    return {
      success: failures.length === 0,
      count: written.length,
      ...(failures.length > 0 ? { failures } : {}),
    };
  } catch (err: any) {
    console.error('[turso-ops] upsertGoalsBatchTurso failed:', err);
    return { success: false, error: err.message };
  }
}

export async function upsertGoalTurso(
  data: Partial<typeof schema.goals.$inferInsert> & { id: string; userId: string; title: string }
) {
  try {
    await enforceDirectActionScope(data.userId);
    let existingGoal: Record<string, any> | null = null;
    try {
      const rows = await db
        .select({
          userId: schema.goals.userId,
          title: schema.goals.title,
          description: schema.goals.description,
          dueDate: schema.goals.dueDate,
          status: schema.goals.status,
          completedAt: schema.goals.completedAt,
          metadata: schema.goals.metadata,
        })
        .from(schema.goals)
        .where(eq(schema.goals.id, data.id))
        .limit(1);
      existingGoal = rows[0] || null;
    } catch {}

    if (data.description !== undefined) {
      const incomingLength = textLength(data.description);
      if (incomingLength > CONTENT_LIMITS.goalDescription) {
        // Reuse the row we already fetched; a second select here doubled the
        // per-save round trips for long descriptions during backlog flushes.
        const existingLength = textLength(existingGoal?.description);
        if (existingLength <= CONTENT_LIMITS.goalDescription) {
          return { success: false, error: tooLong(incomingLength, CONTENT_LIMITS.goalDescription, 'Goal description') };
        }
      }
    }
    const incomingMeta = (data as any).metadata;
    if (incomingMeta !== undefined) {
      let incoming: any = incomingMeta;
      if (typeof incoming === 'string') {
        try { incoming = JSON.parse(incoming); } catch { incoming = null; }
      }
      if (incoming && typeof incoming === 'object') {
        let existing: Record<string, any> = {};
        if (existingGoal?.metadata) {
          try { existing = JSON.parse(existingGoal.metadata); } catch {}
        }
        (data as any).metadata = JSON.stringify({ ...existing, ...incoming });
      }
    }

    try {
      const { syncGoalReminder } = await import('@/lib/scheduler/reminders');
      const ownerId = String(existingGoal?.userId || data.userId || '');
      if (ownerId) {
        const reminder = await syncGoalReminder({
          userId: ownerId,
          goalId: data.id,
          title: data.title !== undefined ? data.title : existingGoal?.title,
          dueDate: data.dueDate !== undefined ? data.dueDate : existingGoal?.dueDate,
          status: data.status !== undefined ? data.status : existingGoal?.status,
          metadata: data.metadata !== undefined ? (data as any).metadata : existingGoal?.metadata,
        });
        if (reminder.metadata) (data as any).metadata = reminder.metadata;
      }
    } catch (err: any) {
      console.warn('[turso-ops] goal reminder sync skipped:', err?.message || err);
    }

    invalidateResourceCache('goals', data.userId, data.id);
    const { insertPayload, updatePayload } = goalUpsertParts(data as any, new Date().toISOString());
    const eventPayload = { $id: data.id, ...insertPayload, ...updatePayload, userId: data.userId };

    await db.insert(schema.goals).values(insertPayload as any).onConflictDoUpdate({
      target: schema.goals.id,
      set: updatePayload as any,
    });

    try {
      const { broadcastRealtimeEvent } = await import('@/lib/realtime/partykit');
      await broadcastRealtimeEvent({
        tableId: 'tasks',
        rowId: data.id,
        action: 'update',
        payload: eventPayload,
        userId: data.userId,
      }).catch(() => {});
      await broadcastRealtimeEvent({
        tableId: 'goals',
        rowId: data.id,
        action: 'update',
        payload: eventPayload,
        userId: data.userId,
      }).catch(() => {});
    } catch {}

    return { success: true };
  } catch (err: any) {
    console.error('[turso-ops] upsertGoalTurso failed:', err);
    return { success: false, error: err.message };
  }
}

export const listGoalsTurso = cache(async function listGoalsTurso(userId: string) {
  await enforceDirectActionScope(userId);
  // ttl 0 = single-flight only; resourceCache below stays the source of truth.
  return readCache.run(`goals:${userId}`, async () => {
    const cacheKey = `goals:${userId}`;
    const cached = resourceCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.data;
    }

    try {
      const allUserIds = await resolveAllUserIds(userId);

      const rows = await db
        .select()
        .from(schema.goals)
        .where(and(
          inArray(schema.goals.userId, allUserIds),
          or(eq(schema.goals.isTrashed, false), isNull(schema.goals.isTrashed)),
        ))
        .orderBy(desc(schema.goals.updatedAt))
        .limit(LIST_SAFETY_LIMIT);
      const result = { success: true, rows };
      if (rows.length > 0) {
        resourceCache.set(cacheKey, { data: result, expiresAt: Date.now() + queryTTLMs });
      } else {
        resourceCache.delete(cacheKey);
      }
      return result;
    } catch (err: any) {
      console.error('[turso-ops] listGoalsTurso failed:', err);
      return { success: false, rows: [], error: err.message };
    }
  }, 0);
});

export async function getGoalTurso(goalId: string) {
  try {
    const rows = await db
      .select()
      .from(schema.goals)
      .where(eq(schema.goals.id, goalId))
      .limit(1);
    if (rows.length > 0) {
      await enforceDirectActionScope((rows[0] as any).userId);
      return { success: true, row: rows[0] };
    }
    return { success: false, row: null };
  } catch (err: any) {
    console.error('[turso-ops] getGoalTurso failed:', err);
    return { success: false, row: null, error: err.message };
  }
}

export async function deleteGoalTurso(goalId: string) {
  try {
    invalidateResourceCache('goals', undefined, goalId);
    const updatedAt = new Date().toISOString();
    const ownerRows = await db
      .select({ userId: schema.goals.userId })
      .from(schema.goals)
      .where(eq(schema.goals.id, goalId))
      .limit(1);
    const ownerId = ownerRows[0]?.userId;
    if (ownerId) {
      await enforceDirectActionScope(ownerId);
      try {
        const { cancelReminderJob } = await import('@/lib/scheduler/reminders');
        await cancelReminderJob(ownerId, `goal:${goalId}`);
      } catch {}
    }
    await db
      .update(schema.goals)
      .set({ isTrashed: true, updatedAt })
      .where(eq(schema.goals.id, goalId));
    try {
      const { broadcastRealtimeEvent } = await import('@/lib/realtime/partykit');
      await broadcastRealtimeEvent({
        tableId: 'tasks',
        rowId: goalId,
        action: 'delete',
        payload: { id: goalId, $id: goalId, isTrash: true, isDeleted: true, userId: ownerId || undefined, updatedAt },
        userId: ownerId,
      }).catch(() => {});
    } catch {}
    return { success: true };
  } catch (err: any) {
    console.error('[turso-ops] deleteGoalTurso failed:', err);
    return { success: false, error: err.message };
  }
}

export async function upsertFormTurso(data: typeof schema.forms.$inferInsert) {
  try {
    const raw = (data || {}) as Record<string, any>;
    if (!raw.id || !raw.userId) {
      return { success: false, error: 'Missing form id or userId' };
    }
    await enforceDirectActionScope(raw.userId);
    if (raw.description !== undefined) {
      const incomingLength = textLength(raw.description);
      if (incomingLength > CONTENT_LIMITS.formDescription) {
        let existingLength = 0;
        try {
          const rows = await db
            .select({ description: schema.forms.description })
            .from(schema.forms)
            .where(eq(schema.forms.id, raw.id))
            .limit(1);
          existingLength = textLength(rows[0]?.description);
        } catch {}
        if (existingLength <= CONTENT_LIMITS.formDescription) {
          return { success: false, error: tooLong(incomingLength, CONTENT_LIMITS.formDescription, 'Form description') };
        }
      }
    }
    if (raw.schema !== undefined && textLength(raw.schema) > CONTENT_LIMITS.formSchema) {
      return { success: false, error: tooLong(textLength(raw.schema), CONTENT_LIMITS.formSchema, 'Form fields') };
    }
    invalidateResourceCache('forms', raw.userId, raw.id);
    const nowIso = new Date().toISOString();

    // SQLite validates NOT NULL insert columns even when the conflict becomes an UPDATE.
    const insertPayload: Record<string, any> = stripUndefined({
      ...raw,
      id: raw.id,
      userId: raw.userId,
      title: raw.title ?? '',
      schema: raw.schema ?? '[]',
      createdAt: raw.createdAt || nowIso,
      updatedAt: raw.updatedAt || nowIso,
    });
    delete insertPayload.$id;
    delete insertPayload.creatorId;

    const updatePayload: Record<string, any> = stripUndefined({ ...raw });
    delete updatePayload.$id;
    delete updatePayload.id;
    delete updatePayload.creatorId;
    delete updatePayload.userId;
    if (!raw.createdAt) delete updatePayload.createdAt;
    updatePayload.updatedAt = raw.updatedAt || nowIso;

    await db.insert(schema.forms).values(insertPayload as any).onConflictDoUpdate({
      target: schema.forms.id,
      set: updatePayload as any,
    });

    try {
      const { broadcastRealtimeEvent } = await import('@/lib/realtime/partykit');
      await broadcastRealtimeEvent({
        tableId: 'forms',
        rowId: String(raw.id),
        action: 'update',
        payload: { $id: raw.id, ...insertPayload, ...updatePayload, userId: raw.userId },
        userId: String(raw.userId),
      }).catch(() => {});
    } catch {}

    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

export const listFormsTurso = cache(async function listFormsTurso(userId: string) {
  const cacheKey = `forms:${userId}`;
  const cached = resourceCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  try {
    const allUserIds = await resolveAllUserIds(userId);
    const wsRes = await listWorkspacesTurso(userId).catch(() => ({ rows: [] }));
    const workspaceIds = Array.isArray(wsRes?.rows)
      ? wsRes.rows.map((w: any) => w.id).filter(Boolean)
      : [];

    // Ownership scope is a union (own rows, co-owned rows, workspace rows); trash is an AND filter.
    const ownership = [
      or(
        inArray(schema.forms.userId, allUserIds),
        inArray(schema.forms.creatorId, allUserIds)
      ),
    ];
    if (workspaceIds.length > 0) {
      ownership.push(inArray(schema.forms.workspaceId, workspaceIds));
    }

    const rows = await db
      .select()
      .from(schema.forms)
      .where(and(
        or(...ownership),
        or(eq(schema.forms.isTrash, false), isNull(schema.forms.isTrash)),
      ))
      .orderBy(desc(schema.forms.createdAt))
      .limit(LIST_SAFETY_LIMIT);
    const result = { success: true, rows };
    resourceCache.set(cacheKey, { data: result, expiresAt: Date.now() + queryTTLMs });
    return result;
  } catch (err: any) {
    console.error('[turso-ops] listFormsTurso failed:', err);
    return { success: false, rows: [], error: err.message };
  }
});

function eventUpsertParts(data: Record<string, any>, now: string) {
  const userId = data.userId || data.creatorId;
  const insertPayload: Record<string, any> = stripUndefined({
    ...data,
    id: data.id,
    userId,
    // Same SQLite UPSERT constraint as notes/goals: NOT NULL insert columns are validated
    // even when the conflict resolves to an UPDATE, so partial patches must supply them.
    title: data.title ?? '',
    startTime: data.startTime || now,
    endTime: data.endTime || now,
    createdAt: data.createdAt || now,
    updatedAt: data.updatedAt || now,
  });
  delete insertPayload.$id;
  delete insertPayload.creatorId;

  const updatePayload: Record<string, any> = stripUndefined({ ...data });
  delete updatePayload.$id;
  delete updatePayload.id;
  delete updatePayload.creatorId;
  delete updatePayload.userId;
  if (!data.createdAt) delete updatePayload.createdAt;
  updatePayload.updatedAt = data.updatedAt || now;
  return { insertPayload, updatePayload };
}

export async function upsertEventTurso(data: typeof schema.events.$inferInsert) {
  try {
    await enforceDirectActionScope(data.userId);
    invalidateResourceCache('events', data.userId, data.id);
    const nowIso = new Date().toISOString();
    const { insertPayload, updatePayload } = eventUpsertParts(data as any, nowIso);
    if (!insertPayload.id || !insertPayload.userId) {
      return { success: false, error: 'Missing event id or userId' };
    }

    if (data.description !== undefined) {
      const incomingLength = textLength(data.description);
      if (incomingLength > CONTENT_LIMITS.eventDescription) {
        let existingLength = 0;
        try {
          const rows = await db
            .select({ description: schema.events.description })
            .from(schema.events)
            .where(eq(schema.events.id, insertPayload.id))
            .limit(1);
          existingLength = textLength(rows[0]?.description);
        } catch {}
        if (existingLength <= CONTENT_LIMITS.eventDescription) {
          return { success: false, error: tooLong(incomingLength, CONTENT_LIMITS.eventDescription, 'Event description') };
        }
      }
    }

    await db.insert(schema.events).values(insertPayload as any).onConflictDoUpdate({
      target: schema.events.id,
      set: updatePayload as any,
    });

    try {
      const { broadcastRealtimeEvent } = await import('@/lib/realtime/partykit');
      await broadcastRealtimeEvent({
        tableId: 'events',
        rowId: String(insertPayload.id),
        action: 'update',
        payload: { $id: insertPayload.id, ...insertPayload, ...updatePayload },
        userId: String(insertPayload.userId),
      }).catch(() => {});
    } catch {}

    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

export const listEventsTurso = cache(async function listEventsTurso(userId: string) {
  await enforceDirectActionScope(userId);
  return readCache.run(`events:${userId}`, async () => {
    const cacheKey = `events:${userId}`;
    const cached = resourceCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.data;
    }

    try {
      const allUserIds = await resolveAllUserIds(userId);
      const wsRes = await listWorkspacesTurso(userId).catch(() => ({ rows: [] }));
      const workspaceIds = Array.isArray(wsRes?.rows)
        ? wsRes.rows.map((w: any) => w.id).filter(Boolean)
        : [];

      // Ownership scope is a union (own rows, co-owned rows, workspace rows); trash is an AND filter.
      const ownership = [
        or(
          inArray(schema.events.userId, allUserIds),
          inArray(schema.events.creatorId, allUserIds)
        ),
      ];
      if (workspaceIds.length > 0) {
        ownership.push(inArray(schema.events.workspaceId, workspaceIds));
      }

      const rows = await db
        .select()
        .from(schema.events)
        .where(and(
          or(...ownership),
          or(eq(schema.events.isTrash, false), isNull(schema.events.isTrash)),
        ))
        .orderBy(desc(schema.events.createdAt))
        .limit(LIST_SAFETY_LIMIT);
      const result = { success: true, rows };
      resourceCache.set(cacheKey, { data: result, expiresAt: Date.now() + queryTTLMs });
      return result;
    } catch (err: any) {
      console.error('[turso-ops] listEventsTurso failed:', err);
      return { success: false, rows: [], error: err.message };
    }
  }, 0);
});

export async function upsertAgenticSessionTurso(data: typeof schema.agenticSessions.$inferInsert) {
  try {
    await rejectDirectActionCall();
    await db.insert(schema.agenticSessions).values(data).onConflictDoUpdate({
      target: schema.agenticSessions.id,
      set: data,
    });
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

export async function listAgenticSessionsTurso(userId: string) {
  try {
    const rows = await db.select().from(schema.agenticSessions).where(eq(schema.agenticSessions.userId, userId));
    return { success: true, rows };
  } catch (err: any) {
    return { success: false, rows: [], error: err.message };
  }
}

export async function upsertWorkflowTurso(data: typeof schema.workflows.$inferInsert) {
  try {
    await rejectDirectActionCall();
    await db.insert(schema.workflows).values(data).onConflictDoUpdate({
      target: schema.workflows.id,
      set: data,
    });
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

export async function listWorkflowsTurso(ownerId?: string) {
  try {
    const rows = ownerId
      ? await db.select().from(schema.workflows).where(eq(schema.workflows.ownerId, ownerId))
      : await db.select().from(schema.workflows);
    return { success: true, rows };
  } catch (err: any) {
    return { success: false, rows: [], error: err.message };
  }
}

export async function upsertCouponTurso(data: typeof schema.coupons.$inferInsert & { __cap?: string }) {
  try {
    requireInternalWriteCapability((data as any).__cap, `coupon:${data.id}`);
    const payload = { ...data };
    delete (payload as any).__cap;
    await db.insert(schema.coupons).values(payload).onConflictDoUpdate({
      target: schema.coupons.id,
      set: payload,
    });
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

export async function getCouponTurso(id: string) {
  try {
    const rows = await db.select().from(schema.coupons).where(eq(schema.coupons.id, id)).limit(1);
    if (rows.length > 0) {
      return { success: true, row: rows[0] };
    }
    return { success: false, row: null };
  } catch (err: any) {
    return { success: false, row: null, error: err.message };
  }
}

export async function listCouponsTurso(cap?: string) {
  try {
    requireInternalWriteCapability(cap, 'coupon-list');
    const rows = await db.select().from(schema.coupons);
    return { success: true, rows };
  } catch (err: any) {
    return { success: false, rows: [], error: err.message };
  }
}

export async function deleteCouponTurso(id: string, cap?: string) {
  try {
    requireInternalWriteCapability(cap, `coupon:${id}`);
    await db.delete(schema.coupons).where(eq(schema.coupons.id, id));
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

export async function upsertSubscriptionTurso(data: typeof schema.subscriptions.$inferInsert & { __cap?: string }) {
  try {
    requireInternalWriteCapability((data as any).__cap, `subscription:${data.userId}`);
    const updatedAt = data.updatedAt || new Date().toISOString();
    const payload = { ...data, updatedAt };
    delete (payload as any).__cap;
    await db.insert(schema.subscriptions).values(payload).onConflictDoUpdate({
      target: schema.subscriptions.id,
      set: payload,
    });
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

export async function upsertTelegramConnectionTurso(data: typeof schema.telegramConnections.$inferInsert) {
  try {
    await rejectDirectActionCall();
    if (!data.id) return { success: false, error: 'Missing telegram connection ID' };
    const payload = {
      id: data.id,
      pairCode: data.pairCode || null,
      tgChatId: data.tgChatId || null,
      tgUsername: data.tgUsername || null,
      isVerified: Boolean(data.isVerified),
      createdAt: data.createdAt || new Date().toISOString(),
    };
    await db.insert(schema.telegramConnections).values(payload).onConflictDoUpdate({
      target: schema.telegramConnections.id,
      set: payload,
    });
    return { success: true };
  } catch (err: any) {
    console.warn('[upsertTelegramConnectionTurso] Warning:', err.message);
    return { success: false, error: err.message };
  }
}

export async function upsertConversationTurso(
  data: Partial<typeof schema.conversations.$inferInsert> & { id: string; creatorId: string }
) {
  try {
    await enforceDirectActionScope(data.creatorId);
    const now = new Date().toISOString();
    const payload: typeof schema.conversations.$inferInsert = {
      ...data,
      createdAt: data.createdAt || now,
      updatedAt: data.updatedAt || now,
    } as any;
    const updatePayload: Record<string, any> = { ...payload };
    delete updatePayload.creatorId;
    delete updatePayload.createdAt;
    await db.insert(schema.conversations).values(payload).onConflictDoUpdate({
      target: schema.conversations.id,
      set: updatePayload,
    });
    return { success: true };
  } catch (err: any) {
    console.error('[turso-ops] upsertConversationTurso failed:', err);
    return { success: false, error: err.message };
  }
}

export async function getConversationTurso(conversationId: string) {
  try {
    const rows = await db
      .select()
      .from(schema.conversations)
      .where(eq(schema.conversations.id, conversationId))
      .limit(1);
    if (rows.length > 0) {
      return { success: true, row: rows[0] };
    }
    return { success: false, row: null };
  } catch (err: any) {
    console.error('[turso-ops] getConversationTurso failed:', err);
    return { success: false, row: null, error: err.message };
  }
}

export async function listConversationsTurso(userId: string) {
  try {
    const allUserIds = await resolveAllUserIds(userId);

    const memberRows = await db
      .select({ conversationId: schema.conversationMembers.conversationId })
      .from(schema.conversationMembers)
      .where(inArray(schema.conversationMembers.userId, allUserIds));
    const memberConvIds = memberRows.map((r) => r.conversationId).filter(Boolean);

    const combinedMap = new Map<string, any>();

    // Conversations where creator is in allUserIds
    const createdRows = await db
      .select()
      .from(schema.conversations)
      .where(inArray(schema.conversations.creatorId, allUserIds))
      .orderBy(desc(schema.conversations.updatedAt));
    for (const c of createdRows) {
      combinedMap.set(c.id, c);
    }

    // Conversations where user is a registered member
    if (memberConvIds.length > 0) {
      const convs = await db
        .select()
        .from(schema.conversations)
        .where(inArray(schema.conversations.id, memberConvIds))
        .orderBy(desc(schema.conversations.updatedAt));
      for (const c of convs) {
        combinedMap.set(c.id, c);
      }
    }

    // Conversations where participants contains any of allUserIds
    const { like } = await import('drizzle-orm');
    const participantConditions = allUserIds.map((uid) => like(schema.conversations.participants, `%${uid}%`));
    if (participantConditions.length > 0) {
      const participantMatches = await db
        .select()
        .from(schema.conversations)
        .where(participantConditions.length === 1 ? participantConditions[0] : or(...participantConditions))
        .orderBy(desc(schema.conversations.updatedAt))
        .limit(100);
      for (const c of participantMatches) {
        combinedMap.set(c.id, c);
      }
    }

    const rows = Array.from(combinedMap.values());
    rows.sort((a, b) => {
      const timeA = new Date(a.lastMessageAt || a.createdAt || 0).getTime();
      const timeB = new Date(b.lastMessageAt || b.createdAt || 0).getTime();
      return timeB - timeA;
    });

    return { success: true, rows };
  } catch (err: any) {
    console.error('[turso-ops] listConversationsTurso failed:', err);
    return { success: false, rows: [], error: err.message };
  }
}

export async function deleteConversationTurso(conversationId: string) {
  try {
    const ownerRows = await db
      .select({ creatorId: schema.conversations.creatorId })
      .from(schema.conversations)
      .where(eq(schema.conversations.id, conversationId))
      .limit(1);
    if (ownerRows[0]) await enforceDirectActionScope(ownerRows[0].creatorId);
    await db.delete(schema.conversations).where(eq(schema.conversations.id, conversationId));
    await db.delete(schema.conversationMembers).where(eq(schema.conversationMembers.conversationId, conversationId));
    await db.delete(schema.messages).where(eq(schema.messages.conversationId, conversationId));
    return { success: true };
  } catch (err: any) {
    console.error('[turso-ops] deleteConversationTurso failed:', err);
    return { success: false, error: err.message };
  }
}

export async function upsertMessageTurso(
  data: Partial<typeof schema.messages.$inferInsert> & { id: string; conversationId: string; senderId: string; content?: string }
) {
  try {
    await enforceDirectActionScope(data.senderId);
    const now = new Date().toISOString();
    const payload: typeof schema.messages.$inferInsert = {
      ...data,
      createdAt: data.createdAt || now,
      updatedAt: data.updatedAt || now,
    } as any;
    const updatePayload: Record<string, any> = { ...payload };
    delete updatePayload.senderId;
    delete updatePayload.conversationId;
    delete updatePayload.createdAt;
    await db.insert(schema.messages).values(payload).onConflictDoUpdate({
      target: schema.messages.id,
      set: updatePayload,
    });
    return { success: true };
  } catch (err: any) {
    console.error('[turso-ops] upsertMessageTurso failed:', err);
    return { success: false, error: err.message };
  }
}

export async function listMessagesTurso(conversationId: string, limit = 50, channelId?: string | null) {
  try {
    const { and, desc, eq: eqOp, isNull, or } = await import('drizzle-orm');
    const channelCondition =
      channelId === undefined
        ? undefined
        : channelId === null || channelId === '' || channelId === 'general'
          ? or(isNull(schema.messages.channelId), eqOp(schema.messages.channelId, ''))
          : eqOp(schema.messages.channelId, channelId);
    const rows = await db
      .select()
      .from(schema.messages)
      .where(
        channelCondition
          ? and(eqOp(schema.messages.conversationId, conversationId), channelCondition)
          : eqOp(schema.messages.conversationId, conversationId),
      )
      .orderBy(desc(schema.messages.createdAt))
      .limit(limit);
    return { success: true, rows };
  } catch (err: any) {
    console.error('[turso-ops] listMessagesTurso failed:', err);
    return { success: false, rows: [], error: err.message };
  }
}

export async function deleteMessageTurso(messageId: string) {
  try {
    const ownerRows = await db
      .select({ senderId: schema.messages.senderId })
      .from(schema.messages)
      .where(eq(schema.messages.id, messageId))
      .limit(1);
    if (ownerRows[0]) await enforceDirectActionScope(ownerRows[0].senderId);
    await db.delete(schema.messages).where(eq(schema.messages.id, messageId));
    return { success: true };
  } catch (err: any) {
    console.error('[turso-ops] deleteMessageTurso failed:', err);
    return { success: false, error: err.message };
  }
}

export async function upsertConversationMemberTurso(
  data: { id: string; conversationId: string; userId: string; role?: string }
) {
  try {
    await rejectDirectActionCall();
    const payload = {
      id: data.id,
      conversationId: data.conversationId,
      userId: data.userId,
      role: data.role || 'member',
    };
    await db.insert(schema.conversationMembers).values(payload).onConflictDoUpdate({
      target: schema.conversationMembers.id,
      set: { role: payload.role },
    });
    return { success: true };
  } catch (err: any) {
    console.error('[turso-ops] upsertConversationMemberTurso failed:', err);
    return { success: false, error: err.message };
  }
}

export async function upsertContextTurso(data: typeof schema.contexts.$inferInsert) {
  try {
    await rejectDirectActionCall();
    await db.insert(schema.contexts).values(data).onConflictDoUpdate({
      target: schema.contexts.id,
      set: data,
    });
    return { success: true };
  } catch (err: any) {
    console.error('[turso-ops] upsertContextTurso failed:', err);
    return { success: false, error: err.message };
  }
}

export async function listContextsTurso(userId: string, workspaceId?: string) {
  try {
    if (workspaceId) {
      const rows = await db.select().from(schema.contexts).where(and(eq(schema.contexts.userId, userId), eq(schema.contexts.workspaceId, workspaceId)));
      return { success: true, rows };
    }
    const rows = await db.select().from(schema.contexts).where(eq(schema.contexts.userId, userId));
    return { success: true, rows };
  } catch (err: any) {
    return { success: false, rows: [], error: err.message };
  }
}

export async function upsertKnowledgeGraphTurso(data: typeof schema.knowledgeGraph.$inferInsert) {
  try {
    await rejectDirectActionCall();
    await db.insert(schema.knowledgeGraph).values(data).onConflictDoUpdate({
      target: schema.knowledgeGraph.id,
      set: data,
    });
    return { success: true };
  } catch (err: any) {
    console.error('[turso-ops] upsertKnowledgeGraphTurso failed:', err);
    return { success: false, error: err.message };
  }
}

export async function upsertPatternTurso(data: typeof schema.patterns.$inferInsert) {
  try {
    await rejectDirectActionCall();
    await db.insert(schema.patterns).values(data).onConflictDoUpdate({
      target: schema.patterns.id,
      set: data,
    });
    return { success: true };
  } catch (err: any) {
    console.error('[turso-ops] upsertPatternTurso failed:', err);
    return { success: false, error: err.message };
  }
}

export async function insertSecurityLogTurso(data: typeof schema.securityLogs.$inferInsert) {
  try {
    await rejectDirectActionCall();
    await db.insert(schema.securityLogs).values(data);
    return { success: true };
  } catch (err: any) {
    console.error('[turso-ops] insertSecurityLogTurso failed:', err);
    return { success: false, error: err.message };
  }
}

export async function upsertResourcePinTurso(data: typeof schema.userResourcePins.$inferInsert) {
  try {
    await rejectDirectActionCall();
    await db.insert(schema.userResourcePins).values(data).onConflictDoUpdate({
      target: schema.userResourcePins.id,
      set: data,
    });
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

export async function deleteResourcePinTurso(pinId: string) {
  try {
    await rejectDirectActionCall();
    await db.delete(schema.userResourcePins).where(eq(schema.userResourcePins.id, pinId));
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

export async function upsertCommentTurso(data: typeof schema.comments.$inferInsert) {
  try {
    await rejectDirectActionCall();
    await db.insert(schema.comments).values(data).onConflictDoUpdate({
      target: schema.comments.id,
      set: data,
    });
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

export async function upsertProfileTurso(data: typeof schema.profiles.$inferInsert) {
  try {
    await rejectDirectActionCall();
    const updatedAt = data.updatedAt || new Date().toISOString();
    const payload = { ...data, updatedAt };
    await db.insert(schema.profiles).values(payload).onConflictDoUpdate({
      target: schema.profiles.id,
      set: payload,
    });
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

export const getProfileTurso = cache(async function getProfileTurso(userId: string) {
  const cacheKey = `profile:${userId}`;
  const cached = resourceCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }
  try {
    const rows = await db
      .select()
      .from(schema.profiles)
      .where(eq(schema.profiles.userId, userId))
      .limit(1);
    const result = { success: true, profile: rows[0] || null };
    resourceCache.set(cacheKey, { data: result, expiresAt: Date.now() + queryTTLMs });
    return result;
  } catch (err: any) {
    return { success: false, profile: null, error: err.message };
  }
});

export const getProfileByUsernameTurso = cache(async function getProfileByUsernameTurso(username: string) {
  const normalized = String(username || '').trim().toLowerCase().replace(/^@/, '');
  if (!normalized) return { success: true, profile: null };

  try {
    const rows = await db
      .select()
      .from(schema.profiles)
      .where(eq(schema.profiles.username, normalized))
      .limit(1);

    if (rows.length > 0) {
      return { success: true, profile: rows[0] };
    }

    const userRows = await db
      .select()
      .from(schema.user)
      .where(eq(schema.user.username, normalized))
      .limit(1);

    if (userRows.length > 0) {
      const u = userRows[0];
      return {
        success: true,
        profile: {
          id: `p-${u.id}`,
          userId: u.id,
          username: u.username || normalized,
          displayName: u.name,
          bio: null,
          avatar: u.image || null,
          isPublic: true,
          isGuest: false,
          isAvatar: Boolean(u.image),
          isContact: false,
          isOnlineVisible: true,
          status: 'active',
          preferences: '{}',
          createdAt: u.createdAt ? new Date(u.createdAt).toISOString() : new Date().toISOString(),
          updatedAt: u.updatedAt ? new Date(u.updatedAt).toISOString() : new Date().toISOString(),
        },
      };
    }

    return { success: true, profile: null };
  } catch (err: any) {
    return { success: false, profile: null, error: err.message };
  }
});
