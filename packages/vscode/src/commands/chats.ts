import * as vscode from 'vscode';
import { getClient, hasAuth } from '@/packages/cli/src/client';

function requireCloudClient() {
  if (!hasAuth()) {
    throw new Error('Authentication required. Run "Kylrix: Login / Pair Device" first.');
  }
  return getClient();
}

async function pickConversation(placeHolder = 'Select a conversation'): Promise<any | undefined> {
  const client = requireCloudClient();
  const res = await client.chats.list(100);
  const items = res.items || [];
  if (items.length === 0) {
    vscode.window.showInformationMessage('No conversations found.');
    return undefined;
  }
  const selected = await vscode.window.showQuickPick(
    items.map((c: any) => ({
      label: c.title || c.name || `Chat ${String(c.id).substring(0, 8)}`,
      description: c.updatedAt ? new Date(c.updatedAt).toLocaleString() : c.id,
      conversation: c,
    })),
    { placeHolder },
  );
  return selected?.conversation;
}

async function pickChannel(conversationId: string): Promise<{ id: string; name: string } | undefined> {
  const client = requireCloudClient();
  const res = await client.chats.channels(conversationId);
  const channels = res.items || [];
  const items = [
    { label: 'General (default channel)', description: 'No channel filter', id: '', name: 'general' },
    ...channels.map((ch: any) => ({
      label: `#${ch.name || ch.slug || ch.id}`,
      description: ch.id,
      id: ch.id,
      name: ch.name || ch.slug || ch.id,
    })),
  ];
  const selected = await vscode.window.showQuickPick(items, { placeHolder: 'Target channel' });
  if (!selected) return undefined;
  return { id: selected.id, name: selected.name };
}

export async function openChatCommand(conversationId?: string, refreshCb?: () => void) {
  try {
    const client = requireCloudClient();
    let conversation = conversationId ? { id: conversationId } : await pickConversation();
    if (!conversation) return;

    const res = await client.chats.messages(conversation.id, 50);
    const messages = res.items || [];

    const actions = [
      { label: '$(edit) Send a message…', action: 'send' as const },
      { label: '$(symbol-channel) Manage channels…', action: 'channels' as const },
      { label: '$(refresh) Refresh messages', action: 'refresh' as const },
    ];
    const selected = await vscode.window.showQuickPick(
      [
        ...actions,
        ...messages.map((m: any) => ({
          label: String(m.content || m.body || m.text || '').slice(0, 120) || '(empty message)',
          description: m.senderName || m.authorId || m.userId || '',
          detail: m.createdAt ? new Date(m.createdAt).toLocaleString() : undefined,
          message: m,
        })),
      ],
      { placeHolder: `${messages.length} messages in conversation`, matchOnDescription: true },
    );
    if (!selected) return;

    if ('action' in selected) {
      if (selected.action === 'send') {
        await sendChatMessageCommand(conversation.id, refreshCb);
      } else if (selected.action === 'channels') {
        await manageChatChannelsCommand(conversation.id);
      } else {
        await openChatCommand(conversation.id, refreshCb);
      }
      return;
    }

    const m: any = (selected as any).message;
    vscode.window.showInformationMessage(
      `${m.senderName || m.authorId || m.userId || 'Message'}\n\n${m.content || m.body || m.text || ''}`,
      { modal: true },
    );
  } catch (err: any) {
    vscode.window.showErrorMessage(`Failed to open chat: ${err?.message || String(err)}`);
  }
}

export async function sendChatMessageCommand(conversationId?: string, refreshCb?: () => void) {
  try {
    const client = requireCloudClient();
    let target = conversationId;
    if (!target) {
      const conversation = await pickConversation('Send a message to…');
      if (!conversation) return;
      target = conversation.id;
    }
    const channel = await pickChannel(target!);
    if (!channel) return;

    const content = await vscode.window.showInputBox({
      prompt: 'Message',
      placeHolder: 'Type a message…',
      ignoreFocusOut: true,
    });
    if (!content?.trim()) return;

    await client.chats.sendMessage({
      conversationId: target,
      content: content.trim(),
      channelId: channel.id || null,
    });
    vscode.window.showInformationMessage(`Sent to ${channel.name === 'general' ? 'general' : `#${channel.name}`}.`);
    refreshCb?.();
  } catch (err: any) {
    vscode.window.showErrorMessage(`Failed to send message: ${err?.message || String(err)}`);
  }
}

export async function manageChatChannelsCommand(conversationId?: string) {
  try {
    const client = requireCloudClient();
    let target = conversationId;
    if (!target) {
      const conversation = await pickConversation('Manage channels in…');
      if (!conversation) return;
      target = conversation.id;
    }

    const action = await vscode.window.showQuickPick(
      [
        { label: 'List channels', value: 'list' as const },
        { label: 'Create channel', value: 'create' as const },
        { label: 'Rename channel', value: 'rename' as const },
        { label: 'Delete channel', value: 'delete' as const },
      ],
      { placeHolder: 'Channel operation' },
    );
    if (!action) return;

    if (action.value === 'create') {
      const name = await vscode.window.showInputBox({ prompt: 'New channel name' });
      if (!name?.trim()) return;
      const ch = await client.chats.createChannel(target!, name.trim());
      vscode.window.showInformationMessage(`Created channel #${ch.name || name.trim()}.`);
      return;
    }

    const res = await client.chats.channels(target!);
    const channels = res.items || [];
    if (channels.length === 0) {
      vscode.window.showInformationMessage('No custom channels in this conversation.');
      return;
    }

    if (action.value === 'list') {
      await vscode.window.showQuickPick(
        channels.map((ch: any) => ({
          label: `#${ch.name || ch.slug || ch.id}`,
          description: ch.id,
        })),
        { placeHolder: 'Channels' },
      );
      return;
    }

    const picked = await vscode.window.showQuickPick(
      channels.map((ch: any) => ({ label: `#${ch.name || ch.slug || ch.id}`, id: ch.id })),
      { placeHolder: `Select a channel to ${action.value}` },
    );
    if (!picked) return;

    if (action.value === 'rename') {
      const name = await vscode.window.showInputBox({ prompt: 'New channel name', value: picked.label.replace(/^#/, '') });
      if (!name?.trim()) return;
      const updated = await client.chats.renameChannel(target!, picked.id, name.trim());
      vscode.window.showInformationMessage(`Renamed channel to #${updated.name || name.trim()}.`);
    } else {
      const confirm = await vscode.window.showWarningMessage(
        `Delete ${picked.label}? Messages move to the general channel.`,
        { modal: true },
        'Delete channel',
      );
      if (confirm !== 'Delete channel') return;
      await client.chats.deleteChannel(target!, picked.id);
      vscode.window.showInformationMessage(`Deleted ${picked.label}.`);
    }
  } catch (err: any) {
    vscode.window.showErrorMessage(`Channel operation failed: ${err?.message || String(err)}`);
  }
}
