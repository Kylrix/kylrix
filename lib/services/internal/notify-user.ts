import { and, count, eq, gte } from 'drizzle-orm';
import { db } from '@/lib/db';
import * as schema from '@/lib/db/schema';
import { ulid } from '@/lib/utils/ulid';
import { MONTHLY_INBOX_EMAIL_NOTIFICATION_CAP } from '@/lib/entitlements/limits';
import { dispatchTelegramNotification } from './telegram-dispatch';
import { createMessageInternal } from './chat';
import { escapeTelegramHtml } from '@/lib/email/renderer';
import { getProductName } from '@/lib/config/product';

const BRAND = getProductName();
import { notificationAppBaseUrl } from '@/lib/notifications/urls';

export type NotifyChannel = 'telegram' | 'inbox' | 'email';

export type NotifyUserInput = {
  userId: string;
  title: string;
  body: string;
  type?: string;
  ctaUrl?: string | null;
  ctaText?: string | null;
  metadata?: Record<string, unknown> | null;
  /** Internal callers may constrain the channel order. User-facing flows use the default. */
  channels?: NotifyChannel[];
};

export type NotifyUserResult = {
  delivered: NotifyChannel | 'none';
  title: string;
  body: string;
  conversationId?: string;
  messageId?: string;
  emailMessageId?: string | null;
  attempts: Array<{ channel: NotifyChannel; ok: boolean; error?: string }>;
};

const KYLRIX_SENDER_ID = 'kylrix';
const DEFAULT_CHANNEL_ORDER: NotifyChannel[] = ['telegram', 'inbox', 'email'];

export function systemInboxConversationId(userId: string): string {
  return `sys-${userId}`;
}

function appBaseUrl(): string {
  return notificationAppBaseUrl();
}

function sanitizeChannels(channels?: NotifyChannel[]): NotifyChannel[] {
  const allowed = new Set(DEFAULT_CHANNEL_ORDER);
  const picked = (channels || DEFAULT_CHANNEL_ORDER).filter((channel) => allowed.has(channel));
  return picked.length ? picked : [...DEFAULT_CHANNEL_ORDER];
}

async function ensureSystemInboxConversation(userId: string): Promise<string> {
  const conversationId = systemInboxConversationId(userId);
  const existing = await db
    .select({ id: schema.conversations.id })
    .from(schema.conversations)
    .where(eq(schema.conversations.id, conversationId))
    .limit(1);
  if (existing.length) return conversationId;

  const now = new Date().toISOString();
  await db
    .insert(schema.conversations)
    .values({
      id: conversationId,
      creatorId: userId,
      type: 'system',
      name: BRAND,
      description: `Official notifications from ${BRAND}`,
      participants: JSON.stringify([userId]),
      participantCount: 1,
      isEncrypted: false,
      encryptionVersion: 'none',
      category: 'system',
      settings: JSON.stringify({ system: true }),
      createdAt: now,
      updatedAt: now,
    })
    .onConflictDoNothing();

  await db
    .insert(schema.conversationMembers)
    .values({
      id: `${conversationId}:${userId}`,
      conversationId,
      userId,
      role: 'owner',
    })
    .onConflictDoNothing();

  return conversationId;
}

/**
 * Telegram is never capped. Inbox/email fallbacks are capped for every plan so
 * user-creatable flows cannot spam a mailbox.
 */
async function monthlyInboxEmailCount(userId: string): Promise<number> {
  try {
    const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
    const rows = await db
      .select({ value: count() })
      .from(schema.messages)
      .where(
        and(
          eq(schema.messages.conversationId, systemInboxConversationId(userId)),
          eq(schema.messages.senderId, KYLRIX_SENDER_ID),
          gte(schema.messages.createdAt, since),
        ),
      );
    return Number(rows[0]?.value ?? 0);
  } catch {
    return 0;
  }
}

async function deliverToInbox(input: {  userId: string;
  title: string;
  body: string;
  type: string;
  ctaUrl?: string | null;
  ctaText?: string | null;
  metadata?: Record<string, unknown> | null;
}): Promise<{ conversationId: string; messageId: string }> {
  const conversationId = await ensureSystemInboxConversation(input.userId);
  const cta = input.ctaUrl
    ? `\n\n${input.ctaText || `Open ${BRAND}`}: ${input.ctaUrl}`
    : '';
  const content = `${input.title}\n\n${input.body}${cta}`.trim();
  const message = await createMessageInternal({
    conversationId,
    senderId: KYLRIX_SENDER_ID,
    content,
    type: 'system',
  });
  return { conversationId, messageId: message.id };
}

async function deliverToEmail(input: {
  userId: string;
  title: string;
  body: string;
  type: string;
  ctaUrl?: string | null;
  ctaText?: string | null;
  metadata?: Record<string, unknown> | null;
}): Promise<{ messageId: string | null }> {
  const { dispatchUnorganicEmails } = await import('@/lib/unorganic-email-api');
  const ctaUrl = input.ctaUrl || `${appBaseUrl()}/connect/chats`;
  const result = await dispatchUnorganicEmails({
    eventType: 'system_notification',
    sourceApp: 'flow',
    recipientIds: [input.userId],
    resourceTitle: input.title,
    rightsLabel: input.body,
    ctaUrl,
    ctaText: input.ctaText || `Open ${BRAND}`,
    templateKey: `notify.user:${input.type}`,
    metadata: {
      ...(input.metadata || {}),
      deliveryChannel: 'email',
      subject: input.title,
      title: input.title,
      body: input.body,
      ctaUrl,
    },
  });
  const outcome = Array.isArray(result?.results) ? result.results[0] : null;
  if (!outcome || outcome.queueStatus !== 'sent') {
    throw new Error(outcome?.error || 'Email dispatch failed');
  }
  return { messageId: outcome.messageId || null };
}

async function recordNotification(input: {
  userId: string;
  title: string;
  body: string;
  type: string;
  channel: NotifyChannel | 'none';
  conversationId?: string;
  metadata?: Record<string, unknown> | null;
}): Promise<void> {
  try {
    await db.insert(schema.notifications).values({
      id: ulid(),
      originatorId: KYLRIX_SENDER_ID,
      targets: JSON.stringify([input.userId]),
      targetPointer: input.conversationId || null,
      type: input.type || 'system',
      metadata: JSON.stringify({
        ...(input.metadata || {}),
        title: input.title,
        body: input.body,
        deliveryChannel: input.channel,
      }),
      isRead: false,
      createdAt: new Date().toISOString(),
    });
  } catch {}
}

/**
 * Single notification entrypoint for product features. Users (and user-creatable
 * flows) ask to be notified; Kylrix decides the channel:
 * Telegram (preferred) → official Kylrix inbox → email (last resort).
 *
 * OTP / system-critical mail must keep using the direct transactional path.
 */
export async function notifyUser(input: NotifyUserInput): Promise<NotifyUserResult> {
  const userId = String(input.userId || '').trim();
  const title = String(input.title || '').trim().slice(0, 180);
  const body = String(input.body || '').trim().slice(0, 8000);
  if (!userId) throw new Error('notifyUser: userId required');
  if (!title && !body) throw new Error('notifyUser: title or body required');

  const type = String(input.type || 'system').slice(0, 64);
  const ctaText = String(input.ctaText || '').trim().slice(0, 64) || `Open ${BRAND}`;
  const channels = sanitizeChannels(input.channels);
  const attempts: NotifyUserResult['attempts'] = [];
  let conversationId: string | undefined;
  let monthlyCapChecked: boolean | null = null;

  for (const channel of channels) {
    try {
      if (channel === 'telegram') {
        const cta = input.ctaUrl
          ? `\n\n👉 <a href="${escapeTelegramHtml(input.ctaUrl)}">${escapeTelegramHtml(ctaText)}</a>`
          : '';
        const text = `🔔 <b>${escapeTelegramHtml(title || BRAND)}</b>\n\n${escapeTelegramHtml(body)}${cta}`;
        const ok = await dispatchTelegramNotification(userId, text, {
          notificationType: 'standard',
          title,
          ctaUrl: input.ctaUrl || null,
          ctaText,
        });
        attempts.push({ channel, ok });
        if (ok) {
          await recordNotification({ userId, title, body, type, channel, metadata: input.metadata });
          return { delivered: 'telegram', title, body, attempts };
        }
        continue;
      }

      // Inbox/email are the costly fallbacks: drop silently once the monthly
      // user-notification budget is spent. Telegram above never reaches here.
      if (monthlyCapChecked === null) {
        monthlyCapChecked =
          (await monthlyInboxEmailCount(userId)) < MONTHLY_INBOX_EMAIL_NOTIFICATION_CAP;
      }
      if (!monthlyCapChecked) {
        attempts.push({ channel, ok: false, error: 'monthly_notification_cap' });
        continue;
      }

      if (channel === 'inbox') {
        const delivered = await deliverToInbox({
          userId,
          title: title || BRAND,
          body,
          type,
          ctaUrl: input.ctaUrl,
          ctaText,
          metadata: input.metadata,
        });
        conversationId = delivered.conversationId;
        attempts.push({ channel, ok: true });
        await recordNotification({
          userId,
          title,
          body,
          type,
          channel,
          conversationId,
          metadata: input.metadata,
        });
        return {
          delivered: 'inbox',
          title,
          body,
          conversationId,
          messageId: delivered.messageId,
          attempts,
        };
      }

      const delivered = await deliverToEmail({
        userId,
        title: title || BRAND,
        body,
        type,
        ctaUrl: input.ctaUrl,
        ctaText,
        metadata: input.metadata,
      });
      attempts.push({ channel, ok: true });
      await recordNotification({ userId, title, body, type, channel, metadata: input.metadata });
      return {
        delivered: 'email',
        title,
        body,
        emailMessageId: delivered.messageId,
        attempts,
      };
    } catch (error: any) {
      attempts.push({ channel, ok: false, error: error?.message || String(error) });
    }
  }

  await recordNotification({ userId, title, body, type, channel: 'none', metadata: input.metadata });
  return { delivered: 'none', title, body, attempts };
}
