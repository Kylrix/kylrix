import * as vscode from 'vscode';
import { LocalStore } from '@/packages/cli/src/local/store';
import { getClient, hasAuth } from '@/packages/cli/src/client';
import { resolveEnvironment } from '@/packages/cli/src/config';
import { openSafeExternalUrl } from './safe-open';

export async function createFormCommand(refreshCb?: () => void) {
  try {
    const title = await vscode.window.showInputBox({ prompt: 'Form title' });
    if (!title) return;
    const description = await vscode.window.showInputBox({ prompt: 'Form description (optional)' });
    if (description === undefined) return;

    const isAuthed = hasAuth();
    const local = LocalStore.createForm({
      title,
      description: description || '',
      schema: [],
      syncStatus: isAuthed ? 'unsynced' : 'local',
    });

    if (isAuthed) {
      try {
        const cloud = await getClient().forms.create({
          id: local.id,
          title,
          description: description || undefined,
          schema: [],
        });
        LocalStore.markFormSynced(local.id, cloud.id);
      } catch {}
    }
    vscode.window.showInformationMessage(`Created form "${title}".`);
    refreshCb?.();
  } catch (err: any) {
    vscode.window.showErrorMessage(`Failed to create form: ${err?.message || String(err)}`);
  }
}

export async function deleteFormCommand(formId?: string, refreshCb?: () => void) {
  try {
    let target = typeof formId === 'string' ? formId : (formId as any)?.itemId;
    if (!target) {
      const res = LocalStore.listForms();
      const selected = await vscode.window.showQuickPick(
        (res.items || []).map((f: any) => ({ label: f.title || f.id, description: f.id, id: f.id })),
        { placeHolder: 'Select a form to delete' },
      );
      if (!selected) return;
      target = selected.id;
    }
    const form = LocalStore.getForm(target);
    if (hasAuth() && form?.cloudId) {
      try {
        await getClient().forms.delete(form.cloudId);
      } catch (err: any) {
        vscode.window.showErrorMessage(`Could not delete form from cloud: ${err?.message || String(err)}`);
        return;
      }
    }
    LocalStore.deleteForm(target);
    vscode.window.showInformationMessage(`Deleted form ${form?.title || target}.`);
    refreshCb?.();
  } catch (err: any) {
    vscode.window.showErrorMessage(`Failed to delete form: ${err?.message || String(err)}`);
  }
}

export async function createFlowCommand(refreshCb?: () => void) {
  try {
    const title = await vscode.window.showInputBox({ prompt: 'Flow title' });
    if (!title) return;
    const description = await vscode.window.showInputBox({ prompt: 'Flow description (optional)' });
    if (description === undefined) return;

    const isAuthed = hasAuth();
    const local = LocalStore.createFlow({
      title,
      description: description || '',
      status: 'draft',
      steps: [],
      syncStatus: isAuthed ? 'unsynced' : 'local',
    });

    if (isAuthed) {
      try {
        const cloud = await getClient().flows.create({
          id: local.id,
          title,
          description: description || undefined,
          steps: [],
        });
        LocalStore.markFlowSynced(local.id, cloud.id);
      } catch {}
    }
    vscode.window.showInformationMessage(`Created flow "${title}".`);
    refreshCb?.();
  } catch (err: any) {
    vscode.window.showErrorMessage(`Failed to create flow: ${err?.message || String(err)}`);
  }
}

export async function deleteFlowCommand(flowId?: string, refreshCb?: () => void) {
  try {
    let target = typeof flowId === 'string' ? flowId : (flowId as any)?.itemId;
    if (!target) {
      const res = LocalStore.listFlows();
      const selected = await vscode.window.showQuickPick(
        (res.items || []).map((f: any) => ({ label: f.title || f.id, description: f.id, id: f.id })),
        { placeHolder: 'Select a flow to delete' },
      );
      if (!selected) return;
      target = selected.id;
    }
    const flow = LocalStore.getFlow(target);
    if (hasAuth() && flow?.cloudId) {
      try {
        await getClient().flows.delete(flow.cloudId);
      } catch (err: any) {
        vscode.window.showErrorMessage(`Could not delete flow from cloud: ${err?.message || String(err)}`);
        return;
      }
    }
    LocalStore.deleteFlow(target);
    vscode.window.showInformationMessage(`Deleted flow ${flow?.title || target}.`);
    refreshCb?.();
  } catch (err: any) {
    vscode.window.showErrorMessage(`Failed to delete flow: ${err?.message || String(err)}`);
  }
}

export async function shareResourceCommand() {
  try {
    if (!hasAuth()) {
      vscode.window.showWarningMessage('Login required to generate share links.');
      return;
    }
    const kind = await vscode.window.showQuickPick(
      ['note', 'goal', 'vault', 'form', 'flow', 'workspace', 'event'],
      { placeHolder: 'Resource type to share' },
    );
    if (!kind) return;
    const id = await vscode.window.showInputBox({
      prompt: `ID of the ${kind} to share`,
      ignoreFocusOut: true,
    });
    if (!id) return;

    const baseUrl = resolveEnvironment().apiUrl.replace(/\/api\/v1\/?$/, '');
    const path = kind === 'vault' ? 'vault' : kind;
    const shareUrl = `${baseUrl}/${path}/${id}`;
    await vscode.env.clipboard.writeText(shareUrl);
    const open = await vscode.window.showInformationMessage(`Share link copied:\n${shareUrl}`, 'Open link');
    if (open === 'Open link') {
      if (!(await openSafeExternalUrl(shareUrl))) {
        vscode.window.showWarningMessage('Refused to open an untrusted share link.');
      }
    }
  } catch (err: any) {
    vscode.window.showErrorMessage(`Failed to build share link: ${err?.message || String(err)}`);
  }
}
