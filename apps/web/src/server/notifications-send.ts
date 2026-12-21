import { ulid } from '@kylrix/protocol'
import { db } from './db/client'
import { notifications } from './db/schema'

function escapeHtml(value: string | null | undefined): string {
  if (!value) return ''
  return String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

export async function createNotification(input: {
  userId: string
  originatorId: string
  title: string
  body: string
  type: string
  pointer?: string | null
}): Promise<void> {
  if (input.userId === input.originatorId) return
  const now = new Date().toISOString()
  await db.insert(notifications).values({
    id: ulid(),
    originatorId: input.originatorId,
    targets: JSON.stringify([input.userId]),
    targetPointer: input.pointer ?? null,
    type: input.type,
    metadata: JSON.stringify({ title: input.title, body: input.body }),
    isRead: false,
    createdAt: now,
  })

  // Lazy import keeps the notifications ↔ api-v1 module graph acyclic.
  void import('./telegram')
    .then(({ dispatchTelegramNotification }) =>
      dispatchTelegramNotification(
        input.userId,
        `<b>${escapeHtml(input.title)}</b>\n${escapeHtml(input.body)}`,
        { title: input.title, ctaUrl: input.pointer ?? null, ctaText: 'Open' },
      ),
    )
    .catch(() => undefined)
}
