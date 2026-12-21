import * as vscode from 'vscode';
import { getClient, hasAuth } from '@/packages/cli/src/client';

function requireCloudClient() {
  if (!hasAuth()) {
    throw new Error('Authentication required. Run "Kylrix: Login / Pair Device" first.');
  }
  return getClient();
}

export async function listObjectsCommand() {
  try {
    const client = requireCloudClient();
    const res = await client.objects.list(100);
    const items = res.items || [];
    if (items.length === 0) {
      vscode.window.showInformationMessage('No graph objects found in this workspace.');
      return;
    }
    const selected = await vscode.window.showQuickPick(
      items.map((o: any) => ({
        label: `${o.parentKind || '?'} → ${o.childKind || '?'}`,
        description: o.id,
        detail: `Parent: ${o.parentId || '—'} · Child: ${o.childId || '—'}`,
      })),
      { placeHolder: `${items.length} graph objects`, matchOnDetail: true },
    );
    if (selected) {
      vscode.window.showInformationMessage(`${selected.label}\n${selected.description}\n${selected.detail}`, { modal: true });
    }
  } catch (err: any) {
    vscode.window.showErrorMessage(`Failed to list objects: ${err?.message || String(err)}`);
  }
}

export async function listIdentitiesCommand() {
  try {
    const client = requireCloudClient();
    const res = await client.identities.list();
    const items = res.items || [];
    if (items.length === 0) {
      vscode.window.showInformationMessage('No identities linked to this account.');
      return;
    }
    const selected = await vscode.window.showQuickPick(
      items.map((i: any) => ({
        label: i.provider || i.type || 'identity',
        description: i.accountId || i.handle || i.id,
        detail: i.connected === false ? 'Disconnected' : 'Connected',
      })),
      { placeHolder: 'Agent and account identities' },
    );
    if (selected) {
      vscode.window.showInformationMessage(`${selected.label}\n${selected.description}\n${selected.detail}`, { modal: true });
    }
  } catch (err: any) {
    vscode.window.showErrorMessage(`Failed to list identities: ${err?.message || String(err)}`);
  }
}
