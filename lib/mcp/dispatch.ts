import { ApiResources } from '@/lib/api/resources';
import { requireScope, type ApiActor } from '@/lib/api/guard';
import { mcpListResult } from '@/sdk/contracts';
import { assertActorFeatureAccess } from '@/lib/tools/gate';
import { featureIdForMcpTool } from '@/lib/tools/features';
import { runWithSurfaceContext } from '@/lib/runtime/surface-context';

type McpToolHandler = (actor: ApiActor, args: Record<string, any>) => Promise<any>;

/**
 * Standardized Argument Normalizers for MCP Tool Call Dispatching
 */
const getLimit = (args: Record<string, any>, fallback = 25): number =>
  typeof args.limit === 'number' && args.limit > 0 ? args.limit : fallback;

const getWorkspaceId = (args: Record<string, any>): string | null =>
  args.workspaceId ? String(args.workspaceId) : null;

const getParentKindAndId = (args: Record<string, any>) => ({
  parentKind: args.parent_kind || args.parentKind || undefined,
  parentId: args.parent_id || args.parentId || undefined,
});

export const mcpToolHandlers: Record<string, McpToolHandler> = {
  get_my_profile: (actor) => ApiResources.me(actor),
  get_token_info: (actor) => ApiResources.tokenMe(actor),
  list_available_scopes: (actor) => ApiResources.tokenScopeCatalog(actor),
  refresh_token_scopes: (actor, args) =>
    ApiResources.tokenUpdateScopes(
      actor,
      { scopes: args.scopes, mode: args.mode || 'grant' },
      args.mode === 'replace' ? 'replace' : 'grant',
    ),

  list_workspaces: async (actor, args) =>
    mcpListResult(await ApiResources.listWorkspaces(actor, getLimit(args, 25))),
  get_workspace: (actor, args) => ApiResources.getWorkspace(actor, String(args.id)),
  create_workspace: (actor, args) => ApiResources.createWorkspace(actor, args),
  update_workspace: (actor, args) => ApiResources.updateWorkspace(actor, String(args.id), args),
  delete_workspace: (actor, args) => ApiResources.deleteWorkspace(actor, String(args.id)),
  list_workspace_collaborators: async (actor, args) =>
    mcpListResult(await ApiResources.listWorkspaceCollaborators(actor, String(args.workspaceId))),
  add_workspace_collaborator: (actor, args) =>
    ApiResources.addWorkspaceCollaborator(actor, String(args.workspaceId), args),

  list_workspace_projects: async (actor, args) =>
    mcpListResult(
      await ApiResources.listWorkspaceProjects(actor, String(args.workspaceId), getLimit(args, 25)),
    ),
  get_workspace_project: (actor, args) =>
    ApiResources.getWorkspaceProject(actor, String(args.workspaceId), String(args.projectId)),
  create_workspace_project: (actor, args) =>
    ApiResources.createWorkspaceProject(actor, String(args.workspaceId), args),
  update_workspace_project: (actor, args) =>
    ApiResources.updateWorkspaceProject(
      actor,
      String(args.workspaceId),
      String(args.projectId),
      args,
    ),
  delete_workspace_project: (actor, args) =>
    ApiResources.deleteWorkspaceProject(actor, String(args.workspaceId), String(args.projectId)),

  list_ideas: async (actor, args) =>
    mcpListResult(
      await ApiResources.listNotes(actor, getLimit(args, 25), { workspaceId: getWorkspaceId(args) }),
    ),
  get_idea: (actor, args) => ApiResources.getNote(actor, String(args.id)),
  create_idea: (actor, args) => ApiResources.createNote(actor, args),
  update_idea: (actor, args) => ApiResources.updateNote(actor, String(args.id), args),
  delete_idea: (actor, args) => ApiResources.deleteNote(actor, String(args.id)),

  // Legacy aliases kept for clients holding cached tool definitions.
  list_notes: async (actor, args) =>
    mcpListResult(
      await ApiResources.listNotes(actor, getLimit(args, 25), { workspaceId: getWorkspaceId(args) }),
    ),
  get_note: (actor, args) => ApiResources.getNote(actor, String(args.id)),
  create_note: (actor, args) => ApiResources.createNote(actor, args),
  update_note: (actor, args) => ApiResources.updateNote(actor, String(args.id), args),
  delete_note: (actor, args) => ApiResources.deleteNote(actor, String(args.id)),

  list_goals: async (actor, args) =>
    mcpListResult(
      await ApiResources.listGoals(actor, getLimit(args, 25), {
        workspaceId: getWorkspaceId(args),
        status: args.status || null,
      }),
    ),
  get_goal: (actor, args) => ApiResources.getGoal(actor, String(args.id)),
  create_goal: (actor, args) => ApiResources.createGoal(actor, args),
  update_goal: (actor, args) => ApiResources.updateGoal(actor, String(args.id), args),
  delete_goal: (actor, args) => ApiResources.deleteGoal(actor, String(args.id)),

  list_events: async (actor, args) =>
    mcpListResult(
      await ApiResources.listEvents(actor, getLimit(args, 25), { workspaceId: getWorkspaceId(args) }),
    ),
  get_event: (actor, args) => ApiResources.getEvent(actor, String(args.id)),
  create_event: (actor, args) => ApiResources.createEvent(actor, args),
  update_event: (actor, args) => ApiResources.updateEvent(actor, String(args.id), args),
  delete_event: (actor, args) => ApiResources.deleteEvent(actor, String(args.id)),

  list_forms: async (actor, args) =>
    mcpListResult(
      await ApiResources.listForms(actor, getLimit(args, 25), { workspaceId: getWorkspaceId(args) }),
    ),
  get_form: (actor, args) => ApiResources.getForm(actor, String(args.id)),
  create_form: (actor, args) => ApiResources.createForm(actor, args),
  delete_form: (actor, args) => ApiResources.deleteForm(actor, String(args.id)),

  list_chats: async (actor, args) => mcpListResult(await ApiResources.listChats(actor, getLimit(args, 25))),
  get_chat: (actor, args) => ApiResources.getChat(actor, String(args.id)),
  list_chat_messages: async (actor, args) =>
    mcpListResult(
      await ApiResources.listChatMessages(actor, String(args.conversationId), getLimit(args, 50)),
    ),
  send_chat_message: async (actor, args) => {
    let convId = args.conversationId;
    if (!convId && args.participantId) {
      const conv = await ApiResources.createChat(actor, { participantId: args.participantId });
      convId = conv.id;
    }
    if (!convId) {
      throw new Error('Either conversationId or participantId is required to send a chat message');
    }
    return ApiResources.sendChatMessage(actor, convId, { content: args.content });
  },

  list_flows: async (actor, args) => mcpListResult(await ApiResources.listFlows(actor, getLimit(args, 25))),
  get_flow: (actor, args) => ApiResources.getFlow(actor, String(args.id)),
  create_flow: (actor, args) => ApiResources.createFlow(actor, args),
  delete_flow: (actor, args) => ApiResources.deleteFlow(actor, String(args.id)),

  list_flow_plugins: async (actor, args) => {
    requireScope(actor, 'flows:read');
    const [{ FlowInstallService }, { FlowBindingService }, { WorkflowDbService }, { BUILTIN_FLOWS }] =
      await Promise.all([
        import('@/lib/services/flow-installs'),
        import('@/lib/services/flow-bindings'),
        import('@/lib/services/workflows'),
        import('@/lib/flows/builtins'),
      ]);
    const installs = await FlowInstallService.listForInstaller(actor.userId);
    const limit = getLimit(args, 50);
    const limited = installs.slice(0, limit);
    const customIds = [...new Set(limited.map((row) => String(row.flowId)))].filter(
      (id) => !id.startsWith('kylrix-'),
    );
    const [rows, bindings] = await Promise.all([
      WorkflowDbService.listByWorkflowIds(customIds),
      FlowBindingService.listForUser(actor.userId),
    ]);
    const nameById = new Map<string, string>();
    for (const builtin of BUILTIN_FLOWS) nameById.set(builtin.id, builtin.name);
    for (const row of rows) nameById.set(row.id, row.name);
    return mcpListResult(
      limited.map((row) => {
        const binding = bindings.find(
          (b) => b.flowId === row.flowId && b.scopeType === 'user',
        );
        return {
          flowId: String(row.flowId),
          name: nameById.get(String(row.flowId)) || String(row.flowId),
          enabled: binding ? binding.enabled : true,
          surfaces: binding?.surfaces ?? null,
          scopeType: String(row.scopeType),
          scopeKey: String(row.scopeKey),
          installedAt: row.createdAt ?? null,
        };
      }),
    );
  },
  install_flow: async (actor, args) => {
    requireScope(actor, 'flows:write');
    const flowId = String(args.id || args.flowId || '').trim();
    if (!flowId) throw new Error('id required');
    const [{ FlowInstallService }, { WorkflowDbService }, { getBuiltinFlow }] = await Promise.all([
      import('@/lib/services/flow-installs'),
      import('@/lib/services/workflows'),
      import('@/lib/flows/builtins'),
    ]);
    const isBuiltin = Boolean(getBuiltinFlow(flowId));
    const row = isBuiltin ? null : await WorkflowDbService.getByWorkflowId(flowId);
    if (!isBuiltin && !row) throw new Error('Flow not found');
    if (row && !row.isPublic && row.ownerId !== actor.userId) throw new Error('This flow is private');
    const result = await FlowInstallService.install({
      flowId,
      installerId: actor.userId,
      scope: { type: 'user' },
      contentHash: row?.contentHash ?? null,
    });
    return { success: true, flowId, created: result.created, installCount: result.installCount };
  },
  uninstall_flow: async (actor, args) => {
    requireScope(actor, 'flows:write');
    const flowId = String(args.id || args.flowId || '').trim();
    if (!flowId) throw new Error('id required');
    const { FlowInstallService } = await import('@/lib/services/flow-installs');
    const installs = await FlowInstallService.listForInstaller(actor.userId);
    const matches = installs.filter((row) => String(row.flowId) === flowId);
    for (const row of matches) {
      await FlowInstallService.revoke({ installId: row.$id, installerId: actor.userId });
    }
    return { success: true, flowId, revoked: matches.length };
  },
  set_flow_binding: async (actor, args) => {
    requireScope(actor, 'flows:write');
    const flowId = String(args.flowId || '').trim();
    if (!flowId) throw new Error('flowId required');
    const { FlowBindingService, objectScopeKey, workspaceScopeKey } = await import(
      '@/lib/services/flow-bindings'
    );
    let scopeType: 'user' | 'workspace' | 'object' = 'user';
    let scopeKey = 'user';
    if (args.entityKind && args.entityId) {
      scopeType = 'object';
      scopeKey = objectScopeKey(String(args.entityKind), String(args.entityId));
    } else if (args.workspaceId) {
      scopeType = 'workspace';
      scopeKey = workspaceScopeKey(String(args.workspaceId));
    }
    let surfaces: Array<'web' | 'mcp' | 'api'> | undefined;
    if (Array.isArray(args.surfaces)) {
      surfaces = args.surfaces.filter((s: string) => s === 'web' || s === 'mcp' || s === 'api');
      if (!surfaces.length) throw new Error('At least one surface (web, mcp, api) required');
    }
    const row = await FlowBindingService.upsert({
      userId: actor.userId,
      flowId,
      scopeType,
      scopeKey,
      enabled: typeof args.enabled === 'boolean' ? args.enabled : undefined,
      surfaces,
      config: args.config && typeof args.config === 'object' ? (args.config as Record<string, unknown>) : undefined,
    });
    return {
      success: true,
      data: {
        flowId: row.flowId,
        scopeType: row.scopeType,
        scopeKey: row.scopeKey,
        enabled: row.enabled,
        surfaces: row.surfaces,
      },
    };
  },
  run_flow: async (actor, args) => {
    requireScope(actor, 'flows:write');
    const flowId = String(args.flowId || '').trim();
    if (!flowId) throw new Error('flowId required');
    const { runServerFlow } = await import('@/lib/flows/runtime-server');
    const result = await runServerFlow({
      userId: actor.userId,
      surface: 'mcp',
      flowId,
      kind: args.kind ? String(args.kind) : undefined,
      id: args.id ? String(args.id) : undefined,
      workspaceId: args.workspaceId ? String(args.workspaceId) : null,
    });
    if (!result.ran) throw new Error(result.reason || 'Flow did not run');
    return { success: true, flowId };
  },
  list_flow_runs: async (actor, args) => {
    requireScope(actor, 'flows:read');
    const [{ db }, schema, { and, desc, eq }] = await Promise.all([
      import('@/lib/db'),
      import('@/lib/db/schema'),
      import('drizzle-orm'),
    ]);
    const limit = Math.min(Math.max(getLimit(args, 25), 1), 200);
    const where = args.flowId
      ? and(eq(schema.flowRuns.userId, actor.userId), eq(schema.flowRuns.flowId, String(args.flowId)))
      : eq(schema.flowRuns.userId, actor.userId);
    const rows = await db
      .select()
      .from(schema.flowRuns)
      .where(where)
      .orderBy(desc(schema.flowRuns.createdAt))
      .limit(limit);
    return mcpListResult(
      rows.map((row) => ({
        id: row.id,
        flowId: row.flowId,
        trigger: row.trigger,
        surface: row.surface,
        status: row.status,
        entityKind: row.entityKind,
        entityId: row.entityId,
        workspaceId: row.workspaceId,
        error: row.error,
        durationMs: row.durationMs,
        createdAt: row.createdAt,
      })),
    );
  },

  // Universal collaboration across all resources
  list_collaborators: async (actor, args) => {
    requireScope(actor, 'collaborators:read');
    const { listResourceCollaborators } = await import('@/lib/services/resource-collaboration');
    const { collaborators } = await listResourceCollaborators({
      actorId: actor.userId,
      resourceType: String(args.resourceType || ''),
      resourceId: String(args.resourceId || ''),
    });
    return mcpListResult(collaborators);
  },
  invite_collaborator: async (actor, args) => {
    requireScope(actor, 'collaborators:write');
    const { inviteCollaborator } = await import('@/lib/services/resource-collaboration');
    const result = await inviteCollaborator({
      actorId: actor.userId,
      resourceType: String(args.resourceType || ''),
      resourceId: String(args.resourceId || ''),
      targetUserId: String(args.targetUserId || ''),
      permission: args.permission,
    });
    if (!result.success) throw new Error(result.error || 'Failed to invite collaborator');
    return { success: true, alreadyCollaborator: Boolean(result.alreadyCollaborator) };
  },
  remove_collaborator: async (actor, args) => {
    requireScope(actor, 'collaborators:write');
    const { removeCollaborator } = await import('@/lib/services/resource-collaboration');
    const result = await removeCollaborator({
      actorId: actor.userId,
      resourceType: String(args.resourceType || ''),
      resourceId: String(args.resourceId || ''),
      targetUserId: String(args.targetUserId || ''),
    });
    if (!result.success) throw new Error(result.error || 'Failed to remove collaborator');
    return { success: true };
  },
  respond_to_collaboration_invite: async (actor, args) => {
    requireScope(actor, 'collaborators:write');
    const { respondToInvite } = await import('@/lib/services/resource-collaboration');
    const result = await respondToInvite({
      actorId: actor.userId,
      resourceType: String(args.resourceType || ''),
      resourceId: String(args.resourceId || ''),
      accept: args.accept !== false,
    });
    if (!result.success) throw new Error(result.error || 'Failed to respond to invite');
    return { success: true };
  },
  list_shared_with_me: async (actor) => {
    requireScope(actor, 'collaborators:read');
    const { listSharedWithMe } = await import('@/lib/services/resource-collaboration');
    return mcpListResult(await listSharedWithMe(actor.userId));
  },

  list_tags: async (actor, args) => mcpListResult(await ApiResources.listTags(actor, getLimit(args, 50))),
  create_tag: (actor, args) => ApiResources.createTag(actor, args),
  delete_tag: (actor, args) => ApiResources.deleteTag(actor, String(args.id)),

  list_thread_messages: async (actor, args) =>
    mcpListResult(
      await ApiResources.listThreadMessages(actor, String(args.threadId), getLimit(args, 50)),
    ),
  create_thread_message: (actor, args) =>
    ApiResources.createThreadMessage(actor, String(args.threadId), { content: args.content }),
  list_threads: async (actor, args) =>
    mcpListResult(
      await ApiResources.listThreads(actor, getLimit(args, 25), getParentKindAndId(args)),
    ),
  ensure_thread: (actor, args) =>
    ApiResources.ensureThread(actor, {
      ...getParentKindAndId(args),
      channel: args.channel,
      title: args.title,
    }),

  list_agent_sessions: async (actor, args) =>
    mcpListResult(
      await ApiResources.listAgentSessions(actor, getLimit(args, 25), {
        workspaceId: args.workspaceId,
        harness: args.harness,
        scope: args.scope as 'workspace' | 'personal' | 'all' | undefined,
      }),
    ),
  get_agent_session: (actor, args) => ApiResources.getAgentSession(actor, String(args.id)),
  create_agent_session: (actor, args) => ApiResources.createAgentSession(actor, args),
  update_agent_session: (actor, args) =>
    ApiResources.updateAgentSession(actor, String(args.id), {
      title: args.title,
      isPinned: args.pinned,
      status: args.status,
    }),
  list_agent_session_messages: async (actor, args) =>
    mcpListResult(
      await ApiResources.listAgentSessionMessages(actor, String(args.id), getLimit(args, 200), {
        since: typeof args.since === 'string' ? args.since : null,
      }),
    ),
  post_agent_session_message: (actor, args) =>
    ApiResources.postAgentSessionMessage(actor, String(args.id), {
      content: args.content,
      role: args.role,
      source: args.source,
      author: args.author,
    }),
  submit_feedback: async (actor, args) => {
    const { submitFeedback } = await import('@/lib/services/feedback');
    return submitFeedback({
      title: args.title ? String(args.title) : undefined,
      details: args.details ? String(args.details) : undefined,
      category: args.category ? String(args.category) : undefined,
      modules: args.module ? String(args.module) : undefined,
      metadata: args.metadata && typeof args.metadata === 'object' ? (args.metadata as Record<string, unknown>) : null,
      submitterId: actor?.userId || null,
      source: 'mcp',
    });
  },
  resume_agent_session: (actor, args) =>
    ApiResources.resumeAgentSession(actor, {
      sessionId: args.sessionId || args.session_id || null,
      repo: args.repo || null,
      workspaceId: args.workspaceId || null,
      sinceSeq: typeof args.sinceSeq === 'number' ? args.sinceSeq : null,
    }),
  checkpoint_agent_session: async (actor, args) => {
    const result = await ApiResources.createAgentSessionCheckpoint(actor, String(args.id), args);
    return result.checkpoint;
  },
  list_agent_session_checkpoints: async (actor, args) =>
    mcpListResult(
      await ApiResources.listAgentSessionCheckpoints(actor, String(args.id), {
        sinceSeq: typeof args.sinceSeq === 'number' ? args.sinceSeq : null,
        limit: getLimit(args, 100),
      }),
    ),
  get_agent_session_brief: (actor, args) => ApiResources.getAgentSessionBrief(actor, String(args.id)),

  list_trash: async (actor, args) =>
    mcpListResult(await ApiResources.listTrash(actor, getLimit(args, 50), { kind: args.kind })),
  restore_trash: (actor, args) =>
    ApiResources.restoreTrash(actor, { id: args.id, kind: args.kind }),
  purge_trash: (actor, args) =>
    ApiResources.purgeTrash(actor, { id: args.id, kind: args.kind }),

  // Vault
  list_vault_items: async (actor, args) =>
    mcpListResult(await ApiResources.listVaultItems(actor, getLimit(args, 25), { workspaceId: args.workspaceId, mek: args.mek })),
  get_vault_item: (actor, args) =>
    ApiResources.getVaultItem(actor, String(args.id), {
      shareKey: args.shareKey,
      masterPassword: args.masterPassword,
      mek: args.mek,
      workspaceId: args.workspaceId,
      format: args.format,
      pure: args.pure,
    }),
  resolve_public_vault_secret: (_actor, args) =>
    ApiResources.getPublicVaultItem(String(args.idOrShareUrl), {
      shareKey: args.shareKey,
      format: args.format,
      pure: args.pure,
    }),
  unlock_vault_mek: (actor, args) =>
    ApiResources.unlockUserMek(actor, { masterPassword: args.masterPassword }),
  create_vault_item: (actor, args) =>
    ApiResources.createVaultItem(actor, args, {
      workspaceId: args.workspaceId,
      mek: args.mek,
    }),

  // Billing & Subscriptions
  create_billing_checkout: (actor, args) => ApiResources.createBillingCheckout(actor, args),
  get_billing_status: (actor) => ApiResources.getBillingStatus(actor),
  claim_billing_coupon: (actor, args) => ApiResources.claimBillingCoupon(actor, args as any),
  list_supported_payment_coins: (actor) => ApiResources.listSupportedBillingCoins(actor),

  // Portable data export
  export_user_data: (actor, args) =>
    ApiResources.exportUserData(actor, {
      categories: args.categories,
      workspaceId: args.workspaceId ? String(args.workspaceId) : null,
    }),

  // Scheduled jobs / automation
  schedule_job: async (actor, args) => {
    requireScope(actor, 'tools:execute');
    const { createScheduledJob } = await import('@/lib/scheduler/service');
    return createScheduledJob({
      userId: actor.userId,
      toolId: String(args.toolId || ''),
      params: args.params && typeof args.params === 'object' ? args.params : {},
      runAt: String(args.runAt || ''),
      intervalSeconds: typeof args.intervalSeconds === 'number' ? args.intervalSeconds : undefined,
      maxAttempts: typeof args.maxAttempts === 'number' ? args.maxAttempts : undefined,
    });
  },
  list_scheduled_jobs: async (actor, args) => {
    requireScope(actor, 'tools:execute');
    const { listScheduledJobs } = await import('@/lib/scheduler/service');
    return listScheduledJobs(actor.userId, getLimit(args, 50));
  },
  cancel_scheduled_job: async (actor, args) => {
    requireScope(actor, 'tools:execute');
    const { cancelScheduledJob } = await import('@/lib/scheduler/service');
    const cancelled = await cancelScheduledJob(actor.userId, String(args.id || ''));
    return { success: cancelled, id: String(args.id || '') };
  },
  reschedule_scheduled_job: async (actor, args) => {
    requireScope(actor, 'tools:execute');
    const { rescheduleJob } = await import('@/lib/scheduler/service');
    const ok = await rescheduleJob(actor.userId, String(args.id || ''), String(args.runAt || ''));
    return { success: ok, id: String(args.id || '') };
  },
};

export async function executeMcpTool(
  actor: ApiActor,
  name: string,
  args: Record<string, any> = {},
): Promise<any> {
  const handler = mcpToolHandlers[name];
  if (!handler) throw new Error(`Unknown MCP tool: ${name}`);

  const featureId = featureIdForMcpTool(name);
  if (featureId && actor.userId) {
    await assertActorFeatureAccess(actor.userId, featureId);
  }

  return runWithSurfaceContext({ surface: 'mcp', userId: actor.userId || null }, () => handler(actor, args));
}
