import { db } from '@/lib/db';
import * as schema from '@/lib/db/schema';
import { eq } from 'drizzle-orm';
import { getProductName } from '@/lib/config/product';

const BRAND = getProductName();

export interface TelegramDispatchContext {
  action?: any;
  resourceType?: string | null;
  resourceId?: string | null;
  notificationType?: 'invite' | 'standard';
  title?: string;
  ctaUrl?: string | null;
  ctaText?: string | null;
}

export async function dispatchTelegramNotification(
  targetUserId: string,
  message: string,
  context?: TelegramDispatchContext
) {
  try {
    const rows = await db
      .select()
      .from(schema.telegramConnections)
      .where(eq(schema.telegramConnections.id, targetUserId))
      .limit(1);

    if (rows.length === 0 || !rows[0].isVerified || !rows[0].tgChatId) {
      return false;
    }

    const chatId = rows[0].tgChatId;
    const botToken = process.env.TELEGRAM_BOT_TOKEN || process.env.TELEGRAM_BOT_API;
    if (!botToken) return false;

    const buttonUrl = /^https?:\/\//i.test(String(context?.ctaUrl || '')) ? String(context?.ctaUrl) : '';
    const replyMarkup = buttonUrl
      ? {
          inline_keyboard: [[{ text: String(context?.ctaText || `Open ${BRAND}`).slice(0, 64), url: buttonUrl }]],
        }
      : undefined;

    const send = () =>
      fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: chatId,
          text: message,
          parse_mode: 'HTML',
          disable_web_page_preview: true,
          ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
        }),
        signal: AbortSignal.timeout(15000),
      });

    let res: Response;
    try {
      res = await send();
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 1000));
      res = await send();
    }

    return res.ok;
  } catch (error) {
    console.error('[telegram-dispatch] Failure sending notification:', error);
    return false;
  }
}
