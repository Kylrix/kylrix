import * as vscode from 'vscode';
import { getClient, hasAuth } from '@/packages/cli/src/client';
import { loadConfig, saveConfig } from '@/packages/cli/src/config';

function requireCloudClient() {
  if (!hasAuth()) {
    throw new Error('Authentication required. Run "Kylrix: Login / Pair Device" first.');
  }
  return getClient();
}

function resolveWorkspaceArg(arg?: any): string | undefined {
  if (!arg) return undefined;
  if (typeof arg === 'string') return arg;
  return arg.workspaceId || arg.id;
}

async function pickWorkspace(placeHolder = 'Select a workspace'): Promise<any | undefined> {
  const client = requireCloudClient();
  const res = await client.workspaces.list(100);
  const items = res.items || [];
  if (items.length === 0) {
    vscode.window.showInformationMessage('No workspaces found. Create one first.');
    return undefined;
  }
  const activeId = loadConfig().workspaceId;
  const selected = await vscode.window.showQuickPick(
    items.map((w: any) => ({
      label: `${w.id === activeId ? '$(check) ' : ''}${w.title || w.name || w.id}`,
      description: [w.id, w.isAgentic ? 'agentic' : '', w.visibility || ''].filter(Boolean).join(' · '),
      detail: w.summary || w.description || undefined,
      workspace: w,
    })),
    { placeHolder, matchOnDescription: true },
  );
  return selected?.workspace;
}

export async function listWorkspacesCommand() {
  try {
    const ws = await pickWorkspace('Workspaces');
    if (!ws) return;
    const detail = [
      `ID: ${ws.id}`,
      `Name: ${ws.title || ws.name}`,
      `Summary: ${ws.summary || ws.description || 'N/A'}`,
      `Visibility: ${ws.visibility || 'private'}`,
      `Agentic: ${ws.isAgentic ? 'yes' : 'no'}`,
    ].join('\n');
    vscode.window.showInformationMessage(detail, { modal: true });
  } catch (err: any) {
    vscode.window.showErrorMessage(`Failed to list workspaces: ${err?.message || String(err)}`);
  }
}

export async function createWorkspaceCommand(refreshCb?: () => void) {
  try {
    const title = await vscode.window.showInputBox({ prompt: 'Workspace name' });
    if (!title) return;
    const summary = await vscode.window.showInputBox({ prompt: 'Workspace description / summary (optional)' });
    const kind = await vscode.window.showQuickPick(
      [
        { label: 'Standard workspace', value: false },
        { label: 'Agentic workspace', description: 'Dedicated space for autonomous agent work', value: true },
      ],
      { placeHolder: 'Workspace type' },
    );
    if (!kind) return;

    const client = requireCloudClient();
    const item = await client.workspaces.create({ title, summary, isAgentic: kind.value });
    vscode.window.showInformationMessage(`Created workspace "${item.title || item.name || item.id}".`);
    refreshCb?.();
  } catch (err: any) {
    vscode.window.showErrorMessage(`Failed to create workspace: ${err?.message || String(err)}`);
  }
}

export async function updateWorkspaceCommand(workspaceId?: any, refreshCb?: () => void) {
  try {
    const client = requireCloudClient();
    let target = resolveWorkspaceArg(workspaceId);
    if (!target) {
      const ws = await pickWorkspace('Select a workspace to update');
      if (!ws) return;
      target = ws.id;
    }
    const current = await client.workspaces.get(target!);
    const title = await vscode.window.showInputBox({
      prompt: 'Workspace name',
      value: current.title || current.name || '',
    });
    if (title === undefined) return;
    const summary = await vscode.window.showInputBox({
      prompt: 'Description / summary',
      value: current.summary || current.description || '',
    });
    if (summary === undefined) return;

    await client.workspaces.update(target!, { title: title || undefined, summary });
    vscode.window.showInformationMessage(`Updated workspace "${title || target}".`);
    refreshCb?.();
  } catch (err: any) {
    vscode.window.showErrorMessage(`Failed to update workspace: ${err?.message || String(err)}`);
  }
}

export async function deleteWorkspaceCommand(workspaceId?: any, refreshCb?: () => void) {
  try {
    const client = requireCloudClient();
    let target = resolveWorkspaceArg(workspaceId);
    let label = target;
    if (!target) {
      const ws = await pickWorkspace('Select a workspace to delete');
      if (!ws) return;
      target = ws.id;
      label = ws.title || ws.name || ws.id;
    }
    const confirm = await vscode.window.showWarningMessage(
      `Delete workspace "${label}"? Ideas and items stay in the account but the workspace container is removed.`,
      { modal: true },
      'Delete workspace',
    );
    if (confirm !== 'Delete workspace') return;

    await client.workspaces.delete(target!);
    if (loadConfig().workspaceId === target) {
      saveConfig({ workspaceId: undefined });
    }
    vscode.window.showInformationMessage(`Deleted workspace "${label}".`);
    refreshCb?.();
  } catch (err: any) {
    vscode.window.showErrorMessage(`Failed to delete workspace: ${err?.message || String(err)}`);
  }
}

export async function switchWorkspaceById(workspaceId?: any, refreshCb?: () => void) {
  workspaceId = resolveWorkspaceArg(workspaceId);
  if (!workspaceId || workspaceId === '__personal__') {
    saveConfig({ workspaceId: undefined });
    vscode.window.showInformationMessage('Switched to the Personal virtual workspace.');
    refreshCb?.();
    return;
  }
  saveConfig({ workspaceId });
  vscode.window.showInformationMessage(`Switched active workspace to ${workspaceId}.`);
  refreshCb?.();
}

export async function pickAndSwitchWorkspaceCommand(refreshCb?: () => void) {
  try {
    const client = requireCloudClient();
    const res = await client.workspaces.list(100);
    const activeId = loadConfig().workspaceId;
    const items = [
      {
        label: 'Personal virtual workspace',
        description: activeId ? '' : 'active',
        id: undefined as string | undefined,
      },
      ...(res.items || []).map((w: any) => ({
        label: w.title || w.name || w.id,
        description: [w.id === activeId ? 'active' : '', w.id].filter(Boolean).join(' · '),
        detail: w.summary || w.description || undefined,
        id: w.id as string | undefined,
      })),
    ];
    const selected = await vscode.window.showQuickPick(items, { placeHolder: 'Switch active workspace' });
    if (!selected) return;
    await switchWorkspaceById(selected.id, refreshCb);
  } catch (err: any) {
    vscode.window.showErrorMessage(`Failed to switch workspace: ${err?.message || String(err)}`);
  }
}

export async function listWorkspaceCollaboratorsCommand(workspaceId?: any) {
  try {
    const client = requireCloudClient();
    let target = resolveWorkspaceArg(workspaceId);
    if (!target) {
      const ws = await pickWorkspace('Select a workspace');
      if (!ws) return;
      target = ws.id;
    }
    const res = await client.workspaces.listCollaborators(target!);
    const items = res.items || [];
    if (items.length === 0) {
      vscode.window.showInformationMessage(`Workspace ${target} has no collaborators yet.`);
      return;
    }
    const selected = await vscode.window.showQuickPick(
      items.map((c: any) => ({
        label: c.userId || c.id,
        description: `${c.permission || c.role || 'write'} · ${c.status || 'active'}`,
      })),
      { placeHolder: `Collaborators in ${target}` },
    );
    if (selected) {
      vscode.window.showInformationMessage(`Collaborator: ${selected.label}\n${selected.description}`, { modal: true });
    }
  } catch (err: any) {
    vscode.window.showErrorMessage(`Failed to list collaborators: ${err?.message || String(err)}`);
  }
}

export async function inviteWorkspaceCollaboratorCommand(workspaceId?: any) {
  try {
    const client = requireCloudClient();
    let target = resolveWorkspaceArg(workspaceId);
    if (!target) {
      const ws = await pickWorkspace('Select a workspace');
      if (!ws) return;
      target = ws.id;
    }
    const userId = await vscode.window.showInputBox({
      prompt: 'User ID or email to invite',
      placeHolder: 'user id or name@example.com',
      ignoreFocusOut: true,
    });
    if (!userId) return;
    const permission = await vscode.window.showQuickPick(
      [
        { label: 'Read', description: 'Can view workspace content', value: 'read' },
        { label: 'Write', description: 'Can create and edit content', value: 'write' },
        { label: 'Admin', description: 'Can manage workspace and collaborators', value: 'admin' },
      ],
      { placeHolder: 'Permission level' },
    );
    if (!permission) return;

    await client.workspaces.addCollaborator(target!, { userId, permission: permission.value });
    vscode.window.showInformationMessage(`Invited ${userId} to workspace ${target} as ${permission.value}.`);
  } catch (err: any) {
    vscode.window.showErrorMessage(`Failed to invite collaborator: ${err?.message || String(err)}`);
  }
}
