import { createFileRoute } from '@tanstack/react-router'
import {
  TELEGRAM_BOT_COMMANDS,
  handleTelegramUpdate,
  syncTelegramBot,
  verifyTelegramSecretToken,
} from '../../../server/telegram.server'

function botToken(): string | null {
  return process.env.TELEGRAM_BOT_TOKEN || process.env.TELEGRAM_BOT_API || null
}

export const Route = createFileRoute('/api/telegram/webhook')({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const secret = process.env.TELEGRAM_WEBHOOK_SECRET
        if (!secret) {
          if (process.env.NODE_ENV === 'production') {
            return Response.json({ error: 'Telegram webhook is not configured' }, { status: 503 })
          }
        } else if (
          !(await verifyTelegramSecretToken(
            request.headers.get('x-telegram-bot-api-secret-token'),
            secret,
          ))
        ) {
          return Response.json({ error: 'Unauthorized webhook request' }, { status: 401 })
        }

        const body = await request.json().catch(() => null)
        if (!body) return Response.json({ error: 'Invalid payload' }, { status: 400 })

        const result = await handleTelegramUpdate(body)
        if (!result.success) {
          return Response.json(
            { error: result.error ?? 'Failed to process update' },
            { status: result.status ?? 400 },
          )
        }
        return Response.json({ success: true, message: result.message }, { status: 200 })
      },
      GET: async ({ request }) => {
        const token = botToken()
        if (!token) {
          return Response.json(
            { ok: false, error: 'Telegram bot token is not configured' },
            { status: 503 },
          )
        }

        const expected = (process.env.TELEGRAM_WEBHOOK_SECRET ?? '').trim()
        if (process.env.NODE_ENV === 'production') {
          if (!expected) {
            return Response.json(
              { ok: false, error: 'Telegram webhook secret is not configured' },
              { status: 503 },
            )
          }
          const header = request.headers.get('authorization') ?? ''
          const provided = header.startsWith('Bearer ') ? header.slice(7).trim() : ''
          if (!provided || !(await verifyTelegramSecretToken(provided, expected))) {
            return Response.json({ ok: false, error: 'Unauthorized' }, { status: 401 })
          }
        }

        const url = new URL(request.url)
        let syncResult: unknown = null
        if (url.searchParams.get('sync') === 'true') {
          syncResult = await syncTelegramBot(url.origin)
        }

        const [me, webhook] = await Promise.all([
          fetch(`https://api.telegram.org/bot${token}/getMe`)
            .then((response) => response.json())
            .catch(() => ({ ok: false })),
          fetch(`https://api.telegram.org/bot${token}/getWebhookInfo`)
            .then((response) => response.json())
            .catch(() => ({ ok: false })),
        ])

        return Response.json({
          ok: true,
          bot: (me as { result?: unknown }).result ?? null,
          webhook: (webhook as { result?: unknown }).result ?? null,
          commands: TELEGRAM_BOT_COMMANDS,
          synced: syncResult,
        })
      },
    },
  },
})
