import { NextRequest } from 'next/server';
import { jsonOk, requireScope, type ApiActor } from '@/lib/api/guard';
import { ApiResources } from '@/lib/api/resources';
import { API_V1_SEGMENTS as S, API_V1_SUBSEGMENTS as SUB, isWorkspaceSegment, workspaceIdParam } from '@/sdk/api/routes';
import { createV1DispatchContext } from '@/lib/api/v1/context';
import { resolveTokenScopeMode, threadMessageFilter, threadParentFilter } from '@/lib/api/v1/query';

export async function dispatchV1(req: NextRequest, parts: string[], actor: ApiActor) {
  const ctx = createV1DispatchContext(req, parts, actor);
  const { method, a, b, c, d, mekHeader, params } = ctx;
  const limit = ctx.limit;
  const readBody = ctx.readBody;

  if (method === 'GET' && a === S.me && !b) {
    return jsonOk(await ApiResources.me(actor));
  }

  // Connected Identities
  if (a === S.identities && !b && method === 'GET') {
    return jsonOk(await ApiResources.listIdentities(actor));
  }

  // Cloud & Node Sync Handshake / Account Replication
  if (a === 'sync') {
    if ((b === 'handshake' || !b) && (method === 'GET' || method === 'POST')) {
      return jsonOk(await ApiResources.syncHandshake(actor));
    }
    if (b === 'account' && method === 'POST') {
      return jsonOk(await ApiResources.syncAccount(actor, await readBody()));
    }
  }

  // Token self-service
  if (a === S.token && !b && method === 'GET') return jsonOk(await ApiResources.tokenMe(actor));
  if (a === S.token && !b && method === 'DELETE') return jsonOk(await ApiResources.revokeCurrentToken(actor));
  // Envelope for client-side AET unlock (the calling agent key only)
  if (a === S.token && b === 'enclave' && !c && method === 'GET') {
    return jsonOk(await ApiResources.tokenEnclave(actor), {
      headers: { 'Cache-Control': 'no-store' },
    });
  }
  if (a === S.token && b === SUB.scopes && !c) {
    if (method === 'GET') return jsonOk(await ApiResources.tokenScopeCatalog(actor));
    if (method === 'PATCH' || method === 'PUT') {
      return jsonOk(await ApiResources.tokenUpdateScopes(actor, await readBody(), 'replace'));
    }
    if (method === 'POST') {
      const body = await readBody();
      return jsonOk(await ApiResources.tokenUpdateScopes(actor, body, resolveTokenScopeMode(body, method)));
    }
  }

  // PATs
  if (a === S.pats && !b) {
    if (method === 'GET') return jsonOk(await ApiResources.listPats(actor));
    if (method === 'POST') return jsonOk(await ApiResources.createPat(actor, await readBody()));
  }
  if (a === S.pats && b && !c && method === 'DELETE') {
    return jsonOk(await ApiResources.revokePat(actor, b));
  }

  // Pairing (Authenticated verification and approval)
  if (a === S.pairing) {
    const { PairingService } = await import('@/lib/services/pairing');
    // GET /api/v1/pairing/verify?code=XXXX-XXXX
    if (b === SUB.verify && method === 'GET') {
      const code = params.get('code') || '';
      const session = await PairingService.lookupByUserCode(code);
      if (!session) {
        return jsonOk({ found: false });
      }
      return jsonOk({ found: true, session });
    }
    // POST /api/v1/pairing/approve
    if (b === SUB.approve && method === 'POST') {
      const body = await readBody();
      const code = String(body.code || body.userCode || '').trim();
      const action = body.action === 'deny' ? 'deny' : 'approve';
      const grantedScopes = Array.isArray(body.grantedScopes) ? body.grantedScopes as string[] : undefined;
      const res = await PairingService.decidePairing({
        userCode: code,
        userId: actor.userId,
        action,
        grantedScopes,
      });
      return jsonOk(res);
    }
  }

  // Portable data export (universal Kylrix exchange format)
  if ((a === 'export' || a === 'export-data') && !b) {
    if (method === 'GET') {
      return jsonOk(await ApiResources.exportUserData(actor, { workspaceId: workspaceIdParam(params) || null }));
    }
    if (method === 'POST') {
      const body = await readBody();
      return jsonOk(
        await ApiResources.exportUserData(actor, {
          categories: body.categories,
          workspaceId: workspaceIdParam(params) || (body.workspaceId ? String(body.workspaceId) : null),
        }),
      );
    }
  }

  // Ideas / Notes
  if ((a === S.notes || a === 'ideas') && !b) {
    if (method === 'GET') {
      const workspaceId = workspaceIdParam(params);
      return jsonOk(await ApiResources.listNotes(actor, limit(), { workspaceId: workspaceId || null }));
    }
    if (method === 'POST') return jsonOk(await ApiResources.createNote(actor, await readBody()));
  }
  if ((a === S.notes || a === 'ideas') && b && !c) {
    if (method === 'GET') return jsonOk(await ApiResources.getNote(actor, b));
    if (method === 'PATCH' || method === 'PUT') {
      return jsonOk(await ApiResources.updateNote(actor, b, await readBody()));
    }
    if (method === 'DELETE') return jsonOk(await ApiResources.deleteNote(actor, b));
  }

  // Goals
  if (a === S.goals && !b) {
    if (method === 'GET') {
      const workspaceId = workspaceIdParam(params);
      const status = params.get('status');
      return jsonOk(
        await ApiResources.listGoals(actor, limit(), {
          workspaceId: workspaceId || null,
          status: status || null,
        }),
      );
    }
    if (method === 'POST') return jsonOk(await ApiResources.createGoal(actor, await readBody()));
  }
  if (a === S.goals && b && !c) {
    if (method === 'GET') return jsonOk(await ApiResources.getGoal(actor, b));
    if (method === 'PATCH' || method === 'PUT') {
      return jsonOk(await ApiResources.updateGoal(actor, b, await readBody()));
    }
    if (method === 'DELETE') return jsonOk(await ApiResources.deleteGoal(actor, b));
  }

  // Flows
  if (a === S.flows && !b) {
    if (method === 'GET') return jsonOk(await ApiResources.listFlows(actor, limit()));
    if (method === 'POST') return jsonOk(await ApiResources.createFlow(actor, await readBody()));
  }
  if (a === S.flows && b && !c && b !== SUB.installations) {
    if (method === 'GET') return jsonOk(await ApiResources.getFlow(actor, b));
    if (method === 'DELETE') return jsonOk(await ApiResources.deleteFlow(actor, b));
  }
  if (a === S.flows && b && c === SUB.publish && method === 'POST') {
    return jsonOk(await ApiResources.publishFlow(actor, b, await readBody()));
  }
  if (a === S.flows && b === SUB.installations && !c && method === 'GET') {
    return jsonOk(await ApiResources.listFlowInstalls(actor));
  }
  if (a === S.flows && b && c === SUB.installations && method === 'POST') {
    return jsonOk(await ApiResources.installFlow(actor, b, await readBody()));
  }
  if (a === S.flows && b && c === SUB.installations && method === 'DELETE') {
    requireScope(actor, 'flows:write');
    const { FlowInstallService } = await import('@/lib/services/flow-installs');
    const installs = await FlowInstallService.listForInstaller(actor.userId);
    const matches = installs.filter((row) => String(row.flowId) === b);
    for (const row of matches) {
      await FlowInstallService.revoke({ installId: row.$id, installerId: actor.userId });
    }
    return jsonOk({ success: true, flowId: b, revoked: matches.length });
  }
  if (a === S.flows && b && c === SUB.run && method === 'POST') {
    requireScope(actor, 'flows:write');
    const body = await readBody();
    const { runServerFlow } = await import('@/lib/flows/runtime-server');
    const result = await runServerFlow({
      userId: actor.userId,
      surface: 'api',
      flowId: String(b),
      trigger: 'manual',
      kind: body.kind ? String(body.kind) : undefined,
      id: body.id ? String(body.id) : undefined,
      workspaceId: body.workspaceId ? String(body.workspaceId) : null,
    });
    if (!result.ran) return jsonOk({ success: false, error: result.reason || 'Flow did not run' });
    return jsonOk({ success: true, flowId: b });
  }
  if (a === S.flows && b && c === SUB.bindings && !d) {
    const { FlowBindingService, objectScopeKey, workspaceScopeKey } = await import(
      '@/lib/services/flow-bindings'
    );
    if (method === 'GET') {
      requireScope(actor, 'flows:read');
      const rows = await FlowBindingService.listForUser(actor.userId);
      return jsonOk(rows.filter((row) => row.flowId === b));
    }
    if (method === 'PUT' || method === 'PATCH' || method === 'DELETE') {
      requireScope(actor, 'flows:write');
      const body = await readBody();
      let scopeType: 'user' | 'workspace' | 'object' = 'user';
      let scopeKey = 'user';
      if (body.entityKind && body.entityId) {
        scopeType = 'object';
        scopeKey = objectScopeKey(String(body.entityKind), String(body.entityId));
      } else if (body.workspaceId) {
        scopeType = 'workspace';
        scopeKey = workspaceScopeKey(String(body.workspaceId));
      }
      if (method === 'DELETE') {
        await FlowBindingService.remove({ userId: actor.userId, flowId: String(b), scopeType, scopeKey });
        return jsonOk({ success: true, flowId: b, scopeType, scopeKey });
      }
      let surfaces: Array<'web' | 'mcp' | 'api'> | undefined;
      if (Array.isArray(body.surfaces)) {
        surfaces = body.surfaces.filter(
          (value): value is 'web' | 'mcp' | 'api' =>
            value === 'web' || value === 'mcp' || value === 'api',
        );
        if (!surfaces.length) {
          return jsonOk({ success: false, error: 'At least one surface (web, mcp, api) required' });
        }
      }
      const row = await FlowBindingService.upsert({
        userId: actor.userId,
        flowId: String(b),
        scopeType,
        scopeKey,
        enabled: typeof body.enabled === 'boolean' ? body.enabled : undefined,
        surfaces,
        config:
          body.config && typeof body.config === 'object'
            ? (body.config as Record<string, unknown>)
            : undefined,
      });
      return jsonOk({ success: true, data: row });
    }
  }

  // Universal collaboration across all resources
  if (a === S.collaborators && !b) {
    if (method === 'GET') {
      requireScope(actor, 'collaborators:read');
      const resourceType = params.get('resourceType') || params.get('resource_type');
      const resourceId = params.get('resourceId') || params.get('resource_id');
      if (resourceType && resourceId) {
        const { listResourceCollaborators } = await import('@/lib/services/resource-collaboration');
        return jsonOk(
          await listResourceCollaborators({
            actorId: actor.userId,
            resourceType,
            resourceId,
          }),
        );
      }
      const { listSharedWithMe } = await import('@/lib/services/resource-collaboration');
      return jsonOk({ shared: await listSharedWithMe(actor.userId) });
    }
    if (method === 'POST') {
      requireScope(actor, 'collaborators:write');
      const body = await readBody();
      const { inviteCollaborator } = await import('@/lib/services/resource-collaboration');
      const result = await inviteCollaborator({
        actorId: actor.userId,
        resourceType: String(body.resourceType || ''),
        resourceId: String(body.resourceId || ''),
        targetUserId: String(body.targetUserId || ''),
        permission: body.permission as any,
      });
      return jsonOk(result);
    }
    if (method === 'PATCH' || method === 'PUT') {
      requireScope(actor, 'collaborators:write');
      const body = await readBody();
      const { respondToInvite } = await import('@/lib/services/resource-collaboration');
      return jsonOk(
        await respondToInvite({
          actorId: actor.userId,
          resourceType: String(body.resourceType || ''),
          resourceId: String(body.resourceId || ''),
          accept: body.accept !== false,
        }),
      );
    }
    if (method === 'DELETE') {
      requireScope(actor, 'collaborators:write');
      const body = await readBody();
      const { removeCollaborator } = await import('@/lib/services/resource-collaboration');
      return jsonOk(
        await removeCollaborator({
          actorId: actor.userId,
          resourceType: String(body.resourceType || ''),
          resourceId: String(body.resourceId || ''),
          targetUserId: String(body.targetUserId || ''),
        }),
      );
    }
  }


  // Workspaces
  if (isWorkspaceSegment(a) && !b) {
    if (method === 'GET') return jsonOk(await ApiResources.listWorkspaces(actor, limit()));
    if (method === 'POST') return jsonOk(await ApiResources.createWorkspace(actor, await readBody()));
  }
  if (isWorkspaceSegment(a) && b && !c) {
    if (method === 'GET') return jsonOk(await ApiResources.getWorkspace(actor, b));
    if (method === 'PATCH' || method === 'PUT') {
      return jsonOk(await ApiResources.updateWorkspace(actor, b, await readBody()));
    }
    if (method === 'DELETE') return jsonOk(await ApiResources.deleteWorkspace(actor, b));
  }
  if (isWorkspaceSegment(a) && b && (c === SUB.objects || c === SUB.attach) && !d && method === 'POST') {
    return jsonOk(await ApiResources.attachObjectToWorkspace(actor, b, await readBody()));
  }
  if (isWorkspaceSegment(a) && b && (c === SUB.collaborators || c === SUB.members) && !d) {
    if (method === 'GET') return jsonOk(await ApiResources.listWorkspaceCollaborators(actor, b));
    if (method === 'POST') return jsonOk(await ApiResources.addWorkspaceCollaborator(actor, b, await readBody()));
  }

  // Events
  if (a === S.events && !b) {
    if (method === 'GET') {
      const workspaceId = workspaceIdParam(params);
      return jsonOk(await ApiResources.listEvents(actor, limit(), { workspaceId: workspaceId || null }));
    }
    if (method === 'POST') return jsonOk(await ApiResources.createEvent(actor, await readBody()));
  }
  if (a === S.events && b && !c) {
    if (method === 'GET') return jsonOk(await ApiResources.getEvent(actor, b));
    if (method === 'PATCH' || method === 'PUT') {
      return jsonOk(await ApiResources.updateEvent(actor, b, await readBody()));
    }
    if (method === 'DELETE') return jsonOk(await ApiResources.deleteEvent(actor, b));
  }

  // Forms
  if (a === S.forms && !b) {
    if (method === 'GET') {
      const workspaceId = workspaceIdParam(params);
      return jsonOk(await ApiResources.listForms(actor, limit(), { workspaceId: workspaceId || null }));
    }
    if (method === 'POST') return jsonOk(await ApiResources.createForm(actor, await readBody()));
  }
  if (a === S.forms && b && !c) {
    if (method === 'GET') return jsonOk(await ApiResources.getForm(actor, b));
    if (method === 'PATCH' || method === 'PUT') {
      return jsonOk(await ApiResources.updateForm(actor, b, await readBody()));
    }
    if (method === 'DELETE') return jsonOk(await ApiResources.deleteForm(actor, b));
  }

  // Chats (E2EE metadata; plaintext send only when unencrypted; start direct chat)
  if (a === S.chats && !b) {
    if (method === 'GET') return jsonOk(await ApiResources.listChats(actor, limit()));
    if (method === 'POST') return jsonOk(await ApiResources.createChat(actor, await readBody()));
  }
  if (a === S.chats && b && !c && method === 'GET') {
    return jsonOk(await ApiResources.getChat(actor, b));
  }
  if (a === S.chats && b && c === SUB.messages && !d) {
    if (method === 'GET') {
      const channelId =
        params.get('channelId') || params.get('channel') || params.get('channel_id') || undefined;
      return jsonOk(await ApiResources.listChatMessages(actor, b, limit(), channelId));
    }
    if (method === 'POST') {
      return jsonOk(await ApiResources.sendChatMessage(actor, b, await readBody()));
    }
  }
  if (a === S.chats && b && c === SUB.channels && !d) {
    if (method === 'GET') return jsonOk(await ApiResources.listChatChannels(actor, b));
    if (method === 'POST') {
      return jsonOk(await ApiResources.createChatChannel(actor, b, await readBody()));
    }
  }
  if (a === S.chats && b && c === SUB.channels && d) {
    if (method === 'PATCH' || method === 'PUT') {
      return jsonOk(await ApiResources.renameChatChannel(actor, b, d, await readBody()));
    }
    if (method === 'DELETE') return jsonOk(await ApiResources.deleteChatChannel(actor, b, d));
  }

  // Threads — canonical discussion substrate (workspace, note, goal, …)
  if (a === S.threads && !b) {
    if (method === 'GET') {
      const parent = threadParentFilter(params);
      return jsonOk(await ApiResources.listThreads(actor, limit(), parent));
    }
    if (method === 'POST') {
      return jsonOk(await ApiResources.ensureThread(actor, await readBody()));
    }
  }
  if (a === S.threads && b && !c && method === 'GET') {
    return jsonOk(await ApiResources.getThread(actor, b));
  }
  if (a === S.threads && b && c === SUB.messages && !d) {
    const msgFilter = threadMessageFilter(params);
    if (method === 'GET') {
      return jsonOk(
        await ApiResources.listThreadMessages(actor, b, limit(), msgFilter),
      );
    }
    if (method === 'POST') {
      return jsonOk(await ApiResources.createThreadMessage(actor, b, await readBody()));
    }
  }

  // Agents
  if (a === S.agents && b === SUB.keys && !c && method === 'POST') {
    return jsonOk(await ApiResources.createAgentKey(actor, await readBody()));
  }
  if (a === S.agents && b === SUB.provision && !c && method === 'POST') {
    return jsonOk(await ApiResources.provisionAgent(actor, await readBody()));
  }
  if (a === S.agents && b && c === SUB.identity && !d && method === 'POST') {
    return jsonOk(await ApiResources.initAgentIdentity(actor, b, await readBody()));
  }
  if (a === S.agents && (!b || b === SUB.sessions) && !c && method === 'GET') {
    const harness = params.get('harness');
    const workspaceId = workspaceIdParam(params);
    const scopeParam = params.get('scope');
    const scope = scopeParam === 'workspace' || scopeParam === 'personal' || scopeParam === 'all' ? scopeParam : null;
    return jsonOk(
      await ApiResources.listAgentSessions(actor, limit(), {
        harness: harness || null,
        workspaceId: workspaceId || null,
        scope,
      }),
    );
  }
  if (a === S.agents && b === SUB.sessions && !c && method === 'POST') {
    return jsonOk(await ApiResources.createAgentSession(actor, await readBody()));
  }
  if (a === S.agents && b === SUB.sessions && c && !d) {
    if (method === 'GET') return jsonOk(await ApiResources.getAgentSession(actor, c));
    if (method === 'PATCH' || method === 'PUT') {
      return jsonOk(await ApiResources.updateAgentSession(actor, c, await readBody()));
    }
    if (method === 'DELETE') return jsonOk(await ApiResources.deleteAgentSession(actor, c));
  }
  if (a === S.agents && b === SUB.sessions && c && d === SUB.messages) {
    if (method === 'GET') {
      const rawLimit = Number(params.get('limit') || 0);
      return jsonOk(
        await ApiResources.listAgentSessionMessages(actor, c, rawLimit > 0 ? rawLimit : 200, {
          since: params.get('since'),
        }),
      );
    }
    if (method === 'POST') {
      return jsonOk(await ApiResources.postAgentSessionMessage(actor, c, await readBody()));
    }
  }
  if (a === S.agents && b === SUB.harness && !c && method === 'POST') {
    return jsonOk(await ApiResources.createHarnessSession(actor, await readBody()));
  }
  if (a === S.agents && b === SUB.sessions && c && d === SUB.mirror && method === 'POST') {
    return jsonOk(await ApiResources.appendHarnessMirror(actor, c, await readBody()));
  }
  if (a === S.agents && b === SUB.sessions && c && d === SUB.checkpoints) {
    if (method === 'GET') {
      const sinceRaw = params.get('since_seq') || params.get('sinceSeq') || params.get('since') || '';
      return jsonOk(
        await ApiResources.listAgentSessionCheckpoints(actor, c, {
          sinceSeq: sinceRaw ? Number(sinceRaw) : null,
          limit: Number(params.get('limit') || 0) || undefined,
        }),
      );
    }
    if (method === 'POST') {
      return jsonOk(await ApiResources.createAgentSessionCheckpoint(actor, c, await readBody()));
    }
  }
  if (a === S.agents && b === SUB.sessions && c && d === SUB.brief && method === 'GET') {
    return jsonOk(await ApiResources.getAgentSessionBrief(actor, c));
  }
  if (a === S.agents && b === SUB.sessions && c && d === SUB.summarize && method === 'POST') {
    return jsonOk(await ApiResources.summarizeAgentSession(actor, c));
  }
  if (a === S.agents && b === SUB.resume && method === 'GET') {
    const auto = params.get('auto_summarize') || params.get('autoSummarize');
    const sinceRaw = params.get('since_seq') || params.get('sinceSeq') || '';
    return jsonOk(
      await ApiResources.resumeAgentSession(actor, {
        sessionId: params.get('sessionId') || params.get('session_id') || params.get('id'),
        repo: params.get('repo'),
        workspaceId: workspaceIdParam(params),
        sinceSeq: sinceRaw ? Number(sinceRaw) : null,
        autoSummarize: auto === null ? true : !['0', 'false', 'no'].includes(auto.toLowerCase()),
      }),
    );
  }

  // Vault
  const { shareKeyHeader, masterPassHeader, formatParam, pureParam } = ctx;

  // Vault - MEK Unlock (Zero-trust / Heavy lifting MEK endpoint)
  if (a === S.vault && (b === 'mek' || b === 'unlock') && !c) {
    if (method === 'GET' || method === 'POST') {
      const body = method === 'POST' ? await readBody() : {};
      const masterPass = masterPassHeader || (body.masterPassword as string) || (body.password as string);
      return jsonOk(await ApiResources.unlockUserMek(actor, { masterPassword: masterPass }));
    }
  }

  // Vault - Keychain posture (read-only; booleans only, no key material)
  if (a === S.vault && b === 'keychain' && c === 'status' && !d) {
    if (method === 'GET') {
      return jsonOk(await ApiResources.getVaultKeychainStatus(actor));
    }
  }

  // Vault - Public Secret Resolution
  if (a === S.vault && b === 'public' && c && !d) {
    if (method === 'GET') {
      return jsonOk(
        await ApiResources.getPublicVaultItem(c, {
          shareKey: shareKeyHeader,
          format: formatParam,
          pure: pureParam,
        })
      );
    }
  }

  if (a === S.vault && (!b || b === SUB.items) && !c) {
    const wsId = workspaceIdParam(params) || undefined;
    const agId = params.get('agentId') || undefined;
    if (method === 'GET') {
      const sealed = params.get('sealed') === '1' || params.get('sealed') === 'true';
      return jsonOk(await ApiResources.listVaultItems(actor, limit(), { mek: mekHeader, workspaceId: wsId, agentId: agId, sealed }));
    }
    if (method === 'POST') {
      const body = await readBody();
      return jsonOk(
        await ApiResources.createVaultItem(actor, body, {
          mek: mekHeader || (body.mek as string),
          workspaceId: wsId || (body.workspaceId as string) || (body.projectId as string),
          agentId: agId || (body.agentId as string),
        }),
      );
    }
  }
  if (a === S.vault && b && b !== SUB.items && b !== 'mek' && b !== 'unlock' && b !== 'public' && !c) {
    const wsId = workspaceIdParam(params) || undefined;
    const agId = params.get('agentId') || undefined;
    if (method === 'GET') {
      const sealed = params.get('sealed') === '1' || params.get('sealed') === 'true';
      return jsonOk(
        await ApiResources.getVaultItem(actor, b, {
          mek: mekHeader,
          shareKey: shareKeyHeader,
          masterPassword: masterPassHeader,
          workspaceId: wsId,
          agentId: agId,
          format: formatParam,
          pure: pureParam,
          sealed,
        })
      );
    }
    if (method === 'PATCH' || method === 'PUT') {
      const body = await readBody();
      return jsonOk(
        await ApiResources.updateVaultItem(actor, b, body, {
          mek: mekHeader || (body.mek as string),
          workspaceId: wsId || (body.workspaceId as string) || (body.projectId as string),
          agentId: agId || (body.agentId as string),
        }),
      );
    }
    if (method === 'DELETE') {
      return jsonOk(await ApiResources.deleteVaultItem(actor, b));
    }
  }

  // Vault - TOTP Secrets
  if ((a === S.totp && (!b || b === SUB.items) && !c) || (a === S.vault && b === S.totp && !c)) {
    const wsId = workspaceIdParam(params) || undefined;
    const agId = params.get('agentId') || undefined;
    if (method === 'GET') {
      const sealed = params.get('sealed') === '1' || params.get('sealed') === 'true';
      return jsonOk(await ApiResources.listTotpSecrets(actor, limit(), { mek: mekHeader, workspaceId: wsId, agentId: agId, sealed }));
    }
    if (method === 'POST') {
      const body = await readBody();
      return jsonOk(
        await ApiResources.createTotpSecret(actor, body, {
          mek: mekHeader || (body.mek as string),
          workspaceId: wsId || (body.workspaceId as string) || (body.projectId as string),
          agentId: agId || (body.agentId as string),
        }),
      );
    }
  }
  if ((a === S.totp && b && b !== SUB.items && !c) || (a === S.vault && b === S.totp && c)) {
    const targetId = a === S.totp ? b : c;
    if (!targetId) {
      const err = new Error('Not found');
      (err as any).status = 404;
      (err as any).code = 'not_found';
      throw err;
    }
    const wsId = workspaceIdParam(params) || undefined;
    const agId = params.get('agentId') || undefined;
    if (method === 'GET') {
      const sealed = params.get('sealed') === '1' || params.get('sealed') === 'true';
      return jsonOk(await ApiResources.getTotpSecret(actor, targetId, { mek: mekHeader, workspaceId: wsId, agentId: agId, sealed }));
    }
    if (method === 'PATCH' || method === 'PUT') {
      const body = await readBody();
      return jsonOk(
        await ApiResources.updateTotpSecret(actor, targetId, body, {
          mek: mekHeader || (body.mek as string),
          workspaceId: wsId || (body.workspaceId as string) || (body.projectId as string),
          agentId: agId || (body.agentId as string),
        }),
      );
    }
    if (method === 'DELETE') {
      return jsonOk(await ApiResources.deleteTotpSecret(actor, targetId));
    }
  }

  // Trash / Recovery System
  if (a === S.trash && !b) {
    if (method === 'GET') {
      const kind = params.get('kind') || undefined;
      return jsonOk(await ApiResources.listTrash(actor, limit(), { kind }));
    }
    if (method === 'POST') {
      const body = await readBody();
      if (body.action === 'restore' || body.restore) {
        return jsonOk(await ApiResources.restoreTrash(actor, body));
      }
      if (body.action === 'purge' || body.purge) {
        return jsonOk(await ApiResources.purgeTrash(actor, body));
      }
      return jsonOk(await ApiResources.restoreTrash(actor, body));
    }
  }
  if (a === S.trash && b === SUB.restore && !c && method === 'POST') {
    return jsonOk(await ApiResources.restoreTrash(actor, await readBody()));
  }
  if (a === S.trash && b === SUB.purge && !c && method === 'POST') {
    return jsonOk(await ApiResources.purgeTrash(actor, await readBody()));
  }
  if (a === S.trash && b && c && !d && method === 'DELETE') {
    return jsonOk(await ApiResources.purgeTrash(actor, { kind: b, id: c }));
  }


  if (a === S.tags && !b) {
    if (method === 'GET') return jsonOk(await ApiResources.listTags(actor, limit()));
    if (method === 'POST') return jsonOk(await ApiResources.createTag(actor, await readBody()));
  }
  if (a === S.tags && b && !c && method === 'DELETE') {
    return jsonOk(await ApiResources.deleteTag(actor, b));
  }
  if (a === S.objects && !b && method === 'GET') {
    return jsonOk(await ApiResources.listObjects(actor, limit()));
  }

  // Billing & x402 Ecosystem Parity
  if (a === S.billing) {
    if ((b === SUB.checkout || b === 'pay') && method === 'POST') {
      return jsonOk(await ApiResources.createBillingCheckout(actor, await readBody()));
    }
    if ((b === SUB.status || !b) && method === 'GET') {
      return jsonOk(await ApiResources.getBillingStatus(actor));
    }
    if (b === SUB.coins && method === 'GET') {
      return jsonOk(await ApiResources.listSupportedBillingCoins(actor));
    }
    if ((b === SUB.coupon || b === 'claim' || b === 'redeem') && method === 'POST') {
      return jsonOk(await ApiResources.claimBillingCoupon(actor, (await readBody()) as any));
    }
  }

  if (a === 'tools') {
    const err = new Error(
      'Use REST resource routes (e.g. POST /api/v1/ideas). Tool execution is not a public API.',
    );
    (err as any).status = 410;
    (err as any).code = 'gone';
    throw err;
  }

  const err = new Error('Not found');
  (err as any).status = 404;
  (err as any).code = 'not_found';
  throw err;
}
