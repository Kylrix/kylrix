import type { MessagingPort, EmailPayload, UnorganicEmailPayload } from '@/lib/core/ports/messaging.port';
import { sendLoopsEmail } from '@/lib/email/loops';

export class LoopsMessagingAdapter implements MessagingPort {
  async sendEmail(payload: EmailPayload): Promise<{ success: boolean }> {
    const result = await sendLoopsEmail({
      to: payload.to,
      subject: payload.subject,
      html: payload.html || payload.body,
      text: payload.body,
    });
    if (!result.success) {
      console.warn('[LoopsMessagingAdapter] sendEmail failed:', result.error);
    }
    return { success: result.success };
  }

  async dispatchUnorganicEmail(payload: UnorganicEmailPayload): Promise<{ success: boolean }> {
    const { dispatchUnorganicEmails } = await import('@/lib/unorganic-email-api');
    const result = await dispatchUnorganicEmails(payload as any);
    const delivered = (result.sent || 0) + (result.suppressed || 0);
    return { success: Boolean(result.ok && delivered > 0) };
  }
}
