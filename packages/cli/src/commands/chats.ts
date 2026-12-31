import pc from 'picocolors';
import { requireAuthClient } from '../client';
import { printError, printJson, printSuccess, printTable } from '../formatter';

async function resolveChannelId(
  client: any,
  conversationId: string,
  nameOrId: string | undefined
): Promise<string | undefined> {
  if (nameOrId === undefined) return undefined;
  const value = nameOrId.trim();
  if (!value) return undefined;
  if (value === 'general' || value === 'all') return value;
  try {
    const res = await client.chats.channels(conversationId);
    const items = res.items || [];
    const match = items.find(
      (c: any) =>
        c.id === value ||
        (c.slug && String(c.slug).toLowerCase() === value.toLowerCase()) ||
        (c.name && String(c.name).toLowerCase() === value.toLowerCase())
    );
    if (match) return match.id;
  } catch {}
  return value;
}

export async function listChatsCommand(opts: { url?: string; token?: string; json?: boolean; limit?: string }) {
  try {
    const client = requireAuthClient(opts);
    const limit = opts.limit ? parseInt(opts.limit, 10) : 25;
    const res = await client.chats.list(limit);

    if (opts.json) {
      printJson(res);
      return;
    }

    const rows = (res.items || []).map((c) => ({
      id: c.id,
      name: c.name || '(Direct Chat)',
      type: c.type || 'direct',
      updatedAt: c.updatedAt?.substring(0, 10) || '',
    }));

    printTable(rows, ['id', 'name', 'type', 'updatedAt']);
  } catch (err: any) {
    printError('Failed to list chats', err);
    process.exit(1);
  }
}

export async function getChatCommand(id: string, opts: { url?: string; token?: string; json?: boolean }) {
  try {
    const client = requireAuthClient(opts);
    const chat = await client.chats.get(id);

    if (opts.json) {
      printJson(chat);
      return;
    }

    console.log('\n' + pc.bold(chat.name || '(Direct Chat)'));
    console.log(pc.dim('─'.repeat(40)));
    console.log(`ID:        ${chat.id}`);
    console.log(`Type:      ${chat.type || 'direct'}`);
    console.log(`Encrypted: ${chat.isEncrypted ? 'yes' : 'no'}`);
    console.log(`Members:   ${(chat.participants || []).length || 'N/A'}`);
    console.log(`Updated:   ${chat.updatedAt || 'N/A'}\n`);
  } catch (err: any) {
    printError(`Failed to get chat "${id}"`, err);
    process.exit(1);
  }
}

export async function listChatMessagesCommand(
  conversationId: string,
  opts: { url?: string; token?: string; json?: boolean; limit?: string; channel?: string }
) {
  try {
    const client = requireAuthClient(opts);
    const limit = opts.limit ? parseInt(opts.limit, 10) : 50;
    const channelId = await resolveChannelId(client, conversationId, opts.channel);
    const res = await client.chats.messages(conversationId, limit, channelId);

    if (opts.json) {
      printJson(res);
      return;
    }

    for (const msg of res.items || []) {
      const sender = pc.bold(msg.senderId || 'user');
      const time = pc.dim(msg.createdAt?.substring(11, 16) || '');
      const channel = msg.channelId ? pc.cyan(`#${msg.channelId} `) : '';
      const reply = msg.replyTo ? pc.dim(` ↳${msg.replyTo.slice(-6)}`) : '';
      console.log(`[${time}] ${channel}${sender}${reply}: ${msg.content}`);
    }
  } catch (err: any) {
    printError(`Failed to fetch chat messages for "${conversationId}"`, err);
    process.exit(1);
  }
}

export async function sendChatMessageCommand(
  content: string,
  opts: {
    url?: string;
    token?: string;
    json?: boolean;
    conversationId?: string;
    participantId?: string;
    channel?: string;
    replyTo?: string;
  }
) {
  try {
    const client = requireAuthClient(opts);
    const channelId = opts.conversationId
      ? await resolveChannelId(client, opts.conversationId, opts.channel)
      : opts.channel;
    const res = await client.chats.sendMessage({
      content,
      conversationId: opts.conversationId,
      participantId: opts.participantId,
      channelId: channelId && channelId !== 'all' ? channelId : undefined,
      replyToMessageId: opts.conversationId && opts.replyTo ? opts.replyTo : undefined,
    });

    if (opts.json) {
      printJson(res);
      return;
    }

    printSuccess('Message sent successfully.');
  } catch (err: any) {
    printError('Failed to send chat message', err);
    process.exit(1);
  }
}

export async function listChatChannelsCommand(
  conversationId: string,
  opts: { url?: string; token?: string; json?: boolean }
) {
  try {
    const client = requireAuthClient(opts);
    const res = await client.chats.channels(conversationId);

    if (opts.json) {
      printJson(res);
      return;
    }

    const rows = [
      { id: '(general)', name: 'general', slug: 'general', position: '0' },
      ...(res.items || []).map((c: any) => ({
        id: c.id,
        name: c.name,
        slug: c.slug || '',
        position: String(c.position ?? ''),
      })),
    ];
    printTable(rows, ['id', 'name', 'slug', 'position']);
  } catch (err: any) {
    printError(`Failed to list channels for "${conversationId}"`, err);
    process.exit(1);
  }
}

export async function createChatChannelCommand(
  conversationId: string,
  name: string,
  opts: { url?: string; token?: string; json?: boolean }
) {
  try {
    const client = requireAuthClient(opts);
    const channel = await client.chats.createChannel(conversationId, name);

    if (opts.json) {
      printJson(channel);
      return;
    }

    printSuccess(`Created channel "${pc.bold(channel.name || name)}" (${pc.cyan(channel.id)})`);
  } catch (err: any) {
    printError(`Failed to create channel in "${conversationId}"`, err);
    process.exit(1);
  }
}

export async function renameChatChannelCommand(
  conversationId: string,
  channelId: string,
  name: string,
  opts: { url?: string; token?: string; json?: boolean }
) {
  try {
    const client = requireAuthClient(opts);
    const resolved = await resolveChannelId(client, conversationId, channelId);
    const channel = await client.chats.renameChannel(conversationId, resolved || channelId, name);

    if (opts.json) {
      printJson(channel);
      return;
    }

    printSuccess(`Renamed channel to "${pc.bold(channel.name || name)}"`);
  } catch (err: any) {
    printError(`Failed to rename channel "${channelId}"`, err);
    process.exit(1);
  }
}

export async function deleteChatChannelCommand(
  conversationId: string,
  channelId: string,
  opts: { url?: string; token?: string; json?: boolean }
) {
  try {
    const client = requireAuthClient(opts);
    const resolved = await resolveChannelId(client, conversationId, channelId);
    const res = await client.chats.deleteChannel(conversationId, resolved || channelId);

    if (opts.json) {
      printJson(res);
      return;
    }

    printSuccess(`Deleted channel "${channelId}" (messages preserved in general)`);
  } catch (err: any) {
    printError(`Failed to delete channel "${channelId}"`, err);
    process.exit(1);
  }
}

export async function createChatCommand(
  opts: {
    url?: string;
    token?: string;
    json?: boolean;
    name?: string;
    participants?: string;
    participantId?: string;
    inboxType?: string;
    workspaceId?: string;
    workspaceName?: string;
    initialMessage?: string;
    jsonData?: string;
  },
) {
  try {
    const client = requireAuthClient(opts);
    const data: Record<string, unknown> = opts.jsonData ? JSON.parse(opts.jsonData) : {};
    if (opts.name !== undefined) data.name = opts.name;
    if (opts.participantId) data.participantId = opts.participantId;
    if (opts.participants) {
      data.participants = opts.participants.split(',').map((p) => p.trim()).filter(Boolean);
    }
    if (opts.inboxType) data.inboxType = opts.inboxType;
    if (opts.workspaceId) data.workspaceId = opts.workspaceId;
    if (opts.workspaceName) data.workspaceName = opts.workspaceName;
    if (opts.initialMessage) data.initialMessage = opts.initialMessage;
    const res = await client.chats.createConversation(data);
    if (opts.json) return printJson(res);
    printSuccess(`Created conversation ${(res as any)?.id || ''}`);
  } catch (err: any) {
    printError('Failed to create conversation', err);
    process.exit(1);
  }
}

export async function ensureWorkspaceInboxCommand(
  opts: { url?: string; token?: string; json?: boolean; workspaceId?: string; workspaceName?: string; inboxType?: string; personal?: boolean },
) {
  try {
    const res = await requireAuthClient(opts).chats.ensureWorkspaceInbox({
      workspaceId: opts.workspaceId,
      workspaceName: opts.workspaceName,
      inboxType: opts.personal ? 'personal' : ((opts.inboxType as any) || 'workspace'),
    });
    if (opts.json) return printJson(res);
    printSuccess(`Workspace inbox ready${(res as any)?.conversationId || (res as any)?.id ? ` (${(res as any).conversationId || (res as any).id})` : ''}`);
  } catch (err: any) {
    printError('Failed to ensure workspace inbox', err);
    process.exit(1);
  }
}

export async function deleteChatCommand(id: string, opts: { url?: string; token?: string; json?: boolean }) {
  try {
    const res = await requireAuthClient(opts).chats.deleteConversation(id);
    if (opts.json) return printJson(res);
    printSuccess(`Deleted conversation ${id}`);
  } catch (err: any) {
    printError(`Failed to delete conversation "${id}"`, err);
    process.exit(1);
  }
}

export async function markChatReadCommand(id: string, opts: { url?: string; token?: string; json?: boolean }) {
  try {
    const res = await requireAuthClient(opts).chats.markRead(id);
    if (opts.json) return printJson(res);
    printSuccess(`Marked conversation ${id} as read`);
  } catch (err: any) {
    printError(`Failed to mark conversation "${id}" read`, err);
    process.exit(1);
  }
}

// ── Inbox threads ──
export async function listInboxThreadsCommand(conversationId: string, opts: { url?: string; token?: string; json?: boolean }) {
  try {
    const res = await requireAuthClient(opts).chats.listInboxThreads(conversationId);
    if (opts.json) return printJson(res);
    const rows = (Array.isArray(res) ? res : (res as any)?.items || []).map((t: any) => ({
      id: t.id,
      title: t.title || '',
      messageId: t.messageId || t.rootMessageId || '',
      updatedAt: t.updatedAt || '',
    }));
    printTable(rows, ['id', 'title', 'messageId', 'updatedAt']);
  } catch (err: any) {
    printError(`Failed to list inbox threads for "${conversationId}"`, err);
    process.exit(1);
  }
}

export async function createInboxThreadCommand(
  conversationId: string,
  opts: { url?: string; token?: string; json?: boolean; messageId?: string; title?: string; jsonData?: string },
) {
  try {
    const data: Record<string, unknown> = opts.jsonData ? JSON.parse(opts.jsonData) : {};
    if (opts.messageId) data.messageId = opts.messageId;
    if (opts.title) data.title = opts.title;
    const res = await requireAuthClient(opts).chats.createInboxThread(conversationId, data as any);
    if (opts.json) return printJson(res);
    printSuccess(`Created thread ${(res as any)?.id || ''}`);
  } catch (err: any) {
    printError('Failed to create inbox thread', err);
    process.exit(1);
  }
}

export async function getInboxThreadCommand(threadId: string, opts: { url?: string; token?: string; json?: boolean }) {
  try {
    const res = await requireAuthClient(opts).chats.getInboxThread(threadId);
    if (opts.json) return printJson(res);
    console.log(JSON.stringify(res, null, 2));
  } catch (err: any) {
    printError(`Failed to get inbox thread "${threadId}"`, err);
    process.exit(1);
  }
}

export async function listInboxThreadMessagesCommand(
  threadId: string,
  opts: { url?: string; token?: string; json?: boolean; limit?: string },
) {
  try {
    const res = await requireAuthClient(opts).chats.listInboxThreadMessages(
      threadId,
      opts.limit ? parseInt(opts.limit, 10) : undefined,
    );
    if (opts.json) return printJson(res);
    const items = Array.isArray(res) ? res : (res as any)?.items || [];
    for (const msg of items) {
      console.log(`[${pc.dim((msg.createdAt || '').slice(11, 16))}] ${pc.bold(msg.senderId || msg.userId || 'user')}: ${msg.content}`);
    }
  } catch (err: any) {
    printError(`Failed to list inbox thread messages for "${threadId}"`, err);
    process.exit(1);
  }
}

export async function sendInboxThreadMessageCommand(
  threadId: string,
  content: string,
  opts: { url?: string; token?: string; json?: boolean; id?: string },
) {
  try {
    const res = await requireAuthClient(opts).chats.sendInboxThreadMessage(threadId, content, opts.id);
    if (opts.json) return printJson(res);
    printSuccess('Message sent to inbox thread');
  } catch (err: any) {
    printError('Failed to send inbox thread message', err);
    process.exit(1);
  }
}
