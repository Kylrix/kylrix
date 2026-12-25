import { ulid } from '@kylrix/protocol'
import { db } from './db/client'
import { notifications } from './db/schema'

function escapeHtml(value: string | null | undefined): string {
  if (!value) return ''
  return String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

export type NotificationDeliveryInput = {
  notificationType?: string
  resourceType?: string | null
  resourceId?: string | null
  ctaUrl?: string | null
  ctaText?: string | null
  email?: {
    to?: string | null
    recipientName?: string | null
    subject: string
    title?: string
    paragraphs: string[]
    ctaText?: string
  } | null
}

type CreateNotificationInput = {
  userId: string
  originatorId: string
  title: string
  body: string
  type: string
  pointer?: string | null
  delivery?: NotificationDeliveryInput
  awaitDelivery?: boolean
}

async function deliverNotification(
  input: CreateNotificationInput,
  message: string,
): Promise<void> {
  const ctaUrl = input.delivery?.ctaUrl ?? input.pointer ?? null
  let telegramDelivered = false
  try {
    const { dispatchTelegramNotification } = await import('./telegram.server')
    telegramDelivered = await dispatchTelegramNotification(input.userId, message, {
      title: input.title,
      ctaUrl,
      ctaText: input.delivery?.ctaText ?? 'Open',
      notificationType: input.delivery?.notificationType,
      resourceType: input.delivery?.resourceType,
      resourceId: input.delivery?.resourceId,
    })
  } catch {
    telegramDelivered = false
  }
  if (telegramDelivered) return

  const email = input.delivery?.email
  if (!email) return
  const to = email.to?.trim()
  if (!to) return
  try {
    const { isLoopsConfigured, sendLoopsEmail } = await import('./email')
    if (!isLoopsConfigured()) return
    await sendLoopsEmail({
      to,
      template: 'notification',
      subject: email.subject,
      title: email.title ?? input.title,
      recipientName: email.recipientName ?? undefined,
      paragraphs: email.paragraphs,
      previewText: email.paragraphs[0] ?? input.body,
      ctaText: email.ctaText ?? input.delivery?.ctaText ?? 'Open',
      ctaUrl: ctaUrl ?? '/app',
    })
  } catch {
    /* email delivery is best-effort fallback after Telegram */
  }
}

export async function createNotification(input: CreateNotificationInput): Promise<void> {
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

  const message = `<b>${escapeHtml(input.title)}</b>\n${escapeHtml(input.body)}`
  // Lazy import keeps the notifications ↔ api-v1 module graph acyclic.
  const delivery = deliverNotification(input, message).catch(() => undefined)
  if (input.awaitDelivery) {
    await delivery
  } else {
    void delivery
  }
}

export async function notifyWorkspaceCollaborator(input: {
  recipientId: string
  recipientName: string | null
  recipientEmail: string | null
  recipientUsername?: string | null
  inviterId: string
  inviterName: string | null
  workspaceId: string
  workspaceName: string
  scope: 'read' | 'write' | 'admin'
  keychainScope: boolean
}): Promise<void> {
  const workspaceName = input.workspaceName.trim() || 'a workspace'
  const inviterName = input.inviterName?.trim() || 'A workspace admin'
  const access = `${input.scope} access${input.keychainScope ? ' and keychain access' : ' without keychain access'}`
  const pointer = `/workspace/${input.workspaceId}`
  const title = `Added to ${workspaceName}`
  const body = `${inviterName} added you to ${workspaceName} with ${access}.`
  const recipientName =
    input.recipientName?.trim() || input.recipientUsername?.trim() || null

  await createNotification({
    userId: input.recipientId,
    originatorId: input.inviterId,
    title,
    body,
    type: 'workspace',
    pointer,
    awaitDelivery: true,
    delivery: {
      notificationType: 'invite',
      resourceType: 'workspace',
      resourceId: input.workspaceId,
      ctaUrl: pointer,
      ctaText: 'Open workspace',
      email: input.recipientEmail
        ? {
            to: input.recipientEmail,
            recipientName,
            subject: `You were added to ${workspaceName} on Kylrix`,
            title: `You were added to ${workspaceName}`,
            paragraphs: [
              `Hi ${recipientName || 'there'},`,
              `${inviterName} added you to the workspace "${workspaceName}" on Kylrix with ${access}.`,
              'Open Kylrix to start collaborating in the workspace.',
            ],
            ctaText: 'Open workspace',
          }
        : null,
    },
  })
}
