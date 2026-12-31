import pc from 'picocolors';
import { requireAuthClient } from '../client';
import { printError, printJson, printSuccess, printTable } from '../formatter';

export async function listThreadsCommand(opts: {
  url?: string;
  token?: string;
  json?: boolean;
  parentKind?: string;
  parentId?: string;
  limit?: string;
}) {
  try {
    const client = requireAuthClient(opts);
    const limit = opts.limit ? parseInt(opts.limit, 10) : 25;
    const res = await client.threads.list({
      limit,
      parentKind: opts.parentKind,
      parentId: opts.parentId,
    });

    if (opts.json) {
      printJson(res);
      return;
    }

    const rows = (res.items || []).map((t) => ({
      id: t.id,
      parentKind: t.parentKind || '',
      parentId: t.parentId || '',
      messages: t.messageCount ?? 0,
      updatedAt: t.updatedAt?.substring(0, 10) || '',
    }));

    printTable(rows, ['id', 'parentKind', 'parentId', 'messages', 'updatedAt']);
  } catch (err: any) {
    printError('Failed to list threads', err);
    process.exit(1);
  }
}

export async function listThreadMessagesCommand(
  threadId: string,
  opts: { url?: string; token?: string; json?: boolean; limit?: string }
) {
  try {
    const client = requireAuthClient(opts);
    const limit = opts.limit ? parseInt(opts.limit, 10) : 50;
    const res = await client.threads.messages(threadId, limit);

    if (opts.json) {
      printJson(res);
      return;
    }

    for (const msg of res.items || []) {
      const sender = pc.bold(msg.userId || 'user');
      const time = pc.dim(msg.createdAt?.substring(11, 16) || '');
      console.log(`[${time}] ${sender}: ${msg.content}`);
    }
  } catch (err: any) {
    printError(`Failed to fetch messages for thread "${threadId}"`, err);
    process.exit(1);
  }
}

export async function sendThreadMessageCommand(
  threadId: string,
  content: string,
  opts: { url?: string; token?: string; json?: boolean }
) {
  try {
    const client = requireAuthClient(opts);
    const res = await client.threads.sendMessage(threadId, content);

    if (opts.json) {
      printJson(res);
      return;
    }

    printSuccess(`Message sent to thread "${threadId}"`);
  } catch (err: any) {
    printError('Failed to send thread message', err);
    process.exit(1);
  }
}

export async function getThreadCommand(id: string, opts: { url?: string; token?: string; json?: boolean }) {
  try {
    const res = await requireAuthClient(opts).threads.get(id);
    if (opts.json) return printJson(res);
    console.log(JSON.stringify(res, null, 2));
  } catch (err: any) {
    printError(`Failed to get thread "${id}"`, err);
    process.exit(1);
  }
}

export async function ensureThreadCommand(
  opts: { url?: string; token?: string; json?: boolean; parentKind?: string; parentId?: string; jsonData?: string },
) {
  try {
    const data: Record<string, unknown> = opts.jsonData ? JSON.parse(opts.jsonData) : {};
    if (opts.parentKind) data.parentKind = opts.parentKind;
    if (opts.parentId) data.parentId = opts.parentId;
    const res = await requireAuthClient(opts).threads.ensure(data);
    if (opts.json) return printJson(res);
    console.log(JSON.stringify(res, null, 2));
  } catch (err: any) {
    printError('Failed to ensure thread', err);
    process.exit(1);
  }
}

export async function listCommentsCommand(
  targetType: string,
  targetId: string,
  opts: { url?: string; token?: string; json?: boolean },
) {
  try {
    const res = await requireAuthClient(opts).threads.comments(targetType, targetId);
    if (opts.json) return printJson(res);
    printTable((res.items || []).map((c: any) => ({
      id: c.id,
      author: c.userId || c.authorId || '',
      content: c.content || '',
      createdAt: (c.createdAt || '').slice(0, 10),
    })), ['id', 'author', 'content', 'createdAt']);
  } catch (err: any) {
    printError('Failed to list comments', err);
    process.exit(1);
  }
}

export async function addCommentCommand(
  targetType: string,
  targetId: string,
  content: string,
  opts: { url?: string; token?: string; json?: boolean },
) {
  try {
    const res = await requireAuthClient(opts).threads.addComment(targetType, targetId, content);
    if (opts.json) return printJson(res);
    printSuccess('Comment added');
  } catch (err: any) {
    printError('Failed to add comment', err);
    process.exit(1);
  }
}
