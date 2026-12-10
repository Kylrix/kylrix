import { eq, desc } from 'drizzle-orm';
import { db } from '@/lib/db';
import * as schema from '@/lib/db/schema';
import { ulid } from '@/lib/utils/ulid';
import { FlowInstallService } from '@/lib/services/flow-installs';
import { FlowBindingService } from '@/lib/services/flow-bindings';
import { WorkflowDbService } from '@/lib/services/workflows';
import { BUILTIN_FLOWS } from '@/lib/flows/builtins';
import { normalizeManifest, type FlowEntityKind, type FlowSurface } from '@/lib/flows/manifest';
import { resolveFlowBinding, type FlowBindingTarget } from '@/lib/flows/binding-resolve';
import { getProductName } from '@/lib/config/product';
import { FlowActionRegistry, type FlowRunScope } from '@/lib/flows/actions';
import { evaluateCondition, interpolateParams } from '@/lib/flows/expression';
import { matchesFlowTriggers } from '@/lib/flows/trigger-match';
import { createConversationTransactionalInternal, createMessageInternal } from '@/lib/services/internal/chat';
import type { DiscoverFlow } from '@/lib/flows/types';

/**
 * Server runtime for MCP / API surfaces. Web triggers are executed by the
 * client runtime (instant, offline friendly); this path only fires when the
 * originating request is not a web write, so no duplicate runs.
 */

type ServerDispatchInput = {
  userId: string;
  surface: Extract<FlowSurface, 'api' | 'mcp'>;
  type: string;
  kind?: FlowEntityKind | string;
  id?: string;
  row?: Record<string, any> | null;
  workspaceId?: string | null;
};

const MAX_DEPTH = 3;
const MAX_FLOWS = 12;

const serverActions = new FlowActionRegistry();
let actionsRegistered = false;

function ensureServerActions(): void {
  if (actionsRegistered) return;
  actionsRegistered = true;

  const sendInbox = async (params: Record<string, any>, scope: FlowRunScope) => {
    const recipientId = String(params.recipientId ?? params.to ?? params.userId ?? '').trim();
    const content = String(params.content ?? params.message ?? '').trim();
    if (!recipientId || !content || recipientId === scope.userId) {
      throw new Error('inbox.send: recipientId and content required');
    }
    const profile = await db
      .select({ userId: schema.profiles.userId })
      .from(schema.profiles)
      .where(eq(schema.profiles.userId, recipientId))
      .limit(1);
    if (!profile.length) throw new Error('inbox.send: recipient not found');

    const existing = await listDirectConversations(scope.userId, recipientId);
    const conversationId =
      existing ||
      (
        await createConversationTransactionalInternal({
          actorId: scope.userId,
          participants: [scope.userId, recipientId],
          type: 'direct',
          isEncrypted: false,
          encryptionVersion: 'none',
        })
      ).id;

    const message = await createMessageInternal({
      conversationId,
      senderId: scope.userId,
      content,
      type: String(params.type || 'flow'),
    });
    const now = new Date().toISOString();
    await db
      .update(schema.conversations)
      .set({
        lastMessageId: message.id,
        lastMessageAt: now,
        lastMessageText: content.slice(0, 280),
        lastMessageSenderId: scope.userId,
        updatedAt: now,
      })
      .where(eq(schema.conversations.id, conversationId));

    return { conversationId, messageId: message.id };
  };

  serverActions.registerMany([
    { id: 'inbox.send', label: 'Inbox message', surfaces: ['web', 'mcp', 'api'], handler: sendInbox },
    { id: 'inbox.notify', label: 'Inbox notification', surfaces: ['web', 'mcp', 'api'], handler: sendInbox },
    {
      id: 'notify.user',
      label: 'Notify me',
      surfaces: ['web', 'mcp', 'api'],
      handler: async (params, scope) => {
        const { notifyUser } = await import('@/lib/services/internal/notify-user');
        return notifyUser({
          userId: scope.userId,
          title: String(params.title || `${getProductName()} update`),
          body: String(params.body || params.message || ''),
          type: params.type ? String(params.type) : 'flow',
          ctaUrl: params.ctaUrl ? String(params.ctaUrl) : null,
        });
      },
    },
    {
      id: 'data.latest_digest',
      label: 'Latest idea and goal',
      surfaces: ['web', 'mcp', 'api'],
      handler: async (_params, scope) => {
        const base = (process.env.NEXT_PUBLIC_APP_URL || 'https://kylrix.space').replace(/\/+$/, '');
        const [ideas, goals] = await Promise.all([
          db
            .select({ id: schema.ideas.id, title: schema.ideas.title, isTrashed: schema.ideas.isTrashed })
            .from(schema.ideas)
            .where(eq(schema.ideas.userId, scope.userId))
            .orderBy(desc(schema.ideas.createdAt))
            .limit(5),
          db
            .select({ id: schema.goals.id, title: schema.goals.title, status: schema.goals.status, isTrashed: schema.goals.isTrashed })
            .from(schema.goals)
            .where(eq(schema.goals.userId, scope.userId))
            .orderBy(desc(schema.goals.createdAt))
            .limit(5),
        ]);
        const idea = ideas.find((row) => !row.isTrashed) || null;
        const goal = goals.find((row) => !row.isTrashed) || null;
        const lines = [
          idea?.title ? `Latest idea: ${idea.title}` : 'No ideas saved yet.',
          goal?.title ? `Latest goal: ${goal.title}${goal.status ? ` (${goal.status})` : ''}` : 'No goals saved yet.',
        ];
        return {
          title: 'Your latest idea and goal',
          body: lines.join('\n'),
          ctaUrl: idea?.id ? `${base}/idea/${idea.id}` : goal?.id ? `${base}/goal/${goal.id}` : `${base}/app`,
          idea,
          goal,
        };
      },
    },
    { id: 'workspace.notify', label: 'Workspace notification', surfaces: ['mcp', 'api'], handler: () => ({ ok: true }) },
    { id: 'ui.toast', label: 'Toast (noop server)', surfaces: ['mcp', 'api'], handler: () => ({ ok: true }) },
    { id: 'ui.notify', label: 'Notify (noop server)', surfaces: ['mcp', 'api'], handler: () => ({ ok: true }) },
    { id: 'ui.navigate', label: 'Navigate (noop server)', surfaces: ['mcp', 'api'], handler: () => ({ ok: true }) },
  ]);
}

async function listDirectConversations(actorId: string, recipientId: string): Promise<string | null> {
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
    if (parts.length === 2 && parts.includes(actorId) && parts.includes(recipientId)) return row.id;
  }
  return null;
}

function toDiscover(flowId: string): DiscoverFlow | null {
  const builtin = BUILTIN_FLOWS.find((f) => f.id === flowId);
  if (!builtin) return null;
  const manifest = normalizeManifest(builtin.manifest, builtin.steps);
  return { ...builtin, manifest, kind: manifest.kind, surfaces: manifest.surfaces, triggers: manifest.triggers };
}

async function loadActiveFlows(userId: string, surface: FlowSurface, target: FlowBindingTarget): Promise<
  Array<{ flow: DiscoverFlow; config: Record<string, unknown> }>
> {
  const installs = await FlowInstallService.listForInstaller(userId);
  const installedIds = [
    ...new Set([
      ...installs.map((row) => String(row.flowId)),
      ...BUILTIN_FLOWS.filter((flow) => flow.preInstalled).map((flow) => flow.id),
    ]),
  ];
  if (!installedIds.length) return [];

  const customIds = installedIds.filter((id) => !id.startsWith('kylrix-'));
  const [rows, bindings] = await Promise.all([
    WorkflowDbService.listByWorkflowIds(customIds),
    FlowBindingService.listForUser(userId),
  ]);

  const flows: DiscoverFlow[] = [];
  for (const id of installedIds) {
    if (id.startsWith('kylrix-')) {
      const builtin = toDiscover(id);
      if (builtin) flows.push(builtin);
    }
  }
  for (const row of rows) {
    flows.push({ ...row, manifest: row.manifest, kind: row.manifest.kind, surfaces: row.manifest.surfaces });
  }

  const out: Array<{ flow: DiscoverFlow; config: Record<string, unknown> }> = [];
  for (const flow of flows) {
    const resolved = resolveFlowBinding(bindings, flow.id, target);
    if (!resolved.enabled) continue;
    const surfaces = resolved.surfaces?.length ? resolved.surfaces : flow.manifest?.surfaces || ['web', 'mcp', 'api'];
    if (!surfaces.includes(surface)) continue;
    out.push({ flow, config: resolved.config });
  }
  return out;
}

async function executeFlow(
  userId: string,
  surface: Extract<FlowSurface, 'api' | 'mcp'>,
  flow: DiscoverFlow,
  input: ServerDispatchInput,
  config: Record<string, unknown>,
  flowsById: Map<string, DiscoverFlow>,
  depth: number
): Promise<void> {
  if (depth > MAX_DEPTH) return;
  ensureServerActions();

  const runId = ulid();
  const started = Date.now();
  const scopeData: Record<string, any> = {
    object: input.row ?? (input.kind && input.id ? { id: input.id, kind: input.kind } : null),
    actor: null,
    workspace: input.workspaceId ? { id: input.workspaceId } : null,
    config,
    event: null,
    flow: { id: flow.id, name: flow.name },
    inbox: null,
    steps: [] as unknown[],
  };
  const scope: FlowRunScope = {
    userId,
    workspaceId: input.workspaceId ?? null,
    surface,
    object: input.kind && input.id ? { kind: input.kind, id: input.id, row: input.row ?? undefined } : null,
    actor: null,
    event: null,
    config,
    depth,
    runId,
    flowId: flow.id,
  };

  let status: 'ok' | 'error' | 'skipped' = 'ok';
  let error: string | null = null;

  for (const step of flow.manifest?.steps || []) {
    if (step.condition && !evaluateCondition(step.condition, scopeData)) continue;
    try {
      const targetFlowId =
        step.flowId || (step.actionId === 'flow.run' ? String((step.params as any)?.flowId || '') : '');
      if (targetFlowId) {
        const nested = flowsById.get(targetFlowId);
        if (nested) {
          await executeFlow(userId, surface, nested, input, config, flowsById, depth + 1);
        }
        continue;
      }
      const actionId = String(step.actionId || '');
      if (!actionId) continue;
      if (!serverActions.has(actionId) || !serverActions.get(actionId)?.surfaces.includes(surface)) {
        status = status === 'error' ? status : 'skipped';
        error = `Action not available on ${surface}: ${actionId}`;
        continue;
      }
      const params = interpolateParams((step.params || {}) as Record<string, any>, scopeData);
      const result = await serverActions.run(actionId, params, scope);
      (scopeData.steps as unknown[]).push(result);
      if (status === 'skipped') status = 'ok';
    } catch (err: any) {
      status = 'error';
      error = err?.message || String(err);
      if (!step.continueOnError) break;
    }
  }

  try {
    await db.insert(schema.flowRuns).values({
      id: runId,
      userId,
      flowId: flow.id,
      trigger: input.type,
      surface,
      status,
      entityKind: input.kind ? String(input.kind) : null,
      entityId: input.id ? String(input.id) : null,
      workspaceId: input.workspaceId ? String(input.workspaceId) : null,
      input: JSON.stringify({ type: input.type, id: input.id }).slice(0, 4000),
      output: status === 'ok' ? JSON.stringify({ runId }) : null,
      error,
      durationMs: Date.now() - started,
      createdAt: new Date().toISOString(),
    });
  } catch {}
}

export async function dispatchServerFlowEvent(input: ServerDispatchInput): Promise<void> {
  try {
    if (!input.userId) return;
    const target: FlowBindingTarget = {
      workspaceId: input.workspaceId ?? null,
      entityKind: input.kind ?? null,
      entityId: input.id ?? null,
    };
    const active = (await loadActiveFlows(input.userId, input.surface, target)).slice(0, MAX_FLOWS);
    if (!active.length) return;

    const flowsById = new Map<string, DiscoverFlow>();
    for (const { flow } of active) flowsById.set(flow.id, flow);

    for (const { flow, config } of active) {
      if (!matchesFlowTriggers(flow.manifest?.triggers || [], input)) continue;
      void executeFlow(input.userId, input.surface, flow, input, config, flowsById, 0).catch(() => null);
    }
  } catch {}
}

/** Explicit manual run from MCP/API. Enforces install, binding and surface rules. */
export async function runServerFlow(input: {
  userId: string;
  surface: Extract<FlowSurface, 'api' | 'mcp'>;
  flowId: string;
  trigger?: string;
  kind?: FlowEntityKind | string;
  id?: string;
  row?: Record<string, any> | null;
  workspaceId?: string | null;
}): Promise<{ ran: boolean; reason?: string }> {
  if (!input.userId || !input.flowId) return { ran: false, reason: 'userId and flowId required' };
  const target: FlowBindingTarget = {
    workspaceId: input.workspaceId ?? null,
    entityKind: input.kind ?? null,
    entityId: input.id ?? null,
  };
  const active = await loadActiveFlows(input.userId, input.surface, target);
  const match = active.find((entry) => entry.flow.id === input.flowId);
  if (!match) {
    return { ran: false, reason: 'Flow not installed, disabled, or not allowed on this surface' };
  }
  const flowsById = new Map<string, DiscoverFlow>();
  for (const entry of active) flowsById.set(entry.flow.id, entry.flow);
  await executeFlow(
    input.userId,
    input.surface,
    match.flow,
    {
      userId: input.userId,
      surface: input.surface,
      type: input.trigger || 'manual',
      kind: input.kind,
      id: input.id,
      row: input.row ?? null,
      workspaceId: input.workspaceId ?? null,
    },
    match.config,
    flowsById,
    0,
  );
  return { ran: true };
}
