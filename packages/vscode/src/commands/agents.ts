import * as vscode from 'vscode';
import { getClient, hasAuth } from '@/packages/cli/src/client';

function requireCloudClient() {
  if (!hasAuth()) {
    throw new Error('Authentication required. Run "Kylrix: Login / Pair Device" first.');
  }
  return getClient();
}

async function pickSession(placeHolder = 'Select an agent session'): Promise<any | undefined> {
  const client = requireCloudClient();
  const res = await client.agents.listSessions({ limit: 50 });
  const items = res.items || [];
  if (items.length === 0) {
    vscode.window.showInformationMessage('No agent sessions yet. Start one first.');
    return undefined;
  }
  const selected = await vscode.window.showQuickPick(
    items.map((s: any) => ({
      label: s.title || '(Untitled Session)',
      description: `${s.harness || 'gemini'} · ${s.status || 'idle'}`,
      detail: s.updatedAt ? new Date(s.updatedAt).toLocaleString() : s.id,
      session: s,
    })),
    { placeHolder },
  );
  return selected?.session;
}

export async function listAgentSessionsCommand() {
  try {
    const session = await pickSession();
    if (!session) return;
    const client = requireCloudClient();
    const detail = await client.agents.getSession(session.id).catch(() => session);
    const body = [
      `Title: ${detail.title || detail.id}`,
      `Harness: ${detail.harness || 'gemini'}`,
      `Status: ${detail.status || 'idle'}`,
      `Workspace: ${detail.workspaceId || 'personal'}`,
      detail.prompt ? `\nPrompt:\n${detail.prompt}` : '',
    ]
      .filter(Boolean)
      .join('\n');
    vscode.window.showInformationMessage(body, { modal: true });
  } catch (err: any) {
    vscode.window.showErrorMessage(`Failed to list agent sessions: ${err?.message || String(err)}`);
  }
}

export async function startAgentSessionCommand(refreshCb?: () => void) {
  try {
    const client = requireCloudClient();
    const title = await vscode.window.showInputBox({ prompt: 'Agent session title' });
    if (!title) return;
    const prompt = await vscode.window.showInputBox({
      prompt: 'Initial prompt / task (optional)',
      ignoreFocusOut: true,
    });
    if (prompt === undefined) return;
    const harness = await vscode.window.showQuickPick(
      ['gemini', 'claude', 'codex', 'cursor', 'vscode'].map((h) => ({ label: h, value: h })),
      { placeHolder: 'Agent harness' },
    );
    if (!harness) return;

    const item = await client.agents.createHarnessSession({
      title,
      prompt: prompt || undefined,
      harness: harness.value,
    });
    vscode.window.showInformationMessage(`Started agent session "${item.title || title}".`);
    refreshCb?.();
  } catch (err: any) {
    vscode.window.showErrorMessage(`Failed to start agent session: ${err?.message || String(err)}`);
  }
}

export async function deleteAgentSessionCommand(sessionId?: string, refreshCb?: () => void) {
  try {
    const client = requireCloudClient();
    let target = sessionId;
    let label = sessionId;
    if (!target) {
      const session = await pickSession('Select a session to delete');
      if (!session) return;
      target = session.id;
      label = session.title || session.id;
    }
    const confirm = await vscode.window.showWarningMessage(
      `Delete agent session "${label}"?`,
      { modal: true },
      'Delete session',
    );
    if (confirm !== 'Delete session') return;
    await client.agents.deleteSession(target!);
    vscode.window.showInformationMessage(`Deleted agent session "${label}".`);
    refreshCb?.();
  } catch (err: any) {
    vscode.window.showErrorMessage(`Failed to delete agent session: ${err?.message || String(err)}`);
  }
}
