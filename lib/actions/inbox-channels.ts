'use server';

import { and, asc, eq } from 'drizzle-orm';
import { db } from '@/lib/db';
import * as schema from '@/lib/db/schema';
import { ensureInboxSchema } from '@/lib/services/internal/inbox-schema';
import { ulid } from '@/lib/utils/ulid';
import { IDSchema, JWTSchema } from '@/lib/validations/schemas';

const RESERVED_SLUGS = new Set(['general', 'new', 'all']);

function slugifyChannelName(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
}

function parseParticipants(raw: unknown): string[] {
  if (Array.isArray(raw)) return raw.filter((id): id is string => typeof id === 'string' && !!id);
  if (typeof raw !== 'string' || !raw.trim()) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string' && !!id) : [];
  } catch {
    return [];
  }
}

async function requireActor(jwt?: string) {
  const { getActor } = await import('./secure-ops');
  const actor = await getActor(JWTSchema.parse(jwt ?? undefined));
  if (!actor?.$id) throw new Error('Unauthorized');
  return actor;
}

async function assertMember(conversationId: string, actorId: string) {
  const rows = await db
    .select({ creatorId: schema.conversations.creatorId, participants: schema.conversations.participants })
    .from(schema.conversations)
    .where(eq(schema.conversations.id, conversationId))
    .limit(1);
  const conv = rows[0];
  if (!conv) throw new Error('Conversation not found');
  if (conv.creatorId === actorId || parseParticipants(conv.participants).includes(actorId)) return;

  const memberRows = await db
    .select({ id: schema.conversationMembers.id })
    .from(schema.conversationMembers)
    .where(and(
      eq(schema.conversationMembers.conversationId, conversationId),
      eq(schema.conversationMembers.userId, actorId),
    ))
    .limit(1);
  if (!memberRows[0]) throw new Error('Forbidden');
}

function shapeChannel(row: typeof schema.inboxChannels.$inferSelect) {
  return {
    $id: row.id,
    id: row.id,
    conversationId: row.conversationId,
    name: row.name,
    slug: row.slug,
    kind: row.kind || 'custom',
    createdBy: row.createdBy,
    position: row.position ?? 0,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export async function listInboxChannelsAction(payload: { conversationId: string; jwt?: string }) {
  const conversationId = IDSchema.parse(payload.conversationId);
  const actor = await requireActor(payload.jwt);
  await ensureInboxSchema();
  await assertMember(conversationId, actor.$id);

  const rows = await db
    .select()
    .from(schema.inboxChannels)
    .where(eq(schema.inboxChannels.conversationId, conversationId))
    .orderBy(asc(schema.inboxChannels.position), asc(schema.inboxChannels.createdAt));

  return { rows: rows.map(shapeChannel) };
}

export async function createInboxChannelAction(payload: {
  conversationId: string;
  name: string;
  jwt?: string;
}) {
  const conversationId = IDSchema.parse(payload.conversationId);
  const name = String(payload.name || '').trim();
  if (!name) throw new Error('Channel name is required');
  if (name.length > 40) throw new Error('Channel name must be 40 characters or fewer');

  const slug = slugifyChannelName(name);
  if (!slug) throw new Error('Use letters or numbers for the channel name');
  if (RESERVED_SLUGS.has(slug)) throw new Error('That channel name is reserved');

  const actor = await requireActor(payload.jwt);
  await ensureInboxSchema();
  await assertMember(conversationId, actor.$id);

  const existing = await db
    .select()
    .from(schema.inboxChannels)
    .where(eq(schema.inboxChannels.conversationId, conversationId));
  if (existing.some((row) => row.slug === slug)) throw new Error('Channel already exists');

  const now = new Date().toISOString();
  const row: typeof schema.inboxChannels.$inferInsert = {
    id: ulid(),
    conversationId,
    name,
    slug,
    kind: 'custom',
    createdBy: actor.$id,
    position: existing.length + 1,
    createdAt: now,
    updatedAt: now,
  };
  await db.insert(schema.inboxChannels).values(row);

  const shaped = shapeChannel(row as typeof schema.inboxChannels.$inferSelect);
  return { channel: shaped };
}

export async function renameInboxChannelAction(payload: {
  conversationId: string;
  channelId: string;
  name: string;
  jwt?: string;
}) {
  const conversationId = IDSchema.parse(payload.conversationId);
  const channelId = IDSchema.parse(payload.channelId);
  const name = String(payload.name || '').trim();
  if (!name) throw new Error('Channel name is required');
  const slug = slugifyChannelName(name);
  if (!slug || RESERVED_SLUGS.has(slug)) throw new Error('That channel name is not available');

  const actor = await requireActor(payload.jwt);
  await ensureInboxSchema();
  await assertMember(conversationId, actor.$id);

  const siblings = await db
    .select()
    .from(schema.inboxChannels)
    .where(eq(schema.inboxChannels.conversationId, conversationId));
  if (siblings.some((row) => row.slug === slug && row.id !== channelId)) {
    throw new Error('Channel already exists');
  }

  const now = new Date().toISOString();
  await db
    .update(schema.inboxChannels)
    .set({ name, slug, updatedAt: now })
    .where(and(
      eq(schema.inboxChannels.id, channelId),
      eq(schema.inboxChannels.conversationId, conversationId),
    ));

  return { channel: { $id: channelId, id: channelId, conversationId, name, slug, updatedAt: now } };
}

export async function deleteInboxChannelAction(payload: {
  conversationId: string;
  channelId: string;
  jwt?: string;
}) {
  const conversationId = IDSchema.parse(payload.conversationId);
  const channelId = IDSchema.parse(payload.channelId);
  const actor = await requireActor(payload.jwt);
  await ensureInboxSchema();
  await assertMember(conversationId, actor.$id);

  // Never delete history: move messages back to the implicit general channel.
  await db
    .update(schema.messages)
    .set({ channelId: null })
    .where(and(
      eq(schema.messages.conversationId, conversationId),
      eq(schema.messages.channelId, channelId),
    ));
  await db
    .delete(schema.inboxChannels)
    .where(and(
      eq(schema.inboxChannels.id, channelId),
      eq(schema.inboxChannels.conversationId, conversationId),
    ));

  return { success: true, channelId };
}
