import { and, eq, isNotNull, ne } from 'drizzle-orm'
import { db, schema } from './db/client'

function telegramBotToken(): string | null {
  const token = String(process.env.TELEGRAM_BOT_TOKEN || process.env.TELEGRAM_BOT_API || '').trim()
  return token || null
}

export function telegramLoginConfigured(): boolean {
  return Boolean(telegramBotToken())
}

export async function hasVerifiedTelegramConnection(userId: string): Promise<boolean> {
  if (!telegramBotToken() || !userId) return false
  try {
    const rows = await db
      .select({ id: schema.telegramConnections.id })
      .from(schema.telegramConnections)
      .where(
        and(
          eq(schema.telegramConnections.id, userId),
          eq(schema.telegramConnections.isVerified, true),
          isNotNull(schema.telegramConnections.tgChatId),
          ne(schema.telegramConnections.tgChatId, ''),
        ),
      )
      .limit(1)
    return rows.length > 0
  } catch {
    return false
  }
}

/**
 * Direct Telegram delivery for authentication codes. Deliberately bypasses
 * notification preferences and the persistent bot keyboard: a login code must
 * arrive whenever the account has a verified Telegram chat linked.
 */
export async function sendTelegramLoginCode(
  userId: string,
  code: string,
  label = 'Kylrix sign-in code',
): Promise<boolean> {
  const token = telegramBotToken()
  if (!token || !userId) return false
  try {
    const rows = await db
      .select({ chatId: schema.telegramConnections.tgChatId })
      .from(schema.telegramConnections)
      .where(
        and(
          eq(schema.telegramConnections.id, userId),
          eq(schema.telegramConnections.isVerified, true),
        ),
      )
      .limit(1)
    const chatId = String(rows.at(0)?.chatId ?? '').trim()
    if (!chatId) return false

    const text = `🔐 <b>${label}</b>\n\nYour one-time code is <code>${code}</code>\n\nIt expires in 10 minutes. Never share it with anyone.`
    const send = () =>
      fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: chatId,
          text,
          parse_mode: 'HTML',
          disable_web_page_preview: true,
          reply_markup: { remove_keyboard: true },
        }),
        signal: AbortSignal.timeout(15_000),
      })

    let response: Response
    try {
      response = await send()
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 1_000))
      response = await send()
    }
    return response.ok
  } catch (error) {
    console.error('[telegram] Login code delivery failed:', error)
    return false
  }
}
