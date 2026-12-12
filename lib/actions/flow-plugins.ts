'use server';

import { and, desc, eq } from 'drizzle-orm';
import { db } from '@/lib/db';
import * as schema from '@/lib/db/schema';
import { getProductName } from '@/lib/config/product';
import { ulid } from '@/lib/utils/ulid';
import { getActor } from '@/lib/actions/secure-ops';
import { canAccessObject, listAccessibleForeignObjectIds } from '@/lib/access/object-access';
import { FlowInstallService } from '@/lib/services/flow-installs';
import { FlowBindingService, type FlowBindingRow, type FlowBindingScopeType } from '@/lib/services/flow-bindings';
import { WorkflowDbService, type StoredWorkflow } from '@/lib/services/workflows';
import { BUILTIN_FLOWS, getBuiltinFlow } from '@/lib/flows/builtins';
import { normalizeManifest } from '@/lib/flows/manifest';
import { objectScopeKey, workspaceScopeKey } from '@/lib/flows/binding-resolve';
import type { DiscoverFlow } from '@/lib/flows/types';
import type { FlowSurface } from '@/lib/flows/manifest';
import {
  createConversationTransactionalInternal,
  createMessageInternal,
} from '@/lib/services/internal/chat';

function builtinToDiscover(flowId: string): DiscoverFlow | null {
  const builtin = getBuiltinFlow(flowId);
  if (!builtin) return null;
  const manifest = normalizeManifest(builtin.manifest, builtin.steps);
  return {
    ...builtin,
    manifest,
    kind: manifest.kind,
    surfaces: manifest.surfaces,
    triggers: manifest.triggers,
    installed: true,
  };
}

function storedToDiscover(row: StoredWorkflow, installed: boolean): DiscoverFlow {
  return { ...row, manifest: row.manifest, installed };
}

export type FlowPluginCatalog = {
  flows: DiscoverFlow[];
  bindings: FlowBindingRow[];
  installedIds: string[];
};

/**
 * One-shot hydration for the client runtime: installed flows (builtin + user),
 * per-scope bindings, and normalized manifests.
 */
export async function listFlowPluginsSecure(jwt?: string): Promise<
  { success: true; data: FlowPluginCatalog } | { success: false; error: string }
> {
  try {
    const actor = await getActor(jwt);
    if (!actor?.$id) return { success: false, error: 'Unauthorized' };

    const installs = await FlowInstallService.listForInstaller(actor.$id);
    const installedIds = [...new Set(installs.map((row) => String(row.flowId)))];
    const builtinIds = installedIds.filter((id) => id.startsWith('kylrix-'));
    const dbIds = installedIds.filter((id) => !id.startsWith('kylrix-'));

    const [bindings, rows] = await Promise.all([
      FlowBindingService.listForUser(actor.$id),
      WorkflowDbService.listByWorkflowIds(dbIds),
    ]);

    const byId = new Map<string, DiscoverFlow>();
    for (const id of builtinIds) {
      const flow = builtinToDiscover(id);
      if (flow) byId.set(id, flow);
    }
    for (const row of rows) byId.set(row.id, storedToDiscover(row, true));

    return {
      success: true,
      data: { flows: Array.from(byId.values()), bindings, installedIds },
    };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed to load flow plugins' };
  }
}

/** Full marketplace catalog: builtins + public rows + the caller's own flows. */
export async function listFlowMarketplaceSecure(jwt?: string) {
  try {
    const actor = await getActor(jwt).catch(() => null);
    const [publicRows, ownRows, installs] = await Promise.all([
      WorkflowDbService.listPublicWorkflows(),
      actor?.$id ? WorkflowDbService.listWorkflows() : Promise.resolve([]),
      actor?.$id ? FlowInstallService.listForInstaller(actor.$id) : Promise.resolve([]),
    ]);

    const installedIds = new Set(installs.map((row) => String(row.flowId)));
    const byId = new Map<string, DiscoverFlow>();

    for (const builtin of BUILTIN_FLOWS) {
      const manifest = normalizeManifest(builtin.manifest, builtin.steps);
      byId.set(builtin.id, {
        ...builtin,
        manifest,
        kind: manifest.kind,
        surfaces: manifest.surfaces,
        triggers: manifest.triggers,
        installed: installedIds.has(builtin.id),
      });
    }
    let sharedIds = new Set<string>();
    if (actor?.$id) {
      sharedIds = new Set(
        await listAccessibleForeignObjectIds({ actorId: actor.$id, kind: 'flow', limit: 200 }),
      );
    }
    for (const row of [...publicRows, ...ownRows]) {
      if (
        actor?.$id &&
        row.ownerId &&
        row.ownerId !== actor.$id &&
        !row.isPublic &&
        !sharedIds.has(row.id)
      ) {
        continue;
      }
      byId.set(row.id, storedToDiscover(row, installedIds.has(row.id)));
    }

    return { success: true as const, data: Array.from(byId.values()) };
  } catch (err: any) {
    return { success: false as const, error: err?.message || 'Failed to load marketplace' };
  }
}

export async function setFlowBindingSecure(params: {
  flowId: string;
  scopeType?: FlowBindingScopeType;
  scopeKey?: string;
  workspaceId?: string;
  entityKind?: string;
  entityId?: string;
  enabled?: boolean;
  surfaces?: FlowSurface[] | null;
  config?: Record<string, unknown> | null;
  jwt?: string;
}) {
  try {
    const actor = await getActor(params.jwt);
    if (!actor?.$id) return { success: false as const, error: 'Unauthorized' };

    const flowId = String(params.flowId || '').trim();
    if (!flowId) return { success: false as const, error: 'flowId required' };

    let scopeType: FlowBindingScopeType = params.scopeType || 'user';
    let scopeKey = params.scopeKey;

    if (!scopeKey) {
      if (scopeType === 'workspace') {
        if (!params.workspaceId) return { success: false as const, error: 'workspaceId required' };
        scopeKey = workspaceScopeKey(params.workspaceId);
      } else if (scopeType === 'object') {
        if (!params.entityKind || !params.entityId) {
          return { success: false as const, error: 'entityKind and entityId required' };
        }
        scopeKey = objectScopeKey(params.entityKind, params.entityId);
      } else {
        scopeType = 'user';
        scopeKey = 'user';
      }
    }

    const row = await FlowBindingService.upsert({
      userId: actor.$id,
      flowId,
      scopeType,
      scopeKey,
      enabled: params.enabled,
      surfaces: params.surfaces,
      config: params.config,
    });

    return { success: true as const, data: row };
  } catch (err: any) {
    return { success: false as const, error: err?.message || 'Failed to update flow binding' };
  }
}

export async function removeFlowBindingSecure(params: {
  flowId: string;
  scopeType: FlowBindingScopeType;
  scopeKey: string;
  jwt?: string;
}) {
  try {
    const actor = await getActor(params.jwt);
    if (!actor?.$id) return { success: false as const, error: 'Unauthorized' };
    await FlowBindingService.remove({
      userId: actor.$id,
      flowId: String(params.flowId || '').trim(),
      scopeType: params.scopeType,
      scopeKey: params.scopeKey,
    });
    return { success: true as const };
  } catch (err: any) {
    return { success: false as const, error: err?.message || 'Failed to remove binding' };
  }
}

/** Revoke every active install of a flow for the caller (uninstall from any scope). */
export async function uninstallFlowPluginSecure(flowId: string, jwt?: string) {
  try {
    const actor = await getActor(jwt);
    if (!actor?.$id) return { success: false as const, error: 'Unauthorized' };
    const installs = await FlowInstallService.listForInstaller(actor.$id);
    const matches = installs.filter((row) => String(row.flowId) === String(flowId).trim());
    for (const row of matches) {
      await FlowInstallService.revoke({ installId: row.$id, installerId: actor.$id });
    }
    return { success: true as const, revoked: matches.length };
  } catch (err: any) {
    return { success: false as const, error: err?.message || 'Failed to uninstall flow' };
  }
}

async function findDirectConversation(actorId: string, recipientId: string): Promise<string | null> {
  const rows = await db
    .select({ id: schema.conversations.id, participants: schema.conversations.participants })
    .from(schema.conversations)
    .where(eq(schema.conversations.type, 'direct'))
    .limit(2000);

  for (const row of rows) {
    let parts: string[] = [];
    try {
      const parsed = row.participants ? JSON.parse(row.participants) : [];
      parts = Array.isArray(parsed) ? parsed.map(String) : [];
    } catch {
      continue;
    }
    if (parts.length === 2 && parts.includes(actorId) && parts.includes(recipientId)) {
      return row.id;
    }
  }
  return null;
}

/**
 * Flow inbox primitive: writes into the Kylrix inbox (conversations/messages)
 * only. Email / Telegram fan-out stays downstream and opt-in, never triggered here.
 */
export async function sendFlowInboxSecure(params: {
  recipientId?: string;
  recipientIds?: string[];
  conversationId?: string;
  content: string;
  type?: string;
  metadata?: Record<string, unknown> | null;
  jwt?: string;
}) {
  try {
    const actor = await getActor(params.jwt);
    if (!actor?.$id) return { success: false as const, error: 'Unauthorized' };

    const content = String(params.content || '').trim();
    if (!content) return { success: false as const, error: 'Message content required' };

    let conversationId = params.conversationId || null;
    let recipientId: string | null = null;

    if (!conversationId) {
      const recipients = (params.recipientIds || (params.recipientId ? [params.recipientId] : []))
        .map((id) => String(id || '').trim())
        .filter((id) => id && id !== actor.$id);
      if (!recipients.length) return { success: false as const, error: 'recipientId required' };

      recipientId = recipients[0];
      const profile = await db
        .select({ userId: schema.profiles.userId })
        .from(schema.profiles)
        .where(eq(schema.profiles.userId, recipientId))
        .limit(1);
      if (!profile.length) return { success: false as const, error: 'Recipient not found' };

      conversationId = await findDirectConversation(actor.$id, recipientId);
      if (!conversationId) {
        const created = await createConversationTransactionalInternal({
          actorId: actor.$id,
          participants: [actor.$id, recipientId],
          type: 'direct',
          isEncrypted: false,
          encryptionVersion: 'none',
        });
        conversationId = created.id;
      }
    }

    if (!conversationId) {
      return { success: false as const, error: 'Conversation not found' };
    }

    const member = await db
      .select({ id: schema.conversationMembers.id })
      .from(schema.conversationMembers)
      .where(and(
        eq(schema.conversationMembers.conversationId, conversationId),
        eq(schema.conversationMembers.userId, actor.$id),
      ))
      .limit(1);
    if (!member.length) {
      const convRows = await db
        .select({
          creatorId: schema.conversations.creatorId,
          participants: schema.conversations.participants,
          isPublic: schema.conversations.isPublic,
        })
        .from(schema.conversations)
        .where(eq(schema.conversations.id, conversationId))
        .limit(1);
      const conv = convRows[0];
      if (!conv) return { success: false as const, error: 'Conversation not found' };
      let participants: string[] = [];
      try {
        const parsed = conv.participants ? JSON.parse(conv.participants) : [];
        participants = Array.isArray(parsed) ? parsed.map(String) : [];
      } catch {}
      const joined = conv.creatorId === actor.$id || participants.includes(actor.$id) || Boolean(conv.isPublic);
      if (!joined) return { success: false as const, error: 'Forbidden' };
    }

    const message = await createMessageInternal({
      conversationId,
      senderId: actor.$id,
      content,
      type: params.type || 'flow',
    });
    const now = new Date().toISOString();
    await db
      .update(schema.conversations)
      .set({
        lastMessageId: message.id,
        lastMessageAt: now,
        lastMessageText: content.slice(0, 280),
        lastMessageSenderId: actor.$id,
        updatedAt: now,
      })
      .where(eq(schema.conversations.id, conversationId));

    return {
      success: true as const,
      conversationId,
      messageId: message.id,
      recipientId,
    };
  } catch (err: any) {
    return { success: false as const, error: err?.message || 'Failed to send inbox message' };
  }
}

export async function notifyUserSecure(
  params: { title: string; body: string; type?: string; ctaUrl?: string | null },
  jwt?: string
) {
  try {
    const actor = await getActor(jwt);
    if (!actor?.$id) return { success: false as const, error: 'Unauthorized' };
    const { notifyUser } = await import('@/lib/services/internal/notify-user');
    const result = await notifyUser({
      userId: actor.$id,
      title: String(params.title || `${getProductName()} update`),
      body: String(params.body || ''),
      type: params.type ? String(params.type) : 'flow',
      ctaUrl: params.ctaUrl ? String(params.ctaUrl) : null,
    });
    return { success: result.delivered !== 'none', data: result };
  } catch (err: any) {
    return { success: false as const, error: err?.message || 'Failed to notify user' };
  }
}

export type FlowRunRecord = {
  flowId: string;
  trigger: string;
  surface: string;
  status: 'ok' | 'error' | 'skipped';
  entityKind?: string | null;
  entityId?: string | null;
  workspaceId?: string | null;
  input?: unknown;
  output?: unknown;
  error?: string | null;
  durationMs?: number | null;
};

export async function recordFlowRunsSecure(runs: FlowRunRecord[], jwt?: string) {
  try {
    const actor = await getActor(jwt);
    if (!actor?.$id) return { success: false as const, error: 'Unauthorized' };
    if (!Array.isArray(runs) || !runs.length) return { success: true as const, count: 0 };

    const now = new Date().toISOString();
    const rows = runs.slice(0, 50).map((run) => ({
      id: ulid(),
      userId: actor.$id,
      flowId: String(run.flowId || '').slice(0, 120),
      trigger: String(run.trigger || 'manual').slice(0, 80),
      surface: String(run.surface || 'web').slice(0, 16),
      status: ['ok', 'error', 'skipped'].includes(run.status) ? run.status : 'ok',
      entityKind: run.entityKind ? String(run.entityKind).slice(0, 32) : null,
      entityId: run.entityId ? String(run.entityId).slice(0, 128) : null,
      workspaceId: run.workspaceId ? String(run.workspaceId).slice(0, 128) : null,
      input: run.input ? JSON.stringify(run.input).slice(0, 8000) : null,
      output: run.output ? JSON.stringify(run.output).slice(0, 8000) : null,
      error: run.error ? String(run.error).slice(0, 2000) : null,
      durationMs: typeof run.durationMs === 'number' ? Math.max(0, Math.round(run.durationMs)) : null,
      createdAt: now,
    }));

    await db.insert(schema.flowRuns).values(rows);
    return { success: true as const, count: rows.length };
  } catch (err: any) {
    return { success: false as const, error: err?.message || 'Failed to record flow runs' };
  }
}

export async function listFlowRunsSecure(params: { flowId?: string; limit?: number; jwt?: string } = {}) {
  try {
    const actor = await getActor(params.jwt);
    if (!actor?.$id) return { success: false as const, error: 'Unauthorized', data: [] };

    const limit = Math.min(Math.max(params.limit || 50, 1), 200);
    const where = params.flowId
      ? and(eq(schema.flowRuns.userId, actor.$id), eq(schema.flowRuns.flowId, params.flowId))
      : eq(schema.flowRuns.userId, actor.$id);

    const rows = await db
      .select()
      .from(schema.flowRuns)
      .where(where)
      .orderBy(desc(schema.flowRuns.createdAt))
      .limit(limit);

    return { success: true as const, data: rows };
  } catch (err: any) {
    return { success: false as const, error: err?.message || 'Failed to load flow runs', data: [] };
  }
}

/** Look up a single flow (public/builtin/owned) for the marketplace detail pane. */
export async function getFlowPluginSecure(flowId: string, jwt?: string) {
  try {
    const id = String(flowId || '').trim();
    if (!id) return { success: false as const, error: 'Flow id required', data: null };

    const builtin = builtinToDiscover(id);
    if (builtin) return { success: true as const, data: builtin };

    const actor = await getActor(jwt).catch(() => null);
    const row = await WorkflowDbService.getByWorkflowId(id);
    if (!row) return { success: false as const, error: 'Flow not found', data: null };
    const allowed = actor?.$id
      ? await canAccessObject({
          actorId: actor.$id,
          kind: 'flow',
          id,
          action: 'read',
          row: { ...(row as any), id },
        })
      : false;
    if (!row.isPublic && !allowed) {
      return { success: false as const, error: 'This flow is private', data: null };
    }
    return { success: true as const, data: storedToDiscover(row, false) };
  } catch (err: any) {
    return { success: false as const, error: err?.message || 'Failed to load flow', data: null };
  }
}
