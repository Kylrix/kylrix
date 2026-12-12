'use server';

import { WorkflowDbService } from '@/lib/services/workflows';
import { WorkflowChain } from '@/lib/workflow-engine';
import { getActor } from '@/lib/actions/secure-ops';
import { canAccessObject, listAccessibleForeignObjectIds } from '@/lib/access/object-access';
import { getBuiltinFlow } from '@/lib/flows/builtins';
import { buildPublicResourceUrl } from '@/lib/share/public-url';

async function flowAccess(
  flowId: string,
  actorId: string,
  action: 'read' | 'update' | 'delete',
) {
  const row = await WorkflowDbService.getByWorkflowId(flowId);
  if (!row) return null;
  if (String((row as any).ownerId || '') === actorId) return row;
  const allowed = await canAccessObject({
    actorId,
    kind: 'flow',
    id: flowId,
    action,
    row: { ...(row as any), id: flowId },
  });
  return allowed ? row : null;
}

/**
 * Server action to securely save/sync a workflow chain to the database
 */
export async function saveWorkflowAction(wf: WorkflowChain, jwt?: string) {
  try {
    const actor = await getActor(jwt);
    if (!actor?.$id) {
      console.error('[saveWorkflowAction] Authentication check failed: actor not resolved via JWT or session cookies');
      throw new Error('Unauthorized');
    }
    const userId = actor.$id;

    if (!wf || !wf.id) throw new Error('Invalid workflow chain');

    const existing = await WorkflowDbService.getByWorkflowId(wf.id);
    if (existing) {
      const accessible = await flowAccess(wf.id, userId, 'update');
      if (!accessible) throw new Error('Forbidden');
      await WorkflowDbService.saveWorkflow(wf, String((existing as any).ownerId || userId));
    } else {
      await WorkflowDbService.saveWorkflow(wf, userId);
    }
    return { success: true };
  } catch (err: any) {
    console.error('[saveWorkflowAction] Exception saving workflow:', err);
    return { success: false, error: err?.message || 'Failed to persist workflow' };
  }
}

/**
 * Server action to list all user-accessible workflows
 */
export async function listWorkflowsAction(jwt?: string) {
  try {
    const actor = await getActor(jwt);
    if (!actor?.$id) throw new Error('Unauthorized');

    const own = await WorkflowDbService.listWorkflows(actor.$id);
    const ownIds = new Set(own.map((wf) => String(wf.id)));
    const foreignIds = (await listAccessibleForeignObjectIds({ actorId: actor.$id, kind: 'flow' }))
      .filter((id) => !ownIds.has(String(id)));
    const shared = foreignIds.length
      ? await WorkflowDbService.listByWorkflowIds(foreignIds)
      : [];
    return { success: true, data: [...own, ...shared] };
  } catch (err: any) {
    console.error('[listWorkflowsAction] Exception:', err);
    return { success: false, error: 'Failed to retrieve workflows', data: [] };
  }
}

/** Discover catalog: published community flows (builtins are client-side). */
export async function listDiscoverFlowsAction(jwt?: string) {
  try {
    await getActor(jwt).catch(() => null);
    const list = await WorkflowDbService.listPublicWorkflows();
    return { success: true, data: list };
  } catch (err: any) {
    console.error('[listDiscoverFlowsAction] Exception:', err);
    return { success: false, error: 'Failed to load discover', data: [] as WorkflowChain[] };
  }
}

/** Public share page — builtins, public rows, or owner. */
export async function getFlowAction(workflowId: string, jwt?: string) {
  try {
    const id = String(workflowId || '').trim();
    if (!id) throw new Error('Flow id required');

    const builtin = getBuiltinFlow(id);
    if (builtin) {
      return {
        success: true,
        data: builtin,
        isOwner: false,
        shareUrl: buildPublicResourceUrl('flow', id),
      };
    }

    const actor = await getActor(jwt).catch(() => null);
    const row = await WorkflowDbService.getByWorkflowId(id);
    if (!row) return { success: false, error: 'Flow not found', data: null };

    const canEdit = actor?.$id
      ? Boolean(await flowAccess(id, actor.$id, 'update'))
      : false;
    const canRead = Boolean(row.isPublic) || canEdit;

    if (!canRead) {
      return { success: false, error: 'This flow is private', data: null };
    }

    return {
      success: true,
      data: row,
      isOwner: canEdit,
      shareUrl: buildPublicResourceUrl('flow', id),
    };
  } catch (err: any) {
    console.error('[getFlowAction] Exception:', err);
    return { success: false, error: err?.message || 'Failed to load flow', data: null };
  }
}

export async function publishFlowAction(
  workflowId: string,
  opts: { confirmAware: boolean; jwt?: string }
) {
  try {
    if (!opts.confirmAware) {
      return { success: false, error: 'Confirm you understand this will be public.' };
    }
    const { requestFlowPublishSecure } = await import('@/lib/actions/secure-ops/flows');
    const res = await requestFlowPublishSecure({
      flowId: String(workflowId || '').trim(),
      confirmAware: true,
      jwt: opts.jwt,
    });

    if (res.verdict === 'rejected' || res.verdict === 'blocked') {
      return {
        success: false,
        error: (res as any).error || `Publish rejected due to ${res.verdict} security status`,
        verdict: res.verdict,
        pii: res.pii,
      };
    }

    return {
      success: true,
      isPublic: !!res.isPublic,
      needsAgent: !!res.needsAgent,
      verdict: res.verdict,
      pii: res.pii,
      shareUrl: res.shareUrl,
    };
  } catch (err: any) {
    console.error('[publishFlowAction] Exception:', err);
    return { success: false, error: err?.message || 'Failed to publish' };
  }
}

export async function unpublishFlowAction(workflowId: string, jwt?: string) {
  try {
    const actor = await getActor(jwt);
    if (!actor?.$id) throw new Error('Unauthorized');
    const id = String(workflowId || '').trim();
    const row = await flowAccess(id, actor.$id, 'update');
    if (!row) throw new Error('Flow not found or unauthorized');
    await WorkflowDbService.setPublishState(id, {
      isPublic: false,
      isGuest: false,
      actorId: String((row as any).ownerId || actor.$id),
    });
    return { success: true, isPublic: false };
  } catch (err: any) {
    console.error('[unpublishFlowAction] Exception:', err);
    return { success: false, error: err?.message || 'Failed to unpublish' };
  }
}

/**
 * Server action to securely delete a workflow
 */
export async function deleteWorkflowAction(workflowId: string, jwt?: string) {
  try {
    const actor = await getActor(jwt);
    if (!actor?.$id) throw new Error('Unauthorized');

    const id = String(workflowId || '').trim();
    if (!id) throw new Error('workflowId is required');

    // Authorization is enforced by the object oracle: owner or collaborating
    // editor/admin can delete.
    const row = await flowAccess(id, actor.$id, 'delete');
    if (!row) throw new Error('Flow not found or unauthorized');
    await WorkflowDbService.deleteWorkflow(id);
    return { success: true };
  } catch (err: any) {
    console.error('[deleteWorkflowAction] Exception:', err);
    return { success: false, error: err?.message || 'Failed to delete workflow' };
  }
}
