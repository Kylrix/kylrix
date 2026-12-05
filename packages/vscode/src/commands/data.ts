import * as vscode from 'vscode';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { getClient, hasAuth } from '@/packages/cli/src/client';
import { LocalStore } from '@/packages/cli/src/local/store';

function requireCloudClient() {
  if (!hasAuth()) {
    throw new Error('Authentication required. Run "Kylrix: Login / Pair Device" first.');
  }
  return getClient();
}

export async function listTagsCommand() {
  try {
    const isAuthed = hasAuth();
    const res = isAuthed ? await getClient().tags.list() : LocalStore.listTags();
    const items = res.items || [];
    if (items.length === 0) {
      vscode.window.showInformationMessage('No tags yet.');
      return;
    }
    await vscode.window.showQuickPick(
      items.map((t: any) => ({
        label: `#${t.name}`,
        description: t.color || '',
        detail: `${t.id} · ${isAuthed ? 'cloud' : 'local'}`,
      })),
      { placeHolder: `${items.length} tags` },
    );
  } catch (err: any) {
    vscode.window.showErrorMessage(`Failed to list tags: ${err?.message || String(err)}`);
  }
}

export async function createTagCommand(refreshCb?: () => void) {
  try {
    const name = await vscode.window.showInputBox({ prompt: 'Tag name' });
    if (!name) return;
    const color = await vscode.window.showInputBox({
      prompt: 'Tag color (hex, optional)',
      placeHolder: '#6366F1',
    });
    if (color === undefined) return;

    const payload = { name: name.trim(), color: color.trim() || undefined };
    const item = hasAuth()
      ? await getClient().tags.create(payload)
      : LocalStore.createTag(payload);
    vscode.window.showInformationMessage(`Created tag "#${item.name || payload.name}".`);
    refreshCb?.();
  } catch (err: any) {
    vscode.window.showErrorMessage(`Failed to create tag: ${err?.message || String(err)}`);
  }
}

export async function deleteTagCommand(tagId?: string, refreshCb?: () => void) {
  try {
    const isAuthed = hasAuth();
    let target = typeof tagId === 'string' ? tagId : (tagId as any)?.itemId;
    if (!target) {
      const res = isAuthed ? await getClient().tags.list() : LocalStore.listTags();
      const selected = await vscode.window.showQuickPick(
        (res.items || []).map((t: any) => ({ label: `#${t.name}`, description: t.id, id: t.id })),
        { placeHolder: 'Select a tag to delete' },
      );
      if (!selected) return;
      target = selected.id;
    }
    if (isAuthed) {
      await getClient().tags.delete(target);
    } else {
      LocalStore.deleteTag(target);
    }
    vscode.window.showInformationMessage(`Deleted tag ${target}.`);
    refreshCb?.();
  } catch (err: any) {
    vscode.window.showErrorMessage(`Failed to delete tag: ${err?.message || String(err)}`);
  }
}

export async function listTrashCommand() {
  try {
    const isAuthed = hasAuth();
    const res = isAuthed ? await getClient().trash.list(50) : LocalStore.listTrash();
    const items = res.items || [];
    if (items.length === 0) {
      vscode.window.showInformationMessage('Trash is empty.');
      return;
    }
    const selected = await vscode.window.showQuickPick(
      items.map((t: any) => ({
        label: t.title || t.id,
        description: `${t.kind || 'item'} · deleted ${(t.deletedAt || '').substring(0, 10)}`,
        trash: t,
      })),
      { placeHolder: 'Deleted items' },
    );
    if (!selected) return;
    const action = await vscode.window.showQuickPick(['Restore', 'Delete permanently'], {
      placeHolder: `${selected.label}`,
    });
    if (!action) return;
    const kind = selected.trash.kind || 'note';
    if (action === 'Restore') {
      await restoreTrashItem(kind, selected.trash.id);
    } else {
      await purgeTrashItem(kind, selected.trash.id);
    }
  } catch (err: any) {
    vscode.window.showErrorMessage(`Failed to read trash: ${err?.message || String(err)}`);
  }
}

function resolveTrashArgs(arg?: any): { kind?: string; id?: string } {
  if (!arg) return {};
  if (typeof arg === 'string') return { id: arg };
  const id = arg.itemId || arg.id;
  const detail: string = arg.detail || arg.description || '';
  const match = detail.match(/Kind:\s*([a-zA-Z]+)/);
  return { id, kind: arg.kind || match?.[1] };
}

async function pickTrashEntry(): Promise<{ kind: string; id: string; title?: string } | undefined> {
  const isAuthed = hasAuth();
  const res = isAuthed ? await getClient().trash.list(50) : LocalStore.listTrash();
  const selected = await vscode.window.showQuickPick(
    (res.items || []).map((t: any) => ({
      label: t.title || t.id,
      description: `${t.kind || 'item'} · ${t.id}`,
      kind: t.kind,
      id: t.id,
    })),
    { placeHolder: 'Select a deleted item' },
  );
  if (!selected) return undefined;
  return { kind: selected.kind || 'note', id: selected.id, title: selected.label };
}

async function restoreTrashItem(kind: string, id: string) {
  const isAuthed = hasAuth();
  if (isAuthed) {
    await getClient().trash.restore(kind, id);
  } else {
    LocalStore.restoreTrash(kind, id);
  }
  vscode.window.showInformationMessage(`Restored ${kind} ${id}.`);
}

async function purgeTrashItem(kind: string, id: string) {
  const isAuthed = hasAuth();
  if (isAuthed) {
    await getClient().trash.purge(kind, id);
  } else {
    LocalStore.purgeTrash(kind, id);
  }
  vscode.window.showInformationMessage(`Permanently deleted ${kind} ${id}.`);
}

export async function restoreTrashCommand(arg?: any, refreshCb?: () => void) {
  try {
    let { kind, id } = resolveTrashArgs(arg);
    if (!id) {
      const entry = await pickTrashEntry();
      if (!entry) return;
      kind = entry.kind;
      id = entry.id;
    }
    const kindInput = kind || (await vscode.window.showInputBox({ prompt: 'Item kind (note, goal, event...)' }));
    if (!kindInput) return;
    await restoreTrashItem(kindInput, id);
    refreshCb?.();
  } catch (err: any) {
    vscode.window.showErrorMessage(`Failed to restore item: ${err?.message || String(err)}`);
  }
}

export async function purgeTrashCommand(arg?: any, refreshCb?: () => void) {
  try {
    let { kind, id } = resolveTrashArgs(arg);
    if (!id) {
      const entry = await pickTrashEntry();
      if (!entry) return;
      kind = entry.kind;
      id = entry.id;
    }
    const kindInput = kind || (await vscode.window.showInputBox({ prompt: 'Item kind (note, goal, event...)' }));
    if (!kindInput) return;
    const confirm = await vscode.window.showWarningMessage(
      `Permanently delete ${kindInput} ${id}? This cannot be undone.`,
      { modal: true },
      'Delete forever',
    );
    if (confirm !== 'Delete forever') return;
    await purgeTrashItem(kindInput, id);
    refreshCb?.();
  } catch (err: any) {
    vscode.window.showErrorMessage(`Failed to purge item: ${err?.message || String(err)}`);
  }
}

const EXPORT_CATEGORIES = ['notes', 'goals', 'forms', 'events', 'secrets', 'codes', 'workspaces', 'profile'];

export async function exportDataCommand() {
  try {
    const client = requireCloudClient();
    const picked = await vscode.window.showQuickPick(
      EXPORT_CATEGORIES.map((c) => ({ label: c, picked: true })),
      { placeHolder: 'Categories to export', canPickMany: true },
    );
    if (!picked || picked.length === 0) return;

    const bundle = await client.request<any>('POST', '/export', {
      body: { categories: picked.map((p) => p.label) },
    });

    const date = new Date().toISOString().slice(0, 10);
    const folder = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
    const defaultUri = vscode.Uri.file(
      path.join(folder || process.cwd(), `kylrix_export_${date}.json`),
    );
    const target = await vscode.window.showSaveDialog({
      defaultUri,
      filters: { JSON: ['json'] },
      saveLabel: 'Export',
    });
    if (!target) return;

    fs.writeFileSync(target.fsPath, `${JSON.stringify(bundle, null, 2)}\n`, 'utf8');
    const open = await vscode.window.showInformationMessage(
      `Exported ${picked.length} categories to ${target.fsPath}.`,
      'Open file',
    );
    if (open === 'Open file') {
      const doc = await vscode.workspace.openTextDocument(target);
      await vscode.window.showTextDocument(doc, { preview: false });
    }
  } catch (err: any) {
    vscode.window.showErrorMessage(`Export failed: ${err?.message || String(err)}`);
  }
}
