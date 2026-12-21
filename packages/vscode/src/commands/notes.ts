import * as vscode from 'vscode';
import { LocalStore } from '@/packages/cli/src/local/store';
import { getClient, hasAuth } from '@/packages/cli/src/client';

export async function createNoteCommand(refreshCb?: () => void) {
  try {
    const title = await vscode.window.showInputBox({
      prompt: 'Enter idea title',
      placeHolder: 'e.g. System Architecture Ideas',
    });

    if (!title) return;

    const category = await vscode.window.showInputBox({
      prompt: 'Enter category (default: general)',
      placeHolder: 'general, architecture, draft, article',
      value: 'general',
    });

    const content = await vscode.window.showInputBox({
      prompt: 'Enter idea body / content (Markdown supported)',
      placeHolder: 'Content details...',
    });

    const isAuthed = hasAuth();
    const item = LocalStore.createIdea({
      title,
      category: category || 'general',
      content: content || '',
      syncStatus: isAuthed ? 'unsynced' : 'local',
    });

    if (isAuthed) {
      try {
        const cloudItem = await getClient().ideas.create({
          id: item.id,
          title,
          content: content || '',
          category: category || 'general',
        });
        LocalStore.markIdeaSynced(item.id, cloudItem.id);
      } catch {}
    }

    vscode.window.showInformationMessage(`Created idea "${title}"`);
    if (refreshCb) refreshCb();

    // Open in editor
    openNoteCommand(item.id);
  } catch (err: any) {
    vscode.window.showErrorMessage(`Failed to create idea: ${err.message}`);
  }
}

export async function openNoteCommand(noteId?: string) {
  try {
    if (!noteId) {
      const res = LocalStore.listIdeas();
      const items = res.items || [];
      if (items.length === 0) {
        vscode.window.showInformationMessage('No ideas available to open.');
        return;
      }
      const selected = await vscode.window.showQuickPick(
        items.map((i) => ({ label: i.title || i.id, description: i.category, noteId: i.id })),
        { placeHolder: 'Select an idea to open in editor' }
      );
      if (!selected) return;
      noteId = selected.noteId;
    }

    const note = LocalStore.getIdea(noteId!);
    if (!note) {
      vscode.window.showErrorMessage(`Idea not found: ${noteId}`);
      return;
    }

    const docContent = `# ${note.title || 'Untitled Idea'}\n\nCategory: ${note.category || 'general'}\nUpdated: ${note.updatedAt || note.createdAt || 'N/A'}\n\n---\n\n${note.content || ''}`;

    const doc = await vscode.workspace.openTextDocument({
      language: 'markdown',
      content: docContent,
    });

    await vscode.window.showTextDocument(doc, { preview: false });
  } catch (err: any) {
    vscode.window.showErrorMessage(`Failed to open idea: ${err.message}`);
  }
}

export async function editNoteCommand(noteId?: string, refreshCb?: () => void) {
  try {
    let target = typeof noteId === 'string' ? noteId : (noteId as any)?.ideaId;
    if (!target) {
      const res = LocalStore.listIdeas();
      const selected = await vscode.window.showQuickPick(
        (res.items || []).map((i) => ({ label: i.title || i.id, description: i.category, id: i.id })),
        { placeHolder: 'Select an idea to edit' },
      );
      if (!selected) return;
      target = selected.id;
    }

    const note = LocalStore.getIdea(target!);
    if (!note) {
      vscode.window.showErrorMessage(`Idea not found: ${target}`);
      return;
    }

    const title = await vscode.window.showInputBox({ prompt: 'Idea title', value: note.title || '' });
    if (title === undefined) return;
    const category = await vscode.window.showInputBox({
      prompt: 'Category',
      value: note.category || 'general',
    });
    if (category === undefined) return;
    const content = await vscode.window.showInputBox({
      prompt: 'Idea body (Markdown)',
      value: note.content || '',
    });
    if (content === undefined) return;

    LocalStore.updateIdea(note.id, {
      title: title || note.title,
      category: category || 'general',
      content,
    });

    if (hasAuth()) {
      try {
        await getClient().ideas.update(note.cloudId || note.id, {
          title: title || note.title,
          category: category || 'general',
          content,
        });
      } catch (err: any) {
        vscode.window.showWarningMessage(`Saved locally; cloud update failed: ${err?.message || String(err)}`);
      }
    }

    vscode.window.showInformationMessage(`Updated idea "${title || note.title}".`);
    refreshCb?.();
  } catch (err: any) {
    vscode.window.showErrorMessage(`Failed to edit idea: ${err?.message || String(err)}`);
  }
}

export async function deleteNoteCommand(noteId?: string, refreshCb?: () => void) {
  try {
    if (!noteId) {
      const res = LocalStore.listIdeas();
      const items = res.items || [];
      if (items.length === 0) {
        vscode.window.showInformationMessage('No ideas available to delete.');
        return;
      }
      const selected = await vscode.window.showQuickPick(
        items.map((i) => ({ label: i.title || i.id, description: i.category, noteId: i.id })),
        { placeHolder: 'Select an idea to delete' }
      );
      if (!selected) return;
      noteId = selected.noteId;
    }

    const confirm = await vscode.window.showWarningMessage(
      `Are you sure you want to delete idea "${noteId}"?`,
      { modal: true },
      'Delete'
    );

    if (confirm === 'Delete') {
      const note = LocalStore.getIdea(noteId!);
      if (hasAuth() && note?.cloudId) {
        try {
          await getClient().ideas.delete(note.cloudId);
        } catch (err: any) {
          vscode.window.showErrorMessage(`Could not delete idea from cloud: ${err?.message || String(err)}`);
          return;
        }
      }
      LocalStore.deleteIdea(noteId!);
      vscode.window.showInformationMessage(`Deleted idea ${noteId}`);
      if (refreshCb) refreshCb();
    }
  } catch (err: any) {
    vscode.window.showErrorMessage(`Failed to delete idea: ${err.message}`);
  }
}
