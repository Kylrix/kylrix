import { MCP_ID_INPUT, MCP_LIMIT_INPUT, mcpItemsOutput } from './common';

export interface ChatRecord {
  id: string;
  type: string | null;
  name: string | null;
  participants?: string[];
  participantCount?: number | null;
  lastMessageAt?: string | null;
  isEncrypted: boolean;
  updatedAt?: string | null;
  createdAt?: string | null;
}

export interface ChatMessageRecord {
  id: string;
  conversationId: string | null;
  senderId: string | null;
  channelId: string | null;
  replyTo: string | null;
  createdAt: string | null;
  isEncrypted: boolean;
  hasCiphertext: boolean;
  content: string | null;
  contentPreview: string | null;
}

export interface ChatChannelRecord {
  id: string;
  conversationId: string;
  name: string;
  slug: string;
  kind: string;
  position: number;
  createdBy: string | null;
  createdAt: string | null;
  updatedAt: string | null;
}

export function shapeChatListItem(row: Record<string, unknown>) {
  const r = row as any;
  return {
    id: String(r.$id || r.id),
    type: r.type || null,
    name: r.name || null,
    participantCount: r.participantCount ?? (Array.isArray(r.participants) ? r.participants.length : null),
    lastMessageAt: r.lastMessageAt || null,
    isEncrypted: !!r.isEncrypted,
    updatedAt: r.$updatedAt || r.updatedAt || r.lastMessageAt || null,
    createdAt: r.$createdAt || r.createdAt || null,
  };
}

export function shapeChatDetail(row: Record<string, unknown>) {
  const r = row as any;
  const parts = Array.isArray(r.participants) ? r.participants : [];
  return {
    id: String(r.$id || r.id),
    type: r.type || null,
    name: r.name || null,
    participants: parts,
    lastMessageAt: r.lastMessageAt || null,
    isEncrypted: !!r.isEncrypted,
  };
}

export function shapeChatMessage(row: Record<string, unknown>, chatIsEncrypted = false) {
  const r = row as any;
  const encrypted = r.isEncrypted !== false && chatIsEncrypted;
  const plaintext = r.content || r.body || null;
  return {
    id: String(r.$id || r.id),
    conversationId: r.conversationId || null,
    senderId: r.senderId || null,
    channelId: r.channelId || r.channel_id || null,
    replyTo: r.replyTo || r.reply_to || r.replyToMessageId || r.reply_to_message_id || null,
    createdAt: r.$createdAt || r.createdAt || null,
    isEncrypted: encrypted,
    hasCiphertext: !!(r.content || r.ciphertext || r.body),
    content: encrypted ? null : plaintext,
    contentPreview: encrypted ? null : plaintext,
  };
}

export function shapeChatChannel(row: Record<string, unknown>): ChatChannelRecord {
  const r = row as any;
  return {
    id: String(r.$id || r.id),
    conversationId: String(r.conversationId || r.conversation_id || ''),
    name: String(r.name || ''),
    slug: String(r.slug || ''),
    kind: String(r.kind || 'custom'),
    position: Number(r.position ?? 0),
    createdBy: r.createdBy || r.created_by || null,
    createdAt: r.$createdAt || r.createdAt || r.created_at || null,
    updatedAt: r.$updatedAt || r.updatedAt || r.updated_at || null,
  };
}

const CHAT_LIST_ITEM_SCHEMA = {
  type: 'object',
  properties: {
    id: { type: 'string' },
    name: { type: 'string' },
    type: { type: 'string' },
    participants: { type: 'array', items: { type: 'string' } },
  },
} as const;

const CHAT_MESSAGE_SCHEMA = {
  type: 'object',
  properties: {
    id: { type: 'string' },
    senderId: { type: 'string' },
    channelId: { type: 'string', nullable: true },
    replyTo: { type: 'string', nullable: true },
    content: { type: 'string' },
    createdAt: { type: 'string' },
  },
} as const;

export const CHAT_RECORD_JSON_SCHEMA = {
  type: 'object',
  properties: {
    id: { type: 'string' },
    name: { type: 'string' },
    participants: { type: 'array', items: { type: 'string' } },
  },
} as const;

export const CHAT_MESSAGE_JSON_SCHEMA = {
  type: 'object',
  properties: {
    id: { type: 'string' },
    conversationId: { type: 'string' },
    channelId: { type: 'string', nullable: true },
    replyTo: { type: 'string', nullable: true },
    content: { type: 'string' },
  },
} as const;

export const MCP_CHAT_LIST_INPUT = MCP_LIMIT_INPUT;
export const MCP_CHAT_LIST_OUTPUT = mcpItemsOutput(CHAT_LIST_ITEM_SCHEMA);
export const MCP_CHAT_GET_INPUT = MCP_ID_INPUT('Conversation ID');
export const MCP_CHAT_MESSAGES_LIST_INPUT = {
  type: 'object',
  properties: {
    conversationId: { type: 'string', description: 'Conversation ID' },
    channelId: { type: 'string', description: 'Optional channel ID or slug; omit to read all channels' },
    limit: { type: 'number', description: 'Max messages to retrieve (default: 50)' },
  },
  required: ['conversationId'],
} as const;
export const MCP_CHAT_MESSAGES_LIST_OUTPUT = mcpItemsOutput(CHAT_MESSAGE_SCHEMA);
export const MCP_CHAT_SEND_INPUT = {
  type: 'object',
  properties: {
    content: { type: 'string', description: 'Message text content' },
    conversationId: { type: 'string', description: 'Existing conversation ID' },
    participantId: { type: 'string', description: 'Recipient user ID or agent ID if starting a new direct chat' },
    channelId: {
      type: 'string',
      description: 'Optional channel ID or slug; replyToMessageId already routes the reply to that message channel',
    },
    replyToMessageId: {
      type: 'string',
      description: 'Preferred when responding to a specific message: the source message ID; routes to that message channel and exposes replyTo on messages',
    },
    asAgentId: { type: 'string', description: 'Optional owned agent ID to speak as' },
    isEncrypted: { type: 'boolean', description: 'Mark as client-encrypted ciphertext' },
  },
  required: ['content'],
} as const;
