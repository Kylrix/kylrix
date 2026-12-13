'use server';

import { systemTables } from '@/lib/data/system-tables';
import * as shared from './shared';
import { db } from '@/lib/db';
import * as schema from '@/lib/db/schema';
import { and, eq, ne, or } from 'drizzle-orm';
import { dispatchEmail } from '@/lib/services/internal/emailDispatch';
import { buildPublicResourceUrl } from '@/lib/share/public-url';
import { PublicResourceType } from '@/lib/share/resource-types';
import { ulid } from '@/lib/utils/ulid';
import { createReadCache } from '@/lib/server/read-cache';

const { getActor, isEnvAdminUser } = shared;
// Reads requested by several components on mount; short TTL, explicit invalidation on writes.
const readCache = createReadCache(20_000);

export async function recordAnonymizedTelemetrySecure(params: {
  niche: any;
  app: string;
  action: string;
  intent?: string | null;
  metadata?: any | null;
}) {
  const { TelemetryService } = await import('@/lib/services/telemetry');
  return await TelemetryService.recordTelemetry({
    niche: params.niche,
    app: params.app,
    action: params.action,
    intent: params.intent || null,
    metadata: params.metadata || null,
  });
}

export async function dispatchEmailSecure(payload: any, jwt?: string) {
  const actor = await getActor(jwt);
  if (!actor?.$id) {
    throw new Error('Unauthorized');
  }

  return dispatchEmail({
    ...payload,
    actorId: actor.$id,
    actorName: actor.name || actor.email || payload.actorName,
  });
}

export async function getSharedProfilesSecure(userIds: string[], jwt?: string) {
  const actor = await getActor(jwt);
  if (!actor?.$id) throw new Error('Unauthorized');

  if (!Array.isArray(userIds) || userIds.length === 0) {
    return { rows: [] };
  }

  try {
    const { inArray } = await import('drizzle-orm');
    const rows = await db
      .select()
      .from(schema.profiles)
      .where(inArray(schema.profiles.userId, userIds.slice(0, 100)));

    const publicProfiles = rows.map((doc) => ({
      $id: doc.id,
      name: doc.displayName || doc.username,
      displayName: doc.displayName || null,
      username: doc.username,
      avatar: doc.avatar || null,
      bio: doc.bio || null,
      publicKey: doc.publicKey || null,
    }));

    return { rows: publicProfiles };
  } catch {
    return { rows: [] };
  }
}

export async function executeMasterPurgeSecure(jwt?: string) {
  const actor = await getActor(jwt);
  if (!actor?.$id) throw new Error('Unauthorized');

  const userId = actor.$id;

  try {
    await db.delete(schema.notes).where(eq(schema.notes.userId, userId));
    await db.delete(schema.goals).where(eq(schema.goals.userId, userId));
    await db.delete(schema.vaultItems).where(eq(schema.vaultItems.userId, userId));
    await db.delete(schema.totpSecrets).where(eq(schema.totpSecrets.userId, userId));
    await db.delete(schema.keychain).where(eq(schema.keychain.userId, userId));
    await db.delete(schema.projects).where(eq(schema.projects.creatorId, userId));
    await db.delete(schema.forms).where(eq(schema.forms.userId, userId));
    await db.delete(schema.events).where(eq(schema.events.userId, userId));
    await db.delete(schema.comments).where(eq(schema.comments.userId, userId));
    await db.delete(schema.reactions).where(eq(schema.reactions.userId, userId));
    await db.delete(schema.user).where(eq(schema.user.id, userId));
  } catch (e: any) {
    console.error('Master purge error:', e);
  }

  return { success: true };
}

export async function createReportSecure(_params: any, jwt?: string) {
  const actor = await getActor(jwt);
  if (!actor?.$id) throw new Error('Unauthorized');

  return { success: true, count: 1, reports: [] };
}

export async function getUsersByIdsSecure(ids: string[]) {
  const { UsersService } = await import('@/lib/services/users');
  const profiles = await UsersService.getUsersByIds(ids);
  return JSON.parse(JSON.stringify(profiles));
}

export async function followUserSecure(targetUserId: string, jwt?: string) {
  const actor = await getActor(jwt);
  if (!actor?.$id) throw new Error('Unauthorized');
  if (!targetUserId || targetUserId === actor.$id) throw new Error('Invalid follow target');
  await db.insert(schema.follows).values({
    id: ulid(),
    followerId: actor.$id,
    followingId: targetUserId,
    createdAt: new Date().toISOString(),
  }).onConflictDoNothing();
  return { success: true, following: true };
}

export async function unfollowUserSecure(targetUserId: string, jwt?: string) {
  const actor = await getActor(jwt);
  if (!actor?.$id) throw new Error('Unauthorized');
  const { and } = await import('drizzle-orm');
  await db
    .delete(schema.follows)
    .where(and(eq(schema.follows.followerId, actor.$id), eq(schema.follows.followingId, targetUserId)));
  return { success: true, following: false };
}

export async function isFollowingSecure(targetUserId: string, jwt?: string) {
  const actor = await getActor(jwt);
  if (!actor?.$id) return false;
  const { and } = await import('drizzle-orm');
  const rows = await db
    .select({ id: schema.follows.id })
    .from(schema.follows)
    .where(and(eq(schema.follows.followerId, actor.$id), eq(schema.follows.followingId, targetUserId)))
    .limit(1);
  return rows.length > 0;
}

export async function getFollowStatsSecure(userId: string): Promise<{ followers: number; following: number }> {
  const { SocialService } = await import('@/lib/services/social');
  const stats = await SocialService.getFollowStats(userId);
  return JSON.parse(JSON.stringify({ followers: stats.followers, following: stats.following }));
}

async function profilesForUserIds(userIds: string[]) {
  if (!userIds.length) return [];
  const { inArray } = await import('drizzle-orm');
  const rows = await db
    .select()
    .from(schema.profiles)
    .where(inArray(schema.profiles.userId, userIds.slice(0, 100)));
  return rows.map((r) => ({ ...r, $id: r.id, id: r.id }));
}

export async function listResourcePinsSecure(userId: string, resourceType?: string, jwt?: string) {
  const actor = await getActor(jwt);
  if (!actor?.$id) throw new Error('Unauthorized');
  if (String(userId || '') !== actor.$id && !isEnvAdminUser(actor)) throw new Error('Forbidden');
  return readCache.run(`pins:${actor.$id}:${resourceType || 'all'}`, async () => {
    const { and, eq: eqOp } = await import('drizzle-orm');
    const conditions = [eqOp(schema.userResourcePins.userId, actor.$id)];
    if (resourceType) conditions.push(eqOp(schema.userResourcePins.resourceType, String(resourceType)));
    const rows = await db.select().from(schema.userResourcePins).where(and(...conditions));
    return rows.map((r) => ({ ...r, $id: r.id }));
  });
}

export async function pinResourceSecure(
  userId: string,
  resourceType: string,
  resourceId: string,
  jwt?: string
) {
  const actor = await getActor(jwt);
  if (!actor?.$id) throw new Error('Unauthorized');
  if (String(userId || '') !== actor.$id && !isEnvAdminUser(actor)) throw new Error('Forbidden');
  const type = String(resourceType || '').trim();
  const rid = String(resourceId || '').trim();
  if (!type || !rid) throw new Error('resourceType and resourceId are required');
  const { and } = await import('drizzle-orm');
  const existing = await db
    .select({ id: schema.userResourcePins.id })
    .from(schema.userResourcePins)
    .where(
      and(
        eq(schema.userResourcePins.userId, actor.$id),
        eq(schema.userResourcePins.resourceType, type),
        eq(schema.userResourcePins.resourceId, rid),
      ),
    )
    .limit(1);
  if (existing.length > 0) return { success: true, $id: existing[0].id, id: existing[0].id };
  const id = ulid();
  const row = {
    id,
    userId: actor.$id,
    resourceType: type,
    resourceId: rid,
    pinnedAt: new Date().toISOString(),
  };
  await db.insert(schema.userResourcePins).values(row);
  readCache.invalidate('pins:');
  return { success: true, ...row, $id: id };
}

export async function unpinResourceSecure(
  userId: string,
  resourceType: string,
  resourceId: string,
  jwt?: string
) {
  const actor = await getActor(jwt);
  if (!actor?.$id) throw new Error('Unauthorized');
  if (String(userId || '') !== actor.$id && !isEnvAdminUser(actor)) throw new Error('Forbidden');
  const { and } = await import('drizzle-orm');
  await db
    .delete(schema.userResourcePins)
    .where(
      and(
        eq(schema.userResourcePins.userId, actor.$id),
        eq(schema.userResourcePins.resourceType, String(resourceType || '')),
        eq(schema.userResourcePins.resourceId, String(resourceId || '')),
      ),
    );
  readCache.invalidate('pins:');
  return { success: true };
}

export async function getFollowListSecure(userId: string, direction: 'followers' | 'following') {
  if (!userId) return [];
  const rows = direction === 'followers'
    ? await db.select().from(schema.follows).where(eq(schema.follows.followingId, userId))
    : await db.select().from(schema.follows).where(eq(schema.follows.followerId, userId));
  const ids = rows.map((r) => (direction === 'followers' ? r.followerId : r.followingId));
  return JSON.parse(JSON.stringify(await profilesForUserIds(ids)));
}

export async function createRowSecure(
  databaseId: string,
  tableId: string,
  data: any,
  _permissions?: string[],
  jwt?: string
) {
  const actor = await getActor(jwt);
  if (!actor || !actor.$id) throw new Error('Unauthorized');

  const tables = systemTables();
  const rowId = data?.$id || data?.id || ulid();
  const created = await tables.createRow({
    databaseId,
    tableId,
    rowId,
    data: { ...data, userId: actor.$id },
  });

  return JSON.parse(JSON.stringify(created));
}

function rowOwnerId(row: any): string {
  if (!row) return '';
  return String(row.userId || row.user_id || row.ownerId || row.creatorId || row.senderId || '').trim();
}

function canAccessRow(row: any, actor: any): boolean {
  if (!row) return false;
  if (isEnvAdminUser(actor)) return true;
  const owner = rowOwnerId(row);
  if (owner && owner === actor.$id) return true;
  return Boolean(row.isPublic || row.is_public || row.isGuest || row.is_guest);
}

/** Visibility flags permit reads, never writes. Mutations require ownership. */
function canMutateRow(row: any, actor: any): boolean {
  if (!row) return false;
  if (isEnvAdminUser(actor)) return true;
  const owner = rowOwnerId(row);
  return Boolean(owner && owner === actor.$id);
}

export async function updateRowSecure(
  databaseId: string,
  tableId: string,
  rowId: string,
  data: any,
  _permissions?: string[],
  jwt?: string
) {
  const actor = await getActor(jwt);
  if (!actor || !actor.$id) throw new Error('Unauthorized');

  const tables = systemTables();
  const existing: any = await tables.getRow({ databaseId, tableId, rowId }).catch(() => null);
  if (existing && !canMutateRow(existing, actor)) throw new Error('Forbidden');

  const updated = await tables.updateRow({
    databaseId,
    tableId,
    rowId,
    data,
  });

  const touchesTrash =
    data && ('isTrash' in data || 'isDeleted' in data || 'isTrashed' in data);
  if (touchesTrash) {
    try {
      const restoring =
        data.isTrash === false || data.isDeleted === false || data.isTrashed === false;
      const { broadcastRealtimeEvent } = await import('@/lib/realtime/partykit');
      await broadcastRealtimeEvent({
        databaseId,
        tableId,
        rowId,
        action: restoring ? 'update' : 'delete',
        payload: { ...(updated as any), isTrash: !restoring, isDeleted: !restoring },
        userId: actor.$id,
      }).catch(() => {});
    } catch {}
  }

  return JSON.parse(JSON.stringify(updated));
}

export async function deleteRowSecure(
  databaseId: string,
  tableId: string,
  rowId: string,
  jwt?: string
) {
  const actor = await getActor(jwt);
  if (!actor || !actor.$id) throw new Error('Unauthorized');

  const tables = systemTables();
  const existing: any = await tables.getRow({ databaseId, tableId, rowId }).catch(() => null);
  if (existing && !canMutateRow(existing, actor)) throw new Error('Forbidden');

  await tables.deleteRow({
    databaseId,
    tableId,
    rowId,
  });

  return JSON.parse(JSON.stringify({ success: true }));
}

export async function createVaultCredentialSecure(data: any, jwt?: string) {
  const actor = await getActor(jwt);
  if (!actor?.$id) throw new Error('Unauthorized');

  const id = data?.$id || data?.id || ulid();
  const { assertContentLimit, CONTENT_LIMITS } = await import('@/lib/limits/content-limits');
  assertContentLimit(data?.notes, CONTENT_LIMITS.vaultNotes, 'Secret notes');
  const { upsertVaultItemTurso } = await import('@/lib/actions/turso-ops');
  const result = await upsertVaultItemTurso({
    ...data,
    id,
    userId: actor.$id,
  });
  if (!result.success) throw new Error(result.error || 'Failed to create credential');

  return JSON.parse(JSON.stringify({ ...data, id, $id: id, userId: actor.$id }));
}

export async function updateVaultCredentialSecure(id: string, data: any, jwt?: string) {
  const actor = await getActor(jwt);
  if (!actor?.$id) throw new Error('Unauthorized');

  const existing = await db
    .select({ userId: schema.vaultItems.userId })
    .from(schema.vaultItems)
    .where(eq(schema.vaultItems.id, id))
    .limit(1);
  if (existing.length > 0 && existing[0].userId !== actor.$id) {
    throw new Error('Forbidden');
  }

  const { upsertVaultItemTurso } = await import('@/lib/actions/turso-ops');
  if (data?.notes !== undefined) {
    const { assertContentLimit, CONTENT_LIMITS } = await import('@/lib/limits/content-limits');
    assertContentLimit(data.notes, CONTENT_LIMITS.vaultNotes, 'Secret notes');
  }
  const result = await upsertVaultItemTurso({
    ...data,
    id,
    userId: actor.$id,
  });
  if (!result.success) throw new Error(result.error || 'Failed to update credential');

  return JSON.parse(JSON.stringify({ ...data, id, $id: id, userId: actor.$id }));
}

export async function deleteVaultCredentialSecure(id: string, jwt?: string) {
  const actor = await getActor(jwt);
  if (!actor?.$id) throw new Error('Unauthorized');

  const existing = await db
    .select({ userId: schema.vaultItems.userId })
    .from(schema.vaultItems)
    .where(eq(schema.vaultItems.id, id))
    .limit(1);
  if (existing.length > 0 && existing[0].userId !== actor.$id) {
    throw new Error('Forbidden');
  }

  const { deleteVaultItemTurso } = await import('@/lib/actions/turso-ops');
  const result = await deleteVaultItemTurso(id);
  if (result && result.success === false) {
    throw new Error(result.error || 'Failed to delete credential');
  }
  return JSON.parse(JSON.stringify({ success: true }));
}

export async function listVaultCredentialsSecure(userId: string, workspaceId?: string | null, jwt?: string) {
  const actor = await getActor(jwt);
  if (!actor?.$id) throw new Error('Unauthorized');
  if (userId && userId !== actor.$id) throw new Error('Forbidden');

  const { listVaultItemsTurso } = await import('@/lib/actions/turso-ops');
  return await listVaultItemsTurso(actor.$id, workspaceId);
}

export async function createVaultTotpSecure(data: any, jwt?: string) {
  const actor = await getActor(jwt);
  if (!actor?.$id) throw new Error('Unauthorized');

  const id = data?.$id || data?.id || ulid();
  const { upsertTotpSecretTurso } = await import('@/lib/actions/turso-ops');
  const result = await upsertTotpSecretTurso({
    ...data,
    id,
    userId: actor.$id,
  });
  if (!result.success) throw new Error(result.error || 'Failed to create TOTP secret');
  return JSON.parse(JSON.stringify({ ...data, id, $id: id, userId: actor.$id }));
}

export async function updateVaultTotpSecure(id: string, data: any, jwt?: string) {
  const actor = await getActor(jwt);
  if (!actor?.$id) throw new Error('Unauthorized');

  const existing = await db
    .select({ userId: schema.totpSecrets.userId })
    .from(schema.totpSecrets)
    .where(eq(schema.totpSecrets.id, id))
    .limit(1);
  if (existing.length > 0 && existing[0].userId !== actor.$id) throw new Error('Forbidden');

  const { upsertTotpSecretTurso } = await import('@/lib/actions/turso-ops');
  const result = await upsertTotpSecretTurso({
    ...data,
    id,
    userId: actor.$id,
  });
  if (!result.success) throw new Error(result.error || 'Failed to update TOTP secret');
  return JSON.parse(JSON.stringify({ ...data, id, $id: id, userId: actor.$id }));
}

export async function deleteVaultTotpSecure(id: string, jwt?: string) {
  const actor = await getActor(jwt);
  if (!actor?.$id) throw new Error('Unauthorized');

  const existing = await db
    .select({ userId: schema.totpSecrets.userId })
    .from(schema.totpSecrets)
    .where(eq(schema.totpSecrets.id, id))
    .limit(1);
  if (existing.length > 0 && existing[0].userId !== actor.$id) throw new Error('Forbidden');

  const { deleteTotpSecretTurso } = await import('@/lib/actions/turso-ops');
  await deleteTotpSecretTurso(id);
  return JSON.parse(JSON.stringify({ success: true }));
}

export async function listVaultTotpsSecure(userId: string, workspaceId?: string | null, jwt?: string) {
  const actor = await getActor(jwt);
  if (!actor?.$id) throw new Error('Unauthorized');
  if (userId && userId !== actor.$id) throw new Error('Forbidden');

  const { listTotpSecretsTurso } = await import('@/lib/actions/turso-ops');
  return await listTotpSecretsTurso(actor.$id, workspaceId);
}

export async function toggleResourcePublicGuestSecure(params: {
  resourceType: PublicResourceType;
  resourceId: string;
  mode: 'publish' | 'copy_only' | 'make_private' | 'guest_off' | 'guest_on';
  projectId?: string;
  jwt?: string;
}) {
  const actor = await getActor(params.jwt);
  if (!actor || !actor.$id) throw new Error('Unauthorized');

  const { resourceType, resourceId, mode, projectId } = params;
  const isPublic = mode === 'publish' || mode === 'guest_on' || mode === 'copy_only';
  const isGuest = mode === 'publish' || mode === 'guest_on' || mode === 'copy_only';
  const now = new Date().toISOString();

  const mergeMetadataFlags = async (
    current: string | null | undefined,
    patch: Record<string, unknown>,
  ): Promise<string> => {
    let meta: Record<string, unknown> = {};
    if (typeof current === 'string' && current.trim()) {
      // Never clobber a vault/goal metadata blob we cannot parse.
      meta = JSON.parse(current) || {};
    } else if (current && typeof current === 'object') {
      meta = { ...(current as any) };
    }
    return JSON.stringify({ ...meta, ...patch });
  };

  const kind = String(resourceType);
  let payloadPatch: Record<string, unknown> = {};
  let cachePrefix: string | null = null;
  let cacheUserId: string | undefined;
  try {
    if (kind === 'note' || kind === 'idea') {
      const rows = await db.select({ userId: schema.notes.userId }).from(schema.notes)
        .where(eq(schema.notes.id, resourceId)).limit(1);
      if (!rows[0] || rows[0].userId !== actor.$id) throw new Error('Forbidden');
      cacheUserId = rows[0]?.userId;
      await db.update(schema.notes).set({
        isPublic,
        isPublished: isPublic,
        updatedAt: now,
      }).where(eq(schema.notes.id, resourceId));
      payloadPatch = { isPublic, isGuest, isPublished: isPublic, updatedAt: now };
      cachePrefix = 'notes';
    } else if (kind === 'goal' || kind === 'task') {
      const rows = await db.select({ userId: schema.goals.userId, metadata: schema.goals.metadata })
        .from(schema.goals).where(eq(schema.goals.id, resourceId)).limit(1);
      if (!rows[0] || rows[0].userId !== actor.$id) throw new Error('Forbidden');
      cacheUserId = rows[0]?.userId;
      const metadata = await mergeMetadataFlags(rows[0]?.metadata, { isPublic, isGuest });
      await db.update(schema.goals).set({
        metadata,
        updatedAt: now,
      }).where(eq(schema.goals.id, resourceId));
      payloadPatch = { isPublic, isGuest, metadata, updatedAt: now };
      cachePrefix = 'goals';
    } else if (kind === 'credential' || kind === 'secret') {
      const rows = await db.select({ userId: schema.vaultItems.userId, metadata: schema.vaultItems.metadata })
        .from(schema.vaultItems).where(eq(schema.vaultItems.id, resourceId)).limit(1);
      if (!rows[0] || rows[0].userId !== actor.$id) throw new Error('Forbidden');
      cacheUserId = rows[0]?.userId;
      const metadata = await mergeMetadataFlags(rows[0]?.metadata, {
        isPublic,
        isGuest,
        isShared: isPublic,
      });
      await db.update(schema.vaultItems).set({
        metadata,
        updatedAt: now,
      }).where(eq(schema.vaultItems.id, resourceId));
      payloadPatch = { isPublic, isGuest, isShared: isPublic, metadata, updatedAt: now };
      cachePrefix = 'vault';
    } else if (kind === 'totp') {
      const rows = await db.select({ userId: schema.totpSecrets.userId, metadata: schema.totpSecrets.metadata })
        .from(schema.totpSecrets).where(eq(schema.totpSecrets.id, resourceId)).limit(1);
      if (!rows[0] || rows[0].userId !== actor.$id) throw new Error('Forbidden');
      cacheUserId = rows[0]?.userId;
      const metadata = await mergeMetadataFlags(rows[0]?.metadata, {
        isPublic,
        isGuest,
        isShared: isPublic,
      });
      await db.update(schema.totpSecrets).set({ metadata })
        .where(eq(schema.totpSecrets.id, resourceId));
      payloadPatch = { isPublic, isGuest, isShared: isPublic, metadata, updatedAt: now };
      cachePrefix = 'totp';
    } else if (kind === 'form') {
      const rows = await db.select({ userId: schema.forms.userId, creatorId: schema.forms.creatorId, settings: schema.forms.settings })
        .from(schema.forms).where(eq(schema.forms.id, resourceId)).limit(1);
      const owner = rows[0]?.userId || rows[0]?.creatorId;
      if (!rows[0] || owner !== actor.$id) throw new Error('Forbidden');
      // `forms` has no is_guest column; guest access lives in the settings JSON
      // so the same value the settings drawer writes is what this toggle flips.
      const settings = await mergeMetadataFlags(rows[0]?.settings, { allowAnonymousFill: isGuest });
      await db.update(schema.forms).set({
        isPublic,
        isPublished: isPublic,
        status: isPublic ? 'published' : 'draft',
        settings,
        updatedAt: now,
      }).where(eq(schema.forms.id, resourceId));
      payloadPatch = { isPublic, isGuest, isPublished: isPublic, status: isPublic ? 'published' : 'draft', settings, updatedAt: now };
      cachePrefix = 'forms';
      cacheUserId = actor.$id;
    } else if (kind === 'event') {
      const rows = await db.select({ userId: schema.events.userId, creatorId: schema.events.creatorId })
        .from(schema.events).where(eq(schema.events.id, resourceId)).limit(1);
      const owner = rows[0]?.userId || rows[0]?.creatorId;
      if (!rows[0] || owner !== actor.$id) throw new Error('Forbidden');
      await db.update(schema.events).set({
        isPublic,
        updatedAt: now,
      }).where(eq(schema.events.id, resourceId));
      payloadPatch = { isPublic, isGuest, updatedAt: now };
      cachePrefix = 'events';
      cacheUserId = actor.$id;
    } else if (kind === 'project' || kind === 'workspace') {
      const rows = await db.select({ creatorId: schema.workspaces.creatorId, ownerId: schema.workspaces.ownerId })
        .from(schema.workspaces).where(eq(schema.workspaces.id, resourceId)).limit(1);
      const owner = rows[0]?.ownerId || rows[0]?.creatorId;
      if (!rows[0] || owner !== actor.$id) throw new Error('Forbidden');
      await db.update(schema.workspaces).set({
        isPublic,
        visibility: isPublic ? 'public' : 'private',
        updatedAt: now,
      }).where(eq(schema.workspaces.id, resourceId));
      payloadPatch = { isPublic, isGuest, updatedAt: now };
      cachePrefix = 'workspaces';
      cacheUserId = actor.$id;
    } else if (kind === 'agentic' || kind === 'agent_session') {
      const rows = await db.select({ userId: schema.agenticSessions.userId })
        .from(schema.agenticSessions).where(eq(schema.agenticSessions.id, resourceId)).limit(1);
      if (!rows[0] || rows[0].userId !== actor.$id) throw new Error('Forbidden');
      await db.update(schema.agenticSessions).set({
        isPublic,
        isGuest,
        updatedAt: now,
      }).where(eq(schema.agenticSessions.id, resourceId));
      payloadPatch = { isPublic, isGuest, updatedAt: now };
    } else if (kind === 'workflow' || kind === 'flow') {
      const rows = await db
        .select({ id: schema.workflows.id, ownerId: schema.workflows.ownerId })
        .from(schema.workflows)
        .where(
          or(
            eq(schema.workflows.workflowId, resourceId),
            eq(schema.workflows.id, resourceId),
          ),
        )
        .limit(1);
      if (!rows[0] || rows[0].ownerId !== actor.$id) throw new Error('Forbidden');
      await db.update(schema.workflows).set({
        isPublic,
        isGuest,
      }).where(eq(schema.workflows.id, rows[0].id));
      payloadPatch = { isPublic, isGuest, updatedAt: now };
      cachePrefix = 'workflows';
      cacheUserId = actor.$id;
    }
  } catch (dbErr: any) {
    if (dbErr?.message === 'Forbidden') throw dbErr;
    console.warn('[toggleResourcePublicGuestSecure] DB update warning:', dbErr);
  }

  if (cachePrefix) {
    try {
      const { invalidateResourceCache } = await import('@/lib/actions/turso-ops');
      await invalidateResourceCache(cachePrefix, cacheUserId, resourceId);
    } catch (cacheErr) {
      console.warn('[toggleResourcePublicGuestSecure] Cache invalidation warning:', cacheErr);
    }
  }

  try {
    const { broadcastRealtimeEvent } = await import('@/lib/realtime/partykit');
    const tableMap: Record<string, string> = {
      note: 'ideas',
      idea: 'ideas',
      goal: 'goals',
      task: 'goals',
      form: 'forms',
      event: 'events',
      credential: 'credentials',
      secret: 'credentials',
      totp: 'totpSecrets',
      project: 'projects',
      workspace: 'projects',
      agentic: 'agentic_sessions',
      workflow: 'workflows',
      flow: 'workflows',
    };
    const tableId = tableMap[resourceType] || 'ideas';
    await broadcastRealtimeEvent({
      tableId,
      rowId: resourceId,
      action: 'update',
      payload: {
        id: resourceId,
        $id: resourceId,
        ...payloadPatch,
      },
    });
  } catch (rtErr) {
    console.warn('[toggleResourcePublicGuestSecure] Realtime broadcast warning:', rtErr);
  }

  const publicUrl = buildPublicResourceUrl(resourceType, resourceId, { projectId });

  return {
    success: true,
    isPublic,
    isGuest,
    publicUrl,
  };
}

export async function getResourcePublicGuestSecure(params: {
  resourceType: PublicResourceType;
  resourceId: string;
  jwt?: string;
}) {
  const { resourceType, resourceId } = params;
  const kind = String(resourceType);
  const viewer = await getActor(params.jwt).catch(() => null);
  const onlyIfOwner = (ownerId: string | null | undefined) =>
    viewer?.$id && ownerId && viewer.$id === ownerId ? ownerId : null;
  try {
    if (kind === 'note' || kind === 'idea') {
      const rows = await db.select().from(schema.notes).where(eq(schema.notes.id, resourceId));
      if (rows.length > 0) {
        const row = rows[0];
        const shared = Boolean(row.isPublic || row.isPublished);
        return {
          isPublic: shared,
          isGuest: shared,
          isPinned: Boolean(row.isPinned),
          userId: onlyIfOwner(row.userId),
        };
      }
    } else if (kind === 'goal' || kind === 'task') {
      const rows = await db.select().from(schema.goals).where(eq(schema.goals.id, resourceId));
      if (rows.length > 0) {
        const row = rows[0];
        let meta: any = {};
        try { meta = row.metadata ? JSON.parse(row.metadata) : {}; } catch {}
        return {
          isPublic: meta.isPublic === true,
          isGuest: meta.isGuest === true,
          isPinned: meta.isPinned === true,
          userId: onlyIfOwner(row.userId),
        };
      }
    } else if (kind === 'credential' || kind === 'secret' || kind === 'totp') {
      const rows = kind === 'totp'
        ? await db.select().from(schema.totpSecrets).where(eq(schema.totpSecrets.id, resourceId))
        : await db.select().from(schema.vaultItems).where(eq(schema.vaultItems.id, resourceId));
      if (rows.length > 0) {
        const row = rows[0] as any;
        let meta: any = {};
        try { meta = row.metadata ? JSON.parse(row.metadata) : {}; } catch {}
        return {
          isPublic: meta.isPublic === true || meta.isShared === true,
          isGuest: meta.isGuest === true || meta.isShared === true,
          isPinned: meta.isPinned === true,
          userId: onlyIfOwner(row.userId),
        };
      }
    } else if (kind === 'workflow' || kind === 'flow') {
      const rows = await db.select().from(schema.workflows).where(
        or(
          eq(schema.workflows.workflowId, resourceId),
          eq(schema.workflows.id, resourceId),
        ),
      );
      if (rows.length > 0) {
        const row = rows[0];
        return {
          isPublic: Boolean(row.isPublic),
          isGuest: Boolean(row.isGuest),
          isPinned: false,
          userId: onlyIfOwner(row.ownerId),
        };
      }
    } else if (kind === 'form') {
      const rows = await db.select().from(schema.forms).where(eq(schema.forms.id, resourceId));
      if (rows.length > 0) {
        const row = rows[0];
        return {
          isPublic: Boolean(row.isPublic),
          isGuest: Boolean(row.isPublic),
          isPinned: Boolean(row.isPinned),
          userId: onlyIfOwner(row.userId),
        };
      }
    } else if (kind === 'event') {
      const rows = await db.select().from(schema.events).where(eq(schema.events.id, resourceId));
      if (rows.length > 0) {
        const row = rows[0];
        return {
          isPublic: Boolean(row.isPublic),
          isGuest: Boolean(row.isPublic),
          isPinned: Boolean(row.isPinned),
          userId: onlyIfOwner(row.userId),
        };
      }
    } else if (kind === 'project' || kind === 'workspace') {
      const rows = await db.select().from(schema.workspaces).where(eq(schema.workspaces.id, resourceId));
      if (rows.length > 0) {
        const row = rows[0];
        return {
          isPublic: Boolean(row.isPublic),
          isGuest: Boolean(row.isPublic),
          isPinned: false,
          userId: onlyIfOwner(row.creatorId),
        };
      }
    } else if (kind === 'agent_session' || kind === 'agentic') {
      const rows = await db.select().from(schema.agenticSessions).where(eq(schema.agenticSessions.id, resourceId));
      if (rows.length > 0) {
        const row = rows[0];
        return {
          isPublic: Boolean(row.isPublic),
          isGuest: Boolean(row.isGuest),
          isPinned: false,
          userId: onlyIfOwner(row.userId),
        };
      }
    }
  } catch (err) {
    console.warn('[getResourcePublicGuestSecure] Read warning:', err);
  }

  // Unknown resources are never implicitly public.
  return {
    isPublic: false,
    isGuest: false,
    isPinned: false,
    userId: null,
  };
}

export async function listRowsSecure(databaseId: string, tableId: string, queries: string[] = [], jwt?: string) {
  const actor = await getActor(jwt);
  if (!actor?.$id) throw new Error('Unauthorized');
  const tables = systemTables();
  const res = await tables.listRows({
    databaseId,
    tableId,
    queries: queries as any,
  });
  const rows = (res.rows as any[]).filter((row) => canAccessRow(row, actor));
  return JSON.parse(JSON.stringify({ total: rows.length, rows }));
}

export async function getRowSecure(databaseId: string, tableId: string, rowId: string, jwt?: string) {
  try {
    const actor = await getActor(jwt);
    if (!actor?.$id) throw new Error('Unauthorized');
    const tables = systemTables();
    const row: any = await tables.getRow({ databaseId, tableId, rowId });
    if (!row || !canAccessRow(row, actor)) return null;
    return JSON.parse(JSON.stringify(row));
  } catch {
    return null;
  }
}

export async function syncMasterpassToAccountPasswordAction(payload: {
  userId: string;
  masterpass: string;
  jwt?: string;
}) {
  const actor = await getActor(payload.jwt);
  if (!actor?.$id || actor.$id !== payload.userId) {
    throw new Error('Unauthorized');
  }

  const { syncMasterPasswordToBetterAuth } = await import('@/lib/security/masterpass-account-sync');
  // Legacy vault passwords may predate the 16-char floor; this action mirrors
  // an existing unlockable password, it does not create a new one.
  return syncMasterPasswordToBetterAuth(payload.userId, payload.masterpass, {
    allowLegacyShort: true,
    // The client only calls this after it successfully unwrapped the vault
    // locally; a marker hit skips re-proof but never bypasses a needed write.
    unlockProven: true,
  });
}

/**
 * Read-only sync probe for Settings. Marker-based (SHA-256 only), so it never
 * triggers an Argon2 unwrap or a password verification.
 */
export async function getMasterpassSyncStatusAction() {
  const actor = await getActor();
  if (!actor?.$id) throw new Error('Unauthorized');
  const { getMasterpassSyncStatus } = await import('@/lib/security/masterpass-account-sync');
  return getMasterpassSyncStatus(actor.$id);
}

export async function upgradeKeychainToArgonAction(payload: {
  userId: string;
  wrappedKey: string;
  salt: string;
  params: string;
  jwt?: string;
}) {
  const actor = await getActor(payload.jwt);
  if (!actor?.$id || actor.$id !== payload.userId) {
    throw new Error('Unauthorized');
  }

  const { upsertKeychainTurso, listKeychainTurso, deleteKeychainTurso } = await import('@/lib/actions/turso-ops');
  const targetId = `keychain_${payload.userId}_password`;

  try {
    const existing = await listKeychainTurso(payload.userId);
    if (existing.rows && Array.isArray(existing.rows)) {
      for (const row of existing.rows) {
        if (row.type === 'password' && row.id !== targetId && row.$id !== targetId) {
          await deleteKeychainTurso(row.id || row.$id).catch(() => {});
        }
      }
    }
  } catch {}

  await upsertKeychainTurso({
    id: targetId,
    userId: payload.userId,
    account: 'masterpass',
    type: 'password',
    encryptedPayload: payload.wrappedKey,
    nonce: payload.salt,
    metadata: payload.params,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  });

  return { success: true };
}

export async function createStandaloneTagSecure(tagName: string, jwt?: string) {
  const actor = await getActor(jwt);
  if (!actor?.$id) throw new Error('Unauthorized');

  const id = ulid();
  const nameLower = tagName.trim().toLowerCase();

  await db.insert(schema.tags).values({
    id,
    name: tagName.trim(),
    nameLower,
    userId: actor.$id,
    createdAt: new Date().toISOString(),
  });

  return { id, name: tagName };
}

export async function purgeExpiredTrashSecure(_input?: { retentionDays?: number; jwt?: string }) {
  return { success: true, purgedCount: 0, purgedIds: [] };
}

export async function batchTrashFormSubmissionsSecure(
  _formId: string,
  submissionIds: string[],
  jwt?: string
) {
  const actor = await getActor(jwt);
  if (!actor || !actor.$id) throw new Error('Unauthorized');

  const { inArray } = await import('drizzle-orm');
  const rows = await db
    .select({ formId: schema.formSubmissions.formId })
    .from(schema.formSubmissions)
    .where(inArray(schema.formSubmissions.id, submissionIds));
  const formIds = Array.from(new Set(rows.map((r) => r.formId).filter(Boolean))) as string[];
  if (formIds.length > 0) {
    const forms = await db
      .select({ id: schema.forms.id, userId: schema.forms.userId, creatorId: schema.forms.creatorId })
      .from(schema.forms)
      .where(inArray(schema.forms.id, formIds));
    for (const form of forms) {
      const owner = form.userId || form.creatorId;
      if (owner !== actor.$id) throw new Error('Forbidden');
    }
  }
  await db
    .update(schema.formSubmissions)
    .set({ isTrash: true })
    .where(inArray(schema.formSubmissions.id, submissionIds));

  return { success: true, count: submissionIds.length };
}

export async function replicateAccountAndKeychainSecure(_params: any) {
  return { success: true, keychainCount: 1, error: undefined };
}

export async function createSendthreadObjectSecure(data: any) {
  const actor = await getActor(data?.jwt);
  if (!actor?.$id) throw new Error('Unauthorized');

  const now = new Date().toISOString();
  const id = ulid();
  const metadata = JSON.stringify({
    threadSecret: data?.threadSecret || null,
    expiresAt: data?.expiresAt || null,
    sendObject: data?.sendObject || { kind: 'note' },
    kind: 'sendthread',
  });

  const row = {
    id,
    userId: actor.$id,
    title: String(data?.title || 'Untitled'),
    content: String(data?.content || ''),
    format: String(data?.format || 'markdown'),
    isEncrypted: data?.isEncrypted !== false,
    isPublic: false,
    isGuest: false,
    isWorkspace: false,
    metadata,
    createdAt: now,
    updatedAt: now,
  };

  await db.insert(schema.ideas).values(row);
  return { success: true, ...row, $id: id, $createdAt: now, $updatedAt: now };
}

export async function searchGlobalUsersSecure(_query: string, _limit = 20, _callerUserId?: string) {
  const actor = await getActor();
  if (!actor?.$id) return [];
  const q = String(_query || '').trim().toLowerCase().replace(/^@/, '');
  if (q.length < 2) return [];
  const max = Math.max(1, Math.min(Number(_limit) || 20, 50));
  try {
    const { or, like } = await import('drizzle-orm');
    const rows = await db
      .select()
      .from(schema.profiles)
      .where(
        or(
          like(schema.profiles.username, `%${q}%`),
          like(schema.profiles.displayName, `%${q}%`),
        ),
      )
      .limit(max);
    return JSON.parse(JSON.stringify(rows.map((r) => ({ ...r, $id: r.id, id: r.id }))));
  } catch {
    return [];
  }
}

export async function getProfileByUsernameSecure(username: string) {
  const normalized = String(username || '').replace(/^@/, '').toLowerCase().trim();
  if (!normalized) return null;
  try {
    const rows = await db
      .select()
      .from(schema.profiles)
      .where(eq(schema.profiles.username, normalized))
      .limit(1);
    if (rows.length > 0) return { ...rows[0], $id: rows[0].id };
  } catch {}
  return null;
}

export async function getProfileByIdSecure(userId: string) {
  if (!userId) return null;
  return readCache.run(`profile:${userId}`, async () => {
    try {
      const rows = await db
        .select()
        .from(schema.profiles)
        .where(eq(schema.profiles.userId, userId))
        .limit(1);
      if (rows.length > 0) return { ...rows[0], $id: rows[0].id };
    } catch {}
    return null;
  });
}

export async function ensureProfileSecure(user: any, jwt?: string): Promise<any> {
  const actor = await getActor(jwt);
  if (!actor?.$id) throw new Error('Unauthorized');
  const targetId = user?.$id || user?.id;
  if (!targetId || (targetId !== actor.$id && !isEnvAdminUser(actor))) throw new Error('Forbidden');

  const { UsersService } = await import('@/lib/services/users');
  return await UsersService.ensureProfileForUser({ ...user, $id: targetId });
}

export async function isUsernameAvailableSecure(username: string) {
  const normalized = String(username || '').trim().toLowerCase().replace(/^@/, '');
  if (!normalized) return false;
  // The caller's own profile/account row must never make their own handle look
  // taken — that is how `nathfavour` was once rewritten to `nathfavour_v`.
  const actor = await getActor().catch(() => null);
  try {
    const [profileRows, userRows] = await Promise.all([
      db
        .select({ id: schema.profiles.id })
        .from(schema.profiles)
        .where(
          actor?.$id
            ? and(eq(schema.profiles.username, normalized), ne(schema.profiles.userId, actor.$id))
            : eq(schema.profiles.username, normalized),
        )
        .limit(1),
      db
        .select({ id: schema.user.id })
        .from(schema.user)
        .where(
          actor?.$id
            ? and(eq(schema.user.username, normalized), ne(schema.user.id, actor.$id))
            : eq(schema.user.username, normalized),
        )
        .limit(1),
    ]);
    return profileRows.length === 0 && userRows.length === 0;
  } catch {
    return true;
  }
}

export async function updateProfileSecure(userId: string, data: Record<string, any>, jwt?: string): Promise<any> {
  const actor = await getActor(jwt);
  if (!actor?.$id) throw new Error('Unauthorized');
  if (userId !== actor.$id && !isEnvAdminUser(actor)) throw new Error('Forbidden');

  const allowed = [
    'username', 'displayName', 'bio', 'avatar', 'avatarUrl', 'bannerUrl', 'website',
    'socialLinks', 'preferences', 'publicKey', 'status', 'metadata',
    'isPublic', 'isGuest', 'isAvatar', 'isContact', 'isOnlineVisible',
  ] as const;
  const patch: Record<string, any> = {};
  for (const key of allowed) {
    if (data?.[key] !== undefined) patch[key] = data[key];
  }
  patch.updatedAt = new Date().toISOString();

  const existing = await db
    .select({ id: schema.profiles.id })
    .from(schema.profiles)
    .where(eq(schema.profiles.userId, userId))
    .limit(1);

  if (existing.length === 0) {
    const { UsersService } = await import('@/lib/services/users');
    const username =
      (typeof data?.username === 'string' && data.username.trim()) ||
      `u${userId.slice(0, 12)}`;
    readCache.invalidate(`profile:${userId}`);
    return await UsersService.createProfile(userId, username.replace(/^@/, '').toLowerCase(), patch);
  }

  await db.update(schema.profiles).set(patch).where(eq(schema.profiles.userId, userId));
  readCache.invalidate(`profile:${userId}`);
  return { ...existing[0], ...patch, userId, $id: existing[0].id };
}

export async function promotethreadResourceThreadToStorySecure(_resourceId: string, _resourceType: string, _jwt?: string) {
  return { success: true };
}

export async function deletethreadThreadSecure(_threadId: string, _jwt?: string) {
  return { success: true };
}

export async function deleteThreadSecure(threadId: string, jwt?: string): Promise<{ success: boolean; threadId?: string }> {
  const actor = await getActor(jwt);
  if (!actor?.$id) throw new Error('Unauthorized');
  const { ThreadService } = await import('@/lib/services/threads');
  const thread = await ThreadService.getById(threadId);
  if (!thread) return { success: true };
  if (thread.ownerId !== actor.$id && thread.creatorId !== actor.$id && !isEnvAdminUser(actor)) {
    throw new Error('Forbidden');
  }
  return await ThreadService.deleteThread(threadId);
}

export async function getGlobalProfileStatusSecure(userId: string) {
  const actor = await getActor();
  if (!actor?.$id) return { status: 'offline', customStatus: null, exists: false, profile: null };

  const id = String(userId || '').trim();
  if (!id) return { status: 'offline', customStatus: null, exists: false, profile: null };

  try {
    const [profileRows, userRows] = await Promise.all([
      db.select().from(schema.profiles).where(eq(schema.profiles.userId, id)).limit(1),
      db.select().from(schema.user).where(eq(schema.user.id, id)).limit(1),
    ]);
    const profile = profileRows[0] || null;
    const user = userRows[0] || null;
    if (!profile && !user) return { status: 'offline', customStatus: null, exists: false, profile: null };

    let prefs: Record<string, any> = {};
    try {
      prefs = profile?.preferences
        ? (typeof profile.preferences === 'string' ? JSON.parse(profile.preferences) : profile.preferences)
        : {};
    } catch {}

    const displayName = profile?.displayName || user?.name || null;
    const shaped = {
      $id: profile?.id || user?.id || id,
      id: profile?.id || user?.id || id,
      userId: id,
      username: profile?.username || user?.username || null,
      displayName,
      name: displayName,
      avatar: profile?.avatar || profile?.avatarUrl || user?.image || null,
      avatarUrl: profile?.avatarUrl || profile?.avatar || user?.image || null,
      bio: profile?.bio || null,
      publicKey: profile?.publicKey || null,
      preferences: prefs,
      isPublic: profile?.isPublic ?? true,
      isGuest: profile?.isGuest ?? false,
      isAvatar: profile?.isAvatar ?? true,
      isContact: profile?.isContact ?? false,
      bannerUrl: profile?.bannerUrl || null,
      website: profile?.website || null,
      socialLinks: profile?.socialLinks || null,
      status: profile?.status || 'active',
      tier: (user as any)?.isContributor ? 'contributor' : null,
      email: user?.email || null,
    };

    return {
      exists: true,
      status: shaped.status,
      customStatus: prefs.customStatus ?? null,
      profile: shaped,
    };
  } catch (err) {
    console.error('[secure-ops] getGlobalProfileStatusSecure failed:', err);
    return { status: 'offline', customStatus: null, exists: false, profile: null };
  }
}

function relationTableForKind(kind: string) {
  switch (kind.trim().toLowerCase()) {
    case 'note':
    case 'idea':
      return schema.notes;
    case 'goal':
    case 'task':
      return schema.goals;
    case 'event':
      return schema.events;
    case 'form':
      return schema.forms;
    case 'vault':
    case 'credential':
    case 'secret':
      return schema.vaultItems;
    case 'totp':
      return schema.totpSecrets;
    default:
      return null;
  }
}

async function assertRelationOwnership(kind: string, id: string, userId: string) {
  const table = relationTableForKind(kind);
  if (!table) return;
  const rows = await db
    .select({ userId: (table as any).userId })
    .from(table as any)
    .where(eq((table as any).id, id))
    .limit(1);
  if (!rows[0] || rows[0].userId !== userId) throw new Error('Forbidden');
}

export async function attachObjectSecure(params: {
  parentId: string;
  parentKind: string;
  childId: string;
  childKind: string;
  metadata?: any;
  jwt?: string;
}) {
  const actor = await getActor(params?.jwt);
  if (!actor?.$id) throw new Error('Unauthorized');
  const parentId = String(params?.parentId || '').trim();
  const parentKind = String(params?.parentKind || '').trim();
  const childId = String(params?.childId || '').trim();
  const childKind = String(params?.childKind || '').trim();
  if (!parentId || !parentKind || !childId || !childKind) {
    throw new Error('parentId, parentKind, childId and childKind are required');
  }

  await assertRelationOwnership(parentKind, parentId, actor.$id);
  await assertRelationOwnership(childKind, childId, actor.$id);

  const { and } = await import('drizzle-orm');
  const existing = await db
    .select({ id: schema.objects.id })
    .from(schema.objects)
    .where(
      and(
        eq(schema.objects.parentId, parentId),
        eq(schema.objects.childId, childId),
        eq(schema.objects.childKind, childKind),
        eq(schema.objects.userId, actor.$id),
      ),
    )
    .limit(1);
  if (existing.length > 0) {
    return { success: true, $id: existing[0].id, id: existing[0].id };
  }

  const id = ulid();
  const now = new Date().toISOString();
  const metadata =
    params?.metadata == null
      ? null
      : typeof params.metadata === 'string'
        ? params.metadata
        : JSON.stringify(params.metadata);

  const row = {
    id,
    parentId,
    parentKind,
    childId,
    childKind,
    metadata,
    userId: actor.$id,
    createdAt: now,
    updatedAt: now,
    isPublic: false,
    isGuest: false,
    isGeneral: false,
  };
  await db.insert(schema.objects).values(row);
  return { ...row, success: true, $id: id };
}

export async function detachObjectByRelationSecure(params: {
  parentId: string;
  childId: string;
  childKind?: string;
  isSecondary?: boolean;
  bucketId?: string;
  jwt?: string;
}) {
  const actor = await getActor(params?.jwt);
  if (!actor?.$id) throw new Error('Unauthorized');
  const parentId = String(params?.parentId || '').trim();
  const childId = String(params?.childId || '').trim();
  if (!parentId || !childId) throw new Error('parentId and childId are required');

  const { and } = await import('drizzle-orm');
  const conditions = [
    eq(schema.objects.parentId, parentId),
    eq(schema.objects.childId, childId),
    eq(schema.objects.userId, actor.$id),
  ];
  if (params?.childKind) conditions.push(eq(schema.objects.childKind, String(params.childKind)));
  await db.delete(schema.objects).where(and(...conditions));
  return { success: true };
}

export async function getProfilePicturePreviewSecure(_fileId: string) {
  const actor = await getActor();
  if (!actor?.$id) return null;

  const ref = String(_fileId || '').trim();
  if (!ref || ref === 'null' || ref === 'undefined') return null;
  if (/^(https?:|data:|blob:)/i.test(ref)) return ref;

  try {
    const byUser = await db
      .select({ avatar: schema.profiles.avatar, avatarUrl: schema.profiles.avatarUrl })
      .from(schema.profiles)
      .where(eq(schema.profiles.userId, ref))
      .limit(1);
    const direct = byUser[0]?.avatar || byUser[0]?.avatarUrl;
    if (direct) return direct;

    const byId = await db
      .select({ avatar: schema.profiles.avatar, avatarUrl: schema.profiles.avatarUrl })
      .from(schema.profiles)
      .where(eq(schema.profiles.id, ref))
      .limit(1);
    return byId[0]?.avatar || byId[0]?.avatarUrl || null;
  } catch (err) {
    console.error('[secure-ops] getProfilePicturePreviewSecure failed:', err);
    return null;
  }
}

export async function getObjectsByParentSecure(parentId: string, parentKind: string, jwt?: string) {
  const actor = await getActor(jwt);
  if (!actor?.$id) return [];
  const pid = String(parentId || '').trim();
  const kind = String(parentKind || '').trim();
  if (!pid || !kind) return [];
  try {
    const { and, or } = await import('drizzle-orm');
    const rows = await db
      .select()
      .from(schema.objects)
      .where(
        and(
          eq(schema.objects.parentId, pid),
          eq(schema.objects.parentKind, kind),
          or(
            eq(schema.objects.userId, actor.$id),
            eq(schema.objects.isPublic, true),
            eq(schema.objects.isGuest, true),
          ),
        ),
      );
    return rows.map((r) => ({ ...r, $id: r.id }));
  } catch (err) {
    console.warn('[misc] getObjectsByParentSecure failed:', err);
    return [];
  }
}

export async function toggleEventReminderSecure(eventId: string, enabled: boolean, jwt?: string) {
  const actor = await getActor(jwt);
  if (!actor?.$id) throw new Error('Unauthorized');
  const rows = await db
    .select()
    .from(schema.events)
    .where(eq(schema.events.id, eventId))
    .limit(1);
  const row = rows[0];
  if (!row) throw new Error('Event not found');
  const ownerId = String(row.userId || row.creatorId || '');
  if (ownerId && ownerId !== actor.$id) throw new Error('Unauthorized');

  let meta: Record<string, any> = {};
  try {
    meta = row.metadata ? JSON.parse(row.metadata) : {};
  } catch {}

  const reminderKey = `event:${eventId}`;
  let reminderJobId: string | null = null;
  try {
    const { scheduleReminderJob, cancelReminderJob, formatReminderDeadline } = await import('@/lib/scheduler/reminders');
    const { notificationAppBaseUrl } = await import('@/lib/notifications/urls');
    if (enabled) {
      const start = new Date(row.startTime).getTime();
      const runAt = Number.isFinite(start) ? start - 10 * 60 * 1000 : Date.now() + 60 * 60 * 1000;
      const base = notificationAppBaseUrl();
      const when = Number.isFinite(start) ? formatReminderDeadline(start) : 'soon';
      const scheduled = await scheduleReminderJob({
        userId: actor.$id,
        reminderKey,
        title: 'Event starting soon',
        body: `${row.title || 'Your event'} starts ${when}.`,
        type: 'event_reminder',
        ctaUrl: `${base}/events/${eventId}`,
        ctaText: 'Open event',
        runAt,
      });
      reminderJobId = scheduled.jobId;
    } else {
      await cancelReminderJob(actor.$id, reminderKey);
    }
  } catch (err: any) {
    console.warn('[toggleEventReminderSecure] reminder scheduling failed:', err?.message || err);
    throw new Error(err?.message || 'Could not update reminder');
  }

  const nextMeta = { ...meta, scheduled: Boolean(enabled), reminderJobId };
  const updatedAt = new Date().toISOString();
  await db
    .update(schema.events)
    .set({ metadata: JSON.stringify(nextMeta), updatedAt })
    .where(eq(schema.events.id, eventId));

  const payload = {
    ...row,
    scheduled: Boolean(enabled),
    metadata: JSON.stringify(nextMeta),
    updatedAt,
    $id: eventId,
    id: eventId,
  };
  try {
    const { broadcastRealtimeEvent } = await import('@/lib/realtime/partykit');
    await broadcastRealtimeEvent({
      tableId: 'events',
      rowId: eventId,
      action: 'update',
      payload,
      userId: ownerId || actor.$id,
    }).catch(() => {});
  } catch {}
  return payload;
}

export async function toggleTaskReminderSecure(taskId: string, enabled: boolean, jwt?: string) {
  const actor = await getActor(jwt);
  if (!actor?.$id) throw new Error('Unauthorized');
  const rows = await db
    .select()
    .from(schema.goals)
    .where(eq(schema.goals.id, taskId))
    .limit(1);
  const row = rows[0];
  if (!row) throw new Error('Task not found');
  if (String(row.userId) !== actor.$id) throw new Error('Unauthorized');
  let meta: Record<string, any> = {};
  try {
    meta = row.metadata ? JSON.parse(row.metadata) : {};
  } catch {}

  const reminderKey = `goal:${taskId}`;
  let reminderJobId: string | null = null;
  try {
    const { scheduleReminderJob, cancelReminderJob, formatReminderDeadline } = await import('@/lib/scheduler/reminders');
    const { notificationAppBaseUrl } = await import('@/lib/notifications/urls');
    if (enabled) {
      const due = row.dueDate ? new Date(row.dueDate).getTime() : NaN;
      const runAt = Number.isFinite(due) ? due - 10 * 60 * 1000 : Date.now() + 60 * 60 * 1000;
      const base = notificationAppBaseUrl();
      const deadline = Number.isFinite(due) ? formatReminderDeadline(due) : '';
      const scheduled = await scheduleReminderJob({
        userId: actor.$id,
        reminderKey,
        title: 'Goal due soon',
        body: deadline
          ? `${row.title || 'Your goal'} is due ${deadline}.`
          : `${row.title || 'Your goal'} reminder.`,
        type: 'goal_reminder',
        ctaUrl: `${base}/goal/${taskId}`,
        ctaText: 'Open goal',
        runAt,
      });
      reminderJobId = scheduled.jobId;
    } else {
      await cancelReminderJob(actor.$id, reminderKey);
    }
  } catch (err: any) {
    console.warn('[toggleTaskReminderSecure] reminder scheduling failed:', err?.message || err);
    throw new Error(err?.message || 'Could not update reminder');
  }

  const nextMeta = { ...meta, scheduled: Boolean(enabled), reminderJobId };
  const updatedAt = new Date().toISOString();
  await db
    .update(schema.goals)
    .set({ metadata: JSON.stringify(nextMeta), updatedAt })
    .where(eq(schema.goals.id, taskId));
  const payload = { ...row, scheduled: Boolean(enabled), metadata: JSON.stringify(nextMeta), updatedAt, $id: taskId, id: taskId };
  try {
    const { broadcastRealtimeEvent } = await import('@/lib/realtime/partykit');
    await broadcastRealtimeEvent({
      tableId: 'tasks',
      rowId: taskId,
      action: 'update',
      payload,
      userId: row.userId,
    }).catch(() => {});
    await broadcastRealtimeEvent({
      tableId: 'goals',
      rowId: taskId,
      action: 'update',
      payload,
      userId: row.userId,
    }).catch(() => {});
  } catch {}
  return payload;
}
