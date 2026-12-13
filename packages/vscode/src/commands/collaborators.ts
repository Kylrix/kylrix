import * as vscode from 'vscode';
import { getClient, hasAuth } from '@/packages/cli/src/client';

function requireCloudClient() {
  if (!hasAuth()) {
    throw new Error('Authentication required. Run "Kylrix: Login / Pair Device" first.');
  }
  return getClient();
}

const RESOURCE_TYPES = ['note', 'goal', 'workspace', 'event', 'form', 'flow'];

async function askResource(): Promise<{ resourceType: string; resourceId: string } | undefined> {
  const type = await vscode.window.showQuickPick(RESOURCE_TYPES, {
    placeHolder: 'Resource type to share',
  });
  if (!type) return undefined;
  const resourceId = await vscode.window.showInputBox({
    prompt: `ID of the ${type} to share`,
    ignoreFocusOut: true,
  });
  if (!resourceId) return undefined;
  return { resourceType: type, resourceId };
}

export async function listSharedWithMeCommand() {
  try {
    const client = requireCloudClient();
    const res = await client.collaborators.sharedWithMe();
    const items = res.items || [];
    if (items.length === 0) {
      vscode.window.showInformationMessage('Nothing has been shared with you yet.');
      return;
    }
    const selected = await vscode.window.showQuickPick(
      items.map((c: any) => ({
        label: `${c.resourceType || c.type || 'resource'} · ${c.title || c.resourceId || c.id}`,
        description: `${c.permission || c.role || 'read'} · ${c.status || 'pending'}`,
        detail: `Owner: ${c.ownerId || c.inviterId || 'unknown'}`,
        record: c,
      })),
      { placeHolder: 'Shared with me' },
    );
    if (!selected) return;
    const c = selected.record;
    const action = await vscode.window.showQuickPick(['Accept invitation', 'Decline invitation'], {
      placeHolder: `Manage access to ${c.resourceType || c.type} ${c.resourceId || c.id}`,
    });
    if (!action) return;
    await client.collaborators.respond({
      resourceType: c.resourceType || c.type,
      resourceId: c.resourceId || c.id,
      accept: action === 'Accept invitation',
    });
    vscode.window.showInformationMessage(`${action === 'Accept invitation' ? 'Accepted' : 'Declined'} shared access.`);
  } catch (err: any) {
    vscode.window.showErrorMessage(`Failed to read shared items: ${err?.message || String(err)}`);
  }
}

export async function inviteCollaboratorCommand() {
  try {
    const client = requireCloudClient();
    const resource = await askResource();
    if (!resource) return;
    const targetUserId = await vscode.window.showInputBox({
      prompt: 'User ID or email to invite',
      ignoreFocusOut: true,
    });
    if (!targetUserId) return;
    const permission = await vscode.window.showQuickPick(
      [
        { label: 'Read', value: 'read' },
        { label: 'Write', value: 'write' },
        { label: 'Admin', value: 'admin' },
      ],
      { placeHolder: 'Permission level' },
    );
    if (!permission) return;

    await client.collaborators.invite({
      resourceType: resource.resourceType,
      resourceId: resource.resourceId,
      targetUserId,
      permission: permission.value,
    });
    vscode.window.showInformationMessage(
      `Invited ${targetUserId} to ${resource.resourceType} ${resource.resourceId} as ${permission.value}.`,
    );
  } catch (err: any) {
    vscode.window.showErrorMessage(`Failed to invite collaborator: ${err?.message || String(err)}`);
  }
}

export async function respondCollaboratorCommand() {
  try {
    const client = requireCloudClient();
    const resource = await askResource();
    if (!resource) return;
    const decision = await vscode.window.showQuickPick(
      [
        { label: 'Accept invitation', value: true },
        { label: 'Decline invitation', value: false },
      ],
      { placeHolder: 'Respond to invitation' },
    );
    if (!decision) return;
    await client.collaborators.respond({ ...resource, accept: decision.value });
    vscode.window.showInformationMessage(`${decision.value ? 'Accepted' : 'Declined'} invitation.`);
  } catch (err: any) {
    vscode.window.showErrorMessage(`Failed to respond to invitation: ${err?.message || String(err)}`);
  }
}

export async function removeCollaboratorCommand() {
  try {
    const client = requireCloudClient();
    const resource = await askResource();
    if (!resource) return;
    const targetUserId = await vscode.window.showInputBox({
      prompt: 'User ID to remove',
      ignoreFocusOut: true,
    });
    if (!targetUserId) return;
    await client.collaborators.remove({ ...resource, targetUserId });
    vscode.window.showInformationMessage(`Removed ${targetUserId} from ${resource.resourceType} ${resource.resourceId}.`);
  } catch (err: any) {
    vscode.window.showErrorMessage(`Failed to remove collaborator: ${err?.message || String(err)}`);
  }
}
