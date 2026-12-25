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
