import * as vscode from 'vscode';
import { LocalStore } from '@/packages/cli/src/local/store';
import { getClient, hasAuth } from '@/packages/cli/src/client';

export async function createEventCommand(refreshCb?: () => void) {
  try {
    const title = await vscode.window.showInputBox({ prompt: 'Event title' });
    if (!title) return;

    const now = new Date();
    const defaultStart = new Date(now.getTime() + 60 * 60 * 1000).toISOString().slice(0, 16);
    const startInput = await vscode.window.showInputBox({
      prompt: 'Start time (ISO 8601, local or UTC)',
      placeHolder: '2026-12-05T10:00',
      value: defaultStart,
    });
    if (!startInput) return;
    const startDate = new Date(startInput);
    if (Number.isNaN(startDate.getTime())) {
      vscode.window.showErrorMessage('Invalid start time. Use an ISO 8601 timestamp.');
      return;
    }

    const endInput = await vscode.window.showInputBox({
      prompt: 'End time (optional)',
      placeHolder: '2026-12-05T11:00',
    });
    let endDate: Date | undefined;
    if (endInput) {
      endDate = new Date(endInput);
      if (Number.isNaN(endDate.getTime())) {
        vscode.window.showErrorMessage('Invalid end time. Use an ISO 8601 timestamp.');
        return;
      }
    }

    const description = await vscode.window.showInputBox({ prompt: 'Description / agenda (optional)' });
    const location = await vscode.window.showInputBox({ prompt: 'Location or meeting link (optional)' });

    const isAuthed = hasAuth();
    const local = LocalStore.createEvent({
      title,
      description: description || '',
      startTime: startDate.toISOString(),
      endTime: endDate?.toISOString(),
      location: location || '',
      syncStatus: isAuthed ? 'unsynced' : 'local',
    });

    if (isAuthed) {
      try {
        const cloud = await getClient().events.create({
          id: local.id,
          title,
          description: description || undefined,
          startTime: startDate.toISOString(),
          endTime: endDate?.toISOString(),
          location: location || undefined,
        });
        LocalStore.markEventSynced(local.id, cloud.id);
      } catch {}
    }

    vscode.window.showInformationMessage(`Created event "${title}".`);
    refreshCb?.();
  } catch (err: any) {
    vscode.window.showErrorMessage(`Failed to create event: ${err?.message || String(err)}`);
  }
}

export async function listEventsCommand() {
  try {
    const res = LocalStore.listEvents();
    const items = res.items || [];
    if (items.length === 0) {
      vscode.window.showInformationMessage('No events yet.');
      return;
    }
    const selected = await vscode.window.showQuickPick(
      items.map((e: any) => ({
        label: e.title || '(Untitled Event)',
        description: e.startTime?.substring(0, 16) || '',
        detail: e.location || e.description || '',
      })),
      { placeHolder: 'Calendar events' },
    );
    if (selected) {
      vscode.window.showInformationMessage(`${selected.label}\n${selected.description}\n${selected.detail}`, {
        modal: true,
      });
    }
  } catch (err: any) {
    vscode.window.showErrorMessage(`Failed to list events: ${err?.message || String(err)}`);
  }
}

export async function deleteEventCommand(eventId?: string, refreshCb?: () => void) {
  try {
    let target = typeof eventId === 'string' ? eventId : (eventId as any)?.itemId;
    if (!target) {
      const res = LocalStore.listEvents();
      const selected = await vscode.window.showQuickPick(
        (res.items || []).map((e: any) => ({ label: e.title || e.id, description: e.id, id: e.id })),
        { placeHolder: 'Select an event to delete' },
      );
      if (!selected) return;
      target = selected.id;
    }
    const event = LocalStore.getEvent(target);
    const confirm = await vscode.window.showWarningMessage(
      `Delete event "${event?.title || target}"?`,
      { modal: true },
      'Delete',
    );
    if (confirm !== 'Delete') return;

    if (hasAuth() && event?.cloudId) {
      try {
        await getClient().events.delete(event.cloudId);
      } catch (err: any) {
        vscode.window.showErrorMessage(`Could not delete event from cloud: ${err?.message || String(err)}`);
        return;
      }
    }
    LocalStore.deleteEvent(target);
    vscode.window.showInformationMessage(`Deleted event ${event?.title || target}.`);
    refreshCb?.();
  } catch (err: any) {
    vscode.window.showErrorMessage(`Failed to delete event: ${err?.message || String(err)}`);
  }
}
